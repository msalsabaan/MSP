import { ConflictException, INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { getRepositoryToken, TypeOrmModule } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import configuration from '../../src/config/configuration';
import { dataSourceOptions } from '../../src/database/data-source';
import { PortfolioCuration1798761600000 } from '../../src/database/migrations/1798761600000-PortfolioCuration';
import { PortfolioEditorial1798934400000 } from '../../src/database/migrations/1798934400000-PortfolioEditorial';
import { PortfolioRatings1798848000000 } from '../../src/database/migrations/1798848000000-PortfolioRatings';
import { nextPendingOrder } from '../../src/modules/projects/curation/portfolio-order';
import { PortfolioReviewService } from '../../src/modules/projects/curation/portfolio-review.service';
import { PortfolioOrderReview } from '../../src/modules/projects/entities/portfolio-order-review.entity';
import { Project, ProjectStatus } from '../../src/modules/projects/entities/project.entity';
import { ProjectsModule } from '../../src/modules/projects/projects.module';
import { ProjectsService } from '../../src/modules/projects/projects.service';
import { TEST_DB } from './env';
import { createDatabase, dropDatabase } from './harness';

/**
 * Pending curation and the ordering assessment against a real PostgreSQL:
 * the migration on a populated pre-release schema (up, down, up), what
 * visitors see, and the rules that keep a proposal from ever changing the
 * site by itself, twice, half-way or on top of someone else's change.
 */

let app: INestApplication;
let reviews: PortfolioReviewService;
let service: ProjectsService;
let projects: Repository<Project>;
let stored: Repository<PortfolioOrderReview>;

const L = (s: string) => ({ en: s, ar: s });
const make = (slug: string, sortOrder: number, extra: Partial<Project> = {}) =>
  projects.save(
    projects.create({
      slug,
      title: L(slug),
      typology: { key: 'residential', ...L('Residential') },
      sectors: [{ key: slug.length % 2 ? 'residential' : 'hospitality', ...L('s') }],
      location: L('Riyadh'),
      summary: L('One sentence.'),
      cover: 'cover.webp',
      gallery: ['1', '2', '3', '4', '5', '6'],
      year: '2024',
      status: ProjectStatus.Published,
      sortOrder,
      ...extra,
    }),
  );
const state = async () =>
  (await projects.find({ order: { slug: 'ASC' } })).map((p) => `${p.slug}:${p.sortOrder}:${p.curationPending}:${p.status}`).join(' ');
const visible = async () => (await service.findAll({ page: 1, pageSize: 100 } as never)).data.map((p) => p.slug);
const reset = async () => {
  await stored.clear();
  await projects.clear();
};

beforeAll(async () => {
  await createDatabase(TEST_DB);
});

afterAll(async () => {
  await app?.close();
  await dropDatabase(TEST_DB);
});

describe('migration', () => {
  it('adds the mark and the table to a populated pre-release database without touching a row, reverts and re-applies', async () => {
    const base = new DataSource({ ...dataSourceOptions, migrations: [], migrationsRun: false, synchronize: true } as never);
    await base.initialize();
    // The schema as it is in production today: no mark, no assessments table.
    await base.query(`DROP TABLE "portfolio_order_reviews"`);
    await base.query(`ALTER TABLE "projects" DROP COLUMN "curation_pending"`);
    await base.query(`ALTER TABLE "projects" DROP COLUMN "curation_ratings"`);
    for (const column of ['card_title', 'card_summary', 'curation_suggested']) await base.query(`ALTER TABLE "projects" DROP COLUMN "${column}"`);
    await base.query(
      `INSERT INTO projects (slug, no, title, typology, location, summary, status, sort_order) VALUES
       ('first', '01', '{"en":"First","ar":"أول"}', '{"key":"residential","en":"R","ar":"س"}', '{"en":"Riyadh","ar":"الرياض"}', '{"en":"s","ar":"س"}', 'published', 10),
       ('second', '02', '{"en":"Second","ar":"ثان"}', '{"key":"residential","en":"R","ar":"س"}', '{"en":"Riyadh","ar":"الرياض"}', '{"en":"s","ar":"س"}', 'published', 20),
       ('hidden', '03', '{"en":"Hidden","ar":"خفي"}', '{"key":"residential","en":"R","ar":"س"}', '{"en":"Riyadh","ar":"الرياض"}', '{"en":"s","ar":"س"}', 'draft', 0)`,
    );
    const sql = {
      rows: `SELECT id, slug, no, title::text, sort_order, status, created_at::text, updated_at::text FROM projects ORDER BY slug`,
      columns: `SELECT column_name FROM information_schema.columns WHERE table_name = 'projects'`,
      table: `SELECT to_regclass('public.portfolio_order_reviews') AS t`,
    };
    const before = await base.query(sql.rows);
    await base.destroy();

    // From here on nothing may create schema except the migration itself.
    const ds = new DataSource({ ...dataSourceOptions, migrations: [PortfolioCuration1798761600000], migrationsRun: false, synchronize: false } as never);
    await ds.initialize();
    const rows = () => ds.query(sql.rows);
    const columns = async () => (await ds.query(sql.columns)).map((r: { column_name: string }) => r.column_name);
    const hasTable = async () => (await ds.query(sql.table))[0].t !== null;
    const reopen = <T>(fn: () => Promise<T>) => fn();
    expect(await columns()).not.toContain('curation_pending');
    expect(await hasTable()).toBe(false);

    expect(await ds.runMigrations({ transaction: 'each' })).toHaveLength(1);
    expect(await reopen(rows)).toEqual(before);
    expect(await reopen(columns)).toContain('curation_pending');
    expect(await reopen(hasTable)).toBe(true);
    expect(await ds.query(`SELECT count(*)::int AS n FROM projects WHERE curation_pending`)).toEqual([{ n: 0 }]);

    // The entities and the migrated schema agree: auto-sync would change nothing here.
    const drift = (await ds.driver.createSchemaBuilder().log()).upQueries.map((q) => q.query).filter((q) => /curation_pending|portfolio_order_reviews/.test(q));
    expect(drift).toEqual([]);

    await ds.undoLastMigration({ transaction: 'each' });
    expect(await reopen(columns)).not.toContain('curation_pending');
    expect(await reopen(hasTable)).toBe(false);
    expect(await reopen(rows)).toEqual(before);

    expect(await ds.runMigrations({ transaction: 'each' })).toHaveLength(1);
    expect(await reopen(rows)).toEqual(before);
    // Running it where the objects already exist (a database auto-sync got to first) is harmless.
    await new PortfolioCuration1798761600000().up(ds.createQueryRunner());
    expect(await reopen(rows)).toEqual(before);
    await ds.destroy();
  });

  it('adds the ratings column without touching a row, accepts one that is already there, and never drops ratings on the way back', async () => {
    // Follows the test above: the database has the curation mark and no ratings column.
    const ds = new DataSource({ ...dataSourceOptions, migrations: [PortfolioCuration1798761600000, PortfolioRatings1798848000000], migrationsRun: false, synchronize: false } as never);
    await ds.initialize();
    const rows = () => ds.query(`SELECT id, slug, title::text, sort_order, curation_pending, status, updated_at::text FROM projects ORDER BY slug`);
    const type = async () => (await ds.query(`SELECT data_type FROM information_schema.columns WHERE table_name = 'projects' AND column_name = 'curation_ratings'`))[0]?.data_type ?? null;
    const migration = new PortfolioRatings1798848000000();
    const before = await rows();
    expect(await type()).toBeNull();

    expect((await ds.runMigrations({ transaction: 'each' })).map((m) => m.name)).toEqual(['PortfolioRatings1798848000000']);
    expect(await type()).toBe('jsonb');
    expect(await rows()).toEqual(before);
    expect(await ds.query(`SELECT count(*)::int AS n FROM projects WHERE curation_ratings IS NOT NULL`)).toEqual([{ n: 0 }]);
    const drift = (await ds.driver.createSchemaBuilder().log()).upQueries.map((q) => q.query).filter((q) => /curation_ratings/.test(q));
    expect(drift).toEqual([]);

    // Already there and holding the office's input (auto-sync got to it first): accepted, nothing rewritten.
    await ds.query(`UPDATE projects SET curation_ratings = '{"visual":4}' WHERE slug = 'first'`);
    await migration.up(ds.createQueryRunner());
    expect(await ds.query(`SELECT curation_ratings FROM projects WHERE slug = 'first'`)).toEqual([{ curation_ratings: { visual: 4 } }]);

    // Rolling back while ratings exist is refused, and leaves them where they are.
    await expect(ds.undoLastMigration({ transaction: 'each' })).rejects.toThrow(/1 projects carry office ratings/);
    expect(await type()).toBe('jsonb');
    expect(await ds.query(`SELECT curation_ratings FROM projects WHERE slug = 'first'`)).toEqual([{ curation_ratings: { visual: 4 } }]);

    // Cleared on purpose, it rolls back and comes forward again with every row as it was.
    await ds.query(`UPDATE projects SET curation_ratings = NULL, updated_at = $1 WHERE slug = 'first'`, [before.find((r: { slug: string }) => r.slug === 'first').updated_at]);
    await ds.undoLastMigration({ transaction: 'each' });
    expect(await type()).toBeNull();
    expect(await rows()).toEqual(before);

    // A column of that name that is something else is not adopted.
    await ds.query(`ALTER TABLE projects ADD COLUMN curation_ratings text`);
    await expect(migration.up(ds.createQueryRunner())).rejects.toThrow(/already exists as text/);
    expect(await type()).toBe('text');
    await ds.query(`ALTER TABLE projects DROP COLUMN curation_ratings`);

    expect(await ds.runMigrations({ transaction: 'each' })).toHaveLength(1);
    expect(await rows()).toEqual(before);
    await ds.destroy();
  });

  it('adds the card text and suggestion columns without touching a row or an existing field, and never drops editorial work on the way back', async () => {
    // Follows the tests above: the database has the mark and the ratings column.
    const ds = new DataSource({ ...dataSourceOptions, migrations: [PortfolioCuration1798761600000, PortfolioRatings1798848000000, PortfolioEditorial1798934400000], migrationsRun: false, synchronize: false } as never);
    await ds.initialize();
    const rows = () => ds.query(`SELECT id, slug, title::text, summary::text, sort_order, curation_pending, curation_ratings::text, status, updated_at::text FROM projects ORDER BY slug`);
    const types = async () => Object.fromEntries((await ds.query(`SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'projects' AND column_name IN ('card_title', 'card_summary', 'curation_suggested')`)).map((c: { column_name: string; data_type: string }) => [c.column_name, c.data_type]));
    const migration = new PortfolioEditorial1798934400000();
    const before = await rows();
    expect(await types()).toEqual({});

    expect((await ds.runMigrations({ transaction: 'each' })).map((m) => m.name)).toEqual(['PortfolioEditorial1798934400000']);
    expect(await types()).toEqual({ card_title: 'jsonb', card_summary: 'jsonb', curation_suggested: 'jsonb' });
    expect(await rows()).toEqual(before);
    expect(await ds.query(`SELECT count(*)::int AS n FROM projects WHERE card_title IS NOT NULL OR card_summary IS NOT NULL OR curation_suggested IS NOT NULL`)).toEqual([{ n: 0 }]);
    const drift = (await ds.driver.createSchemaBuilder().log()).upQueries.map((q) => q.query).filter((q) => /card_title|card_summary|curation_suggested/.test(q));
    expect(drift).toEqual([]);

    // Running it again over columns that hold text changes nothing.
    await ds.query(`UPDATE projects SET card_summary = '{"en":"Card","ar":"بطاقة"}' WHERE slug = 'first'`);
    await migration.up(ds.createQueryRunner());
    expect(await ds.query(`SELECT card_summary FROM projects WHERE slug = 'first'`)).toEqual([{ card_summary: { en: 'Card', ar: 'بطاقة' } }]);

    // Rolling back while any card text or suggestion exists is refused.
    await expect(ds.undoLastMigration({ transaction: 'each' })).rejects.toThrow(/1 projects carry card text or suggested ratings/);
    expect((await types()).card_summary).toBe('jsonb');

    // Cleared on purpose, it rolls back and comes forward again with every row as it was.
    await ds.query(`UPDATE projects SET card_summary = NULL, updated_at = $1 WHERE slug = 'first'`, [before.find((r: { slug: string }) => r.slug === 'first').updated_at]);
    await ds.undoLastMigration({ transaction: 'each' });
    expect(await types()).toEqual({});
    expect(await rows()).toEqual(before);

    // A column of that name that is something else is not adopted, and nothing is half-added.
    await ds.query(`ALTER TABLE projects ADD COLUMN card_summary text`);
    await expect(migration.up(ds.createQueryRunner())).rejects.toThrow(/card_summary already exists as text/);
    expect(await types()).toEqual({ card_summary: 'text' });
    await ds.query(`ALTER TABLE projects DROP COLUMN card_summary`);

    expect(await ds.runMigrations({ transaction: 'each' })).toHaveLength(1);
    expect(await rows()).toEqual(before);
    await ds.destroy();
  });
});

describe('pending curation and the ordering assessment', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, load: [configuration] }),
        TypeOrmModule.forRootAsync({ useFactory: () => ({ ...dataSourceOptions, migrationsRun: false, synchronize: false }) }),
        ProjectsModule,
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    reviews = app.get(PortfolioReviewService);
    service = app.get(ProjectsService);
    projects = app.get(getRepositoryToken(Project));
    stored = app.get(getRepositoryToken(PortfolioOrderReview));
  });

  beforeEach(reset);

  it('does not start a timer in tests', () => {
    expect(reviews.scheduleActive).toBe(false);
  });

  it('shows a newly arrived project after every placed one, not first, and keeps the mark away from visitors', async () => {
    await make('alpha', 10);
    await make('beta', 20);
    // What sync does for a new folder — and, for contrast, the old behaviour (0 = first).
    await make('arrived', nextPendingOrder(await projects.maximum('sortOrder')), { curationPending: true });
    await make('arrived-zero', 0, { curationPending: true });
    expect((await projects.findOneByOrFail({ slug: 'arrived' })).sortOrder).toBe(30);
    expect(await visible()).toEqual(['alpha', 'beta', 'arrived-zero', 'arrived']);

    const forVisitor = (await service.findAll({ page: 1, pageSize: 100 } as never)).data[0];
    const forStaff = (await service.findAll({ page: 1, pageSize: 100 } as never, true)).data[0];
    expect('curationPending' in forVisitor).toBe(false);
    expect(forStaff.curationPending).toBe(false);
    expect('curationPending' in (await service.findBySlug('arrived'))).toBe(false);
    expect((await service.findBySlug('arrived', true)).curationPending).toBe(true);
  });

  it('an assessment changes nothing on the site, and only one proposal is open at a time', async () => {
    await make('alpha', 10);
    await make('arrived', 20, { curationPending: true });
    const before = await state();
    const first = await reviews.run('manager@example.test');
    const second = await reviews.run('manager@example.test');
    expect(await state()).toBe(before);
    expect(await stored.countBy({ status: 'proposed' })).toBe(1);
    expect((await stored.findOneByOrFail({ id: first.id })).status).toBe('superseded');
    expect((await reviews.latest()).review!.id).toBe(second.id);
    await expect(reviews.apply(first.id, 'manager@example.test')).rejects.toBeInstanceOf(ConflictException);
    expect(await state()).toBe(before);
  });

  it('applying places the pending project, clears its mark, keeps the others, and works once', async () => {
    for (let i = 1; i <= 7; i += 1) await make(`p${i}`, i * 10);
    await make('arrived', 80, { curationPending: true, year: '2026', featured: true, gallery: Array(30).fill('x') });
    const review = await reviews.run('manager@example.test');
    const row = review.proposal.sequence.find((r) => r.slug === 'arrived')!;
    expect(row.position).toBeGreaterThan(5);

    const applied = await reviews.apply(review.id, 'manager@example.test');
    expect(applied).toMatchObject({ status: 'applied', decidedBy: 'manager@example.test' });
    const placed = await projects.findOneByOrFail({ slug: 'arrived' });
    expect(placed).toMatchObject({ curationPending: false, sortOrder: row.sortOrder });
    for (let i = 1; i <= 7; i += 1) expect((await projects.findOneByOrFail({ slug: `p${i}` })).sortOrder).toBe(i * 10);
    expect(await visible()).toEqual(review.proposal.sequence.map((r) => r.slug));

    const after = await state();
    await expect(reviews.apply(review.id, 'someone@example.test')).rejects.toBeInstanceOf(ConflictException);
    await expect(reviews.dismiss(review.id, 'someone@example.test')).rejects.toBeInstanceOf(ConflictException);
    expect(await state()).toBe(after);
  });

  it('refuses a proposal once the projects have changed, and leaves them as they are', async () => {
    const alpha = await make('alpha', 10);
    await make('arrived', 20, { curationPending: true });
    const review = await reviews.run('manager@example.test');
    await service.update(alpha.id, { sortOrder: 15 });
    expect((await reviews.latest()).stale).toBe(true);
    const before = await state();
    await expect(reviews.apply(review.id, 'manager@example.test')).rejects.toThrow(/changed since/);
    expect(await state()).toBe(before);
    expect((await stored.findOneByOrFail({ id: review.id })).status).toBe('proposed');

    // A project published meanwhile also makes it stale.
    await service.update(alpha.id, { sortOrder: 10 });
    await make('later', 30);
    await expect(reviews.apply(review.id, 'manager@example.test')).rejects.toThrow(/changed since/);
  });

  it('two decisions at the same moment: exactly one wins', async () => {
    await make('alpha', 10);
    await make('arrived', 20, { curationPending: true });
    const a = await reviews.run('manager@example.test');
    const both = await Promise.allSettled([reviews.apply(a.id, 'one@example.test'), reviews.apply(a.id, 'two@example.test')]);
    expect(both.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect((both.find((r) => r.status === 'rejected') as PromiseRejectedResult).reason).toBeInstanceOf(ConflictException);

    await projects.update({ slug: 'arrived' }, { curationPending: true });
    const b = await reviews.run('manager@example.test');
    const mixed = await Promise.allSettled([reviews.apply(b.id, 'one@example.test'), reviews.dismiss(b.id, 'two@example.test')]);
    expect(mixed.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const final = await stored.findOneByOrFail({ id: b.id });
    const pending = (await projects.findOneByOrFail({ slug: 'arrived' })).curationPending;
    expect(final.status === 'applied' ? pending === false : pending === true).toBe(true);
  });

  it('a failure half-way leaves every project untouched and the proposal open', async () => {
    for (let i = 1; i <= 3; i += 1) await make(`p${i}`, i);
    await make('arrived', 4, { curationPending: true });
    const review = await reviews.run('manager@example.test');
    expect(review.proposal.renumbered).toBe(false);
    const broken = { ...review.proposal, sequence: review.proposal.sequence.map((r, i, all) => ({ ...r, sortOrder: i === all.length - 1 ? 99_999_999_999 : r.sortOrder + 1000 })) };
    await stored.update({ id: review.id }, { proposal: broken as never });
    const before = await state();
    await expect(reviews.apply(review.id, 'manager@example.test')).rejects.toBeDefined();
    expect(await state()).toBe(before);
    expect((await stored.findOneByOrFail({ id: review.id })).status).toBe('proposed');
  });

  it('dismissing records who and changes no project', async () => {
    await make('alpha', 10);
    await make('arrived', 20, { curationPending: true });
    const review = await reviews.run('manager@example.test');
    const before = await state();
    expect(await reviews.dismiss(review.id, 'manager@example.test')).toMatchObject({ status: 'dismissed', decidedBy: 'manager@example.test' });
    expect(await state()).toBe(before);
  });

  it('runs weekly, and sooner only for a newly pending project — never twice for the same state', async () => {
    await make('alpha', 10);
    const monday = new Date('2027-01-04T06:00:00Z');
    const day = 24 * 60 * 60 * 1000;
    const first = await reviews.check(monday);
    expect(first).toMatchObject({ trigger: 'schedule', status: 'proposed' });
    expect(first!.proposal.changes).toBe(false);
    expect(await reviews.check(new Date())).toBeNull();

    await make('arrived', 20, { curationPending: true });
    const before = await state();
    const early = await reviews.check(new Date());
    expect(early).toMatchObject({ trigger: 'pending' });
    expect(await reviews.check(new Date())).toBeNull();
    await reviews.dismiss(early!.id, 'manager@example.test');
    expect(await reviews.check(new Date())).toBeNull();
    expect(await state()).toBe(before);

    await stored.update({ trigger: 'schedule' }, { createdAt: new Date(Date.now() - 8 * day) });
    expect(await reviews.check(new Date())).toMatchObject({ trigger: 'schedule' });
    expect(await stored.countBy({ status: 'proposed' })).toBe(1);
    expect(await state()).toBe(before);

    const racing = await Promise.all([reviews.check(new Date()), reviews.check(new Date())]);
    expect(racing).toEqual([null, null]);
  });

  it('reads the whole portfolio every week even when nothing is pending, changes no order, and applying cannot act on advice', async () => {
    await reset();
    for (let i = 1; i <= 14; i += 1) await make(`placed-${String(i).padStart(2, '0')}`, i * 10);
    await projects.update({ slug: 'placed-14' }, { curationRatings: { visual: 5, significance: 5, strategic: 5 } });
    const before = await state();

    const weekly = (await reviews.check(new Date('2027-02-01T03:00:00Z')))!;
    expect(weekly.trigger).toBe('schedule');
    expect(weekly.proposal).toMatchObject({ version: 2, pending: 0, changes: false, coverage: { rated: 1, total: 14 } });
    expect(weekly.proposal.recommendations!.find((r) => r.title === 'placed-14')).toMatchObject({ kind: 'move-up', from: 14, to: 6 });
    expect(await state()).toBe(before);

    // Applying a proposal that only carries advice writes nothing to any project.
    await reviews.apply(weekly.id, 'manager@test.local');
    expect(await state()).toBe(before);

    // A rating changed by the office shows in the next reading; the order still does not move.
    await projects.update({ slug: 'placed-14' }, { curationRatings: null });
    const next = await reviews.run('manager@test.local');
    expect(next.proposal.recommendations!.some((r) => r.title === 'placed-14')).toBe(false);
    expect(next.proposal.coverage).toEqual({ rated: 0, total: 14, suggested: 0 });
    expect(await state()).toBe(before);
  });

  it('mixed portfolio: the pending project is placed by apply, the advised one stays where the office put it', async () => {
    await reset();
    for (let i = 1; i <= 14; i += 1) await make(`placed-${String(i).padStart(2, '0')}`, i * 10);
    await projects.update({ slug: 'placed-14' }, { curationRatings: { visual: 5, significance: 5, strategic: 5 } });
    await make('arrived', 150, { curationPending: true });
    const review = await reviews.run('manager@test.local');
    expect(review.proposal.recommendations!.find((r) => r.title === 'placed-14')).toMatchObject({ kind: 'move-up' });
    await reviews.apply(review.id, 'manager@test.local');
    const after = await projects.find({ order: { slug: 'ASC' } });
    expect(after.find((p) => p.slug === 'placed-14')).toMatchObject({ sortOrder: 140, curationRatings: { visual: 5, significance: 5, strategic: 5 } });
    expect(after.filter((p) => p.slug.startsWith('placed-')).map((p) => p.sortOrder)).toEqual(Array.from({ length: 14 }, (_, i) => (i + 1) * 10));
    expect(after.find((p) => p.slug === 'arrived')!.curationPending).toBe(false);
  });

  it('keeps the office ratings away from visitors, in lists and on a project page', async () => {
    await reset();
    await make('rated', 10, { curationRatings: { visual: 2, significance: 4 } });
    const [forVisitor] = (await service.findAll({ page: 1, pageSize: 10 } as never)).data;
    const [forStaff] = (await service.findAll({ page: 1, pageSize: 10 } as never, true)).data;
    expect('curationRatings' in forVisitor).toBe(false);
    expect(forStaff.curationRatings).toEqual({ visual: 2, significance: 4 });
    expect('curationRatings' in (await service.findBySlug('rated'))).toBe(false);
    expect((await service.findBySlug('rated', true)).curationRatings).toEqual({ visual: 2, significance: 4 });
    // An edit that does not mention ratings leaves them alone; an explicit null clears them.
    const id = (await projects.findOneByOrFail({ slug: 'rated' })).id;
    await service.update(id, { year: '2025' } as never);
    expect((await projects.findOneByOrFail({ id })).curationRatings).toEqual({ visual: 2, significance: 4 });
    await service.update(id, { curationRatings: null } as never);
    expect((await projects.findOneByOrFail({ id })).curationRatings).toBeNull();
  });

  it('card text is public and separate from the search description; suggestions stay internal and the form cannot write them', async () => {
    await reset();
    const suggestion = { visual: { score: 4, reason: 'Clear daylight photographs.' } };
    await make('carded', 10, { cardTitle: { en: 'Card name', ar: 'اسم البطاقة' }, cardSummary: { en: 'Card sentence.', ar: 'جملة البطاقة.' }, curationSuggested: suggestion });
    const original = (await projects.findOneByOrFail({ slug: 'carded' })).summary;

    const [forVisitor] = (await service.findAll({ page: 1, pageSize: 10 } as never)).data;
    expect(forVisitor).toMatchObject({ cardTitle: { en: 'Card name', ar: 'اسم البطاقة' }, cardSummary: { en: 'Card sentence.', ar: 'جملة البطاقة.' }, summary: original });
    expect('curationSuggested' in forVisitor).toBe(false);
    expect('curationSuggested' in (await service.findBySlug('carded'))).toBe(false);
    expect((await service.findBySlug('carded', true)).curationSuggested).toEqual(suggestion);

    // Rewriting the card sentence leaves the search description and the suggestion exactly as they were.
    const id = (await projects.findOneByOrFail({ slug: 'carded' })).id;
    await service.update(id, { cardSummary: { en: 'Rewritten.', ar: 'أعيدت كتابتها.' } } as never);
    const after = await projects.findOneByOrFail({ id });
    expect(after.summary).toEqual(original);
    expect(after.cardSummary).toEqual({ en: 'Rewritten.', ar: 'أعيدت كتابتها.' });
    expect(after.curationSuggested).toEqual(suggestion);
    expect(after.curationRatings ?? null).toBeNull();

    // A suggestion alone gives the weekly reading nothing to act on.
    const review = await reviews.run('manager@test.local');
    expect(review.proposal.coverage).toMatchObject({ rated: 0, suggested: 1 });
    expect((review.proposal.recommendations ?? []).filter((r: { kind: string }) => r.kind.startsWith('move'))).toEqual([]);
    expect((await projects.findOneByOrFail({ id })).sortOrder).toBe(10);
  });
});

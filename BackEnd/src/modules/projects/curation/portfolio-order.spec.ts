import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateProjectDto } from '../dto/create-project.dto';
import { assess, criteria, MOVE_MIN_GAP, nextPendingOrder, ORDER_MAX, OrderProject, publicOrder, RECOMMENDATION_CAP, review, stateHash } from './portfolio-order';

const NOW = new Date('2027-01-03T06:00:00Z');
let n = 0;
const project = (slug: string, sortOrder: number, extra: Partial<OrderProject> = {}): OrderProject => ({
  id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
  slug,
  title: { en: slug, ar: slug },
  sortOrder,
  curationPending: false,
  createdAt: new Date(Date.UTC(2026, 0, n)),
  sectors: [{ key: n % 2 ? 'residential' : 'hospitality' }],
  gallery: ['a', 'b', 'c', 'd', 'e', 'f'],
  cover: 'cover.webp',
  year: '2024',
  featured: false,
  ...extra,
});
const placed = (count: number) => Array.from({ length: count }, (_, i) => project(`p${i + 1}`, (i + 1) * 10));
const slugs = (rows: { slug: string }[]) => rows.map((r) => r.slug);

describe('portfolio ordering assessment', () => {
  it('shows placed projects by number and pending ones after them, whatever their number', () => {
    const list = [project('b', 20), project('new', 0, { curationPending: true }), project('a', 10)];
    expect(slugs(publicOrder(list))).toEqual(['a', 'b', 'new']);
  });

  it('proposes nothing when every project is placed, and keeps every number', () => {
    const list = placed(8);
    const proposal = assess(list, NOW);
    expect(proposal.changes).toBe(false);
    expect(proposal.renumbered).toBe(false);
    expect(slugs(proposal.sequence)).toEqual(slugs(list));
    expect(proposal.sequence.every((r) => r.sortOrder === r.from)).toBe(true);
  });

  it('never re-sorts placed projects, even when a later one would score higher', () => {
    const list = [project('old', 10, { year: '2015', gallery: [] }), project('rich', 20, { year: '2026', gallery: Array(30).fill('x'), featured: true })];
    expect(slugs(assess(list, NOW).sequence)).toEqual(['old', 'rich']);
  });

  it('suggests a place for a pending project below the first five, between its neighbours, and leaves the others alone', () => {
    const list = [...placed(8), project('new', 90, { curationPending: true, year: '2026', gallery: Array(30).fill('x'), featured: true })];
    const proposal = assess(list, NOW);
    const row = proposal.sequence.find((r) => r.slug === 'new')!;
    expect(row.position).toBeGreaterThan(5);
    expect(row.pending).toBe(true);
    expect(row.reason).toContain('New project');
    const before = proposal.sequence[row.position - 2];
    const after = proposal.sequence[row.position];
    expect(row.sortOrder).toBeGreaterThan(before.sortOrder);
    if (after) expect(row.sortOrder).toBeLessThan(after.sortOrder);
    expect(proposal.renumbered).toBe(false);
    expect(proposal.sequence.filter((r) => !r.pending).every((r) => r.sortOrder === r.from)).toBe(true);
    expect(proposal.changes).toBe(true);
  });

  it('puts a weak pending project at the end', () => {
    const list = [...placed(7), project('thin', 0, { curationPending: true, year: '2012', gallery: [] })];
    const proposal = assess(list, NOW);
    expect(proposal.sequence.at(-1)!.slug).toBe('thin');
    expect(proposal.sequence.at(-1)!.sortOrder).toBe(80);
  });

  it('renumbers everything in tens when there is no room between neighbours, and says so', () => {
    const tight = Array.from({ length: 7 }, (_, i) => project(`t${i + 1}`, i + 1));
    const proposal = assess([...tight, project('new', 0, { curationPending: true, year: '2026', gallery: Array(30).fill('x'), featured: true })], NOW);
    expect(proposal.renumbered).toBe(true);
    expect(proposal.sequence.map((r) => r.sortOrder)).toEqual(proposal.sequence.map((_, i) => (i + 1) * 10));
    expect(slugs(proposal.sequence.filter((r) => !r.pending))).toEqual(slugs(tight));
  });

  it('reports repeated numbers and renumbers them without changing what visitors see', () => {
    const a = project('a', 10);
    const b = project('b', 10);
    const proposal = assess([a, b, project('c', 20)], NOW);
    expect(proposal.flags.some((f) => f.kind === 'duplicate')).toBe(true);
    expect(slugs(proposal.sequence)).toEqual(slugs(publicOrder([a, b, project('c', 20)])).slice(0, 2).concat('c'));
    expect(proposal.renumbered).toBe(true);
  });

  it('flags three of one sector in a row, thin galleries and a missing cover near the top', () => {
    const list = placed(6).map((p, i) => ({ ...p, sectors: [{ key: i < 3 ? 'residential' : `s${i}` }] }));
    list[0].gallery = ['only'];
    list[1].cover = '';
    const kinds = assess(list, NOW).flags.map((f) => f.kind);
    expect(kinds).toEqual(expect.arrayContaining(['adjacency', 'imagery', 'cover']));
  });

  it('handles an empty portfolio and one where everything is pending', () => {
    expect(assess([], NOW)).toMatchObject({ count: 0, pending: 0, changes: false, sequence: [] });
    const all = [project('x', 0, { curationPending: true }), project('y', 0, { curationPending: true })];
    const proposal = assess(all, NOW);
    expect(proposal.sequence.map((r) => r.sortOrder)).toEqual([10, 20]);
  });

  it('gives the same answer for the same projects in any input order', () => {
    const list = [...placed(9), project('n1', 0, { curationPending: true }), project('n2', 0, { curationPending: true, year: '2026' })];
    const a = assess(list, NOW);
    const b = assess([...list].reverse(), NOW);
    expect(b).toEqual(a);
    expect(stateHash([...list].reverse())).toBe(stateHash(list));
  });

  it('state hash changes with a number, a pending mark or the set of projects', () => {
    const list = placed(3);
    const base = stateHash(list);
    expect(stateHash([{ ...list[0], sortOrder: 11 }, list[1], list[2]])).not.toBe(base);
    expect(stateHash([{ ...list[0], curationPending: true }, list[1], list[2]])).not.toBe(base);
    expect(stateHash(list.slice(0, 2))).not.toBe(base);
    expect(stateHash([{ ...list[0], title: { en: 'renamed', ar: 'x' } }, list[1], list[2]])).toBe(base);
  });

  it('a new arrival goes after the highest number and never past what the column holds', () => {
    expect(nextPendingOrder(350)).toBe(360);
    expect(nextPendingOrder(null)).toBe(10);
    expect(nextPendingOrder(ORDER_MAX)).toBe(ORDER_MAX);
    expect(nextPendingOrder(ORDER_MAX - 3)).toBe(ORDER_MAX);
  });
});

describe('whole-portfolio reading (advice only)', () => {
  const rate = (visual?: number, significance?: number, strategic?: number) => ({ curationRatings: { visual, significance, strategic } });
  const moves = (list: OrderProject[]) => review(list, 2027).recommendations.filter((r) => r.kind === 'move-up' || r.kind === 'move-down');

  it('uses an office rating where there is one and an estimate from data where there is not, and says which', () => {
    const p = project('x', 10, { gallery: Array(12).fill('i'), designCategories: [{ key: 'a' }, { key: 'b' }], ...rate(2) });
    const c = criteria(p, 2027);
    expect(c.values.visual).toBe(2); // the rating, not the 4 its twelve images would estimate
    expect(c.values.significance).toBe(3); // estimated from two design categories
    expect(c.rated).toBe(1);
    expect(criteria(project('y', 20, { curationRatings: { visual: 9, significance: 2.5 as never, strategic: null } }), 2027).rated).toBe(0);
  });

  it('never suggests a move from estimates alone, however far the data would put a project', () => {
    const list = placed(20);
    list[19] = project('rich', 200, { gallery: Array(40).fill('i'), featured: true, year: '2027', designCategories: [{ key: 'a' }, { key: 'b' }, { key: 'c' }, { key: 'd' }] });
    const out = review(list, 2027);
    expect(out.recommendations.filter((r) => r.kind.startsWith('move'))).toEqual([]);
    expect(out.coverage).toEqual({ rated: 0, total: 20, suggested: 0 });
  });

  it('suggests moving a highly rated project up and a poorly rated one down, never into or out of the first five', () => {
    const list = placed(20);
    list[18] = project('strong', 190, rate(5, 5, 5));
    list[7] = project('weak', 80, rate(1, 1, 1));
    list[1] = project('weak-but-chosen', 20, rate(1, 1, 1));
    const out = moves(list);
    const up = out.find((r) => r.title === 'strong')!;
    expect(up).toMatchObject({ kind: 'move-up', from: 19, to: 6, rated: 3 });
    expect(up.text).toContain('office ratings');
    expect(out.find((r) => r.title === 'weak')).toMatchObject({ kind: 'move-down', from: 8 });
    expect(out.find((r) => r.title === 'weak-but-chosen')).toBeUndefined();
    expect(out.every((r) => r.to! > 5)).toBe(true);
  });

  it('gives equally scored projects no reason to move past each other', () => {
    // Twelve projects, all rated alike: whatever their places, none is better than another.
    const list = Array.from({ length: 12 }, (_, i) => project(`same${i}`, (i + 1) * 10, rate(4, 4, 4)));
    expect(moves(list)).toEqual([]);
    // One clearly better project among them, placed last, is still suggested upwards.
    list[11] = project('better', 120, rate(5, 5, 5));
    expect(moves(list).map((r) => r.title)).toEqual(['better']);
  });

  it('ignores a gap smaller than the threshold', () => {
    const list = placed(20);
    list[5 + MOVE_MIN_GAP - 1] = project('near', (5 + MOVE_MIN_GAP) * 10, rate(5, 5, 5));
    expect(moves(list)).toEqual([]);
  });

  it('is the same whatever order the projects arrive in, and is capped', () => {
    const list = Array.from({ length: 40 }, (_, i) => project(`p${i}`, (i + 1) * 10, i >= 20 ? rate(5, 5, 5) : {}));
    const a = assess(list, NOW);
    const b = assess([...list].reverse(), NOW);
    expect(b.recommendations).toEqual(a.recommendations);
    expect(a.recommendations!.length).toBe(RECOMMENDATION_CAP);
    expect(a.version).toBe(2);
    expect(a.coverage).toEqual({ rated: 20, total: 40, suggested: 0 });
  });

  it('leaves pending projects out of the reading and proposes no change for placed ones', () => {
    const list = [...placed(12), project('new', 130, { curationPending: true, ...rate(5, 5, 5) })];
    list[11] = project('strong', 120, rate(5, 5, 5));
    const proposal = assess(list, NOW);
    expect(proposal.coverage).toEqual({ rated: 1, total: 12, suggested: 0 });
    expect(proposal.recommendations!.some((r) => r.title === 'new')).toBe(false);
    // The applyable part still only places the pending project: every placed project keeps its number.
    expect(proposal.sequence.filter((r) => !r.pending).every((r) => r.sortOrder === r.from)).toBe(true);
    expect(proposal.recommendations!.find((r) => r.title === 'strong')).toMatchObject({ kind: 'move-up', from: 12, to: 6 });
  });

  it('remarks on a one-sector opening, an absent sector and a poorly rated image in the first ten', () => {
    const list = Array.from({ length: 14 }, (_, i) => project(`p${i}`, (i + 1) * 10, { sectors: [{ key: i < 8 ? 'residential' : i < 10 ? 'work' : 'hospitality' }] }));
    list[2] = project('dim', 30, { sectors: [{ key: 'residential' }], ...rate(2) });
    const texts = review(list, 2027).recommendations.map((r) => r.text).join('\n');
    expect(texts).toContain('8 of the first 10 projects are residential');
    expect(texts).toContain('None of the first 10 projects is hospitality, although the portfolio has 4');
    expect(texts).toContain('dim is at 3 with an office visual rating of 2');
  });
});

describe('office ratings input', () => {
  const errors = async (curationRatings: unknown) =>
    (await validate(plainToInstance(CreateProjectDto, { curationRatings }), { skipMissingProperties: true, whitelist: true })).filter((e) => e.property === 'curationRatings').length;

  it('accepts whole numbers 1–5, a partial set, a cleared value and no ratings at all', async () => {
    expect(await errors({ visual: 1, significance: 5, strategic: 3 })).toBe(0);
    expect(await errors({ visual: 4 })).toBe(0);
    expect(await errors({ visual: null, strategic: 2 })).toBe(0);
    expect(await errors(null)).toBe(0);
  });

  it('refuses fractions, out-of-range numbers and text', async () => {
    expect(await errors({ visual: 2.5 })).toBe(1);
    expect(await errors({ significance: 0 })).toBe(1);
    expect(await errors({ strategic: 6 })).toBe(1);
    expect(await errors({ visual: 'high' })).toBe(1);
    expect(await errors('five')).toBe(1);
  });

  it('drops keys it does not know', async () => {
    const dto = plainToInstance(CreateProjectDto, { curationRatings: { visual: 3, secret: 1 } });
    await validate(dto, { whitelist: true });
    expect(dto.curationRatings).toEqual({ visual: 3 });
  });
});

describe('preliminary ratings (suggestions awaiting approval)', () => {
  const top = { visual: { score: 5, reason: 'r' }, significance: { score: 5, reason: 'r' }, strategic: { score: 5, reason: 'r' } };

  it('count for nothing until the office approves them: no rating, no move, only a count', () => {
    const list = placed(20);
    list[19] = project('suggested-high', 200, { curationSuggested: top });
    const bare = placed(20);
    bare[19] = project('suggested-high', 200);
    expect(criteria(list[19], 2027)).toEqual(criteria(bare[19], 2027));
    const out = review(list, 2027);
    expect(out.recommendations.filter((r) => r.kind.startsWith('move'))).toEqual([]);
    expect(out.coverage).toEqual({ rated: 0, total: 20, suggested: 1 });
  });

  it('once approved the same scores are ratings, and the suggestion is no longer counted as waiting', () => {
    const list = placed(20);
    list[19] = project('approved', 200, { curationSuggested: top, curationRatings: { visual: 5, significance: 5, strategic: 5 } });
    const out = review(list, 2027);
    expect(out.recommendations.some((r) => r.kind === 'move-up')).toBe(true);
    expect(out.coverage).toEqual({ rated: 1, total: 20, suggested: 0 });
  });

  it('an assessment never changes a placed project\'s number, with or without suggestions', () => {
    const list = placed(12).map((p, i) => ({ ...p, curationSuggested: i % 2 ? top : null }));
    const out = assess(list, NOW);
    expect(out.sequence.length).toBe(12);
    expect(out.sequence.every((r) => r.sortOrder === r.from)).toBe(true);
  });

  it('cannot be written through the project form: the server drops the field', async () => {
    const dto = plainToInstance(CreateProjectDto, { curationSuggested: top, cardTitle: { en: 'Name', ar: 'اسم' } });
    expect(await validate(dto, { whitelist: true, skipMissingProperties: true })).toEqual([]);
    expect('curationSuggested' in dto).toBe(false);
    expect(dto.cardTitle).toEqual({ en: 'Name', ar: 'اسم' });
  });
});

describe('card text input', () => {
  // Validated the way the server does it (nothing skipped); only the card fields' own errors are read.
  const errors = async (body: object) =>
    (await validate(plainToInstance(CreateProjectDto, body), { whitelist: true })).map((e) => e.property).filter((name) => name.startsWith('card'));

  it('accepts a name and a sentence in both languages, or none', async () => {
    expect(await errors({ cardTitle: { en: 'A', ar: 'أ' }, cardSummary: { en: 'B', ar: 'ب' } })).toEqual([]);
    expect(await errors({ cardTitle: null, cardSummary: null })).toEqual([]);
    expect(await errors({})).toEqual([]);
  });

  it('refuses anything that is not text in both languages', async () => {
    expect(await errors({ cardTitle: { en: 'only english' } })).toEqual(['cardTitle']);
    expect(await errors({ cardSummary: { en: 1, ar: 'ب' } })).toEqual(['cardSummary']);
  });
});

describe('missing content', () => {
  it('names a published project with no description or specifications, and writes nothing for it', () => {
    const list = placed(6).map((p) => ({ ...p, description: [{}], specs: [{}] }));
    list[2] = { ...list[2], title: { en: 'SBC — Commercial Office', ar: 'SBC' }, description: [], specs: [] };
    list[4] = { ...list[4], specs: [] };
    const flags = assess(list, NOW).flags.filter((f) => f.kind === 'content');
    expect(flags.map((f) => [f.positions, f.text])).toEqual([
      [[3], 'SBC — Commercial Office has no description and no specifications. Its page and card can only say what its title says.'],
      [[5], 'p5 has no specifications. Its page and card can only say what its title says.'],
    ]);
  });

  it('says nothing when the caller did not load those fields', () => {
    expect(assess(placed(6), NOW).flags.filter((f) => f.kind === 'content')).toEqual([]);
  });
});

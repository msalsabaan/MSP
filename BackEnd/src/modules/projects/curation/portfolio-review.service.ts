import { ConflictException, Injectable, Logger, NotFoundException, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { PortfolioOrderReview, ReviewTrigger } from '../entities/portfolio-order-review.entity';
import { Project, ProjectStatus } from '../entities/project.entity';
import { assess, stateHash } from './portfolio-order';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const CHECK_MS = 60 * 60 * 1000;
/** One assessment, application or dismissal at a time, across instances. */
const LOCK_KEY = 770_210_31;

/**
 * Weekly ordering assessment. It writes proposals and nothing else; the order
 * on the website changes only through apply(), called by a content manager.
 */
@Injectable()
export class PortfolioReviewService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(PortfolioReviewService.name);
  private timers: NodeJS.Timeout[] = [];
  private checking = false;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(PortfolioOrderReview) private readonly reviews: Repository<PortfolioOrderReview>,
  ) {}

  // ---------------------------------------------------------------- schedule

  get scheduleActive(): boolean {
    return process.env.PORTFOLIO_REVIEW_SCHEDULE !== 'off' && process.env.NODE_ENV !== 'test';
  }

  onApplicationBootstrap(): void {
    if (!this.scheduleActive) {
      this.logger.log('Portfolio ordering assessment schedule is off.');
      return;
    }
    const first = setTimeout(() => void this.check(), Number(process.env.PORTFOLIO_REVIEW_FIRST_CHECK_MS ?? 3 * 60_000));
    const every = setInterval(() => void this.check(), CHECK_MS);
    first.unref();
    every.unref();
    this.timers = [first, every];
  }

  onApplicationShutdown(): void {
    this.timers.forEach((t) => clearTimeout(t));
    this.timers = [];
  }

  /** Runs an assessment when one is due. Safe to call at any time, from any instance. */
  async check(now = new Date()): Promise<PortfolioOrderReview | null> {
    if (this.checking) return null;
    this.checking = true;
    try {
      return await this.dataSource.transaction(async (m) => {
        await this.lock(m);
        const trigger = await this.due(m, now);
        return trigger ? this.write(m, trigger, '', now) : null;
      });
    } catch (err) {
      this.logger.error(`Portfolio ordering assessment failed: ${(err as Error).message}`);
      return null;
    } finally {
      this.checking = false;
    }
  }

  /** Weekly, or sooner when a project is pending curation and no assessment has seen the current state. */
  private async due(m: EntityManager, now: Date): Promise<ReviewTrigger | null> {
    const [scheduled] = await m.find(PortfolioOrderReview, { where: { trigger: 'schedule' }, order: { createdAt: 'DESC' }, take: 1 });
    if (!scheduled || now.getTime() - new Date(scheduled.createdAt).getTime() >= WEEK_MS) return 'schedule';
    const projects = await this.published(m);
    if (!projects.some((p) => p.curationPending)) return null;
    const [latest] = await m.find(PortfolioOrderReview, { order: { createdAt: 'DESC' }, take: 1 });
    return latest?.stateHash === stateHash(projects) ? null : 'pending';
  }

  // ---------------------------------------------------------------- admin

  async latest(): Promise<{ review: PortfolioOrderReview | null; stale: boolean; scheduleActive: boolean }> {
    const [review] = await this.reviews.find({ order: { createdAt: 'DESC' }, take: 1 });
    const stale = !!review && review.status === 'proposed' && review.stateHash !== stateHash(await this.published(this.dataSource.manager));
    return { review: review ?? null, stale, scheduleActive: this.scheduleActive };
  }

  run(by: string): Promise<PortfolioOrderReview> {
    return this.dataSource.transaction(async (m) => {
      await this.lock(m);
      return this.write(m, 'manual', by, new Date());
    });
  }

  /**
   * Writes the proposed numbers and takes placed projects out of pending
   * curation — all of it or none of it, once, and only while the projects are
   * exactly as the proposal saw them.
   */
  apply(id: string, by: string): Promise<PortfolioOrderReview> {
    return this.dataSource.transaction(async (m) => {
      await this.lock(m);
      const review = await this.open(m, id);
      const projects = await m.find(Project, { where: { status: ProjectStatus.Published }, lock: { mode: 'pessimistic_write' } });
      if (stateHash(projects) !== review.stateHash)
        throw new ConflictException('The projects have changed since this proposal was made. Run the assessment again.');
      const byId = new Map(projects.map((p) => [p.id, p]));
      for (const row of review.proposal.sequence) {
        const p = byId.get(row.id);
        if (!p) throw new ConflictException('The projects have changed since this proposal was made. Run the assessment again.');
        if (p.sortOrder !== row.sortOrder || p.curationPending)
          await m.update(Project, { id: p.id }, { sortOrder: row.sortOrder, curationPending: false });
      }
      Object.assign(review, { status: 'applied', decidedBy: by, decidedAt: new Date() });
      return m.save(review);
    });
  }

  dismiss(id: string, by: string): Promise<PortfolioOrderReview> {
    return this.dataSource.transaction(async (m) => {
      await this.lock(m);
      const review = await this.open(m, id);
      Object.assign(review, { status: 'dismissed', decidedBy: by, decidedAt: new Date() });
      return m.save(review);
    });
  }

  // ---------------------------------------------------------------- internals

  private async lock(m: EntityManager): Promise<void> {
    await m.query('SELECT pg_advisory_xact_lock($1)', [LOCK_KEY]);
  }

  private published(m: EntityManager): Promise<Project[]> {
    return m.find(Project, { where: { status: ProjectStatus.Published } });
  }

  /** A proposal that can still be decided; anything else is refused. */
  private async open(m: EntityManager, id: string): Promise<PortfolioOrderReview> {
    const review = await m.findOne(PortfolioOrderReview, { where: { id }, lock: { mode: 'pessimistic_write' } });
    if (!review) throw new NotFoundException('Assessment not found');
    if (review.status !== 'proposed') throw new ConflictException(`This proposal was already ${review.status}.`);
    return review;
  }

  /** At most one open proposal: writing a new one closes the older ones. */
  private async write(m: EntityManager, trigger: ReviewTrigger, by: string, now: Date): Promise<PortfolioOrderReview> {
    const projects = await this.published(m);
    await m.update(PortfolioOrderReview, { status: 'proposed' }, { status: 'superseded' });
    return m.save(m.create(PortfolioOrderReview, { trigger, requestedBy: by, stateHash: stateHash(projects), proposal: assess(projects, now), status: 'proposed', decidedAt: null }));
  }
}

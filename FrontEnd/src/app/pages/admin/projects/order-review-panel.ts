import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, output, signal } from '@angular/core';
import { AdminApi } from '../../../core/services/admin-api.service';

interface Row {
  id: string;
  title: string;
  position: number;
  from: number;
  sortOrder: number;
  pending: boolean;
  reason?: string;
}
interface Review {
  id: string;
  createdAt: string;
  trigger: 'schedule' | 'pending' | 'manual';
  status: 'proposed' | 'applied' | 'dismissed' | 'superseded';
  decidedBy: string;
  decidedAt: string | null;
  proposal: {
    count: number;
    pending: number;
    renumbered: boolean;
    changes: boolean;
    sequence: Row[];
    flags: { text: string }[];
    /** Since version 2. Advice only: nothing here is applied by the buttons below. */
    recommendations?: { kind: string; id?: string; text: string }[];
    coverage?: { rated: number; total: number; suggested?: number };
  };
}
interface Latest {
  review: Review | null;
  stale: boolean;
  scheduleActive: boolean;
}

const TRIGGER = { schedule: 'weekly check', pending: 'a new project arrived', manual: 'run by hand' } as const;

/**
 * The weekly ordering assessment, as the office sees it. It only ever shows a
 * suggestion; the Projects page changes when someone presses Apply here, or
 * edits a Display order by hand.
 */
@Component({
  selector: 'app-order-review-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe],
  template: `
    <section class="mt-8 border border-hairline p-5" aria-labelledby="order-review-title">
      <div class="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="order-review-title" class="font-display text-lg font-medium text-ink">Ordering assessment</h2>
        <p class="text-xs text-muted">
          {{ latest()?.scheduleActive ? 'Runs by itself once a week and when a new project arrives.' : 'The weekly schedule is off on this server.' }}
          It suggests; it never changes the Projects page.
        </p>
      </div>

      @if (loading()) {
        <p class="mt-4 text-sm text-muted">Loading…</p>
      } @else if (review(); as r) {
        <p class="mt-4 text-sm text-ink">
          {{ r.createdAt | date: 'd MMM y, HH:mm' }} · {{ triggers[r.trigger] }} ·
          @switch (r.status) {
            @case ('proposed') { <strong class="font-medium">waiting for your decision</strong> }
            @case ('applied') { applied by {{ r.decidedBy }} }
            @case ('dismissed') { dismissed by {{ r.decidedBy }} }
            @default { replaced by a newer assessment }
          }
        </p>

        @if (r.status === 'proposed') {
          @if (latest()?.stale) {
            <p class="mt-3 text-sm text-ink" role="status">
              The projects have changed since this was made, so it can no longer be applied. Run it again.
            </p>
          }
          @if (!r.proposal.changes) {
            <p class="mt-3 text-sm text-muted">No change proposed: every project has its place.</p>
          } @else {
            @if (r.proposal.renumbered) {
              <p class="mt-3 text-sm text-ink">
                There is no room between the current numbers, so applying gives every project a new number (10, 20, 30…).
                Projects that already have a place keep their order.
              </p>
            }
            <table class="mt-4 w-full text-start text-sm">
              <caption class="sr-only">Proposed changes to the display order</caption>
              <thead>
                <tr class="border-b border-hairline text-xs text-muted">
                  <th scope="col" class="py-2 text-start font-normal">Project</th>
                  <th scope="col" class="py-2 text-start font-normal">Place</th>
                  <th scope="col" class="py-2 text-start font-normal">Display order</th>
                  <th scope="col" class="py-2 text-start font-normal">Why</th>
                </tr>
              </thead>
              <tbody>
                @for (row of changed(); track row.id) {
                  <tr class="border-b border-hairline/60 align-top">
                    <td class="py-2 pe-4 text-ink">{{ row.title }}</td>
                    <td class="py-2 pe-4 whitespace-nowrap font-mono text-xs text-ink">{{ row.position }} of {{ r.proposal.count }}</td>
                    <td class="py-2 pe-4 whitespace-nowrap font-mono text-xs text-ink">{{ row.from }} → {{ row.sortOrder }}</td>
                    <td class="py-2 text-muted">{{ row.reason ?? 'Renumbered only; its place does not change.' }}</td>
                  </tr>
                }
              </tbody>
            </table>
            @if (hiddenRenumbers() > 0) {
              <p class="mt-2 text-xs text-muted">…and {{ hiddenRenumbers() }} more projects renumbered without changing place.</p>
            }
          }
        }

        @if (r.proposal.coverage; as c) {
          <h3 class="mt-5 text-xs text-muted">The whole portfolio (advice only: to act on it, edit a project's Display order)</h3>
          @if (r.proposal.recommendations?.length) {
            <ul class="mt-2 list-disc ps-5 text-sm text-ink" data-recommendations>
              @for (rec of r.proposal.recommendations; track rec.text) {
                <li>{{ rec.text }}</li>
              }
            </ul>
          } @else {
            <p class="mt-2 text-sm text-muted">Nothing to recommend from the ratings and data available.</p>
          }
          <p class="mt-2 text-xs text-muted" data-coverage>
            {{ c.rated }} of {{ c.total }} placed projects have office ratings.
            @if (c.rated < c.total) {
              A project without ratings is never suggested for a move: images and dates alone do not show design quality.
            }
            @if (c.suggested) {
              {{ c.suggested }} more have preliminary ratings waiting for your approval in the project form; until approved they count for nothing here.
            }
          </p>
        }

        @if (r.proposal.flags.length) {
          <h3 class="mt-5 text-xs text-muted">Worth a look (nothing is changed for these)</h3>
          <ul class="mt-2 list-disc ps-5 text-sm text-ink">
            @for (flag of r.proposal.flags; track flag.text) {
              <li>{{ flag.text }}</li>
            }
          </ul>
        }
      } @else {
        <p class="mt-4 text-sm text-muted">No assessment has run yet.</p>
      }

      @if (error()) {
        <p class="mt-4 text-sm text-red-600" role="alert">{{ error() }}</p>
      }

      <div class="mt-5 flex flex-wrap gap-5">
        @if (review()?.status === 'proposed') {
          <button type="button" class="act" [disabled]="busy() || latest()?.stale || !review()?.proposal?.changes" (click)="decide('apply')">
            Apply to the Projects page
          </button>
          <button type="button" class="act" [disabled]="busy()" (click)="decide('dismiss')">Dismiss</button>
        }
        <button type="button" class="act" [disabled]="busy()" (click)="run()">Run the assessment now</button>
      </div>
    </section>
  `,
  styles: `
    .act {
      padding-block: 0.5rem;
      color: var(--ink);
      font-family: var(--font-mono);
      font-size: 0.75rem;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      text-decoration: underline;
      text-underline-offset: 0.35em;
    }
    .act:hover:not(:disabled) {
      color: var(--accent);
    }
    .act:disabled {
      opacity: 0.45;
      cursor: not-allowed;
      text-decoration: none;
    }
    .act:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 3px;
    }
  `,
})
export class OrderReviewPanel implements OnInit {
  private readonly admin = inject(AdminApi);
  private readonly path = 'portfolio-reviews';

  /** The display order on the site changed: the list beside this panel is out of date. */
  readonly applied = output<void>();

  protected readonly triggers = TRIGGER;
  protected readonly latest = signal<Latest | null>(null);
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly review = computed(() => this.latest()?.review ?? null);

  private readonly rows = computed(() => this.review()?.proposal.sequence ?? []);
  /** New placements first-class; plain renumbering is summarised after the first few. */
  protected readonly changed = computed(() => {
    const placed = this.rows().filter((r) => r.pending);
    const renumbered = this.rows().filter((r) => !r.pending && r.sortOrder !== r.from);
    return [...placed, ...renumbered.slice(0, 5)];
  });
  protected readonly hiddenRenumbers = computed(
    () => Math.max(0, this.rows().filter((r) => !r.pending && r.sortOrder !== r.from).length - 5),
  );

  ngOnInit(): void {
    this.load();
  }

  /** Called by the page after a project is saved, so "stale" is never out of date. */
  load(): void {
    this.admin.getRaw<Latest>(`${this.path}/latest`).subscribe({
      next: (latest) => {
        this.latest.set(latest);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.fail(err, 'The assessment could not be loaded.');
      },
    });
  }

  protected run(): void {
    this.send(`${this.path}/run`, false);
  }

  protected decide(action: 'apply' | 'dismiss'): void {
    const id = this.review()?.id;
    if (id) this.send(`${this.path}/${id}/${action}`, action === 'apply');
  }

  private send(path: string, changesSite: boolean): void {
    this.busy.set(true);
    this.error.set(null);
    this.admin.create<unknown>(path, {}).subscribe({
      next: () => {
        this.busy.set(false);
        this.load();
        if (changesSite) this.applied.emit();
      },
      error: (err) => {
        this.busy.set(false);
        this.fail(err, 'That did not go through. Nothing was changed.');
        this.load();
      },
    });
  }

  private fail(err: { error?: { message?: string | string[] } }, fallback: string): void {
    const message = err?.error?.message;
    this.error.set(Array.isArray(message) ? message.join(', ') : (message ?? fallback));
  }
}

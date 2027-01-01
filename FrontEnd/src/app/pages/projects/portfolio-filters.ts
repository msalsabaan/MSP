import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterRenderEffect, inject, input, viewChildren } from '@angular/core';
import { COPY, Portfolio } from './portfolio-store';

/**
 * The two filter axes as plain text controls. A pressed control is marked by
 * weight of colour and an underline, never by colour alone, and one that would
 * leave the page empty is disabled rather than hidden so the row never jumps.
 */
@Component({
  selector: 'app-portfolio-filters',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let s = store();
    <div class="pf" [class.pf--dark]="tone() === 'dark'">
      <div #row class="pf-row" role="group" (scroll)="edges($event.currentTarget)" (focusin)="focused($event.currentTarget, $event.target)" [attr.aria-label]="s.i18n.pick(copy.fieldGroup)">
        <button type="button" class="pf-btn" [attr.aria-pressed]="s.field() === null" (click)="s.setField(null)">
          {{ s.i18n.pick(copy.allFields) }}
        </button>
        @for (term of s.fields(); track term.key) {
          <button
            type="button"
            class="pf-btn"
            [attr.aria-pressed]="s.field() === term.key"
            [disabled]="s.fieldCount(term.key) === 0"
            (click)="s.setField(term.key)"
          >
            {{ s.i18n.pick(term) }}
            @if (counts()) {
              <span class="pf-n" dir="ltr">{{ s.fieldCount(term.key) }}</span>
            }
          </button>
        }
      </div>
      <div #row class="pf-row" role="group" (scroll)="edges($event.currentTarget)" (focusin)="focused($event.currentTarget, $event.target)" [attr.aria-label]="s.i18n.pick(copy.sectorGroup)">
        <button type="button" class="pf-btn" [attr.aria-pressed]="s.sector() === null" (click)="s.setSector(null)">
          {{ s.i18n.pick(copy.allSectors) }}
        </button>
        @for (term of s.sectors(); track term.key) {
          <button
            type="button"
            class="pf-btn"
            [attr.aria-pressed]="s.sector() === term.key"
            [disabled]="s.sectorCount(term.key) === 0"
            (click)="s.setSector(term.key)"
          >
            {{ s.i18n.pick(term) }}
            @if (counts()) {
              <span class="pf-n" dir="ltr">{{ s.sectorCount(term.key) }}</span>
            }
          </button>
        }
      </div>
      <p class="pf-status" role="status">
        {{ s.i18n.pick(copy.shown) }}: <span dir="ltr">{{ shown() ?? s.items().length }} / {{ s.all().length }}</span>
      </p>
    </div>
  `,
  styles: `
    .pf {
      --pf-text: color-mix(in srgb, var(--ink) 70%, var(--bg));
      --pf-strong: var(--ink);
      --pf-off: color-mix(in srgb, var(--ink) 38%, var(--bg));
      display: grid;
      gap: 0.125rem;
    }
    .pf--dark {
      --pf-text: color-mix(in srgb, var(--on-band) 82%, var(--band));
      --pf-strong: var(--on-band);
      --pf-off: color-mix(in srgb, var(--on-band) 45%, var(--band));
    }
    .pf-row {
      display: flex;
      flex-wrap: wrap;
      column-gap: 1.5rem;
      row-gap: 0.25rem;
    }
    .pf-btn {
      min-block-size: 2.75rem;
      padding: 0;
      border: 0;
      background: none;
      color: var(--pf-text);
      font: inherit;
      font-size: 0.9375rem;
      cursor: pointer;
      text-decoration: underline transparent;
      text-underline-offset: 0.45em;
      text-decoration-thickness: 1px;
      transition:
        color 160ms ease-out,
        text-decoration-color 160ms ease-out;
    }
    .pf-btn:hover:not(:disabled) {
      color: var(--pf-strong);
    }
    .pf-btn[aria-pressed='true'] {
      color: var(--pf-strong);
      text-decoration-color: var(--accent);
      text-decoration-thickness: 2px;
    }
    .pf-btn:disabled {
      color: var(--pf-off);
      cursor: not-allowed;
    }
    .pf-btn:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 4px;
    }
    .pf-n {
      margin-inline-start: 0.3em;
      font-family: var(--font-mono);
      font-size: 0.75rem;
      font-variant-numeric: tabular-nums;
    }
    /* Phones: each axis is one swipeable line instead of two or three wrapped
       ones, so the first building is not pushed off the opening screen. The
       fade says there is more; every control is still a real, focusable button. */
    @media (max-width: 639.98px) {
      .pf-row {
        flex-wrap: nowrap;
        overflow-x: auto;
        scrollbar-width: none;
        overscroll-behavior-x: contain;
        /* A fade only on a side that really has more to show. */
        --pf-before: 0px;
        --pf-after: 1.5rem;
        mask-image: linear-gradient(to right, transparent, #000 var(--pf-before), #000 calc(100% - var(--pf-after)), transparent);
      }
      :host-context(html[dir='rtl']) .pf-row {
        mask-image: linear-gradient(to left, transparent, #000 var(--pf-before), #000 calc(100% - var(--pf-after)), transparent);
      }
      .pf-row.has-before {
        --pf-before: 1.5rem;
      }
      .pf-row.at-end {
        --pf-after: 0px;
      }
      .pf-row::-webkit-scrollbar {
        display: none;
      }
      .pf-btn {
        flex: none;
        white-space: nowrap;
      }
      .pf-btn:focus-visible {
        outline-offset: -3px;
      }
    }
    .pf-status {
      margin: 0;
      color: var(--pf-text);
      font-size: 0.8125rem;
    }
  `,
})
export class PortfolioFilters {
  /** Rows actually on screen, when the page narrows the list further (search). Defaults to the filtered count. */
  readonly shown = input<number | null>(null);
  readonly store = input.required<Portfolio>();
  readonly tone = input<'light' | 'dark'>('light');
  /** Whether each term shows how many projects it would leave. */
  readonly counts = input(true);
  protected readonly copy = COPY;
  private readonly rows = viewChildren<ElementRef<HTMLElement>>('row');

  constructor() {
    // On phones each axis is one swipeable line. The chosen term — including one
    // restored from the address — is brought into view, never left off-screen.
    afterRenderEffect(() => {
      const s = this.store();
      s.field();
      s.sector();
      s.fields();
      s.sectors();
      this.resize?.disconnect();
      for (const ref of this.rows()) {
        this.settle(ref.nativeElement);
        // The same check again whenever the line changes width (rotation, window resize).
        this.resize?.observe(ref.nativeElement);
      }
    });
    inject(DestroyRef).onDestroy(() => this.resize?.disconnect());
  }

  private readonly resize =
    typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver((entries) => entries.forEach((entry) => this.settle(entry.target as HTMLElement)));

  /** What each line was last settled for, so a re-run does not pull the line away from where the visitor moved it. */
  private readonly settled = new WeakMap<HTMLElement, string>();

  private settle(row: HTMLElement): void {
    const pressed = row.querySelector<HTMLElement>('[aria-pressed="true"]');
    const state = `${pressed?.textContent ?? ''}|${row.clientWidth}|${row.scrollWidth}`;
    if (this.settled.get(row) !== state) {
      this.settled.set(row, state);
      // A control the visitor is on with the keyboard comes first; otherwise the selected one.
      const focused = document.activeElement instanceof HTMLElement && row.contains(document.activeElement) ? document.activeElement : null;
      this.reveal(row, focused ?? pressed);
    }
    this.edges(row);
  }

  /** After the browser's own focus handling has finished (a scroll set during it is discarded). */
  protected focused(row: EventTarget | null, target: EventTarget | null): void {
    if (row instanceof HTMLElement) requestAnimationFrame(() => this.reveal(row, target));
  }

  /** Scrolls a swipeable line just enough that the given control is clear of both faded edges. */
  protected reveal(row: HTMLElement, target: EventTarget | null): void {
    if (!(target instanceof HTMLElement) || row.scrollWidth <= row.clientWidth + 1) return;
    const a = target.getBoundingClientRect();
    const b = row.getBoundingClientRect();
    if (a.left < b.left + 28 || a.right > b.right - 28) row.scrollLeft += a.left - b.left - (b.width - a.width) / 2;
    this.edges(row);
  }

  /** Marks which sides of a swipeable line still hide controls (scrollLeft is negative in RTL). */
  protected edges(row: EventTarget | null): void {
    if (!(row instanceof HTMLElement)) return;
    const moved = Math.abs(row.scrollLeft);
    row.classList.toggle('has-before', moved > 2);
    row.classList.toggle('at-end', moved + row.clientWidth >= row.scrollWidth - 2);
  }
}

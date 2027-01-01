import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Project } from '../../core/data/projects';
import { publishedSectorPages } from '../../core/data/sector-pages';
import { ApiService } from '../../core/services/api.service';
import { SeoService } from '../../core/services/seo.service';
import { AssetPipe } from '../../shared/pipes/asset.pipe';
import { LocPipe } from '../../shared/pipes/loc.pipe';
import { SrcsetPipe } from '../../shared/pipes/srcset.pipe';
import { Container } from '../../shared/ui/container/container';
import { Cta } from '../home/sections/cta/cta';
import { PortfolioFilters } from './portfolio-filters';
import { COPY, L, PortfolioItem, providePortfolio } from './portfolio-store';

/** Rows of two, in the given order; an odd count leaves the last project alone. */
export function pairs<T>(items: readonly T[]): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2));
  return rows;
}

/** The first gallery image that is not the cover: the second view shown on hover. */
export function secondView(project: { cover: string; gallery?: readonly string[] }): string | null {
  return project.gallery?.find((src) => !!src && src !== project.cover) ?? null;
}

const SIZES = '(min-width: 1200px) 680px, (min-width: 768px) 56vw, 92vw';

/**
 * Projects index: heading, filters, then every project in the office's display
 * order, two to a row. Both buildings of a row stand at one height and each
 * takes a share of the row equal to its own proportion, so neither is cropped.
 * A project is an image, its name, a quiet line of facts and one sentence.
 */
@Component({
  selector: 'app-projects',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, RouterLink, Container, Cta, PortfolioFilters, AssetPipe, LocPipe, SrcsetPipe],
  template: `
    <ng-template #card let-item let-eager="eager">
      <article class="c" (pointerenter)="arm(item, $event)">
        <div class="c-frame" [style.aspect-ratio]="item.ratio">
          @if (item.project.cover) {
            <img
              class="c-img"
              [attr.srcset]="item.project.cover | srcset"
              [attr.sizes]="sizes"
              [src]="item.project.cover | asset"
              alt=""
              decoding="async"
              [attr.loading]="eager ? 'eager' : 'lazy'"
              [attr.fetchpriority]="eager ? 'high' : null"
            />
            @if (seconds().get(item.project.slug); as src) {
              <img
                class="c-img c-img--second"
                [attr.srcset]="src | srcset"
                [attr.sizes]="sizes"
                [src]="src | asset"
                alt=""
                decoding="async"
                (load)="ready($event)"
              />
            }
          } @else {
            <span class="c-none">{{ s.i18n.pick(copy.noCover) }}</span>
          }
        </div>
        <div class="c-cap">
          <h2 class="c-name">
            <a [routerLink]="['/projects', item.project.slug] | loc" (focus)="arm(item)">{{ s.i18n.pick(item.name) }}</a>
          </h2>
          <p class="c-meta">{{ meta(item) }}</p>
          <p class="c-sum">{{ s.i18n.pick(item.summary) }}</p>
        </div>
      </article>
    </ng-template>

    <div class="r">
      <header class="r-head">
        <app-container>
          <div class="r-head-grid">
            <h1 class="r-title">{{ s.i18n.pick(copy.title) }}</h1>
            <p class="r-intro">{{ s.i18n.pick(copy.intro) }}</p>
          </div>
          @if (sectorPages().length) {
            <nav class="r-sectors" [attr.aria-label]="s.i18n.pick(bySector)">
              <span class="r-sectors-label">{{ s.i18n.pick(bySector) }}</span>
              @for (sp of sectorPages(); track sp.slug) {
                <a [routerLink]="['/projects', 'sector', sp.slug] | loc">{{ s.i18n.pick(sp.title) }}</a>
              }
            </nav>
          }
          <app-portfolio-filters [store]="s" [counts]="false" />
        </app-container>
      </header>

      <section class="r-body">
        <app-container>
          @if (s.loading()) {
            <div class="sk-grid" aria-hidden="true">
              @for (i of skeletons; track i) {
                <div>
                  <div class="c-frame" style="aspect-ratio: 3 / 2"></div>
                  <div class="sk"></div>
                </div>
              }
            </div>
          } @else if (s.failed()) {
            <p class="r-state" role="alert">
              {{ s.i18n.pick(copy.failed) }}
              <button type="button" class="r-link" (click)="s.retry()">{{ s.i18n.pick(copy.retry) }}</button>
            </p>
          } @else if (s.items().length === 0) {
            <p class="r-state">
              {{ s.i18n.pick(copy.empty) }}
              <button type="button" class="r-link" (click)="s.clear()">{{ s.i18n.pick(copy.clear) }}</button>
            </p>
          } @else {
            <div class="rows">
              @for (row of rows(); track row[0].project.slug; let r = $index) {
                <div class="row" [class.row--single]="row.length === 1">
                  @for (item of row; track item.project.slug) {
                    <div class="row-cell" [style.flex-grow]="item.ratio">
                      <ng-container [ngTemplateOutlet]="card" [ngTemplateOutletContext]="{ $implicit: item, eager: r === 0 }" />
                    </div>
                  }
                </div>
              }
            </div>
          }
        </app-container>
      </section>

      <app-cta />
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .r {
      --r-meta: color-mix(in srgb, var(--ink) 64%, var(--bg));
      --r-text: color-mix(in srgb, var(--ink) 76%, var(--bg));
      --r-tint: color-mix(in srgb, var(--ink) 6%, var(--bg));
      --r-gap: clamp(1.25rem, 2.4vw, 2rem);
      --r-row: clamp(2.75rem, 5vw, 4.25rem);
    }

    /* ── Heading ─────────────────────────────────────────── */
    .r-head {
      padding-block: clamp(2.5rem, 6vw, 4.5rem) 0.75rem;
    }
    .r-head-grid {
      display: grid;
      gap: 0.75rem 3rem;
      align-items: end;
      margin-block-end: 0.875rem;
      padding-block-end: clamp(1.5rem, 3vw, 2.25rem);
      border-block-end: 1px solid var(--hairline);
    }
    @media (min-width: 768px) {
      .r-head-grid {
        grid-template-columns: minmax(0, 1fr) minmax(0, 24rem);
      }
    }
    .r-title {
      margin: 0;
      color: var(--ink);
      font-family: var(--font-display);
      font-size: clamp(2rem, 1.6rem + 1.6vw, 2.75rem);
      font-weight: 500;
      line-height: 1.1;
      letter-spacing: -0.025em;
    }
    .r-intro {
      margin: 0;
      color: var(--r-text);
      font-size: 1rem;
      line-height: 1.6;
    }

    /* Links to the sector collections that have their own page. */
    .r-sectors {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 0.25rem 1.25rem;
      margin-block-end: 0.5rem;
      font-size: 0.875rem;
      line-height: 1.6;
    }
    .r-sectors-label {
      color: var(--r-meta);
    }
    .r-sectors a {
      display: inline-block;
      padding-block: 0.375rem;
      color: var(--ink);
      text-decoration: underline;
      text-decoration-color: var(--hairline);
      text-underline-offset: 0.3em;
    }

    .r-body {
      padding-block: clamp(1.5rem, 3vw, 2.5rem) clamp(4rem, 8vw, 7rem);
    }
    .r-state {
      margin: 0;
      padding-block: 4rem;
      color: var(--r-text);
    }
    .r-link {
      margin-inline-start: 0.75rem;
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      text-decoration: underline;
      cursor: pointer;
    }
    .r-link:focus-visible,
    .r-sectors a:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 4px;
    }

    /* ── Rows of two ─────────────────────────────────────── */
    .rows {
      display: grid;
      gap: clamp(3rem, 6vw, 5rem);
    }
    .row {
      display: flex;
      flex-direction: column;
      gap: var(--r-row);
    }
    .row-cell {
      min-inline-size: 0;
    }
    @media (min-width: 768px) {
      .row {
        flex-direction: row;
        align-items: flex-start;
        gap: var(--r-gap);
      }
      .row-cell {
        flex-basis: 0;
        flex-shrink: 1;
      }
      .row--single .row-cell {
        flex: none;
        inline-size: min(100%, 44rem);
      }
    }

    /* ── A project ───────────────────────────────────────── */
    .c {
      position: relative;
      transition: opacity 420ms ease;
      @starting-style {
        opacity: 0;
      }
    }
    .c-frame {
      position: relative;
      overflow: hidden;
      background: var(--r-tint);
    }
    .c-img {
      position: absolute;
      inset: 0;
      inline-size: 100%;
      block-size: 100%;
      object-fit: cover;
    }
    .c-none {
      position: absolute;
      inset: 0;
      display: grid;
      place-items: center;
      color: var(--r-meta);
    }
    /* The name and its facts share one line; the sentence follows. */
    .c-cap {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      column-gap: 1.5rem;
      padding-block-start: 1rem;
    }
    .c-name {
      margin: 0;
      color: var(--ink);
      font-family: var(--font-display);
      font-size: 1.3125rem;
      font-weight: 500;
      line-height: 1.3;
      letter-spacing: -0.015em;
      text-wrap: balance;
    }
    .c-name a {
      color: inherit;
      text-decoration: none;
      outline: none;
    }
    /* The whole project is the target; the link is named by the project alone. */
    .c-name a::after {
      content: '';
      position: absolute;
      inset: 0;
      z-index: 1;
    }
    .c:has(a:focus-visible) .c-frame {
      outline: 2px solid var(--accent);
      outline-offset: 4px;
    }
    .c-meta {
      margin: 0.3rem 0 0;
      color: var(--r-meta);
      font-family: var(--font-mono);
      font-size: 0.6875rem;
      line-height: 1.6;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }
    .c-sum {
      flex-basis: 100%;
      margin: 0.7rem 0 0;
      max-inline-size: 34rem;
      color: var(--r-text);
      font-size: 0.9375rem;
      line-height: 1.55;
      text-wrap: pretty;
    }

    /* ── Hover and focus: the project's second view fades in ── */
    .c-img--second {
      opacity: 0;
      transition: opacity 480ms ease;
    }
    @media (prefers-reduced-motion: reduce) {
      .c {
        transition: none;
      }
      .c-img--second {
        transition: opacity 200ms ease;
      }
    }
    .c:focus-within .c-img--second.is-ready {
      opacity: 1;
    }
    @media (hover: hover) and (pointer: fine) {
      .c:hover .c-img--second.is-ready {
        opacity: 1;
      }
    }

    /* ── Loading ─────────────────────────────────────────── */
    .sk-grid {
      display: grid;
      gap: var(--r-row) var(--r-gap);
    }
    @media (min-width: 768px) {
      .sk-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
    .sk {
      block-size: 0.875rem;
      inline-size: 60%;
      margin-block-start: 1rem;
      background: var(--r-tint);
    }

    /* ── Arabic: its own sizes and leading, never tracked or capitalised ── */
    :host-context(html[lang='ar']) {
      .r-title,
      .c-name {
        letter-spacing: 0;
      }
      .r-title {
        line-height: 1.35;
      }
      .r-intro {
        font-size: 1.0625rem;
        line-height: 1.85;
      }
      .r-sectors {
        font-size: 0.9375rem;
        line-height: 1.8;
      }
      .c-name {
        line-height: 1.5;
      }
      .c-meta {
        font-family: inherit;
        font-size: 0.8125rem;
        letter-spacing: 0;
        text-transform: none;
      }
      .c-sum {
        font-size: 1rem;
        line-height: 1.8;
      }
    }
  `,
})
export class Projects {
  protected readonly s = providePortfolio();
  protected readonly copy = COPY;
  protected readonly sizes = SIZES;
  protected readonly skeletons = [0, 1, 2, 3];
  protected readonly bySector: L = { en: 'Browse by sector', ar: 'تصفح حسب القطاع' };

  protected readonly rows = computed(() => pairs(this.s.items()));
  /** Sector collections with enough projects to have their own page. */
  protected readonly sectorPages = computed(() => publishedSectorPages(this.s.all().map((item) => item.project)));

  private readonly api = inject(ApiService);
  /** Projects whose second view has been asked for (pointer or keyboard reached them). */
  private readonly asked = new Set<string>();
  /** Second view per project, once known. The list payload carries no gallery, so it is looked up on demand. */
  protected readonly seconds = signal<ReadonlyMap<string, string>>(new Map());

  constructor() {
    inject(SeoService).update({
      title: this.s.i18n.pick({
        en: 'Architecture & Engineering Projects in Saudi Arabia',
        ar: 'مشاريع معمارية وهندسية في السعودية',
      }),
      description: this.s.i18n.pick({
        en: 'Residential, hospitality and commercial projects by MSP in Riyadh and Madinah: villas and compounds, a hotel, serviced apartments and office buildings.',
        ar: 'مشاريع MSP السكنية والتجارية ومشاريع الضيافة في الرياض والمدينة المنورة: فلل ومجمعات سكنية وفندق وشقق فندقية ومبانٍ مكتبية.',
      }),
      type: 'CollectionPage',
    });
  }

  /** The second view is fetched only for a project someone actually points at or tabs to. */
  protected arm(item: PortfolioItem, event?: Event): void {
    if (event instanceof PointerEvent && event.pointerType !== 'mouse') return;
    const slug = item.project.slug;
    if (this.asked.has(slug)) return;
    this.asked.add(slug);
    this.api.get<{ data: Project }>(`projects/slug/${encodeURIComponent(slug)}`).subscribe({
      next: ({ data }) => {
        const src = secondView(data);
        if (src) this.seconds.update((map) => new Map(map).set(slug, src));
      },
      // No second view is not an error worth showing: the cover simply stays.
      error: () => undefined,
    });
  }

  protected ready(event: Event): void {
    if (event.target instanceof HTMLElement) event.target.classList.add('is-ready');
  }

  /** "Residential · Al Munsiyah, Riyadh · 2024" — what it is, where, when. */
  protected meta(item: PortfolioItem): string {
    const pick = (value: L) => this.s.i18n.pick(value);
    return [pick(item.sector), pick(item.place), item.project.year].filter(Boolean).join(' · ');
  }
}

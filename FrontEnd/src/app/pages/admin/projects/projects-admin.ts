import { Component, ElementRef, inject, signal, viewChild, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdminApi } from '../../../core/services/admin-api.service';
import { Button } from '../../../shared/ui/button/button';
import { ImageUploadField } from '../../../shared/ui/image-upload/image-upload';
import { DESIGN_CATEGORIES, DISCIPLINES, SECTORS, Term } from '../../../core/data/taxonomy';
import { projectSeoChecks } from './project-seo-checks';
import { parseDisplayOrder } from './display-order';
import { OrderReviewPanel } from './order-review-panel';

interface L { en: string; ar: string; }
interface Spec { label: L; value: L; }
interface Project {
  id?: string;
  slug: string;
  no: string;
  title: L;
  typology: Term;
  designCategories: Term[];
  sectors: Term[];
  disciplines: Term[];
  location: L;
  year: string;
  cover: string;
  gallery: string[];
  summary: L;
  description: L[];
  specs: Spec[];
  services: L[];
  featured: boolean;
  /** Position on the public Projects page, lowest first. Not the project No. */
  sortOrder: number;
  /** Arrived from project sync; shown after every placed project until the office places it. */
  curationPending?: boolean;
  curationRatings?: { visual?: number | null; significance?: number | null; strategic?: number | null } | null;
  /** Preliminary ratings with their reasons. Read-only here: the server ignores it on save. */
  curationSuggested?: Partial<Record<RatingKey, { score: number; reason: string }>> | null;
  /** What portfolio cards show instead of the title and the summary, when written. */
  cardTitle?: L | null;
  cardSummary?: L | null;
  status: 'draft' | 'published';
}

type RatingKey = 'visual' | 'significance' | 'strategic';

function blank(): Project {
  return {
    slug: '', no: '', title: { en: '', ar: '' },
    typology: { key: '', en: '', ar: '' },
    designCategories: [], sectors: [], disciplines: [],
    location: { en: '', ar: '' }, year: '', cover: '',
    gallery: [],
    summary: { en: '', ar: '' },
    description: [], specs: [], services: [],
    featured: false, sortOrder: 0, status: 'published',
  };
}

/**
 * Projects CRUD for the admin CMS. Template for the other content modules:
 * list + inline editor panel, talking to the API via AdminApi('projects').
 */
@Component({
  selector: 'app-admin-projects',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Button, ImageUploadField, OrderReviewPanel],
  template: `
    <header class="flex items-end justify-between">
      <div>
        <p class="font-mono text-xs uppercase tracking-[0.18em] text-accent">Portfolio</p>
        <h1 class="mt-3 font-display text-3xl font-medium tracking-[-0.02em] text-ink">Projects</h1>
      </div>
      <app-button type="button" (click)="openCreate()">New project</app-button>
    </header>

    <app-order-review-panel #orderReview (applied)="reload()" />

    @if (loading()) {
      <p class="mt-10 text-muted">Loading…</p>
    } @else {
      <ul class="mt-8 divide-y divide-hairline border-y border-hairline">
        @for (p of items(); track p.id) {
          <li class="flex flex-wrap items-center gap-3 py-4">
            <span class="font-mono text-xs text-muted" title="Display order on the Projects page">Order {{ p.sortOrder }}</span>
            <span class="font-mono text-xs text-muted">{{ p.no }}</span>
            <span class="font-display text-lg text-ink">{{ p.title.en }}</span>
            <span class="font-mono text-xs uppercase tracking-[0.12em] text-muted">{{ p.typology.en }}</span>
            @if (p.featured) { <span class="font-mono text-xs uppercase text-accent">Featured</span> }
            @if (p.curationPending) {
              <span class="font-mono text-xs uppercase text-accent" title="Shown after every placed project until it is given a place">Pending curation</span>
            }
            <span class="font-mono text-xs uppercase"
              [class.text-accent]="p.status === 'published'"
              [class.text-muted]="p.status !== 'published'">{{ p.status }}</span>
            <div class="ms-auto flex gap-4">
              <button (click)="edit(p)" class="font-mono text-xs uppercase tracking-[0.12em] text-ink hover:text-accent">Edit</button>
              <button (click)="remove(p)" class="font-mono text-xs uppercase tracking-[0.12em] text-red-600 hover:underline">Delete</button>
            </div>
          </li>
        }
        @if (items().length === 0) { <li class="py-6 text-muted">No projects yet.</li> }
      </ul>
    }

    @if (editing()) {
      <div class="fixed inset-0 z-50 flex justify-end bg-black/40" (click)="cancel()">
        <div class="h-full w-full max-w-xl overflow-y-auto border-s border-hairline bg-surface p-8" (click)="$event.stopPropagation()">
          <h2 class="font-display text-2xl text-ink">{{ model().id ? 'Edit' : 'New' }} project</h2>

          @if (error()) { <p class="mt-4 border-s-2 border-red-500 bg-red-500/10 px-3 py-2 text-sm text-red-600">{{ error() }}</p> }

          <div class="mt-6 space-y-5">
            <div class="grid grid-cols-2 gap-3">
              <label class="block"><span class="lbl">Slug</span>
                <input [(ngModel)]="model().slug" class="inp" /></label>
              <label class="block"><span class="lbl">No.</span>
                <input [(ngModel)]="model().no" class="inp" /></label>
            </div>

            <label class="block"><span class="lbl">Display order</span>
              <input #orderInput type="number" step="1" inputmode="numeric" [(ngModel)]="model().sortOrder"
                aria-describedby="display-order-hint display-order-error" [attr.aria-invalid]="orderError() ? 'true' : null"
                (input)="clearOrderError()" class="inp" />
              @if (orderError()) {
                <span id="display-order-error" role="alert" class="mt-2 block text-xs text-red-600">{{ orderError() }}</span>
              }
              <span id="display-order-hint" class="mt-2 block text-xs text-muted">
                Lower numbers show first on the Projects page, with or without a filter.
                Projects sharing a number show newest first. The No. above is not changed.
              </span>
            </label>

            <div class="grid grid-cols-2 gap-3">
              <label class="block"><span class="lbl">Title (EN)</span>
                <input [(ngModel)]="model().title.en" class="inp" /></label>
              <label class="block"><span class="lbl">Title (AR)</span>
                <input [(ngModel)]="model().title.ar" dir="rtl" class="inp" /></label>
            </div>

            <!-- Filter axis 1 — design field. Several per project; the works
                 page crosses this row with the sectors row below. -->
            <div class="border-t border-hairline pt-5">
              <span class="lbl">Design categories &mdash; top filter row</span>
              <div class="mt-3 flex flex-wrap gap-2">
                @for (term of designCategories; track term.key) {
                  <label [class]="termChip(has(model().designCategories, term))">
                    <input
                      type="checkbox"
                      class="me-2 align-middle"
                      [checked]="has(model().designCategories, term)"
                      (change)="toggleCategory(term)"
                    />
                    {{ term.en }} · {{ term.ar }}
                  </label>
                }
              </div>
            </div>

            <!-- Filter axis 2 — sector. -->
            <div class="border-t border-hairline pt-5">
              <span class="lbl">Sectors &mdash; second filter row</span>
              <div class="mt-3 flex flex-wrap gap-2">
                @for (term of sectors; track term.key) {
                  <label [class]="termChip(has(model().sectors, term))">
                    <input
                      type="checkbox"
                      class="me-2 align-middle"
                      [checked]="has(model().sectors, term)"
                      (change)="toggleSector(term)"
                    />
                    {{ term.en }} · {{ term.ar }}
                  </label>
                }
              </div>
              <p class="mt-3 font-mono text-[0.65rem] uppercase tracking-[0.1em] text-muted">
                First selected is the label printed on the card:
                <span class="text-ink">{{ model().typology.en || '—' }}</span>
              </p>
            </div>

            <div class="grid grid-cols-2 gap-3">
              <label class="block"><span class="lbl">Location (EN)</span>
                <input [(ngModel)]="model().location.en" class="inp" /></label>
              <label class="block"><span class="lbl">Location (AR)</span>
                <input [(ngModel)]="model().location.ar" dir="rtl" class="inp" /></label>
            </div>

            <label class="block"><span class="lbl">Year</span>
              <input [(ngModel)]="model().year" class="inp" /></label>

            <div class="block"><span class="lbl">Cover image</span>
              <app-image-upload [(value)]="model().cover" /></div>

            <label class="block"><span class="lbl">Summary (EN)</span>
              <textarea [(ngModel)]="model().summary.en" rows="2" class="inp"></textarea></label>
            <label class="block"><span class="lbl">Summary (AR)</span>
              <textarea [(ngModel)]="model().summary.ar" rows="2" dir="rtl" class="inp"></textarea></label>
            <p class="text-xs text-muted">The summary is the search description of the project page (70–160 characters). Portfolio cards have their own text below.</p>

            <fieldset class="border-t border-hairline pt-5" data-card-text>
              <legend class="text-sm text-ink">Portfolio card</legend>
              <p class="mt-1 text-xs text-muted">
                What the Projects page shows under the image. Leave a box empty and the card uses the title or the summary instead.
                The line under the name (sector, location, year) comes from those fields, not from this text.
              </p>
              <div class="mt-3 space-y-4">
                <label class="block"><span class="lbl">Card name (EN)</span>
                  <input class="inp" maxlength="60" [ngModel]="card('cardTitle', 'en')" (ngModelChange)="setCard('cardTitle', 'en', $event)" data-card="cardTitle.en" /></label>
                <label class="block"><span class="lbl">Card name (AR)</span>
                  <input class="inp" maxlength="60" dir="rtl" [ngModel]="card('cardTitle', 'ar')" (ngModelChange)="setCard('cardTitle', 'ar', $event)" data-card="cardTitle.ar" /></label>
                <label class="block"><span class="lbl">Card description (EN)</span>
                  <textarea class="inp" rows="2" maxlength="160" [ngModel]="card('cardSummary', 'en')" (ngModelChange)="setCard('cardSummary', 'en', $event)" data-card="cardSummary.en"></textarea></label>
                <label class="block"><span class="lbl">Card description (AR)</span>
                  <textarea class="inp" rows="2" maxlength="160" dir="rtl" [ngModel]="card('cardSummary', 'ar')" (ngModelChange)="setCard('cardSummary', 'ar', $event)" data-card="cardSummary.ar"></textarea></label>
              </div>
            </fieldset>

            <!-- Gallery -->
            <div class="border-t border-hairline pt-5">
              <div class="flex items-center justify-between">
                <span class="lbl">Gallery</span>
                <button type="button" (click)="addGalleryImage()" class="font-mono text-xs uppercase tracking-[0.12em] text-accent hover:underline">+ Add image</button>
              </div>
              <div class="mt-3 space-y-3">
                @for (img of model().gallery; track $index; let i = $index) {
                  <div class="flex items-start gap-3">
                    <app-image-upload [(value)]="model().gallery[i]" />
                    <button type="button" (click)="removeGalleryImage(i)" class="font-mono text-xs uppercase text-red-600 hover:underline">Remove</button>
                  </div>
                }
                @if (model().gallery.length === 0) { <p class="text-xs text-muted">No gallery images.</p> }
              </div>
            </div>

            <!-- Description paragraphs -->
            <div class="border-t border-hairline pt-5">
              <div class="flex items-center justify-between">
                <span class="lbl">Description paragraphs</span>
                <button type="button" (click)="addDescription()" class="font-mono text-xs uppercase tracking-[0.12em] text-accent hover:underline">+ Add paragraph</button>
              </div>
              <div class="mt-3 space-y-4">
                @for (para of model().description; track $index; let i = $index) {
                  <div class="grid grid-cols-2 gap-3">
                    <label class="block"><span class="lbl">Paragraph {{ i + 1 }} (EN)</span>
                      <textarea [(ngModel)]="model().description[i].en" rows="3" class="inp"></textarea></label>
                    <label class="block"><span class="lbl">Paragraph {{ i + 1 }} (AR)</span>
                      <textarea [(ngModel)]="model().description[i].ar" rows="3" dir="rtl" class="inp"></textarea></label>
                    <button type="button" (click)="removeDescription(i)" class="col-span-2 justify-self-start font-mono text-xs uppercase text-red-600 hover:underline">Remove paragraph</button>
                  </div>
                }
                @if (model().description.length === 0) { <p class="text-xs text-muted">No description paragraphs.</p> }
              </div>
            </div>

            <!-- Specs -->
            <div class="border-t border-hairline pt-5">
              <div class="flex items-center justify-between">
                <span class="lbl">Specifications</span>
                <button type="button" (click)="addSpec()" class="font-mono text-xs uppercase tracking-[0.12em] text-accent hover:underline">+ Add spec</button>
              </div>
              <div class="mt-3 space-y-4">
                @for (spec of model().specs; track $index; let i = $index) {
                  <div class="grid grid-cols-2 gap-3">
                    <label class="block"><span class="lbl">Label (EN)</span>
                      <input [(ngModel)]="model().specs[i].label.en" class="inp" /></label>
                    <label class="block"><span class="lbl">Label (AR)</span>
                      <input [(ngModel)]="model().specs[i].label.ar" dir="rtl" class="inp" /></label>
                    <label class="block"><span class="lbl">Value (EN)</span>
                      <input [(ngModel)]="model().specs[i].value.en" class="inp" /></label>
                    <label class="block"><span class="lbl">Value (AR)</span>
                      <input [(ngModel)]="model().specs[i].value.ar" dir="rtl" class="inp" /></label>
                    <button type="button" (click)="removeSpec(i)" class="col-span-2 justify-self-start font-mono text-xs uppercase text-red-600 hover:underline">Remove spec</button>
                  </div>
                }
                @if (model().specs.length === 0) { <p class="text-xs text-muted">No specs.</p> }
              </div>
            </div>

            <!-- Not a filter: the scope MSP actually carried, shown on the
                 project page. Independent of the two rows above. -->
            <div class="border-t border-hairline pt-5">
              <span class="lbl">Scope &amp; disciplines &mdash; project page only</span>
              <div class="mt-3 flex flex-wrap gap-2">
                @for (term of disciplines; track term.key) {
                  <label [class]="termChip(has(model().disciplines, term))">
                    <input
                      type="checkbox"
                      class="me-2 align-middle"
                      [checked]="has(model().disciplines, term)"
                      (change)="toggleDiscipline(term)"
                    />
                    {{ term.en }} · {{ term.ar }}
                  </label>
                }
              </div>
              @if (model().services.length && !model().disciplines.length) {
                <p class="mt-3 font-mono text-[0.65rem] uppercase tracking-[0.1em] text-muted">
                  Older free-text scope still showing on the site:
                  <span class="text-ink">{{ legacyScope() }}</span>
                </p>
              }
            </div>

            <fieldset class="border-t border-hairline pt-5">
              <legend class="text-sm text-ink">Office ratings</legend>
              <p class="mt-1 text-xs text-muted">
                Read by the weekly ordering assessment. Never shown on the website. Leave "Not rated" where you have no view.
              </p>
              <div class="mt-3 flex flex-wrap gap-6">
                @for (c of ratingFields; track c.key) {
                  <label class="flex items-center gap-2 text-sm text-ink">
                    {{ c.label }}
                    <select class="border border-hairline bg-bg px-2 py-1" [ngModel]="rating(c.key)" (ngModelChange)="setRating(c.key, $event)" [attr.data-rating]="c.key">
                      <option [ngValue]="null">Not rated</option>
                      @for (n of [1, 2, 3, 4, 5]; track n) {
                        <option [ngValue]="n">{{ n }}</option>
                      }
                    </select>
                  </label>
                }
              </div>
              @if (model().curationSuggested; as suggested) {
                <div class="mt-4 border border-hairline p-3" data-suggested>
                  <p class="text-xs text-muted">
                    Preliminary ratings, AI-assisted, from this project's images and record. They are a starting point, not a decision:
                    the assessment ignores them until you choose values above and save.
                  </p>
                  <ul class="mt-2 space-y-1 text-sm text-ink">
                    @for (c of ratingFields; track c.key) {
                      @if (suggested[c.key]; as s) {
                        <li><span class="font-mono">{{ c.label }}: {{ s.score }}</span> — {{ s.reason }}</li>
                      }
                    }
                  </ul>
                  <button type="button" class="mt-3 border border-hairline px-3 py-1.5 text-sm text-ink" (click)="useSuggested()" [disabled]="!hasUnratedSuggestion()" data-use-suggested>
                    Fill the unrated ones with these
                  </button>
                  @if (!hasUnratedSuggestion()) {
                    <span class="ms-2 text-xs text-muted">Every suggested criterion already has your rating.</span>
                  }
                </div>
              }
            </fieldset>

            <div class="flex items-center gap-6 border-t border-hairline pt-5">
              <label class="flex items-center gap-2 text-sm text-ink">
                <input type="checkbox" [(ngModel)]="model().featured" /> Featured
              </label>
              @if (model().curationPending) {
                <label class="flex items-center gap-2 text-sm text-ink">
                  <input type="checkbox" [(ngModel)]="model().curationPending" /> Pending curation
                  <span class="text-xs text-muted">(untick once the display order above is the place you want)</span>
                </label>
              }
              <label class="flex items-center gap-2 text-sm text-ink">
                Status
                <select [(ngModel)]="model().status" class="border border-hairline bg-bg px-2 py-1">
                  <option value="published">published</option>
                  <option value="draft">draft</option>
                </select>
              </label>
            </div>
          </div>

          <!-- Search checklist: advice only, never blocks saving. -->
          @let checks = seoChecks();
          <section class="mt-8 border border-hairline bg-bg p-5" aria-labelledby="seo-checklist">
            <h3 id="seo-checklist" class="lbl">
              Search checklist · {{ passed(checks) }}/{{ checks.length }}
            </h3>
            <ul class="mt-3 space-y-2">
              @for (c of checks; track c.label) {
                <li class="flex gap-2 text-sm">
                  <span [class]="c.ok ? 'text-green-600' : 'text-amber-600'" aria-hidden="true">{{ c.ok ? '✓' : '!' }}</span>
                  <span>
                    <span class="text-ink">{{ c.label }}</span>
                    <span class="sr-only">{{ c.ok ? ': done' : ': to do' }}</span>
                    @if (!c.ok) { <span class="block text-xs text-muted">{{ c.hint }}</span> }
                  </span>
                </li>
              }
            </ul>
          </section>

          <div class="mt-8 flex gap-3">
            <app-button type="button" (click)="save()" [disabled]="saving()">
              {{ saving() ? 'Saving…' : 'Save' }}
            </app-button>
            <app-button type="button" variant="outline" (click)="cancel()">Cancel</app-button>
          </div>
        </div>
      </div>
    }
  `,
  styles: [`
    .lbl { font-family: var(--font-mono, monospace); font-size: .7rem; text-transform: uppercase; letter-spacing: .1em; color: var(--color-muted, #888); }
    .inp { margin-top: .4rem; width: 100%; border: 1px solid var(--color-hairline, #ddd); background: var(--color-bg, #fff); padding: .55rem .7rem; color: var(--color-ink, #111); outline: none; }
    .inp:focus { border-color: var(--color-accent, #c2703d); }
  `],
})
export class AdminProjects implements OnInit {
  private readonly admin = inject(AdminApi);
  private readonly path = 'projects';

  protected readonly items = signal<Project[]>([]);
  protected readonly loading = signal(true);
  protected readonly editing = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly model = signal<Project>(blank());

  protected readonly ratingFields = [
    { key: 'visual', label: 'Visual quality' },
    { key: 'significance', label: 'Architectural significance' },
    { key: 'strategic', label: 'Strategic relevance' },
  ] as const;
  protected rating(key: RatingKey): number | null {
    return this.model().curationRatings?.[key] ?? null;
  }
  /** Keeps only the criteria that have a value; none left means "not rated" (null). */
  protected setRating(key: RatingKey, value: number | null): void {
    const next = { ...(this.model().curationRatings ?? {}), [key]: value };
    const kept = Object.fromEntries(Object.entries(next).filter(([, v]) => v !== null && v !== undefined));
    this.model.update((m) => ({ ...m, curationRatings: Object.keys(kept).length ? kept : null }));
  }

  protected hasUnratedSuggestion(): boolean {
    const suggested = this.model().curationSuggested ?? {};
    return this.ratingFields.some((c) => suggested[c.key] && this.rating(c.key) === null);
  }
  /** Copies suggested scores into the criteria the office has not rated. A rating already chosen is never replaced. Nothing is stored until Save. */
  protected useSuggested(): void {
    const suggested = this.model().curationSuggested ?? {};
    for (const c of this.ratingFields) {
      const s = suggested[c.key];
      if (s && this.rating(c.key) === null) this.setRating(c.key, s.score);
    }
  }

  protected card(field: 'cardTitle' | 'cardSummary', lang: 'en' | 'ar'): string {
    return this.model()[field]?.[lang] ?? '';
  }
  /** Both languages empty means "no card text": stored as null so the card falls back to the title or summary. */
  protected setCard(field: 'cardTitle' | 'cardSummary', lang: 'en' | 'ar', value: string): void {
    const next = { en: this.card(field, 'en'), ar: this.card(field, 'ar'), [lang]: value ?? '' };
    this.model.update((m) => ({ ...m, [field]: next.en.trim() || next.ar.trim() ? next : null }));
  }

  private readonly orderReview = viewChild<OrderReviewPanel>('orderReview');

  ngOnInit(): void { this.load(); }

  protected reload(): void { this.load(); }

  private load(): void {
    this.loading.set(true);
    this.admin.list<Project>(this.path, { page: 1, pageSize: 100, includeDrafts: true }).subscribe({
      next: (res) => { this.items.set(res.data); this.loading.set(false); },
      error: () => this.loading.set(false),
    });
  }

  protected readonly designCategories = DESIGN_CATEGORIES;
  protected readonly sectors = SECTORS;
  protected readonly disciplines = DISCIPLINES;

  protected has(list: Term[], term: Term): boolean {
    return list.some((t) => t.key === term.key);
  }

  /** Adds or drops a term, storing the labels alongside the key. */
  private toggled(list: Term[], term: Term): Term[] {
    return this.has(list, term)
      ? list.filter((t) => t.key !== term.key)
      : [...list, { key: term.key, en: term.en, ar: term.ar }];
  }

  protected toggleCategory(term: Term): void {
    const model = this.model();
    model.designCategories = this.toggled(model.designCategories, term);
  }

  /** The card and the API's typology filter still print one category, so the
   *  first sector picked becomes it. A record with no sector keeps whatever
   *  legacy typology it was saved with rather than losing its label. */
  protected toggleSector(term: Term): void {
    const model = this.model();
    const next = this.toggled(model.sectors, term);
    model.sectors = next;
    if (next.length) model.typology = { ...next[0] };
  }

  protected toggleDiscipline(term: Term): void {
    const model = this.model();
    model.disciplines = this.toggled(model.disciplines, term);
  }

  protected legacyScope(): string {
    return this.model().services.map((s) => s.en).join(', ');
  }

  protected termChip(selected: boolean): string {
    const base =
      'cursor-pointer border px-3 py-1.5 font-mono text-xs uppercase tracking-[0.1em] transition-colors';
    return selected
      ? `${base} border-accent text-accent`
      : `${base} border-hairline text-muted`;
  }

  protected openCreate(): void { this.model.set(blank()); this.error.set(null); this.orderError.set(null); this.editing.set(true); }
  protected edit(p: Project): void {
    // Normalise: older/partial records may lack the rich array fields.
    const full: Project = {
      ...blank(),
      ...structuredClone(p),
      gallery: structuredClone(p.gallery ?? []),
      description: structuredClone(p.description ?? []),
      specs: structuredClone(p.specs ?? []),
      services: structuredClone(p.services ?? []),
      // Left empty for records saved before the two-level taxonomy: the legacy
      // keys do not map onto the new lists, so they are classified by hand
      // rather than guessed here.
      designCategories: structuredClone(p.designCategories ?? []),
      sectors: structuredClone(p.sectors ?? []),
      disciplines: structuredClone(p.disciplines ?? []),
    };
    this.model.set(full);
    this.error.set(null);
    this.orderError.set(null);
    this.editing.set(true);
  }
  // A method, not a computed: the form edits the model object in place.
  protected seoChecks() { return projectSeoChecks(this.model()); }
  protected passed(checks: { ok: boolean }[]): number { return checks.filter((c) => c.ok).length; }
  protected cancel(): void { this.editing.set(false); this.orderError.set(null); this.error.set(null); }

  // Repeating-row editors. New array references so the @for re-renders.
  protected addGalleryImage(): void { this.model.update((m) => ({ ...m, gallery: [...m.gallery, ''] })); }
  protected removeGalleryImage(i: number): void { this.model.update((m) => ({ ...m, gallery: m.gallery.filter((_, idx) => idx !== i) })); }

  protected addDescription(): void { this.model.update((m) => ({ ...m, description: [...m.description, { en: '', ar: '' }] })); }
  protected removeDescription(i: number): void { this.model.update((m) => ({ ...m, description: m.description.filter((_, idx) => idx !== i) })); }

  protected addSpec(): void { this.model.update((m) => ({ ...m, specs: [...m.specs, { label: { en: '', ar: '' }, value: { en: '', ar: '' } }] })); }
  protected removeSpec(i: number): void { this.model.update((m) => ({ ...m, specs: m.specs.filter((_, idx) => idx !== i) })); }

  private readonly orderInput = viewChild<ElementRef<HTMLInputElement>>('orderInput');
  protected readonly orderError = signal<string | null>(null);
  /** Correcting the field removes its own message, and the page-level copy of it, but no other error. */
  protected clearOrderError(): void {
    if (this.error() !== null && this.error() === this.orderError()) this.error.set(null);
    this.orderError.set(null);
  }

  protected save(): void {
    // A half-typed number ("1e", "-") reaches the model as empty; the browser
    // knows it is malformed. Only a field the editor really left empty means 0.
    const input = this.orderInput()?.nativeElement;
    const sortOrder = input?.validity.badInput ? null : parseDisplayOrder(this.model().sortOrder);
    if (sortOrder === null) {
      const message = 'Display order must be a whole number, for example 1, 2 or 10.';
      this.orderError.set(message);
      this.error.set(message);
      input?.scrollIntoView({ block: 'center' });
      input?.focus({ preventScroll: true });
      return;
    }
    this.orderError.set(null);
    this.saving.set(true);
    this.error.set(null);
    // The suggestions are the server's to keep; the form only reads them.
    const { curationSuggested: _suggested, ...model } = this.model();
    const body = { ...model, sortOrder };
    const req = body.id
      ? this.admin.update<Project>(this.path, body.id, body)
      : this.admin.create<Project>(this.path, body);
    req.subscribe({
      next: () => { this.saving.set(false); this.editing.set(false); this.load(); this.orderReview()?.load(); },
      error: (err) => {
        this.saving.set(false);
        const msg = err?.error?.message;
        this.error.set(Array.isArray(msg) ? msg.join(', ') : (msg ?? 'Save failed.'));
      },
    });
  }

  protected remove(p: Project): void {
    if (!p.id || !confirm(`Delete "${p.title.en}"?`)) return;
    this.admin.remove(this.path, p.id).subscribe(() => {
      this.items.update((list) => list.filter((x) => x.id !== p.id));
    });
  }
}

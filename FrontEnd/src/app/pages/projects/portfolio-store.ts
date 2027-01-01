import { computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { map } from 'rxjs/operators';
import { Project } from '../../core/data/projects';
import { countsFor, filterProjects, sectorsOf } from '../../core/data/project-filter';
import { DESIGN_CATEGORIES, SECTORS, Term, label } from '../../core/data/taxonomy';
import { PublicContentService } from '../../core/services/public-content.service';
import { TranslationService } from '../../core/services/translation.service';
import { COVER_RATIOS, DEFAULT_COVER_RATIO } from './cover-ratios';

export interface L {
  en: string;
  ar: string;
}

/** A project as a portfolio card shows it. */
export interface PortfolioItem {
  readonly project: Project;
  /** The card name the office wrote, else the project's title. */
  readonly name: L;
  /** The card sentence the office wrote, else the project's summary. */
  readonly summary: L;
  /** City and district, without the country every project shares. */
  readonly place: L;
  readonly sector: Term;
  /** Cover width / height. Frames take this ratio so no building is cropped. */
  readonly ratio: number;
  /** Position in the office's display order, from 1. */
  readonly position: number;
}

const COUNTRY = { en: /,\s*Saudi Arabia$/i, ar: /،\s*المملكة العربية السعودية$/ };

/** The card's own text where it exists, language by language; otherwise the record's. */
function preferred(card: L | null | undefined, fallback: L): L {
  return { en: card?.en?.trim() || fallback.en, ar: card?.ar?.trim() || fallback.ar };
}

/** Every part of a card comes from a field of the record; nothing is read out of the title. */
export function toItem(project: Project, index: number): PortfolioItem {
  const [first] = sectorsOf(project);
  return {
    project,
    name: preferred(project.cardTitle, project.title),
    summary: preferred(project.cardSummary, project.summary),
    place: {
      en: project.location.en.replace(COUNTRY.en, ''),
      ar: project.location.ar.replace(COUNTRY.ar, ''),
    },
    sector: first ? label(SECTORS, first) : project.typology,
    ratio: COVER_RATIOS[project.slug] ?? DEFAULT_COVER_RATIO,
    position: index + 1,
  };
}

/** Folds the spelling variants Arabic search must ignore; lower-cases Latin. */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .trim();
}

/**
 * State of the projects index: the projects in the office's display
 * order, the two filter axes (kept in the URL so back/forward and shared links
 * hold them) and the counts that say which filters would leave nothing.
 *
 * Filtering only ever removes projects; it never reorders them.
 */
export function providePortfolio() {
  const content = inject(PublicContentService);
  const router = inject(Router);
  const route = inject(ActivatedRoute);
  const i18n = inject(TranslationService);

  const projects = signal<Project[]>([]);
  const loading = signal(true);
  const failed = signal(false);
  const load = () => {
    loading.set(true);
    failed.set(false);
    content.projects().subscribe({
      next: (list) => {
        projects.set(list);
        loading.set(false);
      },
      error: () => {
        failed.set(true);
        loading.set(false);
      },
    });
  };
  load();

  const known = (list: readonly Term[], key: string | null) =>
    key !== null && list.some((t) => t.key === key) ? key : null;

  const params = toSignal(route.queryParamMap.pipe(map((q) => ({ field: q.get('field'), sector: q.get('sector') }))), {
    initialValue: { field: route.snapshot.queryParamMap.get('field'), sector: route.snapshot.queryParamMap.get('sector') },
  });
  const field = computed(() => known(DESIGN_CATEGORIES, params().field));
  const sector = computed(() => known(SECTORS, params().sector));

  const all = computed(() => projects().map(toItem));
  const items = computed(() => {
    const keep = new Set(filterProjects(projects(), field(), sector()).map((p) => p.slug));
    return all().filter((item) => keep.has(item.project.slug));
  });

  const fieldCounts = computed(() => countsFor(projects(), 'category', DESIGN_CATEGORIES, sector()));
  const sectorCounts = computed(() => countsFor(projects(), 'sector', SECTORS, field()));

  // Only terms some project carries are offered at all; the rest of the
  // taxonomy would be a row of dead controls.
  const used = (axis: 'category' | 'sector', list: readonly Term[]) => {
    const total = countsFor(projects(), axis, list, null);
    return list.filter((t) => (total.get(t.key) ?? 0) > 0);
  };
  const fields = computed(() => used('category', DESIGN_CATEGORIES));
  const sectors = computed(() => used('sector', SECTORS));

  function set(next: { field?: string | null; sector?: string | null }): void {
    void router.navigate([], {
      relativeTo: route,
      queryParams: { field: field(), sector: sector(), ...next },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  return {
    i18n,
    loading,
    failed,
    retry: load,
    all,
    items,
    field,
    sector,
    fields,
    sectors,
    fieldCount: (key: string) => fieldCounts().get(key) ?? 0,
    sectorCount: (key: string) => sectorCounts().get(key) ?? 0,
    setField: (key: string | null) => set({ field: key }),
    setSector: (key: string | null) => set({ sector: key }),
    clear: () => set({ field: null, sector: null }),
    filtered: computed(() => field() !== null || sector() !== null),
  };
}

export type Portfolio = ReturnType<typeof providePortfolio>;

/** Interface copy of the projects index. Arabic is written, not translated word for word. */
export const COPY = {
  title: { en: 'Projects', ar: 'المشاريع' },
  intro: {
    en: 'Residential, hospitality and commercial work designed by MSP.',
    ar: 'أعمال MSP في السكن والضيافة والمباني التجارية.',
  },
  allFields: { en: 'All fields', ar: 'كل المجالات' },
  allSectors: { en: 'All sectors', ar: 'كل القطاعات' },
  fieldGroup: { en: 'Design field', ar: 'مجال التصميم' },
  sectorGroup: { en: 'Sector', ar: 'القطاع' },
  shown: { en: 'Projects shown', ar: 'المشاريع المعروضة' },
  empty: { en: 'No projects match these filters.', ar: 'لا توجد مشاريع بهذه التصفية.' },
  clear: { en: 'Clear filters', ar: 'إزالة التصفية' },
  failed: { en: 'The projects could not be loaded.', ar: 'تعذّر تحميل المشاريع.' },
  retry: { en: 'Try again', ar: 'أعد المحاولة' },
  noCover: { en: 'Image unavailable', ar: 'الصورة غير متاحة' },
  view: { en: 'View project', ar: 'عرض المشروع' },
  index: { en: 'Index', ar: 'الفهرس' },
  close: { en: 'Close', ar: 'إغلاق' },
  search: { en: 'Search projects', ar: 'ابحث في المشاريع' },
  order: { en: 'Order', ar: 'الترتيب' },
  curated: { en: 'Office order', ar: 'ترتيب المكتب' },
  newest: { en: 'Newest first', ar: 'الأحدث أولاً' },
  byName: { en: 'By name', ar: 'حسب الاسم' },
  colProject: { en: 'Project', ar: 'المشروع' },
  colSector: { en: 'Sector', ar: 'القطاع' },
  colPlace: { en: 'Location', ar: 'الموقع' },
  colYear: { en: 'Year', ar: 'السنة' },
} as const;

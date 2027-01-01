import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { Project } from '../../core/data/projects';
import { SECTORS } from '../../core/data/taxonomy';
import { ApiService } from '../../core/services/api.service';
import { PublicContentService } from '../../core/services/public-content.service';
import { Projects, pairs, secondView } from './projects';

function project(slug: string, extra: Partial<Project> = {}): Project {
  return {
    slug,
    no: '01',
    title: { en: `Title ${slug}`, ar: `عنوان ${slug}` },
    typology: { key: '', en: '', ar: '' },
    location: { en: 'Al Arid, Riyadh, Saudi Arabia', ar: 'حي العارض، الرياض، المملكة العربية السعودية' },
    year: '2024',
    cover: `/api/uploads/${slug}.webp`,
    gallery: [],
    summary: { en: `Search description ${slug}.`, ar: '' },
    description: [],
    specs: [],
    services: [],
    sectors: SECTORS.filter((t) => t.key === 'residential'),
    ...extra,
  };
}

const five = [
  project('a', { cardTitle: { en: 'Card name a', ar: '' }, cardSummary: { en: 'Card sentence a.', ar: '' } }),
  project('b'),
  project('c'),
  project('d'),
  project('e'),
];

async function render(projects: () => ReturnType<PublicContentService['projects']>) {
  TestBed.configureTestingModule({
    imports: [Projects],
    providers: [
      provideRouter([]),
      { provide: PublicContentService, useValue: { projects } },
      { provide: ApiService, useValue: { get: () => of({ data: project('a') }) } },
    ],
  });
  const fixture = TestBed.createComponent(Projects);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return { el: fixture.nativeElement as HTMLElement, doc: TestBed.inject(DOCUMENT) };
}

describe('Projects page', () => {
  it('pairs keep the office order, two to a row, and leave an odd project alone', () => {
    expect(pairs(['a', 'b', 'c', 'd', 'e'])).toEqual([['a', 'b'], ['c', 'd'], ['e']]);
    expect(pairs([])).toEqual([]);
  });

  it('the second view is the first gallery image that is not the cover', () => {
    expect(secondView({ cover: 'a.webp', gallery: ['a.webp', 'b.webp'] })).toBe('b.webp');
    expect(secondView({ cover: 'a.webp', gallery: ['a.webp'] })).toBeNull();
    expect(secondView({ cover: 'a.webp' })).toBeNull();
  });

  it('shows every project once, in the given order, two to a row with the odd one alone', async () => {
    const { el } = await render(() => of(five));
    const rows = [...el.querySelectorAll('.row')];
    expect(rows.map((row) => row.querySelectorAll('article').length)).toEqual([2, 2, 1]);
    expect(rows[2].classList.contains('row--single')).toBe(true);
    const links = [...el.querySelectorAll<HTMLAnchorElement>('article h2 a')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['a', 'b', 'c', 'd', 'e'].map((slug) => `/projects/${slug}`));
  });

  it('a card shows the card text where it is written and the record text where it is not', async () => {
    const { el } = await render(() => of(five));
    const cards = [...el.querySelectorAll('article')];
    expect(cards[0].querySelector('h2')?.textContent?.trim()).toBe('Card name a');
    expect(cards[0].querySelector('.c-sum')?.textContent?.trim()).toBe('Card sentence a.');
    expect(cards[1].querySelector('h2')?.textContent?.trim()).toBe('Title b');
    expect(cards[1].querySelector('.c-sum')?.textContent?.trim()).toBe('Search description b.');
    expect(cards[1].querySelector('.c-meta')?.textContent?.trim()).toBe('Residential · Al Arid, Riyadh · 2024');
  });

  it('is an indexable CollectionPage with the page title and the sector links', async () => {
    const { el, doc } = await render(() => of(five));
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Projects');
    expect(doc.title).toContain('Architecture & Engineering Projects in Saudi Arabia');
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute('content') ?? '').not.toContain('noindex');
    const ld = [...doc.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent).join('');
    expect(ld).toContain('"CollectionPage"');
    const sectorLinks = [...el.querySelectorAll('.r-sectors a')].map((a) => a.getAttribute('href'));
    expect(sectorLinks).toEqual(['/projects/sector/residential']);
  });

  it('a failed load says so and offers to try again, instead of an empty page', async () => {
    const { el } = await render(() => throwError(() => new Error('offline')));
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('could not be loaded');
    expect(el.querySelectorAll('article').length).toBe(0);
  });
});

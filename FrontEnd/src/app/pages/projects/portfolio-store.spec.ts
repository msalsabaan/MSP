import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { Subject, of } from 'rxjs';
import { PublicContentService } from '../../core/services/public-content.service';
import { TranslationService } from '../../core/services/translation.service';
import { Project } from '../../core/data/projects';
import { normalize, providePortfolio, toItem } from './portfolio-store';

describe('portfolio store', () => {
  it('a card is built from the record\'s fields: its own name and sentence when written, never a piece of the title', () => {
    const record = {
      slug: 'radisson', year: '2022',
      title: { en: 'Radisson Blu Hotel Suites — Interior Design', ar: 'أجنحة فندق راديسون بلو — التصميم الداخلي' },
      summary: { en: 'Search description.', ar: 'وصف البحث.' },
      location: { en: 'Riyadh, Saudi Arabia', ar: 'الرياض، المملكة العربية السعودية' },
      typology: { key: 'hospitality', en: 'Hospitality', ar: 'ضيافة' },
      sectors: [{ key: 'hospitality', en: 'Hospitality', ar: 'ضيافة' }],
    } as unknown as Project;

    const plain = toItem(record, 0);
    expect(plain.name).toEqual(record.title);
    expect(plain.summary).toEqual(record.summary);
    expect(plain.place).toEqual({ en: 'Riyadh', ar: 'الرياض' });
    expect(plain.sector.key).toBe('hospitality');
    expect(plain.position).toBe(1);

    const written = toItem({ ...record, cardTitle: { en: 'Radisson Blu Hotel Suites', ar: 'أجنحة فندق راديسون بلو' }, cardSummary: { en: 'Card sentence.', ar: '  ' } }, 4);
    expect(written.name).toEqual({ en: 'Radisson Blu Hotel Suites', ar: 'أجنحة فندق راديسون بلو' });
    // A language left empty falls back on its own; the search description itself is untouched.
    expect(written.summary).toEqual({ en: 'Card sentence.', ar: 'وصف البحث.' });
    expect(written.project.summary).toEqual(record.summary);
  });

  it('search folds Arabic spelling variants', () => {
    expect(normalize('الإدارة')).toBe(normalize('الاداره'));
  });

  it('a failed load is reported as a failure, not as an empty list, and retry loads again', () => {
    let request = new Subject<Project[]>();
    const empty = convertToParamMap({});
    TestBed.configureTestingModule({
      providers: [
        { provide: PublicContentService, useValue: { projects: () => request } },
        { provide: Router, useValue: { navigate: () => Promise.resolve(true) } },
        { provide: ActivatedRoute, useValue: { queryParamMap: of(empty), snapshot: { queryParamMap: empty } } },
        { provide: TranslationService, useValue: {} },
      ],
    });
    const store = TestBed.runInInjectionContext(() => providePortfolio());
    expect(store.loading()).toBe(true);
    request.error(new Error('offline'));
    expect(store.failed()).toBe(true);
    expect(store.loading()).toBe(false);
    expect(store.items()).toEqual([]);

    request = new Subject<Project[]>();
    store.retry();
    expect(store.failed()).toBe(false);
    expect(store.loading()).toBe(true);
    request.next([]);
    expect(store.failed()).toBe(false);
    expect(store.loading()).toBe(false);
  });
});

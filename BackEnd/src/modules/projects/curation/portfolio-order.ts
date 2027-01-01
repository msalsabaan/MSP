import { createHash } from 'crypto';

/**
 * Portfolio ordering assessment — pure logic, no I/O.
 *
 * The order the office has set is the reference. Projects that already have a
 * place keep their relative order exactly; nothing here re-sorts them. The
 * assessment (1) suggests where a project still pending curation could go,
 * (2) raises flags a person may want to act on and (3) reads the whole
 * portfolio against the office's ratings and writes recommendations. Only (1)
 * can be applied; recommendations are text for a person. It never changes data.
 */

export const ORDER_MIN = -2147483648;
export const ORDER_MAX = 2147483647;
export const ORDER_STEP = 10;
/** The opening positions are an editorial choice; a suggestion never lands in them. */
export const PROTECTED_TOP = 5;

export interface OrderProject {
  id: string;
  slug: string;
  title: { en: string; ar: string };
  sortOrder: number;
  curationPending: boolean;
  createdAt: Date | string;
  sectors?: { key: string }[];
  typology?: { key: string };
  gallery?: string[];
  cover?: string;
  year?: string;
  featured?: boolean;
  designCategories?: { key: string }[];
  curationRatings?: Ratings | null;
  /** Preliminary ratings awaiting the office's approval. Counted, never used as ratings. */
  curationSuggested?: object | null;
  description?: unknown[];
  specs?: unknown[];
}

/** The office's own judgement of a project, each 1–5. Any of them may be missing. */
export interface Ratings {
  visual?: number | null;
  significance?: number | null;
  strategic?: number | null;
}
export const CRITERIA = ['visual', 'significance', 'strategic'] as const;
export type Criterion = (typeof CRITERIA)[number];

export interface Recommendation {
  kind: 'move-up' | 'move-down' | 'imagery' | 'diversity';
  /** The project it is about; absent for a remark about the page as a whole. */
  id?: string;
  title?: string;
  /** Place among the placed projects now, and the place suggested. */
  from?: number;
  to?: number;
  /** How many of the three criteria rest on an office rating (the rest are estimated from data). */
  rated?: number;
  text: string;
}

export interface OrderRow {
  id: string;
  slug: string;
  title: string;
  /** 1-based place in the proposed order. */
  position: number;
  /** Display order now. */
  from: number;
  /** Display order if the proposal is applied. */
  sortOrder: number;
  pending: boolean;
  reason?: string;
}

export interface OrderFlag {
  kind: 'adjacency' | 'imagery' | 'cover' | 'duplicate' | 'content';
  positions: number[];
  text: string;
}

export interface OrderProposal {
  /** 2 adds recommendations and coverage; a stored version 1 has neither. */
  version: 1 | 2;
  generatedAt: string;
  count: number;
  pending: number;
  /** Every project gets a new number (no room between the existing ones, or they repeat). */
  renumbered: boolean;
  /** Whether applying would change anything at all. */
  changes: boolean;
  sequence: OrderRow[];
  flags: OrderFlag[];
  /** Advice about the whole portfolio. Never applied by the system; a person edits Display order. */
  recommendations?: Recommendation[];
  /** How many placed projects carry at least one office rating, and how many only a suggestion still to be approved. */
  coverage?: { rated: number; total: number; suggested?: number };
}

const time = (p: OrderProject) => new Date(p.createdAt).getTime();
const primarySector = (p: OrderProject) => p.sectors?.[0]?.key ?? p.typology?.key ?? 'none';

/** The order visitors see: placed projects by number, then the pending ones. */
export function publicOrder<T extends OrderProject>(projects: readonly T[]): T[] {
  return [...projects].sort(
    (a, b) =>
      Number(a.curationPending) - Number(b.curationPending) ||
      a.sortOrder - b.sortOrder ||
      time(b) - time(a) ||
      a.id.localeCompare(b.id),
  );
}

/** Identity of what a proposal was computed from: which projects, their numbers, their pending state. */
export function stateHash(projects: readonly OrderProject[]): string {
  const lines = [...projects].sort((a, b) => a.id.localeCompare(b.id)).map((p) => `${p.id}:${p.sortOrder}:${p.curationPending ? 1 : 0}`);
  return createHash('sha256').update(lines.join('\n')).digest('hex');
}

/** Display order for a project that has just arrived: after every existing one. */
export function nextPendingOrder(max: number | null | undefined): number {
  if (max === null || max === undefined || !Number.isFinite(Number(max))) return ORDER_STEP;
  return Math.min(ORDER_MAX, Math.max(ORDER_MIN, Number(max)) + ORDER_STEP);
}

/**
 * What can be counted, 1–5: how many images, how recent, whether it is marked
 * featured. Design quality is a judgement only a person makes, so this is a
 * starting point for the suggestion and nothing more.
 */
export function measurableScore(p: OrderProject, thisYear: number): number {
  const n = (p.gallery ?? []).length;
  const imagery = n >= 20 ? 5 : n >= 10 ? 4 : n >= 6 ? 3 : n >= 3 ? 2 : 1;
  const y = Number(p.year);
  const recency = Number.isFinite(y) && y > 0 ? Math.min(5, Math.max(1, 5 - (thisYear - y))) : 3;
  const featured = p.featured ? 5 : 3;
  return Math.round((imagery * 0.4 + recency * 0.3 + featured * 0.3) * 100) / 100;
}

function makesRun(order: OrderProject[], index: number, sector: string): boolean {
  const at = (i: number) => (i >= 0 && i < order.length ? primarySector(order[i]) : null);
  return (
    (at(index - 1) === sector && at(index - 2) === sector) ||
    (at(index - 1) === sector && at(index) === sector) ||
    (at(index) === sector && at(index + 1) === sector)
  );
}

/**
 * Numbers for the proposed order. Placed projects keep the number they have;
 * a pending one takes a whole number between its neighbours. Returns null when
 * that cannot be done (no room, repeated numbers, out of range).
 */
function fit(order: OrderProject[]): Map<string, number> | null {
  const placed = order.filter((p) => !p.curationPending);
  for (let i = 1; i < placed.length; i += 1) if (placed[i].sortOrder <= placed[i - 1].sortOrder) return null;
  const out = new Map<string, number>();
  let i = 0;
  while (i < order.length) {
    if (!order[i].curationPending) {
      out.set(order[i].id, order[i].sortOrder);
      i += 1;
      continue;
    }
    let end = i;
    while (end < order.length && order[end].curationPending) end += 1;
    const k = end - i;
    const lo = i > 0 ? out.get(order[i - 1].id)! : null;
    const hi = end < order.length ? order[end].sortOrder : null;
    for (let j = 0; j < k; j += 1) {
      let n: number;
      if (lo === null && hi === null) n = (j + 1) * ORDER_STEP;
      else if (hi === null) n = lo! + (j + 1) * ORDER_STEP;
      else if (lo === null) n = hi - (k - j) * ORDER_STEP;
      else {
        if (hi - lo <= k) return null;
        n = lo + Math.floor(((hi - lo) * (j + 1)) / (k + 1));
      }
      if (n < ORDER_MIN || n > ORDER_MAX) return null;
      out.set(order[i + j].id, n);
    }
    i = end;
  }
  const numbers = order.map((p) => out.get(p.id)!);
  for (let n = 1; n < numbers.length; n += 1) if (numbers[n] <= numbers[n - 1]) return null;
  return out;
}

/** A move is only worth suggesting when it is at least this many places. */
export const MOVE_MIN_GAP = 6;
export const RECOMMENDATION_CAP = 10;
const TOP = 10;

const valid = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 5;

/**
 * The three criteria for one project, 1–5 each. An office rating is used when
 * there is one. Otherwise the value is an estimate from what can be counted —
 * images for visual quality, breadth of design scope for significance,
 * "featured" and the year for strategic relevance — which is weak evidence
 * and is never enough, alone, to suggest moving a project.
 */
export function criteria(p: OrderProject, thisYear: number): { values: Record<Criterion, number>; rated: number; score: number } {
  const n = (p.gallery ?? []).length;
  const y = Number(p.year);
  const recency = Number.isFinite(y) && y > 0 ? Math.min(5, Math.max(1, 5 - (thisYear - y))) : 3;
  const scope = (p.designCategories ?? []).length;
  const estimate: Record<Criterion, number> = {
    visual: !p.cover ? 1 : n >= 20 ? 5 : n >= 10 ? 4 : n >= 6 ? 3 : n >= 3 ? 2 : 1,
    significance: scope >= 4 ? 5 : scope === 3 ? 4 : scope === 2 ? 3 : 2,
    strategic: ((p.featured ? 5 : 3) + recency) / 2,
  };
  const values = { ...estimate };
  let rated = 0;
  for (const c of CRITERIA) {
    const r = p.curationRatings?.[c];
    if (valid(r)) {
      values[c] = r;
      rated += 1;
    }
  }
  const score = Math.round(((values.visual + values.significance + values.strategic) / 3) * 100) / 100;
  return { values, rated, score };
}

/**
 * Reads the placed projects, in the order the office set, against their
 * ratings. Returns advice only.
 *
 * Ranking is tie-aware: a project's fair place is the whole range its score
 * shares with equal scores, so equal projects never produce a suggestion
 * between themselves. A move is suggested only when the project sits at least
 * MOVE_MIN_GAP places outside that range and has at least one office rating.
 * The first PROTECTED_TOP places are an editorial choice: nothing is suggested
 * into them or out of them. Pending projects are not part of this reading.
 */
export function review(placed: readonly OrderProject[], thisYear: number): { recommendations: Recommendation[]; coverage: { rated: number; total: number; suggested: number } } {
  const rows = placed.map((p, i) => ({ p, position: i + 1, ...criteria(p, thisYear) }));
  const name = (p: OrderProject) => p.title?.en ?? p.slug;
  const moves: (Recommendation & { gap: number })[] = [];

  for (const row of rows) {
    if (row.rated === 0 || row.position <= PROTECTED_TOP) continue;
    const better = rows.filter((x) => x.score > row.score).length;
    const equal = rows.filter((x) => x.score === row.score).length;
    const lo = Math.max(better + 1, PROTECTED_TOP + 1);
    const hi = Math.max(better + equal, lo);
    const basis = row.rated === 3 ? 'office ratings' : `${row.rated} of 3 office ratings, the rest estimated from data`;
    const scores = `visual ${row.values.visual}, significance ${row.values.significance}, strategic ${row.values.strategic}`;
    if (row.position - hi >= MOVE_MIN_GAP) {
      moves.push({
        kind: 'move-up', id: row.p.id, title: name(row.p), from: row.position, to: hi, rated: row.rated, gap: row.position - hi,
        text: `${name(row.p)} is at ${row.position} of ${rows.length}; its ratings (${scores}) would put it near ${hi}. Based on ${basis}.`,
      });
    } else if (lo - row.position >= MOVE_MIN_GAP) {
      moves.push({
        kind: 'move-down', id: row.p.id, title: name(row.p), from: row.position, to: lo, rated: row.rated, gap: lo - row.position,
        text: `${name(row.p)} is at ${row.position} of ${rows.length}; its ratings (${scores}) would put it near ${lo}. Based on ${basis}.`,
      });
    }
  }
  moves.sort((a, b) => b.gap - a.gap || a.id!.localeCompare(b.id!));

  const notes: Recommendation[] = [];
  for (const row of rows.slice(0, TOP)) {
    const v = row.p.curationRatings?.visual;
    if (valid(v) && v <= 2)
      notes.push({ kind: 'imagery', id: row.p.id, title: name(row.p), from: row.position, rated: row.rated, text: `${name(row.p)} is at ${row.position} with an office visual rating of ${v}. Better images, or a later place, would strengthen the opening of the page.` });
  }
  const sectorOf = new Map<string, number>();
  rows.forEach((r) => sectorOf.set(primarySector(r.p), (sectorOf.get(primarySector(r.p)) ?? 0) + 1));
  const top = rows.slice(0, TOP);
  if (top.length === TOP) {
    const inTop = new Map<string, number>();
    top.forEach((r) => inTop.set(primarySector(r.p), (inTop.get(primarySector(r.p)) ?? 0) + 1));
    for (const [sector, count] of [...inTop].sort((a, b) => a[0].localeCompare(b[0])))
      if (count > TOP * 0.6) notes.push({ kind: 'diversity', text: `${count} of the first ${TOP} projects are ${sector}. A visitor who stops there sees little of the other work.` });
    for (const [sector, count] of [...sectorOf].sort((a, b) => a[0].localeCompare(b[0])))
      if (count >= 2 && !inTop.has(sector) && sector !== 'none')
        notes.push({ kind: 'diversity', text: `None of the first ${TOP} projects is ${sector}, although the portfolio has ${count}.` });
  }

  const recommendations = [...moves.map(({ gap: _gap, ...m }) => m), ...notes].slice(0, RECOMMENDATION_CAP);
  return { recommendations, coverage: { rated: rows.filter((r) => r.rated > 0).length, total: rows.length, suggested: rows.filter((r) => r.rated === 0 && !!r.p.curationSuggested).length } };
}

export function assess(projects: readonly OrderProject[], now: Date): OrderProposal {
  const thisYear = now.getUTCFullYear();
  const live = publicOrder(projects);
  const order = live.filter((p) => !p.curationPending);
  const placedCount = order.length;
  const pending = live
    .filter((p) => p.curationPending)
    .map((p) => ({ p, score: measurableScore(p, thisYear) }))
    .sort((a, b) => b.score - a.score || time(a.p) - time(b.p) || a.p.id.localeCompare(b.p.id));
  const scores = new Map(live.map((p) => [p.id, measurableScore(p, thisYear)]));
  const nudged = new Set<string>();

  for (const { p, score } of pending) {
    const ranked = order.filter((x) => scores.get(x.id)! >= score).length;
    const wanted = Math.max(ranked, Math.min(PROTECTED_TOP, placedCount));
    let index = Math.min(wanted, order.length);
    while (index < order.length && index - wanted < 4 && makesRun(order, index, primarySector(p))) index += 1;
    if (index !== wanted) nudged.add(p.id);
    order.splice(index, 0, p);
  }

  const fitted = fit(order);
  const renumbered = fitted === null;
  const number = (p: OrderProject, i: number) => (fitted ? fitted.get(p.id)! : (i + 1) * ORDER_STEP);

  const sequence: OrderRow[] = order.map((p, i) => {
    const row: OrderRow = { id: p.id, slug: p.slug, title: p.title?.en ?? p.slug, position: i + 1, from: p.sortOrder, sortOrder: number(p, i), pending: p.curationPending };
    if (p.curationPending) {
      row.reason =
        `New project. Suggested at ${i + 1} of ${order.length} from what can be counted (images, year, featured)` +
        (placedCount >= PROTECTED_TOP ? `; never suggested into the first ${PROTECTED_TOP}` : '') +
        (nudged.has(p.id) ? '; moved down to avoid three projects of one sector in a row' : '') +
        '. Design quality is yours to judge: change the number if it belongs elsewhere.';
    }
    return row;
  });

  const flags: OrderFlag[] = [];
  for (let i = 0; i + 2 < order.length; i += 1) {
    const s = primarySector(order[i]);
    if (s === primarySector(order[i + 1]) && s === primarySector(order[i + 2])) {
      let last = i + 3;
      while (last < order.length && primarySector(order[last]) === s) last += 1;
      flags.push({ kind: 'adjacency', positions: [i + 1, last], text: `${last - i} ${s} projects in a row (positions ${i + 1}–${last}).` });
      i = last - 1;
    }
  }
  order.slice(0, 10).forEach((p, i) => {
    if (!p.cover) flags.push({ kind: 'cover', positions: [i + 1], text: `Position ${i + 1} (${p.title?.en ?? p.slug}) has no cover image.` });
    else if ((p.gallery ?? []).length < 4)
      flags.push({ kind: 'imagery', positions: [i + 1], text: `Position ${i + 1} (${p.title?.en ?? p.slug}) has only ${(p.gallery ?? []).length} gallery images.` });
  });
  const placed = live.filter((p) => !p.curationPending);
  const seen = new Map<number, number>();
  placed.forEach((p) => seen.set(p.sortOrder, (seen.get(p.sortOrder) ?? 0) + 1));
  for (const [n, count] of seen)
    if (count > 1) flags.push({ kind: 'duplicate', positions: [], text: `${count} projects share display order ${n}; between them the newest is shown first.` });

  // A published page with nothing to read: named so someone can supply it. Nothing is written for it.
  // (Only when the caller loaded those fields; a list without them says nothing about them.)
  for (const p of order) {
    if (p.description === undefined || p.specs === undefined) continue;
    const missing = [p.description.length ? '' : 'description', p.specs.length ? '' : 'specifications'].filter(Boolean);
    if (missing.length) flags.push({ kind: 'content', positions: [order.indexOf(p) + 1], text: `${p.title?.en ?? p.slug} has no ${missing.join(' and no ')}. Its page and card can only say what its title says.` });
  }
  const advice = review(placed, thisYear);

  return {
    version: 2,
    generatedAt: now.toISOString(),
    count: order.length,
    pending: pending.length,
    renumbered,
    changes: sequence.some((r) => r.pending || r.sortOrder !== r.from),
    sequence,
    flags,
    recommendations: advice.recommendations,
    coverage: advice.coverage,
  };
}

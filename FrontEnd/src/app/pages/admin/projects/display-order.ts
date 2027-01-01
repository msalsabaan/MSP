/**
 * The "Display order" field of the project editor. The public Projects page
 * lists published projects by this number, lowest first; it is separate from
 * the project No. printed on the card.
 *
 * A number input hands back a number, null (cleared) or — from older records —
 * nothing at all. The API only accepts a whole number, so the value is settled
 * here before it is sent.
 */

/** Postgres `integer` bounds: the column cannot hold anything outside them. */
const MAX = 2_147_483_647;
const MIN = -2_147_483_648;

/** The whole number to save, or null when what was typed is not one. An empty
 *  field means "no preference" and saves as 0, the column's default. */
export function parseDisplayOrder(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return 0;
  const n = typeof value === 'number' ? value : Number(String(value).trim());
  return Number.isInteger(n) && n >= MIN && n <= MAX ? n : null;
}

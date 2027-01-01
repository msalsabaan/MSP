import { parseDisplayOrder } from './display-order';

describe('parseDisplayOrder', () => {
  it('keeps a whole number as typed', () => {
    expect(parseDisplayOrder(3)).toBe(3);
    expect(parseDisplayOrder(0)).toBe(0);
    expect(parseDisplayOrder('12')).toBe(12);
  });

  it('saves a cleared or missing field as 0, the default', () => {
    expect(parseDisplayOrder(null)).toBe(0);
    expect(parseDisplayOrder(undefined)).toBe(0);
    expect(parseDisplayOrder('')).toBe(0);
  });

  it('refuses anything that is not a whole number', () => {
    expect(parseDisplayOrder(1.5)).toBeNull();
    expect(parseDisplayOrder('abc')).toBeNull();
    expect(parseDisplayOrder(Number.NaN)).toBeNull();
  });

  it('refuses a number the database column cannot hold', () => {
    expect(parseDisplayOrder(2_147_483_648)).toBeNull();
    expect(parseDisplayOrder(-2_147_483_649)).toBeNull();
  });
});

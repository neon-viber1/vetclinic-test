import { describe, expect, it } from 'vitest';
import { containedVat, formatEur, invoiceTotal, PRICE_LIST } from './invoice';

describe('invoice', () => {
  it('has the fixed price list', () => {
    expect(PRICE_LIST.map((p) => p.unitCents)).toEqual([4500, 3000, 6000, 8500]);
  });
  it('formats EUR with two decimals', () => {
    expect(formatEur(0)).toBe('€0.00');
    expect(formatEur(4500)).toBe('€45.00');
    expect(formatEur(10500)).toBe('€105.00');
  });
  it('does not add VAT to the total', () => {
    const lines = [{ itemId: 'consultation', quantity: 1 }];
    expect(invoiceTotal(lines)).toBe(4500);
    expect(invoiceTotal(lines)).not.toBe(Math.round(4500 * 1.21));
    expect(invoiceTotal([{ itemId: 'vaccination', quantity: 2 }])).toBe(6000);
    expect(invoiceTotal([])).toBe(0);
  });
  it('sums all items', () => {
    const lines = PRICE_LIST.map((p) => ({ itemId: p.id, quantity: 1 }));
    expect(invoiceTotal(lines)).toBe(22000);
    expect(containedVat(22000)).toBe(3818);
  });
  it('computes contained VAT', () => {
    expect(containedVat(4500)).toBe(781);
    expect(containedVat(10500)).toBe(1822);
    expect(containedVat(0)).toBe(0);
  });
});

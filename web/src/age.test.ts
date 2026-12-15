import { formatAge } from './age';

const now = new Date(2026, 5, 15); // 15 Jun 2026
describe('formatAge', () => {
  it('whole years', () => {
    expect(formatAge('2018-03-12', now)).toBe('8 yrs');
    expect(formatAge('2018-06-16', now)).toBe('7 yrs');
    expect(formatAge('2025-06-15', now)).toBe('1 yr');
  });
  it('months under a year', () => {
    expect(formatAge('2026-01-10', now)).toBe('5 mo');
    expect(formatAge('2026-06-01', now)).toBe('0 mo');
  });
  it('missing or invalid', () => {
    expect(formatAge(undefined, now)).toBe('—');
    expect(formatAge('garbage', now)).toBe('—');
    expect(formatAge('2030-01-01', now)).toBe('—');
  });
});

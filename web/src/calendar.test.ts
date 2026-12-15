import { addWeeks, clinicParts, dayId, formatWeekLabel, mondayOf, weekDays } from './calendar';

const k = (y: number, m: number, d: number) => ({ y, m, d });

describe('calendar helpers', () => {
  it('mondayOf maps Monday, Saturday and Sunday', () => {
    expect(dayId(mondayOf(k(2026, 12, 14)))).toBe('2026-12-14');
    expect(dayId(mondayOf(k(2026, 12, 19)))).toBe('2026-12-14');
    expect(dayId(mondayOf(k(2026, 12, 20)))).toBe('2026-12-14');
  });
  it('formats the week label', () => {
    expect(formatWeekLabel(k(2026, 12, 14))).toBe('14 Dec - 19 Dec 2026');
    expect(formatWeekLabel(k(2026, 12, 28))).toBe('28 Dec - 2 Jan 2027');
  });
  it('addWeeks moves by seven days', () => {
    expect(dayId(addWeeks(k(2026, 12, 14), 1))).toBe('2026-12-21');
    expect(dayId(addWeeks(k(2026, 12, 14), -2))).toBe('2026-11-30');
  });
  it('DST week has six distinct days', () => {
    const ids = weekDays(mondayOf(k(2026, 10, 25))).map(dayId);
    expect(new Set(ids).size).toBe(6);
    expect(ids[0]).toBe('2026-10-19');
  });
  it('clinicParts uses Europe/Amsterdam', () => {
    expect(clinicParts('2026-12-14T08:00:00Z')).toMatchObject({ d: 14, hour: 9 });
    expect(clinicParts('2026-12-14T23:30:00Z')).toMatchObject({ d: 15, hour: 0 });
  });
});

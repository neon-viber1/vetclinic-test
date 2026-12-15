import { TIME_SLOTS, isSameClinicDay, toStartIso } from './booking';

describe('booking helpers', () => {
  it('offers only :00 and :30 from 08:00 to 17:30', () => {
    expect(TIME_SLOTS).toHaveLength(20);
    expect(TIME_SLOTS[0]).toBe('08:00');
    expect(TIME_SLOTS[19]).toBe('17:30');
    expect(TIME_SLOTS.every((t) => /:(00|30)$/.test(t))).toBe(true);
  });
  it('uses the right offset in winter and summer', () => {
    expect(toStartIso('2026-12-17', '09:00')).toBe('2026-12-17T09:00:00+01:00');
    expect(toStartIso('2026-07-15', '09:00')).toBe('2026-07-15T09:00:00+02:00');
  });
  it('compares against the clinic date, not UTC', () => {
    const late = new Date('2026-12-16T23:30:00+01:00');
    expect(isSameClinicDay('2026-12-16', late)).toBe(true);
    expect(isSameClinicDay('2026-12-17', late)).toBe(false);
    const afterMidnight = new Date('2026-12-17T00:30:00+01:00');
    expect(isSameClinicDay('2026-12-17', afterMidnight)).toBe(true);
    expect(isSameClinicDay('2026-12-16', afterMidnight)).toBe(false);
  });
});

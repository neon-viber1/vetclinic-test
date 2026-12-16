import { CLINIC_TIME_ZONE, dayId, todayKey } from './calendar';

export const DURATION_MINUTES = 30;

/** Start times offered by the booking form: 08:00 to 17:30, only :00 and :30. */
export const TIME_SLOTS: string[] = Array.from({ length: 20 }, (_, i) => {
  const h = 8 + Math.floor(i / 2);
  return `${String(h).padStart(2, '0')}:${i % 2 ? '30' : '00'}`;
});

/** True when the YYYY-MM-DD date is today's date in clinic time. */
export function isSameClinicDay(dateStr: string, now: Date = new Date()): boolean {
  return dateStr === dayId(todayKey(now));
}

const offsetFmt = new Intl.DateTimeFormat('en-US', { timeZone: CLINIC_TIME_ZONE, timeZoneName: 'longOffset' });

function offsetMinutes(at: Date): number {
  const name = offsetFmt.formatToParts(at).find((p) => p.type === 'timeZoneName')?.value ?? 'GMT';
  const m = /GMT([+-])(\d{2}):?(\d{2})?/.exec(name);
  if (!m) return 0;
  return (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0));
}

/** Converts a clinic-local date (YYYY-MM-DD) and time (HH:MM) to an ISO string with offset. */
export function toStartIso(dateStr: string, hhmm: string): string {
  const [y, mo, d] = dateStr.split('-').map(Number);
  const [h, mi] = hhmm.split(':').map(Number);
  const asUtc = Date.UTC(y, mo - 1, d, h, mi);
  // Resolve the offset in effect at that local time (two passes handle DST edges).
  let off = offsetMinutes(new Date(asUtc));
  off = offsetMinutes(new Date(asUtc - off * 60000));
  const sign = off < 0 ? '-' : '+';
  const abs = Math.abs(off);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dateStr}T${hhmm}:00${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

export const SAME_DAY_MSG = 'Same-day bookings are not allowed unless Walk-in (front desk) is ticked';

/** Date rule shared by booking and rescheduling; returns an error message or null. */
export function dateError(date: string, walkIn: boolean, now: Date = new Date()): string | null {
  if (!date) return 'Choose a date';
  if (isSameClinicDay(date, now) && !walkIn) return SAME_DAY_MSG;
  return null;
}

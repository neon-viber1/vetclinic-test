export const CLINIC_TIME_ZONE = 'Europe/Amsterdam';
export const FIRST_HOUR = 8;
export const LAST_HOUR = 17; // last row starts at 17:00, ending at 18:00

export interface DayKey { y: number; m: number; d: number }

const fmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: CLINIC_TIME_ZONE,
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** Calendar date and time of an instant in clinic local time. */
export function clinicParts(input: string | Date): DayKey & { hour: number; minute: number } {
  const p = Object.fromEntries(fmt.formatToParts(typeof input === 'string' ? new Date(input) : input).map((x) => [x.type, x.value]));
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day), hour: Number(p.hour), minute: Number(p.minute) };
}

const utc = (k: DayKey) => Date.UTC(k.y, k.m - 1, k.d);
const fromUtc = (ms: number): DayKey => {
  const dt = new Date(ms);
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
};

export function addDays(k: DayKey, n: number): DayKey {
  return fromUtc(utc(k) + n * 86400000);
}

/** Monday of the week containing the day; Sunday belongs to the preceding Monday. */
export function mondayOf(k: DayKey): DayKey {
  const dow = new Date(utc(k)).getUTCDay(); // 0 = Sunday
  return addDays(k, -((dow + 6) % 7));
}

export const addWeeks = (monday: DayKey, n: number) => addDays(monday, 7 * n);
export const weekDays = (monday: DayKey): DayKey[] => [0, 1, 2, 3, 4, 5].map((i) => addDays(monday, i));
export const todayKey = (now: Date = new Date()): DayKey => {
  const { y, m, d } = clinicParts(now);
  return { y, m, d };
};

const pad = (n: number) => String(n).padStart(2, '0');
export const dayId = (k: DayKey) => `${k.y}-${pad(k.m)}-${pad(k.d)}`;
export const hourLabel = (h: number) => `${pad(h)}:00`;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const weekdayName = (i: number) => WEEKDAYS[i];

/** e.g. "14 Dec - 19 Dec 2026" (Monday to Saturday). */
export function formatWeekLabel(monday: DayKey): string {
  const sat = addDays(monday, 5);
  return `${monday.d} ${MONTHS[monday.m - 1]} - ${sat.d} ${MONTHS[sat.m - 1]} ${sat.y}`;
}

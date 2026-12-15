import { store, type Vaccination } from './store.js';

export const CLINIC_TIME_ZONE = 'Europe/Amsterdam';

const fmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: CLINIC_TIME_ZONE,
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** True when the instant falls Mon-Sat, 08:00 <= time < 18:00 in clinic local time. */
export function isWithinClinicHours(startMs: number): boolean {
  const parts = Object.fromEntries(fmt.formatToParts(new Date(startMs)).map((p) => [p.type, p.value]));
  if (parts.weekday === 'Sun') return false;
  const minutes = Number(parts.hour) * 60 + Number(parts.minute);
  return minutes >= 8 * 60 && minutes < 18 * 60;
}

/** Half-open interval overlap: back-to-back ranges do not overlap. */
export function overlaps(aStart: number, aDur: number, bStart: number, bDur: number): boolean {
  return aStart < bStart + bDur * 60000 && bStart < aStart + aDur * 60000;
}

export function findConflict(vetId: string, startMs: number, durationMinutes: number, excludeId?: string) {
  return store.appointments.find(
    (a) =>
      a.vetId === vetId &&
      a.status !== 'cancelled' &&
      a.id !== excludeId &&
      overlaps(startMs, durationMinutes, new Date(a.start).getTime(), a.durationMinutes),
  );
}

/** Today's calendar date (YYYY-MM-DD) in clinic time. */
export function todayClinicDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: CLINIC_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/**
 * A vaccination is overdue when its next due date is before today's clinic date and no newer
 * record of the same vaccine (case-insensitive, same patient) has been given since.
 */
export function isOverdue(v: Vaccination, all: Vaccination[], today: string): boolean {
  if (!v.nextDueDate || v.nextDueDate >= today) return false;
  const name = v.vaccine.toLowerCase();
  return !all.some(
    (o) => o.id !== v.id && o.patientId === v.patientId && o.vaccine.toLowerCase() === name && o.givenDate > v.givenDate,
  );
}

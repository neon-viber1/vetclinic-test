/** Cancellation policy thresholds, in hours before the appointment start. */
export const CLIENT_MIN_NOTICE_HOURS = 2;
export const FREE_CANCELLATION_HOURS = 24;

export type CancelRole = 'staff' | 'client';

export function hoursToStart(startMs: number, nowMs: number): number {
  return (startMs - nowMs) / 3_600_000;
}

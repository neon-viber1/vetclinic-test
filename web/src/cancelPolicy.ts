export const CLIENT_MIN_NOTICE_HOURS = 2;
export const FREE_CANCELLATION_HOURS = 24;

export type Role = 'staff' | 'client';

export interface CancelPolicy {
  /** Clients may not cancel less than CLIENT_MIN_NOTICE_HOURS before the start. */
  blocked: boolean;
  /** Less than FREE_CANCELLATION_HOURS before the start: a late-cancellation fee applies. */
  fee: boolean;
  /** FREE_CANCELLATION_HOURS or more ahead: a reason is required. */
  reasonRequired: boolean;
}

export function cancelPolicy(startIso: string, role: Role, now: Date = new Date()): CancelPolicy {
  const hours = (new Date(startIso).getTime() - now.getTime()) / 3_600_000;
  return {
    blocked: role === 'client' && hours < CLIENT_MIN_NOTICE_HOURS,
    fee: hours < FREE_CANCELLATION_HOURS,
    reasonRequired: hours >= FREE_CANCELLATION_HOURS,
  };
}

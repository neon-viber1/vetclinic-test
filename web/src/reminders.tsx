import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export interface Reminder {
  appointmentId: string;
  start: string;
  vetId: string;
  calledAt: string | null;
  patient: { id: string; name: string };
  owner: { id: string; name: string; phone: string | null; email: string | null };
}

interface RemindersState {
  reminders: Reminder[];
  error: string | null;
  loading: boolean;
  notCalledCount: number;
  markCalled: (appointmentId: string) => Promise<void>;
}

const Ctx = createContext<RemindersState | null>(null);

export function RemindersProvider({ children }: { children: ReactNode }) {
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let stale = false;
    fetch('/api/reminders')
      .then((res) => {
        if (!res.ok) throw new Error(`/api/reminders failed with ${res.status}`);
        return res.json() as Promise<Reminder[]>;
      })
      .then((list) => { if (!stale) { setReminders(list); setError(null); } })
      .catch((e: Error) => { if (!stale) setError(e.message); })
      .finally(() => { if (!stale) setLoading(false); });
    return () => { stale = true; };
  }, []);

  const markCalled = useCallback(async (appointmentId: string) => {
    try {
      const res = await fetch(`/api/reminders/${encodeURIComponent(appointmentId)}/called`, { method: 'POST' });
      if (!res.ok) throw new Error(`could not mark as called (${res.status})`);
      const body = (await res.json()) as { calledAt: string };
      setReminders((list) => list.map((r) => (r.appointmentId === appointmentId ? { ...r, calledAt: body.calledAt } : r)));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  const value = useMemo<RemindersState>(
    () => ({ reminders, error, loading, markCalled, notCalledCount: reminders.filter((r) => r.calledAt === null).length }),
    [reminders, error, loading, markCalled],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useReminders(): RemindersState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useReminders must be used inside RemindersProvider');
  return v;
}

import { useEffect, useMemo, useState } from 'react';
import { RemindersCard } from '../components/RemindersCard';
import { clinicParts, dayId, todayKey } from '../calendar';

interface Appointment { id: string; patientId: string; vetId: string; start: string; durationMinutes: number; reason: string; status: string }
interface Patient { id: string; name: string }

const VET_IDS = ['vet-1', 'vet-2', 'vet-3'];
const pad = (n: number) => String(n).padStart(2, '0');

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} failed with ${res.status}`);
  return (await res.json()) as T;
}

export function DashboardPage() {
  const [vet, setVet] = useState('');
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [error, setError] = useState<string | null>(null);
  const today = todayKey();
  const todayId = dayId(today);

  useEffect(() => {
    getJson<Patient[]>('/api/patients').then(setPatients).catch((e: Error) => setError(e.message));
  }, []);

  useEffect(() => {
    // Generous UTC range; appointments are bucketed by clinic-local date below.
    const from = new Date(Date.UTC(today.y, today.m - 1, today.d - 1)).toISOString();
    const to = new Date(Date.UTC(today.y, today.m - 1, today.d + 2)).toISOString();
    let stale = false;
    getJson<Appointment[]>(`/api/appointments?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`)
      .then((list) => { if (!stale) { setAppointments(list); setError(null); } })
      .catch((e: Error) => { if (!stale) setError(e.message); });
    return () => { stale = true; };
  }, [todayId]); // eslint-disable-line react-hooks/exhaustive-deps

  const names = useMemo(() => new Map(patients.map((p) => [p.id, p.name])), [patients]);
  const now = Date.now();
  const items = appointments
    .filter((a) => a.status !== 'cancelled' && (!vet || a.vetId === vet) && dayId(clinicParts(a.start)) === todayId)
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const attention = items.filter((a) => a.status === 'scheduled' && Date.parse(a.start) + a.durationMinutes * 60000 <= now);
  const upcoming = items.filter((a) => a.status === 'scheduled' && Date.parse(a.start) >= now);
  const time = (a: Appointment) => { const p = clinicParts(a.start); return `${pad(p.hour)}:${pad(p.minute)}`; };
  const name = (a: Appointment) => names.get(a.patientId) ?? a.patientId;

  return (
    <section>
      <div>
        <label>
          Vet{' '}
          <select aria-label="Vet" value={vet} onChange={(e) => setVet(e.target.value)}>
            <option value="">All vets</option>
            {VET_IDS.map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
        </label>
      </div>
      {error && <p role="alert">Could not load schedule: {error}</p>}
      <p data-testid="schedule-summary">{items.length} appointments today, {upcoming.length} upcoming</p>
      <RemindersCard />
      <section data-testid="today-schedule">
        <h2>Today&apos;s schedule</h2>
        {items.length === 0 ? (
          <p data-testid="schedule-empty">No appointments today</p>
        ) : (
          <ul>
            {items.map((a) => (
              <li key={a.id} data-testid={`schedule-item-${a.id}`}>
                <strong>{time(a)}</strong> {name(a)} — {a.reason} ({a.vetId}, {a.status})
              </li>
            ))}
          </ul>
        )}
      </section>
      <section data-testid="needs-attention">
        <h2>Needs attention</h2>
        {attention.length === 0 ? (
          <p>Nothing needs attention</p>
        ) : (
          <ul>
            {attention.map((a) => (
              <li key={a.id} data-testid={`attention-item-${a.id}`}>
                <strong>{time(a)}</strong> {name(a)} — {a.reason}
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  );
}

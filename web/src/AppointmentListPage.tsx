import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import './calendar.css';
import { AppointmentsTabs } from './AppointmentsTabs';
import { clinicParts, dayId } from './calendar';

interface Appointment { id: string; patientId: string; vetId: string; start: string; durationMinutes: number; reason: string; status: string }
interface Patient { id: string; name: string; ownerName?: string }

const VET_IDS = ['vet-1', 'vet-2', 'vet-3'];
const STATUSES: { value: string; label: string }[] = [
  { value: '', label: 'Any status' },
  { value: 'attention', label: 'Needs attention' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n: number) => String(n).padStart(2, '0');

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} failed with ${res.status}`);
  return (await res.json()) as T;
}

function formatDate(start: string) {
  const p = clinicParts(start);
  const wd = WEEKDAYS[new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay()];
  return `${wd} ${p.d} ${MONTHS[p.m - 1]} ${p.y}`;
}

export function AppointmentListPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const vet = params.get('vet') ?? '';
  const day = params.get('day') ?? '';
  const status = params.get('status') ?? '';
  const [state, setState] = useState<'loading' | 'error' | 'ready'>('loading');
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let stale = false;
    setState('loading');
    Promise.all([getJson<Appointment[]>('/api/appointments'), getJson<Patient[]>('/api/patients')]).then(
      ([a, p]) => { if (!stale) { setAppointments(a); setPatients(p); setState('ready'); } },
      () => { if (!stale) setState('error'); },
    );
    return () => { stale = true; };
  }, [attempt]);

  const setFilter = useCallback((key: string, value: string) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (value) next.set(key, value); else next.delete(key);
      return next;
    }, { replace: true });
  }, [setParams]);

  const byPatient = useMemo(() => new Map(patients.map((p) => [p.id, p])), [patients]);
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const now = new Date();
    return appointments.filter((a) => {
      const p = byPatient.get(a.patientId);
      if (needle && !((p?.name ?? '').toLowerCase().includes(needle) || (p?.ownerName ?? '').toLowerCase().includes(needle))) return false;
      if (vet && a.vetId !== vet) return false;
      if (day && dayId(clinicParts(a.start)) !== day) return false;
      if (status === 'attention') return a.status === 'scheduled' && Date.parse(a.start) + a.durationMinutes * 60000 <= now.getTime();
      if (status && a.status !== status) return false;
      return true;
    });
  }, [appointments, byPatient, q, vet, day, status]);

  return (
    <section>
      <h2>Appointments</h2>
      <AppointmentsTabs />
      <div className="cal-controls list-filters">
        <input type="search" aria-label="Search animal or owner" placeholder="Search animal or owner" value={q} onChange={(e) => setFilter('q', e.target.value)} />
        <select aria-label="Vet" value={vet} onChange={(e) => setFilter('vet', e.target.value)}>
          <option value="">All vets</option>
          {VET_IDS.map((v) => <option key={v} value={v}>{v}</option>)}
        </select>
        <input type="date" aria-label="Day" value={day} onChange={(e) => setFilter('day', e.target.value)} />
        <button type="button" onClick={() => setFilter('day', '')}>Clear day</button>
        <select aria-label="Status" value={status} onChange={(e) => setFilter('status', e.target.value)}>
          {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
        <button type="button" onClick={() => setParams({}, { replace: true })}>Clear filters</button>
      </div>
      {state === 'loading' && <p>Loading...</p>}
      {state === 'error' && (
        <p role="alert">Could not load appointments. <button type="button" onClick={() => setAttempt((n) => n + 1)}>Retry</button></p>
      )}
      {state === 'ready' && (
        <>
          <p data-testid="result-count">{rows.length} {rows.length === 1 ? 'appointment' : 'appointments'}</p>
          {rows.length === 0 ? <p>No appointments found</p> : (
            <table className="appt-list">
              <thead>
                <tr><th>Date</th><th>Time</th><th>Animal</th><th>Owner</th><th>Vet</th><th>Reason</th><th>Status</th></tr>
              </thead>
              <tbody>
                {rows.map((a) => {
                  const p = byPatient.get(a.patientId);
                  const t = clinicParts(a.start);
                  return (
                    <tr key={a.id} data-testid={`row-${a.id}`}>
                      <td>{formatDate(a.start)}</td>
                      <td>{pad(t.hour)}:{pad(t.minute)}</td>
                      <td><Link to={`/patients/${a.patientId}`}>{p?.name ?? a.patientId}</Link></td>
                      <td>{p?.ownerName ?? ''}</td>
                      <td>{a.vetId}</td>
                      <td>{a.reason}</td>
                      <td>
                        {a.status}
                        {a.status === 'completed' && (
                          <>{' '}<Link to={`/appointments/${a.id}/invoice`}>Invoice</Link></>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </>
      )}
    </section>
  );
}

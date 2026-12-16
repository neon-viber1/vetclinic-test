import { useEffect, useMemo, useState } from 'react';
import './calendar.css';
import { AppointmentsTabs } from './AppointmentsTabs';
import {
  FIRST_HOUR, LAST_HOUR, addDays, addWeeks, clinicParts, dayId, formatWeekLabel, hourLabel, mondayOf, todayKey, weekDays, weekdayName,
  type DayKey,
} from './calendar';
import { BookAppointmentDialog } from './components/BookAppointmentDialog';
import { AppointmentPanel } from './components/AppointmentPanel';

interface Appointment { id: string; patientId: string; vetId: string; start: string; durationMinutes: number; reason: string; status: string }
interface Patient { id: string; name: string }

const VET_IDS = ['vet-1', 'vet-2', 'vet-3'];
const HOURS = Array.from({ length: LAST_HOUR - FIRST_HOUR + 1 }, (_, i) => FIRST_HOUR + i);

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} failed with ${res.status}`);
  return (await res.json()) as T;
}

export function AppointmentsPage() {
  const [monday, setMonday] = useState<DayKey>(() => mondayOf(todayKey()));
  const [vet, setVet] = useState('');
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [booking, setBooking] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const today = dayId(todayKey());
  const days = useMemo(() => weekDays(monday), [monday]);

  useEffect(() => {
    getJson<Patient[]>('/api/patients').then(setPatients).catch((e: Error) => setError(e.message));
  }, []);

  useEffect(() => {
    // Generous UTC range; appointments are bucketed by clinic-local date below.
    const from = new Date(Date.UTC(monday.y, monday.m - 1, monday.d - 1)).toISOString();
    const sun = addDays(monday, 6);
    const to = new Date(Date.UTC(sun.y, sun.m - 1, sun.d + 2)).toISOString();
    let stale = false;
    getJson<Appointment[]>(`/api/appointments?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`)
      .then((list) => { if (!stale) { setAppointments(list); setError(null); } })
      .catch((e: Error) => { if (!stale) setError(e.message); });
    return () => { stale = true; };
  }, [monday]);

  function onBooked(a: Appointment) {
    setBooking(false);
    const week = mondayOf(clinicParts(a.start));
    if (dayId(week) !== dayId(monday)) setMonday(week); // week fetch will include the new appointment
    setAppointments((list) => (list.some((x) => x.id === a.id) ? list : [...list, a]));
  }

  function onCancelled(a: Appointment) {
    setSelectedId(null);
    setAppointments((list) => list.map((x) => (x.id === a.id ? a : x)));
  }

  function onRescheduled(a: Appointment) {
    setSelectedId(null);
    const week = mondayOf(clinicParts(a.start));
    if (dayId(week) !== dayId(monday)) setMonday(week);
    setAppointments((list) => list.map((x) => (x.id === a.id ? a : x)));
  }

  const names = useMemo(() => new Map(patients.map((p) => [p.id, p.name])), [patients]);
  const selected = appointments.find((a) => a.id === selectedId);
  const cells = useMemo(() => {
    const map = new Map<string, Appointment[]>();
    for (const a of appointments) {
      if (a.status === 'cancelled' || (vet && a.vetId !== vet)) continue;
      const p = clinicParts(a.start);
      const key = `${dayId(p)}-${String(p.hour).padStart(2, '0')}`;
      map.set(key, [...(map.get(key) ?? []), a]);
    }
    return map;
  }, [appointments, vet]);

  return (
    <section>
      <h2>Appointments</h2>
      <AppointmentsTabs />
      <div className="cal-controls">
        <button type="button" onClick={() => setMonday(addWeeks(monday, -1))}>Previous week</button>
        <button type="button" onClick={() => setMonday(mondayOf(todayKey()))}>Today</button>
        <button type="button" onClick={() => setMonday(addWeeks(monday, 1))}>Next week</button>
        <button type="button" data-testid="book-appointment-button" onClick={() => setBooking(true)}>Book appointment</button>
        <strong data-testid="week-label" aria-live="polite">{formatWeekLabel(monday)}</strong>
        <select aria-label="Vet" value={vet} onChange={(e) => setVet(e.target.value)}>
          <option value="">All vets</option>
          {VET_IDS.map((v) => <option key={v} value={v}>{v}</option>)}
        </select>
      </div>
      {booking && <BookAppointmentDialog patients={patients} onClose={() => setBooking(false)} onBooked={onBooked} />}
      {selected && (
        <AppointmentPanel
          key={selected.id}
          appointment={selected}
          patientName={names.get(selected.patientId) ?? selected.patientId}
          onClose={() => setSelectedId(null)}
          onCancelled={onCancelled}
          onRescheduled={onRescheduled}
        />
      )}
      {error && <p role="alert">Could not load appointments: {error}</p>}
      <div className="cal-scroll" tabIndex={0} role="region" aria-label="Appointments calendar">
      <div className="cal-grid" role="table" aria-label={`Appointments, week ${formatWeekLabel(monday)}`}>
        <div className="cal-row" role="row">
        <div className="cal-head" role="columnheader"><span className="sr-only">Time</span></div>
        {days.map((d, i) => {
          const id = dayId(d);
          const isToday = id === today;
          return (
            <div key={id} role="columnheader" data-testid={`day-header-${id}`} className={isToday ? 'cal-head today' : 'cal-head'} aria-current={isToday ? 'date' : undefined}>
              {weekdayName(i)} {d.d}
            </div>
          );
        })}
        </div>
        {HOURS.map((h) => (
          <Row key={h} hour={h} days={days} cells={cells} names={names} onSelect={setSelectedId} />
        ))}
      </div>
      </div>
    </section>
  );
}

function Row({ hour, days, cells, names, onSelect }: { hour: number; days: DayKey[]; cells: Map<string, Appointment[]>; names: Map<string, string>; onSelect: (id: string) => void }) {
  const hh = String(hour).padStart(2, '0');
  return (
    <div className="cal-row" role="row">
      <div className="cal-hour" role="rowheader" data-testid={`hour-label-${hh}`}>{hourLabel(hour)}</div>
      {days.map((d, i) => {
        const key = `${dayId(d)}-${hh}`;
        return (
          <div key={key} role="cell" className="cal-cell" data-testid={`cell-${key}`}>
            {(cells.get(key) ?? []).map((a) => {
              const patient = names.get(a.patientId) ?? a.patientId;
              const time = clinicParts(a.start);
              const at = `${String(time.hour).padStart(2, '0')}:${String(time.minute).padStart(2, '0')}`;
              // The name is set with title rather than aria-label: the existing specs use getByLabel('Vet'),
              // which would also match an aria-label containing the vet id.
              return (
                <button
                  type="button"
                  key={a.id}
                  onClick={() => onSelect(a.id)}
                  title={`${patient}, ${a.reason}, ${a.vetId}, ${at} on ${weekdayName(i)} ${d.d}`}
                  className={`appt appt-${a.vetId}`}
                  data-testid={`appt-${a.id}`}
                  data-vet={a.vetId}
                >
                  <strong>{patient}</strong> {a.reason} <span className="appt-vet">{a.vetId}</span>
                </button>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

import { useMemo, useState, type FormEvent } from 'react';
import { DURATION_MINUTES, TIME_SLOTS, isSameClinicDay, toStartIso } from '../booking';

export interface BookedAppointment { id: string; patientId: string; vetId: string; start: string; durationMinutes: number; reason: string; status: string }
interface Patient { id: string; name: string }

const VET_IDS = ['vet-1', 'vet-2', 'vet-3'];
const SAME_DAY_MSG = 'Same-day bookings are not allowed unless Walk-in (front desk) is ticked';

export function BookAppointmentDialog({ patients, onClose, onBooked }: {
  patients: Patient[];
  onClose: () => void;
  onBooked: (a: BookedAppointment) => void;
}) {
  const [search, setSearch] = useState('');
  const [patientId, setPatientId] = useState('');
  const [vetId, setVetId] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [reason, setReason] = useState('');
  const [walkIn, setWalkIn] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    return patients.filter((p) => p.name.toLowerCase().includes(q));
  }, [patients, search]);

  // A selection hidden by the search would still be submitted, so drop it.
  function onSearch(value: string) {
    setSearch(value);
    const q = value.trim().toLowerCase();
    const selected = patients.find((p) => p.id === patientId);
    if (selected && !selected.name.toLowerCase().includes(q)) setPatientId('');
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    const errs: Record<string, string> = {};
    if (!patientId) errs.patient = 'Select a patient';
    if (!vetId) errs.vet = 'Select a vet';
    if (!date) errs.date = 'Choose a date';
    else if (isSameClinicDay(date) && !walkIn) errs.date = SAME_DAY_MSG;
    if (!time) errs.time = 'Choose a start time';
    if (!reason.trim()) errs.reason = 'Enter a reason';
    setErrors(errs);
    setServerError(null);
    if (Object.keys(errs).length) return;
    setPending(true);
    try {
      const res = await fetch('/api/appointments', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ patientId, vetId, start: toStartIso(date, time), durationMinutes: DURATION_MINUTES, reason: reason.trim() }),
      });
      if (res.ok) {
        onBooked((await res.json()) as BookedAppointment);
        return;
      }
      let message = `Booking failed (${res.status})`;
      try {
        const body = (await res.json()) as { message?: string };
        if (body.message) message = body.message;
      } catch { /* keep generic message */ }
      setServerError(message);
    } catch {
      setServerError('Could not reach the server. Please try again.');
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="dialog-overlay">
      <div role="dialog" aria-modal="true" aria-label="Book appointment" data-testid="book-dialog" className="dialog">
        <h3>Book appointment</h3>
        <form onSubmit={submit} noValidate>
          <label>Search patients
            <input data-testid="book-patient-search" type="search" value={search} onChange={(e) => onSearch(e.target.value)} />
          </label>
          <label>Patient
            <select data-testid="book-patient" value={patientId} onChange={(e) => setPatientId(e.target.value)}>
              <option value="">Select patient</option>
              {matches.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          {errors.patient && <p className="field-error">{errors.patient}</p>}
          <label>Vet
            <select data-testid="book-vet" value={vetId} onChange={(e) => setVetId(e.target.value)}>
              <option value="">Select vet</option>
              {VET_IDS.map((v) => <option key={v} value={v}>{v}</option>)}
            </select>
          </label>
          {errors.vet && <p className="field-error">{errors.vet}</p>}
          <label>Date
            <input data-testid="book-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          {errors.date && <p className="field-error" data-testid="book-date-error">{errors.date}</p>}
          <label>Start time
            <select data-testid="book-time" value={time} onChange={(e) => setTime(e.target.value)}>
              <option value="">Select time</option>
              {TIME_SLOTS.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          {errors.time && <p className="field-error">{errors.time}</p>}
          <label>Duration
            <input data-testid="book-duration" type="text" readOnly value={`${DURATION_MINUTES} minutes`} />
          </label>
          <label>Reason
            <input data-testid="book-reason" type="text" value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
          {errors.reason && <p className="field-error">{errors.reason}</p>}
          <label className="inline">
            <input data-testid="book-walkin" type="checkbox" checked={walkIn} onChange={(e) => setWalkIn(e.target.checked)} />
            Walk-in (front desk)
          </label>
          {serverError && <p role="alert" data-testid="book-error" className="field-error">{serverError}</p>}
          <div className="dialog-actions">
            <button type="submit" data-testid="book-submit" disabled={pending}>Book</button>
            <button type="button" onClick={onClose}>Cancel</button>
          </div>
        </form>
      </div>
    </div>
  );
}

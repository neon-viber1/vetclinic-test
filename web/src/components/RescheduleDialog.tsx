import { useState, type FormEvent } from 'react';
import { TIME_SLOTS, dateError, toStartIso } from '../booking';
import { clinicParts, dayId } from '../calendar';
import type { BookedAppointment } from './BookAppointmentDialog';

const VET_IDS = ['vet-1', 'vet-2', 'vet-3'];

function clinicTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-GB', { timeZone: 'Europe/Amsterdam', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
}

export function RescheduleDialog({ appointment, onClose, onRescheduled }: {
  appointment: BookedAppointment;
  onClose: () => void;
  onRescheduled: (a: BookedAppointment) => void;
}) {
  const [vetId, setVetId] = useState(appointment.vetId);
  const [date, setDate] = useState(dayId(clinicParts(appointment.start)));
  const [time, setTime] = useState(TIME_SLOTS.includes(clinicTime(appointment.start)) ? clinicTime(appointment.start) : '');
  const [walkIn, setWalkIn] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (pending) return;
    const errs: Record<string, string> = {};
    const dErr = dateError(date, walkIn);
    if (dErr) errs.date = dErr;
    if (!time) errs.time = 'Choose a start time';
    setErrors(errs);
    setServerError(null);
    if (Object.keys(errs).length) return;
    setPending(true);
    try {
      const res = await fetch(`/api/appointments/${appointment.id}/reschedule`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ vetId, start: toStartIso(date, time) }),
      });
      if (res.ok) {
        onRescheduled((await res.json()) as BookedAppointment);
        return;
      }
      let message = `Rescheduling failed (${res.status})`;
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
      <div role="dialog" aria-modal="true" aria-label="Reschedule appointment" data-testid="reschedule-dialog" className="dialog">
        <h3>Reschedule appointment</h3>
        <form onSubmit={submit} noValidate>
          <label>Vet
            <select data-testid="reschedule-vet" value={vetId} onChange={(e) => setVetId(e.target.value)}>
              {VET_IDS.map((v) => <option key={v} value={v}>{v}</option>)}
            </select>
          </label>
          <label>Date
            <input data-testid="reschedule-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          {errors.date && <p className="field-error" data-testid="reschedule-date-error">{errors.date}</p>}
          <label>Start time
            <select data-testid="reschedule-time" value={time} onChange={(e) => setTime(e.target.value)}>
              <option value="">Select time</option>
              {TIME_SLOTS.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          {errors.time && <p className="field-error">{errors.time}</p>}
          <label className="inline">
            <input data-testid="reschedule-walkin" type="checkbox" checked={walkIn} onChange={(e) => setWalkIn(e.target.checked)} />
            Walk-in (front desk)
          </label>
          {serverError && <p role="alert" data-testid="reschedule-error" className="field-error">{serverError}</p>}
          <div className="dialog-actions">
            <button type="submit" data-testid="reschedule-submit" disabled={pending}>Move appointment</button>
            <button type="button" onClick={onClose}>Back</button>
          </div>
        </form>
      </div>
    </div>
  );
}

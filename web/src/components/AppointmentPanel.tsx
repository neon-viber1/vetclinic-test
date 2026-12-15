import { useState } from 'react';
import { clinicParts, dayId } from '../calendar';
import { cancelPolicy } from '../cancelPolicy';
import { useViewingAs } from '../viewingAs';
import { RescheduleDialog } from './RescheduleDialog';
import type { BookedAppointment } from './BookAppointmentDialog';

export type PanelAppointment = BookedAppointment;

async function errorMessage(res: Response, fallback: string) {
  try {
    const b = (await res.json()) as { message?: string };
    if (b.message) return b.message;
  } catch { /* keep generic message */ }
  return `${fallback} (${res.status})`;
}

export function AppointmentPanel({ appointment, patientName, onClose, onCancelled, onRescheduled }: {
  appointment: PanelAppointment;
  patientName: string;
  onClose: () => void;
  onCancelled: (a: PanelAppointment) => void;
  onRescheduled: (a: PanelAppointment) => void;
}) {
  const { role } = useViewingAs();
  const now = new Date();
  const policy = cancelPolicy(appointment.start, role, now);
  const [cancelling, setCancelling] = useState(false);
  const [rescheduling, setRescheduling] = useState(false);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const p = clinicParts(appointment.start);
  const time = new Date(appointment.start).toLocaleTimeString('en-GB', { timeZone: 'Europe/Amsterdam', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const when = `${dayId(p)} ${time}`;

  async function confirmCancel() {
    if (pending) return;
    if (policy.reasonRequired && !reason.trim()) {
      setReasonError('Enter a reason for the cancellation');
      return;
    }
    setReasonError(null);
    setServerError(null);
    setPending(true);
    try {
      const res = await fetch(`/api/appointments/${appointment.id}/cancel`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ role, reason: reason.trim() || undefined, now: now.toISOString() }),
      });
      if (res.ok) {
        onCancelled((await res.json()) as PanelAppointment);
        return;
      }
      setServerError(await errorMessage(res, 'Cancellation failed'));
    } catch {
      setServerError('Could not reach the server. Please try again.');
    } finally {
      setPending(false);
    }
  }

  if (rescheduling) {
    return <RescheduleDialog appointment={appointment} onClose={() => setRescheduling(false)} onRescheduled={onRescheduled} />;
  }

  return (
    <div className="dialog-overlay">
      <div role="dialog" aria-modal="true" aria-label="Appointment details" data-testid="appointment-panel" className="dialog">
        <h3>Appointment details</h3>
        <dl className="appt-details">
          <dt>Patient</dt><dd data-testid="panel-patient">{patientName}</dd>
          <dt>Vet</dt><dd data-testid="panel-vet">{appointment.vetId}</dd>
          <dt>Date and time</dt><dd data-testid="panel-when">{when}</dd>
          <dt>Duration</dt><dd>{appointment.durationMinutes} minutes</dd>
          <dt>Reason</dt><dd data-testid="panel-reason">{appointment.reason}</dd>
          <dt>Status</dt><dd data-testid="panel-status">{appointment.status}</dd>
        </dl>
        {policy.blocked && (
          <p role="alert" data-testid="cancel-blocked" className="field-error">Clients cannot cancel less than 2 hours before the start</p>
        )}
        {cancelling && !policy.blocked && (
          <div data-testid="cancel-form">
            {policy.fee && (
              <p role="alert" data-testid="fee-warning" className="fee-warning">A late-cancellation fee applies</p>
            )}
            <label>{policy.reasonRequired ? 'Reason for cancellation' : 'Reason (optional)'}
              <textarea data-testid="cancel-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
            </label>
            {reasonError && <p className="field-error" data-testid="cancel-reason-error">{reasonError}</p>}
            {serverError && <p role="alert" data-testid="cancel-error" className="field-error">{serverError}</p>}
            <div className="dialog-actions">
              <button type="button" data-testid="cancel-confirm" disabled={pending} onClick={confirmCancel}>Confirm cancellation</button>
              <button type="button" onClick={() => setCancelling(false)}>Keep appointment</button>
            </div>
          </div>
        )}
        {!cancelling && (
          <div className="dialog-actions">
            <button type="button" data-testid="cancel-appointment" disabled={policy.blocked || appointment.status !== 'scheduled'} onClick={() => setCancelling(true)}>
              Cancel appointment
            </button>
            <button type="button" data-testid="reschedule" disabled={appointment.status !== 'scheduled'} onClick={() => setRescheduling(true)}>Reschedule</button>
            <button type="button" onClick={onClose}>Close</button>
          </div>
        )}
      </div>
    </div>
  );
}

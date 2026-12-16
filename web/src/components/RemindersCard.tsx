import { clinicParts, dayId } from '../calendar';
import { useReminders } from '../reminders';

const pad = (n: number) => String(n).padStart(2, '0');
const startText = (iso: string) => {
  const p = clinicParts(iso);
  return `${dayId(p)} ${pad(p.hour)}:${pad(p.minute)}`;
};

export function RemindersCard() {
  const { reminders, error, loading, markCalled } = useReminders();
  return (
    <section data-testid="reminders">
      <h2>Reminders</h2>
      {error && <p role="alert">Could not load reminders: {error}</p>}
      {!loading && !error && reminders.length === 0 && <p data-testid="reminders-empty">No reminders due</p>}
      {reminders.length > 0 && (
        <ul>
          {reminders.map((r) => (
            <li key={r.appointmentId} data-testid={`reminder-${r.appointmentId}`}>
              <strong>{startText(r.start)}</strong> {r.patient.name} — {r.owner.name}, {r.owner.phone ?? 'No phone on file'}{' '}
              {r.calledAt ? <span>Called</span> : null}{' '}
              <button type="button" disabled={r.calledAt !== null} onClick={() => void markCalled(r.appointmentId)}>
                Mark as called
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

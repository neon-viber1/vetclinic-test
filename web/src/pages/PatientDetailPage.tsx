import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  fetchPatient,
  fetchPatientAppointments,
  fetchPatientNotes,
  fetchVets,
  NotFoundError,
  type PatientAppointment,
  type PatientDetail,
  type Vet,
  type VisitNote,
} from '../api';
import { formatAge } from '../age';
import { WeightChart } from '../components/WeightChart';
import { buildWeightPoints, formatWeight, weightUnit } from '../weight';
import { VisitNotesSection } from '../components/VisitNotesSection';
import { VaccinationSection } from '../components/VaccinationSection';

type State =
  | { kind: 'loading' }
  | { kind: 'notFound' }
  | { kind: 'error' }
  | { kind: 'ready'; patient: PatientDetail; notes: VisitNote[] | null; appointments: PatientAppointment[]; vets: Vet[] };

const dash = '—';

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </>
  );
}

export function PatientDetailPage() {
  const { id = '' } = useParams();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    setState({ kind: 'loading' });
    Promise.all([
      fetchPatient(id, ctrl.signal),
      fetchPatientNotes(id, ctrl.signal).catch((e) => {
        if (ctrl.signal.aborted) throw e;
        return null; // history unavailable; the rest of the page still renders
      }),
      fetchPatientAppointments(id, ctrl.signal).catch((e) => {
        if (ctrl.signal.aborted) throw e;
        return [] as PatientAppointment[];
      }),
      fetchVets(ctrl.signal).catch((e) => {
        if (ctrl.signal.aborted) throw e;
        return [] as Vet[]; // vet ids are shown instead of names
      }),
    ]).then(
      ([patient, notes, appointments, vets]) => {
        if (!ctrl.signal.aborted) setState({ kind: 'ready', patient, notes, appointments, vets });
      },
      (e) => {
        if (ctrl.signal.aborted) return;
        setState({ kind: e instanceof NotFoundError ? 'notFound' : 'error' });
      },
    );
    return () => ctrl.abort();
  }, [id, attempt]);

  const back = <Link to="/patients">Back to patients</Link>;

  if (state.kind === 'loading') return <p role="status">Loading...</p>;
  if (state.kind === 'notFound') {
    return (
      <section>
        <h2>Patient not found</h2>
        <p>{back}</p>
      </section>
    );
  }
  if (state.kind === 'error') {
    return (
      <section role="alert">
        <p>Could not load patient.</p>
        <button type="button" onClick={() => setAttempt((n) => n + 1)}>Retry</button>{' '}
        {back}
      </section>
    );
  }

  const { patient: p, notes, appointments, vets } = state;
  const patch = (fn: (r: Extract<State, { kind: 'ready' }>) => Partial<Extract<State, { kind: 'ready' }>>) =>
    setState((cur) => (cur.kind === 'ready' ? { ...cur, ...fn(cur) } : cur));
  const o = p.owner;
  const unit = weightUnit(o?.country);
  const points = buildWeightPoints(p, notes);
  return (
    <section className="patient-detail">
      <p>{back}</p>
      <h2>{p.name}</h2>
      <div className="detail-grid">
        <section aria-labelledby="patient-h" className="card">
          <h3 id="patient-h">Patient</h3>
          <dl>
            <Field label="Species">{p.species}</Field>
            <Field label="Breed">{p.breed || dash}</Field>
            <Field label="Birth date">{p.birthDate || dash}</Field>
            <Field label="Age">{formatAge(p.birthDate)}</Field>
            <Field label={`Weight (${unit})`}>{p.weightKg === undefined ? dash : unit === 'kg' ? p.weightKg : formatWeight(p.weightKg, unit)}</Field>
          </dl>
        </section>
        <section aria-labelledby="owner-h" className="card">
          <h3 id="owner-h">Owner</h3>
          <dl>
            <Field label="Name">{o?.name ?? dash}</Field>
            <Field label="Phone">{o?.phone || dash}</Field>
            <Field label="Email">{o?.email ? <a href={`mailto:${o.email}`}>{o.email}</a> : dash}</Field>
          </dl>
        </section>
      </div>
      <section aria-label="Weight chart" className="card">
        <h3>Weight history</h3>
        {points.length === 0 ? <p>No weight recorded yet</p> : <WeightChart points={points} unit={unit} />}
      </section>
      <VisitNotesSection
        notes={notes}
        appointments={appointments}
        vets={vets}
        onNoteCreated={(note) =>
          patch((r) => ({
            notes: [note, ...(r.notes ?? [])],
            appointments: r.appointments.map((a) => (a.id === note.appointmentId ? { ...a, status: 'completed' } : a)),
          }))
        }
        onNoteUpdated={(note) => patch((r) => ({ notes: (r.notes ?? []).map((n) => (n.id === note.id ? note : n)) }))}
      />
      <VaccinationSection patientId={id} />
    </section>
  );
}

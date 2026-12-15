import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  createNote,
  updateNote,
  type NoteBody,
  type PatientAppointment,
  type Vet,
  type VisitNote,
} from '../api';
import { NoteForm } from './NoteForm';

interface Props {
  notes: VisitNote[] | null;
  appointments: PatientAppointment[];
  vets: Vet[];
  onNoteCreated: (note: VisitNote) => void;
  onNoteUpdated: (note: VisitNote) => void;
}

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { timeZone: 'Europe/Amsterdam', dateStyle: 'medium', timeStyle: 'short' });

export function VisitNotesSection({ notes, appointments, vets, onNoteCreated, onNoteUpdated }: Props) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<string | null>(null); // note id
  const [adding, setAdding] = useState<string | null>(null); // appointment id

  const vetName = (id: string) => vets.find((v) => v.id === id)?.name ?? id;
  const noted = new Set((notes ?? []).map((n) => n.appointmentId));
  const toggle = (id: string) =>
    setExpanded((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <section aria-labelledby="notes-h" className="card">
      <h3 id="notes-h">Visit notes</h3>

      {notes === null && <p>Could not load visit notes.</p>}
      {notes !== null && notes.length === 0 && <p>No visit notes yet</p>}
      {notes !== null && notes.length > 0 && (
        <ul className="history">
          {notes.map((n) => {
            const open = expanded.has(n.id);
            return (
              <li key={n.id} data-testid="visit-note">
                <div className="note-head">
                  <strong>{when(n.createdAt)}</strong> · <span>{vetName(n.vetId)}</span>
                  {n.updatedAt && <span className="edited-label"> (edited)</span>}
                </div>
                {editing === n.id ? (
                  <NoteForm
                    initial={{ subjective: n.subjective, objective: n.objective, assessment: n.assessment, plan: n.plan, weightKg: n.weightKg }}
                    onCancel={() => setEditing(null)}
                    onSave={async (body: NoteBody) => {
                      onNoteUpdated(await updateNote(n.appointmentId, body));
                      setEditing(null);
                    }}
                  />
                ) : (
                  <>
                    {!open && <p className="note-plan"><span className="note-label">Plan:</span> {n.plan}</p>}
                    {open && (
                      <dl id={`note-body-${n.id}`}>
                        <dt>Subjective</dt><dd>{n.subjective}</dd>
                        <dt>Objective</dt><dd>{n.objective}</dd>
                        <dt>Assessment</dt><dd>{n.assessment}</dd>
                        <dt>Plan</dt><dd>{n.plan}</dd>
                      </dl>
                    )}
                    <button type="button" aria-expanded={open} onClick={() => toggle(n.id)}>
                      {open ? 'Collapse' : 'Expand'}
                    </button>{' '}
                    <button type="button" onClick={() => setEditing(n.id)}>Edit</button>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <h4>Appointments</h4>
      {appointments.length === 0 && <p>No appointments</p>}
      <ul className="history" aria-label="Patient appointments">
        {appointments.map((a) => {
          const canAdd = (a.status === 'scheduled' || a.status === 'completed') && !noted.has(a.id) && notes !== null;
          return (
            <li key={a.id} data-testid="appointment-row">
              <span>{when(a.start)}</span> · <span>{a.reason}</span> · <span data-testid="appt-status">{a.status}</span>{' '}
              {a.status === 'completed' && (
                <Link to={`/appointments/${a.id}/invoice`} aria-label={`Invoice for ${a.reason}`}>Invoice</Link>
              )}{' '}
              {canAdd && adding !== a.id && (
                <button type="button" aria-label={`Add note for ${a.reason}`} onClick={() => setAdding(a.id)}>Add note</button>
              )}
              {adding === a.id && (
                <NoteForm
                  onCancel={() => setAdding(null)}
                  onSave={async (body: NoteBody) => {
                    onNoteCreated(await createNote(a.id, body));
                    setAdding(null);
                  }}
                />
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

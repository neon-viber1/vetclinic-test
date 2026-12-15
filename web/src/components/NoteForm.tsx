import { useState, type FormEvent } from 'react';
import { ApiError, type NoteBody } from '../api';

export const NOTE_MAX = 4000;
const FIELDS = [
  ['subjective', 'Subjective'],
  ['objective', 'Objective'],
  ['assessment', 'Assessment'],
  ['plan', 'Plan'],
] as const;

export function isNoteValid(v: NoteBody): boolean {
  return FIELDS.every(([k]) => v[k].trim().length > 0 && v[k].length <= NOTE_MAX);
}

interface Props {
  initial?: NoteBody;
  onSave: (body: NoteBody) => Promise<void>;
  onCancel: () => void;
}

export function NoteForm({ initial, onSave, onCancel }: Props) {
  const [values, setValues] = useState<NoteBody>(initial ?? { subjective: '', objective: '', assessment: '', plan: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (saving || !isNoteValid(values)) return;
    setSaving(true);
    setError(null);
    try {
      await onSave(values);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save the note.');
      setSaving(false);
    }
  }

  return (
    <form className="note-form" onSubmit={submit} aria-label="Visit note form">
      {FIELDS.map(([k, label]) => (
        <div className="field" key={k}>
          <label htmlFor={`note-${k}`}>{label}</label>
          <textarea
            id={`note-${k}`}
            rows={3}
            value={values[k]}
            onChange={(e) => setValues({ ...values, [k]: e.target.value })}
          />
          <span className={values[k].length > NOTE_MAX ? 'counter error' : 'counter'} data-testid={`count-${k}`}>
            {values[k].length}/{NOTE_MAX}
          </span>
        </div>
      ))}
      {error && <p role="alert" className="error">{error}</p>}
      <button type="submit" disabled={saving || !isNoteValid(values)}>Save</button>{' '}
      <button type="button" onClick={onCancel}>Cancel</button>
    </form>
  );
}

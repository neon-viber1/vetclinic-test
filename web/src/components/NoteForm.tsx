import { useState, type FormEvent } from 'react';
import { ApiError, type NoteBody } from '../api';

export const NOTE_MAX = 4000;
const FIELDS = [
  ['subjective', 'Subjective'],
  ['objective', 'Objective'],
  ['assessment', 'Assessment'],
  ['plan', 'Plan'],
] as const;

export function isWeightValid(w: string): boolean {
  const t = w.trim();
  return t === '' || (Number.isFinite(Number(t)) && Number(t) > 0);
}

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
  const [weight, setWeight] = useState(initial?.weightKg != null ? String(initial.weightKg) : '');
  const weightOk = isWeightValid(weight);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (saving || !weightOk || !isNoteValid(values)) return;
    setSaving(true);
    setError(null);
    try {
      const { weightKg: _w, ...text } = values;
      const t = weight.trim();
      // Editing a note whose weight was emptied sends null so the API clears it.
      const weightKg = t !== '' ? Number(t) : initial?.weightKg != null ? null : undefined;
      await onSave(weightKg === undefined ? text : { ...text, weightKg });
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
      <div className="field">
        <label htmlFor="note-weightKg">Weight (kg), optional</label>
        <input
          id="note-weightKg"
          type="number"
          step="any"
          min="0"
          value={weight}
          aria-invalid={weightOk ? undefined : true}
          onChange={(e) => setWeight(e.target.value)}
        />
        {!weightOk && <span className="error">weightKg must be a positive number</span>}
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      <button type="submit" disabled={saving || !weightOk || !isNoteValid(values)}>Save</button>{' '}
      <button type="button" onClick={onCancel}>Cancel</button>
    </form>
  );
}

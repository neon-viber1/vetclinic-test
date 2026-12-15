import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ApiError, createVaccination, deleteVaccination, fetchVaccinations, type Vaccination } from '../api';

const dash = '—';
// Plain calendar dates (YYYY-MM-DD): format without any time zone shift.
const day = (d?: string) =>
  d ? new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : dash;

type Load = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; items: Vaccination[] };

export function VaccinationSection({ patientId }: { patientId: string }) {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [form, setForm] = useState({ vaccine: '', givenDate: '', nextDueDate: '', notes: '' });
  const [err, setErr] = useState<{ field?: string; message: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      const items = await fetchVaccinations(patientId, signal);
      if (!signal?.aborted) setLoad({ kind: 'ready', items });
    },
    [patientId],
  );

  useEffect(() => {
    const ctrl = new AbortController();
    setLoad({ kind: 'loading' });
    refresh(ctrl.signal).catch(() => {
      if (!ctrl.signal.aborted) setLoad({ kind: 'error' });
    });
    return () => ctrl.abort();
  }, [refresh, attempt]);

  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      await createVaccination(patientId, {
        vaccine: form.vaccine,
        givenDate: form.givenDate,
        ...(form.nextDueDate ? { nextDueDate: form.nextDueDate } : {}),
        ...(form.notes.trim() ? { notes: form.notes } : {}),
      });
    } catch (x) {
      setErr(x instanceof ApiError ? { field: x.field, message: x.message } : { message: 'Could not save vaccination.' });
      setBusy(false);
      return;
    }
    // The record is saved: clear the form, and report a failed refresh separately so it is not re-entered.
    setForm({ vaccine: '', givenDate: '', nextDueDate: '', notes: '' });
    try {
      await refresh();
    } catch {
      setErr({ message: 'Vaccination saved, but the list could not be refreshed. Reload to see it.' });
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setErr(null);
    try {
      await deleteVaccination(patientId, id);
    } catch {
      setErr({ message: 'Could not delete vaccination.' });
      return;
    }
    try {
      await refresh();
    } catch {
      setErr({ message: 'Vaccination deleted, but the list could not be refreshed. Reload to see it.' });
    }
  }

  const fieldErr = (f: string) => (err?.field === f ? err.message : undefined);
  const generalErr = err && !['vaccine', 'givenDate', 'nextDueDate', 'notes'].includes(err.field ?? '') ? err.message : undefined;
  const overdueCount = load.kind === 'ready' ? load.items.filter((v) => v.overdue).length : 0;

  const input = (f: keyof typeof form, label: string, type = 'text') => (
    <div className="field">
      <label htmlFor={`vacc-${f}`}>{label}</label>
      <input id={`vacc-${f}`} type={type} value={form[f]} onChange={set(f)} aria-invalid={fieldErr(f) ? true : undefined} />
      {fieldErr(f) && <p className="error" role="alert">{fieldErr(f)}</p>}
    </div>
  );

  return (
    <section aria-labelledby="vacc-h" className="card">
      <h3 id="vacc-h">Vaccinations</h3>
      {load.kind === 'loading' && <p role="status">Loading...</p>}
      {load.kind === 'error' && (
        <div role="alert">
          <p>Could not load vaccinations.</p>
          <button type="button" onClick={() => setAttempt((n) => n + 1)}>Retry</button>
        </div>
      )}
      {load.kind === 'ready' && (
        <>
          {overdueCount > 0 && <p className="vacc-summary" data-testid="vacc-summary">{overdueCount} overdue</p>}
          {load.items.length === 0 ? (
            <p>No vaccinations recorded</p>
          ) : (
            <table className="vacc-table">
              <thead>
                <tr><th>Vaccine</th><th>Given</th><th>Next due</th><th>Status</th><th>Notes</th><th><span className="sr-only">Actions</span></th></tr>
              </thead>
              <tbody>
                {load.items.map((v) => (
                  <tr key={v.id} data-testid="vaccination-row" className={v.overdue ? 'vacc-overdue' : undefined}>
                    <td>{v.vaccine}</td>
                    <td>{day(v.givenDate)}</td>
                    <td>{day(v.nextDueDate)}</td>
                    <td>
                      {v.overdue ? (
                        <span className="vacc-status-overdue" data-testid={`vacc-overdue-${v.id}`}>Overdue</span>
                      ) : v.nextDueDate ? 'Up to date' : 'No due date'}
                    </td>
                    <td>{v.notes || dash}</td>
                    <td><button type="button" onClick={() => remove(v.id)} aria-label={`Delete ${v.vaccine} vaccination`}>Delete</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
      <form onSubmit={submit} aria-label="Add vaccination form" noValidate>
        {input('vaccine', 'Vaccine')}
        {input('givenDate', 'Date given', 'date')}
        {input('nextDueDate', 'Next due', 'date')}
        {input('notes', 'Notes')}
        {generalErr && <p className="error" role="alert">{generalErr}</p>}
        <button type="submit" disabled={busy}>Add vaccination</button>
      </form>
    </section>
  );
}

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchPatients, type PatientRow } from '../api';
import { formatAge } from '../age';

const DEBOUNCE_MS = 300;

export function PatientsPage() {
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<'loading' | 'error' | 'ready'>('loading');
  const [rows, setRows] = useState<PatientRow[]>([]);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => setQuery(input), DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [input]);

  useEffect(() => {
    const ctrl = new AbortController();
    setStatus('loading');
    fetchPatients(query, ctrl.signal).then(
      (data) => {
        if (ctrl.signal.aborted) return;
        setRows(data);
        setStatus('ready');
      },
      () => {
        if (ctrl.signal.aborted) return;
        setStatus('error');
      },
    );
    return () => ctrl.abort();
  }, [query, attempt]);

  const now = new Date();
  return (
    <section>
      <h2>Patients</h2>
      <p><Link to="/patients/new">Register new patient</Link></p>
      <input
        type="search"
        placeholder="Search patients or owners"
        aria-label="Search patients or owners"
        value={input}
        onChange={(e) => setInput(e.target.value)}
      />
      {status === 'loading' && <p role="status">Loading...</p>}
      {status === 'error' && (
        <div role="alert">
          <p>Could not load patients.</p>
          <button type="button" onClick={() => setAttempt((n) => n + 1)}>Retry</button>
        </div>
      )}
      {status === 'ready' && rows.length === 0 && <p role="status">No patients found</p>}
      {status === 'ready' && rows.length > 0 && (
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Patients table">
        <table className="patients-table">
          <caption className="sr-only">Patients</caption>
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Species</th>
              <th scope="col">Breed</th>
              <th scope="col">Owner</th>
              <th scope="col">Age</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id}>
                <td><Link to={`/patients/${p.id}`}>{p.name}</Link></td>
                <td>{p.species}</td>
                <td>{p.breed || '—'}</td>
                <td>{p.ownerName ?? '—'}</td>
                <td>{formatAge(p.birthDate, now)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}
    </section>
  );
}

import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { fetchAppointment, fetchPatient, NotFoundError, type PatientAppointment } from '../api';
import { containedVat, formatEur, invoiceTotal, lineTotal, PRICE_LIST, VAT_PERCENT, type InvoiceLine } from '../invoice';

type State =
  | { kind: 'loading' }
  | { kind: 'notFound' }
  | { kind: 'error' }
  | { kind: 'ready'; appointment: PatientAppointment; patientName: string };

export function InvoicePage() {
  const { id = '' } = useParams();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [lines, setLines] = useState<InvoiceLine[]>([]);
  const [itemId, setItemId] = useState(PRICE_LIST[0].id);
  const [quantity, setQuantity] = useState('1');

  useEffect(() => {
    const ctrl = new AbortController();
    setState({ kind: 'loading' });
    fetchAppointment(id, ctrl.signal)
      .then(async (appointment) => {
        const patientName = await fetchPatient(appointment.patientId, ctrl.signal).then((p) => p.name, () => appointment.patientId);
        if (!ctrl.signal.aborted) setState({ kind: 'ready', appointment, patientName });
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) setState({ kind: e instanceof NotFoundError ? 'notFound' : 'error' });
      });
    return () => ctrl.abort();
  }, [id]);

  if (state.kind === 'loading') return <p role="status">Loading...</p>;
  if (state.kind === 'notFound') return <section role="alert"><p>Appointment not found.</p></section>;
  if (state.kind === 'error') return <section role="alert"><p>Could not load appointment.</p></section>;

  const { appointment: a, patientName } = state;
  if (a.status !== 'completed') {
    return (
      <section className="invoice">
        <h2>Invoice</h2>
        <p role="status">Invoice is available for completed appointments only</p>
      </section>
    );
  }

  const qty = Number(quantity);
  const qtyValid = Number.isInteger(qty) && qty >= 1;
  const total = invoiceTotal(lines);
  const add = () => {
    if (!qtyValid) return;
    setLines((cur) => {
      const existing = cur.find((l) => l.itemId === itemId);
      return existing ? cur.map((l) => (l === existing ? { ...l, quantity: l.quantity + qty } : l)) : [...cur, { itemId, quantity: qty }];
    });
    setQuantity('1');
  };

  return (
    <section className="invoice" aria-label="Invoice">
      <h2>Invoice</h2>
      <p>{patientName} · {a.reason}</p>
      <div className="invoice-controls no-print">
        <label>
          Item{' '}
          <select value={itemId} onChange={(e) => setItemId(e.target.value)}>
            {PRICE_LIST.map((p) => <option key={p.id} value={p.id}>{p.description} ({formatEur(p.unitCents)})</option>)}
          </select>
        </label>{' '}
        <label>
          Quantity{' '}
          <input type="number" min={1} step={1} value={quantity} aria-invalid={!qtyValid} onChange={(e) => setQuantity(e.target.value)} style={{ width: '4rem' }} />
        </label>{' '}
        <button type="button" onClick={add} disabled={!qtyValid}>Add line</button>
        {!qtyValid && <p className="error">Quantity must be a whole number of at least 1</p>}
      </div>
      <table aria-label="Invoice lines">
        <thead>
          <tr><th>Description</th><th>Quantity</th><th>Unit price</th><th>Line total</th><th className="no-print"><span className="visually-hidden">Actions</span></th></tr>
        </thead>
        <tbody>
          {lines.map((l) => {
            const item = PRICE_LIST.find((p) => p.id === l.itemId)!;
            return (
              <tr key={l.itemId} data-testid="invoice-line">
                <td>{item.description}</td>
                <td>{l.quantity}</td>
                <td>{formatEur(item.unitCents)}</td>
                <td>{formatEur(lineTotal(l.quantity, item.unitCents))}</td>
                <td className="no-print">
                  <button type="button" aria-label={`Remove ${item.description}`} onClick={() => setLines((cur) => cur.filter((x) => x !== l))}>Remove</button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p>Total (incl. VAT): <strong data-testid="invoice-total">{formatEur(total)}</strong></p>
      <p data-testid="invoice-vat">Includes {VAT_PERCENT}% VAT: {formatEur(containedVat(total))}</p>
      <p className="no-print">
        <button type="button" onClick={() => window.print()}>Print</button>{' '}
        <Link to={`/patients/${a.patientId}`}>Back to patient</Link>
      </p>
    </section>
  );
}

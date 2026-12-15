import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InvoicePage } from './InvoicePage';

const resp = (status: number, data: unknown) => Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(data) } as Response);
const appt = (status: string) => ({ id: 'a1', patientId: 'p1', vetId: 'vet-1', start: '2030-01-07T09:00:00Z', durationMinutes: 30, reason: 'Checkup', status });
const show = (status: string) => {
  vi.stubGlobal('fetch', vi.fn((u: string) => (u.startsWith('/api/patients') ? resp(200, { id: 'p1', name: 'Rex' }) : resp(200, [appt(status)]))));
  render(
    <MemoryRouter initialEntries={['/appointments/a1/invoice']}>
      <Routes><Route path="/appointments/:id/invoice" element={<InvoicePage />} /></Routes>
    </MemoryRouter>,
  );
};
afterEach(() => vi.unstubAllGlobals());

describe('InvoicePage', () => {
  it('shows lines, tax-inclusive total and contained VAT for a completed appointment', async () => {
    show('completed');
    expect(await screen.findByTestId('invoice-total')).toHaveTextContent('€0.00');
    await userEvent.click(screen.getByRole('button', { name: 'Add line' }));
    await userEvent.selectOptions(screen.getByLabelText(/Item/), 'vaccination');
    await userEvent.clear(screen.getByLabelText(/Quantity/));
    await userEvent.type(screen.getByLabelText(/Quantity/), '2');
    await userEvent.click(screen.getByRole('button', { name: 'Add line' }));
    expect(screen.getAllByTestId('invoice-line')).toHaveLength(2);
    expect(screen.getByTestId('invoice-total')).toHaveTextContent('€105.00');
    expect(screen.getByTestId('invoice-vat')).toHaveTextContent('Includes 21% VAT: €18.22');
  });
  it.each(['scheduled', 'cancelled'])('shows the not-available message for %s', async (status) => {
    show(status);
    expect(await screen.findByText('Invoice is available for completed appointments only')).toBeInTheDocument();
    expect(screen.queryByTestId('invoice-line')).toBeNull();
  });
});

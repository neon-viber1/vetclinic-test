import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, vi } from 'vitest';
import { PatientDetailPage } from './PatientDetailPage';

const patient = { id: 'p1', ownerId: 'o1', name: 'Rex', species: 'dog', createdAt: '2030-01-01T00:00:00Z', owner: { id: 'o1', name: 'Alice' } };
const resp = (status: number, data: unknown) => Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(data) } as Response);
const show = () => render(
  <MemoryRouter initialEntries={['/patients/p1']}>
    <Routes><Route path="/patients/:id" element={<PatientDetailPage />} /></Routes>
  </MemoryRouter>,
);
afterEach(() => vi.unstubAllGlobals());

describe('PatientDetailPage', () => {
  it('renders the patient with dashes for missing fields and empty history', async () => {
    vi.stubGlobal('fetch', vi.fn((u: string) => (u.endsWith('/notes') || u.endsWith('/appointments') || u.endsWith('/vets') ? resp(200, []) : resp(200, patient))));
    show();
    expect(screen.getByText('Loading...')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Rex' })).toBeInTheDocument();
    expect(screen.getByText('No visit notes yet')).toBeInTheDocument();
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(4);
  });
  it('shows an empty weight state when nothing is recorded', async () => {
    vi.stubGlobal('fetch', vi.fn((u: string) => (u.endsWith('/notes') ? resp(200, []) : resp(200, patient))));
    show();
    expect(await screen.findByText('No weight recorded yet')).toBeInTheDocument();
  });
  it.each([['US', 'lb', ['22.0', '24.3']], ['NL', 'kg', ['10.0', '11.0']], [undefined, 'kg', ['10.0', '11.0']]])(
    'charts weight for owner country %s in %s', async (country, unit, expected) => {
      const p = { ...patient, weightKg: 10, owner: { ...patient.owner, country } };
      const notes = [{ id: 'n1', appointmentId: 'a', patientId: 'p1', vetId: 'v', createdAt: '2030-02-01T00:00:00Z', subjective: 's', objective: 'o', assessment: 'a', plan: 'p', weightKg: 11 }];
      vi.stubGlobal('fetch', vi.fn((u: string) => (/\/(notes|appointments)$|\/vets$/.test(u) ? resp(200, u.endsWith('/notes') ? notes : []) : resp(200, p))));
      show();
      expect(await screen.findByRole('img', { name: `Weight history chart in ${unit}` })).toBeInTheDocument();
      expect(screen.getAllByTestId('weight-point').map((e) => e.getAttribute('data-value'))).toEqual(expected);
      expect(screen.getByText(`Weight (${unit})`, { selector: 'dt' })).toBeInTheDocument();
    });
  it('keeps the registration point when history fails', async () => {
    vi.stubGlobal('fetch', vi.fn((u: string) => (u.endsWith('/notes') ? resp(500, {}) : /\/(appointments|vets)$/.test(u) ? resp(200, []) : resp(200, { ...patient, weightKg: 10 }))));
    show();
    expect(await screen.findByText('Could not load visit notes.')).toBeInTheDocument();
    expect(screen.getAllByTestId('weight-point')).toHaveLength(1);
  });
  it('shows not found on 404', async () => {
    vi.stubGlobal('fetch', vi.fn(() => resp(404, {})));
    show();
    expect(await screen.findByText('Patient not found')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to patients' })).toHaveAttribute('href', '/patients');
  });
  it('shows an error with Retry on 500', async () => {
    vi.stubGlobal('fetch', vi.fn(() => resp(500, {})));
    show();
    expect(await screen.findByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });
});

import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, vi } from 'vitest';
import { PatientDetailPage } from './PatientDetailPage';

const patient = { id: 'p1', ownerId: 'o1', name: 'Rex', species: 'dog', owner: { id: 'o1', name: 'Alice' } };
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

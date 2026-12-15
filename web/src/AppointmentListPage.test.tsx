import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AppointmentListPage } from './AppointmentListPage';

const appts = [
  { id: 'a1', patientId: 'p1', vetId: 'vet-1', start: '2026-12-14T23:30:00Z', durationMinutes: 30, reason: 'Late', status: 'scheduled' },
  { id: 'a2', patientId: 'p2', vetId: 'vet-2', start: '2026-12-15T09:00:00Z', durationMinutes: 30, reason: 'Vaccine', status: 'scheduled' },
  { id: 'a3', patientId: 'p1', vetId: 'vet-1', start: '2026-12-17T11:00:00Z', durationMinutes: 30, reason: 'Future', status: 'scheduled' },
  { id: 'a4', patientId: 'p2', vetId: 'vet-3', start: '2026-12-15T10:00:00Z', durationMinutes: 30, reason: 'Done', status: 'completed' },
  { id: 'a5', patientId: 'p2', vetId: 'vet-3', start: '2026-12-15T12:00:00Z', durationMinutes: 30, reason: 'Gone', status: 'cancelled' },
];
const patients = [{ id: 'p1', name: 'Rex', ownerName: 'Alice Johnson' }, { id: 'p2', name: 'Luna', ownerName: 'Emma Schmidt' }];

let fail = false;
beforeEach(() => {
  fail = false;
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-16T10:00:00+01:00') });
  vi.stubGlobal('fetch', vi.fn(async (url: string) => (fail
    ? { ok: false, status: 500, json: async () => ({}) }
    : { ok: true, json: async () => (url.startsWith('/api/patients') ? patients : appts) })));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const renderPage = (url = '/appointments/list') => render(<MemoryRouter initialEntries={[url]}><AppointmentListPage /></MemoryRouter>);
const ids = () => screen.queryAllByTestId(/^row-/).map((r) => r.getAttribute('data-testid'));
const set = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('AppointmentListPage', () => {
  it('lists all appointments with clinic-time columns', async () => {
    renderPage();
    await screen.findByTestId('row-a1');
    expect(ids()).toEqual(['row-a1', 'row-a2', 'row-a3', 'row-a4', 'row-a5']);
    const r = within(screen.getByTestId('row-a1'));
    expect(r.getByText('Tue 15 Dec 2026')).toBeInTheDocument();
    expect(r.getByText('00:30')).toBeInTheDocument();
    expect(r.getByText('Alice Johnson')).toBeInTheDocument();
    expect(within(screen.getByTestId('row-a5')).getByText('cancelled')).toBeInTheDocument();
  });
  it('searches animal and owner names case-insensitively', async () => {
    renderPage();
    await screen.findByTestId('row-a1');
    set('Search animal or owner', 'REX');
    expect(ids()).toEqual(['row-a1', 'row-a3']);
    set('Search animal or owner', ' schmidt ');
    expect(ids()).toEqual(['row-a2', 'row-a4', 'row-a5']);
  });
  it('filters by vet', async () => {
    renderPage();
    await screen.findByTestId('row-a1');
    set('Vet', 'vet-3');
    expect(ids()).toEqual(['row-a4', 'row-a5']);
  });
  it('filters by clinic-local day, including late UTC evening', async () => {
    renderPage();
    await screen.findByTestId('row-a1');
    set('Day', '2026-12-15');
    expect(ids()).toEqual(['row-a1', 'row-a2', 'row-a4', 'row-a5']);
    fireEvent.click(screen.getByRole('button', { name: 'Clear day' }));
    expect(ids()).toHaveLength(5);
  });
  it('needs attention shows only past scheduled appointments', async () => {
    renderPage();
    await screen.findByTestId('row-a1');
    set('Status', 'attention');
    expect(ids()).toEqual(['row-a1', 'row-a2']);
    set('Status', 'completed');
    expect(ids()).toEqual(['row-a4']);
  });
  it('an in-progress appointment is not needing attention until its end has passed', async () => {
    const inProgress = { id: 'a6', patientId: 'p1', vetId: 'vet-1', start: '2026-12-16T08:45:00Z', durationMinutes: 30, reason: 'Now', status: 'scheduled' };
    const ended = { id: 'a7', patientId: 'p1', vetId: 'vet-1', start: '2026-12-16T08:30:00Z', durationMinutes: 30, reason: 'Just ended', status: 'scheduled' };
    appts.push(inProgress, ended);
    try {
      renderPage('/appointments/list?status=attention');
      await screen.findByTestId('row-a1');
      expect(ids()).toEqual(['row-a1', 'row-a2', 'row-a7']);
    } finally { appts.splice(5, 2); }
  });
  it('combines filters, clears them and reads the URL', async () => {
    renderPage('/appointments/list?vet=vet-1&status=attention');
    await screen.findByTestId('row-a1');
    expect(ids()).toEqual(['row-a1']);
    set('Search animal or owner', 'luna');
    expect(screen.getByText('No appointments found')).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(ids()).toHaveLength(5);
  });
  it('shows an error with Retry', async () => {
    fail = true;
    renderPage();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByTestId('row-a1')).toBeInTheDocument();
  });
});

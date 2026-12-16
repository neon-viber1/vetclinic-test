import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AppointmentsPage } from './AppointmentsPage';

const appts = [
  { id: 'a1', patientId: 'p1', vetId: 'vet-1', start: '2026-12-14T08:00:00Z', durationMinutes: 30, reason: 'Checkup', status: 'scheduled' },
  { id: 'a2', patientId: 'p1', vetId: 'vet-2', start: '2026-12-15T09:00:00Z', durationMinutes: 30, reason: 'Vaccine', status: 'scheduled' },
  { id: 'a3', patientId: 'p1', vetId: 'vet-1', start: '2026-12-15T11:00:00Z', durationMinutes: 30, reason: 'Gone', status: 'cancelled' },
];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-16T10:00:00+01:00') });
  vi.stubGlobal('fetch', vi.fn(async (url: string) => ({
    ok: true,
    json: async () => (url.startsWith('/api/patients') ? [{ id: 'p1', name: 'Rex' }] : appts),
  })));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('AppointmentsPage', () => {
  it('places blocks in clinic-time cells and hides cancelled', async () => {
    render(<MemoryRouter><AppointmentsPage /></MemoryRouter>);
    const block = await screen.findByTestId('appt-a1');
    expect(within(screen.getByTestId('cell-2026-12-14-09')).getByTestId('appt-a1')).toBe(block);
    expect(block).toHaveTextContent('Rex');
    expect(block).toHaveTextContent('Checkup');
    expect(screen.queryByText(/Gone/)).toBeNull();
    expect(screen.getByTestId('week-label')).toHaveTextContent('14 Dec - 19 Dec 2026');
  });
  it('filters by vet', async () => {
    render(<MemoryRouter><AppointmentsPage /></MemoryRouter>);
    await screen.findByTestId('appt-a1');
    fireEvent.change(screen.getByLabelText('Vet'), { target: { value: 'vet-2' } });
    expect(screen.queryByTestId('appt-a1')).toBeNull();
    expect(screen.getByTestId('appt-a2')).toBeInTheDocument();
  });
  it('highlights only today', async () => {
    render(<MemoryRouter><AppointmentsPage /></MemoryRouter>);
    await screen.findByTestId('appt-a1');
    expect(screen.getByTestId('day-header-2026-12-16')).toHaveClass('today');
    expect(document.querySelectorAll('.today')).toHaveLength(1);
  });
  it('exposes table semantics and named blocks that show the vet id', async () => {
    render(<MemoryRouter><AppointmentsPage /></MemoryRouter>);
    const block = await screen.findByTestId('appt-a1');
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Time', 'Mon 14', 'Tue 15', 'Wed 16', 'Thu 17', 'Fri 18', 'Sat 19']);
    expect(screen.getAllByRole('rowheader')).toHaveLength(10);
    expect(screen.getAllByRole('cell')).toHaveLength(60);
    expect(block).toHaveAttribute('title', 'Rex, Checkup, vet-1, 09:00 on Mon 14');
    expect(block).toHaveTextContent('vet-1');
    expect(screen.getByTestId('week-label')).toHaveAttribute('aria-live', 'polite');
  });
});

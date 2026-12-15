import { fireEvent, render, screen } from '@testing-library/react';
import { DashboardPage as Page } from './DashboardPage';
import { RemindersProvider } from '../reminders';

const DashboardPage = () => <RemindersProvider><Page /></RemindersProvider>;

const mk = (id: string, start: string, o: Record<string, unknown> = {}) =>
  ({ id, patientId: 'p1', vetId: 'vet-1', start, durationMinutes: 30, reason: `r-${id}`, status: 'scheduled', ...o });

function stub(appts: unknown[] | 'fail') {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (appts === 'fail' && url.startsWith('/api/appointments')) return { ok: false, status: 500, json: async () => ({}) };
    if (url.startsWith('/api/reminders')) return { ok: true, json: async () => [] };
    return { ok: true, json: async () => (url.startsWith('/api/patients') ? [{ id: 'p1', name: 'Rex' }] : appts) };
  }));
}

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-16T10:00:00+01:00') }); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('DashboardPage', () => {
  it('lists today sorted with time, patient, reason; hides cancelled and other days', async () => {
    stub([
      mk('late', '2026-12-16T14:00:00Z'),
      mk('early', '2026-12-16T07:00:00Z', { vetId: 'vet-2' }),
      mk('gone', '2026-12-16T09:00:00Z', { status: 'cancelled' }),
      mk('tomorrow', '2026-12-17T09:00:00Z'),
    ]);
    render(<DashboardPage />);
    const early = await screen.findByTestId('schedule-item-early');
    expect(early).toHaveTextContent('08:00');
    expect(early).toHaveTextContent('Rex');
    expect(early).toHaveTextContent('r-early');
    expect(early).toHaveTextContent('vet-2');
    expect(early).toHaveTextContent('scheduled');
    const ids = screen.getAllByTestId(/^schedule-item-/).map((e) => e.dataset.testid);
    expect(ids).toEqual(['schedule-item-early', 'schedule-item-late']);
    expect(screen.getByTestId('schedule-summary')).toHaveTextContent('2 appointments today, 1 upcoming');
  });
  it('needs attention: only overdue scheduled', async () => {
    stub([
      mk('over', '2026-12-16T07:00:00Z'),
      mk('done', '2026-12-16T07:30:00Z', { status: 'completed' }),
      mk('later', '2026-12-16T10:00:00Z'),
      mk('now', '2026-12-16T08:45:00Z'),
    ]);
    render(<DashboardPage />);
    await screen.findByTestId('attention-item-over');
    expect(screen.getAllByTestId(/^attention-item-/)).toHaveLength(1);
  });
  it('shows nothing-needs-attention and empty states', async () => {
    stub([]);
    render(<DashboardPage />);
    expect(await screen.findByText('No appointments today')).toBeInTheDocument();
    expect(screen.getByText('Nothing needs attention')).toBeInTheDocument();
  });
  it('filters both lists by vet', async () => {
    stub([mk('a', '2026-12-16T07:00:00Z'), mk('b', '2026-12-16T07:30:00Z', { vetId: 'vet-2' })]);
    render(<DashboardPage />);
    await screen.findByTestId('schedule-item-a');
    fireEvent.change(screen.getByLabelText('Vet'), { target: { value: 'vet-2' } });
    expect(screen.queryByTestId('schedule-item-a')).toBeNull();
    expect(screen.queryByTestId('attention-item-a')).toBeNull();
    expect(screen.getByTestId('attention-item-b')).toBeInTheDocument();
  });
  it('assigns day by clinic date, not UTC date', async () => {
    stub([mk('next', '2026-12-16T23:30:00Z'), mk('same', '2026-12-15T23:30:00Z')]);
    render(<DashboardPage />);
    await screen.findByTestId('schedule-item-same');
    expect(screen.queryByTestId('schedule-item-next')).toBeNull();
  });
  it('handles summer time offset', async () => {
    vi.setSystemTime(new Date('2026-07-15T10:00:00+02:00'));
    stub([mk('s', '2026-07-14T22:30:00Z'), mk('n', '2026-07-15T22:30:00Z')]);
    render(<DashboardPage />);
    const s = await screen.findByTestId('schedule-item-s');
    expect(s).toHaveTextContent('00:30');
    expect(screen.queryByTestId('schedule-item-n')).toBeNull();
  });
  it('shows an alert on failure', async () => {
    stub('fail');
    render(<DashboardPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load schedule');
  });
});

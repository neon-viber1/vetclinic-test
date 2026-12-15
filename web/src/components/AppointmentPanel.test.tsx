import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AppointmentPanel } from './AppointmentPanel';
import { ViewingAsProvider } from '../viewingAs';

const NOW = new Date('2030-01-07T08:00:00Z');
const appt = (hours: number) => ({
  id: 'a1', patientId: 'p1', vetId: 'vet-1', start: new Date(NOW.getTime() + hours * 3_600_000).toISOString(),
  durationMinutes: 30, reason: 'Checkup', status: 'scheduled',
});

function setup(hours: number, role: 'staff' | 'client') {
  localStorage.setItem('viewingAs', role);
  const onCancelled = vi.fn();
  render(
    <ViewingAsProvider>
      <AppointmentPanel appointment={appt(hours)} patientName="Rex" onClose={() => {}} onCancelled={onCancelled} onRescheduled={() => {}} />
    </ViewingAsProvider>,
  );
  return onCancelled;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ ...appt(1), status: 'cancelled' }) })));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); localStorage.clear(); });

describe('AppointmentPanel', () => {
  it('shows details and both buttons', () => {
    setup(30, 'staff');
    expect(screen.getByTestId('panel-patient')).toHaveTextContent('Rex');
    expect(screen.getByRole('button', { name: 'Cancel appointment' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Reschedule' })).toBeEnabled();
  });
  it('blocks a client under 2h, allows at exactly 2h', () => {
    setup(1.9, 'client');
    expect(screen.getByRole('button', { name: 'Cancel appointment' })).toBeDisabled();
    expect(screen.getByTestId('cancel-blocked')).toBeInTheDocument();
  });
  it('allows a client at exactly 2h', () => {
    setup(2, 'client');
    expect(screen.getByRole('button', { name: 'Cancel appointment' })).toBeEnabled();
  });
  it('lets staff cancel under 2h with a fee warning and no reason', async () => {
    const onCancelled = setup(1, 'staff');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel appointment' }));
    expect(screen.getByTestId('fee-warning')).toHaveTextContent('A late-cancellation fee applies');
    fireEvent.click(screen.getByTestId('cancel-confirm'));
    await waitFor(() => expect(onCancelled).toHaveBeenCalled());
  });
  it('requires a non-blank reason from 24h', async () => {
    const onCancelled = setup(24, 'staff');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel appointment' }));
    expect(screen.queryByTestId('fee-warning')).toBeNull();
    fireEvent.change(screen.getByTestId('cancel-reason'), { target: { value: '   ' } });
    fireEvent.click(screen.getByTestId('cancel-confirm'));
    expect(screen.getByTestId('cancel-reason-error')).toBeInTheDocument();
    expect(onCancelled).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId('cancel-reason'), { target: { value: 'Travelling' } });
    fireEvent.click(screen.getByTestId('cancel-confirm'));
    await waitFor(() => expect(onCancelled).toHaveBeenCalled());
  });
});

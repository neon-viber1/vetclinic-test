import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BookAppointmentDialog } from './BookAppointmentDialog';

const patients = [{ id: 'p1', name: 'Rex' }, { id: 'p2', name: 'Mia' }];
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-16T10:00:00+01:00') });
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

function fill(date: string, walkIn = false) {
  fireEvent.change(screen.getByTestId('book-patient'), { target: { value: 'p1' } });
  fireEvent.change(screen.getByTestId('book-vet'), { target: { value: 'vet-1' } });
  fireEvent.change(screen.getByTestId('book-date'), { target: { value: date } });
  fireEvent.change(screen.getByTestId('book-time'), { target: { value: '09:30' } });
  fireEvent.change(screen.getByTestId('book-reason'), { target: { value: 'Checkup' } });
  if (walkIn) fireEvent.click(screen.getByTestId('book-walkin'));
}
const setup = (onBooked = vi.fn(), onClose = vi.fn()) => {
  render(<BookAppointmentDialog patients={patients} onClose={onClose} onBooked={onBooked} />);
  return { onBooked, onClose };
};

describe('BookAppointmentDialog', () => {
  it('has the fields, a read-only 30 minute duration and only :00/:30 times', () => {
    setup();
    expect(screen.getByRole('dialog', { name: 'Book appointment' })).toBeInTheDocument();
    expect(screen.getByTestId('book-duration')).toHaveValue('30 minutes');
    expect(screen.getByTestId('book-duration')).toHaveAttribute('readonly');
    const times = Array.from(screen.getByTestId('book-time').querySelectorAll('option')).map((o) => o.value).filter(Boolean);
    expect(times).toHaveLength(20);
    expect(times.every((t) => /:(00|30)$/.test(t))).toBe(true);
    expect(screen.getByLabelText('Walk-in (front desk)')).not.toBeChecked();
  });
  it('filters patients by search', () => {
    setup();
    fireEvent.change(screen.getByTestId('book-patient-search'), { target: { value: 'MI' } });
    expect(screen.getByRole('option', { name: 'Mia' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Rex' })).toBeNull();
  });
  it('clears a selected patient that the search filters out, and keeps one that still matches', () => {
    setup();
    fireEvent.change(screen.getByTestId('book-patient'), { target: { value: 'p1' } });
    fireEvent.change(screen.getByTestId('book-patient-search'), { target: { value: 'Re' } });
    expect(screen.getByTestId('book-patient')).toHaveValue('p1');
    fireEvent.change(screen.getByTestId('book-patient-search'), { target: { value: 'Mia' } });
    expect(screen.getByTestId('book-patient')).toHaveValue('');
    fireEvent.change(screen.getByTestId('book-vet'), { target: { value: 'vet-1' } });
    fireEvent.change(screen.getByTestId('book-date'), { target: { value: '2026-12-17' } });
    fireEvent.change(screen.getByTestId('book-time'), { target: { value: '09:30' } });
    fireEvent.change(screen.getByTestId('book-reason'), { target: { value: 'Checkup' } });
    fireEvent.click(screen.getByTestId('book-submit'));
    expect(screen.getByText('Select a patient')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('rejects same-day without walk-in and does not call the API', () => {
    setup();
    fill('2026-12-16');
    fireEvent.click(screen.getByTestId('book-submit'));
    expect(screen.getByTestId('book-date-error')).toHaveTextContent(/Same-day/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('allows same-day with walk-in and posts clinic-offset start', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ id: 'n1' }) });
    const { onBooked } = setup();
    fill('2026-12-16', true);
    fireEvent.click(screen.getByTestId('book-submit'));
    await waitFor(() => expect(onBooked).toHaveBeenCalled());
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toEqual({ patientId: 'p1', vetId: 'vet-1', start: '2026-12-16T09:30:00+01:00', durationMinutes: 30, reason: 'Checkup' });
  });
  it('shows the server conflict message inline and keeps values', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 409, json: async () => ({ error: 'conflict', message: 'vet already has an appointment overlapping this time range' }) });
    const { onBooked } = setup();
    fill('2026-12-17');
    fireEvent.click(screen.getByTestId('book-submit'));
    expect(await screen.findByTestId('book-error')).toHaveTextContent('vet already has an appointment overlapping this time range');
    expect(onBooked).not.toHaveBeenCalled();
    expect(screen.getByTestId('book-reason')).toHaveValue('Checkup');
    expect(screen.getByTestId('book-date')).toHaveValue('2026-12-17');
  });
});

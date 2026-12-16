import { render, screen } from '@testing-library/react';
import { RescheduleDialog } from './RescheduleDialog';

const appt = (start: string) => ({ id: 'a1', patientId: 'p1', vetId: 'vet-1', start, durationMinutes: 30, reason: 'x', status: 'scheduled' });

describe('RescheduleDialog prefill', () => {
  it('prefills a :00/:30 start time', () => {
    render(<RescheduleDialog appointment={appt('2030-01-09T09:00:00Z')} onClose={() => {}} onRescheduled={() => {}} />);
    expect((screen.getByTestId('reschedule-time') as HTMLSelectElement).value).toBe('10:00');
  });
  it('leaves the time empty when the start is not an offered slot (e.g. 09:15)', () => {
    render(<RescheduleDialog appointment={appt('2030-01-09T08:15:00Z')} onClose={() => {}} onRescheduled={() => {}} />);
    expect((screen.getByTestId('reschedule-time') as HTMLSelectElement).value).toBe('');
  });
});

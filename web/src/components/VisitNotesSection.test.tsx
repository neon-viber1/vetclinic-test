import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, vi } from 'vitest';
import { useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import type { PatientAppointment, VisitNote } from '../api';
import { VisitNotesSection } from './VisitNotesSection';

const vets = [{ id: 'vet-1', name: 'Dr. Smith' }];
const note = (id: string, appt: string, over: Partial<VisitNote> = {}): VisitNote => ({
  id, appointmentId: appt, patientId: 'p1', vetId: 'vet-1', createdAt: '2030-01-07T09:00:00Z',
  subjective: `S-${id}`, objective: `O-${id}`, assessment: `A-${id}`, plan: `P-${id}`, ...over,
});
const appt = (id: string, status: string): PatientAppointment => ({
  id, patientId: 'p1', vetId: 'vet-1', start: '2030-01-07T09:00:00Z', durationMinutes: 30, reason: `r-${id}`, status,
});
const json = (status: number, data: unknown) => Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(data) } as Response);
afterEach(() => vi.unstubAllGlobals());

function Harness({ notes, appointments }: { notes: VisitNote[]; appointments: PatientAppointment[] }) {
  const [n, setN] = useState(notes);
  const [a, setA] = useState(appointments);
  return (
    <MemoryRouter>
    <VisitNotesSection
      notes={n}
      appointments={a}
      vets={vets}
      onNoteCreated={(x) => { setN([x, ...n]); setA(a.map((q) => (q.id === x.appointmentId ? { ...q, status: 'completed' } : q))); }}
      onNoteUpdated={(x) => setN(n.map((q) => (q.id === x.id ? x : q)))}
    />
    </MemoryRouter>
  );
}

describe('VisitNotesSection', () => {
  it('lists notes in the given order with vet name and plan, expands and collapses', async () => {
    render(<Harness notes={[note('b', 'x'), note('a', 'y')]} appointments={[]} />);
    const items = screen.getAllByTestId('visit-note');
    expect(items[0]).toHaveTextContent('P-b');
    expect(items[1]).toHaveTextContent('P-a');
    expect(items[0]).toHaveTextContent('Dr. Smith');
    expect(items[0]).not.toHaveTextContent('S-b');
    await userEvent.click(within(items[0]).getByRole('button', { name: 'Expand' }));
    for (const t of ['S-b', 'O-b', 'A-b', 'P-b']) expect(items[0]).toHaveTextContent(t);
    await userEvent.click(within(items[0]).getByRole('button', { name: 'Collapse' }));
    expect(items[0]).not.toHaveTextContent('S-b');
  });

  it('shows the edited label only when updatedAt is set', () => {
    render(<Harness notes={[note('b', 'x', { updatedAt: '2030-01-08T09:00:00Z' }), note('a', 'y')]} appointments={[]} />);
    const items = screen.getAllByTestId('visit-note');
    expect(items[0]).toHaveTextContent('edited');
    expect(items[1]).not.toHaveTextContent('edited');
  });

  it('offers Add note only for scheduled/completed appointments without a note', () => {
    render(<Harness notes={[note('n', 'a3')]} appointments={[appt('a1', 'scheduled'), appt('a2', 'cancelled'), appt('a3', 'completed'), appt('a4', 'completed')]} />);
    expect(screen.getAllByRole('button', { name: /Add note/ }).map((b) => b.getAttribute('aria-label'))).toEqual(['Add note for r-a1', 'Add note for r-a4']);
    expect(screen.getAllByRole('link', { name: /Invoice for/ }).map((l) => l.getAttribute('href'))).toEqual(['/appointments/a3/invoice', '/appointments/a4/invoice']);
  });

  it('keeps Save disabled until all four fields have text and counts characters', async () => {
    render(<Harness notes={[]} appointments={[appt('a1', 'scheduled')]} />);
    await userEvent.click(screen.getByRole('button', { name: /Add note/ }));
    const save = screen.getByRole('button', { name: 'Save' });
    expect(save).toBeDisabled();
    expect(screen.getByTestId('count-plan')).toHaveTextContent('0/4000');
    for (const l of ['Subjective', 'Objective', 'Assessment']) await userEvent.type(screen.getByLabelText(l), 'x');
    await userEvent.type(screen.getByLabelText('Plan'), '   ');
    expect(save).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Plan'), 'hello');
    expect(screen.getByTestId('count-plan')).toHaveTextContent('8/4000');
    expect(save).toBeEnabled();
  });

  it('sends the optional weight on create and rejects a non-positive weight', async () => {
    const fetchMock = vi.fn(() => json(201, note('new', 'a1', { weightKg: 12.5 })));
    vi.stubGlobal('fetch', fetchMock);
    render(<Harness notes={[]} appointments={[appt('a1', 'scheduled')]} />);
    await userEvent.click(screen.getByRole('button', { name: /Add note/ }));
    for (const l of ['Subjective', 'Objective', 'Assessment', 'Plan']) await userEvent.type(screen.getByLabelText(l), 'x');
    await userEvent.type(screen.getByLabelText('Weight (kg), optional'), '0');
    expect(screen.getByText('weightKg must be a positive number')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    await userEvent.clear(screen.getByLabelText('Weight (kg), optional'));
    await userEvent.type(screen.getByLabelText('Weight (kg), optional'), '12.5');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body.weightKg).toBe(12.5);
  });

  it('creates a note at the top, marks the appointment completed and removes Add note', async () => {
    const created = note('new', 'a1', { createdAt: '2031-01-01T00:00:00Z' });
    vi.stubGlobal('fetch', vi.fn(() => json(201, created)));
    render(<Harness notes={[note('old', 'a0')]} appointments={[appt('a1', 'scheduled')]} />);
    await userEvent.click(screen.getByRole('button', { name: /Add note/ }));
    for (const l of ['Subjective', 'Objective', 'Assessment', 'Plan']) await userEvent.type(screen.getByLabelText(l), 'x');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.getAllByTestId('visit-note')[0]).toHaveTextContent('P-new'));
    expect(screen.getByTestId('appt-status')).toHaveTextContent('completed');
    expect(screen.queryByRole('button', { name: /Add note/ })).toBeNull();
  });

  it('shows API errors in an alert and keeps the entered text', async () => {
    vi.stubGlobal('fetch', vi.fn(() => json(400, { field: 'plan', message: 'plan is too long' })));
    render(<Harness notes={[]} appointments={[appt('a1', 'scheduled')]} />);
    await userEvent.click(screen.getByRole('button', { name: /Add note/ }));
    for (const l of ['Subjective', 'Objective', 'Assessment', 'Plan']) await userEvent.type(screen.getByLabelText(l), 'kept');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('plan is too long');
    expect(screen.getByLabelText('Plan')).toHaveValue('kept');
  });

  it('edits a note via PUT and shows the edited label', async () => {
    const f = vi.fn(() => json(200, note('n', 'a1', { plan: 'new plan', updatedAt: '2030-02-01T00:00:00Z' })));
    vi.stubGlobal('fetch', f);
    render(<Harness notes={[note('n', 'a1')]} appointments={[]} />);
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.getByLabelText('Plan')).toHaveValue('P-n');
    await userEvent.clear(screen.getByLabelText('Plan'));
    await userEvent.type(screen.getByLabelText('Plan'), 'new plan');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.getByTestId('visit-note')).toHaveTextContent('edited'));
    expect(f).toHaveBeenCalledWith('/api/appointments/a1/note', expect.objectContaining({ method: 'PUT' }));
    expect(screen.getByTestId('visit-note')).toHaveTextContent('new plan');
  });
});

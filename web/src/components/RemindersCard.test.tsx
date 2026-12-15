import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { App } from '../App';
import { RemindersCard } from './RemindersCard';
import { RemindersProvider } from '../reminders';

const mk = (id: string, start: string, o: Record<string, unknown> = {}) => ({
  appointmentId: id, start, vetId: 'vet-1', calledAt: null,
  patient: { id: 'p', name: `Pet-${id}` }, owner: { id: 'o', name: `Owner-${id}`, phone: '555-0101', email: null }, ...o,
});

let posts: string[];
function stub(list: unknown[], postOk = true) {
  posts = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: { method?: string }) => {
    if (init?.method === 'POST') {
      posts.push(url);
      return postOk ? { ok: true, status: 200, json: async () => ({ appointmentId: 'x', calledAt: '2030-01-01T00:00:00.000Z' }) } : { ok: false, status: 500, json: async () => ({}) };
    }
    if (url.startsWith('/api/reminders')) return { ok: true, status: 200, json: async () => list };
    return { ok: true, status: 200, json: async () => [] };
  }));
}
afterEach(() => vi.unstubAllGlobals());

const card = () => render(<RemindersProvider><RemindersCard /></RemindersProvider>);
const app = () => render(<MemoryRouter><App /></MemoryRouter>);

describe('RemindersCard', () => {
  it('renders rows in order with owner, phone, patient and clinic start time', async () => {
    stub([mk('a', '2026-12-16T07:30:00Z'), mk('b', '2026-12-16T09:00:00Z', { owner: { id: 'o', name: 'Bare', phone: null, email: null } })]);
    card();
    const a = await screen.findByTestId('reminder-a');
    expect(a).toHaveTextContent('Owner-a');
    expect(a).toHaveTextContent('555-0101');
    expect(a).toHaveTextContent('Pet-a');
    expect(a).toHaveTextContent('2026-12-16 08:30');
    expect(screen.getByTestId('reminder-b')).toHaveTextContent('No phone on file');
    expect(screen.getAllByTestId(/^reminder-/).map((e) => e.dataset.testid)).toEqual(['reminder-a', 'reminder-b']);
  });

  it('marks as called: POSTs, shows Called and disables the button', async () => {
    stub([mk('a', '2026-12-16T07:30:00Z')]);
    card();
    const btn = await screen.findByRole('button', { name: 'Mark as called' });
    fireEvent.click(btn);
    expect(await screen.findByText('Called')).toBeInTheDocument();
    expect(posts).toEqual(['/api/reminders/a/called']);
    expect(screen.getByRole('button', { name: 'Mark as called' })).toBeDisabled();
  });

  it('renders an already called reminder as called on first render', async () => {
    stub([mk('a', '2026-12-16T07:30:00Z', { calledAt: '2026-12-15T10:00:00.000Z' })]);
    card();
    expect(await screen.findByText('Called')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mark as called' })).toBeDisabled();
  });

  it('shows "No reminders due" when empty', async () => {
    stub([]);
    card();
    expect(await screen.findByText('No reminders due')).toBeInTheDocument();
  });

  it('keeps the button enabled and alerts when the POST fails', async () => {
    stub([mk('a', '2026-12-16T07:30:00Z')], false);
    card();
    fireEvent.click(await screen.findByRole('button', { name: 'Mark as called' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mark as called' })).toBeEnabled();
  });
});

describe('nav badge', () => {
  it('counts uncalled reminders, decrements and hides at zero', async () => {
    stub([mk('a', '2026-12-16T07:30:00Z'), mk('b', '2026-12-16T09:00:00Z')]);
    app();
    const badge = await screen.findByTestId('reminders-badge');
    expect(badge).toHaveTextContent('2');
    expect(screen.getByRole('link', { name: /^Appointments/ })).toContainElement(badge);
    const buttons = screen.getAllByRole('button', { name: 'Mark as called' });
    fireEvent.click(buttons[0]);
    expect(await screen.findByText('Called')).toBeInTheDocument();
    expect(screen.getByTestId('reminders-badge')).toHaveTextContent('1');
    fireEvent.click(screen.getAllByRole('button', { name: 'Mark as called' }).find((b) => !(b as HTMLButtonElement).disabled)!);
    await screen.findAllByText('Called');
    expect(screen.queryByTestId('reminders-badge')).toBeNull();
  });
});

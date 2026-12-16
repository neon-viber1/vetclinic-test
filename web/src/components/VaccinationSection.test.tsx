import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, vi } from 'vitest';
import type { Vaccination } from '../api';
import { VaccinationSection } from './VaccinationSection';

const v = (id: string, o: Partial<Vaccination> = {}): Vaccination => ({
  id, patientId: 'p1', vaccine: `V-${id}`, givenDate: '2020-01-01', overdue: false, ...o,
});
const json = (status: number, data: unknown) =>
  Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(data) } as Response);
afterEach(() => vi.unstubAllGlobals());

describe('VaccinationSection', () => {
  it('shows loading, then the empty state', async () => {
    vi.stubGlobal('fetch', vi.fn(() => json(200, [])));
    render(<VaccinationSection patientId="p1" />);
    expect(screen.getByText('Loading...')).toBeInTheDocument();
    expect(await screen.findByText('No vaccinations recorded')).toBeInTheDocument();
  });

  it('shows an error with Retry that reloads', async () => {
    const f = vi.fn().mockImplementationOnce(() => json(500, {})).mockImplementation(() => json(200, [v('a')]));
    vi.stubGlobal('fetch', f);
    render(<VaccinationSection patientId="p1" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('V-a')).toBeInTheDocument();
  });

  it('marks overdue rows with text, class and summary', async () => {
    vi.stubGlobal('fetch', vi.fn(() => json(200, [
      v('a', { nextDueDate: '2021-01-01', overdue: true }),
      v('b', { nextDueDate: '2099-01-01' }),
      v('c'),
    ])));
    render(<VaccinationSection patientId="p1" />);
    expect(await screen.findByTestId('vacc-overdue-a')).toHaveTextContent('Overdue');
    expect(screen.getAllByTestId('vaccination-row')[0]).toHaveClass('vacc-overdue');
    expect(screen.getAllByTestId('vaccination-row')[1]).not.toHaveClass('vacc-overdue');
    expect(screen.getByTestId('vacc-summary')).toHaveTextContent('1 overdue');
    expect(screen.getByText('Up to date')).toBeInTheDocument();
    expect(screen.getByText('No due date')).toBeInTheDocument();
  });

  it('posts the form and refreshes the list; shows API field errors inline', async () => {
    let items: Vaccination[] = [];
    const f = vi.fn((url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        const b = JSON.parse(init.body as string);
        if (!b.vaccine) return json(400, { field: 'vaccine', message: 'vaccine is required' });
        items = [v('n', { vaccine: b.vaccine, givenDate: b.givenDate })];
        return json(201, items[0]);
      }
      return json(200, items);
    });
    vi.stubGlobal('fetch', f);
    render(<VaccinationSection patientId="p1" />);
    await screen.findByText('No vaccinations recorded');
    await userEvent.click(screen.getByRole('button', { name: 'Add vaccination' }));
    expect(await screen.findByText('vaccine is required')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Vaccine'), 'Rabies');
    await userEvent.type(screen.getByLabelText('Date given'), '2020-01-01');
    await userEvent.click(screen.getByRole('button', { name: 'Add vaccination' }));
    expect(await screen.findByText('Rabies')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('vaccine is required')).not.toBeInTheDocument());
  });

  it('deletes a row', async () => {
    let items = [v('a')];
    vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
      if (init?.method === 'DELETE') { items = []; return json(204, null); }
      return json(200, items);
    }));
    render(<VaccinationSection patientId="p1" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Delete V-a vaccination' }));
    expect(await screen.findByText('No vaccinations recorded')).toBeInTheDocument();
  });

  it('does not say the save failed when the POST succeeded but the refresh fails', async () => {
    let posted = false;
    vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
      if (init?.method === 'POST') { posted = true; return json(201, v('n')); }
      return posted ? json(500, {}) : json(200, []);
    }));
    render(<VaccinationSection patientId="p1" />);
    await screen.findByText('No vaccinations recorded');
    await userEvent.type(screen.getByLabelText('Vaccine'), 'Rabies');
    await userEvent.type(screen.getByLabelText('Date given'), '2020-01-01');
    await userEvent.click(screen.getByRole('button', { name: 'Add vaccination' }));
    expect(await screen.findByText(/Vaccination saved, but the list could not be refreshed/)).toBeInTheDocument();
    expect(screen.queryByText('Could not save vaccination.')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Vaccine')).toHaveValue('');
  });
});

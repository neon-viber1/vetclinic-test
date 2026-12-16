import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, vi } from 'vitest';
import { PatientsPage } from './PatientsPage';

const row = { id: 'p1', ownerId: 'o1', ownerName: 'Alice', name: 'Rex', species: 'dog', breed: 'Lab', birthDate: '2018-03-12' };
const ok = (data: unknown) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(data) } as Response);
let fetchMock: ReturnType<typeof vi.fn>;

const show = () => render(<MemoryRouter><PatientsPage /></MemoryRouter>);
const flush = async (ms = 0) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };

beforeEach(() => {
  vi.useFakeTimers();
  fetchMock = vi.fn(() => ok([row]));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('PatientsPage', () => {
  it('shows loading then table with five columns', async () => {
    show();
    expect(screen.getByText('Loading...')).toBeInTheDocument();
    await flush();
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Name', 'Species', 'Breed', 'Owner', 'Age']);
    expect(screen.getByRole('link', { name: 'Rex' })).toHaveAttribute('href', '/patients/p1');
    expect(screen.getByText('Alice')).toBeInTheDocument();
    expect(screen.queryByText('Loading...')).toBeNull();
  });

  it('shows No patients found and no table for empty result', async () => {
    fetchMock.mockImplementation(() => ok([]));
    show();
    await flush();
    expect(screen.getByText('No patients found')).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('shows error and Retry refetches', async () => {
    fetchMock.mockImplementationOnce(() => Promise.resolve({ ok: false, status: 500 } as Response));
    show();
    await flush();
    expect(screen.getByRole('alert')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('debounces typing into a single request', async () => {
    show();
    await flush();
    fetchMock.mockClear();
    const input = screen.getByPlaceholderText('Search patients or owners');
    for (const v of ['r', 're', 'rex']) {
      fireEvent.change(input, { target: { value: v } });
      await flush(100);
    }
    expect(fetchMock).not.toHaveBeenCalled();
    await flush(300);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/patients?q=rex');
  });

  it('ignores stale responses', async () => {
    let resolveFirst!: (r: Response) => void;
    fetchMock.mockImplementationOnce(() => new Promise<Response>((r) => { resolveFirst = r; }));
    show();
    fireEvent.change(screen.getByPlaceholderText('Search patients or owners'), { target: { value: 'zz' } });
    fetchMock.mockImplementation(() => ok([]));
    await flush(300);
    resolveFirst({ ok: true, status: 200, json: () => Promise.resolve([row]) } as Response);
    await flush();
    expect(screen.getByText('No patients found')).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('has a caption and column-scoped headers', async () => {
    show();
    await flush();
    expect(screen.getByRole('table', { name: 'Patients' })).toBeInTheDocument();
    for (const th of screen.getAllByRole('columnheader')) expect(th).toHaveAttribute('scope', 'col');
  });

  it('announces the empty result as a status', async () => {
    fetchMock.mockImplementation(() => ok([]));
    show();
    await flush();
    expect(screen.getByRole('status')).toHaveTextContent('No patients found');
  });
});

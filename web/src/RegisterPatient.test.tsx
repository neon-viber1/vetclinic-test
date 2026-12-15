import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { RegisterPatient } from './RegisterPatient';

const json = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));

function setup() {
  render(<MemoryRouter><RegisterPatient /></MemoryRouter>);
}
function fillRequired() {
  fireEvent.change(screen.getByLabelText('Owner name'), { target: { value: 'Ann' } });
  fireEvent.change(screen.getByLabelText('Patient name'), { target: { value: 'Rex' } });
  fireEvent.change(screen.getByLabelText('Species'), { target: { value: 'dog' } });
}
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Register patient' }));

afterEach(() => vi.unstubAllGlobals());

describe('RegisterPatient', () => {
  it('shows inline errors, focuses the first invalid field and sends no request', () => {
    const f = vi.fn();
    vi.stubGlobal('fetch', f);
    setup();
    submit();
    const owner = screen.getByLabelText('Owner name');
    expect(owner).toHaveAttribute('aria-invalid', 'true');
    expect(owner).toHaveAttribute('aria-describedby', 'f-ownerName-error');
    expect(document.getElementById('f-ownerName-error')).toHaveTextContent('name is required');
    expect(owner).toHaveFocus();
    expect(f).not.toHaveBeenCalled();
  });

  it('double click creates one owner and one patient', async () => {
    const f = vi.fn((url: string) => json(201, url.endsWith('owners') ? { id: 'o1', name: 'Ann' } : { id: 'p1', name: 'Rex' }));
    vi.stubGlobal('fetch', f);
    setup();
    fillRequired();
    const b = screen.getByRole('button', { name: 'Register patient' });
    fireEvent.click(b);
    fireEvent.click(b);
    expect(await screen.findByRole('status')).toHaveTextContent('Registered Rex (owner: Ann)');
    expect(f.mock.calls.map((c) => c[0])).toEqual(['/api/owners', '/api/patients']);
  });

  it('retry after patient failure reuses the owner and keeps values', async () => {
    let patientCalls = 0;
    const f = vi.fn((url: string) => {
      if (url.endsWith('owners')) return json(201, { id: 'o1', name: 'Ann' });
      return ++patientCalls === 1 ? json(500, { error: 'boom' }) : json(201, { id: 'p1', name: 'Rex' });
    });
    vi.stubGlobal('fetch', f);
    setup();
    fillRequired();
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not register the patient. Please try again.');
    expect(screen.getByLabelText('Patient name')).toHaveValue('Rex');
    submit();
    await screen.findByRole('status');
    expect(f.mock.calls.filter((c) => c[0] === '/api/owners')).toHaveLength(1);
    expect(f.mock.calls.filter((c) => c[0] === '/api/patients')).toHaveLength(2);
  });

  it('maps a server 400 with a field to that field inline', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string) =>
      url.endsWith('owners') ? json(201, { id: 'o1', name: 'Ann' }) : json(400, { error: 'validation_error', field: 'weightKg', message: 'weightKg must be a positive number' })));
    setup();
    fillRequired();
    submit();
    await waitFor(() => expect(screen.getByLabelText('Weight (kg)')).toHaveAttribute('aria-invalid', 'true'));
    expect(screen.getByText('weightKg must be a positive number')).toBeInTheDocument();
  });

  it('Register another patient resets the form', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string) => json(201, url.endsWith('owners') ? { id: 'o1', name: 'Ann' } : { id: 'p1', name: 'Rex' })));
    setup();
    fillRequired();
    submit();
    await screen.findByRole('status');
    await userEvent.click(screen.getByRole('button', { name: 'Register another patient' }));
    expect(screen.getByLabelText('Owner name')).toHaveValue('');
  });
});

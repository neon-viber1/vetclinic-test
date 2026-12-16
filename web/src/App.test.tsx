import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { App } from './App';

describe('App', () => {
  beforeEach(() => { vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => [] }))); });
  afterEach(() => { vi.unstubAllGlobals(); });
  it('shows heading and nav links', async () => {
    render(<MemoryRouter><App /></MemoryRouter>);
    expect(screen.getByRole('heading', { level: 1, name: 'Paws & Claws Clinic' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Patients' })).toHaveAttribute('href', '/patients');
    expect(screen.getByRole('link', { name: 'Appointments' })).toHaveAttribute('href', '/appointments');
    expect(await screen.findByRole('heading', { level: 2, name: "Today's schedule" })).toBeInTheDocument();
  });
  it('has a skip link to the main landmark and sets the page title', () => {
    render(<MemoryRouter><App /></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Skip to main content' })).toHaveAttribute('href', '#main');
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main');
    expect(document.title).toBe('Home - Paws & Claws Clinic');
  });
});

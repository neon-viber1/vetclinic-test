import { fireEvent, render, screen } from '@testing-library/react';
import { ViewingAsProvider, ViewingAsSwitch } from './viewingAs';

beforeEach(() => localStorage.clear());

describe('ViewingAsSwitch', () => {
  it('defaults to Staff and persists the choice', () => {
    const { unmount } = render(<ViewingAsProvider><ViewingAsSwitch /></ViewingAsProvider>);
    const sel = screen.getByLabelText('Viewing as') as HTMLSelectElement;
    expect(sel.value).toBe('staff');
    fireEvent.change(sel, { target: { value: 'client' } });
    expect(localStorage.getItem('viewingAs')).toBe('client');
    unmount();
    render(<ViewingAsProvider><ViewingAsSwitch /></ViewingAsProvider>);
    expect((screen.getByLabelText('Viewing as') as HTMLSelectElement).value).toBe('client');
  });
});

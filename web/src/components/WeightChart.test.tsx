import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { WeightChart } from './WeightChart';

const pts = (...kg: number[]) => kg.map((k, i) => ({ date: `2030-01-0${i + 1}T09:00:00Z`, kg: k }));
const values = () => screen.getAllByTestId('weight-point').map((e) => e.getAttribute('data-value'));

describe('WeightChart', () => {
  it('renders kg markers, axis title, accessible name and table', () => {
    render(<WeightChart points={pts(10, 11, 12.5)} unit="kg" />);
    expect(screen.getByRole('img', { name: 'Weight history chart in kg' })).toBeInTheDocument();
    expect(values()).toEqual(['10.0', '11.0', '12.5']);
    expect(screen.getAllByText('Weight (kg)').length).toBe(2);
    expect(screen.getAllByRole('row')).toHaveLength(4);
    expect(screen.getAllByTestId('weight-gridline').length).toBeGreaterThanOrEqual(4);
  });
  it('shows pounds', () => {
    render(<WeightChart points={pts(10, 11, 12.5)} unit="lb" />);
    expect(screen.getByRole('img', { name: 'Weight history chart in lb' })).toBeInTheDocument();
    expect(values()).toEqual(['22.0', '24.3', '27.6']);
  });
  it('renders a single point without a line, and a flat series', () => {
    const { container, rerender } = render(<WeightChart points={pts(5)} unit="kg" />);
    expect(values()).toEqual(['5.0']);
    expect(container.querySelector('polyline')).toBeNull();
    rerender(<WeightChart points={pts(5, 5, 5)} unit="kg" />);
    expect(values()).toHaveLength(3);
    expect(container.innerHTML).not.toContain('NaN');
  });
  it('renders many points', () => {
    render(<WeightChart points={pts(1, 2, 3, 4, 5)} unit="kg" />);
    expect(values()).toHaveLength(5);
  });
});

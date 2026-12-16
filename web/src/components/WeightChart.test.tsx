import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { WeightChart, niceScale, tickLabel } from './WeightChart';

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

  it('labels every gridline with its true value, including 2.5 and 0.25 steps', () => {
    let sawHalfStep = false;
    let sawQuarterStep = false;
    for (let min = 0.5; min < 60; min += 0.37) {
      for (const span of [0.1, 0.3, 0.7, 0.8, 1.5, 3, 6.5, 7, 12, 25]) {
        const { ticks, step } = niceScale(min, min + span);
        if (Math.abs(step - 2.5) < 1e-9) sawHalfStep = true;
        if (Math.abs(step - 0.25) < 1e-9) sawQuarterStep = true;
        for (const t of ticks) expect(Number(tickLabel(t, step))).toBeCloseTo(t, 6);
      }
    }
    expect(sawHalfStep && sawQuarterStep).toBe(true);
    expect(tickLabel(2.5, 2.5)).toBe('2.5');
    expect(tickLabel(0.25, 0.25)).toBe('0.25');
    expect(tickLabel(10, 5)).toBe('10');
  });

  it('renders the exact tick labels for a series that needs a 2.5 step', () => {
    const { container } = render(<WeightChart points={pts(6.2, 7.7)} unit="kg" />);
    const { ticks, step } = niceScale(6.2, 7.7);
    const labels = [...container.querySelectorAll('[data-testid="weight-gridline"] text')].map((t) => t.textContent);
    expect(labels).toEqual(ticks.map((t) => tickLabel(t, step)));
    for (const [i, t] of ticks.entries()) expect(Number(labels[i])).toBeCloseTo(t, 6);
  });
});

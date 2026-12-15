import { describe, expect, it } from 'vitest';
import { buildWeightPoints, formatWeight, kgToLb, weightUnit } from './weight';

const note = (createdAt: string, weightKg?: number) =>
  ({ id: createdAt, appointmentId: 'a', patientId: 'p', vetId: 'v', createdAt, subjective: '', objective: '', assessment: '', plan: '', weightKg });

describe('weight helpers', () => {
  it('uses pounds only for US owners', () => {
    expect(weightUnit('US')).toBe('lb');
    expect(weightUnit('us')).toBe('lb');
    for (const c of ['NL', 'DE', 'USA', '', undefined, null]) expect(weightUnit(c)).toBe('kg');
  });
  it('converts and formats to one decimal', () => {
    expect(kgToLb(10)).toBeCloseTo(22.0462, 4);
    expect(formatWeight(10, 'lb')).toBe('22.0');
    expect(formatWeight(11, 'lb')).toBe('24.3');
    expect(formatWeight(12.5, 'lb')).toBe('27.6');
    expect(formatWeight(4.5, 'kg')).toBe('4.5');
  });
  it('orders points by date, skips notes without weight', () => {
    const pts = buildWeightPoints(
      { createdAt: '2030-01-01T00:00:00Z', weightKg: 10 },
      [note('2030-03-01T00:00:00Z', 12), note('2030-02-01T00:00:00Z'), note('2030-02-15T00:00:00Z', 11)],
    );
    expect(pts.map((p) => p.kg)).toEqual([10, 11, 12]);
  });
  it('omits the registration point without a patient weight, tolerates null notes', () => {
    expect(buildWeightPoints({ createdAt: '2030-01-01T00:00:00Z' }, [note('2030-02-01T00:00:00Z', 3)]).map((p) => p.kg)).toEqual([3]);
    expect(buildWeightPoints({ createdAt: '2030-01-01T00:00:00Z', weightKg: 2 }, null).map((p) => p.kg)).toEqual([2]);
  });
});

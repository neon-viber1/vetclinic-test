import type { PatientDetail, VisitNote } from './api';

export type WeightUnit = 'kg' | 'lb';
export interface WeightPoint { date: string; kg: number }

const LB_PER_KG = 2.20462262185;

/** Pounds for owners in the US, kilograms for every other country (or none). */
export function weightUnit(country?: string | null): WeightUnit {
  return typeof country === 'string' && country.trim().toUpperCase() === 'US' ? 'lb' : 'kg';
}

export const kgToLb = (kg: number) => kg * LB_PER_KG;

/** Converts a weight stored in kg for display in `unit`. */
export const toUnit = (kg: number, unit: WeightUnit) => (unit === 'lb' ? kgToLb(kg) : kg);

export function formatWeight(kg: number, unit: WeightUnit): string {
  return toUnit(kg, unit).toFixed(1);
}

/** Registration weight (dated by patient createdAt) plus visit notes with a weight, oldest first. */
export function buildWeightPoints(patient: Pick<PatientDetail, 'createdAt' | 'weightKg'>, notes: VisitNote[] | null): WeightPoint[] {
  const points: WeightPoint[] = [];
  if (patient.weightKg !== undefined && patient.weightKg !== null) {
    points.push({ date: patient.createdAt, kg: patient.weightKg });
  }
  for (const n of notes ?? []) {
    if (n.weightKg !== undefined && n.weightKg !== null) points.push({ date: n.createdAt, kg: n.weightKg });
  }
  return points.sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
}

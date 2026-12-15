import { randomUUID } from 'node:crypto';

export const SPECIES = ['dog', 'cat', 'rabbit', 'bird', 'other'] as const;
export type Species = (typeof SPECIES)[number];

export interface Owner { id: string; name: string; phone?: string; email?: string }
export interface Patient {
  id: string;
  ownerId: string;
  name: string;
  species: Species;
  breed?: string;
  birthDate?: string;
  weightKg?: number;
}
export interface Appointment { id: string; patientId: string; start: string }

export const store = {
  owners: [] as Owner[],
  patients: [] as Patient[],
  appointments: [] as Appointment[],
};

export function newId(): string {
  return randomUUID();
}

export function resetStore(): void {
  store.owners.length = 0;
  store.patients.length = 0;
  store.appointments.length = 0;
}

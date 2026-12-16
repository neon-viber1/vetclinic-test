import { randomUUID } from 'node:crypto';

export const SPECIES = ['dog', 'cat', 'rabbit', 'bird', 'other'] as const;
export type Species = (typeof SPECIES)[number];

export interface Owner { id: string; name: string; phone?: string; email?: string; country: string }
export interface Patient {
  id: string;
  ownerId: string;
  name: string;
  species: Species;
  breed?: string;
  birthDate?: string;
  weightKg?: number;
  createdAt: string;
}
export const APPOINTMENT_STATUSES = ['scheduled', 'completed', 'cancelled'] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];
export interface Appointment {
  id: string;
  patientId: string;
  vetId: string;
  start: string;
  durationMinutes: number;
  reason: string;
  status: AppointmentStatus;
  calledAt?: string;
  cancelReason?: string;
  lateCancellationFee?: boolean;
  cancelledAt?: string;
}
export interface VisitNote {
  id: string;
  appointmentId: string;
  patientId: string;
  vetId: string;
  createdAt: string;
  updatedAt?: string;
  subjective: string;
  objective: string;
  assessment: string;
  plan: string;
  weightKg?: number;
}
export interface Vaccination {
  id: string;
  patientId: string;
  vaccine: string;
  givenDate: string;
  nextDueDate?: string;
  vetId?: string;
  notes?: string;
}
export interface Vet { id: string; name: string }

export const VETS: Vet[] = [
  { id: 'vet-1', name: 'Dr. Anna de Vries' },
  { id: 'vet-2', name: 'Dr. Jan Bakker' },
  { id: 'vet-3', name: 'Dr. Sophie Visser' },
];

export const store = {
  owners: [] as Owner[],
  patients: [] as Patient[],
  appointments: [] as Appointment[],
  notes: [] as VisitNote[],
  vaccinations: [] as Vaccination[],
};

export function newId(): string {
  return randomUUID();
}

export function resetStore(): void {
  store.owners.length = 0;
  store.patients.length = 0;
  store.appointments.length = 0;
  store.notes.length = 0;
  store.vaccinations.length = 0;
}

export interface PatientRow {
  id: string;
  ownerId: string;
  ownerName: string | null;
  name: string;
  species: string;
  breed?: string;
  birthDate?: string;
}

export async function fetchPatients(q: string, signal?: AbortSignal): Promise<PatientRow[]> {
  const term = q.trim();
  const url = term ? `/api/patients?q=${encodeURIComponent(term)}` : '/api/patients';
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`Request failed: ${res.status}`);
  return (await res.json()) as PatientRow[];
}

export interface Owner { id: string; name: string; phone?: string; email?: string }
export interface PatientDetail {
  id: string;
  ownerId: string;
  name: string;
  species: string;
  breed?: string;
  birthDate?: string;
  weightKg?: number;
  owner?: Owner;
}
export interface VisitNote {
  id: string;
  appointmentId: string;
  createdAt: string;
  updatedAt?: string;
  subjective: string;
  objective: string;
  assessment: string;
  plan: string;
}

export class NotFoundError extends Error {}

export async function fetchPatient(id: string, signal?: AbortSignal): Promise<PatientDetail> {
  const res = await fetch(`/api/patients/${encodeURIComponent(id)}`, { signal });
  if (res.status === 404) throw new NotFoundError('Patient not found');
  if (!res.ok) throw new Error(`Request failed: ${res.status}`);
  return (await res.json()) as PatientDetail;
}

export async function fetchPatientNotes(id: string, signal?: AbortSignal): Promise<VisitNote[]> {
  const res = await fetch(`/api/patients/${encodeURIComponent(id)}/notes`, { signal });
  if (!res.ok) throw new Error(`Request failed: ${res.status}`);
  return (await res.json()) as VisitNote[];
}

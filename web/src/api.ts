export class ApiError extends Error {
  constructor(public status: number, public field: string | undefined, message: string) {
    super(message);
  }
}

async function send<T>(method: 'POST' | 'PUT', url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    let data: { field?: string; message?: string } = {};
    try { data = await res.json(); } catch { /* non-JSON error body */ }
    throw new ApiError(res.status, data.field, data.message ?? `Request failed (${res.status})`);
  }
  return (await res.json()) as T;
}

const post = <T>(url: string, body: unknown) => send<T>('POST', url, body);

export interface OwnerBody { name: string; phone?: string; email?: string; country?: string }
export interface PatientBody {
  ownerId: string; name: string; species: string; breed?: string; birthDate?: string; weightKg?: number;
}

export const createOwner = (body: OwnerBody) => post<{ id: string; name: string }>('/api/owners', body);
export const createPatient = (body: PatientBody) => post<{ id: string; name: string }>('/api/patients', body);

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

export interface Owner { id: string; name: string; phone?: string; email?: string; country?: string }
export interface PatientDetail {
  id: string;
  ownerId: string;
  name: string;
  species: string;
  breed?: string;
  birthDate?: string;
  weightKg?: number;
  createdAt: string;
  owner?: Owner;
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

export interface NoteBody { subjective: string; objective: string; assessment: string; plan: string; weightKg?: number | null }
export interface PatientAppointment { id: string; patientId: string; vetId: string; start: string; durationMinutes: number; reason: string; status: string }
export interface Vet { id: string; name: string }

export async function fetchPatientAppointments(patientId: string, signal?: AbortSignal): Promise<PatientAppointment[]> {
  const res = await fetch('/api/appointments', { signal });
  if (!res.ok) throw new Error(`Request failed: ${res.status}`);
  const all = (await res.json()) as PatientAppointment[];
  return all.filter((a) => a.patientId === patientId);
}

export async function fetchVets(signal?: AbortSignal): Promise<Vet[]> {
  const res = await fetch('/api/vets', { signal });
  if (!res.ok) throw new Error(`Request failed: ${res.status}`);
  return (await res.json()) as Vet[];
}

export const createNote = (appointmentId: string, body: NoteBody) =>
  send<VisitNote>('POST', `/api/appointments/${encodeURIComponent(appointmentId)}/note`, body);
export const updateNote = (appointmentId: string, body: NoteBody) =>
  send<VisitNote>('PUT', `/api/appointments/${encodeURIComponent(appointmentId)}/note`, body);

export interface Vaccination {
  id: string;
  patientId: string;
  vaccine: string;
  givenDate: string;
  nextDueDate?: string;
  vetId?: string;
  notes?: string;
  overdue: boolean;
}
export interface VaccinationBody { vaccine: string; givenDate: string; nextDueDate?: string; notes?: string }

export async function fetchVaccinations(patientId: string, signal?: AbortSignal): Promise<Vaccination[]> {
  const res = await fetch(`/api/patients/${encodeURIComponent(patientId)}/vaccinations`, { signal });
  if (!res.ok) throw new Error(`Request failed: ${res.status}`);
  return (await res.json()) as Vaccination[];
}

export const createVaccination = (patientId: string, body: VaccinationBody) =>
  send<Vaccination>('POST', `/api/patients/${encodeURIComponent(patientId)}/vaccinations`, body);

export async function deleteVaccination(patientId: string, id: string): Promise<void> {
  const res = await fetch(`/api/patients/${encodeURIComponent(patientId)}/vaccinations/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  if (!res.ok && res.status !== 404) throw new Error(`Request failed: ${res.status}`);
}

export async function fetchAppointment(id: string, signal?: AbortSignal): Promise<PatientAppointment> {
  const res = await fetch('/api/appointments', { signal });
  if (!res.ok) throw new Error(`Request failed: ${res.status}`);
  const found = ((await res.json()) as PatientAppointment[]).find((a) => a.id === id);
  if (!found) throw new NotFoundError('Appointment not found');
  return found;
}

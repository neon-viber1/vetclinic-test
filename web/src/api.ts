export class ApiError extends Error {
  constructor(public status: number, public field: string | undefined, message: string) {
    super(message);
  }
}

async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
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

export interface OwnerBody { name: string; phone?: string; email?: string }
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

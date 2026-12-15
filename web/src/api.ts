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

export interface Patient { id: string; name: string; species: string }
export interface Appointment { id: string; patientId: string; start: string }

export const store = {
  patients: [] as Patient[],
  appointments: [] as Appointment[],
};

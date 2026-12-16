export const SPECIES = ['dog', 'cat', 'rabbit', 'bird', 'other'] as const;

export interface RegistrationValues {
  ownerName: string;
  phone: string;
  email: string;
  country: string;
  patientName: string;
  species: string;
  breed: string;
  birthDate: string;
  weightKg: string;
}

export type FieldName = keyof RegistrationValues;
export type Errors = Partial<Record<FieldName, string>>;

// Display order; the first invalid field in this order receives focus.
export const FIELD_ORDER: FieldName[] = [
  'ownerName', 'phone', 'email', 'patientName', 'species', 'breed', 'birthDate', 'weightKg', 'country',
];

export const emptyValues: RegistrationValues = {
  ownerName: '', phone: '', email: '', country: '', patientName: '', species: '', breed: '', birthDate: '', weightKg: '',
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function todayIso(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function validateRegistration(v: RegistrationValues, now = new Date()): Errors {
  const errors: Errors = {};
  if (v.ownerName.trim() === '') errors.ownerName = 'name is required';
  const email = v.email.trim();
  if (email !== '' && !EMAIL.test(email)) errors.email = 'email must be a valid email address';
  const country = v.country.trim();
  if (country !== '' && !/^[A-Za-z]{2}$/.test(country)) errors.country = 'country must be a 2-letter ISO country code';
  if (v.patientName.trim() === '') errors.patientName = 'name is required';
  if (!(SPECIES as readonly string[]).includes(v.species)) {
    errors.species = `species must be one of ${SPECIES.join(', ')}`;
  }
  const birth = v.birthDate.trim();
  if (birth !== '') {
    const d = new Date(birth);
    const valid = /^\d{4}-\d{2}-\d{2}$/.test(birth) && !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === birth;
    if (!valid) errors.birthDate = 'birthDate must be a valid date (YYYY-MM-DD)';
    else if (birth > todayIso(now)) errors.birthDate = 'birthDate must not be in the future';
  }
  const w = v.weightKg.trim();
  if (w !== '') {
    const n = Number(w);
    if (!Number.isFinite(n) || n <= 0) errors.weightKg = 'weightKg must be a positive number';
  }
  return errors;
}

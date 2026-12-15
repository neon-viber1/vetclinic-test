import { SPECIES, type Species } from './store.js';

export interface FieldError { field: string; message: string }
export type Result<T> = { ok: true; value: T } | { ok: false; error: FieldError };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const fail = (field: string, message: string): { ok: false; error: FieldError } => ({
  ok: false,
  error: { field, message },
});
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const absent = (v: unknown) => v === undefined || v === null;

export interface OwnerInput { name: string; phone?: string; email?: string }
export interface PatientInput {
  ownerId: string;
  name: string;
  species: Species;
  breed?: string;
  birthDate?: string;
  weightKg?: number;
}

function optString(b: Record<string, unknown>, field: string): Result<string | undefined> {
  const v = b[field];
  if (absent(v)) return { ok: true, value: undefined };
  if (typeof v !== 'string') return fail(field, `${field} must be a string`);
  return { ok: true, value: v.trim() };
}

function reqString(b: Record<string, unknown>, field: string): Result<string> {
  const v = b[field];
  if (typeof v !== 'string' || v.trim() === '') return fail(field, `${field} is required`);
  return { ok: true, value: v.trim() };
}

export function validateOwner(body: unknown): Result<OwnerInput> {
  if (!isObject(body)) return fail('body', 'body must be a JSON object');
  const name = reqString(body, 'name');
  if (!name.ok) return name;
  const phone = optString(body, 'phone');
  if (!phone.ok) return phone;
  const email = optString(body, 'email');
  if (!email.ok) return email;
  if (email.value !== undefined && !EMAIL.test(email.value)) {
    return fail('email', 'email must be a valid email address');
  }
  return { ok: true, value: { name: name.value, phone: phone.value, email: email.value } };
}

export function validatePatient(body: unknown): Result<PatientInput> {
  if (!isObject(body)) return fail('body', 'body must be a JSON object');
  const ownerId = reqString(body, 'ownerId');
  if (!ownerId.ok) return ownerId;
  const name = reqString(body, 'name');
  if (!name.ok) return name;
  if (typeof body.species !== 'string' || !(SPECIES as readonly string[]).includes(body.species)) {
    return fail('species', `species must be one of ${SPECIES.join(', ')}`);
  }
  const breed = optString(body, 'breed');
  if (!breed.ok) return breed;
  const birth = optString(body, 'birthDate');
  if (!birth.ok) return birth;
  if (birth.value !== undefined) {
    const d = new Date(birth.value);
    const valid =
      /^\d{4}-\d{2}-\d{2}$/.test(birth.value) &&
      !Number.isNaN(d.getTime()) &&
      d.toISOString().slice(0, 10) === birth.value;
    if (!valid) return fail('birthDate', 'birthDate must be a valid date (YYYY-MM-DD)');
    if (d.getTime() > Date.now()) return fail('birthDate', 'birthDate must not be in the future');
  }
  const w = body.weightKg;
  if (!absent(w) && (typeof w !== 'number' || !Number.isFinite(w) || w <= 0)) {
    return fail('weightKg', 'weightKg must be a positive number');
  }
  return {
    ok: true,
    value: {
      ownerId: ownerId.value,
      name: name.value,
      species: body.species as Species,
      breed: breed.value,
      birthDate: birth.value,
      weightKg: absent(w) ? undefined : (w as number),
    },
  };
}

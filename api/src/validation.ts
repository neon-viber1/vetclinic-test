import { APPOINTMENT_STATUSES, SPECIES, VETS, type AppointmentStatus, type Species } from './store.js';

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

export interface OwnerInput { name: string; phone?: string; email?: string; country: string }
export const DEFAULT_COUNTRY = 'NL';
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
  let country = DEFAULT_COUNTRY;
  if (!absent(body.country)) {
    const c = typeof body.country === 'string' ? body.country.trim().toUpperCase() : '';
    if (!/^[A-Z]{2}$/.test(c)) return fail('country', 'country must be a 2-letter ISO country code');
    country = c;
  }
  return { ok: true, value: { name: name.value, phone: phone.value, email: email.value, country } };
}

function optWeight(b: Record<string, unknown>): Result<number | undefined> {
  const w = b.weightKg;
  if (absent(w)) return { ok: true, value: undefined };
  if (typeof w !== 'number' || !Number.isFinite(w) || w <= 0) {
    return fail('weightKg', 'weightKg must be a positive number');
  }
  return { ok: true, value: w };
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
  const w = optWeight(body);
  if (!w.ok) return w;
  return {
    ok: true,
    value: {
      ownerId: ownerId.value,
      name: name.value,
      species: body.species as Species,
      breed: breed.value,
      birthDate: birth.value,
      weightKg: w.value,
    },
  };
}

export interface AppointmentInput {
  patientId: string;
  vetId: string;
  start: string;
  durationMinutes: number;
  reason: string;
}

const ISO_WITH_OFFSET = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

/** Parses an ISO 8601 date-time that carries an explicit Z or offset; returns epoch ms or null. */
export function parseIsoInstant(v: unknown): number | null {
  if (typeof v !== 'string' || !ISO_WITH_OFFSET.test(v.trim())) return null;
  const t = new Date(v.trim()).getTime();
  return Number.isNaN(t) ? null : t;
}

export function validateAppointment(body: unknown): Result<AppointmentInput> {
  if (!isObject(body)) return fail('body', 'body must be a JSON object');
  const patientId = reqString(body, 'patientId');
  if (!patientId.ok) return patientId;
  const vetId = reqString(body, 'vetId');
  if (!vetId.ok) return vetId;
  const t = parseIsoInstant(body.start);
  if (t === null) {
    return fail('start', 'start must be an ISO 8601 date-time with a Z or UTC offset');
  }
  const d = body.durationMinutes;
  if (typeof d !== 'number' || !Number.isInteger(d) || d <= 0 || d > 480) {
    return fail('durationMinutes', 'durationMinutes must be a positive integer (at most 480)');
  }
  const reason = reqString(body, 'reason');
  if (!reason.ok) return reason;
  return {
    ok: true,
    value: {
      patientId: patientId.value,
      vetId: vetId.value,
      start: new Date(t).toISOString(),
      durationMinutes: d,
      reason: reason.value,
    },
  };
}

export function validateStatus(body: unknown): Result<AppointmentStatus> {
  if (!isObject(body)) return fail('body', 'body must be a JSON object');
  const s = body.status;
  if (typeof s !== 'string' || !(APPOINTMENT_STATUSES as readonly string[]).includes(s)) {
    return fail('status', `status must be one of ${APPOINTMENT_STATUSES.join(', ')}`);
  }
  return { ok: true, value: s as AppointmentStatus };
}

const DEFAULT_REMINDER_HOURS = 48;
const MAX_REMINDER_HOURS = 168;

/** Validates the `withinHours` query value: absent or empty means 48; otherwise an integer 1-168. */
export function validateWithinHours(raw: unknown): Result<number> {
  if (raw === undefined || raw === '') return { ok: true, value: DEFAULT_REMINDER_HOURS };
  const msg = `withinHours must be an integer between 1 and ${MAX_REMINDER_HOURS}`;
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) return fail('withinHours', msg);
  const n = Number(raw);
  if (n < 1 || n > MAX_REMINDER_HOURS) return fail('withinHours', msg);
  return { ok: true, value: n };
}

export const NOTE_FIELDS = ['subjective', 'objective', 'assessment', 'plan'] as const;
export const NOTE_MAX_LENGTH = 4000;
export interface NoteInput { subjective: string; objective: string; assessment: string; plan: string; weightKg?: number }

export function validateNote(body: unknown): Result<NoteInput> {
  if (!isObject(body)) return fail('body', 'body must be a JSON object');
  const out = {} as NoteInput;
  for (const f of NOTE_FIELDS) {
    const r = reqString(body, f);
    if (!r.ok) return r;
    if (r.value.length > NOTE_MAX_LENGTH) {
      return fail(f, `${f} must be at most ${NOTE_MAX_LENGTH} characters`);
    }
    out[f] = r.value;
  }
  const w = optWeight(body);
  if (!w.ok) return w;
  if (w.value !== undefined) out.weightKg = w.value;
  return { ok: true, value: out };
}

export interface VaccinationInput {
  vaccine: string;
  givenDate: string;
  nextDueDate?: string;
  vetId?: string;
  notes?: string;
}

function isRealDate(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

export function validateVaccination(body: unknown, today: string): Result<VaccinationInput> {
  if (!isObject(body)) return fail('body', 'body must be a JSON object');
  const vaccine = reqString(body, 'vaccine');
  if (!vaccine.ok) return vaccine;
  if (vaccine.value.length > 100) return fail('vaccine', 'vaccine must be at most 100 characters');
  const given = body.givenDate;
  if (typeof given !== 'string' || !isRealDate(given)) {
    return fail('givenDate', 'givenDate must be a valid date (YYYY-MM-DD)');
  }
  if (given > today) return fail('givenDate', 'givenDate must not be in the future');
  let nextDueDate: string | undefined;
  const next = body.nextDueDate;
  if (!absent(next) && next !== '') {
    if (typeof next !== 'string' || !isRealDate(next)) {
      return fail('nextDueDate', 'nextDueDate must be a valid date (YYYY-MM-DD)');
    }
    if (next < given) return fail('nextDueDate', 'nextDueDate must not be before givenDate');
    nextDueDate = next;
  }
  let vetId: string | undefined;
  if (!absent(body.vetId) && body.vetId !== '') {
    if (typeof body.vetId !== 'string' || !VETS.some((v) => v.id === body.vetId)) {
      return fail('vetId', `vetId must be one of ${VETS.map((v) => v.id).join(', ')}`);
    }
    vetId = body.vetId;
  }
  const notes = optString(body, 'notes');
  if (!notes.ok) return notes;
  if (notes.value !== undefined && notes.value.length > 1000) {
    return fail('notes', 'notes must be at most 1000 characters');
  }
  return {
    ok: true,
    value: { vaccine: vaccine.value, givenDate: given, nextDueDate, vetId, notes: notes.value || undefined },
  };
}

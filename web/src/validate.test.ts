import { emptyValues, validateRegistration, type RegistrationValues } from './validate';

const ok: RegistrationValues = { ...emptyValues, ownerName: 'Ann', patientName: 'Rex', species: 'dog' };
const now = new Date('2026-06-15T12:00:00Z');

describe('validateRegistration', () => {
  it('accepts required fields only', () => expect(validateRegistration(ok, now)).toEqual({}));
  it('requires names and species', () => {
    expect(validateRegistration(emptyValues, now)).toEqual({
      ownerName: 'name is required', patientName: 'name is required',
      species: 'species must be one of dog, cat, rabbit, bird, other',
    });
  });
  it('rejects whitespace-only names', () => {
    expect(validateRegistration({ ...ok, ownerName: '  ' }, now).ownerName).toBeTruthy();
  });
  it('validates country as an optional 2-letter code', () => {
    expect(validateRegistration({ ...ok, country: '' }, now).country).toBeUndefined();
    expect(validateRegistration({ ...ok, country: 'us' }, now).country).toBeUndefined();
    for (const c of ['USA', '1A', 'U']) {
      expect(validateRegistration({ ...ok, country: c }, now).country).toBe('country must be a 2-letter ISO country code');
    }
  });
  it('validates email only when present', () => {
    expect(validateRegistration({ ...ok, email: 'x' }, now).email).toBe('email must be a valid email address');
    expect(validateRegistration({ ...ok, email: 'a@b.co' }, now).email).toBeUndefined();
  });
  it('rejects unknown species', () => {
    expect(validateRegistration({ ...ok, species: 'lizard' }, now).species).toBeTruthy();
  });
  it('validates birth date', () => {
    expect(validateRegistration({ ...ok, birthDate: '2026-02-30' }, now).birthDate).toMatch(/valid date/);
    expect(validateRegistration({ ...ok, birthDate: '2026-06-16' }, now).birthDate).toBe('birthDate must not be in the future');
    expect(validateRegistration({ ...ok, birthDate: '2026-06-15' }, now).birthDate).toBeUndefined();
  });
  it('validates weight', () => {
    for (const w of ['0', '-1', 'abc']) expect(validateRegistration({ ...ok, weightKg: w }, now).weightKg).toBeTruthy();
    expect(validateRegistration({ ...ok, weightKg: '4.5' }, now).weightKg).toBeUndefined();
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from './app.js';
import { resetStore, store } from './store.js';

const app = buildApp();
const base = '/api/patients/p1/vaccinations';
const post = (payload: unknown, pid = 'p1') =>
  app.inject({ method: 'POST', url: `/api/patients/${pid}/vaccinations`, payload: payload as object });
const list = (pid = 'p1') => app.inject({ method: 'GET', url: `/api/patients/${pid}/vaccinations` });

beforeEach(() => {
  resetStore();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2030-06-15T10:00:00Z'));
  store.owners.push({ id: 'o1', name: 'Owner' });
  store.patients.push({ id: 'p1', ownerId: 'o1', name: 'Rex', species: 'dog' });
  store.patients.push({ id: 'p2', ownerId: 'o1', name: 'Tom', species: 'cat' });
});
afterEach(() => vi.useRealTimers());

describe('vaccinations API', () => {
  it('creates a record (201) and lists it with an overdue flag', async () => {
    const res = await post({ vaccine: '  Rabies ', givenDate: '2030-01-01', nextDueDate: '2031-01-01', vetId: 'vet-1', notes: 'ok' });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ patientId: 'p1', vaccine: 'Rabies', givenDate: '2030-01-01', nextDueDate: '2031-01-01', vetId: 'vet-1', notes: 'ok', overdue: false });
    const l = await list();
    expect(l.statusCode).toBe(200);
    expect(l.json()).toHaveLength(1);
  });

  it.each([
    [{ givenDate: '2030-01-01' }, 'vaccine'],
    [{ vaccine: '  ', givenDate: '2030-01-01' }, 'vaccine'],
    [{ vaccine: 'x'.repeat(101), givenDate: '2030-01-01' }, 'vaccine'],
    [{ vaccine: 'R' }, 'givenDate'],
    [{ vaccine: 'R', givenDate: '2030-02-31' }, 'givenDate'],
    [{ vaccine: 'R', givenDate: '01/01/2030' }, 'givenDate'],
    [{ vaccine: 'R', givenDate: '2030-06-16' }, 'givenDate'],
    [{ vaccine: 'R', givenDate: '2030-01-01', nextDueDate: '2029-12-31' }, 'nextDueDate'],
    [{ vaccine: 'R', givenDate: '2030-01-01', nextDueDate: 'soon' }, 'nextDueDate'],
    [{ vaccine: 'R', givenDate: '2030-01-01', vetId: 'vet-9' }, 'vetId'],
    [{ vaccine: 'R', givenDate: '2030-01-01', notes: 'n'.repeat(1001) }, 'notes'],
  ])('rejects %j with 400 on %s', async (payload, field) => {
    const res = await post(payload);
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: 'validation_error', field });
    expect(store.vaccinations).toHaveLength(0);
  });

  it('accepts a given date of today and a next due date equal to it', async () => {
    expect((await post({ vaccine: 'R', givenDate: '2030-06-15', nextDueDate: '2030-06-15' })).statusCode).toBe(201);
  });

  it('uses the clinic date, not UTC, for "today"', async () => {
    vi.setSystemTime(new Date('2030-06-15T23:30:00Z')); // already 16 June in Amsterdam
    expect((await post({ vaccine: 'R', givenDate: '2030-06-16' })).statusCode).toBe(201);
  });

  it('returns 404 for unknown patient and unknown record', async () => {
    expect((await post({ vaccine: 'R', givenDate: '2030-01-01' }, 'nope')).statusCode).toBe(404);
    expect((await list('nope')).statusCode).toBe(404);
    expect((await app.inject({ method: 'DELETE', url: '/api/patients/nope/vaccinations/x' })).statusCode).toBe(404);
    expect((await app.inject({ method: 'DELETE', url: `${base}/x` })).statusCode).toBe(404);
  });

  it('sorts by next due ascending, none last, then given date descending', async () => {
    await post({ vaccine: 'None', givenDate: '2030-01-01' });
    await post({ vaccine: 'Late', givenDate: '2030-01-01', nextDueDate: '2031-01-01' });
    await post({ vaccine: 'EarlyOld', givenDate: '2029-01-01', nextDueDate: '2030-01-01' });
    await post({ vaccine: 'EarlyNew', givenDate: '2029-06-01', nextDueDate: '2030-01-01' });
    expect((await list()).json().map((v: { vaccine: string }) => v.vaccine)).toEqual(['EarlyNew', 'EarlyOld', 'Late', 'None']);
  });

  it('flags overdue: yesterday yes, today/tomorrow/no-date no', async () => {
    await post({ vaccine: 'Y', givenDate: '2029-01-01', nextDueDate: '2030-06-14' });
    await post({ vaccine: 'T', givenDate: '2029-01-01', nextDueDate: '2030-06-15' });
    await post({ vaccine: 'M', givenDate: '2029-01-01', nextDueDate: '2030-06-16' });
    await post({ vaccine: 'N', givenDate: '2029-01-01' });
    const m = Object.fromEntries((await list()).json().map((v: { vaccine: string; overdue: boolean }) => [v.vaccine, v.overdue]));
    expect(m).toEqual({ Y: true, T: false, M: false, N: false });
  });

  it('is not overdue when a newer record of the same vaccine (any case) exists; other patients do not count', async () => {
    await post({ vaccine: 'Rabies', givenDate: '2029-01-01', nextDueDate: '2030-01-01' });
    await post({ vaccine: 'Distemper', givenDate: '2029-01-01', nextDueDate: '2030-01-01' });
    await post({ vaccine: 'RABIES', givenDate: '2030-02-01', nextDueDate: '2031-02-01' }, 'p1');
    await post({ vaccine: 'Distemper', givenDate: '2030-02-01' }, 'p2');
    const m = (await list()).json().map((v: { vaccine: string; givenDate: string; overdue: boolean }) => `${v.vaccine}@${v.givenDate}:${v.overdue}`);
    expect(m).toContain('Rabies@2029-01-01:false');
    expect(m).toContain('Distemper@2029-01-01:true');
    expect(await (await list('p2')).json()).toHaveLength(1);
  });

  it('deletes a record (204) and removes patient vaccinations on patient delete', async () => {
    const id = (await post({ vaccine: 'R', givenDate: '2030-01-01' })).json().id;
    await post({ vaccine: 'R', givenDate: '2030-01-01' }, 'p2');
    expect((await app.inject({ method: 'DELETE', url: `${base}/${id}` })).statusCode).toBe(204);
    expect((await list()).json()).toEqual([]);
    await post({ vaccine: 'R', givenDate: '2030-01-01' });
    expect((await app.inject({ method: 'DELETE', url: '/api/patients/p1' })).statusCode).toBe(204);
    expect(store.vaccinations.map((v) => v.patientId)).toEqual(['p2']);
  });
});

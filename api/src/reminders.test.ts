import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from './app.js';
import { resetStore, store, type Appointment } from './store.js';

const app = buildApp();
const NOW = Date.parse('2030-01-07T08:00:00Z');
const H = 3_600_000;
const iso = (ms: number) => new Date(ms).toISOString();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  resetStore();
  store.owners.push({ id: 'o1', name: 'Owner', phone: '555-0101', email: 'o@example.com' }, { id: 'o2', name: 'Bare' });
  store.patients.push(
    { id: 'p1', ownerId: 'o1', name: 'Rex', species: 'dog' },
    { id: 'p2', ownerId: 'o2', name: 'Tom', species: 'cat' },
  );
});
afterEach(() => vi.useRealTimers());

const add = (id: string, startMs: number, o: Partial<Appointment> = {}) =>
  store.appointments.push({
    id, patientId: 'p1', vetId: 'vet-1', start: iso(startMs), durationMinutes: 30, reason: 'x', status: 'scheduled', ...o,
  });
const get = (qs = '') => app.inject({ method: 'GET', url: `/api/reminders${qs}` });
const ids = async (qs = '') => (await get(qs)).json().map((r: { appointmentId: string }) => r.appointmentId);

describe('GET /api/reminders', () => {
  it('returns an empty list', async () => {
    const res = await get();
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual([]);
  });

  it('defaults to 48 hours with inclusive bound; empty value uses default', async () => {
    add('a', NOW + 48 * H - 60_000);
    add('b', NOW + 48 * H);
    add('c', NOW + 48 * H + 60_000);
    expect(await ids()).toEqual(['a', 'b']);
    expect(await ids('?withinHours=')).toEqual(['a', 'b']);
  });

  it('honours withinHours=1 and 168', async () => {
    add('a', NOW + H);
    add('b', NOW + H + 60_000);
    add('c', NOW + 168 * H);
    add('d', NOW + 168 * H + 1);
    expect(await ids('?withinHours=1')).toEqual(['a']);
    expect(await ids('?withinHours=168')).toEqual(['a', 'b', 'c']);
  });

  it('includes an appointment starting now, excludes past ones', async () => {
    add('now', NOW);
    add('past', NOW - 60_000);
    expect(await ids()).toEqual(['now']);
  });

  it('only lists scheduled appointments', async () => {
    add('s', NOW + H);
    add('c', NOW + H, { status: 'completed' });
    add('x', NOW + H, { status: 'cancelled' });
    expect(await ids()).toEqual(['s']);
  });

  it('sorts soonest first, ties by id, across vets', async () => {
    add('z', NOW + 2 * H, { vetId: 'vet-2' });
    add('b', NOW + 3 * H);
    add('a', NOW + 3 * H, { vetId: 'vet-3' });
    add('m', NOW + H);
    expect(await ids()).toEqual(['m', 'z', 'a', 'b']);
  });

  it('returns the exact shape, with null phone/email when missing', async () => {
    add('a1', NOW + 25 * H);
    add('a2', NOW + 26 * H, { patientId: 'p2', vetId: 'vet-2' });
    expect((await get()).json()).toEqual([
      {
        appointmentId: 'a1',
        start: '2030-01-08T09:00:00.000Z',
        vetId: 'vet-1',
        calledAt: null,
        patient: { id: 'p1', name: 'Rex' },
        owner: { id: 'o1', name: 'Owner', phone: '555-0101', email: 'o@example.com' },
      },
      {
        appointmentId: 'a2',
        start: '2030-01-08T10:00:00.000Z',
        vetId: 'vet-2',
        calledAt: null,
        patient: { id: 'p2', name: 'Tom' },
        owner: { id: 'o2', name: 'Bare', phone: null, email: null },
      },
    ]);
  });

  it.each(['0', '-1', '169', '1.5', 'abc', '48h', '%20'])('rejects withinHours=%s', async (v) => {
    const res = await get(`?withinHours=${v}`);
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: 'validation_error', field: 'withinHours' });
  });

  it('rejects a repeated withinHours', async () => {
    const res = await get('?withinHours=1&withinHours=2');
    expect(res.statusCode).toBe(400);
    expect(res.json().field).toBe('withinHours');
  });

  it('drops appointments of a deleted patient', async () => {
    add('a', NOW + H);
    await app.inject({ method: 'DELETE', url: '/api/patients/p1' });
    expect(await ids()).toEqual([]);
  });

  it('follows cancel and revive via PATCH', async () => {
    add('a', NOW + H);
    await app.inject({ method: 'PATCH', url: '/api/appointments/a/status', payload: { status: 'cancelled' } });
    expect(await ids()).toEqual([]);
    await app.inject({ method: 'PATCH', url: '/api/appointments/a/status', payload: { status: 'scheduled' } });
    expect(await ids()).toEqual(['a']);
  });

  it('reflects an owner change on the patient', async () => {
    add('a', NOW + H);
    await app.inject({
      method: 'PUT',
      url: '/api/patients/p1',
      payload: { ownerId: 'o2', name: 'Rex', species: 'dog' },
    });
    expect((await get()).json()[0].owner.id).toBe('o2');
  });
});

describe('POST /api/reminders/:appointmentId/called', () => {
  const call = (id: string) => app.inject({ method: 'POST', url: `/api/reminders/${id}/called` });

  it('marks called, shows calledAt in the list and keeps the first timestamp on repeat', async () => {
    add('a', NOW + H);
    const first = await call('a');
    expect(first.statusCode).toBe(200);
    expect(first.json()).toEqual({ appointmentId: 'a', calledAt: iso(NOW) });
    vi.setSystemTime(NOW + H / 2);
    const second = await call('a');
    expect(second.statusCode).toBe(200);
    expect(second.json().calledAt).toBe(iso(NOW));
    const list = (await get()).json();
    expect(list.map((r: { appointmentId: string }) => r.appointmentId)).toEqual(['a']);
    expect(list[0].calledAt).toBe(iso(NOW));
  });

  it('returns 404 for an unknown appointment', async () => {
    const res = await call('nope');
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ error: 'not_found', field: 'appointmentId' });
  });

  it.each(['completed', 'cancelled'] as const)('returns 409 for a %s appointment', async (status) => {
    add('a', NOW + H, { status });
    const res = await call('a');
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toBe('conflict');
  });
});

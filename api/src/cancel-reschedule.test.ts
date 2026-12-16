import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { resetStore, store } from './store.js';

let nowMs = 0;
const app = buildApp({ clock: () => nowMs });
const START = '2030-01-07T09:00:00+01:00'; // Monday 09:00 CET
const startMs = new Date(START).getTime();
const H = 3_600_000;
const setNow = (hoursBefore: number, extraMs = 0) => { nowMs = startMs - hoursBefore * H + extraMs; };

beforeEach(() => {
  resetStore();
  store.owners.push({ id: 'o1', name: 'Owner' });
  store.patients.push({ id: 'p1', ownerId: 'o1', name: 'Rex', species: 'dog' });
});

async function create(start = START, vetId = 'vet-1') {
  const res = await app.inject({
    method: 'POST', url: '/api/appointments',
    payload: { patientId: 'p1', vetId, start, durationMinutes: 30, reason: 'checkup' },
  });
  expect(res.statusCode).toBe(201);
  return res.json().id as string;
}
const cancel = (id: string, payload: Record<string, unknown>) =>
  app.inject({ method: 'POST', url: `/api/appointments/${id}/cancel`, payload });
const resched = (id: string, payload: Record<string, unknown>) =>
  app.inject({ method: 'POST', url: `/api/appointments/${id}/reschedule`, payload });

describe('POST /api/appointments/:id/cancel', () => {
  it('ignores a client-supplied now and uses the server clock', async () => {
    const id = await create();
    setNow(1);
    const res = await cancel(id, { role: 'client', now: new Date(startMs - 72 * H).toISOString() });
    expect(res.statusCode).toBe(422);
    const staff = await cancel(id, { role: 'staff', now: new Date(startMs - 72 * H).toISOString() });
    expect(staff.statusCode).toBe(200);
    expect(staff.json()).toMatchObject({ lateCancellationFee: true, cancelledAt: new Date(nowMs).toISOString() });
  });
  it('blocks a client 1h59m before the start', async () => {
    const id = await create();
    setNow(2, 60_000);
    const res = await cancel(id, { role: 'client' });
    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({ error: 'cancellation_too_late', field: 'start' });
    expect(store.appointments[0].status).toBe('scheduled');
  });
  it('allows a client exactly 2h before the start, fee recorded, no reason needed', async () => {
    const id = await create();
    setNow(2);
    const res = await cancel(id, { role: 'client' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ id, status: 'cancelled', lateCancellationFee: true });
  });
  it('allows staff at any time, even after the start', async () => {
    const id = await create();
    setNow(-1);
    const res = await cancel(id, { role: 'staff' });
    expect(res.statusCode).toBe(200);
    expect(res.json().lateCancellationFee).toBe(true);
  });
  it('records fee without reason at 23h59m', async () => {
    const id = await create();
    setNow(24, 60_000);
    const res = await cancel(id, {});
    expect(res.statusCode).toBe(200);
    expect(res.json().lateCancellationFee).toBe(true);
    expect(res.json().cancelReason).toBeUndefined();
  });
  it('requires a non-blank reason at exactly 24h and records no fee', async () => {
    const id = await create();
    setNow(24);
    for (const reason of [undefined, '', '   ']) {
      const res = await cancel(id, { reason });
      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({ error: 'validation_error', field: 'reason' });
    }
    const ok = await cancel(id, { reason: '  owner travelling ' });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({ status: 'cancelled', cancelReason: 'owner travelling' });
    expect(ok.json().lateCancellationFee).toBeUndefined();
  });
  it('rejects unknown ids, bad input and non-scheduled appointments', async () => {
    expect((await cancel('nope', {})).statusCode).toBe(404);
    const id = await create();
    expect((await cancel(id, { role: 'admin' })).json().field).toBe('role');
    setNow(1);
    expect((await cancel(id, {})).statusCode).toBe(200);
    expect((await cancel(id, {})).statusCode).toBe(409);
  });
});

describe('POST /api/appointments/:id/reschedule', () => {
  it('moves the appointment and keeps its id', async () => {
    const id = await create();
    const res = await resched(id, { start: '2030-01-08T10:00:00+01:00', vetId: 'vet-2' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ id, vetId: 'vet-2', start: '2030-01-08T09:00:00.000Z', status: 'scheduled' });
    expect(store.appointments).toHaveLength(1);
  });
  it('may keep its own slot (excludes itself from the overlap check)', async () => {
    const id = await create();
    expect((await resched(id, { start: START })).statusCode).toBe(200);
  });
  it('rejects overlap with another appointment (409) and outside hours (422)', async () => {
    const id = await create();
    await create('2030-01-08T10:00:00+01:00');
    expect((await resched(id, { start: '2030-01-08T10:15:00+01:00' })).statusCode).toBe(409);
    expect((await resched(id, { start: '2030-01-08T18:00:00+01:00' })).statusCode).toBe(422);
    expect((await resched(id, { start: '2030-01-06T10:00:00+01:00' })).statusCode).toBe(422);
  });
  it('validates input, unknown ids and status', async () => {
    const id = await create();
    expect((await resched(id, {})).statusCode).toBe(400);
    expect((await resched('nope', { start: START })).statusCode).toBe(404);
    expect((await resched(id, { start: START, vetId: 'vet-9' })).statusCode).toBe(404);
    setNow(1);
    await cancel(id, {});
    expect((await resched(id, { start: START })).statusCode).toBe(409);
  });
});

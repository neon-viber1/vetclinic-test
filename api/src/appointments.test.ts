import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { resetStore, store } from './store.js';

const app = buildApp();
// 2030-01-07 is a Monday, 2030-01-06 a Sunday (CET, UTC+1); 2030-07-08 is a Monday (CEST, UTC+2).
const MON = '2030-01-07';

beforeEach(() => {
  resetStore();
  store.owners.push({ id: 'o1', name: 'Owner' });
  store.patients.push({ id: 'p1', ownerId: 'o1', name: 'Rex', species: 'dog' });
});

const body = (o: Record<string, unknown> = {}) => ({
  patientId: 'p1',
  vetId: 'vet-1',
  start: `${MON}T09:00:00+01:00`,
  durationMinutes: 30,
  reason: 'checkup',
  ...o,
});
const post = (o: Record<string, unknown> = {}) =>
  app.inject({ method: 'POST', url: '/api/appointments', payload: body(o) });
const list = (qs = '') => app.inject({ method: 'GET', url: `/api/appointments${qs}` });
const patch = (id: string, payload: unknown) =>
  app.inject({ method: 'PATCH', url: `/api/appointments/${id}/status`, payload: payload as object });

describe('vets', () => {
  it('lists the three seeded vets from an empty store', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/vets' });
    expect(res.statusCode).toBe(200);
    expect(res.json().map((v: { id: string }) => v.id)).toEqual(['vet-1', 'vet-2', 'vet-3']);
  });
});

describe('POST /api/appointments', () => {
  it('creates a scheduled appointment with the full shape', async () => {
    const res = await post({ status: 'completed', id: 'mine' });
    expect(res.statusCode).toBe(201);
    const a = res.json();
    expect(Object.keys(a).sort()).toEqual(
      ['durationMinutes', 'id', 'patientId', 'reason', 'start', 'status', 'vetId'],
    );
    expect(a).toMatchObject({
      patientId: 'p1',
      vetId: 'vet-1',
      start: '2030-01-07T08:00:00.000Z',
      durationMinutes: 30,
      reason: 'checkup',
      status: 'scheduled',
    });
    expect(a.id).not.toBe('mine');
  });

  it.each([
    ['patientId', { patientId: undefined }],
    ['patientId', { patientId: '  ' }],
    ['vetId', { vetId: undefined }],
    ['vetId', { vetId: '' }],
    ['reason', { reason: undefined }],
    ['reason', { reason: '   ' }],
    ['start', { start: undefined }],
    ['start', { start: '2030-01-07T09:00:00' }],
    ['start', { start: '2030-01-07' }],
    ['start', { start: '2030-13-45T09:00:00Z' }],
    ['start', { start: 'garbage' }],
    ['durationMinutes', { durationMinutes: 0 }],
    ['durationMinutes', { durationMinutes: -5 }],
    ['durationMinutes', { durationMinutes: 1.5 }],
    ['durationMinutes', { durationMinutes: '30' }],
    ['durationMinutes', { durationMinutes: undefined }],
  ])('returns 400 for invalid %s', async (field, o) => {
    const res = await post(o);
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: 'validation_error', field });
  });

  it('returns 404 for unknown patient and vet', async () => {
    const p = await post({ patientId: 'nope' });
    expect(p.statusCode).toBe(404);
    expect(p.json().field).toBe('patientId');
    const v = await post({ vetId: 'vet-9' });
    expect(v.statusCode).toBe(404);
    expect(v.json().field).toBe('vetId');
  });

  describe('overlap detection', () => {
    // existing: 09:00-10:00 CET
    beforeEach(async () => {
      await post({ durationMinutes: 60 });
    });
    it.each([
      ['exact', '09:00:00', 60],
      ['contained', '09:15:00', 15],
      ['enclosing', '08:30:00', 120],
      ['start overlap', '08:30:00', 45],
      ['end overlap', '09:45:00', 30],
    ])('rejects %s with 409', async (_n, time, dur) => {
      const res = await post({ start: `${MON}T${time}+01:00`, durationMinutes: dur });
      expect(res.statusCode).toBe(409);
      expect(res.json()).toMatchObject({ error: 'conflict', field: 'start' });
    });
    it('allows back-to-back after', async () => {
      expect((await post({ start: `${MON}T10:00:00+01:00` })).statusCode).toBe(201);
    });
    it('allows back-to-back before', async () => {
      expect((await post({ start: `${MON}T08:30:00+01:00` })).statusCode).toBe(201);
    });
    it('allows another vet at the same time', async () => {
      expect((await post({ vetId: 'vet-2', durationMinutes: 60 })).statusCode).toBe(201);
    });
    it('ignores cancelled appointments', async () => {
      const id = store.appointments[0].id;
      await patch(id, { status: 'cancelled' });
      expect((await post({ durationMinutes: 60 })).statusCode).toBe(201);
    });
    it('still blocks on completed appointments', async () => {
      await patch(store.appointments[0].id, { status: 'completed' });
      expect((await post({ durationMinutes: 60 })).statusCode).toBe(409);
    });
    it('compares instants across offsets', async () => {
      expect((await post({ start: `${MON}T08:30:00Z`, durationMinutes: 15 })).statusCode).toBe(409);
    });
  });

  describe('clinic hours (Europe/Amsterdam)', () => {
    it.each([
      ['2030-01-07T08:00:00+01:00', 201],
      ['2030-01-07T07:59:00+01:00', 422],
      ['2030-01-07T17:59:00+01:00', 201],
      ['2030-01-07T18:00:00+01:00', 422],
      ['2030-01-07T07:00:00Z', 201], // 08:00 CET
      ['2030-01-06T10:00:00+01:00', 422], // Sunday
      ['2030-01-12T10:00:00+01:00', 201], // Saturday
      ['2030-07-08T08:00:00+02:00', 201],
      ['2030-07-08T06:00:00Z', 201], // 08:00 CEST
      ['2030-07-08T05:59:00Z', 422], // 07:59 CEST
      ['2030-07-08T15:59:00Z', 201], // 17:59 CEST
      ['2030-07-08T16:00:00Z', 422], // 18:00 CEST
      ['2030-01-06T23:30:00Z', 422], // Monday 00:30 local: before opening
      ['2030-01-12T23:30:00Z', 422], // Sunday 00:30 local
    ])('start %s -> %i', async (start, code) => {
      const res = await post({ start });
      expect(res.statusCode).toBe(code);
      if (code === 422) expect(res.json()).toMatchObject({ error: 'outside_clinic_hours', field: 'start' });
    });
    it('allows the end to pass 18:00', async () => {
      expect((await post({ start: `${MON}T17:30:00+01:00`, durationMinutes: 60 })).statusCode).toBe(201);
    });
  });
});

describe('GET /api/appointments', () => {
  beforeEach(async () => {
    await post({ start: `${MON}T11:00:00+01:00`, vetId: 'vet-2' });
    await post({ start: `${MON}T09:00:00+01:00` });
    await post({ start: `${MON}T10:00:00+01:00` });
    await patch(store.appointments[2].id, { status: 'cancelled' });
  });
  const starts = async (qs: string) => (await list(qs)).json().map((a: { start: string }) => a.start.slice(11, 16));

  it('sorts by start', async () => {
    expect(await starts('')).toEqual(['08:00', '09:00', '10:00']);
  });
  it('filters from/to inclusively (UTC display)', async () => {
    expect(await starts(`?from=${MON}T09:00:00Z`)).toEqual(['09:00', '10:00']);
    expect(await starts(`?to=${MON}T09:00:00Z`)).toEqual(['08:00', '09:00']);
    expect(await starts(`?from=${MON}T09:00:00Z&to=${MON}T09:00:00Z`)).toEqual(['09:00']);
  });
  it('filters by vetId and status, combined', async () => {
    expect(await starts('?vetId=vet-2')).toEqual(['10:00']);
    expect(await starts('?status=cancelled')).toEqual(['09:00']);
    expect(await starts('?vetId=vet-1&status=scheduled')).toEqual(['08:00']);
  });
  it('returns an empty list when nothing matches', async () => {
    expect((await list('?vetId=vet-3')).json()).toEqual([]);
  });
  it.each([
    ['from', '?from=yesterday'],
    ['to', '?to=2030-01-07'],
    ['status', '?status=done'],
  ])('returns 400 for invalid %s', async (field, qs) => {
    const res = await list(qs);
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: 'validation_error', field });
  });
});

describe('PATCH /api/appointments/:id/status', () => {
  it('changes the status', async () => {
    const id = (await post()).json().id;
    const res = await patch(id, { status: 'completed' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ id, status: 'completed' });
  });
  it('rejects completed -> scheduled with 409', async () => {
    const id = (await post()).json().id;
    await patch(id, { status: 'completed' });
    const res = await patch(id, { status: 'scheduled' });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: 'conflict', field: 'status' });
  });
  it('allows completed -> cancelled', async () => {
    const id = (await post()).json().id;
    await patch(id, { status: 'completed' });
    expect((await patch(id, { status: 'cancelled' })).statusCode).toBe(200);
  });
  it('returns 404 for unknown id and 400 for bad status', async () => {
    expect((await patch('nope', { status: 'completed' })).statusCode).toBe(404);
    const id = (await post()).json().id;
    for (const payload of [{ status: 'done' }, {}, { status: 3 }]) {
      const res = await patch(id, payload);
      expect(res.statusCode).toBe(400);
      expect(res.json().field).toBe('status');
    }
  });
  it('blocks reviving a cancelled appointment that now overlaps', async () => {
    const id = (await post()).json().id;
    await patch(id, { status: 'cancelled' });
    await post();
    expect((await patch(id, { status: 'scheduled' })).statusCode).toBe(409);
  });
  it('revives a cancelled appointment without overlap', async () => {
    const id = (await post()).json().id;
    await patch(id, { status: 'cancelled' });
    expect((await patch(id, { status: 'scheduled' })).json().status).toBe('scheduled');
  });
});

describe('GET from/to with offset', () => {
  it('accepts a URL-encoded offset bound', async () => {
    await post();
    const res = await list(`?from=${MON}T09:00:00%2B01:00&to=${MON}T09:00:00%2B01:00`);
    expect(res.json()).toHaveLength(1);
  });
});

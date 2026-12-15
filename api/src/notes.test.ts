import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { resetStore, store, type VisitNote } from './store.js';

const app = buildApp();
const MON = '2030-01-07';
const text = { subjective: 's', objective: 'o', assessment: 'a', plan: 'p' };
const FIELDS = ['subjective', 'objective', 'assessment', 'plan'] as const;

beforeEach(() => {
  resetStore();
  store.owners.push({ id: 'o1', name: 'Owner', country: 'NL' });
  store.patients.push({ id: 'p1', ownerId: 'o1', name: 'Rex', species: 'dog', createdAt: '2020-01-01T00:00:00.000Z' });
  store.patients.push({ id: 'p2', ownerId: 'o1', name: 'Tom', species: 'cat', createdAt: '2020-01-01T00:00:00.000Z' });
});

async function appt(o: Record<string, unknown> = {}): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/appointments',
    payload: { patientId: 'p1', vetId: 'vet-2', start: `${MON}T09:00:00+01:00`, durationMinutes: 30, reason: 'x', ...o },
  });
  return res.json().id;
}
const post = (id: string, payload: unknown = text) =>
  app.inject({ method: 'POST', url: `/api/appointments/${id}/note`, payload: payload as object });
const put = (id: string, payload: unknown = text) =>
  app.inject({ method: 'PUT', url: `/api/appointments/${id}/note`, payload: payload as object });
const notes = (pid: string) => app.inject({ method: 'GET', url: `/api/patients/${pid}/notes` });

describe('POST note', () => {
  it('creates a note with the exact key set, copying patient and vet from the appointment', async () => {
    const id = await appt();
    const res = await post(id, { ...text, id: 'x', patientId: 'p2', vetId: 'vet-3', createdAt: 'y', updatedAt: 'z' });
    expect(res.statusCode).toBe(201);
    const n = res.json();
    expect(Object.keys(n).sort()).toEqual(
      ['appointmentId', 'assessment', 'createdAt', 'id', 'objective', 'patientId', 'plan', 'subjective', 'vetId'].sort(),
    );
    expect(n).toMatchObject({ appointmentId: id, patientId: 'p1', vetId: 'vet-2', ...text });
    expect(n.id).not.toBe('x');
    expect(new Date(n.createdAt).toISOString()).toBe(n.createdAt);
  });

  for (const f of FIELDS) {
    it.each([undefined, '   ', 5])(`rejects %s for ${f}`, async (v) => {
      const id = await appt();
      const res = await post(id, { ...text, [f]: v });
      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({ error: 'validation_error', field: f });
    });
    it(`accepts 4000 and rejects 4001 chars for ${f}`, async () => {
      const id = await appt();
      const bad = await post(id, { ...text, [f]: 'a'.repeat(4001) });
      expect(bad.statusCode).toBe(400);
      expect(bad.json()).toMatchObject({ error: 'validation_error', field: f });
      expect(store.notes).toHaveLength(0);
      const ok = await post(id, { ...text, [f]: 'a'.repeat(4000) });
      expect(ok.statusCode).toBe(201);
    });
  }

  it('rejects a non-object body', async () => {
    const id = await appt();
    expect((await post(id, [])).statusCode).toBe(400);
  });

  it('returns 409 for a second note and keeps one note', async () => {
    const id = await appt();
    await post(id);
    const res = await post(id);
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toBe('conflict');
    expect(store.notes).toHaveLength(1);
  });

  it('returns 404 for an unknown appointment', async () => {
    expect((await post('nope')).statusCode).toBe(404);
  });

  it.each(['scheduled', 'cancelled'] as const)('marks a %s appointment completed', async (status) => {
    const id = await appt();
    await app.inject({ method: 'PATCH', url: `/api/appointments/${id}/status`, payload: { status } });
    await post(id);
    const list = await app.inject({ method: 'GET', url: '/api/appointments?status=completed' });
    expect(list.json().map((a: { id: string }) => a.id)).toEqual([id]);
  });
});

describe('PUT note', () => {
  it('edits the note and sets updatedAt', async () => {
    const id = await appt();
    const created = (await post(id)).json();
    const res = await put(id, { subjective: 'S2', objective: 'O2', assessment: 'A2', plan: 'P2' });
    expect(res.statusCode).toBe(200);
    const n = res.json();
    expect(n).toMatchObject({ id: created.id, createdAt: created.createdAt, subjective: 'S2', plan: 'P2' });
    expect(new Date(n.updatedAt).toISOString()).toBe(n.updatedAt);
    expect(store.notes[0].subjective).toBe('S2');
  });
  it('404 for unknown appointment and for appointment without note', async () => {
    expect((await put('nope')).statusCode).toBe(404);
    const id = await appt();
    const res = await put(id);
    expect(res.statusCode).toBe(404);
    expect(res.json().message).toBe('note not found');
  });
  it('400 for invalid input leaves the note unchanged', async () => {
    const id = await appt();
    await post(id);
    const res = await put(id, { ...text, plan: '' });
    expect(res.statusCode).toBe(400);
    expect(store.notes[0]).toMatchObject(text);
    expect(store.notes[0].updatedAt).toBeUndefined();
  });
});

describe('GET patient notes', () => {
  const mk = (id: string, patientId: string, createdAt: string): VisitNote => ({
    id, appointmentId: id, patientId, vetId: 'vet-1', createdAt, ...text,
  });
  it('returns newest first, ties by later insertion first', async () => {
    store.notes.push(
      mk('a', 'p1', '2030-01-01T00:00:00.000Z'),
      mk('b', 'p1', '2030-03-01T00:00:00.000Z'),
      mk('c', 'p1', '2030-03-01T00:00:00.000Z'),
      mk('d', 'p2', '2030-04-01T00:00:00.000Z'),
    );
    const res = await notes('p1');
    expect(res.statusCode).toBe(200);
    expect(res.json().map((n: VisitNote) => n.id)).toEqual(['c', 'b', 'a']);
    expect(store.notes.map((n) => n.id)).toEqual(['a', 'b', 'c', 'd']);
  });
  it('returns [] for a patient without notes and 404 for unknown patient', async () => {
    expect((await notes('p2')).json()).toEqual([]);
    expect((await notes('nope')).statusCode).toBe(404);
  });
});

describe('lifetime', () => {
  it('deleting a patient removes its notes; resetStore clears notes', async () => {
    const id = await appt();
    await post(id);
    store.notes.push({ id: 'k', appointmentId: 'other', patientId: 'p2', vetId: 'vet-1', createdAt: 'c', ...text });
    await app.inject({ method: 'DELETE', url: '/api/patients/p1' });
    expect(store.notes.map((n) => n.id)).toEqual(['k']);
    resetStore();
    expect(store.notes).toHaveLength(0);
  });
});

describe('note weightKg', () => {
  it('is optional, stored in kg and returned by the patient notes list', async () => {
    const a = await appt();
    const res = await post(a, { ...text, weightKg: 12.5 });
    expect(res.statusCode).toBe(201);
    expect(res.json().weightKg).toBe(12.5);
    expect((await notes('p1')).json()[0].weightKg).toBe(12.5);
    const b = await appt({ start: `${MON}T10:00:00+01:00` });
    expect((await post(b)).json()).not.toHaveProperty('weightKg');
  });
  it.each([0, -1, '3', [], true])('rejects %j on POST and PUT', async (weightKg) => {
    const a = await appt();
    const res = await post(a, { ...text, weightKg });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ field: 'weightKg', message: 'weightKg must be a positive number' });
    await post(a);
    const p = await put(a, { ...text, weightKg });
    expect(p.statusCode).toBe(400);
    expect(p.json().field).toBe('weightKg');
  });
  it('PUT updates and clears weightKg', async () => {
    const a = await appt();
    await post(a, { ...text, weightKg: 5 });
    expect((await put(a, { ...text, weightKg: 6 })).json().weightKg).toBe(6);
    // PUT without weightKg (as the note form of older clients sends) keeps the weight
    expect((await put(a)).json().weightKg).toBe(6);
    expect((await notes('p1')).json()[0].weightKg).toBe(6);
    // an explicit null clears it
    expect((await put(a, { ...text, weightKg: null })).json()).not.toHaveProperty('weightKg');
  });
});

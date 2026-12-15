import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { seedStore } from './seed.js';
import { resetStore, store } from './store.js';

const app = buildApp();
beforeEach(() => {
  resetStore();
  store.owners.push({ id: 'o1', name: 'Alice Smith' }, { id: 'o2', name: 'Bob Jones' });
  store.patients.push(
    { id: 'p1', ownerId: 'o1', name: 'Rex', species: 'dog', breed: 'Lab' },
    { id: 'p2', ownerId: 'o2', name: 'Whiskers', species: 'cat' },
  );
});
const body = (o: object = {}) => ({ ownerId: 'o1', name: 'Fido', species: 'dog', ...o });

describe('POST /api/patients', () => {
  it.each(['dog', 'cat', 'rabbit', 'bird', 'other'])('accepts species %s', async (species) => {
    const res = await app.inject({ method: 'POST', url: '/api/patients', payload: body({ species, breed: 'x', birthDate: '2020-01-31', weightKg: 3 }) });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ id: expect.any(String), ownerId: 'o1', name: 'Fido', species, breed: 'x', birthDate: '2020-01-31', weightKg: 3 });
  });
  it('rejects invalid input naming the field', async () => {
    const cases: [object, string][] = [
      [{ species: 'lizard' }, 'species'],
      [{ species: undefined }, 'species'],
      [{ name: '' }, 'name'],
      [{ ownerId: undefined }, 'ownerId'],
      [{ birthDate: '2020-02-31' }, 'birthDate'],
      [{ birthDate: '2999-01-01' }, 'birthDate'],
      [{ weightKg: -1 }, 'weightKg'],
      [{ weightKg: '3' }, 'weightKg'],
    ];
    for (const [extra, field] of cases) {
      const res = await app.inject({ method: 'POST', url: '/api/patients', payload: body(extra) });
      expect(res.statusCode).toBe(400);
      expect(res.json().field).toBe(field);
    }
  });
  it('404s for unknown owner', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/patients', payload: body({ ownerId: 'nope' }) });
    expect(res.statusCode).toBe(404);
    expect(res.json().field).toBe('ownerId');
  });
});

describe('GET /api/patients', () => {
  const list = async (q?: string) =>
    (await app.inject({ method: 'GET', url: '/api/patients', query: q === undefined ? {} : { q } })).json();
  it('lists all', async () => expect(await list()).toHaveLength(2));
  it('includes ownerName', async () => {
    const rows = await list();
    expect(rows.map((p: { ownerName: string }) => p.ownerName)).toEqual(['Alice Smith', 'Bob Jones']);
    expect(rows[0]).toMatchObject({ id: 'p1', ownerId: 'o1', name: 'Rex', species: 'dog' });
  });
  it('matches patient name case-insensitively', async () => {
    expect((await list('REX')).map((p: { id: string }) => p.id)).toEqual(['p1']);
    expect((await list('isker')).map((p: { id: string }) => p.id)).toEqual(['p2']);
  });
  it('matches owner name case-insensitively', async () => {
    expect((await list('bOB')).map((p: { id: string }) => p.id)).toEqual(['p2']);
  });
  it('returns [] when nothing matches and all for blank q', async () => {
    expect(await list('zzz')).toEqual([]);
    expect(await list('  ')).toHaveLength(2);
  });
});

describe('GET /api/patients/:id', () => {
  it('embeds owner', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/patients/p1' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ id: 'p1', owner: { id: 'o1', name: 'Alice Smith' } });
  });
  it('404s for unknown id', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/patients/zzz' })).statusCode).toBe(404);
  });
});

describe('PUT /api/patients/:id', () => {
  it('updates and persists', async () => {
    const res = await app.inject({ method: 'PUT', url: '/api/patients/p1', payload: body({ id: 'hack', name: 'Rexy', ownerId: 'o2', species: 'cat', weightKg: 5 }) });
    expect(res.statusCode).toBe(200);
    const got = (await app.inject({ method: 'GET', url: '/api/patients/p1' })).json();
    expect(got).toMatchObject({ id: 'p1', name: 'Rexy', species: 'cat', weightKg: 5, owner: { id: 'o2' } });
    expect(got.breed).toBeUndefined();
  });
  it('validates', async () => {
    const res = await app.inject({ method: 'PUT', url: '/api/patients/p1', payload: body({ species: 'lizard' }) });
    expect(res.statusCode).toBe(400);
    expect(res.json().field).toBe('species');
  });
  it('404s for unknown id or owner', async () => {
    expect((await app.inject({ method: 'PUT', url: '/api/patients/zzz', payload: body() })).statusCode).toBe(404);
    expect((await app.inject({ method: 'PUT', url: '/api/patients/p1', payload: body({ ownerId: 'x' }) })).statusCode).toBe(404);
  });
});

describe('DELETE /api/patients/:id', () => {
  it('removes patient and its appointments', async () => {
    store.appointments.push({
      id: 'a1',
      patientId: 'p1',
      vetId: 'vet-1',
      start: '2030-01-01T10:00:00Z',
      durationMinutes: 30,
      reason: 'x',
      status: 'scheduled',
    });
    const res = await app.inject({ method: 'DELETE', url: '/api/patients/p1' });
    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');
    expect((await app.inject({ method: 'GET', url: '/api/patients/p1' })).statusCode).toBe(404);
    expect(store.appointments).toEqual([]);
  });
  it('404s for unknown id', async () => {
    expect((await app.inject({ method: 'DELETE', url: '/api/patients/zzz' })).statusCode).toBe(404);
  });
});

describe('seedStore', () => {
  it('loads 5 owners and 8 valid, mixed-species patients', () => {
    seedStore();
    expect(store.owners).toHaveLength(5);
    expect(store.patients).toHaveLength(8);
    const ids = new Set(store.owners.map((o) => o.id));
    expect(store.patients.every((p) => ids.has(p.ownerId))).toBe(true);
    expect(new Set(store.patients.map((p) => p.species))).toEqual(new Set(['dog', 'cat', 'rabbit', 'bird', 'other']));
    seedStore();
    expect(store.patients).toHaveLength(8);
  });
  it('buildApp does not seed', () => {
    resetStore();
    buildApp();
    expect(store.patients).toHaveLength(0);
  });
});

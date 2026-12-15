import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { resetStore } from './store.js';

beforeEach(resetStore);
const post = (payload: unknown) => buildApp().inject({ method: 'POST', url: '/api/owners', payload: payload as object });

describe('POST /api/owners', () => {
  it('creates an owner', async () => {
    const res = await post({ name: 'Ann', phone: '555', email: 'ann@example.com', country: 'NL' });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({ id: expect.any(String), name: 'Ann', phone: '555', email: 'ann@example.com', country: 'NL' });
  });
  it('requires name', async () => {
    const res = await post({ email: 'ann@example.com', country: 'NL' });
    expect(res.statusCode).toBe(400);
    expect(res.json().field).toBe('name');
    expect((await post({ name: '   ' })).json().field).toBe('name');
  });
  it('rejects invalid email', async () => {
    for (const email of ['not-an-email', 'a@b', 'a b@c.com']) {
      const res = await post({ name: 'Ann', email });
      expect(res.statusCode).toBe(400);
      expect(res.json().field).toBe('email');
    }
  });
  it('rejects malformed json body', async () => {
    const res = await buildApp().inject({
      method: 'POST', url: '/api/owners', payload: '{bad', headers: { 'content-type': 'application/json' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().field).toBe('body');
  });
});

describe('owner country', () => {
  it('defaults to NL and normalizes to upper case', async () => {
    expect((await post({ name: 'A' })).json().country).toBe('NL');
    expect((await post({ name: 'A', country: null })).json().country).toBe('NL');
    expect((await post({ name: 'A', country: ' us ' })).json().country).toBe('US');
  });
  it.each(['USA', '1A', '', 5, 'U'])('rejects %j', async (country) => {
    const res = await post({ name: 'A', country });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: 'validation_error', field: 'country' });
  });
  it('is embedded in GET /api/patients/:id and patients get createdAt', async () => {
    const app = buildApp();
    const o = (await post({ name: 'A', country: 'US' })).json();
    const p = (await app.inject({ method: 'POST', url: '/api/patients', payload: { ownerId: o.id, name: 'P', species: 'dog', weightKg: 10 } })).json();
    expect(typeof p.createdAt).toBe('string');
    const got = (await app.inject({ method: 'GET', url: `/api/patients/${p.id}` })).json();
    expect(got.owner.country).toBe('US');
    expect(got.weightKg).toBe(10);
    expect(got.createdAt).toBe(p.createdAt);
  });
});

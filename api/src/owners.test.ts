import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { resetStore } from './store.js';

beforeEach(resetStore);
const post = (payload: unknown) => buildApp().inject({ method: 'POST', url: '/api/owners', payload: payload as object });

describe('POST /api/owners', () => {
  it('creates an owner', async () => {
    const res = await post({ name: 'Ann', phone: '555', email: 'ann@example.com' });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({ id: expect.any(String), name: 'Ann', phone: '555', email: 'ann@example.com' });
  });
  it('requires name', async () => {
    const res = await post({ email: 'ann@example.com' });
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

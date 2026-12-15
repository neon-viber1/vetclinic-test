import { expect, test } from '@playwright/test';

test('GET /api/health directly on the API returns ok', async ({ request }) => {
  const res = await request.get('http://localhost:3001/api/health');
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ status: 'ok' });
});

test('GET /api/health through the web proxy returns ok', async ({ request }) => {
  const res = await request.get('/api/health');
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ status: 'ok' });
});

import { buildApp } from './app.js';
import { seedStore } from './seed.js';

const port = Number(process.env.PORT ?? 3001);
seedStore();
// The Playwright suite pins the browser clock; with E2E_TEST_CLOCK=1 the API takes "now"
// from the x-test-now header instead of the server clock. Never set this outside tests.
const testClock = process.env.E2E_TEST_CLOCK === '1';
buildApp({
  clock: testClock
    ? (req) => {
        const t = Date.parse(String(req.headers['x-test-now'] ?? ''));
        return Number.isNaN(t) ? Date.now() : t;
      }
    : undefined,
})
  .listen({ port, host: '0.0.0.0' })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });

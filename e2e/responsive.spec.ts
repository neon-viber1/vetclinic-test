import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { cancelAllSeeded, evidence, seedAppointment as seed } from './helpers';

const SHOT = process.env.TEST_CASE_SCREENSHOT_DIR ?? process.env.CASE_SHOT_DIR ?? 'test-results/case-screenshots';
const NOW = new Date('2026-12-16T10:00:00+01:00'); // Wednesday, week of 14 Dec 2026
const VIEWPORTS = {
  laptop: { width: 1366, height: 768 },
  'tablet-landscape': { width: 1024, height: 768 },
  'tablet-portrait': { width: 768, height: 1024 },
} as const;
const TABLETS = ['tablet-landscape', 'tablet-portrait'] as const;
const ROUTES = ['/', '/patients', '/patients/patient-1', '/appointments'];

const seedAppointment = (request: APIRequestContext) =>
  seed(request, { patientId: 'patient-1', vetId: 'vet-1', start: '2026-12-15T15:00:00+01:00', reason: 'e2e-resp' });

test.afterEach(({ request }) => cancelAllSeeded(request));

async function ready(page: Page, route: string) {
  await page.clock.install({ time: NOW });
  await page.goto(route);
  if (route === '/patients') await expect(page.locator('tbody tr').nth(7)).toBeVisible(); // seed has 8; other specs may add more
  if (route === '/appointments') await expect(page.locator('[data-testid^="day-header-"]')).toHaveCount(6);
  await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();
}

const noPageScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

async function expectTouchTarget(page: Page, loc: ReturnType<Page['locator']>, what: string) {
  const count = await loc.count();
  expect(count, `${what} present`).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    const box = await loc.nth(i).boundingBox();
    expect(box, what).not.toBeNull();
    expect(box!.width, `${what} #${i} width`).toBeGreaterThanOrEqual(44);
    expect(box!.height, `${what} #${i} height`).toBeGreaterThanOrEqual(44);
  }
}

for (const [vpName, viewport] of Object.entries(VIEWPORTS)) {
  test.describe(`${vpName} ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport, hasTouch: vpName !== 'laptop' });

    for (const route of ROUTES) {
      test(`AC1: ${route} has no horizontal page scroll`, async ({ page, request }) => {
        if (route === '/appointments') await seedAppointment(request);
        await ready(page, route);
        expect(await noPageScroll(page)).toBe(true);
        if (route === '/patients' || route === '/appointments') {
          const name = route.slice(1);
          await evidence(page, `resp-${vpName}-${name}`);
        }
      });
    }
  });
}

for (const vpName of TABLETS) {
  test.describe(`touch targets ${vpName}`, () => {
    test.use({ viewport: VIEWPORTS[vpName], hasTouch: true });

    test('AC3: nav, search and patient links are at least 44x44', async ({ page }) => {
      await ready(page, '/patients');
      await expectTouchTarget(page, page.getByRole('navigation').getByRole('link'), 'nav link');
      await expectTouchTarget(page, page.getByLabel('Search patients or owners'), 'search');
      await expectTouchTarget(page, page.locator('tbody a'), 'patient link');
    });

    test('AC3: Retry is at least 44x44', async ({ page }) => {
      await page.route('**/api/patients*', (route) => route.fulfill({ status: 500, body: '{}' }));
      await page.goto('/patients');
      await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
      await expectTouchTarget(page, page.getByRole('button', { name: 'Retry' }), 'Retry');
    });

    test('AC3: calendar controls are at least 44x44', async ({ page }) => {
      await ready(page, '/appointments');
      for (const n of ['Previous week', 'Today', 'Next week']) {
        await expectTouchTarget(page, page.getByRole('button', { name: n }), n);
      }
      await expectTouchTarget(page, page.getByLabel('Vet'), 'Vet select');
      await page.screenshot({ path: `${SHOT}/a11y-02-touch-targets-${vpName}.png` });
    });
  });
}

test.describe('768x1024 calendar', () => {
  test.use({ viewport: VIEWPORTS['tablet-portrait'], hasTouch: true });

  test('AC2: six day headers and appointment block fit the viewport', async ({ page, request }) => {
    const appt = await seedAppointment(request);
    await ready(page, '/appointments');
    const headers = page.locator('[data-testid^="day-header-"]');
    await expect(headers).toHaveText(['Mon 14', 'Tue 15', 'Wed 16', 'Thu 17', 'Fri 18', 'Sat 19']);
    for (let i = 0; i < 6; i++) {
      await expect(headers.nth(i)).toBeVisible();
      const box = (await headers.nth(i).boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(60);
      expect(box.x + box.width).toBeLessThanOrEqual(768);
    }
    const block = page.getByTestId(`appt-${appt.id}`);
    await expect(block).toBeVisible();
    await expect(block).toContainText('e2e-resp');
    await block.evaluate((el) => el.scrollIntoView({ block: 'center' })); // other specs may add appointments that make earlier rows taller
    const b = (await block.boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(768);
    expect(b.y + b.height).toBeLessThanOrEqual(1024);
    expect(await noPageScroll(page)).toBe(true);
    await page.screenshot({ path: `${SHOT}/a11y-01-no-horizontal-scroll.png` });
  });
});

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { cancelAllSeeded, evidence, seedAppointment as seed } from './helpers';

const NOW = new Date('2026-12-16T10:00:00+01:00');
const SHOT = process.env.TEST_CASE_SCREENSHOT_DIR ?? process.env.CASE_SHOT_DIR ?? 'test-results/case-screenshots';
const TITLE = (p: string) => `${p} - Paws & Claws Clinic`;

test.afterEach(({ request }) => cancelAllSeeded(request));

async function focusStyle(page: Page) {
  return page.evaluate(() => {
    const s = getComputedStyle(document.activeElement!);
    return { style: s.outlineStyle, width: parseFloat(s.outlineWidth) };
  });
}

async function expectFocusRing(page: Page, loc: ReturnType<Page['locator']>, what: string) {
  await loc.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab'); // arrive by keyboard so :focus-visible applies
  await expect(loc).toBeFocused();
  const f = await focusStyle(page);
  expect(f.style, `${what} outline style`).not.toBe('none');
  expect(f.width, `${what} outline width`).toBeGreaterThanOrEqual(2);
}

const axe = (page: Page) => new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();

const VIEWPORTS = [
  { name: 'laptop', width: 1366, height: 768 },
  { name: 'tablet-portrait', width: 768, height: 1024 },
];

for (const vp of VIEWPORTS) {
  test.describe(`axe at ${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });
    test.beforeEach(async ({ page }) => { await page.clock.install({ time: NOW }); });

    test('AC4: home', async ({ page }) => {
      await page.goto('/');
      await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();
      expect((await axe(page)).violations).toEqual([]);
    });

    test('AC4: patients list, empty search and error states', async ({ page }) => {
      await page.goto('/patients');
      await expect(page.locator('tbody tr').nth(7)).toBeVisible(); // seed has 8; other specs may add more
      expect((await axe(page)).violations).toEqual([]);
      await page.getByLabel('Search patients or owners').fill('zzzz-nothing');
      await expect(page.getByText('No patients found')).toBeVisible();
      expect((await axe(page)).violations).toEqual([]);
    });

    test('AC4: patients error state', async ({ page }) => {
      await page.route('**/api/patients*', (route) => route.fulfill({ status: 500, body: '{}' }));
      await page.goto('/patients');
      await expect(page.getByRole('alert')).toBeVisible();
      expect((await axe(page)).violations).toEqual([]);
    });

    test('AC4: patient details', async ({ page }) => {
      await page.goto('/patients/patient-1');
      await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();
      expect((await axe(page)).violations).toEqual([]);
    });

    test('AC4: appointments with all three vets', async ({ page, request }) => {
      await seed(request, { patientId: 'patient-1', vetId: 'vet-1', start: '2026-12-18T12:00:00+01:00', reason: 'a11y-v1' });
      await seed(request, { patientId: 'patient-2', vetId: 'vet-2', start: '2026-12-18T13:00:00+01:00', reason: 'a11y-v2' });
      await seed(request, { patientId: 'patient-3', vetId: 'vet-3', start: '2026-12-18T15:00:00+01:00', reason: 'a11y-v3' });
      await page.goto('/appointments');
      await expect(page.getByText('a11y-v3')).toBeVisible();
      expect((await axe(page)).violations).toEqual([]);
      await page.screenshot({ path: `${SHOT}/a11y-03-axe-clean-${vp.name}.png` });
    });
  });
}

test('AC5: landmarks, headings and aria-current on every route', async ({ page }) => {
  for (const [route, h2, nav] of [['/', 'Home', null], ['/patients', 'Patients', 'Patients'], ['/patients/patient-1', 'Rex', null], ['/appointments', 'Appointments', 'Appointments']] as const) {
    await page.goto(route);
    await expect(page.getByRole('main')).toHaveCount(1);
    await expect(page.getByRole('banner')).toHaveCount(1);
    await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1, name: 'Paws & Claws Clinic' })).toBeVisible();
    // The home dashboard has several section headings; every other page has exactly one h2.
    if (route === '/') await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();
    else {
      await expect(page.getByRole('heading', { level: 2 })).toHaveCount(1);
      await expect(page.getByRole('heading', { level: 2 })).toContainText(h2);
    }
    await expect(page.getByRole('navigation', { name: 'Main' }).locator('[aria-current="page"]')).toHaveCount(nav ? 1 : 0);
    if (nav) await expect(page.getByRole('navigation', { name: 'Main' }).locator('[aria-current="page"]')).toHaveText(new RegExp(`^${nav}`));
  }
});

test('AC6: skip link is the first tab stop and moves focus into main', async ({ page }) => {
  await page.goto('/patients/patient-1'); // static page: no late-rendering content that could move the focus starting point
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.waitForLoadState('networkidle'); // late-rendering content must not move the focus starting point
  await page.bringToFront();
  // Headless Chromium may spend the first Tab(s) on moving focus from the browser frame into the document;
  // the first element that receives focus inside the page must be the skip link.
  const active = () => page.evaluate(() => (document.activeElement === document.body || document.activeElement === document.documentElement ? '' : document.activeElement?.outerHTML.slice(0, 80) ?? ''));
  await page.keyboard.press('Tab');
  // Focus may arrive a moment late; only press Tab again if the document still has nothing focused.
  await expect.poll(active, { timeout: 1500 }).not.toBe('').catch(() => undefined);
  if ((await active()) === '') await page.keyboard.press('Tab');
  expect(await active()).toContain('Skip to main content');
  const skip = page.getByRole('link', { name: 'Skip to main content' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#main$/);
  await expect(page.locator('main#main')).toBeFocused();
  await page.screenshot({ path: `${SHOT}/a11y-05-skip-link.png` });
});

test('AC7: patients flow works with keyboard only and shows focus rings', async ({ page }) => {
  await page.goto('/patients');
  await expect(page.locator('tbody tr').nth(7)).toBeVisible(); // seed has 8; other specs may add more
  await expectFocusRing(page, page.getByRole('navigation').getByRole('link', { name: 'Patients' }), 'nav link');
  const search = page.getByLabel('Search patients or owners');
  await page.keyboard.press('Tab');
  await expectFocusRing(page, search, 'search input');
  await page.keyboard.type('rex');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('region', { name: 'Patients table' })).toBeFocused(); // scrollable table container
  await page.keyboard.press('Tab');
  const link = page.getByRole('link', { name: 'Rex' });
  await expect(link).toBeFocused();
  const f = await focusStyle(page);
  expect(f.style).not.toBe('none');
  expect(f.width).toBeGreaterThanOrEqual(2);
  await page.screenshot({ path: `${SHOT}/a11y-05b-keyboard-focus.png` });
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/patients\/patient-1$/);
});

test('AC7: retry button shows a focus ring', async ({ page }) => {
  await page.route('**/api/patients*', (route) => route.fulfill({ status: 500, body: '{}' }));
  await page.goto('/patients');
  await expectFocusRing(page, page.getByRole('button', { name: 'Retry' }), 'Retry');
});

test('AC7: appointments flow works with keyboard only', async ({ page }) => {
  await page.clock.install({ time: NOW });
  await page.goto('/appointments');
  await expect(page.locator('[data-testid^="day-header-"]')).toHaveCount(6);
  await expectFocusRing(page, page.getByRole('button', { name: 'Previous week' }), 'Previous week');
  await page.keyboard.press('Tab');
  await expectFocusRing(page, page.getByRole('button', { name: 'Today' }), 'Today');
  await page.keyboard.press('Tab');
  const next = page.getByRole('button', { name: 'Next week' });
  await expect(next).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('week-label')).toHaveText('21 Dec - 26 Dec 2026');
  await page.keyboard.press('Tab');
  const vet = page.getByLabel('Vet');
  await expectFocusRing(page, vet, 'Vet select');
  await vet.selectOption('vet-2');
  await expect(vet).toHaveValue('vet-2');
});

test('AC8: title and focus follow client-side navigation', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(TITLE('Home'));
  const nav = page.getByRole('navigation', { name: 'Main' });
  await nav.getByRole('link', { name: 'Appointments' }).click();
  await expect(page).toHaveTitle(TITLE('Appointments'));
  await expect(page.getByRole('heading', { level: 2, name: 'Appointments' })).toBeFocused();
  await nav.getByRole('link', { name: 'Patients' }).click();
  await expect(page).toHaveTitle(TITLE('Patients'));
  await expect(page.getByRole('heading', { level: 2, name: 'Patients' })).toBeFocused();
  await page.goto('/patients/patient-1');
  await expect(page).toHaveTitle(TITLE('Patient details'));
  await page.screenshot({ path: `${SHOT}/a11y-04-landmarks-titles-focus.png` });
});

test('AC9: patients table and status semantics', async ({ page }) => {
  await page.goto('/patients');
  await expect(page.locator('tbody tr').nth(7)).toBeVisible(); // seed has 8; other specs may add more
  await expect(page.locator('table caption')).toHaveText('Patients');
  const ths = page.locator('th');
  await expect(ths).toHaveCount(5);
  for (let i = 0; i < 5; i++) await expect(ths.nth(i)).toHaveAttribute('scope', 'col');
  await page.getByLabel('Search patients or owners').fill('zzzz-nothing');
  await expect(page.getByRole('status').filter({ hasText: 'No patients found' })).toBeVisible();
  await page.route('**/api/patients*', (route) => route.fulfill({ status: 500, body: '{}' }));
  await page.getByLabel('Search patients or owners').fill('abc');
  await expect(page.getByRole('alert')).toBeVisible();
});

test('AC9/AC10: calendar roles, live week label and named appointment blocks', async ({ page, request }) => {
  const a1 = await seed(request, { patientId: 'patient-1', vetId: 'vet-1', start: '2026-12-15T16:00:00+01:00', reason: 'a11y-resp' });
  const a2 = await seed(request, { patientId: 'patient-2', vetId: 'vet-2', start: '2026-12-17T14:00:00+01:00', reason: 'e2e-a11y2' });
  await page.clock.install({ time: NOW });
  await page.goto('/appointments');
  const table = page.getByRole('table');
  await expect(table).toHaveCount(1);
  await expect(table.getByRole('columnheader')).toHaveText(['Time', 'Mon 14', 'Tue 15', 'Wed 16', 'Thu 17', 'Fri 18', 'Sat 19']);
  await expect(table.getByRole('rowheader')).toHaveCount(10);
  await expect(table.getByRole('rowheader').first()).toHaveText('08:00');
  await expect(table.getByRole('rowheader').last()).toHaveText('17:00');
  await expect(table.getByRole('cell')).toHaveCount(60);
  await expect(page.getByTestId('week-label')).toHaveAttribute('aria-live', 'polite');
  await expect(page.locator('[aria-current="date"]')).toHaveCount(1);
  const g1 = page.getByRole('button', { name: /Rex a11y-resp vet-1/i });
  await expect(g1).toHaveCount(1);
  await expect(g1).toHaveAttribute('title', /16:00 on Tue 15/);
  await expect(g1).toContainText('vet-1');
  await expect(page.getByTestId(`appt-${a2.id}`)).toContainText('vet-2');
  await expect(page.getByTestId(`appt-${a1.id}`)).toBeVisible();
  await evidence(page, 'a11y-appointments');
  await page.screenshot({ path: `${SHOT}/a11y-06-table-calendar-roles.png` });
});

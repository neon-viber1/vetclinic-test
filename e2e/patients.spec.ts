import { expect, test, type Page } from '@playwright/test';
import { evidence } from './helpers';

const API = '**/api/patients*';
const search = (page: Page) => page.getByPlaceholder('Search patients or owners');
const bodyRows = (page: Page) => page.locator('tbody tr');
// Other specs register patients concurrently, so only rely on the seeded patients (README: 8).
const SEEDED = 8;

test('nav opens /patients with the five column headers', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('navigation').getByRole('link', { name: 'Patients' }).click();
  await expect(page).toHaveURL(/\/patients$/);
  await expect(page.getByRole('columnheader')).toHaveText(['Name', 'Species', 'Breed', 'Owner', 'Age']);
  await evidence(page, '03-patients-list');
});

test('lists all patients from GET /api/patients with owner names', async ({ page }) => {
  const resp = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/patients' && r.request().method() === 'GET');
  await page.goto('/patients');
  const response = await resp;
  expect(response.status()).toBe(200);
  await expect(bodyRows(page)).toHaveCount(((await response.json()) as unknown[]).length);
  await expect(bodyRows(page).filter({ hasText: 'Rex' })).toContainText('Alice Johnson');
});

test('search filters case-insensitively by patient and owner name', async ({ page }) => {
  await page.goto('/patients');
  await expect.poll(() => bodyRows(page).count()).toBeGreaterThanOrEqual(SEEDED);
  await expect(search(page)).toBeVisible();
  // Other specs register patients concurrently (some named Rex), so assert on matches, not an exact count.
  const onlyMatching = (re: RegExp) => expect.poll(async () => {
    const texts = await bodyRows(page).allInnerTexts();
    return texts.length > 0 && texts.every((t) => re.test(t));
  }).toBe(true);
  await search(page).fill('REX');
  await onlyMatching(/rex/i);
  await expect(bodyRows(page).filter({ hasText: 'Alice Johnson' }).first()).toContainText('Rex');
  await search(page).fill('martinez');
  await onlyMatching(/martinez/i);
  await expect(bodyRows(page).filter({ hasText: 'Thumper' })).toHaveCount(1);
  await evidence(page, '04-patients-search');
});

test('typing is debounced to a single request', async ({ page }) => {
  await page.goto('/patients');
  await expect(bodyRows(page).first()).toBeVisible();
  const qs: (string | null)[] = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.pathname === '/api/patients') qs.push(u.searchParams.get('q'));
  });
  await search(page).pressSequentially('luna', { delay: 50 });
  await expect(bodyRows(page)).toHaveCount(1);
  await page.waitForTimeout(500);
  expect(qs).toEqual(['luna']);
});

test('shows "No patients found" and no table when nothing matches, and recovers', async ({ page }) => {
  await page.goto('/patients');
  await expect.poll(() => bodyRows(page).count()).toBeGreaterThanOrEqual(SEEDED);
  await search(page).fill('zzzz');
  await expect(page.getByText('No patients found')).toBeVisible();
  await expect(page.getByRole('table')).toHaveCount(0);
  await evidence(page, '05-patients-empty');
  await search(page).fill('');
  await expect.poll(() => bodyRows(page).count()).toBeGreaterThanOrEqual(SEEDED);
});

test('clicking a patient name opens /patients/:id placeholder', async ({ page }) => {
  await page.goto('/patients');
  await page.getByRole('link', { name: 'Rex' }).click();
  await expect(page).toHaveURL(/\/patients\/patient-1$/);
  await expect(page.getByRole('heading', { level: 2, name: /Patient details/ })).toBeVisible();
  await evidence(page, '06-patient-detail');
});

test('shows Loading... while fetching', async ({ page }) => {
  await page.route(API, async (route) => {
    await new Promise((r) => setTimeout(r, 1000));
    await route.continue();
  });
  await page.goto('/patients');
  await expect(page.getByText('Loading...')).toBeVisible();
  await evidence(page, '07-patients-loading');
  await expect(bodyRows(page).first()).toBeVisible();
  await expect(page.getByText('Loading...')).toHaveCount(0);
});

test('shows an error with Retry on API failure and Retry refetches', async ({ page }) => {
  await page.route(API, (route) => route.fulfill({ status: 500, body: 'boom' }));
  await page.goto('/patients');
  await expect(page.getByRole('alert')).toContainText('Could not load patients');
  await expect(page.getByRole('table')).toHaveCount(0);
  await evidence(page, '08-patients-error');
  await page.unroute(API);
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(bodyRows(page).first()).toBeVisible();
});

test('a slow stale response never overwrites a newer query', async ({ page }) => {
  let first = true;
  await page.route(API, async (route) => {
    if (first) {
      first = false;
      await new Promise((r) => setTimeout(r, 1500));
    }
    await route.continue();
  });
  await page.goto('/patients');
  await search(page).fill('luna');
  await expect(bodyRows(page)).toHaveCount(1);
  await page.waitForTimeout(1500);
  await expect(bodyRows(page)).toHaveCount(1);
  await expect(bodyRows(page).first()).toContainText('Luna');
});

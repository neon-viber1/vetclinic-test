import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { evidence } from './helpers';

const NOW = new Date('2026-12-16T10:00:00+01:00');
const SHOT = process.env.TEST_CASE_SCREENSHOT_DIR ?? 'test-results/case-screenshots';
const R = { overdue: 'e2e-list-overdue', future: 'e2e-list-future', done: 'e2e-list-done', cancel: 'e2e-list-cancel', late: 'e2e-list-late' };

async function seed(request: APIRequestContext, body: { patientId: string; vetId: string; start: string; reason: string }, status?: string) {
  const res = await request.post('/api/appointments', { data: { durationMinutes: 30, ...body } });
  expect(res.status()).toBe(201);
  const { id } = (await res.json()) as { id: string };
  if (status) expect((await request.patch(`/api/appointments/${id}/status`, { data: { status } })).ok()).toBe(true);
  return id;
}

test.afterEach(async ({ page }, testInfo) => {
  if (testInfo.status !== 'passed') return;
  const ac = testInfo.title.slice(0, 3).toLowerCase();
  await page.screenshot({ path: `${SHOT}/list-${ac}.png` });
});

let ids: Record<keyof typeof R, string>;
test.beforeAll(async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: 'http://localhost:5173' });
  const existing = (await (await request.get('/api/appointments')).json()) as { id: string; reason: string; status: string }[];
  // Reuse a seed from an earlier attempt only while it is still in its intended state (afterAll cancels the scheduled ones).
  const want: Record<string, string> = { [R.done]: 'completed', [R.cancel]: 'cancelled' };
  const find = (r: string) => existing.find((a) => a.reason === r && a.status === (want[r] ?? 'scheduled'))?.id;
  ids = {
    overdue: find(R.overdue) ?? await seed(request, { patientId: 'patient-1', vetId: 'vet-3', start: '2026-12-14T15:00:00+01:00', reason: R.overdue }),
    future: find(R.future) ?? await seed(request, { patientId: 'patient-2', vetId: 'vet-2', start: '2026-12-18T10:00:00+01:00', reason: R.future }),
    done: find(R.done) ?? await seed(request, { patientId: 'patient-3', vetId: 'vet-3', start: '2026-12-18T11:00:00+01:00', reason: R.done }, 'completed'),
    cancel: find(R.cancel) ?? await seed(request, { patientId: 'patient-4', vetId: 'vet-1', start: '2026-12-19T09:00:00+01:00', reason: R.cancel }, 'cancelled'),
    late: find(R.late) ?? await seed(request, { patientId: 'patient-7', vetId: 'vet-1', start: '2026-12-21T08:00:00+01:00', reason: R.late }),
  };
  // The reminders endpoint and nav badge use the real server clock, which page.clock does not change.
  // Seeds that fall inside the 48 h reminder window would count as uncalled reminders for specs running
  // in parallel, so record them as called up front (called reminders are excluded from the badge and from
  // the enabled "Mark as called" buttons).
  for (const k of ['overdue', 'future', 'late'] as const) {
    expect([200, 201]).toContain((await request.post(`/api/reminders/${ids[k]}/called`)).status());
  }
  await request.dispose();
});

// Scheduled seeds on future dates would otherwise stay in the shared store and count as upcoming
// reminders (real server clock) for other specs; cancelled appointments are not reminders.
test.afterAll(async ({ playwright }) => {
  const request = await playwright.request.newContext({ baseURL: 'http://localhost:5173' });
  for (const k of ['overdue', 'future', 'late'] as const) {
    if (ids?.[k]) await request.patch(`/api/appointments/${ids[k]}/status`, { data: { status: 'cancelled' } });
  }
  await request.dispose();
});

const row = (page: Page, k: keyof typeof R) => page.getByTestId(`row-${ids[k]}`);

async function open(page: Page) {
  await page.clock.install({ time: NOW });
  await page.goto('/');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Appointments' }).click();
  await page.getByRole('link', { name: 'List' }).click();
  await expect(page).toHaveURL(/\/appointments\/list$/);
  await expect(row(page, 'overdue')).toBeVisible();
}

test('AC1: List and Calendar views are linked and the calendar still renders', async ({ page }) => {
  await page.clock.install({ time: NOW });
  await page.goto('/');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Appointments' }).click();
  await expect(page).toHaveURL(/\/appointments$/);
  await expect(page.getByTestId('week-label')).toHaveText('14 Dec - 19 Dec 2026');
  await page.getByRole('link', { name: 'List' }).click();
  await expect(page).toHaveURL(/\/appointments\/list$/);
  await expect(page.getByRole('link', { name: 'List' })).toHaveAttribute('aria-current', 'page');
  await page.getByRole('link', { name: 'Calendar' }).click();
  await expect(page).toHaveURL(/\/appointments$/);
  await expect(page.getByTestId('week-label')).toBeVisible();
});

test('AC2: all appointments with columns, clinic time, statuses and sorted by start', async ({ page }) => {
  await open(page);
  await expect(page.getByRole('columnheader')).toHaveText(['Date', 'Time', 'Animal', 'Owner', 'Vet', 'Reason', 'Status']);
  const r = row(page, 'overdue');
  await expect(r).toContainText('Mon 14 Dec 2026');
  await expect(r).toContainText('15:00');
  await expect(r).toContainText('Rex');
  await expect(r).toContainText('Alice Johnson');
  await expect(r).toContainText('vet-3');
  await expect(r).toContainText('scheduled');
  await expect(row(page, 'done')).toContainText('completed');
  await expect(row(page, 'cancel')).toContainText('cancelled');
  const times = await page.locator('tbody tr').evaluateAll((trs) => trs.map((t) => t.getAttribute('data-testid')));
  const order = [ids.overdue, ids.future, ids.done, ids.cancel, ids.late].map((i) => times.indexOf(`row-${i}`));
  expect(order).toEqual([...order].sort((a, b) => a - b));
  expect(order.every((i) => i >= 0)).toBe(true);
  await page.screenshot({ path: `${SHOT}/10-list.png` });
  await evidence(page, '10-appointment-list');
});

test('AC3: search by animal or owner, case-insensitive', async ({ page }) => {
  await open(page);
  const search = page.getByLabel('Search animal or owner');
  await search.fill('REX');
  await expect(row(page, 'overdue')).toBeVisible();
  await expect(row(page, 'future')).toHaveCount(0);
  await search.fill('martinez');
  await expect(row(page, 'done')).toBeVisible();
  await expect(row(page, 'overdue')).toHaveCount(0);
  await search.fill('alice');
  await expect(row(page, 'overdue')).toBeVisible();
  await expect(row(page, 'future')).toBeVisible();
  await expect(row(page, 'done')).toHaveCount(0);
});

test('AC4: vet selector filters', async ({ page }) => {
  await open(page);
  await expect(page.getByLabel('Vet').locator('option')).toHaveText(['All vets', 'vet-1', 'vet-2', 'vet-3']);
  await page.getByLabel('Vet').selectOption('vet-2');
  await expect(row(page, 'future')).toBeVisible();
  await expect(row(page, 'overdue')).toHaveCount(0);
  await expect(page.locator('tbody tr').filter({ hasNotText: 'vet-2' })).toHaveCount(0);
});

test('AC5: day filter uses clinic-local date and can be cleared', async ({ page }) => {
  await open(page);
  await page.getByLabel('Day').fill('2026-12-18');
  await expect(row(page, 'future')).toBeVisible();
  await expect(row(page, 'done')).toBeVisible();
  await expect(row(page, 'overdue')).toHaveCount(0);
  await expect(row(page, 'cancel')).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear day' }).click();
  await expect(row(page, 'overdue')).toBeVisible();
  // 08:00 Amsterdam on 21 Dec is 07:00 UTC; a 00:30-local case is covered by unit tests.
  await page.getByLabel('Day').fill('2026-12-21');
  await expect(row(page, 'late')).toBeVisible();
  await expect(row(page, 'future')).toHaveCount(0);
});

test('AC6: status filter and Needs attention', async ({ page }) => {
  await open(page);
  await expect(page.getByLabel('Status').locator('option')).toHaveText(['Any status', 'Needs attention', 'Scheduled', 'Completed', 'Cancelled']);
  await page.getByLabel('Status').selectOption({ label: 'Needs attention' });
  await expect(row(page, 'overdue')).toBeVisible();
  for (const k of ['future', 'done', 'cancel', 'late'] as const) await expect(row(page, k)).toHaveCount(0);
  await page.getByLabel('Status').selectOption({ label: 'Cancelled' });
  await expect(row(page, 'cancel')).toBeVisible();
  await expect(row(page, 'overdue')).toHaveCount(0);
  await page.getByLabel('Status').selectOption({ label: 'Completed' });
  await expect(row(page, 'done')).toBeVisible();
  await page.getByLabel('Status').selectOption({ label: 'Scheduled' });
  await expect(row(page, 'future')).toBeVisible();
  await expect(row(page, 'done')).toHaveCount(0);
});

test('AC7: filters combine, clear, and survive reload via the URL', async ({ page }) => {
  await open(page);
  await page.getByLabel('Vet').selectOption('vet-3');
  await page.getByLabel('Search animal or owner').fill('rex');
  await page.getByLabel('Status').selectOption({ label: 'Needs attention' });
  await expect(row(page, 'overdue')).toBeVisible();
  await expect(page.locator('tbody tr').filter({ hasNotText: 'Rex' })).toHaveCount(0);
  await expect(page).toHaveURL(/q=rex/);
  await expect(page).toHaveURL(/vet=vet-3/);
  await expect(page).toHaveURL(/status=attention/);
  await page.screenshot({ path: `${SHOT}/11-filtered.png` });
  await evidence(page, '11-appointment-list-filtered');
  await page.reload();
  await expect(page.getByLabel('Vet')).toHaveValue('vet-3');
  await expect(page.getByLabel('Search animal or owner')).toHaveValue('rex');
  await expect(page.getByLabel('Status')).toHaveValue('attention');
  await expect(row(page, 'overdue')).toBeVisible();
  await expect(row(page, 'future')).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByLabel('Vet')).toHaveValue('');
  await expect(page.getByLabel('Search animal or owner')).toHaveValue('');
  await expect(row(page, 'future')).toBeVisible();
  await expect(page).not.toHaveURL(/q=/);
});

test('AC8: empty, loading and error states; animal links to the patient', async ({ page }) => {
  await open(page);
  await page.getByLabel('Search animal or owner').fill('zzzz-nothing');
  await expect(page.getByText('No appointments found')).toBeVisible();
  await expect(page.getByRole('table')).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await row(page, 'overdue').getByRole('link', { name: 'Rex' }).click();
  await expect(page).toHaveURL(/\/patients\/patient-1$/);

  let mode: 'slow' | 'fail' | 'ok' = 'slow';
  await page.route('**/api/appointments', async (route) => {
    if (mode === 'slow') { await new Promise((r) => setTimeout(r, 800)); return route.continue(); }
    if (mode === 'fail') return route.fulfill({ status: 500, body: '{}' });
    return route.continue();
  });
  await page.goto('/appointments/list');
  await expect(page.getByText('Loading...')).toBeVisible();
  await expect(row(page, 'overdue')).toBeVisible();
  mode = 'fail';
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('Could not load appointments');
  mode = 'ok';
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(row(page, 'overdue')).toBeVisible();
});

import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { evidence } from './helpers';

const NOW = new Date('2026-12-16T10:00:00+01:00'); // Wednesday, week of 14 Dec 2026
const SHOT = process.env.CASE_SHOT_DIR ?? 'test-results/case-screenshots';

async function seed(request: APIRequestContext, body: { patientId: string; vetId: string; start: string; reason: string; durationMinutes?: number }) {
  const res = await request.post('/api/appointments', { data: { durationMinutes: 30, ...body } });
  expect(res.status()).toBe(201);
  return (await res.json()) as { id: string };
}

async function open(page: Page) {
  await page.clock.install({ time: NOW });
  await page.goto('/');
  await page.getByRole('navigation').getByRole('link', { name: 'Appointments' }).click();
  await expect(page).toHaveURL(/\/appointments$/);
}

const label = (page: Page) => page.getByTestId('week-label');

test('AC1: nav opens a Mon-Sat grid with hourly rows 08:00-17:00', async ({ page }) => {
  await open(page);
  await expect(page.getByRole('heading', { level: 2, name: 'Appointments' })).toBeVisible();
  const headers = page.locator('[data-testid^="day-header-"]');
  await expect(headers).toHaveCount(6);
  await expect(headers).toHaveText(['Mon 14', 'Tue 15', 'Wed 16', 'Thu 17', 'Fri 18', 'Sat 19']);
  await expect(page.getByText('Sun', { exact: false })).toHaveCount(0);
  const hours = page.locator('[data-testid^="hour-label-"]');
  await expect(hours).toHaveCount(10);
  await expect(hours.first()).toHaveText('08:00');
  await expect(hours.last()).toHaveText('17:00');
  await expect(label(page)).toHaveText('14 Dec - 19 Dec 2026');
  await page.screenshot({ path: `${SHOT}/01-week-grid.png` });
  await evidence(page, '03-appointments-week');
});

test('AC2: blocks show patient and reason in their slot; cancelled hidden', async ({ page, request }) => {
  const kept = await seed(request, { patientId: 'patient-1', vetId: 'vet-1', start: '2026-12-15T10:00:00+01:00', reason: 'e2e-block' });
  const gone = await seed(request, { patientId: 'patient-2', vetId: 'vet-1', start: '2026-12-15T14:00:00+01:00', reason: 'e2e-cancelled' });
  const res = await request.patch(`/api/appointments/${gone.id}/status`, { data: { status: 'cancelled' } });
  expect(res.ok()).toBe(true);
  await open(page);
  const block = page.getByTestId(`appt-${kept.id}`);
  await expect(page.getByTestId('cell-2026-12-15-10').getByTestId(`appt-${kept.id}`)).toBeVisible();
  await expect(block).toContainText('Rex');
  await expect(block).toContainText('e2e-block');
  await expect(page.getByText('e2e-cancelled')).toHaveCount(0);
  await page.screenshot({ path: `${SHOT}/02-blocks.png` });
});

test('AC3: previous, next and today change the week and label', async ({ page, request }) => {
  const next = await seed(request, { patientId: 'patient-3', vetId: 'vet-2', start: '2026-12-22T09:00:00+01:00', reason: 'e2e-next-week' });
  await open(page);
  await expect(page.getByText('e2e-next-week')).toHaveCount(0);
  await page.getByRole('button', { name: 'Next week' }).click();
  await expect(label(page)).toHaveText('21 Dec - 26 Dec 2026');
  await expect(page.getByTestId(`appt-${next.id}`)).toBeVisible();
  await page.getByRole('button', { name: 'Previous week' }).click();
  await page.getByRole('button', { name: 'Previous week' }).click();
  await expect(label(page)).toHaveText('7 Dec - 12 Dec 2026');
  await page.getByRole('button', { name: 'Today' }).click();
  await expect(label(page)).toHaveText('14 Dec - 19 Dec 2026');
  await page.screenshot({ path: `${SHOT}/03-navigation.png` });
});

test('AC4: vet selector filters blocks and vets have distinct colours', async ({ page, request }) => {
  const ids: Record<string, string> = {};
  ids['vet-1'] = (await seed(request, { patientId: 'patient-1', vetId: 'vet-1', start: '2026-12-17T08:00:00+01:00', reason: 'e2e-v1' })).id;
  ids['vet-2'] = (await seed(request, { patientId: 'patient-2', vetId: 'vet-2', start: '2026-12-17T09:00:00+01:00', reason: 'e2e-v2' })).id;
  ids['vet-3'] = (await seed(request, { patientId: 'patient-3', vetId: 'vet-3', start: '2026-12-17T11:00:00+01:00', reason: 'e2e-v3' })).id;
  await open(page);
  const select = page.getByLabel('Vet');
  await expect(select.locator('option')).toHaveText(['All vets', 'vet-1', 'vet-2', 'vet-3']);
  for (const id of Object.values(ids)) await expect(page.getByTestId(`appt-${id}`)).toBeVisible();
  const colours = new Set<string>();
  for (const [vet, id] of Object.entries(ids)) {
    await expect(page.getByTestId(`appt-${id}`)).toHaveAttribute('data-vet', vet);
    colours.add(await page.getByTestId(`appt-${id}`).evaluate((el) => getComputedStyle(el).backgroundColor));
  }
  expect(colours.size).toBe(3);
  await select.selectOption('vet-2');
  await expect(page.getByTestId(`appt-${ids['vet-2']}`)).toBeVisible();
  await expect(page.getByTestId(`appt-${ids['vet-1']}`)).toHaveCount(0);
  await expect(page.getByTestId(`appt-${ids['vet-3']}`)).toHaveCount(0);
  await evidence(page, '04-vet-filter');
  await page.screenshot({ path: `${SHOT}/04-vet-filter.png` });
  await select.selectOption({ label: 'All vets' });
  await expect(page.getByTestId(`appt-${ids['vet-3']}`)).toBeVisible();
});

test('AC5: only the current day header is highlighted', async ({ page }) => {
  await open(page);
  const today = page.getByTestId('day-header-2026-12-16');
  await expect(today).toHaveClass(/today/);
  await expect(today).toHaveAttribute('aria-current', 'date');
  await expect(page.locator('[data-testid^="day-header-"].today')).toHaveCount(1);
  await page.screenshot({ path: `${SHOT}/05-today.png` });
  await page.getByRole('button', { name: 'Next week' }).click();
  await expect(page.locator('[data-testid^="day-header-"].today')).toHaveCount(0);
  await page.getByRole('button', { name: 'Today' }).click();
  await expect(page.getByTestId('day-header-2026-12-16')).toHaveClass(/today/);
});

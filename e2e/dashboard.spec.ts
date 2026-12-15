import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { evidence } from './helpers';

const SHOT = process.env.CASE_SHOT_DIR ?? 'test-results/case-screenshots';
const at = (day: string, hhmm: string) => `${day}T${hhmm}:00+01:00`;

// Each test owns a clinic day so counts are exact in the shared in-memory store.
async function seed(request: APIRequestContext, b: { patientId?: string; vetId?: string; start: string; reason: string; status?: string }) {
  const res = await request.post('/api/appointments', {
    data: { patientId: b.patientId ?? 'patient-1', vetId: b.vetId ?? 'vet-1', durationMinutes: 30, start: b.start, reason: b.reason },
  });
  expect(res.status()).toBe(201);
  const { id } = (await res.json()) as { id: string };
  if (b.status) expect((await request.patch(`/api/appointments/${id}/status`, { data: { status: b.status } })).ok()).toBe(true);
  return id;
}

async function open(page: Page, day: string, time = '10:00') {
  await page.clock.install({ time: new Date(at(day, time)) });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 2, name: "Today's schedule" })).toBeVisible();
}

test('AC1: heading and nav remain on the dashboard', async ({ page }) => {
  await open(page, '2026-12-21');
  await expect(page.getByRole('heading', { level: 1, name: 'Paws & Claws Clinic' })).toBeVisible();
  const nav = page.getByRole('navigation');
  await expect(nav.getByRole('link', { name: 'Patients' })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Appointments' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Needs attention' })).toBeVisible();
  await page.screenshot({ path: `${SHOT}/01-dashboard-home.png` });
  await evidence(page, '04-dashboard-home');
});

test('AC2: today list is time-ordered with time, patient, reason, vet and status', async ({ page, request }) => {
  const d = '2026-12-16';
  const c = await seed(request, { start: at(d, '15:00'), reason: 'dash-afternoon', vetId: 'vet-2', patientId: 'patient-3' });
  const a = await seed(request, { start: at(d, '08:30'), reason: 'dash-morning' });
  const b = await seed(request, { start: at(d, '11:00'), reason: 'dash-midday', vetId: 'vet-3', patientId: 'patient-2' });
  await open(page, d);
  const items = page.locator(`[data-testid="schedule-item-${a}"], [data-testid="schedule-item-${b}"], [data-testid="schedule-item-${c}"]`);
  await expect(items).toHaveCount(3);
  await expect(items.nth(0)).toHaveAttribute('data-testid', `schedule-item-${a}`);
  await expect(items.nth(1)).toHaveAttribute('data-testid', `schedule-item-${b}`);
  await expect(items.nth(2)).toHaveAttribute('data-testid', `schedule-item-${c}`);
  const first = page.getByTestId(`schedule-item-${a}`);
  for (const t of ['08:30', 'Rex', 'dash-morning', 'vet-1', 'scheduled']) await expect(first).toContainText(t);
  const mid = page.getByTestId(`schedule-item-${b}`);
  for (const t of ['11:00', 'Misty', 'dash-midday', 'vet-3']) await expect(mid).toContainText(t);
  await page.screenshot({ path: `${SHOT}/02-today-list.png` });
});

test('AC3: cancelled, other days and the UTC date boundary are handled by clinic date', async ({ page, request }) => {
  const d = '2026-12-17';
  const kept = await seed(request, { start: at(d, '08:00'), reason: 'dash3-kept', vetId: 'vet-3' });
  await seed(request, { start: at(d, '09:00'), reason: 'dash3-cancelled', vetId: 'vet-3', status: 'cancelled' });
  await seed(request, { start: at('2026-12-18', '16:00'), reason: 'dash3-tomorrow', vetId: 'vet-3' });
  await seed(request, { start: at('2026-12-16', '16:00'), reason: 'dash3-yesterday', vetId: 'vet-3' });
  // 08:30 clinic time on 17 Dec is 07:30Z; 23:30Z on 16 Dec would be 00:30 on 17 Dec, outside clinic hours,
  // so the boundary is covered by unit tests. Here: late evening of the previous clinic day by UTC date is not today.
  await open(page, d);
  await expect(page.getByTestId(`schedule-item-${kept}`)).toBeVisible();
  await expect(page.getByText('dash3-cancelled')).toHaveCount(0);
  await expect(page.getByText('dash3-tomorrow')).toHaveCount(0);
  await expect(page.getByText('dash3-yesterday')).toHaveCount(0);
  await page.screenshot({ path: `${SHOT}/03-hidden.png` });
});

test('AC4: empty state on a day without appointments', async ({ page }) => {
  await open(page, '2026-12-20'); // Sunday, clinic closed
  await expect(page.getByTestId('schedule-empty')).toHaveText('No appointments today');
  await expect(page.getByTestId('schedule-summary')).toHaveText('0 appointments today, 0 upcoming');
  await page.screenshot({ path: `${SHOT}/04-empty.png` });
});

test('AC5: needs attention lists only overdue scheduled appointments', async ({ page, request }) => {
  const d = '2026-12-24';
  const over = await seed(request, { start: at(d, '08:00'), reason: 'dash5-overdue' });
  const done = await seed(request, { start: at(d, '08:30'), reason: 'dash5-done', status: 'completed' });
  const gone = await seed(request, { start: at(d, '09:00'), reason: 'dash5-cancelled', status: 'cancelled' });
  const running = await seed(request, { start: at(d, '09:45'), reason: 'dash5-running', vetId: 'vet-2' });
  const later = await seed(request, { start: at(d, '14:00'), reason: 'dash5-later' });
  await open(page, d);
  await expect(page.getByTestId(`attention-item-${over}`)).toContainText('dash5-overdue');
  await expect(page.getByTestId(`attention-item-${over}`)).toContainText('08:00');
  await expect(page.getByTestId(`attention-item-${over}`)).toContainText('Rex');
  for (const id of [done, gone, running, later]) await expect(page.getByTestId(`attention-item-${id}`)).toHaveCount(0);
  await expect(page.getByTestId('needs-attention').getByRole('listitem')).toHaveCount(1);
  await page.screenshot({ path: `${SHOT}/05-attention.png` });
});

test('AC5: shows "Nothing needs attention" when empty', async ({ page }) => {
  await open(page, '2026-12-20');
  await expect(page.getByText('Nothing needs attention')).toBeVisible();
});

test('AC6: vet selector filters both lists', async ({ page, request }) => {
  const d = '2026-12-19';
  const v1 = await seed(request, { start: at(d, '08:00'), reason: 'dash6-v1' });
  const v2 = await seed(request, { start: at(d, '08:00'), reason: 'dash6-v2', vetId: 'vet-2' });
  await open(page, d);
  await expect(page.getByTestId(`schedule-item-${v1}`)).toBeVisible();
  await expect(page.getByTestId(`attention-item-${v2}`)).toBeVisible();
  const sel = page.getByLabel('Vet');
  await expect(sel.locator('option')).toHaveText(['All vets', 'vet-1', 'vet-2', 'vet-3']);
  await sel.selectOption('vet-2');
  await expect(page.getByTestId(`schedule-item-${v1}`)).toHaveCount(0);
  await expect(page.getByTestId(`attention-item-${v1}`)).toHaveCount(0);
  await expect(page.getByTestId(`schedule-item-${v2}`)).toBeVisible();
  await expect(page.getByTestId(`attention-item-${v2}`)).toBeVisible();
  await sel.selectOption('vet-3');
  await expect(page.getByTestId('schedule-empty')).toBeVisible();
  await expect(page.getByText('Nothing needs attention')).toBeVisible();
  await sel.selectOption('vet-2');
  await page.screenshot({ path: `${SHOT}/06-vet-filter.png` });
});

test('AC7: summary shows today count and upcoming count', async ({ page, request }) => {
  const d = '2026-12-23';
  await seed(request, { start: at(d, '08:00'), reason: 'dash7-past' });
  await seed(request, { start: at(d, '11:00'), reason: 'dash7-next' });
  await seed(request, { start: at(d, '15:00'), reason: 'dash7-later', vetId: 'vet-2' });
  await seed(request, { start: at(d, '16:00'), reason: 'dash7-cancelled', status: 'cancelled' });
  await open(page, d);
  await expect(page.getByTestId('schedule-summary')).toHaveText('3 appointments today, 2 upcoming');
  await page.screenshot({ path: `${SHOT}/07-summary.png` });
});

test('AC8: an API failure shows an alert and the page stays usable', async ({ page }) => {
  await page.route('**/api/appointments?**', (route) => route.fulfill({ status: 500, body: 'boom' }));
  await open(page, '2026-12-21');
  await expect(page.getByRole('alert')).toContainText('Could not load schedule');
  await expect(page.getByRole('heading', { level: 1, name: 'Paws & Claws Clinic' })).toBeVisible();
  await page.screenshot({ path: `${SHOT}/08-error.png` });
});

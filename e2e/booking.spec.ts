import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

// The API store is shared by all specs and the server clock is real, so appointments
// created here would show up in reminders/dashboard counts. Track and cancel them.
let created: string[] = [];

test.beforeEach(async ({ page }) => {
  created = [];
  // Record the id before the response reaches the page, so cleanup never misses a booking.
  await page.route('**/api/appointments', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    const res = await route.fetch();
    if (res.status() === 201) created.push(((await res.json()) as { id: string }).id);
    return route.fulfill({ response: res });
  });
});

test.afterEach(async ({ request }) => {
  for (const id of created) await request.patch(`/api/appointments/${id}/status`, { data: { status: 'cancelled' } });
});

const NOW = new Date('2026-12-16T10:00:00+01:00'); // Wednesday
const SHOT = process.env.TEST_CASE_SCREENSHOT_DIR ?? process.env.CASE_SHOT_DIR ?? 'test-results/case-screenshots';

async function open(page: Page) {
  await page.clock.install({ time: NOW });
  await page.goto('/');
  await page.getByRole('navigation').getByRole('link', { name: 'Appointments' }).click();
  await expect(page).toHaveURL(/\/appointments$/);
}

async function openDialog(page: Page) {
  await page.getByRole('button', { name: 'Book appointment' }).click();
  await expect(page.getByTestId('book-dialog')).toBeVisible();
}

async function fill(page: Page, o: { patient?: string; vet: string; date: string; time: string; reason: string; walkIn?: boolean }) {
  await page.getByTestId('book-patient').selectOption({ label: o.patient ?? 'Rex' });
  await page.getByTestId('book-vet').selectOption(o.vet);
  await page.getByTestId('book-date').fill(o.date);
  await page.getByTestId('book-time').selectOption(o.time);
  await page.getByTestId('book-reason').fill(o.reason);
  if (o.walkIn) await page.getByTestId('book-walkin').check();
}

async function seed(request: APIRequestContext, vetId: string, start: string) {
  const res = await request.post('/api/appointments', { data: { patientId: 'patient-1', vetId, start, durationMinutes: 30, reason: 'e2e-seed' } });
  expect(res.status()).toBe(201);
  created.push(((await res.json()) as { id: string }).id);
}

test('AC1: dialog opens with all fields', async ({ page }) => {
  await open(page);
  await openDialog(page);
  for (const id of ['book-patient-search', 'book-patient', 'book-vet', 'book-date', 'book-time', 'book-duration', 'book-reason', 'book-walkin']) {
    await expect(page.getByTestId(id)).toBeVisible();
  }
  await expect(page.getByLabel('Walk-in (front desk)')).not.toBeChecked();
  await page.screenshot({ path: `${SHOT}/01-dialog-open.png` });
});

test('AC2: times are :00/:30 only; duration fixed to 30 minutes', async ({ page }) => {
  await open(page);
  await openDialog(page);
  const times = (await page.getByTestId('book-time').locator('option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value))).filter(Boolean);
  expect(times).toHaveLength(20);
  expect(times[0]).toBe('08:00');
  expect(times[19]).toBe('17:30');
  expect(times.every((t) => /:(00|30)$/.test(t))).toBe(true);
  await expect(page.getByTestId('book-duration')).toHaveValue('30 minutes');
  await expect(page.getByTestId('book-duration')).not.toBeEditable();
  await page.screenshot({ path: `${SHOT}/02-time-duration.png` });
});

test('AC1: patient select is searchable', async ({ page }) => {
  await open(page);
  await openDialog(page);
  const before = await page.getByTestId('book-patient').locator('option').count();
  await page.getByTestId('book-patient-search').fill('Rex');
  const opts = page.getByTestId('book-patient').locator('option');
  await expect(opts).toHaveCount(2); // placeholder + Rex
  expect(before).toBeGreaterThan(2);
  await expect(opts.nth(1)).toHaveText('Rex');
});

test('AC3: same-day is rejected inline without walk-in, with no API call', async ({ page }) => {
  let posts = 0;
  await page.route('**/api/appointments', (route) => {
    if (route.request().method() === 'POST') posts++;
    return route.fallback();
  });
  await open(page);
  await openDialog(page);
  await fill(page, { vet: 'vet-3', date: '2026-12-16', time: '16:00', reason: 'e2e-sameday-blocked' });
  await page.getByTestId('book-submit').click();
  await expect(page.getByTestId('book-date-error')).toContainText('Same-day bookings are not allowed');
  await expect(page.getByTestId('book-dialog')).toBeVisible();
  expect(posts).toBe(0);
  await page.screenshot({ path: `${SHOT}/03-same-day-error.png` });
});

test('AC3: same-day with walk-in ticked is booked', async ({ page }) => {
  await open(page);
  await openDialog(page);
  await fill(page, { vet: 'vet-3', date: '2026-12-16', time: '16:30', reason: 'e2e-walkin', walkIn: true });
  await page.getByTestId('book-submit').click();
  await expect(page.getByTestId('book-dialog')).toBeHidden();
  await expect(page.getByTestId('cell-2026-12-16-16').getByText('e2e-walkin')).toBeVisible();
  await page.screenshot({ path: `${SHOT}/04-walk-in-booked.png` });
});

test('AC3: a non-same-day date needs no walk-in', async ({ page }) => {
  await open(page);
  await openDialog(page);
  await fill(page, { vet: 'vet-3', date: '2026-12-17', time: '15:00', reason: 'e2e-tomorrow' });
  await page.getByTestId('book-submit').click();
  await expect(page.getByTestId('book-dialog')).toBeHidden();
  await expect(page.getByTestId('cell-2026-12-17-15').getByText('e2e-tomorrow')).toBeVisible();
});

test('AC4: conflict message shown inline, dialog stays open, values kept', async ({ page, request }) => {
  await seed(request, 'vet-1', '2026-12-18T09:00:00+01:00');
  await open(page);
  await openDialog(page);
  await fill(page, { vet: 'vet-1', date: '2026-12-18', time: '09:00', reason: 'e2e-conflict' });
  await page.getByTestId('book-submit').click();
  await expect(page.getByTestId('book-error')).toHaveText('vet already has an appointment overlapping this time range');
  await expect(page.getByTestId('book-dialog')).toBeVisible();
  await expect(page.getByTestId('book-reason')).toHaveValue('e2e-conflict');
  await expect(page.getByTestId('book-date')).toHaveValue('2026-12-18');
  await page.screenshot({ path: `${SHOT}/05-conflict-inline.png` });
});

test('AC5: success closes the dialog and shows the appointment without reload', async ({ page }) => {
  await open(page);
  await page.evaluate(() => { (window as unknown as { __noReload: boolean }).__noReload = true; });
  await openDialog(page);
  await fill(page, { vet: 'vet-2', date: '2026-12-17', time: '14:00', reason: 'e2e-success' });
  await page.getByTestId('book-submit').click();
  await expect(page.getByTestId('book-dialog')).toBeHidden();
  await expect(page.getByTestId('cell-2026-12-17-14').getByText('e2e-success')).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload)).toBe(true);
  await page.screenshot({ path: `${SHOT}/06-booked-in-calendar.png` });
});

test('AC5: booking in another week switches the calendar to that week', async ({ page }) => {
  await open(page);
  await openDialog(page);
  await fill(page, { vet: 'vet-2', date: '2026-12-29', time: '10:30', reason: 'e2e-next-week-booking' });
  await page.getByTestId('book-submit').click();
  await expect(page.getByTestId('book-dialog')).toBeHidden();
  await expect(page.getByTestId('week-label')).toHaveText('28 Dec - 2 Jan 2027');
  await expect(page.getByTestId('cell-2026-12-29-10').getByText('e2e-next-week-booking')).toBeVisible();
});

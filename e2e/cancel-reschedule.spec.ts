import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

// The API store is shared and uses the real clock, while the browser clock is pinned per test.
// Appointments live in January 2030 (Wed 2030-01-09 is the default slot) so they never show up
// in today's schedule or reminders; every appointment created here is cancelled afterwards.
let created: string[] = [];
const SHOT = process.env.TEST_CASE_SCREENSHOT_DIR ?? process.env.CASE_SHOT_DIR ?? 'test-results/case-screenshots';

test.beforeEach(() => { created = []; });
test.afterEach(async ({ request }) => {
  for (const id of created) await request.patch(`/api/appointments/${id}/status`, { data: { status: 'cancelled' } });
});

const START = '2030-01-09T10:00:00+01:00'; // Wednesday 10:00 clinic time
const before = (hours: number, start = START) => new Date(new Date(start).getTime() - hours * 3_600_000);

async function seed(request: APIRequestContext, vetId = 'vet-1', start = START) {
  const res = await request.post('/api/appointments', { data: { patientId: 'patient-1', vetId, start, durationMinutes: 30, reason: 'e2e-cancel' } });
  expect(res.status()).toBe(201);
  const id = ((await res.json()) as { id: string }).id;
  created.push(id);
  return id;
}

async function getAppt(request: APIRequestContext, id: string) {
  const res = await request.get('/api/appointments?from=2030-01-01T00:00:00Z&to=2030-02-01T00:00:00Z');
  const list = (await res.json()) as Array<Record<string, unknown>>;
  return list.find((a) => a.id === id);
}

async function open(page: Page, now: Date, role: 'Staff' | 'Client' = 'Staff') {
  await page.clock.setFixedTime(now);
  // The API takes "now" from this header only when started with E2E_TEST_CLOCK=1 (see playwright.config.ts).
  await page.route('**/api/appointments/*/cancel', (route) =>
    route.continue({ headers: { ...route.request().headers(), 'x-test-now': now.toISOString() } }));
  await page.goto('/appointments');
  await page.getByTestId('viewing-as').selectOption({ label: role });
}

async function openPanel(page: Page, id: string) {
  await page.getByTestId(`appt-${id}`).click();
  await expect(page.getByTestId('appointment-panel')).toBeVisible();
}

test('AC1: clicking a block opens the details panel with both buttons', async ({ page, request }) => {
  const id = await seed(request);
  await open(page, before(48));
  await openPanel(page, id);
  const panel = page.getByTestId('appointment-panel');
  await expect(panel.getByTestId('panel-patient')).toHaveText('Rex');
  await expect(panel.getByTestId('panel-vet')).toHaveText('vet-1');
  await expect(panel.getByTestId('panel-when')).toHaveText('2030-01-09 10:00');
  await expect(panel.getByTestId('panel-reason')).toHaveText('e2e-cancel');
  await expect(panel.getByTestId('panel-status')).toHaveText('scheduled');
  await expect(panel.getByRole('button', { name: 'Cancel appointment' })).toBeEnabled();
  await expect(panel.getByRole('button', { name: 'Reschedule' })).toBeEnabled();
  await page.screenshot({ path: `${SHOT}/01-panel.png` });
});

test('AC2: client cannot cancel 1h59m before the start', async ({ page, request }) => {
  const id = await seed(request);
  await open(page, new Date(before(2).getTime() + 60_000), 'Client');
  await openPanel(page, id);
  await expect(page.getByRole('button', { name: 'Cancel appointment' })).toBeDisabled();
  await expect(page.getByTestId('cancel-blocked')).toHaveText('Clients cannot cancel less than 2 hours before the start');
  await page.screenshot({ path: `${SHOT}/02-client-blocked.png` });
});

test('AC2/AC4: client can cancel exactly 2h before the start, fee warning shown and recorded', async ({ page, request }) => {
  const id = await seed(request);
  await open(page, before(2), 'Client');
  await openPanel(page, id);
  await page.getByRole('button', { name: 'Cancel appointment' }).click();
  await expect(page.getByTestId('fee-warning')).toHaveText('A late-cancellation fee applies');
  await page.getByTestId('cancel-confirm').click();
  await expect(page.getByTestId('appointment-panel')).toBeHidden();
  await expect(page.getByTestId(`appt-${id}`)).toHaveCount(0);
  expect(await getAppt(request, id)).toMatchObject({ status: 'cancelled', lateCancellationFee: true });
  await page.screenshot({ path: `${SHOT}/03-client-cancelled.png` });
});

test('AC3: staff can cancel under 2h before and after the start', async ({ page, request }) => {
  const a = await seed(request, 'vet-1', START);
  const b = await seed(request, 'vet-2', START);
  await open(page, before(0.5));
  await openPanel(page, a);
  await page.getByRole('button', { name: 'Cancel appointment' }).click();
  await expect(page.getByTestId('fee-warning')).toBeVisible();
  await page.getByTestId('cancel-confirm').click();
  await expect(page.getByTestId(`appt-${a}`)).toHaveCount(0);
  // The browser clock is pinned to the click time of the first cancellation; move it past the start.
  await open(page, before(-1));
  await openPanel(page, b);
  await expect(page.getByRole('button', { name: 'Cancel appointment' })).toBeEnabled();
  await page.getByRole('button', { name: 'Cancel appointment' }).click();
  await page.getByTestId('cancel-confirm').click();
  await expect(page.getByTestId(`appt-${b}`)).toHaveCount(0);
  expect(await getAppt(request, a)).toMatchObject({ status: 'cancelled' });
  expect(await getAppt(request, b)).toMatchObject({ status: 'cancelled' });
  await page.screenshot({ path: `${SHOT}/04-staff-any-time.png` });
});

test('AC4: under 24h shows the fee warning, needs no reason, and records the fee', async ({ page, request }) => {
  const id = await seed(request);
  await open(page, before(5));
  await openPanel(page, id);
  await page.getByRole('button', { name: 'Cancel appointment' }).click();
  await expect(page.getByTestId('fee-warning')).toHaveText('A late-cancellation fee applies');
  await expect(page.getByTestId('cancel-reason')).toHaveValue('');
  await page.screenshot({ path: `${SHOT}/05-fee-warning.png` });
  await page.getByTestId('cancel-confirm').click();
  await expect(page.getByTestId(`appt-${id}`)).toHaveCount(0);
  const saved = await getAppt(request, id);
  expect(saved).toMatchObject({ status: 'cancelled', lateCancellationFee: true });
  expect(saved?.cancelReason).toBeUndefined();
});

test('AC5: 24h or more ahead requires a non-blank reason and shows no fee warning', async ({ page, request }) => {
  const id = await seed(request);
  await open(page, before(24));
  await openPanel(page, id);
  await page.getByRole('button', { name: 'Cancel appointment' }).click();
  await expect(page.getByTestId('fee-warning')).toHaveCount(0);
  await page.getByTestId('cancel-confirm').click();
  await expect(page.getByTestId('cancel-reason-error')).toBeVisible();
  await page.getByTestId('cancel-reason').fill('   ');
  await page.getByTestId('cancel-confirm').click();
  await expect(page.getByTestId('cancel-reason-error')).toBeVisible();
  await expect(page.getByTestId(`appt-${id}`)).toBeVisible();
  await page.getByTestId('cancel-reason').fill('Owner is travelling');
  await page.getByTestId('cancel-confirm').click();
  await expect(page.getByTestId(`appt-${id}`)).toHaveCount(0);
  const saved = await getAppt(request, id);
  expect(saved).toMatchObject({ status: 'cancelled', cancelReason: 'Owner is travelling' });
  expect(saved?.lateCancellationFee).toBeUndefined();
  await page.screenshot({ path: `${SHOT}/06-reason-required.png` });
});

test('AC6: reschedule keeps the id and moves the block', async ({ page, request }) => {
  const id = await seed(request);
  await open(page, before(48));
  await openPanel(page, id);
  await page.getByRole('button', { name: 'Reschedule' }).click();
  await expect(page.getByTestId('reschedule-dialog')).toBeVisible();
  await expect(page.getByTestId('reschedule-time')).toHaveValue('10:00');
  await page.getByTestId('reschedule-date').fill('2030-01-10');
  await page.getByTestId('reschedule-time').selectOption('14:30');
  await page.getByTestId('reschedule-submit').click();
  await expect(page.getByTestId('reschedule-dialog')).toBeHidden();
  await expect(page.getByTestId('cell-2030-01-10-14').getByTestId(`appt-${id}`)).toBeVisible();
  await expect(page.getByTestId('cell-2030-01-09-10').getByTestId(`appt-${id}`)).toHaveCount(0);
  expect(await getAppt(request, id)).toMatchObject({ id, status: 'scheduled', start: '2030-01-10T13:30:00.000Z' });
  await page.screenshot({ path: `${SHOT}/07-rescheduled.png` });
});

test('AC6: reschedule applies the booking rules (overlap, clinic hours, same-day/walk-in)', async ({ page, request }) => {
  const id = await seed(request);
  await seed(request, 'vet-1', '2030-01-10T09:00:00+01:00');
  await open(page, before(48));
  await openPanel(page, id);
  await page.getByRole('button', { name: 'Reschedule' }).click();
  // Vet overlap -> 409 shown inline, dialog stays open
  await page.getByTestId('reschedule-date').fill('2030-01-10');
  await page.getByTestId('reschedule-time').selectOption('09:00');
  await page.getByTestId('reschedule-submit').click();
  await expect(page.getByTestId('reschedule-error')).toContainText('overlapping');
  await expect(page.getByTestId('reschedule-dialog')).toBeVisible();
  // Sunday -> outside clinic hours (422) from the API
  await page.getByTestId('reschedule-date').fill('2030-01-13');
  await page.getByTestId('reschedule-submit').click();
  await expect(page.getByTestId('reschedule-error')).toContainText('Monday-Saturday');
  // Same clinic day as "now" is rejected unless Walk-in is ticked
  await page.getByTestId('reschedule-date').fill('2030-01-07');
  await page.getByTestId('reschedule-submit').click();
  await expect(page.getByTestId('reschedule-date-error')).toContainText('Same-day');
  await page.screenshot({ path: `${SHOT}/08-reschedule-rules.png` });
  await page.getByTestId('reschedule-walkin').check();
  await page.getByTestId('reschedule-submit').click();
  await expect(page.getByTestId('reschedule-dialog')).toBeHidden();
  await expect(page.getByTestId('cell-2030-01-07-09').getByTestId(`appt-${id}`)).toBeVisible();
  expect(await getAppt(request, id)).toMatchObject({ id, start: '2030-01-07T08:00:00.000Z' });
});

test('AC7: Viewing as switch defaults to Staff and is remembered', async ({ page }) => {
  await page.goto('/');
  const sw = page.getByTestId('viewing-as');
  await expect(page.getByRole('navigation').getByLabel('Viewing as')).toBeVisible();
  await expect(sw).toHaveValue('staff');
  await sw.selectOption({ label: 'Client' });
  expect(await page.evaluate(() => localStorage.getItem('viewingAs'))).toBe('client');
  await page.reload();
  await expect(page.getByTestId('viewing-as')).toHaveValue('client');
  await page.screenshot({ path: `${SHOT}/09-viewing-as.png` });
  await page.getByTestId('viewing-as').selectOption({ label: 'Staff' });
  expect(await page.evaluate(() => localStorage.getItem('viewingAs'))).toBe('staff');
});

import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { evidence } from './helpers';

const TZ = 'Europe/Amsterdam';
const clinicDay = (offsetDays = 0) => {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
};

async function shot(page: Page, name: string) {
  const dir = process.env.TEST_CASE_SCREENSHOT_DIR;
  if (dir) await page.screenshot({ path: `${dir}/${name}.png`, fullPage: true });
  await evidence(page, name);
}

let patientId = '';
let ownerId = '';

test.beforeEach(async ({ request }) => {
  const o = await request.post('/api/owners', { data: { name: 'Vacc Owner' } });
  ownerId = ((await o.json()) as { id: string }).id;
  const p = await request.post('/api/patients', { data: { ownerId, name: 'Vacc Patient', species: 'dog' } });
  expect(p.status()).toBe(201);
  patientId = ((await p.json()) as { id: string }).id;
});

test.afterEach(async ({ request }) => {
  await request.delete(`/api/patients/${patientId}`);
});

const add = (request: APIRequestContext, data: Record<string, unknown>, pid = patientId) =>
  request.post(`/api/patients/${pid}/vaccinations`, { data });
const section = (page: Page) => page.getByRole('region', { name: 'Vaccinations' });
const rows = (page: Page) => section(page).getByTestId('vaccination-row');

async function fillForm(page: Page, v: { vaccine?: string; given?: string; next?: string; notes?: string }) {
  const s = section(page);
  await s.getByLabel('Vaccine').fill(v.vaccine ?? '');
  await s.getByLabel('Date given').fill(v.given ?? '');
  await s.getByLabel('Next due').fill(v.next ?? '');
  await s.getByLabel('Notes').fill(v.notes ?? '');
}

test('shows the Vaccinations section with columns and an empty state', async ({ page }) => {
  await page.goto(`/patients/${patientId}`);
  const s = section(page);
  await expect(s.getByRole('heading', { name: 'Vaccinations' })).toBeVisible();
  await expect(s.getByText('No vaccinations recorded')).toBeVisible();
  await add(page.request, { vaccine: 'Rabies', givenDate: '2020-01-01', nextDueDate: '2099-01-01' });
  await page.reload();
  for (const h of ['Vaccine', 'Given', 'Next due', 'Status', 'Notes']) {
    await expect(s.getByRole('columnheader', { name: h })).toBeVisible();
  }
  await shot(page, '01-vaccinations-section');
});

test('adds a vaccination without a reload', async ({ page }) => {
  await page.goto(`/patients/${patientId}`);
  await expect(section(page).getByText('No vaccinations recorded')).toBeVisible();
  await fillForm(page, { vaccine: 'Rabies', given: '2020-01-01', next: '2099-01-01', notes: 'Left leg' });
  await section(page).getByRole('button', { name: 'Add vaccination' }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('Rabies');
  await expect(rows(page).first()).toContainText('Left leg');
  await expect(rows(page).first()).toContainText('Up to date');
  await expect(section(page).getByLabel('Vaccine')).toHaveValue('');
  await shot(page, '02-vaccination-added');
});

test('rejects invalid input inline with the API message', async ({ page }) => {
  await page.goto(`/patients/${patientId}`);
  const s = section(page);
  const submit = s.getByRole('button', { name: 'Add vaccination' });
  await fillForm(page, { given: '2020-01-01' });
  await submit.click();
  await expect(s.getByText('vaccine is required')).toBeVisible();

  await fillForm(page, { vaccine: 'Rabies' });
  await submit.click();
  await expect(s.getByText('givenDate must be a valid date (YYYY-MM-DD)')).toBeVisible();

  await fillForm(page, { vaccine: 'Rabies', given: clinicDay(3) });
  await submit.click();
  await expect(s.getByText('givenDate must not be in the future')).toBeVisible();

  await fillForm(page, { vaccine: 'Rabies', given: '2020-06-01', next: '2020-05-01' });
  await submit.click();
  await expect(s.getByText('nextDueDate must not be before givenDate')).toBeVisible();
  await expect(rows(page)).toHaveCount(0);
  await shot(page, '03-vaccination-invalid');
});

test('marks overdue records in text and red style; due today, future and no date are not overdue; sorted with summary', async ({ page, request }) => {
  await add(request, { vaccine: 'NoDate', givenDate: '2020-01-01' });
  await add(request, { vaccine: 'Future', givenDate: '2020-01-01', nextDueDate: '2099-01-01' });
  await add(request, { vaccine: 'Today', givenDate: '2020-01-01', nextDueDate: clinicDay() });
  await add(request, { vaccine: 'Yesterday', givenDate: '2020-01-01', nextDueDate: clinicDay(-1) });
  await add(request, { vaccine: 'Ancient', givenDate: '2019-01-01', nextDueDate: '2020-01-01' });
  await page.goto(`/patients/${patientId}`);
  await expect(rows(page)).toHaveCount(5);
  await expect(rows(page).nth(0)).toContainText('Ancient');
  await expect(rows(page).nth(1)).toContainText('Yesterday');
  await expect(rows(page).nth(2)).toContainText('Today');
  await expect(rows(page).nth(3)).toContainText('Future');
  await expect(rows(page).nth(4)).toContainText('NoDate');
  for (const i of [0, 1]) {
    await expect(rows(page).nth(i)).toContainText('Overdue');
    await expect(rows(page).nth(i)).toHaveClass(/vacc-overdue/);
  }
  await expect(rows(page).nth(1).locator('..').locator('tr.vacc-overdue')).toHaveCount(2);
  const color = await rows(page).nth(0).evaluate((e) => getComputedStyle(e).color);
  expect(color).toBe('rgb(176, 0, 32)');
  await expect(rows(page).nth(2)).toContainText('Up to date');
  await expect(rows(page).nth(2)).not.toContainText('Overdue');
  await expect(rows(page).nth(3)).not.toContainText('Overdue');
  await expect(rows(page).nth(4)).toContainText('No due date');
  await expect(section(page).getByTestId('vacc-summary')).toHaveText('2 overdue');
  await shot(page, '04-vaccination-overdue');
});

test('a newer record of the same vaccine supersedes an overdue one', async ({ page, request }) => {
  await add(request, { vaccine: 'Rabies', givenDate: '2019-01-01', nextDueDate: '2020-01-01' });
  await add(request, { vaccine: 'rabies', givenDate: '2020-06-01', nextDueDate: '2099-01-01' });
  await page.goto(`/patients/${patientId}`);
  await expect(rows(page)).toHaveCount(2);
  await expect(section(page)).not.toContainText('Overdue');
  await expect(section(page).getByTestId('vacc-summary')).toHaveCount(0);
  await shot(page, '05-vaccination-superseded');
});

test('deletes a vaccination from the list', async ({ page, request }) => {
  await add(request, { vaccine: 'Rabies', givenDate: '2020-01-01' });
  await add(request, { vaccine: 'Distemper', givenDate: '2020-01-01' });
  await page.goto(`/patients/${patientId}`);
  await expect(rows(page)).toHaveCount(2);
  await section(page).getByRole('button', { name: 'Delete Rabies vaccination' }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('Distemper');
  await shot(page, '06-vaccination-deleted');
});

test('API: POST/GET/DELETE status codes and overdue flag', async ({ request }) => {
  const url = `/api/patients/${patientId}/vaccinations`;
  const created = await add(request, { vaccine: 'Rabies', givenDate: '2020-01-01', nextDueDate: '2020-02-01' });
  expect(created.status()).toBe(201);
  const rec = (await created.json()) as { id: string; overdue: boolean };
  expect(rec.overdue).toBe(true);
  const list = await request.get(url);
  expect(list.status()).toBe(200);
  expect(((await list.json()) as { overdue: boolean }[])[0].overdue).toBe(true);
  const bad = await add(request, { vaccine: '', givenDate: '2020-01-01' });
  expect(bad.status()).toBe(400);
  expect(await bad.json()).toMatchObject({ error: 'validation_error', field: 'vaccine' });
  expect((await add(request, { vaccine: 'R', givenDate: '2020-01-01' }, 'no-such-patient')).status()).toBe(404);
  expect((await request.get('/api/patients/no-such-patient/vaccinations')).status()).toBe(404);
  expect((await request.delete(`${url}/no-such-record`)).status()).toBe(404);
  expect((await request.delete(`${url}/${rec.id}`)).status()).toBe(204);
  expect(await (await request.get(url)).json()).toEqual([]);
});

test('shows Loading... and an error with Retry without breaking the rest of the page', async ({ page, request }) => {
  await add(request, { vaccine: 'Rabies', givenDate: '2020-01-01' });
  let failing = true; // the dev build may fetch twice (StrictMode), so fail until told otherwise
  await page.route(`**/api/patients/${patientId}/vaccinations`, async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    if (failing) return route.fulfill({ status: 500, body: '{}' });
    await new Promise((r) => setTimeout(r, 600));
    return route.continue();
  });
  await page.goto(`/patients/${patientId}`);
  const s = section(page);
  await expect(s.getByText('Could not load vaccinations.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Visit notes' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Owner' })).toBeVisible();
  await shot(page, '07-vaccination-error');
  failing = false;
  await s.getByRole('button', { name: 'Retry' }).click();
  await expect(s.getByText('Loading...')).toBeVisible();
  await expect(rows(page)).toHaveCount(1);
});

test('deleting a patient deletes its vaccinations', async ({ request }) => {
  const o = await request.post('/api/owners', { data: { name: 'Temp Owner' } });
  const oid = ((await o.json()) as { id: string }).id;
  const p = await request.post('/api/patients', { data: { ownerId: oid, name: 'Temp', species: 'cat' } });
  const pid = ((await p.json()) as { id: string }).id;
  expect((await add(request, { vaccine: 'Rabies', givenDate: '2020-01-01' }, pid)).status()).toBe(201);
  expect((await request.delete(`/api/patients/${pid}`)).status()).toBe(204);
  expect((await request.get(`/api/patients/${pid}/vaccinations`)).status()).toBe(404);
});

import { expect, test, type APIRequestContext, type Page, type TestInfo } from '@playwright/test';

let seq = 0;
let weekSeq = Math.floor(Date.now() / 1000) % 300;
const tag = () => `${Date.now().toString(36)}${seq++}`;

async function shot(page: Page, info: TestInfo, name: string) {
  const dir = process.env.TEST_CASE_SCREENSHOT_DIR;
  await page.screenshot({ path: dir ? `${dir}/${name}.png` : info.outputPath(`${name}.png`) });
}

interface Setup { country?: string; weightKg?: number; notes?: (number | null)[] }

/** Creates an owner and patient through the API, plus one completed visit per entry in `notes`. */
async function createPatient(request: APIRequestContext, s: Setup = {}) {
  const t = tag();
  const owner = await (await request.post('/api/owners', { data: { name: `Owner ${t}`, ...(s.country ? { country: s.country } : {}) } })).json();
  const patient = await (await request.post('/api/patients', {
    data: { ownerId: owner.id, name: `Pet${t}`, species: 'dog', ...(s.weightKg ? { weightKg: s.weightKg } : {}) },
  })).json();
  // Each patient gets its own Monday (from 2031-01-06, clinic hours) so visits never overlap across tests.
  const monday = new Date(Date.UTC(2031, 0, 6 + 7 * (weekSeq++ % 400))).toISOString().slice(0, 10);
  for (const [i, w] of (s.notes ?? []).entries()) {
    await new Promise((r) => setTimeout(r, 15));
    const appt = await (await request.post('/api/appointments', {
      data: { patientId: patient.id, vetId: 'vet-1', start: `${monday}T${String(9 + i).padStart(2, '0')}:00:00+01:00`, durationMinutes: 30, reason: `visit ${t}` },
    })).json();
    const res = await request.post(`/api/appointments/${appt.id}/note`, {
      data: { subjective: 's', objective: 'o', assessment: 'a', plan: 'p', ...(w === null ? {} : { weightKg: w }) },
    });
    expect(res.status()).toBe(201);
  }
  return { owner, patient };
}

const values = async (page: Page) => {
  const points = page.getByRole('region', { name: 'Weight chart' }).getByTestId('weight-point');
  await expect(points.first()).toBeVisible();
  return points.evaluateAll((els) => els.map((e) => e.getAttribute('data-value')));
};

test('kg owner (default country) sees kilograms in ascending date order', async ({ page, request }, info) => {
  const { owner, patient } = await createPatient(request, { weightKg: 10, notes: [11, 12.5] });
  expect(owner.country).toBe('NL');
  await page.goto(`/patients/${patient.id}`);
  const region = page.getByRole('region', { name: 'Weight chart' });
  await expect(region.getByRole('heading', { name: 'Weight history' })).toBeVisible();
  await expect(region.getByRole('img', { name: 'Weight history chart in kg' })).toBeVisible();
  await expect(region.getByTestId('weight-point')).toHaveCount(3);
  expect(await values(page)).toEqual(['10.0', '11.0', '12.5']);
  await expect(region.getByText('Weight (kg)').first()).toBeVisible();
  await expect(region.getByRole('row')).toHaveCount(4);
  expect(await region.getByTestId('weight-gridline').count()).toBeGreaterThanOrEqual(4);
  await expect(page.getByRole('region', { name: 'Patient' }).locator('dt:text-is("Weight (kg)") + dd')).toHaveText('10');
  await shot(page, info, '01-kg-owner');
});

test('US owner sees pounds while the API keeps kilograms', async ({ page, request }, info) => {
  const { patient } = await createPatient(request, { country: 'us', weightKg: 10, notes: [11, 12.5] });
  await page.goto(`/patients/${patient.id}`);
  const region = page.getByRole('region', { name: 'Weight chart' });
  await expect(region.getByRole('img', { name: 'Weight history chart in lb' })).toBeVisible();
  await expect(region.getByTestId('weight-point')).toHaveCount(3);
  expect(await values(page)).toEqual(['22.0', '24.3', '27.6']);
  await expect(region.getByText('Weight (lb)').first()).toBeVisible();
  await expect(page.getByRole('region', { name: 'Patient' }).locator('dt:text-is("Weight (lb)") + dd')).toHaveText('22.0');
  const api = await (await request.get(`/api/patients/${patient.id}`)).json();
  expect(api.weightKg).toBe(10);
  expect(api.owner.country).toBe('US');
  const notes = await (await request.get(`/api/patients/${patient.id}/notes`)).json();
  expect(notes.map((n: { weightKg: number }) => n.weightKg).sort((a: number, b: number) => a - b)).toEqual([11, 12.5]);
  expect(JSON.stringify([api, notes])).not.toMatch(/lb|pound/i);
  await shot(page, info, '02-us-owner');
});

test('other countries (DE) see kilograms', async ({ page, request }, info) => {
  const { patient } = await createPatient(request, { country: 'DE', weightKg: 10, notes: [11] });
  await page.goto(`/patients/${patient.id}`);
  const region = page.getByRole('region', { name: 'Weight chart' });
  await expect(region.getByRole('img', { name: 'Weight history chart in kg' })).toBeVisible();
  expect(await values(page)).toEqual(['10.0', '11.0']);
  await shot(page, info, '03-de-owner');
});

test('empty state, single point and notes without weight', async ({ page, request }, info) => {
  const empty = await createPatient(request);
  await page.goto(`/patients/${empty.patient.id}`);
  const region = page.getByRole('region', { name: 'Weight chart' });
  await expect(region.getByText('No weight recorded yet')).toBeVisible();
  await expect(region.getByRole('img')).toHaveCount(0);
  await shot(page, info, '04-empty');

  const noWeightNote = await createPatient(request, { notes: [null] });
  await page.goto(`/patients/${noWeightNote.patient.id}`);
  await expect(region.getByText('No weight recorded yet')).toBeVisible();

  const single = await createPatient(request, { weightKg: 7.5, notes: [null] });
  await page.goto(`/patients/${single.patient.id}`);
  await expect(region.getByTestId('weight-point')).toHaveCount(1);
  expect(await values(page)).toEqual(['7.5']);
  await shot(page, info, '05-single-point');
});

test('registering an owner with country "us" shows pounds', async ({ page, request }, info) => {
  const t = tag();
  await page.goto('/patients/new');
  await page.getByLabel('Owner name').fill(`Reg ${t}`);
  await page.getByLabel('Country (ISO code, default NL)').fill('us');
  await page.getByLabel('Patient name').fill(`Reg${t}`);
  await page.getByLabel('Species').selectOption('cat');
  await page.getByLabel('Weight (kg)').fill('10');
  await page.getByRole('button', { name: 'Register patient' }).click();
  await expect(page.getByRole('status')).toContainText(`Registered Reg${t}`);
  const rows = await (await request.get(`/api/patients?q=Reg${t}`)).json();
  const detail = await (await request.get(`/api/patients/${rows[0].id}`)).json();
  expect(detail.owner.country).toBe('US');
  await page.goto(`/patients/${rows[0].id}`);
  expect(await values(page)).toEqual(['22.0']);
  await shot(page, info, '06-register-us');
});

test('registration form rejects an invalid country inline', async ({ page }, info) => {
  await page.goto('/patients/new');
  await page.getByLabel('Owner name').fill('X');
  await page.getByLabel('Country (ISO code, default NL)').fill('1A');
  await page.getByLabel('Patient name').fill('Y');
  await page.getByLabel('Species').selectOption('dog');
  await page.getByRole('button', { name: 'Register patient' }).click();
  await expect(page.getByText('country must be a 2-letter ISO country code')).toBeVisible();
  await shot(page, info, '07-invalid-country');
});

test('API validates country and note weightKg', async ({ page, request }, info) => {
  for (const country of ['USA', '1A', '', 5]) {
    const res = await request.post('/api/owners', { data: { name: 'X', country } });
    expect(res.status()).toBe(400);
    expect((await res.json()).field).toBe('country');
  }
  const { patient } = await createPatient(request);
  const appt = await (await request.post('/api/appointments', {
    data: { patientId: patient.id, vetId: 'vet-2', start: `${new Date(Date.UTC(2032, 0, 5 + 7 * (weekSeq++ % 400))).toISOString().slice(0, 10)}T09:00:00+01:00`, durationMinutes: 30, reason: 'x' },
  })).json();
  const body = { subjective: 's', objective: 'o', assessment: 'a', plan: 'p' };
  for (const weightKg of [0, -2, '3']) {
    const res = await request.post(`/api/appointments/${appt.id}/note`, { data: { ...body, weightKg } });
    expect(res.status()).toBe(400);
    expect((await res.json()).field).toBe('weightKg');
  }
  expect((await request.post(`/api/appointments/${appt.id}/note`, { data: { ...body, weightKg: 4 } })).status()).toBe(201);
  for (const weightKg of [0, -2, '3']) {
    const res = await request.put(`/api/appointments/${appt.id}/note`, { data: { ...body, weightKg } });
    expect(res.status()).toBe(400);
    expect((await res.json()).field).toBe('weightKg');
  }
  const ok = await request.put(`/api/appointments/${appt.id}/note`, { data: { ...body, weightKg: 5 } });
  expect((await ok.json()).weightKg).toBe(5);
  // The accepted PUT value is what the page charts.
  await page.goto(`/patients/${patient.id}`);
  expect(await values(page)).toEqual(['5.0']);
  await shot(page, info, '10-api-validation');
});

test('seed data is unchanged: 5 owners, 8 patients, seed owners have a country', async ({ page, request }, info) => {
  const rows = await (await request.get('/api/patients?q=')).json();
  expect(rows.filter((r: { id: string }) => /^patient-\d$/.test(r.id))).toHaveLength(8);
  const countries = new Set<string>();
  for (let i = 1; i <= 8; i++) countries.add((await (await request.get(`/api/patients/patient-${i}`)).json()).owner.country);
  expect([...countries].sort()).toEqual(['NL', 'US']);
  await page.goto('/patients');
  await shot(page, info, '11-seed-patients');
});

test('history failure still shows the registration point', async ({ page, request }, info) => {
  const { patient } = await createPatient(request, { weightKg: 10 });
  await page.route(`**/api/patients/${patient.id}/notes`, (route) => route.fulfill({ status: 500, body: 'boom' }));
  await page.goto(`/patients/${patient.id}`);
  await expect(page.getByText('Could not load visit notes.')).toBeVisible();
  expect(await values(page)).toEqual(['10.0']);
  await shot(page, info, '08-history-failed');
});

test('at 1280x720 the chart fits without horizontal scroll', async ({ page, request }, info) => {
  const { patient } = await createPatient(request, { weightKg: 10, notes: [11, 12.5, 12] });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(`/patients/${patient.id}`);
  await expect(page.getByRole('region', { name: 'Weight chart' })).toBeInViewport();
  await expect(page.getByRole('region', { name: 'Weight chart' }).getByRole('img')).toBeInViewport({ ratio: 1 });
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
  expect(fits).toBe(true);
  await page.screenshot({ path: 'e2e/screenshots/weight-history.png' });
  await shot(page, info, '09-laptop-layout');
});

test('a vet records a visit weight in the note form and editing the text keeps it', async ({ page, request }, info) => {
  const { patient } = await createPatient(request, { country: 'US', weightKg: 10 });
  const monday = new Date(Date.UTC(2031, 0, 6 + 7 * (weekSeq++ % 400))).toISOString().slice(0, 10);
  const appt = await (await request.post('/api/appointments', {
    data: { patientId: patient.id, vetId: 'vet-1', start: `${monday}T09:00:00+01:00`, durationMinutes: 30, reason: 'weigh-in' },
  })).json();
  await page.goto(`/patients/${patient.id}`);
  await page.getByRole('button', { name: 'Add note for weigh-in' }).click();
  for (const l of ['Subjective', 'Objective', 'Assessment', 'Plan']) await page.getByLabel(l, { exact: true }).fill('x');
  await page.getByLabel('Weight (kg), optional').fill('0');
  await expect(page.getByText('weightKg must be a positive number')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save' })).toBeDisabled();
  await page.getByLabel('Weight (kg), optional').fill('12.5');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('region', { name: 'Weight chart' }).getByTestId('weight-point')).toHaveCount(2);
  expect(await values(page)).toEqual(['22.0', '27.6']);

  // Editing only the text keeps the weight and the chart point.
  await page.getByRole('button', { name: 'Edit' }).first().click();
  await expect(page.getByLabel('Weight (kg), optional')).toHaveValue('12.5');
  await page.getByLabel('Plan', { exact: true }).fill('new plan');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('(edited)')).toBeVisible();
  const notes = await (await request.get(`/api/patients/${patient.id}/notes`)).json();
  expect(notes[0].weightKg).toBe(12.5);
  expect(await values(page)).toEqual(['22.0', '27.6']);
  void appt;
  await shot(page, info, '11-note-form-weight');
});

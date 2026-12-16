import { expect, test } from '@playwright/test';
import { evidence } from './helpers';

const shot = evidence;
const PATIENT_API = '**/api/patients/patient-1';

test('list click opens /patients/:id with the patient name as heading', async ({ page }) => {
  await page.goto('/patients');
  await page.getByRole('link', { name: 'Rex' }).click();
  await expect(page).toHaveURL(/\/patients\/patient-1$/);
  await expect(page.getByRole('heading', { level: 2, name: 'Rex' })).toBeVisible();
  await shot(page, '01-list-click');
});

test('patient fields match GET /api/patients/:id', async ({ page, request }) => {
  const api = await (await request.get('/api/patients/patient-1')).json();
  await page.goto('/patients/patient-1');
  const section = page.getByRole('region', { name: 'Patient' });
  await expect(section).toBeVisible();
  const val = (label: string) => section.locator(`dt:text-is("${label}") + dd`);
  await expect(val('Species')).toHaveText(api.species);
  await expect(val('Breed')).toHaveText(api.breed);
  await expect(val('Birth date')).toHaveText(api.birthDate);
  await expect(val('Age')).toHaveText(/^\d+ yrs$/);
  await expect(val('Weight (kg)')).toHaveText(String(api.weightKg));
  await shot(page, '02-patient-fields');
});

test('owner section shows name, phone and email', async ({ page, request }) => {
  const { owner } = await (await request.get('/api/patients/patient-1')).json();
  await page.goto('/patients/patient-1');
  const section = page.getByRole('region', { name: 'Owner' });
  await expect(section.locator('dt:text-is("Name") + dd')).toHaveText(owner.name);
  await expect(section.locator('dt:text-is("Phone") + dd')).toHaveText(owner.phone);
  await expect(section.getByRole('link', { name: owner.email })).toHaveAttribute('href', `mailto:${owner.email}`);
  await shot(page, '03-owner');
});

test('Visit notes section shows the empty state', async ({ page }) => {
  // the shared store may hold notes written by other specs, so stub an empty list
  await page.route('**/api/patients/patient-1/notes', (route) => route.fulfill({ json: [] }));
  await page.goto('/patients/patient-1');
  const section = page.getByRole('region', { name: 'Visit notes' });
  await expect(section.getByRole('heading', { name: 'Visit notes' })).toBeVisible();
  await expect(section.getByText('No visit notes yet')).toBeVisible();
  await shot(page, '04-notes-empty');
});

test('Visit notes lists notes when present', async ({ page }) => {
  await page.route('**/api/patients/patient-1/notes', (route) =>
    route.fulfill({
      json: [{ id: 'n1', appointmentId: 'a1', createdAt: '2030-01-07T09:00:00Z', subjective: 'Limping', objective: 'Swollen paw', assessment: 'Sprain', plan: 'Rest', patientId: 'patient-1', vetId: 'vet-1' }],
    }),
  );
  await page.goto('/patients/patient-1');
  const section = page.getByRole('region', { name: 'Visit notes' });
  await expect(section).toContainText('Plan: Rest');
  await expect(section.getByText('No visit notes yet')).toHaveCount(0);
});

test('shows Loading... while the patient loads', async ({ page }) => {
  await page.route(PATIENT_API, async (route) => {
    await new Promise((r) => setTimeout(r, 1000));
    await route.continue();
  });
  await page.goto('/patients/patient-1');
  await expect(page.getByText('Loading...')).toBeVisible();
  await shot(page, '05-loading');
  await expect(page.getByRole('heading', { level: 2, name: 'Rex' })).toBeVisible();
  await expect(page.getByText('Loading...')).toHaveCount(0);
});

test('unknown id shows Patient not found and the link returns to /patients', async ({ page }) => {
  await page.goto('/patients/does-not-exist');
  await expect(page.getByText('Patient not found')).toBeVisible();
  await shot(page, '06-not-found');
  await page.getByRole('link', { name: 'Back to patients' }).click();
  await expect(page).toHaveURL(/\/patients$/);
});

test('API failure shows an error and Retry recovers', async ({ page }) => {
  await page.route(PATIENT_API, (route) => route.fulfill({ status: 500, body: 'boom' }));
  await page.goto('/patients/patient-1');
  await expect(page.getByRole('alert')).toContainText('Could not load patient');
  await shot(page, '07-error');
  await page.unroute(PATIENT_API);
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Rex' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('aborted request also shows the error state', async ({ page }) => {
  await page.route(PATIENT_API, (route) => route.abort());
  await page.goto('/patients/patient-1');
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
});

test('direct navigation and reload render the patient', async ({ page }) => {
  await page.goto('/patients/patient-2');
  await expect(page.getByRole('heading', { level: 2, name: 'Misty' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { level: 2, name: 'Misty' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Owner' })).toContainText('Alice Johnson');
  await shot(page, '08-reload');
});

test('at 1280x720 there is no horizontal scroll and all sections are visible', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/patients/patient-1');
  for (const name of ['Patient', 'Owner', 'Visit notes']) {
    await expect(page.getByRole('region', { name })).toBeInViewport();
  }
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
  expect(fits).toBe(true);
  await page.screenshot({ path: 'e2e/screenshots/patient-detail.png' });
  await shot(page, '09-laptop-layout');
});

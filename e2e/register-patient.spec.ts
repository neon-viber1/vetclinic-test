import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { evidence } from './helpers';

const uid = () => `${Date.now()}${Math.floor(Math.random() * 1000)}`;

async function search(request: APIRequestContext, q: string) {
  const res = await request.get(`/api/patients?q=${encodeURIComponent(q)}`);
  expect(res.status()).toBe(200);
  return (await res.json()) as Array<{ id: string; name: string; species: string; breed?: string; birthDate?: string; weightKg?: number; ownerId: string }>;
}
async function total(request: APIRequestContext) {
  return (await (await request.get('/api/patients')).json()).length as number;
}
async function fillRequired(page: Page, t: string, species = 'dog') {
  await page.getByLabel('Owner name').fill(`Owner ${t}`);
  await page.getByLabel('Patient name').fill(`Pixel ${t}`);
  await page.getByLabel('Species').selectOption(species);
}
const submit = (page: Page) => page.getByRole('button', { name: 'Register patient' });

test.beforeEach(async ({ page }) => {
  await page.goto('/patients');
  await page.getByRole('link', { name: 'Register new patient' }).click();
});

test('Patients page links to the form with all labelled fields', async ({ page }) => {
  await expect(page).toHaveURL(/\/patients\/new$/);
  for (const l of ['Owner name', 'Phone', 'Email', 'Patient name', 'Species', 'Breed', 'Birth date', 'Weight (kg)']) {
    await expect(page.getByLabel(l)).toBeVisible();
  }
  await expect(page.getByLabel('Species').locator('option')).toHaveText(['Select species', 'dog', 'cat', 'rabbit', 'bird', 'other']);
  for (const l of ['Owner name', 'Patient name', 'Species']) await expect(page.getByLabel(l)).toHaveAttribute('aria-required', 'true');
  await evidence(page, 'reg-01-form');
});

test('registers a patient with all fields and shows confirmation', async ({ page, request }) => {
  const t = uid();
  await page.getByLabel('Owner name').fill(`Test Owner ${t}`);
  await page.getByLabel('Phone').fill('555-0199');
  await page.getByLabel('Email').fill('owner@example.com');
  await page.getByLabel('Patient name').fill(`Pixel ${t}`);
  await page.getByLabel('Species').selectOption('cat');
  await page.getByLabel('Breed').fill('Tabby');
  await page.getByLabel('Birth date').fill('2021-04-02');
  await page.getByLabel('Weight (kg)').fill('4.5');
  await submit(page).click();
  const status = page.getByRole('status');
  await expect(status).toHaveText(`Registered Pixel ${t} (owner: Test Owner ${t})`);
  await expect(status).toBeFocused();
  await evidence(page, 'reg-02-confirmation');

  const found = await search(request, t);
  expect(found).toHaveLength(1);
  const detail = await (await request.get(`/api/patients/${found[0].id}`)).json();
  expect(detail).toMatchObject({
    name: `Pixel ${t}`, species: 'cat', breed: 'Tabby', birthDate: '2021-04-02', weightKg: 4.5,
    owner: { name: `Test Owner ${t}`, phone: '555-0199', email: 'owner@example.com' },
  });
  // searchable by owner name too
  expect(await search(request, `Test Owner ${t}`)).toHaveLength(1);
});

test('registers with only the required fields', async ({ page, request }) => {
  const t = uid();
  await fillRequired(page, t, 'rabbit');
  await submit(page).click();
  await expect(page.getByRole('status')).toHaveText(`Registered Pixel ${t} (owner: Owner ${t})`);
  const found = await search(request, t);
  expect(found).toHaveLength(1);
  expect(found[0].species).toBe('rabbit');
});

test('empty submit shows inline errors, focuses first invalid field and creates nothing', async ({ page, request }) => {
  const before = await total(request);
  let posts = 0;
  page.on('request', (r) => { if (r.method() === 'POST' && r.url().includes('/api/')) posts++; });
  await submit(page).click();
  for (const [label, id] of [['Owner name', 'f-ownerName'], ['Patient name', 'f-patientName'], ['Species', 'f-species']]) {
    const f = page.getByLabel(label);
    await expect(f).toHaveAttribute('aria-invalid', 'true');
    await expect(f).toHaveAttribute('aria-describedby', `${id}-error`);
    await expect(page.locator(`#${id}-error`)).toBeVisible();
  }
  await expect(page.locator('#f-ownerName-error')).toHaveText('name is required');
  await expect(page.getByLabel('Owner name')).toBeFocused();
  expect(posts).toBe(0);
  expect(await total(request)).toBe(before);
  await evidence(page, 'reg-03-errors');
});

test('invalid email, future birth date and non-positive weight show field errors', async ({ page, request }) => {
  const before = await total(request);
  await fillRequired(page, uid());
  await page.getByLabel('Email').fill('not-an-email');
  const future = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  await page.getByLabel('Birth date').fill(future);
  await page.getByLabel('Weight (kg)').fill('0');
  await submit(page).click();
  await expect(page.locator('#f-email-error')).toHaveText('email must be a valid email address');
  await expect(page.locator('#f-birthDate-error')).toHaveText('birthDate must not be in the future');
  await expect(page.locator('#f-weightKg-error')).toHaveText('weightKg must be a positive number');
  await expect(page.getByLabel('Email')).toBeFocused();
  await page.getByLabel('Weight (kg)').fill('-1');
  await submit(page).click();
  await expect(page.locator('#f-weightKg-error')).toHaveText('weightKg must be a positive number');
  expect(await total(request)).toBe(before);
});

for (const species of ['dog', 'cat', 'rabbit', 'bird', 'other']) {
  test(`species ${species} can be selected and saved`, async ({ page, request }) => {
    const t = uid();
    await fillRequired(page, t, species);
    await submit(page).click();
    await expect(page.getByRole('status')).toBeVisible();
    expect((await search(request, t))[0].species).toBe(species);
  });
}

test('server failure shows an alert, keeps values, and retry reuses the owner', async ({ page, request }) => {
  const t = uid();
  await fillRequired(page, t);
  await page.getByLabel('Breed').fill('Mixed');
  let ownerPosts = 0;
  page.on('request', (r) => { if (r.method() === 'POST' && r.url().endsWith('/api/owners')) ownerPosts++; });
  await page.route('**/api/patients', (route) =>
    route.request().method() === 'POST' ? route.fulfill({ status: 500, json: { error: 'boom' } }) : route.continue());
  await submit(page).click();
  await expect(page.getByRole('alert')).toHaveText('Could not register the patient. Please try again.');
  await expect(page.getByLabel('Owner name')).toHaveValue(`Owner ${t}`);
  await expect(page.getByLabel('Breed')).toHaveValue('Mixed');
  await expect(submit(page)).toBeEnabled();
  await evidence(page, 'reg-04-server-error');

  await page.unroute('**/api/patients');
  await submit(page).click();
  await expect(page.getByRole('status')).toBeVisible();
  // the failed first attempt created the owner; the retry reused it
  expect(ownerPosts).toBe(1);
  const found = await search(request, `Owner ${t}`);
  expect(found).toHaveLength(1);
  expect(new Set(found.map((p) => p.ownerId)).size).toBe(1);
});

test('double click creates exactly one owner and one patient', async ({ page, request }) => {
  const t = uid();
  await fillRequired(page, t);
  const posts: string[] = [];
  page.on('request', (r) => { if (r.method() === 'POST') posts.push(new URL(r.url()).pathname); });
  await page.route('**/api/owners', async (route) => { await new Promise((r) => setTimeout(r, 300)); await route.continue(); });
  await submit(page).dblclick();
  await expect(page.getByRole('status')).toBeVisible();
  expect(posts.filter((p) => p === '/api/owners')).toHaveLength(1);
  expect(posts.filter((p) => p === '/api/patients')).toHaveLength(1);
  expect(await search(request, t)).toHaveLength(1);
});

test('Register another patient resets the form', async ({ page }) => {
  await fillRequired(page, uid());
  await submit(page).click();
  await page.getByRole('button', { name: 'Register another patient' }).click();
  await expect(page.getByLabel('Owner name')).toHaveValue('');
  await expect(page.getByLabel('Species')).toHaveValue('');
  await expect(page.getByRole('status')).toHaveCount(0);
  await evidence(page, 'reg-05-reset');
});

test('form can be completed and submitted with the keyboard only', async ({ page, request }) => {
  const t = uid();
  await page.getByLabel('Owner name').focus();
  await page.keyboard.type(`Owner ${t}`);
  await page.keyboard.press('Tab'); // phone
  await page.keyboard.press('Tab'); // email
  await page.keyboard.press('Tab'); // patient name
  await page.keyboard.type(`Pixel ${t}`);
  await page.keyboard.press('Tab'); // species
  await page.keyboard.type('bird');
  // breed, birth date (several segments) and weight are optional: tab on to the submit button
  for (let i = 0; i < 12; i++) {
    if (await submit(page).evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press('Tab');
  }
  await expect(submit(page)).toBeFocused();
  await page.keyboard.press('Enter');
  const status = page.getByRole('status');
  await expect(status).toHaveText(`Registered Pixel ${t} (owner: Owner ${t})`);
  expect((await search(request, t))[0].species).toBe('bird');
});

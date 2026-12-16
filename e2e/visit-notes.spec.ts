import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { evidence } from './helpers';

const TZ = 'Europe/Amsterdam';
const DAY = 86_400_000;
const PATIENT = 'patient-1';
const TEXT = { subjective: 'Limping since Monday', objective: 'Swollen left paw', assessment: 'Mild sprain', plan: 'Rest for a week' };

let counter = 0;
const tag = () => `vn-${Date.now().toString(36)}-${counter++}-${Math.random().toString(36).slice(2, 6)}`;

async function shot(page: Page, name: string) {
  const dir = process.env.TEST_CASE_SCREENSHOT_DIR;
  if (dir) await page.screenshot({ path: `${dir}/${name}.png` });
  await evidence(page, name);
}

// Far-future Monday-Saturday clinic-hour starts, so reminders (next 48h) are not affected.
// The in-memory store is shared with other specs: retry on 409 until the vet is free.
async function seed(request: APIRequestContext, reason: string, status?: 'completed' | 'cancelled') {
  const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, weekday: 'short', hour: '2-digit', hour12: false });
  const base = Math.ceil(Date.now() / 3_600_000) * 3_600_000 + (200 + Math.floor(Math.random() * 400)) * DAY;
  for (let h = 0; h < 24 * 60; h++) {
    const d = new Date(base + h * 3_600_000);
    const p = Object.fromEntries(fmt.formatToParts(d).map((x) => [x.type, x.value]));
    if (p.weekday === 'Sun' || Number(p.hour) < 8 || Number(p.hour) > 16) continue;
    const res = await request.post('/api/appointments', {
      data: { patientId: PATIENT, vetId: 'vet-2', start: d.toISOString(), durationMinutes: 30, reason },
    });
    if (res.status() === 409) continue;
    expect(res.status()).toBe(201);
    const { id } = (await res.json()) as { id: string };
    if (status) expect((await request.patch(`/api/appointments/${id}/status`, { data: { status } })).ok()).toBe(true);
    return id;
  }
  throw new Error('no free slot');
}

async function addNoteViaApi(request: APIRequestContext, id: string, plan: string) {
  const res = await request.post(`/api/appointments/${id}/note`, { data: { ...TEXT, plan } });
  expect(res.status()).toBe(201);
  return (await res.json()) as { id: string };
}

const region = (page: Page) => page.getByRole('region', { name: 'Visit notes' });
const noteItem = (page: Page, plan: string) => region(page).getByTestId('visit-note').filter({ hasText: plan });
const apptRow = (page: Page, reason: string) => region(page).getByTestId('appointment-row').filter({ hasText: reason });

async function fillForm(page: Page, plan = TEXT.plan) {
  const form = page.getByRole('form', { name: 'Visit note form' });
  await form.getByLabel('Subjective').fill(TEXT.subjective);
  await form.getByLabel('Objective').fill(TEXT.objective);
  await form.getByLabel('Assessment').fill(TEXT.assessment);
  await form.getByLabel('Plan').fill(plan);
  return form;
}

test('AC1: notes are listed newest first with date, vet and plan', async ({ page, request }) => {
  const t = tag();
  const older = await seed(request, `${t}-a`);
  const newer = await seed(request, `${t}-b`);
  await addNoteViaApi(request, older, `${t}-plan-older`);
  await new Promise((r) => setTimeout(r, 20));
  await addNoteViaApi(request, newer, `${t}-plan-newer`);

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(`/patients/${PATIENT}`);
  await expect(region(page).getByRole('heading', { name: 'Visit notes' })).toBeVisible();
  const items = region(page).getByTestId('visit-note');
  await expect(noteItem(page, `${t}-plan-newer`)).toBeVisible();
  const texts = await items.allInnerTexts();
  const iNew = texts.findIndex((x) => x.includes(`${t}-plan-newer`));
  const iOld = texts.findIndex((x) => x.includes(`${t}-plan-older`));
  expect(iNew).toBeGreaterThanOrEqual(0);
  expect(iNew).toBeLessThan(iOld);
  await expect(noteItem(page, `${t}-plan-newer`)).toContainText(/\d{1,2} \w{3} \d{4}/);
  await expect(noteItem(page, `${t}-plan-newer`)).toContainText('Dr. ');
  // collapsed: only the plan is visible
  await expect(noteItem(page, `${t}-plan-newer`)).not.toContainText(TEXT.subjective);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.screenshot({ path: 'e2e/screenshots/visit-notes.png' });
  await shot(page, 'vn-01-list');
});

test('AC2: expanding a note shows all four sections, collapsing hides them', async ({ page, request }) => {
  const t = tag();
  await addNoteViaApi(request, await seed(request, t), `${t}-plan`);
  await page.goto(`/patients/${PATIENT}`);
  const item = noteItem(page, `${t}-plan`);
  await item.getByRole('button', { name: 'Expand' }).click();
  await expect(item.getByRole('button', { name: 'Collapse' })).toHaveAttribute('aria-expanded', 'true');
  for (const [label, text] of [['Subjective', TEXT.subjective], ['Objective', TEXT.objective], ['Assessment', TEXT.assessment], ['Plan', `${t}-plan`]]) {
    await expect(item.locator(`dt:text-is("${label}") + dd`)).toHaveText(text);
  }
  await shot(page, 'vn-02-expanded');
  await item.getByRole('button', { name: 'Collapse' }).click();
  await expect(item.getByText(TEXT.subjective)).toHaveCount(0);
  await expect(item.getByRole('button', { name: 'Expand' })).toHaveAttribute('aria-expanded', 'false');
});

test('AC3: Add note availability, four text areas, Save gating and N/4000 counter', async ({ page, request }) => {
  const t = tag();
  await seed(request, `${t}-sched`);
  await seed(request, `${t}-done`, 'completed');
  await seed(request, `${t}-cancel`, 'cancelled');
  const withNote = await seed(request, `${t}-noted`);
  await addNoteViaApi(request, withNote, `${t}-plan`);

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(`/patients/${PATIENT}`);
  await expect(apptRow(page, `${t}-sched`).getByRole('button', { name: 'Add note' })).toBeVisible();
  await expect(apptRow(page, `${t}-done`).getByRole('button', { name: 'Add note' })).toBeVisible();
  await expect(apptRow(page, `${t}-cancel`)).toBeVisible();
  await expect(apptRow(page, `${t}-cancel`).getByRole('button', { name: 'Add note' })).toHaveCount(0);
  await expect(apptRow(page, `${t}-noted`).getByRole('button', { name: 'Add note' })).toHaveCount(0);

  await apptRow(page, `${t}-done`).getByRole('button', { name: 'Add note' }).click();
  const form = page.getByRole('form', { name: 'Visit note form' });
  await expect(form.getByRole('textbox')).toHaveCount(4);
  const save = form.getByRole('button', { name: 'Save' });
  await expect(save).toBeDisabled();
  for (const l of ['Subjective', 'Objective', 'Assessment']) {
    await form.getByLabel(l).fill('text');
    await expect(save).toBeDisabled();
  }
  await form.getByLabel('Plan').fill('    ');
  await expect(save).toBeDisabled();
  await form.getByLabel('Plan').fill('12345');
  await expect(form.getByTestId('count-plan')).toHaveText('5/4000');
  await expect(form.getByTestId('count-subjective')).toHaveText('4/4000');
  await expect(save).toBeEnabled();
  await form.getByLabel('Plan').fill('x'.repeat(4000));
  await expect(form.getByTestId('count-plan')).toHaveText('4000/4000');
  await expect(save).toBeEnabled();
  await form.getByLabel('Plan').fill('12345');
  await shot(page, 'vn-03-form');
  await page.screenshot({ path: 'e2e/screenshots/visit-notes-form.png' });
  await form.getByRole('button', { name: 'Cancel' }).click();
  await expect(form).toHaveCount(0);
});

test('AC4: saving adds the note at the top without a reload and completes the appointment', async ({ page, request }) => {
  const t = tag();
  const id = await seed(request, t);
  await page.goto(`/patients/${PATIENT}`);
  await page.evaluate(() => { (window as unknown as { __marker: number }).__marker = 1; });
  await expect(apptRow(page, t).getByTestId('appt-status')).toHaveText('scheduled');
  await apptRow(page, t).getByRole('button', { name: 'Add note' }).click();
  await fillForm(page, `${t}-plan`);
  await page.getByRole('form', { name: 'Visit note form' }).getByRole('button', { name: 'Save' }).click();

  await expect(region(page).getByTestId('visit-note').first()).toContainText(`${t}-plan`);
  await expect(apptRow(page, t).getByTestId('appt-status')).toHaveText('completed');
  await expect(apptRow(page, t).getByRole('button', { name: 'Add note' })).toHaveCount(0);
  await expect(page.getByRole('form', { name: 'Visit note form' })).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __marker?: number }).__marker)).toBe(1);
  await shot(page, 'vn-04-saved');

  const notes = (await (await request.get(`/api/patients/${PATIENT}/notes`)).json()) as { appointmentId: string; plan: string }[];
  expect(notes[0]).toMatchObject({ appointmentId: id, plan: `${t}-plan` });
  const appts = (await (await request.get('/api/appointments')).json()) as { id: string; status: string }[];
  expect(appts.find((a) => a.id === id)?.status).toBe('completed');
});

test('AC5: a note can be edited and shows an edited label that persists', async ({ page, request }) => {
  const t = tag();
  const id = await seed(request, t);
  await addNoteViaApi(request, id, `${t}-plan`);
  await page.goto(`/patients/${PATIENT}`);
  const item = noteItem(page, `${t}-plan`);
  await expect(item).not.toContainText('edited');
  await item.getByRole('button', { name: 'Edit' }).click();
  const form = page.getByRole('form', { name: 'Visit note form' });
  await expect(form.getByLabel('Subjective')).toHaveValue(TEXT.subjective);
  await form.getByLabel('Plan').fill(`${t}-plan-v2`);
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(noteItem(page, `${t}-plan-v2`)).toContainText('edited');
  await expect(form).toHaveCount(0);
  await shot(page, 'vn-05-edited');
  await page.screenshot({ path: 'e2e/screenshots/visit-notes-edited.png' });

  await page.reload();
  await expect(noteItem(page, `${t}-plan-v2`)).toContainText('edited');
  const notes = (await (await request.get(`/api/patients/${PATIENT}/notes`)).json()) as { appointmentId: string; plan: string; updatedAt?: string }[];
  const n = notes.find((x) => x.appointmentId === id);
  expect(n?.plan).toBe(`${t}-plan-v2`);
  expect(n?.updatedAt).toBeTruthy();
});

test('AC6: a failed save shows an alert and keeps the entered text, then can be retried', async ({ page, request }) => {
  const t = tag();
  await seed(request, t);
  await page.goto(`/patients/${PATIENT}`);
  await apptRow(page, t).getByRole('button', { name: 'Add note' }).click();
  const form = await fillForm(page, `${t}-plan`);
  await page.route('**/api/appointments/*/note', (route) =>
    route.fulfill({ status: 500, json: { message: 'Something broke' } }));
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form.getByRole('alert')).toContainText('Something broke');
  await expect(form.getByLabel('Plan')).toHaveValue(`${t}-plan`);
  await expect(form.getByLabel('Subjective')).toHaveValue(TEXT.subjective);
  await expect(noteItem(page, `${t}-plan`)).toHaveCount(0);
  await shot(page, 'vn-06-error');
  await page.unroute('**/api/appointments/*/note');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(noteItem(page, `${t}-plan`)).toBeVisible();
});

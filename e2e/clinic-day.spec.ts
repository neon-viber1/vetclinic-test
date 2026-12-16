import { expect, test, type APIRequestContext, type Page, type TestInfo } from '@playwright/test';
import { evidence } from './helpers';

const TZ = 'Europe/Amsterdam';
const SHOTS = 'e2e/screenshots';

/** Clinic-local calendar date (YYYY-MM-DD) for an instant. */
export function clinicDate(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

/** Next working day (Mon-Sat clinic days): tomorrow, or Monday when tomorrow is a Sunday. */
export function nextWorkingDay(now: Date): string {
  const [y, m, d] = clinicDate(now).split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + 1));
  if (t.getUTCDay() === 0) t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString().slice(0, 10);
}

test('next working day skips Sunday', () => {
  expect(nextWorkingDay(new Date('2026-12-19T10:00:00+01:00'))).toBe('2026-12-21'); // Saturday -> Monday
  expect(nextWorkingDay(new Date('2026-12-16T10:00:00+01:00'))).toBe('2026-12-17'); // Wednesday -> Thursday
  expect(nextWorkingDay(new Date('2026-12-20T10:00:00+01:00'))).toBe('2026-12-21'); // Sunday -> Monday
  expect(nextWorkingDay(new Date('2026-12-18T23:30:00+01:00'))).toBe('2026-12-19'); // Friday late -> Saturday
});

async function shot(page: Page, testInfo: TestInfo, n: number, name: string) {
  const nn = String(n).padStart(2, '0');
  const path = `${SHOTS}/clinic-day-${nn}-${name}.png`;
  await page.screenshot({ fullPage: true, path });
  await testInfo.attach(`clinic-day-${nn}-${name}`, { path, contentType: 'image/png' });
  await evidence(page, `clinic-day-${nn}-${name}`);
}

test('clinic day: register, book, visit note, cancel, invoice', async ({ page, request }, testInfo) => {
  test.setTimeout(90_000);
  const tag = `cd-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const created: string[] = [];
  const day = nextWorkingDay(new Date());
  await page.setViewportSize({ width: 1280, height: 800 });

  try {
    // 1. Register a new patient
    let patientId = '';
    await test.step('register patient', async () => {
      await page.goto('/patients');
      await page.getByRole('link', { name: 'Register new patient' }).click();
      await page.getByLabel('Owner name').fill(`Owner ${tag}`);
      await page.getByLabel('Phone').fill('555-0100');
      await page.getByLabel('Patient name').fill(`Pip ${tag}`);
      await page.getByLabel('Species').selectOption('cat');
      await page.getByLabel('Breed').fill('Tabby');
      await page.getByRole('button', { name: 'Register patient' }).click();
      await expect(page.getByRole('status')).toHaveText(`Registered Pip ${tag} (owner: Owner ${tag})`);
      const found = (await (await request.get(`/api/patients?q=${tag}`)).json()) as Array<{ id: string }>;
      expect(found).toHaveLength(1);
      patientId = found[0].id;
      await shot(page, testInfo, 1, 'register-patient');
    });

    // 2. Book an appointment on the next working day
    const reasonA = `${tag} checkup`;
    let apptA = '';
    await test.step('book appointment', async () => {
      await page.goto('/appointments');
      await page.getByRole('button', { name: 'Book appointment' }).click();
      const dialog = page.getByTestId('book-dialog');
      await dialog.getByTestId('book-patient-search').fill(tag);
      await dialog.getByTestId('book-patient').selectOption({ label: `Pip ${tag}` });
      await dialog.getByTestId('book-date').fill(day);
      await dialog.getByTestId('book-reason').fill(reasonA);
      await expect(dialog.getByTestId('book-walkin')).not.toBeChecked();
      // The store is shared: try other vets/times when a slot is taken (409).
      let booked = false;
      outer: for (const time of ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '14:00', '14:30']) {
        for (const vet of ['vet-1', 'vet-2', 'vet-3']) {
          await dialog.getByTestId('book-vet').selectOption(vet);
          await dialog.getByTestId('book-time').selectOption(time);
          await dialog.getByTestId('book-submit').click();
          const closed = await dialog.waitFor({ state: 'hidden', timeout: 3000 }).then(() => true, () => false);
          if (closed) { booked = true; break outer; }
          await expect(dialog.getByTestId('book-error')).toBeVisible();
        }
      }
      expect(booked).toBe(true);
      const list = (await (await request.get(`/api/appointments?from=${day}T00:00:00Z&to=${day}T23:59:59Z`)).json()) as Array<{ id: string; reason: string; start: string; patientId: string }>;
      const mine = list.find((a) => a.reason === reasonA)!;
      expect(mine.patientId).toBe(patientId);
      apptA = mine.id;
      expect(clinicDate(new Date(mine.start))).toBe(day);
      await expect(page.getByTestId(`appt-${apptA}`)).toBeVisible();
      await expect(page.getByTestId(`appt-${apptA}`)).toContainText(reasonA);
      await shot(page, testInfo, 2, 'book-appointment');
    });

    // A second appointment (different vet/slot, the following working day) to cancel later.
    const reasonB = `${tag} to-cancel`;
    const dayB = nextWorkingDay(new Date(`${day}T12:00:00Z`));
    const startA = (await (await request.get(`/api/appointments?from=${day}T00:00:00Z&to=${day}T23:59:59Z`)).json() as Array<{ id: string; vetId: string }>).find((a) => a.id === apptA)!;
    let apptB = '';
    for (const time of ['15:00', '15:30', '16:00', '16:30']) {
      const start = zonedIso(dayB, time);
      const res = await request.post('/api/appointments', { data: { patientId, vetId: startA.vetId === 'vet-3' ? 'vet-2' : 'vet-3', start, durationMinutes: 30, reason: reasonB } });
      if (res.status() === 409) continue;
      expect(res.status()).toBe(201);
      apptB = ((await res.json()) as { id: string }).id;
      created.push(apptB);
      break;
    }
    expect(apptB).not.toBe('');

    // 3. Write a visit note for the booked appointment
    await test.step('visit note', async () => {
      await page.goto(`/patients/${patientId}`);
      const row = page.getByTestId('appointment-row').filter({ hasText: reasonA });
      await row.getByRole('button', { name: `Add note for ${reasonA}` }).click();
      const form = page.getByRole('form', { name: 'Visit note form' });
      await form.getByLabel('Subjective').fill('Sneezing for two days');
      await form.getByLabel('Objective').fill('Mild nasal discharge, temperature normal');
      await form.getByLabel('Assessment').fill('Upper respiratory irritation');
      await form.getByLabel('Plan').fill(`Rest and fluids ${tag}`);
      await form.getByRole('button', { name: 'Save' }).click();
      const region = page.getByRole('region', { name: 'Visit notes' });
      await expect(region.getByTestId('visit-note').first()).toContainText(`Rest and fluids ${tag}`);
      await expect(page.getByTestId('appointment-row').filter({ hasText: reasonA }).getByTestId('appt-status')).toHaveText('completed');
      await shot(page, testInfo, 3, 'visit-note');
    });

    // 4. Cancel the different appointment
    await test.step('cancel appointment', async () => {
      await page.goto('/appointments');
      const block = page.getByTestId(`appt-${apptB}`);
      // The week fetch is async: give each week a moment to render before paging forward.
      for (let i = 0; i < 2; i++) {
        if (await block.waitFor({ timeout: 3000 }).then(() => true, () => false)) break;
        await page.getByRole('button', { name: 'Next week' }).click();
      }
      await expect(block).toBeVisible();
      await block.click();
      await page.getByRole('button', { name: 'Cancel appointment' }).click();
      const reason = page.getByTestId('cancel-reason');
      await reason.fill('Owner called to cancel');
      await page.getByTestId('cancel-confirm').click();
      await expect(page.getByTestId('appointment-panel')).toBeHidden();
      await expect(block).toHaveCount(0);
      const list = (await (await request.get(`/api/appointments?from=${dayB}T00:00:00Z&to=${dayB}T23:59:59Z`)).json()) as Array<{ id: string; status: string }>;
      expect(list.find((a) => a.id === apptB)?.status).toBe('cancelled');
      await shot(page, testInfo, 4, 'cancel-appointment');
    });

    // 5. Open the invoice of the completed appointment
    await test.step('open invoice', async () => {
      await page.goto(`/patients/${patientId}`);
      await page.getByTestId('appointment-row').filter({ hasText: reasonA }).getByRole('link', { name: `Invoice for ${reasonA}` }).click();
      await expect(page).toHaveURL(new RegExp(`/appointments/${apptA}/invoice$`));
      await expect(page.getByRole('heading', { name: 'Invoice' })).toBeVisible();
      await page.getByLabel(/^Item/).selectOption({ label: 'Consultation (€45.00)' });
      await page.getByLabel(/^Quantity/).fill('1');
      await page.getByRole('button', { name: 'Add line' }).click();
      await expect(page.getByTestId('invoice-total')).toHaveText('€45.00');
      await expect(page.getByTestId('invoice-vat')).toHaveText('Includes 21% VAT: €7.81');
      await shot(page, testInfo, 5, 'open-invoice');
      const dir = process.env.TEST_CASE_SCREENSHOT_DIR;
      if (dir) await page.screenshot({ path: `${dir}/01-clinic-day.png` });
    });
  } finally {
    // Leave no scheduled appointments behind for other specs (reminders, dashboard).
    for (const id of created) await request.patch(`/api/appointments/${id}/status`, { data: { status: 'cancelled' } }).catch(() => undefined);
  }
});

/** ISO instant for a clinic-local wall time on a clinic-local date. */
function zonedIso(date: string, time: string): string {
  const guess = new Date(`${date}T${time}:00Z`);
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(guess).map((p) => [p.type, p.value]));
  const diffMin = (Number(parts.hour) * 60 + Number(parts.minute)) - (Number(time.slice(0, 2)) * 60 + Number(time.slice(3)));
  return new Date(guess.getTime() - diffMin * 60_000).toISOString();
}

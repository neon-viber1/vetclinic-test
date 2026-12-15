import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { evidence } from './helpers';

const TZ = 'Europe/Amsterdam';
const DAY = 86_400_000;
const PATIENT = 'patient-1';

let counter = 0;
const tag = () => `inv-${Date.now().toString(36)}-${counter++}-${Math.random().toString(36).slice(2, 6)}`;

async function shot(page: Page, name: string) {
  const dir = process.env.TEST_CASE_SCREENSHOT_DIR;
  if (dir) await page.screenshot({ path: `${dir}/${name}.png` });
  await evidence(page, name);
}

// Far-future Monday-Saturday clinic-hour slot (keeps reminders unaffected); retry on 409 as the store is shared.
async function seed(request: APIRequestContext, reason: string, status?: 'completed' | 'cancelled') {
  const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, weekday: 'short', hour: '2-digit', hour12: false });
  const base = Math.ceil(Date.now() / 3_600_000) * 3_600_000 + (200 + Math.floor(Math.random() * 400)) * DAY;
  for (let h = 0; h < 24 * 60; h++) {
    const d = new Date(base + h * 3_600_000);
    const p = Object.fromEntries(fmt.formatToParts(d).map((x) => [x.type, x.value]));
    if (p.weekday === 'Sun' || Number(p.hour) < 8 || Number(p.hour) > 16) continue;
    const res = await request.post('/api/appointments', {
      data: { patientId: PATIENT, vetId: 'vet-3', start: d.toISOString(), durationMinutes: 30, reason },
    });
    if (res.status() === 409) continue;
    expect(res.status()).toBe(201);
    const { id } = (await res.json()) as { id: string };
    if (status) expect((await request.patch(`/api/appointments/${id}/status`, { data: { status } })).ok()).toBe(true);
    return id;
  }
  throw new Error('no free slot');
}

async function addLine(page: Page, item: string, quantity: number) {
  await page.getByLabel(/^Item/).selectOption({ label: item });
  await page.getByLabel(/^Quantity/).fill(String(quantity));
  await page.getByRole('button', { name: 'Add line' }).click();
}

const row = (page: Page, description: string) => page.getByTestId('invoice-line').filter({ hasText: description });

test('AC1: only completed appointments have an Invoice link that opens the invoice view', async ({ page, request }) => {
  const t = tag();
  const done = await seed(request, `${t}-done`, 'completed');
  await seed(request, `${t}-sched`);
  await seed(request, `${t}-canc`, 'cancelled');
  await page.goto(`/patients/${PATIENT}`);
  const item = (r: string) => page.getByTestId('appointment-row').filter({ hasText: r });
  await expect(item(`${t}-done`)).toBeVisible();
  await expect(item(`${t}-sched`)).toBeVisible();
  await expect(item(`${t}-sched`).getByRole('link', { name: /Invoice/ })).toHaveCount(0);
  await expect(item(`${t}-canc`).getByRole('link', { name: /Invoice/ })).toHaveCount(0);
  await item(`${t}-done`).getByRole('link', { name: `Invoice for ${t}-done` }).click();
  await expect(page).toHaveURL(new RegExp(`/appointments/${done}/invoice$`));
  await expect(page.getByRole('heading', { name: 'Invoice' })).toBeVisible();

  // list page: same rule
  await page.goto('/appointments/list');
  await expect(page.getByTestId(`row-${done}`).getByRole('link', { name: /Invoice/ })).toBeVisible();
  await expect(page.getByTestId(`row-${done}`)).toContainText('completed');

  // direct URL of a scheduled appointment
  const sched = await seed(request, `${t}-sched2`);
  await page.goto(`/appointments/${sched}/invoice`);
  await expect(page.getByText('Invoice is available for completed appointments only')).toBeVisible();
  await expect(page.getByTestId('invoice-line')).toHaveCount(0);
  await shot(page, '01-invoice-not-available');
});

test('AC2: line items show description, quantity and unit price from the price list', async ({ page, request }) => {
  const id = await seed(request, `${tag()}-lines`, 'completed');
  await page.goto(`/appointments/${id}/invoice`);
  await addLine(page, 'Consultation (€45.00)', 1);
  await addLine(page, 'Vaccination (€30.00)', 1);
  await addLine(page, 'Blood test (€60.00)', 1);
  await addLine(page, 'X-ray (€85.00)', 1);
  await expect(page.getByRole('columnheader', { name: 'Description' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Quantity' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Unit price' })).toBeVisible();
  const expected: [string, string][] = [['Consultation', '€45.00'], ['Vaccination', '€30.00'], ['Blood test', '€60.00'], ['X-ray', '€85.00']];
  for (const [d, price] of expected) {
    const cells = row(page, d).getByRole('cell');
    await expect(cells.nth(0)).toHaveText(d);
    await expect(cells.nth(1)).toHaveText('1');
    await expect(cells.nth(2)).toHaveText(price);
  }
  await expect(page.getByTestId('invoice-total')).toHaveText('€220.00');
  await shot(page, '02-invoice-lines');
});

test('AC3-AC5: total is tax-inclusive, shows contained VAT, in EUR with two decimals', async ({ page, request }) => {
  const id = await seed(request, `${tag()}-total`, 'completed');
  await page.goto(`/appointments/${id}/invoice`);
  await expect(page.getByTestId('invoice-total')).toHaveText('€0.00');
  await addLine(page, 'Consultation (€45.00)', 1);
  await addLine(page, 'Vaccination (€30.00)', 2);
  await expect(page.getByTestId('invoice-total')).toHaveText('€105.00');
  await expect(page.getByTestId('invoice-total')).not.toHaveText('€127.05');
  await expect(page.getByTestId('invoice-vat')).toHaveText('Includes 21% VAT: €18.22');
  await expect(row(page, 'Vaccination').getByRole('cell').nth(3)).toHaveText('€60.00');
  await row(page, 'Vaccination').getByRole('button', { name: /Remove/ }).click();
  await expect(page.getByTestId('invoice-total')).toHaveText('€45.00');
  await expect(page.getByTestId('invoice-vat')).toHaveText('Includes 21% VAT: €7.81');
  await addLine(page, 'Vaccination (€30.00)', 2);
  await expect(page.getByTestId('invoice-total')).toHaveText('€105.00');
  await shot(page, '03-invoice-total');
});

test('AC6: invoice can be printed; print media hides navigation and controls', async ({ page, request }) => {
  const id = await seed(request, `${tag()}-print`, 'completed');
  await page.addInitScript(() => {
    (window as unknown as { __printed: number }).__printed = 0;
    window.print = () => { (window as unknown as { __printed: number }).__printed++; };
  });
  await page.goto(`/appointments/${id}/invoice`);
  await addLine(page, 'Consultation (€45.00)', 1);
  await page.getByRole('button', { name: 'Print' }).click();
  expect(await page.evaluate(() => (window as unknown as { __printed: number }).__printed)).toBe(1);

  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Print' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Add line' })).toBeHidden();
  await expect(page.getByRole('button', { name: /Remove/ })).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Invoice' })).toBeVisible();
  await expect(page.getByTestId('invoice-total')).toBeVisible();
  await shot(page, '04-invoice-print');
});

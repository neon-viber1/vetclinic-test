import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { evidence } from './helpers';

const SHOT = process.env.CASE_SHOT_DIR ?? 'test-results/case-screenshots';
const TC = process.env.TC_DIR;
const HOUR = 3_600_000;
const TZ = 'Europe/Amsterdam';

// The API uses the real clock, so slots are computed from the real now.
function clinicSlots(fromH: number, toH: number): string[] {
  const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, weekday: 'short', hour: '2-digit', hour12: false });
  const base = Math.ceil(Date.now() / HOUR) * HOUR;
  const out: string[] = [];
  for (let h = fromH; h <= toH; h++) {
    const d = new Date(base + h * HOUR);
    const parts = Object.fromEntries(fmt.formatToParts(d).map((p) => [p.type, p.value]));
    const hour = Number(parts.hour);
    if (parts.weekday !== 'Sun' && hour >= 8 && hour <= 16) out.push(d.toISOString());
  }
  return out;
}

// The in-memory store is shared with other specs and retries, so try candidate starts
// (hour slots, then 5-minute steps inside the hour) until the vet has no overlap.
async function seedIn(request: APIRequestContext, region: string[], vetId: string, reason: string, patientId = 'patient-1') {
  for (const slot of region) {
    for (let m = 0; m < 60; m += 5) {
      const start = new Date(Date.parse(slot) + m * 60_000).toISOString();
      const res = await request.post('/api/appointments', { data: { patientId, vetId, start, durationMinutes: 5, reason } });
      if (res.status() === 201) return { id: ((await res.json()) as { id: string }).id, start };
      expect(res.status()).toBe(409);
    }
  }
  throw new Error('no free slot');
}

const rowText = (start: string) => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
      .formatToParts(new Date(start)).map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
};

const badge = (page: Page) => page.getByRole('navigation').getByTestId('reminders-badge');
const shot = async (page: Page, name: string) => {
  await page.screenshot({ path: `${SHOT}/${name}.png` });
  if (TC) await page.screenshot({ path: `${TC}/${name}.png` });
  await evidence(page, name);
};

async function seedThree(request: APIRequestContext, tag: string) {
  const slots = clinicSlots(1, 46);
  expect(slots.length).toBeGreaterThanOrEqual(6);
  const t = Math.floor(slots.length / 3);
  // created out of order, in three separate time regions
  const c = await seedIn(request, slots.slice(2 * t), 'vet-3', `${tag}-c`, 'patient-3');
  const a = await seedIn(request, slots.slice(0, t), 'vet-1', `${tag}-a`);
  const b = await seedIn(request, slots.slice(t, 2 * t), 'vet-2', `${tag}-b`, 'patient-2');
  return { a: a.id, b: b.id, c: c.id, starts: { a: a.start, b: b.start, c: c.start } };
}

test('AC1: card lists upcoming reminders soonest first with owner, phone, patient and start', async ({ page, request }) => {
  const { a, b, c, starts } = await seedThree(request, 'rem-ac1');
  const cancelled = (await seedIn(request, clinicSlots(1, 46), 'vet-2', 'rem-ac1-cancelled', 'patient-2')).id;
  await request.patch(`/api/appointments/${cancelled}/status`, { data: { status: 'cancelled' } });
  const farSlots = clinicSlots(60, 100);
  expect(farSlots.length).toBeGreaterThan(0);
  const farId = (await seedIn(request, farSlots, 'vet-1', 'rem-ac1-far')).id;

  const patient = (await (await request.get('/api/patients/patient-1')).json()) as { name: string; owner: { name: string; phone: string | null } };
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 2, name: 'Reminders' })).toBeVisible();
  const ours = [a, b, c];
  const order = await page.getByTestId(/^reminder-/).evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.testid!.replace('reminder-', '')));
  expect(order.filter((id) => ours.includes(id))).toEqual([a, b, c]);
  const rowA = page.getByTestId(`reminder-${a}`);
  await expect(rowA).toContainText(patient.owner.name);
  if (patient.owner.phone) await expect(rowA).toContainText(patient.owner.phone);
  await expect(rowA).toContainText(patient.name);
  await expect(rowA).toContainText(rowText(starts.a));
  await expect(page.getByTestId(`reminder-${c}`)).toContainText(rowText(starts.c));
  await expect(page.getByTestId(`reminder-${cancelled}`)).toHaveCount(0);
  await expect(page.getByTestId(`reminder-${farId}`)).toHaveCount(0);
  await shot(page, '01-reminders-list');
});

test('AC2: Mark as called shows Called, disables the button and survives a reload', async ({ page, request }) => {
  const { a, b } = await seedThree(request, 'rem-ac2');
  await page.goto('/');
  const rowA = page.getByTestId(`reminder-${a}`);
  const rowB = page.getByTestId(`reminder-${b}`);
  await rowA.getByRole('button', { name: 'Mark as called' }).click();
  await expect(rowA).toContainText('Called');
  await expect(rowA.getByRole('button', { name: 'Mark as called' })).toBeDisabled();
  await expect(rowB.getByRole('button', { name: 'Mark as called' })).toBeEnabled();
  await page.reload();
  await expect(rowA).toContainText('Called');
  await expect(rowA.getByRole('button', { name: 'Mark as called' })).toBeDisabled();
  await expect(rowB.getByRole('button', { name: 'Mark as called' })).toBeEnabled();
  await shot(page, '02-reminder-called');
});

test('AC3: nav badge counts uncalled reminders and updates without reload', async ({ page, request }) => {
  const { a } = await seedThree(request, 'rem-ac3');
  await page.goto('/');
  const buttons = page.getByRole('button', { name: 'Mark as called' });
  const enabled = () => page.locator('[data-testid^="reminder-"] button:enabled').count();
  await expect(badge(page)).toBeVisible();
  const before = Number((await badge(page).textContent())!.trim());
  expect(before).toBe(await enabled());
  expect(before).toBeGreaterThanOrEqual(3);
  await expect(page.getByRole('navigation').getByRole('link', { name: /^Appointments/ })).toContainText(String(before));
  await page.getByTestId(`reminder-${a}`).getByRole('button', { name: 'Mark as called' }).click();
  await expect(badge(page)).toHaveText(String(before - 1));
  expect(await buttons.count()).toBeGreaterThan(0);
  await page.getByRole('link', { name: /^Appointments/ }).click();
  await expect(page).toHaveURL(/\/appointments$/);
  await expect(badge(page)).toHaveText(String(before - 1));
  await shot(page, '03-badge-on-appointments');
  await page.goto('/');
  // Other specs add reminders concurrently, so compare live counts instead of a value read once.
  await expect.poll(async () => (await badge(page).textContent())?.trim() === String(await enabled())).toBe(true);
});

test('AC4: empty list shows "No reminders due" and no badge', async ({ page }) => {
  await page.route('**/api/reminders', (route) => route.fulfill({ json: [] }));
  await page.goto('/');
  await expect(page.getByTestId('reminders-empty')).toHaveText('No reminders due');
  await expect(page.locator('[data-testid^="reminder-"]')).toHaveCount(0);
  await expect(badge(page)).toHaveCount(0);
  await shot(page, '04-no-reminders');
});

import type { APIRequestContext, Page } from '@playwright/test';

// Optional extra screenshot location for test evidence (set SHOT_DIR).
export async function evidence(page: Page, name: string) {
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` });
}

const seeded: string[] = [];

// Creates an appointment and remembers it so cancelAllSeeded() can free the slot afterwards.
export async function seedAppointment(
  request: APIRequestContext,
  body: { patientId: string; vetId: string; start: string; reason: string; durationMinutes?: number },
) {
  const res = await request.post('/api/appointments', { data: { durationMinutes: 30, ...body } });
  if (res.status() !== 201) throw new Error(`seeding appointment failed: ${res.status()} ${await res.text()}`);
  const appt = (await res.json()) as { id: string };
  seeded.push(appt.id);
  return appt;
}

export async function cancelAllSeeded(request: APIRequestContext) {
  while (seeded.length) await request.patch(`/api/appointments/${seeded.pop()}/status`, { data: { status: 'cancelled' } });
}

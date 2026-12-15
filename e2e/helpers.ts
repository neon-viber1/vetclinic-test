import type { Page } from '@playwright/test';

// Optional extra screenshot location for test evidence (set SHOT_DIR).
export async function evidence(page: Page, name: string) {
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` });
}

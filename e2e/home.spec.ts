import { existsSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { evidence } from './helpers';

test('home page shows heading and nav links and saves a screenshot', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Paws & Claws Clinic' })).toBeVisible();
  const nav = page.getByRole('navigation');
  await expect(nav.getByRole('link', { name: 'Patients' })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Appointments' })).toBeVisible();
  await page.screenshot({ path: 'e2e/screenshots/home.png' });
  expect(existsSync('e2e/screenshots/home.png')).toBe(true);
  await evidence(page, '01-home');
});

test('navigation reaches placeholder pages and keeps the nav', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Patients' }).click();
  await expect(page).toHaveURL(/\/patients$/);
  await expect(page.getByRole('heading', { name: /Patients/, level: 2 })).toBeVisible();
  await page.getByRole('link', { name: 'Appointments' }).click();
  await expect(page).toHaveURL(/\/appointments$/);
  await expect(page.getByRole('heading', { name: /Appointments/, level: 2 })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Paws & Claws Clinic' })).toBeVisible();
  await evidence(page, '02-navigation');
});

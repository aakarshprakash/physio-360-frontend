import { expect, test } from '@playwright/test';
import { consolePassword, signInConsole, totp, pickOption } from './helpers';

test('every later console sign-in asks for a code from the same app', async ({ page }) => {
  const secret = await signInConsole(page); // sets the app up
  await page.getByRole('button', { name: 'Sign out' }).click();

  await consolePassword(page);
  await expect(page.getByText('Enter the code your authenticator app shows')).toBeVisible();
  await expect(page.getByTestId('totp-secret')).toHaveCount(0);
  await page.getByLabel('6-digit code').fill(totp(secret, -5)); // long expired
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page.getByRole('alert')).toContainText('That code is not right');

  await page.getByLabel('6-digit code').fill(totp(secret, 1)); // each code works once, so take the next one
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page.getByRole('heading', { name: 'Platform overview' })).toBeVisible();
});

test('SYSNAC operator provisions a new clinic', async ({ page }) => {
  await signInConsole(page);

  await page.getByRole('link', { name: 'Clinics' }).click();
  await page.getByRole('button', { name: 'New clinic' }).click();
  const dialog = page.getByRole('dialog', { name: 'Provision a new clinic' });
  await dialog.getByLabel('Clinic name').fill('Muscat Motion Physio');
  await pickOption(dialog.getByLabel('Country'), /Oman/);
  await dialog.getByLabel('Branch code').fill('MCT');
  await dialog.getByLabel('Owner name').fill('Dr. Salim');
  await dialog.getByLabel('Owner email').fill('salim@motion.test');
  await dialog.getByLabel('Owner initial password').fill('Owner@2026x');
  await dialog.getByRole('button', { name: 'Create clinic' }).click();

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Muscat Motion Physio');
  await expect(page.getByText('OM · OMR · Asia/Muscat')).toBeVisible();
});

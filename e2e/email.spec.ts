import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { expectAccessible, PASSWORD, signInClinic, signInConsole, STAFF, URLS, pickOption } from './helpers';

const emailedCode = () => [...readFileSync('../physio-360-backend/storage/logs/laravel.log', 'utf8').matchAll(/Subject: (\d{6}) is your Physio360 code/g)].at(-1)?.[1];

async function signUp(page: Page, email: string) {
  await page.goto(`${URLS.clinic}/signup`);
  await page.getByLabel('Clinic name').fill('Verified Physio');
  await page.getByLabel('Your name').fill('Dr. Verified');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Mobile number').fill('+91 98470 12345');
  await page.getByRole('textbox', { name: 'Password' }).fill(PASSWORD);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
}

test('sign-up and welcome screens have no serious accessibility problems', async ({ page }) => {
  await page.goto(`${URLS.clinic}/signup`);
  await expectAccessible(page, 'sign-up');
  await page.getByLabel('Clinic name').fill('Welcome Physio');
  await page.getByLabel('Your name').fill('Dr. Welcome');
  await page.getByLabel('Email').fill('welcome@example.test');
  await page.getByLabel('Mobile number').fill('+91 98470 12345');
  await page.getByRole('textbox', { name: 'Password' }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Show password' }).click();
  await expect(page.getByRole('textbox', { name: 'Password' })).toHaveValue(PASSWORD);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible(); // the code is in the log once this shows
  await page.getByLabel('6-digit code').fill(emailedCode()!);
  await page.getByRole('button', { name: 'Verify and continue' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome, Dr. Welcome' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toHaveCount(0); // full screen, no sidebar
  await expectAccessible(page, 'welcome');

  await page.getByRole('link', { name: /Register your first patient/ }).click();
  await expect(page).toHaveURL(/\/patients\?new=1/);
});

test('a new clinic is created only with the emailed code', async ({ page }) => {
  await signUp(page, 'verified@example.test');
  await expectAccessible(page, 'sign-up code');
  const code = emailedCode();
  expect(code).toBeTruthy();

  await page.getByLabel('6-digit code').fill(code === '000000' ? '000001' : '000000');
  await page.getByRole('button', { name: 'Verify and continue' }).click();
  await expect(page.getByRole('alert')).toBeVisible();

  await page.getByLabel('6-digit code').fill(code!);
  await page.getByRole('button', { name: 'Verify and continue' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome, Dr. Verified' })).toBeVisible();
  await page.getByRole('link', { name: 'Go to dashboard' }).click();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
});

test('sign-up looks the same for an address that already has an account', async ({ page }) => {
  const before = emailedCode();
  await signUp(page, STAFF.owner);
  expect(emailedCode()).toBe(before); // no code was sent
});

test('operator sets up, tests and removes the SYSNAC mail server', async ({ page }) => {
  await signInConsole(page);
  await page.getByRole('link', { name: 'Email' }).click();
  await expect(page.getByText('No mail server is set up')).toBeVisible();
  await expectAccessible(page, 'console email');

  await page.getByLabel('Mail server (host)').fill('127.0.0.1');
  await pickOption(page.getByLabel('Port'), '2525');
  await page.getByLabel('Username').fill('mailer');
  await page.getByRole('textbox', { name: 'Password' }).fill('not-a-real-password');
  await page.getByLabel('From address').fill('no-reply@example.test');
  await page.getByLabel('From name').fill('Physio360');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('In use.')).toBeVisible();

  // Nothing listens on that port, so the button must say what went wrong.
  await page.getByRole('button', { name: 'Send test email' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'The test email was not sent.' })).toBeVisible();

  await page.getByRole('button', { name: 'Remove' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByText('No mail server is set up')).toBeVisible();
});

test('a clinic cannot point its email at a private server', async ({ page }) => {
  await signInClinic(page);
  await page.goto(`${URLS.clinic}/settings?section=email`);
  await expect(page.getByRole('button', { name: 'Send test email' })).toBeDisabled(); // nothing saved yet
  await expectAccessible(page, 'clinic email settings');

  await page.getByLabel('Mail server (host)').fill('127.0.0.1');
  await page.getByLabel('Username').fill('clinic');
  await page.getByRole('textbox', { name: 'Password' }).fill('not-a-real-password');
  await page.getByLabel('From address').fill('hello@example.test');
  await page.getByLabel('From name').fill('Demo');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText(/not found on the internet/)).toBeVisible();
});

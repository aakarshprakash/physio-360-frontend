import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, PASSWORD, signInConsole, URLS } from './helpers';

/** Set E2E_SHOTS to a folder to keep screenshots of each screen. */
async function shot(page: Page, name: string) {
  if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/${name}.png`, fullPage: true });
}

/** Toasts are shared styling with their own timing; scan the page once they have gone. */
const toastsGone = (page: Page) => expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 15_000 });

/** A new clinic on the trial; returns the console URL of its page. */
async function provision(page: Page, name: string, email: string) {
  await page.goto(`${URLS.console}/tenants`);
  await page.getByRole('button', { name: 'New clinic' }).click();
  const dialog = page.getByRole('dialog', { name: 'Provision a new clinic' });
  await dialog.getByLabel('Clinic name').fill(name);
  await dialog.getByLabel('Branch code').fill('MAIN');
  await dialog.getByLabel('Owner name').fill('Dr. Owner');
  await dialog.getByLabel('Owner email').fill(email);
  await dialog.getByLabel('Owner initial password').fill(PASSWORD);
  await dialog.getByRole('button', { name: 'Create clinic' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
  return page.url();
}

async function signInOwner(page: Page, email: string) {
  await page.goto(`${URLS.clinic}/login`);
  await page.getByLabel('Email').fill(email);
  await page.getByRole('textbox', { name: 'Password' }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
}

test('operator sells a plan and the clinic is held to its limits', async ({ page, browser }) => {
  await signInConsole(page);

  await page.getByRole('link', { name: 'Plans' }).click();
  await page.getByRole('button', { name: 'New plan' }).click();
  const planDialog = page.getByRole('dialog', { name: 'New plan' });
  await planDialog.getByLabel('Plan name').fill('Solo');
  await planDialog.getByLabel('Monthly price').fill('999');
  await planDialog.getByLabel('Branches').fill('1');
  await planDialog.getByLabel('Staff seats').fill('1');
  await planDialog.getByRole('button', { name: 'Save plan' }).click();
  await expect(page.getByRole('row', { name: /^Solo/ })).toContainText('₹999.00 / month');
  await toastsGone(page);
  await expectAccessible(page, 'console plans');
  await shot(page, '1-plans');

  await provision(page, 'Solo Physio', 'solo@example.test');
  await page.getByRole('button', { name: 'Assign plan' }).click();
  const assign = page.getByRole('dialog', { name: 'Assign plan' });
  await assign.getByLabel('Plan').selectOption({ label: 'Solo: ₹999.00 / month' });
  await assign.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('₹999.00 / month', { exact: true })).toBeVisible(); // the new plan has loaded, so the payment form can offer its price

  await page.getByRole('button', { name: 'Record payment' }).click();
  const payment = page.getByRole('dialog', { name: 'Record payment' });
  await expect(payment.getByLabel('Amount')).toHaveValue('999.00');
  await payment.getByLabel('Method').selectOption('upi');
  await payment.getByLabel('Reference').fill('UTR-001');
  await payment.getByRole('button', { name: 'Save payment' }).click();
  await expect(page.getByRole('row', { name: /UTR-001/ })).toContainText('₹999.00');

  await page.getByRole('button', { name: 'Renew', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Renew' }).click();
  await expect(page.getByRole('cell', { name: 'renewed' })).toBeVisible();
  await toastsGone(page);
  await expectAccessible(page, 'console subscription');
  await shot(page, '2-clinic-subscription');

  await page.goto(`${URLS.console}/tenants`);
  await expect(page.getByRole('row', { name: /Solo Physio/ })).toContainText('Solo');
  await shot(page, '3-clinics');

  // The clinic sees its plan and cannot go past it.
  const clinic = await (await browser.newContext()).newPage();
  await signInOwner(clinic, 'solo@example.test');
  await clinic.goto(`${URLS.clinic}/settings?section=subscription`);
  await expect(clinic.getByRole('row', { name: /^Branches 1 1/ })).toBeVisible(); // one used, one included
  await clinic.goto(`${URLS.clinic}/settings?section=branches`);
  await clinic.getByRole('button', { name: 'Add branch' }).click();
  const branch = clinic.getByRole('dialog');
  await branch.getByLabel('Branch name').fill('Second');
  await branch.getByLabel('Code (used in invoice numbers)').fill('SEC');
  await branch.getByRole('button', { name: 'Save' }).click();
  await expect(clinic.getByText('Your Solo plan allows 1 active branch.')).toBeVisible();
  await shot(clinic, '4-limit');
});

test('a lapsed clinic is told and becomes read-only', async ({ page, browser }) => {
  await signInConsole(page);
  await provision(page, 'Lapsed Physio', 'lapsed@example.test');

  const clinic = await (await browser.newContext()).newPage();
  await signInOwner(clinic, 'lapsed@example.test');

  // A paid month that ended long ago. (A trial that ends moves to the Free plan instead.)
  await page.getByRole('button', { name: 'Assign plan' }).click();
  const assign = page.getByRole('dialog', { name: 'Assign plan' });
  const growth = await assign.getByRole('option', { name: /^Growth/ }).getAttribute('value');
  await assign.getByLabel('Plan').selectOption(growth);
  await assign.getByLabel('Start date').fill('2025-01-01');
  await assign.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('This clinic is read-only.')).toBeVisible();

  await clinic.goto(`${URLS.clinic}/settings`);
  await expect(clinic.getByText('the account is now read-only')).toBeVisible();
  await clinic.getByRole('button', { name: /save/i }).first().click();
  await expect(clinic.getByText('Your clinic\'s subscription has expired')).toBeVisible();
  await shot(clinic, '5-read-only');
  await toastsGone(clinic);
  await expectAccessible(clinic, 'clinic read-only settings');
  await shot(clinic, '5-read-only');
});

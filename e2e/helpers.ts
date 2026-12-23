import AxeBuilder from '@axe-core/playwright';
import { expect, type Locator, type Page } from '@playwright/test';
import { execSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { backendEnv, URLS } from '../playwright.config';

export const PASSWORD = 'Physio@2026';
export const STAFF = {
  owner: 'sarah@physio360.test',
  frontDesk: 'reena@physio360.test',
  accountant: 'joseph@physio360.test',
};

export { URLS };

export async function signInClinic(page: Page, email = STAFF.owner) {
  await page.goto(`${URLS.clinic}/login`);
  await page.getByLabel('Email').fill(email);
  await page.getByRole('textbox', { name: 'Password' }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
}

/** What an authenticator app shows for this key (RFC 6238), `stepsAhead` × 30 seconds from now. */
export function totp(secret: string, stepsAhead = 0): string {
  const bits = [...secret.replace(/\s/g, '')].map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + stepsAhead));
  const mac = createHmac('sha1', key).update(counter).digest();
  const offset = mac[19] & 0xf;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

export async function consolePassword(page: Page) {
  await page.goto(`${URLS.console}/login`);
  await page.getByLabel('Email').fill('admin@sysnac.test');
  await page.getByRole('textbox', { name: 'Password' }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

/** Signs in as an operator whose authenticator key was just reset. The console never shows the key (C-M2), so read it from the CLI. Returns it. */
export async function signInConsole(page: Page): Promise<string> {
  const out = execSync('php artisan platform:reset-2fa admin@sysnac.test', { cwd: '../physio-360-backend', env: { ...process.env, ...backendEnv }, encoding: 'utf8' });
  const secret = /Secret:\s*([A-Z2-7]+)/.exec(out)?.[1];
  if (!secret) throw new Error(`platform:reset-2fa printed no secret:\n${out}`);
  await page.context().clearCookies();
  await consolePassword(page);
  await page.getByLabel('6-digit code').fill(totp(secret));
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page.getByRole('heading', { name: 'Platform overview' })).toBeVisible();
  return secret;
}

export async function signInPatient(page: Page, email = 'anil.kumar@example.com') {
  await page.goto(`${URLS.patient}/login?clinic=demo`);
  await page.getByLabel('Email').fill(email);
  await page.getByRole('textbox', { name: 'Password' }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
}

/** Next Monday-Friday date (YYYY-MM-DD) at least `daysAhead` days out, in clinic time. */
export function nextWeekday(daysAhead = 2): string {
  const d = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  d.setDate(d.getDate() + daysAhead);
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** WCAG 2.1 AA scan; fails on serious or critical violations. */
export async function expectAccessible(page: Page, label: string) {
  await page.waitForLoadState('networkidle');
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const blocking = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(
    blocking.map((v) => `${v.id} (${v.impact}): ${v.help} -> ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`),
    `Accessibility violations on ${label}`,
  ).toEqual([]);
}

/** Pick an option in the searchable dropdown (it replaced the native <select>). */
export async function pickOption(trigger: Locator, option: string | RegExp): Promise<void> {
  await trigger.click();
  await trigger.page().getByRole('option', { name: option }).first().click();
}

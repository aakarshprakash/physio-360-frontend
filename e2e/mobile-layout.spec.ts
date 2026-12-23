import { devices, expect, test, type Page } from '@playwright/test';
import { PASSWORD, signInConsole, STAFF, URLS } from './helpers';

/*
 * Mobile layout regression (FIX_PLAN A1/A2) on the same real, seeded stack as the other specs.
 * iPhone 17 (402x874) and a small phone (375x667). Only Chromium is installed for Playwright here, so this
 * is Chromium with the iPhone user agent, touch and mobile viewport handling, not real WebKit.
 * Each route is checked with expect.soft so one run lists every failing route.
 */
const PHONES = [
  { name: 'iPhone 17', width: 402, height: 874 },
  { name: 'small phone', width: 375, height: 667 },
];

interface Metrics {
  scrollWidth: number;
  scrollHeight: number;
  offenders: string[];
}

/** Page size plus, for diagnosis, the outermost elements that stick out past the right edge. */
async function measure(page: Page): Promise<Metrics> {
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  return page.evaluate(() => {
    const root = document.scrollingElement ?? document.documentElement;
    const edge = document.documentElement.clientWidth + 1;
    const clipped = (el: Element) => {
      for (let e: Element | null = el; e && e !== document.body; e = e.parentElement) {
        const s = getComputedStyle(e);
        if (s.position === 'fixed' || (e !== el && s.overflowX !== 'visible')) return true;
      }
      return false;
    };
    const wide = [...document.body.querySelectorAll('*')].filter((e) => e.getBoundingClientRect().right > edge && !clipped(e));
    const offenders = wide
      .filter((e) => !wide.includes(e.parentElement as Element))
      .slice(0, 5)
      .map((e) => {
        const cls = typeof e.className === 'string' ? e.className.trim().split(/\s+/).slice(0, 3).join('.') : '';
        return `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}${cls ? `.${cls}` : ''} right=${Math.round(e.getBoundingClientRect().right)}`;
      });
    return { scrollWidth: root.scrollWidth, scrollHeight: root.scrollHeight, offenders };
  });
}

async function expectNoHorizontalOverflow(page: Page, label: string) {
  const width = page.viewportSize()!.width;
  const m = await measure(page);
  expect.soft(m.scrollWidth, `A2 ${label}: scrollWidth ${m.scrollWidth} > ${width}. Sticking out: ${m.offenders.join(' | ') || 'n/a'}`).toBeLessThanOrEqual(width + 1);
}

async function expectNoVerticalScroll(page: Page, label: string) {
  const height = page.viewportSize()!.height;
  const m = await measure(page);
  expect.soft(m.scrollHeight, `A1 ${label}: scrollHeight ${m.scrollHeight} > ${height}`).toBeLessThanOrEqual(height + 1);
}

/** Mobile-safe sign-in: the desktop helpers wait for a sidebar that a phone layout may hide. */
async function signIn(page: Page, url: string, login: string) {
  await page.goto(url);
  await page.getByLabel(/^Email/).fill(login);
  await page.getByRole('textbox', { name: 'Password' }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).not.toHaveURL(/\/login/);
  await page.waitForLoadState('networkidle');
}

for (const phone of PHONES) {
  test.describe(`mobile ${phone.name} ${phone.width}x${phone.height}`, () => {
    test.use({
      viewport: { width: phone.width, height: phone.height },
      screen: { width: phone.width, height: phone.height },
      userAgent: devices['iPhone 17'].userAgent,
      deviceScaleFactor: 3,
      isMobile: true,
      hasTouch: true,
    });

    test('the checks themselves catch overflow', async ({ page }) => {
      await page.setContent('<meta name="viewport" content="width=device-width, initial-scale=1"><div id="wide" style="width:600px;height:2000px">x</div>');
      const m = await measure(page);
      expect(m.scrollWidth).toBeGreaterThan(phone.width + 1);
      expect(m.scrollHeight).toBeGreaterThan(phone.height + 1);
      expect(m.offenders.join()).toContain('div#wide');
    });

    test('A1: sign-in pages fit without vertical scroll', async ({ page }) => {
      for (const [label, url] of [
        ['clinic login', `${URLS.clinic}/login`],
        ['clinic forgot password', `${URLS.clinic}/forgot-password`],
        ['patient login', `${URLS.patient}/login?clinic=demo`],
        ['patient activate', `${URLS.patient}/activate?clinic=demo&token=${'x'.repeat(48)}`],
        ['console login', `${URLS.console}/login`],
      ]) {
        await page.goto(url);
        await expect(page.getByRole('button').first()).toBeVisible();
        await expectNoVerticalScroll(page, label);
        await expectNoHorizontalOverflow(page, label);
      }
    });

    test('A2: clinic routes have no horizontal overflow', async ({ page }) => {
      await signIn(page, `${URLS.clinic}/login`, STAFF.owner);
      const invoices = await page.evaluate(() => fetch('/api/invoices?per_page=5', { headers: { Accept: 'application/json' } }).then((r) => r.json()));
      const invoiceId = (invoices as { data?: { id: number }[] }).data?.[0]?.id;
      expect(invoiceId, 'seeded invoice for the detail page').toBeTruthy();
      for (const path of ['/', '/patients', '/patients/1', '/appointments', '/billing', `/billing/invoices/${invoiceId}`, '/settings']) {
        await page.goto(`${URLS.clinic}${path}`);
        await expectNoHorizontalOverflow(page, `clinic ${path}`);
      }
    });

    test('A2: patient app routes have no horizontal overflow', async ({ page }) => {
      await page.goto(`${URLS.patient}/book/demo`);
      await expectNoHorizontalOverflow(page, 'public booking /book/demo');
      await signIn(page, `${URLS.patient}/login?clinic=demo`, 'anil.kumar@example.com');
      for (const path of ['/', '/invoices', '/appointments']) {
        await page.goto(`${URLS.patient}${path}`);
        await expectNoHorizontalOverflow(page, `patient ${path}`);
      }
    });

    test('A2: console routes have no horizontal overflow', async ({ page }) => {
      await signInConsole(page);
      for (const path of ['/', '/tenants']) {
        await page.goto(`${URLS.console}${path}`);
        await expectNoHorizontalOverflow(page, `console ${path}`);
      }
    });
  });
}

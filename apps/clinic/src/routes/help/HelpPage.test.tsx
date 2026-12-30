import { createI18n } from '@physio/core';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { en } from '../../i18n/en';
import { HelpPage } from './HelpPage';

const access = vi.hoisted(() => ({ permissions: [] as string[], all: false, features: true }));
vi.mock('../../lib/session', () => {
  const canAny = (...p: string[]) => access.all || p.some((x) => access.permissions.includes(x));
  return { useSession: () => ({ can: canAny, canAny, hasFeature: () => access.features }) };
});
vi.mock('../online-bookings/useOnlineBookingCount', () => ({ useOnlineBookingCount: () => ({ data: 0 }) }));

const show = () => render(<MemoryRouter><HelpPage /></MemoryRouter>);
const link = (name: string) => screen.queryByRole('link', { name, hidden: true });

beforeAll(async () => {
  await createI18n({ en, ar: async () => ({}), ml: async () => ({}) });
});
beforeEach(() => Object.assign(access, { permissions: [], all: false, features: true }));

it('has a guide for every page in the sidebar', () => {
  access.all = true;
  const { container } = show();
  expect(container.querySelectorAll('details')).toHaveLength(Object.keys(en.help.guides).length);
  expect(container.textContent).not.toContain('help.guides');
  expect(link('Open Patients')).toHaveAttribute('href', '/patients');
});

it('lists only the pages the role can open', () => {
  access.permissions = ['patients.view'];
  show();
  expect(link('Open Patients')).toBeInTheDocument();
  expect(link('Open Billing & Payments')).toBeNull();
});

it('points a plan manager to the plans for a page the plan does not include', () => {
  Object.assign(access, { all: true, features: false });
  show();
  expect(link('Open Payroll')).toBeNull();
  expect(screen.getAllByRole('link', { name: 'View plans', hidden: true })[0]).toHaveAttribute('href', '/settings?section=subscription');
});

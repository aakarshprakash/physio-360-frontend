import { formatMoney, toMinor } from '@physio/core';
import { Badge, Input, type BadgeTone } from '@physio/ui';
import { forwardRef, type InputHTMLAttributes } from 'react';

export type BillingCycle = 'monthly' | 'yearly';
export type SubscriptionState = 'none' | 'active' | 'expiring' | 'grace' | 'expired';

export interface Plan {
  id: number;
  name: string;
  code: string;
  description: string | null;
  currency_code: string;
  price_minor: number;
  annual_price_minor: number | null;
  pricing: 'flat' | 'per_user';
  billing_cycle: BillingCycle;
  max_branches: number | null;
  max_staff: number | null;
  max_patients: number | null;
  max_appointments_per_month: number | null;
  storage_mb: number | null;
  api_requests_daily: number | null;
  /** Null means every feature (plans from before entitlements). */
  features: Record<string, boolean | string> | null;
  sort_order: number;
  is_recommended: boolean;
  is_active: boolean;
  clinics_count: number;
}

export interface Addon {
  id: number;
  code: string;
  name: string;
  description: string | null;
  kind: 'quantity' | 'feature';
  unit_size: number;
  unit_label: string;
  price_minor: number;
  is_active: boolean;
}

/** Every gated feature and the levels a plan can give it. A plain on/off feature has no levels. */
export const FEATURES: { key: string; label: string; levels?: string[] }[] = [
  { key: 'patient_portal', label: 'Patient portal and app' },
  { key: 'payment_links', label: 'Payment links' },
  { key: 'packages', label: 'Packages and memberships' },
  { key: 'insurance', label: 'Insurance and claims' },
  { key: 'messaging', label: 'SMS / WhatsApp messaging' },
  { key: 'advanced_reports', label: 'Advanced reports' },
  { key: 'data_exports', label: 'Data exports', levels: ['none', 'limited', 'full'] },
  { key: 'audit_logs', label: 'Audit logs', levels: ['none', 'basic', 'advanced'] },
  { key: 'hr_payroll', label: 'HR & Payroll' },
  { key: 'priority_support', label: 'Priority support' },
  { key: 'support_sla', label: 'Support SLA' },
  { key: 'clinical_assessments', label: 'Clinical assessments', levels: ['basic', 'full'] },
  { key: 'exercise_library', label: 'Exercise library', levels: ['basic', 'full'] },
  { key: 'digital_consent', label: 'Digital consent', levels: ['basic', 'full'] },
];

export interface SubscriptionStatus {
  state: SubscriptionState;
  is_trial: boolean;
  is_free?: boolean;
  plan_name: string | null;
  ends_on: string | null;
  read_only_from: string | null;
  days_left: number | null;
  max_branches: number | null;
  max_staff: number | null;
}

/** SYSNAC bills in rupees. */
export function inr(minor: number): string {
  return formatMoney(minor, { code: 'INR', symbol: '₹', exponent: 2 });
}

export const per = (cycle: BillingCycle) => (cycle === 'monthly' ? 'month' : 'year');

/** "₹1,200 / user / month" or "₹5,000 / month". */
export const priceLabel = (p: Pick<Plan, 'price_minor' | 'pricing' | 'billing_cycle'>) =>
  `${inr(p.price_minor)} / ${p.pricing === 'per_user' ? 'user / ' : ''}${per(p.billing_cycle)}`;

export const limit = (n: number | null) => (n === null ? 'Unlimited' : String(n));

/** "2026-04-09" -> "9 Apr 2026". Date-only values must not shift with the viewer's timezone. */
export function day(value: string | null | undefined): string {
  return value ? new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`)) : '—';
}

/** Today's date (YYYY-MM-DD) where the clinic is. */
export function todayIn(timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

const STATES: Record<SubscriptionState, { label: string; tone: BadgeTone }> = {
  none: { label: 'Unrestricted', tone: 'neutral' },
  active: { label: 'Active', tone: 'success' },
  expiring: { label: 'Expiring soon', tone: 'warning' },
  grace: { label: 'Grace period', tone: 'warning' },
  expired: { label: 'Read-only', tone: 'danger' },
};

export function StateBadge({ state }: { state: SubscriptionState }) {
  return <Badge tone={STATES[state].tone}>{STATES[state].label}</Badge>;
}

/** Rupees as typed; `parseRupees` turns it into paise. */
export const RupeeInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>((props, ref) => (
  <div className="relative">
    <span aria-hidden className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-sm text-fg-subtle">₹</span>
    <Input ref={ref} inputMode="decimal" autoComplete="off" {...props} className="tabular ps-7 text-end" />
  </div>
));
RupeeInput.displayName = 'RupeeInput';

export const parseRupees = (text: string): number | null => toMinor(text, 2);

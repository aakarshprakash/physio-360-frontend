import { api, unwrap } from '@physio/api';
import { Alert, Badge, Button, Card, CardContent, CardHeader, cn, Dialog, DialogContent, Field, Input, ProgressBar, Segmented, Table, Td, Textarea, Th, toast } from '@physio/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, CreditCard, ExternalLink, Landmark, Minus, Plus, RefreshCw } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { toastError } from '../../lib/errors';
import { useFormat } from '../../lib/format';
import { SIGNUP_PLAN_KEY, useSession, type Entitlements, type Subscription } from '../../lib/session';

type Cycle = 'monthly' | 'yearly';
type Features = Record<string, boolean | string>;

interface Plan {
  id: number;
  code: string;
  name: string;
  description: string | null;
  price_minor: number;
  annual_price_minor: number | null;
  pricing: 'flat' | 'per_user';
  billing_cycle: Cycle;
  is_free: boolean;
  is_recommended: boolean;
  max_branches: number | null;
  max_staff: number | null;
  max_patients: number | null;
  max_appointments_per_month: number | null;
  storage_mb: number | null;
  api_requests_daily: number | null;
  features: Features | null;
}

interface Addon {
  code: string;
  name: string;
  description: string | null;
  kind: 'quantity' | 'feature';
  resource: string | null;
  feature: string | null;
  unit_size: number;
  unit_label: string;
  price_minor: number;
}

interface Order {
  id: number;
  kind: 'plan' | 'addons';
  plan_name: string;
  seats: number | null;
  addons: { code: string; name: string; quantity: number; amount_minor: number }[];
  amount_minor: number;
  method: 'manual' | 'online';
  status: 'pending' | 'paid' | 'rejected' | 'cancelled';
  reference: string | null;
  payment_url: string | null;
  review_note: string | null;
  created_at: string;
}

interface Current {
  plan_id: number;
  plan_name: string;
  seats: number | null;
  price_minor: number;
  recurring_minor: number;
  addons: { code: string; name: string; quantity: number; unit_price_minor: number; amount_minor: number }[];
  billing_cycle: Cycle;
  starts_on: string;
  ends_on: string | null;
}

interface Overview {
  status: Omit<Subscription, 'usage'>;
  usage: NonNullable<Subscription['usage']>;
  entitlements: Entitlements;
  current: Current | null;
  plans: Plan[];
  addons: Addon[];
  orders: Order[];
  payment: {
    online: boolean;
    details: { account_name: string | null; bank_name: string | null; account_number: string | null; ifsc: string | null; upi_id: string | null; instructions: string | null };
  };
}

interface Quote {
  kind: 'plan' | 'addons';
  lines: { code: string; name: string; quantity: number; amount_minor: number }[];
  subtotal_minor: number;
  tax_minor: number;
  amount_minor: number;
  starts_on: string;
  ends_on: string | null;
  renewal: boolean;
}

type Target = { kind: 'plan'; plan: Plan; cycle: Cycle } | { kind: 'addons' };

const KEY = ['subscription'] as const;
const ORDER_TONES = { pending: 'warning', paid: 'success', rejected: 'danger', cancelled: 'neutral' } as const;
const MB_PER_GB = 1024;
const RETURN_POLL_MS = 60_000;
const RETURN_POLL_INTERVAL_MS = 4_000;
const BYTES_PER_MB = 1_048_576;
const STORAGE_WARN_PERCENT = 80;

function useOverview() {
  return useQuery({ queryKey: KEY, queryFn: async () => (await unwrap(api.GET('/subscription'))) as unknown as { data: Overview } });
}

const size = (mb: number) => (mb >= MB_PER_GB ? `${+(mb / MB_PER_GB).toFixed(1)} GB` : `${+mb.toFixed(1)} MB`);
const isOn = (value: boolean | string | null | undefined) => value !== undefined && value !== null && value !== false && value !== 'none';

/** The clinic's SYSNAC plan: where it stands, what it uses, add-ons, and choosing and paying for a plan. */
export function SubscriptionSection() {
  const { t } = useTranslation();
  const f = useFormat();
  const queryClient = useQueryClient();
  const { refresh: refreshSession } = useSession();
  const [params, setParams] = useSearchParams();
  const { data, isLoading } = useOverview();
  const [checkout, setCheckout] = useState<Target | null>(null);
  const [cycle, setCycle] = useState<Cycle>('monthly');
  const [signupPlan, setSignupPlan] = useState(() => {
    try {
      return localStorage.getItem(SIGNUP_PLAN_KEY);
    } catch {
      return null;
    }
  });
  const forgetSignupPlan = () => {
    setSignupPlan(null);
    try {
      localStorage.removeItem(SIGNUP_PLAN_KEY);
    } catch {
      /* storage unavailable */
    }
  };
  const overview = data?.data;
  const pending = overview?.orders.find((o) => o.status === 'pending');
  const latest = overview?.orders[0];

  const checkOrder = async (id: number) => (await unwrap(api.POST('/subscription/orders/{order}/refresh', { params: { path: { order: id } } }))) as unknown as { data: Order };
  const refreshOrder = useMutation({
    // `wait`: back from the payment page the gateway may take a moment to confirm, so keep asking for up to a minute.
    mutationFn: async ({ id, wait = false }: { id: number; wait?: boolean }) => {
      const until = Date.now() + RETURN_POLL_MS;
      for (;;) {
        const result = await checkOrder(id);
        if (!wait || result.data.status !== 'pending' || Date.now() >= until) return result;
        await new Promise((resolve) => setTimeout(resolve, RETURN_POLL_INTERVAL_MS));
      }
    },
    onSuccess: async ({ data: order }) => {
      await queryClient.invalidateQueries({ queryKey: KEY });
      if (order.status === 'paid') {
        toast.success(t('subscription.paidNow', { plan: order.plan_name }));
        await refreshSession();
      } else {
        toast.info(t('subscription.notPaidYet'));
      }
    },
    onError: toastError,
  });
  const cancel = useMutation({
    mutationFn: async (id: number) => unwrap(api.POST('/subscription/orders/{order}/cancel', { params: { path: { order: id } } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: KEY }),
    onError: toastError,
  });

  // Back from the online payment page: always reload the session (a webhook may already have activated the plan),
  // and settle a still-pending online order.
  const returned = params.get('paid') === '1';
  useEffect(() => {
    if (!returned || !overview) return;
    params.delete('paid');
    setParams(params, { replace: true });
    void refreshSession();
    if (pending?.method === 'online') refreshOrder.mutate({ id: pending.id, wait: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [returned, !!overview]);

  if (isLoading || !overview) return <Card><CardContent className="py-10 text-center text-sm text-fg-muted">{t('common:loading')}</CardContent></Card>;

  const s = overview.status;
  const ent = overview.entitlements;
  const paid = !!overview.current && overview.current.price_minor > 0;
  const planLabel = s.is_trial ? t('subscription.trial') : (s.plan_name ?? t('subscription.none'));
  const stateTone = s.state === 'active' ? 'success' : s.state === 'none' ? 'neutral' : s.state === 'expired' ? 'danger' : 'warning';
  // Picked on the website before signing up; free plans need no checkout.
  const wantedPlan = signupPlan ? overview.plans.find((p) => p.code === signupPlan && !p.is_free) : undefined;

  return (
    <div className="space-y-5">
      {wantedPlan && !pending && (
        <Alert tone="info" title={t('subscription.pickedOnWebsite', { plan: wantedPlan.name })}>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => { setCheckout({ kind: 'plan', plan: wantedPlan, cycle }); forgetSignupPlan(); }}>{t('subscription.choosePlan')}</Button>
            <Button size="sm" variant="ghost" onClick={forgetSignupPlan}>{t('common:actions.close')}</Button>
          </div>
        </Alert>
      )}
      <Card>
        <CardHeader
          title={t('subscription.title')}
          description={t('subscription.subtitle')}
          action={<Badge tone={stateTone} dot>{t(`subscription.states.${s.state}`)}</Badge>}
        />
        <CardContent className="grid gap-5 md:grid-cols-[1.2fr_1fr]">
          <div>
            <p className="text-2xl font-bold tracking-tight">{planLabel}</p>
            {overview.current?.seats ? <p className="text-sm text-fg-muted">{t('subscription.seats', { count: overview.current.seats })}</p> : null}
            {s.is_free ? (
              <p className="mt-1 text-sm text-fg-muted">{t('subscription.freePlanHelp')}</p>
            ) : (
              s.ends_on && (
                <p className="mt-1 text-sm text-fg-muted">
                  {s.state === 'expired' ? t('subscription.endedOn', { date: f.local(s.ends_on) }) : t('subscription.validUntilDate', { date: f.local(s.ends_on) })}
                  {s.days_left !== null && s.days_left >= 0 && <> · {t('subscription.daysLeft', { count: s.days_left })}</>}
                </p>
              )
            )}
            {s.is_trial && <p className="mt-3 text-sm">{t('subscription.trialHelp')}</p>}
          </div>
          {paid && overview.current && (
            <div className="space-y-1 text-sm">
              <p className="text-fg-muted">{t('subscription.recurring')}</p>
              <p className="text-2xl font-bold tabular-nums">{f.money(overview.current.recurring_minor)} <span className="text-sm font-normal text-fg-muted">{t(`subscription.perCycle.${overview.current.billing_cycle}`)}</span></p>
              {overview.current.ends_on && (
                <p className="text-fg-muted">{t('subscription.nextRenewal', { date: f.local(overview.current.ends_on), amount: f.money(overview.current.recurring_minor), cycle: t(`subscription.perCycle.${overview.current.billing_cycle}`) })}</p>
              )}
              <p className="text-xs text-fg-muted">{t('subscription.beforeTax')}</p>
            </div>
          )}
        </CardContent>
      </Card>

      <UsageCard overview={overview} />

      {pending && (
        <Alert tone="info" title={pending.method === 'online' ? t('subscription.pendingOnlineTitle') : t('subscription.pendingTitle')}>
          <p>
            {t('subscription.pendingText', { plan: pending.plan_name, amount: f.money(pending.amount_minor), date: f.instant(pending.created_at, 'd MMM yyyy') })}
            {pending.reference && <> · {t('subscription.reference')}: <span className="font-mono">{pending.reference}</span></>}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {pending.method === 'online' && pending.payment_url && (
              <Button size="sm" asChild><a href={pending.payment_url}><ExternalLink />{t('subscription.completePayment')}</a></Button>
            )}
            {pending.method === 'online' && (
              <Button size="sm" variant="outline" loading={refreshOrder.isPending} onClick={() => refreshOrder.mutate({ id: pending.id })}><RefreshCw />{t('subscription.checkPayment')}</Button>
            )}
            <Button size="sm" variant="ghost" loading={cancel.isPending} onClick={() => cancel.mutate(pending.id)}>{t('subscription.cancelOrder')}</Button>
          </div>
        </Alert>
      )}
      {!pending && latest?.status === 'rejected' && <Alert tone="danger" title={t('subscription.rejectedTitle')}>{latest.review_note}</Alert>}

      <div>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-semibold">{t('subscription.choosePlan')}</h3>
          <Segmented
            label={t('subscription.billingCycle')}
            value={cycle}
            onChange={(v) => setCycle(v)}
            options={[
              { value: 'monthly' as const, label: t('subscription.monthly') },
              { value: 'yearly' as const, label: `${t('subscription.yearly')} · ${t('subscription.yearlySave')}` },
            ]}
          />
        </div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {overview.plans.map((plan) => (
            <PlanCard
              key={plan.id}
              plan={plan}
              cycle={cycle}
              current={overview.current?.plan_id === plan.id && !s.is_trial}
              disabled={!!pending}
              onChoose={() => setCheckout({ kind: 'plan', plan, cycle: plan.is_free ? 'monthly' : cycle })}
            />
          ))}
          <Card className="flex flex-col">
            <CardContent className="flex flex-1 flex-col gap-3 pt-5">
              <p className="text-lg font-semibold">{t('subscription.enterprise.title')}</p>
              <p className="text-2xl font-bold tracking-tight">{t('subscription.enterprise.price')}</p>
              <p className="text-sm text-fg-muted">{t('subscription.enterprise.text')}</p>
              <Button className="mt-auto" variant="outline" asChild><Link to="/support">{t('subscription.enterprise.cta')}</Link></Button>
            </CardContent>
          </Card>
        </div>
        {overview.plans.length === 0 && <p className="text-sm text-fg-muted">{t('subscription.noPlans')}</p>}
        <p className="mt-3 text-xs text-fg-muted">{t('subscription.beforeTax')} {t('subscription.providerNote')}</p>
      </div>

      <Card>
        <CardHeader
          title={t('subscription.addonsTitle')}
          description={paid ? t('subscription.addonsHelp') : t('subscription.addonsNeedPlan')}
          action={paid && <Button size="sm" disabled={!!pending} onClick={() => setCheckout({ kind: 'addons' })}>{t('subscription.buyAddons')}</Button>}
        />
        <CardContent className="grid gap-3 sm:grid-cols-2">
          {overview.addons.map((addon) => {
            const owned = overview.current?.addons.find((a) => a.code === addon.code);
            const included = addon.kind === 'feature' && isOn(ent.features[addon.feature ?? '']) && !owned;
            return (
              <div key={addon.code} className="rounded-xl border border-border p-3 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-semibold">{addon.name}</p>
                  {owned && <Badge tone="success">{addon.kind === 'quantity' ? `× ${owned.quantity}` : t('subscription.addonOwned')}</Badge>}
                  {included && <Badge tone="neutral">{t('subscription.addonIncluded')}</Badge>}
                </div>
                <p className="mt-1"><span className="font-bold tabular-nums">{f.money(addon.price_minor)}</span> <span className="text-fg-muted">{addon.unit_label}</span></p>
                {addon.description && <p className="mt-1 text-fg-muted">{addon.description}</p>}
              </div>
            );
          })}
        </CardContent>
      </Card>

      <Card>
        <CardHeader title={t('subscription.mobile.title')} />
        <CardContent className="space-y-1 text-sm">
          <p className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-primary" />{t('subscription.mobile.staff')}</p>
          <p className="flex gap-2">
            {isOn(ent.features.patient_portal) ? <Check className="mt-0.5 size-4 shrink-0 text-primary" /> : <Minus className="mt-0.5 size-4 shrink-0 text-fg-muted" />}
            {isOn(ent.features.patient_portal) ? t('subscription.mobile.patientOn') : t('subscription.mobile.patientOff')}
          </p>
        </CardContent>
      </Card>

      {overview.orders.length > 0 && (
        <Card>
          <CardHeader title={t('subscription.history')} />
          <div className="overflow-x-auto">
            <Table>
              <thead>
                <tr><Th>{t('subscription.date')}</Th><Th>{t('subscription.plan')}</Th><Th className="text-end">{t('subscription.amount')}</Th><Th>{t('subscription.method')}</Th><Th>{t('subscription.status')}</Th></tr>
              </thead>
              <tbody>
                {overview.orders.map((o) => (
                  <tr key={o.id}>
                    <Td>{f.instant(o.created_at, 'd MMM yyyy')}</Td>
                    <Td>
                      {o.kind === 'addons' ? t('subscription.addonsTitle') : o.plan_name}
                      {o.seats ? ` · ${t('subscription.seats', { count: o.seats })}` : ''}
                      {o.addons.length > 0 && <span className="block text-xs text-fg-muted">{o.addons.map((a) => `${a.name} × ${a.quantity}`).join(', ')}</span>}
                    </Td>
                    <Td className="text-end tabular-nums">{f.money(o.amount_minor)}</Td>
                    <Td>{t(`subscription.methods.${o.method}`)}{o.reference && <span className="block font-mono text-xs text-fg-muted">{o.reference}</span>}</Td>
                    <Td><Badge tone={ORDER_TONES[o.status]}>{t(`subscription.orderStatus.${o.status}`)}</Badge></Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        </Card>
      )}

      {checkout && <CheckoutDialog target={checkout} overview={overview} onClose={() => setCheckout(null)} />}
    </div>
  );
}

interface UsageRow {
  key: string;
  used: string;
  included: string;
  extra: string;
  percent: number | null;
}

function UsageCard({ overview }: { overview: Overview }) {
  const { t } = useTranslation();
  const { usage, entitlements: ent } = overview;
  const storageUsedMb = (usage.storage_bytes ?? 0) / BYTES_PER_MB;
  const storageLimit = ent.limits.storage_mb;
  const storagePercent = storageLimit ? Math.round((storageUsedMb / storageLimit) * 100) : 0;

  const countRow = (key: string, used: number, included: number | null | undefined, limit: number | null | undefined): UsageRow => {
    const extra = included != null && limit != null && limit > included ? limit - included : 0;
    return {
      key,
      used: String(used),
      included: included == null ? t('subscription.unlimitedValue') : String(included),
      extra: extra ? `+ ${extra}` : '—',
      percent: limit ? Math.min(100, Math.round((used / limit) * 100)) : null,
    };
  };

  const rows: UsageRow[] = [
    countRow('staff', usage.staff, ent.included.staff, ent.limits.staff),
    countRow('branches', usage.branches, ent.included.branches, ent.limits.branches),
    countRow('patients', usage.patients ?? 0, ent.included.patients, ent.limits.patients),
    countRow('appointments', usage.appointments_per_month ?? 0, ent.included.appointments_per_month, ent.limits.appointments_per_month),
    {
      key: 'storage',
      used: size(storageUsedMb),
      included: ent.included.storage_mb == null ? t('subscription.unlimitedValue') : size(ent.included.storage_mb),
      extra: storageLimit != null && ent.included.storage_mb != null && storageLimit > ent.included.storage_mb ? `+ ${size(storageLimit - ent.included.storage_mb)}` : '—',
      percent: storageLimit ? Math.min(100, storagePercent) : null,
    },
    {
      key: 'api',
      used: '—',
      included: ent.included.api_requests_daily == null ? t('subscription.unlimitedValue') : ent.included.api_requests_daily.toLocaleString(),
      extra: ent.limits.api_requests_daily != null && ent.included.api_requests_daily != null && ent.limits.api_requests_daily > ent.included.api_requests_daily ? `+ ${(ent.limits.api_requests_daily - ent.included.api_requests_daily).toLocaleString()}` : '—',
      percent: null,
    },
  ];

  return (
    <Card>
      <CardHeader title={t('subscription.usageTitle')} description={t('subscription.usageHelp')} />
      <CardContent className="space-y-3">
        {storageLimit != null && storagePercent >= 100 && <Alert tone="danger">{t('subscription.storageFull')}</Alert>}
        {storageLimit != null && storagePercent >= STORAGE_WARN_PERCENT && storagePercent < 100 && <Alert tone="warning">{t('subscription.storageNearly', { percent: storagePercent })}</Alert>}
        <div className="overflow-x-auto">
          <Table>
            <thead>
              <tr><Th>{t('subscription.resource')}</Th><Th className="text-end">{t('subscription.used')}</Th><Th className="text-end">{t('subscription.includedCol')}</Th><Th className="text-end">{t('subscription.additional')}</Th><Th className="w-40"><span className="sr-only">%</span></Th></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key}>
                  <Td>{t(`subscription.resources.${r.key}`)}</Td>
                  <Td className="text-end tabular-nums">{r.used}</Td>
                  <Td className="text-end tabular-nums">{r.included}</Td>
                  <Td className="text-end tabular-nums">{r.extra}</Td>
                  <Td>{r.percent !== null && <ProgressBar label={`${r.percent}%`} value={r.percent} />}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}

function PlanCard({ plan, cycle, current, disabled, onChoose }: { plan: Plan; cycle: Cycle; current: boolean; disabled: boolean; onChoose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const yearly = cycle === 'yearly' && plan.annual_price_minor !== null;
  const price = yearly ? plan.annual_price_minor! : plan.price_minor;
  const features = plan.features ?? {};
  const includes = [
    isOn(features.patient_portal) && 'patient_portal',
    isOn(features.payment_links) && 'payment_links',
    isOn(features.packages) && 'packages',
    isOn(features.insurance) && 'insurance',
    isOn(features.messaging) && 'messaging',
    isOn(features.advanced_reports) && 'advanced_reports',
    features.audit_logs === 'basic' && 'audit_basic',
    features.audit_logs === 'advanced' && 'audit_advanced',
  ].filter(Boolean) as string[];

  const limits = [
    plan.max_staff == null ? null : t('subscription.limits.staff', { count: plan.max_staff }),
    plan.max_branches == null ? null : t('subscription.limits.branches', { count: plan.max_branches }),
    plan.max_patients == null ? t('subscription.limits.patientsUnlimited') : t('subscription.limits.patients', { count: plan.max_patients }),
    plan.max_appointments_per_month == null ? t('subscription.limits.appointmentsUnlimited') : t('subscription.limits.appointments', { count: plan.max_appointments_per_month }),
    plan.storage_mb == null ? null : t('subscription.limits.storage', { size: size(plan.storage_mb) }),
    plan.api_requests_daily == null ? null : t('subscription.limits.api', { count: plan.api_requests_daily }),
  ].filter(Boolean) as string[];

  return (
    <Card className={cn('flex flex-col', current && 'ring-2 ring-primary', plan.is_recommended && !current && 'ring-1 ring-primary/40')}>
      <CardContent className="flex flex-1 flex-col gap-3 pt-5">
        <div className="flex items-start justify-between gap-2">
          <p className="text-lg font-semibold">{plan.name}</p>
          {current ? <Badge tone="success">{t('subscription.currentPlan')}</Badge> : plan.is_recommended && <Badge tone="info">{t('subscription.recommended')}</Badge>}
        </div>
        <p>
          <span className="text-3xl font-bold tracking-tight">{plan.is_free ? t('subscription.freePrice') : f.money(price)}</span>{' '}
          <span className="text-sm text-fg-muted">{plan.is_free ? t('subscription.forever') : t(`subscription.perCycle.${yearly ? 'yearly' : 'monthly'}`)}</span>
        </p>
        <ul className="space-y-1.5 text-sm">
          {[...limits, ...includes.map((k) => t(`subscription.includes.${k}`))].map((line) => (
            <li key={line} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-primary" />{line}</li>
          ))}
        </ul>
        {plan.description && <p className="text-sm text-fg-muted">{plan.description}</p>}
        <Button className="mt-auto" variant={current ? 'outline' : 'primary'} disabled={disabled || (current && plan.is_free)} onClick={onChoose}>
          {plan.is_free ? t('subscription.switchToFree') : current ? t('subscription.renew') : t('subscription.choose', { plan: plan.name })}
        </Button>
      </CardContent>
    </Card>
  );
}

function CheckoutDialog({ target, overview, onClose }: { target: Target; overview: Overview; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const queryClient = useQueryClient();
  const isAddons = target.kind === 'addons';
  const plan = target.kind === 'plan' ? target.plan : null;
  const current = overview.current;
  const [cycle, setCycle] = useState<Cycle>(target.kind === 'plan' ? target.cycle : (current?.billing_cycle ?? 'monthly'));
  const [method, setMethod] = useState<'manual' | 'online'>(overview.payment.online ? 'online' : 'manual');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const d = overview.payment.details;
  const hasBank = !!(d.account_number || d.upi_id);

  // Add-ons the chosen plan already includes cannot be bought again.
  const buyable = useMemo(() => overview.addons.filter((a) => !(a.kind === 'feature' && plan && isOn(plan.features?.[a.feature ?? '']))), [overview.addons, plan]);
  const [quantities, setQuantities] = useState<Record<string, number>>(() => {
    if (isAddons || !plan || plan.is_free) return {};
    // Renewing or changing plan keeps what the clinic already has.
    return Object.fromEntries((current?.addons ?? []).filter((a) => buyable.some((b) => b.code === a.code)).map((a) => [a.code, a.quantity]));
  });

  const body = useMemo(
    () => ({
      kind: isAddons ? 'addons' : 'plan',
      plan_id: plan?.id,
      billing_cycle: isAddons || plan?.is_free ? undefined : cycle,
      addons: Object.fromEntries(Object.entries(quantities).filter(([, q]) => q > 0)),
    }),
    [isAddons, plan, cycle, quantities],
  );
  const emptyTopUp = isAddons && Object.keys(body.addons).length === 0;

  const quote = useQuery({
    queryKey: ['subscription-quote', body],
    queryFn: async () => (await unwrap(api.POST('/subscription/quote', { body: body as never }))) as unknown as { data: Quote },
    enabled: !emptyTopUp,
    retry: false,
  });

  const q = quote.data?.data;
  const free = q?.amount_minor === 0;

  const place = useMutation({
    mutationFn: async () =>
      (await unwrap(api.POST('/subscription/orders', {
        body: {
          ...body,
          method,
          reference: method === 'manual' && !free ? reference.trim() : null,
          note: note.trim() || null,
          return_url: method === 'online' ? `${window.location.origin}/settings?section=subscription&paid=1` : null,
        } as never,
      }))) as unknown as { data: Order },
    onSuccess: async ({ data: order }) => {
      if (order.payment_url) {
        window.location.assign(order.payment_url);
        return;
      }
      toast.success(order.status === 'paid' ? t('subscription.paidNow', { plan: order.plan_name }) : t('subscription.submitted'));
      await queryClient.invalidateQueries({ queryKey: KEY });
      await queryClient.invalidateQueries({ queryKey: ['session'] });
      onClose();
    },
    onError: toastError,
  });

  const copy = (text: string) => void navigator.clipboard.writeText(text).then(() => toast.success(t('staff.copied')));
  const row = (label: string, value: string | null) =>
    value && (
      <div className="flex items-center justify-between gap-2 py-1">
        <span className="text-fg-muted">{label}</span>
        <span className="flex items-center gap-1 font-medium">
          <span className="font-mono">{value}</span>
          <button type="button" className="rounded p-1 text-fg-muted hover:bg-surface-3 hover:text-fg" aria-label={`${t('common:actions.copy')} ${label}`} onClick={() => copy(value)}><Copy className="size-3.5" /></button>
        </span>
      </div>
    );

  const canSubmit = !!q && !quote.isError && (free || method === 'online' || reference.trim().length >= 4);
  // A yearly term bills each add-on for twelve months.
  const unitPrice = (a: Addon) => a.price_minor * (cycle === 'yearly' && !isAddons ? 12 : 1);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        title={isAddons ? t('subscription.addonsCheckoutTitle') : t('subscription.checkoutTitle', { plan: plan!.name })}
        description={plan?.description ?? undefined}
        footer={
          <>
            <Button variant="ghost" onClick={onClose}>{t('common:actions.cancel')}</Button>
            <Button disabled={!canSubmit} loading={place.isPending} onClick={() => place.mutate()}>
              {free ? t('subscription.switchToFree') : method === 'online' ? <><CreditCard />{t('subscription.payOnline', { amount: q ? f.money(q.amount_minor) : '' })}</> : t('subscription.submitPayment')}
            </Button>
          </>
        }
      >
        <div className="space-y-5">
          {plan && !plan.is_free && plan.annual_price_minor !== null && (
            <Segmented
              label={t('subscription.billingCycle')}
              value={cycle}
              onChange={(v) => setCycle(v)}
              options={[
                { value: 'monthly' as const, label: t('subscription.monthly') },
                { value: 'yearly' as const, label: t('subscription.yearly') },
              ]}
            />
          )}

          {!plan?.is_free && (
            <div className="space-y-2">
              <p className="text-sm font-semibold">{t('subscription.addonsTitle')}</p>
              <p className="text-xs text-fg-muted">{isAddons ? t('subscription.proratedNote') : current?.addons.length ? t('subscription.renewalAddons') : t('subscription.addonsHelp')}</p>
              {buyable.map((a) => {
                const qty = quantities[a.code] ?? 0;
                const owned = current?.addons.find((x) => x.code === a.code)?.quantity ?? 0;
                const set = (n: number) => setQuantities((prev) => ({ ...prev, [a.code]: Math.max(0, n) }));
                return (
                  <div key={a.code} className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm">
                    <div>
                      <p className="font-medium">{a.name}</p>
                      <p className="text-xs text-fg-muted">{f.money(unitPrice(a))} {a.unit_label}{isAddons && owned > 0 ? ` · ${t('subscription.addonOwned')}: ${owned}` : ''}</p>
                    </div>
                    {a.kind === 'feature' ? (
                      <input type="checkbox" className="size-4" aria-label={a.name} checked={qty > 0} disabled={isAddons && owned > 0} onChange={(e) => set(e.target.checked ? 1 : 0)} />
                    ) : (
                      <div className="flex items-center gap-1">
                        <Button type="button" variant="outline" size="icon" aria-label="−" disabled={qty <= 0} onClick={() => set(qty - 1)}><Minus /></Button>
                        <span className="w-8 text-center font-semibold tabular-nums">{qty}</span>
                        <Button type="button" variant="outline" size="icon" aria-label="+" onClick={() => set(qty + 1)}><Plus /></Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <div className="rounded-xl border border-border bg-surface-2 p-4">
            {emptyTopUp ? (
              <p className="text-sm text-fg-muted">{t('subscription.addonsHelp')}</p>
            ) : quote.isError ? (
              <p className="text-sm text-danger">{(quote.error as Error).message}</p>
            ) : (
              <>
                <p className="mb-2 text-sm font-semibold">{t('subscription.lines')}</p>
                {q?.lines.map((l) => (
                  <div key={l.code} className="flex justify-between gap-3 py-0.5 text-sm"><span>{l.name}{l.code !== 'plan' && l.quantity > 1 ? ` × ${l.quantity}` : ''}</span><span className="tabular-nums">{f.money(l.amount_minor)}</span></div>
                ))}
                {q && q.tax_minor > 0 && (
                  <>
                    <div className="flex justify-between gap-3 pt-1 text-sm text-fg-muted"><span>{t('subscription.subtotal')}</span><span className="tabular-nums">{f.money(q.subtotal_minor)}</span></div>
                    <div className="flex justify-between gap-3 text-sm text-fg-muted"><span>{t('subscription.tax')}</span><span className="tabular-nums">{f.money(q.tax_minor)}</span></div>
                  </>
                )}
                <div className="mt-2 flex items-baseline justify-between gap-3 border-t border-border pt-2">
                  <span className="text-sm text-fg-muted">{t('subscription.total')}</span>
                  <span className="text-2xl font-bold tabular-nums">{q ? f.money(q.amount_minor) : '…'}</span>
                </div>
                {q && (q.ends_on ? <p className="mt-1 text-sm text-fg-muted">{t('subscription.period', { from: f.local(q.starts_on), to: f.local(q.ends_on) })}</p> : <p className="mt-1 text-sm text-fg-muted">{t('subscription.noEnd')}</p>)}
                {q && !free && q.tax_minor === 0 && <p className="mt-1 text-xs text-fg-muted">{t('subscription.beforeTax')}</p>}
              </>
            )}
          </div>

          {!free && !emptyTopUp && (
            <>
              {overview.payment.online ? (
                <Segmented
                  label={t('subscription.method')}
                  value={method}
                  onChange={(v) => setMethod(v)}
                  options={[
                    { value: 'online' as const, label: t('subscription.methods.online') },
                    { value: 'manual' as const, label: t('subscription.methods.manual') },
                  ]}
                />
              ) : (
                <p className="text-sm font-semibold">{t('subscription.methods.manual')}</p>
              )}

              {method === 'online' ? (
                <p className="text-sm text-fg-muted">{t('subscription.onlineHelp')}</p>
              ) : (
                <div className="space-y-4">
                  {hasBank ? (
                    <div className="rounded-xl border border-border p-4 text-sm">
                      <p className="mb-2 flex items-center gap-2 font-semibold"><Landmark className="size-4" />{t('subscription.payTo')}</p>
                      {row(t('subscription.upi'), d.upi_id)}
                      {row(t('subscription.accountName'), d.account_name)}
                      {row(t('subscription.bank'), d.bank_name)}
                      {row(t('subscription.accountNumber'), d.account_number)}
                      {row(t('subscription.ifsc'), d.ifsc)}
                      {d.instructions && <p className="mt-2 whitespace-pre-line text-fg-muted">{d.instructions}</p>}
                    </div>
                  ) : (
                    <Alert tone="warning">{t('subscription.noBankDetails')}</Alert>
                  )}
                  <Field label={t('subscription.referenceLabel')} hint={t('subscription.referenceHint')} required>
                    <Input value={reference} onChange={(e) => setReference(e.target.value)} maxLength={100} placeholder="e.g. 412345678901" />
                  </Field>
                  <Field label={t('subscription.noteLabel')}>
                    <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
                  </Field>
                </div>
              )}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

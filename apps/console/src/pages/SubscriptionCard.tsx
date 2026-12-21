import { api, ApiError, unwrap } from '@physio/api';
import { toMajorString } from '@physio/core';
import { Alert, Badge, Button, Card, CardContent, CardHeader, ConfirmDialog, DetailList, Dialog, DialogContent, Field, Input, Select, Skeleton, Table, Td, Th, toast } from '@physio/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { day, inr, limit, parseRupees, per, priceLabel, RupeeInput, StateBadge, todayIn, type BillingCycle, type Plan, type SubscriptionStatus } from '../billing';
import { useAddons, usePlans } from './PlansPage';

interface Term {
  id: number;
  plan_id: number;
  plan_name: string;
  price_minor: number;
  recurring_minor: number;
  addons: { code: string; name: string; quantity: number; amount_minor: number }[];
  billing_cycle: BillingCycle;
  max_branches: number | null;
  max_staff: number | null;
  max_patients: number | null;
  storage_mb: number | null;
  seats: number | null;
  starts_on: string;
  ends_on: string;
  action: 'assigned' | 'renewed' | 'changed' | 'addons';
}

interface Usage {
  branches: number;
  staff: number;
  patients?: number;
  appointments_per_month?: number;
  storage_bytes?: number;
}

const BYTES_PER_MB = 1_048_576;

interface Payment {
  id: number;
  amount_minor: number;
  paid_on: string;
  method: string;
  reference: string | null;
  notes: string | null;
  voided_at: string | null;
}

interface Billing {
  status: SubscriptionStatus;
  usage: Usage;
  current: Term | null;
  renewal: { starts_on: string; ends_on: string; price_minor: number } | null;
  history: Term[];
  payments: Payment[];
}

const METHODS: Record<string, string> = { bank_transfer: 'Bank transfer', upi: 'UPI', cash: 'Cash', cheque: 'Cheque', card: 'Card', online: 'Online (Razorpay)', other: 'Other' };

const failed = (e: unknown) => toast.error(e instanceof Error ? e.message : 'Failed');

export function SubscriptionCard({ tenantId, timezone, trialEndsOn }: { tenantId: number; timezone: string; trialEndsOn: string | null }) {
  const client = useQueryClient();
  const [dialog, setDialog] = useState<'plan' | 'payment' | null>(null);

  const { data } = useQuery({
    queryKey: ['billing', tenantId],
    queryFn: async () => (await unwrap(api.GET('/platform/tenants/{tenant}/billing', { params: { path: { tenant: tenantId } } })) as unknown as { data: Billing }).data,
  });

  const refresh = () => {
    for (const key of [['billing', tenantId], ['tenant', tenantId], ['tenants'], ['plans'], ['metrics']]) void client.invalidateQueries({ queryKey: key });
  };

  const renew = useMutation({
    mutationFn: () => unwrap(api.POST('/platform/tenants/{tenant}/subscription/renew', { params: { path: { tenant: tenantId } } })),
    onSuccess: () => {
      toast.success('Subscription renewed');
      refresh();
    },
    onError: failed,
  });

  const voidPayment = useMutation({
    mutationFn: (id: number) => unwrap(api.POST('/platform/payments/{payment}/void', { params: { path: { payment: id } } })),
    onSuccess: () => {
      toast.success('Payment voided');
      refresh();
    },
    onError: failed,
  });

  if (!data) return <Skeleton className="h-52 rounded-xl" />;

  const { status, usage, current, renewal } = data;
  const over = (used: number, max: number | null) => max !== null && used > max;

  return (
    <Card>
      <CardHeader
        title="Subscription"
        action={
          <div className="flex flex-wrap justify-end gap-2">
            <Button size="sm" variant={current ? 'outline' : 'primary'} onClick={() => setDialog('plan')}>{current ? 'Change plan' : 'Assign plan'}</Button>
            {current && renewal && (
              <ConfirmDialog
                title={`Renew ${current.plan_name}?`}
                description={`Adds ${day(renewal.starts_on)} to ${day(renewal.ends_on)} at ${inr(renewal.price_minor)}. Record the payment separately once received.`}
                confirmLabel="Renew"
                onConfirm={() => renew.mutateAsync()}
                trigger={<Button size="sm">Renew</Button>}
              />
            )}
            <Button size="sm" variant="outline" onClick={() => setDialog('payment')}>Record payment</Button>
          </div>
        }
      />
      <CardContent className="space-y-5">
        {status.state === 'expired' && <Alert tone="danger">This clinic is read-only. Renew or change the plan to restore it.</Alert>}
        {status.state === 'grace' && <Alert tone="warning">The term has ended. The clinic becomes read-only on {day(status.read_only_from)}.</Alert>}
        {(over(usage.branches, status.max_branches) || over(usage.staff, status.max_staff)) && (
          <Alert tone="warning">The clinic is above this plan's limits. Nothing is removed, but it cannot add more.</Alert>
        )}
        <DetailList
          items={[
            { label: 'Status', value: <StateBadge state={status.state} /> },
            { label: 'Plan', value: status.plan_name ?? 'No subscription (no limits, never expires)' },
            ...(current && current.price_minor > 0
              ? [
                  { label: 'Price', value: `${inr(current.price_minor)} / ${per(current.billing_cycle)}${current.seats ? ` (${current.seats} users)` : ''}` },
                  ...(current.addons.length ? [{ label: 'Add-ons', value: current.addons.map((a) => `${a.name} × ${a.quantity}`).join(', ') }, { label: 'Recurring (before tax)', value: `${inr(current.recurring_minor)} / ${per(current.billing_cycle)}` }] : []),
                  { label: 'Paid until', value: day(current.ends_on) },
                ]
              : []),
            ...(status.ends_on && !current ? [{ label: 'Trial ends', value: day(status.ends_on) }] : []),
            ...(status.read_only_from ? [{ label: 'Read-only from', value: day(status.read_only_from) }] : []),
            { label: 'Active branches', value: `${usage.branches} of ${limit(status.max_branches)}` },
            { label: 'Active staff', value: `${usage.staff} of ${limit(status.max_staff)}` },
            ...(usage.patients === undefined ? [] : [{ label: 'Active patients', value: `${usage.patients} of ${limit(current?.max_patients ?? null)}` }]),
            ...(usage.appointments_per_month === undefined ? [] : [{ label: 'Appointments this month', value: String(usage.appointments_per_month) }]),
            ...(usage.storage_bytes === undefined ? [] : [{ label: 'Storage used', value: `${+(usage.storage_bytes / BYTES_PER_MB).toFixed(1)} MB of ${current?.storage_mb == null ? 'Unlimited' : `${current.storage_mb} MB`}` }]),
          ]}
        />
        {status.is_trial && <ExtendTrial tenantId={tenantId} current={trialEndsOn} min={todayIn(timezone)} onSaved={refresh} />}

        {data.payments.length > 0 && (
          <section aria-labelledby="payments-heading">
            <h3 id="payments-heading" className="mb-2 text-sm font-semibold">Payments</h3>
            <Table>
              <thead><tr><Th>Date</Th><Th className="text-end">Amount</Th><Th>Method</Th><Th>Reference</Th><Th><span className="sr-only">Actions</span></Th></tr></thead>
              <tbody>
                {data.payments.map((p) => (
                  <tr key={p.id}>
                    <Td className="whitespace-nowrap">{day(p.paid_on)}</Td>
                    <Td className={`tabular text-end ${p.voided_at ? 'text-fg-muted line-through' : ''}`}>{inr(p.amount_minor)}</Td>
                    <Td>{METHODS[p.method] ?? p.method}</Td>
                    <Td className="text-fg-muted">{[p.reference, p.notes].filter(Boolean).join(' · ') || '—'}</Td>
                    <Td className="text-end">
                      {p.voided_at ? (
                        <Badge>Voided</Badge>
                      ) : (
                        <ConfirmDialog
                          tone="danger"
                          title="Void this payment?"
                          description={`${inr(p.amount_minor)} on ${day(p.paid_on)} stays on record, marked as entered in error.`}
                          confirmLabel="Void payment"
                          onConfirm={() => voidPayment.mutateAsync(p.id)}
                          trigger={<Button size="sm" variant="ghost">Void</Button>}
                        />
                      )}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </section>
        )}

        {data.history.length > 1 && (
          <section aria-labelledby="history-heading">
            <h3 id="history-heading" className="mb-2 text-sm font-semibold">History</h3>
            <Table>
              <thead><tr><Th>Change</Th><Th>Plan</Th><Th>Term</Th><Th className="text-end">Price</Th></tr></thead>
              <tbody>
                {data.history.map((t) => (
                  <tr key={t.id}>
                    <Td className="capitalize">{t.action}</Td>
                    <Td>{t.plan_name}</Td>
                    <Td className="whitespace-nowrap">{day(t.starts_on)} to {day(t.ends_on)}</Td>
                    <Td className="tabular text-end">{inr(t.price_minor)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </section>
        )}
      </CardContent>

      {dialog === 'plan' && <PlanAssignDialog tenantId={tenantId} today={todayIn(timezone)} current={current} onClose={() => setDialog(null)} onSaved={refresh} />}
      {dialog === 'payment' && <PaymentDialog tenantId={tenantId} today={todayIn(timezone)} amountMinor={current?.price_minor ?? null} onClose={() => setDialog(null)} onSaved={refresh} />}
    </Card>
  );
}

function ExtendTrial({ tenantId, current, min, onSaved }: { tenantId: number; current: string | null; min: string; onSaved: () => void }) {
  const [date, setDate] = useState(current ?? '');
  const save = useMutation({
    mutationFn: () => unwrap(api.PUT('/platform/tenants/{tenant}', { params: { path: { tenant: tenantId } }, body: { trial_ends_at: date } as never })),
    onSuccess: () => {
      toast.success('Trial updated');
      onSaved();
    },
    onError: failed,
  });

  return (
    <div className="flex flex-wrap items-end gap-2">
      <Field label="Trial end date" className="w-48"><Input type="date" min={min} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      <Button variant="outline" loading={save.isPending} disabled={!date || date === current} onClick={() => save.mutate()}>Update trial</Button>
    </div>
  );
}

function useFieldErrors() {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const onError = (e: unknown) => {
    if (e instanceof ApiError && e.isValidation) setErrors(Object.fromEntries(Object.entries(e.errors).map(([k, v]) => [k, v[0] ?? ''])));
    else setError(e instanceof Error ? e.message : 'Failed');
  };
  return { errors, error, onError };
}

function PlanAssignDialog({ tenantId, today, current, onClose, onSaved }: { tenantId: number; today: string; current: Term | null; onClose: () => void; onSaved: () => void }) {
  const { data: plans } = usePlans();
  const [planId, setPlanId] = useState('');
  const [startsOn, setStartsOn] = useState(today);
  const [endsOn, setEndsOn] = useState('');
  const [seats, setSeats] = useState(current?.seats ? String(current.seats) : '');
  const [cycle, setCycle] = useState<BillingCycle>('monthly');
  const [addonQty, setAddonQty] = useState<Record<string, string>>({});
  const { data: addons } = useAddons();
  const { errors, error, onError } = useFieldErrors();
  const onSale = plans?.filter((p) => p.is_active) ?? [];
  const chosen = onSale.find((p) => p.id === Number(planId));
  const perUser = chosen?.pricing === 'per_user';
  const free = !!chosen && chosen.price_minor === 0;
  const yearlyOffered = !!chosen && !free && chosen.annual_price_minor !== null;
  const purchasable = free ? [] : (addons ?? []).filter((a) => a.is_active);

  /** Changing plan mid-term usually keeps the paid-until date. */
  const choose = (id: string) => {
    setPlanId(id);
    const plan: Plan | undefined = onSale.find((p) => p.id === Number(id));
    setCycle(plan?.billing_cycle ?? 'monthly');
    setEndsOn(current && plan?.billing_cycle === current.billing_cycle && current.ends_on >= today ? current.ends_on : '');
  };

  const save = useMutation({
    mutationFn: () => {
      const quantities = Object.fromEntries(Object.entries(addonQty).filter(([, q]) => Number(q) > 0).map(([code, q]) => [code, Number(q)]));
      return unwrap(api.POST('/platform/tenants/{tenant}/subscription', {
        params: { path: { tenant: tenantId } },
        body: { plan_id: Number(planId), starts_on: startsOn || null, ends_on: free ? null : endsOn || null, seats: perUser && seats ? Number(seats) : null, billing_cycle: free ? null : cycle, addons: quantities } as never,
      }));
    },
    onSuccess: () => {
      toast.success('Plan saved');
      onSaved();
      onClose();
    },
    onError,
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={current ? 'Change plan' : 'Assign plan'} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={save.isPending} disabled={!planId} onClick={() => save.mutate()}>Save</Button></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          {error && <Alert tone="danger" className="sm:col-span-2">{error}</Alert>}
          {plans && onSale.length === 0 && <Alert tone="info" className="sm:col-span-2">There are no plans on sale. <Link to="/plans" className="font-semibold underline">Create one first.</Link></Alert>}
          <Field label="Plan" required error={errors.plan_id} className="sm:col-span-2">
            <Select value={planId} onChange={(e) => choose(e.target.value)}>
              <option value="">Choose a plan</option>
              {onSale.map((p) => <option key={p.id} value={p.id}>{p.name}: {priceLabel(p)}</option>)}
            </Select>
          </Field>
          {perUser && chosen && (
            <Field label="Users" required hint={seats ? `${inr(chosen.price_minor * Number(seats))} / ${per(chosen.billing_cycle)}` : undefined} error={errors.seats} className="sm:col-span-2">
              <Input type="number" min={1} max={chosen.max_staff ?? 5000} value={seats} onChange={(e) => setSeats(e.target.value)} />
            </Field>
          )}
          {yearlyOffered && (
            <Field label="Billing" error={errors.billing_cycle} className="sm:col-span-2">
              <Select value={cycle} onChange={(e) => setCycle(e.target.value as BillingCycle)}>
                <option value="monthly">Monthly: {inr(chosen.price_minor)}</option>
                <option value="yearly">Yearly: {inr(chosen.annual_price_minor!)}</option>
              </Select>
            </Field>
          )}
          {purchasable.length > 0 && (
            <fieldset className="grid gap-3 sm:col-span-2 sm:grid-cols-2">
              <legend className="mb-1 text-sm font-semibold">Add-ons <span className="font-normal text-fg-muted">(quantity; 1 for a module)</span></legend>
              {purchasable.map((a) => (
                <Field key={a.code} label={a.name} hint={`${inr(a.price_minor)} ${a.unit_label}`} error={errors[`addons.${a.code}`]}>
                  <Input type="number" min={0} max={500} value={addonQty[a.code] ?? ''} onChange={(e) => setAddonQty({ ...addonQty, [a.code]: e.target.value })} />
                </Field>
              ))}
            </fieldset>
          )}
          {!free && <Field label="Start date" error={errors.starts_on}><Input type="date" max={today} value={startsOn} onChange={(e) => setStartsOn(e.target.value)} /></Field>}
          {!free && <Field label="End date" hint="Blank for one full billing period" error={errors.ends_on}><Input type="date" min={today} value={endsOn} onChange={(e) => setEndsOn(e.target.value)} /></Field>}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PaymentDialog({ tenantId, today, amountMinor, onClose, onSaved }: { tenantId: number; today: string; amountMinor: number | null; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({ amount: amountMinor ? toMajorString(amountMinor, 2) : '', paid_on: today, method: 'bank_transfer', reference: '', notes: '' });
  const { errors, error, onError } = useFieldErrors();
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });

  const save = useMutation({
    mutationFn: () =>
      unwrap(api.POST('/platform/tenants/{tenant}/payments', {
        params: { path: { tenant: tenantId } },
        body: { amount_minor: parseRupees(form.amount), paid_on: form.paid_on, method: form.method, reference: form.reference || null, notes: form.notes || null } as never,
      })),
    onSuccess: () => {
      toast.success('Payment recorded');
      onSaved();
      onClose();
    },
    onError,
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Record payment" description="Money already received. This does not change the subscription dates." footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Save payment</Button></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          {error && <Alert tone="danger" className="sm:col-span-2">{error}</Alert>}
          <Field label="Amount" required error={errors.amount_minor}><RupeeInput value={form.amount} onChange={set('amount')} /></Field>
          <Field label="Received on" required error={errors.paid_on}><Input type="date" max={today} value={form.paid_on} onChange={set('paid_on')} /></Field>
          <Field label="Method" required error={errors.method}>
            <Select value={form.method} onChange={set('method')}>{Object.entries(METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
          </Field>
          <Field label="Reference" hint="UTR, cheque number…" error={errors.reference}><Input value={form.reference} onChange={set('reference')} /></Field>
          <Field label="Notes" error={errors.notes} className="sm:col-span-2"><Input value={form.notes} onChange={set('notes')} /></Field>
        </div>
      </DialogContent>
    </Dialog>
  );
}

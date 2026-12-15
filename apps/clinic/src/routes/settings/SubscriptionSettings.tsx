import { api, unwrap } from '@physio/api';
import { Alert, Badge, Button, Card, CardContent, CardHeader, cn, Dialog, DialogContent, DetailList, Field, Input, ProgressBar, Segmented, Table, Td, Textarea, Th, toast } from '@physio/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, CreditCard, ExternalLink, Landmark, Minus, Plus, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { toastError } from '../../lib/errors';
import { useFormat } from '../../lib/format';
import { useSession, type Subscription } from '../../lib/session';

interface Plan {
  id: number;
  name: string;
  description: string | null;
  currency_code: string;
  price_minor: number;
  pricing: 'flat' | 'per_user';
  billing_cycle: 'monthly' | 'yearly';
  max_branches: number | null;
  max_staff: number | null;
}

interface Order {
  id: number;
  plan_id: number;
  plan_name: string;
  seats: number | null;
  amount_minor: number;
  method: 'manual' | 'online';
  status: 'pending' | 'paid' | 'rejected' | 'cancelled';
  reference: string | null;
  payment_url: string | null;
  review_note: string | null;
  created_at: string;
}

interface Overview {
  status: Omit<Subscription, 'usage'>;
  usage: { branches: number; staff: number };
  current: { plan_id: number; plan_name: string; seats: number | null; price_minor: number; starts_on: string; ends_on: string } | null;
  plans: Plan[];
  orders: Order[];
  payment: {
    online: boolean;
    details: { account_name: string | null; bank_name: string | null; account_number: string | null; ifsc: string | null; upi_id: string | null; instructions: string | null };
  };
}

interface Quote {
  amount_minor: number;
  starts_on: string;
  ends_on: string;
  renewal: boolean;
}

const KEY = ['subscription'] as const;

function useOverview() {
  return useQuery({ queryKey: KEY, queryFn: async () => (await unwrap(api.GET('/subscription'))) as unknown as { data: Overview } });
}

const ORDER_TONES = { pending: 'warning', paid: 'success', rejected: 'danger', cancelled: 'neutral' } as const;

/** The clinic's SYSNAC plan: where it stands, and choosing and paying for a plan. */
export function SubscriptionSection() {
  const { t } = useTranslation();
  const f = useFormat();
  const queryClient = useQueryClient();
  const { refresh: refreshSession } = useSession();
  const [params, setParams] = useSearchParams();
  const { data, isLoading } = useOverview();
  const [choosing, setChoosing] = useState<Plan | null>(null);
  const overview = data?.data;
  const pending = overview?.orders.find((o) => o.status === 'pending');
  const latest = overview?.orders[0];

  const refreshOrder = useMutation({
    mutationFn: async (id: number) => (await unwrap(api.POST('/subscription/orders/{order}/refresh', { params: { path: { order: id } } }))) as unknown as { data: Order },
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

  // Back from the online payment page: settle the order straight away.
  const returned = params.get('paid') === '1';
  useEffect(() => {
    if (returned && pending?.method === 'online') {
      refreshOrder.mutate(pending.id);
      params.delete('paid');
      setParams(params, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [returned, pending?.id]);

  if (isLoading || !overview) return <Card><CardContent className="py-10 text-center text-sm text-fg-muted">{t('common:loading')}</CardContent></Card>;

  const s = overview.status;
  const planLabel = s.is_trial ? t('subscription.trial') : (s.plan_name ?? t('subscription.none'));
  const staffLimit = s.max_staff;

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader
          title={t('subscription.title')}
          description={t('subscription.subtitle')}
          action={<Badge tone={s.state === 'active' ? 'success' : s.state === 'none' ? 'neutral' : s.state === 'expired' ? 'danger' : 'warning'} dot>{t(`subscription.states.${s.state}`)}</Badge>}
        />
        <CardContent className="grid gap-5 md:grid-cols-[1.2fr_1fr]">
          <div>
            <p className="text-2xl font-bold tracking-tight">{planLabel}</p>
            {overview.current?.seats && <p className="text-sm text-fg-muted">{t('subscription.seats', { count: overview.current.seats })}</p>}
            {s.ends_on && (
              <p className="mt-1 text-sm text-fg-muted">
                {s.state === 'expired' ? t('subscription.endedOn', { date: f.local(s.ends_on) }) : t('subscription.validUntilDate', { date: f.local(s.ends_on) })}
                {s.days_left !== null && s.days_left >= 0 && <> · {t('subscription.daysLeft', { count: s.days_left })}</>}
              </p>
            )}
            {s.is_trial && <p className="mt-3 text-sm">{t('subscription.trialHelp')}</p>}
          </div>
          <div className="space-y-3">
            <DetailList
              items={[
                { label: t('subscription.staff'), value: staffLimit === null ? t('subscription.unlimited', { used: overview.usage.staff }) : t('subscription.usage', { used: overview.usage.staff, limit: staffLimit }) },
                { label: t('subscription.branches'), value: s.max_branches === null ? t('subscription.unlimited', { used: overview.usage.branches }) : t('subscription.usage', { used: overview.usage.branches, limit: s.max_branches }) },
              ]}
            />
            {staffLimit !== null && (
              <ProgressBar label={t('subscription.usage', { used: overview.usage.staff, limit: staffLimit })} value={Math.min(100, (overview.usage.staff / Math.max(1, staffLimit)) * 100)} />
            )}
          </div>
        </CardContent>
      </Card>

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
              <Button size="sm" variant="outline" loading={refreshOrder.isPending} onClick={() => refreshOrder.mutate(pending.id)}><RefreshCw />{t('subscription.checkPayment')}</Button>
            )}
            <Button size="sm" variant="ghost" loading={cancel.isPending} onClick={() => cancel.mutate(pending.id)}>{t('subscription.cancelOrder')}</Button>
          </div>
        </Alert>
      )}
      {!pending && latest?.status === 'rejected' && (
        <Alert tone="danger" title={t('subscription.rejectedTitle')}>{latest.review_note}</Alert>
      )}

      <div>
        <h3 className="mb-3 text-base font-semibold">{t('subscription.choosePlan')}</h3>
        <div className="grid gap-4 md:grid-cols-2">
          {overview.plans.map((plan) => {
            const isCurrent = overview.current?.plan_id === plan.id && !s.is_trial;
            return (
              <Card key={plan.id} className={cn('flex flex-col', isCurrent && 'ring-2 ring-primary')}>
                <CardContent className="flex flex-1 flex-col gap-3 pt-5">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-lg font-semibold">{plan.name}</p>
                    {isCurrent && <Badge tone="success">{t('subscription.currentPlan')}</Badge>}
                  </div>
                  <p>
                    <span className="text-3xl font-bold tracking-tight">{f.money(plan.price_minor)}</span>{' '}
                    <span className="text-sm text-fg-muted">{t(`subscription.per.${plan.pricing}_${plan.billing_cycle}`)}</span>
                  </p>
                  <ul className="space-y-1.5 text-sm">
                    <li className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-primary" />{plan.pricing === 'per_user' ? t('subscription.payPerUser') : plan.max_staff ? t('subscription.upToUsers', { count: plan.max_staff }) : t('subscription.unlimitedUsers')}</li>
                    <li className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-primary" />{plan.max_branches ? t('subscription.upToBranches', { count: plan.max_branches }) : t('subscription.unlimitedBranches')}</li>
                    <li className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-primary" />{t('subscription.allFeatures')}</li>
                  </ul>
                  {plan.description && <p className="text-sm text-fg-muted">{plan.description}</p>}
                  <Button className="mt-auto" variant={isCurrent ? 'outline' : 'primary'} disabled={!!pending} onClick={() => setChoosing(plan)}>
                    {isCurrent ? t('subscription.renew') : t('subscription.choose', { plan: plan.name })}
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
        {overview.plans.length === 0 && <p className="text-sm text-fg-muted">{t('subscription.noPlans')}</p>}
      </div>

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
                    <Td>{o.plan_name}{o.seats ? ` · ${t('subscription.seats', { count: o.seats })}` : ''}</Td>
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

      {choosing && <CheckoutDialog plan={choosing} overview={overview} onClose={() => setChoosing(null)} />}
    </div>
  );
}

function CheckoutDialog({ plan, overview, onClose }: { plan: Plan; overview: Overview; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const queryClient = useQueryClient();
  const perUser = plan.pricing === 'per_user';
  const minSeats = Math.max(1, overview.usage.staff);
  const [seats, setSeats] = useState(perUser ? Math.max(minSeats, overview.current?.seats ?? minSeats) : 0);
  const [method, setMethod] = useState<'manual' | 'online'>(overview.payment.online ? 'online' : 'manual');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const d = overview.payment.details;
  const hasBank = !!(d.account_number || d.upi_id);

  const quote = useQuery({
    queryKey: ['subscription-quote', plan.id, seats],
    queryFn: async () => (await unwrap(api.POST('/subscription/quote', { body: { plan_id: plan.id, seats: perUser ? seats : null } }))) as unknown as { data: Quote },
    enabled: !perUser || seats >= 1,
    retry: false,
  });

  const place = useMutation({
    mutationFn: async () =>
      (await unwrap(api.POST('/subscription/orders', {
        body: {
          plan_id: plan.id,
          seats: perUser ? seats : null,
          method,
          reference: method === 'manual' ? reference.trim() : null,
          note: note.trim() || null,
          return_url: method === 'online' ? `${window.location.origin}/settings?section=subscription&paid=1` : null,
        },
      }))) as unknown as { data: Order },
    onSuccess: async ({ data: order }) => {
      if (order.payment_url) {
        window.location.assign(order.payment_url);
        return;
      }
      toast.success(t('subscription.submitted'));
      await queryClient.invalidateQueries({ queryKey: KEY });
      onClose();
    },
    onError: toastError,
  });

  const q = quote.data?.data;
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

  const canSubmit = !!q && (method === 'online' || reference.trim().length >= 4);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        title={t('subscription.checkoutTitle', { plan: plan.name })}
        description={plan.description ?? undefined}
        footer={
          <>
            <Button variant="ghost" onClick={onClose}>{t('common:actions.cancel')}</Button>
            <Button disabled={!canSubmit} loading={place.isPending} onClick={() => place.mutate()}>
              {method === 'online' ? <><CreditCard />{t('subscription.payOnline', { amount: q ? f.money(q.amount_minor) : '' })}</> : t('subscription.submitPayment')}
            </Button>
          </>
        }
      >
        <div className="space-y-5">
          {perUser && (
            <Field label={t('subscription.howManyUsers')} hint={t('subscription.usersHint', { count: overview.usage.staff })}>
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" size="icon" aria-label="−" disabled={seats <= minSeats} onClick={() => setSeats((n) => Math.max(minSeats, n - 1))}><Minus /></Button>
                <Input type="number" inputMode="numeric" min={minSeats} max={plan.max_staff ?? 5000} value={seats} onChange={(e) => setSeats(Math.max(0, Number(e.target.value) || 0))} className="w-24 text-center text-lg font-semibold" />
                <Button type="button" variant="outline" size="icon" aria-label="+" onClick={() => setSeats((n) => n + 1)}><Plus /></Button>
                <span className="text-sm text-fg-muted">× {f.money(plan.price_minor)}</span>
              </div>
            </Field>
          )}

          <div className="rounded-xl border border-border bg-surface-2 p-4">
            {quote.isError ? (
              <p className="text-sm text-danger">{(quote.error as Error).message}</p>
            ) : (
              <>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-sm text-fg-muted">{t('subscription.total')}</span>
                  <span className="text-2xl font-bold tabular-nums">{q ? f.money(q.amount_minor) : '…'}</span>
                </div>
                {q && <p className="mt-1 text-sm text-fg-muted">{t('subscription.period', { from: f.local(q.starts_on), to: f.local(q.ends_on) })}</p>}
              </>
            )}
          </div>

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
        </div>
      </DialogContent>
    </Dialog>
  );
}

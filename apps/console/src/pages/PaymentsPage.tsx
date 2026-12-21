import { api, ApiError, unwrap } from '@physio/api';
import { Alert, Badge, Button, Card, CardContent, CardHeader, ConfirmDialog, Dialog, DialogContent, EmptyState, Field, Input, PageHeader, Segmented, Skeleton, Table, Td, Textarea, Th, toast } from '@physio/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Inbox, X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { inr } from '../billing';

export interface Order {
  id: number;
  plan_name: string;
  seats: number | null;
  amount_minor: number;
  billing_cycle: 'monthly' | 'yearly';
  method: 'manual' | 'online';
  status: 'pending' | 'paid' | 'rejected' | 'cancelled';
  reference: string | null;
  note: string | null;
  review_note: string | null;
  created_at: string;
  tenant: { id: number; name: string; slug: string };
}

interface PaymentDetails {
  account_name: string | null;
  bank_name: string | null;
  account_number: string | null;
  ifsc: string | null;
  upi_id: string | null;
  instructions: string | null;
  online: boolean;
}

const TONES = { pending: 'warning', paid: 'success', rejected: 'danger', cancelled: 'neutral' } as const;
const LABELS = { pending: 'Waiting', paid: 'Paid', rejected: 'Rejected', cancelled: 'Cancelled' } as const;
const when = (iso: string) => new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
const failed = (e: unknown) => toast.error(e instanceof Error ? e.message : 'Failed');

export function useOrders(status: string, enabled = true) {
  return useQuery({
    queryKey: ['orders', status],
    enabled,
    queryFn: async () => (await unwrap(api.GET('/platform/orders', { params: { query: { status: status === 'all' ? undefined : status } } as never }))) as unknown as { data: Order[]; meta: { pending: number } },
  });
}

/** Clinics paying for their plan: confirm bank transfers / UPI, and set where clinics pay. */
export function PaymentsPage() {
  const client = useQueryClient();
  const [status, setStatus] = useState<'pending' | 'all'>('pending');
  const { data, isLoading } = useOrders(status);
  const [rejecting, setRejecting] = useState<Order | null>(null);

  const done = () => {
    for (const key of [['orders'], ['tenants'], ['metrics'], ['billing']]) void client.invalidateQueries({ queryKey: key });
  };
  const approve = useMutation({
    mutationFn: (id: number) => unwrap(api.POST('/platform/orders/{order}/approve', { params: { path: { order: id } } })),
    onSuccess: () => {
      toast.success('Payment confirmed. The clinic\'s plan is active.');
      done();
    },
    onError: failed,
  });

  return (
    <div className="space-y-5">
      <PageHeader title="Payments" description="Plan purchases from clinics. Confirm a bank transfer or UPI payment once it shows in the account; online payments confirm themselves." />
      <Card>
        <div className="flex items-center justify-between gap-3 p-4">
          <Segmented label="Show" value={status} onChange={setStatus} options={[{ value: 'pending', label: `Waiting (${data?.meta.pending ?? 0})` }, { value: 'all', label: 'All' }]} />
        </div>
        {isLoading ? (
          <div className="p-4"><Skeleton className="h-32" /></div>
        ) : !data?.data.length ? (
          <EmptyState icon={<Inbox />} title={status === 'pending' ? 'Nothing waiting' : 'No payments yet'} description="Clinics pay from Settings → Subscription in their app." />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <thead>
                <tr><Th>Clinic</Th><Th>Plan</Th><Th className="text-end">Amount</Th><Th>Paid by</Th><Th>Submitted</Th><Th>Status</Th><Th><span className="sr-only">Actions</span></Th></tr>
              </thead>
              <tbody>
                {data.data.map((o) => (
                  <tr key={o.id}>
                    <Td><Link to={`/tenants/${o.tenant.id}`} className="font-semibold text-primary hover:underline">{o.tenant.name}</Link></Td>
                    <Td>{o.plan_name}{o.seats ? <span className="text-fg-muted"> · {o.seats} users</span> : null}</Td>
                    <Td className="tabular text-end font-semibold">{inr(o.amount_minor)}</Td>
                    <Td>
                      {o.method === 'online' ? 'Online' : 'Bank / UPI'}
                      {o.reference && <span className="block font-mono text-xs text-fg-muted">{o.reference}</span>}
                      {o.note && <span className="block text-xs text-fg-muted">{o.note}</span>}
                    </Td>
                    <Td className="whitespace-nowrap">{when(o.created_at)}</Td>
                    <Td>
                      <Badge tone={TONES[o.status]}>{LABELS[o.status]}</Badge>
                      {o.review_note && <span className="block text-xs text-fg-muted">{o.review_note}</span>}
                    </Td>
                    <Td className="whitespace-nowrap text-end">
                      {o.status === 'pending' && (
                        <div className="flex justify-end gap-2">
                          <ConfirmDialog
                            trigger={<Button size="sm"><Check />Confirm</Button>}
                            title={`Confirm ${inr(o.amount_minor)} from ${o.tenant.name}?`}
                            description={`Only confirm once the money is in the account${o.reference ? ` (reference ${o.reference})` : ''}. This starts the ${o.plan_name} plan and records the payment.`}
                            confirmLabel="Confirm payment"
                            onConfirm={() => approve.mutate(o.id)}
                          />
                          <Button size="sm" variant="outline" onClick={() => setRejecting(o)}><X />Reject</Button>
                        </div>
                      )}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        )}
      </Card>

      <PaymentDetailsCard />
      {rejecting && <RejectDialog order={rejecting} onClose={() => setRejecting(null)} onDone={done} />}
    </div>
  );
}

function RejectDialog({ order, onClose, onDone }: { order: Order; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const reject = useMutation({
    mutationFn: () => unwrap(api.POST('/platform/orders/{order}/reject', { params: { path: { order: order.id } }, body: { reason } })),
    onSuccess: () => {
      toast.success('Rejected. The clinic sees the reason.');
      onDone();
      onClose();
    },
    onError: failed,
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={`Reject payment from ${order.tenant.name}`} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button variant="danger" disabled={reason.trim().length < 3} loading={reject.isPending} onClick={() => reject.mutate()}>Reject</Button></>}>
        <Field label="Reason shown to the clinic" required>
          <Textarea autoFocus rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. No credit found for this UTR. Please check the reference and submit again." />
        </Field>
      </DialogContent>
    </Dialog>
  );
}

function PaymentDetailsCard() {
  const client = useQueryClient();
  const { data } = useQuery({
    queryKey: ['payment-details'],
    queryFn: async () => ((await unwrap(api.GET('/platform/payment-details'))) as unknown as { data: PaymentDetails }).data,
  });
  const [form, setForm] = useState<PaymentDetails | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const values = form ?? data ?? null;

  const save = useMutation({
    mutationFn: () => unwrap(api.PUT('/platform/payment-details', { body: values as never })),
    onSuccess: () => {
      toast.success('Payment details saved');
      setErrors({});
      setForm(null);
      void client.invalidateQueries({ queryKey: ['payment-details'] });
    },
    onError: (e) => {
      if (e instanceof ApiError && e.isValidation) setErrors(Object.fromEntries(Object.entries(e.errors).map(([k, v]) => [k, v[0] ?? ''])));
      else failed(e);
    },
  });

  if (!values) return null;
  const set = (k: keyof PaymentDetails) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...values, [k]: e.target.value || null });

  return (
    <Card>
      <CardHeader title="Where clinics pay" description="Shown to clinics paying by bank transfer or UPI." />
      <CardContent className="space-y-4">
        <Alert tone={values.online ? 'success' : 'info'}>
          {values.online
            ? 'Online payments are on (SYSNAC Razorpay keys are set on the server).'
            : 'Online payments are off. Set SYSNAC_RAZORPAY_KEY_ID, SYSNAC_RAZORPAY_KEY_SECRET and SYSNAC_RAZORPAY_WEBHOOK_SECRET on the server to turn them on.'}
        </Alert>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="UPI ID" error={errors.upi_id}><Input value={values.upi_id ?? ''} onChange={set('upi_id')} placeholder="sysnac@hdfcbank" /></Field>
          <Field label="Account name" error={errors.account_name}><Input value={values.account_name ?? ''} onChange={set('account_name')} /></Field>
          <Field label="Bank" error={errors.bank_name}><Input value={values.bank_name ?? ''} onChange={set('bank_name')} /></Field>
          <Field label="Account number" error={errors.account_number}><Input value={values.account_number ?? ''} onChange={set('account_number')} inputMode="numeric" /></Field>
          <Field label="IFSC" error={errors.ifsc}><Input value={values.ifsc ?? ''} onChange={set('ifsc')} className="uppercase" /></Field>
          <Field label="Instructions" error={errors.instructions} className="sm:col-span-2"><Textarea rows={2} value={values.instructions ?? ''} onChange={set('instructions')} placeholder="e.g. Add your clinic name in the payment remarks." /></Field>
        </div>
        <div className="flex justify-end">
          <Button disabled={!form} loading={save.isPending} onClick={() => save.mutate()}>Save details</Button>
        </div>
      </CardContent>
    </Card>
  );
}

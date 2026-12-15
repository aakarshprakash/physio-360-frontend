import { api, ApiError, unwrap } from '@physio/api';
import { toMajorString } from '@physio/core';
import { Alert, Badge, Button, Card, Dialog, DialogContent, EmptyState, Field, Input, PageHeader, Select, Skeleton, Table, Td, Th, toast } from '@physio/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Tags } from 'lucide-react';
import { useState } from 'react';
import { inr, limit, parseRupees, per, RupeeInput, type BillingCycle, type Plan } from '../billing';

export function usePlans() {
  return useQuery({
    queryKey: ['plans'],
    queryFn: async () => (await unwrap(api.GET('/platform/plans')) as unknown as { data: Plan[] }).data,
  });
}

export function PlansPage() {
  const { data, isLoading } = usePlans();
  const [editing, setEditing] = useState<Plan | 'new' | null>(null);

  return (
    <div>
      <PageHeader title="Plans" description="What clinics subscribe to. Price and limit changes apply from a clinic's next assignment or renewal." actions={<Button onClick={() => setEditing('new')}><Plus />New plan</Button>} />
      <Card>
        {isLoading ? (
          <div className="p-4"><Skeleton className="h-40" /></div>
        ) : !data?.length ? (
          <EmptyState icon={<Tags />} title="No plans yet" description="Create a plan, then assign it to a clinic." />
        ) : (
          <Table>
            <thead>
              <tr><Th>Plan</Th><Th className="text-end">Price</Th><Th className="text-end">Branches</Th><Th className="text-end">Staff</Th><Th className="text-end">Clinics</Th><Th>Status</Th><Th><span className="sr-only">Actions</span></Th></tr>
            </thead>
            <tbody>
              {data.map((p) => (
                <tr key={p.id}>
                  <Td><p className="font-semibold">{p.name}</p>{p.description && <p className="text-xs text-fg-muted">{p.description}</p>}</Td>
                  <Td className="tabular whitespace-nowrap text-end">{inr(p.price_minor)}<span className="text-fg-muted"> / {p.pricing === 'per_user' ? 'user / ' : ''}{per(p.billing_cycle)}</span></Td>
                  <Td className="tabular text-end">{limit(p.max_branches)}</Td>
                  <Td className="tabular text-end">{limit(p.max_staff)}</Td>
                  <Td className="tabular text-end">{p.clinics_count}</Td>
                  <Td><Badge tone={p.is_active ? 'success' : 'neutral'}>{p.is_active ? 'On sale' : 'Retired'}</Badge></Td>
                  <Td className="text-end"><Button variant="ghost" size="sm" aria-label={`Edit ${p.name}`} onClick={() => setEditing(p)}><Pencil />Edit</Button></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      {editing && <PlanDialog plan={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function PlanDialog({ plan, onClose }: { plan: Plan | null; onClose: () => void }) {
  const client = useQueryClient();
  const [form, setForm] = useState({
    name: plan?.name ?? '',
    description: plan?.description ?? '',
    price: plan ? toMajorString(plan.price_minor, 2) : '',
    billing_cycle: (plan?.billing_cycle ?? 'monthly') as BillingCycle,
    pricing: (plan?.pricing ?? 'flat') as Plan['pricing'],
    max_branches: plan?.max_branches?.toString() ?? '',
    max_staff: plan?.max_staff?.toString() ?? '',
    is_active: plan?.is_active ?? true,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });

  const save = useMutation({
    mutationFn: () => {
      const body = {
        name: form.name,
        description: form.description || null,
        price_minor: parseRupees(form.price),
        billing_cycle: form.billing_cycle,
        pricing: form.pricing,
        max_branches: form.max_branches === '' ? null : Number(form.max_branches),
        max_staff: form.max_staff === '' ? null : Number(form.max_staff),
        is_active: form.is_active,
      } as never;
      return plan ? unwrap(api.PUT('/platform/plans/{plan}', { params: { path: { plan: plan.id } }, body })) : unwrap(api.POST('/platform/plans', { body }));
    },
    onSuccess: () => {
      toast.success('Plan saved');
      void client.invalidateQueries({ queryKey: ['plans'] });
      onClose();
    },
    onError: (e) => {
      if (e instanceof ApiError && e.isValidation) setErrors(Object.fromEntries(Object.entries(e.errors).map(([k, v]) => [k, v[0] ?? ''])));
      else setError(e instanceof Error ? e.message : 'Failed');
    },
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={plan ? `Edit ${plan.name}` : 'New plan'} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Save plan</Button></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          {error && <Alert tone="danger" className="sm:col-span-2">{error}</Alert>}
          <Field label="Plan name" required error={errors.name} className="sm:col-span-2"><Input autoFocus value={form.name} onChange={set('name')} /></Field>
          <Field label="Description" error={errors.description} className="sm:col-span-2"><Input value={form.description} onChange={set('description')} /></Field>
          <Field label="Pricing" required error={errors.pricing} className="sm:col-span-2">
            <Select value={form.pricing} onChange={set('pricing')}>
              <option value="flat">Fixed price for the clinic</option>
              <option value="per_user">Per user (clinic chooses how many users)</option>
            </Select>
          </Field>
          <Field label={form.pricing === 'per_user' ? 'Price per user' : 'Price'} required error={errors.price_minor}><RupeeInput value={form.price} onChange={set('price')} /></Field>
          <Field label="Billed" required error={errors.billing_cycle}>
            <Select value={form.billing_cycle} onChange={set('billing_cycle')}><option value="monthly">Monthly</option><option value="yearly">Yearly</option></Select>
          </Field>
          <Field label="Branch limit" hint="Blank for unlimited" error={errors.max_branches}><Input type="number" min={1} value={form.max_branches} onChange={set('max_branches')} /></Field>
          <Field label={form.pricing === 'per_user' ? 'Most users' : 'Staff limit'} hint={form.pricing === 'per_user' ? 'Blank for no cap; the users bought are the limit' : 'Blank for unlimited'} error={errors.max_staff}><Input type="number" min={1} value={form.max_staff} onChange={set('max_staff')} /></Field>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" className="size-4 accent-[var(--color-primary)]" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
            On sale (can be assigned to clinics)
          </label>
        </div>
      </DialogContent>
    </Dialog>
  );
}

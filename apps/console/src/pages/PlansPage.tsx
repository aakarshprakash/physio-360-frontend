import { api, ApiError, unwrap } from '@physio/api';
import { toMajorString } from '@physio/core';
import { Alert, Badge, Button, Card, Dialog, DialogContent, EmptyState, Field, Input, PageHeader, Select, Skeleton, Table, Td, Th, toast } from '@physio/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Tags } from 'lucide-react';
import { useState } from 'react';
import { FEATURES, inr, limit, parseRupees, per, RupeeInput, type Addon, type BillingCycle, type Plan } from '../billing';

export function usePlans() {
  return useQuery({
    queryKey: ['plans'],
    queryFn: async () => (await unwrap(api.GET('/platform/plans')) as unknown as { data: Plan[] }).data,
  });
}

/** The add-on routes are newer than the generated API types, so they go through a loose client. */
const loose = api as unknown as {
  GET: (path: string) => Promise<never>;
  PUT: (path: string, init: { body: unknown }) => Promise<never>;
};

export function useAddons() {
  return useQuery({
    queryKey: ['addons'],
    queryFn: async () => (await unwrap(loose.GET('/platform/addons')) as unknown as { data: Addon[] }).data,
  });
}

const optionalInt = (text: string) => (text === '' ? null : Number(text));
const allowance = (value: number | null) => (value === null ? 'Unlimited' : value.toLocaleString());
const storage = (mb: number | null) => (mb === null ? 'Unlimited' : mb >= 1024 ? `${+(mb / 1024).toFixed(1)} GB` : `${mb} MB`);

export function PlansPage() {
  const { data, isLoading } = usePlans();
  const [editing, setEditing] = useState<Plan | 'new' | null>(null);

  return (
    <div className="space-y-8">
      <div>
        <PageHeader title="Plans" description="What clinics subscribe to. Price and limit changes apply from a clinic's next assignment or renewal." actions={<Button onClick={() => setEditing('new')}><Plus />New plan</Button>} />
        <Card>
          {isLoading ? (
            <div className="p-4"><Skeleton className="h-40" /></div>
          ) : !data?.length ? (
            <EmptyState icon={<Tags />} title="No plans yet" description="Create a plan, then assign it to a clinic." />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <thead>
                  <tr>
                    <Th>Plan</Th><Th className="text-end">Monthly</Th><Th className="text-end">Yearly</Th><Th className="text-end">Staff</Th><Th className="text-end">Branches</Th>
                    <Th className="text-end">Patients</Th><Th className="text-end">Appts / month</Th><Th className="text-end">Storage</Th><Th className="text-end">API / day</Th>
                    <Th className="text-end">Clinics</Th><Th>Status</Th><Th><span className="sr-only">Actions</span></Th>
                  </tr>
                </thead>
                <tbody>
                  {data.map((p) => (
                    <tr key={p.id}>
                      <Td>
                        <p className="font-semibold">{p.name} {p.is_recommended && <Badge tone="info">Recommended</Badge>}</p>
                        {p.description && <p className="text-xs text-fg-muted">{p.description}</p>}
                      </Td>
                      <Td className="tabular whitespace-nowrap text-end">{inr(p.price_minor)}<span className="text-fg-muted"> / {p.pricing === 'per_user' ? 'user / ' : ''}{per(p.billing_cycle)}</span></Td>
                      <Td className="tabular whitespace-nowrap text-end">{p.annual_price_minor === null ? '—' : inr(p.annual_price_minor)}</Td>
                      <Td className="tabular text-end">{limit(p.max_staff)}</Td>
                      <Td className="tabular text-end">{limit(p.max_branches)}</Td>
                      <Td className="tabular text-end">{allowance(p.max_patients)}</Td>
                      <Td className="tabular text-end">{allowance(p.max_appointments_per_month)}</Td>
                      <Td className="tabular whitespace-nowrap text-end">{storage(p.storage_mb)}</Td>
                      <Td className="tabular text-end">{allowance(p.api_requests_daily)}</Td>
                      <Td className="tabular text-end">{p.clinics_count}</Td>
                      <Td><Badge tone={p.is_active ? 'success' : 'neutral'}>{p.is_active ? 'On sale' : 'Retired'}</Badge></Td>
                      <Td className="text-end"><Button variant="ghost" size="sm" aria-label={`Edit ${p.name}`} onClick={() => setEditing(p)}><Pencil />Edit</Button></Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </div>
          )}
        </Card>
        {editing && <PlanDialog plan={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      </div>
      <AddonsSection />
    </div>
  );
}

type FeatureValues = Record<string, boolean | string>;

/** A plan that predates entitlements has no map and includes everything; a new plan starts with nothing. */
function initialFeatures(plan: Plan | null): FeatureValues {
  const everything = !!plan && plan.features === null;
  return Object.fromEntries(
    FEATURES.map((f) => [f.key, plan?.features?.[f.key] ?? (f.levels ? f.levels[everything ? f.levels.length - 1 : 0] : everything)]),
  );
}

function PlanDialog({ plan, onClose }: { plan: Plan | null; onClose: () => void }) {
  const client = useQueryClient();
  const [form, setForm] = useState({
    name: plan?.name ?? '',
    description: plan?.description ?? '',
    price: plan ? toMajorString(plan.price_minor, 2) : '',
    annual_price: plan?.annual_price_minor == null ? '' : toMajorString(plan.annual_price_minor, 2),
    billing_cycle: (plan?.billing_cycle ?? 'monthly') as BillingCycle,
    pricing: (plan?.pricing ?? 'flat') as Plan['pricing'],
    max_branches: plan?.max_branches?.toString() ?? '',
    max_staff: plan?.max_staff?.toString() ?? '',
    max_patients: plan?.max_patients?.toString() ?? '',
    max_appointments_per_month: plan?.max_appointments_per_month?.toString() ?? '',
    storage_mb: plan?.storage_mb?.toString() ?? '',
    api_requests_daily: plan?.api_requests_daily?.toString() ?? '',
    sort_order: (plan?.sort_order ?? 0).toString(),
    is_recommended: plan?.is_recommended ?? false,
    is_active: plan?.is_active ?? true,
  });
  const [features, setFeatures] = useState<FeatureValues>(() => initialFeatures(plan));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });
  const legacyPerUser = plan?.pricing === 'per_user';

  const save = useMutation({
    mutationFn: () => {
      const body = {
        name: form.name,
        description: form.description || null,
        price_minor: parseRupees(form.price),
        annual_price_minor: form.annual_price === '' ? null : parseRupees(form.annual_price),
        billing_cycle: form.billing_cycle,
        pricing: form.pricing,
        max_branches: optionalInt(form.max_branches),
        max_staff: optionalInt(form.max_staff),
        max_patients: optionalInt(form.max_patients),
        max_appointments_per_month: optionalInt(form.max_appointments_per_month),
        storage_mb: optionalInt(form.storage_mb),
        api_requests_daily: optionalInt(form.api_requests_daily),
        features,
        sort_order: Number(form.sort_order) || 0,
        is_recommended: form.is_recommended,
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
          {legacyPerUser && (
            <Field label="Pricing" required error={errors.pricing} className="sm:col-span-2">
              <Select value={form.pricing} onChange={set('pricing')}>
                <option value="flat">Fixed price for the clinic</option>
                <option value="per_user">Per user (retired model: clinic chooses how many users)</option>
              </Select>
            </Field>
          )}
          <Field label={form.pricing === 'per_user' ? 'Monthly price per user' : 'Monthly price'} required error={errors.price_minor}><RupeeInput value={form.price} onChange={set('price')} /></Field>
          <Field label="Yearly price" hint="Blank if there is no yearly option" error={errors.annual_price_minor}><RupeeInput value={form.annual_price} onChange={set('annual_price')} /></Field>
          <Field label="Billed" required error={errors.billing_cycle} hint="How the plan is billed by default">
            <Select value={form.billing_cycle} onChange={set('billing_cycle')}><option value="monthly">Monthly</option><option value="yearly">Yearly</option></Select>
          </Field>
          <Field label="Sort order" hint="Lowest first on the pricing screen" error={errors.sort_order}><Input type="number" min={0} value={form.sort_order} onChange={set('sort_order')} /></Field>

          <p className="text-sm font-semibold sm:col-span-2">Limits <span className="font-normal text-fg-muted">(blank for unlimited)</span></p>
          <Field label={form.pricing === 'per_user' ? 'Most users' : 'Staff seats'} error={errors.max_staff}><Input type="number" min={1} value={form.max_staff} onChange={set('max_staff')} /></Field>
          <Field label="Branches" error={errors.max_branches}><Input type="number" min={1} value={form.max_branches} onChange={set('max_branches')} /></Field>
          <Field label="Active patients" error={errors.max_patients}><Input type="number" min={1} value={form.max_patients} onChange={set('max_patients')} /></Field>
          <Field label="Appointments a month" error={errors.max_appointments_per_month}><Input type="number" min={1} value={form.max_appointments_per_month} onChange={set('max_appointments_per_month')} /></Field>
          <Field label="Storage (MB)" error={errors.storage_mb}><Input type="number" min={1} value={form.storage_mb} onChange={set('storage_mb')} /></Field>
          <Field label="External API requests a day" error={errors.api_requests_daily}><Input type="number" min={1} value={form.api_requests_daily} onChange={set('api_requests_daily')} /></Field>

          <p className="text-sm font-semibold sm:col-span-2">Features</p>
          <div className="grid gap-2 sm:col-span-2 sm:grid-cols-2">
            {FEATURES.map((f) =>
              f.levels ? (
                <label key={f.key} className="flex items-center justify-between gap-2 text-sm">
                  {f.label}
                  <Select className="w-32" value={String(features[f.key])} onChange={(e) => setFeatures({ ...features, [f.key]: e.target.value })}>
                    {f.levels.map((l) => <option key={l} value={l}>{l}</option>)}
                  </Select>
                </label>
              ) : (
                <label key={f.key} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" className="size-4 accent-[var(--color-primary)]" checked={features[f.key] === true} onChange={(e) => setFeatures({ ...features, [f.key]: e.target.checked })} />
                  {f.label}
                </label>
              ),
            )}
          </div>
          {errors.features && <Alert tone="danger" className="sm:col-span-2">{errors.features}</Alert>}

          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-[var(--color-primary)]" checked={form.is_recommended} onChange={(e) => setForm({ ...form, is_recommended: e.target.checked })} />
            Recommended (highlighted for clinics)
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-[var(--color-primary)]" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
            On sale (can be assigned to clinics)
          </label>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function AddonsSection() {
  const { data, isLoading } = useAddons();
  const [editing, setEditing] = useState<Addon | null>(null);

  return (
    <div>
      <PageHeader title="Add-ons" description="Extra seats, branches, storage, API quota and optional modules. A price change applies to new purchases and renewals." />
      <Card>
        {isLoading ? (
          <div className="p-4"><Skeleton className="h-32" /></div>
        ) : (
          <Table>
            <thead>
              <tr><Th>Add-on</Th><Th className="text-end">Price</Th><Th>Unit</Th><Th>Status</Th><Th><span className="sr-only">Actions</span></Th></tr>
            </thead>
            <tbody>
              {data?.map((a) => (
                <tr key={a.id}>
                  <Td><p className="font-semibold">{a.name}</p>{a.description && <p className="text-xs text-fg-muted">{a.description}</p>}</Td>
                  <Td className="tabular whitespace-nowrap text-end">{inr(a.price_minor)}</Td>
                  <Td>{a.unit_label}</Td>
                  <Td><Badge tone={a.is_active ? 'success' : 'neutral'}>{a.is_active ? 'On sale' : 'Retired'}</Badge></Td>
                  <Td className="text-end"><Button variant="ghost" size="sm" aria-label={`Edit ${a.name}`} onClick={() => setEditing(a)}><Pencil />Edit</Button></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      {editing && <AddonDialog addon={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function AddonDialog({ addon, onClose }: { addon: Addon; onClose: () => void }) {
  const client = useQueryClient();
  const [form, setForm] = useState({ name: addon.name, description: addon.description ?? '', unit_label: addon.unit_label, price: toMajorString(addon.price_minor, 2), is_active: addon.is_active });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const set = (k: 'name' | 'description' | 'unit_label' | 'price') => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  const save = useMutation({
    mutationFn: () =>
      unwrap(loose.PUT(`/platform/addons/${addon.id}`, { body: { name: form.name, description: form.description || null, unit_label: form.unit_label, price_minor: parseRupees(form.price), is_active: form.is_active } })),
    onSuccess: () => {
      toast.success('Add-on saved');
      void client.invalidateQueries({ queryKey: ['addons'] });
      onClose();
    },
    onError: (e) => {
      if (e instanceof ApiError && e.isValidation) setErrors(Object.fromEntries(Object.entries(e.errors).map(([k, v]) => [k, v[0] ?? ''])));
      else setError(e instanceof Error ? e.message : 'Failed');
    },
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={`Edit ${addon.name}`} footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Save add-on</Button></>}>
        <div className="grid gap-4 sm:grid-cols-2">
          {error && <Alert tone="danger" className="sm:col-span-2">{error}</Alert>}
          <Field label="Name" required error={errors.name} className="sm:col-span-2"><Input autoFocus value={form.name} onChange={set('name')} /></Field>
          <Field label="Description" error={errors.description} className="sm:col-span-2"><Input value={form.description} onChange={set('description')} /></Field>
          <Field label="Price" required error={errors.price_minor}><RupeeInput value={form.price} onChange={set('price')} /></Field>
          <Field label="Unit label" required error={errors.unit_label} hint="Shown after the price, e.g. per seat per month"><Input value={form.unit_label} onChange={set('unit_label')} /></Field>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" className="size-4 accent-[var(--color-primary)]" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
            On sale (clinics can buy it)
          </label>
        </div>
      </DialogContent>
    </Dialog>
  );
}

import { zodResolver } from '@hookform/resolvers/zod';
import { api, ApiError, unwrap, type Patient } from '@physio/api';
import { Alert, Button, Dialog, DialogContent, Field, Input, Select, Textarea, toast } from '@physio/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { z } from 'zod';
import { FormPage } from '../../components/FormPage';
import { useStaff } from '../../lib/catalog';
import { handleFormError } from '../../lib/errors';
import { useDefaultBranchId, useSession } from '../../lib/session';

const schema = z.object({
  first_name: z.string().trim().min(1),
  last_name: z.string().trim().optional(),
  date_of_birth: z.string().optional(),
  gender: z.enum(['male', 'female', 'other', 'undisclosed', '']).optional(),
  phone: z.string().trim().regex(/^[+0-9 ()-]{6,32}$/),
  email: z.union([z.email(), z.literal('')]).optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  occupation: z.string().optional(),
  referred_by: z.string().optional(),
  emergency_contact_name: z.string().optional(),
  emergency_contact_phone: z.string().optional(),
  medical_history: z.string().optional(),
  allergies: z.string().optional(),
  notes: z.string().optional(),
  preferred_language: z.string(),
  primary_branch_id: z.coerce.number().int().positive(),
  primary_practitioner_id: z.string().optional(),
  consent_given: z.boolean().optional(),
  messaging_opted_out: z.boolean().optional(),
});
type Values = z.input<typeof schema>;

interface Props {
  /** Render as a full page instead of a modal. */
  page?: boolean;
  patient?: Patient;
  initial?: Partial<Values>;
  onClose: () => void;
  onSaved: (patient: Patient) => void;
}

export function PatientFormDialog({ page, patient, initial, onClose, onSaved }: Props) {
  const { t } = useTranslation();
  const { session, can } = useSession();
  const queryClient = useQueryClient();
  const defaultBranch = useDefaultBranchId();
  const { data: practitioners } = useStaff({ practitionersOnly: true });
  const clinical = can('clinical.view');

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      first_name: patient?.first_name ?? '',
      last_name: patient?.last_name ?? '',
      date_of_birth: patient?.date_of_birth ?? '',
      gender: (patient?.gender as Values['gender']) ?? '',
      phone: patient?.phone ?? '',
      email: patient?.email ?? '',
      address: patient?.address ?? '',
      city: patient?.city ?? '',
      occupation: patient?.occupation ?? '',
      referred_by: patient?.referred_by ?? '',
      emergency_contact_name: patient?.emergency_contact_name ?? '',
      emergency_contact_phone: patient?.emergency_contact_phone ?? '',
      medical_history: (patient?.medical_history as string | undefined) ?? '',
      allergies: (patient?.allergies as string | undefined) ?? '',
      notes: patient?.notes ?? '',
      consent_given: Boolean(patient?.privacy_consent_at),
      messaging_opted_out: Boolean(patient?.messaging_opted_out_at),
      preferred_language: patient?.preferred_language ?? 'en',
      primary_branch_id: patient?.primary_branch_id ?? defaultBranch,
      primary_practitioner_id: patient?.primary_practitioner?.id ? String(patient.primary_practitioner.id) : '',
      ...initial,
    },
  });
  const { errors } = form.formState;
  // 409 possible_duplicate: patients who look like the one being registered.
  const [duplicates, setDuplicates] = useState<{ id: number; name: string; mrn: string }[] | null>(null);

  const mutation = useMutation({
    mutationFn: async ({ values, allowDuplicate = false }: { values: Values; allowDuplicate?: boolean }) => {
      const body = Object.fromEntries(
        Object.entries({
          ...values,
          primary_practitioner_id: values.primary_practitioner_id ? Number(values.primary_practitioner_id) : null,
          primary_branch_id: Number(values.primary_branch_id),
          gender: values.gender || null,
        }).map(([k, v]) => [k, v === '' ? null : v]),
      );
      if (!clinical) {
        delete body.medical_history;
        delete body.allergies;
      }
      if (allowDuplicate) body.allow_duplicate = true;
      return patient
        ? unwrap(api.PUT('/patients/{patient}', { params: { path: { patient: patient.id } }, body: body as never }))
        : unwrap(api.POST('/patients', { body: body as never }));
    },
    onSuccess: (r) => {
      const saved = (r as unknown as { data: Patient }).data;
      void queryClient.invalidateQueries({ queryKey: ['patients'] });
      queryClient.setQueryData(['patient', saved.id], saved);
      toast.success(patient ? t('patients.updated') : t('patients.created'));
      onSaved(saved);
    },
    onError: (e) => {
      if (e instanceof ApiError && e.status === 409 && e.code === 'possible_duplicate') {
        setDuplicates((e.body.matches as { id: number; name: string; mrn: string }[] | undefined) ?? []);
        return;
      }
      handleFormError(e, form.setError);
    },
  });

  const req = t('common:errors.required');
  /** The searchable Select is controlled: feed it the form value and write changes back. */
  const bind = (name: 'gender' | 'preferred_language' | 'primary_branch_id' | 'primary_practitioner_id') => ({
    value: String(form.watch(name) ?? ''),
    onChange: (e: ChangeEvent<HTMLSelectElement>) => form.setValue(name, e.target.value as never, { shouldDirty: true }),
  });

  const title = patient ? t('patients.edit') : t('patients.new');
  const footer = (
    <>
      <Button variant="outline" onClick={onClose}>
        {t('common:actions.cancel')}
      </Button>
      <Button type="submit" form="patient-form" loading={mutation.isPending}>
        {t('common:actions.save')}
      </Button>
    </>
  );
  const body = (
    <form
      id="patient-form"
      noValidate
      onSubmit={form.handleSubmit((values) => {
        setDuplicates(null);
        mutation.mutate({ values });
      })}
      className="space-y-6"
    >
      {duplicates && (
        <Alert tone="warning" title={t('patients.duplicate.title')}>
          <ul className="mt-1 space-y-1">
            {duplicates.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>{m.name} · {m.mrn}</span>
                <Link to={`/patients/${m.id}`} className="font-semibold underline">{t('patients.duplicate.open')}</Link>
              </li>
            ))}
          </ul>
          <Button size="sm" variant="outline" className="mt-3" loading={mutation.isPending} onClick={() => mutation.mutate({ values: form.getValues(), allowDuplicate: true })}>
            {t('patients.duplicate.createAnyway')}
          </Button>
        </Alert>
      )}
      <fieldset className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <legend className="mb-3 text-[13px] font-semibold uppercase tracking-wide text-fg-subtle">{t('patients.sections.personal')}</legend>
        <Field label={t('patients.firstName')} required error={errors.first_name && (errors.first_name.message?.length ? errors.first_name.message : req)}>
          <Input autoFocus autoComplete="off" {...form.register('first_name')} />
        </Field>
        <Field label={t('patients.lastName')} error={errors.last_name?.message}>
          <Input autoComplete="off" {...form.register('last_name')} />
        </Field>
        <Field label={t('patients.dob')} error={errors.date_of_birth?.message}>
          <Input type="date" max={new Date().toISOString().slice(0, 10)} {...form.register('date_of_birth')} />
        </Field>
        <Field label={t('patients.gender')}>
          <Select {...bind('gender')}>
            <option value="">—</option>
            {['male', 'female', 'other', 'undisclosed'].map((g) => (
              <option key={g} value={g}>
                {t(`common:gender.${g}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('patients.occupation')}>
          <Input {...form.register('occupation')} />
        </Field>
        <Field label={t('patients.language')}>
          <Select {...bind('preferred_language')}>
            <option value="en">English</option>
            <option value="ar">العربية</option>
            <option value="hi">हिन्दी</option>
            <option value="ml">മലയാളം</option>
            <option value="ta">தமிழ்</option>
          </Select>
        </Field>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <legend className="mb-3 text-[13px] font-semibold uppercase tracking-wide text-fg-subtle">{t('patients.sections.contact')}</legend>
        <Field label={t('patients.phone')} required error={errors.phone && (errors.phone.type === 'server' ? errors.phone.message : req)}>
          <Input type="tel" inputMode="tel" autoComplete="off" placeholder="+91 98765 43210" {...form.register('phone')} />
        </Field>
        <Field label={t('patients.email')} error={errors.email?.message}>
          <Input type="email" autoComplete="off" {...form.register('email')} />
        </Field>
        <Field label={t('patients.city')}>
          <Input {...form.register('city')} />
        </Field>
        <Field label={t('patients.address')} className="sm:col-span-2 lg:col-span-3">
          <Input {...form.register('address')} />
        </Field>
        <Field label={t('patients.emergencyName')}>
          <Input {...form.register('emergency_contact_name')} />
        </Field>
        <Field label={t('patients.emergencyPhone')}>
          <Input type="tel" {...form.register('emergency_contact_phone')} />
        </Field>
        <Field label={t('patients.referredBy')}>
          <Input {...form.register('referred_by')} />
        </Field>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 text-[13px] font-semibold uppercase tracking-wide text-fg-subtle">{t('patients.sections.care')}</legend>
        <Field label={t('patients.branch')} required error={errors.primary_branch_id?.message}>
          <Select {...bind('primary_branch_id')}>
            {session.branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('patients.primaryPractitioner')}>
          <Select {...bind('primary_practitioner_id')}>
            <option value="">—</option>
            {practitioners?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
        {clinical && (
          <>
            <Field label={t('patients.medicalHistory')} className="sm:col-span-2">
              <Textarea rows={3} {...form.register('medical_history')} />
            </Field>
            <Field label={t('patients.allergies')}>
              <Input {...form.register('allergies')} />
            </Field>
          </>
        )}
        <Field label={t('patients.notes')} className={clinical ? '' : 'sm:col-span-2'}>
          <Input {...form.register('notes')} />
        </Field>
        <div className="space-y-2 sm:col-span-2">
          <p className="text-sm font-medium">{t('patients.privacyHeading')}</p>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-[var(--color-primary)]" disabled={!!patient?.privacy_consent_at} {...form.register('consent_given')} />
            <span>
              {t('patients.consentGiven')}
              {patient?.privacy_consent_at && (
                <span className="block text-xs text-fg-muted">
                  {t('patients.consentRecorded', { date: new Date(patient.privacy_consent_at).toLocaleDateString(), version: patient.privacy_notice_version })}
                </span>
              )}
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-[var(--color-primary)]" {...form.register('messaging_opted_out')} />
            <span>{t('patients.messagingOptOut')}</span>
          </label>
        </div>
      </fieldset>
    </form>
  );

  if (page) {
    return (
      <FormPage title={title} onBack={onClose} footer={footer}>
        {body}
      </FormPage>
    );
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="xl" title={title} footer={footer}>
        {body}
      </DialogContent>
    </Dialog>
  );
}

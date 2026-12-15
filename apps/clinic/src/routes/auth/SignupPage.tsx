import { zodResolver } from '@hookform/resolvers/zod';
import { api, ApiError, unwrap } from '@physio/api';
import { Alert, Button, Field, Input } from '@physio/ui';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { z } from 'zod';
import { applyServerErrors, errorMessage } from '../../lib/errors';
import { sessionQueryKey, type Session } from '../../lib/session';
import { AuthLayout } from './AuthLayout';

const schema = z.object({
  clinic_name: z.string().trim().min(3),
  city: z.string().trim().max(80),
  name: z.string().trim().min(2),
  email: z.email(),
  phone: z.string().trim().regex(/^[+0-9 ()-]{7,20}$/),
  password: z.string().min(8),
  website: z.string().max(0),
});
type Values = z.infer<typeof schema>;
const FIELDS = ['clinic_name', 'city', 'name', 'email', 'phone', 'password'] as const;

/** Start a free trial: one form, then straight into the clinic. */
export function SignupPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { clinic_name: '', city: '', name: '', email: '', phone: '', password: '', website: '' },
  });
  // Server messages (e.g. "email already registered") win over the generic hint.
  const err = (key: keyof Values, fallback: string) => {
    const e = form.formState.errors[key];
    return e ? (e.type === 'server' ? e.message : fallback) : undefined;
  };

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      const result = await unwrap(api.POST('/auth/signup', { body: values }));
      queryClient.setQueryData(sessionQueryKey, (result as unknown as { data: Session }).data);
      navigate('/?welcome=1', { replace: true });
    } catch (e) {
      if (!applyServerErrors(e, form.setError, FIELDS)) setError(e instanceof ApiError ? e.message : errorMessage(e));
    }
  });

  return (
    <AuthLayout title={t('signup.title')} subtitle={t('signup.subtitle')}>
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {error && <Alert tone="danger">{error}</Alert>}
        <ul className="grid gap-1.5 rounded-xl bg-primary-soft px-4 py-3 text-sm text-primary-soft-fg">
          {(['perk1', 'perk2', 'perk3'] as const).map((k) => (
            <li key={k} className="flex items-center gap-2">
              <CheckCircle2 className="size-4 shrink-0" />
              {t(`signup.${k}`)}
            </li>
          ))}
        </ul>
        <Field label={t('signup.clinicName')} error={err('clinic_name', t('common:errors.required'))} required>
          <Input autoComplete="organization" autoFocus {...form.register('clinic_name')} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('signup.name')} error={err('name', t('common:errors.required'))} required>
            <Input autoComplete="name" {...form.register('name')} />
          </Field>
          <Field label={t('signup.city')}>
            <Input autoComplete="address-level2" {...form.register('city')} />
          </Field>
        </div>
        <Field label={t('auth.email')} error={err('email', t('signup.emailInvalid'))} required>
          <Input type="email" autoComplete="email" {...form.register('email')} />
        </Field>
        <Field label={t('signup.phone')} error={err('phone', t('signup.phoneInvalid'))} required>
          <Input type="tel" inputMode="tel" autoComplete="tel" placeholder="+91 98470 12345" {...form.register('phone')} />
        </Field>
        <Field label={t('auth.password')} hint={t('signup.passwordHint')} error={err('password', t('signup.passwordHint'))} required>
          <Input type="password" autoComplete="new-password" {...form.register('password')} />
        </Field>
        {/* Honeypot: hidden from people, filled in by bots. */}
        <input type="text" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" {...form.register('website')} />
        <Button type="submit" size="lg" className="w-full" loading={form.formState.isSubmitting}>
          {t('signup.submit')}
        </Button>
        <p className="text-center text-xs text-fg-muted">{t('signup.terms')}</p>
        <p className="text-center text-sm text-fg-muted">
          {t('signup.haveAccount')}{' '}
          <Link to="/login" className="font-medium text-primary hover:underline">
            {t('auth.submit')}
          </Link>
        </p>
      </form>
    </AuthLayout>
  );
}

import { zodResolver } from '@hookform/resolvers/zod';
import { api, ApiError, unwrap } from '@physio/api';
import { Alert, Button, Checkbox, Field, Input } from '@physio/ui';
import { Eye, EyeOff } from 'lucide-react';
import { forwardRef, useEffect, useId, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { z } from 'zod';
import { applyServerErrors, errorMessage } from '../../lib/errors';
import { useSignupOpen } from '../../lib/hooks';
import { SIGNUP_PLAN_KEY } from '../../lib/session';
import { AuthLayout } from './AuthLayout';
import { SignupCodeStep } from './SignupCodeStep';
import { SignupSteps } from './SignupSteps';

const schema = z.object({
  clinic_name: z.string().trim().min(3),
  city: z.string().trim().max(80),
  name: z.string().trim().min(2),
  email: z.email(),
  phone: z.string().trim().regex(/^[+0-9 ()-]{7,20}$/),
  password: z.string().min(10), // production rule (AppServiceProvider): also mixed case and a number
  terms: z.boolean().refine((accepted) => accepted),
  website: z.string().max(0),
});
type Values = z.infer<typeof schema>;
const FIELDS = ['clinic_name', 'city', 'name', 'email', 'phone', 'password', 'terms'] as const;

const PasswordInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>((props, ref) => {
  const { t } = useTranslation();
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <Input ref={ref} type={shown ? 'text' : 'password'} className="pe-11" {...props} />
      <button
        type="button"
        aria-label={t(shown ? 'signup.hidePassword' : 'signup.showPassword')}
        aria-pressed={shown}
        onClick={() => setShown(!shown)}
        className="absolute end-1.5 top-1/2 grid size-8 -translate-y-1/2 cursor-pointer place-items-center rounded-md text-fg-subtle hover:text-fg focus-visible:outline-2 focus-visible:outline-ring"
      >
        {shown ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
      </button>
    </div>
  );
});
PasswordInput.displayName = 'PasswordInput';

function Group({ title, first, children }: { title: string; first?: boolean; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={first ? undefined : 'border-t border-border pt-6'}>
      <h2 id={id} className="mb-4 text-sm font-semibold text-fg">{title}</h2>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

/** Start a free trial: your details, then the code from our email. */
export function SignupPage() {
  const { t } = useTranslation();
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const signupOpen = useSignupOpen();
  const [params] = useSearchParams();
  const chosenPlan = params.get('plan');
  useEffect(() => {
    // Sign-up has no plan step: remember the pricing-page choice for the subscription page.
    if (!chosenPlan) return;
    try {
      localStorage.setItem(SIGNUP_PLAN_KEY, chosenPlan);
    } catch {
      /* storage unavailable: the plan can still be chosen later */
    }
  }, [chosenPlan]);

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { clinic_name: '', city: '', name: '', email: '', phone: '', password: '', terms: false, website: '' },
  });
  // Server messages (e.g. "email already registered") win over the generic hint.
  const err = (key: keyof Values, fallback: string) => {
    const e = form.formState.errors[key];
    return e ? (e.type === 'server' ? e.message : fallback) : undefined;
  };

  const sendCode = (values: Values) => unwrap(api.POST('/auth/signup', { body: { ...values, terms: true } }));
  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      await sendCode(values);
      setSentTo(values.email);
    } catch (e) {
      if (!applyServerErrors(e, form.setError, FIELDS)) setError(e instanceof ApiError ? e.message : errorMessage(e));
    }
  });

  if (signupOpen === false) {
    return (
      <AuthLayout title={t('signup.closedTitle')} subtitle={t('signup.closedText')}>
        <Link to="/login" className="font-semibold text-primary hover:underline">
          {t('auth.submit')}
        </Link>
      </AuthLayout>
    );
  }

  if (sentTo) {
    return (
      <AuthLayout wide title={t('signup.codeTitle')} subtitle={t('signup.codeSubtitle', { email: sentTo })}>
        <SignupSteps current={2} />
        <SignupCodeStep onResend={async () => { await sendCode(form.getValues()); }} onBack={() => setSentTo(null)} />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout wide title={t('signup.title')} subtitle={t('signup.subtitle')}>
      <SignupSteps current={1} />
      <form onSubmit={onSubmit} className="space-y-6" noValidate>
        {error && <Alert tone="danger">{error}</Alert>}

        <Group first title={t('signup.groupClinic')}>
          <div className="grid gap-4 sm:grid-cols-[1.4fr_1fr]">
            <Field label={t('signup.clinicName')} error={err('clinic_name', t('common:errors.required'))} required>
              <Input autoComplete="organization" autoFocus {...form.register('clinic_name')} />
            </Field>
            <Field label={t('signup.city')}>
              <Input autoComplete="address-level2" {...form.register('city')} />
            </Field>
          </div>
        </Group>

        <Group title={t('signup.groupYou')}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('signup.name')} error={err('name', t('common:errors.required'))} required>
              <Input autoComplete="name" {...form.register('name')} />
            </Field>
            <Field label={t('signup.phone')} error={err('phone', t('signup.phoneInvalid'))} required>
              <Input type="tel" inputMode="tel" autoComplete="tel" placeholder="+91 98470 12345" {...form.register('phone')} />
            </Field>
          </div>
          <Field label={t('auth.email')} error={err('email', t('signup.emailInvalid'))} required>
            <Input type="email" autoComplete="email" {...form.register('email')} />
          </Field>
          <Field label={t('auth.password')} hint={t('signup.passwordHint')} error={err('password', t('signup.passwordHint'))} required>
            <PasswordInput autoComplete="new-password" {...form.register('password')} />
          </Field>
        </Group>

        {/* Honeypot: hidden from people, filled in by bots. */}
        <input type="text" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" {...form.register('website')} />

        <div className="space-y-4">
          <Controller
            name="terms"
            control={form.control}
            render={({ field }) => (
              <label className="flex items-start gap-2.5 text-sm text-fg-muted">
                <Checkbox ref={field.ref} className="mt-0.5" checked={field.value} onCheckedChange={(checked) => field.onChange(checked === true)} onBlur={field.onBlur} aria-invalid={!!form.formState.errors.terms} />
                <span>{t('signup.termsAccept')}</span>
              </label>
            )}
          />
          {form.formState.errors.terms && (
            <p role="alert" className="text-xs text-danger">
              {err('terms', t('signup.termsRequired'))}
            </p>
          )}
          <Button type="submit" size="lg" className="w-full" loading={form.formState.isSubmitting}>
            {t('signup.continue')}
          </Button>
          <p className="text-center text-xs text-fg-subtle">{t('signup.codeNote')}</p>
        </div>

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

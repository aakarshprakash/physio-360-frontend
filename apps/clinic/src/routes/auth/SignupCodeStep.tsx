import { api, ApiError, unwrap } from '@physio/api';
import { Alert, Button, Field, Input, toast } from '@physio/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { errorMessage } from '../../lib/errors';
import { sessionQueryKey, type Session } from '../../lib/session';

/** Sign-up, step two: the code we emailed creates the clinic. */
export function SignupCodeStep({ onResend, onBack }: { onResend: () => Promise<void>; onBack: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'verify' | 'resend' | null>(null);

  const run = async (what: 'verify' | 'resend', action: () => Promise<void>) => {
    setBusy(what);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(e instanceof ApiError ? (e.fieldError('code') ?? errorMessage(e)) : errorMessage(e));
      setCode('');
    } finally {
      setBusy(null);
    }
  };

  const verify = (e: FormEvent) => {
    e.preventDefault();
    void run('verify', async () => {
      const result = await unwrap(api.POST('/auth/signup/verify', { body: { code } }));
      queryClient.clear();
      queryClient.setQueryData(sessionQueryKey, (result as unknown as { data: Session }).data);
      navigate('/welcome', { replace: true });
    });
  };

  return (
    <form onSubmit={verify} className="space-y-4" noValidate>
      {error && <Alert tone="danger">{error}</Alert>}
      <Field label={t('signup.code')} required>
        <Input autoFocus dir="ltr" inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="text-center text-lg tracking-[0.4em] pointer-coarse:text-lg" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
      </Field>
      <Button type="submit" size="lg" className="w-full" loading={busy === 'verify'} disabled={code.length !== 6 || busy === 'resend'}>{t('signup.verify')}</Button>
      <p className="text-sm text-fg-muted">{t('signup.codeHelp')}</p>
      <div className="flex flex-wrap justify-between gap-2">
        <Button type="button" variant="ghost" onClick={onBack}>{t('signup.changeEmail')}</Button>
        <Button type="button" variant="ghost" loading={busy === 'resend'} onClick={() => void run('resend', async () => { await onResend(); toast.success(t('signup.codeResent')); })}>{t('signup.resend')}</Button>
      </div>
    </form>
  );
}

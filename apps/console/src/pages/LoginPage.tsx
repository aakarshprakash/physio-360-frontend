import { api, ApiError, unwrap } from '@physio/api';
import { Alert, Button, Field, Input, Logo } from '@physio/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';

export interface Admin {
  id: number;
  name: string;
  email: string;
}

type CodeStep = { two_factor: 'required' } | { two_factor: 'setup'; secret: string; qr: string };

/** Email and password, then the code from an authenticator app. The first sign-in sets the app up. */
export function LoginPage() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [step, setStep] = useState<CodeStep | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const backToPassword = () => {
    setStep(null);
    setCode('');
    setPassword('');
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (!step) {
        const r = await unwrap(api.POST('/platform/auth/login', { body: { email, password } }));
        setStep((r as unknown as { data: CodeStep }).data);
        return;
      }
      const r = await unwrap(api.POST('/platform/auth/two-factor', { body: { code } }));
      client.clear();
      client.setQueryData(['admin'], (r as unknown as { data: Admin }).data);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? (err.fieldError('email') ?? err.fieldError('code') ?? err.message) : 'Sign-in failed');
      setCode('');
      if (err instanceof ApiError && err.code === 'two_factor_expired') backToPassword();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-dvh place-items-center bg-sidebar px-4 py-8">
      <form className="w-full max-w-sm rounded-2xl bg-surface p-7 shadow-pop" onSubmit={(e) => void submit(e)}>
        <Logo />
        <h1 className="mt-6 text-xl font-bold">{step?.two_factor === 'setup' ? 'Set up two-step sign-in' : 'SYSNAC Console'}</h1>
        <p className="mt-1 text-sm text-fg-muted">
          {!step
            ? 'Operator access to clinic tenants.'
            : step.two_factor === 'setup'
              ? 'Scan this with an authenticator app (Google Authenticator, Microsoft Authenticator, Authy), then enter the code it shows.'
              : 'Enter the code your authenticator app shows for SYSNAC Console.'}
        </p>
        <div className="mt-6 space-y-4">
          {error && <Alert tone="danger">{error}</Alert>}
          {!step && (
            <>
              <Field label="Email" required><Input type="email" autoComplete="username" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
              <Field label="Password" required><Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
            </>
          )}
          {step?.two_factor === 'setup' && (
            <div className="space-y-2 text-center">
              <img src={step.qr} alt="QR code for your authenticator app" className="mx-auto size-[220px] rounded-lg bg-white p-2" />
              <p className="text-xs text-fg-muted">Cannot scan? Type this key into the app:</p>
              <code data-testid="totp-secret" className="block rounded-lg bg-surface-3 p-2 text-xs break-all">{step.secret.replace(/(.{4})/g, '$1 ').trim()}</code>
            </div>
          )}
          {step && (
            <Field label="6-digit code" required>
              <Input autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="text-center text-lg tracking-[0.4em]" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
            </Field>
          )}
          <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!!step && code.length !== 6}>{step ? 'Verify' : 'Sign in'}</Button>
          {step && <Button type="button" variant="ghost" className="w-full" onClick={() => { backToPassword(); setError(null); }}>Back</Button>}
        </div>
      </form>
    </div>
  );
}

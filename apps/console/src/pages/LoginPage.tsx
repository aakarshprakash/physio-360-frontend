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

/**
 * Email and password, then the code from an authenticator app. The app is enrolled only by an
 * operator on the server (platform:create-admin / platform:reset-2fa): the API never sends a secret
 * here, and an operator without one gets a 422 whose message the form shows.
 */
export function LoginPage() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [codeStep, setCodeStep] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const backToPassword = () => {
    setCodeStep(false);
    setCode('');
    setPassword('');
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (!codeStep) {
        await unwrap(api.POST('/platform/auth/login', { body: { email, password } }));
        setCodeStep(true);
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
        <h1 className="mt-6 text-xl font-bold">SYSNAC Console</h1>
        <p className="mt-1 text-sm text-fg-muted">
          {codeStep ? 'Enter the code your authenticator app shows for SYSNAC Console.' : 'Operator access to clinic tenants.'}
        </p>
        <div className="mt-6 space-y-4">
          {error && <Alert tone="danger">{error}</Alert>}
          {!codeStep && (
            <>
              <Field label="Email" required><Input type="email" autoComplete="username" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
              <Field label="Password" required><Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
            </>
          )}
          {codeStep && (
            <Field label="6-digit code" required>
              <Input autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="text-center text-lg tracking-[0.4em]" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
            </Field>
          )}
          <Button type="submit" size="lg" className="w-full" loading={busy} disabled={codeStep && code.length !== 6}>{codeStep ? 'Verify' : 'Sign in'}</Button>
          {codeStep && <Button type="button" variant="ghost" className="w-full" onClick={() => { backToPassword(); setError(null); }}>Back</Button>}
        </div>
      </form>
    </div>
  );
}

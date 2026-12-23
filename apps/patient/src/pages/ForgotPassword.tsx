import { api, ApiError, unwrap } from '@physio/api';
import { Alert, Button, Field, Input } from '@physio/ui';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

type Account = { id: number; first_name: string };

interface Props {
  clinic: string;
  login: string;
  onDone: (login: string) => void;
  onBack: () => void;
}

/** Forgot password: a 6-digit code goes to the account's email or phone, then a new password. */
export function ForgotPassword({ clinic: initialClinic, login: initialLogin, onDone, onBack }: Props) {
  const { t } = useTranslation();
  const [clinic, setClinic] = useState(initialClinic);
  const [login, setLogin] = useState(initialLogin);
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [codeWrong, setCodeWrong] = useState(false);
  const [busy, setBusy] = useState(false);

  const who = () => ({ clinic: clinic.trim().toLowerCase(), login: login.trim() });

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (err) {
      if (!(err instanceof ApiError)) return setError(t('common:errors.network'));
      if (err.status === 409 && err.code === 'choose_account') {
        setAccounts((err.body.accounts as Account[] | undefined) ?? []);
        return;
      }
      if (err.code === 'invalid_code') {
        setCodeWrong(true);
        setAccounts(null);
        return setError(t('auth.codeInvalid'));
      }
      setError(err.fieldError('password') ?? err.fieldError('code') ?? err.fieldError('login') ?? err.fieldError('clinic') ?? err.message);
    } finally {
      setBusy(false);
    }
  };

  const sendCode = (e?: FormEvent) => {
    e?.preventDefault();
    void run(async () => {
      await unwrap(api.POST('/patient/auth/forgot', { body: who() }));
      setSent(true);
      setCode('');
      setAccounts(null);
      setCodeWrong(false);
      setNotice(t('auth.codeSent'));
    });
  };

  const reset = (accountId?: number) =>
    void run(async () => {
      await unwrap(api.POST('/patient/auth/reset', { body: { ...who(), code, password, password_confirmation: confirmation, ...(accountId ? { account_id: accountId } : {}) } }));
      onDone(login.trim());
    });

  if (!sent) {
    return (
      <form className="space-y-4" onSubmit={sendCode}>
        {error && <Alert tone="danger">{error}</Alert>}
        <Field label={t('auth.clinic')} hint={t('auth.clinicHint')} required>
          <Input autoCapitalize="none" autoCorrect="off" value={clinic} onChange={(e) => setClinic(e.target.value)} />
        </Field>
        <Field label={t('auth.login')} required>
          <Input autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={login} onChange={(e) => setLogin(e.target.value)} />
        </Field>
        <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!clinic.trim() || !login.trim()}>{t('auth.sendCode')}</Button>
        <Button type="button" variant="ghost" className="w-full" onClick={onBack}>{t('auth.backToLogin')}</Button>
      </form>
    );
  }

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); reset(); }}>
      {notice && !error && <Alert tone="success">{notice}</Alert>}
      {error && <Alert tone="danger">{error}</Alert>}
      {accounts ? (
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium">{t('auth.chooseAccount')}</legend>
          {accounts.map((a) => (
            <Button key={a.id} type="button" variant="outline" size="lg" className="w-full justify-start" disabled={busy} onClick={() => reset(a.id)}>{a.first_name}</Button>
          ))}
        </fieldset>
      ) : (
        <>
          <Field label={t('auth.code')} required>
            <Input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" maxLength={6} className="tabular tracking-[0.3em]" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
          </Field>
          <Field label={t('auth.newPassword')} hint={t('auth.passwordRule')} required>
            <Input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <Field label={t('auth.confirm')} required>
            <Input type="password" autoComplete="new-password" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} />
          </Field>
          <Button type="submit" size="lg" className="w-full" loading={busy} disabled={code.length !== 6 || !password || !confirmation}>{t('auth.resetSubmit')}</Button>
        </>
      )}
      <Button type="button" variant={codeWrong ? 'outline' : 'ghost'} className="w-full" disabled={busy} onClick={() => sendCode()}>{t('auth.resend')}</Button>
      <Button type="button" variant="ghost" className="w-full" onClick={onBack}>{t('auth.backToLogin')}</Button>
    </form>
  );
}

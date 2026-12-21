import { useState } from 'react';
import { Button } from './button';
import { ConfirmDialog } from './dialog';
import { Alert } from './feedback';
import { Field, Input } from './form';
import { Select } from './select';

export interface SmtpSettings {
  host: string;
  port: number;
  username: string;
  from_address: string;
  from_name: string;
}

export interface SmtpLabels {
  host: string;
  port: string;
  username: string;
  password: string;
  passwordKeep: string;
  fromAddress: string;
  fromName: string;
  save: string;
  test: string;
  testHint: string;
  remove: string;
  removeConfirm: string;
  cancel: string;
}

const EMPTY: SmtpSettings = { host: '', port: 587, username: '', from_address: '', from_name: '' };

/** Outgoing mail server settings with a test button. The saved password is never shown. */
export function SmtpForm({ saved, canTest, labels, onSave, onTest, onRemove }: {
  saved: SmtpSettings | null;
  canTest: boolean;
  labels: SmtpLabels;
  /** Resolves to messages per field; empty when saved. */
  onSave: (values: SmtpSettings & { password: string | null }) => Promise<Record<string, string>>;
  onTest: () => Promise<{ ok: boolean; message: string }>;
  onRemove: () => Promise<void>;
}) {
  const [draft, setDraft] = useState<SmtpSettings | null>(null);
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<'save' | 'test' | null>(null);
  const [tested, setTested] = useState<{ ok: boolean; message: string } | null>(null);
  const values = draft ?? saved ?? EMPTY;
  const changed = draft !== null || password !== '';
  const set = (key: keyof SmtpSettings) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setDraft({ ...values, [key]: key === 'port' ? Number(e.target.value) : e.target.value });

  const run = async (what: 'save' | 'test', action: () => Promise<void>) => {
    setBusy(what);
    setTested(null);
    try {
      await action();
    } finally {
      setBusy(null);
    }
  };

  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void run('save', async () => {
          const problems = await onSave({ ...values, password: password || null });
          setErrors(problems);
          if (Object.keys(problems).length === 0) {
            setDraft(null);
            setPassword('');
          }
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={labels.host} error={errors.host} required><Input dir="ltr" autoComplete="off" placeholder="smtp.example.com" value={values.host} onChange={set('host')} /></Field>
        <Field label={labels.port} error={errors.port} required>
          <Select value={values.port} onChange={set('port')}>
            <option value={587}>587 (STARTTLS)</option>
            <option value={465}>465 (SSL/TLS)</option>
            <option value={2525}>2525 (STARTTLS)</option>
          </Select>
        </Field>
        <Field label={labels.username} error={errors.username} required><Input dir="ltr" autoComplete="off" value={values.username} onChange={set('username')} /></Field>
        <Field label={labels.password} error={errors.password} hint={saved ? labels.passwordKeep : undefined} required={!saved}>
          <Input type="password" dir="ltr" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Field label={labels.fromAddress} error={errors.from_address} required><Input type="email" dir="ltr" autoComplete="off" value={values.from_address} onChange={set('from_address')} /></Field>
        <Field label={labels.fromName} error={errors.from_name} required><Input autoComplete="off" value={values.from_name} onChange={set('from_name')} /></Field>
      </div>
      {tested && <Alert tone={tested.ok ? 'success' : 'danger'}>{tested.message}</Alert>}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <p className="me-auto text-xs text-fg-muted">{labels.testHint}</p>
        {saved && (
          <ConfirmDialog
            tone="danger"
            title={labels.remove}
            description={labels.removeConfirm}
            confirmLabel={labels.remove}
            cancelLabel={labels.cancel}
            onConfirm={onRemove}
            trigger={<Button type="button" variant="danger-ghost">{labels.remove}</Button>}
          />
        )}
        <Button type="button" variant="outline" disabled={!canTest || changed || busy === 'save'} loading={busy === 'test'} onClick={() => void run('test', async () => setTested(await onTest()))}>
          {labels.test}
        </Button>
        <Button type="submit" disabled={!changed || busy === 'test'} loading={busy === 'save'}>{labels.save}</Button>
      </div>
    </form>
  );
}

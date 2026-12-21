import { api, ApiError, unwrap } from '@physio/api';
import { Alert, Card, CardContent, CardHeader, PageHeader, Skeleton, SmtpForm, toast, type SmtpSettings } from '@physio/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';

const LABELS = {
  host: 'Mail server (host)',
  port: 'Port',
  username: 'Username',
  password: 'Password',
  passwordKeep: 'Leave empty to keep the saved password.',
  fromAddress: 'From address',
  fromName: 'From name',
  save: 'Save',
  test: 'Send test email',
  testHint: 'The test goes to your own sign-in email. Save changes before testing.',
  remove: 'Remove',
  removeConfirm: 'Email goes out through the server set in the .env file again, if there is one.',
  cancel: 'Cancel',
};

/** SYSNAC's outgoing mail server. Clinics without their own use it too. */
export function EmailPage() {
  const client = useQueryClient();
  const { data } = useQuery({
    queryKey: ['platform-email'],
    queryFn: async () => ((await unwrap(api.GET('/platform/email'))) as unknown as { data: { smtp: SmtpSettings | null; can_send: boolean } }).data,
  });
  const refresh = () => client.invalidateQueries({ queryKey: ['platform-email'] });

  return (
    <div className="space-y-5">
      <PageHeader title="Email" description="The mail server for sign-up codes, password resets, support replies, and clinics that have not set up their own." />
      {!data ? (
        <Skeleton className="h-72 rounded-xl" />
      ) : (
        <>
          {!data.can_send && <Alert tone="warning">No mail server is set up, so no email reaches anyone and new clinics cannot sign up. Enter one below.</Alert>}
          <Card>
            <CardHeader title="Mail server (SMTP)" description={data.smtp ? 'In use.' : data.can_send ? 'Using the server from the .env file. Settings saved here replace it.' : 'Your email provider lists these values under "SMTP settings".'} />
            <CardContent>
              <SmtpForm
                saved={data.smtp}
                canTest={data.can_send}
                labels={LABELS}
                onSave={async (values) => {
                  try {
                    await unwrap(api.PUT('/platform/email', { body: values as never }));
                    toast.success('Email settings saved. Send a test email to check them.');
                    await refresh();
                    return {};
                  } catch (e) {
                    if (e instanceof ApiError && e.isValidation) return Object.fromEntries(Object.entries(e.errors).map(([k, v]) => [k, v[0] ?? '']));
                    toast.error(e instanceof Error ? e.message : 'Failed');
                    return { form: 'failed' };
                  }
                }}
                onTest={async () => {
                  try {
                    const r = (await unwrap(api.POST('/platform/email/test'))) as unknown as { data: { sent_to: string } };
                    return { ok: true, message: `Test email sent to ${r.data.sent_to}. Check that it arrived, and not in spam.` };
                  } catch (e) {
                    return { ok: false, message: e instanceof Error ? e.message : 'Failed' };
                  }
                }}
                onRemove={async () => {
                  try {
                    await unwrap(api.DELETE('/platform/email'));
                  } catch (e) {
                    toast.error(e instanceof Error ? e.message : 'Failed');
                    throw e; // keeps the dialog open
                  }
                  toast.success('Mail server removed');
                  await refresh();
                }}
              />
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

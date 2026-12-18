import { api, ApiError, unwrap } from '@physio/api';
import { Badge, Card, CardContent, CardHeader, Skeleton, SmtpForm, toast, type SmtpSettings } from '@physio/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Forbidden } from '../../components/Forbidden';
import { errorMessage, toastError } from '../../lib/errors';
import { useSession } from '../../lib/session';

const queryKey = ['clinic-email'];

/** The clinic's own outgoing mail server, on every plan. Without one, its email goes out through SYSNAC's. */
export function EmailSection() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { can, session } = useSession();
  const allowed = can('settings.manage');
  const { data } = useQuery({
    queryKey,
    enabled: allowed,
    queryFn: async () => ((await unwrap(api.GET('/settings/email'))) as unknown as { data: { smtp: SmtpSettings | null } }).data,
  });
  if (!allowed) return <Forbidden />;
  if (!data) return <Skeleton className="h-72 rounded-xl" />;
  const refresh = () => queryClient.invalidateQueries({ queryKey });
  const label = (key: string) => t(`settings.smtp.${key}`);

  return (
    <Card>
      <CardHeader title={t('settings.smtp.title')} description={t('settings.smtp.help')} action={<Badge tone={data.smtp ? 'success' : 'neutral'}>{data.smtp ? t('settings.connected') : t('settings.notConnected')}</Badge>} />
      <CardContent>
        <SmtpForm
          saved={data.smtp}
          canTest={data.smtp !== null}
          labels={{
            host: label('host'), port: label('port'), username: label('username'), password: label('password'), passwordKeep: label('passwordKeep'),
            fromAddress: label('fromAddress'), fromName: label('fromName'), save: t('common:actions.save'), test: label('test'),
            testHint: t('settings.smtp.testHint', { email: session.user.email }), remove: t('settings.disconnect'), removeConfirm: label('removeConfirm'), cancel: t('common:actions.cancel'),
          }}
          onSave={async (values) => {
            try {
              await unwrap(api.PUT('/settings/email', { body: values as never }));
              toast.success(t('settings.saved'));
              await refresh();
              return {};
            } catch (e) {
              if (e instanceof ApiError && e.isValidation) return Object.fromEntries(Object.entries(e.errors).map(([k, v]) => [k, v[0] ?? '']));
              toastError(e);
              return { form: 'failed' };
            }
          }}
          onTest={async () => {
            try {
              const r = (await unwrap(api.POST('/settings/email/test'))) as unknown as { data: { sent_to: string } };
              return { ok: true, message: t('settings.smtp.testSent', { email: r.data.sent_to }) };
            } catch (e) {
              return { ok: false, message: errorMessage(e) };
            }
          }}
          onRemove={async () => {
            try {
              await unwrap(api.DELETE('/settings/email'));
            } catch (e) {
              toastError(e);
              throw e; // keeps the dialog open
            }
            await refresh();
          }}
        />
      </CardContent>
    </Card>
  );
}

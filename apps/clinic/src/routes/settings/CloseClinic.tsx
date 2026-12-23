import { api, unwrap } from '@physio/api';
import { Alert, Button, Card, CardContent, CardHeader, ConfirmDialog, Field, Input, toast } from '@physio/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ExportMenu } from '../../components/ExportMenu';
import { toastError } from '../../lib/errors';
import { useFormat } from '../../lib/format';
import { useSession } from '../../lib/session';

const queryKey = ['clinic-closure'];

/** Owner only: leave Physio360 and have the clinic's data erased. At once if it never paid, otherwise after a grace period. */
export function CloseClinic() {
  const { t } = useTranslation();
  const f = useFormat();
  const queryClient = useQueryClient();
  const { session, signOut } = useSession();
  const isOwner = session.user.roles?.includes('owner') ?? false;
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');

  const { data } = useQuery({ queryKey, enabled: isOwner, queryFn: () => unwrap(api.GET('/settings/clinic/closure')) });

  const close = useMutation({
    mutationFn: () => unwrap(api.POST('/settings/clinic/closure', { body: { password, confirm_name: name.trim() } })),
    onSuccess: async (result) => {
      setPassword('');
      setName('');
      if (result.data.closed) {
        toast.success(t('settings.closure.closedNow'));
        await signOut();
        return;
      }
      queryClient.setQueryData(queryKey, result);
    },
    onError: toastError,
  });
  const keep = useMutation({
    mutationFn: () => unwrap(api.DELETE('/settings/clinic/closure')),
    onSuccess: (result) => {
      queryClient.setQueryData(queryKey, result);
      toast.success(t('settings.closure.kept'));
    },
    onError: toastError,
  });

  if (!isOwner || !data) return null;
  const { closes_at: closesAt, immediate, grace_days: days } = data.data;
  const exportNote = t('settings.closure.exportFirst'); // exports are offered while closing, whatever the plan

  return (
    <Card>
      <CardHeader title={t('settings.closure.title')} />
      <CardContent className="space-y-4">
        {closesAt ? (
          <>
            <Alert tone="danger" title={t('settings.closure.scheduledTitle')}>{t('settings.closure.scheduled', { date: f.instant(closesAt, 'd MMM yyyy') })} {exportNote}</Alert>
            <div className="flex flex-wrap gap-2">
              <ExportMenu leaving path="/exports/patients" filename="patients" label={t('reports.exportPatients')} />
              <ExportMenu leaving path="/exports/invoices" filename="invoices" label={t('reports.exportInvoices')} />
              <Button variant="outline" loading={keep.isPending} onClick={() => keep.mutate()}>{t('settings.closure.keep')}</Button>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm text-fg-muted">{t('settings.closure.intro')}</p>
            <p className="text-sm text-fg-muted">{exportNote}</p>
            <p className="text-sm font-medium">{immediate ? t('settings.closure.immediate') : t('settings.closure.grace', { days })}</p>
            <div className="flex flex-wrap gap-2">
              <ExportMenu leaving path="/exports/patients" filename="patients" label={t('reports.exportPatients')} />
              <ExportMenu leaving path="/exports/invoices" filename="invoices" label={t('reports.exportInvoices')} />
              <ConfirmDialog
                tone="danger"
                title={t('settings.closure.confirmTitle')}
                description={immediate ? t('settings.closure.immediate') : t('settings.closure.grace', { days })}
                confirmLabel={t('settings.closure.action')}
                cancelLabel={t('common:actions.cancel')}
                onConfirm={() => close.mutateAsync()}
                trigger={<Button variant="danger">{t('settings.closure.action')}</Button>}
              >
                <div className="space-y-3">
                  <Field label={t('settings.closure.confirmName', { name: session.tenant.name })} required>
                    <Input value={name} autoComplete="off" onChange={(e) => setName(e.target.value)} />
                  </Field>
                  <Field label={t('settings.closure.password')} required>
                    <Input type="password" value={password} autoComplete="current-password" onChange={(e) => setPassword(e.target.value)} />
                  </Field>
                </div>
              </ConfirmDialog>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

import { api, openFile, unwrap } from '@physio/api';
import { Alert, Badge, Button, Card, EmptyState, PageHeader, Skeleton, toast, type BadgeTone } from '@physio/ui';
import { useMutation } from '@tanstack/react-query';
import { CreditCard, Download, ReceiptText } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { useMyInvoices } from '../lib/data';
import { useFormat, useSession } from '../lib/session';
import { errorText } from './util';

const PAYING_KEY = 'physio360.paying';

/**
 * Razorpay sends the patient back with ?razorpay_payment_link_status=paid&razorpay_payment_link_reference_id=<number>-<time>
 * before its webhook has recorded the payment. Until then that invoice must not look payable again.
 */
function useReturnedPayment() {
  const [params] = useSearchParams();
  const paid = params.get('razorpay_payment_link_status') === 'paid';
  const reference = params.get('razorpay_payment_link_reference_id') ?? '';
  let started: string | null = null;
  try {
    started = sessionStorage.getItem(PAYING_KEY);
  } catch {
    /* storage blocked: the reference alone still works */
  }
  return { paid, isProcessing: (number: string) => paid && (reference.startsWith(`${number}-`) || started === number) };
}

export function BillingPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const { clinic } = useSession();
  const returned = useReturnedPayment();
  const { data, isLoading } = useMyInvoices(returned.paid);

  const pay = useMutation({
    mutationFn: ({ id }: { id: number; number: string }) => unwrap(api.POST('/patient/invoices/{invoice}/pay', { params: { path: { invoice: id } } })),
    onSuccess: (r, { number }) => {
      try {
        sessionStorage.setItem(PAYING_KEY, number);
      } catch {
        /* ignore */
      }
      // Payment happens on Razorpay's hosted page; the signed webhook records it.
      window.location.assign((r as unknown as { data: { url: string } }).data.url);
    },
    onError: (e) => toast.error(errorText(e)),
  });

  return (
    <div>
      <PageHeader title={t('billing.title')} />
      <div className="space-y-3">
        {isLoading ? (
          <Skeleton className="h-24 rounded-2xl" />
        ) : !data?.length ? (
          <Card><EmptyState icon={<ReceiptText />} title={t('billing.none')} /></Card>
        ) : (
          data.map((inv) => {
            const open = inv.status === 'posted' && inv.balance_minor > 0;
            const processing = open && !!inv.number && returned.isProcessing(inv.number);
            const due = open && !processing;
            const [label, tone]: [string, BadgeTone] = processing ? [t('billing.processing'), 'info']
              : due ? [t('billing.due'), 'warning']
              : inv.status === 'credited' ? [t('billing.credited'), 'neutral']
              : inv.status === 'void' ? [t('billing.void'), 'neutral']
              : [t('billing.paid'), 'success'];
            return (
              <Card key={inv.id} className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="tabular font-semibold">{inv.number}</p>
                    <p className="text-sm text-fg-muted">{inv.issue_date && f.local(inv.issue_date, 'd MMM yyyy')}</p>
                  </div>
                  <Badge tone={tone}>{label}</Badge>
                </div>
                {processing && <Alert tone="info" className="mt-3">{t('billing.processingHint')}</Alert>}
                <div className="mt-3 flex items-end justify-between gap-3">
                  <div className="text-sm">
                    <p className="text-fg-muted">{t('billing.total')}: <span className="tabular font-medium text-fg">{f.money(inv.total_minor)}</span></p>
                    {due && <p className="text-fg-muted">{t('billing.balance')}: <span className="tabular font-semibold text-fg">{f.money(inv.balance_minor)}</span></p>}
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => openFile(`/patient/invoices/${inv.id}/pdf`).catch((e) => toast.error(errorText(e)))}><Download />{t('billing.download')}</Button>
                    {due && clinic.online_payments_enabled && (
                      <Button size="sm" loading={pay.isPending && pay.variables?.id === inv.id} onClick={() => pay.mutate({ id: inv.id, number: inv.number ?? '' })}><CreditCard />{t('billing.pay')}</Button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })
        )}
      </div>
    </div>
  );
}

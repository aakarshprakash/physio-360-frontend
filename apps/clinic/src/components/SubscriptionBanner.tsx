import { Alert, Button } from '@physio/ui';
import { Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useFormat } from '../lib/format';
import { useSession, type Subscription } from '../lib/session';

function usePlanName(subscription: Subscription): string {
  const { t } = useTranslation();
  if (subscription.is_trial) return t('subscription.trialName');
  return subscription.plan_name ? t('subscription.planName', { name: subscription.plan_name }) : t('subscription.none');
}

const PLAN_PAGE = '/settings?section=subscription';

/**
 * Trial countdown and expiry notices. The approaching end date is shown to
 * whoever manages the clinic; once it has passed everyone is told, because
 * saving will stop.
 */
export function SubscriptionBanner() {
  const { t } = useTranslation();
  const { session, can } = useSession();
  const f = useFormat();
  const s = session.subscription;
  const plan = usePlanName(s);
  const manager = can('settings.manage');
  const losing = s.expiring_features?.length
    ? ` ${t('subscription.losingFeatures', { features: s.expiring_features.map((k) => t(`subscription.features.${k}`, { defaultValue: k })).join(', ') })}`
    : '';

  if (s.state === 'none') return null;

  // A quiet countdown during the trial, with the way to upgrade.
  if (s.state === 'active') {
    if (!s.is_trial || !manager) return null;
    return (
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-primary/20 bg-primary-soft px-4 py-2.5 text-sm text-primary-soft-fg">
        <Sparkles className="size-4 shrink-0" />
        <span className="flex-1">{t('subscription.trialBanner', { count: s.days_left ?? 0, date: f.local(s.ends_on) })}{losing}</span>
        <Button size="sm" asChild><Link to={PLAN_PAGE}>{t('subscription.choosePlan')}</Link></Button>
      </div>
    );
  }
  if (s.state === 'expiring' && !manager) return null;

  const values = { plan, date: f.local(s.ends_on), readOnlyFrom: f.local(s.read_only_from), days: s.days_left };
  const message =
    s.state === 'expiring' && s.days_left === 0 ? t('subscription.expiringToday', values) : t(`subscription.${s.state}`, values);

  return (
    <Alert tone={s.state === 'expired' ? 'danger' : 'warning'} className="mb-4">
      {message}{losing}{' '}
      {manager ? (
        // A trial is not renewed: the clinic picks its first plan.
        <Link to={PLAN_PAGE} className="font-semibold underline">{t(s.is_trial ? 'subscription.choosePlan' : 'subscription.renewNow')}</Link>
      ) : (
        <span>{t('subscription.askOwner')}</span>
      )}
    </Alert>
  );
}

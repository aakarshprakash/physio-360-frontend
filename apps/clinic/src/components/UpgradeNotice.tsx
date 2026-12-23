import { Button, Card, ErrorState } from '@physio/ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useSession } from '../lib/session';

/** Shown instead of a page the clinic's plan does not include. The API refuses it too. */
export function UpgradeNotice({ feature }: { feature: string }) {
  const { t } = useTranslation();
  const { can } = useSession();

  return (
    <ErrorState
      title={t('subscription.locked.title')}
      description={t('subscription.locked.text', { feature: t(`subscription.features.${feature}`, { defaultValue: feature }) })}
      action={
        can('settings.manage') ? (
          <Button asChild>
            <Link to="/settings?section=subscription">{t('subscription.locked.cta')}</Link>
          </Button>
        ) : (
          <p className="text-sm text-fg-muted">{t('subscription.locked.askOwner')}</p>
        )
      }
    />
  );
}

/** Renders its children only when the plan includes the feature. */
export function RequireFeature({ feature, children }: { feature: string; children: ReactNode }) {
  const { hasFeature } = useSession();
  return hasFeature(feature) ? <>{children}</> : <UpgradeNotice feature={feature} />;
}

/** The page stays readable after a downgrade (the API still serves its GETs); the notice explains why changes are off. */
export function ReadOnlyWithoutFeature({ feature, children }: { feature: string; children: ReactNode }) {
  const { hasFeature } = useSession();
  return (
    <>
      {!hasFeature(feature) && (
        <Card className="mb-5">
          <UpgradeNotice feature={feature} />
        </Card>
      )}
      {children}
    </>
  );
}

import { Button, ErrorState } from '@physio/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

/** A list that could not be loaded. Never show the "nothing here yet" state for this: staff would re-enter records that exist. */
export function LoadFailed() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const retry = () => void queryClient.refetchQueries({ type: 'active', predicate: (q) => q.state.status === 'error' });

  return <ErrorState title={t('common:errors.generic')} action={<Button variant="outline" onClick={retry}>{t('common:actions.retry')}</Button>} />;
}

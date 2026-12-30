import { Button, Card, CardContent, CardHeader, PageHeader } from '@physio/ui';
import { ArrowRight, ChevronDown, LifeBuoy, Lock } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useNavGroups } from '../../components/useNavGroups';

/** A short guide and a link for every page the user has in the sidebar. */
export function HelpPage() {
  const { t } = useTranslation();
  const { visibleGroups, isLocked } = useNavGroups();

  return (
    <div>
      <PageHeader title={t('help.title')} description={t('help.subtitle')} actions={<Button variant="outline" asChild><Link to="/support"><LifeBuoy />{t('help.contact')}</Link></Button>} />
      <div className="max-w-3xl space-y-5">
        {visibleGroups.map((group) => (
          <Card key={group.key}>
            <CardHeader title={group.label} />
            <CardContent className="space-y-2">
              {group.items.map((item) => {
                const locked = isLocked(item);
                return (
                  <details key={item.key} className="group rounded-xl border border-border px-4 py-3 open:bg-surface-2">
                    <summary className="flex cursor-pointer list-none items-center gap-3 marker:hidden">
                      <item.icon className="size-5 shrink-0 text-primary" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold">{item.label}</span>
                        <span className="block text-sm text-fg-muted">{t(`help.guides.${item.key}.what`)}</span>
                      </span>
                      {locked && <Lock className="size-4 shrink-0 text-fg-muted" role="img" aria-label={t('subscription.locked.title')} />}
                      <ChevronDown className="size-4 shrink-0 text-fg-subtle transition-transform group-open:rotate-180" aria-hidden />
                    </summary>
                    <ol className="mt-3 list-decimal space-y-1.5 ps-5 text-sm text-fg-muted">
                      {(t(`help.guides.${item.key}.steps`, { returnObjects: true }) as string[]).map((step) => <li key={step}>{step}</li>)}
                    </ol>
                    <Button size="sm" className="mt-3" asChild>
                      <Link to={locked ? '/settings?section=subscription' : item.to}>
                        {locked ? t('subscription.locked.cta') : t('help.open', { page: item.label })}
                        <ArrowRight className="rtl:rotate-180" />
                      </Link>
                    </Button>
                  </details>
                );
              })}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

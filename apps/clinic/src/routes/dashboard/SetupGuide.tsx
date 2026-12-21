import { api, unwrap } from '@physio/api';
import { Button, Card, cn, ProgressBar } from '@physio/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, CalendarPlus, Check, ChevronDown, Globe, PartyPopper, ReceiptText, Rocket, Stethoscope, UserPlus, Users, X, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { toastError } from '../../lib/errors';
import { useSession } from '../../lib/session';

interface Guide {
  steps: { key: string; done: boolean }[];
  completed: number;
  total: number;
  dismissed: boolean;
}

// Routes newer than the generated API types go through a loose client.
const loose = api as unknown as { GET: (path: string) => Promise<never>; POST: (path: string, init: { body: unknown }) => Promise<never> };

/** Where each step is done, in the order that gets a clinic to its first paid visit fastest. */
const STEPS: Record<string, { to: string; icon: LucideIcon }> = {
  profile: { to: '/settings?section=clinic', icon: Building2 },
  services: { to: '/settings?section=services', icon: Stethoscope },
  team: { to: '/staff', icon: Users },
  booking: { to: '/settings?section=booking', icon: Globe },
  patient: { to: '/patients/new', icon: UserPlus },
  appointment: { to: '/appointments/new', icon: CalendarPlus },
  invoice: { to: '/billing?new=1', icon: ReceiptText },
};

/** "Set up your clinic": a checklist for a new customer. Steps tick themselves as the clinic does the work. */
export function SetupGuide() {
  const { t } = useTranslation();
  const { can } = useSession();
  const queryClient = useQueryClient();
  const allowed = can('settings.manage');
  const [picked, setPicked] = useState<string | null>(null);

  const { data } = useQuery({
    queryKey: ['setup-guide'],
    queryFn: async () => ((await unwrap(loose.GET('/setup-guide'))) as unknown as { data: Guide }).data,
    enabled: allowed,
  });

  const update = useMutation({
    mutationFn: async (body: { done?: string; dismissed?: boolean }) => ((await unwrap(loose.POST('/setup-guide', { body }))) as unknown as { data: Guide }).data,
    onSuccess: (guide) => queryClient.setQueryData(['setup-guide'], guide),
    onError: toastError,
  });

  if (!allowed || !data || data.dismissed) return null;

  const finished = data.completed === data.total;
  const current = picked ?? data.steps.find((s) => !s.done)?.key ?? null;
  const progress = t('setup.progress', { done: data.completed, total: data.total });

  return (
    <Card className="overflow-hidden" aria-labelledby="setup-guide-title">
      <div className="flex items-start gap-4 border-b border-border bg-primary-soft/40 px-5 py-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary text-primary-fg">{finished ? <PartyPopper className="size-5" aria-hidden /> : <Rocket className="size-5" aria-hidden />}</span>
        <div className="min-w-0 flex-1">
          <h2 id="setup-guide-title" className="text-base font-semibold">
            {finished ? t('setup.doneTitle') : t('setup.title')}
          </h2>
          <p className="mt-0.5 text-sm text-fg-muted">{finished ? t('setup.doneText') : t('setup.subtitle')}</p>
          <div className="mt-3 flex items-center gap-3">
            <ProgressBar value={(data.completed / data.total) * 100} label={progress} className="max-w-xs flex-1" />
            <span className="tabular text-[13px] font-medium text-fg-muted">{progress}</span>
          </div>
        </div>
        <Button variant="ghost" size="icon-sm" aria-label={t('setup.hide')} title={t('setup.hide')} loading={update.isPending} onClick={() => update.mutate({ dismissed: true })}>
          <X />
        </Button>
      </div>

      {!finished && (
        <ol className="divide-y divide-border">
          {data.steps.map((step, i) => {
            const meta = STEPS[step.key];
            if (!meta) return null;
            const open = current === step.key;
            return (
              <li key={step.key}>
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setPicked(open ? '' : step.key)}
                  className="flex w-full cursor-pointer items-center gap-3 px-5 py-3 text-start transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                >
                  <span className={cn('grid size-6 shrink-0 place-items-center rounded-full border text-xs font-semibold', step.done ? 'border-success bg-success text-white' : 'border-border-strong text-fg-muted')}>
                    {step.done ? <Check className="size-3.5" strokeWidth={3} aria-hidden /> : i + 1}
                  </span>
                  <span className={cn('flex-1 text-sm font-medium', step.done && 'text-fg-muted line-through decoration-fg-subtle/60')}>{t(`setup.steps.${step.key}.title`)}</span>
                  <ChevronDown className={cn('size-4 text-fg-subtle transition-transform', open && 'rotate-180')} aria-hidden />
                </button>
                {open && (
                  <div className="flex flex-wrap items-center gap-3 pe-5 ps-14 pb-4">
                    <p className="max-w-xl flex-1 basis-72 text-sm leading-relaxed text-fg-muted">{t(`setup.steps.${step.key}.text`)}</p>
                    <div className="flex shrink-0 items-center gap-2">
                      <Button asChild size="sm">
                        <Link to={meta.to}>
                          <meta.icon />
                          {t(`setup.steps.${step.key}.action`)}
                        </Link>
                      </Button>
                      {!step.done && (
                        <Button variant="ghost" size="sm" loading={update.isPending} onClick={() => update.mutate({ done: step.key })}>
                          {t('setup.markDone')}
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}

      {finished && (
        <div className="px-5 py-4">
          <Button onClick={() => update.mutate({ dismissed: true })} loading={update.isPending}>
            {t('setup.close')}
          </Button>
        </div>
      )}
    </Card>
  );
}

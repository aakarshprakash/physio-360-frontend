import { Button, Logo } from '@physio/ui';
import { ChevronRight, Globe, Stethoscope, UserPlus, Users, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useFormat } from '../../lib/format';
import { useLightTheme } from '../../lib/hooks';
import { useSession } from '../../lib/session';

/** What a new clinic does first, in the order that gets to a first patient fastest. Each needs the permission its page needs. */
const STEPS: { key: string; to: string; icon: LucideIcon; permission: 'settings.manage' | 'staff.manage' | 'patients.manage' | 'appointments.manage' }[] = [
  { key: 'services', to: '/settings?section=services', icon: Stethoscope, permission: 'settings.manage' },
  { key: 'team', to: '/staff', icon: Users, permission: 'staff.manage' },
  { key: 'patient', to: '/patients?new=1', icon: UserPlus, permission: 'patients.manage' },
  { key: 'booking', to: '/settings?section=booking', icon: Globe, permission: 'settings.manage' },
];

/** Shown once after sign-up, full screen: the trial, and four ways to get started. */
export function WelcomePage() {
  const { t } = useTranslation();
  const f = useFormat();
  useLightTheme(); // the sign-up before it is always light
  const { session, can } = useSession();
  const { subscription } = session;
  const firstName = session.user.name.replace(/^Dr\.?\s+/i, 'Dr. ').split(' ').slice(0, 2).join(' ');
  const steps = STEPS.filter((s) => can(s.permission));

  return (
    <div className="min-h-dvh bg-bg">
      <header className="bg-sidebar">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-6 py-5">
          <Logo inverted className="h-9" />
          <Link to="/" className="text-sm font-medium text-sidebar-fg hover:text-white">{t('welcome.skip')}</Link>
        </div>
        <div className="mx-auto max-w-3xl px-6 pb-24 pt-10">
          <h1 className="text-[2.25rem] font-semibold leading-[1.1] tracking-tight text-white sm:text-[2.75rem]">{t('welcome.title', { name: firstName })}</h1>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-sidebar-fg">
            {t('welcome.intro', { clinic: session.tenant.name })}
            {subscription.is_trial && subscription.ends_on && <> {t('welcome.trial', { date: f.local(subscription.ends_on, 'd MMMM yyyy') })}</>}
          </p>
        </div>
      </header>

      <main id="main" className="mx-auto -mt-14 max-w-3xl px-6 pb-16">
        <section aria-labelledby="welcome-setup" className="rounded-2xl border border-border bg-surface shadow-pop">
          <h2 id="welcome-setup" className="px-6 pb-3 pt-5 text-base font-semibold text-fg">{t('welcome.setupTitle')}</h2>
          <ul className="divide-y divide-border border-t border-border">
            {steps.map((step) => (
              <li key={step.key}>
                <Link to={step.to} className="group flex items-center gap-4 px-6 py-4 transition-colors last:rounded-b-2xl hover:bg-surface-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary-soft-fg"><step.icon className="size-5" aria-hidden /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold text-fg">{t(`welcome.steps.${step.key}.title`)}</span>
                    <span className="mt-0.5 block text-sm leading-snug text-fg-muted">{t(`welcome.steps.${step.key}.text`)}</span>
                  </span>
                  <span className="hidden shrink-0 text-sm font-medium text-primary sm:block">{t(`welcome.steps.${step.key}.action`)}</span>
                  <ChevronRight className="size-5 shrink-0 text-fg-subtle transition-transform group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
          <Button asChild size="lg"><Link to="/">{t('welcome.dashboard')}</Link></Button>
          <p className="text-sm text-fg-muted">
            {t('welcome.help')}{' '}
            <Link to="/support" className="font-medium text-primary hover:underline">{t('welcome.helpLink')}</Link>
          </p>
        </div>
      </main>
    </div>
  );
}

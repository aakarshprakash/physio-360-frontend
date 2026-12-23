import { Logo } from '@physio/ui';
import { ShieldCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { LanguageMenu } from '../../components/AppShell';
import { useLightTheme } from '../../lib/hooks';
import { RecoveryChart } from './RecoveryChart';

/** `wide` gives forms with side-by-side fields more room. */
export function AuthLayout({ title, subtitle, wide, children }: { title: string; subtitle?: string; wide?: boolean; children: ReactNode }) {
  const { t } = useTranslation();
  useLightTheme();
  return (
    <div className="grid min-h-dvh bg-surface lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      {/* The column fills the grid row (min-h-dvh) via flex, not a calc()'d min-height: that left a sliver of page scroll on iPhone. */}
      <main className="flex flex-col px-6 py-6 sm:px-12">
        <div className={`mx-auto flex w-full flex-1 flex-col ${wide ? 'max-w-[30rem]' : 'max-w-[25rem]'}`}>
          <header className="flex items-center justify-between">
            <Logo className="h-11" />
            <div className="flex items-center gap-1">
              <LanguageMenu persist={false} />
            </div>
          </header>
          <div className="flex flex-1 flex-col justify-center py-8 sm:py-12">
            <h1 className="text-[1.75rem] font-semibold leading-tight tracking-tight text-fg">{title}</h1>
            {subtitle && <p className="mt-2 text-[15px] leading-relaxed text-fg-muted">{subtitle}</p>}
            <div className="mt-8">{children}</div>
          </div>
          <p className="text-xs text-fg-subtle">© {new Date().getFullYear()} SYSNAC</p>
        </div>
      </main>

      <aside className="hidden bg-sidebar px-14 py-12 lg:flex lg:flex-col lg:justify-between">
        <div className="max-w-lg pt-6">
          <p className="text-[2.5rem] font-semibold leading-[1.12] tracking-tight text-balance text-white">{t('auth.heroTitle')}</p>
          <p className="mt-5 text-base leading-relaxed text-sidebar-fg">{t('auth.heroText')}</p>
        </div>
        <RecoveryChart />
        <p className="flex max-w-md items-center gap-2 border-t border-white/15 pt-5 text-sm text-sidebar-muted">
          <ShieldCheck className="size-4 shrink-0 text-sidebar-fg" aria-hidden />
          {t('auth.trust')}
        </p>
      </aside>
    </div>
  );
}

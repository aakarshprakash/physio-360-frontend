import logoUrl from '../assets/logo.png';
import { cn } from '../utils';

/**
 * Physio360 logo (PNG, transparent). The navy wordmark needs a light background, so it sits on a
 * white plate on dark surfaces: always when `inverted` (the dark sidebar), and in dark mode otherwise.
 */
export function Logo({ className, inverted }: { className?: string; inverted?: boolean }) {
  return <img src={logoUrl} width={640} height={166} alt="Physio360 by SYSNAC" className={cn('h-10 w-auto', inverted ? 'logo-plate' : 'logo-adaptive', className)} />;
}

import { cn } from '@physio/ui';
import { useTranslation } from 'react-i18next';

/** Sign-up is two real steps: your details, then the code we email. */
export function SignupSteps({ current }: { current: 1 | 2 }) {
  const { t } = useTranslation();
  const label = t(`signup.step${current}`);
  return (
    <div className="mb-7">
      <div aria-hidden className="flex gap-1.5">
        {[1, 2].map((n) => (
          <span key={n} className={cn('h-1 flex-1 rounded-full', n <= current ? 'bg-primary' : 'bg-border')} />
        ))}
      </div>
      <p className="mt-2 text-xs font-medium text-fg-muted">{label}</p>
    </div>
  );
}

import { CalendarCheck2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/** A made-up course of care: pain score (0-10) at the start of each session. Shown on the sign-in pages as a sample. */
const PAIN = [8, 7, 6, 4, 3, 2];
const W = 400;
const H = 190;
const PAD = { top: 16, bottom: 30, start: 28, end: 18 };
const x = (i: number) => PAD.start + (i * (W - PAD.start - PAD.end)) / (PAIN.length - 1);
const y = (score: number) => PAD.top + ((10 - score) * (H - PAD.top - PAD.bottom)) / 10;
const line = PAIN.map((score, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(score).toFixed(1)}`).join(' ');
const area = `${line} L${x(PAIN.length - 1)} ${y(0)} L${x(0)} ${y(0)} Z`;

export function RecoveryChart() {
  const { t } = useTranslation();
  const last = PAIN.length - 1;
  return (
    <div className="relative max-w-[28rem] pb-7 ps-0 sm:ps-8">
      <figure className="rounded-2xl bg-surface p-5 pb-9 shadow-pop">
        <figcaption className="flex items-baseline justify-between gap-4">
          <span className="text-sm font-semibold text-fg">{t('auth.sample.title')}</span>
          <span className="text-xs text-fg-subtle">{t('auth.sample.label')}</span>
        </figcaption>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t('auth.sample.summary', { from: PAIN[0], to: PAIN[last], count: PAIN.length })} className="mt-3 h-auto w-full">
          {[0, 5, 10].map((tick) => (
            <g key={tick}>
              <line x1={PAD.start} x2={W - PAD.end} y1={y(tick)} y2={y(tick)} stroke="var(--border)" strokeWidth={1} />
              <text x={PAD.start - 8} y={y(tick) + 4} textAnchor="end" fontSize={10} fill="var(--fg-subtle)" className="tabular">{tick}</text>
            </g>
          ))}
          <path d={area} fill="var(--primary)" opacity={0.07} />
          <path d={line} pathLength={1} fill="none" stroke="var(--primary)" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" className="draw-line" />
          {PAIN.map((score, i) => (
            <g key={i}>
              <circle cx={x(i)} cy={y(score)} r={i === last ? 6 : 3.5} fill={i === last ? 'var(--success)' : 'var(--surface)'} stroke={i === last ? 'var(--surface)' : 'var(--primary)'} strokeWidth={i === last ? 3 : 2} />
              <text x={x(i)} y={H - 10} textAnchor="middle" fontSize={10} fill="var(--fg-subtle)" className="tabular">{i + 1}</text>
            </g>
          ))}
          <text x={x(0) + 8} y={y(PAIN[0]) - 9} fontSize={12} fontWeight={600} fill="var(--fg)" className="tabular">{PAIN[0]}</text>
          <text x={x(last)} y={y(PAIN[last]) - 12} textAnchor="middle" fontSize={12} fontWeight={700} fill="var(--success)" className="tabular">{PAIN[last]}</text>
        </svg>
        <p className="mt-1 text-xs text-fg-muted">{t('auth.sample.caption', { count: PAIN.length })}</p>
      </figure>

      <div className="absolute bottom-0 start-0 flex items-center gap-3 rounded-xl bg-surface py-2.5 pe-4 ps-3 shadow-pop">
        <span className="grid size-9 place-items-center rounded-lg bg-primary-soft text-primary-soft-fg"><CalendarCheck2 className="size-[18px]" aria-hidden /></span>
        <span className="text-xs leading-snug">
          <span className="block font-semibold text-fg">{t('auth.sample.next')}</span>
          <span className="block text-fg-muted">{t('auth.sample.nextWhen')}</span>
        </span>
      </div>
    </div>
  );
}

import { api, unwrap, type Patient } from '@physio/api';
import { Button, Card, CardContent, CardHeader, cn, ProgressBar } from '@physio/ui';
import { useQuery } from '@tanstack/react-query';
import { CalendarPlus, Check, ClipboardCheck, ClipboardList, NotebookPen, ReceiptText, TrendingUp, UserPlus } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router';
import { useFormat } from '../../lib/format';
import { useSession } from '../../lib/session';

interface Journey {
  registered_on: string | null;
  appointments: { total: number; completed: number; next: { id: number; starts_at: string } | null; in_clinic: { id: number; starts_at: string } | null };
  billing: { balance_minor: number; unbilled_visits: number } | null;
  clinical: {
    assessments: number;
    plan: { id: number; title: string; status: string; planned_sessions: number; sessions_done: number; completed_on: string | null } | null;
    sessions: number;
    pain: { first: number | null; latest: number | null; readings: number };
    discharged: boolean;
  } | null;
}

interface Step {
  key: string;
  icon: ReactNode;
  done: boolean;
  detail: ReactNode;
  action?: { label: string; onClick: () => void; icon?: ReactNode };
}

export function usePatientJourney(patientId: number) {
  return useQuery({
    queryKey: ['patient', patientId, 'journey'],
    queryFn: async () => ((await unwrap(api.GET('/patients/{patient}/journey', { params: { path: { patient: patientId } } }))) as unknown as { data: Journey }).data,
  });
}

/**
 * The course of care as a checklist (register, book, assess, plan, treat,
 * track, bill and follow up) with the next step one click away.
 */
export function JourneyCard({ patient, onBook }: { patient: Patient; onBook: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const navigate = useNavigate();
  const [, setParams] = useSearchParams();
  const { can } = useSession();
  const { data: j } = usePatientJourney(patient.id);
  if (!j) return null;

  const open = (tab: string, extra: Record<string, string> = {}) => setParams({ tab, ...extra });
  const write = can('clinical.write');
  const plan = j.clinical?.plan;
  const next = j.appointments.next;

  const steps: Step[] = [
    { key: 'register', icon: <UserPlus />, done: true, detail: t('journey.registeredOn', { date: j.registered_on ? f.local(j.registered_on) : '—' }) },
    {
      key: 'book',
      icon: <CalendarPlus />,
      done: j.appointments.total > 0,
      detail: next ? t('journey.nextVisit', { date: f.instant(next.starts_at, 'EEE d MMM, h:mm a') }) : j.appointments.total ? t('journey.visits', { count: j.appointments.completed }) : t('journey.noVisits'),
      action: can('appointments.manage') && !next ? { label: t('journey.book'), onClick: onBook, icon: <CalendarPlus /> } : undefined,
    },
  ];

  if (j.clinical) {
    const c = j.clinical;
    const sessionsDone = plan ? plan.sessions_done >= plan.planned_sessions : false;
    steps.push(
      {
        key: 'assess',
        icon: <ClipboardCheck />,
        done: c.assessments > 0,
        detail: c.assessments ? t('journey.assessments', { count: c.assessments }) : t('journey.noAssessment'),
        action: write && !c.assessments ? { label: t('journey.assess'), onClick: () => open('assessments', { new: '1' }) } : undefined,
      },
      {
        key: 'plan',
        icon: <ClipboardList />,
        done: !!plan,
        detail: plan ? plan.title : t('journey.noPlan'),
        action: write && !plan && c.assessments > 0 ? { label: t('journey.createPlan'), onClick: () => open('plans', { new: '1' }) } : plan ? { label: t('journey.viewPlan'), onClick: () => navigate(`/treatment-plans/${plan.id}`) } : undefined,
      },
      {
        key: 'sessions',
        icon: <NotebookPen />,
        done: sessionsDone || c.discharged,
        detail: plan ? (
          <span className="flex flex-col gap-1">
            {t('plans.sessionsOf', { done: plan.sessions_done, total: plan.planned_sessions })}
            <ProgressBar className="w-full max-w-40" value={Math.min(100, (plan.sessions_done / Math.max(1, plan.planned_sessions)) * 100)} label={t('plans.sessionsOf', { done: plan.sessions_done, total: plan.planned_sessions })} />
          </span>
        ) : t('journey.sessions', { count: c.sessions }),
        action: write && plan?.status === 'active' ? { label: t('journey.recordSession'), onClick: () => open('notes', j.appointments.in_clinic ? { appointment: String(j.appointments.in_clinic.id) } : { new: '1' }) } : undefined,
      },
      {
        key: 'progress',
        icon: <TrendingUp />,
        done: c.assessments >= 2,
        detail: c.pain.first !== null && c.pain.latest !== null ? t('journey.pain', { first: c.pain.first, latest: c.pain.latest }) : t('journey.noProgress'),
        action: c.assessments >= 2 ? { label: t('journey.compare'), onClick: () => open('assessments') } : write && c.assessments === 1 && c.sessions > 0 ? { label: t('journey.reassess'), onClick: () => open('assessments') } : undefined,
      },
    );
  }

  if (j.billing || j.clinical) {
    const due = j.billing?.balance_minor ?? 0;
    const unbilled = j.billing?.unbilled_visits ?? 0;
    const discharge = j.clinical?.plan?.status === 'active' && j.clinical.plan.sessions_done >= j.clinical.plan.planned_sessions;
    steps.push({
      key: 'billing',
      icon: <ReceiptText />,
      done: !!j.clinical?.discharged && due === 0 && unbilled === 0,
      detail: [due > 0 ? t('journey.due', { amount: f.money(due) }) : null, unbilled > 0 ? t('journey.unbilled', { count: unbilled }) : null, j.clinical?.discharged ? t('journey.discharged') : null].filter(Boolean).join(' · ') || t('journey.paidUp'),
      action:
        unbilled > 0 && can('billing.manage')
          ? { label: t('journey.invoice'), onClick: () => navigate(`/billing?new=1&patient=${patient.id}`) }
          : due > 0 && can('billing.view')
            ? { label: t('journey.collect'), onClick: () => open('billing') }
            : discharge && write && plan
              ? { label: t('plans.complete'), onClick: () => navigate(`/treatment-plans/${plan.id}`) }
              : !next && can('appointments.manage') && j.appointments.total > 0 && !j.clinical?.discharged
                ? { label: t('journey.bookNext'), onClick: onBook }
                : undefined,
    });
  }

  const current = steps.findIndex((s) => !s.done);

  return (
    <Card>
      <CardHeader title={t('journey.title')} description={current === -1 ? t('journey.allDone') : t('journey.nextStep', { step: t(`journey.steps.${steps[current]!.key}`) })} />
      <CardContent>
        <ol className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {steps.map((s, i) => (
            <li key={s.key} className={cn('flex gap-3 rounded-xl border p-3', i === current ? 'border-primary bg-primary-soft/40' : 'border-border')}>
              <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-full [&_svg]:size-4', s.done ? 'bg-success text-white' : i === current ? 'bg-primary text-primary-fg' : 'bg-surface-3 text-fg-muted')}>
                {s.done ? <Check /> : s.icon}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{i + 1}. {t(`journey.steps.${s.key}`)}</p>
                <div className="mt-0.5 text-xs text-fg-muted">{s.detail}</div>
                {s.action && (
                  <Button size="sm" variant={i === current ? 'primary' : 'outline'} className="mt-2 h-7 px-2.5 text-xs" onClick={s.action.onClick}>
                    {s.action.label}
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}

import { api, unwrap, type ClinicalNote, type Patient, type TreatmentPlan } from '@physio/api';
import { Alert, Avatar, Badge, Button, Card, CardContent, CardHeader, Checkbox, cn, ConfirmDialog, EmptyState, Field, Input, Skeleton, Textarea, toast } from '@physio/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Lock, NotebookPen, Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { handleFormError, toastError } from '../../../lib/errors';
import { useFormat } from '../../../lib/format';
import { useSession } from '../../../lib/session';

const SOAP = ['subjective', 'objective', 'assessment', 'plan'] as const;
type Soap = Record<(typeof SOAP)[number], string> & { pain_score: string };
const empty: Soap = { subjective: '', objective: '', assessment: '', plan: '', pain_score: '' };

export function NotesTab({ patient, appointmentId }: { patient: Patient; appointmentId: string | null }) {
  const { t } = useTranslation();
  const { can } = useSession();
  const [params] = useSearchParams();
  const [composing, setComposing] = useState((!!appointmentId || params.get('new') === '1') && can('clinical.write'));

  const { data, isLoading } = useQuery({
    queryKey: ['patient', patient.id, 'notes'],
    queryFn: async () => (await unwrap(api.GET('/patients/{patient}/notes', { params: { path: { patient: patient.id } } }))).data as ClinicalNote[],
  });

  return (
    <div className="space-y-5">
      {can('clinical.write') &&
        (composing ? (
          <NoteEditor patientId={patient.id} appointmentId={appointmentId ? Number(appointmentId) : null} onDone={() => setComposing(false)} />
        ) : (
          <Button onClick={() => setComposing(true)}>
            <NotebookPen />
            {t('clinical.newNote')}
          </Button>
        ))}

      {isLoading ? (
        <Skeleton className="h-40 rounded-xl" />
      ) : !data?.length ? (
        <Card>
          <EmptyState icon={<NotebookPen />} title={t('clinical.noNotes')} />
        </Card>
      ) : (
        data.map((note) => <NoteCard key={note.id} note={note} patientId={patient.id} />)
      )}
    </div>
  );
}

/** Treatments offered as one-tap chips: the clinic's usual ones first. */
export function useTreatmentOptions() {
  return useQuery({
    queryKey: ['treatment-options'],
    queryFn: async () => ((await unwrap(api.GET('/treatment-options'))) as unknown as { data: string[] }).data,
    staleTime: 5 * 60_000,
  });
}

/** 0 to 10 with colour from green to red, as patients describe pain. */
export function PainSlider({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const n = value === '' ? null : Number(value);
  const tone = n === null ? 'text-fg-muted' : n <= 3 ? 'text-success' : n <= 6 ? 'text-warning' : 'text-danger';
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-[13px] font-medium">
        <span>{label}</span>
        <span className={cn('text-lg font-bold tabular-nums', tone)}>{n ?? '–'}<span className="text-xs font-medium text-fg-muted">/10</span></span>
      </div>
      <input type="range" min={0} max={10} step={1} value={n ?? 0} aria-label={label} onChange={(e) => onChange(e.target.value)} className="w-full accent-[var(--color-primary)]" />
      <div className="mt-0.5 flex justify-between text-[11px] text-fg-subtle"><span>0</span><span>5</span><span>10</span></div>
    </div>
  );
}

function NoteEditor({ patientId, appointmentId, note, onDone }: { patientId: number; appointmentId?: number | null; note?: ClinicalNote; onDone: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [values, setValues] = useState<Soap>(
    note ? { subjective: note.subjective ?? '', objective: note.objective ?? '', assessment: note.assessment ?? '', plan: note.plan ?? '', pain_score: note.pain_score?.toString() ?? '' } : empty,
  );
  const [treatments, setTreatments] = useState<string[]>((note?.treatments as string[] | undefined) ?? []);
  const [custom, setCustom] = useState('');
  const [completeVisit, setCompleteVisit] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { data: options = [] } = useTreatmentOptions();
  const { data: plans } = useQuery({
    queryKey: ['patient', patientId, 'plans'],
    queryFn: async () => (await unwrap(api.GET('/patients/{patient}/treatment-plans', { params: { path: { patient: patientId } } }))).data as TreatmentPlan[],
    enabled: !note,
  });
  const activePlan = plans?.find((p) => p.status === 'active');
  const plan = note?.treatment_plan ?? activePlan;
  const sessionNo = note ? (note.session_number as number | null) : activePlan ? Number(activePlan.sessions_done ?? 0) + 1 : null;
  const planned = plan?.planned_sessions ?? null;

  const toggle = (name: string) => setTreatments((list) => (list.includes(name) ? list.filter((x) => x !== name) : [...list, name]));
  const addCustom = () => {
    const name = custom.trim();
    if (name && !treatments.includes(name)) setTreatments([...treatments, name]);
    setCustom('');
  };
  const chips = [...new Set([...options.slice(0, 14), ...treatments])];

  const save = useMutation({
    mutationFn: (sign: boolean) => {
      const body = {
        ...values,
        pain_score: values.pain_score === '' ? null : Number(values.pain_score),
        treatments,
        appointment_id: appointmentId ?? undefined,
        complete_appointment: !note && !!appointmentId && completeVisit,
        sign,
      };
      return note
        ? unwrap(api.PUT('/notes/{note}', { params: { path: { note: note.id } }, body: body as never })).then(async (r) => (sign ? unwrap(api.POST('/notes/{note}/sign', { params: { path: { note: note.id } } })) : r))
        : unwrap(api.POST('/patients/{patient}/notes', { params: { path: { patient: patientId } }, body: body as never }));
    },
    onSuccess: (_r, sign) => {
      toast.success(sign ? t('clinical.noteSigned') : t('clinical.noteSaved'));
      void queryClient.invalidateQueries({ queryKey: ['patient', patientId] });
      void queryClient.invalidateQueries({ queryKey: ['appointments'] });
      void queryClient.invalidateQueries({ queryKey: ['treatment-options'] });
      onDone();
    },
    onError: (e) => handleFormError(e, (field, err) => setErrors((x) => ({ ...x, [field]: err.message ?? '' }))),
  });

  return (
    <Card>
      <CardHeader
        title={note ? t('common:actions.edit') : t('clinical.newNote')}
        description={plan ? (sessionNo ? (planned ? t('clinical.sessionOf', { n: sessionNo, total: planned, plan: plan.title }) : t('clinical.sessionN', { n: sessionNo, plan: plan.title })) : plan.title) : undefined}
      />
      <CardContent className="space-y-5">
        <div>
          <p className="mb-2 text-[13px] font-medium">{t('clinical.treatmentsGiven')}</p>
          <div className="flex flex-wrap gap-2">
            {chips.map((name) => {
              const on = treatments.includes(name);
              return (
                <button key={name} type="button" aria-pressed={on} onClick={() => toggle(name)}
                  className={cn('inline-flex cursor-pointer items-center gap-1 rounded-full border px-3 py-1.5 text-sm transition-colors', on ? 'border-primary bg-primary text-primary-fg' : 'border-border bg-surface hover:border-primary hover:text-primary')}>
                  {on && <Check className="size-3.5" />}{name}
                </button>
              );
            })}
            <span className="inline-flex items-center gap-1">
              <Input value={custom} onChange={(e) => setCustom(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCustom(); } }}
                placeholder={t('clinical.otherTreatment')} aria-label={t('clinical.otherTreatment')} className="h-8 w-40 rounded-full text-sm" maxLength={64} />
              <Button type="button" size="sm" variant="ghost" disabled={!custom.trim()} onClick={addCustom} aria-label={t('common:actions.add')}><Plus /></Button>
            </span>
          </div>
          {errors.treatments && <p className="mt-1 text-xs text-danger">{errors.treatments}</p>}
        </div>
        <div className="max-w-md">
          <PainSlider label={t('clinical.painScore')} value={values.pain_score} onChange={(v) => setValues({ ...values, pain_score: v })} />
          {errors.pain_score && <p className="mt-1 text-xs text-danger">{errors.pain_score}</p>}
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          {SOAP.map((k) => (
            <Field key={k} label={t(`clinical.soap.${k}`)} hint={t(`clinical.soapHints.${k}`)} error={errors[k]}>
              <Textarea rows={3} value={values[k]} onChange={(e) => setValues({ ...values, [k]: e.target.value })} />
            </Field>
          ))}
        </div>
        {!note && appointmentId && (
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={completeVisit} onCheckedChange={(v) => setCompleteVisit(v === true)} />
            {t('clinical.completeVisit')}
          </label>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={onDone}>{t('common:actions.cancel')}</Button>
          <Button variant="outline" loading={save.isPending && save.variables === false} onClick={() => save.mutate(false)}>
            {t('clinical.saveDraft')}
          </Button>
          <ConfirmDialog
            title={t('clinical.sign')}
            description={t('clinical.signConfirm')}
            confirmLabel={t('clinical.saveAndSign')}
            cancelLabel={t('common:actions.cancel')}
            onConfirm={() => save.mutateAsync(true)}
            trigger={
              <Button>
                <Lock />
                {t('clinical.saveAndSign')}
              </Button>
            }
          />
        </div>
      </CardContent>
    </Card>
  );
}

function NoteCard({ note, patientId }: { note: ClinicalNote; patientId: number }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { session, can } = useSession();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [addendum, setAddendum] = useState('');
  const signed = note.status === 'signed';
  const mine = note.author?.id === session.user.id;

  const addAddendum = useMutation({
    mutationFn: () => unwrap(api.POST('/notes/{note}/addenda', { params: { path: { note: note.id } }, body: { body: addendum } })),
    onSuccess: () => {
      setAddendum('');
      void queryClient.invalidateQueries({ queryKey: ['patient', patientId, 'notes'] });
    },
    onError: toastError,
  });

  if (editing) return <NoteEditor patientId={patientId} note={note} onDone={() => setEditing(false)} />;

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 border-b border-border px-5 py-3">
        <Avatar name={note.author?.name ?? '?'} size={32} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{note.author?.name}</p>
          <p className="text-xs text-fg-muted">{f.instant(note.created_at)}</p>
        </div>
        {note.session_number != null && <Badge tone="info">{note.treatment_plan?.planned_sessions ? t('clinical.sessionShortOf', { n: note.session_number as number, total: note.treatment_plan.planned_sessions }) : t('clinical.sessionShort', { n: note.session_number as number })}</Badge>}
        {note.pain_score != null && <Badge tone="warning">{t('clinical.painScore')}: {note.pain_score}</Badge>}
        {signed ? (
          <Badge tone="success">
            <Lock className="size-3" />
            {t('common:status.signed')}
          </Badge>
        ) : (
          <Badge>{t('clinical.draft')}</Badge>
        )}
        {!signed && mine && can('clinical.write') && (
          <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
            <Pencil />
            {t('common:actions.edit')}
          </Button>
        )}
      </div>
      {(note.treatments as string[] | undefined)?.length ? (
        <div className="flex flex-wrap gap-1.5 px-5 pt-4">
          {(note.treatments as string[]).map((x) => <Badge key={x} tone="primary">{x}</Badge>)}
        </div>
      ) : null}
      <CardContent className="grid gap-4 pt-4 lg:grid-cols-2">
        {SOAP.map((k) =>
          note[k] ? (
            <div key={k}>
              <h4 className="text-xs font-semibold uppercase tracking-wide text-primary">{t(`clinical.soap.${k}`)}</h4>
              <p className="mt-1 whitespace-pre-line text-sm leading-relaxed">{note[k]}</p>
            </div>
          ) : null,
        )}
      </CardContent>
      {signed && (
        <div className="space-y-3 border-t border-border bg-surface-2 px-5 py-3">
          <p className="text-xs text-fg-subtle">
            {t('clinical.signed', { date: f.instant(note.signed_at), name: note.author?.name })}
          </p>
          {note.addenda && note.addenda.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-fg-subtle">{t('clinical.addenda')}</h4>
              {note.addenda.map((a) => (
                <Alert key={a.id} tone="info">
                  <p className="whitespace-pre-line">{a.body}</p>
                  <p className="mt-1 text-xs opacity-80">
                    {a.author} · {f.instant(a.created_at)}
                  </p>
                </Alert>
              ))}
            </div>
          )}
          {can('clinical.write') && (
            <div className="flex gap-2">
              <Input placeholder={t('clinical.addendumPlaceholder')} aria-label={t('clinical.addendum')} value={addendum} onChange={(e) => setAddendum(e.target.value)} />
              <Button variant="outline" disabled={!addendum.trim()} loading={addAddendum.isPending} onClick={() => addAddendum.mutate()}>
                {t('clinical.addendum')}
              </Button>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

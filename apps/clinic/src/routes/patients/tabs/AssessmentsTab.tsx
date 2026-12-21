import { api, unwrap, type Assessment, type Patient } from '@physio/api';
import { Badge, Button, Card, CardContent, CardHeader, cn, ConfirmDialog, Dialog, DialogContent, EmptyState, Field, Input, Select, Skeleton, Table, Td, Textarea, Th, toast } from '@physio/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, ClipboardCheck, Copy, Lock, Plus, Trash2, TrendingDown, TrendingUp } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { handleFormError, toastError } from '../../../lib/errors';
import { useFormat } from '../../../lib/format';
import { useSession } from '../../../lib/session';

interface Findings {
  rom?: { joint: string; movement: string; degrees: number | null }[];
  strength?: { muscle: string; grade: string }[];
  special_tests?: { name: string; result: 'positive' | 'negative' | 'inconclusive' }[];
  observations?: string;
}

export function AssessmentsTab({ patient }: { patient: Patient }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { can, session } = useSession();
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const [creating, setCreating] = useState<false | 'blank' | Assessment>(params.get('new') === '1' && can('clinical.write') ? 'blank' : false);

  const { data, isLoading } = useQuery({
    queryKey: ['patient', patient.id, 'assessments'],
    queryFn: async () => (await unwrap(api.GET('/patients/{patient}/assessments', { params: { path: { patient: patient.id } } }))).data as Assessment[],
  });

  const sign = useMutation({
    mutationFn: (id: number) => unwrap(api.POST('/assessments/{assessment}/sign', { params: { path: { assessment: id } } })),
    onSuccess: () => {
      toast.success(t('clinical.noteSigned'));
      void queryClient.invalidateQueries({ queryKey: ['patient', patient.id, 'assessments'] });
    },
    onError: toastError,
  });

  return (
    <div className="space-y-5">
      {can('clinical.write') && (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setCreating('blank')}>
            <Plus />
            {t('clinical.newAssessment')}
          </Button>
          {!!data?.length && (
            <Button variant="outline" onClick={() => setCreating(data[0]!)}>
              <Copy />
              {t('clinical.reassess')}
            </Button>
          )}
        </div>
      )}
      {data && data.length >= 2 && <CompareCard first={data[data.length - 1]!} latest={data[0]!} />}
      {isLoading ? (
        <Skeleton className="h-40 rounded-xl" />
      ) : !data?.length ? (
        <Card>
          <EmptyState icon={<ClipboardCheck />} title={t('clinical.noAssessments')} />
        </Card>
      ) : (
        data.map((a) => {
          const findings = (a.findings ?? {}) as Findings;
          return (
            <Card key={a.id}>
              <div className="flex flex-wrap items-center gap-3 border-b border-border px-5 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{a.chief_complaint}</p>
                  <p className="text-xs text-fg-muted">
                    {f.instant(a.assessed_at)} · {a.practitioner?.name}
                  </p>
                </div>
                {a.pain_score != null && <Badge tone="warning">{t('clinical.painScore')}: {a.pain_score}</Badge>}
                {a.status === 'signed' ? (
                  <Badge tone="success">
                    <Lock className="size-3" />
                    {t('common:status.signed')}
                  </Badge>
                ) : (
                  <>
                    <Badge>{t('clinical.draft')}</Badge>
                    {a.practitioner?.id === session.user.id && (
                      <ConfirmDialog
                        title={t('clinical.sign')}
                        description={t('clinical.signConfirm')}
                        confirmLabel={t('clinical.sign')}
                        cancelLabel={t('common:actions.cancel')}
                        onConfirm={() => sign.mutateAsync(a.id)}
                        trigger={<Button size="sm" variant="outline"><Lock />{t('clinical.sign')}</Button>}
                      />
                    )}
                  </>
                )}
              </div>
              <CardContent className="space-y-4 pt-4 text-sm">
                <div className="grid gap-4 md:grid-cols-2">
                  {a.history && <Block title={t('clinical.history')}>{a.history}</Block>}
                  {a.pain_location && <Block title={t('clinical.painLocation')}>{a.pain_location}</Block>}
                  {a.diagnosis && <Block title={t('clinical.diagnosis')}>{a.diagnosis}</Block>}
                  {a.goals && <Block title={t('clinical.goals')}>{a.goals}</Block>}
                  {findings.observations && <Block title={t('clinical.observations')}>{findings.observations}</Block>}
                </div>
                <div className="grid gap-4 lg:grid-cols-3">
                  {!!findings.rom?.length && (
                    <MiniTable title={t('clinical.rom')} head={[t('clinical.joint'), t('clinical.movement'), t('clinical.degrees')]} rows={findings.rom.map((r) => [r.joint, r.movement, r.degrees != null ? `${r.degrees}°` : '—'])} />
                  )}
                  {!!findings.strength?.length && (
                    <MiniTable title={t('clinical.strength')} head={[t('clinical.muscle'), t('clinical.grade')]} rows={findings.strength.map((r) => [r.muscle, r.grade])} />
                  )}
                  {!!findings.special_tests?.length && (
                    <MiniTable title={t('clinical.specialTests')} head={[t('clinical.testName'), t('clinical.result')]} rows={findings.special_tests.map((r) => [r.name, t(`clinical.results.${r.result}`)])} />
                  )}
                </div>
              </CardContent>
            </Card>
          );
        })
      )}
      {creating && <AssessmentDialog patientId={patient.id} from={creating === 'blank' ? undefined : creating} onClose={() => setCreating(false)} />}
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h4 className="text-xs font-semibold uppercase tracking-wide text-primary">{title}</h4>
      <p className="mt-1 whitespace-pre-line leading-relaxed">{children}</p>
    </div>
  );
}

function MiniTable({ title, head, rows }: { title: string; head: string[]; rows: string[][] }) {
  return (
    <div className="overflow-hidden rounded-lg border border-border">
      <p className="bg-surface-2 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-fg-subtle">{title}</p>
      <Table>
        <thead>
          <tr>{head.map((h) => <Th key={h} className="bg-surface py-1.5 normal-case">{h}</Th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>{r.map((c, j) => <Td key={j} className="py-1.5">{c}</Td>)}</tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}

/** A re-assessment starts from the last one: same complaint, joints and muscles, fresh measurements. */
function AssessmentDialog({ patientId, from, onClose }: { patientId: number; from?: Assessment; onClose: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const prev = (from?.findings ?? {}) as Findings;
  const [base, setBase] = useState({ chief_complaint: from?.chief_complaint ?? '', history: '', pain_score: '', pain_location: from?.pain_location ?? '', diagnosis: from?.diagnosis ?? '', goals: from?.goals ?? '', observations: '' });
  const [rom, setRom] = useState(prev.rom?.length ? prev.rom.map((r) => ({ joint: r.joint, movement: r.movement, degrees: '' })) : [{ joint: '', movement: '', degrees: '' }]);
  const [strength, setStrength] = useState(prev.strength?.length ? prev.strength.map((s) => ({ muscle: s.muscle, grade: '' })) : [{ muscle: '', grade: '' }]);
  const [tests, setTests] = useState(prev.special_tests?.length ? prev.special_tests.map((x) => ({ name: x.name, result: x.result as string })) : [{ name: '', result: 'negative' }]);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const save = useMutation({
    mutationFn: (sign: boolean) =>
      unwrap(
        api.POST('/patients/{patient}/assessments', {
          params: { path: { patient: patientId } },
          body: {
            chief_complaint: base.chief_complaint,
            history: base.history || null,
            pain_score: base.pain_score === '' ? null : Number(base.pain_score),
            pain_location: base.pain_location || null,
            diagnosis: base.diagnosis || null,
            goals: base.goals || null,
            findings: {
              rom: rom.filter((r) => r.joint && r.movement).map((r) => ({ ...r, degrees: r.degrees === '' ? null : Number(r.degrees) })),
              strength: strength.filter((s) => s.muscle && s.grade),
              special_tests: tests.filter((x) => x.name),
              observations: base.observations || null,
            },
            sign,
          } as never,
        }),
      ),
    onSuccess: () => {
      toast.success(t('clinical.assessmentSaved'));
      void queryClient.invalidateQueries({ queryKey: ['patient', patientId] });
      onClose();
    },
    onError: (e) => handleFormError(e, (field, err) => setErrors((x) => ({ ...x, [field]: err.message ?? '' }))),
  });

  const rowEditor = <T extends Record<string, string>>(rows: T[], set: (r: T[]) => void, fields: { key: keyof T; label: string; type?: 'number' | 'result'; className?: string }[], blank: T, title: string) => (
    <fieldset className="space-y-2">
      <legend className="text-[13px] font-semibold">{title}</legend>
      {rows.map((row, i) => (
        <div key={i} className="flex gap-2">
          {fields.map((fl) =>
            fl.type === 'result' ? (
              <Select key={String(fl.key)} aria-label={fl.label} className={fl.className} value={row[fl.key]} onChange={(e) => set(rows.map((r, j) => (j === i ? { ...r, [fl.key]: e.target.value } : r)))}>
                {['positive', 'negative', 'inconclusive'].map((v) => <option key={v} value={v}>{t(`clinical.results.${v}`)}</option>)}
              </Select>
            ) : (
              <Input key={String(fl.key)} aria-label={fl.label} placeholder={fl.label} type={fl.type ?? 'text'} className={fl.className} value={row[fl.key]} onChange={(e) => set(rows.map((r, j) => (j === i ? { ...r, [fl.key]: e.target.value } : r)))} />
            ),
          )}
          <Button variant="ghost" size="icon" aria-label={t('common:actions.delete')} onClick={() => set(rows.filter((_, j) => j !== i))}>
            <Trash2 />
          </Button>
        </div>
      ))}
      <Button size="sm" variant="ghost" onClick={() => set([...rows, blank])}>
        <Plus />
        {t('clinical.addRow')}
      </Button>
    </fieldset>
  );

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        size="xl"
        title={t('clinical.newAssessment')}
        footer={
          <>
            <Button variant="outline" onClick={onClose}>{t('common:actions.cancel')}</Button>
            <Button variant="outline" loading={save.isPending && !save.variables} onClick={() => save.mutate(false)}>{t('clinical.saveDraft')}</Button>
            <Button loading={save.isPending && save.variables} onClick={() => save.mutate(true)}><Lock />{t('clinical.saveAndSign')}</Button>
          </>
        }
      >
        <div className="space-y-5">
          <div className="grid gap-4 md:grid-cols-[1fr_140px_1fr]">
            <Field label={t('clinical.chiefComplaint')} required error={errors.chief_complaint}>
              <Input autoFocus value={base.chief_complaint} onChange={(e) => setBase({ ...base, chief_complaint: e.target.value })} />
            </Field>
            <Field label={t('clinical.painScore')}>
              <Input type="number" min={0} max={10} value={base.pain_score} onChange={(e) => setBase({ ...base, pain_score: e.target.value })} />
            </Field>
            <Field label={t('clinical.painLocation')}>
              <Input value={base.pain_location} onChange={(e) => setBase({ ...base, pain_location: e.target.value })} />
            </Field>
          </div>
          <Field label={t('clinical.history')}>
            <Textarea rows={3} value={base.history} onChange={(e) => setBase({ ...base, history: e.target.value })} />
          </Field>
          <div className="grid gap-5 lg:grid-cols-2">
            {rowEditor(rom, setRom, [{ key: 'joint', label: t('clinical.joint') }, { key: 'movement', label: t('clinical.movement') }, { key: 'degrees', label: t('clinical.degrees'), type: 'number', className: 'w-24' }], { joint: '', movement: '', degrees: '' }, t('clinical.rom'))}
            {rowEditor(strength, setStrength, [{ key: 'muscle', label: t('clinical.muscle') }, { key: 'grade', label: t('clinical.grade'), className: 'w-28' }], { muscle: '', grade: '' }, t('clinical.strength'))}
            {rowEditor(tests, setTests, [{ key: 'name', label: t('clinical.testName') }, { key: 'result', label: t('clinical.result'), type: 'result', className: 'w-40' }], { name: '', result: 'negative' }, t('clinical.specialTests'))}
            <Field label={t('clinical.observations')}>
              <Textarea rows={4} value={base.observations} onChange={(e) => setBase({ ...base, observations: e.target.value })} />
            </Field>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label={t('clinical.diagnosis')}>
              <Textarea rows={2} value={base.diagnosis} onChange={(e) => setBase({ ...base, diagnosis: e.target.value })} />
            </Field>
            <Field label={t('clinical.goals')}>
              <Textarea rows={2} value={base.goals} onChange={(e) => setBase({ ...base, goals: e.target.value })} />
            </Field>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const GRADES = ['0', '1', '2', '3-', '3', '3+', '4-', '4', '4+', '5'];
const gradeRank = (g: string) => GRADES.indexOf(g.replace(/\/5$/, '').trim());

function Change({ delta, betterWhenLower = false, unit = '' }: { delta: number | null; betterWhenLower?: boolean; unit?: string }) {
  if (delta === null || delta === 0) return <span className="text-fg-muted">{delta === 0 ? '±0' : '—'}</span>;
  const better = betterWhenLower ? delta < 0 : delta > 0;
  const Icon = delta > 0 ? TrendingUp : TrendingDown;
  return (
    <span className={cn('inline-flex items-center gap-1 font-semibold', better ? 'text-success' : 'text-danger')}>
      <Icon className="size-3.5" />
      {delta > 0 ? '+' : ''}{delta}{unit}
    </span>
  );
}

/** First assessment against the latest: pain, range of motion and strength, with the change. */
function CompareCard({ first, latest }: { first: Assessment; latest: Assessment }) {
  const { t } = useTranslation();
  const f = useFormat();
  const a = (first.findings ?? {}) as Findings;
  const b = (latest.findings ?? {}) as Findings;
  const key = (r: { joint: string; movement: string }) => `${r.joint}|${r.movement}`.toLowerCase();
  const romRows = (b.rom ?? []).map((r) => ({ label: `${r.joint} · ${r.movement}`, before: a.rom?.find((x) => key(x) === key(r))?.degrees ?? null, after: r.degrees }));
  const strengthRows = (b.strength ?? []).map((s) => ({ label: s.muscle, before: a.strength?.find((x) => x.muscle.toLowerCase() === s.muscle.toLowerCase())?.grade ?? null, after: s.grade }));
  const pain = first.pain_score != null && latest.pain_score != null ? latest.pain_score - first.pain_score : null;

  return (
    <Card>
      <CardHeader title={t('clinical.compareTitle')} description={t('clinical.compareRange', { from: f.instant(first.assessed_at, 'd MMM yyyy'), to: f.instant(latest.assessed_at, 'd MMM yyyy') })} />
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-4 rounded-xl bg-surface-2 px-4 py-3">
          <span className="text-sm font-medium">{t('clinical.painScore')}</span>
          <span className="text-2xl font-bold tabular-nums">{first.pain_score ?? '–'}</span>
          <ArrowRight className="size-4 text-fg-subtle rtl:rotate-180" />
          <span className="text-2xl font-bold tabular-nums">{latest.pain_score ?? '–'}</span>
          <Change delta={pain} betterWhenLower />
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          {romRows.length > 0 && (
            <Table>
              <thead><tr><Th>{t('clinical.rom')}</Th><Th className="text-end">{t('clinical.before')}</Th><Th className="text-end">{t('clinical.now')}</Th><Th className="text-end">{t('clinical.change')}</Th></tr></thead>
              <tbody>
                {romRows.map((r) => (
                  <tr key={r.label}>
                    <Td>{r.label}</Td>
                    <Td className="text-end tabular-nums">{r.before != null ? `${r.before}°` : '—'}</Td>
                    <Td className="text-end tabular-nums">{r.after != null ? `${r.after}°` : '—'}</Td>
                    <Td className="text-end"><Change delta={r.before != null && r.after != null ? r.after - r.before : null} unit="°" /></Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          {strengthRows.length > 0 && (
            <Table>
              <thead><tr><Th>{t('clinical.strength')}</Th><Th className="text-end">{t('clinical.before')}</Th><Th className="text-end">{t('clinical.now')}</Th><Th className="text-end">{t('clinical.change')}</Th></tr></thead>
              <tbody>
                {strengthRows.map((r) => {
                  const d = r.before != null && gradeRank(r.before) >= 0 && gradeRank(r.after) >= 0 ? gradeRank(r.after) - gradeRank(r.before) : null;
                  return (
                    <tr key={r.label}>
                      <Td>{r.label}</Td>
                      <Td className="text-end">{r.before ?? '—'}</Td>
                      <Td className="text-end">{r.after}</Td>
                      <Td className="text-end">{d === null ? '—' : d === 0 ? <span className="text-fg-muted">{t('clinical.same')}</span> : <span className={cn('font-semibold', d > 0 ? 'text-success' : 'text-danger')}>{d > 0 ? t('clinical.stronger') : t('clinical.weaker')}</span>}</Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

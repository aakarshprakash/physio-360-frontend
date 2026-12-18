import { api, unwrap, type Patient } from '@physio/api';
import { ConfirmDialog, DropdownMenuItem, Field, Input, toast } from '@physio/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Eraser } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { toastError } from '../../lib/errors';

/** A patient's right to erasure: irreversible, so it asks for a reason and the patient's MRN. */
export function ErasePatient({ patient }: { patient: Patient }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [reason, setReason] = useState('');
  const [mrn, setMrn] = useState('');

  const erase = useMutation({
    mutationFn: () =>
      unwrap(api.POST('/patients/{patient}/erase', { params: { path: { patient: patient.id } }, body: { reason: reason.trim(), confirm_mrn: mrn.trim() } })),
    onSuccess: () => {
      toast.success(t('patients.erased'));
      void queryClient.invalidateQueries({ queryKey: ['patients'] });
      queryClient.removeQueries({ queryKey: ['patient', patient.id] });
      navigate('/patients');
    },
    onError: toastError,
  });

  return (
    <ConfirmDialog
      tone="danger"
      title={t('patients.eraseTitle')}
      description={t('patients.eraseDescription')}
      confirmLabel={t('patients.erase')}
      cancelLabel={t('common:actions.cancel')}
      onConfirm={() => erase.mutateAsync()}
      trigger={
        <DropdownMenuItem tone="danger" onSelect={(e) => e.preventDefault()}>
          <Eraser />
          {t('patients.erase')}
        </DropdownMenuItem>
      }
    >
      <div className="space-y-3">
        <Field label={t('patients.eraseReason')} required>
          <Input value={reason} maxLength={255} onChange={(e) => setReason(e.target.value)} />
        </Field>
        <Field label={t('patients.eraseConfirmMrn', { mrn: patient.mrn })} required>
          <Input value={mrn} autoComplete="off" onChange={(e) => setMrn(e.target.value)} />
        </Field>
      </div>
    </ConfirmDialog>
  );
}

import { PageLoader } from '@physio/ui';
import { useNavigate, useSearchParams } from 'react-router';
import { useGoBack } from '../../components/FormPage';
import { useCalendarResources } from '../../lib/appointments';
import { useDefaultBranchId } from '../../lib/session';
import { AppointmentDialog, type AppointmentDraft } from './AppointmentDialog';

/** New appointment as a full page. Slot, therapist and patient can arrive in the address (see newAppointmentUrl). */
export function NewAppointmentPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const branchId = useDefaultBranchId();
  const { data: resources } = useCalendarResources(branchId);
  const from = params.get('from');
  const goBack = useGoBack(from ?? '/appointments');

  if (!resources) return <PageLoader />;

  const patientId = Number(params.get('patient'));
  const draft: AppointmentDraft = {
    date: params.get('date') ?? undefined,
    time: params.get('time') ?? undefined,
    practitionerId: params.get('practitioner') ? Number(params.get('practitioner')) : undefined,
    patient: patientId ? { id: patientId, full_name: params.get('patientName') ?? '', mrn: params.get('patientMrn') ?? undefined } : undefined,
  };

  return (
    <AppointmentDialog
      open
      page
      branchId={branchId}
      draft={draft}
      resources={resources}
      onClose={goBack}
      onBooked={(a) => navigate(from ?? `/appointments?date=${a.local_start.slice(0, 10)}`, { replace: true })}
    />
  );
}

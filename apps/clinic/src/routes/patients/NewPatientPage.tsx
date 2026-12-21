import { useNavigate } from 'react-router';
import { useGoBack } from '../../components/FormPage';
import { PatientFormDialog } from './PatientFormDialog';

/** Register a patient as a full page (opened from the Patients list, the dashboard and the setup guide). */
export function NewPatientPage() {
  const navigate = useNavigate();
  const goBack = useGoBack('/patients');
  return <PatientFormDialog page onClose={goBack} onSaved={(p) => navigate(`/patients/${p.id}`, { replace: true })} />;
}

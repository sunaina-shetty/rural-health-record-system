import React from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import PatientRecordView from '../components/PatientRecordView';

export default function PatientHistoryPage() {
  const { patientId } = useParams();
  const { user } = useAuth();

  return (
    <div>
      <div className="page-header no-print">
        <div>
          <h1>Patient Record</h1>
          <p className="page-subtitle">Unified medical history, prescription history, and inline OCR prescription upload.</p>
        </div>
        <Link to="/" className="btn btn-outline btn-sm">Back to Dashboard</Link>
      </div>
      <PatientRecordView patientId={patientId} showAccessLogs={user?.role === 'patient' || user?.role === 'admin'} />
    </div>
  );
}

import React from 'react';
import { useAuth } from '../context/AuthContext';
import { QrGenerator } from '../components/QrComponents';

export default function PatientCardPage() {
  const { user } = useAuth();
  return (
    <div className="card" style={{ maxWidth: 460, margin: '1rem auto', textAlign: 'center' }}>
      <h1>My Rural Health ID Card</h1>
      <p className="page-subtitle" style={{ marginBottom: '1rem' }}>
        Present this QR code at any registered PHC, CHC, or District Hospital.
      </p>
      <QrGenerator patientId={user.patient_id} patientName={user.patient_name || user.username} />
      <p className="field-hint" style={{ marginTop: '0.85rem' }}>
        Doctors can only view your full medical history after you approve consent — or in a logged emergency.
      </p>
      <div className="no-print" style={{ marginTop: '1rem' }}>
        <button type="button" className="btn btn-primary" onClick={() => window.print()}>
          Print Health Card
        </button>
      </div>
    </div>
  );
}


import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api/client';
import { useToast } from '../context/ToastContext';

export default function EmergencyAccessPage() {
  const [searchParams] = useSearchParams();
  const { showToast } = useToast();

  const [patientId, setPatientId] = useState(searchParams.get('patient') || '');
  const [reason, setReason] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setResult(null);
    if (reason.trim().length < 10) {
      setError('Please enter a clear clinical emergency reason (at least 10 characters).');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post('/emergency/access', {
        patient_id: patientId.trim().toUpperCase(),
        reason: reason.trim(),
      });
      setResult(res);
      showToast('Emergency access logged and patient notified.', 'warning');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 style={{ color: '#b42318' }}>Emergency Break-Glass Access</h1>
          <p className="page-subtitle">
            For life-threatening situations only. Displays <strong>essential safety data only</strong> — never the full medical history.
          </p>
        </div>
      </div>

      <div className="alert alert-danger">
        <strong>Audit &amp; Notification Warning:</strong> Your identity, hospital, timestamp, and reason are permanently logged.
        The patient receives an automatic in-app alert, and the Administrator reviews every emergency access.
      </div>

      <div className="card">
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label>Patient ID *</label>
            <input value={patientId} onChange={(e) => setPatientId(e.target.value)} placeholder="e.g., RHR-000003" required />
          </div>
          <div className="form-group">
            <label>Mandatory Emergency Reason (min 10 chars) *</label>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., Patient arrived unconscious with chest pain; immediate blood group and allergy check required."
              minLength={10}
              required
            />
          </div>
          {error && <div className="alert alert-danger">{error}</div>}
          <button type="submit" className="btn btn-danger" disabled={submitting}>
            {submitting ? 'Logging & Fetching Essential Data...' : 'Grant Emergency Safety Access'}
          </button>
        </form>
      </div>

      {result && result.emergency_record && (
        <div className="card" style={{ border: '2px solid #b42318' }}>
          <div className="alert alert-warning">
            <strong>Restricted Emergency View:</strong> {result.scope_notice}
          </div>
          <div className="grid-3" style={{ marginBottom: '1rem' }}>
            <div className="stat-card danger">
              <div className="stat-label">Patient</div>
              <div style={{ fontSize: '1.3rem', fontWeight: 800 }}>{result.emergency_record.full_name}</div>
              <div>{result.emergency_record.patient_id} · {result.emergency_record.age} yrs · {result.emergency_record.gender}</div>
            </div>
            <div className="stat-card danger">
              <div className="stat-label">Blood Group</div>
              <div className="stat-value" style={{ color: '#b42318' }}>{result.emergency_record.blood_group}</div>
            </div>
            <div className="stat-card warning">
              <div className="stat-label">Emergency Contact</div>
              <div style={{ fontWeight: 700, marginTop: '0.3rem' }}>{result.emergency_record.emergency_contact}</div>
            </div>
          </div>

          <h3>Allergies</h3>
          {result.emergency_record.allergies.length === 0 ? (
            <div className="state-box">No known allergies recorded.</div>
          ) : (
            <div className="btn-row" style={{ marginBottom: '1rem' }}>
              {result.emergency_record.allergies.map((a, i) => (
                <div key={i} className="alert alert-danger" style={{ margin: 0, padding: '0.6rem 0.9rem' }}>
                  <strong>{a.allergen}</strong> ({a.severity}) — {a.reaction || 'Reaction noted'}
                </div>
              ))}
            </div>
          )}

          <h3>Current Critical / Chronic Conditions</h3>
          {result.emergency_record.critical_conditions.length === 0 ? (
            <div className="state-box">No critical or chronic conditions flagged.</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>Condition</th><th>Severity</th><th>Chronic</th><th>Recorded At</th></tr>
                </thead>
                <tbody>
                  {result.emergency_record.critical_conditions.map((c, i) => (
                    <tr key={i}>
                      <td><strong>{c.diagnosis_name}</strong></td>
                      <td><span className="badge badge-danger">{c.severity}</span></td>
                      <td>{c.is_chronic ? 'Yes' : 'No'}</td>
                      <td>{c.diagnosed_at} · {c.hospital_name}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}


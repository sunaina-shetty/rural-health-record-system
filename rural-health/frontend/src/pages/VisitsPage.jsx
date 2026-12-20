import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useConnectivity } from '../context/ConnectivityContext';
import { useToast } from '../context/ToastContext';
import { addOfflineVisit, generateTransactionId } from '../offline/syncQueue';

export default function VisitsPage() {
  const { user } = useAuth();
  const { isOnline, refreshPendingCount } = useConnectivity();
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();

  const [doctors, setDoctors] = useState([]);
  const [hospitals, setHospitals] = useState([]);
  const [visits, setVisits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const nowLocal = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);

  const [form, setForm] = useState({
    patient_id: searchParams.get('patient') || '',
    doctor_id: user.doctor_id || '',
    hospital_id: user.doctor_hospital_id || '',
    visit_date: nowLocal,
    symptoms: '',
    diagnosis_name: '',
    icd_code: '',
    severity: 'moderate',
    is_chronic: false,
    is_critical: false,
    treatment: '',
    notes: '',
  });

  const loadData = async () => {
    setLoading(true);
    try {
      const [hRes, dRes, vRes] = await Promise.all([
        api.get('/auth/hospitals'),
        api.get('/visits/doctors'),
        api.get('/visits'),
      ]);
      setHospitals(hRes.hospitals || []);
      setDoctors(dRes.doctors || []);
      setVisits(vRes.visits || []);
    } catch {
      // Offline mode tolerated cleanly
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    const txnId = generateTransactionId();
    const payload = {
      ...form,
      patient_id: form.patient_id.trim().toUpperCase(),
      doctor_id: Number(form.doctor_id || user.doctor_id || 1),
      hospital_id: Number(form.hospital_id || user.doctor_hospital_id || 1),
      transaction_id: txnId,
    };

    const queueLocally = () => {
      addOfflineVisit(payload);
      refreshPendingCount();
      showToast('Saved offline to localStorage (Pending Synchronization). Will auto-sync when online.', 'warning');
      setForm((prev) => ({
        ...prev,
        symptoms: '',
        diagnosis_name: '',
        icd_code: '',
        treatment: '',
        notes: '',
        is_chronic: false,
        is_critical: false,
      }));
    };

    if (!isOnline) {
      queueLocally();
      setSubmitting(false);
      return;
    }

    try {
      const res = await api.post('/visits', payload);
      showToast(res.message, 'success');
      setForm((prev) => ({
        ...prev,
        symptoms: '',
        diagnosis_name: '',
        icd_code: '',
        treatment: '',
        notes: '',
        is_chronic: false,
        is_critical: false,
      }));
      loadData();
    } catch (err) {
      if (err.isNetworkError) {
        queueLocally();
      } else {
        showToast(err.message, 'error');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Visits &amp; Diagnoses</h1>
          <p className="page-subtitle">
            Record patient consultations and diagnoses securely. Entries are saved locally when offline and synced automatically.
          </p>
        </div>
        <Link to="/offline-sync" className="btn btn-outline btn-sm">View Offline Queue</Link>
      </div>

      {!isOnline && (
        <div className="alert alert-warning">
          <strong>Offline Mode:</strong> Submissions will be stored locally with a unique transaction ID and status <em>Pending Synchronization</em>.
        </div>
      )}

      <div className="card">
        <h2>Add New Visit</h2>
        <form onSubmit={handleSubmit} style={{ marginTop: '0.75rem' }}>
          <div className="form-grid">
            <div className="form-group">
              <label>Patient ID *</label>
              <input value={form.patient_id} onChange={(e) => setForm({ ...form, patient_id: e.target.value })} placeholder="e.g., RHR-000001" required />
            </div>
            <div className="form-group">
              <label>Doctor *</label>
              <select value={form.doctor_id} onChange={(e) => setForm({ ...form, doctor_id: e.target.value })} required>
                <option value="">-- Select Doctor --</option>
                {doctors.map((d) => (
                  <option key={d.doctor_id} value={d.doctor_id}>{d.full_name} ({d.hospital_name})</option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label>Hospital *</label>
              <select value={form.hospital_id} onChange={(e) => setForm({ ...form, hospital_id: e.target.value })} required>
                <option value="">-- Select Hospital --</option>
                {hospitals.map((h) => (
                  <option key={h.hospital_id} value={h.hospital_id}>{h.name}</option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label>Visit Date &amp; Time *</label>
              <input type="datetime-local" value={form.visit_date} onChange={(e) => setForm({ ...form, visit_date: e.target.value })} required />
            </div>
            <div className="form-group full">
              <label>Symptoms *</label>
              <textarea value={form.symptoms} onChange={(e) => setForm({ ...form, symptoms: e.target.value })} placeholder="Describe presenting symptoms..." required />
            </div>
            <div className="form-group">
              <label>Diagnosis *</label>
              <input value={form.diagnosis_name} onChange={(e) => setForm({ ...form, diagnosis_name: e.target.value })} placeholder="e.g., Acute Bronchitis" required />
            </div>
            <div className="form-group">
              <label>ICD Code (Optional)</label>
              <input value={form.icd_code} onChange={(e) => setForm({ ...form, icd_code: e.target.value })} placeholder="e.g., J20.9" />
            </div>
            <div className="form-group">
              <label>Severity *</label>
              <select value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })}>
                <option value="mild">mild</option>
                <option value="moderate">moderate</option>
                <option value="severe">severe</option>
                <option value="critical">critical</option>
              </select>
            </div>
            <div className="form-group" style={{ justifyContent: 'center', gap: '0.5rem' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <input type="checkbox" style={{ width: 'auto' }} checked={form.is_chronic} onChange={(e) => setForm({ ...form, is_chronic: e.target.checked })} />
                Chronic Condition
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <input type="checkbox" style={{ width: 'auto' }} checked={form.is_critical} onChange={(e) => setForm({ ...form, is_critical: e.target.checked })} />
                Critical (shown in Emergency Access)
              </label>
            </div>
            <div className="form-group full">
              <label>Treatment</label>
              <textarea value={form.treatment} onChange={(e) => setForm({ ...form, treatment: e.target.value })} placeholder="Prescribed care plan / procedures..." />
            </div>
            <div className="form-group full">
              <label>Doctor Notes</label>
              <textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Follow-up instructions or observations..." />
            </div>
          </div>

          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Saving Visit...' : isOnline ? 'Save Visit & Diagnosis' : 'Save Offline (Pending Sync)'}
          </button>
        </form>
      </div>

      <div className="card">
        <h2>Recent Visits</h2>
        {loading ? (
          <div className="state-box">Loading visits...</div>
        ) : visits.length === 0 ? (
          <div className="state-box">No visits recorded yet.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Visit ID</th>
                  <th>Date</th>
                  <th>Patient</th>
                  <th>Hospital</th>
                  <th>Diagnosis</th>
                  <th>Severity</th>
                  <th>Status</th>
                  <th>Txn ID</th>
                </tr>
              </thead>
              <tbody>
                {visits.map((v) => (
                  <tr key={v.visit_id}>
                    <td>#{v.visit_id}</td>
                    <td>{v.visit_date}</td>
                    <td><Link to={`/history/${v.patient_id}`}><strong>{v.patient_id}</strong></Link><br />{v.patient_name}</td>
                    <td>{v.hospital_name}</td>
                    <td>{v.diagnosis_name || '—'}</td>
                    <td><span className={`badge badge-${v.severity === 'critical' || v.severity === 'severe' ? 'danger' : v.severity === 'moderate' ? 'warning' : 'success'}`}>{v.severity}</span></td>
                    <td><span className="badge badge-info">{v.sync_status}</span></td>
                    <td style={{ fontSize: '0.8rem', fontFamily: 'monospace' }}>{v.transaction_id}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}


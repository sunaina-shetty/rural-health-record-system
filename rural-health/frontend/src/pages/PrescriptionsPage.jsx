import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const emptyMed = () => ({ medicine_name: '', dosage: '', frequency: 'Twice daily', duration_days: 5, notes: '' });

export default function PrescriptionsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();

  const [prescriptions, setPrescriptions] = useState([]);
  const [visits, setVisits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [patientId, setPatientId] = useState(searchParams.get('patient') || '');
  const [visitId, setVisitId] = useState('');
  const [instructions, setInstructions] = useState('');
  const [medicines, setMedicines] = useState([emptyMed()]);
  const [allergyWarnings, setAllergyWarnings] = useState([]);
  const [allergyConfirmed, setAllergyConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const loadPrescriptions = async () => {
    setLoading(true);
    try {
      const res = await api.get('/prescriptions');
      setPrescriptions(res.prescriptions || []);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPrescriptions();
  }, []);

  useEffect(() => {
    if ((user.role === 'doctor' || user.role === 'admin') && patientId.trim().length >= 5) {
      api.get(`/visits?patient_id=${encodeURIComponent(patientId.trim().toUpperCase())}`)
        .then((res) => {
          const list = res.visits || [];
          setVisits(list);
          if (list.length > 0 && !visitId) setVisitId(String(list[0].visit_id));
        })
        .catch(() => setVisits([]));
    }
  }, [patientId, user.role]); // eslint-disable-line react-hooks/exhaustive-deps

  const updateMed = (idx, key, val) => {
    setMedicines((prev) => prev.map((m, i) => (i === idx ? { ...m, [key]: val } : m)));
    setAllergyConfirmed(false);
  };

  const runAllergyCheck = async () => {
    if (!patientId.trim()) {
      showToast('Enter a Patient ID first.', 'warning');
      return;
    }
    try {
      const res = await api.post('/prescriptions/check-allergies', {
        patient_id: patientId.trim().toUpperCase(),
        medicines,
      });
      setAllergyWarnings(res.warnings || []);
      setAllergyConfirmed(false);
      if (res.has_warnings) {
        showToast(`Warning: ${res.warnings.length} allergy conflict(s) detected!`, 'error');
      } else {
        showToast('No allergy conflicts found for the listed medicines.', 'success');
      }
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await api.post('/prescriptions', {
        patient_id: patientId.trim().toUpperCase(),
        visit_id: Number(visitId),
        instructions,
        medicines,
        allergy_warning_acknowledged: allergyConfirmed,
      });
      showToast(res.message, 'success');
      setMedicines([emptyMed()]);
      setInstructions('');
      setAllergyWarnings([]);
      setAllergyConfirmed(false);
      loadPrescriptions();
    } catch (err) {
      if (err.status === 409 && err.data?.requires_allergy_confirmation) {
        setAllergyWarnings(err.data.warnings || []);
        setAllergyConfirmed(false);
        showToast('Allergy warning! Review and explicitly confirm before saving.', 'warning');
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
          <h1>{user.role === 'patient' ? 'My Prescriptions' : 'Prescriptions & Allergy Safety Check'}</h1>
          <p className="page-subtitle">
            {user.role === 'patient'
              ? 'All medicines prescribed for you across hospitals.'
              : 'Add multiple medicines per prescription with automated patient allergy conflict warnings.'}
          </p>
        </div>
      </div>

      {(user.role === 'doctor' || user.role === 'admin') && (
        <div className="card">
          <h2>Create New Prescription</h2>
          <form onSubmit={handleSubmit} style={{ marginTop: '0.75rem' }}>
            <div className="form-grid">
              <div className="form-group">
                <label>Patient ID *</label>
                <input
                  value={patientId}
                  onChange={(e) => setPatientId(e.target.value)}
                  placeholder="e.g., RHR-000001"
                  required
                />
              </div>
              <div className="form-group">
                <label>Linked Visit *</label>
                <select value={visitId} onChange={(e) => setVisitId(e.target.value)} required>
                  <option value="">-- Select Patient Visit --</option>
                  {visits.map((v) => (
                    <option key={v.visit_id} value={v.visit_id}>
                      #{v.visit_id} · {v.visit_date.slice(0, 10)} · {v.diagnosis_name || v.symptoms.slice(0, 30)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <h3 style={{ marginTop: '0.5rem' }}>Medicines</h3>
            {medicines.map((m, idx) => (
              <div
                key={idx}
                className="form-grid"
                style={{ background: '#edf3f1', padding: '0.75rem', borderRadius: 8, marginBottom: '0.65rem', alignItems: 'end' }}
              >
                <div className="form-group" style={{ margin: 0 }}>
                  <label>Medicine Name *</label>
                  <input value={m.medicine_name} onChange={(e) => updateMed(idx, 'medicine_name', e.target.value)} placeholder="e.g., Amoxicillin" required />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label>Dosage *</label>
                  <input value={m.dosage} onChange={(e) => updateMed(idx, 'dosage', e.target.value)} placeholder="e.g., 500 mg" required />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label>Frequency *</label>
                  <input value={m.frequency} onChange={(e) => updateMed(idx, 'frequency', e.target.value)} placeholder="Twice daily" required />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label>Days *</label>
                  <input type="number" min={1} value={m.duration_days} onChange={(e) => updateMed(idx, 'duration_days', e.target.value)} required />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label>Notes</label>
                  <input value={m.notes} onChange={(e) => updateMed(idx, 'notes', e.target.value)} placeholder="After food" />
                </div>
                {medicines.length > 1 && (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => setMedicines((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    Remove
                  </button>
                )}
              </div>
            ))}

            <div className="btn-row" style={{ marginBottom: '0.85rem' }}>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setMedicines((prev) => [...prev, emptyMed()])}>
                + Add Another Medicine
              </button>
              <button type="button" className="btn btn-accent btn-sm" onClick={runAllergyCheck}>
                Check Patient Allergies
              </button>
            </div>

            {allergyWarnings.length > 0 && (
              <div className="alert alert-danger">
                <strong>ALLERGY WARNING DETECTED!</strong>
                <ul style={{ margin: '0.4rem 0 0.6rem 1.2rem' }}>
                  {allergyWarnings.map((w, i) => (
                    <li key={i}>
                      <strong>{w.medicine_name}</strong> conflicts with <strong>{w.allergen}</strong> ({w.severity}) — {w.reason}. Reaction: {w.reaction}.
                    </li>
                  ))}
                </ul>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontWeight: 700 }}>
                  <input
                    type="checkbox"
                    style={{ width: 'auto' }}
                    checked={allergyConfirmed}
                    onChange={(e) => setAllergyConfirmed(e.target.checked)}
                  />
                  I acknowledge these allergy warning(s) and explicitly confirm saving this prescription.
                </label>
              </div>
            )}

            <div className="form-group">
              <label>General Instructions</label>
              <textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="Dietary advice, follow-up notes..." />
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting || (allergyWarnings.length > 0 && !allergyConfirmed)}
            >
              {submitting ? 'Saving...' : 'Save Prescription'}
            </button>
          </form>
        </div>
      )}

      <div className="card">
        <h2>Prescription History ({prescriptions.length})</h2>
        {loading ? (
          <div className="state-box">Loading prescriptions...</div>
        ) : prescriptions.length === 0 ? (
          <div className="state-box">No prescriptions found.</div>
        ) : (
          prescriptions.map((rx) => (
            <div key={rx.prescription_id} style={{ border: '1px solid #cbd8d3', borderRadius: 8, padding: '0.85rem', marginBottom: '0.75rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', marginBottom: '0.45rem' }}>
                <strong>Rx #{rx.prescription_id} · {rx.patient_name} ({rx.patient_id})</strong>
                <span className="page-subtitle">{rx.prescribed_date} · {rx.doctor_name} · {rx.hospital_name}</span>
              </div>
              {rx.allergy_warning_acknowledged ? (
                <div className="alert alert-warning" style={{ padding: '0.45rem 0.7rem', marginBottom: '0.5rem' }}>
                  Doctor confirmed allergy warning: {rx.allergy_warning_notes}
                </div>
              ) : null}
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr><th>Medicine</th><th>Dosage</th><th>Frequency</th><th>Days</th><th>Notes</th></tr>
                  </thead>
                  <tbody>
                    {(rx.medicines || []).map((m) => (
                      <tr key={m.item_id}>
                        <td><strong>{m.medicine_name}</strong></td>
                        <td>{m.dosage}</td>
                        <td>{m.frequency}</td>
                        <td>{m.duration_days}</td>
                        <td>{m.notes || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}


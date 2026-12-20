import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { QrGenerator } from './QrComponents';

const ACTION_LABELS = {
  record_view: 'Viewed Record',
  prescription_create: 'New Prescription',
  ocr_upload: 'Uploaded Scan',
  ocr_verify: 'Verified Scan',
  visit_create: 'Added Visit',
  allergy_add: 'Added Allergy',
  lab_report_add: 'Added Lab Report',
  emergency_access: 'Emergency Access',
  consent_request: 'Consent Request',
};

export default function PatientRecordView({ patientId, showAccessLogs = false, onRecordUpdated }) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const isDoctorOrAdmin = user?.role === 'doctor' || user?.role === 'admin';

  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [hospitals, setHospitals] = useState([]);
  const [filters, setFilters] = useState({ start_date: '', end_date: '', hospital_id: '', diagnosis: '' });
  const [highlightRxId, setHighlightRxId] = useState(null);

  // Inline quick-add toggles
  const [showAllergyForm, setShowAllergyForm] = useState(false);
  const [allergyForm, setAllergyForm] = useState({ allergen: '', reaction: '', severity: 'moderate' });
  const [showLabForm, setShowLabForm] = useState(false);
  const [labForm, setLabForm] = useState({ test_name: '', result_value: '', unit: '', normal_range: '', is_abnormal: false });
  const [showVisitForm, setShowVisitForm] = useState(false);
  const [visitForm, setVisitForm] = useState({ symptoms: '', diagnosis_name: '', severity: 'moderate', treatment: '', notes: '', is_critical: false });

  // Inline OCR Prescription Upload state (at bottom of this same page)
  const [ocrFile, setOcrFile] = useState(null);
  const [ocrUploading, setOcrUploading] = useState(false);
  const [ocrDoc, setOcrDoc] = useState(null);
  const [ocrForm, setOcrForm] = useState({
    ocr_raw_text: '',
    diagnosis_name: '',
    severity: 'mild',
    medicines_text: '',
    tests_text: '',
    instructions: '',
  });
  const [ocrWarnings, setOcrWarnings] = useState([]);
  const [ocrAllergyConfirmed, setOcrAllergyConfirmed] = useState(false);
  const [ocrSaving, setOcrSaving] = useState(false);

  useEffect(() => {
    api.get('/auth/hospitals').then((res) => setHospitals(res.hospitals || [])).catch(() => {});
  }, []);

  const loadHistory = useCallback(async (overrideFilters = null) => {
    if (!patientId) return;
    setLoading(true);
    setError('');
    const active = overrideFilters || filters;
    const qs = new URLSearchParams();
    if (active.start_date) qs.set('start_date', active.start_date);
    if (active.end_date) qs.set('end_date', active.end_date);
    if (active.hospital_id) qs.set('hospital_id', active.hospital_id);
    if (active.diagnosis) qs.set('diagnosis', active.diagnosis);
    const queryStr = qs.toString() ? `?${qs.toString()}` : '';

    try {
      const res = await api.get(`/patients/${encodeURIComponent(patientId)}/history${queryStr}`);
      setData(res);
    } catch (err) {
      setData(null);
      setError(err.message || 'Unable to load patient record.');
    } finally {
      setLoading(false);
    }
  }, [patientId, filters]);

  useEffect(() => {
    setHighlightRxId(null);
    setOcrDoc(null);
    setOcrFile(null);
    setOcrWarnings([]);
    setOcrAllergyConfirmed(false);
    loadHistory({ start_date: '', end_date: '', hospital_id: '', diagnosis: '' });
    setFilters({ start_date: '', end_date: '', hospital_id: '', diagnosis: '' });
  }, [patientId]); // eslint-disable-line react-hooks/exhaustive-deps

  const notifyUpdated = () => {
    if (onRecordUpdated) onRecordUpdated();
  };

  const handleAddAllergy = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/patients/${data.patient.patient_id}/allergies`, allergyForm);
      showToast('Allergy recorded and patient notified.', 'success');
      setAllergyForm({ allergen: '', reaction: '', severity: 'moderate' });
      setShowAllergyForm(false);
      await loadHistory();
      notifyUpdated();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleAddLab = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/patients/${data.patient.patient_id}/lab-reports`, {
        ...labForm,
        hospital_id: user.doctor_hospital_id || (hospitals[0]?.hospital_id ?? 1),
      });
      showToast('Lab report added and patient notified.', 'success');
      setLabForm({ test_name: '', result_value: '', unit: '', normal_range: '', is_abnormal: false });
      setShowLabForm(false);
      await loadHistory();
      notifyUpdated();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleAddVisit = async (e) => {
    e.preventDefault();
    try {
      await api.post('/visits', {
        patient_id: data.patient.patient_id,
        doctor_id: user.doctor_id || 1,
        hospital_id: user.doctor_hospital_id || (hospitals[0]?.hospital_id ?? 1),
        ...visitForm,
      });
      showToast('Visit & diagnosis saved. Patient notified.', 'success');
      setVisitForm({ symptoms: '', diagnosis_name: '', severity: 'moderate', treatment: '', notes: '', is_critical: false });
      setShowVisitForm(false);
      await loadHistory();
      notifyUpdated();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleOcrUpload = async (e) => {
    e.preventDefault();
    if (!ocrFile) {
      showToast('Please select a prescription image file.', 'warning');
      return;
    }
    setOcrUploading(true);
    setOcrWarnings([]);
    setOcrAllergyConfirmed(false);
    try {
      const fd = new FormData();
      fd.append('patient_id', data.patient.patient_id);
      fd.append('file', ocrFile);
      const res = await api.upload('/ocr/upload', fd);
      const doc = res.document;
      setOcrDoc(doc);
      const parsed = doc.ocr_parsed_json || {};
      setOcrForm({
        ocr_raw_text: doc.ocr_raw_text || '',
        diagnosis_name: parsed.diagnosis || '',
        severity: 'mild',
        medicines_text: (parsed.medicines || [])
          .map((m) => (typeof m === 'string' ? m : m.medicine_name || ''))
          .filter(Boolean)
          .join('\n'),
        tests_text: (parsed.test_results || [])
          .map((t) => `${t.test_name || ''}: ${t.result_value || ''}`)
          .filter(Boolean)
          .join('\n'),
        instructions: '',
      });
      setOcrFile(null);
      showToast('Prescription scanned! Review extracted details below and click Save.', 'success');
      if (res.ocr_warning) {
        showToast(res.ocr_warning, 'warning');
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setOcrUploading(false);
    }
  };

  const handleOcrSave = async () => {
    if (!ocrDoc) return;
    setOcrSaving(true);
    try {
      const medicines = ocrForm.medicines_text
        .split('\n')
        .map((ln) => ln.trim())
        .filter(Boolean)
        .map((ln) => ({
          medicine_name: ln,
          dosage: 'As per prescription',
          frequency: 'As directed',
          duration_days: 5,
        }));

      const test_results = ocrForm.tests_text
        .split('\n')
        .map((ln) => ln.trim())
        .filter((ln) => ln.includes(':') || ln.includes('-'))
        .map((ln) => {
          const parts = ln.split(/[:\-]/);
          return {
            test_name: (parts[0] || '').trim(),
            result_value: parts.slice(1).join('-').trim(),
          };
        })
        .filter((t) => t.test_name && t.result_value);

      const res = await api.post(`/ocr/documents/${ocrDoc.document_id}/verify`, {
        action: 'verify',
        ocr_raw_text: ocrForm.ocr_raw_text,
        diagnosis_name: ocrForm.diagnosis_name.trim() || 'Prescription Upload (OCR Verified)',
        severity: ocrForm.severity,
        symptoms: 'Uploaded via prescription scan',
        instructions: ocrForm.instructions.trim() || 'Verified from uploaded prescription scan',
        medicines,
        test_results,
        allergy_warning_acknowledged: ocrAllergyConfirmed,
      });

      showToast(
        res.prescription_id
          ? `New Prescription #${res.prescription_id} saved! Patient notified.`
          : 'Record saved from uploaded scan! Patient notified.',
        'success'
      );
      setOcrDoc(null);
      setOcrWarnings([]);
      setOcrAllergyConfirmed(false);
      if (res.prescription_id) {
        setHighlightRxId(res.prescription_id);
      }
      await loadHistory();
      notifyUpdated();
    } catch (err) {
      if (err.status === 409 && err.data?.requires_allergy_confirmation) {
        setOcrWarnings(err.data.warnings || []);
        setOcrAllergyConfirmed(false);
        showToast('Allergy conflict detected! Confirm checkbox before saving.', 'warning');
      } else {
        showToast(err.message, 'error');
      }
    } finally {
      setOcrSaving(false);
    }
  };

  if (loading) {
    return <div className="state-box">Loading patient record...</div>;
  }

  if (error || !data) {
    return <div className="alert alert-danger">{error || `Patient ID '${patientId}' was not found.`}</div>;
  }

  const { patient, visits, prescriptions, allergies, lab_reports: labs, documents, access_logs: accessLogs = [] } = data;

  return (
    <div>
      {/* Patient Profile Summary + QR */}
      <div className="card">
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '1.25rem' }}>
          <div style={{ flex: 1, minWidth: 260 }}>
            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem', marginBottom: '0.5rem' }}>
              <h2 style={{ margin: 0, fontSize: '1.45rem' }}>{patient.full_name}</h2>
              <span className="badge badge-info">{patient.patient_id}</span>
              <span className="badge badge-danger">{patient.blood_group}</span>
              {isDoctorOrAdmin && <span className="badge badge-success">Direct Verified Access</span>}
            </div>
            <div className="form-grid" style={{ gap: '0.45rem 1.25rem', fontSize: '0.94rem' }}>
              <div><strong>DOB / Age:</strong> {patient.dob} ({patient.age} yrs)</div>
              <div><strong>Gender:</strong> {patient.gender}</div>
              <div><strong>Phone:</strong> {patient.phone}</div>
              <div><strong>Emergency Contact:</strong> {patient.emergency_contact}</div>
              <div><strong>Home Hospital:</strong> {patient.registered_hospital || '—'}</div>
              <div><strong>Address:</strong> {patient.address}</div>
            </div>
            <div className="btn-row no-print" style={{ marginTop: '0.85rem' }}>
              {isDoctorOrAdmin && (
                <>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowVisitForm((s) => !s)}>
                    {showVisitForm ? 'Close Visit Form' : '+ Add Visit'}
                  </button>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => setShowAllergyForm((s) => !s)}>
                    {showAllergyForm ? 'Close' : '+ Add Allergy'}
                  </button>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => setShowLabForm((s) => !s)}>
                    {showLabForm ? 'Close' : '+ Add Lab Report'}
                  </button>
                  <a href="#upload-prescription-ocr" className="btn btn-accent btn-sm">
                    Upload Prescription (OCR)
                  </a>
                </>
              )}
              <button type="button" className="btn btn-outline btn-sm" onClick={() => window.print()}>Print Record</button>
            </div>
          </div>
          <QrGenerator patientId={patient.patient_id} patientName={patient.full_name} />
        </div>
      </div>

      {/* Inline Quick Forms (Doctors/Admins) */}
      {isDoctorOrAdmin && showVisitForm && (
        <div className="card">
          <h3>Add New Visit &amp; Diagnosis</h3>
          <form onSubmit={handleAddVisit} className="form-grid" style={{ marginTop: '0.6rem' }}>
            <input placeholder="Symptoms *" value={visitForm.symptoms} onChange={(e) => setVisitForm({ ...visitForm, symptoms: e.target.value })} required />
            <input placeholder="Diagnosis *" value={visitForm.diagnosis_name} onChange={(e) => setVisitForm({ ...visitForm, diagnosis_name: e.target.value })} required />
            <select value={visitForm.severity} onChange={(e) => setVisitForm({ ...visitForm, severity: e.target.value })}>
              <option value="mild">mild</option>
              <option value="moderate">moderate</option>
              <option value="severe">severe</option>
              <option value="critical">critical</option>
            </select>
            <input placeholder="Treatment Plan" value={visitForm.treatment} onChange={(e) => setVisitForm({ ...visitForm, treatment: e.target.value })} />
            <input placeholder="Notes" value={visitForm.notes} onChange={(e) => setVisitForm({ ...visitForm, notes: e.target.value })} />
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <input type="checkbox" style={{ width: 'auto' }} checked={visitForm.is_critical} onChange={(e) => setVisitForm({ ...visitForm, is_critical: e.target.checked })} />
              Flag as Critical
            </label>
            <button type="submit" className="btn btn-primary btn-sm">Save Visit</button>
          </form>
        </div>
      )}

      {isDoctorOrAdmin && showAllergyForm && (
        <div className="card">
          <h3>Add Patient Allergy</h3>
          <form onSubmit={handleAddAllergy} className="form-grid" style={{ marginTop: '0.6rem' }}>
            <input placeholder="Allergen (e.g., Penicillin) *" value={allergyForm.allergen} onChange={(e) => setAllergyForm({ ...allergyForm, allergen: e.target.value })} required />
            <input placeholder="Reaction" value={allergyForm.reaction} onChange={(e) => setAllergyForm({ ...allergyForm, reaction: e.target.value })} />
            <select value={allergyForm.severity} onChange={(e) => setAllergyForm({ ...allergyForm, severity: e.target.value })}>
              <option value="mild">mild</option>
              <option value="moderate">moderate</option>
              <option value="severe">severe</option>
              <option value="life-threatening">life-threatening</option>
            </select>
            <button type="submit" className="btn btn-primary btn-sm">Save Allergy</button>
          </form>
        </div>
      )}

      {isDoctorOrAdmin && showLabForm && (
        <div className="card">
          <h3>Add Lab Report</h3>
          <form onSubmit={handleAddLab} className="form-grid" style={{ marginTop: '0.6rem' }}>
            <input placeholder="Test Name *" value={labForm.test_name} onChange={(e) => setLabForm({ ...labForm, test_name: e.target.value })} required />
            <input placeholder="Result Value *" value={labForm.result_value} onChange={(e) => setLabForm({ ...labForm, result_value: e.target.value })} required />
            <input placeholder="Unit (e.g., g/dL)" value={labForm.unit} onChange={(e) => setLabForm({ ...labForm, unit: e.target.value })} />
            <input placeholder="Normal Range" value={labForm.normal_range} onChange={(e) => setLabForm({ ...labForm, normal_range: e.target.value })} />
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <input type="checkbox" style={{ width: 'auto' }} checked={labForm.is_abnormal} onChange={(e) => setLabForm({ ...labForm, is_abnormal: e.target.checked })} />
              Abnormal Result
            </label>
            <button type="submit" className="btn btn-primary btn-sm">Save Lab Report</button>
          </form>
        </div>
      )}

      {/* Allergies */}
      <div className="card">
        <h3>Known Allergies ({allergies.length})</h3>
        {allergies.length === 0 ? (
          <p className="page-subtitle" style={{ margin: 0 }}>No known allergies recorded.</p>
        ) : (
          <div className="btn-row" style={{ marginTop: '0.5rem' }}>
            {allergies.map((a) => (
              <div
                key={a.allergy_id}
                className={`alert ${a.severity === 'life-threatening' || a.severity === 'severe' ? 'alert-danger' : 'alert-warning'}`}
                style={{ margin: 0, padding: '0.45rem 0.8rem' }}
              >
                <strong>{a.allergen}</strong> ({a.severity}) {a.reaction ? `— ${a.reaction}` : ''}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Filter Bar */}
      <div className="card no-print" style={{ padding: '0.9rem 1.15rem' }}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadHistory(filters);
          }}
          className="form-grid"
          style={{ alignItems: 'end' }}
        >
          <div className="form-group" style={{ margin: 0 }}>
            <label>From Date</label>
            <input type="date" value={filters.start_date} onChange={(e) => setFilters({ ...filters, start_date: e.target.value })} />
          </div>
          <div className="form-group" style={{ margin: 0 }}>
            <label>To Date</label>
            <input type="date" value={filters.end_date} onChange={(e) => setFilters({ ...filters, end_date: e.target.value })} />
          </div>
          <div className="form-group" style={{ margin: 0 }}>
            <label>Hospital</label>
            <select value={filters.hospital_id} onChange={(e) => setFilters({ ...filters, hospital_id: e.target.value })}>
              <option value="">All Hospitals</option>
              {hospitals.map((h) => (
                <option key={h.hospital_id} value={h.hospital_id}>{h.name}</option>
              ))}
            </select>
          </div>
          <div className="form-group" style={{ margin: 0 }}>
            <label>Diagnosis</label>
            <input value={filters.diagnosis} onChange={(e) => setFilters({ ...filters, diagnosis: e.target.value })} placeholder="Filter keyword" />
          </div>
          <div className="btn-row">
            <button type="submit" className="btn btn-primary btn-sm">Filter</button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => {
                const cleared = { start_date: '', end_date: '', hospital_id: '', diagnosis: '' };
                setFilters(cleared);
                loadHistory(cleared);
              }}
            >
              Reset
            </button>
          </div>
        </form>
      </div>

      {/* Medical History: Visits & Diagnoses */}
      <div className="card">
        <h2>Medical History — Visits &amp; Diagnoses ({visits.length})</h2>
        {visits.length === 0 ? (
          <div className="state-box">No visits recorded for the selected filters.</div>
        ) : (
          visits.map((v) => (
            <div key={`${v.visit_id}-${v.diagnosis_id || 0}`} className={`timeline-item ${v.is_critical ? 'critical' : ''}`}>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.3rem' }}>
                <strong>{v.visit_date} · {v.hospital_name}</strong>
                <div className="btn-row">
                  <span className={`badge badge-${v.severity === 'critical' || v.severity === 'severe' ? 'danger' : v.severity === 'moderate' ? 'warning' : 'success'}`}>
                    {v.severity || 'mild'}
                  </span>
                  {v.source === 'ocr' && <span className="badge badge-info">OCR</span>}
                </div>
              </div>
              <div><strong>Doctor:</strong> {v.doctor_name} ({v.specialization})</div>
              <div><strong>Symptoms:</strong> {v.symptoms}</div>
              <div><strong>Diagnosis:</strong> {v.diagnosis_name || '—'} {v.is_chronic ? '· Chronic' : ''}</div>
              {v.treatment && <div><strong>Treatment:</strong> {v.treatment}</div>}
              {v.notes && <div className="field-hint">{v.notes}</div>}
            </div>
          ))
        )}
      </div>

      {/* Prescription History (old + new together; NEW highlighted clearly!) */}
      <div className="card">
        <div className="card-header">
          <h2>Prescription History ({prescriptions.length})</h2>
          <span className="field-hint">Previous prescriptions are preserved permanently; newest additions are highlighted.</span>
        </div>
        {prescriptions.length === 0 ? (
          <div className="state-box">No prescriptions recorded yet.</div>
        ) : (
          prescriptions.map((rx) => {
            const isHighlighted = rx.prescription_id === highlightRxId || Number(rx.is_new) === 1;
            return (
              <div key={rx.prescription_id} className={`rx-card ${isHighlighted ? 'rx-new' : ''}`}>
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.45rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <strong>Prescription #{rx.prescription_id}</strong>
                    {isHighlighted && <span className="badge-new">NEW</span>}
                    {rx.visit_source === 'ocr' && <span className="badge badge-info">OCR Verified</span>}
                  </div>
                  <span style={{ fontSize: '0.9rem', color: '#334e47', fontWeight: 600 }}>
                    {rx.doctor_name} · {rx.hospital_name} · {rx.prescribed_date}
                  </span>
                </div>
                {rx.allergy_warning_acknowledged ? (
                  <div className="alert alert-warning" style={{ padding: '0.4rem 0.7rem', marginBottom: '0.45rem' }}>
                    Doctor confirmed allergy warning: {rx.allergy_warning_notes}
                  </div>
                ) : null}
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr><th>Medicine</th><th>Dosage</th><th>Frequency</th><th>Duration</th><th>Notes</th></tr>
                    </thead>
                    <tbody>
                      {(rx.medicines || []).map((m) => (
                        <tr key={m.item_id}>
                          <td><strong>{m.medicine_name}</strong></td>
                          <td>{m.dosage}</td>
                          <td>{m.frequency}</td>
                          <td>{m.duration_days} day(s)</td>
                          <td>{m.notes || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {rx.instructions && <p className="field-hint" style={{ marginTop: '0.4rem', marginBottom: 0 }}>Instructions: {rx.instructions}</p>}
              </div>
            );
          })
        )}
      </div>

      {/* Lab Reports & Documents */}
      <div className="grid-2">
        <div className="card">
          <h3>Lab Reports ({labs.length})</h3>
          {labs.length === 0 ? (
            <div className="state-box">No lab reports yet.</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>Date</th><th>Test</th><th>Result</th><th>Status</th></tr>
                </thead>
                <tbody>
                  {labs.map((l) => (
                    <tr key={l.report_id}>
                      <td>{l.report_date}</td>
                      <td><strong>{l.test_name}</strong></td>
                      <td>{l.result_value} {l.unit || ''}</td>
                      <td><span className={`badge badge-${l.is_abnormal ? 'danger' : 'success'}`}>{l.is_abnormal ? 'Abnormal' : 'Normal'}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card">
          <h3>Uploaded Documents ({documents.length})</h3>
          {documents.length === 0 ? (
            <div className="state-box">No documents uploaded yet.</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>File</th><th>Status</th><th>Action</th></tr>
                </thead>
                <tbody>
                  {documents.map((d) => (
                    <tr key={d.document_id}>
                      <td>{d.original_filename}<br /><span className="field-hint">{d.uploaded_at}</span></td>
                      <td><span className={`badge badge-${d.verification_status === 'verified' ? 'success' : 'warning'}`}>{d.verification_status}</span></td>
                      <td>
                        <a href={`/api/ocr/files/${d.document_id}`} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm">View</a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Doctor Access Logs (shown on Patient Dashboard & available for transparency) */}
      {showAccessLogs && (
        <div className="card">
          <h2>Doctor Access Logs ({accessLogs.length})</h2>
          <p className="page-subtitle" style={{ marginBottom: '0.75rem' }}>
            Every doctor view, prescription upload, and record update is logged with exact date and time.
          </p>
          {accessLogs.length === 0 ? (
            <div className="state-box">No access records yet.</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>Date &amp; Time</th><th>Doctor</th><th>Hospital</th><th>Action</th><th>Details</th></tr>
                </thead>
                <tbody>
                  {accessLogs.map((l) => (
                    <tr key={l.log_id} style={{ background: l.is_emergency ? '#fff5f5' : undefined }}>
                      <td style={{ whiteSpace: 'nowrap' }}>{l.created_at}</td>
                      <td><strong>{l.doctor_name || l.username || 'System'}</strong></td>
                      <td>{l.hospital_name || '—'}</td>
                      <td>
                        <span className={`badge badge-${l.is_emergency ? 'danger' : l.action_type === 'prescription_create' ? 'success' : 'info'}`}>
                          {ACTION_LABELS[l.action_type] || l.action_type}
                        </span>
                      </td>
                      <td>{l.reason || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* INLINE OCR Prescription Upload (Bottom of SAME patient record page — Doctors & Admins only) */}
      {isDoctorOrAdmin && (
        <div id="upload-prescription-ocr" className="card no-print" style={{ borderTop: '5px solid #0f6b5b' }}>
          <div className="card-header">
            <div>
              <h2 style={{ margin: 0 }}>Upload New Prescription (OCR)</h2>
              <p className="page-subtitle">
                Upload a scanned prescription for <strong>{patient.full_name} ({patient.patient_id})</strong>, review extracted details, and save directly into Prescription History without overwriting older records.
              </p>
            </div>
          </div>

          <form onSubmit={handleOcrUpload} className="lookup-strip">
            <input
              type="file"
              accept="image/*"
              onChange={(e) => setOcrFile(e.target.files?.[0] || null)}
              style={{ maxWidth: 420 }}
              required
            />
            <button type="submit" className="btn btn-primary" disabled={ocrUploading}>
              {ocrUploading ? 'Scanning with OCR...' : 'Upload & Extract Text'}
            </button>
          </form>

          {ocrDoc && (
            <div className="inline-section" style={{ marginTop: '1rem', background: '#fff', border: '2px solid #1d5b96' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                <strong>Review Extracted Prescription — {ocrDoc.original_filename}</strong>
                <span className="badge badge-warning">Pending Confirmation</span>
              </div>

              <div className="grid-2">
                <div>
                  <img
                    src={`/api/ocr/files/${ocrDoc.document_id}`}
                    alt="Uploaded prescription scan"
                    className="ocr-preview-img"
                  />
                  <div className="form-group" style={{ marginTop: '0.65rem' }}>
                    <label>Extracted Text (Editable)</label>
                    <textarea
                      rows={5}
                      value={ocrForm.ocr_raw_text}
                      onChange={(e) => setOcrForm({ ...ocrForm, ocr_raw_text: e.target.value })}
                    />
                  </div>
                </div>

                <div>
                  <div className="form-group">
                    <label>Diagnosis / Reason (optional)</label>
                    <input
                      value={ocrForm.diagnosis_name}
                      onChange={(e) => setOcrForm({ ...ocrForm, diagnosis_name: e.target.value })}
                      placeholder="e.g., Seasonal Fever"
                    />
                  </div>
                  <div className="form-group">
                    <label>Medicines (one per line)</label>
                    <textarea
                      rows={4}
                      value={ocrForm.medicines_text}
                      onChange={(e) => {
                        setOcrForm({ ...ocrForm, medicines_text: e.target.value });
                        setOcrWarnings([]);
                        setOcrAllergyConfirmed(false);
                      }}
                      placeholder="Paracetamol 500 mg twice daily"
                    />
                  </div>
                  <div className="form-group">
                    <label>Lab / Test Results (optional, Name: Value)</label>
                    <textarea
                      rows={2}
                      value={ocrForm.tests_text}
                      onChange={(e) => setOcrForm({ ...ocrForm, tests_text: e.target.value })}
                      placeholder="Hemoglobin: 11.4 g/dL"
                    />
                  </div>
                  <div className="form-group">
                    <label>Instructions</label>
                    <input
                      value={ocrForm.instructions}
                      onChange={(e) => setOcrForm({ ...ocrForm, instructions: e.target.value })}
                      placeholder="Take after meals"
                    />
                  </div>

                  {ocrWarnings.length > 0 && (
                    <div className="alert alert-danger">
                      <strong>Allergy Conflict Detected!</strong>
                      <ul style={{ margin: '0.35rem 0 0.5rem 1.2rem' }}>
                        {ocrWarnings.map((w, i) => (
                          <li key={i}>
                            <strong>{w.medicine_name}</strong> conflicts with <strong>{w.allergen}</strong> ({w.severity}).
                          </li>
                        ))}
                      </ul>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 700, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          style={{ width: 'auto' }}
                          checked={ocrAllergyConfirmed}
                          onChange={(e) => setOcrAllergyConfirmed(e.target.checked)}
                        />
                        I acknowledge the allergy warning and confirm saving.
                      </label>
                    </div>
                  )}

                  <div className="btn-row">
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={ocrSaving || (ocrWarnings.length > 0 && !ocrAllergyConfirmed)}
                      onClick={handleOcrSave}
                    >
                      {ocrSaving ? 'Saving Prescription...' : 'Confirm & Save New Prescription'}
                    </button>
                    <button type="button" className="btn btn-outline" onClick={() => setOcrDoc(null)}>
                      Cancel
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}


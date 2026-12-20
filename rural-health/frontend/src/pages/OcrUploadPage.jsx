import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api/client';
import { useToast } from '../context/ToastContext';

export default function OcrUploadPage() {
  const [searchParams] = useSearchParams();
  const { showToast } = useToast();

  const [patientId, setPatientId] = useState(searchParams.get('patient') || '');
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [documents, setDocuments] = useState([]);
  const [activeDoc, setActiveDoc] = useState(null);
  const [editForm, setEditForm] = useState({
    ocr_raw_text: '',
    diagnosis_name: '',
    severity: 'moderate',
    symptoms: '',
    treatment: '',
    medicines_text: '',
    tests_text: '',
  });
  const [verifying, setVerifying] = useState(false);

  const loadDocuments = async () => {
    try {
      const res = await api.get('/ocr/documents');
      setDocuments(res.documents || []);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  useEffect(() => {
    loadDocuments();
  }, []);

  const openForReview = (doc) => {
    setActiveDoc(doc);
    const parsed = doc.ocr_parsed_json || {};
    const medsText = (parsed.medicines || [])
      .map((m) => (typeof m === 'string' ? m : `${m.medicine_name || ''}`))
      .filter(Boolean)
      .join('\n');
    const testsText = (parsed.test_results || [])
      .map((t) => `${t.test_name || ''}: ${t.result_value || ''}`)
      .filter(Boolean)
      .join('\n');
    setEditForm({
      ocr_raw_text: doc.ocr_raw_text || '',
      diagnosis_name: parsed.diagnosis || '',
      severity: 'moderate',
      symptoms: 'Extracted from scanned document',
      treatment: '',
      medicines_text: medsText,
      tests_text: testsText,
    });
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!patientId.trim() || !file) {
      showToast('Patient ID and scan image file are required.', 'warning');
      return;
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('patient_id', patientId.trim().toUpperCase());
      fd.append('file', file);
      const res = await api.upload('/ocr/upload', fd);
      showToast(res.message, 'success');
      if (res.ocr_warning) {
        showToast(`OCR Notice: ${res.ocr_warning}`, 'warning');
      }
      setFile(null);
      openForReview(res.document);
      loadDocuments();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleVerify = async (action = 'verify') => {
    if (!activeDoc) return;
    setVerifying(true);
    try {
      const medicines = editForm.medicines_text
        .split('\n')
        .map((ln) => ln.trim())
        .filter(Boolean)
        .map((ln) => ({ medicine_name: ln, dosage: 'As per scan', frequency: 'As directed', duration_days: 5 }));

      const test_results = editForm.tests_text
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

      const res = await api.post(`/ocr/documents/${activeDoc.document_id}/verify`, {
        action,
        ocr_raw_text: editForm.ocr_raw_text,
        diagnosis_name: editForm.diagnosis_name,
        severity: editForm.severity,
        symptoms: editForm.symptoms,
        treatment: editForm.treatment,
        medicines,
        test_results,
      });
      showToast(res.message, 'success');
      setActiveDoc(null);
      loadDocuments();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>OCR Scan Upload &amp; Doctor Verification</h1>
          <p className="page-subtitle">
            Upload a prescription/report scan. Tesseract extracts text as a <strong>draft only</strong> — nothing enters the medical record until a doctor verifies it.
          </p>
        </div>
      </div>

      <div className="card">
        <h2>Upload Medical Scan (Duplicate Hash Blocked)</h2>
        <form onSubmit={handleUpload} className="form-grid" style={{ marginTop: '0.6rem', alignItems: 'end' }}>
          <div className="form-group" style={{ margin: 0 }}>
            <label>Patient ID *</label>
            <input value={patientId} onChange={(e) => setPatientId(e.target.value)} placeholder="e.g., RHR-000001" required />
          </div>
          <div className="form-group" style={{ margin: 0 }}>
            <label>Scan Image (PNG, JPG, WEBP, TIFF, BMP) *</label>
            <input type="file" accept="image/*" onChange={(e) => setFile(e.target.files?.[0] || null)} required />
          </div>
          <button type="submit" className="btn btn-primary" disabled={uploading}>
            {uploading ? 'Running Tesseract OCR...' : 'Upload & Extract Text'}
          </button>
        </form>
      </div>

      {activeDoc && (
        <div className="card" style={{ border: '2px solid #1d5b96' }}>
          <div className="card-header">
            <h2>Verify OCR Output — Doc #{activeDoc.document_id} ({activeDoc.patient_id})</h2>
            <span className="badge badge-warning">{activeDoc.verification_status}</span>
          </div>

          <div className="grid-2">
            <div>
              <p><strong>Original Scan:</strong> {activeDoc.original_filename}</p>
              <img src={`/api/ocr/files/${activeDoc.document_id}`} alt="Uploaded medical scan" className="ocr-preview-img" />
              <div className="form-group" style={{ marginTop: '0.75rem' }}>
                <label>Raw Extracted OCR Text (Editable)</label>
                <textarea
                  rows={8}
                  value={editForm.ocr_raw_text}
                  onChange={(e) => setEditForm({ ...editForm, ocr_raw_text: e.target.value })}
                />
              </div>
            </div>

            <div>
              <div className="alert alert-info" style={{ padding: '0.55rem 0.85rem' }}>
                Review, correct, and confirm below. Verified details are automatically added to the patient&apos;s visits, diagnoses, prescriptions, and lab reports.
              </div>
              <div className="form-group">
                <label>Diagnosis (Required to Verify) *</label>
                <input value={editForm.diagnosis_name} onChange={(e) => setEditForm({ ...editForm, diagnosis_name: e.target.value })} placeholder="Confirm diagnosis" />
              </div>
              <div className="form-group">
                <label>Severity</label>
                <select value={editForm.severity} onChange={(e) => setEditForm({ ...editForm, severity: e.target.value })}>
                  <option value="mild">mild</option>
                  <option value="moderate">moderate</option>
                  <option value="severe">severe</option>
                  <option value="critical">critical</option>
                </select>
              </div>
              <div className="form-group">
                <label>Symptoms</label>
                <input value={editForm.symptoms} onChange={(e) => setEditForm({ ...editForm, symptoms: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Treatment Notes</label>
                <input value={editForm.treatment} onChange={(e) => setEditForm({ ...editForm, treatment: e.target.value })} />
              </div>
              <div className="form-group">
                <label>Medicines (one per line)</label>
                <textarea
                  rows={3}
                  value={editForm.medicines_text}
                  onChange={(e) => setEditForm({ ...editForm, medicines_text: e.target.value })}
                  placeholder="Paracetamol 500mg BD"
                />
              </div>
              <div className="form-group">
                <label>Lab / Test Results (one per line: Name: Value)</label>
                <textarea
                  rows={3}
                  value={editForm.tests_text}
                  onChange={(e) => setEditForm({ ...editForm, tests_text: e.target.value })}
                  placeholder="Hemoglobin: 10.4 g/dL"
                />
              </div>

              <div className="btn-row">
                <button type="button" className="btn btn-primary" disabled={verifying} onClick={() => handleVerify('verify')}>
                  {verifying ? 'Saving...' : 'Confirm & Route to Record'}
                </button>
                <button type="button" className="btn btn-danger" disabled={verifying} onClick={() => handleVerify('reject')}>
                  Reject Scan
                </button>
                <button type="button" className="btn btn-outline" onClick={() => setActiveDoc(null)}>Close</button>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="card">
        <h2>Uploaded Documents Queue ({documents.length})</h2>
        {documents.length === 0 ? (
          <div className="state-box">No OCR scans uploaded yet.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>ID</th><th>Patient</th><th>File</th><th>Uploaded</th><th>Status</th><th>Action</th></tr>
              </thead>
              <tbody>
                {documents.map((d) => (
                  <tr key={d.document_id}>
                    <td>#{d.document_id}</td>
                    <td><strong>{d.patient_id}</strong><br />{d.patient_name}</td>
                    <td>{d.original_filename}</td>
                    <td>{d.uploaded_at}</td>
                    <td>
                      <span className={`badge badge-${d.verification_status === 'verified' ? 'success' : d.verification_status === 'rejected' ? 'danger' : 'warning'}`}>
                        {d.verification_status}
                      </span>
                    </td>
                    <td>
                      {d.verification_status === 'pending_review' ? (
                        <button type="button" className="btn btn-accent btn-sm" onClick={() => openForReview(d)}>Review &amp; Verify</button>
                      ) : (
                        <a href={`/api/ocr/files/${d.document_id}`} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm">View File</a>
                      )}
                    </td>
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


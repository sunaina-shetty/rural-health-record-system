import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { QrGenerator, QrScanner } from '../components/QrComponents';

export default function PatientSearchPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [lookupId, setLookupId] = useState('');
  const [lookupResult, setLookupResult] = useState(null);
  const [lookupError, setLookupError] = useState('');
  const [searchText, setSearchText] = useState('');
  const [patients, setPatients] = useState([]);
  const [loadingList, setLoadingList] = useState(true);
  const [qrPatient, setQrPatient] = useState(null);
  const [showScanner, setShowScanner] = useState(false);

  const loadPatients = async (q = '') => {
    setLoadingList(true);
    try {
      const res = await api.get(`/patients${q ? `?q=${encodeURIComponent(q)}` : ''}`);
      setPatients(res.patients || []);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    loadPatients();
  }, []);

  const handleExactLookup = async (idToFind) => {
    const pid = (idToFind ?? lookupId).trim().toUpperCase();
    if (!pid) return;
    setLookupError('');
    setLookupResult(null);
    try {
      const res = await api.get(`/patients/lookup/${encodeURIComponent(pid)}`);
      setLookupResult(res);
    } catch (err) {
      setLookupError(err.message || `Patient ID '${pid}' was not found.`);
    }
  };

  const handleRequestAccess = async (patientId) => {
    try {
      const res = await api.post('/consent/request', {
        patient_id: patientId,
        purpose: `Inter-hospital consultation at ${user.doctor_hospital_name}`,
      });
      showToast(res.message, 'success');
      handleExactLookup(patientId);
      loadPatients(searchText);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Unique Patient Identification &amp; QR</h1>
          <p className="page-subtitle">Lookup by Patient ID, scan QR code with camera, or generate patient QR cards.</p>
        </div>
        <button type="button" className="btn btn-accent" onClick={() => setShowScanner((s) => !s)}>
          {showScanner ? 'Hide QR Scanner' : 'Scan Patient QR'}
        </button>
      </div>

      {showScanner && (
        <div className="card">
          <h3>Camera QR Code Scanner</h3>
          <p className="page-subtitle" style={{ marginBottom: '0.75rem' }}>
            Hold the patient&apos;s QR code card in front of the camera to open their profile directly.
          </p>
          <QrScanner
            onScanSuccess={(scannedId) => {
              showToast(`Scanned Patient ID: ${scannedId}`, 'success');
              setShowScanner(false);
              navigate(`/history/${scannedId}`);
            }}
          />
        </div>
      )}

      <div className="grid-2">
        <div className="card">
          <h3>Search by Unique Patient ID</h3>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleExactLookup();
            }}
            style={{ display: 'flex', gap: '0.5rem', marginTop: '0.6rem' }}
          >
            <input
              value={lookupId}
              onChange={(e) => setLookupId(e.target.value)}
              placeholder="e.g., RHR-000001"
              required
            />
            <button type="submit" className="btn btn-primary">Find</button>
          </form>

          {lookupError && <div className="alert alert-danger" style={{ marginTop: '0.9rem' }}>{lookupError}</div>}

          {lookupResult && (
            <div style={{ marginTop: '1rem', borderTop: '1px solid #edf3f1', paddingTop: '0.9rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                <div>
                  <h4 style={{ margin: 0 }}>{lookupResult.patient.full_name} ({lookupResult.patient.patient_id})</h4>
                  <p className="page-subtitle">
                    {lookupResult.patient.age} yrs · {lookupResult.patient.gender} · Blood: <strong>{lookupResult.patient.blood_group}</strong>
                  </p>
                  <p className="page-subtitle">Home Hospital: {lookupResult.patient.registered_hospital || '—'}</p>
                </div>
                <span className={`badge badge-${lookupResult.access_allowed ? 'success' : 'warning'}`}>
                  Consent: {lookupResult.consent_status}
                </span>
              </div>

              <div className="btn-row" style={{ marginTop: '0.75rem' }}>
                <Link to={`/history/${lookupResult.patient.patient_id}`} className="btn btn-primary btn-sm">
                  Open Full Record
                </Link>
                {user.role === 'doctor' && (
                  <Link to={`/emergency?patient=${lookupResult.patient.patient_id}`} className="btn btn-danger btn-sm">
                    Emergency Access
                  </Link>
                )}
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => setQrPatient(lookupResult.patient)}
                >
                  Show QR
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="card" style={{ textAlign: 'center' }}>
          <h3>Patient QR Code Card</h3>
          {qrPatient ? (
            <div style={{ marginTop: '0.6rem' }}>
              <QrGenerator patientId={qrPatient.patient_id} patientName={qrPatient.full_name} />
              <div className="btn-row" style={{ justifyContent: 'center', marginTop: '0.75rem' }}>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => window.print()}>Print Card</button>
              </div>
            </div>
          ) : (
            <div className="state-box" style={{ marginTop: '0.6rem' }}>
              Click &quot;Show QR&quot; on any patient to generate their QR code card.
            </div>
          )}
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h2>Patient Directory</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              loadPatients(searchText);
            }}
            style={{ display: 'flex', gap: '0.5rem' }}
          >
            <input
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Filter name, ID, phone..."
              style={{ width: 220 }}
            />
            <button type="submit" className="btn btn-outline btn-sm">Search</button>
          </form>
        </div>

        {loadingList ? (
          <div className="state-box">Loading patients...</div>
        ) : patients.length === 0 ? (
          <div className="state-box">No patients matched your search.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Patient ID</th>
                  <th>Name</th>
                  <th>Age / Gender</th>
                  <th>Blood</th>
                  <th>Phone</th>
                  <th>Consent Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {patients.map((p) => (
                  <tr key={p.patient_id}>
                    <td><strong>{p.patient_id}</strong></td>
                    <td>{p.full_name}</td>
                    <td>{p.age} / {p.gender}</td>
                    <td><span className="badge badge-danger">{p.blood_group}</span></td>
                    <td>{p.phone}</td>
                    <td>
                      <span className={`badge badge-${p.has_consent ? 'success' : p.consent_status === 'pending' ? 'warning' : 'neutral'}`}>
                        {p.consent_status}
                      </span>
                    </td>
                    <td>
                      <div className="btn-row">
                        <Link to={`/history/${p.patient_id}`} className="btn btn-primary btn-sm">Open Record</Link>
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => setQrPatient(p)}>QR</button>
                      </div>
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


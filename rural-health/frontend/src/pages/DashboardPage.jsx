import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useConnectivity } from '../context/ConnectivityContext';
import { useToast } from '../context/ToastContext';
import { QrScanner } from '../components/QrComponents';
import PatientRecordView from '../components/PatientRecordView';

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

export default function DashboardPage() {
  const { user } = useAuth();
  const { pendingCount, isOnline } = useConnectivity();
  const { showToast } = useToast();

  // Admin state
  const [adminStats, setAdminStats] = useState(null);
  const [loading, setLoading] = useState(true);

  // Doctor unified patient lookup state
  const [patientInput, setPatientInput] = useState('');
  const [selectedPatientId, setSelectedPatientId] = useState('');
  const [showScanner, setShowScanner] = useState(false);
  const [recentPatients, setRecentPatients] = useState([]);

  // Patient notification state
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        if (user.role === 'admin') {
          const res = await api.get('/admin/stats');
          setAdminStats(res.counts);
        } else if (user.role === 'doctor') {
          const res = await api.get('/patients');
          setRecentPatients((res.patients || []).slice(0, 8));
        } else if (user.role === 'patient') {
          const res = await api.get('/patients/notifications');
          setNotifications(res.notifications || []);
          setUnreadCount(res.unread_count || 0);
        }
      } catch {
        // tolerate offline mode gracefully
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [user.role]);

  const handleDoctorLookup = (e) => {
    e.preventDefault();
    const pid = patientInput.trim().toUpperCase();
    if (!pid) return;
    setShowScanner(false);
    setSelectedPatientId(pid);
  };

  const markAllRead = async () => {
    try {
      await api.post('/patients/notifications/mark-read', {});
      setUnreadCount(0);
      setNotifications((prev) => prev.map((n) => ({ ...n, patient_notified_read: 1 })));
      showToast('Notifications marked as read.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Welcome, {user.doctor_name || user.patient_name || user.username}</h1>
          <p className="page-subtitle">
            {user.role === 'doctor' && (
              <>Doctor Portal · <strong>{user.doctor_hospital_name}</strong> · Verified Direct Access</>
            )}
            {user.role === 'admin' && <>Administrator Portal · System Overview &amp; Management</>}
            {user.role === 'patient' && (
              <>Patient Portal · ID: <strong>{user.patient_id}</strong></>
            )}
          </p>
        </div>
        {!isOnline && (
          <div className="alert alert-warning" style={{ margin: 0 }}>
            Offline Mode Active ({pendingCount} pending sync).
          </div>
        )}
      </div>

      {/* ================= ADMIN DASHBOARD ================= */}
      {user.role === 'admin' && (
        <>
          {loading ? (
            <div className="state-box">Loading health system overview...</div>
          ) : adminStats && (
            <div className="grid-4" style={{ marginBottom: '1.25rem' }}>
              <div className="stat-card"><div className="stat-value">{adminStats.total_patients}</div><div className="stat-label">Registered Patients</div></div>
              <div className="stat-card accent"><div className="stat-value">{adminStats.total_visits}</div><div className="stat-label">Total Visits</div></div>
              <div className="stat-card"><div className="stat-value">{adminStats.active_hospitals}</div><div className="stat-label">Active Hospitals</div></div>
              <div className="stat-card"><div className="stat-value">{adminStats.active_doctors}</div><div className="stat-label">Active Doctors</div></div>
              <div className="stat-card accent"><div className="stat-value">{adminStats.total_prescriptions}</div><div className="stat-label">Prescriptions</div></div>
              <div className="stat-card warning"><div className="stat-value">{adminStats.pending_ocr}</div><div className="stat-label">Pending OCR Reviews</div></div>
              <div className="stat-card danger"><div className="stat-value">{adminStats.emergency_accesses}</div><div className="stat-label">Emergency Accesses</div></div>
            </div>
          )}

          <div className="card">
            <h3>Quick Actions</h3>
            <div className="btn-row" style={{ marginTop: '0.75rem' }}>
              <Link to="/admin" className="btn btn-primary">Open Admin Panel</Link>
              <Link to="/register-patient" className="btn btn-accent">Register Patient</Link>
              <Link to="/patients" className="btn btn-outline">Search Patients</Link>
              <Link to="/sql-lab" className="btn btn-outline">SQL Query Lab</Link>
            </div>
          </div>
        </>
      )}

      {/* ================= UNIFIED DOCTOR DASHBOARD ================= */}
      {user.role === 'doctor' && (
        <>
          <div className="card">
            <div className="card-header">
              <div>
                <h2 style={{ margin: 0 }}>Open Patient Record</h2>
                <p className="page-subtitle">
                  Enter a Patient ID or scan their QR code to load complete medical history, prescriptions, and OCR prescription upload on this page.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-accent btn-sm"
                onClick={() => setShowScanner((s) => !s)}
              >
                {showScanner ? 'Hide QR Scanner' : 'Scan Patient QR'}
              </button>
            </div>

            <form onSubmit={handleDoctorLookup} className="lookup-strip">
              <input
                value={patientInput}
                onChange={(e) => setPatientInput(e.target.value)}
                placeholder="Enter Patient ID (e.g., RHR-000001)"
                required
              />
              <button type="submit" className="btn btn-primary">Open Record</button>
            </form>

            {recentPatients.length > 0 && (
              <div className="patient-chip-row">
                {recentPatients.map((p) => (
                  <button
                    key={p.patient_id}
                    type="button"
                    className={`patient-chip ${selectedPatientId === p.patient_id ? 'active' : ''}`}
                    onClick={() => {
                      setPatientInput(p.patient_id);
                      setSelectedPatientId(p.patient_id);
                      setShowScanner(false);
                    }}
                  >
                    {p.patient_id} · {p.full_name}
                  </button>
                ))}
              </div>
            )}

            {showScanner && (
              <div className="inline-section" style={{ marginTop: '0.95rem', marginBottom: 0 }}>
                <QrScanner
                  onScanSuccess={(scannedId) => {
                    setPatientInput(scannedId);
                    setSelectedPatientId(scannedId);
                    setShowScanner(false);
                    showToast(`Loaded patient ${scannedId}`, 'success');
                  }}
                />
              </div>
            )}
          </div>

          {selectedPatientId ? (
            <PatientRecordView patientId={selectedPatientId} showAccessLogs={false} />
          ) : (
            <div className="state-box">
              Select a patient above, enter a Patient ID, or scan a QR code to view their complete medical history and upload prescriptions right here.
            </div>
          )}
        </>
      )}

      {/* ================= UNIFIED PATIENT DASHBOARD ================= */}
      {user.role === 'patient' && (
        <>
          {unreadCount > 0 && (
            <div
              className="alert alert-info"
              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}
            >
              <span>
                <strong>You have {unreadCount} new notification(s)</strong> regarding doctor record views or new prescriptions.
              </span>
              <button type="button" className="btn btn-primary btn-sm" onClick={markAllRead}>
                Mark All Read
              </button>
            </div>
          )}

          {/* Notifications Panel */}
          <div className="card">
            <div className="card-header">
              <h2>Notifications ({notifications.length})</h2>
              {unreadCount > 0 && (
                <button type="button" className="btn btn-outline btn-sm" onClick={markAllRead}>
                  Mark Read
                </button>
              )}
            </div>
            {loading ? (
              <div className="state-box">Loading notifications...</div>
            ) : notifications.length === 0 ? (
              <div className="state-box">No doctor access or prescription notifications yet.</div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Date &amp; Time</th>
                      <th>Type</th>
                      <th>Doctor</th>
                      <th>Hospital</th>
                      <th>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {notifications.slice(0, 12).map((n) => (
                      <tr
                        key={n.log_id}
                        style={{
                          background: n.is_emergency
                            ? '#fff5f5'
                            : !n.patient_notified_read
                              ? '#f1fbf6'
                              : undefined,
                        }}
                      >
                        <td style={{ whiteSpace: 'nowrap' }}>{n.created_at}</td>
                        <td>
                          <span
                            className={`badge badge-${
                              n.is_emergency
                                ? 'danger'
                                : n.action_type === 'prescription_create'
                                  ? 'success'
                                  : 'info'
                            }`}
                          >
                            {ACTION_LABELS[n.action_type] || n.action_type}
                          </span>
                        </td>
                        <td><strong>{n.doctor_name || '—'}</strong></td>
                        <td>{n.hospital_name || '—'}</td>
                        <td>{n.reason || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Complete Medical History + Prescription History + Doctor Access Logs */}
          {user.patient_id && (
            <PatientRecordView patientId={user.patient_id} showAccessLogs={true} />
          )}
        </>
      )}
    </div>
  );
}

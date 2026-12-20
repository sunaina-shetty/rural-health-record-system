import React, { useEffect, useState } from 'react';
import { api } from '../api/client';
import { useToast } from '../context/ToastContext';
import BarChart from '../components/BarChart';

export default function AdminPanelPage() {
  const { showToast } = useToast();
  const [tab, setTab] = useState('stats');
  const [stats, setStats] = useState(null);
  const [hospitals, setHospitals] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [users, setUsers] = useState([]);
  const [logs, setLogs] = useState([]);
  const [emergencyLogs, setEmergencyLogs] = useState([]);
  const [loading, setLoading] = useState(true);

  const [hospForm, setHospForm] = useState({
    hospital_code: '', name: '', district: '', state: '', address: '', phone: '', hospital_type: 'PHC',
  });
  const [docForm, setDocForm] = useState({
    username: '', email: '', password: '', full_name: '', specialization: '', license_number: '', phone: '', hospital_id: '',
  });

  const loadAll = async () => {
    setLoading(true);
    try {
      const [sRes, hRes, dRes, uRes, lRes, eRes] = await Promise.all([
        api.get('/admin/stats'),
        api.get('/admin/hospitals'),
        api.get('/admin/doctors'),
        api.get('/admin/users'),
        api.get('/admin/logs'),
        api.get('/emergency/logs'),
      ]);
      setStats(sRes);
      setHospitals(hRes.hospitals || []);
      setDoctors(dRes.doctors || []);
      setUsers(uRes.users || []);
      setLogs(lRes.logs || []);
      setEmergencyLogs(eRes.emergency_logs || []);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const addHospital = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/admin/hospitals', hospForm);
      showToast(res.message, 'success');
      setHospForm({ hospital_code: '', name: '', district: '', state: '', address: '', phone: '', hospital_type: 'PHC' });
      loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const addDoctor = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/admin/doctors', docForm);
      showToast(res.message, 'success');
      setDocForm({ username: '', email: '', password: '', full_name: '', specialization: '', license_number: '', phone: '', hospital_id: '' });
      loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const reassignDoctor = async (doctorId, hospitalId) => {
    try {
      await api.put(`/admin/doctors/${doctorId}/assign`, { hospital_id: Number(hospitalId) });
      showToast('Doctor reassigned.', 'success');
      loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const toggleUser = async (userId) => {
    try {
      const res = await api.put(`/admin/users/${userId}/toggle-active`, {});
      showToast(res.message, 'success');
      loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Admin Control Panel</h1>
          <p className="page-subtitle">Manage hospitals, doctors, accounts, visit analytics, access logs, and emergency audits.</p>
        </div>
      </div>

      <div className="tabs">
        <button type="button" className={`tab-btn ${tab === 'stats' ? 'active' : ''}`} onClick={() => setTab('stats')}>Statistics &amp; Charts</button>
        <button type="button" className={`tab-btn ${tab === 'hospitals' ? 'active' : ''}`} onClick={() => setTab('hospitals')}>Hospitals ({hospitals.length})</button>
        <button type="button" className={`tab-btn ${tab === 'doctors' ? 'active' : ''}`} onClick={() => setTab('doctors')}>Doctors ({doctors.length})</button>
        <button type="button" className={`tab-btn ${tab === 'users' ? 'active' : ''}`} onClick={() => setTab('users')}>Users ({users.length})</button>
        <button type="button" className={`tab-btn ${tab === 'emergency' ? 'active' : ''}`} onClick={() => setTab('emergency')}>Emergency Audits ({emergencyLogs.length})</button>
        <button type="button" className={`tab-btn ${tab === 'logs' ? 'active' : ''}`} onClick={() => setTab('logs')}>Access Logs ({logs.length})</button>
      </div>

      {loading && !stats ? (
        <div className="state-box">Loading admin panel data...</div>
      ) : (
        <>
          {tab === 'stats' && stats && (
            <div className="grid-2">
              <div className="card">
                <h3>Visits by Hospital</h3>
                <BarChart items={stats.hospital_stats} labelKey="hospital_name" valueKey="total_visits" />
              </div>
              <div className="card">
                <h3>Monthly Visit Trend</h3>
                <BarChart items={stats.monthly_visits} labelKey="month" valueKey="visit_count" colorClass="accent" />
              </div>
              <div className="card">
                <h3>Top Diagnoses</h3>
                <BarChart items={stats.top_diagnoses} labelKey="diagnosis_name" valueKey="total" colorClass="warning" />
              </div>
              <div className="card">
                <h3>Patient Blood Group Distribution</h3>
                <BarChart items={stats.blood_groups} labelKey="blood_group" valueKey="total" />
              </div>
            </div>
          )}

          {tab === 'hospitals' && (
            <>
              <div className="card">
                <h3>Register New Hospital</h3>
                <form onSubmit={addHospital} className="form-grid" style={{ marginTop: '0.6rem' }}>
                  <input placeholder="Code (e.g., HOSP-005)" value={hospForm.hospital_code} onChange={(e) => setHospForm({ ...hospForm, hospital_code: e.target.value })} required />
                  <input placeholder="Hospital Name" value={hospForm.name} onChange={(e) => setHospForm({ ...hospForm, name: e.target.value })} required />
                  <select value={hospForm.hospital_type} onChange={(e) => setHospForm({ ...hospForm, hospital_type: e.target.value })}>
                    <option>PHC</option>
                    <option>CHC</option>
                    <option>District Hospital</option>
                    <option>Sub-Center</option>
                  </select>
                  <input placeholder="District" value={hospForm.district} onChange={(e) => setHospForm({ ...hospForm, district: e.target.value })} required />
                  <input placeholder="State" value={hospForm.state} onChange={(e) => setHospForm({ ...hospForm, state: e.target.value })} required />
                  <input placeholder="Phone" value={hospForm.phone} onChange={(e) => setHospForm({ ...hospForm, phone: e.target.value })} required />
                  <input placeholder="Address" value={hospForm.address} onChange={(e) => setHospForm({ ...hospForm, address: e.target.value })} required />
                  <button type="submit" className="btn btn-primary">Add Hospital</button>
                </form>
              </div>
              <div className="card">
                <h3>Registered Hospitals</h3>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr><th>Code</th><th>Name</th><th>Type</th><th>District</th><th>Doctors</th><th>Visits</th><th>Status</th></tr>
                    </thead>
                    <tbody>
                      {hospitals.map((h) => (
                        <tr key={h.hospital_id}>
                          <td><strong>{h.hospital_code}</strong></td>
                          <td>{h.name}</td>
                          <td>{h.hospital_type}</td>
                          <td>{h.district}, {h.state}</td>
                          <td>{h.doctor_count}</td>
                          <td>{h.visit_count}</td>
                          <td><span className={`badge badge-${h.is_active ? 'success' : 'danger'}`}>{h.is_active ? 'Active' : 'Inactive'}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {tab === 'doctors' && (
            <>
              <div className="card">
                <h3>Register &amp; Assign Doctor</h3>
                <form onSubmit={addDoctor} className="form-grid" style={{ marginTop: '0.6rem' }}>
                  <input placeholder="Full Name (e.g., Dr. Kavita Rao)" value={docForm.full_name} onChange={(e) => setDocForm({ ...docForm, full_name: e.target.value })} required />
                  <input placeholder="Specialization" value={docForm.specialization} onChange={(e) => setDocForm({ ...docForm, specialization: e.target.value })} required />
                  <input placeholder="Medical License Number" autoComplete="off" value={docForm.license_number} onChange={(e) => setDocForm({ ...docForm, license_number: e.target.value })} required />
                  <input placeholder="Phone" value={docForm.phone} onChange={(e) => setDocForm({ ...docForm, phone: e.target.value })} required />
                  <select value={docForm.hospital_id} onChange={(e) => setDocForm({ ...docForm, hospital_id: e.target.value })} required>
                    <option value="">-- Assign Hospital --</option>
                    {hospitals.map((h) => <option key={h.hospital_id} value={h.hospital_id}>{h.name}</option>)}
                  </select>
                  <input placeholder="Login Username" value={docForm.username} onChange={(e) => setDocForm({ ...docForm, username: e.target.value })} required />
                  <input type="email" placeholder="Email" value={docForm.email} onChange={(e) => setDocForm({ ...docForm, email: e.target.value })} required />
                  <input type="password" minLength={6} placeholder="Password (min 6)" value={docForm.password} onChange={(e) => setDocForm({ ...docForm, password: e.target.value })} required />
                  <button type="submit" className="btn btn-primary">Register Doctor</button>
                </form>
              </div>
              <div className="card">
                <h3>Doctors Directory (Reassign Hospital)</h3>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr><th>Name</th><th>Username</th><th>Specialization</th><th>License</th><th>Assigned Hospital</th></tr>
                    </thead>
                    <tbody>
                      {doctors.map((d) => (
                        <tr key={d.doctor_id}>
                          <td><strong>{d.full_name}</strong></td>
                          <td>{d.username}</td>
                          <td>{d.specialization}</td>
                          <td>{d.license_number}</td>
                          <td>
                            <select
                              value={d.hospital_id}
                              onChange={(e) => reassignDoctor(d.doctor_id, e.target.value)}
                              style={{ minWidth: 190 }}
                            >
                              {hospitals.map((h) => <option key={h.hospital_id} value={h.hospital_id}>{h.name}</option>)}
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {tab === 'users' && (
            <div className="card">
              <h3>User Accounts Management</h3>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr><th>ID</th><th>Username</th><th>Email</th><th>Role</th><th>Last Login</th><th>Status</th><th>Action</th></tr>
                  </thead>
                  <tbody>
                    {users.map((u) => (
                      <tr key={u.user_id}>
                        <td>{u.user_id}</td>
                        <td><strong>{u.username}</strong></td>
                        <td>{u.email}</td>
                        <td><span className="badge badge-info">{u.role}</span></td>
                        <td>{u.last_login || 'Never'}</td>
                        <td><span className={`badge badge-${u.is_active ? 'success' : 'danger'}`}>{u.is_active ? 'Active' : 'Disabled'}</span></td>
                        <td>
                          {u.role !== 'admin' && (
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => toggleUser(u.user_id)}>
                              {u.is_active ? 'Deactivate' : 'Activate'}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'emergency' && (
            <div className="card">
              <h3>Emergency Break-Glass Audit Trail</h3>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr><th>Time</th><th>Patient</th><th>Doctor</th><th>Hospital</th><th>Reason</th><th>Notified</th></tr>
                  </thead>
                  <tbody>
                    {emergencyLogs.map((l) => (
                      <tr key={l.log_id} style={{ background: '#fff5f5' }}>
                        <td>{l.created_at}</td>
                        <td><strong>{l.patient_id}</strong> ({l.patient_name})</td>
                        <td>{l.doctor_name || '—'}</td>
                        <td>{l.hospital_name || '—'}</td>
                        <td>{l.reason}</td>
                        <td><span className="badge badge-success">{l.is_patient_notified ? 'Yes' : 'No'}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'logs' && (
            <div className="card">
              <h3>System Activity &amp; Access Logs</h3>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr><th>Time</th><th>Action</th><th>User</th><th>Patient</th><th>Hospital</th><th>Status</th><th>Reason</th></tr>
                  </thead>
                  <tbody>
                    {logs.map((l) => (
                      <tr key={l.log_id}>
                        <td>{l.created_at}</td>
                        <td>
                          {l.is_emergency ? <span className="badge badge-danger">{l.action_type}</span> : l.action_type}
                        </td>
                        <td>{l.username || '—'}</td>
                        <td>{l.patient_id || '—'}</td>
                        <td>{l.hospital_name || '—'}</td>
                        <td><span className={`badge badge-${l.status === 'success' ? 'success' : 'danger'}`}>{l.status}</span></td>
                        <td>{l.reason || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}


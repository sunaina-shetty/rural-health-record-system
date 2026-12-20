import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { useToast } from '../context/ToastContext';
import { QrGenerator } from '../components/QrComponents';

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

export default function SelfRegisterPage() {
  const [hospitals, setHospitals] = useState([]);
  const [form, setForm] = useState({
    username: '',
    email: '',
    password: '',
    full_name: '',
    dob: '',
    age: '',
    gender: 'Male',
    phone: '',
    address: '',
    emergency_contact: '',
    blood_group: 'O+',
    registered_hospital_id: '',
  });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [registered, setRegistered] = useState(null);
  const { showToast } = useToast();

  useEffect(() => {
    api.get('/auth/hospitals')
      .then((res) => setHospitals(res.hospitals || []))
      .catch(() => {});
  }, []);

  const handleDobChange = (dobVal) => {
    let ageStr = '';
    if (dobVal) {
      const dob = new Date(dobVal);
      const today = new Date();
      let age = today.getFullYear() - dob.getFullYear();
      const m = today.getMonth() - dob.getMonth();
      if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) age -= 1;
      ageStr = age >= 0 ? String(age) : '';
    }
    setForm((prev) => ({ ...prev, dob: dobVal, age: ageStr }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await api.post('/auth/register-patient', form);
      setRegistered({ patient_id: res.patient_id, full_name: form.full_name, username: res.username });
      showToast(`Registered! Patient ID: ${res.patient_id}`, 'success');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-wrapper">
      <div className="auth-card wide">
        <h1>Patient Self-Registration</h1>
        <p className="page-subtitle" style={{ marginBottom: '1rem' }}>
          Register once to receive a permanent unique Rural Health Patient ID and QR code.
        </p>

        {registered ? (
          <div style={{ textAlign: 'center' }}>
            <div className="alert alert-success">
              Account created successfully! Save your Patient ID for all hospital visits.
            </div>
            <QrGenerator patientId={registered.patient_id} patientName={registered.full_name} />
            <p style={{ marginTop: '0.75rem' }}>Username: <strong>{registered.username}</strong></p>
            <Link to="/login" className="btn btn-primary">Proceed to Login</Link>
          </div>
        ) : (
          <>
            {error && <div className="alert alert-danger">{error}</div>}
            <form onSubmit={handleSubmit}>
              <div className="form-grid">
                <div className="form-group">
                  <label>Full Name *</label>
                  <input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} required />
                </div>
                <div className="form-group">
                  <label>Date of Birth *</label>
                  <input type="date" value={form.dob} onChange={(e) => handleDobChange(e.target.value)} required />
                </div>
                <div className="form-group">
                  <label>Age (auto-calculated)</label>
                  <input value={form.age} readOnly placeholder="Calculated from DOB" />
                </div>
                <div className="form-group">
                  <label>Gender *</label>
                  <select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
                    <option>Male</option>
                    <option>Female</option>
                    <option>Other</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Phone *</label>
                  <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="10-digit mobile" required />
                </div>
                <div className="form-group">
                  <label>Blood Group *</label>
                  <select value={form.blood_group} onChange={(e) => setForm({ ...form, blood_group: e.target.value })}>
                    {BLOOD_GROUPS.map((bg) => <option key={bg}>{bg}</option>)}
                  </select>
                </div>
                <div className="form-group full">
                  <label>Address *</label>
                  <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="Village, Ward, District" required />
                </div>
                <div className="form-group">
                  <label>Emergency Contact *</label>
                  <input value={form.emergency_contact} onChange={(e) => setForm({ ...form, emergency_contact: e.target.value })} placeholder="Name & phone" required />
                </div>
                <div className="form-group">
                  <label>Home Hospital (Optional)</label>
                  <select value={form.registered_hospital_id} onChange={(e) => setForm({ ...form, registered_hospital_id: e.target.value })}>
                    <option value="">-- Select Hospital --</option>
                    {hospitals.map((h) => (
                      <option key={h.hospital_id} value={h.hospital_id}>{h.name} ({h.hospital_type})</option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label>Username *</label>
                  <input value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} required />
                </div>
                <div className="form-group">
                  <label>Email *</label>
                  <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
                </div>
                <div className="form-group">
                  <label>Password (min 6 chars) *</label>
                  <input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} minLength={6} required />
                </div>
              </div>
              <div className="btn-row" style={{ marginTop: '0.75rem' }}>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  {submitting ? 'Registering...' : 'Register Patient'}
                </button>
                <Link to="/login" className="btn btn-outline">Back to Login</Link>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}


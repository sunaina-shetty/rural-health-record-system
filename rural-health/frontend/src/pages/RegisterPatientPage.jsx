import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { QrGenerator } from '../components/QrComponents';

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

export default function RegisterPatientPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [hospitals, setHospitals] = useState([]);
  const [form, setForm] = useState({
    full_name: '',
    dob: '',
    age: '',
    gender: 'Male',
    phone: '',
    address: '',
    emergency_contact: '',
    blood_group: 'O+',
    registered_hospital_id: user.doctor_hospital_id || '',
    initial_allergy: '',
    create_login: false,
    username: '',
    email: '',
    password: '',
  });
  const [error, setError] = useState('');
  const [dupInfo, setDupInfo] = useState(null);
  const [created, setCreated] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    api.get('/auth/hospitals')
      .then((res) => setHospitals(res.hospitals || []))
      .catch(() => {});
  }, []);

  const handleDob = (dobVal) => {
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
    setDupInfo(null);
    setSubmitting(true);
    try {
      const res = await api.post('/patients/register', form);
      setCreated(res.patient);
      showToast(`Registered patient ${res.patient.patient_id}`, 'success');
    } catch (err) {
      setError(err.message);
      if (err.data?.existing_patient) {
        setDupInfo(err.data.existing_patient);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const resetForm = () => {
    setCreated(null);
    setError('');
    setDupInfo(null);
    setForm({
      full_name: '',
      dob: '',
      age: '',
      gender: 'Male',
      phone: '',
      address: '',
      emergency_contact: '',
      blood_group: 'O+',
      registered_hospital_id: user.doctor_hospital_id || '',
      initial_allergy: '',
      create_login: false,
      username: '',
      email: '',
      password: '',
    });
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Register New Patient</h1>
          <p className="page-subtitle">Automatic duplicate check (Name + DOB + Phone) and unique Patient ID generation.</p>
        </div>
      </div>

      {created ? (
        <div className="card" style={{ textAlign: 'center' }}>
          <div className="alert alert-success">
            <strong>Patient Registered!</strong> Unique Patient ID generated: <strong>{created.patient_id}</strong>
          </div>
          <QrGenerator patientId={created.patient_id} patientName={created.full_name} />
          <div className="btn-row" style={{ justifyContent: 'center', marginTop: '1rem' }}>
            <Link to={`/history/${created.patient_id}`} className="btn btn-primary">Open Medical History</Link>
            <button type="button" className="btn btn-outline" onClick={() => window.print()}>Print QR Card</button>
            <button type="button" className="btn btn-accent" onClick={resetForm}>Register Another Patient</button>
          </div>
        </div>
      ) : (
        <div className="card">
          {error && <div className="alert alert-danger">{error}</div>}
          {dupInfo && (
            <div className="alert alert-warning">
              Existing record matched: <strong>{dupInfo.patient_id}</strong> — {dupInfo.full_name} ({dupInfo.phone}).{' '}
              <Link to={`/history/${dupInfo.patient_id}`}><strong>Open Existing Profile</strong></Link>
            </div>
          )}

          <form onSubmit={handleSubmit}>
            <div className="form-grid">
              <div className="form-group">
                <label>Full Name *</label>
                <input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} required />
              </div>
              <div className="form-group">
                <label>Date of Birth *</label>
                <input type="date" value={form.dob} onChange={(e) => handleDob(e.target.value)} required />
              </div>
              <div className="form-group">
                <label>Age</label>
                <input value={form.age} readOnly placeholder="Auto from DOB" />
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
                <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required />
              </div>
              <div className="form-group">
                <label>Blood Group *</label>
                <select value={form.blood_group} onChange={(e) => setForm({ ...form, blood_group: e.target.value })}>
                  {BLOOD_GROUPS.map((bg) => <option key={bg}>{bg}</option>)}
                </select>
              </div>
              <div className="form-group full">
                <label>Address *</label>
                <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} required />
              </div>
              <div className="form-group">
                <label>Emergency Contact *</label>
                <input value={form.emergency_contact} onChange={(e) => setForm({ ...form, emergency_contact: e.target.value })} placeholder="Name (Relation) - Phone" required />
              </div>
              <div className="form-group">
                <label>Registering Hospital *</label>
                <select value={form.registered_hospital_id} onChange={(e) => setForm({ ...form, registered_hospital_id: e.target.value })} required>
                  <option value="">-- Select Hospital --</option>
                  {hospitals.map((h) => (
                    <option key={h.hospital_id} value={h.hospital_id}>{h.name}</option>
                  ))}
                </select>
              </div>
              <div className="form-group full">
                <label>Known Allergy (Optional)</label>
                <input value={form.initial_allergy} onChange={(e) => setForm({ ...form, initial_allergy: e.target.value })} placeholder="e.g., Penicillin, Sulfa, Aspirin" />
              </div>
            </div>

            <div className="form-group" style={{ marginTop: '0.5rem' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  style={{ width: 'auto' }}
                  checked={form.create_login}
                  onChange={(e) => setForm({ ...form, create_login: e.target.checked })}
                />
                Create patient portal login account (optional)
              </label>
            </div>

            {form.create_login && (
              <div className="form-grid" style={{ background: '#edf3f1', padding: '1rem', borderRadius: 8, marginBottom: '1rem' }}>
                <div className="form-group">
                  <label>Username *</label>
                  <input value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} required />
                </div>
                <div className="form-group">
                  <label>Email *</label>
                  <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
                </div>
                <div className="form-group">
                  <label>Password *</label>
                  <input type="password" minLength={6} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
                </div>
              </div>
            )}

            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Checking Duplicates & Saving...' : 'Register Patient & Generate ID'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}


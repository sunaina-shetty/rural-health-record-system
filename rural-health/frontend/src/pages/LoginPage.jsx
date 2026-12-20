import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const PORTALS = [
  { key: 'patient', label: 'Patient', placeholder: 'Enter patient username or email', hint: 'Access your health history, QR card, prescriptions, and hospital consents.' },
  { key: 'doctor', label: 'Doctor', placeholder: 'Enter doctor username or email', hint: 'Access authorized patient records, add visits, prescriptions, and OCR scans.' },
  { key: 'admin', label: 'Admin', placeholder: 'Enter administrator username or email', hint: 'Manage hospitals, doctor accounts, access audits, and system analytics.' },
];

export default function LoginPage() {
  const [portal, setPortal] = useState('patient');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const { login } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const activePortal = PORTALS.find((p) => p.key === portal) || PORTALS[0];

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!username.trim() || !password) {
      setError('Please enter both username and password.');
      return;
    }
    setSubmitting(true);
    try {
      const user = await login(username.trim(), password);
      showToast(`Welcome back, ${user.doctor_name || user.patient_name || user.username}!`, 'success');
      navigate('/');
    } catch (err) {
      setError(err.message || 'Login failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-wrapper">
      <div className="auth-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem', marginBottom: '1rem' }}>
          <span className="brand-mark" style={{ width: 42, height: 42, fontSize: '1.4rem' }}>+</span>
          <div>
            <h1 style={{ fontSize: '1.35rem', margin: 0 }}>RuralHealth EHR</h1>
            <p className="page-subtitle">Unified Rural Health Record Management System</p>
          </div>
        </div>

        <h2 style={{ marginTop: '0.75rem' }}>Sign In</h2>

        <div
          role="tablist"
          aria-label="Portal Type"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: '0.4rem',
            margin: '0.85rem 0 0.75rem',
            background: '#edf3f1',
            padding: '0.28rem',
            borderRadius: 8,
          }}
        >
          {PORTALS.map((p) => (
            <button
              key={p.key}
              type="button"
              role="tab"
              aria-selected={portal === p.key}
              onClick={() => setPortal(p.key)}
              style={{
                padding: '0.5rem 0.4rem',
                border: 'none',
                borderRadius: 6,
                cursor: 'pointer',
                fontWeight: 700,
                fontSize: '0.9rem',
                background: portal === p.key ? '#0f6b5b' : 'transparent',
                color: portal === p.key ? '#fff' : '#162a26',
              }}
            >
              {p.label}
            </button>
          ))}
        </div>

        <p className="page-subtitle" style={{ marginBottom: '1rem' }}>
          {activePortal.hint}
        </p>

        {error && <div className="alert alert-danger">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label htmlFor="login-username">Username or Email</label>
            <input
              id="login-username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder={activePortal.placeholder}
              autoComplete="username"
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="login-password">Password</label>
            <input
              id="login-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              autoComplete="current-password"
              required
            />
          </div>

          <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={submitting}>
            {submitting ? 'Signing in...' : `Sign In as ${activePortal.label}`}
          </button>
        </form>

        <div style={{ marginTop: '1.15rem', textAlign: 'center', fontSize: '0.92rem', color: '#506660' }}>
          {portal === 'patient' ? (
            <>New patient? <Link to="/register"><strong>Create Patient Account</strong></Link></>
          ) : portal === 'doctor' ? (
            <>Doctor accounts are created and assigned to hospitals by the Administrator.</>
          ) : (
            <>Authorized system administrators only.</>
          )}
        </div>
      </div>
    </div>
  );
}


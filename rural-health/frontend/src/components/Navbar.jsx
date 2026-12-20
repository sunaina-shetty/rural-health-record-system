import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useConnectivity } from '../context/ConnectivityContext';
import { useToast } from '../context/ToastContext';

export default function Navbar() {
  const { user, logout } = useAuth();
  const { isOnline, pendingCount } = useConnectivity();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    showToast('Logged out successfully.', 'info');
    navigate('/login');
  };

  if (!user) return null;

  return (
    <header className="navbar">
      <div className="navbar-inner">
        <NavLink to="/" className="brand">
          <span className="brand-mark">+</span>
          <span>RuralHealth EHR</span>
        </NavLink>

        <nav className="nav-links" aria-label="Main Navigation">
          <NavLink to="/" end className="nav-link">Dashboard</NavLink>

          {user.role === 'doctor' && (
            <>
              <NavLink to="/register-patient" className="nav-link">Register Patient</NavLink>
              <NavLink to="/offline-sync" className="nav-link">
                Sync{pendingCount > 0 ? ` (${pendingCount})` : ''}
              </NavLink>
              <NavLink to="/emergency" className="nav-link">Emergency</NavLink>
              <NavLink to="/sql-lab" className="nav-link">SQL Lab</NavLink>
            </>
          )}

          {user.role === 'admin' && (
            <>
              <NavLink to="/admin" className="nav-link">Admin Panel</NavLink>
              <NavLink to="/register-patient" className="nav-link">Register Patient</NavLink>
              <NavLink to="/sql-lab" className="nav-link">SQL Lab</NavLink>
            </>
          )}

          {user.role === 'patient' && (
            <NavLink to="/consent" className="nav-link">Consent</NavLink>
          )}
        </nav>

        <div className="nav-meta">
          <span className={`conn-pill ${isOnline ? 'online' : 'offline'}`}>
            {isOnline ? '● Online' : '● Offline'}
          </span>
          <span style={{ color: '#dff3ee', fontWeight: 600 }}>
            {user.doctor_name || user.patient_name || user.username}
          </span>
          <button type="button" onClick={handleLogout} className="btn btn-light btn-sm">
            Logout
          </button>
        </div>
      </div>
    </header>
  );
}

import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function ProtectedRoute({ allowedRoles, children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="main-content">
        <div className="state-box">Checking session...</div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return (
      <div className="main-content">
        <div className="alert alert-danger">
          <strong>Access Denied:</strong> Your role ({user.role}) does not have permission to view this page.
        </div>
      </div>
    );
  }

  return children;
}


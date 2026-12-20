import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { ConnectivityProvider } from './context/ConnectivityContext';
import Navbar from './components/Navbar';
import ProtectedRoute from './components/ProtectedRoute';

import LoginPage from './pages/LoginPage';
import SelfRegisterPage from './pages/SelfRegisterPage';
import DashboardPage from './pages/DashboardPage';
import RegisterPatientPage from './pages/RegisterPatientPage';
import PatientSearchPage from './pages/PatientSearchPage';
import PatientHistoryPage from './pages/PatientHistoryPage';
import PatientCardPage from './pages/PatientCardPage';
import VisitsPage from './pages/VisitsPage';
import PrescriptionsPage from './pages/PrescriptionsPage';
import ConsentPortalPage from './pages/ConsentPortalPage';
import EmergencyAccessPage from './pages/EmergencyAccessPage';
import OfflineSyncPage from './pages/OfflineSyncPage';
import AdminPanelPage from './pages/AdminPanelPage';
import SqlQueryLabPage from './pages/SqlQueryLabPage';

function AppLayout({ children }) {
  return (
    <div className="app-shell">
      <Navbar />
      <main className="main-content">{children}</main>
      <footer className="footer">
        Unified Rural Health Record Management System · Secure Electronic Health Portal
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <ConnectivityProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<SelfRegisterPage />} />

              <Route
                path="/"
                element={
                  <ProtectedRoute>
                    <AppLayout><DashboardPage /></AppLayout>
                  </ProtectedRoute>
                }
              />

              <Route
                path="/patients"
                element={
                  <ProtectedRoute allowedRoles={['doctor', 'admin']}>
                    <AppLayout><PatientSearchPage /></AppLayout>
                  </ProtectedRoute>
                }
              />

              <Route
                path="/register-patient"
                element={
                  <ProtectedRoute allowedRoles={['doctor', 'admin']}>
                    <AppLayout><RegisterPatientPage /></AppLayout>
                  </ProtectedRoute>
                }
              />

              <Route
                path="/history/:patientId"
                element={
                  <ProtectedRoute allowedRoles={['doctor', 'admin', 'patient']}>
                    <AppLayout><PatientHistoryPage /></AppLayout>
                  </ProtectedRoute>
                }
              />

              <Route
                path="/my-card"
                element={
                  <ProtectedRoute allowedRoles={['patient']}>
                    <AppLayout><PatientCardPage /></AppLayout>
                  </ProtectedRoute>
                }
              />

              <Route
                path="/visits"
                element={
                  <ProtectedRoute allowedRoles={['doctor', 'admin']}>
                    <AppLayout><VisitsPage /></AppLayout>
                  </ProtectedRoute>
                }
              />

              <Route
                path="/prescriptions"
                element={
                  <ProtectedRoute allowedRoles={['doctor', 'admin', 'patient']}>
                    <AppLayout><PrescriptionsPage /></AppLayout>
                  </ProtectedRoute>
                }
              />

              <Route path="/ocr" element={<Navigate to="/" replace />} />

              <Route
                path="/consent"
                element={
                  <ProtectedRoute allowedRoles={['patient']}>
                    <AppLayout><ConsentPortalPage /></AppLayout>
                  </ProtectedRoute>
                }
              />

              <Route
                path="/emergency"
                element={
                  <ProtectedRoute allowedRoles={['doctor']}>
                    <AppLayout><EmergencyAccessPage /></AppLayout>
                  </ProtectedRoute>
                }
              />

              <Route
                path="/offline-sync"
                element={
                  <ProtectedRoute allowedRoles={['doctor', 'admin']}>
                    <AppLayout><OfflineSyncPage /></AppLayout>
                  </ProtectedRoute>
                }
              />

              <Route
                path="/admin"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <AppLayout><AdminPanelPage /></AppLayout>
                  </ProtectedRoute>
                }
              />

              <Route
                path="/sql-lab"
                element={
                  <ProtectedRoute allowedRoles={['doctor', 'admin']}>
                    <AppLayout><SqlQueryLabPage /></AppLayout>
                  </ProtectedRoute>
                }
              />

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </ConnectivityProvider>
      </AuthProvider>
    </ToastProvider>
  );
}


import React, { useEffect, useState } from 'react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useConnectivity } from '../context/ConnectivityContext';
import { useToast } from '../context/ToastContext';
import { addOfflineVisit, getOfflineQueue, removeSyncedFromQueue } from '../offline/syncQueue';

export default function OfflineSyncPage() {
  const { user } = useAuth();
  const { isOnline, syncing, checkNow, syncPendingNow, refreshPendingCount } = useConnectivity();
  const { showToast } = useToast();
  const [queue, setQueue] = useState(getOfflineQueue());
  const [syncedHistory, setSyncedHistory] = useState([]);

  const refreshAll = async () => {
    setQueue(getOfflineQueue());
    refreshPendingCount();
    try {
      const res = await api.get('/sync/history');
      setSyncedHistory(res.synced_visits || []);
    } catch {
      // offline
    }
  };

  useEffect(() => {
    refreshAll();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSync = async () => {
    await syncPendingNow(false);
    refreshAll();
  };

  const handleClearSynced = () => {
    setQueue(removeSyncedFromQueue());
    refreshPendingCount();
    showToast('Cleared synchronized items from local queue.', 'info');
  };

  const handleQueueSample = () => {
    addOfflineVisit({
      patient_id: 'RHR-000001',
      doctor_id: user.doctor_id || 1,
      hospital_id: user.doctor_hospital_id || 1,
      visit_date: new Date().toISOString().slice(0, 16),
      symptoms: 'Offline rural camp follow-up check (mild fever)',
      diagnosis_name: 'Viral Fever (Camp Observation)',
      severity: 'mild',
      treatment: 'Oral hydration and Paracetamol 500mg',
      notes: 'Queued locally for offline-sync verification',
    });
    refreshAll();
    showToast('Queued a local offline visit (Pending Synchronization).', 'warning');
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Offline Mode &amp; Sync Manager</h1>
          <p className="page-subtitle">
            Detects internet connectivity automatically and stores offline visits safely on this device until synced.
          </p>
        </div>
        <div className="btn-row">
          <button type="button" className="btn btn-outline btn-sm" onClick={() => checkNow().then((ok) => showToast(ok ? 'Server reachable (Online).' : 'Server unreachable (Offline).', ok ? 'success' : 'warning'))}>
            Ping Server
          </button>
          <button type="button" className="btn btn-accent btn-sm" onClick={handleQueueSample}>
            + Queue Offline Visit
          </button>
          <button type="button" className="btn btn-primary btn-sm" disabled={syncing || !isOnline} onClick={handleSync}>
            {syncing ? 'Syncing...' : 'Sync / Retry Now'}
          </button>
        </div>
      </div>

      <div className={`alert ${isOnline ? 'alert-success' : 'alert-warning'}`}>
        <strong>Connectivity Status:</strong> {isOnline ? 'ONLINE — Connected to server' : 'OFFLINE — Saving locally only (not visible to other hospitals until synced)'}
      </div>

      <div className="card">
        <div className="card-header">
          <h2>Local Device Queue ({queue.length})</h2>
          {queue.some((i) => i.status === 'Synchronized') && (
            <button type="button" className="btn btn-outline btn-sm" onClick={handleClearSynced}>Clear Synchronized</button>
          )}
        </div>
        {queue.length === 0 ? (
          <div className="state-box">No offline visits queued on this device.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Transaction ID</th><th>Patient</th><th>Diagnosis</th><th>Date</th><th>Status</th><th>Details</th></tr>
              </thead>
              <tbody>
                {queue.map((item) => (
                  <tr key={item.transaction_id}>
                    <td style={{ fontFamily: 'monospace', fontSize: '0.8rem' }}>{item.transaction_id}</td>
                    <td><strong>{item.patient_id}</strong></td>
                    <td>{item.diagnosis_name}</td>
                    <td>{item.visit_date}</td>
                    <td>
                      <span className={`badge badge-${item.status === 'Synchronized' ? 'success' : item.status === 'Failed' ? 'danger' : 'warning'}`}>
                        {item.status}
                      </span>
                    </td>
                    <td>{item.sync_message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card">
        <h2>Recently Synchronized Visits ({syncedHistory.length})</h2>
        {syncedHistory.length === 0 ? (
          <div className="state-box">No offline-synced visits found in MySQL.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Visit ID</th><th>Transaction ID</th><th>Patient</th><th>Hospital</th><th>Diagnosis</th><th>Status</th></tr>
              </thead>
              <tbody>
                {syncedHistory.map((v) => (
                  <tr key={v.visit_id}>
                    <td>#{v.visit_id}</td>
                    <td style={{ fontFamily: 'monospace', fontSize: '0.8rem' }}>{v.transaction_id}</td>
                    <td>{v.patient_id} ({v.patient_name})</td>
                    <td>{v.hospital_name}</td>
                    <td>{v.diagnosis_name}</td>
                    <td><span className="badge badge-success">{v.sync_status}</span></td>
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


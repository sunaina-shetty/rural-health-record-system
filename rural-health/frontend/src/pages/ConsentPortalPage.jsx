import React, { useEffect, useState } from 'react';
import { api } from '../api/client';
import { useToast } from '../context/ToastContext';

export default function ConsentPortalPage() {
  const { showToast } = useToast();
  const [consents, setConsents] = useState([]);
  const [history, setHistory] = useState([]);
  const [expiryDays, setExpiryDays] = useState(90);
  const [loading, setLoading] = useState(true);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await api.get('/consent/my-consents');
      setConsents(res.consents || []);
      setHistory(res.access_history || []);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const respond = async (consentId, action) => {
    try {
      const res = await api.post(`/consent/${consentId}/respond`, { action, expiry_days: expiryDays });
      showToast(res.message, 'success');
      loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const pending = consents.filter((c) => c.effective_status === 'pending');
  const active = consents.filter((c) => c.effective_status === 'approved');
  const past = consents.filter((c) => ['rejected', 'revoked', 'expired'].includes(c.effective_status));

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Patient Consent &amp; Data Sharing Portal</h1>
          <p className="page-subtitle">Control which hospitals can view your medical records and enforce expiry dates.</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <label htmlFor="exp-days" style={{ margin: 0, whiteSpace: 'nowrap' }}>Default Approval Duration:</label>
          <select id="exp-days" value={expiryDays} onChange={(e) => setExpiryDays(Number(e.target.value))} style={{ width: 130 }}>
            <option value={30}>30 Days</option>
            <option value={90}>90 Days</option>
            <option value={180}>180 Days</option>
            <option value={365}>365 Days</option>
          </select>
        </div>
      </div>

      {loading ? (
        <div className="state-box">Loading consent records...</div>
      ) : (
        <>
          <div className="card">
            <h2>Pending Access Requests ({pending.length})</h2>
            {pending.length === 0 ? (
              <div className="state-box">No pending hospital access requests.</div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr><th>Hospital</th><th>Requested By</th><th>Purpose</th><th>Requested On</th><th>Action</th></tr>
                  </thead>
                  <tbody>
                    {pending.map((c) => (
                      <tr key={c.consent_id}>
                        <td><strong>{c.hospital_name}</strong><br /><span className="field-hint">{c.hospital_type} · {c.district}</span></td>
                        <td>{c.requested_by_doctor || '—'}</td>
                        <td>{c.purpose || 'Medical review'}</td>
                        <td>{c.requested_date}</td>
                        <td>
                          <div className="btn-row">
                            <button type="button" className="btn btn-primary btn-sm" onClick={() => respond(c.consent_id, 'approve')}>Approve ({expiryDays}d)</button>
                            <button type="button" className="btn btn-danger btn-sm" onClick={() => respond(c.consent_id, 'reject')}>Reject</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="card">
            <h2>Authorized Hospitals ({active.length})</h2>
            {active.length === 0 ? (
              <div className="state-box">No hospitals currently have active consent.</div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr><th>Hospital</th><th>Granted Date</th><th>Expiry Date</th><th>Purpose</th><th>Action</th></tr>
                  </thead>
                  <tbody>
                    {active.map((c) => (
                      <tr key={c.consent_id}>
                        <td><strong>{c.hospital_name}</strong></td>
                        <td>{c.granted_date}</td>
                        <td><span className="badge badge-success">{c.expiry_date || 'No expiry'}</span></td>
                        <td>{c.purpose || '—'}</td>
                        <td>
                          <button type="button" className="btn btn-danger btn-sm" onClick={() => respond(c.consent_id, 'revoke')}>Revoke Access</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {past.length > 0 && (
            <div className="card">
              <h2>Rejected / Revoked / Expired ({past.length})</h2>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr><th>Hospital</th><th>Status</th><th>Expiry Date</th><th>Purpose</th></tr>
                  </thead>
                  <tbody>
                    {past.map((c) => (
                      <tr key={c.consent_id}>
                        <td>{c.hospital_name}</td>
                        <td><span className="badge badge-neutral">{c.effective_status}</span></td>
                        <td>{c.expiry_date || '—'}</td>
                        <td>{c.purpose || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="card">
            <h2>My Record Access History ({history.length})</h2>
            {history.length === 0 ? (
              <div className="state-box">No access logs recorded yet.</div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr><th>Time</th><th>Action</th><th>Hospital</th><th>Doctor</th><th>Status</th><th>Reason</th></tr>
                  </thead>
                  <tbody>
                    {history.map((l) => (
                      <tr key={l.log_id} style={{ background: l.is_emergency ? '#fff5f5' : undefined }}>
                        <td>{l.created_at}</td>
                        <td>
                          {l.is_emergency ? <span className="badge badge-danger">EMERGENCY</span> : l.action_type}
                        </td>
                        <td>{l.hospital_name || '—'}</td>
                        <td>{l.doctor_name || '—'}</td>
                        <td><span className={`badge badge-${l.status === 'success' ? 'success' : 'danger'}`}>{l.status}</span></td>
                        <td>{l.reason || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}


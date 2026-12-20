import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import { checkServerConnectivity } from '../offline/connectivity';
import { getPendingVisits, updateOfflineStatuses } from '../offline/syncQueue';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';

const ConnectivityContext = createContext(null);

export function ConnectivityProvider({ children }) {
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [pendingCount, setPendingCount] = useState(getPendingVisits().length);
  const [syncing, setSyncing] = useState(false);
  const wasOnlineRef = useRef(navigator.onLine);
  const { user } = useAuth();
  const { showToast } = useToast();

  const refreshPendingCount = useCallback(() => {
    setPendingCount(getPendingVisits().length);
  }, []);

  const syncPendingNow = useCallback(async (silent = false) => {
    const pending = getPendingVisits();
    if (pending.length === 0) {
      refreshPendingCount();
      return null;
    }
    if (!user || (user.role !== 'doctor' && user.role !== 'admin')) {
      return null;
    }
    setSyncing(true);
    try {
      const payload = {
        visits: pending.map((item) => ({
          transaction_id: item.transaction_id,
          patient_id: item.patient_id,
          doctor_id: item.doctor_id,
          hospital_id: item.hospital_id,
          visit_date: item.visit_date,
          symptoms: item.symptoms,
          diagnosis_name: item.diagnosis_name,
          severity: item.severity,
          treatment: item.treatment,
          notes: item.notes,
        })),
      };
      const res = await api.post('/sync/visits', payload);
      updateOfflineStatuses(res.results || []);
      refreshPendingCount();
      if (!silent) {
        const { synced = 0, duplicates_rejected = 0, failed = 0 } = res.summary || {};
        showToast(
          `Sync complete: ${synced} synced, ${duplicates_rejected} duplicate(s) skipped, ${failed} failed.`,
          failed > 0 ? 'warning' : 'success'
        );
      }
      return res;
    } catch (err) {
      if (!silent) {
        showToast(err.message || 'Sync failed. Will retry when online.', 'error');
      }
      return null;
    } finally {
      setSyncing(false);
    }
  }, [user, refreshPendingCount, showToast]);

  const checkNow = useCallback(async () => {
    const ok = await checkServerConnectivity();
    setIsOnline(ok);
    if (ok && !wasOnlineRef.current) {
      // Just reconnected -> auto-sync pending offline visits!
      const pending = getPendingVisits();
      if (pending.length > 0 && user && (user.role === 'doctor' || user.role === 'admin')) {
        showToast(`Back online! Auto-syncing ${pending.length} pending visit(s)...`, 'info');
        await syncPendingNow(false);
      }
    }
    wasOnlineRef.current = ok;
    return ok;
  }, [user, showToast, syncPendingNow]);

  useEffect(() => {
    checkNow();
    const interval = setInterval(checkNow, 15000);
    const onOnline = () => checkNow();
    const onOffline = () => {
      setIsOnline(false);
      wasOnlineRef.current = false;
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      clearInterval(interval);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [checkNow]);

  return (
    <ConnectivityContext.Provider
      value={{ isOnline, pendingCount, syncing, checkNow, syncPendingNow, refreshPendingCount }}
    >
      {children}
    </ConnectivityContext.Provider>
  );
}

export function useConnectivity() {
  return useContext(ConnectivityContext);
}


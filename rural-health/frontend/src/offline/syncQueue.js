/**
 * offline/syncQueue.js
 * Stores pending rural-clinic visits in localStorage when offline.
 * Each record carries a unique client `transaction_id` so retries
 * and auto-sync never create duplicate records in MySQL.
 */

const STORAGE_KEY = 'rural_health_offline_visits_v1';

export function generateTransactionId() {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).slice(2, 10).toUpperCase();
  return `OFF-${ts}-${rand}`;
}

export function getOfflineQueue() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveOfflineQueue(items) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

export function addOfflineVisit(visit) {
  const queue = getOfflineQueue();
  const record = {
    ...visit,
    transaction_id: visit.transaction_id || generateTransactionId(),
    status: 'Pending Synchronization',
    sync_message: 'Saved locally on this device while offline. Not visible to other hospitals until synced.',
    queued_at: new Date().toISOString(),
  };
  queue.unshift(record);
  saveOfflineQueue(queue);
  return record;
}

export function updateOfflineStatuses(results) {
  const resultMap = new Map(results.map((r) => [r.transaction_id, r]));
  const updated = getOfflineQueue().map((item) => {
    const res = resultMap.get(item.transaction_id);
    if (!res) return item;
    if (res.status === 'synced' || res.status === 'duplicate') {
      return {
        ...item,
        status: 'Synchronized',
        visit_id: res.visit_id || item.visit_id,
        sync_message: res.message,
        synced_at: new Date().toISOString(),
      };
    }
    return {
      ...item,
      status: 'Failed',
      sync_message: res.message || 'Synchronization failed.',
    };
  });
  saveOfflineQueue(updated);
  return updated;
}

export function removeSyncedFromQueue() {
  const remaining = getOfflineQueue().filter((item) => item.status !== 'Synchronized');
  saveOfflineQueue(remaining);
  return remaining;
}

export function getPendingVisits() {
  return getOfflineQueue().filter(
    (item) => item.status === 'Pending Synchronization' || item.status === 'Failed'
  );
}


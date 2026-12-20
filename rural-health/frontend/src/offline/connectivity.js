/**
 * offline/connectivity.js
 * Detects true connectivity using BOTH `navigator.onLine` AND a live ping
 * to Flask (`/api/sync/ping`).
 */

export async function checkServerConnectivity(timeoutMs = 3000) {
  if (!navigator.onLine) {
    return false;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch('/api/sync/ping', {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    clearTimeout(timer);
    return res.ok;
  } catch {
    clearTimeout(timer);
    return false;
  }
}


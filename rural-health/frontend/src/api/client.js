/**
 * api/client.js
 * Centralized fetch wrapper for communicating with the Flask REST API.
 * Always sends session cookies (`credentials: 'include'`).
 */

const API_BASE = '/api';

export async function apiRequest(path, options = {}) {
  const { method = 'GET', body, isFormData = false, headers = {} } = options;

  const fetchOptions = {
    method,
    credentials: 'include',
    headers: { ...headers },
  };

  if (body !== undefined) {
    if (isFormData) {
      fetchOptions.body = body;
    } else {
      fetchOptions.headers['Content-Type'] = 'application/json';
      fetchOptions.body = JSON.stringify(body);
    }
  }

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, fetchOptions);
  } catch (networkError) {
    const err = new Error('Unable to reach server. You may be offline.');
    err.isNetworkError = true;
    throw err;
  }

  let data = {};
  try {
    data = await response.json();
  } catch {
    data = {};
  }

  if (!response.ok) {
    const err = new Error(data.error || `Request failed (${response.status})`);
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data;
}

export const api = {
  get: (path) => apiRequest(path, { method: 'GET' }),
  post: (path, body) => apiRequest(path, { method: 'POST', body }),
  put: (path, body) => apiRequest(path, { method: 'PUT', body }),
  upload: (path, formData) => apiRequest(path, { method: 'POST', body: formData, isFormData: true }),
};


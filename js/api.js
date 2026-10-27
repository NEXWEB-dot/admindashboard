import { API_ORIGIN } from './config.js';

const TOKEN_KEY = 'anraf-admin-session';

export const session = {
  get: () => sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY),
  set: token => {
    sessionStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(TOKEN_KEY, token);
  },
  clear: () => {
    sessionStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(TOKEN_KEY);
  },
};

export const formatPrice = n =>
  'PKR ' + Number(n || 0).toLocaleString('en-PK', { maximumFractionDigits: 0 });

export const escapeHTML = value =>
  String(value ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));

/**
 * Fetch helper for private admin endpoints
 */
export async function api(path, { method = 'GET', body } = {}) {
  const origin = API_ORIGIN || 'https://anrafstudiobackend.pages.dev';
  const url = new URL(`/api/admin${path}`, origin);

  const headers = {
    'Content-Type': 'application/json',
  };

  const token = session.get();
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  try {
    const response = await fetch(url, {
      method,
      credentials: 'omit',
      cache: 'no-store',
      signal: AbortSignal.timeout(12000),
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

    const data = await response.json().catch(() => null);
    if (!response.ok || !data) {
      throw new Error(data?.error || `Service returned HTTP ${response.status}`);
    }
    return data;
  } catch (err) {
    console.warn(`Admin API (${path}) notice:`, err.message);
    throw err;
  }
}

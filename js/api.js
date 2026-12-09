import { API_ORIGIN } from './config.js';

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

function resolveApiOrigin() {
  if (API_ORIGIN) return API_ORIGIN;
  if (location.protocol === 'http:' || location.protocol === 'https:') {
    return location.origin;
  }
  throw new Error('Orders API origin is not configured in js/config.js.');
}

/**
 * Fetch helper for orders endpoints (protected by Cloudflare Access or local-only).
 */
export async function api(path, { method = 'GET', body } = {}) {
  const origin = resolveApiOrigin();
  const url = new URL(`/api/admin${path}`, origin);

  const headers = {
    'Content-Type': 'application/json',
  };

  try {
    const response = await fetch(url, {
      method,
      credentials: 'include',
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
    console.warn(`Orders API (${path}) notice:`, err.message);
    throw err;
  }
}

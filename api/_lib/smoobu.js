// Server-side only. One place that talks to the Smoobu API.
// Smoobu retired the plain `Api-Key` header (deadline 2026-09-25): requests must be
// HMAC-SHA256 signed with a key + secret. When SMOOBU_API_SECRET is set every request
// is signed; without it we fall back to the legacy header so the site keeps working
// during the switch. Spec: https://docs.smoobu.com/#hmac-authentication
import { createHash, createHmac, randomUUID } from 'node:crypto';

const BASE = 'https://login.smoobu.com';

export function smoobuKey() {
  return (process.env.SMOOBU_API_KEY || '').trim();
}

// RFC 3986: encodeURIComponent leaves !'()* alone, Smoobu wants them escaped.
function rfc3986(s) {
  return encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
}

// params: array of [name, value] pairs → sorted, encoded query string (no leading '?').
export function canonicalQuery(params) {
  return params
    .map(([k, v]) => [rfc3986(String(k)), rfc3986(String(v))])
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0))
    .map(([k, v]) => k + '=' + v)
    .join('&');
}

export function signHeaders({ method, path, query, body, key, secret, timestamp, nonce }) {
  const ts = timestamp || new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const n = nonce || randomUUID();
  const bodyHash = createHash('sha256').update(body || '').digest('hex');
  const canonical = [method, path, query, ts, n, bodyHash, key].join('\n');
  const signature = createHmac('sha256', secret).update(canonical).digest('base64');
  return { 'X-API-Key': key, 'X-Timestamp': ts, 'X-Nonce': n, 'X-Signature': signature };
}

// path: '/api/...'; params: array of [name, value]; body: object (sent as JSON) or undefined.
export async function smoobuFetch(path, { method = 'GET', params = [], body } = {}) {
  const key = smoobuKey();
  const secret = (process.env.SMOOBU_API_SECRET || '').trim();
  const query = canonicalQuery(params);
  const payload = body === undefined ? '' : JSON.stringify(body);
  const auth = secret
    ? signHeaders({ method, path, query, body: payload, key, secret })
    : { 'Api-Key': key };
  return fetch(BASE + path + (query ? '?' + query : ''), {
    method,
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: payload || undefined
  });
}

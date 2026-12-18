// Server-side only. Anti-abuse checks for the two endpoints that create something.

// Cloudflare Turnstile. Enforced only when BOTH keys are set in Vercel, so the form
// keeps working until they are, and a half-finished setup can't block real guests.
export function turnstileSiteKey() {
  const site = (process.env.TURNSTILE_SITE_KEY || '').trim();
  return site && (process.env.TURNSTILE_SECRET_KEY || '').trim() ? site : null;
}

// Per-visitor limit. It lives in this instance's memory, so it slows a burst down but is
// not a hard limit across instances: add a rate-limit rule in the Vercel Firewall for that.
const WINDOW = 10 * 60 * 1000, MAX = 6;
const hits = new Map();

function tooMany(ip, now = Date.now()) {
  if (hits.size > 5000) hits.clear();
  const recent = (hits.get(ip) || []).filter(t => now - t < WINDOW);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > MAX;
}

function clientIp(req) {
  const h = req.headers || {};
  return String(h['x-real-ip'] || h['x-forwarded-for'] || '').split(',')[0].trim();
}

async function tokenIsGood(token, ip) {
  if (typeof token !== 'string' || !token || token.length > 2048) return false;
  const form = new URLSearchParams({ secret: process.env.TURNSTILE_SECRET_KEY.trim(), response: token });
  if (ip) form.set('remoteip', ip);
  try {
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST', body: form, signal: AbortSignal.timeout(8000)
    });
    const j = await r.json();
    return j.success === true;
  } catch (e) {
    console.error('Turnstile check failed:', e.message);
    return false;
  }
}

// null = go ahead; otherwise { status, error }.
export async function checkRequest(req, body) {
  const ip = clientIp(req);
  if (ip && tooMany(ip)) return { status: 429, error: 'too_many' };
  if (turnstileSiteKey() && !(await tokenIsGood(body.token, ip))) return { status: 403, error: 'captcha' };
  return null;
}

export function sendError(res, status, error) {
  return res.status(status).json({ ok: false, error });
}

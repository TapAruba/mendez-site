import { smoobuFetch, smoobuKey } from './_lib/smoobu.js';
// Server-side only. Lists Smoobu apartments for the booking enhancement layer.
export default async function handler(req, res) {
  const key = smoobuKey();
  if (!key) return res.status(200).json({ ok: false, offline: true });
  try {
    const r = await smoobuFetch('/api/apartments');
    if (!r.ok) return res.status(200).json({ ok: false, offline: true, status: r.status });
    const data = await r.json();
    const apartments = (data.apartments || []).map(a => ({ id: a.id, name: a.name }));
    res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=3600');
    res.status(200).json({ ok: true, count: apartments.length, apartments });
  } catch (e) {
    res.status(200).json({ ok: false, offline: true });
  }
}

// Server-side only. Creates a direct-booking reservation request in Smoobu.
// Ana confirms it there and sends the guest a secure payment link — no card data touches this site.
import { smoobuFetch, smoobuKey } from './_lib/smoobu.js';
import { validateBooking, nightsBetween } from './_lib/validate.js';
import { checkRequest, sendError } from './_lib/guard.js';

const CHANNEL_ID = 1638239;  // website / direct-booking channel
const NAIMA_ID = 1218098;    // the only villa booked through Smoobu; never taken from the browser

// false only when Smoobu clearly says a night is taken; null when it can't be checked.
async function isAvailable(arrival, departure) {
  try {
    const r = await smoobuFetch('/api/rates', {
      params: [['apartments[]', NAIMA_ID], ['start_date', arrival], ['end_date', departure]]
    });
    if (!r.ok) return null;
    const j = await r.json();
    const days = j && j.data && j.data[NAIMA_ID];
    if (!days) return null;
    const start = Date.parse(arrival + 'T00:00:00Z');
    for (let i = 0; i < nightsBetween(arrival, departure); i++) {
      const day = days[new Date(start + i * 86400000).toISOString().slice(0, 10)];
      if (!day || day.available !== 1) return false;
    }
    return true;
  } catch (e) {
    return null;
  }
}

const money = n => '$' + Math.round(n).toLocaleString('en-US');

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'POST only' });
  if (!smoobuKey()) return res.status(200).json({ ok: false, offline: true });

  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = null; } }
  const v = validateBooking(b, { onlyVilla: 'naima' });
  if (v.error) return sendError(res, 400, v.error);
  const blocked = await checkRequest(req, b);
  if (blocked) return sendError(res, blocked.status, blocked.error);

  const available = await isAvailable(v.arrival, v.departure);
  if (available === false) return sendError(res, 409, 'unavailable');

  const sp = v.name.indexOf(' ');
  const q = v.quote; // computed on the server from our own rate table
  const notice = [
    'Site price (' + q.seasonLabel + '):\n' +
    '  Nightly rate: ' + money(q.nightlyRate) + '\n' +
    '  Accommodation subtotal: ' + money(q.accommodationSubtotal) + '\n' +
    '  Cleaning fee: ' + money(q.cleaningFee) + '\n' +
    '  Government tax: ' + money(q.governmentTax) + '\n' +
    '  Environmental tax: ' + money(q.environmentalTax) + '\n' +
    '  Additional guest fee: ' + money(q.additionalGuestFee) + '\n' +
    '  Credit card fee: ' + money(q.creditCardFee) + '\n' +
    '  TOTAL: ' + money(q.total)
  ];
  if (available === null) notice.push('Availability could not be checked automatically. Please check the calendar.');
  if (v.extras.length) notice.push('Extras requested: ' + v.extras.join(', ').slice(0, 300));
  if (v.message) notice.push('Message written by the guest: ' + v.message);
  notice.push('Sent from mendez-site direct booking form.');

  try {
    const r = await smoobuFetch('/api/reservations', {
      method: 'POST',
      body: {
        arrivalDate: v.arrival,
        departureDate: v.departure,
        apartmentId: NAIMA_ID,
        channelId: CHANNEL_ID,
        firstName: sp > 0 ? v.name.slice(0, sp) : v.name,
        lastName: sp > 0 ? v.name.slice(sp + 1) : '—',
        email: v.email,
        phone: v.phone,
        country: v.country,
        adults: v.guests,
        children: 0,
        notice: notice.join('\n')
      }
    });
    const j = await r.json().catch(() => null);
    if (!r.ok) {
      console.error('Smoobu error:', r.status, j && (j.detail || j.title));
      return res.status(200).json({ ok: false, status: r.status });
    }
    res.status(200).json({ ok: true, id: j && j.id });
  } catch (e) {
    res.status(200).json({ ok: false, offline: true });
  }
}

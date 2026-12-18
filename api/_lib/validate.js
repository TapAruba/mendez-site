// Server-side only. Every booking/enquiry goes through here before anything is sent.
import { RATES, computeQuote } from './pricing.js';

export const MAX_NIGHTS = 180;
const MAX_DAYS_AHEAD = 730;
const MAX_GUESTS = { naima: 2, maxwell: 8 }; // keep in step with GUEST_MAX in assets/app.js
const LABEL = { naima: 'Naïma Luxury Cottage', maxwell: 'Maxwell Luxury Home' };
const DAY = 86400000;

// True only for dates that exist (rejects 'abc', 2026-02-31...).
export function isRealDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
}

export function nightsBetween(a, b) {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / DAY);
}

// Aruba is UTC-4 all year.
export function todayInAruba(now = Date.now()) {
  return new Date(now - 4 * 3600000).toISOString().slice(0, 10);
}

export function villaKey(v) {
  const s = String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (s.includes('naima')) return 'naima';
  if (s.includes('maxwell')) return 'maxwell';
  return null;
}

// One line of plain text: no control characters, no line breaks.
export function line(v, max) {
  if (typeof v !== 'string' && typeof v !== 'number') return '';
  return String(v).replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

// Returns { error } or the cleaned booking with a price computed on the server.
export function validateBooking(body, { onlyVilla, now } = {}) {
  if (!body || typeof body !== 'object') return { error: 'bad_request' };

  const villa = villaKey(body.villa);
  if (!villa || (onlyVilla && villa !== onlyVilla)) return { error: 'villa' };

  const { arrival, departure } = body;
  if (!isRealDate(arrival) || !isRealDate(departure) || arrival >= departure) return { error: 'dates' };
  const today = todayInAruba(now);
  if (arrival < today || nightsBetween(today, arrival) > MAX_DAYS_AHEAD) return { error: 'dates' };
  if (nightsBetween(arrival, departure) > MAX_NIGHTS) return { error: 'dates' };

  const guests = Number(body.guests);
  if (!Number.isInteger(guests) || guests < 1 || guests > MAX_GUESTS[villa]) return { error: 'guests' };

  const name = line(body.name, 120);
  if (!/\p{L}{2}/u.test(name) || /[<>]|https?:|www\./i.test(name)) return { error: 'name' };

  const email = line(body.email, 200).toLowerCase();
  if (!/^[^\s@<>"',;]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(email) ||
      /@(.+\.)?example\.(com|org|net)$|\.(test|invalid|example)$/.test(email)) return { error: 'email' };

  const phone = line(body.phone, 40);
  const digits = phone.replace(/\D/g, '').length;
  if (digits < 6 || digits > 17 || !/^[\d\s()+.,#\-/ext]+$/i.test(phone)) return { error: 'phone' };

  const country = line(body.country, 80);
  if (!/\p{L}{2}/u.test(country) || /[<>]/.test(country)) return { error: 'country' };

  const message = typeof body.message === 'string'
    ? body.message.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim().slice(0, 800) : '';
  const extras = (Array.isArray(body.extras) ? body.extras : []).slice(0, 10).map(x => line(x, 60)).filter(Boolean);

  const quote = computeQuote(villa, arrival, departure, guests);
  if (!quote.meetsMinStay) return { error: 'min_stay' };

  return { villa, villaLabel: LABEL[villa], arrival, departure, guests, name, email, phone, country, message, extras, quote };
}

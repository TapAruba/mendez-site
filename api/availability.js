import { smoobuFetch, smoobuKey } from './_lib/smoobu.js';
import { RATES, computeQuote } from './_lib/pricing.js';
import { isRealDate, nightsBetween, MAX_NIGHTS } from './_lib/validate.js';
// Server-side only. Self-contained seasonal pricing engine — the total is always
// computable from the published rate table (_lib/pricing.js), independent of whether Smoobu has
// day-rates loaded for the requested dates. If a Smoobu apartment ID is supplied,
// real-time day-by-day availability is layered on top (available: true/false);
// otherwise availability is reported as null ("not yet confirmed live") rather than
// blocking the guest from seeing pricing or submitting a request.

export default async function handler(req, res) {
  var q = req.query || {};
  var villa = q.villa, arrival = q.arrival, departure = q.departure, apartment = q.apartment, guests = q.guests;
  if (!Object.hasOwn(RATES, villa) || !isRealDate(arrival) || !isRealDate(departure) ||
      arrival >= departure || nightsBetween(arrival, departure) > MAX_NIGHTS) {
    return res.status(400).json({ ok: false, error: 'bad params' });
  }

  var quote = computeQuote(villa, arrival, departure, guests);
  var available = null; // unknown by default — this villa has no live Smoobu calendar yet

  if (apartment) {
    var key = smoobuKey();
    if (key) {
      try {
        var r = await smoobuFetch('/api/rates', { params: [['apartments[]', apartment], ['start_date', arrival], ['end_date', departure]] });
        if (r.ok) {
          var j = await r.json();
          var days = (j && j.data && j.data[apartment]) || {};
          var d = new Date(arrival + 'T00:00:00Z');
          var end = new Date(departure + 'T00:00:00Z');
          available = true;
          while (d < end) {
            var iso = d.toISOString().slice(0, 10);
            var day = days[iso];
            if (!day || day.available !== 1) available = false;
            d.setUTCDate(d.getUTCDate() + 1);
          }
        }
      } catch (e) { /* leave available null — pricing still stands */ }
    }
  }

  res.status(200).json(Object.assign({ ok: true, villa: villa, arrival: arrival, departure: departure, available: available }, quote));
}

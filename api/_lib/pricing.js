// Server-side only. The published rate table and the seasonal pricing engine.
// Shared by /api/availability (what the guest sees) and /api/book + /api/enquiry (what
// Ana receives), so a price sent by the browser is never trusted.

export const RATES = {
  naima:   { low: 89,  mid: 105, high: 150, cleaningFee: 75,  baseOccupancy: 2, minStay: { low: 3, mid: 3, high: 5 } },
  maxwell: { low: 295, mid: 365, high: 565, cleaningFee: 250, baseOccupancy: 6, minStay: { low: 2, mid: 2, high: 5 } }
};
const SEASON_LABEL = { low: 'Low Season', mid: 'Mid Season', high: 'High Season' };
const TOURIST_TAX = 0.125;      // 12.5% government tax, on room + extra-guest revenue
const LODGING_TAX_NIGHT = 3;    // USD per night, environmental tax
const EXTRA_GUEST_NIGHT = 35;   // USD per additional guest, per night
const CC_FEE_RATE = 0.03;       // 3% credit card fee, on the payable subtotal

function seasonOfDate(iso){
  var p = iso.split('-'), m = Number(p[1]), d = Number(p[2]);
  if ((m === 12 && d >= 20) || (m === 1 && d <= 4)) return 'high';
  if (m === 1 || m === 2 || m === 3) return 'mid';
  return 'low';
}

export function computeQuote(villa, arrival, departure, guests){
  var v = RATES[villa];
  if (!v) return null;
  var d = new Date(arrival + 'T00:00:00Z');
  var end = new Date(departure + 'T00:00:00Z');
  var nights = 0, accommodationSubtotal = 0;
  var arrivalSeason = seasonOfDate(arrival);
  while (d < end){
    var iso = d.toISOString().slice(0, 10);
    accommodationSubtotal += v[seasonOfDate(iso)];
    nights++;
    d.setUTCDate(d.getUTCDate() + 1);
  }
  var guestCount = Math.max(1, Math.min(16, parseInt(guests, 10) || v.baseOccupancy));
  var extraGuests = Math.max(0, guestCount - v.baseOccupancy);
  var additionalGuestFee = extraGuests * EXTRA_GUEST_NIGHT * nights;
  var cleaningFee = v.cleaningFee;
  var governmentTax = Math.round((accommodationSubtotal + additionalGuestFee) * TOURIST_TAX);
  var environmentalTax = LODGING_TAX_NIGHT * nights;
  var subtotalBeforeCC = accommodationSubtotal + additionalGuestFee + cleaningFee + governmentTax + environmentalTax;
  var creditCardFee = Math.round(subtotalBeforeCC * CC_FEE_RATE);
  var total = subtotalBeforeCC + creditCardFee;
  var minStay = v.minStay[arrivalSeason];
  return {
    nights: nights,
    season: arrivalSeason, seasonLabel: SEASON_LABEL[arrivalSeason], nightlyRate: v[arrivalSeason],
    minStay: minStay, meetsMinStay: nights >= minStay,
    guests: guestCount, baseOccupancy: v.baseOccupancy, extraGuests: extraGuests,
    accommodationSubtotal: accommodationSubtotal, additionalGuestFee: additionalGuestFee,
    cleaningFee: cleaningFee, governmentTax: governmentTax, environmentalTax: environmentalTax,
    creditCardFee: creditCardFee, total: total
  };
}

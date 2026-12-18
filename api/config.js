// Public settings for the booking form. The Turnstile site key is meant to be public.
import { turnstileSiteKey } from './_lib/guard.js';

export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ turnstileSiteKey: turnstileSiteKey() });
}

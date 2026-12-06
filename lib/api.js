// API handlers shared by the two Workers.
import { json, publicView, verifyAdmin, validateTrip } from './trip.js';

// GET /api/trip: trip data for Moods and Map Quest (PNRs masked only if MASK_PNR=true).
export async function publicTrip({ env }) {
  if (!env.TRIP) return json({ error: 'KV binding TRIP is not configured' }, 503);
  const raw = await env.TRIP.get('trip');
  if (!raw) return json({ error: 'No trip saved yet' }, 404);
  return json(publicView(JSON.parse(raw), env), 200, { 'cache-control': 'public, max-age=30' });
}

// /api/admin/trip: full trip data for the admin page. Requires a verified Cloudflare Access login on ADMIN_EMAILS.
//   GET               current trip (?v=prev for the version before the last save)
//   PUT  (JSON body)  validate and save; the old copy is kept as the previous version
const MAX = 256 * 1024;

export async function adminTrip({ request, env }) {
  const who = await verifyAdmin(request, env);
  if (!who) return json({ error: 'Not signed in as an admin' }, 401);
  if (!env.TRIP) return json({ error: 'KV binding TRIP is not configured' }, 503);
  const url = new URL(request.url);

  if (request.method === 'GET') {
    const raw = await env.TRIP.get(url.searchParams.get('v') === 'prev' ? 'trip-prev' : 'trip');
    return raw ? json({ trip: JSON.parse(raw), admin: who }) : json({ trip: null, admin: who }, 404);
  }

  if (request.method === 'PUT') {
    // same-origin only (blocks cross-site form/script posts riding the Access cookie)
    if (request.headers.get('origin') !== url.origin) return json({ error: 'Bad origin' }, 403);
    if (!(request.headers.get('content-type') || '').includes('application/json')) return json({ error: 'Send JSON' }, 415);
    const body = await request.text();
    if (body.length > MAX) return json({ error: 'Too large' }, 413);
    let d;
    try { d = JSON.parse(body); } catch { return json({ error: 'Invalid JSON' }, 400); }
    const err = validateTrip(d);
    if (err) return json({ error: err }, 422);
    d.updatedAt = new Date().toISOString();
    d.updatedBy = who;
    const cur = await env.TRIP.get('trip');
    if (cur) await env.TRIP.put('trip-prev', cur);
    await env.TRIP.put('trip', JSON.stringify(d));
    return json({ ok: true, updatedAt: d.updatedAt });
  }

  return json({ error: 'Method not allowed' }, 405, { allow: 'GET, PUT' });
}

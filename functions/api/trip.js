// GET /api/trip: public trip data for Moods and Map Quest (PNRs masked only if MASK_PNR=true).
import { json, publicView } from '../../lib/trip.js';

export async function onRequestGet({ env }) {
  if (!env.TRIP) return json({ error: 'KV binding TRIP is not configured' }, 503);
  const raw = await env.TRIP.get('trip');
  if (!raw) return json({ error: 'No trip saved yet' }, 404);
  return json(publicView(JSON.parse(raw), env), 200, { 'cache-control': 'public, max-age=30' });
}

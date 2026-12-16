// Shared itinerary ticks in D1 (binding TICKS). The site is open to anyone with the link, so the
// ticker's name is self-declared ("who" = traveler number); only stops that exist in the trip are accepted.
import { json } from './trip.js';

let READY = false;
const ensure = async db => {
  if (READY) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS ticks (k TEXT PRIMARY KEY, name TEXT NOT NULL, i INTEGER NOT NULL, at INTEGER NOT NULL)').run();
  READY = true;
};
const all = async db => {
  const { results } = await db.prepare('SELECT k, name, i, at FROM ticks').all();
  return Object.fromEntries(results.map(r => [r.k, { name: r.name, i: r.i, at: r.at }]));
};
async function tripOf(env) {
  try { return JSON.parse((await env.TRIP?.get('trip')) || 'null'); } catch { return null; }
}

export async function handleTicks(request, env) {
  if (!env.TICKS) return json({ error: 'Shared ticks are not set up' }, 503);
  const db = env.TICKS;
  await ensure(db);
  if (request.method === 'GET') return json({ ticks: await all(db) });
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405, { allow: 'GET, POST' });

  const url = new URL(request.url);
  if (request.headers.get('origin') !== url.origin) return json({ error: 'Bad origin' }, 403);
  if (!(request.headers.get('content-type') || '').includes('application/json')) return json({ error: 'Send JSON' }, 415);
  const body = await request.text();
  if (body.length > 700) return json({ error: 'Too large' }, 413);
  let b;
  try { b = JSON.parse(body); } catch { return json({ error: 'Invalid JSON' }, 400); }

  // before the admin saves the trip, accept any well-formed stop; afterwards only stops that exist
  const trip = await tripOf(env);
  const days = Array.isArray(trip?.days) ? trip.days : null;
  const day = n => days ? days.find(d => d && d.n === n) : (n >= 0 && n < 20 ? { stops: new Array(40) } : null);

  if (b && typeof b.k === 'string' && typeof b.on === 'boolean') {
    const m = /^(\d{1,2})-(\d{1,2})$/.exec(b.k), d = m && day(+m[1]);
    if (!d || !Array.isArray(d.stops) || +m[2] >= d.stops.length) return json({ error: 'Unknown stop' }, 422);
    if (b.on) {
      if (!Number.isInteger(b.who) || b.who < 0 || b.who > 9) return json({ error: 'Pick who is ticking' }, 422);
      const name = String(trip?.travelers?.[b.who]?.name || b.name || '').trim().slice(0, 40);
      if (!name) return json({ error: 'Pick who is ticking' }, 422);
      // two people ticking the same stop (e.g. both offline): the first one to arrive stays; the stored time is the real tap time
      const now = Date.now(), at = Number.isFinite(b.t) && b.t > now - 14 * 86400000 && b.t <= now ? Math.round(b.t) : now;
      await db.prepare('INSERT OR IGNORE INTO ticks (k, name, i, at) VALUES (?1, ?2, ?3, ?4)').bind(b.k, name, b.who, at).run();
    } else await db.prepare('DELETE FROM ticks WHERE k = ?1').bind(b.k).run();
  } else if (b && Number.isInteger(b.reset) && day(b.reset)) {
    await db.prepare('DELETE FROM ticks WHERE k LIKE ?1').bind(b.reset + '-%').run();
  } else return json({ error: 'Send {k, on, who} or {reset: day}' }, 422);
  return json({ ticks: await all(db) });
}

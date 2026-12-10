// Shared stays (places, dates, hotels, optional Google Maps links) in D1 (binding TICKS, table `stays`, one row).
// Open to anyone with the link, like the bus and the cab list: the "who" is self-declared. Keeps the current and the one previous
// version (for Undo). Until someone saves here, the pages use the stays from the trip data (admin page), which are never touched.
import { json } from './trip.js';

let READY = false;
const ensure = async db => {
  if (READY) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS stays (id INTEGER PRIMARY KEY, cur TEXT NOT NULL, prev TEXT, who INTEGER NOT NULL, whoname TEXT NOT NULL, at INTEGER NOT NULL)').run();
  READY = true;
};
const clean = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
const MAX_STAYS = 8, MAX_HOTELS = 6;

const realDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(Date.parse(d + 'T00:00:00Z')) && new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d;
const days = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
/* only Google Maps links are kept: google.* or goo.gl / maps.app.goo.gl, https only */
const googleLink = u => { try { const x = new URL(u); return x.protocol === 'https:' && /(^|\.)google\.[a-z.]+$|(^|\.)goo\.gl$/.test(x.hostname) ? x.href : ''; } catch { return ''; } };

/** Returns { v: [...] } or { error }. */
export function checkStays(list) {
  if (!Array.isArray(list) || list.length < 1 || list.length > MAX_STAYS) return { error: 'Add between 1 and ' + MAX_STAYS + ' stays' };
  const v = [];
  for (const s of list) {
    if (!s || typeof s !== 'object') return { error: 'Bad stay' };
    const town = clean(s.town, 40), inn = clean(s.in, 10), out = clean(s.out, 10);
    if (!town) return { error: 'Every stay needs a place' };
    if (!realDate(inn) || !realDate(out)) return { error: town + ': use real check-in and check-out dates' };
    if (days(inn, out) < 1) return { error: town + ': check-out must be after check-in' };
    if (days(inn, out) > 30) return { error: town + ': a stay can be at most 30 nights' };
    if (!Array.isArray(s.hotels) || s.hotels.length > MAX_HOTELS) return { error: town + ': up to ' + MAX_HOTELS + ' hotels' };
    const hotels = [];
    for (const h of s.hotels) {
      const n = clean(typeof h === 'string' ? h : h && h.n, 80); if (!n) continue;
      const l = typeof h === 'object' && h ? googleLink(clean(h.l, 400)) : '';
      hotels.push(l ? { n, l } : { n });
    }
    v.push({ town, in: inn, out, hotels });
  }
  const sorted = v.slice().sort((a, b) => a.in.localeCompare(b.in));
  for (let i = 1; i < sorted.length; i++) if (sorted[i].in < sorted[i - 1].out) return { error: sorted[i - 1].town + ' and ' + sorted[i].town + ' overlap' };
  return { v };
}

const read = async db => {
  const r = (await db.prepare('SELECT cur, prev, whoname, at FROM stays WHERE id = 1').all()).results[0];
  if (!r) return { stays: null, canUndo: false };
  return { stays: JSON.parse(r.cur), by: r.whoname, at: r.at, canUndo: !!r.prev };
};

export async function handleStays(request, env) {
  if (!env.TICKS) return json({ error: 'Shared list is not set up' }, 503);
  const db = env.TICKS;
  await ensure(db);
  if (request.method === 'GET') return json(await read(db));
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405, { allow: 'GET, POST' });

  const url = new URL(request.url);
  if (request.headers.get('origin') !== url.origin) return json({ error: 'Bad origin' }, 403);
  if (!(request.headers.get('content-type') || '').includes('application/json')) return json({ error: 'Send JSON' }, 415);
  const body = await request.text();
  if (body.length > 12000) return json({ error: 'Too large' }, 413);
  let b;
  try { b = JSON.parse(body); } catch { return json({ error: 'Invalid JSON' }, 400); }
  if (!b || typeof b !== 'object') return json({ error: 'Bad request' }, 400);

  const w = Number.isInteger(b.who) && b.who >= 0 && b.who <= 9 ? b.who : -1, wn = clean(b.whoname, 40);
  if (w < 0 || !wn) return json({ error: 'Pick who you are first' }, 422);
  const now = Date.now();
  const row = (await db.prepare('SELECT cur, prev FROM stays WHERE id = 1').all()).results[0];

  if (b.op === 'save') {
    const c = checkStays(b.stays);
    if (c.error) return json({ error: c.error }, 422);
    let prev = row ? row.cur : null;
    if (!row && b.base) { const p = checkStays(b.base); if (p.v) prev = JSON.stringify(p.v); }   // first save: Undo goes back to the admin page's stays
    await db.prepare('INSERT OR REPLACE INTO stays (id, cur, prev, who, whoname, at) VALUES (1, ?1, ?2, ?3, ?4, ?5)')
      .bind(JSON.stringify(c.v), prev, w, wn, now).run();
  } else if (b.op === 'undo') {
    if (!row || !row.prev) return json({ error: 'Nothing to undo' }, 409);
    await db.prepare('UPDATE stays SET cur = ?1, prev = NULL, who = ?2, whoname = ?3, at = ?4 WHERE id = 1').bind(row.prev, w, wn, now).run();
  } else return json({ error: 'Unknown action' }, 422);
  return json(await read(db));
}

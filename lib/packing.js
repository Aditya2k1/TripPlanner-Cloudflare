// Shared packing list in D1 (binding TICKS, table `packing`). Open to anyone with the link, like the ticks and the cab list.
// Every item has the people who bring it (bit mask `who`) and a tick for each of them (bit mask `done`).
import { json } from './trip.js';

const MAX_ROWS = 150, MAX_CAT = 4, ALL_BITS = 1023;
let READY = false;
const ensure = async db => {
  if (READY) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS packing (id TEXT PRIMARY KEY, name TEXT NOT NULL, cat INTEGER NOT NULL, note TEXT NOT NULL, who INTEGER NOT NULL, done INTEGER NOT NULL, whoname TEXT NOT NULL, at INTEGER NOT NULL)').run();
  READY = true;
};
const all = async db => (await db.prepare('SELECT id, name, cat, note, who, done, whoname, at FROM packing ORDER BY rowid').all()).results;
const clean = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
const maskOf = a => Array.isArray(a) ? a.reduce((m, p) => (Number.isInteger(p) && p >= 0 && p <= 9 ? m | (1 << p) : m), 0) : 0;

export async function handlePacking(request, env) {
  if (!env.TICKS) return json({ error: 'Shared list is not set up' }, 503);
  const db = env.TICKS;
  await ensure(db);
  if (request.method === 'GET') return json({ items: await all(db) });
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405, { allow: 'GET, POST' });

  const url = new URL(request.url);
  if (request.headers.get('origin') !== url.origin) return json({ error: 'Bad origin' }, 403);
  if (!(request.headers.get('content-type') || '').includes('application/json')) return json({ error: 'Send JSON' }, 415);
  const body = await request.text();
  if (body.length > 2000) return json({ error: 'Too large' }, 413);
  let b;
  try { b = JSON.parse(body); } catch { return json({ error: 'Invalid JSON' }, 400); }
  if (!b || typeof b !== 'object') return json({ error: 'Bad request' }, 400);
  const id = typeof b.id === 'string' && b.id.length <= 40 ? b.id : '';

  if (b.op === 'toggle') {
    const p = b.p, bit = Number.isInteger(p) && p >= 0 && p <= 9 ? 1 << p : 0;
    if (!id || !bit || typeof b.on !== 'boolean') return json({ error: 'Bad request' }, 422);
    // only people who are on the item can tick it; each tick is its own bit, so two people ticking at once never clash
    if (b.on) await db.prepare('UPDATE packing SET done = done | ?1 WHERE id = ?2 AND (who & ?3) != 0').bind(bit, id, bit).run();
    else await db.prepare('UPDATE packing SET done = done & ?1 WHERE id = ?2').bind(ALL_BITS & ~bit, id).run();
    return json({ items: await all(db) });
  }
  if (b.op === 'delete') {
    if (!id) return json({ error: 'Bad id' }, 422);
    await db.prepare('DELETE FROM packing WHERE id = ?1').bind(id).run();
    return json({ items: await all(db) });
  }
  if (b.op !== 'add' && b.op !== 'update') return json({ error: 'Unknown action' }, 422);

  const name = clean(b.name, 60), note = clean(b.note, 80), who = maskOf(b.who), whoname = clean(b.whoname, 40), now = Date.now();
  const cat = Number.isInteger(b.cat) && b.cat >= 0 && b.cat <= MAX_CAT ? b.cat : MAX_CAT;
  if (!name) return json({ error: 'Type what it is first' }, 422);
  if (!who) return json({ error: 'Pick at least one person' }, 422);
  if (b.op === 'add') {
    const n = (await db.prepare('SELECT COUNT(*) AS c FROM packing').all()).results[0].c;
    if (n >= MAX_ROWS) return json({ error: 'The list is full (150 items). Delete some first.' }, 409);
    const nid = /^[\w-]{8,40}$/.test(b.id || '') ? b.id : crypto.randomUUID();
    // a change replayed from a phone's offline queue (q = 1) for an item that is already there (same name) is merged, not added twice
    if (b.q === 1 && (await db.prepare('SELECT id FROM packing WHERE lower(name) = ?1').bind(name.toLowerCase()).all()).results.length) return json({ items: await all(db) });
    await db.prepare('INSERT OR IGNORE INTO packing (id, name, cat, note, who, done, whoname, at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8)').bind(nid, name, cat, note, who, 0, whoname, now).run();
  } else {
    if (!id) return json({ error: 'Bad id' }, 422);
    // changing who brings it keeps the ticks of people who still bring it
    await db.prepare('UPDATE packing SET name=?1, cat=?2, note=?3, who=?4, done = done & ?5, whoname=?6, at=?7 WHERE id=?8').bind(name, cat, note, who, who, whoname, now, id).run();
  }
  return json({ items: await all(db) });
}

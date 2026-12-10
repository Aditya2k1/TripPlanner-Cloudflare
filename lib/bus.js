// Shared bus details in D1 (binding TICKS, table `bus`). Row 1 = Delhi -> hills bus, row 2 = the bus home (?k=back). Open to anyone
// with the link, like the cab and packing lists: the "who" is self-declared. Keeps the current and the one previous version (for Undo).
import { json } from './trip.js';

let READY = false;
const ensure = async db => {
  if (READY) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS bus (id INTEGER PRIMARY KEY, cur TEXT NOT NULL, prev TEXT, who INTEGER NOT NULL, whoname TEXT NOT NULL, at INTEGER NOT NULL)').run();
  READY = true;
};
const clean = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
const LIM = { operator: 60, date: 10, dep: 12, bay: 60, arr: 30, note: 120, dname: 40, dphone: 20 };

function fields(o) {
  if (!o || typeof o !== 'object') return { error: 'Bad request' };
  const v = {};
  for (const k in LIM) v[k] = clean(o[k], LIM[k]);
  v.dphone = v.dphone.replace(/[^\d+\s()-]/g, '');
  if (v.date && !/^\d{4}-\d{2}-\d{2}$/.test(v.date)) return { error: 'Use a real date' };
  if (v.dphone && v.dphone.replace(/\D/g, '').length < 7) return { error: 'That phone number looks too short' };
  return { v };
}
const idOf = back => (back ? 2 : 1);
const read = async (db, id) => {
  const r = (await db.prepare('SELECT cur, prev, whoname, at FROM bus WHERE id = ?1').bind(id).all()).results[0];
  if (!r) return { bus: null, canUndo: false };
  return { bus: { ...JSON.parse(r.cur), by: r.whoname, at: r.at }, canUndo: !!r.prev };
};

export async function handleBus(request, env) {
  if (!env.TICKS) return json({ error: 'Shared list is not set up' }, 503);
  const db = env.TICKS;
  await ensure(db);
  const url0 = new URL(request.url);
  if (request.method === 'GET') return json(await read(db, idOf(url0.searchParams.get('k') === 'back')));
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405, { allow: 'GET, POST' });

  const url = new URL(request.url);
  if (request.headers.get('origin') !== url.origin) return json({ error: 'Bad origin' }, 403);
  if (!(request.headers.get('content-type') || '').includes('application/json')) return json({ error: 'Send JSON' }, 415);
  const body = await request.text();
  if (body.length > 3000) return json({ error: 'Too large' }, 413);
  let b;
  try { b = JSON.parse(body); } catch { return json({ error: 'Invalid JSON' }, 400); }
  if (!b || typeof b !== 'object') return json({ error: 'Bad request' }, 400);

  const id = idOf(b.k === 'back');
  const w = Number.isInteger(b.who) && b.who >= 0 && b.who <= 9 ? b.who : -1, wn = clean(b.whoname, 40);
  if (w < 0 || !wn) return json({ error: 'Pick who you are first' }, 422);
  const now = Date.now();
  const row = (await db.prepare('SELECT cur, prev FROM bus WHERE id = ?1').bind(id).all()).results[0];

  if (b.op === 'save') {
    const f = fields(b.f);
    if (f.error) return json({ error: f.error }, 422);
    let prev = row ? row.cur : null;
    if (!row && b.base) { const p = fields(b.base); if (p.v) prev = JSON.stringify(p.v); }   // first save: Undo goes back to what the admin page had
    await db.prepare('INSERT OR REPLACE INTO bus (id, cur, prev, who, whoname, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
      .bind(id, JSON.stringify(f.v), prev, w, wn, now).run();
  } else if (b.op === 'undo') {
    if (!row || !row.prev) return json({ error: 'Nothing to undo' }, 409);
    await db.prepare('UPDATE bus SET cur = ?1, prev = NULL, who = ?2, whoname = ?3, at = ?4 WHERE id = ?5').bind(row.prev, w, wn, now, id).run();
  } else return json({ error: 'Unknown action' }, 422);
  return json(await read(db, id));
}

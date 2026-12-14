// Archive switch, shared in D1 (binding TICKS, table `archive`, one row). Anyone with the page can change it from the end of the
// page (the "who" is self-declared); it deletes nothing and can be switched back at any time. Modes: live (default), now, or from a date.
import { json } from './trip.js';

let READY = false;
const ensure = async db => {
  if (READY) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS archive (id INTEGER PRIMARY KEY, mode TEXT NOT NULL, on_date TEXT NOT NULL, keep_split INTEGER NOT NULL, who INTEGER NOT NULL, whoname TEXT NOT NULL, at INTEGER NOT NULL)').run();
  READY = true;
};
const realDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(Date.parse(d + 'T00:00:00Z')) && new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d;
const read = async db => {
  const r = (await db.prepare('SELECT mode, on_date, keep_split, whoname, at FROM archive WHERE id = 1').all()).results[0];
  if (!r) return { mode: 'live', date: '', keepSplit: true };
  return { mode: r.mode, date: r.on_date, keepSplit: !!r.keep_split, by: r.whoname, at: r.at };
};

export async function handleArchive(request, env) {
  if (!env.TICKS) return json({ error: 'Shared list is not set up' }, 503);
  const db = env.TICKS;
  await ensure(db);
  if (request.method === 'GET') return json(await read(db));
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405, { allow: 'GET, POST' });

  const url = new URL(request.url);
  if (request.headers.get('origin') !== url.origin) return json({ error: 'Bad origin' }, 403);
  if (!(request.headers.get('content-type') || '').includes('application/json')) return json({ error: 'Send JSON' }, 415);
  const body = await request.text();
  if (body.length > 1000) return json({ error: 'Too large' }, 413);
  let b;
  try { b = JSON.parse(body); } catch { return json({ error: 'Invalid JSON' }, 400); }
  if (!b || typeof b !== 'object') return json({ error: 'Bad request' }, 400);

  const w = Number.isInteger(b.who) && b.who >= 0 && b.who <= 9 ? b.who : -1, wn = String(b.whoname ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 40);
  if (w < 0 || !wn) return json({ error: 'Pick who you are first' }, 422);
  if (!['live', 'now', 'date'].includes(b.mode)) return json({ error: 'Unknown mode' }, 422);
  const date = b.mode === 'date' ? String(b.date ?? '') : '';
  if (b.mode === 'date' && !realDate(date)) return json({ error: 'Pick a real date' }, 422);
  await db.prepare('INSERT OR REPLACE INTO archive (id, mode, on_date, keep_split, who, whoname, at) VALUES (1, ?1, ?2, ?3, ?4, ?5, ?6)')
    .bind(b.mode, date, b.keepSplit === false ? 0 : 1, w, wn, Date.now()).run();
  return json(await read(db));
}

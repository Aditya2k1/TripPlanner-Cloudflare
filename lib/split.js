// The SplitKaro group link, shared in D1 (binding TICKS, table `split`, one row). Anyone with the page can change it from the
// Trip tools tile (the "who" is self-declared); one step of Undo. Until someone saves, the built-in link below is used, so the link
// lives in this Worker and not in the page code or the public GitHub Pages copy.
import { json } from './trip.js';

const DEFAULT_URL = 'https://www.splitkaro.com/group-redirect#6aaefbccd8343d77c0c7982f';
let READY = false;
const ensure = async db => {
  if (READY) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS split (id INTEGER PRIMARY KEY, cur TEXT NOT NULL, prev TEXT, who INTEGER NOT NULL, whoname TEXT NOT NULL, at INTEGER NOT NULL)').run();
  READY = true;
};
const clean = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f\s]/g, '').slice(0, n);
/** '' (remove the link) or a full https:// address; anything else is rejected. */
const checkUrl = u => { if (u === '') return ''; try { const x = new URL(u); return x.protocol === 'https:' && u.length <= 300 ? x.href : null; } catch { return null; } };
const read = async db => {
  const r = (await db.prepare('SELECT cur, prev, whoname, at FROM split WHERE id = 1').all()).results[0];
  if (!r) return { url: DEFAULT_URL, canUndo: false };
  return { url: r.cur, by: r.whoname, at: r.at, canUndo: r.prev !== null && r.prev !== undefined };
};

export async function handleSplit(request, env) {
  if (!env.TICKS) return json({ error: 'Shared list is not set up' }, 503);
  const db = env.TICKS;
  await ensure(db);
  if (request.method === 'GET') return json(await read(db));
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405, { allow: 'GET, POST' });

  const url = new URL(request.url);
  if (request.headers.get('origin') !== url.origin) return json({ error: 'Bad origin' }, 403);
  if (!(request.headers.get('content-type') || '').includes('application/json')) return json({ error: 'Send JSON' }, 415);
  const body = await request.text();
  if (body.length > 2000) return json({ error: 'Too large' }, 413);
  let b;
  try { b = JSON.parse(body); } catch { return json({ error: 'Invalid JSON' }, 400); }
  if (!b || typeof b !== 'object') return json({ error: 'Bad request' }, 400);

  const w = Number.isInteger(b.who) && b.who >= 0 && b.who <= 9 ? b.who : -1, wn = String(b.whoname ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 40);
  if (w < 0 || !wn) return json({ error: 'Pick who you are first' }, 422);
  const now = Date.now();
  const row = (await db.prepare('SELECT cur, prev FROM split WHERE id = 1').all()).results[0];

  if (b.op === 'save') {
    const u = checkUrl(clean(b.url, 320));
    if (u === null) return json({ error: 'Paste a full https:// link' }, 422);
    const prev = row ? row.cur : DEFAULT_URL;                // first save: Undo goes back to the built-in link
    await db.prepare('INSERT OR REPLACE INTO split (id, cur, prev, who, whoname, at) VALUES (1, ?1, ?2, ?3, ?4, ?5)').bind(u, prev, w, wn, now).run();
  } else if (b.op === 'undo') {
    if (!row || row.prev === null || row.prev === undefined) return json({ error: 'Nothing to undo' }, 409);
    await db.prepare('UPDATE split SET cur = ?1, prev = NULL, who = ?2, whoname = ?3, at = ?4 WHERE id = 1').bind(row.prev, w, wn, now).run();
  } else return json({ error: 'Unknown action' }, 422);
  return json(await read(db));
}

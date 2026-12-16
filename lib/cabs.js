// Shared cab-driver shortlist in D1 (binding TICKS, table `cabs`). Open to anyone with the link, like the ticks:
// the "who" is self-declared. Server-side limits keep it tidy; links must be http(s).
import { json } from './trip.js';

const STATUS = ['To call', 'Called', 'Quote received', 'Shortlisted', 'Finalised', 'Rejected'];
const MAX_ROWS = 60;
let READY = false;
const ensure = async db => {
  if (READY) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS cabs (id TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL, source TEXT NOT NULL, link TEXT NOT NULL, status TEXT NOT NULL, note TEXT NOT NULL, who INTEGER NOT NULL, whoname TEXT NOT NULL, at INTEGER NOT NULL, talker INTEGER NOT NULL DEFAULT -1)').run();
  try { await db.prepare('ALTER TABLE cabs ADD COLUMN talker INTEGER NOT NULL DEFAULT -1').run(); } catch {}   // older tables
  try { await db.prepare("UPDATE cabs SET status = 'Finalised' WHERE status = 'Booked'").run(); } catch {}   // old name of the status
  READY = true;
};
const all = async db => (await db.prepare('SELECT id, name, phone, source, link, status, note, who, whoname, at, talker FROM cabs ORDER BY at DESC').all()).results;
const clean = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);

function fields(b) {
  const name = clean(b.name, 60), phone = clean(b.phone, 20).replace(/[^\d+\s()-]/g, '');
  if (!name) return { error: 'Add the driver\'s name' };
  if (phone.replace(/\D/g, '').length < 7) return { error: 'Add a phone number (7 or more digits)' };
  let link = clean(b.link, 400);
  if (link) { try { const u = new URL(link); if (u.protocol !== 'http:' && u.protocol !== 'https:') throw 0; link = u.href; } catch { return { error: 'The link must start with http:// or https://' }; } }
  const status = STATUS.includes(b.status) ? b.status : 'To call';
  const talker = Number.isInteger(b.talker) && b.talker >= 0 && b.talker <= 9 ? b.talker : -1;
  return { v: { name, phone, source: clean(b.source, 80), link, status, note: clean(b.note, 300), talker } };
}

export async function handleCabs(request, env) {
  if (!env.TICKS) return json({ error: 'Shared list is not set up' }, 503);
  const db = env.TICKS;
  await ensure(db);
  if (request.method === 'GET') return json({ cabs: await all(db), statuses: STATUS });
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405, { allow: 'GET, POST' });

  const url = new URL(request.url);
  if (request.headers.get('origin') !== url.origin) return json({ error: 'Bad origin' }, 403);
  if (!(request.headers.get('content-type') || '').includes('application/json')) return json({ error: 'Send JSON' }, 415);
  const body = await request.text();
  if (body.length > 3000) return json({ error: 'Too large' }, 413);
  let b;
  try { b = JSON.parse(body); } catch { return json({ error: 'Invalid JSON' }, 400); }
  if (!b || typeof b !== 'object') return json({ error: 'Bad request' }, 400);

  if (b.op === 'delete') {
    if (typeof b.id !== 'string' || b.id.length > 40) return json({ error: 'Bad id' }, 422);
    await db.prepare('DELETE FROM cabs WHERE id = ?1').bind(b.id).run();
    return json({ cabs: await all(db) });
  }
  if (b.op !== 'add' && b.op !== 'update') return json({ error: 'Unknown action' }, 422);
  const w = Number.isInteger(b.who) && b.who >= 0 && b.who <= 9 ? b.who : -1, wn = clean(b.whoname, 40);
  if (w < 0 || !wn) return json({ error: 'Pick who you are first' }, 422);
  const f = fields(b);
  if (f.error) return json({ error: f.error }, 422);
  const v = f.v, now = Date.now();
  if (b.op === 'add') {
    const n = (await db.prepare('SELECT COUNT(*) AS c FROM cabs').all()).results[0].c;
    if (n >= MAX_ROWS) return json({ error: 'The list is full (60). Delete one first.' }, 409);
    const nid = /^[\w-]{8,40}$/.test(b.id || '') ? b.id : crypto.randomUUID();
    // replayed from an offline queue (q = 1) and the same phone number is already listed: merge, do not add a second copy
    if (b.q === 1 && v.phone && (await db.prepare('SELECT id FROM cabs WHERE phone = ?1').bind(v.phone).all()).results.length) return json({ cabs: await all(db), statuses: STATUS });
    await db.prepare('INSERT OR IGNORE INTO cabs (id, name, phone, source, link, status, note, who, whoname, at, talker) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11)')
      .bind(nid, v.name, v.phone, v.source, v.link, v.status, v.note, w, wn, now, v.talker).run();
  } else {
    if (typeof b.id !== 'string' || b.id.length > 40) return json({ error: 'Bad id' }, 422);
    await db.prepare('UPDATE cabs SET name=?1, phone=?2, source=?3, link=?4, status=?5, note=?6, who=?7, whoname=?8, at=?9, talker=?10 WHERE id=?11')
      .bind(v.name, v.phone, v.source, v.link, v.status, v.note, w, wn, now, v.talker, b.id).run();
  }
  return json({ cabs: await all(db) });
}

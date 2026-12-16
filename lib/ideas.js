// Foods to try and reel ideas, shared in D1 (binding TICKS, table `ideas`). Open to anyone with the link, like the packing and cab
// lists: the "who" is self-declared. One table for both kinds ("food" or "reel"); server-side limits keep it tidy.
import { json } from './trip.js';

const MAX_ROWS = 120, STATUS = ['Idea', 'Shot', 'Posted'];
const SEED = [
  ['Siddu with ghee', 'Manali', 'Steamed Himachali wheat bread, usually with ghee or dal'],
  ['Thukpa and Tibetan momos', 'Manali', 'Good on a cold evening'],
  ['Babru', 'Manali', 'Himachali stuffed fried bread, often with chutney'],
  ['Trout fish', 'Kasol', 'River trout, grilled or fried'],
  ['Shakshuka and hummus', 'Kasol', 'Israeli cafés are a Kasol thing'],
  ['Langar at the gurudwara', 'Manikaran', 'Rice and dal cooked with the hot spring steam'],
  ['Himachali dham', 'Jibhi', 'Traditional thali: rajma madra, kadhi, rice, sweet rice'],
  ['Chai and Maggi', 'Solang', 'Roadside stall in the snow'],
];
let READY = false;
const ensure = async db => {
  if (READY) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS ideas (id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT NOT NULL, place TEXT NOT NULL, day INTEGER NOT NULL, note TEXT NOT NULL, link TEXT NOT NULL, want INTEGER NOT NULL, tried INTEGER NOT NULL, owner INTEGER NOT NULL, status TEXT NOT NULL, whoname TEXT NOT NULL, at INTEGER NOT NULL)').run();
  await db.prepare('CREATE TABLE IF NOT EXISTS ideas_meta (k TEXT PRIMARY KEY)').run();
  // One-time starter foods. The marker row stops them coming back after someone deletes them; fixed ids make a race harmless.
  const done = (await db.prepare("SELECT k FROM ideas_meta WHERE k = 'seeded'").all()).results.length;
  if (!done) {
    const now = Date.now();
    for (let i = 0; i < SEED.length; i++) {
      const [title, place, note] = SEED[i];
      await db.prepare("INSERT OR IGNORE INTO ideas (id, kind, title, place, day, note, link, want, tried, owner, status, whoname, at) VALUES (?1,'food',?2,?3,-1,?4,'',0,0,-1,'Idea','Trip ideas',?5)").bind('seed-' + (i + 1), title, place, note, now + i).run();
    }
    await db.prepare("INSERT OR IGNORE INTO ideas_meta (k) VALUES ('seeded')").run();
  }
  READY = true;
};
const clean = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
const googleHost = h => /(^|\.)google\.[a-z.]+$|(^|\.)goo\.gl$/.test(h);
/** '' or a full https:// link (Google only for foods). Returns null when it is not acceptable. */
const checkLink = (u, kind) => { if (!u) return ''; try { const x = new URL(u); if (x.protocol !== 'https:') return null; if (kind === 'food' && !googleHost(x.hostname)) return null; return x.href.slice(0, 400); } catch { return null; } };
const rows = async db => (await db.prepare('SELECT id, kind, title, place, day, note, link, want, tried, owner, status, whoname, at FROM ideas ORDER BY rowid ASC').all()).results
  .map(r => ({ id: r.id, kind: r.kind, title: r.title, place: r.place, day: r.day, note: r.note, link: r.link, want: [0, 1, 2, 3].filter(i => r.want & (1 << i)), tried: !!r.tried, owner: r.owner, status: r.status, by: r.whoname, at: r.at }));

function fields(b) {
  const kind = b.kind === 'reel' ? 'reel' : b.kind === 'food' ? 'food' : '';
  if (!kind) return { error: 'Unknown kind' };
  const title = clean(b.title, 80), place = clean(b.place, 40);
  if (!title) return { error: kind === 'food' ? 'Say what we want to try' : 'Say what the idea is' };
  if (!place) return { error: 'Pick a place' };
  const day = Number.isInteger(b.day) && b.day >= 1 && b.day <= 20 ? b.day : -1;
  const link = checkLink(clean(b.link, 420), kind);
  if (link === null) return { error: kind === 'food' ? 'The Maps link must be a Google Maps link starting with https://' : 'The link must start with https://' };
  const want = Array.isArray(b.want) ? b.want.reduce((a, i) => (Number.isInteger(i) && i >= 0 && i <= 3 ? a | (1 << i) : a), 0) : 0;
  const owner = Number.isInteger(b.owner) && b.owner >= 0 && b.owner <= 3 ? b.owner : -1;
  const status = STATUS.includes(b.status) ? b.status : 'Idea';
  return { v: { kind, title, place, day, note: clean(b.note, 300), link, want: kind === 'food' ? want : 0, tried: kind === 'food' && b.tried ? 1 : 0, owner: kind === 'reel' ? owner : -1, status: kind === 'reel' ? status : 'Idea' } };
}

export async function handleIdeas(request, env) {
  if (!env.TICKS) return json({ error: 'Shared list is not set up' }, 503);
  const db = env.TICKS;
  await ensure(db);
  if (request.method === 'GET') return json({ items: await rows(db) });
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405, { allow: 'GET, POST' });

  const url = new URL(request.url);
  if (request.headers.get('origin') !== url.origin) return json({ error: 'Bad origin' }, 403);
  if (!(request.headers.get('content-type') || '').includes('application/json')) return json({ error: 'Send JSON' }, 415);
  const body = await request.text();
  if (body.length > 4000) return json({ error: 'Too large' }, 413);
  let b;
  try { b = JSON.parse(body); } catch { return json({ error: 'Invalid JSON' }, 400); }
  if (!b || typeof b !== 'object') return json({ error: 'Bad request' }, 400);
  const wn = clean(b.whoname, 40), now = Date.now();
  const idOk = typeof b.id === 'string' && b.id.length > 0 && b.id.length <= 40;

  if (b.op === 'delete') {
    if (!idOk) return json({ error: 'Bad id' }, 422);
    await db.prepare('DELETE FROM ideas WHERE id = ?1').bind(b.id).run();
    return json({ items: await rows(db) });
  }
  if (b.op === 'set') {                       // one small change: a person's "want" circle, "tried", or a reel's status
    if (!idOk) return json({ error: 'Bad id' }, 422);
    if (!wn) return json({ error: 'Pick who you are first' }, 422);
    const r = (await db.prepare('SELECT want, tried, status, kind FROM ideas WHERE id = ?1').bind(b.id).all()).results[0];
    if (!r) return json({ items: await rows(db) });
    if (b.field === 'want' && Number.isInteger(b.value) && b.value >= 0 && b.value <= 3 && r.kind === 'food') await db.prepare('UPDATE ideas SET want = ?1, whoname = ?2, at = ?3 WHERE id = ?4').bind(r.want ^ (1 << b.value), wn, now, b.id).run();
    else if (b.field === 'tried' && r.kind === 'food') await db.prepare('UPDATE ideas SET tried = ?1, whoname = ?2, at = ?3 WHERE id = ?4').bind(r.tried ? 0 : 1, wn, now, b.id).run();
    else if (b.field === 'status' && STATUS.includes(b.value) && r.kind === 'reel') await db.prepare('UPDATE ideas SET status = ?1, whoname = ?2, at = ?3 WHERE id = ?4').bind(b.value, wn, now, b.id).run();
    else return json({ error: 'Unknown change' }, 422);
    return json({ items: await rows(db) });
  }
  if (b.op !== 'add' && b.op !== 'update') return json({ error: 'Unknown action' }, 422);
  if (!wn) return json({ error: 'Pick who you are first' }, 422);
  const f = fields(b);
  if (f.error) return json({ error: f.error }, 422);
  const v = f.v;
  if (b.op === 'add') {
    const dup = (await db.prepare('SELECT at FROM ideas WHERE kind = ?1 AND lower(title) = ?2 AND lower(place) = ?3').bind(v.kind, v.title.toLowerCase(), v.place.toLowerCase()).all()).results[0];
    if (dup) return dup.at > now - 30000 ? json({ items: await rows(db) }) : json({ error: 'Already on the list: ' + v.title + ' (' + v.place + ')' }, 409);
    const n = (await db.prepare('SELECT COUNT(*) AS c FROM ideas').all()).results[0].c;
    if (n >= MAX_ROWS) return json({ error: 'The lists are full (' + MAX_ROWS + '). Delete one first.' }, 409);
    await db.prepare('INSERT INTO ideas (id, kind, title, place, day, note, link, want, tried, owner, status, whoname, at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13)')
      .bind(crypto.randomUUID(), v.kind, v.title, v.place, v.day, v.note, v.link, v.want, v.tried, v.owner, v.status, wn, now).run();
  } else {
    if (!idOk) return json({ error: 'Bad id' }, 422);
    await db.prepare('UPDATE ideas SET kind=?1, title=?2, place=?3, day=?4, note=?5, link=?6, want=?7, tried=?8, owner=?9, status=?10, whoname=?11, at=?12 WHERE id=?13')
      .bind(v.kind, v.title, v.place, v.day, v.note, v.link, v.want, v.tried, v.owner, v.status, wn, now, b.id).run();
  }
  return json({ items: await rows(db) });
}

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
const SEED_CAFES = [   // generic on purpose: replace with the real café names you find on the way
  ['A riverside café', 'Kasol', 'Look for one with seats by the Parvati'],
  ['A café with a mountain view', 'Manali', 'Old Manali has many'],
  ['A cosy café', 'Jibhi', 'Good for a long slow breakfast'],
  ['A warm café stop', 'Shoja', 'Before the cold evening'],
];
const SEED_LINKS = [['seed-4', 'seedc-1'], ['seed-5', 'seedc-1'], ['seed-2', 'seedc-2'], ['seed-7', 'seedc-3']];   // food id, café id
let READY = false;
const INS = "INSERT OR IGNORE INTO ideas (id, kind, title, place, day, note, link, want, tried, owner, status, whoname, at, ctype, menu) VALUES (?1,?2,?3,?4,-1,?5,'',0,0,-1,'Idea','Trip ideas',?6,?7,'')";
const ensure = async db => {
  if (READY) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS ideas (id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT NOT NULL, place TEXT NOT NULL, day INTEGER NOT NULL, note TEXT NOT NULL, link TEXT NOT NULL, want INTEGER NOT NULL, tried INTEGER NOT NULL, owner INTEGER NOT NULL, status TEXT NOT NULL, whoname TEXT NOT NULL, at INTEGER NOT NULL)').run();
  // later additions, only when missing; old rows keep their values (a plain dish)
  const cols = (await db.prepare('PRAGMA table_info(ideas)').all()).results.map(c => c.name);
  if (!cols.includes('ctype')) await db.prepare("ALTER TABLE ideas ADD COLUMN ctype TEXT NOT NULL DEFAULT 'dish'").run();
  if (!cols.includes('menu')) await db.prepare("ALTER TABLE ideas ADD COLUMN menu TEXT NOT NULL DEFAULT ''").run();
  await db.prepare('CREATE TABLE IF NOT EXISTS ideas_meta (k TEXT PRIMARY KEY)').run();
  await db.prepare('CREATE TABLE IF NOT EXISTS ideas_links (food_id TEXT NOT NULL, cafe_id TEXT NOT NULL, PRIMARY KEY (food_id, cafe_id))').run();
  const marked = async k => (await db.prepare('SELECT k FROM ideas_meta WHERE k = ?1').bind(k).all()).results.length > 0;
  const mark = k => db.prepare('INSERT OR IGNORE INTO ideas_meta (k) VALUES (?1)').bind(k).run();
  // One-time starter rows. A marker row stops them coming back after someone deletes them; fixed ids make a race harmless.
  if (!(await marked('seeded'))) {
    const now = Date.now();
    for (let i = 0; i < SEED.length; i++) await db.prepare(INS).bind('seed-' + (i + 1), 'food', SEED[i][0], SEED[i][1], SEED[i][2], now + i, 'dish').run();
    await mark('seeded');
  }
  if (!(await marked('seeded-cafes'))) {
    const now = Date.now();
    for (let i = 0; i < SEED_CAFES.length; i++) await db.prepare(INS).bind('seedc-' + (i + 1), 'cafe', SEED_CAFES[i][0], SEED_CAFES[i][1], SEED_CAFES[i][2], now + i, 'cafe').run();
    await mark('seeded-cafes');
  }
  // One-time move to linked foods and cafés: a café row becomes kind 'cafe', and its old "what to order" text becomes real linked foods.
  if (!(await marked('linked-v1'))) {
    await db.prepare("UPDATE ideas SET kind = 'cafe' WHERE kind = 'food' AND ctype = 'cafe'").run();
    const cafes = (await db.prepare("SELECT id, place, menu FROM ideas WHERE kind = 'cafe' AND menu <> ''").all()).results;
    for (const c of cafes) {
      for (const nme of [...new Set(c.menu.split(',').map(x => clean(x, 80)).filter(Boolean))].slice(0, 8)) {
        const fid = await findOrMake(db, 'food', nme, c.place, 'Trip ideas', Date.now());
        if (fid) await db.prepare('INSERT OR IGNORE INTO ideas_links (food_id, cafe_id) VALUES (?1, ?2)').bind(fid, c.id).run();
      }
      await db.prepare("UPDATE ideas SET menu = '' WHERE id = ?1").bind(c.id).run();
    }
    await mark('linked-v1');
  }
  if (!(await marked('seeded-links'))) {
    for (const [f, c] of SEED_LINKS) await db.prepare('INSERT OR IGNORE INTO ideas_links (food_id, cafe_id) SELECT ?1, ?2 WHERE EXISTS (SELECT 1 FROM ideas WHERE id = ?3) AND EXISTS (SELECT 1 FROM ideas WHERE id = ?4)').bind(f, c, f, c).run();
    await mark('seeded-links');
  }
  READY = true;
};
const clean = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
const googleHost = h => /(^|\.)google\.[a-z.]+$|(^|\.)goo\.gl$/.test(h);
/** '' or a full https:// link (Google only for foods and cafés). Returns null when it is not acceptable. */
const checkLink = (u, kind) => { if (!u) return ''; try { const x = new URL(u); if (x.protocol !== 'https:') return null; if (kind !== 'reel' && !googleHost(x.hostname)) return null; return x.href.slice(0, 400); } catch { return null; } };
const other = k => (k === 'food' ? 'cafe' : 'food');
/** The id a food/café gets when it is created from a typed name. The page computes the same id, so offline changes can refer to it before it syncs. */
export const hid = (k, t) => { let h = 2166136261; const s = k + '|' + String(t).trim().toLowerCase(); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return 'n' + (h >>> 0).toString(16).padStart(8, '0'); };
const rows = async db => {
  const links = (await db.prepare('SELECT food_id, cafe_id FROM ideas_links').all()).results, by = {};
  for (const l of links) { (by[l.food_id] = by[l.food_id] || []).push(l.cafe_id); (by[l.cafe_id] = by[l.cafe_id] || []).push(l.food_id); }
  return (await db.prepare('SELECT id, kind, title, place, day, note, link, want, tried, owner, status, whoname, at FROM ideas ORDER BY rowid ASC').all()).results
    .map(r => ({ id: r.id, kind: r.kind, title: r.title, place: r.place, day: r.day, note: r.note, link: r.link, want: [0, 1, 2, 3].filter(i => r.want & (1 << i)), tried: !!r.tried, owner: r.owner, status: r.status, by: r.whoname, at: r.at, links: by[r.id] || [] }));
};
const count = async db => (await db.prepare('SELECT COUNT(*) AS c FROM ideas').all()).results[0].c;
/** The id of the food/café called `name` (any place, any letter case), making it when it does not exist yet. null when the list is full. */
async function findOrMake(db, kind, name, place, wn, now) {
  const n = clean(name, 80); if (!n) return null;
  const f = (await db.prepare('SELECT id FROM ideas WHERE kind = ?1 AND lower(title) = ?2 ORDER BY rowid LIMIT 1').bind(kind, n.toLowerCase()).all()).results[0];
  if (f) return f.id;
  if ((await count(db)) >= MAX_ROWS) return null;
  let id = hid(kind, n);
  if ((await db.prepare('SELECT id FROM ideas WHERE id = ?1').bind(id).all()).results.length) id = crypto.randomUUID();      // (a clash with a different name: very unlikely)
  await db.prepare("INSERT INTO ideas (id, kind, title, place, day, note, link, want, tried, owner, status, whoname, at, ctype, menu) VALUES (?1,?2,?3,?4,-1,'','',0,0,-1,'Idea',?5,?6,?7,'')").bind(id, kind, n, clean(place, 40) || 'Anywhere', wn, now, kind === 'cafe' ? 'cafe' : 'dish').run();
  return id;
}
const linkSql = (kind) => kind === 'food' ? 'food_id' : 'cafe_id';
const pairIns = (db, kind, id, oid) => db.prepare('INSERT OR IGNORE INTO ideas_links (food_id, cafe_id) VALUES (?1, ?2)').bind(kind === 'food' ? id : oid, kind === 'food' ? oid : id).run();
/** Replace an item's links with `ids` (only real items of the other kind) plus any new names. Returns an error text or ''. */
async function setLinks(db, item, ids, names, wn, now) {
  const want = new Set();
  for (const oid of (Array.isArray(ids) ? ids : []).slice(0, 40)) {
    if (typeof oid !== 'string' || oid.length > 40) continue;
    const o = (await db.prepare('SELECT id FROM ideas WHERE id = ?1 AND kind = ?2').bind(oid, other(item.kind)).all()).results[0]; if (o) want.add(o.id);
  }
  for (const nme of (Array.isArray(names) ? names : []).slice(0, 5)) { const oid = await findOrMake(db, other(item.kind), nme, item.place, wn, now); if (oid) want.add(oid); else return 'The lists are full (' + MAX_ROWS + '). Delete one first.'; }
  await db.prepare('DELETE FROM ideas_links WHERE ' + linkSql(item.kind) + ' = ?1').bind(item.id).run();
  for (const oid of want) await pairIns(db, item.kind, item.id, oid);
  return '';
}

function fields(b) {
  const kind = b.kind === 'reel' ? 'reel' : b.kind === 'food' ? 'food' : b.kind === 'cafe' ? 'cafe' : '';
  if (!kind) return { error: 'Unknown kind' };
  const title = clean(b.title, 80), place = clean(b.place, 40);
  if (!title) return { error: kind === 'reel' ? 'Say what the idea is' : kind === 'cafe' ? 'Say which café' : 'Say what we want to try' };
  if (!place) return { error: 'Pick a place' };
  const day = Number.isInteger(b.day) && b.day >= 1 && b.day <= 20 ? b.day : -1;
  const link = checkLink(clean(b.link, 420), kind);
  if (link === null) return { error: kind === 'reel' ? 'The link must start with https://' : 'The Maps link must be a Google Maps link starting with https://' };
  const want = Array.isArray(b.want) ? b.want.reduce((a, i) => (Number.isInteger(i) && i >= 0 && i <= 3 ? a | (1 << i) : a), 0) : 0;
  const owner = Number.isInteger(b.owner) && b.owner >= 0 && b.owner <= 3 ? b.owner : -1;
  const status = STATUS.includes(b.status) ? b.status : 'Idea', eat = kind !== 'reel';
  return { v: { kind, title, place, day, note: clean(b.note, 300), link, want: eat ? want : 0, tried: eat && b.tried ? 1 : 0, owner: kind === 'reel' ? owner : -1, status: kind === 'reel' ? status : 'Idea', ctype: kind === 'cafe' ? 'cafe' : 'dish' } };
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
  if (body.length > 6000) return json({ error: 'Too large' }, 413);
  let b;
  try { b = JSON.parse(body); } catch { return json({ error: 'Invalid JSON' }, 400); }
  if (!b || typeof b !== 'object') return json({ error: 'Bad request' }, 400);
  const wn = clean(b.whoname, 40), now = Date.now();
  const idOk = typeof b.id === 'string' && b.id.length > 0 && b.id.length <= 40;
  const get = id => db.prepare('SELECT id, kind, place FROM ideas WHERE id = ?1').bind(id).all().then(r => r.results[0] || null);

  if (b.op === 'delete') {
    if (!idOk) return json({ error: 'Bad id' }, 422 );
    await db.prepare('DELETE FROM ideas_links WHERE food_id = ?1 OR cafe_id = ?2').bind(b.id, b.id).run();
    await db.prepare('DELETE FROM ideas WHERE id = ?1').bind(b.id).run();
    return json({ items: await rows(db) });
  }
  if (b.op === 'link' || b.op === 'unlink') {      // one chip: add or remove a single food<->café link
    if (!idOk) return json({ error: 'Bad id' }, 422);
    if (!wn) return json({ error: 'Pick who you are first' }, 422);
    const it = await get(b.id); if (!it || it.kind === 'reel') return json({ items: await rows(db) });
    let oid = null;
    if (b.op === 'link' && !b.other) { oid = await findOrMake(db, other(it.kind), b.name, it.place, wn, now); if (!oid) return json({ error: 'Type a name, or the lists are full' }, 422); }
    else { if (typeof b.other !== 'string' || b.other.length > 40) return json({ error: 'Bad id' }, 422); const o = await get(b.other); if (!o || o.kind !== other(it.kind)) return json({ items: await rows(db) }); oid = o.id; }
    if (b.op === 'link') await pairIns(db, it.kind, it.id, oid);
    else await db.prepare('DELETE FROM ideas_links WHERE food_id = ?1 AND cafe_id = ?2').bind(it.kind === 'food' ? it.id : oid, it.kind === 'food' ? oid : it.id).run();
    await db.prepare('UPDATE ideas SET whoname = ?1, at = ?2 WHERE id = ?3').bind(wn, now, it.id).run();
    return json({ items: await rows(db) });
  }
  if (b.op === 'set') {                       // one small change: a person's "want" circle, "tried", or a reel's status
    if (!idOk) return json({ error: 'Bad id' }, 422);
    if (!wn) return json({ error: 'Pick who you are first' }, 422);
    const r = (await db.prepare('SELECT want, tried, status, kind FROM ideas WHERE id = ?1').bind(b.id).all()).results[0];
    if (!r) return json({ items: await rows(db) });
    // `on` is the wanted state (true/false), so replaying a change never flips it back; without `on` the old flip is used
    const flag = (cur, bit) => (typeof b.on === 'boolean' ? (b.on ? cur | bit : cur & ~bit) : cur ^ bit);
    if (b.field === 'want' && Number.isInteger(b.value) && b.value >= 0 && b.value <= 3 && r.kind !== 'reel') await db.prepare('UPDATE ideas SET want = ?1, whoname = ?2, at = ?3 WHERE id = ?4').bind(flag(r.want, 1 << b.value), wn, now, b.id).run();
    else if (b.field === 'tried' && r.kind !== 'reel') await db.prepare('UPDATE ideas SET tried = ?1, whoname = ?2, at = ?3 WHERE id = ?4').bind(flag(r.tried ? 1 : 0, 1), wn, now, b.id).run();
    else if (b.field === 'status' && STATUS.includes(b.value) && r.kind === 'reel') await db.prepare('UPDATE ideas SET status = ?1, whoname = ?2, at = ?3 WHERE id = ?4').bind(b.value, wn, now, b.id).run();
    else return json({ error: 'Unknown change' }, 422);
    return json({ items: await rows(db) });
  }
  if (b.op !== 'add' && b.op !== 'update') return json({ error: 'Unknown action' }, 422);
  if (!wn) return json({ error: 'Pick who you are first' }, 422);
  const f = fields(b);
  if (f.error) return json({ error: f.error }, 422);
  const v = f.v;
  let id = b.id;
  if (b.op === 'add') {
    const dup = (await db.prepare('SELECT at FROM ideas WHERE kind = ?1 AND lower(title) = ?2 AND lower(place) = ?3').bind(v.kind, v.title.toLowerCase(), v.place.toLowerCase()).all()).results[0];
    if (dup) return dup.at > now - 30000 || b.q === 1 ? json({ items: await rows(db) }) : json({ error: 'Already on the list: ' + v.title + ' (' + v.place + ')' }, 409);
    if ((await count(db)) >= MAX_ROWS) return json({ error: 'The lists are full (' + MAX_ROWS + '). Delete one first.' }, 409);
    id = /^[\w-]{8,40}$/.test(b.id || '') ? b.id : crypto.randomUUID();
    if ((await db.prepare('SELECT id FROM ideas WHERE id = ?1').bind(id).all()).results.length) return json({ items: await rows(db) });      // this phone's add arrived before: nothing to do
    await db.prepare('INSERT INTO ideas (id, kind, title, place, day, note, link, want, tried, owner, status, whoname, at, ctype, menu) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15)')
      .bind(id, v.kind, v.title, v.place, v.day, v.note, v.link, v.want, v.tried, v.owner, v.status, wn, now, v.ctype, '').run();
  } else {
    if (!idOk) return json({ error: 'Bad id' }, 422);
    const cur = await get(id); if (!cur) return json({ items: await rows(db) });
    if (cur.kind !== v.kind) return json({ error: 'That entry is a different kind' }, 422);
    await db.prepare('UPDATE ideas SET title=?1, place=?2, day=?3, note=?4, link=?5, want=?6, tried=?7, owner=?8, status=?9, whoname=?10, at=?11 WHERE id=?12')
      .bind(v.title, v.place, v.day, v.note, v.link, v.want, v.tried, v.owner, v.status, wn, now, id).run();
  }
  if (v.kind !== 'reel' && (Array.isArray(b.links) || Array.isArray(b.newLinks))) {
    const e = await setLinks(db, { id, kind: v.kind, place: v.place }, b.links, b.newLinks, wn, now);
    if (e) return json({ error: e }, 409);
  }
  return json({ items: await rows(db) });
}

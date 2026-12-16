// Replay guard for changes that were made offline. Every change a phone sends carries a unique `cid`; if the same cid arrives
// again (a lost reply, or a phone retrying after a weak signal) the change is not applied twice, the current list is returned.
let READY = false;
const ensure = async db => {
  if (READY) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS applied_changes (cid TEXT PRIMARY KEY, at INTEGER NOT NULL)').run();
  READY = true;
};
export const cidOf = b => (b && typeof b.cid === 'string' && /^[\w-]{8,60}$/.test(b.cid) ? b.cid : '');
export async function withCid(handler, request, env) {
  if (request.method !== 'POST' || !env.TICKS) return handler(request, env);
  let b = null;
  try { b = JSON.parse(await request.clone().text()); } catch { /* the handler reports bad JSON itself */ }
  const cid = cidOf(b);
  if (!cid) return handler(request, env);
  const db = env.TICKS;
  await ensure(db);
  const seen = (await db.prepare('SELECT cid FROM applied_changes WHERE cid = ?1').bind(cid).all()).results.length > 0;
  if (seen) return handler(new Request(request.url, { method: 'GET' }), env);       // already applied: just return the current list
  const res = await handler(request, env);
  if (res.ok) {
    const now = Date.now();
    await db.prepare('INSERT OR IGNORE INTO applied_changes (cid, at) VALUES (?1, ?2)').bind(cid, now).run();
    await db.prepare('DELETE FROM applied_changes WHERE at < ?1').bind(now - 14 * 86400000).run();   // keep two weeks
  }
  return res;
}

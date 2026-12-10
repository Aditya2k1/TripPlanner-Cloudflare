// Shared helpers for the Pages Functions: Cloudflare Access verification, validation, PNR masking.

export const json = (body, status = 200, extra = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...extra },
  });

/* ---------- Cloudflare Access JWT verification (fails closed if not configured) ---------- */
const b64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), c => c.charCodeAt(0));
const dec = s => JSON.parse(new TextDecoder().decode(b64u(s)));
let CERTS = { at: 0, keys: [] };

async function accessKeys(team) {
  if (Date.now() - CERTS.at < 10 * 60 * 1000 && CERTS.keys.length) return CERTS.keys;
  const r = await fetch(`https://${team}/cdn-cgi/access/certs`);
  if (!r.ok) throw new Error('certs ' + r.status);
  CERTS = { at: Date.now(), keys: (await r.json()).keys || [] };
  return CERTS.keys;
}

const cookie = (req, name) => {
  const m = (req.headers.get('cookie') || '').match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)'));
  return m ? m[1] : '';
};

/** Returns the signed-in admin's email, or null. Needs env ACCESS_TEAM_DOMAIN, ACCESS_AUD and ADMIN_EMAILS. */
export async function verifyAdmin(req, env) {
  const team = (env.ACCESS_TEAM_DOMAIN || '').trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const aud = (env.ACCESS_AUD || '').trim();
  const allow = (env.ADMIN_EMAILS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  if (!team || !aud || !allow.length) return null;
  const tok = req.headers.get('cf-access-jwt-assertion') || cookie(req, 'CF_Authorization');
  const parts = tok.split('.');
  if (parts.length !== 3) return null;
  try {
    const h = dec(parts[0]), p = dec(parts[1]);
    if (h.alg !== 'RS256') return null;
    const jwk = (await accessKeys(team)).find(k => k.kid === h.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64u(parts[2]), new TextEncoder().encode(parts[0] + '.' + parts[1]));
    if (!ok) return null;
    const now = Date.now() / 1000;
    if (!(p.exp > now) || (p.nbf && p.nbf > now + 60)) return null;
    if (p.iss !== `https://${team}`) return null;
    if (!(Array.isArray(p.aud) ? p.aud : [p.aud]).includes(aud)) return null;
    const email = String(p.email || '').toLowerCase();
    return email && allow.includes(email) ? email : null;
  } catch {
    return null;
  }
}

/* ---------- validation: plain JSON only, size and shape limits ---------- */
const DATE = /^\d{4}-\d{2}-\d{2}$/;
function plain(v, depth = 0) {
  if (depth > 8) return false;
  if (v === null || typeof v === 'number' || typeof v === 'boolean') return Number.isFinite(v) || typeof v !== 'number';
  if (typeof v === 'string') return v.length <= 600;
  if (Array.isArray(v)) return v.length <= 60 && v.every(x => plain(x, depth + 1));
  if (typeof v === 'object') {
    const k = Object.keys(v);
    return k.length <= 60 && k.every(x => x.length <= 40 && !['__proto__', 'constructor', 'prototype'].includes(x) && plain(v[x], depth + 1));
  }
  return false;
}

/** Returns an error message, or '' when the trip is valid. */
export function validateTrip(d, travelersCount = 4) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return 'Trip must be an object';
  if (!plain(d)) return 'Only plain text/number values, max 600 characters each';
  if (!Array.isArray(d.travelers) || d.travelers.length !== travelersCount) return `Exactly ${travelersCount} travelers are needed (the pages draw ${travelersCount} figures)`;
  for (const t of d.travelers) {
    if (!t || typeof t.name !== 'string' || !t.name.trim() || t.name.length > 40) return 'Each traveler needs a name (max 40 characters)';
    if (!Array.isArray(t.legs) || t.legs.length < 1 || t.legs.length > 4) return `${t.name}: 1 to 4 journey legs`;
    for (const l of t.legs) {
      if (!l || (l.t !== 'train' && l.t !== 'road')) return `${t.name}: each leg must be a train or road leg`;
      for (const f of ['date', 'adate']) if (l[f] && !DATE.test(l[f])) return `${t.name}: ${f} must be YYYY-MM-DD`;
      for (const f of ['dep', 'arr']) if (l[f] && !/^\d{1,2}:\d{2}$/.test(l[f])) return `${t.name}: ${f} must be HH:MM`;
      if (l.km !== undefined && l.km !== '' && !(Number(l.km) >= 0 && Number(l.km) < 10000)) return `${t.name}: km must be a number`;
    }
    /* the way home (optional): up to 2 train legs, same shape as the outbound ones. An empty list means "use the built-in tickets" */
    if (t.ret !== undefined) {
      if (!Array.isArray(t.ret) || t.ret.length > 2) return `${t.name}: return trains must be a list of at most 2`;
      for (const l of t.ret) {
        if (!l || l.t !== 'train') return `${t.name}: each return leg must be a train`;
        for (const f of ['date', 'adate']) if (l[f] && !DATE.test(l[f])) return `${t.name} (return): ${f} must be YYYY-MM-DD`;
        for (const f of ['dep', 'arr']) if (l[f] && !/^\d{1,2}:\d{2}$/.test(l[f])) return `${t.name} (return): ${f} must be HH:MM`;
      }
    }
  }
  if (!Array.isArray(d.days) || d.days.length < 1) return 'Days are missing';
  for (const x of d.days) if (!x || typeof x.title !== 'string' || !Array.isArray(x.stops) || !x.stops.every(s => Array.isArray(s) && s.length === 3 && s.every(v => typeof v === 'string'))) return 'Each day needs a title and stops of [icon, name, note]';
  if (!Array.isArray(d.stays)) return 'Stays are missing';
  for (const s of d.stays) if (!s || !DATE.test(s.in || '') || !DATE.test(s.out || '') || !Array.isArray(s.hotels)) return 'Each stay needs check-in/out (YYYY-MM-DD) and hotels';
  if (!d.meet || typeof d.meet.name !== 'string') return 'Meeting point is missing';
  return '';
}

/* ---------- public view: full PNRs unless MASK_PNR is "true" ---------- */
export function publicView(d, env) {
  const c = JSON.parse(JSON.stringify(d));
  delete c.updatedBy;
  if (String(env.MASK_PNR || '').toLowerCase() !== 'true') return c;
  for (const t of c.travelers || []) for (const l of [...(t.legs || []), ...(t.ret || [])]) if (l.pnr && String(l.pnr).length > 5) { const p = String(l.pnr); l.pnr = p.slice(0, 3) + '•'.repeat(p.length - 5) + p.slice(-2); }
  delete c.updatedBy;
  return c;
}

// Build command for both Workers: fills the KV namespace ID (TRIP_KV_ID) and, optionally, the D1 database ID
// (TRIP_D1_ID) into the wrangler configs, so the repo files stay identical to the zip.
import fs from 'node:fs';
const kv = (process.env.TRIP_KV_ID || '').trim(), d1 = (process.env.TRIP_D1_ID || '').trim();
if (!/^[0-9a-f]{32}$/i.test(kv)) {
  console.error('TRIP_KV_ID is missing or not a KV namespace ID. Add it under Worker -> Settings -> Builds -> Variables and secrets.');
  process.exit(1);
}
const d1ok = /^[0-9a-f-]{36}$/i.test(d1);
for (const f of ['wrangler.jsonc', 'wrangler.admin.jsonc']) {
  let s = fs.readFileSync(f, 'utf8').replace('PASTE_YOUR_TRIP_DATA_NAMESPACE_ID_HERE', kv);
  s = d1ok ? s.replace('PASTE_YOUR_TRIP_TICKS_DATABASE_ID_HERE', d1) : s.replace(/^\s*"d1_databases".*\n/m, '');
  fs.writeFileSync(f, s);
}
console.log('KV namespace ' + kv.slice(0, 6) + '… bound as TRIP; shared ticks ' + (d1ok ? 'ON (D1 ' + d1.slice(0, 8) + '…)' : 'OFF (no TRIP_D1_ID; ticks stay on each phone)'));

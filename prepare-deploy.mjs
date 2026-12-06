// Runs as the Cloudflare build command: puts the KV namespace ID (build variable TRIP_KV_ID) into wrangler.jsonc.
// Keeps the repo files identical to the zip, so updates are a plain drag-and-drop.
import fs from 'node:fs';
const id = (process.env.TRIP_KV_ID || '').trim();
if (!/^[0-9a-f]{32}$/i.test(id)) {
  console.error('TRIP_KV_ID is missing or not a KV namespace ID. Add it under Worker -> Settings -> Builds -> Variables and secrets.');
  process.exit(1);
}
const f = 'wrangler.jsonc', s = fs.readFileSync(f, 'utf8');
fs.writeFileSync(f, s.replace('PASTE_YOUR_TRIP_DATA_NAMESPACE_ID_HERE', id));
console.log('wrangler.jsonc: TRIP bound to KV namespace ' + id.slice(0, 6) + '…');

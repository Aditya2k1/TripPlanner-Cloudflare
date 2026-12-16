// Public Worker (anyone with the link): Moods, Map Quest, trip data, shared ticks, the cab list, the packing list, the bus details, the stays, the split-expenses link the archive switch and the foods and reels lists. No admin routes here.
import { publicTrip } from './lib/api.js';
import { handleTicks } from './lib/ticks.js';
import { handleCabs } from './lib/cabs.js';
import { handlePacking } from './lib/packing.js';
import { handleBus } from './lib/bus.js';
import { handleStays } from './lib/stays.js';
import { handleSplit } from './lib/split.js';
import { handleArchive } from './lib/archive.js';
import { handleIdeas } from './lib/ideas.js';
import { json } from './lib/trip.js';
import { withCid } from './lib/cid.js';

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/trip') return request.method === 'GET' ? publicTrip({ request, env }) : json({ error: 'Method not allowed' }, 405, { allow: 'GET' });
    if (pathname === '/api/ticks') return withCid(handleTicks, request, env);
    if (pathname === '/api/cabs') return withCid(handleCabs, request, env);
    if (pathname === '/api/packing') return withCid(handlePacking, request, env);
    if (pathname === '/api/bus') return handleBus(request, env);
    if (pathname === '/api/stays') return handleStays(request, env);
    if (pathname === '/api/split') return handleSplit(request, env);
    if (pathname === '/api/archive') return handleArchive(request, env);
    if (pathname === '/api/ideas') return withCid(handleIdeas, request, env);
    if (pathname.startsWith('/api/')) return json({ error: 'Not found' }, 404);
    return env.ASSETS.fetch(request);
  },
};

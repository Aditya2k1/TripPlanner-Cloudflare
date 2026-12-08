// Public Worker (anyone with the link): Moods, Map Quest, trip data, shared ticks and the cab list. No admin routes here.
import { publicTrip } from './lib/api.js';
import { handleTicks } from './lib/ticks.js';
import { handleCabs } from './lib/cabs.js';
import { json } from './lib/trip.js';

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/trip') return request.method === 'GET' ? publicTrip({ request, env }) : json({ error: 'Method not allowed' }, 405, { allow: 'GET' });
    if (pathname === '/api/ticks') return handleTicks(request, env);
    if (pathname === '/api/cabs') return handleCabs(request, env);
    if (pathname.startsWith('/api/')) return json({ error: 'Not found' }, 404);
    return env.ASSETS.fetch(request);
  },
};

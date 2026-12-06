// Worker entry: serves the pages from ./public and runs the two API routes (the handlers live in functions/ and lib/).
import { onRequestGet as publicTrip } from './functions/api/trip.js';
import { onRequest as adminTrip } from './functions/api/admin/trip.js';
import { json } from './lib/trip.js';

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/trip') return request.method === 'GET' ? publicTrip({ request, env }) : json({ error: 'Method not allowed' }, 405, { allow: 'GET' });
    if (pathname === '/api/admin/trip') return adminTrip({ request, env });
    if (pathname.startsWith('/api/')) return json({ error: 'Not found' }, 404);
    return env.ASSETS.fetch(request);
  },
};

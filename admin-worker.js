// Admin Worker: the whole Worker sits behind Cloudflare Access (your email only); the API re-checks the login.
import { adminTrip } from './lib/api.js';
import { json } from './lib/trip.js';

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/admin/trip') return adminTrip({ request, env });
    if (pathname.startsWith('/api/')) return json({ error: 'Not found' }, 404);
    return env.ASSETS.fetch(request);
  },
};

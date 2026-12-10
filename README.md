<div align="center">

# 🏔️ Manali · Kasol · Jibhi · Shoja

**Four friends · three trains · one bus · six days in the Himachal snow · January 2027**

*An illustrated, mobile-first trip planner. No photos, every mountain drawn in code.*

`Moods` 🌄 · `Map Quest` 🗺️ · `Admin` 🔐

</div>

---

## ✨ What's inside

| | |
|---|---|
| 🚆 **Night-train intro** | Three trains roll through the dark toward Kashmere Gate, Delhi, where everyone meets |
| 🌄 **Moods** | The trip as a scrolling illustrated story. Pastel Frost, Golden Hour or Sunrise |
| 🗺️ **Map Quest** | A board-game map. Tap a day and the tempo traveller drives the route |
| 🧍 **Our journeys** | Each friend's train, PNR, berth and status (CNF → Yet to board → Boarded → Reached, from the timetable) |
| ✅ **Shared ticks** | Tick a stop and everyone sees it, with your initial, within seconds |
| 🚕 **Cab shortlist** | A shared list of drivers (name, phone, source, link, status). Mark one Finalised and their name and number show on every day |
| 🚌 **Bus details** | Pencil on the "Delhi → Manali, together" card edits operator, bay, times and the driver's number; shared through `/api/bus`, one step of Undo |
| 🏠 **Way home** | "Getting home" block on the last day (shared bus pencil + a ticket per person) and a Going / Coming back switch in each traveler's panel |
| 🏨 **Hotels** | Pencil on "Where we stay": edit places, dates, hotels, optional Google Maps link; every day updates |
| 🎒 **Trip tools** | One compact card with a packing list and a cab-driver list, each opening as a sheet over the page |
| 🎒 **Packing list** | A shared checklist: choose who brings each item (one person, several or all four) and everyone ticks their own circle |
| 🏨 **Stays** | Hotels per night, one tap to Google Maps |
| 🦅 **Bird's-eye switch** | Moods tilts flat into the map; Map Quest dives into the Manali pin |
| 🔐 **Admin page** | Edit trains, bus, hotels and stops; saving updates both pages for everyone |

## 🧭 The route

```
Bengaluru ─┐
Vadodara ──┼─🚆─▶ Delhi (Kashmere Gate) ─🚌─▶ Manali ▶ Solang ▶ Sissu ▶ Kasol ▶ Tosh ▶ Jibhi ▶ Shoja ▶ Jalori Pass
Kolkata ───┘
```

| Day | Date | Plan |
|---|---|---|
| 1 | Mon 11 Jan | Manali: Hadimba Temple, Tibetan Monastery, Sethan, Mall Road |
| 2 | Tue 12 Jan | Solang Valley, Atal Tunnel to Sissu, Vashisht |
| 3 | Wed 13 Jan | Manali → Kasol via Manikaran |
| 4 | Thu 14 Jan | Tosh, then the drive to Jibhi |
| 5 | Fri 15 Jan | Jibhi & Shoja, Jalori Pass |
| 6 | Sat 16 Jan | Jibhi market, then homeward |

## 🏗️ How it's built

```
public/            Moods (index.html) + Map Quest, one self-contained file each
admin/             the admin page (its own Worker, behind Cloudflare Access)
lib/               server code: trip data, admin login check, shared ticks
worker.js          public Worker: pages + /api/trip + /api/ticks
admin-worker.js    admin Worker: admin page + /api/admin/trip
wrangler*.jsonc    Worker settings (IDs are filled in at build time)
prepare-deploy.mjs build step that inserts the KV / D1 IDs
```

- **Hosting:** two Cloudflare Workers on the free plan
- **Data:** Workers KV for the trip details, D1 (SQLite) for ticks
- **Login:** Cloudflare Access (email + one-time PIN) on the admin Worker only
- **Pages:** plain HTML, CSS and JS, with SVG illustrations generated in code. No framework, no build step, no tracking
- **Fallback:** every page works without the server, using the trip copy built into it

## 🚀 Updating

Upload the new files over the old ones and commit. Both Workers rebuild on their own.
Trip details are edited on the admin page, not in this repo.

## 🔒 Privacy

The public pages show the group's train details, so the link is shared only within the group.
Search engines are asked not to index the site. Nothing is tracked. The only things stored are the trip details and the ticks.

<div align="center">

*Made for four friends and a lot of snow.* ❄️

</div>

// Trip admin: edits the shared trip data that Moods and Map Quest load from /api/trip.
// All rendering uses textContent/value (never innerHTML) so saved text can't inject markup.
(() => {
  'use strict';
  const API = '/api/admin/trip';
  const $ = s => document.querySelector(s);
  let D = null, dirty = false;

  /* ---------- tiny DOM helpers ---------- */
  const el = (tag, props = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'on') for (const [ev, f] of Object.entries(v)) e.addEventListener(ev, f);
      else if (k === 'text') e.textContent = v;
      else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat()) if (c != null) e.append(c);
    return e;
  };
  const toast = (t, cls = '') => { const m = $('#msg'); m.textContent = t; m.className = 'on ' + cls; clearTimeout(toast.t); toast.t = setTimeout(() => (m.className = ''), 4200); };
  const mark = () => { dirty = true; $('#dirty').hidden = false; $('#save').disabled = false; };
  const clean = () => { dirty = false; $('#dirty').hidden = true; $('#save').disabled = true; };
  addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  /* bound input: reads/writes obj[key] */
  const field = (label, obj, key, o = {}) => {
    const tag = o.type === 'area' ? 'textarea' : o.type === 'select' ? 'select' : 'input';
    const i = el(tag, { type: tag === 'input' ? (o.type || 'text') : undefined, placeholder: o.ph || '', maxlength: 600, inputmode: o.mode });
    if (tag === 'select') for (const v of o.options) i.append(el('option', { value: v, text: v }));
    i.value = obj[key] ?? '';
    i.addEventListener('input', () => { obj[key] = o.num ? (i.value === '' ? '' : Number(i.value)) : i.value; mark(); o.after && o.after(); });
    return el('label', {}, label, i);
  };
  const lines = (label, obj, key, ph) => {
    const i = el('textarea', { placeholder: ph || '' });
    i.value = (obj[key] || []).join('\n');
    i.addEventListener('input', () => { obj[key] = i.value.split('\n').map(s => s.trim()).filter(Boolean); mark(); });
    return el('label', {}, label, i);
  };
  const btn = (text, f, cls = 'sm') => el('button', { class: cls, type: 'button', text, on: { click: f } });
  const section = (title, sub, ...kids) => el('section', {}, el('h2', { text: title }), sub ? el('p', { class: 'sub', text: sub }) : null, ...kids);

  /* ---------- sections ---------- */
  function general() {
    return section('Trip', 'Shown in headings and the intro.',
      el('div', { class: 'grid' },
        field('Title', D, 'title'), field('Period', D, 'period', { ph: 'January 2027' }),
        field('First day in the hills', D, 'start', { type: 'date' }),
        field('Pickup (first day)', D, 'pickup'), field('Drop (last day)', D, 'drop')));
  }
  function meetBus() {
    D.meet = D.meet || {}; D.bus = D.bus || {};
    return section('Meeting point and bus', 'Everyone travels on their own until the meeting point; from there the bus is shared.',
      el('div', { class: 'grid' },
        field('Meeting point', D.meet, 'name'), field('City', D.meet, 'city'),
        field('Maps search text', D.meet, 'q'), field('Note under the meeting point', D.meet, 'note')),
      el('div', { class: 'box' }, el('h3', { text: 'Delhi → hills bus' }),
        el('p', { text: 'Bus details are now edited on the site itself: tap the pencil on the "Delhi → Manali, together" card. Whatever is saved there is what everyone sees. The older values saved here are only used until the first edit on the site.' })));
  }
  const TRAIN_F = [['Train no.', 'no'], ['Train name', 'tn'], ['From station', 'from'], ['To station', 'to'], ['Departure date', 'date', 'date'], ['Departs (HH:MM)', 'dep', 'time'], ['Arrival date', 'adate', 'date'], ['Arrives (HH:MM)', 'arr', 'time'], ['PNR', 'pnr'], ['Coach · berth', 'seat'], ['Class', 'cls'], ['Platform', 'plat'], ['Rail km', 'km', 'number']];
  function legBox(t, j, redraw) {
    const l = t.legs[j], box = el('div', { class: 'box' });
    const head = el('h3', {}, `${t.isRet ? 'Return train' : 'Leg'} ${j + 1}${t.isRet ? '' : ': ' + (l.t === 'road' ? 'road' : 'train')}`,
      j > 0 ? btn('↑', () => { [t.legs[j - 1], t.legs[j]] = [t.legs[j], t.legs[j - 1]]; mark(); redraw(); }) : null,
      t.legs.length > 1 || t.isRet ? el('button', { class: 'x', type: 'button', text: 'Remove', on: { click: () => { if (confirm('Remove this leg?')) { t.legs.splice(j, 1); mark(); redraw(); } } } }) : null);
    const g = el('div', { class: 'grid' });
    if (l.t === 'road') g.append(field('Mode', l, 'mode', { type: 'select', options: ['Metro', 'Cab', 'Bus'] }), field('From', l, 'from'), field('To', l, 'to'));
    else for (const [lab, k, ty] of TRAIN_F) g.append(field(lab, l, k, { type: ty, num: ty === 'number', mode: k === 'pnr' ? 'numeric' : undefined }));
    box.append(head, g);
    return box;
  }
  function travelers() {
    const wrap = section('Travelers', 'Each person\'s own journey to the meeting point. The pages draw exactly ' + D.travelers.length + ' figures, so travelers can be edited but not added or removed.');
    const body = el('div'); wrap.append(body);
    const draw = () => {
      body.replaceChildren(...D.travelers.map((t, i) => {
        const legs = el('div');
        const redraw = () => legs.replaceChildren(...t.legs.map((_, j) => legBox(t, j, redraw)), el('div', { class: 'tools' },
          t.legs.length < 4 ? btn('+ Train leg', () => { t.legs.push({ t: 'train', from: '', to: '', no: '', tn: '', date: '', dep: '', adate: '', arr: '', pnr: '', seat: '', cls: '', plat: '', km: '', bk: 'CNF' }); mark(); redraw(); }) : null,
          t.legs.length < 4 ? btn('+ Metro / cab leg', () => { t.legs.push({ t: 'road', mode: 'Metro', from: '', to: D.meet.name }); mark(); redraw(); }) : null));
        redraw();
        /* the way home: optional list of trains. Empty = the site uses the return tickets built into it. */
        const rt = { legs: Array.isArray(t.ret) ? t.ret : (t.ret = []), isRet: true }, rlegs = el('div');
        const redrawR = () => rlegs.replaceChildren(el('h4', { text: 'Way home (Delhi to home city)' }), el('p', { class: 'hint', text: 'Leave this empty to show the return tickets built into the site. Add a train here to replace them.' }),
          ...rt.legs.map((_, j) => legBox(rt, j, redrawR)),
          rt.legs.length < 2 ? btn('+ Return train', () => { rt.legs.push({ t: 'train', from: '', to: '', no: '', tn: '', date: '', dep: '', adate: '', arr: '', pnr: '', seat: '', cls: '', plat: '', bk: 'CNF' }); mark(); redrawR(); }) : null);
        redrawR();
        return el('div', { class: 'box' }, el('h3', { text: `${i + 1}. ${t.name || 'Traveler'}` }),
          el('div', { class: 'grid' }, field('Name', t, 'name'), field('Home city', t, 'home'), field('Shares a train with', t, 'with', { ph: 'name, optional' })), legs, rlegs);
      }));
    };
    draw();
    return wrap;
  }
  function stays() {
    const wrap = section('Where we stay', 'Hotels are now edited on the site itself: tap the pencil on the "Where we stay" card. Whatever is saved there is what everyone sees. The list below is the version saved here; it shows only until the first edit on the site, and is kept as the Undo fallback.');
    wrap.append(el('div', { class: 'box' }, ...D.stays.map(s => el('p', { text: `${s.town || 'Stay'} · ${s.in || '?'} to ${s.out || '?'} · ${(s.hotels || []).map(h => (typeof h === 'string' ? h : h.n)).join(', ') || 'no hotels'}` }))));
    return wrap;
  }
  function stopRows(d) {
    const body = el('div');
    const draw = () => body.replaceChildren(...d.stops.map((s, k) => {
      const inp = (idx, ph, cls) => { const i = el('input', { value: s[idx], placeholder: ph, class: cls, maxlength: 600 }); i.value = s[idx]; i.addEventListener('input', () => { s[idx] = i.value; mark(); }); return i; };
      return el('div', { class: 'row' }, inp(0, '🛕'), inp(1, 'Stop name'), inp(2, 'Note (optional)', 'nt'),
        el('span', {}, k > 0 ? btn('↑', () => { [d.stops[k - 1], d.stops[k]] = [d.stops[k], d.stops[k - 1]]; mark(); draw(); }) : null,
          el('button', { class: 'x', type: 'button', text: '✕', title: 'Remove stop', on: { click: () => { d.stops.splice(k, 1); mark(); draw(); } } })));
    }), el('div', { class: 'tools' }, btn('+ Add stop', () => { d.stops.push(['📍', '', '']); mark(); draw(); })));
    draw();
    return body;
  }
  function days() {
    return section('Day by day', 'Map routes and altitudes stay as they are (edit them under Advanced if needed).',
      ...D.days.map(d => el('details', { class: 'box' }, el('summary', { text: `Day ${d.n}: ${d.title || ''}` }),
        el('div', { class: 'grid', style: 'margin-top:10px' },
          field('Date label', d, 'date', { ph: 'Mon · 11 Jan' }), field('Weekday', d, 'dow'), field('Title', d, 'title'),
          field('Short line', d, 'short'), field('From', d, 'from'), field('To', d, 'to'), field('Night in', d, 'night')),
        el('p', { class: 'sub', style: 'margin-top:10px', text: 'Stops (icon, name, note)' }), stopRows(d))));
  }
  function advanced() {
    const ta = el('textarea', { style: 'min-height:320px;font:12px/1.4 ui-monospace,Menlo,Consolas,monospace', spellcheck: 'false' });
    const sec = el('details', {}, el('summary', { text: 'Show the full trip data as JSON' }), el('div', { style: 'margin-top:10px' }, ta,
      el('div', { class: 'tools' }, btn('Apply JSON to the form', () => { try { const x = JSON.parse(ta.value); if (!x || !Array.isArray(x.travelers) || !Array.isArray(x.days)) throw new Error('travelers and days are required'); D = x; mark(); render(); toast('Applied. Review, then Save.'); } catch (e) { toast('Invalid JSON: ' + e.message, 'bad'); } }))));
    sec.addEventListener('toggle', () => { if (sec.open) ta.value = JSON.stringify(D, null, 2); });
    return section('Advanced', 'For anything the form doesn\'t cover (map positions, altitudes, routes).', sec);
  }

  function render() {
    D.stays = D.stays || []; D.days = D.days || [];
    $('#app').replaceChildren(general(), meetBus(), travelers(), stays(), days(), advanced(),
      el('p', { class: 'sub', text: D.updatedAt ? `Last saved ${new Date(D.updatedAt).toLocaleString()}${D.updatedBy ? ' by ' + D.updatedBy : ''}` : 'Not saved yet.' }));
  }
  function gate(title, text) {
    $('#app').replaceChildren(el('section', { id: 'gate' }, el('h2', { text: title }), el('p', { class: 'sub', style: 'margin-top:8px', text })));
  }

  /* ---------- server ---------- */
  async function load(v) {
    let r;
    try { r = await fetch(API + (v ? '?v=prev' : ''), { cache: 'no-store', credentials: 'same-origin' }); } catch { return gate('Offline', 'Could not reach the server.'); }
    if (r.status === 401 || r.status === 403) return gate('Not signed in', 'Sign in through Cloudflare Access with an email on the ADMIN_EMAILS list, then reload this page.');
    const j = await r.json().catch(() => ({}));
    if (j.admin) $('#who').textContent = 'Signed in as ' + j.admin;
    if (r.status === 404) {
      if (v) return toast('There is no previous version yet.');
      return gate('No trip saved yet', 'Click "Import JSON" and choose private/trip.seed.json from your computer, review it, then "Save for everyone".');
    }
    if (!r.ok) return gate('Error', j.error || 'Server error ' + r.status);
    D = j.trip; render();
    if (v) { mark(); toast('Previous version loaded. Save to restore it.'); } else clean();
  }
  async function save() {
    $('#save').disabled = true;
    try {
      const r = await fetch(API, { method: 'PUT', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(D) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { $('#save').disabled = false; return toast(j.error || 'Save failed (' + r.status + ')', 'bad'); }
      D.updatedAt = j.updatedAt; clean(); render();
      toast('Saved. Moods and Map Quest show it within about a minute.', 'ok');
    } catch { $('#save').disabled = false; toast('Save failed: network error', 'bad'); }
  }

  $('#save').addEventListener('click', save);
  $('#prev').addEventListener('click', () => { if (!dirty || confirm('Discard unsaved changes?')) load(true); });
  $('#dl').addEventListener('click', () => {
    if (!D) return;
    const a = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify(D, null, 2)], { type: 'application/json' })), download: 'trip-backup-' + new Date().toISOString().slice(0, 10) + '.json' });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  $('#imp').addEventListener('click', () => $('#file').click());
  $('#file').addEventListener('change', async e => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try { const x = JSON.parse(await f.text()); if (!x || !Array.isArray(x.travelers) || !Array.isArray(x.days)) throw new Error('travelers and days are required'); D = x; mark(); render(); toast('Imported. Review, then "Save for everyone".'); }
    catch (err) { toast('Not a valid trip file: ' + err.message, 'bad'); }
  });
  load();
})();

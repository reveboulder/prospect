/* REVE Boulder — Available Apartments (prospect site).
   Reads three files from this site:
     data/units.json   every apartment's public details (from REVE Office)
     data/map.json     the site map, one drawing per floor (from REVE Office)
     pricing.json      today's availability and prices, published by a
                       signed-in agent from REVE Office when they upload the
                       daily pricing sheet. Prospects can only read it.
   Prices are shown for 48 hours after the pricing they come from; after that
   the site shows availability only, with the disclaimer. A quote (the prices
   in an apartment's details) is valid for 48 hours from the hour it's given,
   rounded up (viewed at 9:27 AM: valid until 10:00 AM two days later). */
(function () {
'use strict';
const HOUR = 3600 * 1000, PRICE_HOURS = 48, QUOTE_HOURS = 48;
const OFFICE = { tel: '+13035303046', phone: '(303) 530-3046', email: 'reve@northcoastliving.com', web: 'https://www.reveboulder.com' };
const DISCLAIMER = 'Updated pricing and availability may be changed. For current details, contact the leasing office or check the <a href="https://www.reveboulder.com" target="_blank" rel="noopener">reveboulder.com</a> website.';
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const money = n => '$' + Math.round(n).toLocaleString('en-US');
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const parseIso = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
const fmtDay = d => d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const fmtWhen = d => d.toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const ord = n => ['', '1st', '2nd', '3rd', '4th'][n] || n + 'th';

let UNITS = [], BY = {}, MAP = null, PRICE = null, level = '', openUnit = '';

/* Personal link from REVE Office: …/prospect/#p=CODE. The code holds the
   apartments picked for them, the filters to start with and, if the agent
   chose to, their first name; lightly scrambled with LINK_KEY (the same key
   as in REVE Office). Nothing is stored; it lives only in the link.
   Links already sent must keep working: never change LINK_KEY or what a
   field means (new fields are fine). */
const LINK_KEY = 'reve-prospect-v1';
const LINK = (function () {
  const m = location.hash.match(/[#&]p=([A-Za-z0-9_-]+)/);
  if (!m) return null;
  try {
    const bin = atob(m[1].replace(/-/g, '+').replace(/_/g, '/')), key = new TextEncoder().encode(LINK_KEY);
    const o = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c, i) => c.charCodeAt(0) ^ key[i % key.length])));
    if (!o || o.v !== 1) return null;
    const num = v => (typeof v === 'number' && isFinite(v) ? v : null);
    return {
      name: typeof o.n === 'string' ? o.n.slice(0, 40) : '',
      picks: Array.isArray(o.a) ? o.a.filter(x => /^\d{4}$/.test(x)).slice(0, 12) : [],
      beds: Array.isArray(o.b) ? o.b.filter(x => [0, 1, 2, 3].includes(x)) : [],
      moveIn: /^\d{4}-\d{2}-\d{2}$/.test(o.mi || '') ? o.mi : '',
      max: num(o.mx), term: num(o.t), baths: num(o.ba),
      floor: /^\d$/.test(o.fl || '') ? o.fl : '', bldg: typeof o.bl === 'string' ? o.bl.slice(0, 20) : '',
      plan: typeof o.fp === 'string' ? o.fp.slice(0, 12) : '', sqft: num(o.sq)
    };
  } catch (e) { return null; }
})();
const PICKS = new Set(LINK ? LINK.picks : []);
const OPEN_DAYS = new Set();   // busy days opened with "+N more"
const F = { beds: 'all', moveIn: '', term: '', max: '', baths: '', floor: '', bldg: '', plan: '', view: '', sqft: '' };

/* ---------- data ---------- */
const getJson = (url, fresh) => fetch(url + (fresh ? '?t=' + Date.now() : ''), { cache: fresh ? 'no-store' : 'default' }).then(r => r.ok ? r.json() : null).catch(() => null);
function pricedNow() { return !!(PRICE && PRICE.asOf && Date.now() < Date.parse(PRICE.asOf) + PRICE_HOURS * HOUR); }
function quoteUntil() { const t = new Date(); if (t.getMinutes() || t.getSeconds() || t.getMilliseconds()) { t.setMinutes(0, 0, 0); t.setTime(t.getTime() + HOUR); } return new Date(t.getTime() + QUOTE_HOURS * HOUR); }
const avail = () => PRICE && PRICE.units ? Object.keys(PRICE.units).filter(u => BY[u]).map(u => BY[u]) : [];
const P = u => PRICE.units[u.unit];
function beds(u) { if (/^S/i.test(u.floorplan)) return 0; const n = parseFloat(String(u.bedBath).split('/')[0]); return isNaN(n) ? 0 : Math.floor(n); }
const baths = u => parseFloat(String(u.bedBath).split('/')[1]) || 0;
const bedsLabel = n => n === 0 ? 'Studio' : n + ' Bed';
function availDate(u) { const d = parseIso(P(u).date), today = new Date(); today.setHours(0, 0, 0, 0); return !d || d < today ? today : d; }
const isNow = u => { const d = parseIso(P(u).date), t = new Date(); t.setHours(0, 0, 0, 0); return !d || d <= t; };
function rate(u) {
  const p = P(u);
  if (F.term && p.terms && p.terms[F.term]) return { price: p.terms[F.term], term: +F.term };
  return p.best && p.best.price ? p.best : null;
}
function concLabel(c) { if (!c) return ''; return c.kind === 'dollars' ? money(c.value) + ' off' : c.value + ' week' + (c.value === 1 ? '' : 's') + ' free'; }
function effective(r, c) {
  if (!r || !c) return null;
  const total = r.price * r.term, off = c.kind === 'dollars' ? c.value : (c.value / 4) * r.price;
  return Math.round((total - off) / r.term);
}

/* ---------- filters ---------- */
function matches(u, skipBeds) {
  if (PICKS.has(u.unit)) return true;   // apartments picked for them always show
  const priced = pricedNow();
  if (!skipBeds && F.beds !== 'all' && beds(u) !== +F.beds) return false;
  if (F.baths && baths(u) < +F.baths) return false;
  if (F.floor && String(u.floor) !== F.floor) return false;
  if (F.bldg && u.bldg !== F.bldg) return false;
  if (F.plan && u.floorplan !== F.plan) return false;
  if (F.view && !String(u.view || '').toLowerCase().includes(F.view.toLowerCase())) return false;
  if (F.sqft && (parseFloat(u.sqft) || 0) < +F.sqft) return false;
  if (priced && F.term && !(P(u).terms && P(u).terms[F.term])) return false;
  if (priced && F.max) { const r = rate(u); if (!r || r.price > +F.max) return false; }
  return true;
}
const shown = () => avail().filter(u => matches(u));
function fillSelect(id, values, label) {
  const el = $(id), cur = el.value;
  el.innerHTML = '<option value="">' + (el.dataset.any || 'Any') + '</option>' + values.map(v => '<option value="' + esc(v[0]) + '">' + esc(v[1]) + '</option>').join('');
  el.value = values.some(v => String(v[0]) === cur) ? cur : '';
}
function buildFilters() {
  const a = avail(), uniq = (f, sort) => [...new Set(a.map(f).filter(x => x !== '' && x != null))].sort(sort);
  $('fTerm').dataset.any = 'Best price';
  const terms = [...new Set(a.flatMap(u => Object.keys(P(u).terms || {}).map(Number)))].sort((x, y) => x - y);
  fillSelect('fTerm', terms.map(t => [t, t + ' months']));
  const top = Math.max(0, ...a.map(u => (P(u).best && P(u).best.price) || 0));
  const steps = []; for (let v = 1500; v <= Math.ceil(top / 250) * 250 + 250 && v <= 12000; v += 250) steps.push([v, 'Up to ' + money(v)]);
  if (F.max && !steps.some(s => s[0] === +F.max)) steps.push([+F.max, 'Up to ' + money(+F.max)]), steps.sort((a, b) => a[0] - b[0]);
  fillSelect('fMax', steps);
  fillSelect('fBaths', uniq(baths, (x, y) => x - y).map(b => [b, b + '+ bath' + (b > 1 ? 's' : '')]));
  fillSelect('fFloor', uniq(u => String(u.floor), (x, y) => x - y).map(f => [f, ord(+f) + ' floor']));
  fillSelect('fBldg', uniq(u => u.bldg).map(b => [b, b.replace(/^Bldg/, 'Building')]));
  fillSelect('fPlan', uniq(u => u.floorplan, (x, y) => x.localeCompare(y, undefined, { numeric: true })).map(p => [p, p]));
  const views = [...new Set(a.flatMap(u => String(u.view || '').split(/[\/,&]+/).map(s => s.trim()).filter(Boolean)))].sort();
  fillSelect('fView', views.map(v => [v, v]));
  const sq = [500, 600, 700, 800, 900, 1000, 1200, 1500, 2000];
  if (F.sqft && !sq.includes(+F.sqft)) sq.push(+F.sqft), sq.sort((a, b) => a - b);
  fillSelect('fSqft', sq.map(n => [n, n.toLocaleString('en-US') + '+ sq ft']));
  const priced = pricedNow();
  ['fTerm', 'fMax'].forEach(id => { $(id).disabled = !priced; $(id).closest('label').title = priced ? '' : 'Prices are being updated'; });
}

/* ---------- status line ---------- */
function renderPicks() {
  const box = $('picks');
  if (!LINK || (!PICKS.size && !LINK.name)) { box.hidden = true; return; }
  box.hidden = false;
  const hello = LINK.name ? '<h2>Hello, ' + esc(LINK.name) + '</h2>' : '';
  const cards = [...PICKS].map(unit => {
    const u = BY[unit]; if (!u) return '';
    const live = PRICE && PRICE.units && PRICE.units[unit];
    if (!live) return '<div class="pick gone"><b>Apt ' + esc(unit) + '</b><span>' + esc(bedsLabel(beds(u))) + ' \u00b7 ' + esc(u.floorplan) + '</span><em>No longer available</em></div>';
    const r = pricedNow() ? rate(u) : null;
    return '<button type="button" class="pick" data-unit="' + esc(unit) + '"><b>Apt ' + esc(unit) + ' <small>' + esc(u.floorplan) + '</small></b><span>' + esc(bedsLabel(beds(u))) + ' \u00b7 ' + esc(u.sqft) + ' sq ft \u00b7 ' + esc(ord(+u.floor)) + ' floor</span>'
      + '<span>' + (isNow(u) ? 'Available now' : 'Available ' + esc(fmtDay(availDate(u)))) + (r ? ' \u00b7 <strong>' + money(r.price) + '</strong>/mo' : '') + '</span></button>';
  }).join('');
  box.innerHTML = hello + (PICKS.size ? '<p class="picks-note">' + (LINK.name ? 'Here are the apartments we picked for you.' : '<b>Apartments picked for you.</b>') + ' They&rsquo;re outlined on the map and starred &#9733; on the calendar; tap one for its details and quote.</p><div class="pick-row">' + cards + '</div>' : '<p class="picks-note">Here&rsquo;s everything available at R&Ecirc;VE Boulder.</p>');
}
function renderStatus() {
  const el = $('status');
  if (!PRICE) { el.className = 'status old'; el.innerHTML = 'Availability is being updated. For current details, contact the leasing office at <a href="tel:' + OFFICE.tel + '">' + OFFICE.phone + '</a> or check the <a href="' + OFFICE.web + '" target="_blank" rel="noopener">reveboulder.com</a> website.'; return; }
  const asOf = new Date(PRICE.asOf);
  if (pricedNow()) { el.className = 'status ok'; el.innerHTML = '<b>Today&rsquo;s pricing</b> &middot; Prices as of ' + esc(fmtWhen(asOf)) + '. Tap an apartment for its details and quote.'; }
  else { el.className = 'status old'; el.innerHTML = '<b>Pricing is being updated.</b> Showing availability as of ' + esc(fmtWhen(asOf)) + '. <i>*' + DISCLAIMER + '*</i>'; }
}

/* ---------- beds quick filter ---------- */
function renderBeds() {
  const a = avail().filter(u => matches(u, true));
  const counts = {}; a.forEach(u => { const b = beds(u); counts[b] = (counts[b] || 0) + 1; });
  const opts = [['all', 'All', a.length]].concat([0, 1, 2, 3].map(b => [String(b), bedsLabel(b), counts[b] || 0]));
  $('beds').innerHTML = opts.map(([v, l, n]) => '<button type="button" class="bed' + (F.beds === v ? ' on' : '') + '" data-beds="' + v + '" aria-pressed="' + (F.beds === v) + '"' + (!n && v !== 'all' && F.beds !== v ? ' disabled' : '') + '><b>' + l + '</b><small>' + n + '<span class="av-word"> available</span></small></button>').join('');
}

/* ---------- map ---------- */
// Compass: north points 92° left of straight up on this site map (same as
// REVE Office's Custom Map).
const COMPASS = (function () {
  const cx = 1088, cy = 212, r = 30, deg = -92, rad = deg * Math.PI / 180, nx = cx + Math.sin(rad) * (r + 13), ny = cy - Math.cos(rad) * (r + 13);
  return '<g class="compass" aria-label="Compass: north"><circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="#fff" stroke="#2f2d2f" stroke-width="2"/>'
    + '<g transform="rotate(' + deg + ' ' + cx + ' ' + cy + ')"><polygon points="' + cx + ',' + (cy - r + 5) + ' ' + (cx + 8) + ',' + cy + ' ' + cx + ',' + (cy - 4) + '" fill="#de5426"/><polygon points="' + cx + ',' + (cy - r + 5) + ' ' + (cx - 8) + ',' + cy + ' ' + cx + ',' + (cy - 4) + '" fill="#b23f17"/>'
    + '<polygon points="' + cx + ',' + (cy + r - 5) + ' ' + (cx + 8) + ',' + cy + ' ' + cx + ',' + (cy + 4) + '" fill="#c9c3b8"/><polygon points="' + cx + ',' + (cy + r - 5) + ' ' + (cx - 8) + ',' + cy + ' ' + cx + ',' + (cy + 4) + '" fill="#a8a196"/></g>'
    + '<circle cx="' + cx + '" cy="' + cy + '" r="3" fill="#2f2d2f"/><text x="' + nx.toFixed(1) + '" y="' + (ny + 7).toFixed(1) + '" text-anchor="middle" font-size="19" font-weight="800" fill="#2f2d2f" stroke="#fff" stroke-width="4" paint-order="stroke">N</text></g>';
})();
// Center: fit the whole floor on screen and scroll it into view.
const topH = () => (document.querySelector('.top') || { offsetHeight: 0 }).offsetHeight;
function fitSize() {
  const svg = $('map').querySelector('svg'); if (!svg) return;
  const availH = window.innerHeight - topH() - 32, availW = $('map').clientWidth;
  svg.style.width = Math.max(260, Math.min(availW, availH * 1120 / 760)) + 'px';
}
function centerMap() {
  $('mapStage').classList.add('fit'); fitSize();
  const r = $('mapStage').getBoundingClientRect(), h = window.innerHeight - topH();
  window.scrollTo({ top: Math.max(0, window.scrollY + r.top - topH() - Math.max(8, (h - r.height) / 2)), behavior: 'smooth' });
}
function renderMap() {
  if (!MAP) return;
  const list = shown(), on = new Set(list.map(u => u.unit)), av = new Set(avail().map(u => u.unit));
  const perLevel = {}; list.forEach(u => { perLevel[u.level] = (perLevel[u.level] || 0) + 1; });
  if (!level && PICKS.size) { const pl = {}; [...PICKS].forEach(x => { if (BY[x] && av.has(x)) pl[BY[x].level] = (pl[BY[x].level] || 0) + 1; }); const best = Object.keys(pl).sort((x, y) => pl[y] - pl[x])[0]; if (best) level = String(best); }
  if (!level) level = String(Object.keys(perLevel).sort((x, y) => perLevel[y] - perLevel[x])[0] || '1');
  $('floors').innerHTML = '<span class="lbl">Floor</span>' + MAP.levels.map(l => '<button type="button" class="fl' + (l.id === level ? ' on' : '') + '" data-lv="' + l.id + '" aria-pressed="' + (l.id === level) + '" aria-label="' + esc(l.name) + '">' + esc(ord(+l.id)) + (perLevel[l.id] ? '<small>(' + perLevel[l.id] + ')</small>' : '') + '</button>').join('');
  const L = MAP.levels.find(l => l.id === level);
  $('map').innerHTML = '<svg viewBox="20 150 1120 760" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="' + esc(L.name) + ' site map">' + L.svg + COMPASS + '</svg>';
  if ($('mapStage').classList.contains('fit')) fitSize();
  $('map').querySelectorAll('[data-unit]').forEach(g => {
    const unit = g.dataset.unit, box = g.querySelector('.sitemap-unit-box'), label = g.querySelector('.sitemap-unit-label');
    g.classList.remove('clickable');
    const t = g.querySelector('title'); if (t) t.remove();
    if (!av.has(unit)) return;
    box.classList.remove('unavailable', 'clickable'); box.classList.add('available');
    if (label) label.classList.add('on-available');
    if (!on.has(unit)) box.classList.add('dim');
    if (PICKS.has(unit)) g.classList.add('picked');
    g.classList.add('clickable'); g.setAttribute('tabindex', '0'); g.setAttribute('role', 'button');
    g.setAttribute('aria-label', 'Apartment ' + unit);
    g.insertAdjacentHTML('beforeend', '<title>Apt ' + esc(unit) + ' — ' + esc(bedsLabel(beds(BY[unit]))) + ', available ' + esc(isNow(BY[unit]) ? 'now' : fmtDay(availDate(BY[unit]))) + '</title>');
  });
  $('mapNote').textContent = list.length ? 'Tap an orange apartment for details.' : (avail().length ? 'No apartments match these filters.' : '');
}

/* ---------- calendar ---------- */
function renderCalendar() {
  const box = $('cal'), list = shown();
  if (!PRICE) { box.innerHTML = '<div class="cal-empty">Move-in dates will appear here soon.</div>'; return; }
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const target = parseIso(F.moveIn);
  const byDay = {}; list.forEach(u => { const k = iso(availDate(u)); (byDay[k] = byDay[k] || []).push(u); });
  let last = new Date(today.getFullYear(), today.getMonth() + 2, 1);
  list.forEach(u => { const d = availDate(u); if (d > last) last = d; });
  if (target && target > last) last = target;
  let html = '';
  for (let m = new Date(today.getFullYear(), today.getMonth(), 1); m <= last; m = new Date(m.getFullYear(), m.getMonth() + 1, 1)) {
    const y = m.getFullYear(), mo = m.getMonth(), days = new Date(y, mo + 1, 0).getDate();
    const inMonth = list.filter(u => { const d = availDate(u); return d.getFullYear() === y && d.getMonth() === mo; }).length;
    html += '<section class="month"><div class="m-head"><h2>' + esc(m.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })) + ' <small>' + inMonth + ' available</small></h2><div class="dow" aria-hidden="true"><span>Sun</span><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span></div></div><div class="grid">';
    for (let i = 0; i < m.getDay(); i++) html += '<div class="day blank"></div>';
    for (let d = 1; d <= days; d++) {
      const date = new Date(y, mo, d), k = iso(date), us = (byDay[k] || []).sort((a, b) => (PICKS.has(b.unit) - PICKS.has(a.unit)) || a.unit.localeCompare(b.unit, undefined, { numeric: true }));
      const cls = ['day', date < today ? 'past' : '', +date === +today ? 'today' : '', target && +date === +target ? 'target' : ''].filter(Boolean).join(' ');
      const cap = Math.max(window.matchMedia('(max-width: 700px)').matches ? 2 : 3, us.filter(u => PICKS.has(u.unit)).length), open = OPEN_DAYS.has(k) || us.length <= cap + 1;
      const list = open ? us : us.slice(0, cap);
      html += '<div class="' + cls + '" id="d-' + k + '"><div class="n">' + d + '</div>' + list.map(pill).join('')
        + (open ? (us.length > cap + 1 ? '<button type="button" class="more" data-less="' + k + '">Show less</button>' : '') : '<button type="button" class="more" data-more="' + k + '">+' + (us.length - cap) + ' more</button>') + '</div>';
    }
    html += '</div></section>';
  }
  box.innerHTML = html;
  $('count').innerHTML = '<b>' + list.length + '</b> of ' + avail().length + ' available apartments';
}
function pill(u) {
  const r = pricedNow() ? rate(u) : null;
  return '<button type="button" class="pill' + (PICKS.has(u.unit) ? ' picked' : '') + '" data-unit="' + esc(u.unit) + '"><b>' + (PICKS.has(u.unit) ? '&#9733; ' : '') + 'Apt ' + esc(u.unit) + '</b><span>' + esc(bedsLabel(beds(u))) + (r ? ' · ' + money(r.price) : '') + (isNow(u) ? ' · <em class="now">Now</em>' : '') + '</span></button>';
}
function scrollToDay(k) {
  const el = $('d-' + k); if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// The apartment's own application link, with its move-in date (the
// available date, or today if it's available now).
// The unit a video tour shows, read from its file name ("A5-4241.mov" ->
// 4241, "A5-3-204-1.mp4" -> 3204); '' when the name carries no unit number.
function videoUnit(link) {
  let f = String(link || '').split(/[?#]/)[0].split('/').pop();
  try { f = decodeURIComponent(f); } catch (e) {}
  const found = [...f.matchAll(/(?<!\d)(\d)-(\d{3})(?!\d)|(?<!\d)(\d{4})(?!\d)/g)].map(m => m[3] || m[1] + m[2]).filter(n => BY[n]);
  return found.length ? found[found.length - 1] : '';
}
function applyUrl(u) {
  if (!/[?&]UnitID=/.test(u.apply) || /[?&]MoveInDate=/.test(u.apply)) return u.apply;
  const d = availDate(u);
  return u.apply + '&MoveInDate=' + (d.getMonth() + 1) + '/' + d.getDate() + '/' + d.getFullYear();
}
/* ---------- apartment details (the quote) ---------- */
function showUnit(unit) {
  const u = BY[unit]; if (!u || !PRICE || !PRICE.units[unit]) return;
  openUnit = unit;
  const p = P(u), priced = pricedNow(), r = priced ? rate(u) : null, c = priced ? p.conc : null, eff = effective(r, c);
  const img = u.img ? 'floorplans/' + encodeURIComponent(u.img) + '.jpg' : '';
  const when = isNow(u) ? 'Now' : fmtDay(availDate(u));
  const terms = priced && p.terms ? Object.keys(p.terms).map(Number).sort((a, b) => a - b) : [];
  const facts = [['Available', when], ['Layout', u.bedBath.replace(/\s*\/\s*/, ' bed / ') + ' bath' + (beds(u) === 0 ? ' (studio)' : '')], ['Size', Number(u.sqft).toLocaleString('en-US') + ' sq ft'], ['Floor', ord(+u.floor) + ' floor · ' + u.bldg.replace(/^Bldg/, 'Building')], ['View', u.view || '—'], ['Address', u.address]];
  const subject = encodeURIComponent('Tour request – Apt ' + unit);
  $('unitBody').innerHTML = '<div class="u-head"><div><h2 id="uTitle">Apt ' + esc(unit) + ' <span style="color:var(--soft);font-weight:600">' + esc(u.floorplan) + '</span></h2><p>' + esc(bedsLabel(beds(u))) + ' · ' + esc(u.sqft) + ' sq ft · ' + esc(ord(+u.floor)) + ' floor</p></div><button type="button" class="x" data-close aria-label="Close">&times;</button></div>'
    + '<div class="u-grid"><div class="u-plan">' + (img ? '<a href="' + esc(img) + '" target="_blank" rel="noopener"><img src="' + esc(img) + '" alt="Floor plan ' + esc(u.floorplan) + '"></a><a href="' + esc(img) + '" target="_blank" rel="noopener">Open floor plan full size</a>' : '<p class="asof">Floor plan available from the leasing office.</p>') + '</div>'
    + '<div><dl class="u-facts">' + facts.map(([k, v]) => '<dt>' + esc(k) + '</dt><dd>' + esc(v) + '</dd>').join('') + '</dl>'
    + (r ? '<div class="price"><div class="big">' + money(r.price) + ' <small>/ month · ' + r.term + '-month lease</small></div>'
        + (c ? '<span class="conc">' + esc(concLabel(c)) + '</span>' + (eff ? '<div class="eff">About ' + money(eff) + '/month on average with the special</div>' : '') : '')
        + (terms.length > 1 ? '<table class="terms" aria-label="Rent by lease term">' + terms.map(t => '<tr class="' + (t === r.term ? 'on' : '') + '"><td>' + t + ' months</td><td>' + money(p.terms[t]) + '</td></tr>').join('') + '</table>' : '')
        + '<p class="valid">Quote valid until ' + esc(fmtWhen(quoteUntil())) + '</p><p class="asof">Based on pricing as of ' + esc(fmtWhen(new Date(PRICE.asOf))) + '.</p></div>'
      : '<p class="disclaim">*' + DISCLAIMER + '*</p>')
    + '<div class="acts">' + (u.apply ? '<a class="btn primary" href="' + esc(applyUrl(u)) + '" target="_blank" rel="noopener">Apply</a>' : '')
    + (/^https:\/\//i.test(u.video || '') ? (vu => '<a class="btn btn-video" href="' + esc(u.video) + '" target="_blank" rel="noopener"' + (vu ? ' title="Video of apartment ' + esc(vu) + (vu === u.unit ? '' : ', the same floor plan') + '"' : '') + '><span>Video Tour' + (vu ? '<small>' + (vu === u.unit ? '' : '*') + esc(vu) + '</small>' : '') + '</span></a>')(videoUnit(u.video)) : '')
    + '<a class="btn" href="mailto:' + OFFICE.email + '?subject=' + subject + '">Request a tour</a><a class="btn" href="tel:' + OFFICE.tel + '">Call</a>'
    + '<button type="button" class="btn" data-onmap="' + esc(unit) + '">Show on map</button></div></div></div>';
  const dlg = $('unit');
  if (!dlg.open) dlg.showModal();
}

/* ---------- render all ---------- */
function render() { renderPicks(); renderStatus(); renderBeds(); renderMap(); renderCalendar(); }

/* ---------- events ---------- */
document.addEventListener('click', e => {
  const b = e.target.closest('[data-beds]'); if (b) { F.beds = b.dataset.beds; render(); return; }
  const lv = e.target.closest('[data-lv]'); if (lv) { level = lv.dataset.lv; renderMap(); return; }
  const mo = e.target.closest('[data-more]'); if (mo) { OPEN_DAYS.add(mo.dataset.more); renderCalendar(); return; }
  const le = e.target.closest('[data-less]'); if (le) { OPEN_DAYS.delete(le.dataset.less); renderCalendar(); return; }
  if (e.target.closest('#centerBtn')) { centerMap(); return; }
  const p = e.target.closest('.pill[data-unit], .pick[data-unit]'); if (p) { showUnit(p.dataset.unit); return; }
  const g = e.target.closest('#map [data-unit]'); if (g && g.querySelector('.available')) { showUnit(g.dataset.unit); return; }
  if (e.target.closest('[data-close]') || e.target === $('unit')) { $('unit').close(); return; }
  const om = e.target.closest('[data-onmap]');
  if (om) {
    const u = BY[om.dataset.onmap]; $('unit').close();
    level = String(u.level); renderMap();
    const g = $('map').querySelector('[data-unit="' + CSS.escape(u.unit) + '"]');
    $('map').scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (g) { g.classList.add('flash'); setTimeout(() => g.classList.remove('flash'), 2500); }
  }
});
window.addEventListener('resize', () => { if ($('mapStage').classList.contains('fit')) fitSize(); document.documentElement.style.setProperty('--top-h', topH() + 'px'); });
$('map').addEventListener('keydown', e => { const g = e.target.closest('[data-unit]'); if (g && (e.key === 'Enter' || e.key === ' ') && g.querySelector('.available')) { e.preventDefault(); showUnit(g.dataset.unit); } });
$('unit').addEventListener('close', () => { openUnit = ''; });
const bind = (id, key) => $(id).addEventListener('change', () => { F[key] = $(id).value; render(); });
[['fTerm', 'term'], ['fMax', 'max'], ['fBaths', 'baths'], ['fFloor', 'floor'], ['fBldg', 'bldg'], ['fPlan', 'plan'], ['fView', 'view'], ['fSqft', 'sqft']].forEach(([id, k]) => bind(id, k));
$('fMoveIn').addEventListener('change', () => { F.moveIn = $('fMoveIn').value; renderCalendar(); if (F.moveIn) setTimeout(() => scrollToDay(F.moveIn), 30); });
$('reset').addEventListener('click', () => {
  Object.assign(F, { beds: 'all', moveIn: '', term: '', max: '', baths: '', floor: '', bldg: '', plan: '', view: '', sqft: '' });
  document.querySelectorAll('.more select, .more input').forEach(el => { el.value = ''; });
  render();
});

/* ---------- start ---------- */
async function loadPricing() {
  const p = await getJson('pricing.json', true);
  if (p && p.v === 1 && p.units && p.asOf) PRICE = p; else if (!PRICE) PRICE = null;
}
(async function start() {
  const [units, map] = await Promise.all([getJson('data/units.json?v=2'), getJson('data/map.json')]);
  UNITS = units || []; BY = Object.fromEntries(UNITS.map(u => [u.unit, u])); MAP = map;
  await loadPricing();
  const t = new Date(); $('fMoveIn').min = iso(t);
  document.documentElement.style.setProperty('--top-h', topH() + 'px');
  if (LINK) {
    if (LINK.beds.length === 1) F.beds = String(LINK.beds[0]);
    if (LINK.moveIn && LINK.moveIn >= iso(t)) { F.moveIn = LINK.moveIn; $('fMoveIn').value = LINK.moveIn; }
    if (LINK.max) F.max = String(Math.round(LINK.max));
    if (LINK.term) F.term = String(LINK.term);
    if (LINK.baths) F.baths = String(LINK.baths);
    if (LINK.floor) F.floor = LINK.floor;
    if (LINK.bldg) F.bldg = LINK.bldg;
    if (LINK.plan) F.plan = LINK.plan;
    if (LINK.sqft) F.sqft = String(Math.round(LINK.sqft));
  }
  buildFilters();
  [['fTerm', 'term'], ['fMax', 'max'], ['fBaths', 'baths'], ['fFloor', 'floor'], ['fBldg', 'bldg'], ['fPlan', 'plan'], ['fSqft', 'sqft']].forEach(([id, k]) => { if (F[k]) { $(id).value = F[k]; if ($(id).value !== F[k]) F[k] = ''; } });
  render();
  // Today's pricing can change during the day, and prices stop showing 48
  // hours after they were published: check again every few minutes.
  let wasPriced = pricedNow();
  setInterval(async () => {
    const before = PRICE && PRICE.asOf;
    await loadPricing();
    if ((PRICE && PRICE.asOf) !== before || pricedNow() !== wasPriced) { wasPriced = pricedNow(); buildFilters(); render(); if (openUnit) showUnit(openUnit); }
  }, 5 * 60 * 1000);
  setInterval(() => { if (pricedNow() !== wasPriced) { wasPriced = pricedNow(); buildFilters(); render(); if (openUnit) showUnit(openUnit); } }, 60 * 1000);
})();
})();

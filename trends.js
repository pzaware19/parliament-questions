/* How the questions changed: state x ministry share by Lok Sabha, from data/map/map.json.gz (built by code/P11b_build_map_data.py). */
(() => {
const $ = id => document.getElementById(id), NS = 'http://www.w3.org/2000/svg', TERMS = ['16', '17', '18'], MIN_Q = 300, MIN_PANEL = 40;
const fmt = n => n.toLocaleString('en-IN'), pct = x => (100 * x).toFixed(x < 0.1 ? 1 : 0) + '%';
function el(tag, attrs, ...kids) { const n = document.createElement(tag); for (const [k, v] of Object.entries(attrs || {})) { if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v); } for (const c of kids.flat()) if (c != null && c !== false) n.append(c.nodeType ? c : document.createTextNode(c)); return n; }
function sv(tag, attrs, text) { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); if (text != null) n.textContent = text; return n; }
async function getJSON(url) { const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status); const buf = await r.arrayBuffer(), u = new Uint8Array(buf);
  if (u[0] === 0x1f && u[1] === 0x8b) return JSON.parse(await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).text()); return JSON.parse(new TextDecoder().decode(buf)); }
let M, NAT = {}, NATQ = {};
const ordn = n => n + (n === '11' || n === '12' || n === '13' ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[n.slice(-1)] || 'th');

function series(state, slug) {   // [{count, share, nat, total, exists}] for the three terms
  return TERMS.map(t => {
    const total = state === 'ALL' ? NATQ[t] : (M.data[t].states[state] || { q: 0 }).q, count = state === 'ALL' ? (NAT[t][slug] || 0) : ((M.data[t].states[state] || { m: {} }).m[slug] || 0);
    return { count, total, share: total ? count / total : 0, nat: NATQ[t] ? (NAT[t][slug] || 0) / NATQ[t] : 0, exists: (NAT[t][slug] || 0) > 0 };
  });
}
function panel(slug, s, measure, state) {
  const W = 300, H = 150, top = 22, base = 118, bh = base - top, bw = 56, gap = 30, x0 = 30;
  const vals = s.map(x => measure === 'share' ? x.share : x.count), nats = s.map(x => x.nat), mx = Math.max(...vals, ...(measure === 'share' ? nats : [0]), 1e-9);
  const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${M.ministries[slug]}: ` + s.map((x, i) => `${ordn(TERMS[i])} Lok Sabha ${x.exists ? (measure === 'share' ? pct(x.share) : fmt(x.count)) : 'ministry did not exist'}`).join(', ') });
  s.forEach((x, i) => {
    const bx = x0 + i * (bw + gap), faded = x.total < MIN_Q && state !== 'ALL';
    if (!x.exists) { svg.append(sv('text', { x: bx + bw / 2, y: base - 30, 'text-anchor': 'middle', class: 'lbl' }, 'not a'), sv('text', { x: bx + bw / 2, y: base - 16, 'text-anchor': 'middle', class: 'lbl' }, 'ministry')); }
    else {
      const h = Math.max(1.5, bh * vals[i] / mx), r = sv('rect', { x: bx, y: base - h, width: bw, height: h, class: 'bar' + (faded ? ' faded' : '') }); r.append(sv('title', {}, `${ordn(TERMS[i])} Lok Sabha: ${fmt(x.count)} of ${fmt(x.total)} questions (${pct(x.share)}); all India ${pct(x.nat)}`)); svg.append(r);
      svg.append(sv('text', { x: bx + bw / 2, y: base - h - 4, 'text-anchor': 'middle', class: 'val' }, measure === 'share' ? pct(x.share) : fmt(x.count)));
      if (measure === 'share') { const ty = base - bh * x.nat / mx; svg.append(sv('line', { x1: bx - 5, x2: bx + bw + 5, y1: ty, y2: ty, class: 'tick' })); }
    }
    svg.append(sv('text', { x: bx + bw / 2, y: base + 16, 'text-anchor': 'middle', class: 'lbl' }, ordn(TERMS[i])));
  });
  svg.append(sv('line', { x1: x0 - 8, x2: W - 10, y1: base, y2: base, class: 'axis' }));
  return svg;
}
function change(s) { const a = s[0], c = s[2]; return a.exists && c.exists ? c.share - a.share : null; }
function render() {
  const state = $('state').value, measure = $('measure').value, order = $('order').value, label = state === 'ALL' ? 'India' : state;
  const tot = TERMS.map(t => state === 'ALL' ? NATQ[t] : (M.data[t].states[state] || { q: 0 }).q);
  $('trnote').textContent = `${label}: ${tot.map((n, i) => `${fmt(n)} questions in the ${ordn(TERMS[i])}`).join(', ')}.` + (state !== 'ALL' && (tot[0] < MIN_Q || tot[2] < MIN_Q) ? ' Fewer than 300 questions in at least one term, so read the shares with care.' : '');
  const slugs = Object.keys(M.ministries).map(sl => ({ slug: sl, s: series(state, sl) })).filter(x => x.s.reduce((a, b) => a + b.count, 0) >= MIN_PANEL);
  slugs.forEach(x => { x.chg = change(x.s); x.big = Math.max(...x.s.map(v => v.share)); });
  const movable = slugs.filter(x => x.chg !== null && x.s.every(v => !v.exists || true));
  const rise = [...movable].sort((a, b) => b.chg - a.chg).slice(0, 4).filter(x => x.chg > 0.003), fall = [...movable].sort((a, b) => a.chg - b.chg).slice(0, 4).filter(x => x.chg < -0.003);
  const list = (title, arr) => el('div', { class: 'moverlist' }, el('h3', { text: title }), arr.length ? el('ul', {}, arr.map(x => el('li', {}, el('span', { text: M.ministries[x.slug] }), el('b', { text: (x.chg > 0 ? '+' : '') + (100 * x.chg).toFixed(1) + ' pts' }), el('span', { class: 'sub', text: `${pct(x.s[0].share)} to ${pct(x.s[2].share)}` })))) : el('p', { class: 'sub', text: 'None above 0.3 points.' }));
  $('movers').replaceChildren(list(`Asked about more, 16th to 18th`, rise), list(`Asked about less, 16th to 18th`, fall));
  slugs.sort((a, b) => order === 'size' ? b.big - a.big : (Math.abs(b.chg ?? 0) - Math.abs(a.chg ?? 0)) || b.big - a.big);
  $('grid').replaceChildren(...slugs.slice(0, 24).map(x => el('figure', { class: 'trpanel' }, el('figcaption', {}, el('b', { text: M.ministries[x.slug] }), x.chg !== null ? el('span', { class: 'sub', text: ` ${(x.chg > 0 ? '+' : '') + (100 * x.chg).toFixed(1)} pts` }) : null), panel(x.slug, x.s, measure, state))));
  const u = new URLSearchParams(); if (state !== 'ALL') u.set('state', state); if (measure !== 'share') u.set('measure', measure); if (order !== 'move') u.set('order', order); history.replaceState(null, '', u.toString() ? '?' + u : location.pathname);
}
async function init() {
  M = await getJSON('data/map/map.json.gz');
  for (const t of TERMS) { NAT[t] = M.data[t].nat; NATQ[t] = Object.values(NAT[t]).reduce((a, b) => a + b, 0); }
  const sel = $('state'); sel.append(el('option', { value: 'ALL', text: 'All India' }), ...Object.keys(M.data['16'].states).sort().map(s => el('option', { value: s, text: s })));
  const p = new URLSearchParams(location.search); if (p.get('state') && [...sel.options].some(o => o.value === p.get('state'))) sel.value = p.get('state'); if (p.get('measure')) $('measure').value = p.get('measure'); if (p.get('order')) $('order').value = p.get('order');
  for (const id of ['state', 'measure', 'order']) $(id).addEventListener('change', render);
  const top = $('totop'); window.addEventListener('scroll', () => { top.hidden = window.scrollY < 700; }, { passive: true }); top.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
  render();
}
init().catch(e => { $('trnote').textContent = 'Could not load the data: ' + e.message; });
})();

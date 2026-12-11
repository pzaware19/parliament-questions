/* Where the questions come from: a static, client-side map. Data: data/map/geo.json and data/map/map.json.gz (see code/P11a and P11b). */
(() => {
const $ = id => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
const fmt = n => Math.round(n).toLocaleString('en-IN');
const f1 = n => (+n).toLocaleString('en-IN', { maximumFractionDigits: 1 });
const pct = x => (x < 1 ? (+x).toFixed(2) : f1(x)) + '%';
const nice = s => s.replace('Dadra and Nagar Haveli and Daman and Diu', 'Dadra & Nagar Haveli and Daman & Diu').replace('Andaman and Nicobar Islands', 'Andaman & Nicobar Islands');
function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) { if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v); }
  for (const c of kids.flat()) if (c != null && c !== false) n.append(c.nodeType ? c : document.createTextNode(c));
  return n;
}
function sv(tag, attrs, text) { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, v); if (text != null) n.textContent = text; return n; }
async function getJSON(url) {
  const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status);
  const buf = await r.arrayBuffer(), u = new Uint8Array(buf);
  if (u[0] === 0x1f && u[1] === 0x8b) return JSON.parse(await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
  return JSON.parse(new TextDecoder().decode(buf));
}

const S = { view: 'volume', scope: 'all', measure: 'qps', ministry: '', sel: '', pc: -1 };
let GEO, MAP; const stPath = {}, pcPath = [], mark = {};
const SEQ = ['#e5efe8', '#b9d6c4', '#82b698', '#4a8a67', '#1f4d36'], LQC = ['#ece9de', '#f1e3dc', '#e4bfae', '#d08e75', '#b4573a', '#8a3b2a'], GRP = ['#b8c4a8', '#8a3b2a', '#2b5f8a'], NONE = '#e3dfd2';
const LQCUT = [1, 1.25, 1.5, 2, 3], LQLAB = ['below the national share', '1 to 1.25 times', '1.25 to 1.5', '1.5 to 2', '2 to 3', 'over 3 times'];
const D = () => MAP.data[S.scope];
const MIN = () => MAP.ministries;
const andList = a => a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : (a[0] || '');

/* ---------- scales ---------- */
function cuts(vals, n) { const v = [...vals].sort((a, b) => a - b); return Array.from({ length: n - 1 }, (_, i) => v[Math.floor(v.length * (i + 1) / n)]); }
const bin = (v, c) => { let i = 0; while (i < c.length && v > c[i]) i++; return i; };
function rangeLabels(c, mx, fmtf) { const t = [0, ...c, mx]; return t.slice(0, -1).map((a, i) => i === 0 ? `up to ${fmtf(t[1])}` : i === t.length - 2 ? `over ${fmtf(t[i])}` : `${fmtf(t[i])} to ${fmtf(t[i + 1])}`); }

/* ---------- map drawing ---------- */
function build() {
  const svg = $('map'); svg.setAttribute('viewBox', GEO.viewBox); svg.replaceChildren();
  const gp = sv('g', { id: 'g-pc' }), gs = sv('g', { id: 'g-st' }), go = sv('g', { id: 'g-out', 'pointer-events': 'none' }), gm = sv('g', { id: 'g-mk' });
  GEO.pcs.forEach((p, j) => { const a = sv('path', { d: p.d, class: 'pc', tabindex: '-1' }); a.addEventListener('click', () => pickPC(j)); a.addEventListener('mousemove', e => tip(e, pcTip(j))); a.addEventListener('mouseleave', () => tip()); pcPath[j] = a; gp.append(a); });
  for (const [s, d] of Object.entries(GEO.states)) {
    const a = sv('path', { d, class: 'st', tabindex: '0', role: 'button', 'data-s': s });
    a.addEventListener('click', () => pickState(s)); a.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickState(s); } });
    a.addEventListener('mousemove', e => tip(e, stTip(s))); a.addEventListener('mouseleave', () => tip()); a.addEventListener('focus', () => tip(null, stTip(s), a)); a.addEventListener('blur', () => tip());
    stPath[s] = a; gs.append(a); const o = sv('path', { d, class: 'outline' }); go.append(o);
  }
  for (const [s, [x, y]] of Object.entries(GEO.marks || {})) {
    const c = sv('circle', { cx: x, cy: y, r: 7, class: 'mk', tabindex: '0', role: 'button', 'data-s': s });
    c.addEventListener('click', () => pickState(s)); c.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickState(s); } });
    c.addEventListener('mousemove', e => tip(e, stTip(s))); c.addEventListener('mouseleave', () => tip()); c.addEventListener('focus', () => tip(null, stTip(s), c)); c.addEventListener('blur', () => tip());
    mark[s] = c; gm.append(c);
  }
  svg.append(gp, gs, go, gm);
}
function tip(e, html, anchor) {
  const t = $('tip'); if (!html) { t.hidden = true; return; }
  t.replaceChildren(...html); t.hidden = false; const r = $('map').parentElement.getBoundingClientRect();
  if (e) { t.style.left = Math.min(r.width - 220, Math.max(4, e.clientX - r.left + 12)) + 'px'; t.style.top = Math.max(4, e.clientY - r.top + 14) + 'px'; }
  else if (anchor) { const b = anchor.getBoundingClientRect(); t.style.left = Math.min(r.width - 220, Math.max(4, b.left - r.left + b.width / 2)) + 'px'; t.style.top = Math.max(4, b.top - r.top + b.height + 6) + 'px'; }
}
function stTip(s) {
  const e = D().states[s], v = stValue(s); const kids = [el('b', { text: nice(s) })];
  if (!e || !e.q) return [...kids, el('div', { text: 'No questions from this state in this selection.' })];
  if (S.view === 'volume') kids.push(el('div', { text: `${fmt(e.q)} questions · ${f1(e.qps)} per seat` }));
  else if (S.view === 'ministry') { const h = e.hm && e.hm[S.ministry]; kids.push(el('div', { text: h ? `${fmt(h[0])} questions · ${f1(h[1])} times the national share` : `Fewer than 10 questions to this ministry` })); }
  else if (S.view === 'groups') kids.push(el('div', { text: e.cl != null ? groupLabel(D().clusters[e.cl]) : 'Too few questions to group' }));
  return kids;
}
function pcTip(j) { const p = GEO.pcs[j], m = MAP.pcs[j]; return [el('b', { text: p.n + ' · ' + nice(p.s) }), el('div', { text: m ? `${m[2]} (${m[3] || 'party not listed'}): ${fmt(m[0])} questions` : 'No questions found for the sitting MP' })]; }

/* ---------- values per view ---------- */
function stValue(s) {
  const e = D().states[s]; if (!e || !e.q) return null;
  if (S.view === 'ministry') { const h = e.hm && e.hm[S.ministry]; return h ? h[1] : null; }
  if (S.measure === 'qpm') return e.qpm ?? null;
  if (S.measure === 'qpmp') return e.mps ? e.q / e.mps : null;
  return e[S.measure];
}
function groupLabel(c) {
  if (!c) return ''; if (c.over[0][1] < 2) return 'No distinctive pattern';
  return andList(c.over.slice(0, 3).map(([sl]) => MIN()[sl]));
}

/* ---------- painting ---------- */
function paint() {
  const pcv = S.view === 'pc';
  $('g-pc').style.display = pcv ? '' : 'none'; $('g-st').style.display = pcv ? 'none' : ''; $('g-out').style.display = pcv ? '' : 'none';
  const vn = { volume: 'Colours show the chosen measure. Darker means more. Click a state, or pick it from the table below. When all three Lok Sabhas are chosen, a seat\'s questions add up across its MPs in each term.',
    groups: 'States are grouped by which ministries they ask about more or less than the rest of India. The groups are loose, and most states have no distinctive pattern.',
    ministry: 'Colours show how many times its national share a state asks this ministry. A dashed outline means one MP is behind most of the questions.',
    pc: 'Each constituency is coloured by how many questions its sitting MP (18th Lok Sabha) has asked since 2024. Click a state or use "Zoom to" to look closer.' };
  $('viewnote').textContent = vn[S.view];
  const legend = []; let fills = {};
  if (S.view === 'volume') {
    const vals = Object.keys(GEO.states).map(stValue).filter(v => v != null), c = cuts(vals, 5), mx = Math.max(...vals);
    const lf = S.measure === 'q' ? fmt : f1; rangeLabels(c, mx, lf).forEach((l, i) => legend.push([SEQ[i], l]));
    for (const s of Object.keys(GEO.states)) { const v = stValue(s); fills[s] = v == null ? NONE : SEQ[bin(v, c)]; }
    legend.push([NONE, 'no questions']);
  } else if (S.view === 'groups') {
    const cl = D().clusters; cl.forEach((c, i) => legend.push([GRP[i], `${groupLabel(c)} (${c.states.length} states)`])); legend.push([NONE, 'fewer than 300 questions, not grouped']);
    for (const s of Object.keys(GEO.states)) { const e = D().states[s]; fills[s] = e && e.cl != null ? GRP[e.cl] : NONE; }
  } else if (S.view === 'ministry') {
    LQLAB.forEach((l, i) => legend.push([LQC[i], l])); legend.push([NONE, 'fewer than 10 questions']);
    for (const s of Object.keys(GEO.states)) { const v = stValue(s); fills[s] = v == null ? NONE : LQC[bin(v, LQCUT)]; }
  } else {
    const vals = MAP.pcs.filter(Boolean).map(p => p[0]).filter(v => v > 0), c = cuts(vals, 5), mx = Math.max(...vals);
    rangeLabels(c, mx, fmt).forEach((l, i) => legend.push([SEQ[i], l])); legend.push([NONE, 'no match or no questions']);
    GEO.pcs.forEach((p, j) => { const m = MAP.pcs[j]; pcPath[j].style.fill = m && m[0] > 0 ? SEQ[bin(m[0], c)] : NONE; pcPath[j].classList.toggle('sel', j === S.pc); });
  }
  for (const [s, a] of Object.entries(stPath)) {
    a.style.fill = fills[s] || NONE; a.classList.toggle('sel', s === S.sel);
    const h = S.view === 'ministry' && D().states[s] && D().states[s].hm && D().states[s].hm[S.ministry]; a.classList.toggle('oneMP', !!(h && h[3] >= 0.6));
    a.setAttribute('aria-label', `${nice(s)}: ${tipText(s)}`);
  }
  for (const [s, c] of Object.entries(mark)) { c.style.fill = fills[s] || NONE; c.classList.toggle('sel', s === S.sel); c.setAttribute('aria-label', `${nice(s)}: ${tipText(s)}`); c.style.display = pcv ? 'none' : ''; }
  $('legend').replaceChildren(...legend.map(([c, l]) => el('span', { class: 'lg' }, el('i', { style: `background:${c}` }), l)));
  table(); panel(); hash();
}
function tipText(s) { const e = D().states[s]; if (!e || !e.q) return 'no questions'; if (S.view === 'ministry') { const h = e.hm && e.hm[S.ministry]; return h ? `${f1(h[1])} times the national share` : 'fewer than 10 questions'; } return `${fmt(e.q)} questions`; }

/* ---------- table ---------- */
function th(t, cls) { return el('th', { scope: 'col', class: cls || '', text: t }); }
function row(s, cells) { return el('tr', { class: s === S.sel ? 'sel' : '', tabindex: '0', onclick: () => pickState(s), onkeydown: e => { if (e.key === 'Enter') pickState(s); } }, el('th', { scope: 'row', text: nice(s) }), cells.map(c => el('td', { class: 'num', text: c }))); }
function table() {
  const box = $('ranked'), st = D().states, all = Object.keys(st).filter(s => st[s].q);
  let head, rows, title;
  if (S.view === 'volume') {
    title = 'All states and territories, highest first'; const m = S.measure;
    head = ['State', 'Questions', 'Per seat', 'Per million people', 'MPs who asked', 'Seats'];
    rows = all.sort((a, b) => (stValue(b) ?? -1) - (stValue(a) ?? -1)).map(s => row(s, [fmt(st[s].q), f1(st[s].qps), st[s].qpm != null ? f1(st[s].qpm) : 'n/a', fmt(st[s].mps), fmt(st[s].seats)]));
  } else if (S.view === 'groups') {
    box.replaceChildren(el('h2', { text: 'The groups' }), ...D().clusters.map((c, i) => el('div', { class: 'grp' }, el('h3', {}, el('i', { class: 'sw', style: `background:${GRP[i]}` }), groupLabel(c)),
      el('p', { class: 'gs' }, c.states.map((s, k) => [el('button', { type: 'button', class: 'linkbtn', onclick: () => pickState(s) }, nice(s)), k < c.states.length - 1 ? ', ' : ''])),
      c.over[0][1] >= 2 ? el('p', { class: 'sub', text: 'Ask more than the rest of India about: ' + c.over.map(([sl, z]) => MIN()[sl]).join(', ') + '.' }) : el('p', { class: 'sub', text: 'These states are close to the national pattern.' }))),
      el('p', { class: 'sub', text: `${D().grouped} states with at least 300 questions were grouped (silhouette ${D().silhouette}, which means the groups overlap a good deal). Smaller states and territories are left out.` }));
    return;
  } else if (S.view === 'ministry') {
    title = `Who asks ${MIN()[S.ministry]} the most`; head = ['State', 'Questions', 'Share of its questions', 'Times national share', 'Chance it is not luck (z)', 'Top MP share', 'Years over / years', 'Pattern'];
    const nat = (D().nat[S.ministry] || 0) / D().slots;
    rows = all.filter(s => st[s].hm && st[s].hm[S.ministry]).sort((a, b) => st[b].hm[S.ministry][2] - st[a].hm[S.ministry][2]).map(s => {
      const h = st[s].hm[S.ministry], hab = h[1] >= 1.5 && h[2] >= 4 && h[3] <= 0.5 && h[4] >= 3, one = h[1] >= 1.5 && h[2] >= 4 && h[3] > 0.6;
      return row(s, [fmt(h[0]), pct(100 * h[0] / st[s].q), f1(h[1]), f1(h[2]), Math.round(100 * h[3]) + '%', `${h[5]} / ${h[6]}`, hab ? 'Regional habit' : one ? 'Mostly one MP' : '']);
    });
    box.replaceChildren(el('h2', { text: title }), el('p', { class: 'sub', text: `Nationally, ${pct(100 * nat)} of questions go to this ministry. States with fewer than 10 questions to it are left out. A regional habit means 1.5 times the national share or more, very unlikely to be chance, spread over several MPs and not driven by one.` }), tbl(head, rows)); return;
  } else {
    const ms = MAP.pcs.map((m, j) => m ? { j, m } : null).filter(Boolean).sort((a, b) => b.m[0] - a.m[0]).slice(0, 25);
    box.replaceChildren(el('h2', { text: 'The sitting MPs who have asked the most since 2024' }), tbl(['Constituency', 'MP', 'Party', 'Questions', 'Asks most'],
      ms.map(({ j, m }) => el('tr', { tabindex: '0', onclick: () => pickPC(j), onkeydown: e => { if (e.key === 'Enter') pickPC(j); } }, el('th', { scope: 'row', text: GEO.pcs[j].n + ', ' + nice(GEO.pcs[j].s) }), el('td', { text: m[2] }), el('td', { text: m[3] || '' }), el('td', { class: 'num', text: fmt(m[0]) }), el('td', { text: MIN()[m[4]] || '' })))));
    return;
  }
  box.replaceChildren(el('h2', { text: title }), tbl(head, rows));
}
function tbl(head, rows) { return el('div', { class: 'tscroll' }, el('table', { class: 'rk' }, el('thead', {}, el('tr', {}, head.map((h, i) => th(h, i ? 'num' : '')))), el('tbody', {}, rows))); }

/* ---------- side panel ---------- */
function bars(items, max) { return el('ul', { class: 'pb' }, items.map(([lab, v, sub, lq]) => el('li', {}, el('span', { class: 'bl', text: lab }), el('span', { class: 'bt' }, el('i', { style: `width:${Math.max(2, 100 * v / max)}%` })), el('span', { class: 'bv', text: sub }), lq != null ? el('span', { class: 'bq', text: lq }) : null))); }
function panel() {
  const box = $('panel'); box.replaceChildren();
  if (S.view === 'pc' && S.pc >= 0) { pcPanel(box); return; }
  const s = S.sel; const d = D(), e = s && d.states[s];
  if (!s || !e || !e.q) {
    const lead = { volume: 'Pick a state to see how much it asks, which ministries, and which MPs ask the most.', groups: 'Pick a state to see which states ask a similar mix of questions.', ministry: 'Pick a state to see how it compares on this ministry.', pc: 'Pick a constituency to see its sitting MP.' }[S.view];
    box.append(el('h2', { text: 'Details' }), el('p', { class: 'sub', text: s && e ? 'No questions from this state in this selection.' : lead })); if (S.view === 'ministry') box.append(headline()); return;
  }
  const mp = e.q;
  box.append(el('h2', { text: nice(s) }), el('p', { class: 'big', text: fmt(mp) + ' questions' }),
    el('p', { class: 'sub', text: `${f1(e.qps)} per seat · ${e.qpm != null ? f1(e.qpm) + ' per million people · ' : ''}${fmt(e.mps)} MPs asked, in ${fmt(e.seats)} seats` }));
  const share = Object.entries(e.m).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([sl, c]) => { const h = e.hm && e.hm[sl]; return [MIN()[sl], c, pct(100 * c / mp), h ? `${f1(h[1])}x` : null]; });
  box.append(el('h3', { text: 'Asks most' }), bars(share, Math.max(...share.map(x => x[1]))), el('p', { class: 'sub', text: 'The last figure is how many times the national share.' }));
  if (S.view === 'ministry') { const h = e.hm && e.hm[S.ministry]; box.append(el('h3', { text: MIN()[S.ministry] }), el('p', { class: 'sub', text: h ? `${fmt(h[0])} questions, ${pct(100 * h[0] / mp)} of this state's, ${f1(h[1])} times the national share. The biggest single MP accounts for ${Math.round(100 * h[3])}%. Above the national share in ${h[5]} of ${h[6]} years.` : 'Fewer than 10 questions to this ministry.' })); }
  const hab = (e.sig || []).map(([sl, lq, z]) => { const h = e.hm[sl]; return [MIN()[sl], lq, `${f1(lq)}x`, `${h[5]} of ${h[6]} years${h[3] > 0.6 ? ', mostly one MP' : ''}`]; });
  if (hab.length) box.append(el('h3', { text: 'Keeps returning to' }), el('ul', { class: 'hab' }, hab.map(([n, , l, y]) => el('li', {}, el('b', { text: n }), ' ' + l, el('span', { class: 'sub', text: ' · ' + y })))));
  else box.append(el('h3', { text: 'Keeps returning to' }), el('p', { class: 'sub', text: 'No ministry stands out clearly. This state asks close to the national mix.' }));
  if (e.top && e.top.length) box.append(el('h3', { text: 'Most active MPs' }), el('ul', { class: 'mps' }, e.top.map(([id, n, c]) => el('li', {}, el('a', { href: `index.html#mp=${id}` }, n), ` (${fmt(c)})`))));
  if (S.view === 'groups' && e.sim) box.append(el('h3', { text: 'Most similar mix' }), el('p', {}, e.sim.map((x, k) => [el('button', { type: 'button', class: 'linkbtn', onclick: () => pickState(x) }, nice(x)), k < e.sim.length - 1 ? ', ' : ''])));
  const yrs = Object.entries(e.y); if (yrs.length > 1) box.append(el('h3', { text: 'By year' }), spark(yrs));
}
function headline() {
  const st = D().states, ms = S.ministry, c = Object.keys(st).filter(s => st[s].hm && st[s].hm[ms] && st[s].hm[ms][1] >= 1.5 && st[s].hm[ms][2] >= 4).sort((a, b) => st[b].hm[ms][2] - st[a].hm[ms][2]).slice(0, 4);
  return el('p', { class: 'sub', text: c.length ? `Clearest over-asking: ${c.map(s => `${nice(s)} (${f1(st[s].hm[ms][1])}x)`).join(', ')}.` : 'No state stands out clearly for this ministry.' });
}
function spark(yrs) {
  const mx = Math.max(...yrs.map(y => y[1])), w = 260, h = 70, bw = w / yrs.length, svg = sv('svg', { viewBox: `0 0 ${w} ${h + 14}`, class: 'spark', role: 'img', 'aria-label': 'Questions by year' });
  yrs.forEach(([y, v], i) => { const bh = Math.max(1, h * v / mx); const r = sv('rect', { x: i * bw + 1, y: h - bh, width: bw - 2, height: bh, class: 'bar' }); r.append(sv('title', {}, `${y}: ${fmt(v)}`)); svg.append(r); if (i % 2 === 0 || yrs.length < 8) svg.append(sv('text', { x: i * bw + bw / 2, y: h + 11, 'text-anchor': 'middle', class: 'lbl' }, String(y).slice(2))); });
  return svg;
}
function pcPanel(box) {
  const p = GEO.pcs[S.pc], m = MAP.pcs[S.pc];
  box.append(el('h2', { text: p.n }), el('p', { class: 'sub', text: nice(p.s) }));
  if (!m) { box.append(el('p', { text: 'No questions found for the sitting MP of this constituency. The MP may not have asked any since 2024, or the name could not be matched.' })); return; }
  box.append(el('p', { class: 'big', text: fmt(m[0]) + ' questions' }), el('p', {}, el('a', { href: `index.html#mp=${m[1]}` }, m[2]), m[3] ? ` · ${m[3]}` : ''),
    el('p', { class: 'sub', text: `Asks most of ${MIN()[m[4]] || 'n/a'} (${Math.round(100 * m[5])}% of their questions). Counts questions asked alone or with others since the 18th Lok Sabha began.` }));
}

/* ---------- actions, zoom, hash ---------- */
function pickState(s) { S.sel = S.sel === s && S.view !== 'pc' ? '' : s; S.pc = -1; if (S.view === 'pc' && S.sel) zoomTo(S.sel); paint(); }
function pickPC(j) { S.pc = j; S.sel = ''; paint(); $('panel').scrollIntoView({ block: 'nearest' }); }
let view0 = null, anim = 0;
function setView(b, instant) {
  const svg = $('map'), cur = svg.getAttribute('viewBox').split(' ').map(Number); cancelAnimationFrame(anim);
  if (instant) { svg.setAttribute('viewBox', b.join(' ')); return; }
  const t0 = performance.now(); const step = t => { const k = Math.min(1, (t - t0) / 350), e = 1 - Math.pow(1 - k, 3); svg.setAttribute('viewBox', cur.map((v, i) => v + (b[i] - v) * e).join(' ')); if (k < 1) anim = requestAnimationFrame(step); }; anim = requestAnimationFrame(step);
}
function zoomTo(s) {
  const bb = stPath[s].getBBox(), r = view0[2] / view0[3], pad = Math.max(bb.width, bb.height * r) * 0.12; let w = bb.width + 2 * pad, h = w / r; if (h < bb.height + 2 * pad) { h = bb.height + 2 * pad; w = h * r; }
  setView([bb.x + bb.width / 2 - w / 2, bb.y + bb.height / 2 - h / 2, w, h]);
}
function zoomBy(f) { const c = $('map').getAttribute('viewBox').split(' ').map(Number), cx = c[0] + c[2] / 2, cy = c[1] + c[3] / 2, w = c[2] / f, h = c[3] / f; setView([cx - w / 2, cy - h / 2, w, h]); }
function hash() {
  const p = new URLSearchParams(); if (S.view !== 'volume') p.set('view', S.view); if (S.scope !== 'all') p.set('lok', S.scope); if (S.view === 'volume' && S.measure !== 'qps') p.set('measure', S.measure);
  if (S.view === 'ministry') p.set('ministry', S.ministry); if (S.sel) p.set('state', S.sel); history.replaceState(null, '', p.toString() ? '#' + p : location.pathname);
}
function readHash() {
  const p = new URLSearchParams(location.hash.slice(1)); if (['volume', 'groups', 'ministry', 'pc'].includes(p.get('view'))) S.view = p.get('view'); if (MAP.scopes.includes(p.get('lok'))) S.scope = p.get('lok');
  if (['qps', 'qpm', 'q', 'qpmp'].includes(p.get('measure'))) S.measure = p.get('measure'); if (p.get('ministry') && MIN()[p.get('ministry')]) S.ministry = p.get('ministry'); if (p.get('state') && GEO.states[p.get('state')]) S.sel = p.get('state');
}
function syncControls() {
  for (const v of ['volume', 'groups', 'ministry', 'pc']) $('v-' + v).setAttribute('aria-selected', String(v === S.view));
  $('scope').value = S.scope; $('measure').value = S.measure; $('ministry').value = S.ministry;
  $('f-measure').hidden = S.view !== 'volume' && S.view !== 'pc'; $('f-ministry').hidden = S.view !== 'ministry'; $('scope').closest('label').hidden = S.view === 'pc';
  const lab = $('f-measure').querySelector('span'), sel = $('measure');
  if (S.view === 'pc') { lab.textContent = 'Zoom to'; sel.replaceChildren(el('option', { value: '', text: 'All India' }), ...Object.keys(GEO.states).sort().map(s => el('option', { value: s, text: nice(s) }))); sel.value = S.sel || ''; }
  else if (!sel.querySelector('[value=qps]')) { lab.textContent = 'Measure'; sel.replaceChildren(...[['qps', 'Questions per seat'], ['qpm', 'Questions per million people'], ['q', 'Total questions'], ['qpmp', 'Questions per MP who asked']].map(([v, t]) => el('option', { value: v, text: t }))); sel.value = S.measure; }
}
function fillMinistries() {
  const nat = MAP.data.all.nat, list = Object.entries(nat).sort((a, b) => b[1] - a[1]);
  $('ministry').replaceChildren(...list.map(([sl, c]) => el('option', { value: sl, text: `${MIN()[sl]} (${fmt(c)})` })));
  if (!S.ministry) S.ministry = list.find(([sl]) => sl === 'development-of-north-eastern-region') ? 'development-of-north-eastern-region' : list[0][0];
}

async function init() {
  [GEO, MAP] = await Promise.all([getJSON('data/map/geo.json'), getJSON('data/map/map.json.gz')]);
  fillMinistries(); readHash(); build(); view0 = GEO.viewBox.split(' ').map(Number);
  for (const v of ['volume', 'groups', 'ministry', 'pc']) $('v-' + v).addEventListener('click', () => { S.view = v; S.pc = -1; if (v === 'pc') { S.sel = ''; } syncControls(); setView(view0, true); paint(); });
  $('scope').addEventListener('change', e => { S.scope = e.target.value; paint(); });
  $('measure').addEventListener('change', e => { if (S.view === 'pc') { S.sel = e.target.value; e.target.value ? zoomTo(e.target.value) : setView(view0); paint(); } else { S.measure = e.target.value; paint(); } });
  $('ministry').addEventListener('change', e => { S.ministry = e.target.value; paint(); });
  $('zin').addEventListener('click', () => zoomBy(1.6)); $('zout').addEventListener('click', () => zoomBy(1 / 1.6)); $('zreset').addEventListener('click', () => { setView(view0); S.sel = S.view === 'pc' ? '' : S.sel; paint(); syncControls(); });
  const top = $('totop'); window.addEventListener('scroll', () => { top.hidden = window.scrollY < 700; }, { passive: true }); top.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
  window.addEventListener('hashchange', () => {   // a link pasted into an open tab, or the back button
    Object.assign(S, { view: 'volume', scope: 'all', measure: 'qps', sel: '', pc: -1 }); readHash(); syncControls(); setView(view0, true); paint(); if (S.view === 'pc' && S.sel) zoomTo(S.sel);
  });
  syncControls(); paint(); if (S.view === 'pc' && S.sel) zoomTo(S.sel);
}
init().catch(e => { $('viewnote').textContent = 'Could not load the map data: ' + e.message; });
})();

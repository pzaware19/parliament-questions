/* Parliament Questions Repository: static, client-side. Data in data/ (see code/P6_build_repository_data.py). */
(() => {
const $ = id => document.getElementById(id);
const PAGE = 50, CH = 200;
const HOUSES = { ls: { name: 'Lok Sabha', base: 'data', mpBase: 'data/mp/ls' }, rs: { name: 'Rajya Sabha', base: 'data/rs', mpBase: 'data/mp/rs' } };
for (const h of Object.values(HOUSES)) Object.assign(h, { meta: null, loaded: {}, qcache: {}, ministryName: {} });
const S = { ft: false, ftInfo: null, house: 'ls', schemeName: {}, shown: [], page: 0, ref: '', toks: [], mp: '', mpRows: {}, dir: { ls: [], rs: [] },
  get H() { return HOUSES[this.house]; }, get meta() { return this.H.meta; }, get loaded() { return this.H.loaded; }, get qcache() { return this.H.qcache; }, get ministryName() { return this.H.ministryName; } };
const FIELDS = ['q', 'ministry', 'scheme', 'lok', 'year', 'type', 'party', 'sort'];
const LABEL = { ministry: 'Ministry', scheme: 'Scheme', lok: 'Lok Sabha', year: 'Year', type: 'Type', party: 'Party' };

function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) n.append(c.nodeType ? c : document.createTextNode(c));
  return n;
}
const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const fmtDate = d => { const s = String(d); return +s.slice(6) + ' ' + MON[+s.slice(4, 6) - 1] + ' ' + s.slice(0, 4); };
const fmt = n => n.toLocaleString('en-IN');
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function hl(text, toks) {   // text with search words highlighted, built with DOM nodes (no innerHTML)
  if (!toks.length) return [text];
  const rx = new RegExp('(' + toks.map(esc).join('|') + ')', 'ig'), out = []; let last = 0, m;
  while ((m = rx.exec(text))) { if (m.index > last) out.push(text.slice(last, m.index)); out.push(el('mark', { text: m[0] })); last = m.index + m[0].length; if (m[0] === '') rx.lastIndex++; }
  if (last < text.length) out.push(text.slice(last)); return out;
}

async function getJSON(url) {
  const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status);
  const buf = await r.arrayBuffer(), u = new Uint8Array(buf);
  if (u[0] === 0x1f && u[1] === 0x8b) {
    const txt = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
    return JSON.parse(txt);
  }
  return JSON.parse(new TextDecoder().decode(buf));
}

/* ---------- loading ---------- */
async function loadMinistry(slug) {
  if (S.loaded[slug]) return;
  const rows = await getJSON(`${S.H.base}/idx/${slug}.json.gz`);
  S.loaded[slug] = rows.map((r, p) => {
    const o = { h: r[0], lok: r[1], sess: r[2], type: r[3], date: r[4], subject: r[5], asker: r[6], party: r[7], tags: r[8], qno: r[9], prev: r[10], kw: r[11] || '', mp: r[12] || [], m: slug, p };
    o.s = (o.subject + ' ' + o.asker + ' ' + o.party + ' ' + o.prev + ' ' + o.kw + ' ' + o.tags.map(t => S.schemeName[t]).join(' ') + ' ' + S.ministryName[slug]).toLowerCase();
    return o;
  });
}
async function loadMP(id) {   // one small file per MP: all the questions this member asked, alone or with others
  const key = S.house + ':' + id; if (S.mpRows[key]) return S.mpRows[key];
  const rows = await getJSON(`${S.H.mpBase}/m/${id}.json.gz`);
  S.mpRows[key] = rows.map(r => {
    const o = { h: S.house === 'ls' ? 'LS' : 'RS', lok: r[0], sess: r[1], type: r[2], date: r[3], subject: r[4], asker: r[5], party: r[6], tags: r[7], qno: r[8], prev: r[9], mp: r[10], m: r[11], p: r[12], kw: '' };
    o.s = (o.subject + ' ' + o.asker + ' ' + o.party + ' ' + o.prev + ' ' + o.tags.map(t => S.schemeName[t]).join(' ') + ' ' + S.ministryName[o.m]).toLowerCase(); return o;
  });
  return S.mpRows[key];
}
async function ensureLoaded(slugs) {
  const todo = slugs.filter(s => !S.loaded[s]); let done = 0;
  if (!todo.length) return;
  const st = $('status');
  for (let i = 0; i < todo.length; i += 6) {
    await Promise.all(todo.slice(i, i + 6).map(async s => { await loadMinistry(s); done++; st.textContent = `Searching all ministries… loading ${done} of ${todo.length}`; }));
  }
}


/* ---------- search inside question and answer text (word index built by code/P17_build_fulltext_index.py) ---------- */
const FT = { meta: {}, shard: {} };
const ftNorm = w => (w.length > 4 && w.endsWith('s') && !w.endsWith('ss')) ? w.slice(0, -1) : w;
const ftHash = w => { let h = 5381; for (let i = 0; i < w.length; i++) h = (h * 33 + w.charCodeAt(i)) >>> 0; return h; };
async function ftShard(house, n) {
  const key = house + n; if (FT.shard[key]) return FT.shard[key];
  const r = await fetch(`data/ft/${house}/${n}.bin.gz`); if (!r.ok) throw new Error('index ' + r.status);
  const buf = new Uint8Array(await new Response(new Blob([await r.arrayBuffer()]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const map = new Map(); let i = 0; const rd = () => { let v = 0, sh = 0, b; do { b = buf[i++]; v += (b & 127) * 2 ** sh; sh += 7; } while (b & 128); return v; };
  while (i < buf.length) { const L = rd(), w = String.fromCharCode(...buf.subarray(i, i + L)); i += L; const c = rd(), a = new Uint32Array(c); let prev = 0; for (let k = 0; k < c; k++) { prev += rd(); a[k] = prev; } map.set(w, a); }
  return FT.shard[key] = map;
}
function ftIntersect(lists) {
  lists.sort((x, y) => x.length - y.length); let cur = lists[0];
  for (let k = 1; k < lists.length && cur.length; k++) { const o = lists[k], out = []; let j = 0; for (const d of cur) { while (j < o.length && o[j] < d) j++; if (j < o.length && o[j] === d) out.push(d); } cur = out; }
  return cur;
}
async function ftSearch(house, toks) {   // returns { hits: Map slug -> Set of row positions, used, ignored }
  if (!FT.meta[house]) FT.meta[house] = await getJSON(`data/ft/${house}/meta.json`);
  const M = FT.meta[house], stop = M.stopSet || (M.stopSet = new Set(M.stop)), used = [], ignored = [];
  for (const t of toks) for (const w of (t.match(/[a-z0-9]{3,}/g) || [])) { const n = ftNorm(w); (stop.has(n) ? ignored : used).push(n); }
  if (!used.length) return { hits: new Map(), used, ignored };
  const lists = await Promise.all([...new Set(used)].map(async w => (await ftShard(house, ftHash(w) % M.shards)).get(w) || new Uint32Array(0)));
  const docs = ftIntersect(lists), hits = new Map(); let m = 0;
  for (const d of docs) { while (m + 1 < M.off.length && M.off[m + 1] <= d) m++; const sl = M.slugs[m]; if (!hits.has(sl)) hits.set(sl, new Set()); hits.get(sl).add(d - M.off[m]); }
  return { hits, used, ignored };
}

/* ---------- state and url ---------- */
const readControls = () => Object.fromEntries(FIELDS.map(f => [f, $(f).value]));
function writeHash() {
  const s = readControls(), p = new URLSearchParams();
  for (const f of FIELDS) if (s[f] && !(f === 'sort' && s[f] === 'new')) p.set(f, s[f]);
  if (S.ref) p.set('ref', S.ref);
  if (S.mp) p.set('mp', S.mp);
  if (S.ft && s.q) p.set('ft', '1');
  if (S.house !== 'ls') p.set('house', S.house);
  history.replaceState(null, '', p.toString() ? '#' + p.toString() : location.pathname + location.search);
}
function applyHash() { const p = new URLSearchParams(location.hash.slice(1)); if (p.get('house') && HOUSES[p.get('house')]) S.house = p.get('house'); for (const f of FIELDS) if (p.has(f)) $(f).value = p.get(f); S.ref = p.get('ref') || ''; S.mp = p.get('mp') || ''; S.ft = p.get('ft') === '1'; $('ft').checked = S.ft; }
const hasFilter = s => FIELDS.some(f => f !== 'sort' && s[f]) || S.ref || S.mp;

/* ---------- controls ---------- */
function fillMinistries() {
  const sel = $('ministry'); sel.replaceChildren(el('option', { value: '', text: `All ministries (${fmt(S.meta.total)})` }));
  for (const m of S.meta.ministries) sel.append(el('option', { value: m.slug, text: `${m.name} (${fmt(m.count)})` }));
}
function fillSchemes() {
  const sel = $('scheme'), cur = sel.value, ms = $('ministry').value;
  sel.replaceChildren(el('option', { value: '', text: ms ? 'All schemes and topics in this ministry' : 'All schemes and topics' }));
  const list = ms ? S.meta.ministries.find(m => m.slug === ms).schemes.map(([id, c]) => [id, c]) : S.meta.schemes.filter(s => s.count >= 5).map(s => [s.id, s.count]);
  list.sort((a, b) => b[1] - a[1]);
  for (const [id, c] of list) sel.append(el('option', { value: String(id), text: `${S.schemeName[id]} (${fmt(c)})` }));
  if ([...sel.options].some(o => o.value === cur)) sel.value = cur;
}
function fillYears() {
  const sel = $('year'), cur = sel.value; sel.replaceChildren(el('option', { value: '', text: 'All' }));
  const ys = new Set(); for (const m of S.meta.ministries) for (const y of Object.keys(m.years)) ys.add(+y);
  [...ys].sort((a, b) => b - a).forEach(y => sel.append(el('option', { value: String(y), text: String(y) }))); sel.value = cur;
}
function fillParties() {
  const sel = $('party'), cur = sel.value, c = {};
  for (const slug in S.loaded) for (const r of S.loaded[slug]) if (r.party) c[r.party] = (c[r.party] || 0) + 1;
  sel.replaceChildren(el('option', { value: '', text: 'All' }));
  Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 40).forEach(([p, n]) => sel.append(el('option', { value: p, text: `${p} (${fmt(n)})` })));
  if (cur && ![...sel.options].some(o => o.value === cur)) sel.append(el('option', { value: cur, text: cur }));
  sel.value = cur;
}
function renderActive(s) {
  const box = $('active'), items = [];
  const nameOf = { ministry: v => S.ministryName[v], scheme: v => S.schemeName[v], type: v => v === '0' ? 'Starred' : 'Unstarred', lok: v => v + 'th', year: v => v, party: v => v };
  for (const f of ['ministry', 'scheme', 'lok', 'year', 'type', 'party']) if (s[f]) items.push(el('button', { type: 'button', title: 'Remove this filter', onclick: () => { $(f).value = ''; if (f === 'ministry') fillSchemes(); S.ref = ''; run(); } }, `${LABEL[f]}: ${nameOf[f](s[f])}`));
  if (s.q) items.push(el('button', { type: 'button', title: 'Clear search', onclick: () => { $('q').value = ''; S.ref = ''; run(); } }, `Search${S.ft ? ' (incl. answers)' : ''}: ${s.q}`));
  if (S.ref) items.push(el('button', { type: 'button', title: 'Show all questions again', onclick: () => { S.ref = ''; run(); } }, 'Single question'));
  if (S.mp) items.push(el('button', { type: 'button', title: 'Back to all members', onclick: () => { S.mp = ''; S.ref = ''; run(); } }, `MP: ${(mpEntry() || {}).n || S.mp}`));
  box.replaceChildren(...items);
  const n = items.length - (s.q ? 1 : 0) - (S.ref ? 1 : 0) - (S.mp ? 1 : 0); $('fcount').textContent = n ? `(${n} active)` : '';
}

/* ---------- landing ---------- */
const SECTORS = [
  ['Economy, finance and industry', '#b88a2a', ['finance', 'commerce-and-industry', 'micro-small-and-medium-enterprises', 'corporate-affairs', 'textiles', 'chemicals-and-fertilizers', 'steel', 'mines', 'coal', 'heavy-industries', 'consumer-affairs-food-and-public-distribution', 'planning', 'statistics-and-programme-implementation']],
  ['Agriculture and rural India', '#2e7d4f', ['agriculture-and-farmers-welfare', 'rural-development', 'fisheries-animal-husbandry-and-dairying', 'food-processing-industries', 'panchayati-raj', 'cooperation', 'development-of-north-eastern-region']],
  ['Health, welfare and social justice', '#8c2f39', ['health-and-family-welfare', 'ayush', 'women-and-child-development', 'social-justice-and-empowerment', 'tribal-affairs', 'minority-affairs', 'labour-and-employment']],
  ['Education, skills, culture and sport', '#2b5f8a', ['education', 'skill-development-and-entrepreneurship', 'culture', 'tourism', 'youth-affairs-and-sports', 'information-and-broadcasting']],
  ['Infrastructure, energy and water', '#1f7a7a', ['railways', 'road-transport-and-highways', 'civil-aviation', 'ports-shipping-and-waterways', 'housing-and-urban-affairs', 'jal-shakti', 'power', 'new-and-renewable-energy', 'petroleum-and-natural-gas', 'communications', 'communications-and-information-technology', 'electronics-and-information-technology']],
  ['Security, law, science and governance', '#4a5568', ['home-affairs', 'defence', 'external-affairs', 'law-and-justice', 'personnel-public-grievances-and-pensions', 'environment-forest-and-climate-change', 'science-and-technology', 'earth-sciences', 'atomic-energy', 'space', 'parliamentary-affairs', 'overseas-indian-affairs', 'prime-minister']],
];
function renderLanding() {
  const M = S.meta, yrs = M.ministries.flatMap(m => [m.first, m.last]);
  $('stats').textContent = `${HOUSES[S.house].name}: ${fmt(M.total)} questions to ${M.ministries.length} ministries, from ${MON[+String(Math.min(...yrs)).slice(4, 6) - 1]} ${String(Math.min(...yrs)).slice(0, 4)} to the latest record (${MON[+String(Math.max(...yrs)).slice(4, 6) - 1]} ${String(Math.max(...yrs)).slice(0, 4)}), each with the minister's answer. ${M.schemes.filter(s => s.count >= 5).length} schemes and issues are tagged so you can follow them across ministries.`;
  const wt = M.withtext, note = $('housenote'); note.textContent = (wt && wt < 0.95 * M.total) ? `About ${Math.round(100 * (1 - wt / M.total))}% of these ${fmt(M.total)} questions (mostly from 2012 to 2020) have no question or answer text in the source data. They are still listed with their subject, asker, ministry and date, so you can find and count them, but there is nothing to read inside. Party is shown only where the asker could be matched to a member list (Rajya Sabha members elected from 2014).` : ''; note.hidden = !note.textContent;
  const ex = ['PMAY Maharashtra', 'farmer suicides', 'unemployment', 'metro Pune', 'Ayushman Bharat Kerala', 'rural roads Bihar'], tr = $('try');
  tr.replaceChildren('Try: ', ...ex.flatMap((t, i) => [el('button', { type: 'button', onclick: () => { $('q').value = t; S.ref = ''; run(); } }, t), i < ex.length - 1 ? ', ' : '']));
  const pop = [...M.schemes].sort((a, b) => b.count - a.count).filter(s => s.count >= 100).slice(0, 45);
  $('popular').replaceChildren(...pop.map(s => el('li', {}, el('button', { type: 'button', onclick: () => { $('scheme').value = String(s.id); S.ref = ''; run(); window.scrollTo({ top: 0 }); } }, el('span', { text: s.name }), el('span', { class: 'n', text: fmt(s.count) })))));
  const bySlug = Object.fromEntries(M.ministries.map(m => [m.slug, m])), used = new Set(SECTORS.flatMap(s => s[2])), rest = M.ministries.filter(m => !used.has(m.slug)).map(m => m.slug);
  $('sectors').replaceChildren(...[...SECTORS, ['Earlier and other ministries', '', rest]].map(([name, , slugs]) => {
    const ms = slugs.map(s => bySlug[s]).filter(Boolean).sort((x, y) => y.count - x.count); if (!ms.length) return null;
    return el('section', { class: 'sector' }, el('h3', { text: name }), el('ul', { class: 'toc' }, ms.map(m => el('li', {}, el('button', { type: 'button', onclick: () => { $('ministry').value = m.slug; fillSchemes(); S.ref = ''; run(); window.scrollTo({ top: 0 }); } },
      el('span', { class: 'name', text: m.name }), el('span', { class: 'dots' }), el('span', { class: 'n', text: fmt(m.count) }))))));
  }).filter(Boolean));
  renderMPBrowse();
}

/* ---------- filtering ---------- */
let runId = 0;
async function run(resetPage = true) {
  const id = ++runId, s = readControls();
  renderActive(s);
  const landing = !hasFilter(s);
  $('landing').hidden = !landing;
  if (landing) { $('mpcard').hidden = true; $('summary').hidden = true; $('results').replaceChildren(); $('pager').replaceChildren(); $('status').replaceChildren(el('span', {}, 'Pick a ministry, a scheme, or type a search to begin.')); S.shown = []; writeHash(); return; }
  const sch = s.scheme === '' ? null : +s.scheme;
  S.ftInfo = null; let ftHits = null;
  if (S.ft && s.q.trim()) {
    $('status').textContent = 'Searching inside the answers…';
    try { S.ftInfo = await ftSearch(S.house, s.q.toLowerCase().split(/\s+/).filter(Boolean)); } catch (e) { if (id === runId) $('status').textContent = 'Could not load the answer-text index. Check your connection and try again.'; return; }
    if (id !== runId) return; ftHits = S.ftInfo.used.length ? S.ftInfo.hits : null;
  }
  const slugs = S.mp ? [] : s.ministry ? (ftHits && !ftHits.has(s.ministry) ? [] : [s.ministry]) : ftHits ? [...ftHits.keys()].filter(x => sch === null || (S.meta.ministries.find(m => m.slug === x).tagids || []).includes(sch)) : S.meta.ministries.filter(m => sch === null || (m.tagids || []).includes(sch)).map(m => m.slug);
  if (S.mp) { try { await loadMP(S.mp); } catch (e) { if (id === runId) { $('status').textContent = 'Could not load this member. Check your connection and try again.'; } return; } if (id !== runId) return; }
  S.toks = s.q.toLowerCase().split(/\s+/).filter(Boolean);
  let ref = null; if (S.ref) { const [l, ss, t, n] = S.ref.split('-').map(Number); ref = { l, ss, t, n }; }
  const compute = () => (S.mp ? (S.mpRows[S.house + ':' + S.mp] || []) : slugs.flatMap(x => S.loaded[x] || [])).filter(r =>
    (!S.mp || !s.ministry || r.m === s.ministry) && (!ref || (r.lok === ref.l && r.sess === ref.ss && r.type === ref.t && r.qno === ref.n)) &&
    (!s.lok || r.lok === +s.lok) && (!s.year || String(r.date).startsWith(s.year)) && (!s.type || r.type === +s.type) &&
    (!s.party || r.party === s.party) && (sch === null || r.tags.includes(sch)) && (S.ftInfo ? (S.ftInfo.used.length ? !!(ftHits.get(r.m) && ftHits.get(r.m).has(r.p)) : false) : S.toks.every(t => r.s.includes(t))));
  const sortRows = out => out.sort((a, b) => s.sort === 'old' ? a.date - b.date || a.qno - b.qno : b.date - a.date || a.qno - b.qno);
  const todo = slugs.filter(x => !S.loaded[x]);
  if (todo.length > 6) {   // many ministries to fetch: show results as they arrive
    let done = 0; const st = $('status');
    for (let i = 0; i < todo.length; i += 6) {
      await Promise.all(todo.slice(i, i + 6).map(async x => { await loadMinistry(x); done++; }));
      if (id !== runId) return;
      S.shown = sortRows(compute()); if (resetPage) S.page = 0; render(); st.replaceChildren(el('b', { text: fmt(S.shown.length) }), ` found so far · searched ${done} of ${todo.length} ministries…`);
    }
  } else await ensureLoaded(slugs);
  if (id !== runId) return;
  if (!S.mp) fillParties();
  const out = compute();
  sortRows(out);
  const wantOpen = new URLSearchParams(location.hash.slice(1)).get('open');
  S.shown = out; if (resetPage) S.page = 0;
  render(); renderMPCard(); writeHash();
  if (ref && out.length === 1) { const b = document.querySelector('#results .card > button'); if (b) b.click(); }
  else if (wantOpen) { const b = document.querySelector('#results .card > button'); if (b) b.click(); }
}

/* ---------- rendering ---------- */
const NS = 'http://www.w3.org/2000/svg';
function svgEl(tag, attrs, text) { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); if (text != null) n.textContent = text; return n; }
function barChart(data, w, h) {
  const max = Math.max(...data.map(d => d[1]), 1), n = data.length, bw = w / n, svg = svgEl('svg', { viewBox: `0 0 ${w} ${h}`, role: 'img', 'aria-label': 'Questions by year' });
  data.forEach(([lab, v], i) => {
    const bh = Math.max(1, (h - 26) * v / max), x = i * bw, rw = Math.min(40, Math.max(1, bw - 3));
    const r = svgEl('rect', { x: x + (bw - rw) / 2, y: h - 14 - bh, width: rw, height: bh, class: 'bar' }); r.append(svgEl('title', {}, `${lab}: ${fmt(v)}`)); svg.append(r);
    if (n <= 14 || i % 2 === 0) svg.append(svgEl('text', { x: x + bw / 2, y: h - 3, 'text-anchor': 'middle', class: 'lbl' }, String(lab).slice(2)));
    if (n <= 14) svg.append(svgEl('text', { x: x + bw / 2, y: h - 16 - bh, 'text-anchor': 'middle', class: 'val' }, v));
  });
  return svg;
}
function hbars(data, w) {
  const rowH = 17, h = Math.max(1, data.length) * rowH + 2, max = Math.max(...data.map(d => d[1]), 1), svg = svgEl('svg', { viewBox: `0 0 ${w} ${h}`, role: 'img', 'aria-label': 'Questions by party' });
  data.forEach(([lab, v], i) => {
    const y = i * rowH, bw = (w - 150) * v / max;
    svg.append(svgEl('text', { x: 0, y: y + 12, class: 'lbl' }, lab.slice(0, 18)), svgEl('rect', { x: 100, y: y + 3, width: Math.max(1, bw), height: 11, class: 'bar alt' }), svgEl('text', { x: 104 + bw, y: y + 12, class: 'val' }, v));
  });
  return svg;
}
function renderSummary(rows) {
  const box = $('summary'); if (rows.length < 2) { box.hidden = true; return; } box.hidden = false;
  $('chart-party').closest('figure').hidden = !!S.mp; box.classList.toggle('two', !!S.mp);   // on an MP's page the party chart would show the lead asker of jointly asked questions
  const yc = {}, pc = {}, ac = {}, acid = {}, me = S.mp ? (mpEntry() || {}).n : null; let ai = 0;
  for (const r of rows) { const y = String(r.date).slice(0, 4); yc[y] = (yc[y] || 0) + 1; if (r.party) pc[r.party] = (pc[r.party] || 0) + 1; const nm = r.asker.split(', '); for (let i = 0; i < nm.length; i++) { const a = nm[i]; if (!a || a === me || (!S.mp && i > 0)) continue; ac[a] = (ac[a] || 0) + 1; if (r.mp && r.mp.length === nm.length) acid[a] = r.mp[i]; } }
  $('askers-cap').textContent = S.mp ? 'Often asks alongside' : 'Most frequent askers';
  $('chart-year').replaceChildren(barChart(Object.entries(yc).sort(), 420, 130));
  $('chart-party').replaceChildren(hbars(Object.entries(pc).sort((a, b) => b[1] - a[1]).slice(0, 7), 260));
  const dirx = S.dir[S.house] || [];
  $('askers').replaceChildren(...Object.entries(ac).sort((a, b) => b[1] - a[1]).slice(0, 7).map(([a, n]) => { const d = dirx[acid[a]]; return el('li', {}, d ? el('span', { class: 'mplink', role: 'link', tabindex: '0', onclick: () => openMP(S.house, d.id), onkeydown: e => { if (e.key === 'Enter') openMP(S.house, d.id); } }, a) : a, ` (${n})`); }));
}
function askerNodes(r, toks) {   // each asker's name opens that MP's page
  const names = (r.asker || '').split(', ').filter(Boolean); if (!names.length) return ['asker not listed'];
  const dir = S.dir[S.house] || [], ok = r.mp && r.mp.length === names.length;
  return names.flatMap((n, i) => {
    const d = ok ? dir[r.mp[i]] : null, go = e => { e.stopPropagation(); openMP(S.house, d.id); };
    const node = d ? el('span', { class: 'mplink', role: 'link', tabindex: '0', title: 'See all questions by ' + d.n, onclick: go, onkeydown: e => { if (e.key === 'Enter') go(e); } }, hl(n, toks)) : hl(n, toks);
    return i ? [', ', node] : [node];
  });
}
const refOf = r => `${r.lok}-${r.sess}-${r.type}-${r.qno}`;
function card(r) {
  const body = el('div', { class: 'detail', hidden: '' }), toks = S.toks;
  const head = el('button', { type: 'button', 'aria-expanded': 'false' },
    el('div', { class: 'kickerline' }, el('span', { class: r.type ? '' : 'st', text: r.type ? 'Unstarred' : 'Starred' }), ` question ${r.qno} · ${r.h === 'RS' ? 'Rajya Sabha' : 'Lok Sabha ' + r.lok}, session ${r.sess} · ${fmtDate(r.date)}`),
    el('h3', {}, hl(r.subject, toks)),
    el('div', { class: 'sub' }, `${S.ministryName[r.m]} · asked by `, askerNodes(r, toks), r.party ? (r.asker.includes(', ') ? ` (lead asker: ${r.party})` : ` (${r.party})`) : ''),
    r.prev ? el('div', { class: 'prev' }, hl(r.prev + (r.prev.length >= 120 ? '…' : ''), toks)) : null,
    r.tags.length ? el('div', { class: 'chips' }, r.tags.map(t => el('span', { class: 'chip scheme', role: 'link', tabindex: '0', title: 'Show all questions on this scheme', onclick: e => { e.stopPropagation(); $('scheme').value = String(t); if (![...$('scheme').options].some(o => o.value === String(t))) $('scheme').append(el('option', { value: String(t), text: S.schemeName[t] })); $('scheme').value = String(t); S.ref = ''; run(); window.scrollTo({ top: 0 }); } }, S.schemeName[t]))) : null);
  const wrap = el('article', { class: 'card' }, head, body);
  head.addEventListener('click', async () => {
    const open = head.getAttribute('aria-expanded') !== 'true'; head.setAttribute('aria-expanded', open); body.hidden = !open;
    if (open && !body.dataset.done) { body.dataset.done = 1; body.replaceChildren(el('p', { class: 'note', text: 'Loading…' })); try { await fillDetail(r, body); } catch (e) { body.replaceChildren(el('p', { class: 'note', text: 'Could not load this question. Check your connection and try again.' })); body.dataset.done = ''; } }
  });
  return wrap;
}
async function fillDetail(r, body) {
  const k = Math.floor(r.p / CH), key = `${r.m}-${k}`;
  if (!S.qcache[key]) S.qcache[key] = await getJSON(`${S.H.base}/q/${key}.json.gz`);
  const [q, by, a, pdf, orig] = S.qcache[key][r.p - k * CH];
  const kids = [el('h4', { text: 'Question' })];
  if (q) q.split('\n').forEach(l => kids.push(el('p', {}, hl(l, S.toks))));
  else kids.push(el('p', { class: 'note', text: r.h === 'RS' ? 'The text of this question is not in the dataset (the source has no English text for about 3 in 10 Rajya Sabha questions). The subject, asker, ministry and date above are from the record.' : 'Question text is not available in the dataset (garbled font or annexure only). Open the official PDF.' }));
  kids.push(el('h4', { text: 'Answer' + (by ? ' · ' + by : '') }));
  if (a) { const box = el('div', { class: 'ans' }); a.split('\n').map(l => l.replace(/(?:\s*\*+)+\s*$/, '')).filter(Boolean).forEach(l => box.append(el('p', { class: l.startsWith('[') ? 'note' : '' }, l.startsWith('[') ? l : hl(l, S.toks)))); kids.push(box); }
  else kids.push(el('p', { class: 'note', text: r.h === 'RS' ? 'The answer text is not available in the dataset.' : 'Answer text is not available in the dataset. Open the official PDF.' }));
  const note = (orig && orig.toUpperCase() !== S.ministryName[r.m].toUpperCase()) ? `Ministry label in the record: ${orig}.` : '';
  const copy = el('button', { type: 'button', class: 'ghost' }, 'Copy link to this question');
  copy.addEventListener('click', async () => { const p = new URLSearchParams(S.house === 'ls' ? { ministry: r.m, ref: refOf(r) } : { house: S.house, ministry: r.m, ref: refOf(r) }); try { await navigator.clipboard.writeText(location.origin + location.pathname + '#' + p); copy.textContent = 'Link copied'; setTimeout(() => copy.textContent = 'Copy link to this question', 1600); } catch (_) { copy.textContent = 'Copy failed'; } });
  kids.push(el('div', { class: 'tools' }, pdf ? el('a', { href: pdf, target: '_blank', rel: 'noopener' }, 'Official PDF on sansad.in') : (r.h === 'RS' ? el('span', { class: 'sub', text: 'Source: Rajya Sabha question records (Hugging Face dataset anudit/rajyasabha-qa)' }) : null), copy, note ? el('span', { class: 'sub', text: note }) : null));
  body.replaceChildren(...kids);
}
function render() {
  const rows = S.shown, st = $('status');
  st.replaceChildren(el('b', { text: fmt(rows.length) }), ` question${rows.length === 1 ? '' : 's'} found`, rows.length > PAGE ? ` · showing ${S.page * PAGE + 1}–${Math.min(rows.length, (S.page + 1) * PAGE)}` : '', S.ftInfo ? ` · whole words found in the question or answer text${S.ftInfo.ignored.length ? '; too common to search on, ignored: ' + [...new Set(S.ftInfo.ignored)].join(', ') : ''}` : '');
  renderSummary(rows);
  const box = $('results'), start = S.page * PAGE;
  box.replaceChildren(...(rows.length ? rows.slice(start, start + PAGE).map(card) : [el('div', { class: 'empty' }, S.ftInfo && !S.ftInfo.used.length ? 'Those words are too common to search on (they appear in more than 1 question in 20). Add a more specific word.' : 'No questions match these filters.', el('br'), S.ftInfo ? 'Whole words only: "farmer" finds "farmers", but "farm" does not. Try fewer words or remove a filter.' : 'Try fewer words, a different spelling, or remove a filter.', el('br'), !S.ft && $('q').value.trim() ? el('button', { type: 'button', class: 'ghost', onclick: () => { $('ft').checked = true; S.ft = true; run(); } }, 'Search inside the answers too') : null, ' ', el('button', { type: 'button', class: 'ghost', onclick: resetAll }, 'Clear everything'))]));
  const pages = Math.ceil(rows.length / PAGE), pg = $('pager'); pg.replaceChildren();
  if (pages > 1) {
    const add = (label, p, aria) => pg.append(el('button', { type: 'button', 'aria-label': aria || ('Page ' + label), 'aria-current': String(p === S.page), onclick: () => { S.page = p; render(); $('results').scrollIntoView(); } }, label));
    if (S.page > 0) add('‹ Prev', S.page - 1, 'Previous page');
    const near = new Set([0, pages - 1]); for (let i = S.page - 2; i <= S.page + 2; i++) if (i >= 0 && i < pages) near.add(i);
    let last = -1; [...near].sort((a, b) => a - b).forEach(p => { if (p - last > 1) pg.append(el('span', { text: '…' })); add(String(p + 1), p); last = p; });
    if (S.page < pages - 1) add('Next ›', S.page + 1, 'Next page');
  }
}
function downloadCSV() {
  if (!S.shown.length) return;
  const q = v => '"' + String(v).replace(/"/g, '""') + '"', base = location.origin + location.pathname;
  const lines = [['House', 'Ministry', 'Lok Sabha', 'Session', 'Type', 'Question no', 'Date', 'Subject', 'Asker(s)', 'Party', 'Schemes and topics', 'Link'].map(q).join(',')];
  for (const r of S.shown) lines.push([HOUSES[S.house].name, S.ministryName[r.m], r.lok || '', r.sess, r.type ? 'Unstarred' : 'Starred', r.qno, `${String(r.date).slice(0, 4)}-${String(r.date).slice(4, 6)}-${String(r.date).slice(6)}`, r.subject, r.asker, r.party, r.tags.map(t => S.schemeName[t]).join('; '), `${base}#${new URLSearchParams(S.house === 'ls' ? { ministry: r.m, ref: refOf(r) } : { house: S.house, ministry: r.m, ref: refOf(r) })}`].map(q).join(','));
  const a = el('a', { href: URL.createObjectURL(new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' })), download: S.mp ? `${S.mp}-questions.csv` : `${S.house === 'ls' ? 'lok-sabha' : 'rajya-sabha'}-questions.csv` }); document.body.append(a); a.click(); a.remove();
}
function resetAll() { S.ft = false; $('ft').checked = false; for (const f of FIELDS) $(f).value = f === 'sort' ? 'new' : ''; S.ref = ''; S.mp = ''; fillSchemes(); run(); window.scrollTo({ top: 0 }); }

/* ---------- MPs: find a member, see their questions ---------- */
const mpEntry = () => (S.dir[S.house] || []).find(d => d.id === S.mp);
const ord = n => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');
function termsText(d) {   // "Baramati, Maharashtra · 16th, 17th and 18th Lok Sabha"
  if (!d.t || !d.t.length) return `${(d.lk || []).map(ord).join(', ')} Lok Sabha · constituency not found in the member lists`;
  const g = []; for (const [L, con, , state] of d.t) { const last = g[g.length - 1]; if (last && last.con === con && last.state === state) last.loks.push(L); else g.push({ con, state, loks: [L] }); }
  const join = a => a.length > 1 ? a.slice(0, -1).map(ord).join(', ') + ' and ' + ord(a[a.length - 1]) : ord(a[0]);
  return g.map(x => `${x.con}${x.state ? ', ' + x.state : ''} · ${join(x.loks)} Lok Sabha`).join('; ');
}
function mpMeta(d, house) {
  const bits = []; if (d.p) bits.push(d.p);
  if (house === 'ls') { const t = d.t && d.t[d.t.length - 1]; bits.push(t ? `${t[1]}${t[3] ? ', ' + t[3] : ''}` : 'constituency not listed'); bits.push(d.lk.length > 1 ? `Lok Sabha ${d.lk[0]} to ${d.lk[d.lk.length - 1]}` : `Lok Sabha ${d.lk[0]}`); }
  else { const f = String(d.f).slice(0, 4), l = String(d.l).slice(0, 4); bits.push('Rajya Sabha'); bits.push(f === l ? f : `${f} to ${l}`); }
  bits.push(`${fmt(d.q)} questions`); return bits.join(' · ');
}
function mpFind(q) {
  const toks = q.toLowerCase().split(/\s+/).filter(Boolean), out = []; if (!toks.length) return out;
  for (const house of ['ls', 'rs']) for (const d of S.dir[house] || []) {
    if (!toks.every(t => d.hay.includes(t))) continue;
    const nm = d.n.toLowerCase(), score = (nm.startsWith(toks[0]) ? 0 : nm.split(/\s+/).some(w => w.startsWith(toks[0])) ? 1 : 2) + (house === S.house ? 0 : 0.5);
    out.push({ d, house, score });
  }
  return out.sort((a, b) => a.score - b.score || b.d.q - a.d.q);
}
function setupMPFinder() {
  const inp = $('mpq'), list = $('mplist'); let items = [], cur = -1;
  const close = () => { list.hidden = true; inp.setAttribute('aria-expanded', 'false'); inp.removeAttribute('aria-activedescendant'); cur = -1; };
  const pick = i => { const x = items[i]; if (!x) return; close(); inp.value = ''; openMP(x.house, x.d.id); };
  const mark = i => { [...list.querySelectorAll('[role=option]')].forEach((o, k) => o.setAttribute('aria-selected', String(k === i))); cur = i; if (i >= 0) inp.setAttribute('aria-activedescendant', 'mpo' + i); };
  const show = () => {
    const q = inp.value.trim(); if (!q) { close(); return; }
    const res = mpFind(q); items = res.slice(0, 10);
    list.replaceChildren(...(items.length ? items.map((x, i) => el('li', { role: 'option', id: 'mpo' + i, 'aria-selected': 'false', onmousedown: e => { e.preventDefault(); pick(i); } },
        el('b', { text: x.d.n }), x.house !== S.house ? el('span', { class: 'tag', text: x.house === 'ls' ? 'Lok Sabha' : 'Rajya Sabha' }) : null, el('span', { class: 'mpmeta', text: mpMeta(x.d, x.house) })))
      : [el('li', { class: 'none', text: 'No member found. Only members who asked at least one question are listed. Try a surname or a constituency.' })]));
    if (res.length > 10) list.append(el('li', { class: 'none', text: `${res.length - 10} more. Type more of the name to narrow it down.` }));
    list.hidden = false; inp.setAttribute('aria-expanded', 'true'); cur = -1;
  };
  inp.addEventListener('input', show); inp.addEventListener('focus', show); inp.addEventListener('blur', () => setTimeout(close, 150));
  inp.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (list.hidden) show(); mark(Math.min(items.length - 1, cur + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); mark(Math.max(0, cur - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); if (cur >= 0) pick(cur); else if (items.length) pick(0); }
    else if (e.key === 'Escape') close();
  });
}
function openMP(house, id) {
  $('q').value = '';
  if (S.house !== house) { setHouse(house, id); return; }
  for (const f of FIELDS) if (f !== 'q') $(f).value = f === 'sort' ? 'new' : '';
  fillSchemes(); S.ref = ''; S.mp = id; run(); window.scrollTo({ top: 0 });
}
function hbars2(data, w) {
  const rowH = 20, lw = 230, h = data.length * rowH + 2, max = Math.max(...data.map(d => d[1]), 1), svg = svgEl('svg', { viewBox: `0 0 ${w} ${h}`, role: 'img', 'aria-label': 'Questions by ministry' });
  data.forEach(([lab, v], i) => { const y = i * rowH, bw = (w - lw - 50) * v / max;
    svg.append(svgEl('text', { x: 0, y: y + 14, class: 'lbl big' }, lab.length > 36 ? lab.slice(0, 35) + '…' : lab), svgEl('rect', { x: lw, y: y + 4, width: Math.max(1, bw), height: 12, class: 'bar' }), svgEl('text', { x: lw + 4 + bw, y: y + 14, class: 'val big' }, v)); });
  return svg;
}

/* ---------- shareable member card (drawn in the browser, 1200 x 675 px, the size Twitter/X shows in full) ---------- */
function drawMPCard(d, rows) {
  const W = 1200, H = 675, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  const SERIF = 'Georgia, "Times New Roman", serif', SANS = '-apple-system, "Segoe UI", Helvetica, Arial, sans-serif', BG = '#1f4d36', CREAM = '#f8f6f0', SOFT = '#cfe3d6', GOLD = '#e8c872';
  const fit = (t, w, font, px) => { g.font = `${px}px ${font}`; while (g.measureText(t).width > w && t.length > 4) t = t.slice(0, -2); return t; };
  g.fillStyle = BG; g.fillRect(0, 0, W, H); g.fillStyle = GOLD; g.fillRect(0, 0, W, 8);
  g.textBaseline = 'alphabetic'; g.fillStyle = SOFT; g.font = `600 22px ${SANS}`;
  g.fillText(((S.house === 'ls' ? 'LOK SABHA MEMBER' : 'RAJYA SABHA MEMBER') + (d.p ? '  ·  ' + d.p : '')).toUpperCase(), 60, 70);
  g.fillStyle = CREAM; let px = 64; g.font = `bold ${px}px ${SERIF}`; while (g.measureText(d.n).width > 1080 && px > 36) { px -= 2; g.font = `bold ${px}px ${SERIF}`; } g.fillText(d.n, 60, 140);
  const where = S.house === 'ls' ? (d.t && d.t.length ? (() => { const t = d.t[d.t.length - 1]; return `${t[1]}${t[3] ? ', ' + t[3] : ''}  ·  ${d.lk.length > 1 ? d.lk.map(ord).join(', ') : ord(d.lk[0])} Lok Sabha`; })() : `${d.lk.map(ord).join(', ')} Lok Sabha`) : `Rajya Sabha  ·  ${String(d.f).slice(0, 4)} to ${String(d.l).slice(0, 4)}`;
  g.fillStyle = SOFT; g.font = `26px ${SANS}`; g.fillText(fit(where, 1080, SANS, 26), 60, 184);
  g.fillStyle = GOLD; g.font = `bold 120px ${SERIF}`; g.fillText(fmt(d.q), 60, 330);
  g.fillStyle = CREAM; g.font = `26px ${SANS}`; g.fillText('questions asked in Parliament', 60, 372);
  g.fillStyle = SOFT; g.font = `20px ${SANS}`; g.fillText(`${fmtDate(d.f)} to ${fmtDate(d.l)}`, 60, 404); g.fillText('alone or with other members', 60, 430);
  const yc = {}; for (const r of rows) { const y = String(r.date).slice(0, 4); yc[y] = (yc[y] || 0) + 1; }
  const ys = Object.keys(yc).sort(), y0 = +ys[0], y1 = +ys[ys.length - 1], span = []; for (let y = y0; y <= y1; y++) span.push([String(y), yc[y] || 0]);
  const bx = 60, bw = 480, by = 590, bh = 110, mx = Math.max(...span.map(x => x[1]), 1), step = bw / span.length;
  g.fillStyle = SOFT; g.font = `16px ${SANS}`; g.fillText('Questions per year', bx, by - bh - 12);
  span.forEach(([y, v], i) => { const h = Math.max(2, (bh - 6) * v / mx); g.fillStyle = GOLD; g.fillRect(bx + i * step + step * 0.12, by - h, step * 0.76, h);
    if (span.length <= 14 || i % 2 === 0) { g.fillStyle = SOFT; g.font = `14px ${SANS}`; g.textAlign = 'center'; g.fillText(y.slice(2), bx + i * step + step / 2, by + 20); g.textAlign = 'left'; } });
  const mc = {}; for (const r of rows) mc[r.m] = (mc[r.m] || 0) + 1;
  const top = Object.entries(mc).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([m, n]) => [S.ministryName[m] || m, n]), tm = Math.max(...top.map(x => x[1]), 1);
  g.fillStyle = SOFT; g.font = `600 18px ${SANS}`; g.fillText('MINISTRIES ASKED MOST', 640, 240);
  top.forEach(([lab, n], i) => { const y = 280 + i * 52; g.fillStyle = CREAM; g.font = `20px ${SANS}`; g.fillText(fit(lab, 420, SANS, 20), 640, y);
    g.fillStyle = 'rgba(255,255,255,.14)'; g.fillRect(640, y + 8, 500, 10); g.fillStyle = GOLD; g.fillRect(640, y + 8, Math.max(4, 500 * n / tm), 10);
    g.fillStyle = SOFT; g.font = `18px ${SANS}`; g.textAlign = 'right'; g.fillText(fmt(n), 1140, y); g.textAlign = 'left'; });
  g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(60, 626, 1080, 1);
  g.fillStyle = SOFT; g.font = `17px ${SANS}`; g.fillText('parliament-questions.pages.dev  ·  Source: sansad.in (Lok Sabha and Rajya Sabha question records)', 60, 654);
  return c;
}
function cardButtons(d, rows) {
  const save = el('button', { type: 'button', class: 'ghost' }, 'Download card image (PNG)'), copy = el('button', { type: 'button', class: 'ghost' }, 'Copy link to this member');
  save.addEventListener('click', () => { drawMPCard(d, rows).toBlob(b => { const a = el('a', { href: URL.createObjectURL(b), download: `${d.id}-parliament-questions.png` }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }, 'image/png'); });
  copy.addEventListener('click', async () => { writeHash(); try { await navigator.clipboard.writeText(location.href); copy.textContent = 'Link copied'; setTimeout(() => copy.textContent = 'Copy link to this member', 1600); } catch (_) { copy.textContent = 'Copy failed'; } });
  return el('div', { class: 'tools' }, save, copy);
}
function renderMPCard() {
  const box = $('mpcard'), d = S.mp ? mpEntry() : null; if (!d) { box.hidden = true; return; }
  const rows = S.mpRows[S.house + ':' + S.mp] || [], mc = {}; for (const r of rows) mc[r.m] = (mc[r.m] || 0) + 1;
  const top = Object.entries(mc).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([m, n]) => [S.ministryName[m] || m, n]);
  const kids = [el('p', { class: 'kicker', text: (S.house === 'ls' ? 'Lok Sabha member' : 'Rajya Sabha member') + (d.p ? ' · ' + d.p : '') }), el('h2', { text: d.n }),
    el('p', { class: 'mpline', text: S.house === 'ls' ? termsText(d) : 'Rajya Sabha · the source data does not give the state' }),
    el('p', { class: 'mpline', text: `${fmt(d.q)} questions asked, alone or with others · ${fmtDate(d.f)} to ${fmtDate(d.l)}` })];
  if (d.a && d.a.length) kids.push(el('p', { class: 'mpaka' }, 'Also written in the records as: ', d.a.join('; '), '. These spellings are counted together here.'));
  if (d.dn) kids.push(el('p', { class: 'mpaka' }, 'Two members of the same Lok Sabha share this name, so their questions may be combined on this page.'));
  if (d.x) kids.push(el('p', { class: 'mpline' }, (S.house === 'ls' ? 'The Rajya Sabha records have a member with the same name: ' : 'The Lok Sabha records have a member with the same name: '), el('button', { type: 'button', class: 'linkbtn', onclick: () => openMP(S.house === 'ls' ? 'rs' : 'ls', d.x[0]) }, d.x[1]), '.'));
  if (top.length) kids.push(el('figure', { class: 'mpmins' }, el('figcaption', { text: 'Ministries asked most' }), hbars2(top, 560)));
  if (rows.length) kids.push(cardButtons(d, rows));
  box.replaceChildren(...kids); box.hidden = false;
}
function renderMPBrowse() {
  const box = $('mpbrowse'), d = S.dir[S.house] || []; if (!d.length) { box.hidden = true; return; } box.hidden = false;
  $('mptop').replaceChildren(...[...d].sort((a, b) => b.q - a.q).slice(0, 12).map(x => el('li', {}, el('button', { type: 'button', onclick: () => openMP(S.house, x.id) }, el('span', { text: x.n }), el('span', { class: 'n', text: fmt(x.q) })))));
  $('mpstatebox').hidden = S.house !== 'ls'; if (S.house !== 'ls') return;
  const states = [...new Set(d.flatMap(x => (x.t || []).map(t => t[3]).filter(Boolean)))].sort(), sel = $('mpstate'), cur = sel.value;
  sel.replaceChildren(el('option', { value: '', text: 'Choose a state' }), ...states.map(st => el('option', { value: st, text: st }))); sel.value = states.includes(cur) ? cur : ''; listState(sel.value);
}
function listState(state) {
  const out = $('mpbystate'); if (!state) { out.replaceChildren(); return; }
  const rows = (S.dir.ls || []).map(x => { const t = (x.t || []).filter(t => t[3] === state).pop(); return t ? { x, t } : null; }).filter(Boolean);
  const cur = rows.filter(r => r.x.lk.includes(18)), old = rows.filter(r => !r.x.lk.includes(18)), by = (a, b) => a.t[1].localeCompare(b.t[1]);
  const li = r => el('li', {}, el('button', { type: 'button', onclick: () => openMP('ls', r.x.id) }, el('span', { class: 'name', text: `${r.t[1]}: ${r.x.n}` }), el('span', { class: 'dots' }), el('span', { class: 'n', text: r.t[2] || '' })));
  out.replaceChildren(el('h3', { text: `Current members (18th Lok Sabha) from ${state}` }), el('ul', { class: 'toc' }, cur.sort(by).map(li)),
    old.length ? el('h3', { text: 'Earlier members (16th and 17th Lok Sabha)' }) : null, old.length ? el('ul', { class: 'toc' }, old.sort(by).map(li)) : null);
}

/* ---------- init ---------- */
function chrome() {   // house-specific page text and controls
  const M = S.meta, yrs = M.ministries.flatMap(m => [m.first, m.last]), f = Math.min(...yrs), l = Math.max(...yrs);
  const when = `${MON[+String(f).slice(4, 6) - 1]} ${String(f).slice(0, 4)} to the latest record (${MON[+String(l).slice(4, 6) - 1]} ${String(l).slice(0, 4)})`;
  $('dateline-l').textContent = S.house === 'ls' ? `Lok Sabha · 16th to 18th · ${when}` : `Rajya Sabha · ${when}`;
  $('lok').closest('label').hidden = S.house === 'rs';
  for (const h of Object.keys(HOUSES)) $('hs-' + h).setAttribute('aria-selected', String(h === S.house));
  document.title = `${S.H.name} questions · Parliament Questions Repository`;
}
function setHouse(h, mp) {
  S.house = h; S.ref = ''; S.mp = mp || '';
  for (const f of FIELDS) if (f !== 'q') $(f).value = f === 'sort' ? 'new' : '';
  fillMinistries(); fillYears(); fillSchemes(); fillParties(); renderLanding(); chrome(); run(); window.scrollTo({ top: 0 });
}
async function init() {
  const [ls, rs, dls, drs] = await Promise.all([getJSON('data/meta.json'), getJSON('data/rs/meta.json').catch(() => null), getJSON('data/mp/ls/dir.json.gz').catch(() => []), getJSON('data/mp/rs/dir.json.gz').catch(() => [])]);
  S.dir.ls = dls; S.dir.rs = drs;
  for (const k of ['ls', 'rs']) for (const d of S.dir[k]) d.hay = [d.n, ...(d.a || []), ...(d.t || []).flatMap(t => [t[1], t[2], t[3]]), d.p || ''].join(' ').toLowerCase();
  HOUSES.ls.meta = ls; if (rs) HOUSES.rs.meta = rs; else { delete HOUSES.rs; $('hs-rs').hidden = true; }
  for (const s of ls.schemes) S.schemeName[s.id] = s.name;
  for (const h of Object.values(HOUSES)) for (const m of h.meta.ministries) h.ministryName[m.slug] = m.name;
  for (const [k, h] of Object.entries(HOUSES)) { const b = $('hs-' + k); b.replaceChildren(el('b', { text: h.name }), el('span', { text: `${fmt(h.meta.total)} questions` })); b.addEventListener('click', () => { if (S.house !== k) setHouse(k); }); }
  applyHash(); fillMinistries(); fillYears(); fillParties(); applyHash(); fillSchemes(); applyHash(); renderLanding(); chrome();
  const mq = window.matchMedia('(max-width: 760px)'), fl = $('filters');
  const sync = () => { fl.open = !mq.matches; }; sync(); mq.addEventListener('change', sync);
  setupMPFinder(); $('mpstate').addEventListener('change', e => listState(e.target.value)); if (!dls.length && !drs.length) $('mpfind').hidden = true;
  $('searchform').addEventListener('submit', e => { e.preventDefault(); S.ref = ''; run(); });
  let timer; $('q').addEventListener('input', () => { clearTimeout(timer); S.ref = ''; timer = setTimeout(run, 250); });
  for (const f of FIELDS.filter(f => f !== 'q')) $(f).addEventListener('change', () => { S.ref = ''; if (f === 'ministry') { fillSchemes(); $('scheme').value = ''; } run(); });
  $('ft').addEventListener('change', e => { S.ft = e.target.checked; S.ref = ''; run(); });
  $('reset').addEventListener('click', resetAll); $('csv').addEventListener('click', downloadCSV);
  $('copylink').addEventListener('click', async e => { writeHash(); try { await navigator.clipboard.writeText(location.href); e.target.textContent = 'Copied'; setTimeout(() => e.target.textContent = 'Copy link', 1500); } catch (_) {} });
  const top = $('totop'); window.addEventListener('scroll', () => { top.hidden = window.scrollY < 700 || $('landing').hidden === false; }, { passive: true });
  top.addEventListener('click', () => { window.scrollTo({ top: 0, behavior: 'smooth' }); $('q').focus({ preventScroll: true }); });
  window.addEventListener('hashchange', () => {   // a link pasted into an open tab, or the back button
    const p = new URLSearchParams(location.hash.slice(1)), h = p.get('house') && HOUSES[p.get('house')] ? p.get('house') : 'ls';
    if (!HOUSES[h]) return; S.house = h;
    for (const f of FIELDS) $(f).value = f === 'sort' ? 'new' : '';
    fillMinistries(); fillYears(); fillParties(); applyHash(); fillSchemes(); applyHash(); renderLanding(); chrome(); run();
  });
  await run();
}
init().catch(e => { $('status').textContent = 'Could not load the data: ' + e.message; });
})();

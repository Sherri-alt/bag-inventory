import { firebaseConfig } from './config.js';
import * as store from './store.js';

const $ = s => document.querySelector(s);
const root = $('#root');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s || '').trim();
const up = s => norm(s).toUpperCase();
const cap = s => norm(s).toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : (w.endsWith('x') ? 'es' : 's')}`;
const sum = a => a.reduce((s, i) => s + i.qty, 0);
const sw = c => { const k = c.toLowerCase().replace(/\s+/g, ''); return `<span class="sw" ${CSS.supports('color', k) ? `style="background:${esc(k)}"` : ''}></span>` };

const CFG_KEY = 'bags-firebase-config', UI_KEY = 'bags-ui';
let S = { boxes: [], types: [], items: [] }, meta = { pending: false, fromCache: true }, user = null, mode = 'loading', err = '';
let ui = { tab: 'boxes', box: null, q: '', arm: '' };
try { Object.assign(ui, JSON.parse(localStorage.getItem(UI_KEY) || '{}'), { arm: '' }) } catch (e) { }
const keepUi = () => { try { localStorage.setItem(UI_KEY, JSON.stringify({ tab: ui.tab, box: ui.box, q: ui.q })) } catch (e) { } };

// ---------- data helpers ----------
const box = id => S.boxes.find(b => b.id === id);
const type = code => S.types.find(t => t.code === code);
const boxesSorted = () => S.boxes.slice().sort((a, b) => a.n - b.n || (a.created || 0) - (b.created || 0));
const items = () => S.items.filter(i => i.qty > 0 && box(i.box)).map(i => ({ ...i, b: box(i.box) }));
const nextN = () => S.boxes.reduce((m, b) => Math.max(m, b.n || 0), 0) + 1;

// ---------- startup ----------
function parseConfig(text) {
  const o = {}; for (const m of String(text).matchAll(/(\w+)\s*:\s*["']([^"']+)["']/g)) o[m[1]] = m[2];
  return o.apiKey && o.projectId ? o : null;
}
let cfg = firebaseConfig;
if (!cfg) try { cfg = JSON.parse(localStorage.getItem(CFG_KEY) || 'null') } catch (e) { }

function boot() {
  if (!cfg) { mode = 'setup'; return draw() }
  try { store.init(cfg) } catch (e) { mode = 'setup'; err = 'Those Firebase settings did not work: ' + e.message; return draw() }
  store.setErrorHandler(e => { err = friendly(e); draw() });
  store.onUser(u => {
    user = u;
    if (u) { mode = 'app'; store.subscribe((st, m) => { if (st) S = { ...st }; meta = m; draw() }) }
    else { mode = 'auth'; S = { boxes: [], types: [], items: [] } }
    draw();
  });
}
const friendly = e => {
  const c = e?.code || '';
  if (/permission-denied/.test(c)) return 'Firebase refused the save. Check the security rules (step 6 of the guide).';
  if (/invalid-credential|wrong-password|user-not-found/.test(c)) return 'Email or password is wrong. First time here? Tap “Create my account” instead.';
  if (/missing-password/.test(c)) return 'Type a password first (at least 6 characters).';
  if (/invalid-email|missing-email/.test(c)) return 'Type your email address first.';
  if (/email-already-in-use/.test(c)) return 'That email already has an account. Sign in instead.';
  if (/weak-password/.test(c)) return 'Password needs at least 6 characters.';
  if (/network-request-failed/.test(c)) return 'No internet. Sign in needs a connection the first time.';
  if (/operation-not-allowed/.test(c)) return 'Turn on Email/Password sign-in in Firebase (step 5 of the guide).';
  return e?.message || String(e);
};

// ---------- drawing ----------
function draw() {
  // keep what the person is typing across redraws
  const vals = {}, f = document.activeElement, fid = f?.id, sel = f && 'selectionStart' in f ? [f.selectionStart, f.selectionEnd] : null;
  document.querySelectorAll('#root input[id],#root select[id],#root textarea[id]').forEach(e => vals[e.id] = e.value);
  root.innerHTML = mode === 'setup' ? vSetup() : mode === 'auth' ? vAuth() : mode === 'app' ? vApp() : root.innerHTML;
  for (const [id, v] of Object.entries(vals)) { const e = document.getElementById(id); if (e && e.dataset.keep !== 'no') e.value = v }
  if (fid) { const e = document.getElementById(fid); if (e) { e.focus({ preventScroll: true }); if (sel) try { e.setSelectionRange(...sel) } catch (x) { } } }
}

const gate = inner => `<div class="gate"><form class="card" id="gate-form" autocomplete="on"><img src="icon-180.png" alt=""><h1>Bag <em>Inventory</em></h1>${inner}<div class="err" role="alert">${esc(err)}</div></form></div>`;

function vSetup() {
  return gate(`<p>One-time setup on this device: paste the Firebase settings snippet (the part with apiKey, authDomain, projectId…).</p>
  <label>Firebase settings<textarea id="cfg-text" placeholder="const firebaseConfig = {&#10;  apiKey: &quot;…&quot;,&#10;  projectId: &quot;…&quot;,&#10;  …&#10;};"></textarea></label>
  <button class="pri" data-act="save-cfg" type="button">Save settings</button>
  <p style="font-size:13px">Tip: put the same snippet in config.js on GitHub and you never have to paste it on any device.</p>`);
}

function vAuth() {
  return gate(`<p>Sign in with the same account on your iPhone and your Mac, and they stay in sync.</p>
  <label>Email<input id="a-email" type="email" autocomplete="username" required></label>
  <label>Password<input id="a-pass" type="password" autocomplete="current-password" required minlength="6"></label>
  <button class="pri" data-act="sign-in" type="submit">Sign in</button>
  <button data-act="sign-up" type="button">Create my account (first time only)</button>
  <p style="font-size:13px">First time? Type your email and a new password above, then tap “Create my account”.</p>
  <button class="ghost" data-act="reset" type="button">Forgot password</button>`);
}

const icons = {
  boxes: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5 12 12l9-4.5M12 12v9"/></svg>',
  codes: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M5 8h14l-1.2 12H6.2z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/></svg>',
  find: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>'
};

function vApp() {
  const it = items();
  const online = navigator.onLine;
  const [cls, txt] = !online ? ['off', 'Offline · saved on this device'] : meta.pending ? ['wait', 'Syncing…'] : meta.fromCache ? ['wait', 'Connecting…'] : ['ok', 'Synced'];
  const stats = [[S.boxes.length, 'boxes'], [sum(it), 'bags'], [new Set(it.map(i => i.code)).size, 'codes in stock'], [new Set(it.map(i => i.code + '|' + i.color.toLowerCase())).size, 'code + color combos']];
  $('#dl-codes').innerHTML = S.types.map(t => `<option value="${esc(t.code)}">${esc(t.name || '')}</option>`).join('');
  $('#dl-colors').innerHTML = [...new Set(it.map(i => i.color))].sort().map(c => `<option value="${esc(c)}">`).join('');
  const body = ui.tab === 'codes' ? vCodes() : ui.tab === 'find' ? vFind() : (ui.box && box(ui.box) ? vBox(box(ui.box)) : vBoxes());
  return `<header><div class="wrap"><div class="top"><h1>Bag <em>Inventory</em></h1><span class="sync ${cls}"><i></i>${txt}</span></div>
    <div class="stats">${stats.map(([n, l]) => `<div><b>${n}</b><span>${l}</span></div>`).join('')}</div></div></header>
    <main><div class="wrap">${err ? `<div class="panel" style="border-color:var(--wine)"><span class="danger">${esc(err)}</span> <button class="ghost" data-act="dismiss">OK</button></div>` : ''}${body}</div></main>
    <nav>${[['boxes', 'Boxes'], ['codes', 'Bag codes'], ['find', 'Find']].map(([k, l]) => `<button data-tab="${k}" aria-current="${ui.tab === k}">${icons[k]}${l}</button>`).join('')}</nav>`;
}

function vBoxes() {
  const cards = boxesSorted().map(b => {
    const bi = items().filter(i => i.box === b.id);
    return `<button class="box" data-open="${b.id}"><span class="num"><small>№</small>${esc(b.n)}</span><span class="lbl">${esc(b.label)}</span><span class="meta">${plural(sum(bi), 'bag')} · ${plural(new Set(bi.map(i => i.code)).size, 'code')}</span></button>`;
  }).join('');
  return `<div class="bar"><h2>Boxes</h2></div><div class="grid">${cards}<button class="box new" data-act="new-box"><span class="num">+</span>New box №${nextN()}</button></div>
  ${S.boxes.length ? '' : '<p class="hint">Tap “New box” to start. Boxes are numbered for you.</p>'}`;
}

function groupByCode(list) {
  const g = {}; list.forEach(i => (g[i.code] ??= []).push(i));
  return Object.keys(g).sort().map(code => ({ code, rows: g[code].sort((a, b) => a.color.localeCompare(b.color)) }));
}

function vBox(b) {
  const bi = items().filter(i => i.box === b.id);
  const gs = groupByCode(bi).map(({ code, rows }) => `<div class="group"><div class="ghead"><span class="code">${esc(code)}</span><span class="meta">${esc(type(code)?.name || 'No name yet')}</span><span class="tot">${sum(rows)}</span></div>${rows.map(r => `<div class="row"><span class="c">${sw(r.color)}${esc(r.color)}</span><span class="qty"><button aria-label="One less ${esc(r.color)}" data-dec="${esc(r.id)}">−</button><b>${r.qty}</b><button aria-label="One more ${esc(r.color)}" data-inc="${esc(r.id)}">+</button></span><button class="ghost danger x" data-del="${esc(r.id)}" aria-label="Remove ${esc(r.color)}" title="Remove">✕</button></div>`).join('')}</div>`).join('');
  const others = boxesSorted().filter(x => x !== b);
  return `<div class="bar"><button class="ghost" data-act="back" style="padding-left:0">‹ All boxes</button></div>
  <div class="bar"><h2>Box №${esc(b.n)}</h2><label style="flex:1 1 200px">Label (optional)<input id="box-label" value="${esc(b.label)}" placeholder="e.g. Top shelf, Returns" data-keep="no"></label><label style="flex:0 1 110px">Box number<input id="box-n" type="number" inputmode="numeric" min="1" value="${esc(b.n)}" data-keep="no"></label></div>
  <form class="panel" id="add-form"><div class="form">
    <label>Bag code<input id="f-code" list="dl-codes" required autocomplete="off" autocapitalize="characters" placeholder="e.g. BG-1107"></label>
    <label>Color<input id="f-color" list="dl-colors" required autocomplete="off" placeholder="e.g. Black"></label>
    <label>How many<input id="f-qty" type="number" inputmode="numeric" min="1" value="1" required></label>
    <button class="pri">Add to box</button></div>
    <p class="hint" id="f-hint">${hintFor('')}</p></form>
  ${gs || '<div class="empty">Nothing in this box yet. Add the first bag above.</div>'}
  <div class="bar" style="margin-top:28px">${bi.length && others.length ? `<label style="flex:0 1 280px">Move everything to<select id="move-to" data-keep="no"><option value="">Pick a box</option>${others.map(o => `<option value="${o.id}">Box №${esc(o.n)}${o.label ? ' — ' + esc(o.label) : ''}</option>`).join('')}</select></label>` : ''}
  <button class="danger" data-act="del-box">${ui.arm === 'box' ? 'Tap again to delete box №' + esc(b.n) : 'Delete this box'}</button></div>`;
}
const hintFor = v => { const t = type(up(v)); return t ? esc((t.name || 'Known code') + (t.prev ? ' · new design of ' + t.prev : '')) : v ? 'New code — it gets added to Bag codes.' : 'Same code and color already in the box? It adds to the count.' };

function vCodes() {
  const it = items();
  const cards = S.types.slice().sort((a, b) => a.code.localeCompare(b.code)).map(t => {
    const mine = it.filter(i => i.code === t.code), cols = {};
    mine.forEach(i => { const k = i.color; cols[k] = (cols[k] || 0) + i.qty });
    const bxs = [...new Set(mine.map(i => i.b))].sort((a, b) => a.n - b.n);
    const nx = S.types.filter(x => x.prev === t.code).map(x => x.code);
    return `<div class="group"><div class="ghead"><span class="code">${esc(t.code)}</span>${nx.length ? `<span class="tag old">Old design → ${nx.map(esc).join(', ')}</span>` : ''}${t.prev ? `<span class="tag">New design of ${esc(t.prev)}</span>` : ''}<span class="tot">${sum(mine)}</span></div>
    <div class="row"><label style="flex:1 1 240px">Name / description<input data-name="${esc(t.code)}" value="${esc(t.name || '')}" placeholder="What does this bag look like?"></label></div>
    ${mine.length ? '' : '<!--'}<div class="row"><div class="chips">${Object.entries(cols).sort().map(([c, q]) => `<span class="chip">${sw(c)}${esc(c)} <b>${q}</b></span>`).join('')}</div></div>${mine.length ? '' : '-->'}
    <div class="row"><span class="meta" style="flex:1">${bxs.length ? 'In ' + bxs.map(b => `<a class="lnk" data-open="${b.id}">box №${esc(b.n)}</a>`).join(', ') : 'Not in any box'}</span>${mine.length ? '' : `<button class="ghost danger" data-delcode="${esc(t.code)}">${ui.arm === 'code:' + t.code ? 'Tap again to delete' : 'Delete code'}</button>`}</div></div>`;
  }).join('');
  return `<div class="bar"><h2>Bag codes</h2></div>
  <form class="panel" id="code-form"><div class="form codes">
    <label>New code<input id="c-code" required autocomplete="off" autocapitalize="characters" placeholder="e.g. BG-1203"></label>
    <label>Name / description<input id="c-name" placeholder="e.g. Canvas tote, zip top"></label>
    <label>New design of (optional)<select id="c-prev"><option value="">— brand new bag —</option>${S.types.slice().sort((a, b) => a.code.localeCompare(b.code)).map(t => `<option value="${esc(t.code)}">${esc(t.code)}${t.name ? ' — ' + esc(t.name) : ''}</option>`).join('')}</select></label>
    <button class="pri">Add code</button></div>
    <p class="hint">One code covers every color of the same bag. When the design changes, add the new code and pick the old one under “New design of”.</p></form>
  ${cards || '<div class="empty">No codes yet. Add one here, or just type a new code when you add a bag to a box.</div>'}`;
}

function vFind() {
  const q = ui.q.toLowerCase().trim();
  const rows = items().filter(i => !q || [i.code, i.color, type(i.code)?.name || '', i.b.label || '', '#' + i.b.n, 'box ' + i.b.n].some(s => s.toLowerCase().includes(q)))
    .sort((a, b) => a.code.localeCompare(b.code) || a.color.localeCompare(b.color) || a.b.n - b.b.n);
  return `<div class="bar"><h2>Find a bag</h2><button data-act="copy">Copy for a spreadsheet</button>${navigator.share ? '<button data-act="share">Share CSV</button>' : ''}</div>
  <label>Search by code, color, name or box<input id="q" type="search" placeholder="e.g. BG-1107, black, tote"></label>
  <p class="meta">${plural(sum(rows), 'bag')} in ${plural(new Set(rows.map(r => r.b)).size, 'box')}${q ? ' match' : ''}</p>
  ${rows.length ? `<table class="stack"><thead><tr><th>Code</th><th>Name</th><th>Color</th><th>Box</th><th style="text-align:right">Qty</th></tr></thead><tbody>${rows.map(r => `<tr><td data-l="Code" class="code">${esc(r.code)}</td><td data-l="Name">${esc(type(r.code)?.name || '')}</td><td data-l="Color">${sw(r.color)} ${esc(r.color)}</td><td data-l="Box"><a class="lnk" data-open="${r.b.id}">№${esc(r.b.n)}</a> ${esc(r.b.label || '')}</td><td data-l="Qty" class="n">${r.qty}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">No bags match.</div>'}
  <p class="hint" style="margin-top:28px">Signed in as ${esc(user?.email)} · <a class="lnk" data-act="sign-out">Sign out</a></p>`;
}

function csv() {
  const q = v => /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  return ['Box,Box label,Code,Name,Color,Qty', ...items().sort((a, b) => a.b.n - b.b.n || a.code.localeCompare(b.code))
    .map(i => [i.b.n, i.b.label || '', i.code, type(i.code)?.name || '', i.color, i.qty].map(v => q(String(v))).join(','))].join('\n');
}

// ---------- actions ----------
const go = fn => { fn(); keepUi(); draw() };

document.addEventListener('click', async e => {
  const t = e.target.closest('button,a'); if (!t) return;
  const d = t.dataset, b = ui.box && box(ui.box);
  if (d.act !== 'del-box' && !d.delcode) ui.arm = '';
  if (d.tab) return go(() => { ui.tab = d.tab; ui.box = null; scrollTo(0, 0) });
  if (d.open) return go(() => { ui.tab = 'boxes'; ui.box = d.open; scrollTo(0, 0) });
  const row = id => S.items.find(i => i.id === id);
  if (d.inc) { const r = row(d.inc); return store.addQty(r.box, r.code, r.color, 1) }
  if (d.dec) { const r = row(d.dec); return r.qty <= 1 ? store.removeItem(r.id) : store.addQty(r.box, r.code, r.color, -1) }
  if (d.del) return store.removeItem(d.del);
  if (d.delcode) {
    if (ui.arm !== 'code:' + d.delcode) return go(() => ui.arm = 'code:' + d.delcode);
    ui.arm = ''; S.types.filter(x => x.prev === d.delcode).forEach(x => store.setType(x.code, { prev: '' }));
    return store.deleteType(d.delcode);
  }
  switch (d.act) {
    case 'back': go(() => ui.box = null); break;
    case 'dismiss': err = ''; draw(); break;
    case 'new-box': { const id = store.addBox(nextN()); go(() => ui.box = id); setTimeout(() => $('#f-code')?.focus()); break }
    case 'del-box':
      if (ui.arm !== 'box') return go(() => ui.arm = 'box');
      ui.arm = ''; store.deleteBox(b.id, S.items.filter(i => i.box === b.id).map(i => i.id)); go(() => ui.box = null); break;
    case 'copy':
      navigator.clipboard?.writeText(csv().replace(/,/g, '\t')).then(() => t.textContent = 'Copied — paste into Numbers or Sheets', () => t.textContent = 'Copy blocked'); break;
    case 'share':
      try { await navigator.share({ files: [new File([csv()], 'bag-inventory.csv', { type: 'text/csv' })], title: 'Bag inventory' }) }
      catch (x) { if (x.name !== 'AbortError') try { await navigator.share({ text: csv() }) } catch (y) { } } break;
    case 'sign-out': store.signOut(); break;
    case 'save-cfg': {
      const c = parseConfig($('#cfg-text').value);
      if (!c) { err = 'Could not find apiKey and projectId in what you pasted.'; return draw() }
      localStorage.setItem(CFG_KEY, JSON.stringify(c)); location.reload(); break;
    }
    case 'sign-up': case 'reset': {
      const em = norm($('#a-email').value), pw = $('#a-pass').value;
      try {
        if (d.act === 'reset') { await store.resetPassword(em); err = 'Reset email sent to ' + em + '.' }
        else { err = ''; await store.signUp(em, pw) }
      } catch (x) { err = friendly(x) }
      draw(); break;
    }
  }
});

document.addEventListener('submit', async e => {
  e.preventDefault();
  const id = e.target.id;
  if (id === 'gate-form' && mode === 'auth') {
    try { err = ''; await store.signIn(norm($('#a-email').value), $('#a-pass').value) } catch (x) { err = friendly(x); draw() }
  }
  if (id === 'add-form') {
    const code = up($('#f-code').value), color = cap($('#f-color').value), qty = Math.max(1, parseInt($('#f-qty').value) || 1);
    if (!code || !color) return;
    store.addQty(ui.box, code, color, qty);
    $('#f-code').value = code; $('#f-qty').value = 1; $('#f-color').value = ''; $('#f-color').focus();
  }
  if (id === 'code-form') {
    const code = up($('#c-code').value); if (!code) return;
    if (type(code)) { $('#c-code').setCustomValidity('That code already exists'); return $('#c-code').reportValidity() }
    store.setType(code, { name: norm($('#c-name').value), prev: $('#c-prev').value });
    $('#c-code').value = ''; $('#c-name').value = ''; $('#c-prev').value = '';
  }
});

document.addEventListener('input', e => {
  const el = e.target;
  if (el.id === 'q') { ui.q = el.value; keepUi(); draw() }
  if (el.id === 'c-code') el.setCustomValidity('');
  if (el.id === 'f-code') $('#f-hint').innerHTML = hintFor(el.value);
});

document.addEventListener('change', e => {
  const el = e.target, b = ui.box && box(ui.box);
  if (el.dataset.name) store.setType(el.dataset.name, { name: norm(el.value) });
  if (el.id === 'box-label') store.updateBox(b.id, { label: norm(el.value) });
  if (el.id === 'box-n') {
    const n = parseInt(el.value);
    if (n > 0 && !S.boxes.some(x => x !== b && x.n === n)) store.updateBox(b.id, { n });
    else { el.value = b.n; err = 'Box №' + n + ' already exists.'; draw() }
  }
  if (el.id === 'move-to' && el.value) {
    const to = el.value; store.moveAll(to, S.items.filter(i => i.box === b.id && i.qty > 0)); go(() => ui.box = to);
  }
});

addEventListener('online', draw); addEventListener('offline', draw);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
// restore search box text after first draw
const restoreQ = () => { const q = $('#q'); if (q && !q.value) q.value = ui.q };
new MutationObserver(restoreQ).observe(root, { childList: true });
boot();

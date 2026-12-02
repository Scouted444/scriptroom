/* Scriptroom — screenplay writer. Supabase backend, invite-code signups. */
{
const SB_URL = 'https://wtthqpxbmptppgqptvqt.supabase.co';
const SB_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Ind0dGhxcHhibXB0cHBncXB0dnF0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYxODAwMTIsImV4cCI6MjExMTc1NjAxMn0.T-wREKfOuk9rgiCy3Gu79UqTAXW4J87B7i2ys67D4O0';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} }
};

// theme
const applyTheme = () => { const t = store.get('sr:theme', ''); if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; };
applyTheme();

if (!window.supabase) { document.body.innerHTML = '<p style="padding:24px;font-family:sans-serif">Scriptroom needs an internet connection the first time it opens. Connect and reload.</p>'; throw new Error('no supabase'); }
const sb = window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'sr-auth' } });

const TYPES = ['scene', 'action', 'character', 'paren', 'dialogue', 'transition'];
const NEXT = { scene: 'action', action: 'action', character: 'dialogue', paren: 'dialogue', dialogue: 'action', transition: 'scene' };
const EMPTY_SWITCH = { action: 'character', character: 'action', dialogue: 'action', paren: 'dialogue', transition: 'scene', scene: 'action' };
const CYCLE = ['action', 'character', 'dialogue', 'paren', 'transition', 'scene'];
const COLORS = [['White', '#ffffff'], ['Blue', '#cfe0fb'], ['Pink', '#f9cfdf'], ['Yellow', '#fbeeaa'], ['Green', '#cdebcf'], ['Goldenrod', '#efcf86'], ['Salmon', '#f7c4ae'], ['Charcoal', '#3a3b40']];

let user = null, profile = null, scripts = [], cur = null;
let saveTimer = null, dirty = false, saving = false;

/* ================= UI helpers ================= */
const toast = (msg) => { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2600); };
const show = id => { $$('.view').forEach(v => v.hidden = v.id !== id); };
const fmtDate = d => { const x = new Date(d), now = new Date(); const diff = (now - x) / 1000; if (diff < 60) return 'just now'; if (diff < 3600) return Math.floor(diff / 60) + ' min ago'; if (diff < 86400 && x.getDate() === now.getDate()) return x.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); return x.toLocaleDateString([], { month: 'short', day: 'numeric', year: x.getFullYear() === now.getFullYear() ? undefined : 'numeric' }); };

function modal(html, onMount) {
  const w = $('#modal'), box = $('#modalBox');
  box.innerHTML = html; w.hidden = false;
  const close = () => { w.hidden = true; box.innerHTML = ''; document.removeEventListener('keydown', onKey); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  w.onclick = e => { if (e.target === w) close(); };
  box.querySelectorAll('[data-close]').forEach(b => b.onclick = close);
  onMount && onMount(box, close);
  const f = box.querySelector('input,textarea,select'); f && setTimeout(() => f.focus(), 30);
  return close;
}
function confirmBox(title, text, okLabel, danger) {
  return new Promise(res => {
    modal(`<h3>${esc(title)}</h3><p>${esc(text)}</p><div class="acts"><button class="btn" data-close>Cancel</button><button class="btn ${danger ? 'danger' : 'primary'}" id="okB">${esc(okLabel)}</button></div>`, (box, close) => {
      box.querySelector('[data-close]').addEventListener('click', () => res(false));
      box.querySelector('#okB').onclick = () => { close(); res(true); };
      setTimeout(() => box.querySelector('#okB').focus(), 40);
    });
  });
}
function promptBox(title, label, value, okLabel) {
  return new Promise(res => {
    modal(`<h3>${esc(title)}</h3><form class="form" id="pf"><label>${esc(label)}<input id="pv" maxlength="120"></label><div class="acts"><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">${esc(okLabel || 'Save')}</button></div></form>`, (box, close) => {
      const i = box.querySelector('#pv'); i.value = value || '';
      box.querySelector('[data-close]').addEventListener('click', () => res(null));
      box.querySelector('#pf').onsubmit = e => { e.preventDefault(); close(); res(i.value.trim()); };
      setTimeout(() => i.select(), 40);
    });
  });
}
function openMenu(anchor, items) {
  const m = $('#menu');
  m.innerHTML = items.map((it, i) => it === '-' ? '<hr>' : it.head ? `<div class="mHead">${esc(it.head)}</div>` : `<button data-i="${i}">${esc(it.label)}</button>`).join('');
  m.hidden = false;
  const r = anchor.getBoundingClientRect(), mw = m.offsetWidth, mh = m.offsetHeight;
  let x = Math.min(r.right - mw, innerWidth - mw - 8); x = Math.max(8, x);
  let y = r.bottom + 6; if (y + mh > innerHeight - 8) y = Math.max(8, r.top - mh - 6);
  m.style.left = x + 'px'; m.style.top = y + 'px';
  m.onclick = e => { const b = e.target.closest('button[data-i]'); if (!b) return; m.hidden = true; items[+b.dataset.i].fn(); };
  setTimeout(() => document.addEventListener('pointerdown', function off(e) { if (!m.contains(e.target)) { m.hidden = true; document.removeEventListener('pointerdown', off); } }), 0);
}

/* ================= AUTH ================= */
const setTab = up => { $('#tabIn').setAttribute('aria-selected', !up); $('#tabUp').setAttribute('aria-selected', up); $('#fIn').hidden = up; $('#fUp').hidden = !up; };
$('#tabIn').onclick = () => setTab(false);
$('#tabUp').onclick = () => setTab(true);
if (new URLSearchParams(location.search).get('code')) { setTab(true); $('#upCode').value = new URLSearchParams(location.search).get('code'); }

$('#fIn').onsubmit = async e => {
  e.preventDefault(); const btn = e.submitter || $('#fIn button'); $('#inErr').textContent = ''; btn.disabled = true;
  const { error } = await sb.auth.signInWithPassword({ email: $('#inEmail').value.trim(), password: $('#inPass').value });
  btn.disabled = false;
  if (error) $('#inErr').textContent = /invalid/i.test(error.message) ? 'Wrong email or password.' : error.message;
};
$('#fUp').onsubmit = async e => {
  e.preventDefault(); const btn = e.submitter || $('#fUp button'); $('#upErr').textContent = ''; btn.disabled = true;
  const body = { name: $('#upName').value.trim(), email: $('#upEmail').value.trim(), password: $('#upPass').value, code: $('#upCode').value.trim() };
  try {
    const r = await fetch(SB_URL + '/functions/v1/signup', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Signup failed.');
    const { error } = await sb.auth.signInWithPassword({ email: body.email, password: body.password });
    if (error) throw error;
    toast('Welcome to Scriptroom');
  } catch (err) { $('#upErr').textContent = err.message || 'Signup failed. Check your connection.'; }
  btn.disabled = false;
};

let booted = false, openingId = null;
sb.auth.onAuthStateChange((ev, session) => {
  const u = session?.user || null;
  const same = booted && u?.id === user?.id;
  user = u;
  if (same) return;
  booted = true;
  setTimeout(route, 0);
});

async function route() {
  $('#boot').classList.add('gone');
  if (!user) { cur = null; show('vAuth'); return; }
  profile = { display_name: user.user_metadata?.display_name || user.email.split('@')[0] };
  $('#acctName').textContent = profile.display_name;
  $('#avatar').textContent = (profile.display_name[0] || '?').toUpperCase();
  const h = location.hash.slice(1);
  await loadLibrary();
  if (h && scripts.some(s => s.id === h)) openScript(h); else { show('vLib'); renderLib(); }
}

/* ================= LIBRARY ================= */
async function loadLibrary() {
  const { data, error } = await sb.from('scripts').select('id,title,meta,words,updated_at,created_at').order('updated_at', { ascending: false });
  if (error) { scripts = store.get('sr:lib:' + user.id, []); toast('Offline — showing saved list'); return; }
  scripts = data; store.set('sr:lib:' + user.id, data);
}
function renderLib() {
  const q = $('#libSearch').value.trim().toLowerCase();
  let list = scripts.filter(s => !q || s.title.toLowerCase().includes(q) || (s.meta?.author || '').toLowerCase().includes(q));
  if ($('#libSort').value === 'title') list = [...list].sort((a, b) => a.title.localeCompare(b.title));
  const g = $('#libGrid');
  g.innerHTML = `<button class="card newCard" id="newCard"><div class="cover"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>New script</div></button>` +
    list.map(s => {
      const c = s.meta?.color || '#ffffff', dark = c === '#3a3b40';
      return `<div class="card" data-id="${esc(s.id)}" role="button" tabindex="0" aria-label="Open ${esc(s.title)}">
        <div class="cover" style="--c:${esc(c)};${dark ? 'color:#f2f2f2' : ''}"><span class="brad t"></span><span class="brad b"></span>
          <div class="coverTitle">${esc(s.title || 'Untitled')}</div>
          ${s.meta?.author ? `<div class="coverBy">by ${esc(s.meta.author)}</div>` : ''}</div>
        <div class="cardMeta"><span>${esc(fmtDate(s.updated_at))} · ${Math.max(1, Math.round((s.words || 0) / 180))} pp</span>
        <button class="btn icon ghost" data-more="${esc(s.id)}" aria-label="More for ${esc(s.title)}"><svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></svg></button></div>
      </div>`;
    }).join('') + (list.length ? '' : (q ? '<p class="empty">No scripts match that search.</p>' : '<p class="empty">No scripts yet. Start one, or import a .fountain or Final Draft (.fdx) file.</p>'));
  $('#newCard').onclick = newScriptDialog;
}
$('#libSearch').oninput = renderLib;
$('#libSort').onchange = renderLib;
$('#btnNew').onclick = () => newScriptDialog();
$('#libGrid').addEventListener('click', e => {
  const more = e.target.closest('[data-more]');
  if (more) { e.stopPropagation(); const s = scripts.find(x => x.id === more.dataset.more); cardMenu(more, s); return; }
  const c = e.target.closest('.card[data-id]'); if (c) openScript(c.dataset.id);
});
$('#libGrid').addEventListener('keydown', e => { if (e.key === 'Enter') { const c = e.target.closest('.card[data-id]'); c && openScript(c.dataset.id); } });

function cardMenu(btn, s) {
  openMenu(btn, [
    { label: 'Open', fn: () => openScript(s.id) },
    { label: 'Rename', fn: async () => { const t = await promptBox('Rename script', 'Title', s.title, 'Rename'); if (t) { await sb.from('scripts').update({ title: t }).eq('id', s.id); s.title = t; renderLib(); } } },
    { label: 'Duplicate', fn: () => duplicateScript(s.id) },
    '-',
    { label: 'Delete', fn: async () => { if (await confirmBox('Delete script?', `"${s.title}" and all its saved versions will be deleted. This can't be undone.`, 'Delete', true)) { const { error } = await sb.from('scripts').delete().eq('id', s.id); if (error) return toast('Could not delete: ' + error.message); scripts = scripts.filter(x => x.id !== s.id); store.del('sr:s:' + s.id); renderLib(); toast('Deleted'); } } }
  ]);
}
async function duplicateScript(id) {
  const { data, error } = await sb.from('scripts').select('*').eq('id', id).single();
  if (error) return toast('Could not duplicate');
  const { data: n, error: e2 } = await sb.from('scripts').insert({ title: data.title + ' (copy)', meta: data.meta, body: data.body, notes: data.notes, words: data.words }).select('id,title,meta,words,updated_at,created_at').single();
  if (e2) return toast('Could not duplicate');
  scripts.unshift(n); renderLib(); toast('Duplicated');
}

const SAMPLE = [
  ['transition', 'FADE IN:'], ['scene', 'INT. ALL-NIGHT DINER - 3 AM'],
  ['action', 'Rain streaks the windows. A neon OPEN sign buzzes, half the letters dead.'],
  ['action', 'MAYA (30s, soaked, sharp-eyed) slides into a booth across from EDDIE (60s), who is working through his fourth cup of coffee.'],
  ['character', 'MAYA'], ['dialogue', 'You still come here.'],
  ['character', 'EDDIE'], ['paren', 'not looking up'], ['dialogue', 'Pie\'s good. People leave you alone.'],
  ['action', 'She pushes a folded napkin across the table. He doesn\'t touch it.'],
  ['character', 'MAYA'], ['dialogue', 'I found it, Eddie. The map.'],
  ['character', 'EDDIE'], ['dialogue', 'Then you should burn it.'],
  ['transition', 'CUT TO:'], ['scene', 'EXT. DINER PARKING LOT - CONTINUOUS'],
  ['action', 'Maya steps into the rain. Behind her, through the window, Eddie finally unfolds the napkin.']
];
function newScriptDialog() {
  modal(`<h3>New script</h3><form class="form" id="nf">
    <label>Title<input id="nt" maxlength="120" placeholder="Untitled"></label>
    <label>Written by<input id="na" maxlength="120"></label>
    <label class="check"><input type="checkbox" id="ns"> Start with a short sample scene</label>
    <div class="acts"><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">Create</button></div></form>`, (box, close) => {
    box.querySelector('#na').value = profile.display_name || '';
    box.querySelector('#nf').onsubmit = async e => {
      e.preventDefault();
      const title = box.querySelector('#nt').value.trim() || 'Untitled';
      const blocks = box.querySelector('#ns').checked ? SAMPLE.map(([t, x]) => ({ t, x })) : [{ t: 'scene', x: '' }];
      const author = box.querySelector('#na').value.trim();
      close(); await createScript(title, { author, credit: 'Written by', color: '#ffffff' }, blocks);
    };
  });
}
async function createScript(title, meta, blocks, notes = '') {
  const { data, error } = await sb.from('scripts').insert({ title, meta, body: JSON.stringify(blocks), notes, words: countWords(blocks) }).select('id,title,meta,words,updated_at,created_at').single();
  if (error) { toast('Could not create: ' + error.message); return; }
  scripts.unshift(data); openScript(data.id);
}

/* ---------- import ---------- */
$('#importFile').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const text = await f.text();
  let res;
  try { res = /\.fdx$/i.test(f.name) || /<FinalDraft/i.test(text.slice(0, 500)) ? fromFDX(text) : fromFountain(text); }
  catch { return toast('Could not read that file'); }
  if (!res.blocks.length) return toast('That file looks empty');
  const title = res.meta.title || f.name.replace(/\.[^.]+$/, '');
  await createScript(title, { color: '#ffffff', credit: 'Written by', ...res.meta, title: undefined }, res.blocks);
  toast('Imported ' + title);
};

/* ================= FORMAT CONVERSION ================= */
const SCENE_RE = /^(int|ext|est|int\.?\/ext|i\/e)[\.\s]/i;
function fromFountain(src, noTitle) {
  const lines = src.replace(/\r\n?/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '').split('\n');
  const meta = {}; let i = 0;
  if (!noTitle && /^\s*(title|credit|author|authors|source|draft date|contact|notes|copyright)\s*:/i.test(lines[0] || '')) {
    let key = '';
    for (; i < lines.length && lines[i].trim() !== ''; i++) {
      const m = lines[i].match(/^([A-Za-z ]+):\s*(.*)$/);
      if (m) { key = m[1].trim().toLowerCase(); meta[key] = m[2].trim(); }
      else if (key) meta[key] = (meta[key] ? meta[key] + '\n' : '') + lines[i].trim();
    }
  }
  const out = [];
  const blank = k => k < 0 || k >= lines.length || lines[k].trim() === '';
  for (; i < lines.length; i++) {
    let L = lines[i].replace(/\[\[[\s\S]*?\]\]/g, '').trimEnd();
    const T = L.trim(); if (!T) continue;
    if (/^(#|=(?!=))/.test(T) || /^===+$/.test(T)) continue;
    if (T.startsWith('.') && !T.startsWith('..')) { out.push({ t: 'scene', x: T.slice(1).replace(/\s*#[^#]+#\s*$/, '') }); continue; }
    if (SCENE_RE.test(T) && blank(i - 1)) { out.push({ t: 'scene', x: T.replace(/\s*#[^#]+#\s*$/, '') }); continue; }
    if (T.startsWith('>') && T.endsWith('<')) { out.push({ t: 'action', x: T.slice(1, -1).trim() }); continue; }
    if (T.startsWith('>')) { out.push({ t: 'transition', x: T.slice(1).trim() }); continue; }
    if (/^[A-Z0-9 .'\-]+TO:$/.test(T) && blank(i - 1) && blank(i + 1)) { out.push({ t: 'transition', x: T }); continue; }
    if (T.startsWith('!')) { out.push({ t: 'action', x: T.slice(1) }); continue; }
    const isChar = T.startsWith('@') || (/[A-Z]/.test(T) && T === T.toUpperCase() && !/[a-z]/.test(T.replace(/\(.*?\)/g, '')) && blank(i - 1) && !blank(i + 1));
    if (isChar) {
      out.push({ t: 'character', x: T.replace(/^@/, '').replace(/\s*\^$/, '') });
      for (i++; i < lines.length && lines[i].trim() !== ''; i++) {
        const D = lines[i].trim();
        if (/^\(.*\)$/.test(D)) out.push({ t: 'paren', x: D.slice(1, -1) });
        else { const prev = out[out.length - 1]; if (prev.t === 'dialogue') prev.x += ' ' + D; else out.push({ t: 'dialogue', x: D }); }
      }
      continue;
    }
    out.push({ t: 'action', x: T });
  }
  const m = {};
  if (meta.title) m.title = meta.title.replace(/[_*]/g, '').replace(/\n/g, ' ');
  if (meta.credit) m.credit = meta.credit;
  if (meta.author || meta.authors) m.author = meta.author || meta.authors;
  if (meta.source) m.source = meta.source;
  if (meta['draft date']) m.date = meta['draft date'];
  if (meta.contact) m.contact = meta.contact;
  return { meta: m, blocks: out };
}
function toFountain(meta, title, blocks) {
  const tp = [`Title: ${title}`, `Credit: ${meta.credit || 'Written by'}`];
  if (meta.author) tp.push(`Author: ${meta.author}`);
  if (meta.source) tp.push(`Source: ${meta.source}`);
  if (meta.date) tp.push(`Draft date: ${meta.date}`);
  if (meta.contact) tp.push('Contact:\n' + meta.contact.split('\n').map(l => '    ' + l).join('\n'));
  const o = [];
  blocks.forEach((b, i) => {
    const x = b.x.trim(); if (!x && b.t !== 'action') return;
    const prev = blocks[i - 1]?.t;
    const tight = (b.t === 'dialogue' || b.t === 'paren') && ['character', 'paren', 'dialogue'].includes(prev);
    if (!tight && o.length) o.push('');
    if (b.t === 'scene') o.push(SCENE_RE.test(x) ? x.toUpperCase() : '.' + x.toUpperCase());
    else if (b.t === 'character') o.push(/[a-z]/.test(x.replace(/\(.*?\)/g, '')) || !/[A-Za-z]/.test(x) ? '@' + x : x.toUpperCase());
    else if (b.t === 'paren') o.push('(' + x + ')');
    else if (b.t === 'dialogue') o.push(x);
    else if (b.t === 'transition') o.push(/TO:$/i.test(x) ? x.toUpperCase() : '> ' + x.toUpperCase());
    else {
      const needBang = SCENE_RE.test(x) || (x === x.toUpperCase() && /[A-Z]/.test(x)) || x.startsWith('>') || x.startsWith('.');
      o.push((needBang ? '!' : '') + x);
    }
  });
  return tp.join('\n') + '\n\n' + o.join('\n') + '\n';
}
const FDX_MAP = { 'Scene Heading': 'scene', 'Action': 'action', 'Character': 'character', 'Parenthetical': 'paren', 'Dialogue': 'dialogue', 'Transition': 'transition', 'Shot': 'scene', 'General': 'action' };
const FDX_BACK = { scene: 'Scene Heading', action: 'Action', character: 'Character', paren: 'Parenthetical', dialogue: 'Dialogue', transition: 'Transition' };
function fromFDX(xml) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const blocks = [];
  doc.querySelectorAll('Content > Paragraph').forEach(p => {
    const t = FDX_MAP[p.getAttribute('Type')] || 'action';
    let x = [...p.querySelectorAll('Text')].map(n => n.textContent).join('').replace(/\s+/g, ' ').trim();
    if (t === 'paren') x = x.replace(/^\(|\)$/g, '');
    if (x || t === 'action') blocks.push({ t, x });
  });
  const meta = {};
  const tp = [...doc.querySelectorAll('TitlePage Paragraph')].map(p => p.textContent.trim()).filter(Boolean);
  if (tp[0]) meta.title = tp[0];
  return { meta, blocks: blocks.filter((b, i) => b.x || blocks[i - 1]?.x) };
}
function toFDX(meta, title, blocks) {
  const x = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const paras = blocks.filter(b => b.x.trim()).map(b => `    <Paragraph Type="${FDX_BACK[b.t]}"><Text>${x(b.t === 'paren' ? '(' + b.x + ')' : b.x)}</Text></Paragraph>`).join('\n');
  const tp = [title, '', meta.credit || 'Written by', '', meta.author || ''].map(l => `      <Paragraph Alignment="Center"><Text>${x(l)}</Text></Paragraph>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8" standalone="no" ?>\n<FinalDraft DocumentType="Script" Template="No" Version="5">\n  <Content>\n${paras}\n  </Content>\n  <TitlePage>\n    <Content>\n${tp}\n    </Content>\n  </TitlePage>\n</FinalDraft>\n`;
}

/* ================= EDITOR ================= */
const page = $('#page');
let undoS = [], redoS = [], lastKind = '', lastT = 0;

const mk = (t, x) => { const d = document.createElement('div'); d.className = 'b'; d.dataset.t = t; setText(d, x); return d; };
function setText(el, x) { if (x) el.textContent = x; else el.innerHTML = '<br>'; }
const txt = el => el.textContent.replace(/ /g, ' ');
const read = () => [...page.children].map(el => ({ t: el.dataset.t || 'action', x: txt(el) }));
function render(blocks) {
  if (!blocks.length) blocks = [{ t: 'scene', x: '' }];
  page.innerHTML = blocks.map(b => `<div class="b" data-t="${TYPES.includes(b.t) ? b.t : 'action'}">${esc(b.x) || '<br>'}</div>`).join('');
}
const idx = el => Array.prototype.indexOf.call(page.children, el);
function blockAt(node, off) {
  if (node === page) return page.children[Math.min(off, page.children.length - 1)] || null;
  while (node && node.parentNode !== page) node = node.parentNode;
  return node || null;
}
function offIn(block, node, off) {
  if (node === page) return 0;
  const r = document.createRange(); r.selectNodeContents(block);
  try { r.setEnd(node, off); } catch { return 0; }
  return r.toString().length;
}
function getSel() {
  const s = getSelection(); if (!s.rangeCount) return null;
  const r = s.getRangeAt(0);
  if (!page.contains(r.startContainer) && r.startContainer !== page) return null;
  const a = blockAt(r.startContainer, r.startOffset), b = blockAt(r.endContainer, r.endOffset);
  if (!a || !b) return null;
  let ao = offIn(a, r.startContainer, r.startOffset), bo = offIn(b, r.endContainer, r.endOffset);
  if (r.endContainer === page && r.endOffset > idx(b)) bo = txt(b).length;
  return { a: idx(a), ao, b: idx(b), bo, collapsed: r.collapsed };
}
function setCaret(i, off, endI, endOff) {
  const pos = (el, o) => {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n, left = o;
    while ((n = w.nextNode())) { if (left <= n.length) return [n, left]; left -= n.length; }
    return [el, el.childNodes.length && el.lastChild.nodeName === 'BR' ? 0 : el.childNodes.length];
  };
  const el = page.children[Math.max(0, Math.min(i, page.children.length - 1))]; if (!el) return;
  const r = document.createRange();
  const [n, o] = pos(el, off); r.setStart(n, o);
  if (endI != null) { const [n2, o2] = pos(page.children[endI], endOff); r.setEnd(n2, o2); } else r.collapse(true);
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  keepVisible(el);
}
function keepVisible(el) {
  const desk = $('#desk'), r = el.getBoundingClientRect(), dr = desk.getBoundingClientRect();
  const bottomLimit = Math.min(dr.bottom, (window.visualViewport ? visualViewport.height + visualViewport.offsetTop : innerHeight)) - 150;
  if (r.bottom > bottomLimit) desk.scrollTop += r.bottom - bottomLimit;
  else if (r.top < dr.top + 20) desk.scrollTop -= dr.top + 20 - r.top;
}

const snap = () => ({ b: read(), c: getSel() });
function pushUndo(kind) {
  const now = Date.now();
  if (kind === 'type' && lastKind === 'type' && now - lastT < 1500) { lastT = now; return; }
  undoS.push(snap()); if (undoS.length > 300) undoS.shift(); redoS = []; lastKind = kind; lastT = now;
}
function restore(s) { render(s.b); if (s.c) setCaret(s.c.b, s.c.bo); changed(); }
function undo() { if (!undoS.length) return toast('Nothing to undo'); redoS.push(snap()); restore(undoS.pop()); lastKind = ''; }
function redo() { if (!redoS.length) return; undoS.push(snap()); restore(redoS.pop()); lastKind = ''; }

function setType(el, t) { if (!el || el.dataset.t === t) return; el.dataset.t = t; }
function changeType(t) {
  const s = getSel(); if (!s) { page.focus(); return; }
  pushUndo('struct');
  for (let i = s.a; i <= s.b; i++) setType(page.children[i], t);
  setCaret(s.a, s.ao, s.collapsed ? null : s.b, s.collapsed ? null : s.bo);
  changed();
}
function deleteRange(s) {
  const A = page.children[s.a], B = page.children[s.b];
  const nt = txt(A).slice(0, s.ao) + txt(B).slice(s.bo);
  for (let i = s.b; i > s.a; i--) page.children[i].remove();
  setText(A, nt); setCaret(s.a, s.ao);
  return { a: s.a, ao: s.ao, b: s.a, bo: s.ao, collapsed: true };
}
function insertAt(s, data) {
  const el = page.children[s.a], x = txt(el);
  setText(el, x.slice(0, s.ao) + data + x.slice(s.ao)); setCaret(s.a, s.ao + data.length);
}
function enter(s) {
  pushUndo('struct');
  if (!s.collapsed) s = deleteRange(s);
  const el = page.children[s.a], x = txt(el), t = el.dataset.t;
  if (!x.trim()) { setType(el, EMPTY_SWITCH[t]); setText(el, ''); setCaret(s.a, 0); changed(); return; }
  const before = x.slice(0, s.ao), after = x.slice(s.ao);
  if (!before && after) { el.before(mk(t === 'scene' ? 'action' : t, '')); setCaret(s.a + 1, 0); changed(); return; }
  let nt = after ? t : NEXT[t];
  if (t === 'character' || t === 'paren') nt = 'dialogue';
  setText(el, before);
  if (t === 'scene' || t === 'character' || t === 'transition') setText(el, before.trimEnd());
  el.after(mk(nt, after.replace(/^\s+/, '')));
  setCaret(s.a + 1, 0); changed();
}
function backspaceStart(i) {
  const el = page.children[i];
  if (i === 0) { if (el.dataset.t !== 'action' && !txt(el)) { pushUndo('struct'); setType(el, 'action'); changed(); } return; }
  pushUndo('struct');
  const prev = page.children[i - 1], px = txt(prev), x = txt(el);
  if (!x) { el.remove(); setCaret(i - 1, px.length); changed(); return; }
  if (!px) { prev.remove(); setCaret(i - 1, 0); changed(); return; }
  setText(prev, px + x); el.remove(); setCaret(i - 1, px.length); changed();
}
function deleteEnd(i) {
  const el = page.children[i], nx = page.children[i + 1]; if (!nx) return;
  pushUndo('struct'); const x = txt(el);
  setText(el, x + txt(nx)); nx.remove(); setCaret(i, x.length); changed();
}
function pasteText(s, data) {
  pushUndo('struct');
  if (!s.collapsed) s = deleteRange(s);
  data = data.replace(/\r\n?/g, '\n').replace(/\t/g, ' ');
  if (!data.includes('\n')) { insertAt(s, data); changed(); return; }
  const parsed = fromFountain(data, true).blocks;
  if (!parsed.length) return;
  const el = page.children[s.a], x = txt(el), before = x.slice(0, s.ao), after = x.slice(s.ao);
  let startIdx = s.a;
  if (before.trim()) { setText(el, before); startIdx = s.a + 1; } else el.remove();
  const ref = page.children[startIdx] || null;
  parsed.forEach(b => page.insertBefore(mk(b.t, b.x), ref));
  const last = startIdx + parsed.length - 1, lx = txt(page.children[last]);
  if (after) setText(page.children[last], lx + after);
  setCaret(last, lx.length); changed();
}
function normalize() {
  let fixed = false;
  [...page.childNodes].forEach(n => {
    if (n.nodeType === 3) { if (n.textContent.trim() || n.textContent.length) { const d = mk('action', n.textContent); page.replaceChild(d, n); fixed = true; } else n.remove(); }
    else if (n.nodeType === 1 && !(n.nodeName === 'DIV' && n.classList.contains('b'))) { const d = mk(n.dataset?.t || 'action', n.textContent); page.replaceChild(d, n); fixed = true; }
    else if (n.nodeType === 1 && n.querySelector('*:not(br)')) { const s = getSel(); setText(n, n.textContent); if (s) setCaret(s.a, s.ao); }
    else if (n.nodeType === 1 && !TYPES.includes(n.dataset.t)) n.dataset.t = 'action';
  });
  if (!page.children.length) { page.appendChild(mk('scene', '')); setCaret(0, 0); }
  if (fixed) { const s = getSel(); s && setCaret(s.a, s.ao); }
}

page.addEventListener('beforeinput', e => {
  const t = e.inputType;
  if (t === 'historyUndo') { e.preventDefault(); undo(); return; }
  if (t === 'historyRedo') { e.preventDefault(); redo(); return; }
  if (t.startsWith('format')) { e.preventDefault(); return; }
  const s = getSel(); if (!s) return;
  if (t === 'insertParagraph' || t === 'insertLineBreak') { e.preventDefault(); enter(s); return; }
  if (t === 'insertFromPaste' || t === 'insertFromDrop' || t === 'insertFromYank') {
    const d = e.dataTransfer?.getData('text/plain'); if (d != null) { e.preventDefault(); pasteText(s, d); } return;
  }
  const el = page.children[s.a];
  if (t === 'insertText' && s.collapsed && e.data === '(' && el.dataset.t === 'dialogue' && !txt(el)) { e.preventDefault(); pushUndo('struct'); setType(el, 'paren'); changed(); return; }
  if (t === 'insertText' && s.collapsed && e.data === ')' && el.dataset.t === 'paren' && s.ao === txt(el).length) { e.preventDefault(); enter(s); return; }
  if (s.a !== s.b) {
    if (t.startsWith('insertComposition')) return;
    e.preventDefault(); pushUndo('struct'); const ns = deleteRange(s);
    if (t === 'insertText' && e.data) insertAt(ns, e.data);
    changed(); return;
  }
  const back = t === 'deleteContentBackward' || t === 'deleteWordBackward' || t === 'deleteSoftLineBackward' || t === 'deleteHardLineBackward';
  const fwd = t === 'deleteContentForward' || t === 'deleteWordForward' || t === 'deleteSoftLineForward' || t === 'deleteHardLineForward';
  if (back && s.collapsed && s.ao === 0) { e.preventDefault(); backspaceStart(s.a); return; }
  if (fwd && s.collapsed && s.ao >= txt(el).length) { e.preventDefault(); deleteEnd(s.a); return; }
  pushUndo('type');
});
page.addEventListener('paste', e => {
  const d = e.clipboardData?.getData('text/plain'); e.preventDefault();
  const s = getSel(); if (s && d) pasteText(s, d);
});
page.addEventListener('drop', e => { e.preventDefault(); });
page.addEventListener('input', () => {
  normalize();
  const s = getSel();
  if (s) {
    const el = page.children[s.a], x = txt(el);
    if (el.dataset.t === 'action' && SCENE_RE.test(x) && x.length <= 12) { setType(el, 'scene'); }
    if (el.dataset.t === 'action' && /^[A-Z][A-Z .'\-]* TO:$/.test(x)) { setType(el, 'transition'); }
  }
  changed();
});
page.addEventListener('keydown', e => {
  const mod = e.ctrlKey || e.metaKey;
  if (e.key === 'Tab') {
    e.preventDefault();
    const s = getSel(); if (!s) return;
    const sug = $('#sugg button');
    if (!e.shiftKey && sug && txt(page.children[s.a]).trim()) { acceptSugg(sug.dataset.v); return; }
    const t = page.children[s.a].dataset.t, k = CYCLE.indexOf(t);
    changeType(CYCLE[(k + (e.shiftKey ? CYCLE.length - 1 : 1)) % CYCLE.length]);
    return;
  }
  if (mod && !e.altKey && /^[1-6]$/.test(e.key)) { e.preventDefault(); changeType(TYPES[+e.key - 1]); return; }
  if (mod && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && e.key === 'y') { e.preventDefault(); redo(); return; }
  if (mod && (e.key === 'b' || e.key === 'i' || e.key === 'u')) { e.preventDefault(); return; }
});
document.addEventListener('keydown', e => {
  if ($('#vEd').hidden) return;
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key === 'f') { e.preventDefault(); openFind(); }
  if (mod && e.key === 's') { e.preventDefault(); saveNow(); }
  if (mod && e.key === 'p') { e.preventDefault(); printPDF(); }
  if (e.key === 'Escape' && document.body.classList.contains('focus')) toggleFocus();
});
document.addEventListener('selectionchange', () => { if (!$('#vEd').hidden) updateCaretUI(); });

/* current block highlight, toolbar state, suggestions */
let curEl = null;
function updateCaretUI() {
  const s = getSel();
  const el = s ? page.children[s.a] : null;
  if (curEl !== el) { curEl?.classList.remove('cur'); el?.classList.add('cur'); curEl = el; highlightScene(); }
  $$('#types button[data-t]').forEach(b => b.classList.toggle('on', !!el && b.dataset.t === el.dataset.t));
  renderSugg(el, s);
}
function charNames(exclude) {
  const m = new Map();
  [...page.children].forEach(c => { if (c.dataset.t === 'character' && c !== exclude) { const n = txt(c).toUpperCase().replace(/\s*\(.*$/, '').trim(); if (n) m.set(n, (m.get(n) || 0) + 1); } });
  return [...m.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0]);
}
function renderSugg(el, s) {
  const box = $('#sugg'); let opts = [];
  if (el && s && s.collapsed && document.activeElement === page) {
    const x = txt(el), X = x.toUpperCase().trim(), atEnd = s.ao >= x.length;
    if (el.dataset.t === 'character' && atEnd) {
      const names = charNames(el);
      if (!X) opts = names.slice(0, 6);
      else {
        opts = names.filter(n => n.startsWith(X) && n !== X).slice(0, 5);
        if (names.includes(X)) opts.push(X + " (CONT'D)", X + ' (V.O.)', X + ' (O.S.)');
      }
      opts = opts.map(o => ({ label: o, val: o }));
    } else if (el.dataset.t === 'scene' && atEnd) {
      if (!X) opts = ['INT. ', 'EXT. ', 'INT./EXT. '].map(o => ({ label: o.trim(), val: o }));
      else {
        const locs = [...new Set([...page.children].filter(c => c !== el && c.dataset.t === 'scene').map(c => txt(c).toUpperCase().replace(/\s+-\s+[^-]*$/, '').trim()).filter(Boolean))];
        const m = locs.filter(l => l.startsWith(X) && l !== X).slice(0, 4).map(l => ({ label: l, val: l }));
        if (/^(INT|EXT|EST|I\/E)/.test(X) && X.length > 5 && !/ - /.test(X)) ['DAY', 'NIGHT', 'CONTINUOUS', 'LATER'].forEach(d => m.push({ label: '– ' + d, val: x.trimEnd() + ' - ' + d }));
        opts = m;
      }
    } else if (el.dataset.t === 'transition' && !X) {
      opts = ['CUT TO:', 'FADE OUT.', 'DISSOLVE TO:', 'SMASH CUT TO:', 'MATCH CUT TO:', 'FADE IN:'].map(o => ({ label: o, val: o }));
    }
  }
  box.innerHTML = opts.map((o, i) => `<button type="button" data-v="${esc(o.val)}">${esc(o.label)}${i === 0 && matchMedia('(pointer:fine)').matches ? '<kbd>Tab</kbd>' : ''}</button>`).join('');
}
function acceptSugg(v) {
  const s = getSel(); if (!s) return; const el = page.children[s.a];
  pushUndo('struct'); setText(el, v); setCaret(s.a, v.length); changed();
}
$('#sugg').addEventListener('pointerdown', e => {
  const b = e.target.closest('button'); if (!b) return; e.preventDefault(); acceptSugg(b.dataset.v);
});
$('#types').addEventListener('pointerdown', e => {
  const b = e.target.closest('button'); if (!b) return; e.preventDefault();
  if (b.dataset.t) changeType(b.dataset.t);
  else if (b.id === 'mUndo') undo(); else if (b.id === 'mRedo') redo();
});
// Keyboard-accessible activation for dock buttons
$('#types').addEventListener('click', e => { if (e.detail === 0) { const b = e.target.closest('button'); if (b?.dataset.t) changeType(b.dataset.t); } });
$('#btnUndo').onclick = undo; $('#btnRedo').onclick = redo;

// keep the dock above the on-screen keyboard
if (window.visualViewport) {
  const fit = () => { const vv = visualViewport; const off = innerHeight - vv.height - vv.offsetTop; $('#dock').style.transform = off > 1 ? `translateY(${-off}px)` : ''; };
  visualViewport.addEventListener('resize', fit); visualViewport.addEventListener('scroll', fit);
}

/* ---------- derived info: stats, scenes, characters ---------- */
function countWords(blocks) { return blocks.reduce((n, b) => n + (b.x.match(/\S+/g) || []).length, 0); }
function estPages(blocks) {
  const W = { scene: 58, action: 60, character: 38, paren: 24, dialogue: 35, transition: 60 };
  const GAP = { scene: 2, action: 1, character: 1, paren: 0, dialogue: 0, transition: 1 };
  let lines = 0;
  blocks.forEach((b, i) => { lines += (i ? GAP[b.t] : 0) + Math.max(1, Math.ceil((b.x.length + (b.t === 'paren' ? 2 : 0)) / W[b.t])); });
  return lines / 54;
}
let derivedTimer = null;
function changed() {
  if (!cur) return;
  dirty = true; setSave('pending', 'Editing…');
  store.set('sr:s:' + cur.id, { ...cur, body: JSON.stringify(read()), dirty: true, at: Date.now() });
  clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 1200);
  clearTimeout(derivedTimer); derivedTimer = setTimeout(derived, 250);
  updateCaretUI();
}
function derived() {
  const blocks = read(), pp = estPages(blocks), w = countWords(blocks);
  const sc = blocks.filter(b => b.t === 'scene' && b.x.trim()).length;
  $('#edStats').textContent = `${pp < 1 ? '<1' : pp.toFixed(pp < 10 ? 1 : 0)} pages · ${w.toLocaleString()} words · ${sc} scenes`;
  renderScenes(); renderChars();
}
function renderScenes() {
  const out = []; let n = 0, lastScene = null;
  [...page.children].forEach((el, i) => {
    if (el.dataset.t === 'scene') { n++; lastScene = { i, n, h: txt(el).trim() || '(untitled scene)', snip: '' }; out.push(lastScene); }
    else if (lastScene && !lastScene.snip && el.dataset.t === 'action') lastScene.snip = txt(el).slice(0, 80);
  });
  $('#pScenes').innerHTML = out.length ? out.map(s => `<button class="sc" data-i="${s.i}"><b>${s.n}</b><span>${esc(s.h)}</span>${s.snip ? `<small>${esc(s.snip)}</small>` : ''}</button>`).join('') : '<p class="paneEmpty">Scene headings show up here. Type INT. or EXT. to start one.</p>';
  highlightScene();
}
function highlightScene() {
  if (!curEl) return; let i = idx(curEl);
  while (i >= 0 && page.children[i]?.dataset.t !== 'scene') i--;
  $$('#pScenes .sc').forEach(b => b.classList.toggle('on', +b.dataset.i === i));
}
$('#pScenes').addEventListener('click', e => {
  const b = e.target.closest('.sc'); if (!b) return; const i = +b.dataset.i;
  closeSideMobile(); page.focus(); setCaret(i, 0);
  page.children[i].scrollIntoView({ block: 'start', behavior: 'smooth' });
});
function renderChars() {
  const m = new Map(); let scene = 0, cname = null;
  [...page.children].forEach(el => {
    const t = el.dataset.t;
    if (t === 'scene') scene++;
    if (t === 'character') { cname = txt(el).toUpperCase().replace(/\s*\(.*$/, '').trim(); if (cname) { const r = m.get(cname) || { lines: 0, words: 0, scenes: new Set() }; r.lines++; r.scenes.add(scene); m.set(cname, r); } }
    else if (t === 'dialogue' && cname && m.get(cname)) m.get(cname).words += (txt(el).match(/\S+/g) || []).length;
    else if (t !== 'paren') cname = null;
  });
  const rows = [...m.entries()].sort((a, b) => b[1].words - a[1].words);
  $('#pChars').innerHTML = rows.length ? rows.map(([n, r]) => `<div class="chRow" data-n="${esc(n)}"><span>${esc(n)}</span><span>${r.lines} lines · ${r.words} words · ${r.scenes.size} sc</span></div>`).join('') + '<p class="paneEmpty">Tap a name to rename that character everywhere.</p>' : '<p class="paneEmpty">Characters appear here once they speak.</p>';
}
$('#pChars').addEventListener('click', async e => {
  const r = e.target.closest('.chRow'); if (!r) return; const old = r.dataset.n;
  const nn = (await promptBox('Rename character', `Rename ${old} everywhere (headings and action too)`, old, 'Rename'))?.toUpperCase();
  if (!nn || nn === old) return;
  pushUndo('struct');
  const re = new RegExp('\\b' + old.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'gi');
  const blocks = read().map(b => ({ t: b.t, x: b.t === 'character' ? b.x.replace(re, nn) : b.x.replace(re, m => m === m.toUpperCase() ? nn : nn[0] + nn.slice(1).toLowerCase()) }));
  render(blocks); changed(); toast(`Renamed ${old} to ${nn}`);
});

/* ---------- side panel ---------- */
$$('.sideTabs button').forEach(b => b.onclick = () => {
  $$('.sideTabs button').forEach(x => x.setAttribute('aria-selected', x === b));
  const p = b.dataset.p; $('#pScenes').hidden = p !== 'scenes'; $('#pChars').hidden = p !== 'chars'; $('#pNotes').hidden = p !== 'notes'; $('#pVers').hidden = p !== 'vers';
  if (p === 'vers') loadVersions();
});
const isMobile = () => matchMedia('(max-width:900px)').matches;
$('#btnSide').onclick = () => {
  if (isMobile()) { $('#side').classList.toggle('open'); $('#scrim').classList.toggle('on', $('#side').classList.contains('open')); }
  else { $('#side').classList.toggle('closed'); store.set('sr:sideClosed', $('#side').classList.contains('closed')); }
};
function closeSideMobile() { $('#side').classList.remove('open'); $('#scrim').classList.remove('on'); }
$('#scrim').onclick = closeSideMobile;
let notesTimer;
$('#notes').oninput = () => { if (!cur) return; cur.notes = $('#notes').value; dirty = true; setSave('pending', 'Editing…'); clearTimeout(notesTimer); notesTimer = setTimeout(saveNow, 1200); };

/* ---------- versions ---------- */
async function loadVersions() {
  if (!cur) return;
  $('#verList').innerHTML = '<p class="paneEmpty">Loading…</p>';
  const { data, error } = await sb.from('snapshots').select('id,label,created_at').eq('script_id', cur.id).order('created_at', { ascending: false });
  if (error) { $('#verList').innerHTML = '<p class="paneEmpty">Versions need a connection.</p>'; return; }
  $('#verList').innerHTML = data.length ? data.map(v => `<div class="ver"><b>${esc(v.label || 'Untitled version')}</b><small>${esc(new Date(v.created_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }))}</small><div class="row"><button class="btn" data-restore="${v.id}">Restore</button><button class="btn ghost" data-del="${v.id}">Delete</button></div></div>`).join('') : '<p class="paneEmpty">Save a version before big rewrites so you can always go back.</p>';
}
$('#verForm').onsubmit = async e => {
  e.preventDefault(); if (!cur) return;
  const label = $('#verName').value.trim() || 'Version ' + new Date().toLocaleDateString();
  const { error } = await sb.from('snapshots').insert({ script_id: cur.id, label, title: cur.title, body: JSON.stringify(read()) });
  if (error) return toast('Could not save version');
  $('#verName').value = ''; toast('Version saved'); loadVersions();
};
$('#verList').addEventListener('click', async e => {
  const r = e.target.closest('[data-restore]'), d = e.target.closest('[data-del]');
  if (r) {
    if (!await confirmBox('Restore this version?', 'Your current pages will be replaced. You can press Undo right after if you change your mind.', 'Restore')) return;
    const { data, error } = await sb.from('snapshots').select('body').eq('id', r.dataset.restore).single();
    if (error) return toast('Could not load version');
    pushUndo('struct'); render(JSON.parse(data.body || '[]')); changed(); closeSideMobile(); toast('Version restored');
  }
  if (d) { if (!await confirmBox('Delete version?', 'This saved version will be gone for good.', 'Delete', true)) return; await sb.from('snapshots').delete().eq('id', d.dataset.del); loadVersions(); }
});

/* ---------- find & replace ---------- */
function openFind() { $('#findBar').hidden = false; const s = getSelection().toString(); if (s && !s.includes('\n')) $('#fq').value = s; $('#fq').focus(); $('#fq').select(); countFind(); }
$('#btnFind').onclick = () => $('#findBar').hidden ? openFind() : ($('#findBar').hidden = true);
$('#fClose').onclick = () => { $('#findBar').hidden = true; page.focus(); };
const fq = () => $('#fq').value;
function countFind() { const q = fq().toLowerCase(); if (!q) { $('#fCount').textContent = ''; return 0; } let n = 0; read().forEach(b => { let i = 0, x = b.x.toLowerCase(); while ((i = x.indexOf(q, i)) >= 0) { n++; i += q.length; } }); $('#fCount').textContent = n ? n + ' found' : 'None'; return n; }
$('#fq').oninput = countFind;
function findNext() {
  const q = fq().toLowerCase(); if (!q) return false;
  const blocks = read(), s = getSel() || { a: 0, bo: 0, b: 0 };
  const N = blocks.length;
  for (let k = 0; k <= N; k++) {
    const i = (s.b + k) % N, from = k === 0 ? s.bo : 0;
    const j = blocks[i].x.toLowerCase().indexOf(q, from);
    if (j >= 0 && !(k === N && j < 0)) { page.focus(); setCaret(i, j, i, j + q.length); page.children[i].scrollIntoView({ block: 'center' }); return true; }
  }
  toast('No matches'); return false;
}
$('#fNext').onclick = findNext;
$('#fq').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); findNext(); } if (e.key === 'Escape') $('#fClose').click(); };
$('#fRep').onclick = () => {
  const q = fq(), s = getSel();
  if (s && s.a === s.b && !s.collapsed && txt(page.children[s.a]).slice(s.ao, s.bo).toLowerCase() === q.toLowerCase()) {
    pushUndo('struct'); const el = page.children[s.a], x = txt(el), r = $('#fr').value;
    setText(el, x.slice(0, s.ao) + r + x.slice(s.bo)); setCaret(s.a, s.ao + r.length); changed(); countFind();
  }
  findNext();
};
$('#fAll').onclick = () => {
  const q = fq(); if (!q) return; const n = countFind(); if (!n) return toast('No matches');
  pushUndo('struct'); const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), r = $('#fr').value;
  render(read().map(b => ({ t: b.t, x: b.x.replace(re, () => r) }))); changed(); countFind(); toast(`Replaced ${n}`);
};

/* ---------- focus mode ---------- */
const exitBtn = document.createElement('button'); exitBtn.className = 'btn focusExit'; exitBtn.textContent = 'Exit focus'; document.body.appendChild(exitBtn);
function toggleFocus() { document.body.classList.toggle('focus'); if (document.body.classList.contains('focus')) { toast('Focus mode — Esc to exit'); page.focus(); } }
$('#btnFocus').onclick = toggleFocus; exitBtn.onclick = toggleFocus;

/* ---------- title page / details ---------- */
$('#edTitle').onclick = () => {
  const m = cur.meta || {};
  modal(`<h3>Title page &amp; details</h3><form class="form" id="tf">
    <label>Title<input id="tT" maxlength="120"></label>
    <div class="row2"><label>Credit<input id="tC" maxlength="60" placeholder="Written by"></label><label>Author(s)<input id="tA" maxlength="160"></label></div>
    <label>Based on (optional)<input id="tS" maxlength="160" placeholder="Based on the novel by…"></label>
    <div class="row2"><label>Draft / date<input id="tD" maxlength="60" placeholder="First draft, Dec 2026"></label><label>Contact<input id="tK" maxlength="200" placeholder="email or phone"></label></div>
    <label>Cover colour</label><div class="swatches" id="tColor">${COLORS.map(([n, c]) => `<button type="button" class="sw" style="--c:${c}" data-c="${c}" aria-label="${n}" title="${n}" aria-pressed="${(m.color || '#ffffff') === c}"></button>`).join('')}</div>
    <label class="check"><input type="checkbox" id="tN"> Show scene numbers</label>
    <label class="check"><input type="checkbox" id="tB"> Bold scene headings in PDF</label>
    <div class="acts"><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">Save</button></div></form>`, (box, close) => {
    box.querySelector('#tT').value = cur.title; box.querySelector('#tC').value = m.credit || 'Written by'; box.querySelector('#tA').value = m.author || '';
    box.querySelector('#tS').value = m.source || ''; box.querySelector('#tD').value = m.date || ''; box.querySelector('#tK').value = m.contact || '';
    box.querySelector('#tN').checked = !!m.numbers; box.querySelector('#tB').checked = m.bold !== false;
    let color = m.color || '#ffffff';
    box.querySelector('#tColor').onclick = e => { const b = e.target.closest('.sw'); if (!b) return; color = b.dataset.c; box.querySelectorAll('.sw').forEach(x => x.setAttribute('aria-pressed', x === b)); };
    box.querySelector('#tf').onsubmit = e => {
      e.preventDefault();
      cur.title = box.querySelector('#tT').value.trim() || 'Untitled';
      cur.meta = { ...m, credit: box.querySelector('#tC').value.trim() || 'Written by', author: box.querySelector('#tA').value.trim(), source: box.querySelector('#tS').value.trim(), date: box.querySelector('#tD').value.trim(), contact: box.querySelector('#tK').value.trim(), color, numbers: box.querySelector('#tN').checked, bold: box.querySelector('#tB').checked };
      applyMeta(); close(); dirty = true; saveNow();
    };
  });
};
function applyMeta() { $('#edTitle').textContent = cur.title; page.classList.toggle('numbers', !!cur.meta?.numbers); document.title = cur.title + ' · Scriptroom'; }

/* ---------- export ---------- */
function download(name, text, type) {
  const blob = new Blob([text], { type }); const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
const safeName = () => (cur.title || 'script').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_') || 'script';
$('#btnExport').onclick = e => openMenu(e.currentTarget, [
  { head: 'Export' },
  { label: 'PDF (print-ready)', fn: printPDF },
  { label: 'Fountain (.fountain)', fn: () => download(safeName() + '.fountain', toFountain(cur.meta || {}, cur.title, read()), 'text/plain') },
  { label: 'Final Draft (.fdx)', fn: () => download(safeName() + '.fdx', toFDX(cur.meta || {}, cur.title, read()), 'application/xml') },
  { label: 'Copy as Fountain text', fn: async () => { try { await navigator.clipboard.writeText(toFountain(cur.meta || {}, cur.title, read())); toast('Copied'); } catch { toast('Copy was blocked'); } } }
]);
function printPDF() {
  const m = cur.meta || {}, blocks = read().filter(b => b.x.trim());
  let n = 0;
  const pr = $('#print');
  pr.className = (m.bold !== false ? 'bold ' : '') + (m.numbers ? 'nums' : '');
  pr.innerHTML = `<div class="tp"><div class="tpT">${esc(cur.title)}</div><div class="tpB">${esc(m.credit || 'Written by')}\n\n${esc(m.author || '')}${m.source ? '\n\n' + esc(m.source) : ''}</div>${m.contact ? `<div class="tpC">${esc(m.contact)}</div>` : ''}${m.date ? `<div class="tpD">${esc(m.date)}</div>` : ''}</div>` +
    blocks.map((b, i) => `<div class="b${i === 0 ? ' first' : ''}" data-t="${b.t}"${b.t === 'scene' ? ` data-n="${++n}"` : ''}>${esc(b.x)}</div>`).join('');
  const t = document.title; document.title = safeName();
  setTimeout(() => { window.print(); document.title = t; }, 50);
  toast('Choose "Save as PDF" in the print window');
}

/* ---------- open / save ---------- */
async function openScript(id) {
  if (cur && dirty) await saveNow();
  openingId = id; show('vEd'); if (location.hash.slice(1) !== id) location.hash = id;
  page.innerHTML = ''; setSave('pending', 'Loading…');
  let s = null;
  const { data, error } = await sb.from('scripts').select('*').eq('id', id).single();
  const local = store.get('sr:s:' + id, null);
  if (!error) {
    s = data;
    if (local?.dirty && local.at > new Date(data.updated_at).getTime()) { s = { ...data, title: local.title, meta: local.meta, body: local.body, notes: local.notes }; dirty = true; }
  } else if (local) { s = local; toast('Offline — editing saved copy'); }
  else { toast('Could not open that script'); goLib(); return; }
  cur = { id: s.id, title: s.title, meta: s.meta || {}, notes: s.notes || '' };
  let blocks = []; try { blocks = JSON.parse(s.body || '[]'); } catch { blocks = fromFountain(s.body || '').blocks; }
  render(blocks); undoS = []; redoS = []; lastKind = '';
  $('#notes').value = cur.notes; applyMeta(); derived();
  if (store.get('sr:sideClosed', false) && !isMobile()) $('#side').classList.add('closed');
  setSave(dirty ? 'pending' : '', dirty ? 'Unsaved' : 'Saved');
  if (dirty) saveNow();
  $('#desk').scrollTop = 0;
  if (!matchMedia('(pointer:coarse)').matches) { page.focus(); const last = page.children.length - 1; setCaret(last, txt(page.children[last]).length); }
}
function setSave(cls, text) { const el = $('#saveState'); el.className = 'save ' + (cls || ''); el.textContent = text; }
async function saveNow() {
  if (!cur || !dirty) return;
  if (saving) { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 600); return; }
  saving = true; dirty = false; clearTimeout(saveTimer);
  const blocks = read(), body = JSON.stringify(blocks), words = countWords(blocks);
  const snapCur = { ...cur };
  setSave('pending', 'Saving…');
  const { data, error } = await sb.from('scripts').update({ title: snapCur.title, meta: snapCur.meta, body, notes: snapCur.notes, words }).eq('id', snapCur.id).select('updated_at').single();
  saving = false;
  if (error) {
    dirty = true; setSave('off', navigator.onLine ? 'Not saved — retrying' : 'Offline — saved on this device');
    store.set('sr:s:' + snapCur.id, { ...snapCur, body, dirty: true, at: Date.now() });
    clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 8000); return;
  }
  if (!dirty) { store.set('sr:s:' + snapCur.id, { ...snapCur, body, dirty: false, at: Date.now() }); setSave('', 'Saved'); }
  const li = scripts.find(x => x.id === snapCur.id);
  if (li) Object.assign(li, { title: snapCur.title, meta: snapCur.meta, words, updated_at: data.updated_at });
}
window.addEventListener('online', () => { if (dirty) saveNow(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && dirty) saveNow(); });
window.addEventListener('beforeunload', e => { if (dirty) { saveNow(); e.preventDefault(); } });

async function goLib() {
  if (dirty) await saveNow();
  cur = null; history.replaceState(null, '', location.pathname + location.search); document.title = 'Scriptroom';
  document.body.classList.remove('focus'); $('#findBar').hidden = true;
  show('vLib'); renderLib();
}
$('#btnBack').onclick = goLib;
window.addEventListener('hashchange', () => { if (!user) return; const h = location.hash.slice(1); if (!h && cur) goLib(); else if (h && h !== cur?.id && h !== openingId && scripts.some(s => s.id === h)) openScript(h); });

/* ---------- account ---------- */
$('#btnAcct').onclick = e => openMenu(e.currentTarget, [
  { head: user.email },
  { label: 'Change name', fn: async () => { const n = await promptBox('Your name', 'Name', profile.display_name, 'Save'); if (!n) return; await sb.auth.updateUser({ data: { display_name: n } }); await sb.from('profiles').update({ display_name: n }).eq('id', user.id); profile.display_name = n; $('#acctName').textContent = n; $('#avatar').textContent = n[0].toUpperCase(); toast('Name updated'); } },
  { label: 'Change password', fn: changePassword },
  { label: 'Theme: ' + ({ '': 'Match device', light: 'Light', dark: 'Dark' }[store.get('sr:theme', '')]), fn: () => { const order = ['', 'light', 'dark']; const t = order[(order.indexOf(store.get('sr:theme', '')) + 1) % 3]; store.set('sr:theme', t); applyTheme(); toast('Theme: ' + ({ '': 'Match device', light: 'Light', dark: 'Dark' }[t])); } },
  { label: 'Install as an app', fn: installHelp },
  '-',
  { label: 'Log out', fn: async () => { await sb.auth.signOut(); } }
]);
function changePassword() {
  modal(`<h3>Change password</h3><form class="form" id="cp"><label>New password<input type="password" id="np" minlength="8" autocomplete="new-password" required></label><p class="err" id="cpErr"></p><div class="acts"><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">Update</button></div></form>`, (box, close) => {
    box.querySelector('#cp').onsubmit = async e => { e.preventDefault(); const { error } = await sb.auth.updateUser({ password: box.querySelector('#np').value }); if (error) box.querySelector('#cpErr').textContent = error.message; else { close(); toast('Password updated'); } };
  });
}
let deferredInstall = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; });
function installHelp() {
  if (deferredInstall) { deferredInstall.prompt(); deferredInstall = null; return; }
  modal(`<h3>Install Scriptroom</h3>
    <p><b>iPhone / iPad:</b> open this site in Safari, tap Share, then "Add to Home Screen".</p>
    <p><b>Android:</b> in Chrome, tap the ⋮ menu, then "Install app" or "Add to Home screen".</p>
    <p><b>Windows / Mac / Chromebook:</b> in Chrome or Edge, click the install icon at the right end of the address bar.</p>
    <div class="acts"><button class="btn primary" data-close>Got it</button></div>`);
}

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

// safety net in case the auth event never arrives
setTimeout(() => { if (!booted) { booted = true; route(); } }, 4000);
}

/* Make Graphics in LA Studio's design (handoff 2026-11-18, Part B: B2–B16).
   This file only draws the screens; the work is still done by index.html's own functions (askFrame, the edit mode,
   presenter, export, Make Layers, PDF batches…) and the same server calls, so nothing the old screens could do is lost.
   It is loaded before index.html's script and takes over when that script calls nxBoot() at its end.
   ?classic=1 opens the previous screens. */
(() => {
const QS = new URLSearchParams(location.search);
if (QS.has('classic')) return;

/* ---------------- small helpers ---------------- */
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const q1 = (s, r = document) => r.querySelector(s);
const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ls = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} } };
const IC = {
  search: '<circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5L14 14"/>', plus: '<path d="M8 3v10M3 8h10"/>',
  chev: '<path d="M6 3.5L10.5 8 6 12.5"/>', down: '<path d="M4 6l4 4 4-4"/>', back: '<path d="M10 3.5L5.5 8 10 12.5"/>',
  arrow: '<path d="M3 8h10M9 4l4 4-4 4"/>', grid: '<rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1"/><rect x="9" y="2.5" width="4.5" height="4.5" rx="1"/><rect x="2.5" y="9" width="4.5" height="4.5" rx="1"/><rect x="9" y="9" width="4.5" height="4.5" rx="1"/>',
  list: '<path d="M5.5 4h8M5.5 8h8M5.5 12h8M2.5 4h.5M2.5 8h.5M2.5 12h.5"/>', strip: '<rect x="2.5" y="3.5" width="11" height="6.5" rx="1.2"/><path d="M2.5 12.5h3M6.5 12.5h3M10.5 12.5h3"/>',
  filter: '<path d="M2.5 4.5h11M4.5 8h7M6.5 11.5h3"/>', more: '<circle cx="3.5" cy="8" r=".9" fill="currentColor"/><circle cx="8" cy="8" r=".9" fill="currentColor"/><circle cx="12.5" cy="8" r=".9" fill="currentColor"/>',
  trash: '<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5"/>', pencil: '<path d="M10.5 3.5l2 2L6 12H4v-2z"/>',
  check: '<path d="M3.5 8.5l3 3 6-7"/>', x: '<path d="M4 4l8 8M12 4l-8 8"/>', undo: '<path d="M5.5 6.5H10a3 3 0 0 1 0 6H7"/><path d="M7.5 4L5 6.5 7.5 9"/>',
  redo: '<path d="M10.5 6.5H6a3 3 0 0 0 0 6h3"/><path d="M8.5 4L11 6.5 8.5 9"/>', regen: '<path d="M12.5 8a4.5 4.5 0 1 1-1.3-3.2M12.5 3v2.5H10"/>',
  minus: '<path d="M3.5 8h9"/>', alleft: '<path d="M2.5 4h11M2.5 8h7M2.5 12h9"/>', alcenter: '<path d="M2.5 4h11M4.5 8h7M3.5 12h9"/>', alright: '<path d="M2.5 4h11M6.5 8h7M4.5 12h9"/>', schh: '<rect x="1.5" y="1.5" width="13" height="13" rx="2" stroke-opacity=".45"/><path d="M8 3.5v9"/><rect x="5" y="6" width="6" height="4" rx="1"/>', schv: '<rect x="1.5" y="1.5" width="13" height="13" rx="2" stroke-opacity=".45"/><path d="M3.5 8h9"/><rect x="6" y="5" width="4" height="6" rx="1"/>', eye: '<path d="M1.8 8s2.3-4.3 6.2-4.3S14.2 8 14.2 8s-2.3 4.3-6.2 4.3S1.8 8 1.8 8z"/><circle cx="8" cy="8" r="1.9"/>', eyeoff: '<path d="M6.3 4c.5-.2 1.1-.3 1.7-.3 3.9 0 6.2 4.3 6.2 4.3s-.6 1.1-1.7 2.2M10.4 11.6c-.7.4-1.5.7-2.4.7C4.1 12.3 1.8 8 1.8 8s.8-1.5 2.3-2.8M2.5 2.5l11 11"/>', lock: '<rect x="3.5" y="7.2" width="9" height="6.3" rx="1.4"/><path d="M5.6 7.2V5.3a2.4 2.4 0 014.8 0v1.9"/>', skip: '<circle cx="8" cy="8" r="5.5"/><path d="M4.2 11.8l7.6-7.6"/>', info: '<circle cx="8" cy="8" r="5.5"/><path d="M8 7.3v3.5M8 5.2v.1"/>', download: '<path d="M8 2.5v8M4.5 7.5L8 11l3.5-3.5M3 13.5h10"/>',
  doc: '<path d="M4 2.5h5l3 3v8H4z"/><path d="M9 2.5v3h3M6 8.5h4M6 11h4"/>', wave: '<path d="M2.5 8h1M5 5.5v5M7.5 3v10M10 5.5v5M12.5 7.5v1"/>',
  upload: '<path d="M8 10.5v-8M4.5 6L8 2.5 11.5 6M3 13.5h10"/>', play: '<path d="M5.5 3.8l6.5 4.2-6.5 4.2z" fill="currentColor" stroke="none"/>', pause: '<path d="M5.5 4v8M10.5 4v8"/>',
  clock: '<circle cx="8" cy="8" r="5.5"/><path d="M8 5v3l2 1.5"/>', hash: '<path d="M6 2.5L5 13.5M11 2.5l-1 11M2.5 6h11M2 10h11"/>', video: '<rect x="2" y="3.5" width="9" height="9" rx="1.5"/><path d="M11 7l3-2v6l-3-2"/>',
  status: '<circle cx="8" cy="8" r="5.5"/><circle cx="8" cy="8" r="1.5" fill="currentColor"/>', folder: '<path d="M2.5 4.5h4l1.5 1.5h5.5v6.5h-11z"/>', ungroup: '<rect x="2" y="2" width="5" height="5" rx="1"/><rect x="9" y="9" width="5" height="5" rx="1"/><path d="M9.5 2.5h4v4M2.5 9.5v4h4" stroke-dasharray="1.6 1.6"/>', imported: '<path d="M8 2.5v7M5 6.5l3 3 3-3"/><path d="M2.5 10.5v3h11v-3"/>', sparkle: '<path d="M8 2.5v3M8 10.5v3M2.5 8h3M10.5 8h3M4.2 4.2l1.8 1.8M10 10l1.8 1.8M11.8 4.2L10 6M6 10l-1.8 1.8"/>', merge: '<rect x="2.5" y="2.5" width="7" height="7" rx="1.2"/><rect x="6.5" y="6.5" width="7" height="7" rx="1.2"/>', fwd: '<rect x="5.5" y="2.5" width="8" height="8" rx="1.2"/><path d="M2.5 6v7.5H10"/>', sendback: '<rect x="2.5" y="5.5" width="8" height="8" rx="1.2"/><path d="M6 2.5h7.5V10"/>', find: '<rect x="2" y="2" width="12" height="12" rx="2" stroke-dasharray="2 2"/><rect x="5" y="5" width="6" height="6" rx="1"/>', tag: '<path d="M2.5 2.5h5l6 6-5 5-6-6z"/><circle cx="5.5" cy="5.5" r=".8"/>',
  layers: '<path d="M8 2.5l5.5 3L8 8.5l-5.5-3z"/><path d="M2.5 8.5L8 11.5l5.5-3"/>', file: '<path d="M4 2.5h5l3 3v8H4z"/><path d="M9 2.5v3h3"/>',
  text: '<path d="M3.5 4h9M8 4v8.5"/>', picture: '<rect x="2.5" y="3" width="11" height="10" rx="1.5"/><path d="M2.8 11l3.2-3 2.5 2.3 1.8-1.6 3 2.6"/><circle cx="10.5" cy="6" r="1"/>',
  table: '<rect x="2.5" y="3" width="11" height="10" rx="1.2"/><path d="M2.5 6.3h11M2.5 9.6h11M6.5 3v10"/>', chart: '<path d="M3 13V3M3 13h10"/><path d="M5 10.5l2.5-3 2 1.5L13 5"/>',
  shape: '<circle cx="8" cy="8" r="5"/>', person: '<circle cx="8" cy="5.5" r="2.5"/><path d="M3.5 13.5c0-2.6 2-4.3 4.5-4.3s4.5 1.7 4.5 4.3"/>', block: '<rect x="2.5" y="3.5" width="11" height="9" rx="1.5"/><path d="M5 6.5h6M5 9.5h4"/>',
  frame: '<rect x="2.5" y="4" width="11" height="8" rx="1.5"/>', frames: '<rect x="2.5" y="5.5" width="9.5" height="7" rx="1.4"/><path d="M5 3.5h7.5a1 1 0 0 1 1 1V10"/>',
  reset: '<path d="M3.2 8a4.8 4.8 0 1 0 1.5-3.5"/><path d="M4.6 2.2v2.4H7"/>',
  gear: '<g transform="scale(.6667)" stroke-width="2.4"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></g>',
  copy: '<rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M10.5 3.5V3A1.5 1.5 0 0 0 9 1.5H3A1.5 1.5 0 0 0 1.5 3v6A1.5 1.5 0 0 0 3 10.5h.5"/>',
  paste: '<rect x="3" y="2.5" width="10" height="11.5" rx="1.5"/><path d="M6 2.5V2h4v.5M6 7h4M6 10h3"/>', addtext: '<path d="M3 4h7M6.5 4v8.5M11 9v5M8.5 11.5h5"/>',
  chart: '<path d="M3 13V3M3 13h10"/><path d="M5.5 10.5V8M8 10.5V5.5M10.5 10.5V7"/>',
  attach: '<path d="M13 7.5L8 12.5a3 3 0 0 1-4.2-4.2l5.3-5.3a2 2 0 0 1 2.8 2.8L6.6 11a1 1 0 0 1-1.4-1.4L10 4.8"/>', scroll: '<path d="M5.5 11.5V4.3A1.8 1.8 0 0 1 7.3 2.5H12a1.5 1.5 0 0 1 0 3h-1.2"/><path d="M10.8 4v7.7a1.8 1.8 0 0 1-1.8 1.8H4a1.5 1.5 0 0 1 0-3h4.8v1"/>',
};
const I = (n, cls = 'i') => `<svg class="${cls}" viewBox="0 0 16 16">${IC[n] || ''}</svg>`;
const PDFIC = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#E5484D" stroke-width="1.5" stroke-linejoin="round"><path d="M6 2.8h8.2L19 7.6V21.2H6z"/><path d="M14 2.8v5h5"/><path d="M8.6 17.2c1.6-1 3.6-4.2 3.8-6.4.1-1.4-1.2-1.5-1.3-.2-.2 2.2 2.6 5.4 4.9 5.7 1.2.2 1.3-1.1.1-1.2-2.1-.2-5.7 1.4-7.2 2.6-.9.7-.9-.3-.3-.5"/></svg>';
const LOGO = {
  varsity: '<svg viewBox="0 0 40 40"><path d="M8 7h24v13c0 8-5.5 12.5-12 15-6.5-2.5-12-7-12-15z" fill="#B7D0F7"/><path d="M8 7h12v28C13.5 32.5 8 28 8 20z" fill="#8FB3EE"/><text x="20" y="27" text-anchor="middle" font-family="Georgia,Times,serif" font-weight="700" font-size="17" fill="#1C2A48">V</text></svg>',
  zero1: '<svg viewBox="0 0 40 40"><text x="3" y="23" font-family="Inter,-apple-system,sans-serif" font-style="italic" font-weight="900" font-size="11.5" fill="#111" letter-spacing="-.3">ZERO1</text><path d="M36.5 12l-4 6h2.6l-2 6.5 5-7.5h-2.7l1.6-5z" fill="#F5B400"/><text x="4" y="30" font-family="Inter,-apple-system,sans-serif" font-size="3.6" fill="#555">By ZERODHA</text></svg>',
};
LOGO.zo = LOGO.varsity;   // ZO's logo has not been supplied yet (handoff: open point)
const CH = [
  { id: 'varsity', name: 'Varsity', c: '#A78BFA', line: 'English, Mutual Fund, Hindi Charts and Hindi Elements', kits: ['varsity-english', 'varsity-mf-graphics', 'varsity-hindi-graphics', 'varsity-hindi-fa-graphics'] },
  { id: 'zo', name: 'ZO', c: '#387ED1', line: 'Product and IPO videos: FSS, OSA, OST and TOS frames', kits: ['zo-product-graphics', 'zo-ipo-graphics'] },
  { id: 'zero1', name: 'Zero1', c: '#F5B400', line: 'Hindi long form, OG Gold and vertical Reels', kits: ['zero1-hindi-graphics', 'zero1-gold-graphics', 'zero1-reel-graphics'] },
];
const KIT = { 'varsity-english': 'English', 'varsity-mf-graphics': 'Mutual Fund', 'varsity-hindi-graphics': 'Hindi – Charts', 'varsity-hindi-fa-graphics': 'Hindi – Elements', 'zo-product-graphics': 'Product', 'zo-ipo-graphics': 'IPO', 'zero1-hindi-graphics': 'Long form', 'zero1-gold-graphics': 'OG Gold', 'zero1-reel-graphics': 'Reels' };
const chOfTheme = t => CH.find(c => c.kits.includes(t));
const chById = id => CH.find(c => c.id === String(id || '').toLowerCase() || c.name.toLowerCase() === String(id || '').toLowerCase());
const kitsOf = c => (c?.kits || []).filter(t => !themes.length || themes.includes(t));
/* a frame's name: the one the team gave it, else its place */
const frameName = (f, n) => (f && typeof f.frame_name === 'string' && f.frame_name.trim()) ? f.frame_name.trim()
  : (typeof P !== 'undefined' && P?.look?.toolkit && typeof f?.name === 'string' && f.name.trim()) ? f.name.trim() : `Frame ${n}`;   // a toolkit template: its name
const kitName = t => KIT[t] || (typeof themeLabel === 'function' ? themeLabel(t) : t);
const isReelTheme = t => /reel/.test(t || '');
const ago = ts => {
  if (!ts) return '';
  const s = Math.max(0, Date.now() / 1000 - ts);
  if (s < 60) return 'Edited just now';
  if (s < 3600) return `Edited ${Math.round(s / 60)} min ago`;
  if (s < 86400) return `Edited ${Math.round(s / 3600)} h ago`;
  if (s < 172800) return 'Edited Yesterday';
  if (s < 30 * 86400) return `Edited ${Math.round(s / 86400)} days ago`;
  return 'Edited ' + new Date(ts * 1000).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
};
const mmss = sec => sec == null || isNaN(sec) ? '' : `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
const words = s => (String(s || '').trim().match(/\S+/g) || []).length;
const fsize = b => !b ? '' : b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toFixed(1)} MB`;

/* ---------------- toasts, menus, windows ---------------- */
function toast(msg, { undo, err, ms } = {}) {
  let host = q1('.nx-toasts');
  if (!host) { host = document.createElement('div'); host.className = 'nx-toasts'; document.body.appendChild(host); }
  [...host.children].forEach(o => { if (o._msg === String(msg)) o.remove(); });   // the same news again (each nudge of X, each frame): one toast, not a stack
  while (host.children.length >= 3) host.firstElementChild.remove();              // at most three at a time
  const t = document.createElement('div'); t._msg = String(msg);
  t.className = 'nx-toast' + (err ? ' err' : '');
  t.innerHTML = `<i class="tk">${I(err ? 'x' : 'check')}</i><span>${E(msg)}</span>${undo ? '<button class="nx-tbtn" data-u>Undo</button>' : ''}<button class="x" aria-label="Close">${I('x')}</button>`;
  const close = () => t.remove();
  t.querySelector('.x').onclick = close;
  if (undo) t.querySelector('[data-u]').onclick = () => { close(); undo(); };
  host.appendChild(t);
  setTimeout(close, ms || (undo ? 8000 : err ? 9000 : 4500));
  return close;
}
function clearToasts() { q1('.nx-toasts')?.querySelectorAll('.nx-toast:not(.err)').forEach(t => t.remove()); }   // another frame: the last one's news goes
window.clearToasts = clearToasts; window.nxAddTextDirect = (...a) => addTextDirect(...a); window.nxToast = (...a) => toast(...a);
let menuEl = null;
function closeMenu() { if (menuEl) { menuEl._btn?.setAttribute('aria-expanded', 'false'); menuEl.remove(); menuEl = null; } }
function menu(btn, items, { right = true, html } = {}) {
  if (menuEl && menuEl._btn === btn) return closeMenu();
  closeMenu();
  const m = document.createElement('div');
  m.className = 'nx-menu';
  m.innerHTML = html || items.map((it, i) => it === '-' ? '<hr>' : it.head ? `<div class="nx-mh">${E(it.head)}</div>` : `<button data-i="${i}" class="${it.red ? 'red' : ''}" ${it.disabled ? 'disabled' : ''}>${it.icon ? I(it.icon) : ''}${E(it.label)}</button>`).join('');
  document.body.appendChild(m);
  const r = btn.getBoundingClientRect();
  const w = m.offsetWidth, h = m.offsetHeight;
  let left = right ? r.right - w : r.left;
  left = Math.max(8, Math.min(left, innerWidth - w - 8));
  let top = r.bottom + 6;
  if (top + h > innerHeight - 8) top = Math.max(8, r.top - h - 6);
  m.style.left = left + 'px'; m.style.top = top + 'px';
  m._btn = btn; btn.setAttribute('aria-expanded', 'true');
  if (!html) m.onclick = e => { const b = e.target.closest('button[data-i]'); if (!b) return; const it = items[+b.dataset.i]; closeMenu(); it.run?.(); };
  menuEl = m;
  return m;
}
document.addEventListener('pointerdown', e => { if (menuEl && !menuEl.contains(e.target) && !menuEl._btn?.contains(e.target)) closeMenu(); }, true);
addEventListener('resize', closeMenu);

function win({ title, sub = '', text = '', body = '', ok = 'OK', wide = false, cls = '', onOk, onClose, focus }) {
  const m = document.createElement('div');
  m.className = 'nx-modal';
  m.innerHTML = `<div class="nx-win${wide ? ' wide' : ''}${cls ? ' ' + cls : ''}" role="dialog" aria-label="${E(title)}"><div class="nx-wh"><b>${E(title)}</b>${sub ? `<small>${E(sub)}</small>` : ''}<button class="nx-ib x" data-x aria-label="Close" data-tip="Close">${I('x')}</button></div>${text ? `<p class="nx-wp">${text}</p>` : ''}<div class="nx-wb">${body}</div>${ok ? `<div class="nx-wf"><button class="nx-btn primary lg" data-ok>${E(ok)}</button></div>` : ''}</div>`;
  document.body.appendChild(m);
  const close = (why) => { m.remove(); document.removeEventListener('keydown', key, true); if (why !== 'ok') onClose?.(); };
  const go = async () => {
    const b = m.querySelector('[data-ok]'); if (!b || b.disabled) return;
    b.disabled = true;
    try { const r = await onOk?.(m); if (r !== false) close('ok'); } catch (e) { toast(e.message || String(e), { err: true }); } finally { b.disabled = false; }
  };
  const key = e => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    else if (e.key === 'Enter' && !e.shiftKey && !e.target.closest?.('[data-noenter]') && (e.target.tagName === 'INPUT' || (e.target.tagName === 'TEXTAREA' && e.target.dataset.enter))) { e.preventDefault(); go(); }
  };
  document.addEventListener('keydown', key, true);
  m.querySelector('[data-x]').onclick = () => close();
  const okb = m.querySelector('[data-ok]'); if (okb) okb.onclick = go;
  m.addEventListener('pointerdown', e => { if (e.target === m) close(); });
  setTimeout(() => (focus ? m.querySelector(focus) : m.querySelector('input,textarea'))?.focus(), 30);
  return { el: m, close };
}

/* ---------------- state ---------------- */
const S = {
  view: 'home', ch: null, kit: '', q: '', mode: ls.get('nx.view', 'grid'), sort: ls.get('nx.sort', { k: 'edited', d: -1 }),
  fst: new Set(), fpj: 'any', picked: new Set(), list: null, err: null, hidden: new Set(),
  strip: ls.get('nx.strip', 'strip'), zoom: 1, gen: null, sedit: false, bg: '', phSel: null, lw: ls.get('nx.lw', 380),
};
const inProject = () => !!LA.id;
window.nxS = S;

async function loadList() {
  try { S.list = await api('/api/projects/summary'); S.err = null; }
  catch (e) { if (!S.list) S.err = e.message || 'unreachable'; }
}
const visible = () => (S.list || []).filter(v => !S.hidden.has(v.id));
const genFor = id => S.gen && S.gen.pid === id;
function status(v) {
  if (genFor(v.id) || v.making) return { k: 'make', t: `Making ${v.frames ? v.frames + (S.gen?.total ? '/' + S.gen.total : '') : ''}`.trim(), o: 1 };
  if (v.in_layers) return { k: 'layers', t: 'In Layers', o: 3 };
  if (v.frames) return { k: 'ready', t: `${v.frames} frame${v.frames === 1 ? '' : 's'} ready`, o: 2 };
  return { k: '', t: 'Not started', o: 0 };
}
const thumbUrl = (pid, fid, ver, w = 480) => `/api/projects/${pid}/frames/${encodeURIComponent(fid)}/thumb.png?w=${w}&v=${E(ver || 0)}`;
const thumbHTML = (v, w) => v.first_fid ? `<img loading="lazy" alt="" src="${thumbUrl(v.id, v.first_fid, Math.round(v.updated_at || 0), w)}" onerror="this.remove()">` : '';

/* ---------------- layout shell ---------------- */
function shell() {
  document.body.classList.add('nx');
  document.body.classList.toggle('nx-embed', !!EMBED);
  if (!EMBED && !q1('#nxSide')) {
    const a = document.createElement('aside');
    a.id = 'nxSide';
    a.innerHTML = `<div class="nx-brand"><span class="nx-logo">GS</span><div><b>Graphics Studio</b><small>Graphics</small></div></div>
      <button class="nx-ri on" data-home><svg viewBox="0 0 16 16" class="i">${IC.scroll}</svg>Graphics</button>`;
    a.querySelector('[data-home]').onclick = () => goHomeNx();
    document.body.appendChild(a);
  }
}
function searchHTML(ph = 'Search videos') {
  return `<label class="nx-search">${I('search')}<input id="nxQ" placeholder="${ph}" value="${E(S.q)}" autocomplete="off"><span class="nx-kbd"><i>${/Mac/.test(navigator.platform) ? '⌘' : 'Ctrl'}</i><i>F</i></span></label>`;
}
function bindSearch() {
  const i = q1('#nxQ'); if (!i) return;
  i.oninput = () => { S.q = i.value; const pos = i.selectionStart; renderList(); const j = q1('#nxQ'); if (j) { j.focus(); j.setSelectionRange(pos, pos); } };
}
document.addEventListener('keydown', e => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f' && !P && !editModeOpen) { const i = q1('#nxQ'); if (i) { e.preventDefault(); i.focus(); i.select(); } }
});
const main = () => q1('#main');

/* ---------------- lists: home and channel page (B2–B6) ---------------- */
function goHomeNx() {
  if (editModeOpen) { editModeOpen = false; document.body.classList.remove('edit-mode-on'); q1('#editModeApp').hidden = true; stopBoundsPoll?.(); }
  P = null; selectedFrameId = null; frameVer = {}; S.view = 'home'; S.ch = null; S.picked.clear(); S.q = '';
  renderList(); loadList().then(() => { if (!P) renderList(); });
}
window.nxHome = () => goHomeNx();
window.addEventListener('gs-user', () => { if (!P && !editModeOpen && S.view === 'home') renderList(); });   // signed-in person known: show My projects
/* a veil with a spinner while something opens (Skill configuration, a toolkit): it shows at once, so nobody clicks
   again thinking nothing happened, and it takes the clicks meanwhile. nxBusy(msg) → done() */
let busyN = 0;
window.nxBusy = msg => {
  let v = document.getElementById('nxBusy');
  if (!v) { v = document.createElement('div'); v.id = 'nxBusy'; v.innerHTML = '<div class="nx-spin"></div><span></span>'; document.body.appendChild(v); }
  busyN++; v.hidden = false; v.setAttribute('role', 'status'); v.querySelector('span').textContent = msg || 'Opening…';
  let once = false;
  return () => { if (once) return; once = true; busyN = Math.max(0, busyN - 1); if (!busyN) v.hidden = true; };
};   // LA Studio's Graphics tab clicked again (index.html's message listener)
function openChannel(id, kit = '') { S.view = 'channel'; S.ch = id; S.kit = kit; S.mine = false; S.picked.clear(); S.q = ''; P = null; renderList(); }

function passes(v) {
  if (S.fst.size && !S.fst.has(status(v).k || 'none')) return false;
  if (S.fpj === 'in' && !v.la_project) return false;
  if (S.fpj === 'out' && v.la_project) return false;
  return true;
}
const SORTK = {
  name: v => String(v.name || '').toLowerCase(), kit: v => kitName(v.theme).toLowerCase(), status: v => status(v).o,
  project: v => v.la_project ? (v.la_name || '').toLowerCase() : '￿', edited: v => v.updated_at || 0,
};
function sorted(arr) {
  const { k, d } = S.sort, f = SORTK[k] || SORTK.edited;
  return [...arr].sort((a, b) => { const x = f(a), y = f(b); return (x < y ? -1 : x > y ? 1 : 0) * d || (b.updated_at - a.updated_at); });
}
/* a video is this person's when it is assigned to them, or (assigned to nobody) they made or changed it */
function isMine(v) {
  const me = window.laUser, k = me && (me.email || me.name); if (!k) return false;
  return v.assigned ? v.assigned.email === k || v.assigned.name === k : ((v.people || []).includes(k) || v.created_by === k);
}
function channelVideos() {
  const c = chById(S.ch);
  let vs = visible().filter(v => c?.kits.includes(v.theme));
  if (S.mine) vs = vs.filter(isMine);
  else if (S.kit) vs = vs.filter(v => v.theme === S.kit);
  return vs;
}
function searchHits() {
  const qs = S.q.trim().toLowerCase();
  return visible().filter(v => String(v.name || '').toLowerCase().includes(qs) || kitName(v.theme).toLowerCase().includes(qs));
}
function skeleton(n = 8) { return `<div class="nx-cards">${Array.from({ length: n }, () => '<div class="nx-skel"><i style="height:16px;width:60%"></i><i style="aspect-ratio:16/9"></i><i style="height:12px;width:45%"></i></div>').join('')}</div>`; }

function cardHTML(v, showKit, showCh) {
  const s = status(v), pk = S.picked.has(v.id);
  // assigned: just who has it and when it was last edited; otherwise the kit, the LA Studio project (when it isn't the video's own name) and when
  const asg = v.assigned ? (v.assigned.email === meKey() ? 'You' : (v.assigned.name || v.assigned.email).split(' ')[0]) : '';
  const pj = v.la_project && (v.la_name || '').trim().toLowerCase() !== String(v.name || '').trim().toLowerCase() ? (v.la_name || 'In a project') : '';
  const metaTxt = (asg ? [ago(v.updated_at)] : [showKit ? kitName(v.theme) : '', pj, ago(v.updated_at)]).filter(Boolean).join(' · ');
  const metaHTML = (asg ? `<span class="nx-masg" data-tip="Assigned to ${E(v.assigned.name || v.assigned.email)}">${I('person')}${E(asg)}</span> · ` : '') + E(metaTxt);
  const bar = s.k === 'make' ? `<span class="nx-bar"><i style="width:${S.gen?.total ? Math.round(100 * v.frames / S.gen.total) : 35}%"></i></span>` : '';
  const c = chOfTheme(v.theme);
  return `<div class="nx-card${pk ? ' picked' : ''}" data-v="${v.id}" tabindex="0"><div class="nx-cn">${showCh && c ? `<span class="nx-mark" style="width:18px;height:18px;vertical-align:-4px;margin-right:6px">${LOGO[c.id]}</span>` : ''}${E(v.name)}</div>
    <button class="nx-more" data-more aria-label="More" data-tip="More">${I('more')}</button>
    <div class="nx-thumb">${v.first_fid ? '' : '<span class="nx-nf"><i></i>No frames yet</span>'}${thumbHTML(v)}<span class="nx-pill ${s.k}"><i></i>${E(s.t)}</span>${bar}</div>
    <div class="nx-metar"><div class="nx-meta">${metaHTML}</div><button class="nx-ck" data-ck aria-label="Pick" data-tip="Pick" class="tip-up">${I('check')}</button></div></div>`;
}
function thHTML(k, label, icon, cls = '') {
  const on = S.sort.k === k, ar = on ? (S.sort.d > 0 ? '<path d="M8 12.5V3.5M4.5 7L8 3.5 11.5 7"/>' : '<path d="M8 3.5v9M4.5 9L8 12.5 11.5 9"/>') : '<path d="M5.5 6L8 3.5 10.5 6M5.5 10L8 12.5 10.5 10"/>';
  return `<th class="s ${cls}" data-sort="${k}"><span class="nx-th">${I(icon)}${label}<svg class="i ar${on ? ' on' : ''}" viewBox="0 0 16 16">${ar}</svg></span></th>`;
}
function tableHTML(vs, showKit) {
  return `<div class="nx-tbox"><table class="nx-table"><thead><tr><th class="num">#</th>${thHTML('name', 'Videos', 'video')}${showKit ? thHTML('kit', 'Kit', 'tag') : ''}${thHTML('status', 'Status', 'status')}${thHTML('project', 'Project', 'folder')}${thHTML('edited', 'Last edited', 'clock')}<th></th></tr></thead><tbody>
  ${vs.map((v, i) => { const s = status(v); return `<tr class="nx-tr${S.picked.has(v.id) ? ' picked' : ''}" data-v="${v.id}"><td class="num"><span class="n">${i + 1}</span><button class="nx-ck" data-ck aria-label="Pick">${I('check')}</button></td>
    <td><div class="nx-nm"><span class="nx-thumb${isReelTheme(v.theme) ? ' reelth' : ''}">${thumbHTML(v, 160)}</span><span>${E(v.name)}${v.assigned ? `<small class="nx-asg">${I('person')}${E(v.assigned.email === meKey() ? 'You' : (v.assigned.name || v.assigned.email))}</small>` : ''}</span></div></td>
    ${showKit ? `<td><span class="nx-chip">${E(kitName(v.theme))}</span></td>` : ''}
    <td><span class="nx-pill inl ${s.k}"><i></i>${E(s.t)}</span></td><td>${v.la_project ? E(v.la_name || 'Project') : '<span class="nx-dim">—</span>'}</td><td class="nx-dim">${E(ago(v.updated_at).replace(/^Edited /, ''))}</td>
    <td class="more"><button class="nx-more" data-more aria-label="More" data-tip="More">${I('more')}</button></td></tr>`; }).join('')}</tbody></table></div>`;
}
function viewSwitch() { return `<div class="nx-view" role="group"><button class="${S.mode === 'grid' ? 'on' : ''}" data-mode="grid" data-tip="Cards">${I('grid')}</button><button class="${S.mode === 'table' ? 'on' : ''}" data-mode="table" data-tip="Table">${I('list')}</button></div>`; }
function filterBtn() {
  const n = S.fst.size + (S.fpj !== 'any' ? 1 : 0);
  return `<button class="nx-btn ghost nx-fbtn${n ? ' on' : ''}" data-filter>${I('filter')}Filter${n ? `<span class="nx-fc">${n}</span>` : ''}</button>`;
}
function selbar(vs) {
  if (!S.picked.size) return '';
  const all = vs.length && vs.every(v => S.picked.has(v.id));
  return `<div class="nx-selbar"><span class="n">${S.picked.size} selected</span><button class="nx-sbb" data-selall>${all ? 'Deselect all' : 'Select all'}</button><button class="nx-sbb red" data-seldel>${I('trash')}Delete</button></div>`;
}
function videosBlock(vs, { showKit, showCh, emptyHTML }) {
  if (!vs.length) return emptyHTML;
  return (S.mode === 'table' ? tableHTML(vs, showKit) : `<div class="nx-cards">${vs.map(v => cardHTML(v, showKit, showCh)).join('')}</div>`) + selbar(vs);
}

/* frames being made for a video - by this person or anyone else (the page asks the server): the card says "Making",
   opening the video shows the frames being made (never Generate again), and both update by themselves when it is done */
let _listPollT = 0;
function pollListWhileMaking() {
  clearTimeout(_listPollT);   // every 5 s while something is being made, else every 15 s (someone else may start one)
  _listPollT = setTimeout(async () => { if (P || document.hidden) return pollListWhileMaking(); const was = JSON.stringify((S.list || []).map(v => [v.id, v.making, v.frames]));
    await loadList(); if (P) return; if (JSON.stringify((S.list || []).map(v => [v.id, v.making, v.frames])) !== was) renderList(); else pollListWhileMaking(); }, (S.list || []).some(v => v.making) ? 5000 : 15000);
}
async function watchRemote(pid, m) {
  if (genFor(pid) || !P || P.id !== pid) return;
  const tok = S.gen = { pid, kind: m && m.kind === 'pdf' ? 'pdf' : 'script', n0: studioFrames().length, count: Math.max(3, estFrames() || 6), msg: (m && m.msg) || 'Making the frames…', remote: true };
  if (tok.kind === 'script') { selectedFrameId = null; S.phSel = 0; }
  render();
  while (S.gen === tok) {
    await new Promise(r => setTimeout(r, 3000));
    if (S.gen !== tok) return;
    if (!P || P.id !== pid) { S.gen = null; return; }   // left the video: its card keeps saying Making (from the server)
    let s = null; try { s = await _api0(`/api/projects/${pid}/progress`); } catch (_) { continue; }
    if (s && s.state === 'running') { tok.msg = s.msg || tok.msg; tok.written = s.written || 0; if (!editModeOpen) { updateDock(); const gm = q1('#nxGenMsg'); if (gm) gm.textContent = tok.msg; } continue; }
    S.gen = null;
    try { const np = await api(`/api/projects/${pid}?_=${Date.now()}`); if (P && P.id === pid) { P = np; P.look = normLook(P.look); frameVer = {}; frameHistInit(); selectedFrameId = studioFrames()[0]?.id || null; S.phSel = null; } } catch (_) {}
    if (P && P.id === pid && !editModeOpen) { render(); toast(studioFrames().length ? `The frames are ready (${studioFrames().length})` : 'Making the frames stopped'); }
    loadList(); return;
  }
}
const busyErr = e => /already being made/i.test(String(e && e.message || e));
function renderList() {
  if (P) return;
  pollListWhileMaking();
  shell();
  document.body.classList.remove('reel');
  syncShellNav?.();
  const m = main();
  if (S.err && !S.list) {
    m.innerHTML = `<div class="nx-top"><h1>Graphics</h1></div><div class="nx-box"><div class="nx-empty"><b>Graphics can't be reached right now</b>Your videos are safe. Check the internet connection, then try again.<button class="nx-btn primary" data-retry>Try again</button></div></div>`;
    m.querySelector('[data-retry]').onclick = async () => { S.err = null; renderList(); await loadList(); renderList(); };
    return;
  }
  if (S.view === 'channel' && S.ch) return renderChannel();
  const loading = !S.list;
  const qs = S.q.trim();
  let res = '';
  if (qs && !loading) {
    const hits = sorted(searchHits().filter(passes));
    res = `<div class="nx-sec">Search results <small class="nx-dim" style="font-weight:400">${hits.length}</small><span class="nx-secr" style="display:flex;gap:12px">${viewSwitch()}</span></div>` +
      videosBlock(hits, { showKit: true, showCh: true, emptyHTML: `<div class="nx-empty"><b>Nothing matches "${E(qs)}"</b><button class="nx-btn ghost" data-clearq>Clear search</button></div>` });
  }
  const chs = loading ? Array.from({ length: 3 }, () => '<div class="nx-skel ch"><i style="width:64px;height:64px;border-radius:50%"></i><i style="height:18px;width:40%"></i><i style="height:12px;width:70%"></i></div>').join('')
    : CH.filter(c => kitsOf(c).length).map(c => `<button class="nx-ch" style="--c:${c.c}" data-ch="${c.id}" aria-label="Open ${c.name}"><span class="nx-logo-c">${LOGO[c.id]}</span><b>${c.name}</b><small>${E(c.line)}</small><span class="nx-go">${I('arrow')}</span></button>`).join('');
  /* My projects: the videos this person made or changed (LA Studio tells Graphics who is signed in), newest first */
  const me = window.laUser, meKey = me && (me.email || me.name);
  let mineList = [], mine = '';
  if (meKey && !qs && !loading) {
    mineList = visible().filter(isMine).sort((a, b) => (b.updated_at || 0) - (a.updated_at || 0));
    const shown = S.mineAll ? mineList : mineList.slice(0, 8);
    mine = `<div class="nx-sec">My projects <small class="nx-dim" style="font-weight:400">${mineList.length}</small><span class="nx-secr" style="display:flex;gap:12px">${mineList.length > 8 ? `<button class="nx-btn ghost" data-mineall>${S.mineAll ? 'Show fewer' : 'Show all'}</button>` : ''}${mineList.length ? viewSwitch() : ''}</span></div>` +
      videosBlock(shown, { showKit: true, showCh: true, emptyHTML: `<div class="nx-empty"><b>No projects of yours yet</b>Videos you make or change show here, for quick access.</div>` });
  }
  m.innerHTML = `<div class="nx-top"><h1>Graphics</h1><span class="nx-sp"></span>${searchHTML()}<button class="nx-ib round" data-cost aria-label="Settings" data-tip="Settings" class="tip-l">${I('gear')}</button></div>
    <div class="nx-box${S.picked.size ? ' selmode' : ''}"><div class="nx-dash-h"><b>Welcome to LA Studio${me?.name ? ', ' + E(me.name.split(' ')[0]) : ''}</b><button class="nx-btn primary lg" data-new>${I('plus')}New</button></div>
    <div class="nx-chs">${chs}</div>${res}${mine}</div>`;
  const mb = m.querySelector('[data-mineall]'); if (mb) mb.onclick = () => { S.mineAll = !S.mineAll; renderList(); };
  bindList(m, qs ? sorted(searchHits().filter(passes)) : (S.mineAll ? mineList : mineList.slice(0, 8)));
}
function renderChannel() {
  const m = main(), c = chById(S.ch), kits = kitsOf(c), multi = kits.length > 1;
  if (S.kit && !kits.includes(S.kit)) S.kit = '';
  const loading = !S.list;
  const all = loading ? [] : visible().filter(v => c.kits.includes(v.theme));
  let vs = channelVideos();
  const qs = S.q.trim().toLowerCase();
  if (qs) vs = vs.filter(v => String(v.name || '').toLowerCase().includes(qs));
  const filtered = sorted(vs.filter(passes));
  const meOn = !!(window.laUser && (window.laUser.email || window.laUser.name)); if (!meOn) S.mine = false;
  const tab = (attr, label, on, n) => `<button class="nx-tab${on ? ' on' : ''}" ${attr}>${E(label)}${on && !loading ? ` (${n})` : ''}</button>`;
  const tabs = multi || meOn ? `<div class="nx-tabs">${tab('data-kit=""', 'All videos', !S.mine && !S.kit, all.length)}${meOn ? tab('data-minetab', 'My videos', S.mine, all.filter(isMine).length) : ''}${multi ? kits.map(t => tab(`data-kit="${t}"`, kitName(t), !S.mine && S.kit === t, all.filter(v => v.theme === t).length)).join('') : ''}</div>`
    : `<div class="nx-allh">All videos${loading ? '' : ` (${all.length})`}</div>`;
  const where = c.name + (S.mine ? ' · My videos' : S.kit ? ' · ' + kitName(S.kit) : '');
  let empty;
  if (qs) empty = `<div class="nx-empty"><b>Nothing matches "${E(S.q.trim())}"</b><button class="nx-btn ghost" data-clearq>Clear search</button></div>`;
  else if (vs.length && !filtered.length) empty = `<div class="nx-empty"><b>No videos match these filters</b><button class="nx-btn ghost" data-clearf>Clear filters</button></div>`;
  else if (S.mine) empty = `<div class="nx-empty"><b>No videos of yours in ${E(c.name)} yet</b>Videos assigned to you, or that you make or change, show here.</div>`;
  else empty = `<div class="nx-empty"><b>No videos in ${E(where)} yet</b>Make one from a script, a voice-over or a storyboard.<button class="nx-btn primary" data-new>${I('plus')}New</button></div>`;
  m.innerHTML = `<div class="nx-top"><div class="nx-crumb"><button data-home>Graphics</button>${I('chev')}<span class="nx-mark">${LOGO[c.id]}</span><b>${c.name}</b></div>${searchHTML()}</div>
    <div class="nx-box${S.picked.size ? ' selmode' : ''}"><div class="nx-chrow">${tabs}<div class="nx-pright">${filterBtn()}${viewSwitch()}${kits.some(k => TK_THEMES.includes(k)) ? `<button class="nx-btn ghost lg" data-toolkit="${TK_THEMES.includes(S.kit) ? S.kit : ''}" data-tip="${TK_THEMES.includes(S.kit) ? `Ready-made frames for ${E(kitName(S.kit))} videos` : 'Ready-made frames for this channel’s videos'}">${I('frames')}Toolkit<svg class="i" viewBox="0 0 16 16">${IC.chev}</svg></button>` : ''}${skillKitOf(c) ? `<button class="nx-btn ghost lg" data-skill="${skillKitOf(c)}" data-tip="Pictures and house rules of the ${E(kitName(skillKitOf(c)))} skill">${I('gear')}Skill</button>` : ''}<button class="nx-btn primary lg" data-new>${I('plus')}New</button></div></div>
    ${loading ? skeleton() : videosBlock(filtered, { showKit: multi && (!S.kit || S.mine), emptyHTML: empty })}</div>`;
  bindList(m, filtered);
}
/* the kit whose Skill configuration this channel page opens: the kit tab picked, or the channel's one kit that has it */
function skillKitOf(c) { const ks = kitsOf(c).filter(k => SKILL_KITS.includes(k)); return S.kit ? (SKILL_KITS.includes(S.kit) ? S.kit : '') : ks[0] || ''; }
function bindList(m, vs) {
  bindSearch();
  m.onclick = e => {
    const t = e.target;
    const b = t.closest('button');
    if (t.closest('[data-home]')) return goHomeNx();
    const ch = t.closest('[data-ch]'); if (ch) return openChannel(ch.dataset.ch);
    if (t.closest('[data-new]')) return newVideo();
    const tkb = t.closest('[data-toolkit]'); if (tkb) return toolkitMenu(tkb, tkb.dataset.toolkit ? [tkb.dataset.toolkit] : kitsOf(chById(S.ch)).filter(k => TK_THEMES.includes(k)));
    if (t.closest('[data-cost]')) return costWin();
    const skb = t.closest('[data-skill]'); if (skb) { const ch = chById(S.ch); return skillWin(skb.dataset.skill, 'pics', ch ? kitsOf(ch).filter(k => SKILL_KITS.includes(k)) : null); }
    if (t.closest('[data-clearq]')) { S.q = ''; return renderList(); }
    if (t.closest('[data-clearf]')) { S.fst.clear(); S.fpj = 'any'; return renderList(); }
    if (t.closest('[data-minetab]')) { S.mine = true; S.kit = ''; S.picked.clear(); return renderList(); }
    const kit = t.closest('[data-kit]'); if (kit) { S.kit = kit.dataset.kit; S.mine = false; S.picked.clear(); return renderList(); }
    const mode = t.closest('[data-mode]'); if (mode) { S.mode = mode.dataset.mode; ls.set('nx.view', S.mode); return renderList(); }
    const so = t.closest('[data-sort]'); if (so) { const k = so.dataset.sort; S.sort = S.sort.k === k ? { k, d: -S.sort.d } : { k, d: k === 'edited' ? -1 : 1 }; ls.set('nx.sort', S.sort); return renderList(); }
    if (t.closest('[data-filter]')) return filterMenu(t.closest('[data-filter]'));
    if (t.closest('[data-selall]')) { const allOn = vs.every(v => S.picked.has(v.id)); vs.forEach(v => allOn ? S.picked.delete(v.id) : S.picked.add(v.id)); return renderList(); }
    if (t.closest('[data-seldel]')) return delVideos([...S.picked]);
    const row = t.closest('[data-v]'); if (!row) return;
    const id = +row.dataset.v, v = (S.list || []).find(x => x.id === id);
    if (t.closest('[data-ck]')) { S.picked.has(id) ? S.picked.delete(id) : S.picked.add(id); return renderList(); }
    if (t.closest('[data-more]')) return cardMenu(t.closest('[data-more]'), v);
    if (S.picked.size) { S.picked.has(id) ? S.picked.delete(id) : S.picked.add(id); return renderList(); }
    if (b && !b.closest('[data-v]')) return;
    openVideo(id);
  };
  m.onkeydown = e => { if (e.key === 'Enter' && e.target.matches('.nx-card[data-v]')) openVideo(+e.target.dataset.v); };
}
function filterMenu(btn) {
  const st = [['none', 'Not started'], ['make', 'Making'], ['ready', 'Frames ready'], ['layers', 'In Layers']];
  const pj = [['any', 'Any'], ['in', 'In a project'], ['out', 'Not in a project']];
  const n = S.fst.size + (S.fpj !== 'any' ? 1 : 0);
  const m = menu(btn, null, { right: true, html: `<div class="nx-mh">Status</div>${st.map(([k, l]) => `<label><input type="checkbox" data-st="${k}" ${S.fst.has(k) ? 'checked' : ''}>${l}</label>`).join('')}<hr><div class="nx-mh">Project</div>${pj.map(([k, l]) => `<label><input type="radio" name="nxpj" data-pj="${k}" ${S.fpj === k ? 'checked' : ''}>${l}</label>`).join('')}${n ? '<hr><button data-clear>Clear filters</button>' : ''}` });
  if (!m) return;
  m.onchange = e => {
    const i = e.target;
    if (i.dataset.st) i.checked ? S.fst.add(i.dataset.st) : S.fst.delete(i.dataset.st);
    if (i.dataset.pj) S.fpj = i.dataset.pj;
    closeMenu(); renderList(); filterMenu(q1('[data-filter]'));
  };
  m.onclick = e => { if (e.target.closest('[data-clear]')) { S.fst.clear(); S.fpj = 'any'; closeMenu(); renderList(); } };
}
/* Assign: a video goes to a person's "My projects" (LA Studio's signed-in people; the list comes from LA Studio) */
const meKey = () => { const u = window.laUser; return u ? (u.email || u.name || '') : ''; };
async function assignTo(v, person) {
  try {
    const r = await api(`/api/projects/${v.id}/assign`, { method: 'POST', body: JSON.stringify(person ? { email: person.email, name: person.name } : { email: '' }) });
    v.assigned = r.assigned || null;
    const hit = (S.list || []).find(x => x.id === v.id); if (hit) hit.assigned = v.assigned;
    toast(person ? `Assigned to ${person.email === meKey() ? 'you' : person.name}` : 'Assignment removed');
    renderList();
  } catch (e) { toast(e.message || String(e), { err: true }); }
}
let peopleCache = null;
async function peopleList() {
  if (peopleCache && Date.now() - peopleCache.at < 5 * 60000) return peopleCache.people;
  const r = await laPost('people', {});
  const people = (r && Array.isArray(r.people) ? r.people : []).filter(p => p && p.email);
  const why = r && (r.reason || r.error), code = r && r.code;
  if (!people.length && why) throw new Error(code === 'pending_approval' ? 'Your LA Studio account is waiting for approval.'
    : ({ signed_out: 'Sign in to LA Studio to see your team.', offline: 'LA Studio can\'t reach the team list right now. Try again in a moment.',
      not_usual_address: 'The team list only shows in the usual Graphics address.' }[why] || 'The team list isn\'t available right now.'));
  peopleCache = { people, at: Date.now() };
  return people;
}
async function assignPicker(v) {
  const done = window.nxBusy('Loading your team…');
  let people;
  try { people = await peopleList(); } catch (e) { done(); return toast(e.message || String(e), { err: true }); }
  done();
  const cur = v.assigned?.email || '';
  const row = p => `<button class="nx-asrow${p.email === cur ? ' on' : ''}" data-as="${E(p.email)}"><b class="nx-asav">${E((p.name || p.email).trim()[0] || '?').toUpperCase()}</b><span><b>${E(p.name)}${p.email === meKey() ? ' <small class="nx-dim">(you)</small>' : ''}</b><small>${E(p.email)}</small></span>${p.email === cur ? I('check') : ''}</button>`;
  const w = win({ title: `Assign "${v.name}"`, ok: null, cls: 'nx-aswin',
    body: `<input class="nx-field" id="nxAsQ" placeholder="Search people" autocomplete="off"><div class="nx-aslist" id="nxAsL">${people.map(row).join('') || '<div class="nx-empty">No people yet</div>'}</div>` });
  const L = w.el.querySelector('#nxAsL'), Q = w.el.querySelector('#nxAsQ');
  Q.focus();
  Q.oninput = () => { const q = Q.value.trim().toLowerCase(); L.innerHTML = people.filter(p => !q || (p.name + ' ' + p.email).toLowerCase().includes(q)).map(row).join('') || '<div class="nx-empty">Nobody matches</div>'; };
  L.onclick = e => { const b = e.target.closest('[data-as]'); if (!b) return; const p = people.find(x => x.email === b.dataset.as); w.close(); assignTo(v, p); };
}
function cardMenu(btn, v) {
  const items = [];
  if (EMBED && laOrigin) {
    const me = window.laUser;
    if (me && me.email && v.assigned?.email !== me.email) items.push({ label: 'Assign to me', icon: 'person', run: () => assignTo(v, { email: me.email, name: me.name || me.email }) });
    items.push({ label: v.assigned ? 'Assign to someone else…' : 'Assign to someone…', icon: 'person', run: () => assignPicker(v) });
    if (v.assigned) items.push({ label: 'Remove assignment', icon: 'x', run: () => assignTo(v, null) });
  }
  if (EMBED && laOrigin) items.push({ label: v.la_project ? 'Move to another project' : 'Add to project', icon: 'folder', run: () => addToProject(v) });
  items.push({ label: 'Rename', icon: 'pencil', run: () => renameVideo(v) }, { label: 'Delete', icon: 'trash', red: true, run: () => delVideos([v.id]) });
  menu(btn, items);
}

/* ---------------- Cost: what Claude cost, by job, by day and by video; the cost switches ---------------- */
const JOB = { 'storyboard': 'Storyboard from a script (one Opus call)', 'storyboard-plan': 'Storyboard plan', 'storyboard-frames': 'Frames drawn from the plan',
  'pdf-batch': 'Frames from a storyboard PDF', 'edit': 'Frame edits, chat and Regenerate', 'edit-zo': 'Frame edits (ZO)', 'edit-z1': 'Frame edits (Zero1)',
  'check-fix': 'Layout fixes', 'asset-svg': 'Pictures drawn', 'asset-review': 'Picture checks' };
const money = v => v >= 100 ? '$' + Math.round(v) : '$' + (v || 0).toFixed(v >= 10 ? 1 : 2);
const ktok = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(n || 0);
const modelName = m => /opus/.test(m) ? 'Opus' : /sonnet/.test(m) ? 'Sonnet' : /haiku/.test(m) ? 'Haiku' : m;
/* where the money went, by channel: its name and colour (calls not tied to a video are "Other") */
const kitLabel = k => { const c = chOfTheme(k); return k ? (c ? `${c.name} · ${kitName(k)}` : kitName(k)) : 'Other (no video)'; };
const kitColour = k => { const c = chOfTheme(k); if (!c) return '#C7C7CC'; const n = c.kits.indexOf(k); const sh = [0, 0.28, 0.5, 0.66][Math.max(0, n)] || 0; return shade(c.c, sh); };
function shade(hex, t) { const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255, f = x => Math.round(x + (255 - x) * t); return `rgb(${f(r)},${f(g)},${f(b)})`; }
async function costWin(days = 30, showCfg = false) {
  let d;
  try { d = await api('/api/usage?days=' + days); } catch (e) { return toast(e.message || String(e), { err: true }); }
  const max = Math.max(0.0001, ...d.by_day.map(x => x.cost));
  const seg = (k, val, a, b) => `<div class="nx-seg nx-cseg" role="group"><button class="${val !== 'on' ? 'on' : ''}" data-set="${k}" data-v="off">${a}</button><button class="${val === 'on' ? 'on' : ''}" data-set="${k}" data-v="on">${b}</button></div>`;
  /* Configs: which model each kit uses (hidden behind a button so it is not changed by accident). A kit set to
     "Cheaper" plans with Opus and draws with Sonnet for a script, and uses Sonnet for a storyboard PDF. */
  const light = new Set(d.light_kits_set ? d.light_kits : CH.flatMap(c => c.kits).filter(() => false));
  const legacy = !d.light_kits_set && (d.settings.sb_split === 'on' || d.settings.pdf_light === 'on');
  const kitRows = CH.map(c => kitsOf(c).map(k => `<div class="nx-cfgk"><span><i style="background:${kitColour(k)}"></i>${E(c.name)} · ${E(kitName(k))}</span>
      <div class="nx-seg nx-cseg" role="group"><button class="${!light.has(k) ? 'on' : ''}" data-kit="${k}" data-v="opus">Opus</button><button class="${light.has(k) ? 'on' : ''}" data-kit="${k}" data-v="light">Cheaper</button></div></div>`).join('')).join('');
  const cfg = `<div class="nx-cfg">
    <div class="nx-cfgh"><small>For the team's admin: changes how every new video is made.</small></div>
    <div class="nx-cfgcols"><div><div class="nx-lab">Model for each kit</div><small class="nx-cfgn">Opus: Opus writes everything. Cheaper: for a script Opus plans and Sonnet draws each frame; for a storyboard PDF Sonnet copies the frames. Keep a kit on Opus if its frames come out worse (Mutual Fund did).${legacy ? ' Until a kit is changed here, the older all-kits switches are used.' : ''}</small><div class="nx-cfgkits">${kitRows}</div></div>
      <div><div class="nx-lab">Layout fixes after frames are made</div><small class="nx-cfgn">The layout check (overlaps, text running out) always runs and costs nothing; what it finds is listed when the frames are ready. Off: Claude fixes nothing on its own, you fix a frame with Edit with AI when you want. Flagged: Claude fixes only frames the check flags, one pass. Always: Claude looks at every frame, two passes.</small>
        <div class="nx-cfgk"><span>All kits</span><div class="nx-seg nx-cseg" role="group">${[['check', 'Off'], ['on', 'Flagged'], ['off', 'Always']].map(([v, l]) => `<button class="${(d.settings.fix_light || 'check') === v ? 'on' : ''}" data-set="fix_light" data-v="${v}">${l}</button>`).join('')}</div></div></div></div></div>`;
  const kits = d.kits || [], ktot = Math.max(0.0001, kits.reduce((a, k) => a + k.cost, 0));
  const tab = showCfg ? 'cfg' : (S.costTab || 'day');
  const dayBar = x => { const ks = Object.entries(x.kits || {}).sort((a, b) => b[1] - a[1]); const h = Math.max(3, Math.round(150 * x.cost / max));
    return `<div class="nx-cday" data-tip="${x.day}: ${money(x.cost)} · ${x.calls} calls${ks.length ? ' · ' + ks.map(([k, v]) => `${kitLabel(k)} ${money(v)}`).join(', ') : ''}"><small>${x.cost >= 0.5 ? money(x.cost) : ''}</small><i style="height:${h}px">${ks.map(([k, v]) => `<em style="flex:${v} 0 0;background:${kitColour(k)}"></em>`).join('')}</i><span>${x.day.slice(8)}</span></div>`; };
  const legend = kits.length ? `<div class="nx-cleg">${kits.slice(0, 6).map(k => `<span><i style="background:${kitColour(k.kit)}"></i>${E(kitLabel(k.kit))}</span>`).join('')}</div>` : '';
  const paneDay = `${d.by_day.length ? `<div class="nx-cdays big">${d.by_day.map(dayBar).join('')}</div>${legend}` : '<p class="nx-wp">No Claude calls in this period.</p>'}
    ${d.projects.length ? `<div class="nx-lab" style="margin-top:22px">Videos that cost the most</div><div class="nx-cproj">${d.projects.map(p => `<div><span>${E(p.name)}</span><em class="nx-ckit"><i style="background:${kitColour(p.kit)}"></i>${E(kitLabel(p.kit))}</em><b>${money(p.cost)}</b></div>`).join('')}</div>` : ''}`;
  const paneKit = kits.length ? `<div class="nx-ckits">${kits.map(k => `<div><span><i style="background:${kitColour(k.kit)}"></i>${E(kitLabel(k.kit))}</span><small>${k.videos ? `${k.videos} video${k.videos === 1 ? '' : 's'} · ` : ''}${k.calls} calls · ${Math.round(100 * k.cost / ktot)}%</small><b>${money(k.cost)}</b><u style="width:${Math.max(1, Math.round(100 * k.cost / ktot))}%;background:${kitColour(k.kit)}"></u></div>`).join('')}</div>` : '<p class="nx-wp">No Claude calls in this period.</p>';
  const paneStep = d.jobs.length ? `<table class="nx-ctab"><thead><tr><th>Step</th><th>Model</th><th class="r">Calls</th><th class="r">Tokens in / out</th><th class="r">Cost</th></tr></thead><tbody>
      ${d.jobs.map(j => `<tr><td>${E(JOB[j.label] || j.label)}</td><td><span class="nx-chip">${E(modelName(j.model))}</span></td><td class="r">${j.calls}</td><td class="r">${ktok(j.input + j.cache_read + j.cache_write)} / ${ktok(j.output)}</td><td class="r"><b>${money(j.cost)}</b></td></tr>`).join('')}</tbody></table>` : '<p class="nx-wp">No Claude calls in this period.</p>';
  const body = `<div class="nx-cost">
    <div class="nx-costh"><div><b>${money(d.total)}</b><span>${d.calls} Claude call${d.calls === 1 ? '' : 's'} in the last ${d.days} days</span></div>
      <div class="nx-seg nx-cseg" role="group">${[7, 30, 90].map(n => `<button class="${n === d.days ? 'on' : ''}" data-days="${n}">${n} days</button>`).join('')}</div></div>
    <div class="nx-ctabs" role="tablist">${[['day', 'By day'], ['kit', 'By channel'], ['step', 'By step'], ['cfg', 'Configs']].map(([k, l]) => `<button role="tab" class="${tab === k ? 'on' : ''}" data-ctab="${k}" aria-selected="${tab === k}">${l}</button>`).join('')}</div>
    <div class="nx-cpane" data-pane="day"${tab === 'day' ? '' : ' hidden'}>${paneDay}</div>
    <div class="nx-cpane" data-pane="kit"${tab === 'kit' ? '' : ' hidden'}>${paneKit}</div>
    <div class="nx-cpane" data-pane="step"${tab === 'step' ? '' : ' hidden'}>${paneStep}</div>
    <div class="nx-cpane" data-pane="cfg"${tab === 'cfg' ? '' : ' hidden'}>${cfg}</div>
    <p class="nx-cnote">Prices: Opus 5.5 $4 in / $20 out, Sonnet 5.5 $2 / $10 per million tokens; cached input is billed at a small fraction. Picture generation outside Claude is not included.</p></div>`;
  const w = win({ title: 'Settings', ok: 'Done', wide: true, body, onOk: () => {} });
  const wn = w.el.querySelector('.nx-win'); wn.classList.add('nx-costwin');
  w.el.querySelector('.nx-cost').onclick = async e => {
    const ct = e.target.closest('[data-ctab]');
    if (ct) { if (ct.dataset.ctab !== 'cfg') S.costTab = ct.dataset.ctab; wn.querySelectorAll('[data-ctab]').forEach(b => { b.classList.toggle('on', b === ct); b.setAttribute('aria-selected', b === ct); }); wn.querySelectorAll('[data-pane]').forEach(p => { p.hidden = p.dataset.pane !== ct.dataset.ctab; }); return; }
    const dd = e.target.closest('[data-days]'); if (dd) { w.close(); return costWin(+dd.dataset.days); }
    const kb = e.target.closest('[data-kit]');
    if (kb) {
      const next = new Set(light); if (kb.dataset.v === 'light') next.add(kb.dataset.kit); else next.delete(kb.dataset.kit);
      try { await api('/api/settings', { method: 'PUT', body: JSON.stringify({ key: 'light_kits', value: [...next].join(',') }) }); }
      catch (er) { return toast(er.message || String(er), { err: true }); }
      light.clear(); next.forEach(x => light.add(x)); d.light_kits_set = true;
      kb.parentElement.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === kb));
      return toast(`${kitLabel(kb.dataset.kit)}: ${kb.dataset.v === 'light' ? 'cheaper (Opus plans, Sonnet draws; Sonnet for PDFs)' : 'best (Opus)'} for new videos`);
    }
    const s = e.target.closest('[data-set]');
    if (s) {
      try { await api('/api/settings', { method: 'PUT', body: JSON.stringify({ key: s.dataset.set, value: s.dataset.v }) }); }
      catch (er) { return toast(er.message || String(er), { err: true }); }
      s.parentElement.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === s));
      toast({ check: 'Layout fixes: off (the check lists problems; fix with Edit with AI)', on: 'Layout fixes: Claude fixes flagged frames, 1 pass', off: 'Layout fixes: Claude looks at every frame, 2 passes' }[s.dataset.v] || 'Saved');
    }
  };
}

/* ---------------- Skill configuration: a kit's pictures and rules, what the team added, and who changed what ---------------- */
const SKILL_KITS = ['varsity-mf-graphics', 'varsity-english', 'zo-product-graphics'];
const SKILL_CATS = [['illus', 'Illustration'], ['ui', 'Icon'], ['decor', 'Decoration'], ['bg', 'Background'], ['', 'Other']];
const agoTs = ts => { const s = Math.max(0, Date.now() / 1000 - (ts || 0)); return s < 60 ? 'just now' : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : s < 86400 * 30 ? `${Math.round(s / 86400)} days ago` : new Date(ts * 1000).toLocaleDateString(); };
async function skillWin(theme, tab = 'pics', kits = null) {
  const done = window.nxBusy('Opening Skill configuration…');
  let v; try { v = await api('/api/skill/' + encodeURIComponent(theme)); } catch (e) { return toast(e.message || String(e), { err: true }); } finally { done(); }
  if (!v.enabled) return toast('Skill configuration is not on for this channel yet', { err: true });
  let add = null, q = '';                                     // the picture being added: { file, url, name, use, cat, busy }
  kits = (kits || [theme]).filter(k => SKILL_KITS.includes(k));
  const w = win({ title: `Skill configuration · ${kitLabel(theme)}`, ok: 'Done', wide: true, body: `${kits.length > 1 ? `<div class="nx-skkits nx-seg nx-cseg" role="group">${kits.map(k => `<button type="button" class="${k === theme ? 'on' : ''}" data-skkitsel="${k}">${E(kitName(k))}</button>`).join('')}</div>` : ''}<div class="nx-sk" data-noenter></div>`, onOk: () => {} });
  /* another kit of the channel (Varsity: English ↔ Mutual Fund): its pictures, rules and changes in the same window */
  let switching = false;
  w.el.querySelectorAll('[data-skkitsel]').forEach(b => b.onclick = async () => {
    const k = b.dataset.skkitsel; if (k === theme || switching) return;
    switching = true; w.el.querySelectorAll('[data-skkitsel]').forEach(x => { x.classList.toggle('on', x === b); x.disabled = true; });
    host.innerHTML = `<div class="nx-ldc" style="padding:60px 0"><span class="nx-spin" aria-hidden="true"></span><span>Opening ${E(kitName(k))}…</span></div>`;
    try {
      const nv = await api('/api/skill/' + encodeURIComponent(k));
      if (!nv.enabled) throw new Error('Skill configuration is not on for ' + kitName(k) + ' yet');
      theme = k; v = nv; base = '/api/skill/' + encodeURIComponent(k); if (add?.url) URL.revokeObjectURL(add.url); add = null; q = '';
      const tt = w.el.querySelector('.nx-wh b'); if (tt) tt.textContent = `Skill configuration · ${kitLabel(k)}`;
    } catch (e) { toast(e.message || String(e), { err: true }); w.el.querySelectorAll('[data-skkitsel]').forEach(x => x.classList.toggle('on', x.dataset.skkitsel === theme)); }
    finally { switching = false; w.el.querySelectorAll('[data-skkitsel]').forEach(x => { x.disabled = false; }); draw(); }
  });
  const wn = w.el.querySelector('.nx-win'); wn.classList.add('nx-skwin');
  const host = w.el.querySelector('.nx-sk');
  const tog = (on, attr) => `<button class="nx-sktog${on ? ' on' : ''}" ${attr} role="switch" aria-checked="${on}" data-tip="${on ? 'On: Claude uses it. Click to switch off' : 'Off: Claude does not use it. Click to switch on'}"><i></i></button>`;
  const by = r => `<small class="nx-skby">${E(r.author || 'Someone')} · ${agoTs(r.created)}</small>`;
  const match = (...t) => !q || t.join(' ').toLowerCase().includes(q);
  /* kit pictures as small copies (a list of 120 pictures was 15 MB of full-size PNGs); anything else as it is */
  const small = url => /^\/themes\/[^/]+\/assets\/.+\.(png|jpe?g|webp)$/i.test(url || '') ? url.replace(/^\/themes\/([^/]+)\/assets\//, '/api/kit-thumb/$1/') + '?w=240' : url;
  const pic = (url, size) => `<span class="nx-skth"><img loading="lazy" src="${E(small(url))}" alt="" onerror="this.parentElement.classList.add('none')"></span>`;
  const addForm = () => !add ? `<button class="nx-btn primary sm" data-skadd>${I('plus')}Add a picture</button>` : `
    <div class="nx-skform">
      <label class="nx-skdrop${add.url ? ' has' : ''}" data-skpick>${add.url ? `<img src="${add.url}" alt="">` : `${I('upload')}<b>Choose or drop a picture</b><small>PNG, JPG, WEBP or SVG</small>`}</label>
      <div class="nx-skf">
        <label><span>Name</span><input class="nx-field" data-skname placeholder="e.g. Bond certificate" value="${E(add.name || '')}"></label>
        <label><span>Use for <em>${add.busy ? '<span class="nx-spin"></span> Claude is writing a first draft…' : 'Claude reads this to know when to use it'}</em></span><textarea class="nx-field" rows="2" data-skuse placeholder="what it shows: the moments it suits">${E(add.use || '')}</textarea></label>
        <label><span>Kind</span><div class="nx-seg nx-cseg" role="group">${SKILL_CATS.map(([k, l]) => `<button type="button" class="${(add.cat ?? 'illus') === k ? 'on' : ''}" data-skcat="${k}">${l}</button>`).join('')}</div></label>
        <div class="nx-skfb"><button class="nx-btn ghost sm" data-skcancel>Cancel</button><button class="nx-btn primary sm" data-sksave ${add.file && !add.busy ? '' : 'disabled'}>Add to the skill</button></div>
      </div></div>`;
  const panePics = () => {
    const mine = v.added.filter(r => match(r.name, r.body)), kit = v.kit.filter(a => match(a.path, a.use));
    return `<div class="nx-skbar${add ? ' adding' : ''}">${addForm()}${add ? '' : `<span class="nx-sp"></span><input class="nx-field nx-sksearch" data-skq placeholder="Search pictures" value="${E(q)}">`}</div>
      <div class="nx-lab">Added by the team <span class="nx-skn">${v.added.length}</span></div>
      ${mine.length ? `<div class="nx-skgrid">${mine.map(r => `<div class="nx-skcard${r.on ? '' : ' off'}">${pic(r.url)}<div class="tx"><b>${E(r.name)}</b><p>${E(r.body)}</p>${by(r)}</div><div class="ac">${tog(r.on, `data-skon="${r.id}"`)}<button class="nx-ib sm" data-skdel="${r.id}" aria-label="Remove" data-tip="Remove from the skill">${I('trash')}</button></div></div>`).join('')}</div>`
        : `<p class="nx-skempty">${q ? 'No added picture matches.' : 'Nothing added yet. Pictures you add here are used in new frames and in Prompt, like the kit’s own.'}</p>`}
      <div class="nx-lab" style="margin-top:22px">In the kit <span class="nx-skn">${v.kit.length}</span>${v.theme === 'zo-product-graphics' ? '<small> · Claude uses one of these where it fits, and draws its own only when none does</small>' : ''}</div>
      <div class="nx-skgrid">${kit.map(a => `<div class="nx-skcard${a.on ? '' : ' off'}">${pic(a.url)}<div class="tx"><b>${E(a.path.split('/').pop().replace(/\.[^.]+$/, '').replace(/_/g, ' '))}</b><p>${E(a.use.replace(/\*\*/g, ''))}</p><small class="nx-skby">${[a.size, a.cat || 'kit'].filter(Boolean).map(E).join(' · ')}</small></div>${v.kit_switch ? `<div class="ac">${tog(a.on, `data-skkit="${E(a.path)}"`)}</div>` : ''}</div>`).join('')}</div>`;
  };
  const paneRules = () => `
    <div class="nx-skrule-add"><textarea class="nx-field" rows="2" data-skrule placeholder="A rule for every new frame, e.g. Definition frames always use the coin pill"></textarea><button class="nx-btn primary sm" data-skruleadd>Add rule</button></div>
    <div class="nx-lab">House rules <span class="nx-skn">${v.rules.length}</span><small> · they come after the skill and win where they disagree</small></div>
    ${v.rules.length ? `<div class="nx-skrules">${v.rules.map(r => `<div class="nx-skr${r.on ? '' : ' off'}"><div class="tx"><p data-skedit="${r.id}" title="Click to change">${E(r.body)}</p>${by(r)}</div>${tog(r.on, `data-skon="${r.id}"`)}<button class="nx-ib sm" data-skdel="${r.id}" aria-label="Remove" data-tip="Remove this rule">${I('trash')}</button></div>`).join('')}</div>`
      : '<p class="nx-skempty">No house rules yet.</p>'}
    <div class="nx-lab" style="margin-top:22px">From the skill <small> · read only: what Claude follows for this kit today</small></div>
    <div class="nx-skfiles">${v.skill.map((f, i) => `<details class="nx-skfile"><summary><b>${E(f.file)}</b><small>${E((f.text.match(/^#+\s*(.+)$/m) || [, ''])[1])} · ${f.text.split('\n').length} lines</small></summary><pre>${E(f.text)}</pre></details>`).join('')}</div>`;
  const paneLog = () => v.log.length ? `<table class="nx-ctab nx-sklog"><thead><tr><th>When</th><th>Who</th><th>What</th><th>Detail</th></tr></thead><tbody>${v.log.map(l => `<tr><td>${agoTs(l.ts)}</td><td>${E(l.author)}</td><td>${E(l.action)}</td><td>${E(l.detail || '')}</td></tr>`).join('')}</tbody></table>`
    : '<p class="nx-skempty">No changes yet. Every picture or rule added, changed, switched off or removed shows here with who did it.</p>';
  const draw = () => { host.innerHTML = `<div class="nx-ctabs" role="tablist">${[['pics', `Pictures`], ['rules', 'Rules'], ['log', 'Changes']].map(([k, l]) => `<button role="tab" class="${tab === k ? 'on' : ''}" data-sktab="${k}" aria-selected="${tab === k}">${l}</button>`).join('')}</div>
    <div class="nx-cpane">${tab === 'pics' ? panePics() : tab === 'rules' ? paneRules() : paneLog()}</div>`; };
  const save = async (url, opt, msg) => { try { const r = await api(url, opt); v = r.view || v; draw(); if (msg) toast(msg); return r; } catch (e) { toast(e.message || String(e), { err: true }); } };
  let base = '/api/skill/' + encodeURIComponent(theme);
  const takeFile = async f => { if (!f || !/\.(png|jpe?g|webp|svg)$/i.test(f.name)) return toast('Choose a PNG, JPG, WEBP or SVG', { err: true });
    if (add.url) URL.revokeObjectURL(add.url);
    add.file = f; add.url = URL.createObjectURL(f); if (!add.name) add.name = f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim(); add.busy = !add.use; draw();
    if (add.use) return;
    const fd = new FormData(); fd.append('file', f); fd.append('name', add.name);
    try { const r = await fetch(base + '/describe', { method: 'POST', body: fd }); const j = await r.json().catch(() => ({})); if (add && add.file === f && !add.use) add.use = j.use || ''; } catch (_) {}
    if (add && add.file === f) { add.busy = false; draw(); } };
  host.addEventListener('input', e => { if (e.target.matches('[data-skname]')) add.name = e.target.value; if (e.target.matches('[data-skuse]')) add.use = e.target.value;
    if (e.target.matches('[data-skq]')) { q = e.target.value.trim().toLowerCase(); const at = e.target.selectionStart; draw(); const n = host.querySelector('[data-skq]'); n.focus(); n.setSelectionRange(at, at); } });
  host.addEventListener('dragover', e => { if (add && [...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); e.stopPropagation(); } });
  host.addEventListener('drop', e => { if (!add || !e.dataTransfer?.files?.length) return; e.preventDefault(); e.stopPropagation(); takeFile(e.dataTransfer.files[0]); });
  host.addEventListener('click', async e => {
    const t = e.target;
    const tb = t.closest('[data-sktab]'); if (tb) { tab = tb.dataset.sktab; return draw(); }
    if (t.closest('[data-skadd]')) { add = { cat: 'illus' }; return draw(); }
    if (t.closest('[data-skcancel]')) { if (add?.url) URL.revokeObjectURL(add.url); add = null; return draw(); }
    if (t.closest('[data-skpick]')) { e.preventDefault(); const f = await pickFiles('.png,.jpg,.jpeg,.webp,.svg,image/*', false); return takeFile(f[0]); }
    const c = t.closest('[data-skcat]'); if (c) { add.cat = c.dataset.skcat; return draw(); }
    if (t.closest('[data-sksave]')) {
      if (!add.name?.trim() || !add.use?.trim()) return toast('Give it a name and say what it is for', { err: true });
      const fd = new FormData(); fd.append('file', add.file); fd.append('name', add.name.trim()); fd.append('use', add.use.trim()); fd.append('cat', add.cat || '');
      const r = await fetch(base + '/assets', { method: 'POST', body: fd }); const j = await r.json().catch(() => ({}));
      if (!r.ok) return toast(j.detail || 'Could not add it', { err: true });
      URL.revokeObjectURL(add.url); add = null; v = j.view; draw(); return toast('Added: new frames and Prompt can use it now');
    }
    const on = t.closest('[data-skon]'); if (on) return save(`${base}/items/${on.dataset.skon}`, { method: 'PATCH', body: JSON.stringify({ on: !on.classList.contains('on') }) });
    const kp = t.closest('[data-skkit]'); if (kp) return save(`${base}/kit-picture`, { method: 'POST', body: JSON.stringify({ path: kp.dataset.skkit, on: !kp.classList.contains('on') }) }, kp.classList.contains('on') ? 'Switched off: Claude stops using it in new frames' : 'Switched on again');
    const dl = t.closest('[data-skdel]'); if (dl) return save(`${base}/items/${dl.dataset.skdel}`, { method: 'DELETE' }, 'Removed from the skill');
    if (t.closest('[data-skruleadd]')) { const ta = host.querySelector('[data-skrule]'); const text = ta.value.trim(); if (!text) return ta.focus(); return save(`${base}/rules`, { method: 'POST', body: JSON.stringify({ text }) }, 'Rule added: it applies to new frames and Prompt'); }
    const ed = t.closest('[data-skedit]'); if (ed && !ed.querySelector('textarea')) {
      const old = ed.textContent, ta = document.createElement('textarea'); ta.className = 'nx-field'; ta.rows = 2; ta.value = old; ed.textContent = ''; ed.appendChild(ta); ta.focus();
      ta.onblur = () => { const nv = ta.value.trim(); if (nv && nv !== old) save(`${base}/items/${ed.dataset.skedit}`, { method: 'PATCH', body: JSON.stringify({ body: nv }) }, 'Rule changed'); else draw(); };
    }
  });
  draw();
}

/* ---------------- windows (B7, B8) ---------------- */
function lookFor(theme) { return theme === 'zero1-gold-graphics' ? { bg: 'dark', plate: 'sofa_wide' } : (isKitTheme(theme) || isZoProduct(theme) || theme === 'zero1-hindi-graphics') ? { look_line: '' } : { props: [...DEFAULT_PROPS] }; }
function chPills(sel) { return `<div class="nx-chseg" role="radiogroup">${CH.filter(c => kitsOf(c).length).map(c => `<button type="button" class="nx-chpill${sel === c.id ? ' on' : ''}" data-pch="${c.id}" role="radio" aria-checked="${sel === c.id}"><span class="nx-mark">${LOGO[c.id]}</span>${c.name}</button>`).join('')}</div>`; }
function kitChips(c, sel) { return `<div class="nx-kits">${kitsOf(c).map(t => `<button type="button" class="nx-kit${sel === t ? ' on' : ''}" data-pkit="${t}">${E(kitName(t))}</button>`).join('')}</div>`; }
/* Channel + kit picker used by New video and by a project's first step. Returns a function that reads {ch, kit, err}. */
function chKitPicker(host, { ch = null, kit = null, fixedCh = false }) {
  const st = { ch, kit };
  const draw = () => {
    const c = chById(st.ch), kits = kitsOf(c);
    if (c && kits.length === 1) st.kit = kits[0];
    host.innerHTML = `${fixedCh ? '' : `<span class="nx-lab" style="margin-top:22px">Channel</span>${chPills(st.ch)}<p class="nx-err" data-e="ch"></p>`}
      ${c && kits.length > 1 ? `<span class="nx-lab" style="margin-top:${fixedCh ? 18 : 14}px">Kit</span>${kitChips(c, st.kit)}<p class="nx-err" data-e="kit"></p>` : ''}`;
  };
  host.onclick = e => {
    const p = e.target.closest('[data-pch]'); if (p) { if (st.ch !== p.dataset.pch) { st.ch = p.dataset.pch; st.kit = null; } draw(); }
    const k = e.target.closest('[data-pkit]'); if (k) { st.kit = k.dataset.pkit; draw(); }
  };
  draw();
  return () => {
    host.querySelectorAll('.nx-err').forEach(x => x.textContent = '');
    if (!st.ch) { const x = host.querySelector('[data-e="ch"]'); if (x) x.textContent = 'Pick a channel.'; return null; }
    if (!st.kit) { const x = host.querySelector('[data-e="kit"]'); if (x) x.textContent = 'Pick a kit.'; return null; }
    return st;
  };
}
function newVideo() {
  const fromCh = S.view === 'channel' ? chById(S.ch) : null;
  const w = win({
    title: 'New video', ok: 'Create',
    body: `<span class="nx-lab">Name</span><input class="nx-field" id="nxNewName" placeholder="For example: The money decisions you should automate" autocomplete="off"><p class="nx-err" id="nxNewErr"></p><div id="nxNewPick"></div>`,
    onOk: async m => {
      const name = m.querySelector('#nxNewName').value.trim();
      const pick = read();
      m.querySelector('#nxNewErr').textContent = name ? '' : 'Give the video a name.';
      if (!name || !pick) return false;
      const p = await api('/api/projects', { method: 'POST', body: JSON.stringify({ name, theme: pick.kit, look: lookFor(pick.kit) }) });
      if (EMBED) laEnsureProject(p).catch(() => {});
      loadList();
      await openVideo(p.id);
    },
  });
  const read = chKitPicker(w.el.querySelector('#nxNewPick'), { ch: fromCh?.id || null, kit: fromCh ? (S.kit || null) : null, fixedCh: !!fromCh });
  w.el.querySelector('#nxNewName').addEventListener('input', () => { w.el.querySelector('#nxNewErr').textContent = ''; });
}
async function renameTo(id, name) {
  const r = await api('/api/projects/' + id, { method: 'PUT', body: JSON.stringify({ name, note: 'rename' }) });
  if (P && P.id === id) { P.name = r.name; }
  const v = (S.list || []).find(x => x.id === id); if (v) v.name = r.name;
  return r;
}
function renameVideo(v) {
  win({
    title: 'Rename video', ok: 'Rename', body: `<span class="nx-lab">Name</span><input class="nx-field" id="nxRen" value="${E(v.name)}">`,
    onOk: async m => { const n = m.querySelector('#nxRen').value.trim(); if (!n) return false; if (n !== v.name) await renameTo(v.id, n); P ? render() : renderList(); },
  });
}
async function addToProject(v) {
  let projects = [];
  try { projects = ((await laPost('projects', {})) || {}).projects || []; }
  catch (e) { toast('Update LA Studio to add videos to projects (Check for updates in its sidebar).', { err: true }); return; }
  const chName = chOfTheme(v.theme)?.name || '';
  let sel = v.la_project || '';
  const w = win({
    title: 'Add to project', ok: 'Add', wide: true,
    text: `"${E(v.name)}" becomes the project's Graphics step.`,
    body: `<div class="nx-plist">${projects.map(p => `<label class="nx-radio${sel === p.id ? ' on' : ''}"><input type="radio" name="nxap" value="${E(p.id)}" ${sel === p.id ? 'checked' : ''}>${E(p.name)}<small>${E(p.channel || '')}</small></label>`).join('')}
      <label class="nx-radio${sel === '' ? '' : ''}"><input type="radio" name="nxap" value="__new">New project…</label></div>
      <div id="nxApNew" hidden style="margin-top:10px"><span class="nx-lab">Name</span><input class="nx-field" id="nxApName" value="${E(v.name)}"></div><p class="nx-err" id="nxApErr"></p>`,
    onOk: async m => {
      const val = m.querySelector('input[name=nxap]:checked')?.value;
      if (!val) { m.querySelector('#nxApErr').textContent = 'Pick a project.'; return false; }
      let la, laName;
      if (val === '__new') {
        laName = m.querySelector('#nxApName').value.trim() || v.name;
        const r = await laPost('project', { gs_id: String(v.id), name: laName, channel: chName, channel_id: chOfTheme(v.theme)?.id || '', form: LA_FORM(v.theme), fresh: true });
        la = r && r.la; laName = r?.name || laName;
      } else { la = val; laName = (projects.find(p => p.id === val) || {}).name || ''; }
      if (!la) throw new Error('LA Studio could not make the project.');
      await api('/api/la/link', { method: 'POST', body: JSON.stringify({ la_project: la, la_name: laName, project_id: v.id }) });
      laPost('changed', {}).catch(() => {});
      toast(`Added to "${laName}"`);
      await loadList(); P ? render() : renderList();
    },
  });
  w.el.querySelector('.nx-plist').onchange = e => {
    w.el.querySelectorAll('.nx-radio').forEach(l => l.classList.toggle('on', l.contains(e.target) && e.target.checked));
    w.el.querySelector('#nxApNew').hidden = e.target.value !== '__new';
  };
}
/* Delete is instant with Undo: the video leaves the list at once and is deleted on the server when the toast ends. */
const pendingDel = new Map();
/* Rename a frame: its name in place of "Frame 5" (its number stays on the strip; exported files keep their time names) */
function renameFrame(fid, el) {
  const f = studioFrames().find(x => String(x.id) === String(fid)); if (!f || !el || el.querySelector('input')) return;
  const n = studioFrames().indexOf(f) + 1, old = (f.frame_name || '').trim();
  const inp = document.createElement('input'); inp.className = 'nx-fname-in'; inp.value = old || `Frame ${n}`; inp.setAttribute('aria-label', 'Frame name'); inp.maxLength = 80;
  el.textContent = ''; el.appendChild(inp); inp.focus(); inp.select();
  let done = false;
  const finish = async keep => { if (done) return; done = true;
    let v = inp.value.trim(); if (v === `Frame ${n}`) v = '';
    if (!keep || v === old) { el.textContent = frameName(f, n); return; }
    el.innerHTML = `${E(v || `Frame ${n}`)}<span class="nx-spin nx-fname-spin" aria-label="Saving"></span>`; el.classList.add('saving');   // the new name at once, saving beside it
    try { const r = await api(`/api/projects/${P.id}/frames/${encodeURIComponent(fid)}/label`, { method: 'POST', body: JSON.stringify({ label: v }) });
      if (v) f.frame_name = v; else delete f.frame_name; if (r.project?.updated_at) P.updated_at = r.project.updated_at;   // in place: Edit layers keeps its frame objects
      if (editModeOpen) { editCaption(); const cb = q1('.nx-crumb b:last-child'); if (cb) cb.textContent = frameName(f, n); } else render();
      toast(v ? `Renamed to “${v}”` : 'Name cleared'); }
    catch (e) { el.textContent = frameName(f, n); toast(e.message || String(e), { err: true }); }
    finally { el.classList.remove('saving'); el.querySelector('.nx-fname-spin')?.remove(); } };
  inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); finish(true); } else if (e.key === 'Escape') { e.preventDefault(); finish(false); } });
  inp.addEventListener('blur', () => finish(true));
  inp.addEventListener('click', e => e.stopPropagation());
}
document.addEventListener('click', e => { const b = e.target.closest?.('button[data-frename]'); if (!b) return; e.preventDefault(); e.stopPropagation(); renameFrame(b.dataset.frename, b.parentElement.querySelector('.nx-fname')); }, true);
document.addEventListener('dblclick', e => { const n = e.target.closest?.('.nx-fname[data-frename]'); if (!n) return; e.preventDefault(); renameFrame(n.dataset.frename, n); }, true);

/* Delete frames: gone at once, with Undo in the toast (they go back in their places). */
async function delFrames(ids) {
  ids = ids.filter(Boolean); if (!ids.length || !P) return;
  if (genFor(P.id)) return toast('Frames are being made for this video. Delete when they are ready.', { err: true });
  const pid = P.id, its = items(), at = its.findIndex(x => x.f && ids.includes(String(x.f.id)));
  let r; try { r = await api(`/api/projects/${pid}/frames/delete`, { method: 'POST', body: JSON.stringify({ ids }) }); }
  catch (e) { return toast(e.message || String(e), { err: true }); }
  if (P?.id !== pid) return;
  P = r.project; P.look = normLook(P.look); S.fsel = new Set();
  const left = studioFrames(); selectedFrameId = left.length ? String((left[Math.min(Math.max(0, at), left.length - 1)] || left[0]).id) : null; S.phSel = null;
  render(); if (EMBED) laPost('changed', {}).catch(() => {});
  const n = r.deleted.length;
  toast(n === 1 ? 'Frame deleted' : `${n} frames deleted`, { undo: async () => {
    try { const b = await api(`/api/projects/${pid}/frames/restore`, { method: 'POST', body: JSON.stringify({ deleted: r.deleted }) });
      if (P?.id === pid) { P = b.project; P.look = normLook(P.look); selectedFrameId = String(r.deleted[0].frame.id); S.phSel = null; render(); }
      if (EMBED) laPost('changed', {}).catch(() => {}); }
    catch (e) { toast(e.message || String(e), { err: true }); } } });
}

function delVideos(ids) {
  ids = ids.filter(Boolean); if (!ids.length) return;
  const names = ids.map(id => (S.list || []).find(v => v.id === id)?.name || (P && P.id === id ? P.name : 'Video'));
  ids.forEach(id => S.hidden.add(id));
  S.picked.clear();
  if (P && ids.includes(P.id)) { const c = chOfTheme(P.theme); P = null; selectedFrameId = null; S.view = c ? 'channel' : 'home'; S.ch = c?.id || null; }
  renderList();
  const fire = async () => {
    for (const id of ids) { pendingDel.delete(id); try { await _api0(`/api/projects/${id}/delete`, { method: 'POST' }); } catch (_) {} }
    ids.forEach(id => S.hidden.delete(id)); if (S.list) S.list = S.list.filter(v => !ids.includes(v.id));
    if (EMBED) laPost('changed', {}).catch(() => {});
  };
  const t = setTimeout(fire, 8000);
  ids.forEach(id => pendingDel.set(id, t));
  toast(ids.length > 1 ? `${ids.length} videos deleted` : `"${names[0]}" deleted`, {
    undo: () => { clearTimeout(t); ids.forEach(id => { S.hidden.delete(id); pendingDel.delete(id); }); renderList(); },
  });
}
addEventListener('pagehide', () => { [...pendingDel.keys()].forEach(id => { try { fetch(`/api/projects/${id}/delete`, { method: 'POST', keepalive: true }); } catch (_) {} }); });

/* ---------------- a video: Sources or frames ---------------- */
function loadingView(name, msg = 'Opening the video…') {
  const lines = Array.from({ length: 5 }, (_, i) => `<div style="padding:12px;display:flex;flex-direction:column;gap:8px"><i style="height:14px;width:${40 + (i % 3) * 12}%"></i><i style="height:11px;width:92%"></i><i style="height:11px;width:${70 + (i % 2) * 15}%"></i></div>`).join('');
  main().innerHTML = `<div class="nx-top">${name ? `<div class="nx-crumb"><b>${E(name)}</b></div>` : (gsSteps() ? projectStepsEmpty() : '')}</div>
    <div class="nx-row"><div class="nx-pan nx-left nx-skel" style="border:0;border-radius:14px;padding:12px 10px;--lw:${S.lw}px">${lines}</div>
    <div class="nx-pan nx-mid"><div class="nx-ldc"><span class="nx-spin" aria-hidden="true"></span><span>${E(msg)}</span></div></div></div>
    <div class="nx-dock"></div>`;
}
async function openVideo(id, msg) {
  S.sedit = false; S.phSel = null; S.zoom = 1; S.bg = '';
  const v = (S.list || []).find(x => x.id === id);
  loadingView(v?.name || '', msg);
  try { await open_(id); } catch (e) { toast(e.message || String(e), { err: true }); renderList(); }
}
function chOfP() { return chOfTheme(P?.theme) || CH[0]; }
const gsSteps = () => inProject() && QS.get('bar') === 'gs';   // LA Studio v2.18+ hides its own steps on this step and asks for ours
function topLeftHTML() {
  if (gsSteps()) return projectSteps();
  if (inProject()) return `<div class="nx-crumb"><span class="nx-title" data-title data-tip="Click to rename">${E(P.look?.toolkit ? tkName(P.name) : P.name)}</span></div>`;
  const c = chOfP();
  return `<div class="nx-crumb"><button data-home>Graphics</button>${I('chev')}<button data-chn class="nx-crch" style="display:inline-flex;align-items:center;gap:6px"><span class="nx-mark">${LOGO[c.id]}</span>${c.name}</button>${I('chev')}<span class="nx-title" data-title data-tip="Click to rename">${E(P.look?.toolkit ? tkName(P.name) : P.name)}</span></div>`;
}
/* the project's steps, as LA Studio sends them (?steps=graphics,animate,video); an older LA Studio sends none: its four */
const STEP_NAMES = { graphics: 'Graphics', psd: 'Layers', animate: 'Animate', video: 'Edit on video' };
function laSteps() { const q = (QS.get('steps') || '').split(',').filter(k => STEP_NAMES[k]); return q.length ? q : ['graphics', 'psd', 'animate', 'video']; }
function projectSteps(empty) {
  const made = !empty && studioFrames().length > 0, st = laSteps();
  const done = new Set((QS.get('done') || '').split(',').filter(Boolean)); if (made) done.add('graphics'); if (empty) done.clear();
  return `<div class="nx-steps">${st.map((k, i) => `<button class="nx-step${k === 'graphics' ? ' on' : ''}${done.has(k) ? ' done' : ''}" data-stage="${k}" ${k === 'graphics' ? 'aria-current="step"' : ''}><i>${done.has(k) ? I('check') : i + 1}</i><b>${STEP_NAMES[k]}</b></button>${i < st.length - 1 ? '<span class="nx-slink"></span>' : ''}`).join('')}</div>`;   // the same steps as on Animate and Edit on video
}
/* Import graphics (a project inside LA Studio): pictures, a folder, HTML or a zip, picked in LA Studio; each becomes a PSD for Animate */
const laImported = () => Math.max(0, +(QS.get('imported') || 0));   // graphics imported in LA Studio (not made here): a way back to them
const laImportBtn = () => (gsSteps() && QS.get('steps') && laImported() ? `<button class="nx-btn ghost nx-icb" data-lapsd data-hcard="earlier" aria-label="Earlier imports (${laImported()})">${I('layers')}<span class="nx-icn">${laImported()}</span></button>` : '')
  + (typeof P !== 'undefined' && P ? `<button class="nx-btn ghost nx-icb" data-laimport data-hcard="import" aria-label="Import graphics">${I('upload')}</button>` : '');
/* Import graphics: the files become frames of this video (after the last one), shown and edited here like the
   generated ones; marked Imported. Also by dropping files on the frames. */
/* the Import graphics window, as LA Studio's Add graphics: Graphics (pictures / PSDs, and the source file each was made from)
   or Folder or zip; what was chosen is listed before anything is added */
const IMP_PIC = '.png,.jpg,.jpeg,.webp,.psd,.html,.htm,image/png,image/jpeg,image/webp,text/html', IMP_SRC = '.html,.htm,.svg,text/html,image/svg+xml';
const impStem = n => String(n).replace(/\.[^.]+$/, '').replace(/(_ALPHA|_alpha|_preview|_PREVIEW|_overlay|_OVERLAY)$/, '');
function pickFiles(accept, multi = true, dir = false) {
  return new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.multiple = multi; if (accept) i.accept = accept; if (dir) i.webkitdirectory = true;
    i.onchange = () => res([...i.files]); i.addEventListener('cancel', () => res([])); i.click(); });
}
/* hover cards for the icon-only buttons of the bar: what each does, with a small picture of it */
const HCARD = {
  import: () => ({ t: 'Import graphics', d: 'Graphics you already have become frames here, edited like the generated ones.', pic: `<div class="hc-flow"><span class="hc-file">HTML</span><span class="hc-file">ZIP</span><span class="hc-file">PNG</span><span class="hc-file">PSD</span><i>${I('chev')}</i><span class="hc-frame">${I('frame')}<b>Imported</b></span></div>`, foot: 'Drop files on the frames to import them too.' }),
  export: () => ({ t: 'Export all', d: `Every frame as a picture and its HTML, in one zip${P?.name ? ` (“${E(P.name)}”)` : ''}.`, pic: `<div class="hc-flow"><span class="hc-frame">${I('frames')}<b>${studioFrames().length} frames</b></span><i>${I('chev')}</i><span class="hc-file big">${I('download')}.zip</span></div>`, foot: 'The arrow next to it: this frame only, the storyboard sheet, or layered files.' }),
  earlier: () => ({ t: `Earlier imports (${laImported()})`, d: "Graphics imported before, in LA Studio's Layers, as PSDs. They open in Layers.", pic: '', foot: '' }),
};
(() => {
  let card = null, at = null, tmr = 0;
  const hide = () => { clearTimeout(tmr); card?.remove(); card = null; at = null; };
  document.addEventListener('mouseover', e => {
    const b = e.target.closest && e.target.closest('[data-hcard]'); if (b === at) return; hide(); if (!b || !HCARD[b.dataset.hcard]) return;
    at = b; tmr = setTimeout(() => { if (at !== b || !b.isConnected) return; const c = HCARD[b.dataset.hcard]();
      card = document.createElement('div'); card.className = 'nx-hcard'; card.setAttribute('role', 'tooltip');
      card.innerHTML = `<b>${c.t}</b><p>${c.d}</p>${c.pic || ''}${c.foot ? `<small>${c.foot}</small>` : ''}`; document.body.appendChild(card);
      const r = b.getBoundingClientRect(), w = card.offsetWidth; card.style.left = Math.max(8, Math.min(r.right - w, innerWidth - w - 8)) + 'px'; card.style.top = (r.bottom + 8) + 'px'; }, 250);
  });
  document.addEventListener('mousedown', hide, true); addEventListener('scroll', hide, true);
})();
/* the steps sit in the middle of the bar unless that would run into its buttons: then at its left */
function fitSteps() {
  const st = q1('.nx-top > .nx-steps'); if (!st) return; st.classList.remove('flow');
  const sp = st.parentElement.querySelector(':scope > .nx-sp'), next = sp && sp.nextElementSibling; if (!next) return;
  const right = [...st.parentElement.children].filter(x => x !== st && x !== sp && x.getBoundingClientRect().left > st.getBoundingClientRect().left - 4).reduce((m, x) => Math.min(m, x.getBoundingClientRect().left), Infinity);
  if (st.getBoundingClientRect().right + 16 > right) st.classList.add('flow');
}
addEventListener('resize', () => requestAnimationFrame(fitSteps));
function laImport(start) {
  let tab = 'g', pics = [], srcs = [], pack = null; const urls = new Map();
  const isPic = f => /\.(png|jpe?g|webp)$/i.test(f.name), isPsd = f => /\.psd$/i.test(f.name);
  const prev = f => isPic(f) ? `<img src="${urls.get(f) || (urls.set(f, URL.createObjectURL(f)), urls.get(f))}" alt="">` : `<span class="nx-impic">${I(isPsd(f) ? 'layers' : 'file')}</span>`;
  const matched = f => srcs.some(x => impStem(x.name) === impStem(f.name));
  const kind = f => isPsd(f) ? 'PSD, keeps its own layers and groups' : /\.html?$/i.test(f.name) ? 'HTML, every layer exact' : matched(f) ? 'Picture, made from its HTML' : 'Picture, one layer';
  const add = (now, more) => now.concat(more.filter(f => !now.some(x => x.name === f.name && x.size === f.size)));
  const drop = (id, big, sub) => `<div class="nx-impdrop${big ? '' : ' slim'}" data-drop="${id}" role="button" tabindex="0">${I('download')}<b>${big ? 'Upload or drop' : E(sub)}</b>${big ? `<span>${E(sub)}</span>` : ''}</div>`;
  const row = (f, k, sub, pill) => `<li>${prev(f)}<span class="nm"><b title="${E(f.name)}">${E(f.name.replace(/\.[^.]+$/, ''))}</b><small>${E(sub)}</small></span>${pill || ''}<button class="nx-ib sm" data-rm="${k}:${E(f.name)}" aria-label="Remove ${E(f.name)}">${I('x')}</button></li>`;
  const alone = () => srcs.filter(x => !pics.some(f => impStem(f.name) === impStem(x.name)));
  const gPane = () => { const any = pics.length || srcs.length;
    return (any ? drop('pic', false, 'Add more graphics') : drop('pic', true, 'PNG, JPG, PSD or HTML, one or more'))
      + (any ? `<ul class="nx-implist">${pics.map(f => row(f, 'pic', kind(f), matched(f) && !/\.html?$/i.test(f.name) ? `<span class="nx-imppill">${I('check')}HTML matched</span>` : '')).join('')}${alone().map(f => row(f, 'src', 'HTML, its picture is made from it')).join('')}</ul>` : '')
      + `<div class="nx-impsrc">Source file <span>(optional)</span><span class="nx-note" data-tip="The file the picture was made from (Claude, ChatGPT code, Figma). With it every layer comes out exact. It goes with the picture of the same name.">${I('info')}</span></div>`
      + (any ? drop('src', false, srcs.length ? 'Add more source files' : 'Add a source file (HTML or SVG)') : drop('src', true, 'HTML or SVG, with the same name as a graphic')); };
  const fPane = () => pack ? `<div class="nx-imprev">${I('folder')}<span class="nm"><b>${E(pack.name)}</b><small>${E(pack.meta)}</small></span><button class="nx-ib sm" data-rm="pack:" aria-label="Remove">${I('x')}</button></div>`
    : `<div class="nx-impdrop" data-drop="dir" role="button" tabindex="0">${I('download')}<b>Upload or drop</b><span>A folder or <u data-drop="zip" role="button" tabindex="0">a zip</u></span></div>`;
  const count = () => tab === 'g' ? pics.length + alone().length : pack ? pack.files.length : 0;
  const tabs = () => `<div class="nx-imptabs" role="tablist">${[['g', 'Graphics'], ['f', 'Folder or zip']].map(([k, n]) => `<button type="button" role="tab" data-itab="${k}" aria-selected="${tab === k}">${n}${tab !== k && (k === 'g' ? pics.length + srcs.length : pack) ? ` (${k === 'g' ? pics.length + alone().length : 1})` : ''}</button>`).join('')}</div>`;
  const w = win({ title: 'Import graphics', ok: 'Add graphics', wide: true, body: '<div data-impbody></div>',
    onOk: async () => { const files = tab === 'g' ? [...pics, ...srcs] : pack ? pack.files : [];
      if (!files.length) { hint(tab === 'g' ? 'Choose a graphic first' : 'Choose a folder or a zip first'); return false; }
      setTimeout(() => importFiles(files), 0); },
    onClose: () => urls.forEach(u => URL.revokeObjectURL(u)) });
  w.el.querySelector('.nx-win').classList.add('nx-impwin');
  const foot = w.el.querySelector('.nx-wf'); const hs = document.createElement('span'); hs.className = 'nx-imphint'; hs.setAttribute('role', 'status'); foot.prepend(hs);
  function hint(t) { hs.textContent = t; }
  function redraw() { w.el.querySelector('[data-impbody]').innerHTML = tabs() + `<div class="nx-imppane">${tab === 'g' ? gPane() : fPane()}</div>`;
    const n = count(); hint(n ? `${n} graphic${n === 1 ? '' : 's'} to add` : tab === 'f' && pack ? 'Opens when you add it' : 'Nothing chosen yet');
    const ok = w.el.querySelector('[data-ok]'); ok.textContent = n > 1 ? `Add ${n} graphics` : 'Add graphics'; }
  const setPack = (files, name) => { const keep = files.filter(f => !/(^|\/)(__MACOSX|\.)/.test(f.webkitRelativePath || f.name));
    const g = keep.filter(f => /\.(png|jpe?g|webp|psd|html?|zip)$/i.test(f.name));
    if (!g.length) return toast('No graphics (PNG, JPG, PSD or HTML) in that folder', { err: true });
    pack = { name, files: keep, meta: /\.zip$/i.test(name) ? 'A zip: opened when you add it' : `${g.length} file${g.length === 1 ? '' : 's'} (sub-folders too)` }; tab = 'f'; redraw(); };
  const take = (files, where) => { if (!files.length) return;
    const zips = files.filter(f => /\.zip$/i.test(f.name)); if (zips.length && where !== 'src') return setPack(zips, zips[0].name);
    if (where === 'src') srcs = add(srcs, files.filter(f => /\.(html?|svg)$/i.test(f.name)));
    else { pics = add(pics, files.filter(f => /\.(png|jpe?g|webp|psd)$/i.test(f.name))); srcs = add(srcs, files.filter(f => /\.(html?|svg)$/i.test(f.name))); }
    tab = 'g'; redraw(); };
  w.el.addEventListener('click', async e => {
    const t = e.target.closest('[data-itab]'); if (t) { tab = t.dataset.itab; return redraw(); }
    const r = e.target.closest('[data-rm]'); if (r) { const [k, n] = r.dataset.rm.split(/:(.*)/s); if (k === 'pack') pack = null; else if (k === 'pic') pics = pics.filter(f => f.name !== n); else srcs = srcs.filter(f => f.name !== n); return redraw(); }
    const d = e.target.closest('[data-drop]'); if (!d) return; e.stopPropagation();
    if (d.dataset.drop === 'zip') { const f = await pickFiles('.zip,application/zip', false); return f.length && setPack(f, f[0].name); }
    if (d.dataset.drop === 'dir') { const f = await pickFiles('', true, true); return f.length && setPack(f, (f[0].webkitRelativePath || '').split('/')[0] || 'Folder'); }
    take(await pickFiles(d.dataset.drop === 'src' ? IMP_SRC : IMP_PIC), d.dataset.drop);
  });
  // files dropped anywhere on this window are for it (never the page underneath: that would take a picture as a PDF, an HTML as the script)
  w.el.addEventListener('dragover', e => { if (![...(e.dataTransfer?.types || [])].includes('Files')) return; e.preventDefault(); e.stopPropagation(); const z = e.target.closest('[data-drop]'); if (z) z.classList.add('on'); });
  w.el.addEventListener('dragleave', e => { const z = e.target.closest('[data-drop]'); if (z && !z.contains(e.relatedTarget)) z.classList.remove('on'); });
  w.el.addEventListener('drop', async e => { if (!e.dataTransfer?.files?.length) return; e.preventDefault(); e.stopPropagation(); const z = e.target.closest('[data-drop]'); if (z) z.classList.remove('on');
    const items = [...(e.dataTransfer.items || [])].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
    if (items.some(x => x.isDirectory)) { const all = await readEntries(items); return setPack(all, items.find(x => x.isDirectory).name); }
    if (z && (z.dataset.drop === 'dir' || z.dataset.drop === 'zip')) { const zs = [...e.dataTransfer.files].filter(f => /\.zip$/i.test(f.name)); if (zs.length) return setPack(zs, zs[0].name); }
    take([...e.dataTransfer.files], z && z.dataset.drop === 'src' ? 'src' : 'pic'); });
  redraw(); if (start && start.length) take(start, 'pic');
}
/* an imported graphic is dragged among the frames (thumbnails in the strip or the All frames grid) to put it where it belongs */
function bindFrameMove(m) {
  let mv = null, at = null;
  const clear = () => $$('.fdrop-b,.fdrop-a,.fmoving', m).forEach(n => n.classList.remove('fdrop-b', 'fdrop-a', 'fmoving'));
  m.addEventListener('dragstart', e => { const t = e.target.closest && e.target.closest('[data-fmove]'); if (!t) return;
    mv = t.dataset.fmove; e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/x-gs-frame', mv); } catch (_) {} requestAnimationFrame(() => t.classList.add('fmoving')); });
  m.addEventListener('dragend', () => { mv = null; at = null; clear(); });
  m.addEventListener('dragover', e => { if (!mv) return; const t = e.target.closest('.nx-fth[data-fid], .nx-gcard[data-fid]'); if (!t) return;
    e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'move';
    const r = t.getBoundingClientRect(), after = e.clientX > r.left + r.width / 2;
    if (at && at.t === t && at.after === after) return; $$('.fdrop-b,.fdrop-a', m).forEach(n => n.classList.remove('fdrop-b', 'fdrop-a'));
    at = { t, after }; t.classList.add(after ? 'fdrop-a' : 'fdrop-b'); });
  m.addEventListener('drop', e => { if (!mv) return; e.preventDefault(); e.stopPropagation(); const a = at, id = mv; mv = null; at = null; clear();
    if (!a) return; moveFrame(id, a.t.dataset.fid, a.after); });
}
async function moveFrame(id, toId, after) {
  const fr = P?.spec?.frames; if (!fr || id === toId) return;
  const before = fr.map(f => f); const i = fr.findIndex(f => String(f.id) === id); if (i < 0) return;
  const [it] = fr.splice(i, 1); let j = fr.findIndex(f => String(f.id) === toId); if (j < 0) { fr.splice(i, 0, it); return; }
  fr.splice(after ? j + 1 : j, 0, it);
  if (fr.every((f, k) => f === before[k])) return;
  selectedFrameId = id; render();
  const save = note => api('/api/projects/' + P.id, { method: 'PUT', body: JSON.stringify({ spec: P.spec, note }) });
  try { await save('moved ' + id); } catch (e) { P.spec.frames = before; render(); return toast(e.message || String(e), { err: true }); }
  const n = studioFrames().findIndex(f => String(f.id) === id) + 1;
  toast(`Moved: it is Frame ${n} now`, { undo: async () => { P.spec.frames = before; render(); try { await save('moved ' + id + ' back'); } catch (_) {} } });
}
async function readEntries(entries) {            // a dropped folder, sub-folders too
  const out = [];
  const walk = ent => new Promise(res => {
    if (ent.isFile) return ent.file(f => { try { Object.defineProperty(f, 'webkitRelativePath', { value: ent.fullPath.replace(/^\//, '') }); } catch (_) {} out.push(f); res(); }, () => res());
    const rd = ent.createReader(), all = []; const more = () => rd.readEntries(async es => { if (!es.length) { for (const x of all) await walk(x); return res(); } all.push(...es); more(); }, () => res()); more();
  });
  for (const e of entries) await walk(e);
  return out;
}
async function importFiles(files) {
  if (!P) return; const fd = new FormData(); files.forEach(f => fd.append('files', f, f.webkitRelativePath || f.name));   // (a folder's files keep their place, so a page finds its pictures)
  setWorkspaceLoading(true, `Importing ${files.length === 1 ? files[0].name : files.length + ' files'}…`);
  let j; try { const r = await fetch(`/api/projects/${P.id}/import`, { method: 'POST', body: fd }); j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.detail || 'Those files could not be imported'); }
  catch (e) { setWorkspaceLoading(false); return toast(e.message || String(e), { err: true }); }
  setWorkspaceLoading(false);
  const ids = j.new_ids || []; delete j.new_ids; const skipped = j.skipped || []; delete j.skipped;
  P = j; if (ids[0]) { selectedFrameId = ids[0]; S.phSel = null; }
  S.strip = S.strip || 'strip'; render();
  try { laActivity('graphics.made', 'import', ids); laChanged(); } catch (_) {}   // LA Studio's work log: graphics made · imported
  toast(`Imported ${ids.length} graphic${ids.length === 1 ? '' : 's'}: open ${ids.length === 1 ? 'it' : 'one'} with Edit layers to group its layers${skipped.length ? ` · skipped ${skipped.length} (${skipped.slice(0, 2).join('; ')})` : ''}`);
}
const toAnimate = () => !!QS.get('steps') && !laSteps().includes('psd');   // LA Studio with three steps: frames go to Animate; an older one: Make Layers
const SEND = () => toAnimate() ? 'Send to Animate' : 'Make Layers';
function bindTop(m) {
  requestAnimationFrame(fitSteps);
  m.querySelector('[data-laimport]')?.addEventListener('click', () => laImport());
  m.querySelectorAll('[data-lapsd]').forEach(b => b.addEventListener('click', () => laPost('stage', { stage: 'psd' }).catch(() => {})));
  m.querySelector('[data-home]')?.addEventListener('click', goHomeNx);
  m.querySelector('[data-chn]')?.addEventListener('click', () => openChannel(chOfP().id));
  m.querySelectorAll('[data-stage]').forEach(b => b.addEventListener('click', () => { if (b.dataset.stage !== 'graphics') laPost('stage', { stage: b.dataset.stage }).catch(() => laPost('skip', {}).catch(() => {})); }));
  const t = m.querySelector('[data-title]');
  if (t) t.onclick = () => {
    const inp = document.createElement('input'); inp.className = 'nx-titlein'; inp.value = P.name;
    t.replaceWith(inp); inp.focus(); inp.select();
    let done = false;
    const end = async ok => { if (done) return; done = true; const n = inp.value.trim(); if (ok && n && n !== P.name) { try { await renameTo(P.id, n); toast('Video renamed'); } catch (e) { toast(e.message, { err: true }); } } render(); };
    inp.onkeydown = e => { if (e.key === 'Enter') end(true); if (e.key === 'Escape') end(false); };
    inp.onblur = () => end(true);
  };
}
function videoMenu(btn) {
  const items = [{ label: 'Rename video', icon: 'pencil', run: () => renameVideo({ id: P.id, name: P.name }) }];
  if (tkKit() && studioFrames().length) items.push({ label: 'Save this frame to toolkit', icon: 'frames', run: saveToToolkit });
  if (P.spec) {
    items.push({ label: 'Check the layout', icon: 'check', run: checkLayout });
  }
  if (EMBED && laOrigin && !inProject()) items.push({ label: 'Add to project', icon: 'folder', run: async () => { await loadList(); addToProject((S.list || []).find(v => v.id === P.id) || { id: P.id, name: P.name, theme: P.theme }); } });
  if (SKILL_KITS.includes(P.theme)) items.push({ label: 'Skill configuration', icon: 'gear', run: () => skillWin(P.theme) });
  items.push('-', { label: 'Delete video', icon: 'trash', red: true, run: () => delVideos([P.id]) });
  menu(btn, items);
}
async function checkLayout() {
  S.banner = { cls: '', text: 'Checking every frame for overlaps, cut-off text and off-frame parts…' }; render();
  try { const w = await api(`/api/projects/${P.id}/check`); S.banner = w.length ? { cls: 'bad', text: w.join('\n') } : null; if (!w.length) toast('No layout problems on any frame'); }
  catch (e) { S.banner = { cls: 'bad', text: e.message }; }
  render();
}

function render2() {
  if (!P) return renderList();
  shell();
  syncShellNav?.();
  if (editModeOpen) return;
  document.body.classList.toggle('reel', isReelTheme(P.theme));
  if (isTkProject()) return toolkitView();
  if (P.making && !genFor(P.id)) { const m = P.making; delete P.making; setTimeout(() => watchRemote(P.id, m), 0); }   // someone is making this video's frames
  const hasFrames = studioFrames().length > 0;
  if (!hasFrames && !genFor(P.id)) return sourcesView();
  framesView();
}

/* ---------------- Sources: "Add what you have" (B9) ---------------- */
const pdfOn = () => !!P?.has_storyboard_pdf && P?.look?.sb_import !== 'script';
const scriptOn = () => scriptHasContent(P?.script || '');
const audioOn = () => !!(P?.has_episode_transcript || P?.has_episode_audio || S.audioBusy);
function estFrames() {
  const sec = P?.episode_audio_seconds || (words(P?.script) / 2.6);
  return sec ? Math.max(1, Math.round(sec / 9)) : 0;
}
const srcEmpty = (k, a, b, icon) => `<div class="nx-eb empty" data-add="${k}"><span class="ic">${I(icon)}</span><span>${a}</span><small>${b}</small></div>`;
const scriptBody = () => scriptOn() ? `<div class="nx-eb done"><span class="nx-okc">${I('check')}</span><div class="tx"><b>${words(P.script)} words${S.sedit ? ' · Editing' : ''}</b></div>${S.sedit ? '' : '<button class="nx-tbtn" data-sedit>Edit</button>'}<button class="nx-ib nx-trash" data-del="script" data-tip="Remove the script">${I('trash')}</button></div>` : srcEmpty('script', 'Write or paste', '⌘V works anywhere', 'pencil');
function srcDock() {
  const s = { sc: scriptOn(), pdf: pdfOn(), au: audioOn() };
  const added = [s.sc && 'Script', s.pdf && 'Storyboard PDF', s.au && 'Voice-over'].filter(Boolean);
  const n = estFrames();
  const tkb = tkKit() && (s.sc || s.au || s.pdf) ? `<button class="nx-btn ghost lg" data-tkpick ${S.audioBusy ? 'disabled' : ''}>${I('frames')}Pick from toolkit</button>` : '';
  return `<span class="tx">${E(added.length ? `${added.join(' + ')} added${n ? ` · about ${n} frame${n === 1 ? '' : 's'}` : ''}` : 'Add at least one to start')}</span>${tkb}<button class="nx-btn primary lg" data-gen ${added.length && !S.audioBusy && !S.pdfBusy ? '' : 'disabled'}>${s.pdf ? 'Generate frames' : 'Generate storyboard + frames'}</button>`;
}
function srcLive() {
  const c = q1('[data-card="script"]'); if (c) { c.classList.toggle('on', scriptOn() || S.sedit); const eb = c.querySelector('.nx-eb'); if (eb) eb.outerHTML = scriptBody(); }
  const d = q1('#nxSrcDock'); if (d) d.innerHTML = srcDock();
}
function sourcesView() {
  const m = main();
  const s = { sc: scriptOn(), pdf: pdfOn(), au: audioOn() };
  const empty = srcEmpty;
  const scBody = scriptBody();
  const pdfBody = s.pdf ? `<div class="nx-eb done"><span class="nx-pdfic">${PDFIC}</span><div class="tx"><b>${E((P.storyboard_pdf_name || P.look?.storyboard_pdf_name || 'Storyboard').replace(/\.pdf$/i, ''))}</b><small>${[P.look?.storyboard_pdf_pages ? `${P.look.storyboard_pdf_pages} pages` : '', fsize(P.look?.storyboard_pdf_bytes)].filter(Boolean).join(' · ') || 'Storyboard PDF'}</small></div><button class="nx-ib nx-trash" data-del="pdf" data-tip="Remove the storyboard PDF">${I('trash')}</button></div>`
    : S.pdfBusy ? `<div class="nx-eb done"><span class="nx-pdfic">${PDFIC}</span><div class="tx"><b>${E(S.pdfBusy)}</b><small>Saving…</small></div></div>` : empty('pdf', 'Upload or drop', 'PDF', 'upload');
  let auBody;
  if (s.au) {
    const secs = P.episode_audio_seconds || S.audioSecs;
    let st = S.audioBusy ? 'Transcribing…' : P.has_episode_transcript ? 'Transcribed' : 'Not transcribed';
    if (!S.audioBusy && s.sc && P.episode_transcript_segments) {
      const ws = words(P.script), aw = S.trWords || 0;
      if (aw) { const ok = Math.abs(ws - aw) / Math.max(ws, aw) < 0.2; st = `<span class="nx-match${ok ? '' : ' warn'}" data-tip="Script: ${ws} words · voice-over: ${aw} words">${ok ? '✓ Matches script' : '⚠ Length differs'}</span>`; }
    }
    auBody = `<div class="nx-eb done" style="flex-direction:column;align-items:stretch;justify-content:center;gap:0;padding:10px 12px 10px 16px"><div style="display:flex;align-items:center;gap:12px"><button class="nx-play" data-play data-tip="Play">${I(S.playing ? 'pause' : 'play')}</button><div class="tx" style="flex:1;min-width:0;display:flex;flex-direction:column"><b style="font-size:13.5px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${E((P.episode_audio_name || S.audioBusy || 'Voice-over').replace(/\.(mp3|m4a|wav|webm|ogg|mp4)$/i, ''))}</b><small style="font-size:12px;color:var(--mute)">${[mmss(secs), st].filter(Boolean).join(' · ')}</small></div><button class="nx-ib nx-trash" data-del="audio" data-tip="${S.audioBusy ? 'Stop and remove this voice-over' : 'Remove the voice-over'}" class="tip-l">${I('trash')}</button></div><div class="nx-wave" data-wave>${waveBars()}</div></div>`;
  } else auBody = empty('audio', 'Upload or drop', 'MP3, M4A or WAV', 'upload');
  const card = (k, icon, title, body, on) => `<div class="nx-ec${on ? ' on' : ''}" data-card="${k}"><span class="nx-eic">${icon}</span><b>${title}</b>${body}</div>`;
  m.innerHTML = `<div class="nx-top">${topLeftHTML()}<span class="nx-sp"></span>${laImportBtn()}<button class="nx-ib" data-vmore aria-label="More" data-tip="More">${I('more')}</button></div>
  <div class="nx-box"><div class="nx-srcw">
    <div class="nx-srch"><b>Add what you have</b><span>use one, or combine them</span><span class="nx-note" data-tip="With more than one: the storyboard decides the frames, the voice-over times them, the script fills in exact words and numbers.">${I('info')}</span></div>
    <div class="nx-srcs">${card('script', I('doc'), 'Script', scBody, s.sc || S.sedit)}<span class="nx-plus">+</span>${card('pdf', PDFIC.replace('width="22" height="22"', 'width="18" height="18"'), 'Storyboard PDF', pdfBody, s.pdf)}<span class="nx-plus">+</span>${card('audio', I('wave'), 'Voice-over', auBody, s.au)}</div>
    ${S.sedit ? `<div class="nx-sedit"><div class="nx-sedit-h"><b>Script</b><button class="nx-tbtn" data-sdone>Done</button></div><textarea id="nxScriptEd" spellcheck="true">${E(P.script || '')}</textarea><small id="nxScriptN"></small></div>` : ''}
  </div></div>
  <div class="nx-dock" id="nxSrcDock">${srcDock()}</div>
  <input type="file" id="nxPdfIn" accept="application/pdf,.pdf" hidden><input type="file" id="nxAuIn" accept="audio/*,.mp3,.m4a,.wav,.webm" hidden>`;
  bindTop(m);
  const ed = q1('#nxScriptEd');
  if (ed) { const upd = () => { const w = words(ed.value); q1('#nxScriptN').textContent = `${w} words · about ${Math.max(1, Math.round(w / 150))} min · about ${Math.max(1, Math.round(w / 2.6 / 9))} frames`; }; upd(); ed.oninput = () => { upd(); saveScriptSoon(ed.value); srcLive(); }; if (S.seditFocus) { ed.focus(); S.seditFocus = false; } }
  m.onclick = e => {
    const t = e.target;
    if (t.closest('[data-vmore]')) return videoMenu(t.closest('[data-vmore]'));
    const add = t.closest('[data-add]');
    if (add) { const k = add.dataset.add; if (k === 'script') { S.sedit = true; S.seditFocus = true; return sourcesView(); } q1(k === 'pdf' ? '#nxPdfIn' : '#nxAuIn').click(); return; }
    if (t.closest('[data-sedit]')) { S.sedit = true; S.seditFocus = true; return sourcesView(); }
    if (t.closest('[data-sdone]')) { S.sedit = false; flushScript(); return sourcesView(); }
    const del = t.closest('[data-del]'); if (del) return removeSource(del.dataset.del);
    if (t.closest('[data-play]')) return playAudio();
    const wv = t.closest('[data-wave]'); if (wv) { const r = wv.getBoundingClientRect(); return playAudio((e.clientX - r.left) / r.width); }
    if (t.closest('[data-tkpick]')) return tkPicker();
    if (t.closest('[data-gen]')) return startGen();
  };
  q1('#nxPdfIn').onchange = e => { const f = e.target.files[0]; if (f) addFile(f); e.target.value = ''; };
  q1('#nxAuIn').onchange = e => { const f = e.target.files[0]; if (f) addFile(f); e.target.value = ''; };
  if (s.au && P.has_episode_transcript && S.trWordsFor !== P.id) loadTranscriptWords();
  if (s.au && !S.peaks && !S.peaksBusy) loadPeaks();
}
function waveBars() {
  const pk = S.peaks || Array.from({ length: 72 }, (_, i) => 0.35 + 0.5 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.6)));
  const pos = S.playPos || 0;
  return pk.map((v, i) => `<i class="${i / pk.length < pos ? 'p' : ''}" style="height:${Math.round(18 + v * 82)}%"></i>`).join('');
}
async function loadPeaks() {
  S.peaksBusy = true;
  try {
    const buf = await (await fetch(`/api/projects/${P.id}/episode-audio/file`)).arrayBuffer();
    const ac = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 2, 44100);
    const au = await ac.decodeAudioData(buf);
    const d = au.getChannelData(0), n = 72, step = Math.floor(d.length / n), out = [];
    for (let i = 0; i < n; i++) { let mx = 0; for (let j = i * step; j < (i + 1) * step; j += 64) mx = Math.max(mx, Math.abs(d[j])); out.push(mx); }
    const top = Math.max(...out, 0.01); S.peaks = out.map(v => v / top); S.audioSecs = au.duration;
    if (P && !P.spec?.frames?.length) sourcesView();
  } catch (_) {} finally { S.peaksBusy = false; }
}
async function loadTranscriptWords() {
  S.trWordsFor = P.id;
  try { const tr = await api(`/api/projects/${P.id}/episode-transcript`); episodeTranscript = tr; S.trWords = (tr.segments || []).reduce((n, s) => n + words(s.text), 0); if (!P.spec?.frames?.length) sourcesView(); } catch (_) {}
}
let audioEl = null;
function playAudio(at) {
  if (!audioEl) {
    audioEl = new Audio(`/api/projects/${P.id}/episode-audio/file`);
    audioEl.ontimeupdate = () => { S.playPos = audioEl.duration ? audioEl.currentTime / audioEl.duration : 0; const w = q1('[data-wave]'); if (w) w.innerHTML = waveBars(); };
    audioEl.onended = () => { S.playing = false; S.playPos = 0; if (!P?.spec?.frames?.length) sourcesView(); };
  }
  if (at != null && audioEl.duration) audioEl.currentTime = at * audioEl.duration;
  if (at == null && S.playing) { audioEl.pause(); S.playing = false; } else { audioEl.play().catch(() => {}); S.playing = true; }
  const b = q1('[data-play]'); if (b) b.innerHTML = I(S.playing ? 'pause' : 'play');
}
let scriptT = null, scriptPending = null;
function saveScriptSoon(v) { P.script = v; scriptPending = v; clearTimeout(scriptT); scriptT = setTimeout(flushScript, 700); }
async function flushScript() {
  clearTimeout(scriptT); if (scriptPending == null || !P) return;
  const v = scriptPending; scriptPending = null;
  try { const r = await api('/api/projects/' + P.id, { method: 'PUT', body: JSON.stringify({ script: v, note: 'script' }) }); if (P && r.id === P.id) P.updated_at = r.updated_at; } catch (e) { toast('The script could not be saved: ' + e.message, { err: true }); }
}
async function addFile(f) {
  if (!P) return;
  const n = (f.name || '').toLowerCase(), ty = f.type || '';
  if (ty === 'application/pdf' || n.endsWith('.pdf')) {
    S.pdfBusy = f.name; render();
    try {
      const fd = new FormData(); fd.append('file', f, f.name || 'storyboard.pdf');
      const r = await fetch(`/api/projects/${P.id}/storyboard-pdf`, { method: 'POST', body: fd });
      if (!r.ok) throw new Error(parseApiErrorText(await r.text()));
      const d = await r.json(); P = d; P.look = normLook(P.look); P.has_storyboard_pdf = !!(d.has_storyboard_pdf || d.has_pdf);
      if (!P.has_storyboard_pdf) throw new Error('The PDF was not kept on the server. Try again.');
      toast('The storyboard PDF is added');
    } catch (e) { toast(e.message || String(e), { err: true }); } finally { S.pdfBusy = null; render(); }
    return;
  }
  if (/^audio\//.test(ty) || /\.(mp3|m4a|wav|webm|ogg)$/.test(n)) {
    S.audioBusy = f.name; S.peaks = null; audioEl = null;
    try { const url = URL.createObjectURL(f); const a = new Audio(url); a.onloadedmetadata = () => { S.audioSecs = a.duration; if (S.audioBusy) render(); }; } catch (_) {}
    render();
    try {
      const fd = new FormData(); fd.append('file', f, f.name || 'voice-over.mp3');
      const r = await fetch(`/api/projects/${P.id}/episode-audio`, { method: 'POST', body: fd });
      if (!r.ok) throw new Error(parseApiErrorText(await r.text()));
      P = await r.json(); P.look = normLook(P.look); episodeTranscript = null; S.trWordsFor = null;
      if (S.audioCancel) { S.audioCancel = false; P = await api(`/api/projects/${P.id}/episode-audio`, { method: 'DELETE' }); P.look = normLook(P.look); toast('Voice-over removed'); return; }
      toast(P.has_episode_transcript ? 'The voice-over is transcribed' : 'The voice-over is saved, but it could not be transcribed');
    } catch (e) { toast(e.message || String(e), { err: true }); } finally { S.audioBusy = null; render(); }
    return;
  }
  if (/^text\//.test(ty) || /\.(txt|md|srt|vtt)$/.test(n)) {
    const tx = await f.text(); saveScriptSoon(tx); flushScript(); S.sedit = true; render(); toast('The script is added'); return;
  }
  toast("That file couldn't be used (PDF, MP3, M4A or WAV)", { err: true });
}
async function removeSource(k) {
  if (k === 'script') {
    const old = P.script; saveScriptSoon(''); await flushScript(); S.sedit = false; render();
    toast('Script removed', { undo: async () => { saveScriptSoon(old); await flushScript(); render(); } });
  } else if (k === 'pdf') {
    const look = { ...P.look, sb_import: 'script' };
    P = await api('/api/projects/' + P.id, { method: 'PUT', body: JSON.stringify({ look, note: 'storyboard PDF removed' }) }); P.look = normLook(P.look); render();
    toast('Storyboard PDF removed', { undo: async () => { P = await api('/api/projects/' + P.id, { method: 'PUT', body: JSON.stringify({ look: { ...P.look, sb_import: 'pdf' }, note: 'storyboard PDF back' }) }); P.look = normLook(P.look); render(); } });
  } else if (k === 'audio') {
    if (audioEl) { audioEl.pause(); audioEl = null; S.playing = false; }
    if (S.audioBusy) { S.audioCancel = true; S.audioBusy = null; }
    P = await api(`/api/projects/${P.id}/episode-audio`, { method: 'DELETE' }); P.look = normLook(P.look); S.peaks = null; episodeTranscript = null; render();
    toast('Voice-over removed');
  }
}
/* Drop anywhere on a video's page; ⌘V anywhere pastes into the script */
let dragOv = null;
addEventListener('dragover', e => { if (!P || editModeOpen || q1('.nx-modal') || !e.dataTransfer?.types?.includes('Files')) return; e.preventDefault(); if (!dragOv) { dragOv = document.createElement('div'); dragOv.className = 'nx-dropov'; dragOv.textContent = 'Drop a PDF, a voice-over, a text file or graphics to import'; document.body.appendChild(dragOv); } });
addEventListener('dragleave', e => { if (e.relatedTarget == null && dragOv) { dragOv.remove(); dragOv = null; } });
addEventListener('drop', e => { if (dragOv) { dragOv.remove(); dragOv = null; } if (!P || editModeOpen || e.defaultPrevented || !e.dataTransfer?.files?.length) return; if (q1('.nx-modal')) { e.preventDefault(); return; } e.preventDefault();
  const fs = [...e.dataTransfer.files], gfx = fs.filter(f => /\.(png|jpe?g|webp|psd|html?|svg|zip)$/i.test(f.name));   // graphics (an HTML too) are imported as frames, never taken as the script
  if (gfx.length) laImport(gfx); fs.filter(f => !gfx.includes(f)).forEach(addFile); });
addEventListener('paste', e => {
  if (!P || editModeOpen || studioFrames().length || genFor(P.id)) return;
  const a = document.activeElement; if (a && (a.isContentEditable || /^(INPUT|TEXTAREA)$/.test(a.tagName))) return;
  const tx = e.clipboardData?.getData('text'); if (!tx || !tx.trim()) return;
  e.preventDefault(); saveScriptSoon((P.script ? P.script.replace(/\s*$/, '\n\n') : '') + tx); flushScript(); S.sedit = true; render();
});
addEventListener('keydown', e => {
  if (!P || editModeOpen) return;
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !studioFrames().length && !genFor(P.id)) { const b = q1('[data-gen]'); if (b && !b.disabled) { e.preventDefault(); startGen(); } }
});

/* ---------------- generating, never blocking (B10) ---------------- */
async function pollGen(pid) {
  while (S.gen && S.gen.pid === pid) {
    await new Promise(r => setTimeout(r, 2500));
    if (!S.gen || S.gen.pid !== pid) break;
    try { const s = await _api0(`/api/projects/${pid}/progress`); if (s && s.state === 'running') { S.gen.msg = s.msg || S.gen.msg; S.gen.written = s.written || 0; if (P?.id === pid && !editModeOpen) { updateDock(); const gm = q1('#nxGenMsg'); if (gm) gm.textContent = S.gen.msg || ''; const gh = q1('#nxGenHead'); if (gh && S.gen.written) gh.textContent = `${S.gen.written} frame${S.gen.written === 1 ? '' : 's'} written…`; } } } catch (_) {}
  }
}
function lookPayload(sb) { let lk; try { lk = getLook(); } catch (_) { lk = null; } return { ...(P.look || {}), ...(lk || {}), sb_import: sb }; }
async function startGen() {
  await flushScript();
  if (pdfOn()) return genPdf(false);
  return genScript();
}
async function genScript(again = false) {
  const pid = P.id, n0 = 0;
  const tok = S.gen = { pid, kind: 'script', n0, count: Math.max(3, estFrames() || 6), msg: 'Writing the storyboard…', again };
  selectedFrameId = null; S.phSel = 0; render(); pollGen(pid);
  try {
    const r = await api(`/api/projects/${pid}/storyboard`, { method: 'POST', body: JSON.stringify({ script: P.script || '', look: lookPayload('script'), notes: '' }) });
    if (tok.stopped || r.stopped) return;
    S.gen = null;
    if (P?.id === pid) { P = r; P.look = normLook(P.look); frameVer = {}; frameHistInit(); selectedFrameId = studioFrames()[0]?.id || null; S.phSel = null; render(); }
    loadList();
    if (r.background) { if (P?.id === pid) watchBackground(); toast('The storyboard is written. Frames finish one by one.'); }
    else toast(`All ${(r.spec?.frames || []).length} frames are generated`);
  } catch (e) { if (tok.stopped) return; S.gen = null; if (busyErr(e) && P?.id === pid) return watchRemote(pid); if (P?.id === pid) render(); toast(e.message || String(e), { err: true }); }
}
async function genPdf(all) {
  const pid = P.id;
  let total = 0, last = null;
  for (let round = 0; round < (all ? 48 : 1); round++) {
    const n0 = (P?.id === pid ? studioFrames().length : 0);
    const tok = S.gen = { pid, kind: 'pdf', n0, count: 10, msg: 'Reading the storyboard PDF…', all };
    if (P?.id === pid && !editModeOpen) { if (!selectedFrameId) S.phSel = 0; render(); }
    pollGen(pid);
    try {
      last = await api(`/api/projects/${pid}/storyboard-pdf/batch`, { method: 'POST', body: JSON.stringify({ script: P?.id === pid ? (P.script || '') : '', look: lookPayload('pdf'), notes: P?.id === pid ? tkPdfNote() : '', batch_size: 10, finish_all: false }) });
    } catch (e) { if (tok.stopped) return; S.gen = null; if (busyErr(e) && P?.id === pid) return watchRemote(pid, { kind: 'pdf' }); if (P?.id === pid) render(); toast(e.message || String(e), { err: true }); loadList(); return; }
    if (tok.stopped || last.stopped) return;
    const added = last.frames_added || 0; total += added;
    S.gen = null;
    if (P?.id === pid) { const wasEmpty = !studioFrames().length; P = last; P.look = normLook(P.look); frameVer = {}; frameHistInit(); if (wasEmpty || !selectedFrameId) selectedFrameId = studioFrames()[n0]?.id || studioFrames()[0]?.id; S.phSel = null; if (!editModeOpen) render(); }
    if (!added || last.spec?.pdf_done) break;
  }
  loadList();
  const n = (last?.spec?.frames || []).length;
  if (!total) toast(last?.spec?.pdf_done ? `All ${n} frames are made` : 'No more graphic frames in the storyboard');
  else if (all || last?.spec?.pdf_done) toast(`All ${n} frames are generated`);
  else toast(n === total ? `First ${total} frames are generated` : `${total} more frames are generated`);
}
async function fillPictures(redo) {
  const pid = P.id;
  S.gen = { pid, kind: 'pictures', n0: studioFrames().length, count: 0, msg: redo ? 'Making the generated pictures again…' : 'Making the missing pictures…' };
  updateDock(); render();
  try {
    const r = await api(`/api/projects/${pid}/assets/fill`, { method: 'POST', body: JSON.stringify({ redo: !!redo }) });
    S.gen = null;
    if (P?.id === pid) { P = r; P.look = normLook(P.look); frameVer = {}; render(); }
    const n = Object.keys(r.assets?.filled || {}).length;
    toast(n ? `${n} picture${n === 1 ? '' : 's'} ${redo ? 'made again' : 'made'}` : 'No pictures were made');
  } catch (e) { S.gen = null; if (P?.id === pid) render(); toast(e.message || String(e), { err: true }); }
}

/* ---------------- frames page (B11) ---------------- */
function frameType(fr) {
  if (fr?.imported) return 'Imported';
  const m = String(fr?.mode || '').toLowerCase(), t = String(fr?.type || '').toLowerCase();
  if (isZ1Hindi()) return t === 'title' || t === 'word' ? 'Big word' : 'Scene';
  if (/^ost|bigword|big_word|punch|word$/.test(m) || /bigword|big_word|punch/.test(t)) return 'Big word';
  if (/fss|full/.test(m)) return 'Full screen';
  if (/osa|anchor|side|main|blur|tos/.test(m)) return 'Beside presenter';
  if (typeof presenterSlotOf === 'function' && presenterSlotOf(fr)) return 'Beside presenter';
  if (P?.theme === 'varsity-english') return 'Beside presenter';
  if (/scene/.test(t)) return 'Scene';
  return 'Full screen';
}
function items() {
  const fs = studioFrames().map((f, i) => ({ f, i }));
  if (genFor(P.id) && S.gen.kind !== 'pictures') {
    const base = S.gen.kind === 'script' ? 0 : fs.length;
    const ph = Array.from({ length: S.gen.count }, (_, k) => ({ ph: true, i: base + k, k }));
    return S.gen.kind === 'script' ? ph : fs.concat(ph);
  }
  return fs;
}
function groups(its) {
  const frames = studioFrames();
  if (tkKit() && frames.some(f => Array.isArray(f.lines))) {
    if (!scriptOn() && pdfOn() && S.pdfLines?.pid !== P.id) tkPdfLoad().then(() => { if (P && !editModeOpen) render(); });
    if (tkLines().list.length) return tkGroups(its);
  }
  const out = new Map(its.map(x => [x.ph ? 'ph' + x.k : x.f.id, { x, lines: [] }]));
  const ids = frames.map(f => f.id);
  const segs = episodeTranscript?.segments;
  let kind = 'script';
  if (segs?.length && (pdfOn() || !scriptOn())) {
    kind = 'transcript';
    let prev = ids[0];
    segs.forEach(s => { const fid = frameIdForSegment(s, frames, P.storyboard) || prev; prev = fid; const g = out.get(fid); if (g) g.lines.push({ t: Number(s.start), text: (s.text || '').trim() }); });
  } else if (scriptOn()) {
    const sa = assignScriptRanges(P.script, frames, P.storyboard);
    const lines = scriptLines(P.script); let cum = 0, prev = ids[0];
    lines.forEach((ln, i) => { const w = words(ln); const t = cum / 2.6; cum += w; if (!ln.trim()) return; const fid = sa.lineToFrame[i] || prev; prev = fid; const g = out.get(fid); if (g) g.lines.push({ t, text: ln.trim() }); });
  } else if ((P.storyboard || '').trim()) {
    kind = 'storyboard';
    (P.storyboard || '').split('\n').map(l => l.trim()).filter(l => l && !/^(SB\s|Look:|Totals:|#)/i.test(l)).forEach(l => { const fid = storyboardLineFrameId(l) || frameIdForTime(parseTimeFromSb(l), frames, P.storyboard); const g = out.get(fid); if (g) g.lines.push({ t: parseTimeFromSb(l), text: l.replace(/\s*(→|->)\s*\S+.*$/, '') }); });
  }
  /* no script, transcript or storyboard rows that name the frames (a storyboard PDF): each frame shows the script line
     it was made for, when the frame has one */
  if (![...out.values()].some(g => g.lines.length)) {
    const said = f => { for (const k of ['vo', 'line', 'script', 'say', 'voiceover']) { const v = f && f[k]; if (typeof v === 'string' && v.trim()) return v.trim(); } return ''; };
    out.forEach(g => { const t = g.x.f ? said(g.x.f) : ''; if (t) g.lines.push({ t: frameTimestampSec(g.x.f.id, P.storyboard), text: t }); });
    if ([...out.values()].some(g => g.lines.length) && kind === 'script') kind = 'storyboard';
  }
  return { kind, list: [...out.values()] };
}
function frameTimes(gl) {
  const st = gl.map(g => g.lines[0]?.t ?? (g.x.f ? frameTimestampSec(g.x.f.id, P.storyboard) : null));
  return st.map((s, i) => ({ s, e: st.slice(i + 1).find(v => v != null) ?? (gl[i].lines.length ? gl[i].lines[gl[i].lines.length - 1].t + 4 : null) }));
}
/* each frame's file starts with the time it comes in and ends with its frame id ("1.53_<project>_tk4"): LA Studio's Edit on
   video places it by the time in its name, and a storyboard sheet's frame id still finds it. A frame with no time keeps
   "<project>_<id>". */
const ID_IS_TIME = /^(?:\d{1,2}[.:])?\d{1,2}[.:]\d{2}(?=[._\- ]|$)/;
function frameStartMap() {                    // frame id -> the second it comes in, as the frame list shows it
  const at = {};
  try { const its = items(), G = groups(its), times = G.tk ? tkTimes(G, its) : frameTimes(G.list);
    (G.tk ? its : G.list.map(g => g.x)).forEach((x, i) => { if (x && x.f && times[i] && times[i].s != null) at[String(x.f.id)] = times[i].s; }); } catch (_) {}
  return at;
}
/* the storyboard CSV (LA Studio's Edit on video places graphics by it): from the storyboard text when there is one; otherwise
   (frames picked from the toolkit, frames made from the script) from each frame's time and script lines */
function storyboardRows() {
  let frames = [];
  try {
    const at = frameStartMap(), its = items().filter(x => x.f), G = groups(its), L = tkLines();
    const byG = {}; (G.list || []).forEach(g => { if (g.x && g.x.f) byG[g.x.f.id] = (g.lines || []).map(l => l.text).join(' '); });
    /* a script with no times: each frame's time is worked out from the words read before its first line, at 150 words a
       minute, and marked approximate (LA Studio's Edit on video can re-time it to the voice-over) */
    const words = t => String(t || '').split(/\s+/).filter(Boolean).length, before = [];
    L.list.reduce((n, l, j) => { before[j] = n; return n + words(l.text); }, 0);
    const firstLine = (f, text) => { if (Array.isArray(f.lines)) return f.lines[0]; const w = String(text || '').trim().slice(0, 40); return w ? L.list.findIndex(l => l.text.trim().startsWith(w) || w.startsWith(l.text.trim().slice(0, 40))) : -1; };
    frames = its.map(({ f }) => {
      const text = Array.isArray(f.lines) && L.list.length ? L.list.slice(f.lines[0], f.lines[1] + 1).map(l => l.text).join(' ') : byG[f.id] || f.vo || '';
      let t = at[String(f.id)] ?? frameTimestampSec(String(f.id), P.storyboard), approx = false;
      if (t == null || isNaN(t)) { const j = firstLine(f, text); if (j >= 0 && before[j] != null) { t = Math.round(before[j] / 2.5 * 10) / 10; approx = true; } }
      return { frame_id: String(f.id), t, approx, mode: f.mode || f.type || '', text };
    });
  } catch (_) {}
  return frames;
}
window.storyboardRows = storyboardRows;
async function storyboardCsvFile(stem) {
  const frames = storyboardRows();
  const r = await fetch(`/api/projects/${P.id}/storyboard-instructions.csv`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ frames }) });
  if (!r.ok) { let m = ''; try { m = (await r.json()).detail; } catch (_) {} throw new Error(m || 'Could not make the storyboard CSV'); }
  return new File([await r.blob()], `${stem}_storyboard-instructions.csv`, { type: 'text/csv' });
}
async function downloadStoryboardCsv() {
  try { const f = await storyboardCsvFile(laSlug(P.name)); const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = `${laSlug(P.name)}_storyboard.csv`; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000); }
  catch (e) { toast(e.message || 'Could not make the storyboard CSV', { err: true }); }
}
window.storyboardCsvFile = storyboardCsvFile;
function frameFileNames(ids, stem) {
  const at = frameStartMap();
  const safe = s => String(s).replace(/[^\w.-]+/g, '_');
  const order = studioFrames(), byId = new Map(order.map(f => [String(f.id), f])), used = new Map();
  /* a frame with no time of its own (an imported one, placed among the others): the time of the frame before it, so its
     file sorts where it sits in the video */
  const secOf = id => { const v = at[id] ?? frameTimestampSec(id, P.storyboard); return v != null && !isNaN(v) ? v : null; };
  const carried = {}; let last = null;
  order.forEach(f => { const id = String(f.id), v = ID_IS_TIME.test(id) ? null : secOf(id); if (v != null) last = v; else if (!ID_IS_TIME.test(id) && last != null) carried[id] = last; });
  const once = n => { const k = n.toLowerCase(), c = (used.get(k) || 0) + 1; used.set(k, c); return c > 1 ? `${n}_${c}` : n; };
  return ids.map(id => {
    const nm = byId.get(String(id))?.frame_name;
    if (typeof nm === 'string' && nm.trim()) return once(safe(nm.trim()).replace(/^_+|_+$/g, '') || safe(id));   // the name the team gave it, as it is
    const sec = secOf(id) ?? carried[id];
    const t = ID_IS_TIME.test(id) ? id.match(ID_IS_TIME)[0].replace(':', '.') : sec != null && !isNaN(sec) ? `${Math.floor(sec / 60)}.${String(Math.floor(sec % 60)).padStart(2, '0')}` : '';
    return t ? `${t}_${stem}_${safe(id)}` : `${stem}_${safe(id)}`;
  });
}
window.frameFileNames = frameFileNames;   // index.html's Export all names the zip's files the same way
/* a part of the script / storyboard that has no graphic (Claude missed it): select its lines in the left panel (or press +
   and paste it), and Claude makes frames for just that part; they are added among the others at their time */
function bindPartSelect() {
  const box = q1('#nxLines'); if (!box) return;
  const chip = () => q1('.nx-selchip');
  box.onmouseup = () => setTimeout(() => {
    chip()?.remove();
    const sel = getSelection(), txt = String(sel || '').trim();
    if (txt.length < 12 || !sel.rangeCount || !box.contains(sel.getRangeAt(0).commonAncestorContainer) || S.partBusy) return;
    const r = sel.getRangeAt(0).getBoundingClientRect(), c = document.createElement('button');
    c.className = 'nx-selchip'; c.type = 'button'; c.innerHTML = `${I('sparkle') || I('plus')}<span>Make frames for this part</span>`;
    c.style.left = Math.max(8, Math.min(innerWidth - 240, r.left)) + 'px'; c.style.top = Math.min(innerHeight - 48, r.bottom + 8) + 'px';
    c.onmousedown = e => e.preventDefault();
    c.onclick = () => { c.remove(); partWin(txt); };
    document.body.appendChild(c);
  }, 0);
  box.onscroll = () => chip()?.remove();
  if (!bindPartSelect.on) { bindPartSelect.on = 1; document.addEventListener('selectionchange', () => { if (!String(getSelection() || '').trim()) setTimeout(() => { if (!String(getSelection() || '').trim()) chip()?.remove(); }, 150); }); }
}
function partWin(text) {
  if (!P) return; const pid = P.id;
  win({ title: 'Make frames for a part', sub: 'For lines that should have a graphic but have none. Claude makes frames for just this part and adds them at their time; the other frames stay as they are.',
    body: `<label class="nx-fl"><span>The part of the script or storyboard</span><textarea data-ptext rows="6" placeholder="Select lines in the script, or paste the part here">${E(text)}</textarea></label>
      <label class="nx-fl"><span>Note for Claude <i style="font-style:normal;color:var(--mute)">(optional)</i></span><textarea data-pnote rows="2" placeholder="e.g. a 3-step flow, one frame per step"></textarea></label>`,
    ok: 'Make frames', wide: true, focus: text ? '[data-pnote]' : '[data-ptext]',
    onOk: m => {
      const part = m.querySelector('[data-ptext]').value.trim(), note = m.querySelector('[data-pnote]').value.trim();
      if (part.length < 8) { toast('Pick or paste a bit more of the script', { err: true }); return false; }
      makePartFrames(pid, part, note);
    } });
}
async function makePartFrames(pid, part, note) {
  S.partBusy = pid; if (P?.id === pid && !editModeOpen) render();
  toast('Making frames for that part… they show up in their place when ready');
  try {
    const r = await api(`/api/projects/${pid}/frames-for-part`, { method: 'POST', body: JSON.stringify({ text: part, note }) });
    S.partBusy = null;
    if (P && P.id === pid && r.project) { P = r.project; P.look = normLook(P.look); (r.ids || []).forEach(id => { frameVer[id] = (frameVer[id] || 0) + 1; }); selectedFrameId = r.ids?.[0] || selectedFrameId; S.phSel = null; }
    if (P?.id === pid && !editModeOpen) render();
    toast(`Added ${r.ids.length} frame${r.ids.length === 1 ? '' : 's'} (${r.ids.join(', ')})`);
    loadList();
  } catch (e) { S.partBusy = null; if (P?.id === pid && !editModeOpen) render(); toast(e.message || String(e), { err: true }); }
}
function selIndex(its) {
  if (S.phSel != null) { const k = its.findIndex(x => x.ph && x.k === S.phSel); if (k >= 0) return k; }
  const k = its.findIndex(x => x.f && x.f.id === selectedFrameId);
  return k >= 0 ? k : 0;
}
function editTip() {
  const c = chOfP().id;
  return c === 'zo' ? 'Edit the components of each layer (compare, chart, positions…)' : c === 'zero1' ? 'Move or resize the character, props and text, or describe a change for the whole frame' : 'Change layers, apply prompts, or switch presenter / full-screen layout';
}
function exportSplit() {
  return `<div class="nx-split"><button class="nx-btn ghost nx-icb" data-expall data-hcard="export" aria-label="Export all">${I('download')}</button><button class="nx-btn ghost car" data-expmenu aria-label="Export options" data-tip="More ways to export">${I('down')}</button></div>`;
}
function framesView() {
  const m = main();
  const its = items(), si = selIndex(its), cur = its[si];
  if (cur?.f) { selectedFrameId = cur.f.id; S.phSel = null; } else if (cur?.ph) S.phSel = cur.k;
  const G = groups(its), times = G.tk ? tkTimes(G, its) : frameTimes(G.list);
  const nLines = G.list.reduce((n, g) => n + g.lines.length, 0);
  const head = G.kind === 'transcript' ? 'VO transcript' : G.kind === 'script' ? 'Voiceover script' : 'Storyboard';
  const ver = id => frameVer[id] || 0;
  const ids = new Set(studioFrames().map(f => String(f.id)));
  const fsel = S.fsel = new Set([...(S.fsel || [])].filter(id => ids.has(id)));   // frames picked with ⌘ / ⇧ click (sent or exported together)
  const fselBar = () => fsel.size ? `<div class="nx-fselbar"><b>${fsel.size} frame${fsel.size === 1 ? '' : 's'} picked</b><span class="nx-sp"></span>${EMBED ? `<button class="nx-btn primary sm" data-fsend>${toAnimate() ? `Send ${fsel.size} to Animate` : `Make layers of ${fsel.size}`}</button>` : ''}<button class="nx-btn ghost sm nx-fdel" data-fdel data-tip="Delete the picked frames">${I('trash')}Delete</button><button class="nx-ib" data-fselx aria-label="Clear" data-tip="Clear the picked frames">${I('x')}</button></div>` : '';
  const thumb = (x, w = 320) => x.f ? `<img loading="lazy" alt="" src="${thumbUrl(P.id, x.f.id, ver(x.f.id) + '_' + Math.round(P.updated_at || 0), w)}" onerror="this.style.visibility='hidden'">` : '';
  const grp = (g, i) => { if (g.x.todo) return tkTodoHTML(g); if (G.tk) i = its.indexOf(g.x); const x = g.x, on = i === si; return `<div class="nx-grp${on ? ' on' : ''}${x.ph ? ' todo' : ''}${x.f?.tk_from ? ' nx-tkf' : ''}" data-pick="${i}"><div class="nx-gh"><span class="nx-gth${x.ph ? ' nx-shim' : ''}">${thumb(x, 160)}</span><b>${E(frameName(x.f, x.i + 1))}</b>${x.ph ? '<span class="nx-gt dash">To generate</span>' : `<span class="nx-gt">${E(frameType(x.f))}</span>`}</div>${g.lines.map(l => `<p class="nx-ln"><time>${l.t != null ? mmss(l.t) : ''}</time><span>${E(l.text)}</span></p>`).join('')}</div>`; };
  const pdfRow = pdfOn() ? `<div class="nx-src"><span class="nx-pdfic">${PDFIC}</span><div class="tx"><b>${E((P.storyboard_pdf_name || P.look?.storyboard_pdf_name || 'Storyboard').replace(/\.pdf$/i, ''))}</b><small>Storyboard PDF</small></div><button class="nx-ib" data-repdf data-tip="Replace the storyboard PDF" class="tip-l">${I('pencil')}</button></div>` : '';
  const leftOn = G.kind !== 'storyboard' || nLines || pdfOn();
  const cap = cur ? (() => { const tm = times[si] || {}; const range = tm.s != null ? `${mmss(tm.s)}${tm.e != null ? '–' + mmss(tm.e) : ''}` : ''; const note = cur.f ? sbForFrame(cur.f.id, P.storyboard) : ''; return `<b class="nx-fname"${cur.f ? ` data-frename="${E(cur.f.id)}" data-tip="Double-click to rename"` : ''}>${E(frameName(cur.f, cur.i + 1))}</b>${cur.f ? `<button class="nx-ib sm nx-fren" data-frename="${E(cur.f.id)}" aria-label="Rename frame" data-tip="Rename this frame">${I('pencil')}</button>` : ''}<span>${[range, cur.f ? frameType(cur.f) : 'To generate'].filter(Boolean).join(' · ')}</span>${note && !/^No storyboard line/.test(note) ? `<span class="nx-note" data-tip="${E(note.slice(0, 420))}">${I('info')}</span>` : ''}<span class="of">${si + 1} of ${its.length}</span>`; })() : '';
  const bigInner = !cur ? '' : cur.ph ? (genFor(P.id) ? `<div class="nx-ph0 nx-loading"><span class="nx-spin" aria-hidden="true"></span><b id="nxGenHead">${S.gen.kind === 'script' && !S.gen.written ? 'Writing the storyboard…' : `Making frame ${cur.i + 1}…`}</b><span id="nxGenMsg">${E(S.gen.msg || '')}</span><small>This can take a few minutes. You can keep working; frames appear here as they are ready.</small><button class="nx-btn ghost" data-stopgen style="margin-top:6px">${I('x')}Stop generating</button></div>` : `<div class="nx-ph0"><b>This frame isn't generated yet</b>Click <i>Generate next 10 frames</i> below to see it here.</div>`) : `<iframe id="nxBigFr" title="Frame ${cur.i + 1}" src="/preview/${P.id}/${encodeURIComponent(cur.f.id)}?v=${ver(cur.f.id)}"></iframe>`;
  const stage = S.strip === 'grid'
    ? `<div class="nx-allg">${its.map((x, i) => `<div class="nx-gcard${i === si ? ' on' : ''}${x.f && fsel.has(String(x.f.id)) ? ' sel' : ''}" data-pick="${i}" role="button" tabindex="0"${x.f ? ` data-fid="${E(x.f.id)}"` : ''}${x.f?.imported ? ` draggable="true" data-fmove="${E(x.f.id)}" data-tip="Drag to move it among the frames"` : ''}><span class="im${x.ph ? ' nx-shim' : ''}">${thumb(x)}${x.f?.imported ? `<span class="nx-impb">${I('imported')}Imported</span>` : ''}${x.f ? `<span class="nx-gck" aria-hidden="true">${I('check')}</span><button class="nx-gopen" data-gopen="${i}" data-tip="Edit layers of this frame (or double-click it)">${I('pencil')}Edit</button>` : ''}</span><span><b>${E(frameName(x.f, x.i + 1))}</b> · ${x.f ? E(frameType(x.f)) : 'To generate'}</span></div>`).join('')}</div>${fselBar()}`
    : `<div class="nx-bigw" id="nxBigW"><div class="nx-col"><div class="nx-tools" id="nxTools"><button class="nx-ib" id="nxUndo" data-undo data-tip="Undo">${I('undo')}</button><button class="nx-ib" id="nxRedo" data-redo data-tip="Redo">${I('redo')}</button><span class="sep"></span><button class="nx-btn dark" data-edit ${cur?.f ? '' : 'disabled'} data-tip="${E(editTip())}">${I('pencil')}Edit layers</button><button class="nx-ib" data-fdel1 ${cur?.f ? '' : 'disabled'} aria-label="Delete" data-tip="${fsel.size > 1 ? `Delete the ${fsel.size} picked frames` : 'Delete this frame'}">${I('trash')}</button><span class="sep"></span><button class="nx-ib" data-zoom="-1" data-tip="Zoom out">${I('minus')}</button><button class="fit" data-zoom="0" data-tip="Fit the frame">Fit</button><button class="nx-ib" data-zoom="1" data-tip="Zoom in">${I('plus')}</button></div>
       ${S.banner ? `<div class="nx-banner ${S.banner.cls}">${E(S.banner.text)}</div>` : ''}
       <div class="nx-big" id="nxBig">${bigInner}</div><div class="nx-cap" id="nxCap">${cap}</div></div></div>
       <button class="nx-nav l" data-step="-1" ${si > 0 ? '' : 'disabled'} aria-label="Previous frame" data-tip="Previous frame">${I('back')}</button><button class="nx-nav r" data-step="1" ${si < its.length - 1 ? '' : 'disabled'} aria-label="Next frame" data-tip="Next frame">${I('chev')}</button>`;
  m.innerHTML = `<div class="nx-top">${topLeftHTML()}<span class="nx-sp"></span><div class="nx-topr" style="display:flex;gap:8px;align-items:center">${laImportBtn()}${exportSplit()}${EMBED ? `<div class="nx-split"><button class="nx-btn primary" id="laSendBtn" data-layers ${studioFrames().length ? '' : 'disabled'} data-tip="${fsel.size ? 'The picked frames go to Animate as layered PSDs' : toAnimate() ? 'Every frame goes to Animate as a layered PSD (⌘ / ⇧ click frames to send only some)' : 'LA Studio turns every frame into a layered PSD'}" class="tip-l">${fsel.size ? (toAnimate() ? `Send ${fsel.size} to Animate` : `Make layers of ${fsel.size}`) : SEND()}</button><button class="nx-btn primary car" data-layersmenu ${studioFrames().length ? '' : 'disabled'} aria-label="${SEND()}: only some frames" data-tip="Only some frames" class="tip-l">${I('down')}</button></div>` : ''}<button class="nx-ib" data-vmore aria-label="More" data-tip="More" class="tip-l">${I('more')}</button></div></div>
  <div class="nx-row" style="--lw:${S.lw}px">
    ${leftOn ? `<div class="nx-pan nx-left"><div class="nx-ph"><b>${head}</b><small>${nLines} lines · ${its.length} frames</small>${S.partBusy === P.id ? `<span class="nx-partbusy"><span class="nx-spin" aria-hidden="true"></span>Making frames…</span>` : `<button class="nx-ib" data-partgen data-tip="Make frames for a part of the script that has none (or select lines below)">${I('plus')}</button>`}<button class="nx-ib" data-escript data-tip="Edit script">${I('pencil')}</button></div>${pdfRow}<div class="nx-lines" id="nxLines">${G.list.map(grp).join('')}</div><span class="nx-resz" data-resz></span></div>` : ''}
    <div class="nx-pan nx-mid"><div class="nx-stage"><div class="nx-vsw"><div class="nx-view"><button class="${S.strip === 'strip' ? 'on' : ''}" data-strip="strip" data-tip="One frame">${I('strip')}</button><button class="${S.strip === 'grid' ? 'on' : ''}" data-strip="grid" data-tip="All frames" class="tip-l">${I('grid')}</button></div></div>${stage}</div>
    ${S.strip === 'grid' ? '' : `<div class="nx-film" id="nxFilm">${its.map((x, i) => `<button class="nx-fth${i === si ? ' on' : ''}${x.ph ? ' nx-shim' : ''}${x.f && fsel.has(String(x.f.id)) ? ' sel' : ''}" data-pick="${i}"${x.f ? ` data-fid="${E(x.f.id)}"` : ''}${x.f?.imported ? ` draggable="true" data-fmove="${E(x.f.id)}"` : ''} aria-label="Frame ${x.i + 1}${x.f?.imported ? ' (imported)' : ''}">${thumb(x, 280)}<i>${x.i + 1}</i>${x.f?.imported ? `<span class="nx-impb" data-tip="Imported: ${E(x.f.imported.name || '')}">${I('imported')}</span>` : ''}</button>`).join('')}</div>`}</div>
  </div>
  <div class="nx-dock" id="nxDock"></div>
  <input type="file" id="nxPdfIn" accept="application/pdf,.pdf" hidden>`;
  bindTop(m);
  updateDock();
  nxUndoBar();
  fitBig();
  bindPartSelect();
  q1('.nx-grp.on')?.scrollIntoView({ block: 'nearest' });
  q1('.nx-fth.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  m.onclick = e => {
    const t = e.target;
    if (t.closest('[data-stopgen]')) return stopGen();
    const tp = t.closest('[data-tkpick]'); if (tp) { const [a, b] = (tp.dataset.tkpick || '').split('-').map(Number); return tkPicker(isNaN(a) ? null : { a, b }); }
    const tsk = t.closest('[data-tkskip]'); if (tsk) { const [a, b] = tsk.dataset.tkskip.split('-').map(Number); return tkSetSkip(a, b, true); }
    const tus = t.closest('[data-tkunskip]'); if (tus) { const [a, b] = tus.dataset.tkunskip.split('-').map(Number); return tkSetSkip(a, b, false); }
    const tex = t.closest('[data-tkexp]'); if (tex) { const a = +tex.dataset.tkexp; if (tkOpen.has(a)) tkOpen.delete(a); else tkOpen.add(a); return render(); }
    const go = t.closest('[data-gopen]'); if (go) { const x = its[+go.dataset.gopen]; return x?.f && openEditMode(x.f.id); }
    if (t.closest('[data-fselx]')) { S.fsel = new Set(); return render(); }
    if (t.closest('[data-fdel]')) return delFrames([...fsel]);
    if (t.closest('[data-fdel1]')) return delFrames(fsel.size > 1 ? [...fsel] : cur?.f ? [String(cur.f.id)] : []);
    if (t.closest('[data-fsend]')) return makeLayers(studioFrames().map(f => String(f.id)).filter(id => fsel.has(id)));
    if (t.closest('[data-partgen]')) return partWin('');
    if (t.closest('#nxLines') && String(getSelection() || '').trim().length >= 12) return;   // selecting lines (to make frames for them), not picking a frame
    const pk = t.closest('[data-pick]');
    if (pk && (e.metaKey || e.ctrlKey || e.shiftKey)) {      // ⌘-click adds / removes a frame, ⇧-click picks the run from the last one
      const i = +pk.dataset.pick, x = its[i]; if (!x?.f) return;
      const id = String(x.f.id);
      if (e.shiftKey) { const from = S.fAnchor ?? si, a = Math.min(from, i), b = Math.max(from, i); its.slice(a, b + 1).forEach(y => y.f && fsel.add(String(y.f.id))); return render(); }
      if (!fsel.size && cur?.f && String(cur.f.id) !== id) fsel.add(String(cur.f.id));     // the frame you were on counts as the first pick
      fsel.has(id) ? fsel.delete(id) : fsel.add(id);
      S.fAnchor = i; return render();
    }
    if (pk) { const i = +pk.dataset.pick, now = Date.now();
      if (S.lastPick && S.lastPick.i === i && now - S.lastPick.t < 450 && pk.matches('.nx-gcard, .nx-fth')) { S.lastPick = null; const x = its[i]; return x?.f && openEditMode(x.f.id); }   // double-click a frame: it opens for editing (the grid redraws between the clicks)
      S.lastPick = { i, t: now }; S.fAnchor = i; if (fsel.size) S.fsel = new Set(); if (i === si && !fsel.size) return; return pick(i); }
    const st = t.closest('[data-step]'); if (st) return pick(si + +st.dataset.step);
    const sw = t.closest('[data-strip]'); if (sw) { S.strip = sw.dataset.strip; ls.set('nx.strip', S.strip); return render(); }
    const z = t.closest('[data-zoom]'); if (z) { const d = +z.dataset.zoom; S.zoom = d ? Math.max(0.4, Math.min(4, S.zoom * (d > 0 ? 1.2 : 1 / 1.2))) : 1; return fitBig(); }
    if (t.closest('[data-edit]')) return cur?.f && openEditMode(cur.f.id);
    if (t.closest('[data-undo]')) return undoFrameEdit();
    if (t.closest('[data-redo]')) return redoFrameEdit();
    if (t.closest('[data-escript]')) return editScriptWin();
    if (t.closest('[data-repdf]')) return q1('#nxPdfIn').click();
    if (t.closest('[data-expall]')) return exp();
    if (t.closest('[data-expmenu]')) return menu(t.closest('[data-expmenu]'), [{ label: 'Export this frame', icon: 'frame', disabled: !cur?.f, run: () => expFrame() }, { label: 'Export all frames', icon: 'frames', run: () => exp() }, { label: 'Export storyboard CSV', icon: 'download', run: () => downloadStoryboardCsv() }, ...(isZoProduct(P.theme) ? [{ label: 'Export all as layered files (Bulletin)', icon: 'frames', run: () => exp({ bulletin: true }) }] : [])]);
    if (t.closest('[data-layers]')) return fsel.size ? makeLayers(studioFrames().map(f => String(f.id)).filter(id => fsel.has(id))) : makeLayers();
    if (t.closest('[data-layersmenu]')) { const n = studioFrames().length; return menu(t.closest('[data-layersmenu]'), [{ label: cur?.f ? `This frame (Frame ${cur.i + 1})` : 'This frame', icon: 'frame', disabled: !cur?.f, run: () => makeLayers([String(cur.f.id)]) }, { label: 'Choose frames…', icon: 'check', run: chooseLayerFrames }, '-', { label: `All ${n} frames`, icon: 'frames', run: () => makeLayers() }, ...(toAnimate() ? ['-', { label: cur?.f ? `Open Frame ${cur.i + 1} in Photoshop` : 'Open this frame in Photoshop', icon: 'layers', disabled: !cur?.f, run: () => makeLayers([String(cur.f.id)], { photoshop: true }) }, { label: `Open all ${n} frames in Photoshop`, icon: 'layers', run: () => makeLayers(studioFrames().map(f => String(f.id)), { photoshop: true }) }] : [])]); }
    if (t.closest('[data-vmore]')) return videoMenu(t.closest('[data-vmore]'));
  };
  bindFrameMove(m);
  const mid = q1('.nx-mid');
  if (mid) { mid.addEventListener('dragover', e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); mid.classList.add('nx-dropf'); } });
    mid.addEventListener('dragleave', e => { if (!mid.contains(e.relatedTarget)) mid.classList.remove('nx-dropf'); });
    mid.addEventListener('drop', e => { mid.classList.remove('nx-dropf'); const fs = [...(e.dataTransfer?.files || [])]; if (!fs.length) return; e.preventDefault(); e.stopPropagation();
      const g = fs.filter(f => /\.(png|jpe?g|webp|psd|html?|svg|zip)$/i.test(f.name)); if (g.length) laImport(g); fs.filter(f => !g.includes(f)).forEach(addFile); }); }
  q1('#nxPdfIn').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (f) { if (!/pdf$/i.test(f.type) && !/\.pdf$/i.test(f.name)) return toast("That file couldn't be used (PDF only)", { err: true }); await addFile(f); } };
  const rz = q1('[data-resz]');
  if (rz) rz.onpointerdown = e => {
    e.preventDefault(); const row = q1('.nx-row'), x0 = e.clientX, w0 = S.lw;
    const mv = ev => { S.lw = Math.max(260, Math.min(560, w0 + ev.clientX - x0)); row.style.setProperty('--lw', S.lw + 'px'); fitBig(); };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); ls.set('nx.lw', S.lw); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  };
  if (P.has_episode_transcript && !episodeTranscript?.segments && !S.trBusy) { S.trBusy = true; api(`/api/projects/${P.id}/episode-transcript`).then(tr => { episodeTranscript = tr; S.trBusy = false; if (P && !editModeOpen && studioFrames().length) render(); }).catch(() => { S.trBusy = false; }); }
  function pick(i) {
    const x = its[Math.max(0, Math.min(its.length - 1, i))]; if (!x) return;
    if (x.f) { selectedFrameId = x.f.id; S.phSel = null; } else S.phSel = x.k;
    S.banner = null; render();
  }
}
/* pinch on the trackpad (or ⌘ / Ctrl + scroll) zooms the frame where the pointer is, in the frames view and in Edit layers,
   as in LA Studio's Layers; zoomed in, a two-finger scroll moves the frame around. Works over the frame itself too. */
const ZMIN = 0.4, ZMAX = 4;
function wheelZoomEdit(e, fx, fy) {          // fx, fy: the point under the pointer in frame pixels
  const vp = q1('#canvasEditViewport'); if (!vp) return;
  if (e.ctrlKey || e.metaKey) {
    e.preventDefault();
    const z0 = window.nxZoom || 1, z1 = Math.max(ZMIN, Math.min(ZMAX, z0 * Math.exp(-e.deltaY * 0.01))); if (z1 === z0) return;
    const r = vp.getBoundingClientRect(), px = stageView.ox + fx * stageView.s, py = stageView.oy + fy * stageView.s;
    window.nxZoom = z1; fitCanvasEdit();          // then put the same point back under the pointer
    const pan = window.nxPan || (window.nxPan = { x: 0, y: 0 }); pan.x += px - (stageView.ox + fx * stageView.s); pan.y += py - (stageView.oy + fy * stageView.s); void r;
    fitCanvasEdit();
  } else if ((window.nxZoom || 1) > 1) {
    e.preventDefault(); const pan = window.nxPan || (window.nxPan = { x: 0, y: 0 }); pan.x -= e.deltaX; pan.y -= e.deltaY; fitCanvasEdit();
  }
}
function bindEditWheel() {
  const vp = q1('#canvasEditViewport');
  if (vp && !vp._nxWheel) { vp._nxWheel = true;
    vp.addEventListener('wheel', e => { const r = vp.getBoundingClientRect(); wheelZoomEdit(e, (e.clientX - r.left - stageView.ox) / stageView.s, (e.clientY - r.top - stageView.oy) / stageView.s); }, { passive: false }); }
  const d = frameDoc();
  if (d && !d._nxWheel) { d._nxWheel = true; d.addEventListener('wheel', e => wheelZoomEdit(e, e.clientX, e.clientY), { passive: false }); }
}
function bindBigWheel() {
  const wrap = q1('#nxBigW'); if (!wrap) return;
  const zoomAt = (e, cx, cy) => {
    if (!(e.ctrlKey || e.metaKey)) return; e.preventDefault();
    const big = q1('#nxBig'); if (!big) return; const r = big.getBoundingClientRect(), fx = (cx - r.left) / r.width, fy = (cy - r.top) / r.height;
    const z = Math.max(ZMIN, Math.min(ZMAX, S.zoom * Math.exp(-Math.max(-50, Math.min(50, e.deltaY)) * 0.01)));   /* a wheel notch: ×1.65; a pinch: small steps */ if (z === S.zoom) return; S.zoom = z; fitBig();
    const r2 = big.getBoundingClientRect(); wrap.scrollLeft += r2.left + fx * r2.width - cx; wrap.scrollTop += r2.top + fy * r2.height - cy;
  };
  if (!wrap._nxWheel) { wrap._nxWheel = true; wrap.addEventListener('wheel', e => zoomAt(e, e.clientX, e.clientY), { passive: false }); }
  const f = q1('#nxBigFr'); let d = null; try { d = f && f.contentDocument; } catch (_) {}
  if (d && !d._nxWheel && d.readyState !== 'uninitialized') { d._nxWheel = true;
    d.addEventListener('wheel', e => { const r = f.getBoundingClientRect(), s = r.width / (parseFloat(f.style.width) || r.width); zoomAt(e, r.left + e.clientX * s, r.top + e.clientY * s);
      if (!(e.ctrlKey || e.metaKey) && S.zoom > 1) { e.preventDefault(); wrap.scrollLeft += e.deltaX; wrap.scrollTop += e.deltaY; } }, { passive: false }); }
  if (f && !f._nxWheelLoad) { f._nxWheelLoad = true; f.addEventListener('load', () => setTimeout(bindBigWheel, 0)); }
}
function fitBig() {
  const wrap = q1('#nxBigW'), big = q1('#nxBig'); if (!wrap || !big) return;
  const { w, h } = themeCanvas(P.theme);
  const extra = ['#nxTools', '.nx-banner', '#nxCap'].reduce((n, s) => { const el = wrap.querySelector(s); return n + (el ? el.offsetHeight + 12 : 0); }, 0);
  const W = wrap.clientWidth, H = wrap.clientHeight - extra;
  if (!W || H <= 0) return;
  const s = Math.min(W / w, H / h) * S.zoom;
  big.style.width = Math.round(w * s) + 'px'; big.style.height = Math.round(h * s) + 'px';
  const f = q1('#nxBigFr'); if (f) { f.style.width = w + 'px'; f.style.height = h + 'px'; f.style.transform = `scale(${s})`; }
  const cap = q1('#nxCap'); if (cap) cap.style.width = Math.min(W, Math.round(w * s)) + 'px';
  wrap.style.overflow = S.zoom > 1 ? 'auto' : 'hidden';
  bindBigWheel();
}
addEventListener('resize', () => { if (typeof P !== 'undefined' && P && !editModeOpen) fitBig(); });   // (a resize while the page is still loading: P is not there yet)
function updateDock() {
  const d = q1('#nxDock'); if (!d || !P) return;
  const n = studioFrames().length, pdf = pdfOn(), z1 = isZ1Hindi(), todo = specTodoCount(), gens = specGenCount();
  const g = genFor(P.id) ? S.gen : null;
  let tx, btns = '';
  if (g) {
    if (g.kind === 'pictures') tx = g.msg;
    else if (g.kind === 'script') tx = g.written ? `Generating frames… ${g.written} written` : (g.msg || 'Generating frames…');
    else if (g.kind === 'rest') tx = 'Generating frames for the lines without a toolkit frame…';
    else tx = `Generating frames ${g.n0 + 1}–${g.n0 + g.count}…`;
    tx += '<span class="nx-dots"><i></i><i></i><i></i></span>';
    if (g.kind !== 'pictures' && g.msg && g.kind === 'pdf') tx += ` <span class="nx-dim">· ${E(g.msg)}</span>`;
    if (g.kind !== 'pictures') btns += `<button class="nx-btn ghost" data-stopgen data-tip="Stop: nothing from this run is kept">${I('x')}Stop</button>`;
  } else if (S.bg) tx = E(S.bg) + '<span class="nx-dots"><i></i><i></i><i></i></span>';
  else if (tkKit() && tkFrames().length) { const k = tkFrames().length; tx = `${n} frame${n === 1 ? '' : 's'} · ${k === n ? 'all' : k} from the toolkit`; }
  else if (pdf) tx = P.spec?.pdf_done ? `All ${n} frames made` : `${n} frame${n === 1 ? '' : 's'} generated`;
  else tx = `${n} frame${n === 1 ? '' : 's'} · made from your script`;
  if (!g) {
    if (todo) btns += `<button class="nx-btn plain" data-fill>${z1 ? `Generate ${todo} picture${todo > 1 ? 's' : ''}` : `Make ${todo} missing picture${todo > 1 ? 's' : ''}`}</button>`;
    else if (gens) btns += `<button class="nx-btn plain" data-redo-pics>${z1 ? `Redo ${gens} generated frame${gens > 1 ? 's' : ''}` : `Redo ${gens} generated picture${gens > 1 ? 's' : ''}`}</button>`;
    if (tkKit()) btns += `<button class="nx-btn ghost" data-tkpick>${I('frames')}Pick from toolkit</button>`;
    if (pdf && pdfOn() && !P.spec?.pdf_done) { const tkn = tkKit() && tkFrames().length; btns += `<button class="nx-btn ghost" data-genall${tkn ? ' data-tip="Claude makes frames for every part of the storyboard without a toolkit frame"' : ''}>${tkn ? 'Generate all the rest' : 'Generate all'}</button><button class="nx-btn primary" data-gennext>Generate next 10 frames</button>`; }
    else if (!pdf && tkKit() && tkFrames().length) { const fr = tkFreeLines(); const again = studioFrames().length > tkFrames().length; btns += `<button class="nx-btn ${again ? 'ghost' : 'primary'}" data-tkrest ${fr ? '' : 'disabled'} data-tip="Claude writes frames only for the lines without a toolkit frame">${again ? 'Regenerate the rest' : `Generate the rest${fr ? ` (${fr} line${fr === 1 ? '' : 's'})` : ''}`}</button>`; }
    else if (!pdf) btns += `<button class="nx-btn ghost" data-regenall>Regenerate all</button>`;
  }
  d.innerHTML = `<span class="tx">${tx}</span>${btns}`;
  d.onclick = e => {
    const t = e.target;
    if (t.closest('[data-stopgen]')) return stopGen();
    if (t.closest('[data-tkpick]')) return tkPicker();
    if (t.closest('[data-tkrest]')) return genRest();
    if (t.closest('[data-gennext]')) return genPdf(false);
    if (t.closest('[data-genall]')) return genPdf(true);
    if (t.closest('[data-fill]')) return fillPictures(false);
    if (t.closest('[data-redo-pics]')) return fillPictures(true);
    if (t.closest('[data-regenall]')) win({ title: 'Regenerate all frames?', text: 'Every frame is made again from the script. Changes made to the frames are replaced.', ok: 'Regenerate all', onOk: () => { genScript(true); } });
  };
}
function nxUndoBar() {
  const u = q1('#nxUndo'), r = q1('#nxRedo'), fid = selectedFrameId;
  if (u) u.disabled = !(frameHist[fid] || []).length || frameHistBusy;
  if (r) r.disabled = !(frameRedo[fid] || []).length || frameHistBusy;
  const eu = q1('#nxEUndo'), er = q1('#nxERedo');
  if (eu) eu.disabled = !(frameHist[fid] || []).length || frameHistBusy;
  if (er) er.disabled = !(frameRedo[fid] || []).length || frameHistBusy;
  const nu = (frameHist[fid] || []).length, nr = (frameRedo[fid] || []).length;
  [u, eu].forEach(b => { if (b) { b.dataset.tip = nu ? `Undo the last change (${nu} of 5 left) · ⌘Z` : 'Undo: nothing to undo on this frame yet'; b.querySelector('.nx-uc')?.remove(); if (nu) b.insertAdjacentHTML('beforeend', `<span class="nx-uc">${nu}</span>`); } });
  [r, er].forEach(b => { if (b) b.dataset.tip = nr ? `Redo (${nr}) · ⇧⌘Z` : 'Redo'; });
  const rs = q1('#nxEReset'); if (rs) rs.disabled = !(frameBase[fid] !== undefined && frameBase[fid] !== frameSaved[fid]) || frameHistBusy;
  const ra = q1('[data-resetall]'); if (ra) ra.disabled = frameHistBusy || !changedFrames().length;
}
window.nxUndoBar = nxUndoBar;
async function putFrames(map, note) {
  frameHistBusy = true; renderUndoBar();
  try {
    const sp = { ...P.spec, frames: P.spec.frames.map(f => map[f.id] !== undefined ? map[f.id] : f) };
    P = await api('/api/projects/' + P.id, { method: 'PUT', body: JSON.stringify({ spec: sp, note }) }); P.look = normLook(P.look);
    Object.keys(map).forEach(id => { const now = P.spec.frames.find(f => String(f.id) === String(id)); if (now) frameSaved[now.id] = JSON.stringify(now); bumpFrame(now ? now.id : id); });
    if (editModeOpen) { refreshEditCanvas(); renderCanvasLayerList(); buildEditFrameStrip(); renderFrameModeSwitch?.(); } else render();
  } finally { frameHistBusy = false; renderUndoBar(); }
}
const changedFrames = () => (P?.spec?.frames || []).map(f => f.id).filter(id => frameBase[id] !== undefined && frameBase[id] !== frameSaved[id]);
async function resetFrame() {
  const fid = selectedFrameId; if (!fid || frameBase[fid] === undefined || frameBase[fid] === frameSaved[fid] || frameHistBusy) return;
  const cur = frameSaved[fid];
  try { await putFrames({ [fid]: JSON.parse(frameBase[fid]) }, 'reset ' + fid); } catch (e) { return toast(e.message || String(e), { err: true }); }
  const h = frameHist[fid] = frameHist[fid] || []; h.push(cur); if (h.length > FRAME_UNDO_MAX) h.shift(); delete frameRedo[fid]; renderUndoBar();
  toast('Frame reverted to its original state', { undo: () => undoFrameEdit() });
}
async function resetAll() {
  if (frameHistBusy) return;
  const ids = changedFrames();
  if (!ids.length) return toast('Every frame is already in its original state');
  const prev = Object.fromEntries(ids.map(id => [id, frameSaved[id]]));
  try { await putFrames(Object.fromEntries(ids.map(id => [id, JSON.parse(frameBase[id])])), 'reset all frames'); } catch (e) { return toast(e.message || String(e), { err: true }); }
  ids.forEach(id => { const h = frameHist[id] = frameHist[id] || []; h.push(prev[id]); if (h.length > FRAME_UNDO_MAX) h.shift(); delete frameRedo[id]; });
  renderUndoBar();
  toast(`${ids.length} frame${ids.length === 1 ? '' : 's'} reverted to the original state`, { undo: async () => { await putFrames(Object.fromEntries(ids.map(id => [id, JSON.parse(prev[id])])), 'undo reset all'); ids.forEach(id => frameHist[id]?.pop()); renderUndoBar(); } });
}
function editScriptWin() {
  win({
    title: 'Edit script', ok: 'Save', wide: true, text: 'Changes apply when you regenerate storyboard + frames.',
    body: `<textarea class="nx-field" id="nxEsc" style="min-height:180px;height:36vh;max-height:300px">${E(P.script || '')}</textarea>`,
    onOk: async m => { saveScriptSoon(m.querySelector('#nxEsc').value); await flushScript(); toast('Script is saved'); render(); },
  });
}
function chooseLayerFrames() {
  const fs = studioFrames(), pick = new Set(selectedFrameId ? [String(selectedFrameId)] : []);
  const ver = id => frameVer[id] || 0;
  const w = win({
    title: toAnimate() ? 'Send some frames to Animate' : 'Make layers for some frames', ok: SEND(), wide: true, text: toAnimate() ? 'Pick the frames to animate. Each goes to Animate as a layered PSD.' : 'Pick the frames LA Studio should turn into layered PSDs.',
    body: `<div class="nx-lpick-h"><button class="nx-tbtn" data-lall>Select all</button><span class="nx-dim" data-lcount></span></div><div class="nx-lpick">${fs.map((f, i) => `<button type="button" class="nx-lpk${pick.has(String(f.id)) ? ' on' : ''}" data-lid="${E(f.id)}"><span class="im"><img loading="lazy" alt="" src="${thumbUrl(P.id, f.id, ver(f.id) + '_' + Math.round(P.updated_at || 0), 280)}"><i class="nx-ck">${I('check')}</i></span><span>${E(frameName(f, i + 1))}</span></button>`).join('')}</div>`,
    onOk: async () => { if (!pick.size) { toast('Pick at least one frame', { err: true }); return false; } const order = fs.map(f => String(f.id)).filter(id => pick.has(id)); setTimeout(() => makeLayers(order), 0); },
  });
  const sync = () => {
    w.el.querySelectorAll('[data-lid]').forEach(b => b.classList.toggle('on', pick.has(b.dataset.lid)));
    w.el.querySelector('[data-lcount]').textContent = `${pick.size} of ${fs.length} picked`;
    w.el.querySelector('[data-lall]').textContent = pick.size === fs.length ? 'Deselect all' : 'Select all';
    const ok = w.el.querySelector('[data-ok]'); ok.textContent = pick.size === fs.length ? 'Send all frames' : `Send ${pick.size} frame${pick.size === 1 ? '' : 's'}`; ok.disabled = !pick.size;
  };
  w.el.querySelector('.nx-wb').onclick = e => {
    const b = e.target.closest('[data-lid]'); if (b) { pick.has(b.dataset.lid) ? pick.delete(b.dataset.lid) : pick.add(b.dataset.lid); return sync(); }
    if (e.target.closest('[data-lall]')) { if (pick.size === fs.length) pick.clear(); else fs.forEach(f => pick.add(String(f.id))); sync(); }
  };
  sync();
}
/* what was last sent to LA Studio, frame by frame: sending again sends only frames changed since (picking frames sends those anyway) */
const sentKey = () => `nx.sent.${P.id}`;
const frameSig = f => { const t = JSON.stringify(f); let h = 0; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return h.toString(36) + '.' + t.length; };
async function makeLayers(only, opt = {}) {
  const fr = studioFrames(); if (!fr.length) return;
  const btn = (editModeOpen && q1('#laSendEd')) || q1('#laSendBtn');
  const label = t => { if (btn) btn.textContent = t; };
  const picked = Array.isArray(only) && only.length;
  let ids = (picked ? only : P.spec.frames.map(f => String(f.id)));
  const sent = ls.get(sentKey(), {}), sigOf = id => { const f = P.spec.frames.find(x => String(x.id) === id); return f ? frameSig(f) : ''; };
  if (!picked) {
    const changed = ids.filter(id => sent[id] !== sigOf(id));
    if (!changed.length) { toast(toAnimate() ? 'Every frame is already in Animate: nothing changed since the last send' : 'Every frame was already sent: nothing changed since'); if (inProject()) laPost('stage', { stage: toAnimate() ? 'animate' : 'psd' }).catch(() => {}); return; }
    ids = changed;
  }
  if (btn) btn.disabled = true;
  const stem = laSlug(P.name), names = frameFileNames(ids, stem);
  try {
    if (P.theme === 'zero1-hindi-graphics') {   // characters in the scene plates get their own layer + a clean background
      label('Separating characters…');
      try {
        const r = await api(`/api/projects/${P.id}/z1-split`, { method: 'POST', body: JSON.stringify({ ids }) });
        const why = [...Object.values(r.failed || {}), ...Object.values(r.kept || {})], bad = why.length;
        if (bad) toast(`${bad} picture${bad === 1 ? '' : 's'} could not be split (${String(why[0]).slice(0, 90)}); their characters stay part of the background layer.`);
      } catch (e) { toast('Characters could not be separated this time; they stay part of the background layer.'); }
    }
    /* each frame goes to LA Studio as soon as it is ready (one batch): Animate opens on the first and shows the others coming */
    label('Finding the project…');
    const la = await laEnsureProject(P);
    const batch = { id: `${P.id}-${Date.now().toString(36)}`, n: ids.length }, base = { project: { id: P.id, name: P.name, theme: P.theme }, la, batch, ...(opt.photoshop ? { photoshop: true } : {}) };
    let done = 0, next = 0, sentN = 0, firstErr = null, chain = Promise.resolve();
    const send = (files, end, csv) => (chain = chain.then(() => laPost('frames', { ...base, files, ...(csv ? { csv } : {}), ...(end ? { end: true } : {}) })));
    if (!opt.photoshop) await laPost('frames', { ...base, files: [], start: true }).catch(() => {});   // LA Studio opens Animate now and shows the frames coming (an older one ignores it)
    label(`Preparing 0/${ids.length}…`);
    const one = async () => {                    // four frames at a time
      while (next < ids.length) {
        const i = next++;
        try {
          const r = await fetch(`/api/projects/${P.id}/frames/${encodeURIComponent(ids[i])}/export.html`, { cache: 'no-store' });
          if (r.status !== 404 && r.status !== 400) { if (!r.ok) throw new Error(`Frame ${i + 1}: ${await r.text()}`);
            const f = new File([await r.text()], `${names[i]}.html`, { type: 'text/html' }); sentN++; send([f], false).catch(e => { firstErr = firstErr || e; }); }
        } catch (e) { firstErr = firstErr || e; }
        label(`${toAnimate() ? 'Sending' : 'Preparing'} ${++done}/${ids.length}…`);
      }
    };
    await Promise.all([one(), one(), one(), one()]);
    let csv = null; try { csv = await storyboardCsvFile(stem); } catch (_) {}
    await send([], true, csv).catch(e => { firstErr = firstErr || e; });   // the last message closes the batch (and brings the storyboard sheet)
    if (!sentN) throw firstErr || new Error(ids.length === 1 ? 'This frame could not be prepared: it did not render. Reload and try again.' : 'None of these frames could be prepared: they did not render. Reload and try again.');
    if (firstErr) toast(String(firstErr.message || firstErr).slice(0, 160), { err: true });
    const files = { length: sentN };
    { const m = ls.get(sentKey(), {}); ids.forEach(id => { m[id] = sigOf(id); }); ls.set(sentKey(), m); }
    try { await _api0(`/api/projects/${P.id}/sent-layers`, { method: 'POST' }); P.look = { ...P.look, sent_layers: Date.now() / 1000 }; } catch (_) {}
    toast(opt.photoshop ? `${files.length} frame${files.length === 1 ? '' : 's'} on the way to Photoshop: LA Studio makes each PSD (or takes the one it made) and opens it there` : `${files.length} frame${files.length === 1 ? '' : 's'} sent to ${toAnimate() ? 'Animate' : 'Layers'}. Each becomes a layered PSD${toAnimate() ? ', ready to animate' : ''}.`);
    loadList();
    if (inProject() && !opt.photoshop) laPost('stage', { stage: toAnimate() ? 'animate' : 'psd' }).catch(() => {});
  } catch (e) { toast(e.message || String(e), { err: true }); }
  finally { label(SEND()); if (btn) btn.disabled = false; }
}
addEventListener('keydown', e => {
  if (!P || editModeOpen || !studioFrames().length) return;
  const a = document.activeElement; if (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return;
  if (q1('.nx-modal')) return;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { const b = q1(`[data-step="${e.key === 'ArrowLeft' ? -1 : 1}"]`); if (b && !b.disabled) { e.preventDefault(); b.click(); } }
});

addEventListener('message', e => {           // a key pressed while the frame has the focus (a layer was just clicked): Delete, Esc, ⌘C, ⌘G, ⌘E, ⌘Z act as if pressed here
  const d = e.data; let own = false; try { own = !!(e.source && e.source.frameElement && document.contains(e.source.frameElement)); } catch (_) {}
  if (!d || d.studio !== 'key' || !editModeOpen || !own) return;
  const ev = new KeyboardEvent('keydown', { key: String(d.key || ''), metaKey: !!d.meta, ctrlKey: !!d.ctrl, shiftKey: !!d.shift, altKey: !!d.alt, bubbles: true, cancelable: true }); ev.fromFrame = true; document.dispatchEvent(ev);   // (on document: the ⌘Z undo listens there, and it bubbles on to window)
});
addEventListener('message', e => { if (e.data && e.data.studio === 'drag-state') document.body.classList.toggle('nx-dragging', !!e.data.on); });   // the outlines hide while a layer is dragged, and come back where it lands
addEventListener('keydown', e => {            // edit mode: ⌘G groups the picked layers
  if (!editModeOpen || !(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'g' || e.shiftKey) return;
  const a = document.activeElement; if (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return;
  if ((S.lsel?.size || 0) >= 2) { e.preventDefault(); groupPicked(); }
});
addEventListener('keydown', e => {            // ⌘⇧G ungroups the group of the picked layer (as in Photoshop / Figma)
  if (!editModeOpen || !(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'g' || !e.shiftKey) return;
  const a = document.activeElement; if (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return;
  const el = selectedCanvasLayer && inspEl(selectedCanvasLayer), g = el ? (el.dataset.psdMerge ? 'm:' + el.dataset.psdMerge : el.dataset.psdGroup ? 'g:' + el.dataset.psdGroup : '') : '';
  e.preventDefault(); if (g) ungroup(g); else toast('Pick a layer that is in a group, then ⌘⇧G ungroups it');
});
addEventListener('keydown', e => {            // ⌘E merges the picked layers (as in Photoshop)
  if (!editModeOpen || !(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'e' || e.shiftKey) return;
  const a = document.activeElement; if (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return;
  if ((S.lsel?.size || 0) >= 2) { e.preventDefault(); groupPicked('merge'); }
});
/* ---------------- Edit layers (B12–B15): the existing edit mode, laid out as designed ---------------- */
const LT = { text: ['text', 'Text'], title: ['text', 'Text'], heading: ['text', 'Text'], subtitle: ['text', 'Text'], term: ['text', 'Text'], definition: ['text', 'Text'], point: ['text', 'Text'], label: ['text', 'Text'], pill: ['text', 'Text'], step: ['text', 'Text'], tile: ['text', 'Text'], lead: ['text', 'Text'],
  img: ['picture', 'Picture'], image: ['picture', 'Picture'], asset: ['picture', 'Picture'], hero: ['picture', 'Picture'], prop: ['picture', 'Picture'], picture: ['picture', 'Picture'],
  table: ['table', 'Table'], chart: ['chart', 'Chart'], bars: ['chart', 'Chart'], donut: ['chart', 'Chart'], person: ['person', 'Person'], char: ['person', 'Person'], card: ['block', 'Card'], cards: ['block', 'Cards'],
  html: ['block', 'Block'], drawing: ['shape', 'Drawing'], background: ['frame', 'Background'], decor: ['shape', 'Shape'], shape: ['shape', 'Shape'], box: ['shape', 'Shape'], dot: ['shape', 'Shape'], arrow: ['shape', 'Shape'], rect: ['shape', 'Shape'] };
function layerKind(label) {
  const m = String(label || '').match(/^\s*([A-Za-z_]+)(?:\s*\d+)?\s*(?::|·)\s*(.*)$/);
  let type = m ? m[1].toLowerCase() : '', name = m ? m[2] : String(label || '');
  if (/^asset:|^gen:|\.(png|jpe?g|svg|webp)$/i.test(name) && !LT[type]) type = 'picture';
  const k = LT[type] || (type ? ['block', type.charAt(0).toUpperCase() + type.slice(1)] : ['block', 'Layer']);
  name = name.replace(/^(asset:|gen:)/, '').replace(/\.(png|jpe?g|svg|webp)$/i, '').replace(/^.*\//, '') || k[1];
  return { icon: k[0], type: k[1], name };
}
const layerQueue = { p: Promise.resolve(), busy: new Set() };
function runQueued(key, fn) { layerQueue.busy.add(key); markBusy(); const p = layerQueue.p.then(fn, fn).finally(() => { layerQueue.busy.delete(key); markBusy(); }); layerQueue.p = p.catch(() => {}); return p; }
function markBusy() { $$('.nx-ls').forEach(s => s.classList.toggle('busy', layerQueue.busy.has(s.dataset.key))); }
let nxLayerBusy = 0;
let _setEditLoading = null;
const repFiles = {};
let _renderCanvasLayerList = null;
let rendering = false;
function layerScroller(list) { let n = list; while (n && n !== document.body) { const o = getComputedStyle(n).overflowY; if ((o === 'auto' || o === 'scroll') && n.scrollHeight > n.clientHeight) return n; n = n.parentElement; } return null; }
const nxRCL = function () {
  const lst = q1('#canvasLayerList'), ae = document.activeElement;
  if (lst && ae && lst.contains(ae) && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && !rendering) {   // typing in a layer's settings: redraw when done
    if (!lst._nxPend) { lst._nxPend = true; ae.addEventListener('blur', () => setTimeout(() => { lst._nxPend = false; renderCanvasLayerList(); }, 0), { once: true }); }
    return;
  }
  const sc0 = lst && layerScroller(lst), top0 = sc0 ? sc0.scrollTop : 0;
  _renderCanvasLayerList();
  if (rendering) return;
  const list = q1('#canvasLayerList'); if (!list) return;
  if (sc0) requestAnimationFrame(() => { if (Math.abs(sc0.scrollTop - top0) > 1 && !S.scrollPending) sc0.scrollTop = top0; });   // a change (group, drop, hide) keeps the list where it was
  const rows = $$('.canvas-layer-row', list).map(r => {
    const b = r.querySelector('.cl-actions button'); const a = b?.getAttribute('onclick') || '';
    const mm = a.match(/canvasLayerAction\((\d+),'edit'(?:,'((?:[^'\\]|\\.)*)')?\)/);
    return mm ? { idx: +mm[1], mfPath: mm[2] ? mm[2].replace(/\\'/g, "'").replace(/\\\\/g, '\\') : null, label: r.querySelector('.cl-name')?.getAttribute('title') || r.textContent, on: r.classList.contains('on') } : null;
  }).filter(Boolean);
  const tabN = q1('[data-etab="layers"] .nx-cnt'); if (tabN) tabN.textContent = rows.length;
  const frNow = studioFrames().find(x => x.id === selectedFrameId);
  const fixed = !!(frNow && typeof frNow.page === 'string' && frNow.page.trim());
  const tools = layerToolsHTML() + (fixed ? `<div class="nx-fixed">${I('check')}<span>Every layer of this frame can be edited.</span>${frNow.kit_frame ? `<button class="nx-tbtn" data-unfix data-tip="Undo making the layers editable: the kit draws this frame again">Back to kit version</button>` : ''}</div>`
    : '');
  if (!rows.length) { list.innerHTML = tools + `<div class="nx-lempty">${list.textContent.trim() ? E(list.textContent.trim()) : 'This frame has no layers to edit. Describe a change in Prompt, or regenerate it.'}</div>`; return; }
  const first = rows.find(r => !String(r.mfPath || '').startsWith('locked:'));
  if (false && first && !rows.some(r => r.on) && !selectedCanvasLayer && !S.noAutoPick) {   // rows start closed: a click opens one
    rendering = true; try { selectedCanvasLayer = { idx: first.idx, mfPath: first.mfPath }; lastCanvasChipSig = ''; renderParentCanvasChips(lastCanvasLayers); syncIframeLayerSelect(); } finally { rendering = false; }
    first.on = true;
  }
  const fdoc = q1('#canvasEditFrame')?.contentDocument;
  const textOf = mf => { if (!mf || !/^html:/.test(mf) || !fdoc) return null; try { const el = fdoc.querySelector(`[data-mf-path="${CSS.escape(mf)}"]`); return el && el.classList.contains('studio-inline-text') ? el.innerText : null; } catch (_) { return null; } };
  const curF = studioFrames().find(x => x.id === selectedFrameId);
  // (the toolkit's "Text on this frame" box is gone: its words are edited in their text layers)
  const wordsHTML = '';   // (the words are edited in their text layers)
  const RANK = { Text: 0, Picture: 1, Shape: 2, Drawing: 3, Table: 4, Chart: 4, Block: 5, Layer: 5, Background: 9 };
  const rk = r => { const t = layerKind(r.label).type, lk = /^locked:(?!kit)/.test(r.mfPath || ''); return (lk ? 20 : 0) + (RANK[t] ?? 6); };
  /* the list is the stacking order, front first: the same order the layers have in the PSD, in Animate and in After Effects */
  const isBg = r => /^locked:background$/.test(r.mfPath || '') || layerKind(r.label).type === 'Background';
  const elOf = new Map(rows.map(r => [r, inspEl(r)]));
  rows.sort((a, b) => { const ba = isBg(a), bb = isBg(b); if (ba !== bb) return ba - bb;
    const ea = elOf.get(a), eb = elOf.get(b); if (ea && eb && ea !== eb) return (ea.compareDocumentPosition(eb) & Node.DOCUMENT_POSITION_FOLLOWING) ? 1 : -1;
    if (!ea !== !eb) return !ea - !eb; return b.idx - a.idx; });
  const psdNames = {}, nameKey = r => /^locked:/.test(r.mfPath || '') ? '#' + r.idx : (r.mfPath || '#' + r.idx);   // the names this list shows: the PSD's layers get them too
  const LOCKED = { kit: 'Drawn by the kit. Make all layers editable to change it here, or describe the change in Prompt.', plate: 'The presenter photo: change it in the Anchor tab.', decor: 'Kit decoration: move or remove it in Prompt.', background: 'The background of the frame.' };
  const rowName = (r, k, el) => {   // "Blue bar", "Orange line", "Coins stack" instead of "Shape · Shape"
    if (el && /^\d+$/.test(String(k.name || '').trim())) {   // a card or item named by its place ("0", "1"): by its words
      const w = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim().split(' ').slice(0, 4).join(' ').slice(0, 40);
      if (w) return w; }
    const generic = !k.name || k.name === k.type || /^(shape|decoration|drawing|polyline|polygon|path|rect|line|circle|ellipse|g|div|span|block|layer|html|abs|el|image|picture)$/i.test(k.name);
    return (el && el.getAttribute('aria-label')) || (generic && el && !/^(Text|Picture|Image)$/i.test(k.type) ? shapeName(el) || k.name : generic && el && /^(Picture|Image)$/i.test(k.type) ? picName(el) || k.name : k.name);
  };
  rows.forEach(r => { const k = layerKind(r.label), lk = /^locked:(.*)$/.exec(r.mfPath || ''); if (k.type === 'Text') return;
    const nm = lk && lk[1] !== 'kit' ? (k.name !== k.type ? k.name : '') : rowName(r, k, inspEl(r)); if (nm) psdNames[nameKey(r)] = nm; });
  const rowHTML = r => {
    const k = layerKind(r.label), key = r.idx + '|' + (r.mfPath || ''), f = repFiles[key];
    const lk = /^locked:(.*)$/.exec(r.mfPath || '');
    if (lk && lk[1] !== 'kit') return `<div class="nx-ls locked${r.on ? ' open' : ''}" data-key="${E(key)}" data-idx="${r.idx}" data-mf="${E(r.mfPath)}">
      <div class="nx-lsh" data-open><span class="ty pv">${layerPreview(inspEl(r), k)}</span><span class="nm"><b>${E(k.type)}</b> · ${E(k.name)}</span><span class="nx-lk" aria-label="Locked">${I('lock')}</span></div>
      ${r.on ? `<div class="nx-lsb"><p class="nx-lkn">${E(LOCKED[lk[1]] || LOCKED.kit)}</p></div>` : ''}</div>`;
    const el = inspEl(r), hid = !!(el && el.dataset.psdHidden), nm = rowName(r, k, el);   // "Blue bar", "Orange line" instead of "Shape · Shape"
    return `<div class="nx-ls${r.on ? ' open' : ''}${hid ? ' hid' : ''}${lk ? ' kit' : ''}${layerQueue.busy.has(key) ? ' busy' : ''}" data-key="${E(key)}" data-idx="${r.idx}" data-mf="${E(r.mfPath || '')}">
      <div class="nx-lsh" data-open draggable="true"><span class="ty pv">${layerPreview(el, k)}</span><span class="nm" data-lname data-tip="Double-click to rename"><b>${E(k.type)}</b> · <span class="nmv">${E(nm)}</span></span><button class="nx-ib" data-leye data-tip="${hid ? 'Show' : 'Hide'} this layer" class="tip-l" aria-label="${hid ? 'Show' : 'Hide'} layer">${I(hid ? 'eyeoff' : 'eye')}</button><button class="nx-ib" data-lcopy data-tip="Copy this layer (⌘C), then paste it into any frame (⌘V)" class="tip-l">${I('copy')}</button><button class="nx-ib nx-trash" data-ldel data-tip="Delete this layer" class="tip-l">${I('trash')}</button><svg class="i chev" viewBox="0 0 16 16">${IC.chev}</svg></div>
      ${r.on ? inspectorHTML(r, el, f) : ''}</div>`;
  };
  /* groups (data-psd-group on the layers): one row each, its layers under it when open; they become one group in the PSD
     (Animate moves a group as one). ⌘ / ⇧ click picks several layers, then Group. */
  const decoFlat = decoFlatSet().has(P.id + ':' + selectedFrameId);     // the kit's decorations shown one by one (Ungroup on their row)
  const gOf = r => { const el = inspEl(r); if (el && isDecor(el) && !decoFlat) return 'd:Decorations'; if (/^locked:/.test(r.mfPath || '')) return ''; return !el ? '' : el.dataset.psdMerge ? 'm:' + el.dataset.psdMerge : el.dataset.psdGroup ? 'g:' + el.dataset.psdGroup : ''; };
  const seen = new Set(), keys = new Set(rows.map(r => r.idx + '|' + (r.mfPath || '')));
  S.lsel = new Set([...(S.lsel || [])].filter(k => keys.has(k)));
  const sel = S.lsel, selBar = sel.size >= 2 ? `<div class="nx-lselbar"><b>${sel.size} picked</b><span class="nx-sp"></span><button class="nx-tbtn" data-lgroup data-tip="Group them (⌘G): one group in the PSD, animated as one">${I('folder')}Group</button><button class="nx-tbtn" data-lmerge data-tip="Merge them (⌘E): one layer in the PSD">${I('merge')}Merge</button><button class="nx-ib" data-lselhide aria-label="Hide or show them" data-tip="Hide / show them">${I('eye')}</button><button class="nx-ib nx-trash" data-lseldel aria-label="Delete them" data-tip="Delete them">${I('trash')}</button><button class="nx-ib" data-lselx aria-label="Clear" data-tip="Clear the picked layers">${I('x')}</button></div>`
    : `<div class="nx-lhint">⌘-click or ⇧-click layers to pick several: drag them together, group or merge them</div>`;
  const deco = rows.filter(r => gOf(r) === 'd:Decorations'), main = rows.filter(r => gOf(r) !== 'd:Decorations');
  {   /* a layer picked on the canvas that sits in a closed group: the group opens so its row can be shown and highlighted */
    const k = selectedCanvasLayer ? selectedCanvasLayer.idx + '|' + (selectedCanvasLayer.mfPath || '') : '';
    if (k && k !== S.scrolledTo) { const r = rows.find(x => x.idx + '|' + (x.mfPath || '') === k) || rows.find(x => selectedCanvasLayer.mfPath && x.mfPath === selectedCanvasLayer.mfPath);
      const g = r && gOf(r); if (g) (S.gopen || (S.gopen = new Set())).add(g); }
  }
  const ordered = rows;   // the kit's decorations: one closed group, where its top-most shape is (it is one group in the PSD too)
  /* groups appear in their own order (dragged above / below each other: data-psd-gz on their layers), in the places groups take in the list */
  const firsts = [], gzOf = g => Math.min(...rows.filter(x => gOf(x) === g).map(x => +(inspEl(x)?.dataset.psdGz || Infinity)));
  ordered.forEach(r => { const g = gOf(r); if (g && g !== 'd:Decorations' && !firsts.includes(g)) firsts.push(g); });
  const inOrder = firsts.map((g, i) => [g, gzOf(g), i]).sort((a, b) => (a[1] - b[1]) || (a[2] - b[2])).map(x => x[0]);
  list.innerHTML = tools + wordsHTML + selBar + ordered.map(r => {
    let g = gOf(r); if (!g) return rowHTML(r);
    if (g !== 'd:Decorations') { if (seen.has('slot:' + g)) return ''; seen.add('slot:' + g); g = inOrder[firsts.indexOf(g)]; }   // each group's place shows the group whose turn it is
    if (g === 'd:Decorations') {
      if (seen.has(g)) return ''; seen.add(g);
      const open = (S.gopen || (S.gopen = new Set())).has(g), allHid = deco.every(x => inspEl(x)?.dataset.psdHidden);
      return `<div class="nx-lg deco${open ? ' open' : ''}" data-gname="${E(g)}"><button class="nx-ib sm" data-gchev aria-label="${open ? 'Close' : 'Open'}">${I('down')}</button><span class="gi">${I('sparkle')}</span><span class="nm"><b>Decorations</b><small>${deco.length} kit ${deco.length === 1 ? 'shape' : 'shapes'}</small></span>`
        + `<button class="nx-ib" data-geye data-tip="${allHid ? 'Show' : 'Hide'} the decorations">${I(allHid ? 'eyeoff' : 'eye')}</button><button class="nx-ib" data-gun data-tip="Ungroup: show the decorations as separate layers" aria-label="Ungroup">${I('ungroup')}</button></div>`
        + (open ? `<div class="nx-lgin">${deco.map(rowHTML).join('')}</div>` : '');
    }
    const mem = rows.filter(x => gOf(x) === g), open = (S.gopen || (S.gopen = new Set())).has(g), allHid = mem.every(x => inspEl(x)?.dataset.psdHidden), mg = g.startsWith('m:');
    return `<div class="nx-lg${open ? ' open' : ''}${mg ? ' merged' : ''}" data-gname="${E(g)}" draggable="true"><button class="nx-ib sm" data-gchev aria-label="${open ? 'Close' : 'Open'}">${I('down')}</button><span class="gi">${I(mg ? 'merge' : 'folder')}</span><span class="nm" data-gren data-tip="Double-click to rename"><b>${E(g.slice(2))}</b> <small>${mg ? 'Merged' : 'Group'} · ${mem.length} layers</small></span>
      <button class="nx-ib" data-geye data-tip="${allHid ? 'Show' : 'Hide'} ${mg ? 'it' : 'the group'}" class="tip-l">${I(allHid ? 'eyeoff' : 'eye')}</button><button class="nx-ib" data-gun data-tip="${mg ? 'Unmerge: separate layers again' : 'Ungroup (⌘⇧G): the layers stay, the group goes'}" aria-label="${mg ? 'Unmerge' : 'Ungroup'}">${I('ungroup')}</button></div>`
      + (open ? `<div class="nx-lgin">${mem.map(rowHTML).join('')}</div>` : '');
  }).join('');
  $$('.nx-ls', list).forEach(n => n.classList.toggle('sel', sel.has(n.dataset.key)));
  queuePsdNames(selectedFrameId, psdNames, decoFlat ? [] : deco.map(nameKey));
  const selKey = selectedCanvasLayer ? selectedCanvasLayer.idx + '|' + (selectedCanvasLayer.mfPath || '') : '';   // a layer picked on the canvas: its row comes into view
  if (selKey && selKey !== S.scrolledTo) { S.scrolledTo = selKey;
    const row = list.querySelector(`.nx-ls[data-key="${CSS.escape(selKey)}"]`) || (selectedCanvasLayer.mfPath ? list.querySelector(`.nx-ls[data-key$="|${CSS.escape(selectedCanvasLayer.mfPath)}"]`) : null);
    if (row) { row.classList.add('sel'); requestAnimationFrame(() => { row.scrollIntoView({ block: 'center', behavior: 'smooth' }); row.classList.remove('flash'); void row.offsetWidth; row.classList.add('flash'); }); } }   // its row comes into view, highlighted
  if (!selKey) S.scrolledTo = '';
  try { frameDoc()?.defaultView.postMessage({ studio: 'pick-many', paths: [...sel].map(k => k.slice(k.indexOf('|') + 1)) }, '*'); } catch (_) {}   // picked layers drag together
};
/* ---------------- Layer settings, inside the layer's own row (LA Studio's Layers inspector, on the frame's HTML) ----------------
   Every change is made on the layer's element in the frame and saved as its new markup, the same way a drag or a
   text edit is saved, so Undo, Prompt and Make Layers all see it. A layer the kit draws (locked, or a kit field) makes
   the frame a fixed design first (auto, with Back to kit version in the toast), then gets the change. */
const FONT_BASE = ['Inter', 'Anton', 'Bricolage Grotesque', 'Poppins', 'Montserrat', 'Roboto', 'Open Sans', 'Lato', 'Oswald', 'Playfair Display', 'DM Sans', 'Manrope', 'Arial', 'Helvetica', 'Georgia'];
let laFontList = null;
function askLaFonts() {          // inside LA Studio: the fonts installed on this Mac (so Photoshop has them)
  if (laFontList || window.parent === window) return;
  const id = 'f' + Date.now();
  const on = e => { const d = e.data; if (!d || d.zo !== 'graphics-host' || d.id !== id) return; window.removeEventListener('message', on); if (d.ok && d.data?.families) { laFontList = Object.keys(d.data.families).sort(); renderCanvasLayerList(); } };
  window.addEventListener('message', on);
  try { window.parent.postMessage({ zo: 'graphics', op: 'fonts', id }, '*'); } catch (_) {}
  setTimeout(() => window.removeEventListener('message', on), 8000);
}
function frameDoc() { try { return q1('#canvasEditFrame')?.contentDocument || null; } catch (_) { return null; } }
function inspEl(r) {
  const d = frameDoc(); if (!d || !r) return null;
  try { if (/^locked:/.test(r.mfPath || '')) return d.querySelector(`[data-spec-idx="${r.idx}"]`);   // many kit parts share one locked: path: find this one by its number
    return (r.mfPath ? d.querySelector(`[data-mf-path="${CSS.escape(r.mfPath)}"],[data-mf-drag="${CSS.escape(r.mfPath)}"]`) : null) || d.querySelector(`[data-spec-idx="${r.idx}"]`); } catch (_) { return null; }
}
const htmlPath = mf => !!mf && (/^html:/.test(mf) || mf.includes('>'));
const hex = c => { const m = String(c || '').match(/rgba?\(([^)]+)\)/); if (!m) return /^#/.test(c) ? c : '#000000'; const [r, g, b, a] = m[1].split(',').map(x => parseFloat(x)); if (a === 0) return ''; return '#' + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join(''); };
function layerSort(el) {
  if (!el) return 'block';
  const cs = el.ownerDocument.defaultView.getComputedStyle(el), words = String(el.innerText ?? el.textContent ?? '').trim();   // (an svg part has no innerText)
  if (el.matches('img') || (cs.backgroundImage && cs.backgroundImage.includes('url(')) || (el.querySelectorAll('img').length === 1 && !words)) return 'picture';
  const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
  if (own || (words && !el.querySelector('div,img,svg,table'))) return 'text';
  if (el.matches('svg') || el.querySelector('svg')) return 'drawing';
  return 'box';
}
/* the element that holds all of a layer's words (kit text often sits in an inner span / div): text edits, font, size, alignment and
   colour go there, so the layer reads and edits as text and not as a box */
function textLeaf(el) {
  if (!el || el.matches('svg,img') || el.querySelector('table,canvas,video')) return null;
  const big = x => { const a = x.getBoundingClientRect(), b = el.getBoundingClientRect(); return a.width * a.height > 0.25 * b.width * b.height; };
  if ([...el.querySelectorAll('img,svg')].some(big)) return null;   // a small icon beside the words (a pill's) is fine; a picture is not text
  const w = el.ownerDocument.createTreeWalker(el, 4), nodes = []; let n; while ((n = w.nextNode())) if (n.textContent.trim()) nodes.push(n.parentElement);
  if (!nodes.length) return null;
  let a = nodes[0]; while (a && a !== el && !nodes.every(x => a.contains(x))) a = a.parentElement;
  return a && el.contains(a) ? a : el;
}
/* a small picture of the layer for its row: the picture itself, the words in their font and colour, the shape's fill */
/* a layer's preview: its own part of the rendered frame (as LA Studio's Layers shows each layer), cropped to its box and fitted in the
   tile; a hidden layer, or one the picture can't show, falls back to a drawing of what it is */
function layerCrop(el) {
  try {
    if (!el || el.dataset.psdHidden || !selectedFrameId) return '';
    const w = el.ownerDocument.defaultView, W = w.innerWidth, H = w.innerHeight, r = el.getBoundingClientRect();
    const x = Math.max(0, r.left), y = Math.max(0, r.top), bw = Math.min(W, r.right) - x, bh = Math.min(H, r.bottom) - y;
    if (!(W > 0 && bw > 1 && bh > 1) || bw * bh > 0.9 * W * H) return '';
    const T = 30, s = T / Math.max(bw, bh), url = thumbUrl(P.id, selectedFrameId, (frameVer[selectedFrameId] || 0) + '_' + Math.round(P.updated_at || 0), 960);
    const ox = (T - bw * s) / 2 - x * s, oy = (T - bh * s) / 2 - y * s;
    return `<span class="pvc" style="background-image:url('${url}');background-size:${(W * s).toFixed(1)}px ${(H * s).toFixed(1)}px;background-position:${ox.toFixed(1)}px ${oy.toFixed(1)}px;clip-path:inset(${((T - bh * s) / 2).toFixed(1)}px ${((T - bw * s) / 2).toFixed(1)}px)"></span>`;
  } catch (_) { return ''; }
}
function layerPreview(el, k) {
  if (!el) return I(k.icon);
  const crop = layerCrop(el); if (crop) return crop;
  try {
    const w = el.ownerDocument.defaultView, cs = w.getComputedStyle(el), sort = layerSort(el);
    const url = v => { const m = /url\(["']?([^"')]+)["']?\)/.exec(v || ''); return m ? m[1] : ''; };
    if (sort === 'picture') {
      const im = el.matches('img') ? el : el.querySelector('img'), src = im ? (im.currentSrc || im.src) : url(cs.backgroundImage);
      if (src) return `<span class="pvi" style="background-image:url('${src.replace(/'/g, '%27')}')"></span>`;
    }
    if (sort === 'text') {
      const c = cs.color, light = (() => { const m = c.match(/\d+/g); return m && (+m[0] * .3 + +m[1] * .59 + +m[2] * .11) > 200; })();
      return `<span class="pvt${light ? ' dk' : ''}" style="font-family:${E(cs.fontFamily)};font-weight:${cs.fontWeight};color:${c}">${E((el.innerText || 'Aa').trim().slice(0, 2) || 'Aa')}</span>`;
    }
    if (sort === 'drawing') {
      const sv = el.matches('svg') ? el : el.querySelector('svg');
      if (sv && sv.outerHTML.length < 30000) { const c = sv.cloneNode(true); c.removeAttribute('style'); c.setAttribute('width', '100%'); c.setAttribute('height', '100%'); c.setAttribute('preserveAspectRatio', 'xMidYMid meet'); return `<span class="pvs">${c.outerHTML}</span>`; }
    }
    if (sort === 'box' || sort === 'drawing') {
      const bg = cs.backgroundColor, bc = parseFloat(cs.borderTopWidth) ? cs.borderTopColor : 'transparent', r = Math.min(8, parseFloat(cs.borderTopLeftRadius) / 6 || 0);
      return `<span class="pvb" style="background:${bg};border-color:${bc};border-radius:${r}px"></span>`;
    }
  } catch (_) {}
  return I(k.icon);
}
function inspectorHTML(r, el, f) {
  askLaFonts();
  if (!el) {   // the frame is still loading (just made editable, or another frame): look again shortly instead of staying here
    S.inspTry = (S.inspTry || 0) + 1; if (S.inspTry <= 8) { clearTimeout(S.inspT); S.inspT = setTimeout(() => { if (editModeOpen) renderCanvasLayerList(); }, 500); }
    return `<div class="nx-lsb"><p class="nx-lkn">${S.inspTry > 8 ? 'This layer could not be read. Click another layer, then this one again.' : 'Loading this layer…'}</p></div>`; }
  S.inspTry = 0;
  const rc = el.getBoundingClientRect(); let sort = layerSort(el), tel = el;
  if (sort === 'box' || sort === 'block' || sort === 'drawing') { const lf = textLeaf(el); if (lf && el.querySelectorAll('*').length <= 8) { sort = 'text'; tel = lf; } }   // its words in an inner element: still a text layer
  const cs = el.ownerDocument.defaultView.getComputedStyle(tel), bcs = el.ownerDocument.defaultView.getComputedStyle(el);
  const fam = (cs.fontFamily || '').split(',')[0].replace(/["']/g, '').trim();
  const fams = [...new Set([fam, ...(laFontList || []), ...FONT_BASE].filter(Boolean))];
  const W = [[300, 'Light'], [400, 'Regular'], [500, 'Medium'], [600, 'Semibold'], [700, 'Bold'], [800, 'Extra bold'], [900, 'Black']];
  const wt = parseInt(cs.fontWeight, 10) || 400, al = { start: 'left', end: 'right', justify: 'left' }[cs.textAlign] || cs.textAlign;
  const num = (k, lab, v, unit) => `<label class="nx-nf"><span>${lab}</span><input type="number" data-st="${k}" value="${Math.round(v)}" step="1">${unit ? `<i>${unit}</i>` : ''}</label>`;
  const col = (k, lab, v) => `<label class="nx-cf"><input type="color" data-st="${k}" value="${v || '#ffffff'}"><span>${lab}</span><b>${v ? v.toUpperCase() : 'None'}</b></label>`;
  const tx = sort === 'text' ? (tel.innerText ?? tel.textContent) : null;   // (an svg <text> has no innerText)
  const bw = parseFloat(bcs.borderTopWidth) || 0, bc = bw ? hex(bcs.borderTopColor) : '';
  let h = `<div class="nx-lsb nx-insp">`;
  const gk = el.dataset.psdMerge ? 'm:' + el.dataset.psdMerge : el.dataset.psdGroup ? 'g:' + el.dataset.psdGroup : '';   // which group it is in, said plainly
  h += `<div class="nx-ingrp${gk ? ' on' : ''}">${I(gk.startsWith('m:') ? 'merge' : 'folder')}<span>${gk ? `${gk.startsWith('m:') ? 'Merged into' : 'In group'} <b>${E(gk.slice(2))}</b>` : 'Not in a group: animates on its own'}</span>${gk ? `<button class="nx-tbtn grey" data-lgout data-tip="Take this layer out of the group">Take out</button>` : ''}</div>`;
  if (tx != null) h += `<span class="lab">Text</span><textarea data-ltext rows="${Math.min(4, tx.split('\n').length + 1)}" aria-label="Text">${E(tx)}</textarea>
    <span class="lab">Typography</span><div class="nx-irow"><select data-st="family" aria-label="Font">${fams.map(x => `<option${x === fam ? ' selected' : ''}>${E(x)}</option>`).join('')}</select><select data-st="weight" aria-label="Weight">${W.map(([v, n]) => `<option value="${v}"${v === wt ? ' selected' : ''}>${n}</option>`).join('')}</select></div>
    <div class="nx-irow">${num('size', 'Size', parseFloat(cs.fontSize), 'px')}<div class="nx-seg sm" data-al>${['left', 'center', 'right'].map(a => `<button type="button" data-align="${a}" class="${al === a ? 'on' : ''}" aria-label="Align ${a}">${I('al' + a)}</button>`).join('')}</div></div>
    <div class="nx-irow">${col('color', 'Text colour', hex(tel instanceof SVGElement ? cs.fill : cs.color))}</div>`;
  h += `<span class="lab">Position and size</span><div class="nx-irow">${num('x', 'X', rc.left)}${num('y', 'Y', rc.top)}${num('w', 'W', rc.width)}</div>
    <div class="nx-irow nx-scr"><span>Centre on screen</span><div class="nx-seg sm"><button type="button" data-lcentre="x" data-tip="Centre on the screen, left to right" aria-label="Centre on screen horizontally">${I('schh')}</button><button type="button" data-lcentre="y" data-tip="Centre on the screen, top to bottom" aria-label="Centre on screen vertically">${I('schv')}</button></div></div>`;
  h += `<span class="lab">Opacity and order</span><div class="nx-irow">${num('o', 'Opacity', Math.round((parseFloat(cs.opacity) || 0) * 100), '%')}<div class="nx-seg sm"><button type="button" data-lorder="-1" data-tip="Send backward" aria-label="Send backward">${I('sendback')}</button><button type="button" data-lorder="1" data-tip="Bring forward" aria-label="Bring forward">${I('fwd')}</button></div></div>`;
  if (sort === 'box' || sort === 'text') h += `<span class="lab">Fill and stroke</span><div class="nx-irow">${col('fill', 'Fill', hex(bcs.backgroundColor))}${col('stroke', 'Stroke', bc)}${num('strokeW', 'W', bw, 'px')}</div>`;
  if (sort === 'picture' || sort === 'drawing') h += `<span class="lab">Replace with an image</span><div class="nx-rep sm"><div class="nx-upl${f ? ' has' : ''}" data-upl><span class="tile">${f ? `<img src="${f.url}" alt=""><span class="rm" data-rmimg data-tip="Remove this image">${I('trash')}</span>` : I('upload')}</span><span class="tx"><b>${f ? E(f.file.name) : 'Upload or drop an image'}</b></span><input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden data-repin><button class="nx-tbtn${f ? '' : ' off'}" data-repapply>Replace</button></div></div>`;
  h += `<span class="lab">Edit with AI</span><div class="nx-ai sm"><textarea data-ai rows="1" aria-label="Edit with AI" placeholder="Describe the change, then Enter"></textarea><button class="nx-tbtn off" data-aiapply>Apply</button></div>
    <div class="nx-lfoot"><button class="nx-tbtn" data-lreset data-tip="This layer as it was when you opened the frame">Reset layer</button></div></div>`;
  return foldSections(h);
}
/* the layer's settings in sections that open and close (the common ones open): not every setting at once */
const SEC_OPEN = { 'Text': 1, 'Typography': 1, 'Position and size': 1, 'Replace with an image': 1 };
function secState() { try { return JSON.parse(localStorage.getItem('nx.secs') || '{}'); } catch (_) { return {}; } }
function foldSections(h) {
  const foot = h.indexOf('<div class="nx-lfoot">'), head = h.indexOf('<span class="lab">'); if (head < 0 || foot < 0) return h;
  const st = secState(), parts = h.slice(head, foot).split('<span class="lab">').slice(1);
  const body = parts.map(p => { const i = p.indexOf('</span>'), lab = p.slice(0, i), rest = p.slice(i + 7), open = lab in st ? st[lab] : !!SEC_OPEN[lab];
    return `<details class="nx-fold"${open ? ' open' : ''} data-sec="${E(lab)}"><summary class="lab">${lab}</summary>${rest}</details>`; }).join('');
  return h.slice(0, head) + body + h.slice(foot);
}
document.addEventListener('toggle', e => { const d = e.target; if (!d.matches || !d.matches('details.nx-fold')) return; const st = secState(); st[d.dataset.sec] = d.open; try { localStorage.setItem('nx.secs', JSON.stringify(st)); } catch (_) {} }, true);
const layerOrig = {};
const saveT = {};
/* the layer's element, editable as markup: a kit-drawn layer turns the frame into a fixed design first */
async function editableEl(L) {
  if (htmlPath(L.mfPath)) return { L, el: inspEl(L) };
  const el0 = inspEl(L); if (!el0) return { L, el: null };
  const r0 = el0.getBoundingClientRect(), name = (el0.innerText || '').trim().slice(0, 40), fid = selectedFrameId;
  toast('Making this frame editable…');
  await frameStateCall(fid, 'detach', 'This frame is a fixed design now: every layer can be edited');
  for (let i = 0; i < 40; i++) {     // wait for the reloaded frame to list its layers again
    await new Promise(r => setTimeout(r, 250));
    const cands = (lastCanvasLayers || []).filter(x => x.mfPath && x.mfPath.startsWith('page>'));
    if (!cands.length) continue;
    const d = frameDoc(); let best = null, bs = 1e9;
    for (const c of cands) {
      const e = d && d.querySelector(`[data-mf-path="${CSS.escape(c.mfPath)}"]`); if (!e) continue;
      const r = e.getBoundingClientRect(), sc = Math.abs(r.left - r0.left) + Math.abs(r.top - r0.top) + Math.abs(r.width - r0.width) + Math.abs(r.height - r0.height) + (name && (e.innerText || '').trim().slice(0, 40) === name ? 0 : 40);
      if (sc < bs) { bs = sc; best = { c, e }; }
    }
    if (best) { const nl = { idx: best.c.idx, mfPath: best.c.mfPath, key: best.c.idx + '|' + best.c.mfPath }; selectCanvasLayer(nl.idx, nl.mfPath); return { L: nl, el: best.e }; }
  }
  return { L, el: null };
}
function saveLayer(L, el, msg) {
  if (!el || !htmlPath(L.mfPath)) return;
  clearTimeout(saveT[L.key]);
  saveT[L.key] = setTimeout(() => { patchFrameInline({ studio: 'inline', mfPath: L.mfPath, outer: el.outerHTML }); if (msg) toast(msg, { undo: () => undoFrameEdit() }); }, 450);
}
async function layerStyle(L, k, v, live) {
  let { L: L2, el } = await editableEl(L); if (!el) return;
  if (!layerOrig[L2.key]) layerOrig[L2.key] = el.outerHTML;
  const cs = el.ownerDocument.defaultView.getComputedStyle(el); let st = el.style;
  if (['family', 'weight', 'size', 'align', 'color'].includes(k)) { const lf = layerSort(el) === 'text' ? null : textLeaf(el); if (lf && lf !== el) { if (k === 'align') el.style.textAlign = v; st = lf.style; } }   // words in an inner element: the change goes where they are
  if (k === 'family') st.fontFamily = `"${v}"` + (cs.fontFamily.includes('sans') ? ', sans-serif' : '');
  else if (k === 'weight') st.fontWeight = v;
  else if (k === 'size') st.fontSize = Math.max(4, +v || 0) + 'px';
  else if (k === 'align') st.textAlign = v;
  else if (k === 'color') { if (el instanceof SVGElement) st.fill = v; else st.color = v; }   // svg text is coloured by fill
  else if (k === 'fill') st.backgroundColor = v;
  else if (k === 'stroke' || k === 'strokeW') { const w = k === 'strokeW' ? Math.max(0, +v || 0) : (parseFloat(cs.borderTopWidth) || 3); const c = k === 'stroke' ? v : (cs.borderTopColor || '#222'); st.border = w ? `${w}px solid ${c}` : 'none'; }
  else if (k === 'w') { st.width = Math.max(4, +v || 0) + 'px'; if (el.matches('img')) st.height = 'auto'; }
  else if (k === 'o') { const o = Math.max(0, Math.min(100, +v || 0)); st.opacity = o >= 100 ? '' : String(o / 100); }
  else if (k === 'x' || k === 'y') {
    const rc = el.getBoundingClientRect(), d = (+v || 0) - (k === 'x' ? rc.left : rc.top);
    if (/absolute|fixed/.test(cs.position)) { if (k === 'x') st.left = (parseFloat(cs.left) || 0) + d + 'px'; else st.top = (parseFloat(cs.top) || 0) + d + 'px'; }
    else { const t = (st.translate || '0px 0px').split(/\s+/).map(parseFloat); const tx = (t[0] || 0) + (k === 'x' ? d : 0), ty = (t[1] || 0) + (k === 'y' ? d : 0); st.translate = `${Math.round(tx)}px ${Math.round(ty)}px`; }
  }
  saveLayer(L2, el, live ? '' : 'Layer changed');
  if (L2 !== L) setTimeout(renderCanvasLayerList, 60);      // the frame was just made editable: show the new row's values
  try { frameDoc()?.defaultView?.dispatchEvent(new Event('resize')); } catch (_) {}
}
/* centre a layer on the screen (the 1920×1080 frame), not inside its own box: words are centred by where they really are
   (a wide text box with left-aligned words would otherwise not move them), anything else by its box. It moves the layer
   the same way X / Y do, so undo, reset and the PSD treat it like any move. */
async function layerCentre(L, axis) {
  const { el } = await editableEl(L); if (!el) return;
  const doc = el.ownerDocument, win = doc.defaultView, W = win.innerWidth || doc.documentElement.clientWidth, H = win.innerHeight || doc.documentElement.clientHeight;
  const box = el.getBoundingClientRect(); let rc = box;
  if (layerSort(el) === 'text') { try { const r = doc.createRange(); r.selectNodeContents(el); const t = r.getBoundingClientRect(); if (t.width && t.height) rc = t; } catch (_) {} }
  const d = axis === 'x' ? W / 2 - (rc.left + rc.width / 2) : H / 2 - (rc.top + rc.height / 2);
  if (Math.abs(d) < 0.5) return toast('Already centred');
  await layerStyle(L, axis, Math.round((axis === 'x' ? box.left : box.top) + d));
  setTimeout(renderCanvasLayerList, 60);
}
async function layerHide(L) {
  let { L: L2, el } = await editableEl(L); if (!el) return;
  const hide = !el.dataset.psdHidden;
  if (hide) { el.dataset.psdHidden = '1'; el.style.visibility = 'hidden'; } else { delete el.dataset.psdHidden; el.style.visibility = ''; }
  saveLayer(L2, el, '');          // instant, like an eye in Photoshop: no message, saved quietly (⌘Z brings it back)
  if (L2 !== L) return setTimeout(renderCanvasLayerList, 0);
  eyeRow(q1(`.nx-ls[data-key="${CSS.escape(L.key)}"]`), hide);
}
function eyeRow(row, hide) {
  if (!row) return; row.classList.toggle('hid', hide);
  const b = row.querySelector(':scope > .nx-lsh [data-leye]'); if (b) { b.innerHTML = I(hide ? 'eyeoff' : 'eye'); b.dataset.tip = (hide ? 'Show' : 'Hide') + ' this layer'; b.setAttribute('aria-label', (hide ? 'Show' : 'Hide') + ' layer'); }
}
async function layerRename(L, name) {
  let { L: L2, el } = await editableEl(L); if (!el) return;
  if (name) el.setAttribute('aria-label', name); else el.removeAttribute('aria-label');
  saveLayer(L2, el, 'Layer renamed');
  setTimeout(renderCanvasLayerList, 0);
}
async function layerReset(L) {
  const el = inspEl(L), o = layerOrig[L.key]; if (!el || !o) return toast('Nothing to reset on this layer yet');
  const t = el.ownerDocument.createElement('template'); t.innerHTML = o; const n = t.content.firstElementChild; if (!n) return;
  el.replaceWith(n); delete layerOrig[L.key];
  patchFrameInline({ studio: 'inline', mfPath: L.mfPath, outer: o });
  toast('Layer reset', { undo: () => undoFrameEdit() }); setTimeout(() => { refreshEditCanvas(); renderCanvasLayerList(); }, 300);
}
/* change a text layer's words right here (no AI, no cost): same save as double-clicking the text on the frame */
async function layerText(L, val) {
  const v = (val ?? L.s?.querySelector('[data-ltext]')?.value ?? '').replace(/\s+$/, '');
  if (!v.trim()) return;
  let el = q1('#canvasEditFrame')?.contentDocument?.querySelector(`[data-mf-path="${CSS.escape(L.mfPath || '')}"]`);
  if (L.s && !htmlPath(L.mfPath)) ({ L, el } = await editableEl(L));
  if (!el) return;
  { const t = layerSort(el) === 'text' ? el : (textLeaf(el) || el); if (t instanceof SVGElement) t.textContent = v; else t.innerText = v; }   // svg text takes textContent   // an inner element holding the words keeps its own styling
  patchFrameInline({ studio: 'inline', mfPath: L.mfPath, outer: el.outerHTML });
  toast('Text changed', { undo: () => undoFrameEdit() });
}
function layerOf(el) { const s = el.closest('.nx-ls'); return s ? { s, idx: +s.dataset.idx, mfPath: s.dataset.mf || null, key: s.dataset.key, label: s.querySelector('.nm')?.textContent || 'layer' } : null; }
/* Replace with an image, no AI: the new picture goes into the layer as it is (same box, same place); a frame the kit drew is made editable first */
async function layerReplacePicture(L, file) {
  const fd = new FormData(); fd.append('file', file);
  let j; try { const r = await fetch(`/api/projects/${P.id}/frames/${encodeURIComponent(selectedFrameId)}/picture`, { method: 'POST', body: fd }); j = await r.json(); if (!r.ok) throw new Error(j.detail || 'That picture could not be used'); }
  catch (e) { return toast(e.message || String(e), { err: true }); }
  let { L: L2, el } = await editableEl(L); if (!el) return layerAsk(L, '', file);
  const im = el.matches('img') ? el : el.querySelector('img');
  if (im) { const r = im.getBoundingClientRect(); im.style.width = Math.round(r.width) + 'px'; im.style.height = Math.round(r.height) + 'px'; im.style.objectFit = 'contain'; im.removeAttribute('srcset'); im.setAttribute('src', j.src); }
  else if ((el.ownerDocument.defaultView.getComputedStyle(el).backgroundImage || '').includes('url(')) { el.style.backgroundImage = `url("${j.src}")`; el.style.backgroundSize = 'contain'; el.style.backgroundRepeat = 'no-repeat'; el.style.backgroundPosition = 'center'; }
  else return layerAsk(L, '', file);   // a drawing with no picture in it: AI redraws it from the image
  saveLayer(L2, el, 'Picture replaced');
  const f = repFiles[L.key]; if (f) URL.revokeObjectURL(f.url); delete repFiles[L.key]; setTimeout(renderCanvasLayerList, 300);
}
async function layerAsk(L, text, file) {
  const fid = selectedFrameId;
  const opts = L.mfPath ? { mfPath: L.mfPath } : { itemIndex: L.idx };
  return runQueued(L.key, async () => {
    nxLayerBusy++;
    try {
      const r = await askFrame(fid, text || (file ? 'Replace with reference image' : ''), { ...opts, ...(file ? { itemReplace: true, refFile: file } : {}), quiet: true });
      if (r?.ok) { toast(file ? 'Layer replaced' : 'Layer changed', { undo: () => undoFrameEdit() }); if (file) { const f = repFiles[L.key]; if (f) URL.revokeObjectURL(f.url); delete repFiles[L.key]; renderCanvasLayerList(); } }
      else if (r) toast(r.error || 'That did not work', { err: true });
    } finally { nxLayerBusy--; }
  });
}
async function layerDelete(L) {
  if (!L) return;
  const name = (L.label || '').replace(/^[^·]*·\s*/, '');
  if (L.mfPath) await deleteMfPart(L.mfPath); else if (isKitTheme(P?.theme)) return toast('This layer cannot be removed on its own. Ask for it in Prompt.', { err: true }); else await deleteFrameItem(L.idx);
  selectedCanvasLayer = null; renderCanvasLayerList();
  try { q1('#canvasEditFrame')?.contentWindow?.studioBootLayers?.(); } catch (_) {}
  toast(`Removed "${name.trim().slice(0, 40)}"`, { undo: () => undoFrameEdit() });
}
const nxCLA = function (idx, action, mfPath = null) {
  const key = idx + '|' + (mfPath || '');
  if (action === 'copy') { const s = q1(`.nx-ls[data-key="${CSS.escape(key)}"]`); return copyLayer(s ? layerOf(s) : { idx, mfPath, key, label: 'layer' }); }
  if (action === 'delete') { const s = q1(`.nx-ls[data-key="${CSS.escape(key)}"]`); return layerDelete(s ? layerOf(s) : { idx, mfPath, key, label: 'layer' }); }
  selectCanvasLayer(idx, mfPath);
  setTab('layers');
  setTimeout(() => { const s = q1(`.nx-ls[data-key="${CSS.escape(key)}"]`); if (!s) return; s.scrollIntoView({ block: 'nearest' }); if (action === 'replace') s.querySelector('[data-repin]')?.click(); else { const ta = s.querySelector('[data-ai]'); if (ta) { const d = ta.closest('details'); if (d) d.open = true; ta.focus(); } } }, 30);   // (the pencil on the canvas bar opens Edit with AI)
};
/* ---------------- drag in the layer list (LA Studio's Layers list is the model): a card follows the pointer, the group it
   will land in lights up as a whole (its row and its layers) with a label saying what happens, the list scrolls near its edges,
   the row lands at once and the PSD change follows. A layer (or the picked ones) dropped on a group or among its layers joins
   it; dropped among layers outside groups, it leaves its group. A whole group dragged by its row goes above / below the other groups. */
/* a whole group being dragged: wherever the pointer is in the list, it goes between two groups - above the first group whose
   middle (its row and its open layers) is below the pointer, else below the last one. No jumping between zones. */
const groupBlocks = list => $$('.nx-lg:not(.deco)', list).map(h => { const inn = h.nextElementSibling && h.nextElementSibling.matches('.nx-lgin') ? h.nextElementSibling : null;
  const a = h.getBoundingClientRect(), b = (inn || h).getBoundingClientRect(); return { head: h, inn, group: h.dataset.gname, top: a.top, bottom: b.bottom }; });
function groupSlotAt(list, drag, y) {
  const all = groupBlocks(list), bl = all.filter(b => b.group !== drag.from); if (!bl.length) return null;
  const nxt = bl.find(b => y < (b.top + b.bottom) / 2), t = nxt ? { head: nxt.head, group: nxt.group, pos: 'before', lineY: nxt.top } : { head: bl[bl.length - 1].head, group: bl[bl.length - 1].group, pos: 'after', lineY: bl[bl.length - 1].bottom };
  const order = all.map(b => b.group), i = order.indexOf(drag.from), j = order.indexOf(t.group);   // where it already is: nothing to do
  if (i >= 0 && ((t.pos === 'before' && j === i + 1) || (t.pos === 'after' && j === i - 1))) t.same = true;
  return t;
}
function dropTarget(t, drag, y) {
  const g = t.closest('.nx-lg:not(.deco)');
  if (drag.group) return groupSlotAt(t.closest('#canvasLayerList') || q1('#canvasLayerList'), drag, y);
  if (g) return g.dataset.gname === drag.from && !drag.group ? { head: g, group: g.dataset.gname, same: true } : { head: g, group: g.dataset.gname };
  const r = t.closest('.nx-ls'); if (!r || r.closest('.nx-lgin')?.previousElementSibling?.matches('.nx-lg.deco')) return null;
  const inn = r.closest('.nx-lgin'), head = inn && inn.previousElementSibling;
  if (head && head.matches('.nx-lg:not(.deco)')) return { head, group: head.dataset.gname, same: head.dataset.gname === drag.from && !drag.group };
  return drag.group ? null : { row: r, group: '' };
}
async function moveToGroup(keys, group, opts = {}) {
  keys = [].concat(keys); const Ls = rowsByKey(keys).filter(L => !/^locked:/.test(L.mfPath || '') || L.mfPath === 'locked:kit');
  const got = Ls.length === 1 ? [await editableEl(Ls[0])].filter(x => x.el) : await editableMany(Ls); if (!got.length) return;
  const els = got.map(x => x.el).filter(el => (el.dataset.psdMerge ? 'm:' + el.dataset.psdMerge : el.dataset.psdGroup ? 'g:' + el.dataset.psdGroup : '') !== group);
  if (!els.length) return;
  const was = new Set(els.map(el => el.dataset.psdMerge ? 'm:' + el.dataset.psdMerge : el.dataset.psdGroup ? 'g:' + el.dataset.psdGroup : '').filter(Boolean));
  els.forEach(el => { delete el.dataset.psdGroup; delete el.dataset.psdMerge; if (group) el.dataset[GATTR[group[0]]] = group.slice(2); });
  if (group) (S.gopen = S.gopen || new Set()).add(group);
  S.lsel = new Set();
  const n = els.length, what = n === 1 ? 'layer' : n + ' layers';
  await saveEls(els, opts.msg || (group ? `Added ${n === 1 ? '' : n + ' layers '}to “${group.slice(2)}”` : `Took ${what} out of ${was.size === 1 ? '“' + [...was][0].slice(2) + '”' : 'their groups'}`));
}
/* a group dragged above / below another: the groups' order (top of the list = in front, as in Photoshop) is kept on their
   layers (data-psd-gz) and the PSD stacks the groups that way */
async function reorderGroup(from, to, pos, list) {
  const order = $$('.nx-lg:not(.deco)', list).map(n => n.dataset.gname).filter(g => g !== from);
  const at = order.indexOf(to); if (at < 0) return;
  order.splice(pos === 'after' ? at + 1 : at, 0, from);
  const els = []; order.forEach((g, i) => groupMembers(g).forEach(el => { if (el.dataset.psdGz !== String(i + 1)) { el.dataset.psdGz = String(i + 1); els.push(el); } }));   // only the layers whose place changed are saved
  if (!els.length) return renderCanvasLayerList();
  await saveEls(els, `Moved “${from.slice(2)}” ${pos === 'after' ? 'below' : 'above'} “${to.slice(2)}”`);
}
function dragLabel(t, drag) {
  if (!t || t.same) return '';
  if (drag.group) return t.pos === 'before' ? `Move above “${t.group.slice(2)}”` : `Move below “${t.group.slice(2)}”`;
  const n = drag.keys.length, what = n === 1 ? '' : n + ' layers ';
  return t.group ? `Add ${what}to “${t.group.slice(2)}”` : drag.from || drag.keys.length > 1 ? `Take ${what || 'it '}out of the group` : '';
}
function bindLayerDrag(list) {
  const host = () => { let n = list; while (n && n !== document.body) { const o = getComputedStyle(n).overflowY; if ((o === 'auto' || o === 'scroll') && n.scrollHeight > n.clientHeight) return n; n = n.parentElement; } return list; };
  let drag = null, lit = [], tip = null, autoT = null, lastSig = '';
  let line = null;
  const unlight = () => { lit.forEach(n => n.classList.remove('drop-in', 'drop-out', 'drop-into', 'drop-before', 'drop-after')); lit = []; line?.remove(); line = null; };
  const light = t => {
    const sig = t ? (t.head ? 'g' + t.group + (t.pos || '') + (t.pos ? Math.round(t.lineY) : '') : 'r' + t.row.dataset.key) + (t.same ? '=' : '') : ''; if (sig === lastSig) return; lastSig = sig; unlight(); if (!t || t.same) return;
    if (t.head && t.pos) { const lr = list.getBoundingClientRect(); if (!line) { line = document.createElement('div'); line.className = 'nx-dline'; document.body.appendChild(line); }
      line.style.left = (lr.left + 8) + 'px'; line.style.width = (lr.width - 16) + 'px'; line.style.top = (t.lineY - 1) + 'px'; return; }
    if (t.head) { lit = [t.head]; const inn = t.head.nextElementSibling; if (inn && inn.matches('.nx-lgin')) lit.push(inn); lit.forEach(n => n.classList.add('drop-into')); }
    else if (drag.from || drag.keys.length > 1) { lit = [t.row]; t.row.classList.add('drop-out'); }
  };
  const stop = () => { clearInterval(autoT); autoT = null; unlight(); lastSig = ''; tip?.remove(); tip = null; list.classList.remove('nx-dragmode'); $$('.dragging', list).forEach(n => n.classList.remove('dragging')); drag = null; };
  list.addEventListener('dragstart', e => {
    if (e.target.closest && e.target.closest('input,textarea,[contenteditable="true"]')) return;
    const gh = e.target.closest && e.target.closest('.nx-lg[draggable]'), h = !gh && e.target.closest && e.target.closest('.nx-lsh[draggable]'), r = h && h.closest('.nx-ls');
    if (!gh && !r) return;
    let keys, from = '', label;
    if (gh) { from = gh.dataset.gname; keys = []; label = gh.querySelector('.nm b')?.textContent || 'Group'; }
    else { keys = (S.lsel && S.lsel.has(r.dataset.key) && S.lsel.size > 1) ? [...S.lsel] : [r.dataset.key];
      const inn = r.closest('.nx-lgin'), head = inn && inn.previousElementSibling; from = head && head.matches('.nx-lg:not(.deco)') ? head.dataset.gname : '';
      label = r.querySelector('.nm')?.textContent.trim() || 'Layer'; }
    drag = { keys, from, group: !!gh };
    e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/x-gs-layer', keys.join('\n')); } catch (_) {}
    const ghost = document.createElement('div'); ghost.className = 'nx-dghost';
    ghost.innerHTML = `<span class="gi">${I(gh ? 'folder' : 'layers')}</span><span class="t"></span>${keys.length > 1 && !gh ? `<span class="c">${keys.length}</span>` : ''}`; ghost.querySelector('.t').textContent = label;
    document.body.appendChild(ghost); e.dataTransfer.setDragImage(ghost, 18, 18); setTimeout(() => ghost.remove(), 0);
    requestAnimationFrame(() => { if (!drag) return; list.classList.add('nx-dragmode');
      (gh ? [gh, gh.nextElementSibling].filter(n => n && (n === gh || n.matches('.nx-lgin'))) : $$('.nx-ls', list).filter(x => keys.includes(x.dataset.key))).forEach(n => n.classList.add('dragging')); });
  });
  list.addEventListener('dragend', stop);
  list.addEventListener('dragover', e => {
    if (!drag) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move';
    const sc = host(), b = sc.getBoundingClientRect(), edge = 48;
    clearInterval(autoT); autoT = null;
    if (e.clientY < b.top + edge || e.clientY > b.bottom - edge) { const v = e.clientY < b.top + edge ? -1 : 1, sp = Math.max(4, Math.round(14 * (edge - Math.min(Math.abs(e.clientY - b.top), Math.abs(b.bottom - e.clientY))) / edge)); autoT = setInterval(() => { const y0 = sc.scrollTop; sc.scrollTop += v * sp; if (sc.scrollTop !== y0 && drag) show(document.elementFromPoint(px, py), px, py); }, 16); }   // the line follows the list as it scrolls
    show(e.target, e.clientX, e.clientY);
  });
  let px = 0, py = 0;
  const show = (el, x, y) => {
    px = x; py = y; if (!el || !drag) return;
    const t = dropTarget(el, drag, y); light(t);
    const txt = dragLabel(t, drag);
    if (txt) { if (!tip) { tip = document.createElement('div'); tip.className = 'nx-dtip'; document.body.appendChild(tip); } tip.textContent = txt; tip.style.left = (x + 14) + 'px'; tip.style.top = (y + 16) + 'px'; }
    else if (tip) { tip.remove(); tip = null; }
  };
  list.addEventListener('dragleave', e => { if (drag && !list.contains(e.relatedTarget)) { unlight(); lastSig = ''; tip?.remove(); tip = null; clearInterval(autoT); autoT = null; } });
  list.addEventListener('drop', e => {
    if (!drag) return; e.preventDefault(); const d = drag, t = dropTarget(e.target, d, e.clientY); stop();
    if (!t || t.same) return;
    if (!t.group && !d.from && d.keys.length === 1) return;     // a loose layer dropped among loose layers: nothing changes
    if (t.head && !d.group) { const inn = t.head.nextElementSibling;        // the rows land in their group straight away; the frame follows
      if (inn && inn.matches('.nx-lgin')) d.keys.forEach(k => { const row = list.querySelector(`.nx-ls[data-key="${CSS.escape(k)}"]`); if (row && row.parentElement !== inn) { inn.appendChild(row); row.classList.add('landed'); } }); }
    if (d.group) {
      const src = list.querySelector(`.nx-lg[data-gname="${CSS.escape(d.from)}"]`), sIn = src && src.nextElementSibling && src.nextElementSibling.matches('.nx-lgin') ? src.nextElementSibling : null;
      if (src && t.head) { const tIn = t.head.nextElementSibling && t.head.nextElementSibling.matches('.nx-lgin') ? t.head.nextElementSibling : null;   // the group lands where it was dropped straight away
        const ref = t.pos === 'before' ? t.head : (tIn || t.head).nextElementSibling; [src, sIn].filter(Boolean).forEach(n => { list.insertBefore(n, ref); }); src.classList.add('landed'); }
      return reorderGroup(d.from, t.group, t.pos, list);
    }
    moveToGroup(d.keys, t.group);
  });
}
function bindLayerPanel() {
  const list = q1('#canvasLayerList'); if (!list || list._nx) return; list._nx = true;
  bindLayerDrag(list);
  list.addEventListener('click', e => {
    if (e.target.closest('[data-mkedit]')) { e.stopPropagation(); return makeLayersEditable(); }
    if (e.target.closest('[data-unfix]')) { e.stopPropagation(); return backToKitVersion(); }
    if (e.target.closest('[data-addtext]')) return addTextWin();
    if (e.target.closest('[data-lpaste]')) return pasteLayer();
    if (e.target.closest('[data-lselx]')) { S.lsel = new Set(); return renderCanvasLayerList(); }
    if (e.target.closest('[data-lgroup]')) return groupPicked();
    if (e.target.closest('[data-lmerge]')) return groupPicked('merge');
    if (e.target.closest('[data-lselhide]')) return hidePicked();
    if (e.target.closest('[data-lseldel]')) return deletePicked();
    if (e.target.closest('[data-lfind]')) return findGroups();
    if (e.target.closest('[data-lsplit]')) return splitLayers();
    const ord = e.target.closest('[data-lorder]'); if (ord) { const L0 = layerOf(ord); return L0 && layerOrder(L0, +ord.dataset.lorder); }
    const cen = e.target.closest('[data-lcentre]'); if (cen) { const L0 = layerOf(cen); return L0 && layerCentre(L0, cen.dataset.lcentre); }
    const gh = e.target.closest('.nx-lg');
    if (gh) { const g = gh.dataset.gname;
      if (e.target.closest('[data-geye]')) return groupHide(g);
      if (e.target.closest('[data-gun]')) return ungroup(g);
      if (e.target.closest('[data-gren]') && gh.classList.contains('open')) return;   // the name of an open group: double-click renames it
      S.gopen = S.gopen || new Set(); S.gopen.has(g) ? S.gopen.delete(g) : S.gopen.add(g); return renderCanvasLayerList(); }
    const pick = e.target.closest('.nx-ls:not(.locked) [data-open]');
    if (pick && (e.metaKey || e.ctrlKey || e.shiftKey) && !e.target.closest('button')) {   // ⌘ / ⇧ click: pick several layers (to group them)
      e.preventDefault(); e.stopPropagation(); const k = pick.closest('.nx-ls').dataset.key; S.lsel = S.lsel || new Set();
      if (!S.lsel.size && selectedCanvasLayer) S.lsel.add(selectedCanvasLayer.idx + '|' + (selectedCanvasLayer.mfPath || ''));
      S.lsel.has(k) ? S.lsel.delete(k) : S.lsel.add(k); return renderCanvasLayerList(); }
    const t = e.target, L = layerOf(t); if (!L) return;
    if (t.closest('[data-ldel]')) { e.stopPropagation(); return layerDelete(L); }
    if (t.closest('[data-leye]')) { e.stopPropagation(); return layerHide(L); }
    if (t.closest('[data-lgout]')) { e.stopPropagation(); return moveToGroup([L.key], ''); }
    if (t.closest('[data-lreset]')) { e.stopPropagation(); return layerReset(L); }
    const alb = t.closest('[data-align]'); if (alb) { alb.parentElement.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === alb)); return layerStyle(L, 'align', alb.dataset.align); }
    if (t.closest('[data-lcopy]')) { e.stopPropagation(); return copyLayer(L); }
    if (t.closest('[data-lname]') && L.s.classList.contains('open')) return;   // the name of the open layer: double-click renames it
    if (t.closest('[data-open]')) { if (L.s.classList.contains('open')) { S.noAutoPick = true; selectedCanvasLayer = null; lastCanvasChipSig = ''; renderParentCanvasChips(lastCanvasLayers); syncIframeLayerSelect(); renderCanvasLayerList(); S.noAutoPick = false; } else selectCanvasLayer(L.idx, L.mfPath); return; }
    if (t.closest('[data-rmimg]')) { e.stopPropagation(); const f = repFiles[L.key]; if (f) URL.revokeObjectURL(f.url); delete repFiles[L.key]; return renderCanvasLayerList(); }
    if (t.closest('[data-upl]') && !t.closest('[data-repin]') && !t.closest('[data-repapply]')) return L.s.querySelector('[data-repin]').click();
    if (t.closest('[data-ltextapply]')) return layerText(L);
    if (t.closest('[data-aiapply]')) { const ta = L.s.querySelector('[data-ai]'); const v = ta.value.trim(); if (!v) return ta.focus(); ta.value = ''; return layerAsk(L, v); }
    if (t.closest('[data-repapply]')) { const f = repFiles[L.key]; const note = (L.s.querySelector('[data-repnote]')?.value || '').trim(); if (!f) { toast('Pick an image to replace this layer with'); return L.s.querySelector('[data-repin]').click(); } if (!note) return layerReplacePicture(L, f.file); return layerAsk(L, note, f.file); }   // no note: swapped straight in (no AI)
  });
  list.addEventListener('dblclick', e => {
    const gr = e.target.closest('[data-gren]');
    if (gr) { e.preventDefault(); e.stopPropagation(); const g = gr.closest('.nx-lg').dataset.gname;
      const inp = document.createElement('input'); inp.className = 'nx-rename'; inp.value = g.slice(2); gr.replaceWith(inp); inp.focus(); inp.select();   // (the name, without its g: / m: key)
      let done = false; const end = ok => { if (done) return; done = true; const nv = inp.value.trim(); inp.blur();   /* focus leaves the box: the list redraws now, not on the next click */ if (ok && nv && nv !== g.slice(2)) renameGroup(g, nv); else renderCanvasLayerList(); };
      inp.addEventListener('keydown', k => { if (k.key === 'Enter') end(true); if (k.key === 'Escape') end(false); k.stopPropagation(); });
      inp.addEventListener('blur', () => end(true)); return; }
    const nm = e.target.closest('[data-lname]'); if (!nm) return;
    const L = layerOf(nm); if (!L) return; e.preventDefault(); e.stopPropagation();
    const v = nm.querySelector('.nmv'), cur = v ? v.textContent : '';
    const inp = document.createElement('input'); inp.className = 'nx-rename'; inp.value = cur; nm.replaceWith(inp); inp.focus(); inp.select();
    let done = false; const end = ok => { if (done) return; done = true; const nv = inp.value.trim(); inp.blur(); if (ok && nv !== cur) layerRename(L, nv); else renderCanvasLayerList(); };
    inp.addEventListener('keydown', k => { if (k.key === 'Enter') end(true); if (k.key === 'Escape') end(false); k.stopPropagation(); });
    inp.addEventListener('blur', () => end(true));
  });
  list.addEventListener('input', e => {
    const st = e.target.closest('[data-st]');
    if (st && st.type !== 'color' && st.tagName !== 'SELECT') { const L = layerOf(st); if (L && st.value !== '') layerStyle(L, st.dataset.st, st.value, true); }
    if (st && st.type === 'color') { const L = layerOf(st); if (L) { const b = st.parentElement.querySelector('b'); if (b) b.textContent = st.value.toUpperCase(); layerStyle(L, st.dataset.st, st.value, true); } }
  });
  list.addEventListener('change', e => {
    const st = e.target.closest('[data-st]'); if (!st || st.tagName !== 'SELECT') return;
    const L = layerOf(st); if (L) layerStyle(L, st.dataset.st, st.value);
  });
  list.addEventListener('input', e => {
    const L = layerOf(e.target); if (!L) return;
    if (e.target.matches('[data-ai]')) L.s.querySelector('[data-aiapply]').classList.toggle('off', !e.target.value.trim());
    if (e.target.matches('[data-repnote]')) L.s.querySelector('[data-repapply]').classList.toggle('off', !(repFiles[L.key] || e.target.value.trim()));
  });
  list.addEventListener('paste', e => {
    const L = layerOf(e.target); if (!L) return;
    const f = [...(e.clipboardData?.files || [])].find(x => /^image\//.test(x.type)); if (!f) return;
    e.preventDefault(); repFiles[L.key] = { file: namedPicture(f), url: URL.createObjectURL(f) }; renderCanvasLayerList(); toast('Picture added to Replace with an image');
  });
  const saveWords = ta => { if (ta._nxSaved === ta.value) return; ta._nxSaved = ta.value; layerText({ mfPath: ta.dataset.mf }, ta.value); };
  list.addEventListener('focusout', e => { if (e.target.matches('[data-wtext]')) saveWords(e.target); });
  list.addEventListener('focusin', e => { if (e.target.matches('[data-wtext]') && e.target._nxSaved == null) e.target._nxSaved = e.target.value; });
  list.addEventListener('input', e => { if (e.target.matches('[data-wtext]')) { e.target.rows = Math.min(4, e.target.value.split('\n').length); try { const el = q1('#canvasEditFrame')?.contentDocument?.querySelector(`[data-mf-path="${CSS.escape(e.target.dataset.mf)}"]`); if (el) el.innerText = e.target.value; } catch (_) {} } });
  list.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && e.target.matches('[data-wtext]')) { e.preventDefault(); saveWords(e.target); return; }
    if (e.key === 'Enter' && !e.shiftKey && e.target.matches('[data-ltext]')) { e.preventDefault(); const L = layerOf(e.target); if (L) layerText(L); return; } if (e.key === 'Enter' && !e.shiftKey && e.target.matches('[data-ai]')) { e.preventDefault(); e.target.closest('.nx-ls').querySelector('[data-aiapply]').click(); } });
  list.addEventListener('change', e => {
    if (!e.target.matches('[data-repin]')) return;
    const L = layerOf(e.target), f = e.target.files[0]; if (!f || !L) return;
    if (!/^image\//.test(f.type)) return toast("That file couldn't be used (an image only)", { err: true });
    repFiles[L.key] = { file: f, url: URL.createObjectURL(f) }; renderCanvasLayerList();
  });
  list.addEventListener('dragover', e => { if (e.target.closest('[data-upl]')) e.preventDefault(); });
  list.addEventListener('drop', e => { const u = e.target.closest('[data-upl]'); if (!u) return; e.preventDefault(); e.stopPropagation(); const L = layerOf(u), f = e.dataTransfer.files[0]; if (f && L && /^image\//.test(f.type)) { repFiles[L.key] = { file: f, url: URL.createObjectURL(f) }; renderCanvasLayerList(); } });
}
/* ---- pictures into the chat ---- */
function namedPicture(f) {
  const ext = (f.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
  return (!f.name || /^image\.(png|jpe?g|webp|gif)$/i.test(f.name)) ? new File([f], `pasted-picture.${ext}`, { type: f.type || 'image/png' }) : f;
}
function attachToChat(f) {
  const inp = q1('#editRef'); if (!inp || !f) return;
  const dt = new DataTransfer(); dt.items.add(namedPicture(f)); inp.files = dt.files;
  inp.dispatchEvent(new Event('change', { bubbles: true }));
  setTab('prompt'); q1('#editFrameAsk')?.focus();
}
function refThumb() {
  const lb = q1('#editRefLabel'), inp = q1('#editRef'), f = inp?.files?.[0];
  if (!lb) return;
  if (!f) { lb.innerHTML = ''; lb.classList.remove('has'); return; }
  const url = URL.createObjectURL(f);
  lb.classList.add('has');
  lb.innerHTML = `<img src="${url}" alt=""><span>${E(f.name)}</span><button type="button" class="nx-refx" aria-label="Remove the picture" data-tip="Remove the picture">${I('x')}</button>`;
  lb.querySelector('.nx-refx').onclick = () => { inp.value = ''; inp.dispatchEvent(new Event('change', { bubbles: true })); setTimeout(refThumb, 0); };
}
/* ---- copy a layer, paste it into any frame; add text ---- */
const CLIP_KEY = 'gs.layerclip';
const clipGet = () => { const c = ls.get(CLIP_KEY, null); return c && Date.now() - (c.ts || 0) < 6 * 3600e3 ? c : null; };
function pathGet(obj, path) { return String(path || '').split('.').reduce((o, k) => (o == null ? undefined : o[/^\d+$/.test(k) ? +k : k]), obj); }
/* Edit layers lists the PSD's layers; a kit-drawn frame turns into a fixed design (its own page) so every layer can be
   edited, and "Back to kit version" lets the kit draw it again (server: /detach, /undetach). */
function makeLayersEditable() {
  const fid = selectedFrameId; if (!fid || !P) return;
  win({
    title: 'Make all layers editable?', ok: 'Make editable',
    body: `<p class="nx-wp" style="margin:0">This frame becomes a fixed design: you can move, change and delete every layer, exactly as it will be in the PSD.</p>
      <p class="nx-wp" style="margin:10px 0 0">The kit stops redrawing it. Prompt still works, and <b>Back to kit version</b> undoes this.</p>`,
    onOk: () => { setTimeout(() => frameStateCall(fid, 'detach', 'Every layer of this frame can be edited now'), 0); },
  });
}
function backToKitVersion() {
  const fid = selectedFrameId; if (!fid) return;
  frameStateCall(fid, 'undetach', 'Back to the kit version');
}
async function frameStateCall(fid, what, msg) {
  const fi = P?.spec?.frames?.findIndex(f => f.id === fid); if (fi == null || fi < 0) return;
  try { setEditLoading?.(true); } catch (_) {}
  try {
    const nf = await api(`/api/projects/${P.id}/frames/${encodeURIComponent(fid)}/${what}`, { method: 'POST' });
    P.spec.frames[fi] = nf;
    frameHistNote([nf]);
    selectedCanvasLayer = null; bumpFrame?.(fid); refreshEditCanvas(); renderCanvasLayerList();
    toast(msg, { undo: () => undoFrameEdit() });
  } catch (e) { toast(e.message || String(e), { err: true }); }
  finally { try { setEditLoading?.(false); } catch (_) {} }
}
/* ---------------- groups: data-psd-group="<name>" on each layer; LA Studio makes them one group in the PSD ---------------- */
function rowsByKey(keys) {
  return [...keys].map(k => { const n = k.indexOf('|'); return { idx: +k.slice(0, n), mfPath: k.slice(n + 1) || null, key: k }; }).filter(L => !/^locked:background/.test(L.mfPath || ''));   // a kit's own parts can be picked: the frame is made editable first
}
async function editableMany(Ls) {             // every picked layer as an element that can be saved (a kit frame is made editable first)
  if (Ls.every(L => htmlPath(L.mfPath))) return Ls.map(L => ({ L, el: inspEl(L) })).filter(x => x.el);
  const before = Ls.map(L => { const e = inspEl(L); return e ? { r: e.getBoundingClientRect(), t: (e.innerText || '').trim().slice(0, 40) } : null; });
  const firstKit = Ls.find(L => !htmlPath(L.mfPath)); const got = await editableEl(firstKit); if (!got.el) return [];
  const d = frameDoc(), cands = (lastCanvasLayers || []).filter(x => x.mfPath && x.mfPath.startsWith('page>')), out = [], used = new Set();
  before.forEach(b => { if (!b) return; let best = null, bs = 1e9;
    for (const c of cands) { if (used.has(c.mfPath)) continue; const e = d && d.querySelector(`[data-mf-path="${CSS.escape(c.mfPath)}"]`); if (!e) continue;
      const r = e.getBoundingClientRect(), sc = Math.abs(r.left - b.r.left) + Math.abs(r.top - b.r.top) + Math.abs(r.width - b.r.width) + Math.abs(r.height - b.r.height) + (b.t && (e.innerText || '').trim().slice(0, 40) === b.t ? 0 : 40);
      if (sc < bs) { bs = sc; best = { c, e }; } }
    if (best && bs < 80) { used.add(best.c.mfPath); out.push({ L: { idx: best.c.idx, mfPath: best.c.mfPath, key: best.c.idx + '|' + best.c.mfPath }, el: best.e }); } });
  return out;
}
const GATTR = { g: 'psdGroup', m: 'psdMerge' };
/* the kit's decorations (lightning bolts, accent bars, sparkles): parts of a drawing that covers the whole frame at the top level of
   the page, or of a kit part marked decor. Listed together in one closed group, so the frame's own layers are easy to find. */
function isDecor(el) {
  if (!el || !el.ownerDocument) return false;
  if (/^locked:decor/.test(el.dataset.mfPath || '') || /(^|\s)(deco|decor|decoration)(\s|$|-)/.test(el.getAttribute('class') || '')) return true;
  const svg = el.closest('svg'); if (!svg) return false;
  const top = svg.parentElement, d = el.ownerDocument, W = d.documentElement.clientWidth || 1920, H = d.documentElement.clientHeight || 1080, r = svg.getBoundingClientRect();
  return (top === d.body || top?.id === 'stage' || top?.parentElement === d.body && /stage|frame/.test(top.className || '')) && r.width >= 0.8 * W && r.height >= 0.8 * H && !svg.querySelector('text');
}
/* a name for a shape that has no words: its colour and form ("Blue bar", "Orange line", "Grey dot") instead of "Shape · Shape" */
const COLOURS = [['Black', 20, 20, 20], ['Grey', 140, 140, 140], ['White', 245, 245, 245], ['Red', 220, 50, 40], ['Orange', 240, 120, 40], ['Yellow', 245, 200, 60], ['Green', 60, 170, 70], ['Teal', 30, 160, 160], ['Blue', 47, 124, 246], ['Navy', 30, 50, 120], ['Purple', 120, 70, 200], ['Pink', 230, 90, 160], ['Brown', 130, 80, 50]];
function colourName(c) {
  const m = String(c || '').match(/rgba?\(([^)]+)\)/); let v;
  if (m) { v = m[1].split(',').map(x => parseFloat(x)); if (v[3] === 0) return ''; } else if (/^#[0-9a-f]{6}$/i.test(c)) v = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)); else return '';
  let best = '', bd = 1e9; COLOURS.forEach(([n, r, g, b]) => { const d = (v[0] - r) ** 2 + (v[1] - g) ** 2 + (v[2] - b) ** 2; if (d < bd) { bd = d; best = n; } }); return best;
}
/* a picture's name from its file: "coins_stack.png" → "Coins stack" (not for made-up file names) */
function picName(el) {
  const img = el.tagName === 'IMG' ? el : el.querySelector('img, image');
  let src = img ? (img.getAttribute('src') || img.getAttribute('href') || img.getAttribute('xlink:href') || '') : '';
  if (!src) { const m = String(el.ownerDocument.defaultView.getComputedStyle(el).backgroundImage || '').match(/url\(["']?([^"')]+)/); src = m ? m[1] : ''; }
  if (!src || /^data:/.test(src)) return '';
  const n = decodeURIComponent(src.split(/[?#]/)[0].split('/').pop() || '').replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').trim();
  if (!n || /\d{5,}|[0-9a-f]{10,}/i.test(n.replace(/\s/g, '')) || /^(gen|rep|img|image|upload)\b/i.test(n)) return '';
  return n.charAt(0).toUpperCase() + n.slice(1);
}
/* the layer names (and the kit decorations, one group) this list shows go with the frame, so the PSD that Animate gets has the same layers by the same names */
let _psdNamesT = 0;
function queuePsdNames(fid, names, deco) {
  clearTimeout(_psdNamesT);
  _psdNamesT = setTimeout(() => {
    if (!P || fid == null) return; const f = P.spec.frames.find(x => x.id === fid); if (!f || f.imported && !Object.keys(names).length) return;
    const same = (a, b) => JSON.stringify(a || null) === JSON.stringify(b || null);
    const nm = Object.keys(names).length ? names : null, dc = deco.length ? deco : null;
    if (same(f.psd_names, nm) && same(f.psd_deco, dc)) return;
    const pid = P.id;
    runQueued('psd-names', async () => { try { await _api0(`/api/projects/${pid}/frames/${encodeURIComponent(fid)}/psd-names`, { method: 'POST', body: JSON.stringify({ names: nm, deco: dc }) });
      if (P && P.id === pid) { const g = P.spec.frames.find(x => x.id === fid); if (g) { if (nm) g.psd_names = nm; else delete g.psd_names; if (dc) g.psd_deco = dc; else delete g.psd_deco; } } } catch (_) {} });
  }, 1200);
}
function shapeName(el) {
  if (!el) return '';
  const cs = el.ownerDocument.defaultView.getComputedStyle(el), r = el.getBoundingClientRect(), t = el.tagName.toLowerCase();
  if (t === 'g' && el.children.length > 1 && [...el.children].every(c => /^(line|path|polyline)$/i.test(c.tagName))) return 'Grid lines';
  const col = colourName(t === 'polyline' || t === 'line' || (t === 'path' && cs.fill === 'none') ? cs.stroke : el instanceof SVGElement ? (cs.fill !== 'none' ? cs.fill : cs.stroke) : (cs.backgroundColor !== 'rgba(0, 0, 0, 0)' ? cs.backgroundColor : cs.borderTopColor));
  const form = /^(polyline|line)$/.test(t) || (t === 'path' && cs.fill === 'none') ? 'line' : t === 'circle' || t === 'ellipse' || parseFloat(cs.borderTopLeftRadius) >= Math.min(r.width, r.height) / 2 - 1 ? (r.width < 40 ? 'dot' : 'circle')
    : r.width > 4 * r.height ? (r.height <= 6 ? 'line' : 'bar') : r.height > 4 * r.width ? (r.width <= 6 ? 'line' : 'bar') : t === 'g' ? 'drawing' : 'box';
  return ((col ? col + ' ' : '') + form).replace(/^./, x => x.toUpperCase());
}
const groupMembers = key => { const a = GATTR[key[0]], n = key.slice(2); return [...(frameDoc()?.querySelectorAll('[data-mf-path]') || [])].filter(e => e.dataset[a] === n); };
async function saveEls(els, msg) {
  const fid = selectedFrameId, n0 = (frameHist[fid] || []).length;
  for (const el of els) await patchFrameInline({ studio: 'inline', mfPath: el.getAttribute('data-mf-path'), outer: el.outerHTML });
  const h = frameHist[fid]; if (h && h.length > n0 + 1) { h.splice(n0 + 1); renderUndoBar(); }   // one change (Group, Hide, a move into a group…) = one ⌘Z, however many layers it touched
  if (msg) toast(msg, { undo: () => undoFrameEdit() });
  renderCanvasLayerList();
}
async function pickedEls(min = 1) {
  const Ls = rowsByKey(S.lsel || []); if (Ls.length < min) return null;
  const got = await editableMany(Ls); return got.length >= min ? got : null;
}
async function groupPicked(kind = 'group') {
  const merge = kind === 'merge', a = merge ? 'psdMerge' : 'psdGroup', word = merge ? 'Merged' : 'Group';
  const got = await pickedEls(2); if (!got) { toast(`Pick two or more layers (⌘-click) to ${merge ? 'merge' : 'group'} them`); return; }
  const have = new Set([...(frameDoc()?.querySelectorAll('[data-mf-path]') || [])].map(e => e.dataset[a]).filter(Boolean)); let n = 1; while (have.has(word + ' ' + n)) n++;
  const name = word + ' ' + n; got.forEach(x => { x.el.dataset[a] = name; });
  S.lsel = new Set(); (S.gopen = S.gopen || new Set()).delete((merge ? 'm:' : 'g:') + name);
  await saveEls(got.map(x => x.el), merge ? `Merged ${got.length} layers: one layer in the PSD` : `Grouped ${got.length} layers into “${name}”: one group in the PSD`);
}
function decoFlatSet() { try { return new Set(JSON.parse(localStorage.getItem('nx.decoflat') || '[]')); } catch (_) { return new Set(); } }
function decoFlatSave(st) { try { localStorage.setItem('nx.decoflat', JSON.stringify([...st].slice(-400))); } catch (_) {} }
async function ungroup(key) {
  if (key[0] === 'd') { const st = decoFlatSet(); st.add(P.id + ':' + selectedFrameId); decoFlatSave(st); toast('Decorations shown as separate layers'); return renderCanvasLayerList(); }
  const a = GATTR[key[0]], els = groupMembers(key); els.forEach(e => { delete e.dataset[a]; }); await saveEls(els, key[0] === 'm' ? 'Unmerged' : `“${key.slice(2)}” ungrouped`); }
async function renameGroup(key, nv) { const a = GATTR[key[0]], els = groupMembers(key); els.forEach(e => { e.dataset[a] = nv; }); if (S.gopen?.delete(key)) S.gopen.add(key[0] + ':' + nv); await saveEls(els, 'Renamed'); }
function setHidden(els, hide) { els.forEach(e => { if (hide) { e.dataset.psdHidden = '1'; e.style.visibility = 'hidden'; } else { delete e.dataset.psdHidden; e.style.visibility = ''; } }); }
async function groupHide(key) { const els = key[0] === 'd' ? [...(frameDoc()?.querySelectorAll('[data-mf-path]') || [])].filter(isDecor) : groupMembers(key), hide = !els.every(e => e.dataset.psdHidden); setHidden(els, hide);
  const h = q1(`.nx-lg[data-gname="${CSS.escape(key)}"]`), b = h && h.querySelector('[data-geye]'); if (b) b.innerHTML = I(hide ? 'eyeoff' : 'eye');   // the eye flips at once; the rows follow when it is saved
  const inn = h && h.nextElementSibling; if (inn && inn.matches('.nx-lgin')) $$('.nx-ls', inn).forEach(r => eyeRow(r, hide));
  await saveEls(els, ''); }
async function hidePicked() { const got = await pickedEls(1); if (!got) return; const els = got.map(x => x.el), hide = !els.every(e => e.dataset.psdHidden); setHidden(els, hide); await saveEls(els, `${els.length} layers ${hide ? 'hidden' : 'shown'}`); }
async function deletePicked() {
  const got = await pickedEls(1); if (!got) return;
  const fid = selectedFrameId, i = P.spec.frames.findIndex(f => f.id === fid); if (i < 0) return;
  const seg = p => p.slice(p.indexOf('>') + 1).split('.').map(Number);
  const paths = got.map(x => x.el.getAttribute('data-mf-path')).sort((a, b) => { const x = seg(a), y = seg(b); for (let k = 0; k < Math.max(x.length, y.length); k++) { const d = (y[k] ?? -1) - (x[k] ?? -1); if (d) return d; } return 0; });   // the last first: earlier ones keep their place
  const fr = JSON.parse(JSON.stringify(P.spec.frames[i])); let n = 0; paths.forEach(p => { if (applyMfPathDelete(fr, p)) n++; });
  if (!n) { toast('These layers cannot be removed directly', { err: true }); return; }
  P.spec.frames[i] = fr; S.lsel = new Set(); selectedCanvasLayer = null;
  try { P = await api('/api/projects/' + P.id, { method: 'PUT', body: JSON.stringify({ spec: P.spec, note: 'delete ' + n + ' layers ' + fid }) }); bumpFrame(fid); refreshEditCanvas(); renderCanvasLayerList(); toast(`Removed ${n} layers`, { undo: () => undoFrameEdit() }); }
  catch (e) { toast(e.message, { err: true }); }
}
/* order: a layer in front of / behind the one next to it (swaps the two in the frame's markup) */
async function layerOrder(L, dir) {
  const got = await editableEl(L), el = got.el; if (!el) return;
  let sib = dir > 0 ? el.nextElementSibling : el.previousElementSibling;
  while (sib && !sib.hasAttribute('data-mf-path')) sib = dir > 0 ? sib.nextElementSibling : sib.previousElementSibling;
  if (!sib) { toast(dir > 0 ? 'It is already in front' : 'It is already at the back'); return; }
  const pa = el.getAttribute('data-mf-path'), pb = sib.getAttribute('data-mf-path'), oa = el.outerHTML, ob = sib.outerHTML;
  await patchFrameInline({ studio: 'inline', mfPath: pa, outer: ob }); await patchFrameInline({ studio: 'inline', mfPath: pb, outer: oa });
  bumpFrame(selectedFrameId); selectedCanvasLayer = { idx: got.L.idx, mfPath: pb }; refreshEditCanvas();
  toast(dir > 0 ? 'Brought forward' : 'Sent backward', { undo: () => undoFrameEdit() });
}
/* Find groups: LA Studio's own rules (claude/la_group.py plan(), rules "g3" - the ones Layers and Animate a PSD use for loose
   PSDs), worked out here on the frame's layers so a frame grouped in Graphics builds in Animate the way LA Studio would group it.
   The same frame always gives the same groups; no AI decides. Groups a person made are never touched.
     Title: the heading + the bar / plate behind it · Cell: a box and what sits in it; a box holding 2+ things is a Card
     Plate: a box holding a table (2+ lines with 2+ things side by side) stays alone, its lines become Rows
     Panel: a box with 4+ lines of words (not all numbers) and its lines stay loose (each line comes on its own words)
     Bar chart: a bar + its value + its label is one Bar; a column of 3+ texts is the Axis
     Rows: things side by side on one line (60% shared height, < 12% of the width apart or on the same plate);
           5+ texts that are 80% numbers are an Axis; a chain of more than 8 is not grouped
     Frame: plates / boxes holding 2+ rows or cards · Decorations: 2+ small marks with no words
   Left loose: background, grid, kit decoration, plates over 18% of the frame (they build first), lines and arrows. */
const LG = {
  area: b => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]),
  inter: (a, b) => LG.area([Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])]),
  inside: (a, b, f = 0.8) => LG.area(a) > 0 && LG.inter(a, b) >= f * LG.area(a),
  union: bs => [Math.min(...bs.map(b => b[0])), Math.min(...bs.map(b => b[1])), Math.max(...bs.map(b => b[2])), Math.max(...bs.map(b => b[3]))],
  overlap: (a, b, i, j) => { const A = a.box, B = b.box, o = Math.min(A[j], B[j]) - Math.max(A[i], B[i]), s = Math.min(A[j] - A[i], B[j] - B[i]); return s > 0 && o >= 0.6 * s; },
  near: (a, b, W) => Math.max(b.box[0] - a.box[2], a.box[0] - b.box[2]) < 0.12 * W,
  cluster(cells, same) {
    const gs = [];
    [...cells].sort((a, b) => (a.box[1] - b.box[1]) || (a.box[0] - b.box[0])).forEach(c => {
      const hit = gs.filter(g => g.some(x => same(c, x)));
      if (!hit.length) return gs.push([c]);
      hit[0].push(c); hit.slice(1).forEach(g => { hit[0].push(...g); gs.splice(gs.indexOf(g), 1); });
    });
    return gs;
  },
  short: (s, n = 28) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length <= n ? s : s.slice(0, n - 1) + '…'; },
  NUM: /^[₹$€%\d.,\s-]+$/,
};
/* the frame's layers as LA Studio reads a PSD's: box, kind (text / shape / image), role */
function groupUnits(d) {
  const W = d.defaultView.innerWidth, H = d.defaultView.innerHeight, canvas = W * H;
  const rows = (lastCanvasLayers || []).filter(L => L.mfPath && !/^locked:/.test(L.mfPath) && htmlPath(L.mfPath));
  const U = [];
  rows.forEach(L => {
    const el = d.querySelector(`[data-mf-path="${CSS.escape(L.mfPath)}"]`); if (!el || U.some(u => u.el === el)) return;
    if (el.dataset.psdHidden) return;                                        // hidden layers are not pieces
    const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return;
    const sort = layerSort(el), words = String(el.innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (sort === 'box' && !paints(el)) return;      // a wrapper that draws nothing is not a layer in the PSD (what is in it is)
    const own = sort === 'text' && paints(el);      // words on their own coloured box (a pill, a step): in the PSD a shape + its words
    const kind = sort === 'text' && !own ? 'text' : sort === 'picture' ? 'image' : 'shape';
    U.push({ el, L, own, box: [r.left, r.top, r.right, r.bottom], kind, sort, name: sort === 'text' ? words : (el.getAttribute('aria-label') || words || layerKind(L.label).name || sort),
      fixed: !!(el.dataset.psdGroup || el.dataset.psdMerge) });
  });
  /* words inside words (a highlighted word in a heading is a layer of its own): they go wherever the words around them go
     (in the PSD a layer follows the group of the layer it sits in), so they are not pieces of their own here */
  for (let k = U.length - 1; k >= 0; k--) if (U.some(o => o !== U[k] && o.kind === 'text' && o.el.contains(U[k].el))) U.splice(k, 1);
  const texts = U.filter(u => u.kind === 'text');
  U.forEach(u => {
    const cls = (u.el.getAttribute('class') || '') + ' ' + (u.el.id || '') + ' ' + (u.L.label || ''), a = LG.area(u.box);
    if (isDecor(u.el)) u.role = 'decor';
    else if (u.kind === 'image' && /(anchor|presenter|cutout|stand-?in|host)/i.test(cls + ' ' + u.name)) u.role = 'bg';   // the stand-in presenter: never with content
    else if (u.kind !== 'text' && (a >= 0.9 * canvas || /(^|[\s_-])(bg|background|backdrop|texture|grain)([\s_-]|$)/i.test(cls))) u.role = 'bg';
    else if (u.kind !== 'text' && /(^|[\s_-])grid([\s_-]|$)/i.test(cls)) u.role = 'grid';
    else if (u.kind === 'text') u.role = u.el.matches('h1,h2') || /(^|[\s_-])(title|heading|headline)([\s_-]|$)/i.test(cls) ? 'title' : 'text';
    else if (u.sort === 'drawing') { const w = u.box[2] - u.box[0], h = u.box[3] - u.box[1]; u.role = Math.min(w, h) <= 8 || (u.el.querySelector('polyline,line,path') && !u.el.querySelector('rect,circle,ellipse')) ? 'line' : 'box'; }
    else if (u.kind === 'image') {   // a picture with words on it is a plate / pill (a card); a small one with none is an icon
      const holds = texts.some(t => LG.inside(t.box, u.box)) && a < 0.2 * canvas;
      u.role = holds ? 'card' : a < 0.02 * canvas ? 'icon' : 'image';
    } else u.role = 'box';
    if (!['text', 'title'].includes(u.role) && u.role !== 'bg' && a < 0.006 * canvas && !texts.some(t => LG.inside(t.box, u.box, 0.5))) {   // a small loose mark with no words (not on a box): a decoration
      const onBox = U.some(b => b !== u && b.kind !== 'text' && LG.area(b.box) > 2 * a && LG.inside(u.box, b.box, 0.9));
      if (!onBox && u.role !== 'decor') u.role = 'mark';
    }
  });
  /* a bar chart: 3+ boxes standing on one floor (bottoms within 2% of the height), similar widths, different heights */
  const bars = U.filter(u => u.kind !== 'text' && ['box', 'card'].includes(u.role));
  let kind = '';
  for (const b of bars) {
    const same = bars.filter(x => Math.abs(x.box[3] - b.box[3]) <= 0.02 * H && Math.abs((x.box[2] - x.box[0]) - (b.box[2] - b.box[0])) <= 0.15 * (b.box[2] - b.box[0]));
    if (same.length >= 3 && new Set(same.map(x => Math.round((x.box[3] - x.box[1]) / 8))).size >= 2) { kind = 'bar chart'; same.forEach(x => { x.role = 'bar'; }); break; }
  }
  return { U, W, H, kind };
}
function paints(el) {
  const cs = el.ownerDocument.defaultView.getComputedStyle(el), clear = c => !c || c === 'transparent' || /rgba\([^)]*,\s*0\)$/.test(c);
  return !clear(cs.backgroundColor) || (cs.backgroundImage && cs.backgroundImage !== 'none') || (cs.boxShadow && cs.boxShadow !== 'none')
    || ['Top', 'Right', 'Bottom', 'Left'].some(k => parseFloat(cs['border' + k + 'Width']) > 0 && cs['border' + k + 'Style'] !== 'none' && !clear(cs['border' + k + 'Color']))
    || el.matches('img,svg,canvas,video,hr');
}
function planGroups({ U, W, H, kind }) {
  const canvas = W * H, LOOSE = ['bg', 'grid', 'decor', 'badge', 'follow'], BOX = ['card', 'bar', 'box', 'pill', 'column', 'badgeBox'];
  const JUNK = /^Unsupported item/i, isTx = u => ['text', 'title', 'cardText', 'caption'].includes(u.role);
  let live = U.filter(u => !LOOSE.includes(u.role) && u.role !== 'mark' && !JUNK.test(u.name) && LG.area(u.box) > 0 && !u.fixed);
  const frames = new Set(live.filter(u => LG.area(u.box) > 0.18 * canvas && !isTx(u)));     // plates: stay alone, build first
  const boxes = live.filter(u => !frames.has(u) && (BOX.includes(u.role) || (['shape', 'image'].includes(u.kind) && !['text', 'title', 'cardText', 'image', 'icon', 'chartLine', 'line', 'arrow'].includes(u.role))));
  const groups = [], used = new Set();
  const allu = U.filter(u => !['bg', 'grid'].includes(u.role) && !JUNK.test(u.name) && LG.area(u.box) > 0 && !u.fixed);
  const words = allu.filter(u => u.kind === 'text' || isTx(u));
  // Title: the heading (role title, or the top-most words above 22% of the height) and the box / bar / badge that holds it
  const heads = words.filter(u => u.role === 'title').length ? words.filter(u => u.role === 'title') : [...words].sort((a, b) => a.box[1] - b.box[1]).slice(0, 1).filter(u => u.box[1] < 0.22 * H);
  heads.forEach(t => {
    const hold = allu.filter(b => b !== t && !words.includes(b) && !used.has(b) && LG.inside(t.box, b.box, 0.9) && LG.area(b.box) < 0.2 * canvas);
    const marks = hold.length ? allu.filter(m => m !== t && !hold.includes(m) && !used.has(m) && !words.includes(m) && hold.some(h => LG.inside(m.box, h.box, 0.9) && LG.area(m.box) < 0.25 * LG.area(h.box))) : [];   // small marks on the heading's plate
    const ks = [t, ...hold, ...marks]; if (ks.length >= 2) { groups.push(['Title', ks]); ks.forEach(k => used.add(k)); }
  });
  live = live.filter(u => !used.has(u));
  // Cells: each piece that is not a box goes to the smallest box that holds it
  const owner = new Map();
  live.forEach(u => { if (used.has(u) || frames.has(u) || boxes.includes(u)) return;
    const hold = boxes.filter(b => !used.has(b) && LG.inside(u.box, b.box)); if (hold.length) owner.set(u, hold.reduce((m, b) => LG.area(b.box) < LG.area(m.box) ? b : m)); });
  let cells = [];
  boxes.forEach(b => { if (used.has(b)) return; const kids = [...owner].filter(([, o]) => o === b).map(([k]) => k); cells.push({ keys: [b, ...kids], box: b.box, n: kids.length + (b.own ? 1 : 0) }); });   // (a box's own words count as one thing in it)
  live.forEach(u => { if (used.has(u) || frames.has(u) || owner.has(u) || cells.some(c => c.keys[0] === u)) return; if (['chartLine', 'line', 'arrow'].includes(u.role)) return; cells.push({ keys: [u], box: u.box, n: 0 }); });
  const plates = [];
  cells.filter(c => c.n >= 2).forEach(c => {   // a box holding a table: the box alone, its lines become rows
    const kids = c.keys.slice(1).map(k => ({ keys: [k], box: k.box }));
    const lines = LG.cluster(kids, (a, b) => LG.overlap(a, b, 1, 3));
    if (lines.filter(l => l.length >= 2).length >= 2) { cells.splice(cells.indexOf(c), 1); cells.push(...kids.map(x => ({ ...x, n: 0 }))); plates.push(c); }
  });
  const framesB = [...frames].map(u => u.box).concat(plates.map(c => c.box));
  /* a box with 2+ lines of words said at different times (not just numbers: a value, a badge's number) is not one piece:
     the box and its lines stay loose, each line comes in on its own words ("a box holding three bullets is three items") */
  const said = u => isTx(u) && !LG.NUM.test(u.name.trim() || 'x');
  cells.filter(c => c.n >= 2).forEach(c => {
    const tx = c.keys.slice(1).filter(said).length + (c.keys[0].own && !LG.NUM.test(c.keys[0].name.trim() || 'x') ? 1 : 0);
    if (tx >= 2) { cells.splice(cells.indexOf(c), 1); c.keys.forEach(k => used.add(k)); plates.push(c); }
  });
  const label = ks => { const w = ks.filter(k => isTx(k) || k.own); return LG.short(w.length ? w[0].name : ks[0].name) || 'piece'; };
  cells.filter(c => c.n >= 2).forEach(c => {   // a card: its own group
    const nums = c.keys.slice(1).every(k => LG.NUM.test(k.name.trim() || 'x'));
    groups.push([nums && kind.includes('chart') ? 'Chart frame' : 'Card · ' + label(c.keys), c.keys]); c.keys.forEach(k => used.add(k));
  });
  const simple = cells.filter(c => c.n < 2);
  if (kind.includes('bar chart')) {
    const cl = LG.cluster(simple, (a, b) => LG.overlap(a, b, 0, 2));
    cl.forEach(g => { const ks = g.flatMap(c => c.keys); if (ks.length < 2) return;
      const axis = g.length >= 3 && ks.every(k => ['text', 'cardText'].includes(k.role));   // (a column of 3+ texts by a bar chart)
      groups.push([axis ? 'Axis' : 'Bar · ' + label(ks), ks]); ks.forEach(k => used.add(k)); });
  } else {
    const plate = c => framesB.find(f => LG.inside(c.box, f)) || null;
    /* look-alikes side by side (cards, bars, coins, tiles: same width within 10% and same height or a shared top / bottom)
       are separate pieces, never one block */
    const boxy = c => c.keys[0].kind !== 'text' && LG.area(c.box) >= 0.003 * canvas;
    const alike = (a, b) => { const A = a.box, B = b.box, wa = A[2] - A[0], wb = B[2] - B[0], ha = A[3] - A[1], hb = B[3] - B[1];
      return Math.abs(wa - wb) <= 0.1 * Math.max(wa, wb) && (Math.abs(ha - hb) <= 0.1 * Math.max(ha, hb) || Math.abs(A[1] - B[1]) <= 4 || Math.abs(A[3] - B[3]) <= 4); };
    LG.cluster(simple, (a, b) => LG.overlap(a, b, 1, 3) && (LG.near(a, b, W) || (plate(a) && plate(a) === plate(b))) && !(boxy(a) && boxy(b) && alike(a, b))).forEach(g => {
      const ks = [...g].sort((a, b) => a.box[0] - b.box[0]).flatMap(c => c.keys), tx = ks.filter(isTx);
      const short = tx.filter(k => k.name.trim().length <= 8);   // an axis: 6+ short labels (70%+ of its words) with at most 2 other layers
      if (short.length >= 6 && short.length >= 0.7 * tx.length && ks.length - tx.length <= 2) { groups.push(['Axis', ks]); ks.forEach(k => used.add(k)); return; }
      if (g.length > 8) return;                     // a long chain (bars, coins, dots): each keeps its own place in the cascade
      if (g.length >= 2 || ks.length >= 2) { groups.push(['Row · ' + label(ks), ks]); ks.forEach(k => used.add(k)); }
    });
  }
  if (groups.length && !groups.some(g => g[0] === 'Title')) {   // no heading found: the top-most row of one box + one text high up is it
    const top = groups.reduce((m, g) => Math.min(...g[1].map(k => k.box[1])) < Math.min(...m[1].map(k => k.box[1])) ? g : m);
    const tx = top[1].filter(k => ['text', 'cardText', 'title'].includes(k.role));
    if (top[0].startsWith('Row') && tx.length === 1 && top[1].length === 2 && Math.min(...top[1].map(k => k.box[1])) < 0.2 * H) top[0] = 'Title';
  }
  // the frame: plates / boxes / lines holding 2+ rows or cards - one group, built before them
  const inner = groups.filter(g => /^(Row|Card|Bar|Axis)/.test(g[0])).map(g => LG.union(g[1].map(k => k.box)));
  const fr = allu.filter(u => !used.has(u) && !words.includes(u) && u.role !== 'decor' && inner.length && inner.filter(b => LG.inside(b, u.box, 0.9)).length >= 2);
  if (fr.length >= 2) { groups.push([kind.includes('chart') ? 'Chart frame' : 'Table frame', fr]); fr.forEach(k => used.add(k)); }
  // decorations: the little marks with no words (the kit's own decoration is already one group)
  const deco = U.filter(u => !used.has(u) && !u.fixed && (u.role === 'mark' || u.role === 'badge') && !words.some(w => w !== u && LG.inside(w.box, u.box, 0.9)));
  if (deco.length >= 2) { groups.push(['Decorations', deco]); deco.forEach(k => used.add(k)); }
  return groups.filter(g => g[1].length >= 2);
}

async function findGroups() {
  const cur = () => (lastCanvasLayers || []).filter(L => L.mfPath && !/^locked:/.test(L.mfPath));
  if (!cur().some(L => htmlPath(L.mfPath)) && cur().length) { const k = cur()[0]; await editableEl({ idx: k.idx, mfPath: k.mfPath, key: k.idx + '|' + k.mfPath }); }   // a frame the kit drew is made editable first (one that has its own markup keeps the kit's decoration as it is)
  const d = frameDoc(); if (!d) return;
  const plan = planGroups(groupUnits(d));
  if (!plan.length) { toast('No groups found: pick layers (⌘-click) and Group them'); return; }
  const have = new Set([...d.querySelectorAll('[data-psd-group]')].map(e => e.dataset.psdGroup)), seen = {};
  const els = [];
  plan.forEach(([n, us]) => {
    let nm = String(n).replace(/\//g, '∕'); seen[nm] = (seen[nm] || 0) + 1; if (seen[nm] > 1) nm += ' ' + seen[nm];
    let k = 2; const base = nm; while (have.has(nm)) nm = `${base} ${k++}`; have.add(nm);
    us.forEach(u => { u.el.dataset.psdGroup = nm; els.push(u.el); });
  });
  await saveEls(els, `Found ${plan.length} group${plan.length === 1 ? '' : 's'} (${els.length} layers): ${plan.slice(0, 3).map(g => g[0].split(' · ')[0]).join(', ')}${plan.length > 3 ? '…' : ''}`);
}
/* a frame the kit draws (its blocks are whole layers; its decorations stay put) - not yet a fixed design */
function kitDrawn() { const L = (lastCanvasLayers || []).filter(x => x.mfPath && !/^locked:background/.test(x.mfPath)); return L.length > 0 && !L.some(x => htmlPath(x.mfPath)); }
async function splitLayers() {
  const fid = selectedFrameId; if (!fid || !kitDrawn()) return;
  await frameStateCall(fid, 'detach', 'Split into layers: every part can be moved and grouped now (undo to go back)');
}
function layerToolsHTML() {
  const c = clipGet();
  return `<div class="nx-ltools"><button class="nx-btn ghost" data-addtext data-tip="Add a new text layer to this frame">${I('addtext')}Add text</button><button class="nx-btn ghost" data-lfind data-tip="Group the layers the way LA Studio does: the heading with its bar, each card, each row, each bar with its labels">${I('find')}Find groups</button>${kitDrawn() ? `<button class="nx-btn ghost" data-lsplit data-tip="Every part of the kit's blocks (a card's picture and words, a table's rows, the background decorations) becomes a layer of its own that can be moved and grouped. The frame becomes a fixed design.">${I('ungroup')}Split into layers</button>` : ''}</div>`;
}
function copyLayer(L) {
  const fr = P?.spec?.frames?.find(f => f.id === selectedFrameId); if (!fr || !L) return;
  const fno = studioFrames().findIndex(f => f.id === fr.id) + 1;
  let arr = null, value;
  const m = /^(items|els|layers)\.(\d+)$/.exec(L.mfPath || '');
  if (m && Array.isArray(fr[m[1]])) { arr = m[1]; value = fr[arr][+m[2]]; }
  else if (!L.mfPath && L.idx >= 0) { arr = ['items', 'els', 'layers'].find(k => Array.isArray(fr[k])); value = arr ? fr[arr][L.idx] : undefined; }
  else if (L.mfPath) value = pathGet(fr, L.mfPath);
  let html = '', text = '';
  try {
    const d = q1('#canvasEditFrame')?.contentDocument;
    const el = d && (L.mfPath ? d.querySelector(`[data-mf-path="${CSS.escape(L.mfPath)}"],[data-mf-drag="${CSS.escape(L.mfPath)}"]`) : d.querySelector(`[data-spec-idx="${L.idx}"]`));
    if (el) { html = el.outerHTML.slice(0, 8000); text = (el.innerText || '').trim().slice(0, 600); var outer = standaloneOuter(el); }
  } catch (_) {}
  const label = (L.label || '').replace(/^[^·]*·\s*/, '').trim() || 'layer';
  ls.set(CLIP_KEY, { theme: P.theme, pid: P.id, fid: fr.id, fno, label, arr, value: value === undefined ? null : JSON.parse(JSON.stringify(value)), html, text, outer: typeof outer === 'string' ? outer : '', ts: Date.now() });
  try { navigator.clipboard?.writeText?.(`[Graphics layer] ${label}`).catch(() => {}); } catch (_) {}
  renderCanvasLayerList();
  toast(`Copied "${label.slice(0, 40)}". Open another frame and paste (⌘V).`);
}
/* a layer as it looks on the canvas, on its own: placed where it stands, with the look it takes from the frame written on it */
function standaloneOuter(el) {
  if (el.ownerSVGElement && el.tagName.toLowerCase() !== 'svg') return svgOuter(el);   // a shape inside an SVG design: it only draws inside an <svg>
  const w = el.ownerDocument.defaultView, cs = w.getComputedStyle(el), r = el.getBoundingClientRect(), c = el.cloneNode(true);
  const keep = ['font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing', 'text-transform', 'text-align', 'color', 'background-color', 'background-image', 'background-size', 'background-position', 'border', 'border-radius', 'box-shadow', 'padding', 'opacity', 'white-space', 'display', 'align-items', 'justify-content', 'gap'];
  const st = keep.map(k => { const v = cs.getPropertyValue(k); return v && !/^(normal|none|auto|0px|rgba\(0, 0, 0, 0\))$/.test(v) || ['font-family', 'font-size', 'color'].includes(k) ? `${k}:${v}` : ''; }).filter(Boolean).join(';');
  c.setAttribute('style', `${st};position:absolute;left:${Math.round(r.left)}px;top:${Math.round(r.top)}px;width:${Math.round(r.width)}px;min-height:${Math.round(r.height)}px;margin:0;box-sizing:border-box;transform:none`);
  try { cleanStudioMarkup(c); } catch (_) {}
  c.classList.remove('studio-editable', 'studio-dragging');
  ['data-mf-path', 'data-spec-idx', 'data-studio-locked', 'data-layer-type', 'data-layer-label', 'data-mf-tagged', 'data-psd-group', 'data-psd-merge', 'data-html-block'].forEach(a => c.removeAttribute(a));
  return c.outerHTML.slice(0, 60000);
}
/* a part of an SVG design (a rect, a path, a group with its text) on its own: its own small <svg> where it stood, cropped to it,
   with the look its classes gave it written on every shape, and the gradients / clips / filters it uses (renamed, so they
   never clash with the frame it is pasted into) */
function svgOuter(el) {
  const w = el.ownerDocument.defaultView, svg = el.ownerSVGElement, NS = 'http://www.w3.org/2000/svg';
  const r = el.getBoundingClientRect(), inv = svg.getScreenCTM().inverse();
  const pt = (x, y) => { const p = svg.createSVGPoint(); p.x = x; p.y = y; return p.matrixTransform(inv); };
  const a = pt(r.left, r.top), b = pt(r.right, r.bottom);
  const vx = Math.min(a.x, b.x), vy = Math.min(a.y, b.y), vw = Math.max(1, Math.abs(b.x - a.x)), vh = Math.max(1, Math.abs(b.y - a.y));
  const PROPS = ['fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'opacity', 'font-family', 'font-size', 'font-weight', 'font-style', 'letter-spacing', 'text-anchor', 'dominant-baseline', 'filter', 'clip-path', 'mask'];
  const c = el.cloneNode(true), src = [el, ...el.querySelectorAll('*')], dst = [c, ...c.querySelectorAll('*')];
  src.forEach((n, i) => { const d = dst[i]; if (!d || !d.setAttribute) return; const cs = w.getComputedStyle(n);
    d.setAttribute('style', PROPS.map(k => { const v = cs.getPropertyValue(k); return v && v !== 'none' && v !== 'normal' || k === 'fill' ? `${k}:${v.replace(/url\(\s*["']([^"']*)["']\s*\)/g, 'url($1)')}` : ''; }).filter(Boolean).join(';') + (n.getAttribute('style') ? ';' + n.getAttribute('style') : ''));
    d.removeAttribute('class'); });
  // where it sits: the transforms of the groups around it
  const m = (svg.getScreenCTM().inverse()).multiply(el.parentNode.getScreenCTM ? el.parentNode.getScreenCTM() : svg.getScreenCTM());
  const g = document.createElementNS(NS, 'g'); g.setAttribute('transform', `matrix(${m.a},${m.b},${m.c},${m.d},${m.e},${m.f})`); g.appendChild(c);
  // the defs it points at (url(#id) / href="#id"), and what those point at in turn
  const sfx = '_p' + Date.now().toString(36), want = new Set(), defs = document.createElementNS(NS, 'defs');
  const refs = t => { (String(t).match(/url\(\s*["']?#([^"')\s]+)/g) || []).forEach(u => want.add(u.replace(/^url\(\s*["']?#/, ''))); (String(t).match(/href="#([^"]+)"/g) || []).forEach(u => want.add(u.slice(7, -1))); };
  refs(g.outerHTML);
  const done = new Set();
  for (let guard = 0; guard < 50 && [...want].some(id => !done.has(id)); guard++) {
    [...want].filter(id => !done.has(id)).forEach(id => { done.add(id); const d = svg.ownerDocument.getElementById(id); if (!d) return; const k = d.cloneNode(true); defs.appendChild(k); refs(k.outerHTML); });
  }
  const out = document.createElementNS(NS, 'svg');
  out.setAttribute('xmlns', NS); out.setAttribute('viewBox', `${vx} ${vy} ${vw} ${vh}`); out.setAttribute('preserveAspectRatio', 'none'); out.setAttribute('overflow', 'visible');
  out.setAttribute('style', `position:absolute;left:${Math.round(r.left)}px;top:${Math.round(r.top)}px;width:${Math.round(r.width)}px;height:${Math.round(r.height)}px;margin:0;overflow:visible`);
  if (defs.childNodes.length) out.appendChild(defs); out.appendChild(g);
  let html = out.outerHTML;
  done.forEach(id => { const e = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); html = html.replace(new RegExp(`id="${e}"`, 'g'), `id="${id}${sfx}"`).replace(new RegExp(`#${e}(?=["')\s])`, 'g'), `#${id}${sfx}`); });
  try { const t = document.createElement('div'); t.innerHTML = html; cleanStudioMarkup(t.firstElementChild); t.firstElementChild.querySelectorAll('*').forEach(n => ['data-mf-path', 'data-spec-idx', 'data-studio-locked', 'data-layer-type', 'data-layer-label', 'data-psd-group', 'data-psd-merge', 'data-psd-name'].forEach(x => n.removeAttribute(x))); html = t.innerHTML; } catch (_) {}
  return html.slice(0, 200000);
}
/* paste: the copied layer goes into this frame as it looked, at once (no AI); a frame the kit drew is made editable first */
async function pasteOuter(c, fid) {
  let fi = P.spec.frames.findIndex(f => f.id === fid); if (fi < 0) return false;
  if (!P.spec.frames[fi].page) { await frameStateCall(fid, 'detach', 'This frame is a fixed design now: every layer can be edited'); fi = P.spec.frames.findIndex(f => f.id === fid); if (!P.spec.frames[fi]?.page) return false; }
  const target = P.spec.frames[fi], same = c.fid === fid && c.pid === P.id;
  let outer = c.outer;
  if (same) outer = outer.replace(/left:(-?\d+)px;top:(-?\d+)px/, (m, x, y) => `left:${+x + 30}px;top:${+y + 30}px`);   // pasted into its own frame: a little off, so both show
  const page = String(target.page), at = page.lastIndexOf('</body>');
  const nf = { ...target, page: at >= 0 ? page.slice(0, at) + outer + page.slice(at) : page + outer };
  await putFrames({ [fid]: nf }, `paste ${c.label} into ${fid}`);
  const h = frameHist[fid] = frameHist[fid] || []; h.push(JSON.stringify(target)); if (h.length > FRAME_UNDO_MAX) h.shift(); renderUndoBar();
  return true;
}
async function pasteLayer() {
  const c = clipGet(), fid = selectedFrameId; if (!c || !fid || !P?.spec) return;
  const fi = P.spec.frames.findIndex(f => f.id === fid); if (fi < 0) return;
  const target = P.spec.frames[fi], fno = fi + 1;
  if (c.theme === P.theme && c.arr && c.value && Array.isArray(target[c.arr])) {   // same kit: an exact copy, instantly
    const v = JSON.parse(JSON.stringify(c.value));
    if (c.fid === fid && c.pid === P.id) ['x', 'y', 'cx', 'cy'].forEach(k => { if (typeof v[k] === 'number') v[k] += 30; });
    const nf = { ...target, [c.arr]: [...target[c.arr], v] };
    try { await putFrames({ [fid]: nf }, `paste ${c.label} into ${fid}`); } catch (e) { return toast(e.message || String(e), { err: true }); }
    const h = frameHist[fid] = frameHist[fid] || []; h.push(JSON.stringify(target)); if (h.length > FRAME_UNDO_MAX) h.shift(); renderUndoBar();
    return toast(`Pasted "${c.label.slice(0, 40)}" into frame ${fno}`, { undo: () => undoFrameEdit() });
  }
  if (c.outer) {                                 // any other layer: as it looked, no AI
    try { if (await pasteOuter(c, fid)) return toast(`Pasted "${c.label.slice(0, 40)}" into frame ${fno}`, { undo: () => undoFrameEdit() }); }
    catch (e) { return toast(e.message || String(e), { err: true }); }
  }
  // (an older copy, made before layers were copied as they look): Claude adds it in this kit's style
  const what = c.value != null ? JSON.stringify(c.value).slice(0, 6000) : c.html || c.text;
  toast(`Pasting "${c.label.slice(0, 40)}" into frame ${fno}…`);
  const r = await askFrame(fid, `Add this element, copied from frame ${c.fno}, to this frame. Keep its words, numbers and look exactly; place it where it fits without covering other content, at a similar position if there is room.\nElement: ${what}`, { quiet: true });
  if (r?.ok) toast(`Pasted "${c.label.slice(0, 40)}" into frame ${fno}`, { undo: () => undoFrameEdit() }); else if (r) toast(r.error || 'Paste did not work', { err: true });
}
/* a new text layer written straight into the frame, in the style of the frame's own text (the largest for a heading, the most common for
   body, the smallest for a note): no AI, so it shows at once */
async function addTextDirect(fid, tx, where, size) {
  const d = selectedFrameId === fid && frameDoc(); if (!d || !d.body) return false;
  const w = d.defaultView, W = w.innerWidth || 1920, H = w.innerHeight || 1080;
  const texts = [...d.body.querySelectorAll('*')].filter(el => { if (el.closest('#studio-overlay,.studio-chip,svg,script,style')) return false;
    if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) return false; const r = el.getBoundingClientRect(), cs = w.getComputedStyle(el);
    return r.width > 4 && r.height > 4 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.2; }).map(el => ({ el, cs: w.getComputedStyle(el), fs: parseFloat(w.getComputedStyle(el).fontSize) || 0 }));
  if (!texts.length) return false;
  const bySize = [...texts].sort((a, b) => a.fs - b.fs), count = {}; texts.forEach(t => { count[t.fs] = (count[t.fs] || 0) + (t.el.textContent || '').length; });
  const common = +Object.keys(count).sort((a, b) => count[b] - count[a])[0];
  const pick = size === 'heading' ? bySize[bySize.length - 1] : size === 'small' ? (bySize.find(t => t.fs >= 14) || bySize[0]) : (texts.find(t => t.fs === common) || bySize[Math.floor(bySize.length / 2)]);
  const cs = pick.cs, fs = Math.round(size === 'heading' ? Math.max(pick.fs, 44) : size === 'small' ? Math.min(Math.max(pick.fs, 16), 28) : Math.max(Math.min(pick.fs, 44), 20));
  const top = Math.round(H * ({ top: 0.08, middle: 0.44, bottom: 0.8 }[where] || 0.8)), left = Math.round(W * 0.08);
  const style = `position:absolute;left:${left}px;top:${top}px;width:${Math.round(W * 0.84)}px;margin:0;box-sizing:border-box;font-family:${cs.fontFamily};font-size:${fs}px;font-weight:${size === 'heading' ? Math.max(600, +cs.fontWeight || 600) : cs.fontWeight};line-height:1.25;letter-spacing:${cs.letterSpacing};color:${cs.color};text-align:${where === 'middle' ? 'center' : 'left'};white-space:pre-wrap;z-index:5`;
  const outer = `<div style="${style.replace(/"/g, "'")}">${E(tx)}</div>`;
  return pasteOuter({ outer, fid: null, pid: P.id, label: 'Text' }, fid);
}
function addTextWin(prefill = '') {
  const fid = selectedFrameId, fno = studioFrames().findIndex(f => f.id === fid) + 1; if (!fid) return;
  let where = 'bottom', size = 'body';
  const segs = (k, opts, v) => `<div class="nx-seg" data-g="${k}">${opts.map(([a, b]) => `<button type="button" class="${a === v ? 'on' : ''}" data-v="${a}">${b}</button>`).join('')}</div>`;
  const w = win({
    title: 'Add text', sub: `Frame ${fno}`, ok: 'Add text',
    body: `<span class="nx-lab">Text</span><textarea class="nx-field" id="nxAddTx" style="min-height:84px">${E(prefill)}</textarea>
      <div class="nx-addrow"><div><span class="nx-lab">Where</span>${segs('where', [['top', 'Top'], ['middle', 'Middle'], ['bottom', 'Bottom']], where)}</div>
      <div><span class="nx-lab">Style</span>${segs('size', [['heading', 'Heading'], ['body', 'Body'], ['small', 'Small note']], size)}</div></div>
      <p class="nx-wp" style="margin:12px 0 0">The text is added in this kit's style; it can be moved, resized and edited like any layer.</p>`,
    onOk: async m => {
      const tx = m.querySelector('#nxAddTx').value.trim(); if (!tx) { m.querySelector('#nxAddTx').focus(); return false; }
      setTimeout(async () => {
        try { if (await addTextDirect(fid, tx, where, size)) { toast(`Text added to frame ${fno}`, { undo: () => undoFrameEdit() }); return; } } catch (_) {}   // straight into the frame (a second, no AI); AI only if that can't be done
        const st = { heading: 'as a heading (large, bold)', body: 'as body text', small: 'as a small note / caption' }[size];
        const r = await askFrame(fid, `Add ONE new text layer with exactly this text: "${tx}". Put it at the ${where} of the frame, ${st}, in this kit's text style, without moving or covering the other layers. Change nothing else.`, { quiet: true });
        if (r?.ok) toast(`Text added to frame ${fno}`, { undo: () => undoFrameEdit() }); else if (r) toast(r.error || 'Adding the text did not work', { err: true });
      }, 0);
    },
  });
  w.el.querySelector('.nx-wb').addEventListener('click', e => {
    const b = e.target.closest('.nx-seg button'); if (!b) return;
    const g = b.parentElement.dataset.g; b.parentElement.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    if (g === 'where') where = b.dataset.v; else size = b.dataset.v;
  });
}
function setTab(k) {
  S.etab = k;
  const map = { layers: '#secLayers', prompt: '#secEdit', anchor: '#secAnchor' };
  Object.entries(map).forEach(([n, sel]) => { const d = q1(sel); if (d) { d.classList.toggle('nx-on', n === k); d.open = n === k; } });
  $$('.nx-etabs [data-etab]').forEach(b => b.classList.toggle('on', b.dataset.etab === k));
  if (k === 'prompt') setTimeout(() => q1('#editFrameAsk')?.focus(), 20);
}
/* edit mode: the video's script beside the frame, this frame's lines first in view; click a line to copy it */
async function scriptTab() {
  const box = q1('#nxSecScript'); if (!box || !P) return;
  if (!scriptOn() && pdfOn() && !(S.pdfLines?.pid === P.id)) { box.innerHTML = '<div class="nx-escr-e">Loading the storyboard…</div>'; await tkPdfLoad(); }
  if (!scriptOn() && !episodeTranscript?.segments && P.has_episode_transcript) { try { episodeTranscript = await api(`/api/projects/${P.id}/episode-transcript`); } catch (_) {} }
  /* the same list as the frames screen: each frame with its lines, toolkit tags, lines with no frame; this frame highlighted */
  const its = items(), G = groups(its), si = Math.max(0, its.findIndex(x => x.f && x.f.id === selectedFrameId));
  const nLines = G.list.reduce((n, g) => n + g.lines.length, 0);
  const ht = q1('#nxEColT'), hn = q1('#nxEColN');
  if (ht) ht.textContent = G.kind === 'transcript' ? 'VO transcript' : G.kind === 'script' ? 'Voiceover script' : 'Storyboard';
  if (hn) hn.textContent = `${nLines} lines · ${its.length} frames`;
  if (!G.list.length) { box.innerHTML = '<div class="nx-escr-e">This video has no script, voice-over or storyboard text yet.</div>'; return; }
  const ver = id => frameVer[id] || 0;
  const thumb = x => x.f ? `<img loading="lazy" alt="" src="${thumbUrl(P.id, x.f.id, ver(x.f.id) + '_' + Math.round(P.updated_at || 0), 160)}" onerror="this.style.visibility='hidden'">` : '';
  const grp = (g, i) => { if (g.x.todo) return tkTodoHTML(g); if (G.tk) i = its.indexOf(g.x); const x = g.x, on = i === si;
    return `<div class="nx-grp${on ? ' on' : ''}${x.ph ? ' todo' : ''}${x.f?.tk_from ? ' nx-tkf' : ''}" ${x.f ? `data-efr="${E(x.f.id)}"` : ''}><div class="nx-gh"><span class="nx-gth${x.ph ? ' nx-shim' : ''}">${thumb(x)}</span><b>${E(frameName(x.f, x.i + 1))}</b>${x.ph ? '<span class="nx-gt dash">To generate</span>' : `<span class="nx-gt">${E(frameType(x.f))}${x.f.tk_from ? ' · <em>Toolkit</em>' : ''}</span>`}</div>${g.lines.map(l => `<p class="nx-ln" data-sline title="Click to copy"><time>${l.t != null ? mmss(l.t) : ''}</time><span>${E(l.text)}</span></p>`).join('')}</div>`; };
  box.innerHTML = `<div class="nx-lines nx-elines">${G.list.map(grp).join('')}</div>`;
  box.querySelector('.nx-grp.on')?.scrollIntoView({ block: 'start' });
}
function decorateEdit() {
  const app = q1('#editModeApp'); if (!app) return;
  /* a toolkit template is edited by its layers only: no script list (the strip below has the templates), no
     Regenerate, no Prompt / Anchor */
  const tk = isTkProject(); app.classList.toggle('nx-tkedit', tk);
  if (tk && S.etab && S.etab !== 'layers') setTimeout(() => setTab('layers'), 0);
  const top = app.querySelector('.edit-mode-top');
  let ui = top.querySelector('.nx-ui');
  if (!ui) { ui = document.createElement('div'); ui.className = 'nx-ui'; ui.style.cssText = 'display:flex;align-items:center;gap:12px;flex:1;min-width:0'; top.appendChild(ui); }
  editTopBar();
  const center = app.querySelector('.edit-mode-center');
  if (!center.querySelector('.nx-etools')) {
    const tb = document.createElement('div'); tb.className = 'nx-etools nx-ui';
    tb.innerHTML = `<div class="nx-tools"><button class="nx-ib" id="nxEUndo" data-tip="Undo">${I('undo')}</button><button class="nx-ib" id="nxERedo" data-tip="Redo">${I('redo')}</button><button class="nx-ttx" id="nxEReset" data-tip="Frame will revert to its original state." disabled>${I('reset')}Reset</button><span class="sep"></span><button class="nx-btn dark" id="nxERegen" data-tip="Make this frame again from scratch, optionally with a note">${I('regen')}Regenerate</button><span class="sep"></span><button class="nx-ib" data-ez="-1" data-tip="Zoom out">${I('minus')}</button><button class="fit" data-ez="0" data-tip="Fit the frame">Fit</button><button class="nx-ib" data-ez="1" data-tip="Zoom in">${I('plus')}</button></div>`;
    center.insertBefore(tb, center.firstChild);
    const cap = document.createElement('div'); cap.className = 'nx-ecap nx-ui'; cap.id = 'nxECap';
    const hint = document.createElement('div'); hint.className = 'nx-ehint nx-ui'; hint.textContent = 'Drag to move · drag the corner to resize · double-click text to change it';
    center.appendChild(cap); center.appendChild(hint);
    tb.onclick = e => {
      if (e.target.closest('#nxEUndo')) return undoFrameEdit();
      if (e.target.closest('#nxERedo')) return redoFrameEdit();
      if (e.target.closest('#nxERegen')) return regenWin();
      if (e.target.closest('#nxEReset')) return resetFrame();
      const z = e.target.closest('[data-ez]'); if (z) { const d = +z.dataset.ez; if (!d) window.nxPan = { x: 0, y: 0 }; window.nxZoom = d ? Math.max(0.4, Math.min(4, (window.nxZoom || 1) * (d > 0 ? 1.2 : 1 / 1.2))) : 1; fitCanvasEdit(); }
    };
  }
  const side = app.querySelector('.edit-mode-side');
  if (!side.querySelector('.nx-etabs')) {
    const tabs = document.createElement('div'); tabs.className = 'nx-etabs nx-ui';
    tabs.innerHTML = `<button data-etab="layers">Layers <span class="nx-cnt">0</span></button><button data-etab="prompt">Prompt</button><button data-etab="anchor" id="nxTabAnc">Anchor</button>`;
    side.insertBefore(tabs, side.firstChild);
    /* the script / storyboard stays on the left, as on the frames screen (the frame's lines highlighted) */
    const col = document.createElement('div'); col.className = 'nx-ecol nx-ui'; col.innerHTML = `<div class="nx-ecol-h"><b id="nxEColT">Script</b><small id="nxEColN"></small></div>`;
    const sc = document.createElement('div'); sc.id = 'nxSecScript'; sc.className = 'nx-escr nx-ui'; col.appendChild(sc);
    app.querySelector('.edit-mode-grid').prepend(col);
    sc.onclick = e => { const r = e.target.closest('[data-sline]'); const fr = e.target.closest('[data-efr]');
      if (!r) { if (fr && fr.dataset.efr !== selectedFrameId) selectEditFrame(fr.dataset.efr); return; }   // a frame's heading opens that frame here
      const tx = r.querySelector('span').innerText; navigator.clipboard?.writeText(tx).then(() => toast('Line copied. Paste it into a text box.'), () => toast('Could not copy', { err: true })); };
    tabs.onclick = e => { const b = e.target.closest('[data-etab]'); if (b) setTab(b.dataset.etab); };
    const look = q1('#editLookBlock'), body = q1('#secEdit .side-sec-body'); if (look && body) body.appendChild(look);
    const ask = q1('#editFrameAsk');
    if (ask) {
      ask.rows = 1; ask.placeholder = 'Ask for a change to this frame';
      const grow = () => { ask.style.height = 'auto'; ask.style.height = Math.min(ask.scrollHeight, 110) + 'px'; const sb = q1('#frameChatSend'); if (sb) sb.disabled = !ask.value.trim() && !q1('#editRef')?.files?.length; };
      ask.addEventListener('input', grow); setTimeout(grow, 0);
      q1('#editRef')?.addEventListener('change', grow);
      const at = q1('.fchat-attach'); if (at) { at.removeAttribute('title'); at.dataset.tip = 'Attach a picture to swap one in'; at.classList.add('tip-up'); }
      const sb = q1('#frameChatSend'); if (sb) { sb.setAttribute('aria-label', 'Send'); sb.dataset.tip = 'Send'; sb.classList.add('tip-up'); }
      ask.placeholder = 'Ask for a change to this frame (paste or drop a picture too)';
      ask.addEventListener('paste', e => { const f = [...(e.clipboardData?.files || [])].find(x => /^image\//.test(x.type)); if (f) { e.preventDefault(); attachToChat(f); } });
      const box = ask.closest('.fchat-box') || ask.parentElement;
      box.addEventListener('dragover', e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); box.classList.add('drag'); } });
      box.addEventListener('dragleave', () => box.classList.remove('drag'));
      box.addEventListener('drop', e => { box.classList.remove('drag'); const f = [...(e.dataTransfer?.files || [])].find(x => /^image\//.test(x.type)); if (f) { e.preventDefault(); e.stopPropagation(); attachToChat(f); } });
      q1('#editRef')?.addEventListener('change', () => setTimeout(refThumb, 0));
    }
  }
  bindLayerPanel();
  const cf = q1('#canvasEditFrame');
  if (cf && !cf._nx) { cf._nx = true; const inject = () => { try { const d = cf.contentDocument; if (!d || d.getElementById('nxEditCss')) return; const s = d.createElement('style'); s.id = 'nxEditCss'; s.textContent = '.studio-edit-mode [data-spec-idx],.studio-edit-mode [data-mf-path],.studio-edit-mode [data-mf-drag]{outline:0!important}.studio-edit-mode [data-spec-idx]:hover,.studio-edit-mode [data-mf-path]:hover,.studio-edit-mode [data-mf-drag]:hover{outline:1px solid rgba(91,91,214,.55)!important;outline-offset:2px}.studio-inline-edit{outline:0!important}.studio-inline-edit:focus{outline:1.5px solid #5B5BD6!important}'; d.head.appendChild(s); } catch (_) {} }; cf.addEventListener('load', inject); inject(); }
  setTab(S.etab && S.etab !== 'anchor' ? S.etab : 'prompt');
  ancTabVisible();
}
function editTopBar() {
  const ui = q1('#editModeApp .edit-mode-top .nx-ui'); if (!ui || !P) return;
  const fs = studioFrames(), i = fs.findIndex(f => f.id === selectedFrameId);
  const c = chOfP();
  const crumb = inProject() ? `<div class="nx-crumb"><button data-eback2>Frames</button>${I('chev')}<b>${E(frameName(fs[i], i + 1))}</b></div>`
    : `<div class="nx-crumb"><button data-ehome>Graphics</button>${I('chev')}<button data-ech style="display:inline-flex;align-items:center;gap:6px"><span class="nx-mark">${LOGO[c.id]}</span>${c.name}</button>${I('chev')}<button data-eback2>${E(P.name)}</button>${I('chev')}<b>${E(frameName(fs[i], i + 1))}</b></div>`;
  ui.innerHTML = `<button class="nx-round" data-eback aria-label="Back to the frames" data-tip="Back to the frames">${I('back')}</button>${crumb}<span class="nx-sp"></span><button class="nx-btn ghost" data-resetall data-tip="Every frame will revert to its original state.">${I('reset')}Reset all</button>${exportSplit()}${EMBED ? `<div class="nx-split"><button class="nx-btn primary" id="laSendEd" data-edsend data-tip="${toAnimate() ? 'This frame goes to Animate as a layered PSD, with its groups' : 'LA Studio turns this frame into a layered PSD'}" class="tip-l">${SEND()}</button><button class="nx-btn primary car" data-edsendmenu aria-label="${SEND()}: more frames" data-tip="More frames" class="tip-l">${I('down')}</button></div>` : ''}`;
  ui.onclick = e => {
    const t = e.target;
    if (t.closest('[data-eback],[data-eback2]')) return exitEditMode();
    if (t.closest('[data-ehome]')) return goHomeNx();
    if (t.closest('[data-ech]')) { const id = chOfP().id; exitEditMode().then(() => openChannel(id)); return; }
    if (t.closest('[data-expall]')) return exp();
    if (t.closest('[data-expmenu]')) return menu(t.closest('[data-expmenu]'), [{ label: 'Export this frame', icon: 'frame', run: () => expFrame() }, { label: 'Export all frames', icon: 'frames', run: () => exp() }, { label: 'Export storyboard CSV', icon: 'download', run: () => downloadStoryboardCsv() }, ...(isZoProduct(P.theme) ? [{ label: 'Export all as layered files (Bulletin)', icon: 'frames', run: () => exp({ bulletin: true }) }] : [])]);
    if (t.closest('[data-resetall]')) return resetAll();
    if (t.closest('[data-edsend]')) return edSend([String(selectedFrameId)]);
    if (t.closest('[data-edsendmenu]')) return menu(t.closest('[data-edsendmenu]'), [{ label: 'Send this frame', icon: 'frame', run: () => edSend([String(selectedFrameId)]) }, { label: 'Send every changed frame', icon: 'frames', run: () => edSend() }]);
  };
}
/* Send to Animate from inside Edit layers: waits for the layer changes (groups, order, names) to be saved first */
async function edSend(only) { try { await layerQueue.p; } catch (_) {} return makeLayers(only); }
function editCaption() {
  const cap = q1('#nxECap'); if (!cap || !P) return;
  const fs = studioFrames(), i = fs.findIndex(f => f.id === selectedFrameId); if (i < 0) { cap.innerHTML = ''; return; }
  const G = groups(fs.map((f, k) => ({ f, i: k }))), tm = frameTimes(G.list)[i] || {};
  cap.innerHTML = `<b class="nx-fname" data-frename="${E(fs[i].id)}" data-tip="Double-click to rename">${E(frameName(fs[i], i + 1))}</b><button class="nx-ib sm nx-fren" data-frename="${E(fs[i].id)}" aria-label="Rename frame" data-tip="Rename this frame">${I('pencil')}</button><span>${[tm.s != null ? `${mmss(tm.s)}${tm.e != null ? '–' + mmss(tm.e) : ''}` : '', frameType(fs[i])].filter(Boolean).join(' · ')}</span>`;
}
function stripDecor() {
  const el = q1('#editFrameStrip'); if (!el || !P) return;
  const fs = studioFrames();
  const G = groups(fs.map((f, k) => ({ f, i: k }))), times = frameTimes(G.list);
  $$('.edit-frame-thumb', el).forEach(t => {
    const i = fs.findIndex(f => f.id === t.dataset.fid), lab = t.querySelector('.mini-label');
    if (lab && i >= 0) { lab.textContent = String(i + 1); t.title = `Frame ${i + 1}${times[i]?.s != null ? ' · ' + mmss(times[i].s) : ''}`; }
  });
  if (!el.querySelector('.nx-elh')) { const h = document.createElement('div'); h.className = 'nx-elh nx-ui'; el.insertBefore(h, el.firstChild); }
  el.querySelector('.nx-elh').innerHTML = `<b>Frames</b><small>${fs.findIndex(f => f.id === selectedFrameId) + 1} of ${fs.length}</small>`;
}
function regenWin() {
  const fs = studioFrames(), i = fs.findIndex(f => f.id === selectedFrameId), fid = selectedFrameId; if (i < 0) return;
  win({
    title: `Regenerate frame ${i + 1}`, sub: 'optional', ok: 'Regenerate', text: 'Makes this frame again from scratch. Regenerating will replace all layers and discard your edits to this frame (you can undo it). Say what should change, or leave it empty.',
    body: `<textarea class="nx-field" id="nxRegen" data-enter="1" style="min-height:96px" aria-label="What should change"></textarea>`,
    onOk: async m => {
      const note = m.querySelector('#nxRegen').value.trim();
      setTimeout(async () => { const r = await askFrame(fid, note, { regenerate: true, quiet: true }); if (r?.ok) toast(note ? `Frame ${i + 1} is regenerated with your note` : `Frame ${i + 1} is regenerated`, { undo: () => undoFrameEdit() }); else if (r) toast(r.error || 'Regenerate did not work', { err: true }); }, 0);
    },
  });
}
/* Prompt: a chat per frame, bubbles; Done · Undo; Undone */
const nxRFC = function () {
  const host = q1('#frameChatLog'); if (!host || !selectedFrameId) return;
  const log = frameChatLoad();
  if (!log.length) { host.innerHTML = `<div class="nx-chelp"><span class="ic">${I('pencil')}</span><b>Chat with AI to edit anything in this frame</b></div>`; return; }
  host.innerHTML = log.map((m, i) => {
    if (m.role === 'you') return `<div class="fchat-msg you">${E(m.text)}${m.file ? ` <span class="nx-dim">· ${E(m.file)}</span>` : ''}</div>`;
    if (m.pending) return `<div class="fchat-msg claude"><span class="nx-dots"><i></i><i></i><i></i></span></div>`;
    if (m.err) return `<div class="fchat-msg claude" style="color:var(--bad)!important">${E(m.text)}</div>`;
    if (m.undone || /\(undone\)$/.test(m.text)) return `<div class="fchat-msg claude">Undone</div>`;
    return `<div class="fchat-msg claude"><b style="font-weight:500">Done</b>${m.undo ? ` · <button onclick="undoFrameChat(${i})">Undo</button>` : ''}</div>`;
  }).join('');
  host.scrollTop = host.scrollHeight;
};
let _undoFrameChat = null;
const nxUFC = async function (i) { await _undoFrameChat(i); toast('Change undone'); };
/* Anchor frame: On right | On left (Varsity English), and a presenter photo per side for the whole video */
function ancTabVisible() {
  const fr = P?.spec?.frames?.find(f => f.id === selectedFrameId);
  const cam = P?.theme === 'varsity-english' && fr && (fr.mode || 'anchor') !== 'fss';
  const show = cam || (presenterSlots || []).length > 0;
  const t = q1('#nxTabAnc'); if (t) t.hidden = !show;
  if (!show && S.etab === 'anchor') setTab('prompt');
}
const nxRAS = function () {
  const ctl = q1('#anchorFrameCtl'), sec = q1('#secAnchor');
  const fr = P?.spec?.frames?.find(f => f.id === selectedFrameId);
  const cam = P?.theme === 'varsity-english' && fr && (fr.mode || 'anchor') !== 'fss';
  if (ctl) {
    if (cam) {
      const side = String(fr.plate || '').startsWith('anchor_') ? (String(fr.plate).includes('left') ? 'left' : 'right') : (fr.anchor || P.look?.anchor || 'right');
      ctl.innerHTML = `<div class="nx-anc"><div class="hd"><b>This frame</b><div class="nx-seg" role="group"><button class="${side !== 'left' ? 'on' : ''}" onclick="setVeCamera('right')" data-tip="Presenter on the right, graphics on the left">On right</button><button class="${side === 'left' ? 'on' : ''}" onclick="setVeCamera('left')" data-tip="Presenter on the left, graphics on the right" class="tip-l">On left</button></div></div></div>`;
    } else ctl.innerHTML = '';
  }
  if (sec) sec.hidden = !(cam || (presenterSlots || []).length);
  ancTabVisible();
};
const nxRP = function () {
  const block = q1('#presenterBlock'), host = q1('#presenterSlots'); if (!block || !host) return;
  block.hidden = !presenterSlots.length;
  renderAnchorSection();
  const lab = s => { const l = String(s.label || ''); return /right/i.test(l) ? 'Presenter · on right' : /left/i.test(l) ? 'Presenter · on left' : /centre|center/i.test(l) ? 'Presenter · in the centre' : 'Presenter · ' + l.toLowerCase(); };
  const fr = P?.spec?.frames?.find(f => f.id === selectedFrameId);
  const own = isZoProduct() && fr && (fr.mode || 'fss') !== 'fss' && !P.look?.toolkit;
  const plate = String(fr?.plate || P?.look?.plate || 'centre'), oslot = /left/.test(plate) ? 'left' : /right/.test(plate) ? 'right' : 'centre';
  const ownHTML = own ? `<div class="hd" style="margin-bottom:0"><b>This frame</b></div><p>Use a different anchor photo in this frame only.</p>
    <div class="nx-prow"><img src="${fr.plate_own ? `/themes/${E(P.theme)}/assets/${E(fr.plate_own)}` : E((presenterSlots.find(x => x.slot === oslot) || {}).src || '')}" alt="" loading="lazy"><div class="tx"><b>${fr.plate_own ? 'Own photo' : 'Same as the video'}</b><small>Frame ${studioFrames().findIndex(f => f.id === fr.id) + 1}</small></div>
      <label class="nx-tbtn" style="cursor:pointer">Upload<input type="file" accept="image/*" hidden data-ownanc="${oslot}"></label>${fr.plate_own ? '<button class="nx-tbtn grey" data-ownundo>Use the video’s</button>' : ''}</div><hr>` : '';
  host.innerHTML = `<div class="nx-anc">${q1('#anchorFrameCtl')?.innerHTML.trim() ? '<hr style="margin-top:0">' : ''}${ownHTML}<div class="hd" style="margin-bottom:0"><b>${own ? 'All frames' : 'Presenter photos'}</b></div><p>Replace the stock photo with a video frame across all instances. The change will apply to all frames.</p>
    ${presenterSlots.map(s => `<div class="nx-prow"><img src="${E(s.src)}" alt="" loading="lazy"><div class="tx"><b>${E(lab(s))}</b><small>${s.count} frame${s.count === 1 ? '' : 's'}</small></div>
      <label class="nx-tbtn" style="cursor:pointer">Change<input type="file" accept="image/*" hidden data-still="${E(s.slot)}"></label>${s.custom ? `<button class="nx-tbtn grey" data-stundo="${E(s.slot)}">Undo</button>` : ''}</div>`).join('')}</div>`;
  host.onchange = async e => {
    const oa = e.target.closest('[data-ownanc]');
    if (oa) {          // this frame's own anchor photo
      const f = oa.files[0]; if (!f) return;
      if (!/^image\//.test(f.type)) { oa.value = ''; return toast("That file couldn't be used (an image only)", { err: true }); }
      const fd = new FormData(); fd.append('slot', oa.dataset.ownanc); fd.append('file', f); fd.append('fid', String(selectedFrameId)); fd.append('scope', 'frame');
      setEditLoading(true);
      try { const r = await fetch(`/api/projects/${P.id}/presenter`, { method: 'POST', body: fd }); if (!r.ok) { let m = await r.text(); try { m = JSON.parse(m).detail || m; } catch (_) {} throw new Error(m); } presenterRefreshAll(await r.json()); toast('This frame now uses your photo', { undo: () => undoFrameEdit() }); }
      catch (er) { toast('Could not use that picture: ' + (er.message || er), { err: true }); } finally { setEditLoading(false); oa.value = ''; }
      return;
    }
    const i = e.target.closest('[data-still]'); if (!i) return;
    const f = i.files[0]; if (!f) return;
    if (!/^image\//.test(f.type)) { i.value = ''; return toast("That file couldn't be used (an image only)", { err: true }); }
    const s = presenterSlots.find(x => x.slot === i.dataset.still);
    await uploadPresenter(i.dataset.still, i);
    if ((presenterSlots.find(x => x.slot === s?.slot) || {}).custom) toast(`${lab(s).replace('Presenter · ', 'Presenter ')} now uses your still`);
  };
  host.onclick = async e => {
    if (e.target.closest('[data-ownundo]')) { setEditLoading(true); try { presenterRefreshAll(await api(`/api/projects/${P.id}/frames/${encodeURIComponent(selectedFrameId)}/anchor`, { method: 'DELETE' })); toast('This frame uses the video’s photo again'); } catch (er) { toast(er.message || String(er), { err: true }); } finally { setEditLoading(false); } return; }
    const u = e.target.closest('[data-stundo]'); if (u) { await resetPresenter(u.dataset.stundo); toast('The kit photo is back'); } };
};
/* keyboard with a layer picked: typing goes into Edit with AI; Delete removes it; Esc deselects */
addEventListener('keydown', e => {
  if (!editModeOpen || q1('.nx-modal')) return;
  const a = document.activeElement; if (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || (a.tagName === 'IFRAME' && !e.fromFrame))) return;
  if (!selectedCanvasLayer) return;
  if (e.key === 'Escape') { selectedCanvasLayer = null; S.noAutoPick = true; lastCanvasChipSig = ''; renderParentCanvasChips(lastCanvasLayers); syncIframeLayerSelect(); renderCanvasLayerList(); S.noAutoPick = false; return; }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'c') { const s = q1('.nx-ls.open'); if (s) { e.preventDefault(); copyLayer(layerOf(s)); } return; }
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); const s = q1('.nx-ls.open'); if (s) layerDelete(layerOf(s)); return; }
  if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) { setTab('layers'); const ta = q1('.nx-ls.open [data-ai]'); if (ta) { const d = ta.closest('details'); if (d) d.open = true; ta.focus(); } }
});

document.addEventListener('paste', async e => {
  if (!editModeOpen || q1('.nx-modal')) return;
  const a = document.activeElement; if (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return;
  const f = [...(e.clipboardData?.files || [])].find(x => /^image\//.test(x.type));
  if (f) { e.preventDefault(); attachToChat(f); return toast('Picture attached to the prompt'); }
  const tx = (e.clipboardData?.getData('text') || '').trim(), c = clipGet();
  if (c && (!tx || tx.startsWith('[Graphics layer]'))) { e.preventDefault(); return pasteLayer(); }
  if (tx) { e.preventDefault(); addTextWin(tx.slice(0, 500)); }
});

/* ---------------- LA Studio project step (B16) ---------------- */
function laProjectStart() {
  const ch = chById(LA.channel);
  const formKit = c => c?.id === 'zero1' && LA.form === 'sf' ? 'zero1-reel-graphics' : null;   // long form: Hindi or OG Gold, picked
  const create = async theme => {
    const p = await api('/api/la/link', { method: 'POST', body: JSON.stringify({ la_project: LA.id, la_name: LA.name, name: LA.name || 'Graphics', theme }) });
    await open_(p.id);
  };
  loadingView('', 'Getting Graphics ready…');
  bindTop(main());
  if (ch && kitsOf(ch).length === 1) return create(kitsOf(ch)[0]).catch(e => toast(e.message, { err: true }));
  if (ch && formKit(ch) && kitsOf(ch).includes(formKit(ch))) return create(formKit(ch)).catch(e => toast(e.message, { err: true }));
  const w = win({
    title: ch ? 'Pick a kit' : 'Pick a channel and kit', ok: 'Start',
    text: ch ? `${E(ch.name)} has more than one kit. Pick the one for this project.` : 'This project has no channel yet. Pick the one its graphics are for.',
    body: '<div id="nxPkPick"></div>',
    onOk: async () => { const st = read(); if (!st) return false; await create(st.kit); },
    onClose: () => laPost('stage', { stage: 'start' }).catch(() => {}),
  });
  const read = chKitPicker(w.el.querySelector('#nxPkPick'), { ch: ch?.id || null, fixedCh: !!ch });
}
function projectStepsEmpty() { return projectSteps(true); }

/* ---------------- take over from index.html ---------------- */
/* ---------------- Toolkit (ZO Product): ready-made frames instead of generating ----------------
   The kit's toolkit is a hidden project whose frames are the templates (made and edited in the normal editor).
   A video copies a template for the script lines picked (no Claude call); "Generate the rest" asks Claude only for
   the lines no toolkit frame covers. */
const TK_THEMES = ['zo-product-graphics', 'zo-ipo-graphics'];
const tkKit = () => !!P && TK_THEMES.includes(P.theme) && !P.look?.toolkit;
const isTkProject = () => !!P?.look?.toolkit;
let TK = null;
async function tkLoad(theme, force, pid) {
  if (!force && TK && TK.theme === theme && (pid == null || String(TK.pid) === String(pid)) && Date.now() - TK.at < 30000) return TK;
  const r = await api(`/api/toolkit?theme=${encodeURIComponent(theme)}${pid != null ? `&pid=${encodeURIComponent(pid)}` : ''}`);
  TK = { theme, pid: r.pid, name: r.name, toolkits: r.toolkits || [], categories: r.categories || [], templates: r.templates || [], v: Math.round(r.updated_at || 0), at: Date.now() };
  return TK;
}
async function openToolkit(theme, pid) {
  const done = window.nxBusy('Opening the toolkit…');
  try { const t = await tkLoad(theme, true, pid); done(); S.picked.clear(); await openVideo(t.pid, 'Opening the toolkit…'); } catch (e) { toast(e.message || String(e), { err: true }); } finally { done(); }
}
/* the Toolkit button: every toolkit of the channel's kits (Product, IPO, IPO New…) and one + New at the end */
const tkName = n => String(n || '').replace(/^\s*toolkit\s*[·:-]\s*/i, '').replace(/^ZO\s+/i, '').trim() || 'Untitled';
const tkKitName = k => tkName(kitName(k));
async function toolkitMenu(btn, kits) {
  const done = window.nxBusy('Opening the toolkit…');
  const lists = await Promise.all(kits.map(k => api(`/api/toolkit?theme=${encodeURIComponent(k)}`).then(r => ({ k, tks: r.toolkits || [] })).catch(() => ({ k, tks: [] }))));
  const items = [];
  lists.forEach(({ k, tks }) => tks.forEach(t => items.push({ label: tkName(t.name), icon: 'frames', run: () => openToolkit(k, t.pid) })));
  items.push('-', { label: 'New…', icon: 'plus', run: () => newToolkitWin(kits) });
  items.push('-', { label: 'Export all (to move to another server)', icon: 'download', run: () => { location.href = '/api/toolkit/export'; } },
    { label: 'Import from a file…', icon: 'upload', run: importToolkits });
  done(); menu(btn, items);
}
function newToolkitWin(kits) {
  kits = [].concat(kits);
  const w = win({ title: 'New', sub: 'A set of templates with its own categories, in the look of the theme you pick.',
    body: `<label class="nx-fl"><span class="lb">Name</span><input id="nxTkNm" placeholder="e.g. IPO New"></label>`
      + `<label class="nx-fl"><span class="lb">Theme</span><select id="nxTkTh">${kits.map(k => `<option value="${E(k)}">${E(tkKitName(k))}</option>`).join('')}</select></label>`
      + `<label class="nx-fl"><span class="lb">Categories <i>optional</i></span><input id="nxTkCats" placeholder="e.g. Openers, Data, Endings"><span class="hint">Separate with commas. You can add more later.</span></label>`,
    ok: 'Create', onOk: async m => {
      const name = m.querySelector('#nxTkNm').value.trim(); if (!name) { toast('Give it a name', { err: true }); return false; }
      const theme = m.querySelector('#nxTkTh').value, categories = m.querySelector('#nxTkCats').value.split(',').map(x => x.trim()).filter(Boolean);
      const r = await api('/api/toolkit/new', { method: 'POST', body: JSON.stringify({ theme, name, categories }) });
      TK = null; toast(`“${name}” created`); await openToolkit(theme, r.pid);
    } });
  w.el.querySelector('.nx-win').classList.add('nx-tkwin2');
  setTimeout(() => { const n = q1('#nxTkNm'), th = q1('#nxTkTh'); if (n && th) n.addEventListener('input', () => { const v = n.value.toLowerCase(); const hit = kits.find(k => v.includes(tkKitName(k).toLowerCase())); if (hit) th.value = hit; }); }, 40);   // "IPO New" picks the IPO theme
}
async function importToolkits() {
  const f = (await pickFiles('.json,application/json', false))[0]; if (!f) return;
  const fd = new FormData(); fd.append('file', f);
  try { const r = await fetch('/api/toolkit/import', { method: 'POST', body: fd }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.detail || 'That file could not be imported');
    TK = null; const got = j.imported || [];
    toast(got.length ? `Imported ${got.map(t => `${tkName(t.name)} (${t.templates})`).join(', ')}` : 'Nothing to import in that file'); }
  catch (e) { toast(e.message || String(e), { err: true }); }
}
/* a category picker: the toolkit's categories, or a new one */
function catField(cats, cur = '', id = 'nxTkCat') {
  return `<label class="nx-fl">Category<select id="${id}"><option value="">No category</option>${cats.map(c => `<option${c === cur ? ' selected' : ''}>${E(c)}</option>`).join('')}<option value="__new">New category…</option></select></label><label class="nx-fl" id="${id}NewL" hidden>New category<input id="${id}New" placeholder="e.g. Openers"></label>`;
}
function catFieldWire(m, id = 'nxTkCat') {
  const sel = m.querySelector('#' + id), nl = m.querySelector('#' + id + 'NewL');
  sel.onchange = () => { nl.hidden = sel.value !== '__new'; if (!nl.hidden) nl.querySelector('input').focus(); };
  return () => sel.value === '__new' ? m.querySelector('#' + id + 'New').value.trim() : sel.value;
}
function tkLines() {
  if (!scriptOn() && !(episodeTranscript?.segments?.length) && pdfOn() && S.pdfLines?.pid === P.id) return { src: 'pdf', list: S.pdfLines.lines.map(t => ({ t: null, text: t })) };
  if (scriptOn()) { let cum = 0; return { src: 'script', list: scriptLines(P.script).map(ln => { const t = cum / 2.6; cum += words(ln); return { t, text: ln }; }) }; }
  const segs = episodeTranscript?.segments;
  if (segs?.length) return { src: 'vo', list: segs.map(s => ({ t: Number(s.start), text: (s.text || '').trim() })) };
  return { src: '', list: [] };
}
const tkFrames = () => studioFrames().filter(f => f.tk_from && Array.isArray(f.lines));
function tkOwner(n) {
  const own = new Array(n).fill(null);
  studioFrames().forEach(f => { if (Array.isArray(f.lines)) for (let j = f.lines[0]; j <= Math.min(n - 1, f.lines[1]); j++) own[j] = f; });
  return own;
}
function tkSkip() {          // lines marked "no frame needed" (for the source they were marked on)
  const sp = P?.spec || {};
  return new Set(Array.isArray(sp.tk_skip) && sp.tk_skip_src === tkLines().src ? sp.tk_skip : []);
}
async function tkSetSkip(a, b, on) {
  const L = tkLines(), s = tkSkip();
  for (let j = a; j <= b; j++) { if (on) s.add(j); else s.delete(j); }
  const spec = { ...P.spec, tk_skip: [...s].sort((x, y) => x - y), tk_skip_src: L.src };
  P.spec = spec; render();
  try { const r = await api(`/api/projects/${P.id}`, { method: 'PUT', body: JSON.stringify({ spec }) }); if (r?.spec) P.spec = { ...r.spec }; updateDock(); }
  catch (e) { toast(e.message || String(e), { err: true }); }
  if (on) toast(`${b - a + 1} line${a === b ? '' : 's'} marked: no frame needed`, { undo: () => tkSetSkip(a, b, false) });
}
function tkFreeLines() {      // lines no toolkit frame covers (what "Generate the rest" makes frames for)
  const L = tkLines(), cov = tkSkip(); tkFrames().forEach(f => { for (let j = f.lines[0]; j <= f.lines[1]; j++) cov.add(j); });
  return L.list.filter((l, j) => l.text.trim() && !cov.has(j)).length;
}
function tkGroups(its) {
  const L = tkLines(), n = L.list.length, own = new Array(n).fill(null);
  const setOwn = x => { for (let j = x.f.lines[0]; j <= Math.min(n - 1, x.f.lines[1]); j++) own[j] = x.f.id; };
  const withL = its.filter(x => x.f && Array.isArray(x.f.lines));
  withL.filter(x => !x.f.tk_from).forEach(setOwn); withL.filter(x => x.f.tk_from).forEach(setOwn);   // toolkit frames keep their lines
  const lost = withL.filter(x => !x.f.tk_from && !own.includes(x.f.id)), fixes = {};
  if (lost.length) {     // a generated frame that landed on a toolkit frame's lines (older runs): give it the free line it is about
    const sk = tkSkip(), wd = t => String(t || '').toLowerCase().replace(/[^a-z0-9₹%\s]/g, ' ').split(/\s+/).filter(w => w.length > 2);
    lost.forEach(x => {
      const vw = new Set(wd(x.f.vo)), free = L.list.map((l, j) => j).filter(j => own[j] == null && L.list[j].text.trim() && !sk.has(j));
      if (!free.length) return;
      let best = 0, at = null;
      free.forEach(j => { const sc = wd(L.list[j].text).filter(w => vw.has(w)).length; if (sc > best) { best = sc; at = j; } });
      if (at == null) at = free[0];
      let e = at; while (e + 1 < n && own[e + 1] == null && !sk.has(e + 1) && free.includes(e + 1)) e++;
      x.f.lines = [at, e]; setOwn(x); fixes[x.f.id] = [at, e];
    });
    if (Object.keys(fixes).length) { const pid = P.id; setTimeout(async () => { if (P?.id !== pid) return; const spec = { ...P.spec, frames: P.spec.frames.map(f => fixes[f.id] ? { ...f, lines: fixes[f.id] } : f) }; try { const r = await api(`/api/projects/${pid}`, { method: 'PUT', body: JSON.stringify({ spec }) }); if (P?.id === pid && r?.spec) P.spec = r.spec; } catch (_) {} }, 0); }
  }
  const loose = its.filter(x => x.f && !Array.isArray(x.f.lines));
  if (loose.length && L.src === 'script') { const sa = assignScriptRanges(P.script, loose.map(x => x.f), P.storyboard); Object.entries(sa.lineToFrame).forEach(([j, fid]) => { if (own[+j] == null) own[+j] = fid; }); }
  const byId = new Map(its.filter(x => x.f).map(x => [x.f.id, x])), out = [], skip = tkSkip();
  let cur = null;
  L.list.forEach((l, j) => {
    if (!l.text.trim()) return;
    const o = own[j], key = o ? 'f:' + o : skip.has(j) ? 'skip' : 'todo';
    if (!cur || cur.key !== key) { cur = { key, x: o ? byId.get(o) : key === 'skip' ? { todo: true, skip: true } : { todo: true }, lines: [], a: j, b: j }; out.push(cur); }
    cur.lines.push({ t: l.t, text: l.text.trim(), j }); cur.b = j;
  });
  its.forEach(x => { const k = x.ph ? 'ph' + x.k : 'f:' + x.f.id; if (!out.some(g => g.key === k)) out.push({ key: k, x, lines: [] }); });
  return { kind: L.src === 'vo' ? 'transcript' : 'script', list: out, tk: true };
}
function tkTimes(G, its) {
  return its.map(x => { const g = G.list.find(g => g.x === x && g.lines.length); return { s: g ? g.lines[0].t : null, e: g ? g.lines[g.lines.length - 1].t + 4 : null }; });
}
const tkOpen = new Set();     // long "no frame" groups the user expanded (by first line)
function tkTodoHTML(g) {
  const n = g.lines.length, ln = l => `<p class="nx-ln"><time>${l.t != null ? mmss(l.t) : ''}</time><span>${E(l.text)}</span></p>`;
  if (g.x.skip) return `<div class="nx-tkskip" data-tkunskip="${g.a}-${g.b}" data-tip="Click to give these lines a frame again"><span class="ic">${I('skip')}</span><span class="tx"><b>No frame needed</b> · ${E(g.lines[0].text)}${n > 1 ? ` <i>+${n - 1}</i>` : ''}</span><span class="un">Undo</span></div>`;
  const open = n <= 4 || tkOpen.has(g.a), shown = open ? g.lines : g.lines.slice(0, 3);
  return `<div class="nx-grp todo nx-tkfree"><div class="nx-gh"><span class="nx-tkplus">${I('plus')}</span><b>No frame</b><span class="nx-tkn2">${n} line${n === 1 ? '' : 's'}</span><span class="nx-sp"></span><button class="nx-tbtn" data-tkpick="${g.a}-${g.b}">Pick from toolkit</button><button class="nx-ib sm" data-tkskip="${g.a}-${g.b}" data-tip="No frame needed for these lines" class="tip-l" aria-label="No frame needed">${I('skip')}</button></div>${shown.map(ln).join('')}${n > 4 ? `<button class="nx-tkmore" data-tkexp="${g.a}">${open ? 'Show less' : `Show ${n - 3} more line${n - 3 === 1 ? '' : 's'}`}</button>` : ''}</div>`;
}

/* the picker: script lines on the left (click a line, shift-click to stretch), templates on the right */
async function tkPdfLoad() {
  if (!pdfOn() || (S.pdfLines?.pid === P.id && !S.pdfLines.loading)) return;
  if (S.pdfLines?.pid === P.id && S.pdfLines.loading) { while (S.pdfLines?.loading) await new Promise(r => setTimeout(r, 150)); return; }
  const pid = P.id; S.pdfLines = { pid, lines: [], loading: true };
  try { const r = await api(`/api/projects/${pid}/pdf-lines`); S.pdfLines = { pid, lines: r.lines || [] }; } catch (_) { S.pdfLines = { pid, lines: [] }; }
}
function tkPdfNote() {   // a PDF video with toolkit frames: Claude is told which storyboard parts are already done
  const f = tkFrames().filter(x => x.lines_src === 'pdf'), L = tkLines(), sk = L.src === 'pdf' ? [...tkSkip()].map(j => L.list[j]?.text).filter(Boolean) : [];
  const no = sk.length ? ' No frame is needed at all for these storyboard lines: ' + sk.map(t => `"${String(t).replace(/\s+/g, ' ').slice(0, 120)}"`).join('; ') + '.' : '';
  if (!f.length) return no.trim();
  return no.trim() + (no ? ' ' : '') + 'These parts of the storyboard already have a frame picked from the team toolkit; do NOT make frames for them: ' + f.map(x => `"${String(x.vo || '').replace(/\s+/g, ' ').slice(0, 160)}"`).join('; ') + '.';
}
async function stopGen() {
  const g = S.gen; if (!g) return;
  g.stopped = true; S.gen = null;
  try { await api(`/api/projects/${g.pid}/stop`, { method: 'POST', body: '{}' }); } catch (_) {}
  if (P?.id === g.pid) { try { P = await api(`/api/projects/${g.pid}`); P.look = normLook(P.look); frameHistInit(); } catch (_) {} selectedFrameId = studioFrames()[0]?.id || null; S.phSel = null; render(); }
  loadList();
  toast('Stopped. Nothing from that run is kept.');
}
async function tkPicker(pre) {
  if (!scriptOn() && pdfOn()) await tkPdfLoad();
  if (!tkLines().list.length && P.has_episode_transcript && !episodeTranscript?.segments) { try { episodeTranscript = await api(`/api/projects/${P.id}/episode-transcript`); } catch (_) {} }
  const L = tkLines();
  if (!L.list.some(l => l.text.trim())) return toast('Add the script, a voice-over or a storyboard PDF with text first: a toolkit frame is picked for some of its lines.', { err: true });
  let T; try { T = await tkLoad(P.theme, false, S.tkPid?.[P.theme]); } catch (e) { return toast(e.message || String(e), { err: true }); }
  if (!T.templates.length) return win({ title: 'The toolkit is empty', text: 'Make templates first: open <b>Toolkit</b> on the ZO page, start one on a kit photo, import a PSD, or use <b>Save to toolkit</b> on a frame.', ok: 'Open the toolkit', onOk: () => openToolkit(P.theme) });
  const own = tkOwner(L.list.length);
  let a = pre?.a ?? null, b = pre?.b ?? null, tpl = null;
  const lineRows = () => L.list.map((l, j) => !l.text.trim() ? '' : `<button type="button" class="nx-tkl${a != null && j >= a && j <= b ? ' on' : ''}${own[j]?.tk_from ? ' used' : ''}" data-j="${j}"${own[j]?.tk_from ? ` data-tip="Already in a toolkit frame"` : ''}><time>${l.t != null ? mmss(l.t) : ''}</time><span>${E(l.text.trim())}</span></button>`).join('');
  const body = `<div class="nx-tkp"><div class="nx-tkp-l"><small>1 · Lines this frame is for <i>(click, shift-click to add more)</i></small><div class="nx-tkls" id="nxTkLs">${lineRows()}</div></div>
    <div class="nx-tkp-r"><small>2 · Template</small><div id="nxTkHead"></div><div class="nx-tkts"></div></div></div>`;
  const w = win({ title: 'Pick from toolkit', sub: 'No generating: the template is copied, then edit its text and layers as usual.', body, ok: 'Add frame', wide: true,
    onOk: async () => {
      if (a == null) { toast('Choose the lines this frame is for', { err: true }); return false; }
      if (!tpl) { toast('Choose a template', { err: true }); return false; }
      const text = L.list.slice(a, b + 1).map(l => l.text.trim()).filter(Boolean).join('\n');
      const r = await api(`/api/projects/${P.id}/toolkit-frame`, { method: 'POST', body: JSON.stringify({ tk_fid: tpl, tk_pid: T.pid, lines: [a, b], text, src: L.src }) });
      P = r; P.look = normLook(P.look); frameHistInit(); selectedFrameId = r.new_fid; S.phSel = null;
      render(); loadList();
      toast('Toolkit frame added. Edit layers to put in this video’s words.');
    } });
  const el = w.el; el.querySelector('.nx-win').classList.add('nx-tkwin');
  const draw = () => { el.querySelector('#nxTkLs').innerHTML = lineRows(); };
  let cat = '';      // a category picked above the templates ('' = all)
  const drawT = () => {      // the toolkit (when the kit has several) and its categories, then its templates
    const ts = T.templates.filter(t => !cat || (cat === '-' ? !t.cat : t.cat === cat)), unc = T.templates.some(t => !t.cat) && T.categories.length;
    el.querySelector('#nxTkHead').innerHTML = (T.toolkits.length > 1 ? `<select class="nx-tkwhich" data-tkwhich>${T.toolkits.map(t => `<option value="${t.pid}"${t.pid === T.pid ? ' selected' : ''}>${E(tkName(t.name))}</option>`).join('')}</select>` : '')
      + (T.categories.length ? `<div class="nx-tkcats sm">${[['', 'All'], ...T.categories.map(c => [c, c]), ...(unc ? [['-', 'No category']] : [])].map(([k, n]) => `<button type="button" class="nx-tkcat${cat === k ? ' on' : ''}" data-cat="${E(k)}">${E(n)}</button>`).join('')}</div>` : '');
    el.querySelector('.nx-tkts').innerHTML = ts.length ? ts.map(t => `<button type="button" class="nx-tkt${tpl === t.fid ? ' on' : ''}" data-t="${E(t.fid)}"><img loading="lazy" alt="" src="${thumbUrl(T.pid, t.fid, T.v, 320)}"><span>${E(t.name)}</span></button>`).join('') : `<p class="nx-dim">No templates ${T.templates.length ? 'in this category' : 'in this toolkit yet'}.</p>`;
  };
  drawT();
  el.querySelector('#nxTkHead').addEventListener('click', e => { const c = e.target.closest('[data-cat]'); if (c) { cat = c.dataset.cat; drawT(); } });
  el.querySelector('#nxTkHead').addEventListener('change', async e => { if (!e.target.matches('[data-tkwhich]')) return;
    try { T = await tkLoad(P.theme, true, e.target.value); (S.tkPid = S.tkPid || {})[P.theme] = T.pid; tpl = null; cat = ''; drawT(); } catch (er) { toast(er.message, { err: true }); } });
  el.querySelector('#nxTkLs').addEventListener('click', e => {
    const r = e.target.closest('[data-j]'); if (!r) return; const j = +r.dataset.j;
    if (e.shiftKey && a != null) { a = Math.min(a, j); b = Math.max(b, j); }
    else if (a === j && b === j) { a = b = null; }
    else { a = b = j; }
    draw();
  });
  el.querySelector('.nx-tkts').addEventListener('click', e => {
    const t = e.target.closest('[data-t]'); if (!t) return; tpl = t.dataset.t;
    el.querySelectorAll('.nx-tkt').forEach(x => x.classList.toggle('on', x === t));
  });
  el.querySelector('.nx-tkl.on')?.scrollIntoView({ block: 'center' });
}

async function genRest() {
  const pid = P.id, L = tkLines(), free = tkFreeLines();
  if (!free) return toast('Every line already has a toolkit frame');
  const nTk = tkFrames().length, others = studioFrames().length - nTk;
  const go = async () => {
    const tok = S.gen = { pid, kind: 'rest', n0: nTk, count: Math.max(1, Math.round(free / Math.max(1, L.list.filter(l => l.text.trim()).length) * (estFrames() || 6))), msg: 'Writing frames for the lines without a toolkit frame…' };
    P.spec = { ...P.spec, frames: (P.spec.frames || []).filter(f => f.tk_from) };
    render(); pollGen(pid);
    try {
      const r = await api(`/api/projects/${pid}/storyboard`, { method: 'POST', body: JSON.stringify({ script: P.script || '', look: lookPayload('script'), notes: '', rest: { lines: L.list.map(l => l.text), src: L.src, skip: [...tkSkip()] } }) });
      if (tok.stopped || r.stopped) return;
      S.gen = null;
      if (P?.id === pid) { P = r; P.look = normLook(P.look); frameVer = {}; frameHistInit(); selectedFrameId = studioFrames()[0]?.id || null; S.phSel = null; render(); }
      loadList();
      toast(`${(r.spec?.frames || []).filter(f => !f.tk_from).length} frames generated around ${nTk} toolkit frame${nTk === 1 ? '' : 's'}`);
    } catch (e) { if (tok.stopped) return; S.gen = null; if (P?.id === pid) { try { P = await api(`/api/projects/${pid}`); P.look = normLook(P.look); } catch (_) {} render(); } toast(e.message || String(e), { err: true }); }
  };
  if (others) win({ title: 'Generate the rest again?', text: `The ${others} generated frame${others === 1 ? ' is' : 's are'} made again for the lines without a toolkit frame. Toolkit frames stay as they are.`, ok: 'Generate the rest', onOk: go });
  else go();
}

async function saveToToolkit() {
  const f = studioFrames().find(x => x.id === selectedFrameId); if (!f) return;
  let T; try { T = await tkLoad(P.theme, true, S.tkPid?.[P.theme]); } catch (e) { return toast(e.message || String(e), { err: true }); }
  const many = T.toolkits.length > 1;
  const w = win({ title: 'Save to toolkit', sub: `A copy of this frame becomes a template every ${E(kitName(P.theme))} video can use.`,
    body: `<label class="nx-fl">Template name<input id="nxTkName" value="${E(f.name || '')}" placeholder="e.g. Anchor right · heading + 3 points"></label>`
      + (many ? `<label class="nx-fl">Toolkit<select id="nxTkWhich">${T.toolkits.map(t => `<option value="${t.pid}"${t.pid === T.pid ? ' selected' : ''}>${E(tkName(t.name))}</option>`).join('')}</select></label>` : '')
      + `<div id="nxTkCatBox">${catField(T.categories)}</div>`, ok: 'Save to toolkit',
    onOk: async m => { const name = m.querySelector('#nxTkName').value.trim(), tk = many ? +m.querySelector('#nxTkWhich').value : T.pid, category = getCat();
      await api('/api/toolkit/save', { method: 'POST', body: JSON.stringify({ pid: P.id, fid: f.id, name, tk, category }) });
      (S.tkPid = S.tkPid || {})[P.theme] = tk; TK = null;
      toast(`Saved to ${tkName(T.toolkits.find(t => t.pid === tk)?.name || T.name)}${category ? ` · ${category}` : ''}`); } });
  let getCat = catFieldWire(w.el);
  if (many) w.el.querySelector('#nxTkWhich').onchange = async e => { try { const t2 = await tkLoad(P.theme, true, e.target.value); w.el.querySelector('#nxTkCatBox').innerHTML = catField(t2.categories); getCat = catFieldWire(w.el); } catch (_) {} };
}

/* the toolkit itself: its templates as cards, by category */
const tkCats = () => { const out = []; [...(P?.spec?.tk_categories || []), ...(P?.spec?.frames || []).map(f => f.tk_cat)].forEach(c => { c = String(c || '').trim(); if (c && !out.some(x => x.toLowerCase() === c.toLowerCase())) out.push(c); }); return out; };
async function catOp(op, name, to = '') {
  await api('/api/toolkit/categories', { method: 'POST', body: JSON.stringify({ pid: P.id, op, name, to }) });
  P = await api(`/api/projects/${P.id}`); P.look = normLook(P.look); frameHistInit(); TK = null;
  toast({ add: `Category “${name}” added`, rename: `Renamed to “${to}”`, delete: `Category “${name}” deleted`, move: to ? `Moved to ${to}` : 'Category taken off' }[op] || 'Done');
  render();
}
function toolkitView() {
  const m = main(), fs = studioFrames(), ver = id => frameVer[id] || 0;
  const plates = [['m2_right', 'Presenter on the right'], ['m2_left', 'Presenter on the left'], ['m2_centre', 'Presenter in the centre'], ['m1_close_left', 'Close, presenter on the left'], ['fss', 'Full screen (no presenter)']];
  const cats = tkCats(), cur = (S.tkCat || {})[P.id] || '', unc = fs.some(f => !f.tk_cat);
  const sel = S.tkSel = new Set([...(S.tkSel || [])].filter(id => fs.some(f => f.id === id)));   // templates picked (⌘ / ⇧ click or their tick)
  const shown = fs.filter(f => !cur || (cur === '-' ? !f.tk_cat : f.tk_cat === cur));
  const n = k => k === '' ? fs.length : k === '-' ? fs.filter(f => !f.tk_cat).length : fs.filter(f => f.tk_cat === k).length;
  const catBar = `<div class="nx-tkcats">${[['', 'All'], ...cats.map(c => [c, c]), ...(unc && cats.length ? [['-', 'No category']] : [])].map(([k, nm]) => `<button type="button" class="nx-tkcat${cur === k ? ' on' : ''}" data-cat="${E(k)}">${E(nm)}<span>${n(k)}</span>${k && k !== '-' && cur === k ? `<i class="nx-tkcm" data-catmore="${E(k)}" role="button" aria-label="Rename or delete ${E(k)}" data-tip="Rename or delete this category">${I('more')}</i>` : ''}</button>`).join('')}<button type="button" class="nx-tkcat add" data-catadd>${I('plus')}Category</button></div>`;
  m.innerHTML = `<div class="nx-top">${topLeftHTML()}<span class="nx-sp"></span><button class="nx-btn ghost" data-tkpsd data-tip="Pictures (PNG, JPG) and layered PSDs, several at once: each becomes a template${cur && cur !== '-' ? ` in ${E(cur)}` : ''}">${I('upload')}Upload</button><button class="nx-btn primary" data-tknew>${I('plus')}New template</button></div>
  <div class="nx-box"><div class="nx-tkh"><b>${fs.length} template${fs.length === 1 ? '' : 's'}</b><span>Ready-made frames ${E(kitName(P.theme))} videos can use instead of generating one. Click a template to edit it like any frame: text, layers, presenter photo.</span></div>
  ${catBar}
  ${shown.length ? `<div class="nx-cards">${shown.map(f => `<div class="nx-card nx-tkc${sel.has(f.id) ? ' sel' : ''}" data-tkf="${E(f.id)}" tabindex="0"><span class="nx-tkim"><span class="nx-tksel" data-tksel="${E(f.id)}" role="checkbox" aria-checked="${sel.has(f.id)}" aria-label="Pick ${E(f.name || 'template')}">${I('check')}</span><img loading="lazy" alt="" src="${thumbUrl(P.id, f.id, ver(f.id) + '_' + Math.round(P.updated_at || 0), 480)}" onerror="this.style.visibility='hidden'"></span><div class="nx-tkn"><b>${E(f.name || 'Template')}</b>${f.tk_cat && !cur ? `<span class="nx-tkcl">${E(f.tk_cat)}</span>` : ''}<button class="nx-ib" data-tkmore="${E(f.id)}" aria-label="More" data-tip="More">${I('more')}</button></div></div>`).join('')}</div>`
    : `<div class="nx-empty"><b>${fs.length ? `No templates in ${cur === '-' ? 'no category' : E(cur)} yet` : 'No templates yet'}</b>Start one on a kit photo, import a layered PSD, or open any ${E(kitName(P.theme))} video and use “Save to toolkit” on a frame${cur && cur !== '-' ? `; new templates made here go into ${E(cur)}` : ''}.<button class="nx-btn primary" data-tknew>${I('plus')}New template</button></div>`}</div>
  ${sel.size ? `<div class="nx-fselbar"><b>${sel.size} template${sel.size === 1 ? '' : 's'} picked</b><span class="nx-sp"></span><button class="nx-btn sm" data-tkselmove>${I('folder')}Move to category</button><button class="nx-btn sm" data-tkseldel>${I('trash')}Delete</button><button class="nx-ib" data-tkselx aria-label="Clear" data-tip="Clear the picked templates">${I('x')}</button></div>` : ''}
  <input type="file" id="nxTkPsd" accept=".psd,.png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" multiple hidden>`;
  bindTop(m);
  const after = async (r, msg) => { TK = null; P = await api(`/api/projects/${P.id}`); P.look = normLook(P.look); frameVer = {}; frameHistInit(); render(); toast(msg); return r; };
  m.onclick = e => {
    const t = e.target;
    const into = cur && cur !== '-' ? cur : '';   // a template made while a category is open goes into it
    const ca = t.closest('[data-catadd]'); if (ca) return win({ title: 'New category', body: '<label class="nx-fl">Name<input id="nxCatNm" placeholder="e.g. Openers"></label>', ok: 'Add category', onOk: async m2 => { const nm = m2.querySelector('#nxCatNm').value.trim(); if (!nm) return false; await catOp('add', nm); (S.tkCat = S.tkCat || {})[P.id] = nm; render(); } });
    const cm = t.closest('[data-catmore]'); if (cm) { e.stopPropagation(); const c = cm.dataset.catmore; return menu(cm, [
      { label: 'Rename category', icon: 'pencil', run: () => win({ title: 'Rename category', body: `<label class="nx-fl">Name<input id="nxCatRn" value="${E(c)}"></label>`, ok: 'Rename', onOk: async m2 => { const to = m2.querySelector('#nxCatRn').value.trim(); if (!to) return false; await catOp('rename', c, to); S.tkCat[P.id] = to; render(); } }) },
      '-', { label: 'Delete category', icon: 'trash', red: true, run: () => win({ title: `Delete “${c}”?`, text: `Its ${n(c)} template${n(c) === 1 ? '' : 's'} stay in the toolkit, with no category.`, ok: 'Delete category', onOk: async () => { await catOp('delete', c); S.tkCat[P.id] = ''; render(); } }) }]); }
    const cb = t.closest('[data-cat]'); if (cb) { (S.tkCat = S.tkCat || {})[P.id] = cb.dataset.cat; return render(); }
    if (t.closest('[data-tknew]')) return menu(t.closest('[data-tknew]'), plates.map(([k, l]) => ({ label: l, icon: 'frame', run: async () => { try { const r = await api('/api/toolkit/blank', { method: 'POST', body: JSON.stringify({ theme: P.theme, plate: k, tk: P.id, category: into }) }); await after(r, `New template added${into ? ` to ${into}` : ''}`); } catch (er) { toast(er.message, { err: true }); } } })));
    if (t.closest('[data-tkpsd]')) return q1('#nxTkPsd').click();
    const mo = t.closest('[data-tkmore]');
    if (mo) { const fid = mo.dataset.tkmore, f = fs.find(x => x.id === fid); return menu(mo, [
      { label: 'Edit', icon: 'pencil', run: () => { selectedFrameId = fid; openEditMode(fid); } },
      { label: 'Move to category…', icon: 'folder', run: () => { const w2 = win({ title: 'Move to category', body: catField(cats, f.tk_cat || ''), ok: 'Move', onOk: async () => { await catOp('move', fid, get()); } }); const get = catFieldWire(w2.el); } },
      { label: 'Rename', icon: 'pencil', run: () => win({ title: 'Rename template', body: `<label class="nx-fl">Name<input id="nxTkRn" value="${E(f.name || '')}"></label>`, ok: 'Rename', onOk: async m2 => { const nm = m2.querySelector('#nxTkRn').value.trim(); if (!nm) return false; await putFrames({ [fid]: { ...f, name: nm } }, 'template renamed'); TK = null; render(); } }) },
      '-', { label: 'Delete template', icon: 'trash', red: true, run: () => win({ title: 'Delete this template?', text: 'Videos that already used it keep their frame.', ok: 'Delete', onOk: async () => { await api(`/api/projects/${P.id}`, { method: 'PUT', body: JSON.stringify({ spec: { ...P.spec, frames: P.spec.frames.filter(x => x.id !== fid) } }) }); await after(null, 'Template deleted'); } }) }]); }
    if (t.closest('[data-tkselx]')) { S.tkSel = new Set(); return render(); }
    if (t.closest('[data-tkselmove]')) { const ids = [...sel]; const w2 = win({ title: `Move ${ids.length} template${ids.length === 1 ? '' : 's'}`, body: catField(cats, cur && cur !== '-' ? cur : ''), ok: 'Move', onOk: async () => { await catOp('move', ids.join(','), get()); S.tkSel = new Set(); render(); } }); const get = catFieldWire(w2.el); return; }
    if (t.closest('[data-tkseldel]')) { const ids = new Set(sel); return win({ title: `Delete ${ids.size} template${ids.size === 1 ? '' : 's'}?`, text: 'Videos that already used them keep their frames.', ok: 'Delete', onOk: async () => { await api(`/api/projects/${P.id}`, { method: 'PUT', body: JSON.stringify({ spec: { ...P.spec, frames: P.spec.frames.filter(x => !ids.has(x.id)) } }) }); S.tkSel = new Set(); await after(null, `${ids.size} template${ids.size === 1 ? '' : 's'} deleted`); } }); }
    const tick = t.closest('[data-tksel]'), c = t.closest('[data-tkf]');
    if (c && (tick || e.metaKey || e.ctrlKey || e.shiftKey || sel.size)) {     // picking: the tick, ⌘ / ⇧ click, or any click once something is picked
      const id = c.dataset.tkf;
      if (e.shiftKey && S.tkAnchor) { const ids = shown.map(f => f.id), a = ids.indexOf(S.tkAnchor), b = ids.indexOf(id); if (a >= 0 && b >= 0) ids.slice(Math.min(a, b), Math.max(a, b) + 1).forEach(x => sel.add(x)); }
      else sel.has(id) ? sel.delete(id) : sel.add(id);
      S.tkAnchor = id; return render();
    }
    if (c) { selectedFrameId = c.dataset.tkf; return openEditMode(c.dataset.tkf); }
  };
  const upload = async files => {         // several pictures / PSDs at once, into the open category
    files = files.filter(f => /\.(png|jpe?g|webp|psd)$/i.test(f.name)); if (!files.length) return toast('Choose PNG, JPG or PSD files', { err: true });
    const fd = new FormData(); fd.append('theme', P.theme); fd.append('tk', String(P.id)); const into = (S.tkCat || {})[P.id]; if (into && into !== '-') fd.append('category', into);
    files.forEach(f => fd.append('files', f, f.name));
    setWorkspaceLoading(true, `Adding ${files.length} template${files.length === 1 ? '' : 's'}…`);
    try { const r = await fetch('/api/toolkit/upload', { method: 'POST', body: fd }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.detail || 'Those files could not be added');
      await after(j, `${j.templates.length} template${j.templates.length === 1 ? '' : 's'} added${into && into !== '-' ? ` to ${into}` : ''}${j.skipped?.length ? ` · skipped ${j.skipped.length}` : ''}`); }
    catch (er) { toast(er.message || String(er), { err: true }); }
    finally { setWorkspaceLoading(false); }
  };
  const box = m.querySelector('.nx-box');
  box.addEventListener('dragover', e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); box.classList.add('nx-dropf'); } });
  box.addEventListener('dragleave', e => { if (!box.contains(e.relatedTarget)) box.classList.remove('nx-dropf'); });
  box.addEventListener('drop', e => { box.classList.remove('nx-dropf'); const fs2 = [...(e.dataTransfer?.files || [])]; if (!fs2.length) return; e.preventDefault(); upload(fs2); });
  q1('#nxTkPsd').onchange = async e => { const files = [...e.target.files]; e.target.value = ''; if (files.length) upload(files); };
}

window.nxBoot = async function () {
  shell();
  render = render2;
  _setEditLoading = setEditLoading; setEditLoading = on => { if (nxLayerBusy && on) return; _setEditLoading(on); };
  _renderCanvasLayerList = renderCanvasLayerList; renderCanvasLayerList = nxRCL;
  canvasLayerAction = nxCLA; renderFrameChat = nxRFC;
  _undoFrameChat = undoFrameChat; undoFrameChat = nxUFC;
  renderAnchorSection = nxRAS; renderPresenter = nxRP;
  appendParentLayerActionChip = function (host, L, top, left, w, h) {
    const chip = document.createElement('div');
    chip.className = 'canvas-parent-chip nx-lbar';
    const mf = L.mfPath ? ` data-mf-path="${E(L.mfPath)}"` : '';
    const B = (act, tip, icon) => `<button type="button" data-act="${act}" data-idx="${L.idx}"${mf} title="${tip}"><svg viewBox="0 0 16 16">${IC[icon]}</svg></button>`;
    chip.innerHTML = `<span class="cgrip" data-tip="Drag to move this bar out of the way · double-click to put it back">${'<i></i>'.repeat(6)}</span><span class="cl">${E(layerKind(L.label).name || 'Layer')}</span><span class="ca">${B('edit', 'Edit this layer with AI', 'pencil')}${B('replace', 'Replace with an image', 'regen')}${B('copy', 'Copy this layer (⌘C)', 'copy')}${B('delete', 'Delete this layer', 'trash')}</span>`;
    host.appendChild(chip);
    /* above the layer, unless that is under the canvas toolbar (undo · Regenerate · zoom) or off the top: then under it; never past the right edge */
    const vp = q1('#canvasEditViewport'), tb = q1('.nx-etools .nx-tools'), hr = host.getBoundingClientRect();
    const barBottom = tb ? tb.getBoundingClientRect().bottom - hr.top + 6 : 4, cw = chip.offsetWidth || 180, W = (vp ? vp.clientWidth : host.clientWidth) || 1200;
    let y = top - 40; const x = Math.max(4, Math.min(left, W - cw - 8));
    if (y < 4 || (y < barBottom && x < (tb ? tb.getBoundingClientRect().right - hr.left : 0) && x + cw > (tb ? tb.getBoundingClientRect().left - hr.left : 0))) y = top + Math.max(20, h) + 8;
    const off = S.chipOff || { x: 0, y: 0 };   // moved by its grip: it stays where it was put, for every layer, until double-clicked
    chip.style.top = (y + off.y) + 'px'; chip.style.left = (x + off.x) + 'px';
    const grip = chip.querySelector('.cgrip');
    grip.addEventListener('dblclick', e => { e.stopPropagation(); S.chipOff = null; chip.style.top = y + 'px'; chip.style.left = x + 'px'; });
    grip.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation(); const sx = e.clientX, sy = e.clientY, o0 = { ...(S.chipOff || { x: 0, y: 0 }) };
      grip.setPointerCapture(e.pointerId); chip.classList.add('moving');
      const mv = ev => { S.chipOff = { x: o0.x + ev.clientX - sx, y: o0.y + ev.clientY - sy }; chip.style.top = (y + S.chipOff.y) + 'px'; chip.style.left = (x + S.chipOff.x) + 'px'; };
      const up = () => { grip.removeEventListener('pointermove', mv); grip.removeEventListener('pointerup', up); chip.classList.remove('moving'); };
      grip.addEventListener('pointermove', mv); grip.addEventListener('pointerup', up);
    });
  };
  renderHomeMain = () => { if (!P) renderList(); };
  renderSidebar = () => {};
  goHome = goHomeNx;
  newProject = newVideo;
  renameProject = () => P && renameVideo({ id: P.id, name: P.name });
  deleteProject = () => P && delVideos([P.id]);
  laStartPanel = laProjectStart;
  frameLabel = fid => { const fs = studioFrames(), k = Math.max(0, fs.findIndex(f => f.id === fid)); return (fs[k]?.frame_name || '').trim() || 'Frame ' + (k + 1); };
  selectFrame = fid => { selectedFrameId = fid; S.phSel = null; render(); };
  setWorkspaceLoading = (on, msg) => { S.bg = on ? (msg || 'Working…') : ''; if (P && !editModeOpen) updateDock();
    const full = on && /export|download|zip/i.test(msg || '');   // an export / download: a full-screen veil so it is clear something is downloading
    let v = q1('#nxBusy'); if (full && !v) { v = document.createElement('div'); v.id = 'nxBusy'; v.innerHTML = '<div class="nx-spin"></div><span></span>'; document.body.appendChild(v); }
    if (v) { v.hidden = !full; if (full) v.querySelector('span').textContent = msg; } };
  showBg = s => { S.bg = s.state === 'running' ? (s.msg || 'Working…') : ''; if (P && !editModeOpen) updateDock(); };
  hideBg = () => { S.bg = ''; if (P && !editModeOpen) updateDock(); };
  const _bump = bumpFrame;
  bumpFrame = fid => { _bump(fid); if (P && !editModeOpen && selectedFrameId === fid) { const f = q1('#nxBigFr'); if (f) f.src = `/preview/${P.id}/${encodeURIComponent(fid)}?v=${frameVer[fid]}`; } };
  const _list = list;
  list = async () => { loadList().then(() => { allProjects = S.list || []; if (!P && !editModeOpen) renderList(); }); };
  const _open = openEditMode;
  /* a frame picked from the toolkit is a finished design: in Edit layers every text and shape of it is its own layer at once */
  const tkLayers = fid => { const f = P?.spec?.frames?.find(x => x.id === fid); if (f && f.tk_from && !f.page && !S.tkDetaching?.[fid]) { (S.tkDetaching = S.tkDetaching || {})[fid] = 1; setTimeout(() => frameStateCall(fid, 'detach', 'Each text and shape of this toolkit frame is its own layer').finally(() => { delete S.tkDetaching[fid]; }), 300); } };
  openEditMode = fid => { S.etab = 'layers'; window.nxZoom = 1; window.nxPan = { x: 0, y: 0 }; selectedCanvasLayer = null; _open(fid); decorateEdit();
    { const fr = studioFrames().find(f => String(f.id) === String(fid)), rg = q1('#nxERegen'); if (rg) rg.hidden = !!fr?.imported; }   /* an imported graphic has nothing to make again from */ editCaption(); stripDecor(); scriptTab(); tkLayers(fid); };
  const _sel = selectEditFrame;
  selectEditFrame = fid => { selectedCanvasLayer = null; _sel(fid); if (q1('#editModeApp .nx-ui')) { editTopBar(); editCaption(); stripDecor(); ancTabVisible(); try { renderPresenter(); } catch (_) {} scriptTab(); tkLayers(fid); } };
  const _strip = buildEditFrameStrip;
  buildEditFrameStrip = () => { _strip(); stripDecor(); };
  const _exit = exitEditMode;
  exitEditMode = async () => { window.nxZoom = 1; window.nxPan = { x: 0, y: 0 }; await _exit(); };
  const _fit = fitCanvasEdit;
  fitCanvasEdit = function () {
    _fit(); bindEditWheel();
    const tb = q1('#editModeApp .nx-etools'), vp = q1('#canvasEditViewport');
    if (tb && vp) tb.style.top = Math.max(10, vp.offsetTop + stageView.oy - tb.offsetHeight - 12) + 'px';
  };
  void _list;

  try { themes = await api('/api/themes'); } catch (e) { S.err = e.message; }
  try { themeMeta = await api('/api/theme-meta'); } catch (_) {}
  if (EMBED && LA.id) {
    const done = () => document.documentElement.classList.remove('la-boot'); setTimeout(done, 10000);
    try {
      loadingView('', 'Opening this project’s graphics…');
      document.documentElement.classList.remove('la-boot');
      const r = await api('/api/la/project/' + encodeURIComponent(LA.id)).catch(() => ({}));
      loadList();
      if (r && r.project_id) { try { await open_(r.project_id); return; } catch (_) {} }
      laProjectStart();
    } finally { done(); }
    return;
  }
  document.documentElement.classList.remove('la-boot');
  renderList();
  await loadList();
  allProjects = S.list || [];
  if (!P) renderList();
};
})();

/* tooltips: one floating box for every data-tip (and title: the browser's own waits ~2 s and looks different), shown after 250 ms,
   placed under the thing (above it near the bottom), always inside the window - never cut off by a panel's edge */
(() => {
  document.body.classList.add('nx-tipjs');
  let tip = null, at = null, timer = 0;
  const box = () => tip || (tip = Object.assign(document.createElement('div'), { id: 'nxTip', role: 'tooltip' }), document.body.appendChild(tip), tip);
  const hide = () => { clearTimeout(timer); at = null; if (tip) tip.classList.remove('on'); };
  const show = el => {
    const t = el.getAttribute('data-tip'); if (!t || !document.contains(el)) return;
    const b = box(); b.textContent = t; b.style.left = '0px'; b.style.top = '0px';
    const r = el.getBoundingClientRect(), w = b.offsetWidth, h = b.offsetHeight, W = innerWidth, H = innerHeight;
    let x = r.left + r.width / 2 - w / 2, y = r.bottom + 6;
    if (el.classList.contains('tip-up') || y + h > H - 6) y = r.top - h - 6;
    x = Math.max(6, Math.min(W - w - 6, x)); y = Math.max(6, y);
    b.style.left = x + 'px'; b.style.top = y + 'px'; b.classList.add('on');
  };
  document.addEventListener('mouseover', e => {
    const el = e.target.closest && e.target.closest('[data-tip],[title]'); if (el === at) return; hide(); if (!el || el.closest('svg') && !el.closest('button,a')) return;
    if (el.matches('.canvas-parent-layer-outline,.canvas-parent-resize-handle')) { el.removeAttribute('title'); return; }   // the outlines on the canvas: no tooltip over the picture
    if (el.hasAttribute('title')) { const t = el.getAttribute('title'); el.removeAttribute('title'); if (t && !el.hasAttribute('data-tip')) el.setAttribute('data-tip', t); }
    if (!el.getAttribute('data-tip')) return;
    at = el; timer = setTimeout(() => { if (at === el) show(el); }, 250);
  }, true);
  document.addEventListener('mouseout', e => { if (at && !(e.relatedTarget && at.contains(e.relatedTarget))) hide(); }, true);
  ['mousedown', 'scroll', 'keydown', 'blur'].forEach(k => addEventListener(k, hide, true));
})();

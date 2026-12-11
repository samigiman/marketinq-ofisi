// Kiçik köməkçilər: riyaziyyat, təsadüf, mətn.
export const PI = Math.PI;
export const rand = (a, b) => a + Math.random() * (b - a);
export const pick = a => a[Math.floor(Math.random() * a.length)];
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const wrapA = a => { while (a > PI) a -= 2 * PI; while (a < -PI) a += 2 * PI; return a; };
export const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const hash = s => { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) | 0; return Math.abs(h); };
export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const seeded = seed => { let s = seed % 2147483647 || 1; return () => (s = s * 16807 % 2147483647) / 2147483647; };
// Qısa düz mətn: markdown vurğularını, kodu, başlıq və keçid işarələrini götürür (balon və status sətri üçün).
export const plainText = s => String(s ?? '')
  .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  .replace(/(\*\*|__)(.+?)\1/g, '$2')
  .replace(/(^|[\s(\[«"“])([*_])(?!\s)([^*_\n]+?)\2(?=$|[\s).,!?:;»"”\]])/g, '$1$3')
  .replace(/`+([^`]*)`+/g, '$1')
  .replace(/^\s{0,3}(#{1,6}|>|[-*+])\s+/gm, '')
  .replace(/(^|\s)_(?=\()/g, '$1').replace(/\)_(?=$|[\s.,!?])/g, ')') // axın yarımçıqdırsa: «_(demo»
  .replace(/[ \t]{2,}/g, ' ');
export const initials = name => String(name).split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();

// Ofis saatı (simulyasiya vaxtı, dəqiqə).
export const clock = { min: 9 * 60 };
export const clockStr = () => { const m = Math.floor(clock.min) % (24 * 60); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };

// Modullar arası çağırışlar (dövri import olmasın deyə): ui.js doldurur.
export const hooks = { select: () => {}, log: () => {}, toast: () => {}, openComputer: () => {}, renderCampaign: () => {} };

// Xətti ikonlar (Lucide əsasında, 1.5 qalınlıq). icon('users') → <svg>
const P = {
  moon: '<path d="M20.9 13.4A8.9 8.9 0 0 1 10.6 3.1a9 9 0 1 0 10.3 10.3Z"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  expand: '<path d="M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4"/>',
  contract: '<path d="M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5"/>',
  walk: '<circle cx="13" cy="4" r="2"/><path d="m8 22 3-6m5 6-3-7 1-6 3 3h3M6 13l3-4 4-1"/>',
  plus: '<path d="M5 12h14m-7-7v14"/>',
  minus: '<path d="M5 12h14"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M19 5l-1.5 1.5m-11 11L5 19"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2.1 2.1m8.6 8.6 2.1 2.1M5.6 18.4l2.1-2.1m8.6-8.6 2.1-2.1"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  rocket: '<path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0"/><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/>',
  star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9Z"/>',
  flag: '<path d="M4 22V4m0 0h12l-2 4 2 4H4"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  folder: '<path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z"/>',
  book: '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>',
  video: '<path d="m22 8-6 4 6 4V8Z"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
  tag: '<path d="M12 2H2v10l9.29 9.29a1 1 0 0 0 1.41 0l8.59-8.59a1 1 0 0 0 0-1.41Z"/><circle cx="7" cy="7" r="1"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
  monitor: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
  file: '<path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5Z"/><path d="M14 2v6h6"/>',
  dir: '<path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z"/>',
  terminal: '<path d="m4 17 6-6-6-6M12 19h8"/>',
  pause: '<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9v12h14V9"/><path d="M10 21v-6h4v6"/>',
  chat: '<path d="M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4.2A8 8 0 1 1 20 12Z"/>',
  dots: '<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  external: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  phone: '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  arrowl: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
  arrowr: '<path d="M5 12h14M12 5l7 7-7 7"/>',
  gauge: '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
  refresh: '<path d="M3 12a9 9 0 0 1 15-6.7L21 8M21 3v5h-5M21 12a9 9 0 0 1-15 6.7L3 16M3 21v-5h5"/>',
};
export const icon = (name, size = 18) => `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;

// Vaxt və pul formatları (Komanda Mərkəzi). Vaxt yerli saatdadır.
const p2 = n => String(n).padStart(2, '0');
export const hm = ms => { const d = new Date(ms); return `${p2(d.getHours())}:${p2(d.getMinutes())}`; };
export const dayKey = ms => { const d = new Date(ms); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
export function dayLabel(ms, now = Date.now()) {
  const d = new Date(ms), k = dayKey(ms);
  if (k === dayKey(now)) return 'Bu gün';
  if (k === dayKey(now - 864e5)) return 'Dünən';
  return `${p2(d.getDate())}.${p2(d.getMonth() + 1)}.${d.getFullYear()}`;
}
// "indicə", "5 dəq əvvəl", "3 saat əvvəl", "2 gün əvvəl"
export function ago(ms, now = Date.now()) {
  const m = Math.floor(Math.max(0, now - ms) / 60000);
  if (m < 1) return 'indicə';
  if (m < 60) return `${m} dəq əvvəl`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h} saat əvvəl` : `${Math.floor(h / 24)} gün əvvəl`;
}
// Ada Azərbaycan hal şəkilçisi: gen (-ın/-in/-un/-ün), dat (-a/-ə). Saitə bitəndə n/y bitişdirici əlavə olunur.
export function nameCase(name, kind) {
  const s = String(name || '').trim(); if (!s) return '';
  const low = s.toLocaleLowerCase('az'), v = [...low].filter(c => 'aıouəeiöü'.includes(c)), last = v[v.length - 1] || 'a';
  const endV = 'aıouəeiöü'.includes(low[low.length - 1]);
  if (kind === 'dat') return s + (endV ? 'y' : '') + ('aıou'.includes(last) ? 'a' : 'ə');
  const h = { a: 'ı', ı: 'ı', o: 'u', u: 'u', 'ə': 'i', e: 'i', i: 'i', 'ö': 'ü', 'ü': 'ü' }[last];
  return s + (endV ? 'n' : '') + h + (endV ? '' : 'n');
}
export function dur(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s} san`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m} dəq ${p2(s % 60)} san` : `${Math.floor(m / 60)} saat ${p2(m % 60)} dəq`;
}
// USD: kiçik məbləğlərdə daha çox rəqəm, ki 0.004 "0.00" kimi görünməsin.
export const usd = n => { n = +n || 0; if (n === 0) return '$0'; if (n < 0.0001) return '<$0.0001'; return '$' + (n < 1 ? n.toFixed(4).replace(/0{1,2}$/, '') : n.toFixed(2)); };

// Nəticə faylı linki (live.js [data-file] klikini tutur).
export const fileLink = (file, title, text = 'bax') => `<a href="#" class="flink" data-file="${esc(file)}" data-title="${esc(title)}">${text}</a>`;

// Ekran oxuyucu üçün nəzakətli elan (görünmür). Eyni mətn təkrar gələndə də oxunur.
export function announce(msg) {
  let el = document.getElementById('sr');
  if (!el) { el = document.createElement('div'); el.id = 'sr'; el.className = 'sr'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite'); document.body.appendChild(el); }
  el.textContent = '';
  setTimeout(() => { el.textContent = msg; }, 40);
}

/* ---------------- modal pəncərələr: yerli <dialog> + showModal ----------------
   Fokus pəncərəyə keçir və orada qalır (Tab dövr edir), Esc bağlayır, arxa plan inert olur,
   bağlananda fokus açana qayıdır (açan element yoxdursa dokun birinci düyməsinə). */
const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),textarea:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';
const visible = e => e.getClientRects().length > 0;
export function initDialog(dlg) {
  if (dlg._init) return dlg; dlg._init = true;
  let downOnBackdrop = false;
  dlg.addEventListener('pointerdown', e => { downOnBackdrop = e.target === dlg; });
  dlg.addEventListener('click', e => {
    if ((e.target === dlg && downOnBackdrop) || e.target.closest('[data-close]')) dlg.close();
    downOnBackdrop = false;
  });
  dlg.addEventListener('keydown', e => {
    if (e.key !== 'Tab') return;
    const f = [...dlg.querySelectorAll(FOCUSABLE)].filter(visible); if (!f.length) { e.preventDefault(); return; }
    const first = f[0], last = f[f.length - 1], cur = document.activeElement;
    if (e.shiftKey && (cur === first || cur === dlg)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && cur === last) { e.preventDefault(); first.focus(); }
  });
  dlg.addEventListener('close', () => {
    let o = dlg._opener; const key = dlg._openerFile; dlg._opener = null;
    if ((!o || !o.isConnected) && key) o = document.querySelector(`[data-file="${CSS.escape(key)}"]`); // panel yenidən çəkilibsə eyni faylın düyməsi
    const t = o && o.isConnected && visible(o) ? o : document.querySelector('#stage canvas');
    t?.focus({ preventScroll: true });
    dlg.dispatchEvent(new CustomEvent('dlgclose'));
  });
  return dlg;
}
export function openDialog(dlg, opener = document.activeElement) {
  initDialog(dlg);
  if (dlg.open) return;
  dlg._opener = opener instanceof HTMLElement ? opener : null; dlg._openerFile = dlg._opener?.dataset?.file || null;
  dlg.showModal();
}
export const closeAllDialogs = () => document.querySelectorAll('dialog[open]').forEach(d => d.close());

// Təsdiq pəncərəsi (confirm() əvəzinə): Promise<boolean>. Ləğv düyməsi əvvəlcədən seçilir.
export function confirmDialog({ title, text, ok = 'Təsdiq et', cancel = 'Ləğv et', danger = false }) {
  let d = document.getElementById('confDlg');
  if (!d) {
    document.body.insertAdjacentHTML('beforeend', `<dialog class="dlg" id="confDlg" aria-labelledby="confH" aria-describedby="confT"><form method="dialog">
      <div class="hd"><h3 id="confH"></h3></div><div class="bd"><p id="confT"></p>
      <p class="acts"><button class="btn" value="cancel" autofocus></button><button class="btn" value="ok" id="confOk"></button></p></div></form></dialog>`);
    d = document.getElementById('confDlg'); initDialog(d);
  }
  d.querySelector('#confH').textContent = title; d.querySelector('#confT').textContent = text;
  const [c, o] = d.querySelectorAll('.acts button'); c.textContent = cancel; o.textContent = ok;
  o.className = 'btn ' + (danger ? 'danger fill' : 'primary');
  d.returnValue = '';
  return new Promise(res => { d.addEventListener('close', () => res(d.returnValue === 'ok'), { once: true }); openDialog(d); });
}

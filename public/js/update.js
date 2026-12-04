// Yeniləmə: yeni versiya çıxanda yuxarı solda (üst zolaqda) «Yeniləmə var» nişanı, pəncərədə dəyişikliklərin siyahısı və «Yenilə» düyməsi,
// Ofis panelinin sonunda isə versiya sətri. Server tərəfi: update.mjs və server.mjs (/api/update). Stil: css/ofis.css (yeniləmə).
// Telefondan (live.remote) yalnız məlumat görünür: yeniləmə ofisin kompüterindən edilir.
import { esc, icon, hooks, announce, initDialog, openDialog, confirmDialog, closeAllDialogs } from './util.js';
import { live } from '../live.js';

let st = null;          // serverin son cavabı (GET /api/update)
let phase = 'idle';     // idle | busy | restarting | manual | timeout
let err = '';           // «Yenilə» alınmayanda serverin səbəbi
let note = '';          // qısa vəziyyət sətri (pəncərədə və versiya sətrində): «Yoxlanılır…», «Ən son versiyadır»
let noteT = 0, checking = false;

const $ = id => document.getElementById(id);
// Tarix az-AZ qaydası ilə («2 dekabr 2026, 10:53»). Ay adları əl ilə: bəzi brauzerlərdə az-AZ dil məlumatı yoxdur və «M12» çıxır.
const AY = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avqust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr'];
const fmt = (iso, time = false) => {
  const d = new Date(iso); if (!iso || isNaN(d)) return '';
  const p2 = n => String(n).padStart(2, '0');
  return `${d.getDate()} ${AY[d.getMonth()]} ${d.getFullYear()}${time ? `, ${p2(d.getHours())}:${p2(d.getMinutes())}` : ''}`;
};
const MSG = {
  busy: 'Yenilənir…',
  restarting: 'Yeniləndi. Ofis yenidən başlayır…',
  manual: 'Yeniləndi. Dəyişikliklərin işləməsi üçün serveri dayandırıb yenidən başladın: terminalda Ctrl+C, sonra npm start',
  timeout: 'Server geri qayıtmadı. Terminalda npm start ilə başladın.',
};

async function load(fresh = false) {
  const r = await fetch('/api/update' + (fresh ? '?fresh=1' : ''), { cache: 'no-store' });
  if (!r.ok) throw new Error(`Xəta ${r.status}`);
  st = await r.json();
  paint();
  return st;
}
function setNote(text, ms = 0) {
  clearTimeout(noteT); note = text; paint();
  if (text) announce(text);
  if (ms) noteT = setTimeout(() => { note = ''; paint(); }, ms);
}

/* ---------------- nişan (yuxarı sol, üst zolaq) ---------------- */
function paintChip() {
  const holder = $('officeUpdate'); if (!holder) return;
  const show = phase !== 'idle' || (st?.behind > 0);
  let b = $('updChip');
  if (!show) { if (b) { const had = b === document.activeElement; b.remove(); if (had) { const m = $('btnManage'); (m?.getClientRects().length ? m : $('barManage'))?.focus({ preventScroll: true }); } } return; }
  if (!b) {
    b = document.createElement('button'); b.type = 'button'; b.id = 'updChip'; b.className = 'upd-chip';
    b.onclick = () => openUpdate(b);
    holder.appendChild(b);
  }
  const text = phase === 'busy' || phase === 'restarting' ? 'Yenilənir…' : phase === 'manual' || phase === 'timeout' ? 'Yenidən başladın' : 'Yeniləmə var';
  if (b.dataset.t === text) return;
  b.dataset.t = text; b.title = text === 'Yeniləmə var' ? 'Yeni versiya var: nə dəyişib, bax' : text;
  b.setAttribute('aria-label', text);
  b.innerHTML = `<span class="chip ok">${icon('refresh', 14)}${text}</span>`;
}

/* ---------------- pəncərə ---------------- */
document.body.insertAdjacentHTML('beforeend', `<dialog class="dlg" id="updDlg" aria-labelledby="updH"><div class="hd"><h3 id="updH">Yeni versiya</h3><button class="iconbtn" type="button" data-close aria-label="Bağla">${icon('x')}</button></div><div class="bd" id="updB"></div></dialog>`);
const dlg = $('updDlg');
initDialog(dlg);

function paintDlg() {
  const bd = $('updB'); if (!bd || !st) return;
  if (phase === 'restarting' || phase === 'manual' || phase === 'timeout') {
    bd.innerHTML = `<p id="updS" role="status" tabindex="-1"${phase === 'timeout' ? ' class="upd-bad"' : ''}>${esc(MSG[phase])}</p>
      ${phase === 'restarting' ? '<p class="hint">Bu bir neçə saniyə çəkir. Səhifə özü yenilənəcək.</p>' : '<p class="acts"><button class="btn" type="button" data-close>Bağla</button></p>'}`;
    return;
  }
  const busy = phase === 'busy', dis = busy ? ' disabled' : '';
  const from = fmt(st.current?.date, true), to = fmt(st.latest?.date, true);
  const head = st.behind > 0
    ? `<p><b>${+st.behind} dəyişiklik</b></p>
      <p class="small muted">${from ? `Sizdəki versiya: ${esc(from)}` : ''}${from && to ? '<br>' : ''}${to ? `Yeni versiya: ${esc(to)}` : ''}</p>
      ${st.notes?.length ? `<ul class="upd-notes">${st.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
      <p class="hint">Sizin ayarlarınız, işçiləriniz, yaddaş və fayllar yerində qalır.</p>`
    : `<p>Ən son versiyadır.</p>${from ? `<p class="small muted">Sizdəki versiya: ${esc(from)}</p>` : ''}`;
  const can = st.behind > 0 && st.canUpdate && !live.remote;
  const why = st.behind > 0 && !can ? (live.remote && st.canUpdate ? 'Yeniləmə yalnız ofisin kompüterindən edilir.' : st.message || 'İndi yeniləmək olmur.') : (!st.behind && st.message) || '';
  bd.innerHTML = `${head}
    ${why ? `<p class="upd-why">${esc(why)}</p>` : ''}
    ${err ? `<p class="mk-err" id="updE" role="alert">${esc(err)}</p>` : ''}
    <p class="upd-s" id="updS" role="status" tabindex="-1">${esc(busy ? MSG.busy : note)}</p>
    <p class="acts"><button class="tbtn" type="button" id="updRe"${dis || (checking ? ' disabled' : '')}>Yenidən yoxla</button><button class="btn" type="button" data-close${dis}${can ? '' : ' autofocus'}>Sonra</button>${can ? `<button class="btn primary" type="button" id="updGo"${dis}>Yenilə</button>` : ''}</p>`;
  const re = $('updRe'); if (re) re.onclick = () => recheck(re.id);
  const go = $('updGo'); if (go) go.onclick = apply;
}
export function openUpdate(opener = document.activeElement) {
  if (!st) return;
  if (phase === 'idle') { err = ''; clearTimeout(noteT); note = ''; }
  paintDlg();
  openDialog(dlg, opener);
}

// Yenidən yoxla: server mənbədən təzə vəziyyəti götürür (dəqiqədə bir dəfədən çox yox).
async function recheck(focusId) {
  if (checking || phase !== 'idle') return st;
  checking = true; err = ''; setNote('Yoxlanılır…');
  let ok = true;
  try { await load(true); } catch { ok = false; }
  checking = false;
  setNote(!ok ? 'Server cavab vermədi. Yenidən cəhd edin.' : st.behind > 0 ? '' : st.message || 'Ən son versiyadır', 5000);
  if (focusId) $(focusId)?.focus({ preventScroll: true });
  return ok ? st : null;
}

async function apply() {
  if (phase !== 'idle') return;
  phase = 'busy'; err = ''; note = ''; paint();
  $('updS')?.focus({ preventScroll: true });
  let r = null, j = {};
  try { r = await fetch('/api/update', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }); j = await r.json().catch(() => ({})); }
  catch { r = null; }
  if (phase !== 'busy') return; // «done» hadisəsi cavabdan əvvəl gəlib
  if (!r?.ok) {
    phase = 'idle'; err = !r ? 'Server cavab vermədi. Yenidən cəhd edin.' : j.error || `Alınmadı (xəta ${r.status}).`;
    paint(); announce(err); ($('updGo') || dlg.querySelector('[data-close]'))?.focus({ preventScroll: true });
    load().catch(() => {});
    return;
  }
  if (!j.updated) { phase = 'idle'; await load().catch(() => {}); setNote('Ən son versiyadır', 5000); dlg.querySelector('.acts [data-close]')?.focus({ preventScroll: true }); return; }
  finish(!!j.restarting);
}
// Yeniləmə bitdi: ya server özü yenidən başlayır (gözlə və səhifəni yenilə), ya da əl ilə başlatmaq lazımdır.
function finish(restarting) {
  if (phase === 'restarting' || phase === 'manual') return;
  phase = restarting ? 'restarting' : 'manual';
  if (st) st = { ...st, behind: 0, notes: [] };
  paint(); announce(MSG[phase]);
  if (dlg.open) $('updS')?.focus({ preventScroll: true }); else hooks.toast(MSG[phase]);
  if (restarting) waitRestart();
}
// Server sönüb yenidən qalxana qədər gözləyir: əvvəl sorğu alınmamalıdır (və ya ən azı 3 saniyə keçməlidir), sonra cavab gəlməlidir.
async function waitRestart() {
  const t0 = Date.now(); let down = false;
  while (Date.now() - t0 < 180000) {
    await new Promise(r => setTimeout(r, 2000));
    let ok = false;
    try { const c = new AbortController(), t = setTimeout(() => c.abort(), 1800); ok = (await fetch('/api/health', { cache: 'no-store', signal: c.signal })).ok; clearTimeout(t); } catch { ok = false; }
    if (!ok) down = true;
    else if (down || Date.now() - t0 >= 3000) { location.reload(); return; }
  }
  phase = 'timeout'; paint(); announce(MSG.timeout);
  if (dlg.open) $('updS')?.focus({ preventScroll: true }); else hooks.toast(MSG.timeout);
}

/* ---------------- Ofis panelinin sonundakı versiya sətri ---------------- */
const verInner = () => {
  if (!st) return '';
  const v = st.current ? `Versiya: <span class="mono">${esc(st.current.sha)}</span> · ${esc(fmt(st.current.date))}` : '';
  const head = v ? `<span>${v}</span>` : '';
  // «Ofisi söndür»: yalnız ofis arxa planda (pəncərəsiz) işləyəndə və ofisin öz kompüterində
  const quit = st.background && !live.remote ? `<button class="tbtn" type="button" id="verQuit">Ofisi söndür</button>` : '';
  if (!st.supported) return `${head}<span>${esc(st.message || '')}</span>${quit}`;
  return `${head}${note ? `<span class="ver-n">${esc(note)}</span>` : `<button class="tbtn" type="button" id="verChk">Yeniləməni yoxla</button>`}${quit}`;
};
export const versionLine = () => `<p class="ver" id="verLine"${st ? '' : ' hidden'}>${verInner()}</p>`;
function paintVer() {
  const el = $('verLine'); if (!el) return;
  const had = el.contains(document.activeElement) ? document.activeElement.id || 'verChk' : '';
  el.hidden = !st; el.innerHTML = verInner();
  if (had) ($(had !== 'verLine' && had) || $('verChk') || el).focus({ preventScroll: true });
}
document.addEventListener('click', async e => {
  if (!e.target.closest('#verChk')) return;
  $('verLine').tabIndex = -1; // yoxlama zamanı düymə sətirlə əvəz olunur: fokus sətirdə qalsın
  const s = await recheck('verChk');
  if (s?.behind > 0) openUpdate($('verChk'));
});

// Ofisi söndür: təsdiqdən sonra server dayanır, səhifədə yalnız sakit bir sətir qalır.
document.addEventListener('click', async e => {
  const b = e.target.closest('#verQuit'); if (!b || b.disabled) return;
  if (!(await confirmDialog({ title: 'Ofisi söndür', text: 'Ofis söndürüləcək. Yenidən açmaq üçün proqram ikonuna basın.', ok: 'Söndür' }))) return;
  b.disabled = true;
  let r = null, j = {};
  try { r = await fetch('/api/quit', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }); j = await r.json().catch(() => ({})); } catch { r = null; }
  if (!r?.ok) { if (b.isConnected) b.disabled = false; hooks.toast(!r ? 'Server cavab vermədi. Yenidən cəhd edin.' : j.error || `Söndürülmədi (xəta ${r.status}).`); $('verQuit')?.focus({ preventScroll: true }); return; }
  closeAllDialogs();
  for (const el of document.body.children) el.inert = true;
  document.body.insertAdjacentHTML('beforeend', '<div class="off-page" id="offPage" role="status" tabindex="-1"><p>Ofis söndürüldü. Bu pəncərəni bağlaya bilərsiniz.</p></div>');
  $('offPage').focus();
});

function paint() { paintChip(); paintVer(); if (dlg.open) paintDlg(); }

/* ---------------- hadisələr ---------------- */
live.sub('hello', () => {
  if (phase === 'manual' || phase === 'timeout' || phase === 'restarting') { location.reload(); return; } // server yenidən qalxıb
  load().catch(() => {});
});
live.sub('update', ev => {
  if (ev.phase === 'available') {
    if (phase !== 'idle') return;
    st = { supported: true, notes: [], current: null, latest: null, canUpdate: false, ...st, behind: +ev.behind || 1 };
    paint(); load().catch(() => {});
  }
  if (ev.phase === 'done') finish(!!ev.restarting); // başqa pəncərədən yenilənibsə də
});

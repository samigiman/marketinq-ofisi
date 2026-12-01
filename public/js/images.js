// Şəkillər: işçidən vektor dizayn və ya foto istəmək (personaj panelində «Şəkil hazırla»), qalereya («İşlər» pəncərəsində «Şəkillər»),
// böyük baxış pəncərəsi (yükləmə, Drive) və vektor dizaynın brauzerdə PNG-yə çevrilməsi.
// Şəkil həmişə <img src="/api/image/file?..."> ilə göstərilir: SVG mətni səhifəyə heç vaxt yazılmır.
import { esc, icon, hooks, announce, initDialog, openDialog, dayLabel, hm } from './util.js';
import { byId } from './agents.js';
import { DEPTS, TEAM } from '../team.js';
import { live } from '../live.js';

const $ = id => document.getElementById(id);
const FORMATS = { post: ['Post', '1:1', 1080, 1080], story: ['Story', '9:16', 1080, 1920], banner: ['Banner', '16:9', 1920, 1080] };
const KINDS = { vector: 'Vektor', ai: 'Foto' };
const NO_SOURCE = 'Foto üçün ChatGPT abunəliyini qoşun və ya Ayarlarda şəkil açarı yazın';
const st = { list: [], sources: null, loaded: false, seq: 0 };
const draft = {}; // agentId → { brief, kind, format }: panel yenidən çəkiləndə yazılan itməsin
const sending = new Set(), failMsg = {};

const nameOf = id => byId(id)?.def.name || TEAM.find(t => t.id === id)?.name || 'Ofis';
const fmt = im => FORMATS[im.format] || FORMATS.post;
const fileUrl = (im, f) => `/api/image/file?id=${encodeURIComponent(im.id)}&f=${f}`;
// Göstərmək üçün: vektor varsa o (kəskin qalır), yoxsa PNG.
const viewUrl = im => fileUrl(im, im.svg ? 'svg' : 'png');
const fileName = (im, ext) => `${(im.brief || 'sekil').toLocaleLowerCase('az').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 40) || 'sekil'}.${ext}`;
const when = t => `${dayLabel(t)} ${hm(t)}`;
const safeLink = u => (typeof u === 'string' && /^https:\/\/[^\s"'<>]+$/.test(u) ? u : '');
const badges = im => `<span class="chip">${KINDS[im.kind] || 'Şəkil'}</span>${im.demo ? '<span class="chip sim">nümunə</span>' : ''}`;

/* ---------------- siyahı ---------------- */
function upsert(im) {
  const i = st.list.findIndex(x => x.id === im.id);
  if (i < 0) { st.list.unshift(im); return; }
  // sorğunun cavabı «hazırdır» hadisəsindən gec gələ bilər: bitmiş şəkil geriyə «hazırlanır» olmasın
  if (im.status === 'running' && st.list[i].status !== 'running') return;
  st.list[i] = { ...st.list[i], ...im, png: st.list[i].png || im.png };
}
export async function loadImages() {
  if (!live.on) return;
  const seq = ++st.seq;
  let r; try { r = await live.images(); } catch { return; }
  if (seq !== st.seq) return;
  st.list = r.images || []; st.sources = r.sources || null; st.loaded = true;
  paintAll();
  // köhnə dizaynların PNG-si yoxdursa, sakitcə bir-bir çevir
  for (const im of st.list.slice(0, 8)) await ensurePng(im);
}
function paintAll() { paintGallery(); paintMine(); paintSource(); if (cur) paintPreview(); }

/* ---------------- SVG → PNG (brauzerdə, hər şəkil üçün bir dəfə) ---------------- */
const pngTried = new Set();
async function ensurePng(im) {
  if (!im || im.status !== 'done' || !im.svg || im.png || pngTried.has(im.id)) return;
  pngTried.add(im.id);
  let url = '';
  try {
    let text = await fetch(fileUrl(im, 'svg')).then(r => (r.ok ? r.text() : Promise.reject(new Error('svg'))));
    const vb = text.slice(0, 800).match(/viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
    let w = Math.round(+vb?.[1] || fmt(im)[2]), h = Math.round(+vb?.[2] || fmt(im)[3]);
    if (!(w > 0 && h > 0)) return;
    const k = Math.min(1, 4096 / Math.max(w, h)); w = Math.round(w * k); h = Math.round(h * k);
    // kök elementdə ölçü yoxdursa bəzi brauzerlər şəkli 0×0 sayır
    const root = text.match(/<svg\b[^>]*>/i)?.[0] || '';
    if (!/\swidth\s*=/.test(root)) text = text.replace(/<svg\b/i, `<svg width="${w}" height="${h}"`);
    url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
    const pic = new Image();
    await new Promise((ok, bad) => { pic.onload = ok; pic.onerror = () => bad(new Error('img')); pic.src = url; });
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    cv.getContext('2d').drawImage(pic, 0, 0, w, h);
    const blob = await new Promise(ok => cv.toBlob(ok, 'image/png'));
    if (!blob) return;
    const r = await fetch(`/api/image/png?id=${encodeURIComponent(im.id)}`, { method: 'POST', headers: { 'content-type': 'image/png' }, body: blob });
    if (!r.ok) return;
    const now = st.list.find(x => x.id === im.id); if (now) now.png = true;
    if (cur?.id === im.id) paintPreview();
  } catch { /* alınmasa qalereya SVG-ni göstərir */ } finally { if (url) URL.revokeObjectURL(url); }
}

/* ---------------- personaj paneli: «Şəkil hazırla» ---------------- */
let mineFor = null;
const seg = (name, list, val) => `<div class="switch" role="radiogroup" aria-label="${name === 'imgKind' ? 'Növ' : 'Format'}">${list.map(([v, t, small]) =>
  `<label><input type="radio" name="${name}" value="${v}"${v === val ? ' checked' : ''}> ${t}${small ? ` <span class="imgf-r">${small}</span>` : ''}</label>`).join('')}</div>`;
export function imageBlock(a) {
  const d = (draft[a.id] ||= { brief: '', kind: 'vector', format: 'post' });
  return `<section class="imgf-sec" aria-labelledby="imgFH"><h3 class="lab" id="imgFH">Şəkil hazırla</h3>
    <form class="imgf" id="imgForm" novalidate>
      <label class="sr" for="imgBrief">Şəkildə nə olsun</label>
      <textarea id="imgBrief" rows="2" maxlength="400" placeholder="məs: Yay endirimi üçün poster, böyük başlıq və qısa çağırış" aria-describedby="imgErr">${esc(d.brief)}</textarea>
      <div class="imgf-opts">${seg('imgKind', [['vector', 'Vektor dizayn'], ['ai', 'Foto']], d.kind)}${seg('imgFormat', Object.entries(FORMATS).map(([k, f]) => [k, f[0], f[1]]), d.format)}</div>
      <p class="hint" id="imgNoSrc" hidden>${NO_SOURCE}</p>
      <p class="mk-err" id="imgErr" role="alert" hidden></p>
      <button class="btn primary" type="submit" id="imgGo">Şəkil hazırla</button>
    </form>
    <ul class="imgf-list" id="imgMine" aria-live="polite"></ul></section>`;
}
export function wireImageBlock(a) {
  const form = $('imgForm'); if (!form) return;
  mineFor = a.id;
  const d = draft[a.id];
  $('imgBrief').oninput = e => { d.brief = e.target.value; if (!$('imgErr').hidden) showErr(''); };
  form.querySelectorAll('input[name=imgKind]').forEach(r => (r.onchange = () => { d.kind = r.value; }));
  form.querySelectorAll('input[name=imgFormat]').forEach(r => (r.onchange = () => { d.format = r.value; }));
  form.onsubmit = e => { e.preventDefault(); request(a); };
  $('imgMine').onclick = e => { const b = e.target.closest('[data-img]'); if (b) openPreview(b.dataset.img, b); };
  paintSource(); paintMine();
  if (failMsg[a.id]) showErr(failMsg[a.id]);
  if (live.on && !st.loaded) loadImages();
}
const showErr = msg => { const el = $('imgErr'); if (!el) return; el.textContent = msg; el.hidden = !msg; if (mineFor) failMsg[mineFor] = msg; };
// Foto üçün mənbə yoxdursa seçim bağlanır və səbəbi yazılır.
function paintSource() {
  const ai = document.querySelector('#imgForm input[name=imgKind][value=ai]'); if (!ai) return;
  const off = !!st.sources && !st.sources.any;
  ai.disabled = off; $('imgNoSrc').hidden = !off;
  if (off && ai.checked) { const v = document.querySelector('#imgForm input[name=imgKind][value=vector]'); v.checked = true; if (draft[mineFor]) draft[mineFor].kind = 'vector'; }
  const go = $('imgGo'); if (go) { const busy = sending.has(mineFor); go.disabled = busy; go.textContent = busy ? 'Göndərilir…' : 'Şəkil hazırla'; }
}
async function request(a) {
  if (sending.has(a.id)) return;
  const d = draft[a.id], brief = d.brief.replace(/\s+/g, ' ').trim();
  const here = () => mineFor === a.id && $('imgForm');
  if (!live.on) { showErr('Şəkil üçün server lazımdır.'); return; }
  if (!brief) { showErr('Şəkildə nə olacağını yazın.'); $('imgBrief').focus(); return; }
  failMsg[a.id] = ''; if (here()) showErr('');
  sending.add(a.id); paintSource();
  try {
    const { image } = await live.imageRequest(a.id, brief, d.kind, d.format);
    upsert(image); d.brief = '';
    if (here()) $('imgBrief').value = '';
    announce(`${a.def.name} hazırlayır`);
  } catch (e) {
    failMsg[a.id] = e.message || 'Alınmadı. Yenidən cəhd edin.';
    if (here()) { showErr(failMsg[a.id]); $('imgBrief').focus(); }
  }
  sending.delete(a.id);
  paintAll();
}
function paintMine() {
  const el = $('imgMine'); if (!el || !el.isConnected) return;
  const list = st.list.filter(i => i.agentId === mineFor).slice(0, 3), name = nameOf(mineFor);
  const ae = document.activeElement, keep = ae && el.contains(ae) ? ae.dataset.img : null;
  el.innerHTML = list.map(im => {
    const f = fmt(im), info = `<span class="imgf-b">${esc(im.brief)}</span><span class="small muted">${KINDS[im.kind] || ''} · ${f[0]} ${f[1]}${im.demo ? ' · nümunə' : ''}</span>`;
    if (im.status === 'running') return `<li class="imgf-i"><span class="imgf-th run" aria-hidden="true"></span><span class="imgf-tx"><b>${esc(name)} hazırlayır…</b>${info}</span></li>`;
    if (im.status === 'failed') return `<li class="imgf-i"><span class="imgf-th" aria-hidden="true"></span><span class="imgf-tx"><b class="imgf-bad">Alınmadı</b><span class="imgf-b">${esc(im.error || im.brief)}</span></span></li>`;
    return `<li><button type="button" class="imgf-i" data-img="${esc(im.id)}" aria-label="Şəkli aç: ${esc(im.brief)}"><span class="imgf-th"><img src="${viewUrl(im)}" alt="" width="56" height="56" loading="lazy" decoding="async"></span><span class="imgf-tx"><b>Hazırdır</b>${info}</span></button></li>`;
  }).join('');
  if (keep) el.querySelector(`[data-img="${CSS.escape(keep)}"]`)?.focus({ preventScroll: true });
}

/* ---------------- qalereya («İşlər» pəncərəsində «Şəkillər») ---------------- */
let galEl = null;
export function showGallery(el) {
  galEl = el;
  if (!el._wired) { el._wired = true; el.addEventListener('click', e => { const b = e.target.closest('[data-img]'); if (b) openPreview(b.dataset.img, b); }); }
  paintGallery();
  if (live.on) loadImages();
}
function paintGallery() {
  const el = galEl; if (!el || !el.isConnected || el.hidden) return;
  if (!live.on) { el.innerHTML = '<div class="empty">Server qoşulu deyil.</div>'; return; }
  if (!st.loaded) { el.innerHTML = '<div class="empty">Yüklənir…</div>'; return; }
  if (!st.list.length) { el.innerHTML = '<div class="empty">Hələ şəkil yoxdur. İşçini seçin, «Tapşırıq» bölməsində <b>Şəkil hazırla</b> ilə istəyin.</div>'; return; }
  const ae = document.activeElement, keep = ae && el.contains(ae) ? ae.dataset.img : null;
  el.innerHTML = `<ul class="gal">${st.list.map(im => {
    const meta = `<span class="gal-b">${esc(im.brief)}</span><span class="small muted">${esc(nameOf(im.agentId))} · ${when(im.at)}</span><span class="gal-tags">${badges(im)}</span>`;
    if (im.status === 'running') return `<li class="gal-c"><span class="gal-t gal-wait">Hazırlanır…</span>${meta}</li>`;
    if (im.status === 'failed') return `<li class="gal-c"><span class="gal-t gal-wait bad">Alınmadı</span>${meta}${im.error ? `<span class="small imgf-bad gal-err">${esc(im.error)}</span>` : ''}</li>`;
    return `<li><button type="button" class="gal-c" data-img="${esc(im.id)}"><span class="gal-t"><img src="${viewUrl(im)}" alt="" width="240" height="240" loading="lazy" decoding="async"></span>${meta}</button></li>`;
  }).join('')}</ul>`;
  if (keep) el.querySelector(`[data-img="${CSS.escape(keep)}"]`)?.focus({ preventScroll: true });
}

/* ---------------- böyük baxış ---------------- */
document.body.insertAdjacentHTML('beforeend', `<dialog class="dlg" id="imgDlg" aria-labelledby="imgH"><div class="hd"><h3 id="imgH">Şəkil</h3><button class="iconbtn" type="button" data-close aria-label="Bağla">${icon('x')}</button></div>
  <div class="bd imgv"><div class="imgv-pic"><img id="imgBig" alt=""></div><div class="imgv-side" id="imgSide"></div></div></dialog>`);
const dlg = $('imgDlg');
initDialog(dlg);
let cur = null, drvBusy = false;
const drvNote = {}; // id → { text, link, folder, bad }
function openPreview(id, opener) {
  const im = st.list.find(x => x.id === id); if (!im || im.status !== 'done') return;
  cur = im; drvBusy = false;
  const big = $('imgBig'); big.src = viewUrl(im); big.alt = im.brief;
  dlg.querySelector('.imgv-pic').dataset.format = FORMATS[im.format] ? im.format : 'post';
  paintPreview();
  openDialog(dlg, opener);
  ensurePng(im);
}
function paintPreview() {
  const im = st.list.find(x => x.id === cur?.id) || cur; if (!im) return;
  cur = im;
  const side = $('imgSide'), f = fmt(im), n = drvNote[im.id], link = safeLink(n?.link) || safeLink(im.drive);
  const ae = document.activeElement, keep = ae && side.contains(ae) ? ae.id : '';
  const canDrive = live.on && !live.remote;
  side.innerHTML = `<p class="imgv-brief">${esc(im.brief)}</p>
    <dl class="imgv-meta"><dt>Müəllif</dt><dd>${esc(nameOf(im.agentId))}</dd><dt>Şöbə</dt><dd>${esc(DEPTS[im.dept]?.name || 'Ümumi')}</dd><dt>Format</dt><dd>${f[0]} ${f[1]}</dd><dt>Tarix</dt><dd>${when(im.at)}</dd></dl>
    <div class="gal-tags">${badges(im)}</div>
    <div class="imgv-acts">${im.png ? `<a class="btn" id="imgPng" href="${fileUrl(im, 'png')}" download="${esc(fileName(im, 'png'))}">PNG yüklə</a>` : ''}${im.kind === 'vector' && im.svg ? `<a class="btn" id="imgSvg" href="${fileUrl(im, 'svg')}" download="${esc(fileName(im, 'svg'))}">SVG yüklə</a>` : ''}${canDrive ? `<button class="btn primary" type="button" id="imgDrv"${drvBusy ? ' disabled' : ''}>${drvBusy ? 'Göndərilir…' : 'Drive-a göndər'}</button>` : ''}</div>
    <div class="imgv-st${n?.bad ? ' bad' : ''}" id="imgDrvS" role="status">${n?.text ? `<p>${esc(n.text)}</p>` : ''}${link ? `<p>${n?.text ? '' : 'Drive-da var: '}<a href="${esc(link)}" target="_blank" rel="noopener">Drive-da aç${icon('external', 14)}</a></p>` : ''}${n?.folder ? `<p class="small muted">Qovluq: ${esc(n.folder)}</p>` : ''}</div>`;
  if ($('imgDrv')) $('imgDrv').onclick = () => sendDrive(im);
  if (keep) $(keep)?.focus({ preventScroll: true });
}
async function sendDrive(im) {
  if (drvBusy) return;
  drvBusy = true; drvNote[im.id] = { text: '' }; paintPreview();
  let note;
  try {
    const r = await live.imageDrive(im.id);
    if (r.demo) note = { text: r.text || 'Demo rejim: Drive-a heç nə göndərilmədi.', folder: r.folder };
    else note = { text: 'Drive-a göndərildi.', link: safeLink(r.link), folder: r.folder };
  } catch (e) { note = { text: e.message || 'Alınmadı. Yenidən cəhd edin.', bad: true }; }
  drvBusy = false; drvNote[im.id] = note;
  if (cur?.id === im.id && dlg.open) { paintPreview(); $('imgDrv')?.focus(); }
  hooks.toast(note.text);
}
// Pəncərə bağlananda açan düymə yenidən çəkilibsə, eyni şəklin düyməsinə qayıt.
dlg.addEventListener('dlgclose', () => {
  const id = cur?.id; cur = null; $('imgBig').removeAttribute('src');
  if (!id || document.activeElement?.dataset?.img === id) return;
  // başqa pəncərə (qalereya) hələ açıqdırsa oradakı düymə: arxadakı panel o vaxt inertdir
  const sel = `[data-img="${CSS.escape(id)}"]`, top = [...document.querySelectorAll('dialog[open]')].pop();
  [...(top || document).querySelectorAll(sel)].find(b => b.getClientRects().length)?.focus({ preventScroll: true });
});

/* ---------------- canlı hadisələr ---------------- */
live.sub('image', ev => {
  const im = ev.image; if (!im?.id) return;
  upsert(im); st.loaded = true;
  const a = byId(im.agentId), name = nameOf(im.agentId);
  if (ev.phase === 'done') { hooks.log(a || null, `şəkil hazırladı: “${esc(im.brief)}”`); hooks.toast(`${name}: şəkil hazırdır`); ensurePng(im); }
  else if (ev.phase === 'error') { hooks.log(a || null, `şəkli hazırlaya bilmədi: ${esc(im.error || '')}`); hooks.toast(`Şəkil alınmadı: ${im.error || 'xəta'}`); }
  paintAll();
});
// Qoşulanda və ayarlar dəyişəndə (məs. şəkil açarı yazılanda) siyahı və mənbələr təzələnir.
live.sub('hello', () => { loadImages(); });
live.sub('setup', () => { loadImages(); });

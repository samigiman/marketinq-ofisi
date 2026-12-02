// Telefondan giriş: ofisin içindən şifrə yaratmaq və müvəqqəti link açmaq (terminal və .env lazım deyil).
// Server: GET/POST /api/setup/remote (yalnız ofisin kompüterindən; telefondan 403). Stil: css/ofis.css (telefondan giriş).
// Şifrə serverdən bir dəfə gəlir: yalnız pəncərə açıq olanda yaddaşda və ekranda qalır, bağlananda silinir, heç yerdə saxlanmır.
import { esc, icon, announce, initDialog, openDialog, confirmDialog } from './util.js';
import { live } from '../live.js';

let view = null;          // serverin son cavabı; null: giriş nöqtələri gizlidir (telefondan açılıb, server yoxdur və ya 403)
const secrets = {};       // { social, office }: bu açılışda yaradılan şifrələr
const errs = {};          // { social, office, link }: sətirdə göstərilən xəta
let busy = '';            // gedən əməl: 'social' | 'office' | 'link-start' | 'link-stop'
let copied = '', copiedT = 0;

const $ = id => document.getElementById(id);
const KIND = {
  social: { h: 'Ulduzgram-a baxmaq', pw: 'Ulduzgram şifrəsi', off: 'Ulduzgram girişi',
    text: 'Bu şifrəni verdiyiniz adam yalnız komandanın Ulduzgram lentinə baxır. Ofisə girə və heç nəyi dəyişə bilmir.' },
  office: { h: 'Ofisi idarə etmək', pw: 'Ofis şifrəsi', off: 'Ofisin idarəsi',
    text: 'Bu şifrə ilə telefondan ofisə baxmaq, danışmaq, iş vermək və işə götürmək olar. Ayarlar yalnız bu kompüterdən dəyişir.' },
};

async function call(action) {
  let r = null, j = {};
  try {
    r = await fetch('/api/setup/remote', action ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action }) } : { cache: 'no-store' });
    j = await r.json().catch(() => ({}));
  } catch { r = null; }
  if (r && j && typeof j.social === 'boolean') { const { error: _e, password: _p, ...v } = j; view = v; }
  return { ok: !!r?.ok, status: r?.status || 0, error: !r ? 'Server cavab vermədi. Yenidən cəhd edin.' : r.ok ? '' : j.error || `Alınmadı (xəta ${r.status}).`, password: r?.ok ? j.password : undefined };
}
async function load() {
  if (live.remote || !live.on) { view = null; paintEntry(); return null; }
  const r = await call();
  if (!r.ok) view = null;
  paintEntry(); if (dlg.open) paintDlg();
  return view;
}

/* ---------------- giriş nöqtəsi: Ofis panelinin sonundakı sakit sətir ---------------- */
export const phoneLine = () => `<p class="ver" id="telLine"${view ? '' : ' hidden'}><button class="tbtn" type="button" id="telOpen">Telefondan giriş</button></p>`;
function paintEntry() { const el = $('telLine'); if (el) el.hidden = !view; }
document.addEventListener('click', e => { const b = e.target.closest('#telOpen'); if (b) openPhone(b); });

/* ---------------- pəncərə ---------------- */
document.body.insertAdjacentHTML('beforeend', `<dialog class="dlg" id="telDlg" aria-labelledby="telH"><div class="hd"><h3 id="telH">Telefondan giriş</h3><button class="iconbtn" type="button" data-close aria-label="Bağla">${icon('x')}</button></div><div class="bd" id="telB"></div></dialog>`);
const dlg = $('telDlg');
initDialog(dlg);
// Bağlananda şifrə həm yaddaşdan, həm səhifədən silinir.
dlg.addEventListener('close', () => { delete secrets.social; delete secrets.office; for (const k of Object.keys(errs)) delete errs[k]; copied = ''; $('telB').innerHTML = ''; });

const stChip = on => `<span class="chip${on ? ' ok' : ''}">${on ? 'Açıqdır' : 'Bağlıdır'}</span>`;
const copyBtn = (key, label) => `<button class="btn sm" type="button" data-copy="${key}" aria-label="${esc(label)}">${icon(copied === key ? 'check' : 'copy', 16)}${copied === key ? 'Kopyalandı' : 'Kopyala'}</button>`;

function rowHtml(kind) {
  const k = KIND[kind], on = !!view[kind], env = !!view.env?.[kind], dis = busy ? ' disabled' : '';
  return `<section class="tel-row" aria-labelledby="telH-${kind}">
    <div class="tel-h"><h4 id="telH-${kind}">${k.h}</h4>${stChip(on)}</div>
    <p class="small muted">${k.text}</p>
    ${env ? '<p class="small tel-env">Şifrə mühit dəyişəni ilə verilib. Onu dəyişmək üçün ofisi başladan ayarı dəyişin.</p>'
      : `<p class="tel-a"><button class="btn sm" type="button" id="telPw-${kind}"${dis}>${busy === kind ? 'Yaradılır…' : on ? 'Yeni şifrə' : 'Şifrə yarat'}</button>${on ? `<button class="btn sm" type="button" id="telOff-${kind}"${dis}>Söndür</button>` : ''}</p>`}
    ${errs[kind] ? `<p class="mk-err" role="alert">${esc(errs[kind])}</p>` : ''}
  </section>`;
}
function secretHtml(kind) {
  if (!secrets[kind]) return '';
  return `<section class="tel-pw" aria-labelledby="telS-${kind}">
    <h4 id="telS-${kind}">${KIND[kind].pw}</h4>
    ${kind === 'social' ? '<p class="small">Giriş adı: <span class="mono tel-user">rehber</span></p>' : '<p class="small">Telefonda giriş səhifəsi açılacaq, şifrəni ora yazın.</p>'}
    <div class="tel-code"><input type="text" class="mono" id="telCode-${kind}" readonly value="${esc(secrets[kind])}" aria-label="${KIND[kind].pw}" spellcheck="false" autocomplete="off">${copyBtn('pw-' + kind, KIND[kind].pw + ': kopyala')}</div>
    <p class="small tel-once">Bu şifrə bir daha göstərilməyəcək. İndi yadda saxlayın.</p>
  </section>`;
}
const links = () => {
  const u = view.tunnel?.url; if (!u) return [];
  return [view.office && ['office', 'Ofis', u], view.social && ['social', 'Ulduzgram', u.replace(/\/+$/, '') + '/sosial.html']].filter(Boolean);
};
function linkHtml() {
  const t = view.tunnel || {}, has = view.social || view.office, starting = busy === 'link-start', dis = busy ? ' disabled' : '';
  const err = errs.link || t.error || '';
  const body = t.running && t.url
    ? `<ul class="tel-links">${links().map(([key, name, url]) => `<li><span class="small muted">${name}</span><span class="tel-url"><a class="mono" id="telUrl-${key}" href="${esc(url)}" target="_blank" rel="noopener">${esc(url)}</a>${copyBtn('url-' + key, name + ' linki: kopyala')}</span></li>`).join('')}</ul>
      <p class="tel-a"><button class="btn sm" type="button" id="telStop"${dis}>${busy === 'link-stop' ? 'Bağlanır…' : 'Linki bağla'}</button></p>`
    : `<p class="tel-a"><button class="btn sm primary" type="button" id="telStart"${has && !busy ? '' : ' disabled'}${has ? '' : ' aria-describedby="telNeed"'}>${starting ? 'Link açılır…' : 'Linki aç'}</button>${has ? '' : '<span class="small muted" id="telNeed">Əvvəl şifrə yaradın</span>'}</p>
      ${starting ? '<p class="small muted">Bu, 40 saniyəyə qədər çəkə bilər.</p>' : ''}`;
  return `<section class="tel-row" aria-labelledby="telH-link">
    <div class="tel-h"><h4 id="telH-link">Link</h4>${stChip(t.running && !!t.url)}</div>
    ${body}
    ${err ? `<p class="mk-err" role="alert">${esc(err)}</p>` : ''}
    <p class="small muted">Link yalnız bu kompüter və ofis açıq olanda işləyir; ofis yenidən başlayanda yeni link yaranır.</p>
  </section>`;
}

function paintDlg(focusId = '') {
  const bd = $('telB'); if (!bd || !view) return;
  const had = focusId || (bd.contains(document.activeElement) ? document.activeElement.id || document.activeElement.dataset.copy : '');
  bd.innerHTML = `<p class="tel-lead">Əvvəl şifrə yaradın, sonra linki açıb telefona göndərin.</p>
    ${rowHtml('social')}${rowHtml('office')}${secretHtml('social')}${secretHtml('office')}${linkHtml()}
    <p class="sr" id="telS" role="status" tabindex="-1"></p>`;
  if (had) { const el = $(had) || bd.querySelector(`[data-copy="${CSS.escape(had)}"]`); (el && !el.disabled ? el : $('telS')).focus({ preventScroll: true }); }
}
export async function openPhone(opener = document.activeElement) {
  if (live.remote) return;
  if (!view && !(await load())) return;
  paintDlg();
  openDialog(dlg, opener);
  load();
}
const say = msg => { const s = $('telS'); if (s) s.textContent = msg; announce(msg); };

async function makePassword(kind) {
  if (busy) return;
  const k = KIND[kind];
  if (view[kind] && !(await confirmDialog({ title: 'Yeni şifrə', text: `${k.pw} yenilənsin? Köhnə şifrə dərhal işləməyəcək${kind === 'office' ? ', telefondakı açıq girişlər də bağlanacaq' : ''}.`, ok: 'Yeni şifrə yarat' }))) return;
  busy = kind; delete errs[kind]; paintDlg();
  const r = await call(kind + '-password');
  busy = '';
  if (!dlg.open) return; // pəncərə bağlanıbsa şifrə göstərilmir və saxlanmır
  if (r.ok && r.password) { secrets[kind] = r.password; paintDlg(`telCode-${kind}`); $(`telCode-${kind}`)?.select(); say(`${k.pw} yaradıldı. Bu şifrə bir daha göstərilməyəcək.`); }
  else { errs[kind] = r.error || 'Şifrə yaradılmadı.'; paintDlg(`telPw-${kind}`); }
  paintEntry();
}
async function switchOff(kind) {
  if (busy) return;
  const k = KIND[kind], last = !(kind === 'social' ? view.office : view.social) && view.tunnel?.running;
  if (!(await confirmDialog({ title: 'Söndür', text: `${k.off} bağlansın? Şifrə silinəcək${last ? ' və link bağlanacaq' : ''}. Yenidən açmaq üçün yeni şifrə yaratmaq lazım olacaq.`, ok: 'Söndür', danger: true }))) return;
  busy = kind; delete errs[kind]; paintDlg();
  const r = await call('clear-' + kind);
  busy = '';
  if (r.ok) { delete secrets[kind]; say(`${k.off} bağlandı.`); } else errs[kind] = r.error;
  if (dlg.open) paintDlg(`telPw-${kind}`);
}
async function tunnel(start) {
  if (busy) return;
  busy = start ? 'link-start' : 'link-stop'; delete errs.link; if (view.tunnel) view.tunnel.error = null;
  paintDlg(); if (start) say('Link açılır…');
  const r = await call(start ? 'tunnel-start' : 'tunnel-stop');
  busy = '';
  if (!r.ok) errs.link = r.error;
  if (!dlg.open) return;
  paintDlg(start && r.ok ? 'telStop' : 'telStart');
  say(!r.ok ? r.error : start ? 'Link açıldı.' : 'Link bağlandı.');
}
// Kopyalama: əvvəl navigator.clipboard; alınmasa mətn seçilir ki, əl ilə kopyalamaq olsun.
async function copy(key) {
  const [what, kind] = key.split('-'), src = $(what === 'pw' ? `telCode-${kind}` : `telUrl-${kind}`); if (!src) return;
  const text = what === 'pw' ? src.value : src.textContent;
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch { ok = false; }
  if (!ok) {
    if (what === 'pw') { src.focus(); src.select(); } else { const r = document.createRange(); r.selectNodeContents(src); const s = window.getSelection(); s.removeAllRanges(); s.addRange(r); }
    try { ok = document.execCommand('copy'); } catch { ok = false; }
  }
  if (!ok) { say('Kopyalanmadı. Mətn seçildi: əl ilə kopyalayın.'); return; }
  copied = key; clearTimeout(copiedT); paintDlg(); say('Kopyalandı');
  copiedT = setTimeout(() => { copied = ''; if (dlg.open) paintDlg(); }, 2500);
}
dlg.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  if (b.dataset.copy) return void copy(b.dataset.copy);
  const m = /^tel(Pw|Off)-(social|office)$/.exec(b.id);
  if (m) return void (m[1] === 'Pw' ? makePassword(m[2]) : switchOff(m[2]));
  if (b.id === 'telStart') tunnel(true);
  if (b.id === 'telStop') tunnel(false);
});

/* ---------------- #telefon: Ulduzgram səhifəsindəki düymə buraya gətirir ---------------- */
let wantHash = location.hash === '#telefon';
async function fromHash() {
  if (!wantHash || !live.on || live.remote) return;
  wantHash = false;
  history.replaceState(null, '', location.pathname + location.search);
  await openPhone(document.querySelector('#dock button'));
}
window.addEventListener('hashchange', () => { if (location.hash === '#telefon') { wantHash = true; fromHash(); } });
live.sub('hello', () => { load().then(fromHash); });

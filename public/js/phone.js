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
let accountDraft = { username: '', role: 'viewer' }, accountSecret = null, accessAudit = null;

const $ = id => document.getElementById(id);
const KIND = {
  social: { h: 'Ulduzgram-a baxmaq', pw: 'Ulduzgram şifrəsi', off: 'Ulduzgram girişi',
    text: 'Bu şifrəni verdiyiniz adam yalnız komandanın Ulduzgram lentinə baxır. Ofisə girə və heç nəyi dəyişə bilmir.' },
  office: { h: 'Ortaq ofis şifrəsi', pw: 'Ofis şifrəsi', off: 'Ortaq ofis girişi',
    text: 'Əvvəlki giriş üsulu. İstifadəçi adı boş qalır və şifrə redaktə səlahiyyəti verir.' },
};
const accessOn = kind => kind === 'office' ? (view.legacyOffice ?? view.office) : view[kind];
const roleName = role => role === 'editor' ? 'Redaktə' : role === 'owner' ? 'Ofis kompüteri' : 'Baxış';

async function call(action, fields = {}) {
  let r = null, j = {};
  try {
    r = await fetch('/api/setup/remote', action ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, ...fields }) } : { cache: 'no-store' });
    j = await r.json().catch(() => ({}));
  } catch { r = null; }
  if (r && j && typeof j.social === 'boolean') { const { error: _e, password: _p, account: _a, ...v } = j; view = v; }
  return { ok: !!r?.ok, status: r?.status || 0, error: !r ? 'Server cavab vermədi. Yenidən cəhd edin.' : r.ok ? '' : j.error || `Alınmadı (xəta ${r.status}).`,
    password: r?.ok ? j.password : undefined, account: r?.ok ? j.account : undefined };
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
dlg.addEventListener('close', () => {
  delete secrets.social; delete secrets.office; accountSecret = null; accessAudit = null;
  accountDraft = { username: '', role: 'viewer' };
  for (const k of Object.keys(errs)) delete errs[k];
  copied = ''; $('telB').innerHTML = '';
});

const stChip = on => `<span class="chip${on ? ' ok' : ''}">${on ? 'Açıqdır' : 'Bağlıdır'}</span>`;
const copyBtn = (key, label) => `<button class="btn sm" type="button" data-copy="${key}" aria-label="${esc(label)}">${icon(copied === key ? 'check' : 'copy', 16)}${copied === key ? 'Kopyalandı' : 'Kopyala'}</button>`;

function rowHtml(kind) {
  const k = KIND[kind], on = !!accessOn(kind), env = !!view.env?.[kind], dis = busy ? ' disabled' : '';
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
function accountsHtml() {
  const accounts = view.accounts || [], dis = busy ? ' disabled' : '';
  const panel = `<section class="tel-row" aria-labelledby="telAccounts">
    <h4 id="telAccounts">Fərdi giriş hesabları</h4>
    <p class="small muted">Baxış hesabı kampaniya və KPI məlumatını oxuyur. Redaktə hesabı uzaqdan ofisin işlərini idarə edir.</p>
    ${accounts.length ? `<ul class="tel-links">${accounts.map(account => `<li>
      <span>${esc(account.username)} · ${roleName(account.role)}</span>
      <span class="tel-a"><button class="btn sm" type="button" data-account-action="account-reset" data-username="${esc(account.username)}"${dis}>Yeni şifrə</button>
        <button class="btn sm" type="button" data-account-action="account-revoke" data-username="${esc(account.username)}"${dis}>Girişi ləğv et</button></span>
    </li>`).join('')}</ul>` : ''}
    <form id="telAccountForm" class="tel-a">
      <label>Giriş adı <input id="telAccountName" name="username" value="${esc(accountDraft.username)}" required minlength="2" maxlength="40" autocomplete="off" autocapitalize="none" spellcheck="false"${dis}></label>
      <label>Səlahiyyət <select name="role"${dis}><option value="viewer"${accountDraft.role === 'viewer' ? ' selected' : ''}>Baxış</option>
        <option value="editor"${accountDraft.role === 'editor' ? ' selected' : ''}>Redaktə</option></select></label>
      <button class="btn sm" type="submit"${dis}>Hesab yarat</button>
    </form>
    ${errs.account ? `<p class="mk-err" role="alert">${esc(errs.account)}</p>` : ''}
  </section>`;
  return panel + (accountSecret ? `<section class="tel-pw" aria-labelledby="telS-account">
    <h4 id="telS-account">${esc(accountSecret.username)} · ${roleName(accountSecret.role)}</h4>
    <div class="tel-code"><input type="text" class="mono" id="telCode-account" readonly value="${esc(accountSecret.password)}" aria-label="Hesab şifrəsi" spellcheck="false" autocomplete="off">${copyBtn('pw-account', 'Hesab şifrəsini kopyala')}</div>
    <p class="small tel-once">Bu şifrə bir daha göstərilməyəcək. İndi yadda saxlayın.</p>
  </section>` : '');
}
function auditHtml() {
  const formatted = new Intl.DateTimeFormat('az-AZ', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Baku' });
  return `<section class="tel-row" aria-labelledby="telAudit">
    <div class="tel-h"><h4 id="telAudit">Giriş və fəaliyyət jurnalı</h4><button class="btn sm" type="button" id="telAuditLoad"${busy ? ' disabled' : ''}>${accessAudit ? 'Yenilə' : 'Göstər'}</button></div>
    ${errs.audit ? `<p class="mk-err" role="alert">${esc(errs.audit)}</p>` : ''}
    ${accessAudit?.length ? `<ol class="tel-links">${accessAudit.map(entry => `<li><span>${esc(entry.username)} · ${roleName(entry.role)} · ${formatted.format(entry.at)}</span>
      <span class="small muted">${esc(entry.route)} · HTTP ${entry.status}</span></li>`).join('')}</ol>`
      : accessAudit ? '<p class="small muted">Jurnalda qeyd yoxdur.</p>' : ''}
  </section>`;
}
const links = () => {
  const u = view.tunnel?.url; if (!u) return [];
  return [view.office && ['office', 'Ofis', u], view.social && ['social', 'Ulduzgram', u.replace(/\/+$/, '') + '/sosial.html']].filter(Boolean);
};
// Sabit ünvan (Tailscale): telefona qoyulan proqram həmişə eyni ünvanı açır. Quraşdırma və hesaba giriş Rəhbərin özündədir.
function tsHtml() {
  const t = view.tailscale || {}, has = view.social || view.office || view.accounts?.length, dis = busy ? ' disabled' : '';
  const err = errs.ts || '';
  let body;
  if (!t.installed) body = `<ol class="tel-steps small">
      <li>Bu kompüterə və telefona Tailscale proqramını qurun: <a href="${esc(t.download || 'https://tailscale.com/download')}" target="_blank" rel="noopener">tailscale.com/download</a>.</li>
      <li>Hər ikisində <b>eyni hesabla</b> daxil olun.</li>
      <li>Buraya qayıdıb «Yoxla» basın.</li></ol>
    <p class="tel-a"><button class="btn sm" type="button" id="tsCheck"${dis}>${busy === 'ts-check' ? 'Yoxlanır…' : 'Yoxla'}</button></p>`;
  else if (!t.loggedIn) body = `<p class="small">Tailscale quraşdırılıb, amma hesaba daxil olunmayıb. Tailscale proqramını açıb daxil olun, sonra «Yoxla» basın.</p>
    <p class="tel-a"><button class="btn sm" type="button" id="tsCheck"${dis}>${busy === 'ts-check' ? 'Yoxlanır…' : 'Yoxla'}</button></p>`;
  else if (t.serving && t.url) body = `<ul class="tel-links">${[view.office || view.accounts?.length ? ['tsoffice', 'Ofis', t.url] : null, view.social ? ['tssocial', 'Ulduzgram', t.url.replace(/\/+$/, '') + '/sosial.html'] : null].filter(Boolean)
      .map(([key, name, url]) => `<li><span class="small muted">${name}</span><span class="tel-url"><a class="mono" id="telUrl-${key}" href="${esc(url)}" target="_blank" rel="noopener">${esc(url)}</a>${copyBtn('url-' + key, name + ' ünvanı: kopyala')}</span></li>`).join('')}</ul>
    <p class="small">Telefonda bu ünvanı açın, sonra brauzerin menyusundan <b>«Əsas ekrana əlavə et»</b> seçin. Ünvan dəyişmir: proqram hər dəfə işləyəcək.</p>
    <p class="tel-a"><button class="btn sm" type="button" id="tsStop"${dis}>${busy === 'ts-stop' ? 'Bağlanır…' : 'Bağla'}</button></p>`;
  else body = `<p class="tel-a"><button class="btn sm primary" type="button" id="tsStart"${has && !busy ? '' : ' disabled'}${has ? '' : ' aria-describedby="tsNeed"'}>${busy === 'ts-start' ? 'Açılır…' : 'Sabit ünvanı aç'}</button>${has ? '' : '<span class="small muted" id="tsNeed">Əvvəl şifrə yaradın</span>'}</p>
    ${t.enableUrl ? `<p class="small">Tailscale şəbəkənizdə HTTPS-i bir dəfə təsdiqləyin: <a href="${esc(t.enableUrl)}" target="_blank" rel="noopener">təsdiq səhifəsi</a>. Sonra yenidən basın.</p>` : ''}`;
  return `<section class="tel-row" aria-labelledby="telH-ts">
    <div class="tel-h"><h4 id="telH-ts">Sabit ünvan (Tailscale)</h4>${stChip(!!t.serving)}</div>
    <p class="small muted">Tövsiyə olunur. Ofis yalnız sizin Tailscale hesabınızdakı cihazlarda açılır, ünvan heç vaxt dəyişmir.</p>
    ${body}
    ${err ? `<p class="mk-err" role="alert">${esc(err)}</p>` : ''}
  </section>`;
}
async function tsAction(action) {
  if (busy) return;
  busy = action === 'tailscale-start' ? 'ts-start' : action === 'tailscale-stop' ? 'ts-stop' : 'ts-check'; delete errs.ts; paintDlg();
  const r = await call(action);
  busy = '';
  if (!r.ok) errs.ts = r.error;
  if (!dlg.open) return;
  paintDlg(view.tailscale?.serving ? 'tsStop' : view.tailscale?.loggedIn ? 'tsStart' : 'tsCheck');
  say(!r.ok ? r.error : action === 'tailscale-start' ? 'Sabit ünvan açıldı.' : action === 'tailscale-stop' ? 'Sabit ünvan bağlandı.' : 'Yoxlandı.');
}
function linkHtml() {
  const t = view.tunnel || {}, has = view.social || view.office, starting = busy === 'link-start', dis = busy ? ' disabled' : '';
  const err = errs.link || t.error || '';
  const body = t.running && t.url
    ? `<ul class="tel-links">${links().map(([key, name, url]) => `<li><span class="small muted">${name}</span><span class="tel-url"><a class="mono" id="telUrl-${key}" href="${esc(url)}" target="_blank" rel="noopener">${esc(url)}</a>${copyBtn('url-' + key, name + ' linki: kopyala')}</span></li>`).join('')}</ul>
      <p class="tel-a"><button class="btn sm" type="button" id="telStop"${dis}>${busy === 'link-stop' ? 'Bağlanır…' : 'Linki bağla'}</button></p>`
    : `<p class="tel-a"><button class="btn sm primary" type="button" id="telStart"${has && !busy ? '' : ' disabled'}${has ? '' : ' aria-describedby="telNeed"'}>${starting ? 'Link açılır…' : 'Linki aç'}</button>${has ? '' : '<span class="small muted" id="telNeed">Əvvəl şifrə yaradın</span>'}</p>
      ${starting ? '<p class="small muted">Bu, 40 saniyəyə qədər çəkə bilər.</p>' : ''}`;
  return `<section class="tel-row" aria-labelledby="telH-link">
    <div class="tel-h"><h4 id="telH-link">Müvəqqəti link</h4>${stChip(t.running && !!t.url)}</div>
    ${body}
    ${err ? `<p class="mk-err" role="alert">${esc(err)}</p>` : ''}
    <p class="small muted">Tailscale olmayanda tez yoxlamaq üçündür. Ofis yenidən başlayanda yeni link yaranır, ona görə telefona proqram kimi qoymaq üçün sabit ünvandan istifadə edin.</p>
  </section>`;
}

function paintDlg(focusId = '') {
  const bd = $('telB'); if (!bd || !view) return;
  const had = focusId || (bd.contains(document.activeElement) ? document.activeElement.id || document.activeElement.dataset.copy : '');
  bd.innerHTML = `<p class="tel-lead">Əvvəl giriş şifrəsi yaradın, sonra sabit ünvanı açıb telefonda proqram kimi qoyun.</p>
    ${accountsHtml()}${rowHtml('social')}${rowHtml('office')}${secretHtml('social')}${secretHtml('office')}${tsHtml()}${linkHtml()}${auditHtml()}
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
  if (accessOn(kind) && !(await confirmDialog({ title: 'Yeni şifrə', text: `${k.pw} yenilənsin? Köhnə şifrə dərhal işləməyəcək${kind === 'office' ? ', ortaq şifrə ilə açılan girişlər də bağlanacaq' : ''}.`, ok: 'Yeni şifrə yarat' }))) return;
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
  const k = KIND[kind], other = kind === 'social' ? view.office : view.social || view.accounts?.length;
  const last = !other && view.tunnel?.running;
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
async function changeAccount(action, fields) {
  if (busy) return;
  if (action !== 'account-create' && !(await confirmDialog({
    title: action === 'account-reset' ? 'Yeni hesab şifrəsi' : 'Hesabın girişini ləğv et',
    text: `${fields.username} hesabının açıq sessiyaları bağlanacaq.`,
    ok: action === 'account-reset' ? 'Şifrəni yenilə' : 'Girişi ləğv et',
    danger: action === 'account-revoke',
  }))) return;
  busy = 'account'; delete errs.account; paintDlg();
  const result = await call(action, fields);
  busy = '';
  if (!dlg.open) return;
  if (!result.ok) errs.account = result.error;
  else {
    accountDraft = { username: '', role: 'viewer' };
    accountSecret = result.account && result.password ? { ...result.account, password: result.password } : null;
  }
  paintDlg(accountSecret ? 'telCode-account' : 'telAccountName');
  if (accountSecret) $('telCode-account')?.select();
  if (result.ok) say(result.password ? 'Hesab şifrəsi hazırdır.' : 'Giriş ləğv edildi.');
}
async function loadAudit() {
  if (busy) return;
  busy = 'audit'; delete errs.audit; paintDlg();
  try {
    const response = await fetch('/api/access/audit', { cache: 'no-store' });
    if (!response.ok) throw new Error('Jurnal açıla bilmədi.');
    const { entries } = await response.json();
    if (dlg.open) accessAudit = entries;
  } catch (error) { if (dlg.open) errs.audit = error.message; }
  finally { busy = ''; if (dlg.open) paintDlg('telAuditLoad'); }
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
  if (b.dataset.accountAction) return void changeAccount(b.dataset.accountAction, { username: b.dataset.username });
  if (b.id === 'telAuditLoad') return void loadAudit();
  const m = /^tel(Pw|Off)-(social|office)$/.exec(b.id);
  if (m) return void (m[1] === 'Pw' ? makePassword(m[2]) : switchOff(m[2]));
  if (b.id === 'tsCheck') return void tsAction('tailscale-status');
  if (b.id === 'tsStart') return void tsAction('tailscale-start');
  if (b.id === 'tsStop') return void tsAction('tailscale-stop');
  if (b.id === 'telStart') tunnel(true);
  if (b.id === 'telStop') tunnel(false);
});
dlg.addEventListener('input', event => {
  const form = event.target.closest('#telAccountForm');
  if (form) accountDraft = { username: form.elements.username.value, role: form.elements.role.value };
});
dlg.addEventListener('submit', event => {
  if (event.target.id !== 'telAccountForm') return;
  event.preventDefault();
  changeAccount('account-create', accountDraft);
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

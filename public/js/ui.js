// İnterfeys: yuxarı zolaq, komanda siyahısı, sağ panel (ofis və ya personaj), dialoqlar, kompüter pəncərəsi.
import { THREE, scene, camera, controls } from './kit.js';
import { STAGE } from './office.js';
import { AGENTS, STATUS, byId, setSelectedAgent, setMoods, isHired, talkPending, ENTRY } from './agents.js';
import { JOURNAL, onJournal } from './monitors.js';
import { camp, startCampaign, callMeeting, assignTask, resumeLink, workOn } from './scenarios.js';
import { PI, pick, esc, initials, clockStr, hooks, icon, fileLink, announce, confirmDialog, openDialog, closeAllDialogs, initDialog, hm, dayKey, dayLabel, dur, usd, ago, nameCase } from './util.js';
import { DEPTS, PERSONAS, PIPE, TEAM, WORLD } from '../team.js';
import { validateSetup, az } from '../naming.js';
import { live } from '../live.js';
import { openBook } from '../book.js';
import { imageBlock, wireImageBlock, showGallery } from './images.js';
import { versionLine } from './update.js';
import { phoneLine } from './phone.js';
import { kpiPanel, refreshKpi, wireKpiPanel } from './kpi.js';

const $ = id => document.getElementById(id);
const CC_TYPES = [['', 'Hamısı'], ['job', 'Tapşırıq'], ['team', 'Komanda işi'], ['campaign', 'Kampaniya'], ['feedback', 'Qiymət'], ['staff', 'Heyət'], ['chat', 'Söhbət'], ['talk', 'Ofis söhbəti'], ['idea', 'Təklif']];
const mobile = () => matchMedia('(max-width:900px)').matches;

/* ---------------- lent və bildiriş ---------------- */
const feed = [];
let trailSeq = 0, trailT;
export function log(agent, html) {
  feed.unshift(`<div><span class="tm">${clockStr()}</span>${agent ? `<b>${esc(agent.def.name)}</b> ` : ''}${html}</div>`);
  if (feed.length > 60) feed.pop();
  if (!selected) { const f = $('feed'); if (f) f.innerHTML = feed.join(''); }
}
// Bildirişlər növbə ilə göstərilir (biri o birini əzmir). Popover varsa, açıq dialoqun da üstündə görünür.
const toastQ = []; let toastBusy = false;
export function toast(msg) { msg = String(msg); if (toastQ[toastQ.length - 1] === msg) return; toastQ.push(msg); if (!toastBusy) nextToast(); }
function nextToast() {
  const t = $('toast'), msg = toastQ.shift();
  if (msg == null) { toastBusy = false; return; }
  toastBusy = true;
  const pop = typeof t.showPopover === 'function';
  if (pop) { t.setAttribute('popover', 'manual'); try { t.hidePopover(); } catch {} try { t.showPopover(); } catch {} }
  t.textContent = msg; t.classList.add('show');
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => { if (pop) { try { t.hidePopover(); } catch {} } nextToast(); }, 220); }, toastQ.length ? 1800 : 2800);
}
const gripHtml = open => `<button type="button" class="grip" aria-expanded="${open}" aria-label="${open ? 'Paneli kiçilt' : 'Paneli böyüt'}"><i></i></button>`;
// simulyasiya / demo işarəsi: yalnız model və ya server cavabı olmayan, özümüzün yaratdığı məlumat üçün
const simTag = () => live.mode === 'live' ? '' : `<span class="chip sim" title="${live.mode === 'mock' ? 'Demo: model çağırılmır, cavablar nümunədir' : 'Server qoşulu deyil: yalnız animasiya'}">${live.mode === 'mock' ? 'demo' : 'simulyasiya'}</span>`;

/* ---------------- naviqasiya və görünüş alətləri ---------------- */
$('hud-l').innerHTML = `<div class="brand" title="${esc(WORLD.company)}">
  <span class="brand-mark">${icon('building', 21)}</span><b>${esc(WORLD.company)}</b></div>
  <span id="liveBadge" class="mode off"><i></i>Simulyasiya</span>`;
$('hud-r').innerHTML = `
  <button class="btn primary" id="btnCamp" type="button" aria-haspopup="dialog" aria-label="Yeni iş">${icon('plus')}<span>Yeni iş</span></button>
  <details id="appMenu">
    <summary class="iconbtn" id="moreToggle" aria-label="Daha çox" title="Daha çox">${icon('menu')}</summary>
    <div class="menu-sheet">
      <button id="btnSocial" type="button">${icon('phone')}Ulduzgram ${icon('external', 14)}</button>
      <a id="btnSetup" href="/setup.html">${icon('monitor')}Ayarlar</a>
      <button id="btnBook" type="button" aria-haspopup="dialog">${icon('book')}Bələdçi</button>
    </div>
  </details>`;
$('dock').innerHTML = `
  <button id="btnHome" class="on" type="button" aria-pressed="true">${icon('building')}<span>Ofis</span></button>
  <button id="dTeam" type="button" aria-controls="left" aria-expanded="false">${icon('users')}<span>Komanda</span></button>
  <button id="btnCenter" type="button" aria-haspopup="dialog" aria-label="Komanda Mərkəzi">${icon('gauge')}<span>Mərkəz</span></button>
  <button id="btnOut" type="button" aria-haspopup="dialog">${icon('folder')}<span>Nəticələr</span></button>
  <button id="dLog" type="button" aria-controls="right" aria-expanded="false">${icon('file')}<span>Jurnal</span></button>`;
$('sceneTools').innerHTML = `
  <button id="btnCam" type="button" title="Kamera bucağı" aria-label="Kamera bucağı">${icon('video')}<span>Kamera</span></button>
  <button id="btnNames" class="on" type="button" aria-pressed="true" aria-label="Adları göstər" title="Adları göstər">${icon('tag')}</button>
  <button id="btnMeet" type="button" aria-label="Görüş çağır" title="Görüş çağır">${icon('users')}</button>`;

/* ---------------- sol: komanda (üzən panel) ---------------- */
const rowEls = {};
$('left').innerHTML = `${gripHtml(true)}
  <div class="side-h"><h2>Komanda</h2><span class="small muted" id="teamCount"></span><button class="iconbtn" id="lX" aria-label="Bağla">${icon('x')}</button></div>
  <div id="team"><div id="teamList"></div><section id="mktSec" class="mk" aria-labelledby="mkH" hidden></section></div>`;
function updateNav() {
  const leftOpen = $('left').classList.contains('open'), rightOpen = $('right').classList.contains('open');
  const inOffice = !leftOpen && !rightOpen;
  $('btnHome').classList.toggle('on', inOffice); $('btnHome').setAttribute('aria-pressed', inOffice);
  $('dTeam').classList.toggle('on', leftOpen); $('dTeam').setAttribute('aria-expanded', leftOpen);
  $('dLog').classList.toggle('on', rightOpen && !selected); $('dLog').setAttribute('aria-expanded', rightOpen && !selected);
}
const setLeft = open => { $('left').classList.toggle('open', open); if (open) setPeek($('left'), false); if (open && mobile()) setRight(false); updateNav(); marketWatch(); };
const setRight = open => { $('right').classList.toggle('open', open); if (open) setPeek($('right'), false); if (open && mobile()) setLeft(false); updateNav(); };
// Telefonda panel alt vərəqdir: tutacaq düyməsi (klik, Enter, yuxarı/aşağı sürüşdürmə) onu "peek" vəziyyətinə salır, səhnə görünür.
function setPeek(p, peek) { p.classList.toggle('peek', peek); const g = p.querySelector('.grip'); if (g) { g.setAttribute('aria-expanded', !peek); g.setAttribute('aria-label', peek ? 'Paneli böyüt' : 'Paneli kiçilt'); } }
for (const p of [$('left'), $('right')]) {
  let y0 = null, swiped = false;
  p.addEventListener('pointerdown', e => { if (e.target.closest('.grip')) { y0 = e.clientY; swiped = false; } });
  p.addEventListener('pointerup', e => { if (y0 == null) return; const dy = e.clientY - y0; y0 = null; if (Math.abs(dy) > 24) { swiped = true; setPeek(p, dy > 0); } });
  p.addEventListener('click', e => { if (!e.target.closest('.grip')) return; if (swiped) { swiped = false; return; } setPeek(p, !p.classList.contains('peek')); });
}
$('lX').onclick = () => { setLeft(false); $('dTeam').focus(); };
$('dTeam').onclick = () => setLeft(!$('left').classList.contains('open'));
$('dLog').onclick = () => { if (selected) { select(null); setRight(true); } else setRight(!$('right').classList.contains('open')); };
$('btnHome').onclick = () => {
  if (selected) select(null);
  setLeft(false); setRight(false);
  const view = stageView();
  viewIdx = 0;
  tweenCam(new THREE.Vector3(...view.p), new THREE.Vector3(...view.t));
};
// Komanda: işləyənlər şöbələr üzrə, aşağıda namizədlər (işə götür düyməsi ilə), sonda İş birjası (Birjadan).
// staffSeq: əl ilə verilən vəziyyətdən (məs. çıxarmanın cavabı) əvvəl başlamış /api/staff sorğusu onu köhnə ilə əvəz etməsin.
let staffInfo = null, staffSeq = 0, staffSet = 0;
// Təcrübə səviyyəsi: siyahıda yalnız «yeni» olmayanlar üçün kiçik mətn nişanı
const lvChip = id => { const l = staffInfo?.exp?.[id]?.level; return l && l !== 'yeni' ? `<span class="chip lv">${esc(l)}</span>` : ''; };
export async function renderTeam(st) {
  if (st) { staffInfo = st; staffSet = ++staffSeq; }
  else if (live.on) { const seq = ++staffSeq; const s2 = await live.staff().catch(() => null); if (s2 && seq > staffSet) staffInfo = s2; }
  const hired = AGENTS.filter(a => a.hired);
  const cands = staffInfo ? staffInfo.candidates.map(byId).filter(Boolean) : AGENTS.filter(a => !a.hired);
  const market = staffInfo?.market || {};
  const gone = Object.keys(market).filter(id => market[id].claimed && !byId(id)?.hired).map(byId).filter(Boolean);
  for (const k of Object.keys(rowEls)) delete rowEls[k];
  const box = $('teamList'), candidatesOpen = box.querySelector('.candidates')?.open;
  box.replaceChildren();
  for (const [k, dp] of Object.entries(DEPTS)) {
    const list = hired.filter(a => a.def.dept === k); if (!list.length) continue;
    const h = document.createElement('div'); h.className = 'dept'; h.textContent = dp.name; box.appendChild(h);
    for (const a of list) {
      const r = document.createElement('button'); r.type = 'button'; r.className = 'row' + (selected === a ? ' sel' : '');
      r.innerHTML = `<span class="av" style="--c:${a.color}">${esc(initials(a.def.name))}</span><span class="info"><span class="n">${esc(a.def.name)}<small>${esc(a.def.role)}</small>${lvChip(a.id)}</span>
        <span class="st"><i class="sdot"></i><span class="tx"></span></span></span>`;
      r.onclick = () => { select(a, true); if (mobile()) setLeft(false); };
      box.appendChild(r);
      rowEls[a.id] = { r, dot: r.querySelector('.sdot'), tx: r.querySelector('.tx') };
    }
  }
  if (cands.length) {
    const candidates = document.createElement('details');
    candidates.className = 'candidates';
    candidates.open = Boolean(candidatesOpen);
    candidates.innerHTML = `<summary>Namizədlər <span class="small muted">${cands.length}</span>${icon('chevron', 16)}</summary>`;
    box.appendChild(candidates);
    for (const a of cands) {
      const p = PERSONAS[a.id] || {};
      const r = document.createElement('div'); r.className = 'cand';
      const past = staffInfo?.past?.includes(a.id), ex = staffInfo?.exp?.[a.id], onMarket = market[a.id] && !market[a.id].claimed;
      r.innerHTML = `<span class="av" style="--c:${a.color}">${esc(initials(a.def.name))}</span><span class="info"><span class="n">${esc(a.def.name)}<small>${esc(a.def.role)}</small></span>
        ${past || onMarket ? `<span class="tags">${past ? `<span class="tagx">əvvəl burada işləyib${ex?.n ? ` · ${ex.n} iş görüb` : ''}</span>` : ''}${onMarket ? '<span class="tagx mk-on" title="İş birjasındadır: başqa şirkət onu işə götürə bilər. Geri götürsəniz birjadan çəkilir.">birjada</span>' : ''}</span>` : ''}
        <span class="small muted">${p.age}, ${esc(p.from || '')}. ${esc(p.bio || '')}</span>
        <span class="cand-a"><button class="btn sm" type="button" data-hire aria-label="${past ? 'Geri götür' : 'İşə götür'}: ${esc(a.def.name)}">${past ? 'Geri götür' : 'İşə götür'}</button><button class="btn sm" type="button" data-iv="${esc(a.id)}" aria-label="Müsahibə: ${esc(a.def.name)}">Müsahibə</button></span></span>`;
      r.querySelector('[data-hire]').onclick = () => hire(a);
      r.querySelector('[data-iv]').onclick = e => openInterview({ a, past }, e.currentTarget);
      candidates.appendChild(r);
    }
  }
  if (gone.length) {
    const h = document.createElement('div'); h.className = 'dept'; h.textContent = 'Başqa şirkətə keçənlər'; box.appendChild(h);
    for (const a of gone) {
      const r = document.createElement('div'); r.className = 'gone';
      r.innerHTML = `<span class="n">${esc(a.def.name)}</span><span class="small muted">başqa şirkətdə işləyir</span>`;
      box.appendChild(r);
    }
  }
  $('teamCount').textContent = `${hired.length} nəfər`;
  if (selected) { renderMeta(selected); paintSkills(selected); }
  renderResign();
}
// Cavab: { ok } və ya { error }. Siyahıda xəta bildirişlə, müsahibə pəncərəsində yerində göstərilir (quiet).
async function hire(a, quiet = false) {
  const fail = msg => { if (!quiet) toast(msg); return { error: msg }; };
  if (!live.on) return fail('İşə götürmək üçün server lazımdır');
  try { await live.hire(a.id); return { ok: true }; } catch (e) { return fail(e.message); }
}

/* ---------------- işdən çıxarma (İş birjası qoşulubsa: birjaya göndərmək seçimi ilə) ----------------
   Çıxarma geri qaytarılmır, ona görə tövsiyə birjanın qəbul etmədiyi mətnə görə əvvəlcədən burada yoxlanılır
   (birja/worker.mjs clean() ilə eyni qaydalar). */
const MK_BAD = /\b(fuck|shit|bitch|nigg|siktir|gotver|göt|qəhbə|qehbe|orospu|amcıq|amciq|dalbayob|dəlbəyob)\w*/i;
const MK_LINK = /(https?:\/\/|www\.|\b[\w.+-]+@[\w-]+\.[\w.]+)/i;
const MK_PHONE = /\+?\d[\d\s-]{6,}\d/;
function refProblem(s) {
  if (s.length > 400) return 'Tövsiyə ən çox 400 simvol ola bilər.';
  if (/[<>{}`]/.test(s)) return 'Tövsiyədə < > { } ` işarələri olmaz.';
  if (MK_LINK.test(s)) return 'Tövsiyədə link və ya e-poçt olmaz: birja bunu qəbul etmir.';
  if (MK_PHONE.test(s)) return 'Tövsiyədə telefon nömrəsinə oxşayan rəqəmlər var (məs. «2019-2023» də belə görünür). Rəqəmləri ayırın və ya sözlə yazın.';
  if (MK_BAD.test(s)) return 'Tövsiyədə kobud söz var: birja bunu qəbul etmir.';
  return '';
}
// Birjanın rədd səbəbi ("reference:əlaqə") → sadə cümlə
const MK_FIELD = { reference: 'tövsiyənizdə', knowledge: 'öyrəndiklərinin xülasəsində', prevCompany: 'şirkətin adında', name: 'adında', role: 'vəzifəsində', skills: 'bacarıqlarında' };
const MK_WHY = { 'əlaqə': 'link, e-poçt və ya telefon nömrəsinə oxşayan rəqəmlər var', 'söz': 'kobud söz var', simvol: '< > { } ` işarələri var', uzun: 'mətn çox uzundur', 'boş': 'məlumat boşdur', ad: 'ad yalnız hərflərdən ibarət olmalıdır' };
function marketWhy(mr) {
  const parts = [...new Set((mr.fields || []).map(f => {
    const [k, why] = String(f).split(':');
    return `${k.startsWith('persona.') ? 'xasiyyət təsvirində' : MK_FIELD[k] || 'CV-də'} ${MK_WHY[why] || 'qəbul olunmayan mətn var'}`;
  }))];
  return parts.length ? parts.join('; ') : !mr.error || /fetch failed|ECONN|ENOTFOUND|network/i.test(mr.error) ? 'birja cavab vermədi' : mr.error;
}
document.body.insertAdjacentHTML('beforeend', `
  <dialog class="dlg" id="fireDlg" aria-labelledby="fireH" aria-describedby="fireT"><div class="hd"><h3 id="fireH"></h3><button class="iconbtn" type="button" data-close aria-label="Bağla">${icon('x')}</button></div>
    <form class="bd fire-f" id="fireForm" novalidate>
      <p id="fireT">Komandada hamı bunu biləcək. Birjaya göndərməsəniz, sonra geri götürə bilərsiniz.</p>
      <fieldset class="fire-mk"><legend class="sr">İş birjası</legend>
        <label class="check"><input type="checkbox" id="fireMk" checked aria-describedby="fireMkOff"> Birjaya göndər: başqa şirkətlər onu işə götürə bilsin</label>
        <p class="hint" id="fireMkOff" hidden>Birja indi cavab vermir: göndərmək olmur.</p>
        <div id="fireOpts">
          <div class="fl"><label for="fireRef">Tövsiyəniz (istəyə görə)</label><span class="small muted" id="fireRefN" aria-hidden="true">0 / 400</span></div>
          <textarea id="fireRef" rows="3" maxlength="400" placeholder="məs: səliqəli işləyir, tapşırığı vaxtında təhvil verir" aria-describedby="fireRefErr"></textarea>
          <p class="mk-err" id="fireRefErr" hidden></p>
          <label class="check"><input type="checkbox" id="fireCo" checked> <span id="fireCoL">Şirkətin adını göstər</span></label>
          <p class="hint" id="fireNote">Birjaya gedən: ad, vəzifə, bacarıqlar, xasiyyət, gördüyü tapşırıqların sayı, tövsiyəniz və öyrəndiklərinin qısa xülasəsi (şirkət, müştəri və insan adları çıxarılır). Yaddaşı, tapşırıqları və söhbətləri burada qalır. Başqa şirkət götürəndən sonra onu geri götürmək olmur.</p>
        </div>
      </fieldset>
      <p class="mk-err" id="fireErr" role="alert" hidden></p>
      <p class="acts"><button type="button" class="btn" data-close autofocus>Ləğv et</button><button class="btn danger fill" type="submit" id="fireOk">İşdən çıxar</button></p>
    </form></dialog>
  <dialog class="dlg" id="mkNameDlg" aria-labelledby="mkNameH" aria-describedby="mkNameP"><div class="hd"><h3 id="mkNameH">Başqa ad verin</h3><button class="iconbtn" type="button" data-close aria-label="Bağla">${icon('x')}</button></div>
    <form class="bd" id="mkNameForm" novalidate>
      <p id="mkNameP"></p>
      <div class="fl"><label for="mkNameIn">Ofisdəki adı</label></div>
      <input type="text" id="mkNameIn" maxlength="24" autocomplete="off" spellcheck="false" aria-describedby="mkNameHint mkNameErr">
      <p class="hint" id="mkNameHint">Ofisdə bu adda işçi var. Yalnız hərflər, boşluq və defis, ən çox 24 simvol.</p>
      <p class="mk-err" id="mkNameErr" role="alert" hidden></p>
      <p class="acts"><button type="button" class="btn" data-close>Ləğv et</button><button class="btn primary" type="submit" id="mkNameOk">İşə götür</button></p>
    </form></dialog>`);
initDialog($('fireDlg')); initDialog($('mkNameDlg'));
let fireFor = null, fireBusy = false;
const showErr = (id, msg) => { const el = $(id); el.textContent = msg; el.hidden = !msg; };
function paintFireOpts() {
  const on = $('fireMk').checked && !$('fireMk').disabled;
  $('fireOpts').hidden = !on;
  $('fireT').textContent = on ? 'Komandada hamı bunu biləcək.' : 'Komandada hamı bunu biləcək. İstəsəniz sonra geri götürə bilərsiniz.';
}
$('fireMk').onchange = paintFireOpts;
$('fireRef').oninput = e => { $('fireRefN').textContent = `${e.target.value.length} / 400`; if (!$('fireRefErr').hidden) showErr('fireRefErr', refProblem(e.target.value.replace(/\s+/g, ' ').trim())); };
async function fire(a) {
  if (!live.on) { toast('Bunun üçün server lazımdır'); return; }
  if (!setupInfo?.birja?.enabled) {
    if (!await confirmDialog({ title: `${a.def.name} işdən çıxarılsın?`, text: 'Komandada hamı bunu biləcək. İstəsəniz sonra geri götürə bilərsiniz.', ok: 'İşdən çıxar', danger: true })) return;
    try { await live.fire(a.id); } catch (e) { toast(e.message); }
    return;
  }
  if (fireBusy) return;
  fireFor = a;
  $('fireH').textContent = `${a.def.name} işdən çıxarılsın?`;
  const down = !!mkt.error;
  $('fireMk').checked = !down; $('fireMk').disabled = down; $('fireMkOff').hidden = !down;
  $('fireRef').value = ''; $('fireRefN').textContent = '0 / 400'; $('fireCo').checked = true;
  $('fireCoL').textContent = `Şirkətin adını göstər (${WORLD.company})`;
  showErr('fireRefErr', ''); showErr('fireErr', '');
  $('fireOk').disabled = false; $('fireOk').textContent = 'İşdən çıxar';
  paintFireOpts();
  openDialog($('fireDlg'), document.activeElement);
}
$('fireForm').onsubmit = async e => {
  e.preventDefault();
  const a = fireFor; if (!a || fireBusy) return;
  const toMarket = $('fireMk').checked && !$('fireMk').disabled;
  const ref = $('fireRef').value.replace(/\s+/g, ' ').trim();
  if (toMarket) { const bad = refProblem(ref); if (bad) { showErr('fireRefErr', bad); $('fireRef').setAttribute('aria-invalid', 'true'); $('fireRef').focus(); return; } }
  $('fireRef').removeAttribute('aria-invalid'); showErr('fireErr', '');
  fireBusy = true; $('fireOk').disabled = true; $('fireOk').textContent = toMarket ? 'Göndərilir…' : 'Çıxarılır…';
  let r;
  try { r = await live.fire(a.id, toMarket ? { market: true, reference: ref, showCompany: $('fireCo').checked } : {}); }
  catch (err) { fireBusy = false; $('fireOk').disabled = false; $('fireOk').textContent = 'İşdən çıxar'; showErr('fireErr', err.message); return; }
  fireBusy = false;
  if ($('fireDlg').open) $('fireDlg').close();
  const { marketResult, ...sv } = r;
  renderTeam(sv);
  const msg = !marketResult ? `${a.def.name} işdən çıxarıldı`
    : marketResult.ok ? `${a.def.name} işdən çıxarıldı və birjaya göndərildi`
      : `${a.def.name} işdən çıxarıldı, amma birjaya göndərilmədi: ${marketWhy(marketResult)}`;
  toast(msg); announce(msg);
  if (marketResult && !marketResult.ok) log(a, `birjaya göndərilmədi: ${esc(marketWhy(marketResult))}`);
};

/* ---------------- İş birjası: başqa ofislərin çıxardığı işçilər (Komanda panelində «Birjadan») ----------------
   Siyahı panel açılanda və açıq qaldıqca hər 60 san yenilənir. Götürülən işçiyə masa lazımdır: uğurdan sonra səhifə yenilənir. */
const mkt = { enabled: false, list: [], room: 0, error: '', loaded: false, seq: 0, busy: new Set(), open: new Set() };
let mkPoll = null, mkReload = false;
async function loadMarket() {
  if (!live.on) return;
  const seq = ++mkt.seq;
  let r;
  try { r = await live.market(); } catch { r = { enabled: mkt.enabled, error: 'Server cavab vermədi', candidates: mkt.list, room: mkt.room }; }
  if (seq !== mkt.seq) return;
  Object.assign(mkt, { enabled: !!r.enabled, list: r.candidates || [], room: +r.room || 0, error: r.error || '', loaded: true });
  paintMarket();
}
function marketWatch() {
  const on = live.on && $('left').classList.contains('open') && document.visibilityState === 'visible';
  if (on && !mkPoll) { loadMarket(); mkPoll = setInterval(loadMarket, 60000); }
  else if (!on && mkPoll) { clearInterval(mkPoll); mkPoll = null; }
}
document.addEventListener('visibilitychange', marketWatch);
const GENDER = { f: 'qadın', m: 'kişi' };
function mkCard(c) {
  const v = c.cv || {}, p = v.persona || {}, s = v.stats || {}, id = esc(c.id), busy = mkt.busy.has(c.id);
  const tasks = +s.tasks || 0, acc = Math.round((+s.accepted || 0) * 100);
  const work = tasks ? `${tasks} tapşırıq görüb${acc ? `, ${acc}%-i qəbul olunub` : ''}` : 'Hələ tapşırıq görməyib';
  return `<article class="mk-c" data-mk="${id}" aria-labelledby="mkn-${id}">
    <div class="mk-h"><span class="av" style="--c:var(--ink-2)">${esc(initials(v.name || '?'))}</span><span class="mk-t"><b id="mkn-${id}">${esc(v.name)}</b><span class="small muted">${esc(v.role)}</span></span></div>
    <div class="tags"><span class="chip">${GENDER[v.gender] || GENDER.f}</span>${p.age ? `<span class="chip">${esc(p.age)} yaş</span>` : ''}${v.prevCompany ? `<span class="chip">əvvəl ${esc(v.prevCompany)}</span>` : ''}</div>
    <p class="small muted">${work}</p>
    ${p.vibe ? `<p class="small">${esc(p.vibe)}</p>` : ''}
    ${v.reference ? `<figure class="mk-ref"><blockquote>“${esc(v.reference)}”</blockquote><figcaption class="small muted">Əvvəlki rəhbərin tövsiyəsi</figcaption></figure>` : ''}
    ${v.knowledge ? `<details class="mk-k" data-mkk="${id}"${mkt.open.has(c.id) ? ' open' : ''}><summary>Nə öyrənib</summary><p class="small">${esc(v.knowledge)}</p></details>` : ''}
    <div class="mk-a"><button class="btn sm" type="button" data-mkh="${id}" aria-label="İşə götür: ${esc(v.name)}"${!mkt.room || busy ? ' disabled' : ''}>${busy ? 'Götürülür…' : !mkt.room ? 'Ofisdə boş masa yoxdur' : 'İşə götür'}</button><button class="btn sm" type="button" data-mki="${id}" aria-label="Müsahibə: ${esc(v.name)}">Müsahibə</button></div>
  </article>`;
}
function paintMarket() {
  const el = $('mktSec'); if (!el) return;
  el.hidden = !mkt.enabled;
  if (!mkt.enabled) { el.innerHTML = ''; return; }
  // siyahı yenilənəndə klaviatura fokusu itməsin
  const ae = document.activeElement, keep = ae && el.contains(ae) ? { id: ae.closest('[data-mk]')?.dataset.mk, sum: ae.tagName === 'SUMMARY', iv: ae.matches('[data-mki]'), retry: ae.matches('[data-mkr]') } : null;
  const body = !mkt.loaded ? '<p class="empty">Yüklənir…</p>'
    : mkt.error ? `<p class="mk-err">Birja indi cavab vermir. Panel açıq qaldıqca hər dəqiqə yenidən yoxlanılır.</p>${/fetch failed|ECONN|ENOTFOUND/i.test(mkt.error) ? '' : `<p class="small muted mk-p">Səbəb: ${esc(mkt.error)}</p>`}<button class="btn sm mk-retry" type="button" data-mkr>${icon('refresh', 16)}Yenidən yoxla</button>`
      : !mkt.list.length ? '<p class="empty">Hələ birjada namizəd yoxdur. Başqa ofislər işçi çıxaranda burada görünəcək.</p>'
        : mkt.list.map(mkCard).join('');
  el.innerHTML = `<h3 class="dept" id="mkH" tabindex="-1">Birjadan</h3>
    <p class="hint mk-p">Başqa ofislərin çıxardığı işçilər. ${mkt.loaded && !mkt.room ? 'Götürmək üçün ofisdə boş masa lazımdır.' : 'Götürdüyünüz işçi boş masaya oturur.'}</p>${body}`;
  if (keep?.retry) { (el.querySelector('[data-mkr]') || $('mkH'))?.focus({ preventScroll: true }); return; }
  if (!keep?.id) return;
  const card = el.querySelector(`[data-mk="${CSS.escape(keep.id)}"]`);
  const t = card && (keep.sum ? card.querySelector('summary') : keep.iv ? card.querySelector('[data-mki]') : card.querySelector('[data-mkh]:not([disabled])') || card.querySelector('[data-mki]'));
  (t || $('mkH'))?.focus?.({ preventScroll: true });
}
$('mktSec').addEventListener('toggle', e => { const d = e.target.closest?.('[data-mkk]'); if (d) { if (d.open) mkt.open.add(d.dataset.mkk); else mkt.open.delete(d.dataset.mkk); } }, true);
$('mktSec').addEventListener('click', e => {
  if (e.target.closest('[data-mkr]')) { loadMarket(); return; }
  const iv = e.target.closest('[data-mki]');
  if (iv) { const c = mkt.list.find(x => x.id === iv.dataset.mki); if (c) openInterview({ c }, iv); return; }
  const b = e.target.closest('[data-mkh]'); if (!b) return;
  const c = mkt.list.find(x => x.id === b.dataset.mkh); if (c) marketHire(c);
});
const takenName = n => TEAM.some(t => String(t.name).toLocaleLowerCase('az') === n.toLocaleLowerCase('az'));
const nameOk = n => !validateSetup({ extra: [{ name: n, role: 'İşçi' }] }, []).errors.some(k => k.startsWith('extra.0.name'));
async function marketHire(c, name = null) {
  if (!live.on || mkt.busy.has(c.id)) return { busy: true };
  mkt.busy.add(c.id); paintMarket();
  mkReload = true; // ayarlar dəyişir (setup hadisəsi cavabdan əvvəl gəlir): "səhifəni yenilə" bildirişi göstərilmir, özümüz yeniləyirik
  try {
    const r = await live.marketHire(c.id, name);
    const msg = `${r.name} komandaya qoşuldu`;
    toast(msg); announce(`${msg}. Səhifə yenilənir.`);
    if ($('mkNameDlg').open) $('mkNameDlg').close();
    if ($('ivDlg')?.open) $('ivDlg').close();
    setTimeout(() => location.reload(), 1600);
    return { ok: true };
  } catch (e) {
    mkReload = false; mkt.busy.delete(c.id); paintMarket();
    if (e.status === 409 && e.data?.needName) {
      if (!name) askName(c);
      return { needName: true, error: e.message };
    }
    if ($('mkNameDlg').open) $('mkNameDlg').close();
    toast(e.message); loadMarket();
    return { error: e.message };
  }
}
let nameFor = null;
function askName(c) {
  nameFor = c;
  const n = c.cv?.name || '';
  $('mkNameP').innerHTML = `<b>${esc(n)}</b> sizdə başqa adla işləyəcək. Ad söhbətlərdə və tapşırıqlarda belə görünəcək.`;
  $('mkNameIn').value = n; $('mkNameIn').removeAttribute('aria-invalid'); showErr('mkNameErr', '');
  $('mkNameOk').disabled = false;
  openDialog($('mkNameDlg'), $('ivDlg')?.open ? $('ivHire') : document.querySelector(`[data-mkh="${CSS.escape(c.id)}"]`) || document.activeElement);
  $('mkNameIn').focus(); $('mkNameIn').select();
}
$('mkNameForm').onsubmit = async e => {
  e.preventDefault();
  const c = nameFor; if (!c) return;
  const n = $('mkNameIn').value.replace(/\s+/g, ' ').trim();
  const bad = !n ? 'Ad yazın.' : !nameOk(n) ? 'Yalnız hərflər, boşluq, defis və apostrof; ən çox 24 simvol.' : takenName(n) ? `Ofisdə artıq ${n} adlı işçi var. Başqa ad yazın.` : '';
  if (bad) { showErr('mkNameErr', bad); $('mkNameIn').setAttribute('aria-invalid', 'true'); $('mkNameIn').focus(); return; }
  $('mkNameIn').removeAttribute('aria-invalid'); showErr('mkNameErr', '');
  $('mkNameOk').disabled = true;
  const r = await marketHire(c, n);
  if ($('mkNameDlg').open) $('mkNameOk').disabled = false;
  if (r.needName) { showErr('mkNameErr', r.error || 'Bu ad tutulub. Başqa ad yazın.'); $('mkNameIn').setAttribute('aria-invalid', 'true'); $('mkNameIn').focus(); }
};
$('mkNameDlg').addEventListener('dlgclose', () => { nameFor = null; });
// Birjaya göndərdiyiniz işçini başqa ofis götürəndə (server sinxronlaşanda gəlir)
live.sub('staff', ev => {
  if (ev.phase !== 'market') return;
  if (ev.text) { toast(ev.text); log(null, esc(ev.text)); }
  renderTeam(); loadMarket();
});

/* ---------------- Müsahibə: işə götürməzdən əvvəl namizədlə söhbət ----------------
   Yerli namizəd ({ a }) və birja namizədi ({ c }) eyni pəncərəni işlədir. Söhbət serverdə qalır (GET /api/interview):
   pəncərə yenidən açılanda bərpa olunur, işə götürüləndə işçinin yaddaşına keçir. Namizəd başına ən çox 20 sual. */
const IV_MAX = 20;
const IV_SUGG = ['Niyə bizdə işləmək istəyirsiniz?', 'Ən çətin işiniz nə olub?', 'Güclü və zəif tərəfiniz nədir?', 'Komandada necə işləyirsiniz?'];
document.body.insertAdjacentHTML('beforeend', `
  <dialog class="dlg" id="ivDlg" aria-labelledby="ivH">
    <div class="hd"><h3 id="ivH">Müsahibə</h3><button class="iconbtn" type="button" data-close aria-label="Bağla">${icon('x')}</button></div>
    <div class="iv-who" id="ivWho"></div>
    <div id="ivLog" role="log" aria-live="polite" aria-label="Müsahibə" tabindex="0"></div>
    <div class="sugg" id="ivSugg" role="group" aria-label="Hazır suallar">${IV_SUGG.map(s => `<button type="button">${esc(s)}</button>`).join('')}</div>
    <p class="mk-err" id="ivErr" role="alert" hidden></p>
    <form class="composer" id="ivForm"><input type="text" id="ivIn" aria-label="Sualınız" maxlength="500" placeholder="Sualınızı yazın" autocomplete="off"><button class="btn primary" type="submit" id="ivSend" aria-label="Göndər">${icon('send', 16)}</button></form>
    <div class="iv-ft"><span class="small muted" id="ivLeft"></span><button class="btn primary" type="button" id="ivHire">İşə götür</button></div>
  </dialog>`);
initDialog($('ivDlg'));
// iv.t: namizəd ({ a, past } və ya { c }); iv.seq: hər açılışda artır (köhnə cavab yeni pəncərəyə yazılmasın)
const iv = { t: null, key: null, name: '', hist: [], pending: '', loading: false, busy: false, hiring: false, seq: 0 };
const ivSame = (x, y) => !!x && !!y && x.id === y.id && x.marketId === y.marketId;
function paintInterview() {
  const el = $('ivLog'), left = Math.max(0, IV_MAX - iv.hist.length - (iv.pending ? 1 : 0));
  el.innerHTML = (iv.loading ? '<div class="empty">Yüklənir…</div>' : !iv.hist.length && !iv.pending ? `<div class="empty">${esc(iv.name)} suallarınızı gözləyir. Hazır suallardan birini seçin və ya özünüz yazın.</div>` : '') +
    iv.hist.map(h => `<div class="msg me">${esc(h.q)}</div><div class="msg them">${rich(h.a)}</div>`).join('') +
    (iv.pending ? `<div class="msg me">${esc(iv.pending)}</div><div class="msg them typing">yazır…</div>` : '');
  el.scrollTop = el.scrollHeight;
  $('ivLeft').textContent = left ? `Qalan sual: ${left}` : 'Suallar bitdi: qərar vermək vaxtıdır';
  const off = iv.busy || iv.loading || iv.hiring || !left;
  $('ivIn').disabled = off; $('ivSend').disabled = off;
  $('ivSugg').querySelectorAll('button').forEach(b => { b.disabled = off; });
  const noRoom = !!iv.t?.c && mkt.loaded && !mkt.room;
  $('ivHire').disabled = iv.hiring || noRoom;
  $('ivHire').textContent = iv.hiring ? 'Götürülür…' : noRoom ? 'Ofisdə boş masa yoxdur' : iv.t?.past ? 'Geri götür' : 'İşə götür';
}
async function openInterview(t, opener) {
  if (!live.on) { toast('Müsahibə üçün server lazımdır'); return; }
  const v = t.c?.cv || {}, d = t.a?.def, p = t.a ? PERSONAS[t.a.id] || {} : v.persona || {};
  const seq = ++iv.seq;
  Object.assign(iv, { t, key: t.a ? { id: t.a.id } : { marketId: t.c.id }, name: d?.name || v.name || '', hist: [], pending: '', loading: true, busy: false, hiring: false });
  $('ivH').textContent = `Müsahibə: ${iv.name}`;
  const chips = t.a ? (d.skills || []).slice(0, 4).map(s => `<span class="chip">${esc(s)}</span>`).join('')
    : `${v.prevCompany ? `<span class="chip">əvvəl ${esc(v.prevCompany)}</span>` : ''}${(v.skills || []).slice(0, 4).map(s => `<span class="chip">${esc(s)}</span>`).join('')}`;
  $('ivWho').innerHTML = `<span class="av" style="--c:${t.a ? t.a.color : 'var(--ink-2)'}">${esc(initials(iv.name || '?'))}</span>
    <div class="t"><span><b>${esc(iv.name)}</b> <span class="small muted">${esc(d?.role || v.role || '')}${p.age ? ` · ${esc(p.age)} yaş` : ''}${t.a && p.from ? `, ${esc(p.from)}` : ''}</span></span>
    ${chips ? `<div class="tags">${chips}</div>` : ''}${live.mode === 'live' ? '' : `<span class="small">${simTag()} Cavablar nümunədir.</span>`}</div>`;
  showErr('ivErr', ''); $('ivIn').value = '';
  paintInterview();
  openDialog($('ivDlg'), opener);
  try { const r = await live.interviewHistory(iv.key); if (seq !== iv.seq) return; iv.hist = Array.isArray(r.history) ? r.history : []; }
  catch { if (seq !== iv.seq) return; showErr('ivErr', 'Əvvəlki suallar yüklənmədi. Yenə də soruşa bilərsiniz.'); }
  iv.loading = false; paintInterview();
  if (!mobile()) $('ivIn').focus();
}
async function askInterview(text) {
  text = String(text || '').replace(/\s+/g, ' ').trim();
  if (!text || !iv.key || iv.busy || iv.loading || iv.hiring || iv.hist.length >= IV_MAX) return;
  const seq = iv.seq, key = iv.key;
  iv.busy = true; iv.pending = text; showErr('ivErr', ''); paintInterview();
  let r, err;
  try { r = await live.interview(key, text); } catch (e) { err = e; }
  if (seq !== iv.seq) { // pəncərə bu arada bağlanıb yenidən açılıb: eyni namizəddirsə tarixçəni serverdən təzələ
    if (r && ivSame(key, iv.key) && $('ivDlg').open) { const s2 = iv.seq, h = await live.interviewHistory(key).catch(() => null); if (h && s2 === iv.seq) { iv.hist = h.history || []; paintInterview(); } }
    return;
  }
  iv.busy = false; iv.pending = '';
  if (r) iv.hist.push({ q: text, a: String(r.reply || '…') });
  else { showErr('ivErr', err.message || 'Cavab gəlmədi'); if (!$('ivIn').value) $('ivIn').value = text; } // sual itmir: yenidən göndərmək olar
  paintInterview();
  if (!mobile() || err) $('ivIn').focus();
}
$('ivForm').onsubmit = e => { e.preventDefault(); const i = $('ivIn'), v = i.value.trim(); if (v && !iv.busy) { i.value = ''; askInterview(v); } };
$('ivSugg').addEventListener('click', e => { const b = e.target.closest('button'); if (b && !b.disabled) askInterview(b.textContent); });
// İşə götür: siyahıdakı düymə ilə eyni axın (birjada ad toqquşsa «Başqa ad verin» pəncərəsi bu pəncərənin üstündə açılır).
$('ivHire').onclick = async () => {
  const t = iv.t; if (!t || iv.hiring) return;
  const seq = iv.seq;
  iv.hiring = true; showErr('ivErr', ''); paintInterview();
  const r = t.a ? await hire(t.a, true) : await marketHire(t.c);
  if (seq !== iv.seq) return;
  iv.hiring = false;
  if (r.ok) { if ($('ivDlg').open) $('ivDlg').close(); if (t.a) { const msg = `${iv.name} komandaya qoşuldu`; toast(msg); announce(msg); } return; }
  if (r.error && !r.needName) showErr('ivErr', r.error);
  if ($('ivDlg').open) paintInterview();
};
$('ivDlg').addEventListener('dlgclose', () => { iv.seq++; iv.t = null; iv.key = null; iv.busy = false; iv.pending = ''; });

/* ---------------- sağ panel ---------------- */
const right = $('right');
export let selected = null;
let follow = false, curTab = 'chat';
let ideaList = [], ideaLoaded = false; // Təkliflər bölməsi (aşağıda)
const ideaBusy = new Set();
const resBusy = new Set(); let resSig = ''; // İstefa ərizələri bölməsi (aşağıda)
const teamsView = new Map(); // komanda işləri (renderOffice ilk yüklənmədə də istifadə edir)
const selRing = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.68, 40), new THREE.MeshBasicMaterial({ color: '#1f5f4a', transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }));
selRing.rotation.x = -PI / 2; selRing.visible = false; scene.add(selRing);
export const followState = () => follow;
export const stopFollow = () => { follow = false; };

function renderOffice() {
  right.innerHTML = `${gripHtml(!right.classList.contains('peek'))}<div class="side-h"><h2>İş jurnalı</h2><button class="iconbtn" id="rX" aria-label="Bağla">${icon('x')}</button></div><div class="scroll"><section class="sec" id="resSec" aria-labelledby="resH" hidden></section><section class="sec" id="ideaSec" aria-labelledby="ideaH"></section><section class="sec" id="campSec"></section>
    <section class="sec" id="teamSec"></section>
    <section class="sec"><h3 class="lab">İş izi</h3><p class="hint" style="margin:0 0 var(--s2)">Son bitən işlər və sizin qiymətiniz. İşi açın, orada qəbul edin və ya yenidən etdirin.</p><div class="trail" id="trail"><div class="empty">Yüklənir…</div></div></section>
    <section class="sec"><div class="feed-h"><h3 class="lab">Ofis jurnalı</h3><button class="btn sm" id="rTalk" type="button" title="İki boş işçi qısa söhbət edir">Kimsə söhbət etsin</button></div><div class="feed" id="feed">${feed.join('') || '<div class="empty">Hələ heç nə olmayıb.</div>'}</div></section>
    <section class="sec"><h3 class="lab">Ortaq yaddaş</h3><p class="hint" style="margin:0 0 8px">Ofisdə hamının bildiyi: sizin iradlarınız heç vaxt unudulmur, ofis xəbərləri isə zamanla solur.</p><div class="feed" id="sharedList"><div class="empty">Yüklənir…</div></div></section>
    <section class="sec"><h3 class="lab">Təcrübə kitabı</h3><p class="hint" style="margin:0 0 8px">Bitən hər iş buraya yazılır. Hər kəs işə başlayanda öz sahəsinə aid olanı oxuyur.</p><div class="feed" id="bookList"><div class="empty">Yüklənir…</div></div></section><div class="foot-line">${versionLine()}${phoneLine()}</div></div>`;
  resSig = ''; renderResign();
  loadBook(); loadShared(); renderTeams(); loadTrail(); renderIdeas();
  $('rX').onclick = () => { setRight(false); $('dLog').focus(); };
  $('rTalk').onclick = e => startTalk(e.currentTarget);
  renderCampaign();
}

// kampaniya: sağ paneldə addımlar, yuxarıda qısa vəziyyət
export function renderCampaign() {
  const c = camp.cur || camp.last, chip = $('campChip');
  const states = c && (live.camp?.id === c.id && camp.cur ? live.camp.steps : c.steps) || [];
  if (!c) { chip.className = ''; chip.innerHTML = ''; } else {
    chip.className = 'show';
    const status = c.partial ? 'yarımçıqdır' : c.error ? 'dayandı' : c.done ? (c.sim ? 'simulyasiya bitdi' : 'hazırdır')
      : `${Math.min(c.step + 1, PIPE.length)}/${PIPE.length}`;
    chip.innerHTML = `${icon('rocket', 16)}<span>«${esc(c.name)}» · ${status}</span>`;
    chip.onclick = () => { select(null); setRight(true); };
  }
  const sec = $('campSec'); if (!sec) return;
  if (!c) { sec.innerHTML = '<h3 class="lab">Kampaniya</h3><div class="empty">Gedən kampaniya yoxdur.</div>'; return; }
  sec.innerHTML = `<h3 class="lab">Kampaniya: «${esc(c.name)}» ${simTag()}</h3>
    ${c.error ? `<p class="small" style="color:var(--err)">${esc(c.error)} ${c.id ? resumeLink(c.id, c.name) : ''}</p>` : ''}
    ${c.partial ? `<p class="small" style="color:var(--wait)">${states.filter(s => s?.skipped).length} mərhələ buraxılıb.</p>` : ''}
    ${c.done && c.file ? `<p class="small">${fileLink(c.file, `Kampaniya: ${c.name}`, c.partial ? 'Yarımçıq nəticəni aç' : 'Yekun sənədi aç')}</p>` : ''}
    <div class="steps">${PIPE.map((s, i) => {
      const a = byId(s.id), item = states[i];
      const state = item?.skipped ? 'skip' : item?.done || item?.file ? 'done' : i === c.step && !c.done ? (c.error ? 'err' : 'run') : '';
      const txt = { skip: 'buraxılıb', done: 'hazırdır', run: 'işləyir', err: 'alınmadı' }[state] || 'gözləyir';
      return `<div class="step ${state}"><span class="ix">${String(i + 1).padStart(2, '0')}</span><span class="b"><b>${esc(a.def.name)}</b> · ${esc(s.task)}<div class="s">${txt}</div></span></div>`;
    }).join('')}</div>`;
}
hooks.renderCampaign = renderCampaign;
live.sub('campaign', ev => { if (ev.phase === 'step-done') renderCampaign(); });

const SUGG = ['Bu gün nə üzərində işləyirsən?', 'Bu işə necə gəlmisən?', 'Komandada kimlə yaxşı işləyirsən?', 'Hazırkı işimizdə nəyi bəyənmirsən?'];
const CHATS = (() => { try { return JSON.parse(localStorage.getItem('ofis-chats') || '{}'); } catch { return {}; } })();
const saveChats = () => { try { localStorage.setItem('ofis-chats', JSON.stringify(CHATS)); } catch {} };
const rich = t => esc(t).replace(/\*([^*\n]{1,120})\*/g, '<em>$1</em>').replace(/_\(([^)]*)\)_/g, '<em>($1)</em>');
const activityOf = a => `${STATUS[a.status][0]}: ${a.task || a.bubbleText || 'masasında'}`;

export function select(a, focus = false) {
  if (selected) { selected.el.classList.remove('sel'); rowEls[selected.id]?.r.classList.remove('sel'); selected.faceBoss = false; }
  selected = a; setSelectedAgent(a);
  if (!a) { selRing.visible = false; follow = false; renderOffice(); updateNav(); return; }
  a.el.classList.add('sel'); rowEls[a.id]?.r.classList.add('sel');
  rowEls[a.id]?.r.scrollIntoView({ block: 'nearest' });
  selRing.visible = true;
  a.faceBoss = true; a.waveT = 1.2;
  announce(`${a.def.name}, ${a.def.role} seçildi`);
  renderPerson(a);
  setRight(true);
  if (focus) { follow = true; focusOn(a, 12); }
}
hooks.select = select;

function renderPerson(a) {
  const d = a.def, p = PERSONAS[a.id] || {};
  const modeHint = live.mode === 'live' ? `Tapşırıq ${d.name}-ın kompüterində real agentlə gedir.` : live.mode === 'mock' ? 'Demo rejim: model çağırılmır, nəticə nümunədir.' : 'Server qoşulu deyil: yalnız animasiya gedir.';
  right.innerHTML = `${gripHtml(!right.classList.contains('peek'))}
    <div class="p-head"><span class="av lg" style="--c:${a.color}">${esc(initials(d.name))}</span>
      <div class="who"><h2>${esc(d.name)}</h2><div class="role">${esc(d.role)} · ${p.age}, ${esc(p.from || '')}</div><p class="p-bio">${esc(p.view || '')}</p></div>
      <button class="iconbtn" id="pX" aria-label="Bağla">${icon('x')}</button></div>
    <div id="pResign" hidden></div>
    <div class="p-now"><i class="sdot" id="nowDot"></i><span class="t" id="nowT"></span></div>
    <div class="p-meta" id="pMeta"></div>
    <p class="p-runs" id="pRuns"></p>
    <div class="bar" style="margin:0 16px"><i id="nowP"></i></div>
    <div class="tabs" role="tablist" aria-label="${esc(d.name)}">${[['chat', 'Söhbət'], ['work', 'Tapşırıq'], ['pc', 'Kompüter'], ['mem', 'Yaddaş'], ['skl', 'Bacarıqlar']].map(([k, t]) => `<button type="button" role="tab" id="tab-${k}" aria-controls="pane-${k}" data-tab="${k}">${t}</button>`).join('')}</div>
    <div class="pane" data-pane="chat" id="pane-chat" role="tabpanel" aria-labelledby="tab-chat">
      ${live.mode === 'live' ? '' : `<p class="sim-note small">${simTag()} Cavablar nümunədir, ${esc(d.name)} real cavab yazmır.</p>`}
      <div id="chatLog" role="log" aria-live="polite" aria-label="Söhbət"></div>
      <div class="sugg">${SUGG.map(s => `<button type="button">${esc(s)}</button>`).join('')}</div>
      <form class="composer" id="chatForm"><input type="text" id="chatIn" aria-label="Mesaj" maxlength="500" placeholder="${esc(d.name)} ilə danışın" autocomplete="off"><button class="btn primary" type="submit" aria-label="Göndər">${icon('send', 16)}</button></form>
    </div>
    <div class="pane" data-pane="work" id="pane-work" role="tabpanel" aria-labelledby="tab-work"><div class="scroll">
      <h3 class="lab">Tapşırıq ver</h3>
      <form class="inline" id="taskForm"><input type="text" id="taskIn" aria-label="Tapşırığın mətni" maxlength="300" placeholder="məs: ${esc(pick(d.tasks))}" autocomplete="off"><button class="btn primary" type="submit">Tapşırığı ver</button></form>
      <label class="check"><input type="checkbox" id="taskDocs"> Ortaq qovluqdan material götür (Drive, Canva)</label>
      <p class="hint">${modeHint} Material götürüləndə yalnız oxunur, heç nə dəyişdirilmir; bu tapşırıqda internet bağlı olur.</p>
      ${imageBlock(a)}
      <h3 class="lab" style="margin-top:20px">Bacarıqlar</h3><div class="skills">${d.skills.map(s => `<span class="chip">${esc(s)}</span>`).join('')}</div>
      <h3 class="lab" style="margin-top:20px">Bu gün görülən işlər</h3><div class="hist" id="dH"></div>
      <h3 class="lab" style="margin-top:20px">Qorxusu</h3><p class="small muted" style="margin:0">${esc(p.fear || '')}</p>
      ${a.id !== 'cmo' ? '<p style="margin-top:20px"><button class="btn sm danger" id="fireBtn" type="button">İşdən çıxar</button></p>' : ''}
    </div></div>
    <div class="pane" data-pane="pc" id="pane-pc" role="tabpanel" aria-labelledby="tab-pc"><div class="scroll" id="pcBox"></div></div>
    <div class="pane" data-pane="mem" id="pane-mem" role="tabpanel" aria-labelledby="tab-mem"><div class="scroll" id="memBox"></div></div>
    <div class="pane" data-pane="skl" id="pane-skl" role="tabpanel" aria-labelledby="tab-skl"><div class="scroll" id="sklBox"></div></div>`;
  $('pX').onclick = () => { select(null); setRight(false); };
  right.querySelectorAll('.tabs button').forEach(b => (b.onclick = () => setTab(b.dataset.tab)));
  $('tab-chat').parentElement.onkeydown = e => {
    const k = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!k) return;
    const bs = [...e.currentTarget.querySelectorAll('button')], n = bs[(bs.indexOf(document.activeElement) + k + bs.length) % bs.length];
    e.preventDefault(); n.focus(); setTab(n.dataset.tab);
  };
  right.querySelectorAll('.sugg button').forEach(b => (b.onclick = () => sendChat(a, b.textContent)));
  $('chatForm').onsubmit = e => { e.preventDefault(); const i = $('chatIn'); const v = i.value.trim(); if (v) { i.value = ''; sendChat(a, v); } };
  $('fireBtn') && ($('fireBtn').onclick = () => fire(a));
  $('taskForm').onsubmit = e => { e.preventDefault(); const i = $('taskIn'); const v = i.value.trim() || i.placeholder.replace(/^məs: /, ''); i.value = ''; assignTask(a, v, { docs: $('taskDocs').checked }); };
  wireImageBlock(a);
  renderChat(a); setTab(curTab); refreshDetail(true); renderMeta(a); paintRuns(a); resSig = ''; renderResign();
}
// Bu işçini hansı abunəlik işlədir (GET /api/setup team[].runsOn). Keş qoşulanda və ayarlar dəyişəndə yenilənir.
let setupInfo = null;
const RUN_MODE = { computer: 'tam kompüter', text: 'mətn rejimi' };
function paintRuns(a) {
  const el = $('pRuns'); if (!el || !setupInfo) return;
  const m = setupInfo.team?.find(x => x.id === a.id), p = m?.runsOn && setupInfo.providers?.find(x => x.id === m.runsOn);
  el.textContent = p ? `Abunəlik: ${p.label} · ${RUN_MODE[p.mode] || p.mode}` : 'Abunəlik qoşulmayıb · demo rejim';
}
async function loadSetupInfo() {
  if (!live.on) return;
  setupInfo = await fetch('/api/setup', { cache: 'no-store' }).then(r => (r.ok ? r.json() : setupInfo)).catch(() => setupInfo);
  if (selected) paintRuns(selected);
}
// əhval və təcrübə səviyyəsi
const MOOD_TXT = { yaxşı: 'Əhvalı yaxşıdır', normal: 'Əhvalı normaldır', narahat: 'Narahatdır', pis: 'Əhvalı pisdir' };
function renderMeta(a) {
  const el = $('pMeta'); if (!el) return;
  const m = a.mood, ex = staffInfo?.exp?.[a.id];
  el.innerHTML = `<span class="meter" title="Əhval"><i style="width:${Math.round((m?.v ?? 0.7) * 100)}%;background:${(m?.v ?? 0.7) < 0.45 ? 'var(--err)' : (m?.v ?? 0.7) < 0.6 ? 'var(--wait)' : 'var(--acc)'}"></i></span>
    <span>${esc(MOOD_TXT[m?.label] || 'Əhvalı normaldır')}${m?.why && m.label !== 'normal' ? `: ${esc(m.why)}` : ''}</span>
    <span class="lvl">${ex ? `${esc(ex.level)} · ${ex.n} iş` : ''}</span>`;
}

function setTab(t) {
  curTab = t;
  right.querySelectorAll('.tabs button').forEach(b => { b.classList.toggle('on', b.dataset.tab === t); b.setAttribute('aria-selected', b.dataset.tab === t); b.tabIndex = b.dataset.tab === t ? 0 : -1; if (b.dataset.tab === t) b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); });
  right.querySelectorAll('.pane').forEach(p => p.classList.toggle('on', p.dataset.pane === t));
  if (t === 'mem' && selected) loadMemories(selected);
  if (t === 'pc' && selected) loadComputer(selected);
  if (t === 'skl' && selected) paintSkills(selected, true);
  if (t === 'chat' && !mobile()) setTimeout(() => $('chatIn')?.focus(), 50);
}

function renderChat(a) {
  const el = $('chatLog'); if (!el) return;
  const msgs = CHATS[a.id] || [];
  el.innerHTML = (msgs.length ? '' : `<div class="empty">${esc(a.def.name)} ilə hələ danışmamısınız.</div>`) +
    msgs.map(m => (m.from ? `<div class="msg them relay"><b>${esc(nm(m.from))}:</b> ${rich(m.text)}</div>` : `<div class="msg ${m.role === 'me' ? 'me' : 'them'}">${rich(m.text)}</div>`) + (m.order ? orderHtml(m.order) : '')).join('');
  el.scrollTop = el.scrollHeight;
}

/* ---------------- söhbətdə göstəriş: işçi Rəhbərin dediyini edir ----------------
   Server göstərişi Rəhbərin mesajından tanıyıb icra edir (POST /api/chat, x-order başlığı və SSE `order` hadisəsi).
   Bu səhifənin göndərdiyi mesaj (reqId) altında sakit vəziyyət xətti və ya təsdiq kartı görünür; çıxarma və işə götürmə
   yalnız buradakı adi axınla olur (kart özü heç nə etmir). 3D və jurnal hamı üçün eynidir: işə başlama, ötürmə, soruşma. */
const mine = new Set(), ORD = new Map(), answers = [], startedJobs = new Set();
const newReq = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const nm = id => byId(id)?.def.name || TEAM.find(t => t.id === id)?.name || '';
const histOf = m => ({ role: m.role, text: m.from ? `${nm(m.from)}: ${m.text}` : m.text });
function orderFrom(h, reqId) {
  if (!h) return null;
  let o; try { o = JSON.parse(decodeURIComponent(h)); } catch { return null; }
  if (!o || !['started', 'confirm'].includes(o.status)) return null; // qalanında (səlahiyyət yoxdur, aydın deyil) cavabın özü izah edir
  o = { action: o.action, status: o.status, target: o.target || null, text: String(o.text || ''), jobId: o.jobId || null, reqId };
  ORD.set(reqId, o); return o;
}
// İşçinin indiki yeri: oturur/yeriyir/dayanıb, ofisin hansı hissəsi, yanında kim var, əlində nə var (server bunu "bədən" kimi ona deyir)
const ZONES = [['direktorun otağı', -6.75, 0.75, 2.9], ['mətbəx', -17.5, 9, 3.2], ['mətbəx', 19, -3, 3], ['iclas otağı', -16.5, -10.5, 3.6],
  ['divan', -8.2, 13.1, 2.4], ['divan', -5.2, 11.2, 1.4], ['divan', 2, 13.1, 2.4], ['divan', 16.5, 13.1, 2.8], ['giriş', ENTRY.x, ENTRY.z, 2.5]];
function whereOf(a) {
  const P = a.pos, d = (x, z) => Math.hypot(P.x - x, P.z - z);
  const posture = a.path.length ? 'walk' : a.sit > 0.5 ? 'sit' : 'stand';
  let zone = d(a.seat.x, a.seat.z) < 1.6 ? 'öz masası' : ZONES.filter(([, x, z, r]) => d(x, z) < r).sort((p, q) => d(p[1], p[2]) - d(q[1], q[2]))[0]?.[0] || '';
  if (!zone) {
    const o = AGENTS.filter(o => o !== a && o.hired).sort((p, q) => d(p.seat.x, p.seat.z) - d(q.seat.x, q.seat.z))[0];
    zone = o && d(o.seat.x, o.seat.z) < 2 ? `${az(o.def.name, 'gen')} masasının yanı` : 'iş zalı';
  }
  const near = AGENTS.filter(o => o !== a && o.hired && o.group.visible && d(o.pos.x, o.pos.z) < 3).sort((p, q) => d(p.pos.x, p.pos.z) - d(q.pos.x, q.pos.z)).slice(0, 5).map(o => o.def.name);
  const holding = a.carry ? 'qutu' : a.phoneMesh?.visible ? 'telefon' : a.mugMesh?.visible ? 'fincan' : '';
  return { posture, zone, near, holding };
}
const ordLine = (ic, txt, extra = '') => `<div class="ord">${icon(ic, 16)}<span>${esc(txt)}</span>${extra}</div>`;
function orderHtml(o) {
  ORD.set(o.reqId, o);
  const T = nm(o.target);
  if (o.action === 'delegate') return ordLine('arrowr', `${az(T, 'dat')} ötürüldü · işə başladı`, `<button type="button" class="tbtn" data-ord-go="${esc(o.target)}">Gedişata bax</button>`);
  if (o.action === 'task') return ordLine('check', 'İşə başladı');
  if (o.action === 'ask') return ordLine('users', o.answered ? `${az(T, 'abl')} soruşdu` : `${az(T, 'abl')} soruşur…`);
  if (o.action === 'meeting') return ordLine('calendar', 'İclas çağırıldı');
  if (o.action !== 'fire' && o.action !== 'hire') return '';
  const fire = o.action === 'fire', on = isHired(o.target);
  if (o.state === 'no') return ordLine('x', fire ? `${T} işdə qalır` : `${T} işə götürülmədi`);
  if (fire ? !on : on) return ordLine('check', fire ? `${T} işdən çıxarıldı` : `${T} işə götürüldü`);
  const q = fire ? `${T} işdən çıxarılsın?` : `${T} işə götürülsün?`;
  return `<div class="ord-card" role="group" aria-label="${esc(q)}"><p class="ord-q">${esc(q)}</p><p class="small muted">Son qərar sizindir.</p>
    <div class="ord-a"><button type="button" class="btn sm ${fire ? 'danger' : 'primary'}" data-ord-yes="${esc(o.reqId)}">${fire ? 'Çıxar' : 'İşə götür'}</button><button type="button" class="btn sm" data-ord-no="${esc(o.reqId)}">Yox</button></div></div>`;
}
const repaintChat = id => { if (selected?.id === id && curTab === 'chat' && !busyChat.has(id)) renderChat(selected); };
document.addEventListener('click', async e => {
  const go = e.target.closest('[data-ord-go]'), yes = e.target.closest('[data-ord-yes]'), no = e.target.closest('[data-ord-no]');
  if (go) { const t = byId(go.dataset.ordGo); if (!t?.hired) { toast(`${nm(go.dataset.ordGo)} hazırda ofisdə deyil`); return; } curTab = 'work'; select(t, true); return; }
  const o = ORD.get((yes || no)?.dataset.ordYes || (yes || no)?.dataset.ordNo); if (!o) return;
  const owner = selected?.id;
  if (no) { o.state = 'no'; saveChats(); repaintChat(owner); $('chatIn')?.focus(); return; }
  const t = byId(o.target); if (!t) return;
  if (o.action === 'fire') await fire(t); // mövcud axın: təsdiq pəncərəsi (birja qoşulubsa onun sualları ilə)
  else { const r = await hire(t); if (r.ok) { o.state = 'done'; saveChats(); } }
  repaintChat(owner);
});
// Həmkarın cavabı: soruşan bu səhifədirsə söhbətə direktorun xəbəri kimi düşür
function takeAnswer(ev) {
  const msgs = CHATS[ev.agentId] || [];
  const m = [...msgs].reverse().find(x => x.order?.action === 'ask' && x.order.target === ev.target && !x.order.answered && mine.has(x.order.reqId));
  if (!m) return false;
  m.order.answered = true;
  msgs.push({ role: 'them', from: ev.target, text: String(ev.text || '').trim() || '…' }); saveChats();
  if (selected?.id === ev.agentId && curTab === 'chat' && !busyChat.has(ev.agentId)) renderChat(selected);
  else log(byId(ev.agentId), `${esc(az(nm(ev.target), 'abl'))} cavab gətirdi`);
  return true;
}
const startJob = (a, jobId, text) => { if (!a || !jobId || startedJobs.has(jobId)) return; startedJobs.add(jobId); workOn(a, jobId, text); };
// ötürülən iş: hədəf əvvəl direktoru dinləyir (söhbət gedirsə və ya növbədədirsə), sonra masasında işə başlayır
async function startAfterTalk(b, jobId, text) {
  await new Promise(r => setTimeout(r, 600));
  for (let t = 0; t < 60 && talkPending(b); t++) await new Promise(r => setTimeout(r, 500));
  startJob(b, jobId, text);
}
live.sub('order', ev => {
  const A = byId(ev.agentId), Tn = nm(ev.target), what = ev.text ? `: “${esc(String(ev.text).slice(0, 90))}”` : '';
  if (ev.phase === 'answer') {
    if (takeAnswer(ev)) return;
    if (busyChat.has(ev.agentId)) { answers.push({ ...ev, at: Date.now() }); return; } // cavab yazılana qədər gözləyir
    log(A, `${esc(az(Tn, 'abl'))} öyrəndi${ev.text ? `: “${esc(String(ev.text).slice(0, 120))}”` : ''}`);
    return;
  }
  if (!A) return;
  const own = mine.has(ev.reqId);
  if (ev.phase === 'started') {
    if (ev.action === 'delegate') { log(A, `tapşırığı <b>${esc(az(Tn, 'dat'))}</b> ötürdü${what}`); const B = byId(ev.target); if (B) startAfterTalk(B, ev.jobId, ev.text); }
    else if (ev.action === 'ask') log(A, `<b>${esc(az(Tn, 'abl'))}</b> soruşdu${what}`);
    else if (ev.action === 'task') { log(A, `işə başladı${what}`); startJob(A, ev.jobId, ev.text); }
    else if (ev.action === 'meeting' && !own) log(A, 'iclas çağırdı');
  } else if (ev.phase === 'confirm' && !own) log(A, ev.action === 'fire' ? `${esc(az(Tn, 'gen'))} işdən çıxarılması üçün qərarınızı gözləyir` : `${esc(az(Tn, 'gen'))} işə götürülməsi üçün qərarınızı gözləyir`);
});
live.sub('staff', () => { if (selected) repaintChat(selected.id); }); // təsdiq kartı: çıxarıldı / götürüldü

const busyChat = new Set();
async function sendChat(a, text) {
  if (busyChat.has(a.id)) return;
  if (!live.on) { toast('Söhbət üçün server lazımdır: npm start'); return; }
  const msgs = (CHATS[a.id] ||= []);
  msgs.push({ role: 'me', text }); saveChats();
  const isOpen = () => selected === a && curTab === 'chat';
  if (isOpen()) renderChat(a);
  const logEl = () => (isOpen() ? $('chatLog') : null);
  const bubble = document.createElement('div'); bubble.className = 'msg them typing'; bubble.textContent = 'yazır…';
  logEl()?.appendChild(bubble); if (logEl()) logEl().scrollTop = logEl().scrollHeight;
  busyChat.add(a.id); a.speaking = true; a.faceBoss = true;
  let reply = '', order = null;
  const reqId = newReq(); mine.add(reqId);
  try {
    const r = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ agentId: a.id, message: text, history: msgs.slice(0, -1).slice(-10).map(histOf), activity: activityOf(a), where: whereOf(a), reqId }) });
    if (!r.ok || !r.body) throw Object.assign(new Error((await r.json().catch(() => ({}))).error || 'Cavab gəlmədi'), { limit: r.status === 429 });
    order = orderFrom(r.headers.get('x-order'), reqId);
    if (order) {
      bubble.isConnected && bubble.insertAdjacentHTML('afterend', orderHtml(order));
      if (order.action === 'meeting') callMeeting();
    }
    const rd = r.body.getReader(), dec = new TextDecoder();
    for (;;) {
      const { value, done } = await rd.read(); if (done) break;
      reply += dec.decode(value, { stream: true });
      bubble.classList.remove('typing'); bubble.innerHTML = rich(reply);
      if (logEl()) logEl().scrollTop = logEl().scrollHeight;
      const clean = reply.replace(/\*[^*]*\*/g, '').trim();
      if (clean) a.say(clean.length > 70 ? '…' + clean.slice(-68) : clean);
    }
  } catch (e) {
    if (e.limit) { // limit və ya növbə dolub (429): söhbət tarixçəsinə xəta yazılmır, səbəb bildirişdə göstərilir
      busyChat.delete(a.id); a.speaking = false; msgs.pop(); saveChats(); if (isOpen()) renderChat(a); toast(e.message); return;
    }
    reply = `Xəta: ${e.message}`;
  }
  busyChat.delete(a.id); a.speaking = false;
  reply = reply.trim() || '…';
  msgs.push(order ? { role: 'them', text: reply, order } : { role: 'them', text: reply }); if (msgs.length > 40) msgs.splice(0, msgs.length - 40); saveChats();
  const clean = reply.replace(/\*[^*]*\*/g, '').replace(/\s+/g, ' ').trim();
  a.flash(clean.length > 80 ? clean.slice(0, 78) + '…' : clean, 5);
  if (isOpen()) renderChat(a); else log(a, 'sizə cavab yazdı');
  for (const ev of answers.splice(0)) if (!takeAnswer(ev) && Date.now() - ev.at < 120000) answers.push(ev); // cavab yazışmadan əvvəl gəlmişdisə
}

async function loadMemories(a) {
  const box = $('memBox'); if (!box) return;
  if (!live.on) { box.innerHTML = '<div class="empty">Yaddaş server işləyəndə görünür.</div>'; return; }
  box.innerHTML = '<div class="empty">Yüklənir…</div>';
  try {
    const j = await fetch('/api/agent?id=' + a.id).then(r => r.json());
    if (selected !== a) return;
    const when = t => new Date(t).toLocaleString('az-AZ', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    // İnsan yaddaşı: iş dəqiq qalır, gündəlik şeylər solur. Rəhbər həm indi necə xatırladığını, həm aslını görür.
    const ST = { is: 'İş · dəqiq', 'aydın': 'Aydın', 'dumanlı': 'Dumanlı', unudulub: 'Unudub' };
    const s = j.stages || {};
    const sum = Object.keys(ST).filter(k => s[k]).map(k => `${s[k]} ${ST[k].toLowerCase()}`).join(' · ');
    box.innerHTML = `<p class="hint" style="margin:0 0 4px">${j.count} xatirə${sum ? ' · ' + sum : ''}</p>
      <p class="hint" style="margin:0 0 12px">İşlə bağlı hər şey tam yadında qalır. Gündəlik hadisələr zamanla solur, yada düşəndə isə möhkəmlənir.</p>` +
      (j.memories.length ? j.memories.map(m => `<div class="mem st-${m.stage === 'is' ? 'is' : m.stage === 'aydın' ? 'aydin' : m.stage === 'dumanlı' ? 'duman' : 'unut'}">
        <small>${when(m.t)} <span class="stg">${ST[m.stage] || m.stage}</span>${m.stage !== 'is' ? `<span class="rb" title="Yadda qalma gücü"><i style="width:${Math.round(m.r * 100)}%"></i></span>` : ''}</small>
        ${m.stage === 'dumanlı' ? `${esc(m.shown)}<span class="orig">Əslində: ${esc(m.text)}</span>` : esc(m.text)}</div>`).join('')
        : `<div class="empty">${esc(a.def.name)} hələ sizinlə bağlı heç nə xatırlamır. Danışın və ya tapşırıq verin.</div>`);
  } catch { box.innerHTML = '<div class="empty">Yaddaş açılmadı.</div>'; }
}

/* ---------------- bacarıqlar: işçinin özü öyrəndikləri ---------------- */
// Məlumat /api/staff-dan gəlir (skills, studying, exp). Mövzu `study` hadisəsindən və ya «Öyrənsin» cavabından bilinir.
const studyTopic = {}, sklOpen = new Set(), sklErr = {};
let sklSig = '', sklBusy = false;
const cap = s => { s = String(s || ''); return s ? s[0].toLocaleUpperCase('az') + s.slice(1) : ''; };
const meter = n => `<span class="skl-m" aria-hidden="true">${[1, 2, 3, 4, 5].map(i => `<i${i <= n ? ' class="on"' : ''}></i>`).join('')}</span>`;
function paintSkills(a, force = false) {
  const box = $('sklBox'); if (!box || selected !== a) return;
  if (!live.on) { box.innerHTML = '<div class="empty">Bacarıqlar server işləyəndə görünür.</div>'; return; }
  if (!staffInfo) { box.innerHTML = '<div class="empty">Yüklənir…</div>'; return; }
  const list = staffInfo.skills?.[a.id] || [], ex = staffInfo.exp?.[a.id], now = (staffInfo.studying || []).includes(a.id), topic = studyTopic[a.id] || '';
  const sig = JSON.stringify([a.id, list.map(k => [k.name, k.level, k.at, k.summary, k.file]), ex, now, topic, sklErr[a.id] || '', sklBusy, [...sklOpen], a.def.name, Math.floor(Date.now() / 60000)]);
  if (!force && sig === sklSig && box.firstChild) return;
  sklSig = sig;
  const inp = $('sklIn'), val = inp?.value || '', hadId = box.contains(document.activeElement) ? document.activeElement.id || document.activeElement.dataset.sk || '' : '';
  const head = [ex ? cap(ex.level) : '', ex ? `${ex.n} iş` : '', `${list.length} bacarıq`].filter(Boolean).join(' · ');
  box.innerHTML = `<p class="skl-top">${esc(head)}</p>
    ${list.length ? `<ul class="skl-list">${list.map((k, i) => {
      const lv = Math.max(1, Math.min(5, +k.level || 1)), open = sklOpen.has(a.id + '|' + k.name);
      return `<li class="skl">
        <div class="skl-h"><b>${esc(k.name)}</b>${meter(lv)}<span class="small muted">səviyyə ${lv}/5</span></div>
        <p class="skl-s${open ? '' : ' clamp'}" id="sklS${i}">${esc(k.summary || '')}</p>
        <div class="skl-f"><span class="small muted">son dəfə: ${esc(ago(k.at))}</span><span class="skl-acts"><button class="tbtn" type="button" id="sklMore${i}" data-more="${i}" aria-expanded="${open}" aria-controls="sklS${i}"${open ? '' : ' hidden'}>${open ? 'Yığ' : 'Hamısını göstər'}</button>${k.file ? `<button class="tbtn" type="button" id="sklNote${i}" data-note="${i}" aria-label="Qeydi aç: ${esc(k.name)}">Qeydi aç</button>` : ''}</span></div>
      </li>`;
    }).join('')}</ul>` : '<p class="empty skl-empty">Hələ öyrəndiyi bacarıq yoxdur. Boş vaxtında özü öyrənir, ya da aşağıdan mövzu verin.</p>'}
    <form class="skl-form" id="sklForm">
      <label class="lab" for="sklIn">Nə öyrənsin?</label>
      ${now ? `<p class="skl-now" role="status"><i class="sdot"></i><span>${esc(a.def.name)} öyrənir${topic ? `: ${esc(topic)}` : ''}…</span></p>` : ''}
      <fieldset${now || sklBusy ? ' disabled' : ''}><input type="text" id="sklIn" maxlength="80" autocomplete="off" placeholder="boş qalsa, peşəsinə uyğun mövzunu özü seçir"><button class="btn primary" type="submit" id="sklGo">Öyrənsin</button></fieldset>
      ${sklErr[a.id] ? `<p class="mk-err" id="sklE" role="alert">${esc(sklErr[a.id])}</p>` : ''}
    </form>`;
  const ni = $('sklIn'); if (ni && val && !now) ni.value = val;
  // «Hamısını göstər» yalnız xülasə 3 sətrə sığmayanda görünür
  box.querySelectorAll('[data-more]').forEach(b => {
    const p = $('sklS' + b.dataset.more), k = list[+b.dataset.more], key = a.id + '|' + k.name;
    if (p.scrollHeight > p.clientHeight + 1) b.hidden = false;
    b.onclick = () => { if (sklOpen.has(key)) sklOpen.delete(key); else sklOpen.add(key); paintSkills(a, true); };
  });
  box.querySelectorAll('[data-note]').forEach(b => (b.onclick = () => openComputer(a, list[+b.dataset.note].file, 'Qeyd faylı hələ yoxdur. Demo rejimdə qeyd yazılmır; canlı rejimdə işçi onu öz kompüterində yazır.')));
  $('sklForm').onsubmit = e => { e.preventDefault(); askStudy(a, $('sklIn').value.trim()); };
  if (hadId) { const el = $(hadId); (el && !el.disabled && !el.hidden ? el : ni && !ni.disabled ? ni : $('tab-skl'))?.focus({ preventScroll: true }); }
}
async function askStudy(a, topic) {
  if (sklBusy) return;
  sklBusy = true; delete sklErr[a.id]; paintSkills(a);
  let r = null, j = {};
  try { r = await fetch('/api/study', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(topic ? { agentId: a.id, topic } : { agentId: a.id }) }); j = await r.json().catch(() => ({})); } catch { r = null; }
  sklBusy = false;
  if (!r?.ok) { sklErr[a.id] = !r ? 'Server cavab vermədi. Yenidən cəhd edin.' : j.error || `Alınmadı (xəta ${r.status}).`; paintSkills(a); if (selected === a) $('sklIn')?.focus({ preventScroll: true }); return; }
  studyTopic[a.id] = j.topic || topic;
  if (staffInfo && !(staffInfo.studying ||= []).includes(a.id)) staffInfo.studying.push(a.id);
  if (selected === a) { const i = $('sklIn'); if (i) i.value = ''; }
  paintSkills(a, true); announce(`${a.def.name} öyrənir: ${studyTopic[a.id]}`);
}
// `study` hadisəsi (main.js): mövzunu yadda saxla, siyahını serverdən təzələ, açıq paneli yenilə.
export function studyEvent(ev) {
  if (ev.phase === 'start') { studyTopic[ev.agentId] = ev.topic; if (staffInfo && !(staffInfo.studying ||= []).includes(ev.agentId)) staffInfo.studying.push(ev.agentId); }
  else { delete studyTopic[ev.agentId]; if (staffInfo?.studying) staffInfo.studying = staffInfo.studying.filter(id => id !== ev.agentId); }
  if (ev.phase === 'error' && selected?.id === ev.agentId) sklErr[ev.agentId] = ev.error || 'Öyrənmə alınmadı.';
  if (selected) paintSkills(selected);
  renderTeam();
}

/* ---------------- kompüter ---------------- */
const termHtml = lines => lines.slice(-80).map(l => `<span class="${esc(l.kind)}">${esc(l.text)}</span>`).join('\n');
const sizeStr = n => (n > 1024 ? (n / 1024).toFixed(1) + ' KB' : n + ' B');
const fileList = (files, cls = '') => files.length ? files.map(f => f.dir
  ? `<button type="button" class="dir" disabled>${icon('dir', 14)}${esc(f.f)}</button>`
  : `<button type="button" data-pcf="${esc(f.f)}">${icon('file', 14)}<span>${esc(f.f)}</span><span class="sz">${sizeStr(f.size)}</span></button>`).join('') : '<div class="empty">Qovluq boşdur.</div>';
const engineText = j => j.engine === 'codex' && j.runs !== 'codex' ? 'Codex (hələ söndürülüb, Claude işləyir)' : j.runs === 'codex' ? 'Codex' : 'Claude';

async function loadComputer(a) {
  const box = $('pcBox'); if (!box) return;
  if (!live.on) { box.innerHTML = '<div class="empty">Kompüter server işləyəndə açılır.</div>'; return; }
  try {
    const j = await fetch('/api/pc?id=' + a.id).then(r => r.json());
    if (selected !== a || curTab !== 'pc') return;
    JOURNAL[a.id] = j.log;
    box.innerHTML = `<div class="pc-st"><i class="sdot" style="background:${j.busy ? 'var(--acc)' : 'var(--ink-3)'}"></i>${j.busy ? 'İşləyir' : 'Boşdur'} · ${esc(engineText(j))}</div>
      <div class="term" id="pcTerm">${termHtml(j.log) || '<span class="note">Hələ heç nə işə salınmayıb.</span>'}</div>
      <div class="files"><h3 class="lab" style="margin-top:16px">Fayllar</h3>${fileList(j.files)}</div>
      <p style="margin-top:12px"><button class="btn sm" id="pcOpen">${icon('monitor', 16)}Böyük ekranda aç</button></p>`;
    const t = $('pcTerm'); t.scrollTop = t.scrollHeight;
    $('pcOpen').onclick = () => openComputer(a);
    box.querySelectorAll('[data-pcf]').forEach(b => (b.onclick = () => openComputer(a, b.dataset.pcf)));
  } catch { box.innerHTML = '<div class="empty">Kompüter açılmadı.</div>'; }
}
onJournal(id => {
  if (selected?.id === id && curTab === 'pc') { const t = $('pcTerm'); if (t) { t.innerHTML = termHtml(JOURNAL[id]); t.scrollTop = t.scrollHeight; } }
  if (pcOpenFor === id) { const t = $('pcDlgTerm'); if (t) { t.innerHTML = termHtml(JOURNAL[id]); t.scrollTop = t.scrollHeight; } }
});

let pcOpenFor = null;
export async function openComputer(a, file = null, missing = 'Fayl tapılmadı.') {
  if (!live.on) { toast('Kompüter server işləyəndə açılır'); return; }
  pcOpenFor = a.id;
  const dlg = $('pcDlg');
  dlg.querySelector('h3').textContent = `${a.def.name}: kompüter`;
  openDialog(dlg, document.activeElement);
  const j = await fetch('/api/pc?id=' + a.id).then(r => r.json()).catch(() => null);
  if (!j) return;
  JOURNAL[a.id] = j.log;
  $('pcTree').innerHTML = `<p class="hint" style="margin:4px 8px 8px">${esc(engineText(j))}</p>` + fileList(j.files);
  $('pcDlgTerm').innerHTML = termHtml(j.log) || '<span class="note">Hələ heç nə işə salınmayıb.</span>';
  $('pcDlgTerm').scrollTop = 1e6;
  const show = async f => {
    $('pcTree').querySelectorAll('[data-pcf]').forEach(b => b.classList.toggle('on', b.dataset.pcf === f));
    const r = await fetch(`/api/pc/file?id=${a.id}&f=${encodeURIComponent(f)}`).then(r => r.json()).catch(() => null);
    $('pcView').textContent = !r ? 'Fayl açılmadı.' : r.error ? (f === file ? missing : 'Fayl tapılmadı.') : r.binary ? `Mətn faylı deyil (${sizeStr(r.size)}).` : r.tooBig ? `Fayl böyükdür (${sizeStr(r.size)}).` : r.text;
  };
  $('pcTree').querySelectorAll('[data-pcf]').forEach(b => (b.onclick = () => show(b.dataset.pcf)));
  const first = file || j.files.filter(f => !f.dir).sort((x, y) => y.t - x.t)[0]?.f;
  if (first) show(first); else $('pcView').textContent = 'Fayl seçin.';
}
hooks.openComputer = openComputer;

/* ---------------- yenilənmə ---------------- */
let lastHist = '';
function refreshDetail(force) {
  if (!selected) return;
  const a = selected, st = STATUS[a.status];
  const nd = $('nowDot'); if (!nd) return;
  nd.style.background = st[1];
  const cur = `${a.speaking ? 'Sizinlə danışır' : st[0]}${a.flashT > 0 ? ': ' + a.flashText : a.bubbleText || a.task ? ': ' + (a.bubbleText || a.task) : ''}`;
  const nt = $('nowT'); if (nt.textContent !== cur) nt.textContent = cur;
  const p = a.progress(); $('nowP').style.width = (p == null ? 0 : p * 100) + '%';
  const hs = a.history.slice(0, 8).map(h => h.s ?? h).join('|');
  if (force || hs !== lastHist) {
    lastHist = hs;
    const dH = $('dH'); if (dH) dH.innerHTML = a.history.length
      ? a.history.slice(0, 8).map(h => h.file ? `<div>${esc(h.s)} · ${fileLink(h.file, h.title)}</div>` : `<div>${esc(h)}</div>`).join('')
      : '<div class="empty">Bu gün hələ bir iş bitməyib.</div>';
  }
}
export function refreshPanels() {
  for (const a of AGENTS) {
    const re = rowEls[a.id], st = STATUS[a.status]; if (!re) continue;
    re.dot.style.background = st[1];
    const tx = `${st[0]}${a.task && ['work', 'assigned', 'campaign'].includes(a.status) ? ' · ' + a.task : ''}`;
    if (re.tx.textContent !== tx) re.tx.textContent = tx;
  }
  $('clock').textContent = clockStr();
  refreshDetail();
}

/* ---------------- yaxınlaşanda danışmaq ---------------- */
let nearAgent = null;
export const getNear = () => nearAgent;
export function updateNear() {
  let best = null;
  const camD = camera.position.distanceTo(controls.target);
  if (!selected && camD < 22) {
    let bd = 4.2;
    for (const a of AGENTS) { if (!a.hired) continue; const d = Math.hypot(a.pos.x - controls.target.x, a.pos.z - controls.target.z); if (d < bd) { bd = d; best = a; } }
  }
  if (best === nearAgent) return;
  nearAgent?.el.classList.remove('near');
  nearAgent = best;
  const el = $('near');
  if (best) {
    best.el.classList.add('near');
    el.innerHTML = `<span>${esc(best.def.name)} yaxınlıqdadır</span><button class="btn primary sm" id="nearGo">Danış</button><kbd>Enter</kbd>`;
    $('nearGo').onclick = () => select(best, true);
    el.classList.add('show');
  } else el.classList.remove('show');
}

/* ---------------- kamera ---------------- */
export let camAnim = null;
export const setCamAnim = v => { camAnim = v; };
function tweenCam(toP, toT, dur = 1.1) { camAnim = { fp: camera.position.clone(), ft: controls.target.clone(), tp: toP, tt: toT, t: 0, dur }; }
function focusOn(a, dist = 17) {
  const tt = new THREE.Vector3(a.pos.x, 1.1, a.pos.z);
  const dir = camera.position.clone().sub(controls.target).normalize();
  if (dir.y < 0.42) { dir.y = 0.42; dir.normalize(); }
  tweenCam(tt.clone().add(dir.multiplyScalar(dist)), tt);
}
// kamera: birinci görünüş həmişə indiki mərhələni bütöv göstərir
const stageView = () => { const t = STAGE.targets[STAGE.cur], d = STAGE.dist[STAGE.cur]; return { p: [t[0] + d * 0.5, d * 0.62, t[2] + d * 0.62], t }; };
hooks.onStage = (n, prev) => {
  const v = stageView(); follow = false; tweenCam(new THREE.Vector3(...v.p), new THREE.Vector3(...v.t), 1.8);
  log(null, n > prev ? (n === 2 ? '<b>Ofis genişləndi:</b> yan otaqlar icarəyə götürüldü, arakəsmə divar söküldü.' : '<b>Ofis genişləndi:</b> artıq bütün mərtəbə bizimdir.')
    : '<b>Ofis kiçildi:</b> boş qalan hissə bağlandı.');
  toast(n > prev ? 'Ofis genişləndi' : 'Ofis kiçildi');
};
const VIEWS = [null, { p: [33, 40, 44], t: [0, 0, 0] }, { p: [0, 58, 10], t: [0, 0, 1] }, { p: [-30, 28, 32], t: [-1, 0, 0] }, { p: [0, 12, 30], t: [0, 1, 4] }];
let viewIdx = 0;
controls.addEventListener('start', () => { follow = false; camAnim = null; });
export const selRingFollow = () => { if (selected) selRing.position.set(selected.pos.x, 0.03, selected.pos.z); };

/* ---------------- dialoqlar ---------------- */
document.body.insertAdjacentHTML('beforeend', `
  <dialog class="dlg" id="campDlg" aria-labelledby="campH"><div class="hd"><h3 id="campH">Yeni iş</h3><button class="iconbtn" type="button" data-close aria-label="Bağla">${icon('x')}</button></div>
    <form class="bd" id="campForm">
      <div class="switch" role="radiogroup" aria-label="İşin növü"><label><input type="radio" name="cmode" value="team" checked> Komanda işi</label><label><input type="radio" name="cmode" value="camp"> Kampaniya</label></div>
      <div id="teamEntry"><label class="sr" for="campName">İşin mətni</label><input type="text" id="campName" placeholder="məs: Yay endirimi üçün Instagram postu və slogan" autocomplete="off" maxlength="300" autofocus>
        <p class="hint" id="campHint"></p><div class="route" id="campRoute"></div></div>
      <fieldset id="campBrief" class="camp-brief" hidden disabled>
        <label class="wide">Kampaniyanın adı <input name="name" required maxlength="120"></label>
        <label>Məqsəd <textarea name="objective" required maxlength="600" rows="2"></textarea></label>
        <label>Auditoriya <textarea name="audience" required maxlength="600" rows="2"></textarea></label>
        <label>Kanallar <input name="channels" required maxlength="240"></label>
        <label>Son tarix <input name="deadline" type="date" required></label>
        <label class="wide">Materiallar <textarea name="materials" maxlength="1600" rows="2" placeholder="İstinad linkləri və ya qısa qeydlər"></textarea></label>
      </fieldset>
      <section id="campReview" aria-labelledby="campReviewH" hidden></section>
      <p id="campError" class="cc-errtx small" role="status" hidden></p>
      <p class="acts"><button type="button" class="btn" data-close>Bağla</button><button class="btn primary" id="campSubmit" type="submit">Başlat</button></p></form></dialog>
  <dialog class="dlg" id="outDlg" aria-labelledby="outH"><div class="hd"><h3 id="outH">Nəticələr</h3><button class="iconbtn" type="button" data-close aria-label="Bağla">${icon('x')}</button></div><div class="tabs" role="tablist" aria-label="Nəticələr"><button type="button" role="tab" id="outTabDocs" aria-controls="outItems" data-otab="docs">Sənədlər</button><button type="button" role="tab" id="outTabImgs" aria-controls="outImgs" data-otab="imgs">Şəkillər</button></div>
    <div class="bd outs" id="outItems" role="tabpanel" aria-labelledby="outTabDocs" tabindex="-1"></div><div class="bd" id="outImgs" role="tabpanel" aria-labelledby="outTabImgs" tabindex="-1" hidden></div></dialog>
  <dialog class="dlg" id="ccDlg" aria-labelledby="ccH"><div class="hd"><h3 id="ccH">Komanda Mərkəzi</h3><span class="small muted" id="ccAt"></span><button class="iconbtn" type="button" id="ccRef" aria-label="Yenilə" title="Yenilə">${icon('refresh')}</button><button class="iconbtn" type="button" data-close aria-label="Bağla">${icon('x')}</button></div>
    <div class="tabs cc-tabs" role="tablist" aria-label="Mərkəzin bölmələri">
      <button type="button" role="tab" class="on" id="ccOverviewTab" aria-selected="true" aria-controls="ccOverview">İcmal</button>
      <button type="button" role="tab" id="ccKpiTab" aria-selected="false" aria-controls="ccKpiPanel" tabindex="-1">KPI hesabatı</button>
      <button type="button" role="tab" id="ccEventsTab" aria-selected="false" aria-controls="ccEvents" tabindex="-1">Hadisələr</button>
    </div>
    <div class="bd cc" id="ccOverview" role="tabpanel" aria-labelledby="ccOverviewTab" tabindex="0">
      <section aria-labelledby="ccNowH"><h3 class="lab" id="ccNowH">Hazırda</h3><div id="ccNow"><div class="empty">Yüklənir…</div></div></section>
      <section aria-labelledby="ccCostH"><h3 class="lab" id="ccCostH">Xərc</h3><div id="ccCost"><div class="empty">Yüklənir…</div></div></section>
      <section class="wide" aria-labelledby="ccErrH"><h3 class="lab" id="ccErrH">Problemlər</h3><div id="ccErr"><div class="empty">Yüklənir…</div></div></section>
    </div>
    <div class="bd cc" id="ccKpiPanel" role="tabpanel" aria-labelledby="ccKpiTab" tabindex="0" hidden>${kpiPanel}</div>
    <div class="bd cc" id="ccEvents" role="tabpanel" aria-labelledby="ccEventsTab" tabindex="0" hidden>
      <section class="wide" aria-label="Zaman xətti">
        <div class="cc-chips" role="group" aria-label="Hadisə növü">${CC_TYPES.map(([k, t]) => `<button type="button" data-cct="${k}" aria-pressed="${k === ''}">${t}</button>`).join('')}</div>
        <div id="ccLog"><div class="empty">Yüklənir…</div></div></section>
    </div></dialog>
  <dialog class="dlg" id="pcDlg" aria-labelledby="pcH"><div class="hd"><h3 id="pcH">Kompüter</h3><button class="iconbtn" type="button" data-close aria-label="Bağla">${icon('x')}</button></div>
    <div class="bd"><div class="ftree files" id="pcTree"></div><div class="view" id="pcView" tabindex="0" role="region" aria-label="Fayl"></div><div class="term" id="pcDlgTerm" tabindex="0" role="log" aria-label="Terminal"></div></div></dialog>`);
document.querySelectorAll('dialog.dlg').forEach(initDialog);
wireKpiPanel();
$('pcDlg').addEventListener('dlgclose', () => { pcOpenFor = null; });
const closeDlg = closeAllDialogs;

// Komanda işi: CMO bölür, hissələr eyni vaxtda gedir. Kampaniya: hamı ardıcıl təhvil verir.
const cmode = () => document.querySelector('input[name=cmode]:checked')?.value || 'team';
const briefLabels = { name: 'Kampaniyanın adı', objective: 'Məqsəd', audience: 'Auditoriya', channels: 'Kanallar', deadline: 'Son tarix', materials: 'Materiallar' };
let campaignDraft = null, reviewDraft = false, campBusy = false;
function showCampaignError(message = '') {
  $('campError').textContent = message;
  $('campError').hidden = !message;
}

function campHint() {
  const team = cmode() === 'team', reviewing = !team && live.on && reviewDraft && campaignDraft;
  $('teamEntry').hidden = !team && live.on;
  $('campBrief').hidden = team || !live.on || !!reviewing;
  $('campBrief').disabled = $('campBrief').hidden;
  $('campReview').hidden = !reviewing;
  if ($('campAcceptMissing')) $('campAcceptMissing').disabled = !reviewing;
  $('campSubmit').textContent = reviewing ? 'Təsdiqlə və başlat' : team || !live.on ? 'Başlat' : 'Brifi yoxla';
  $('campSubmit').disabled = campBusy || !!(reviewing && campaignDraft.missing.length === PIPE.length);
  $('campHint').textContent = team
    ? `${byId('cmo')?.def.name || 'Direktor'} işi hissələrə bölür, ən uyğun 2–4 nəfər eyni vaxtda işləyir, sonra o birləşdirir.`
    : 'Kampaniya yalnız simulyasiya kimi işləyəcək.';
  $('campRoute').innerHTML = '';
  if (team) routePreview();
}

function showCampaignDraft(draft, focus = true) {
  campaignDraft = draft;
  reviewDraft = !!draft;
  if (draft) {
    for (const key of Object.keys(briefLabels)) $('campForm').elements[key].value = draft.brief[key] || '';
    $('campReview').innerHTML = `<h3 id="campReviewH">Brif təsdiqi</h3>
      <dl>${Object.entries(briefLabels).filter(([key]) => draft.brief[key])
        .map(([key, label]) => `<div><dt>${label}</dt><dd>${esc(draft.brief[key])}</dd></div>`).join('')}</dl>
      ${draft.missing.length ? `<p class="small cc-errtx">Bu mərhələlər üçün işçi çatışmır:</p>
        <ul>${draft.missing.map(p => `<li>${esc(p.deliverable)} · ${esc(p.role)}</li>`).join('')}</ul>
        ${draft.missing.length === PIPE.length ? '<p class="small">İcraya başlamaq üçün uyğun işçi götürün.</p>'
          : '<label class="camp-ack"><input type="checkbox" id="campAcceptMissing" required> Bu mərhələlərsiz davam et</label>'}`
        : '<p class="small">Bütün mərhələlər üçün işçi var.</p>'}
      <div class="camp-actions"><button type="button" class="btn sm" id="campEdit">Brifi düzəlt</button>
        <button type="button" class="btn sm" id="campDiscard">Qaralamanı ləğv et</button></div>`;
    $('campEdit').onclick = () => { showCampaignError(); reviewDraft = false; campHint(); $('campForm').elements.name.focus(); };
    $('campDiscard').onclick = async () => {
      if (campBusy) return;
      campBusy = true; campHint(); showCampaignError();
      try {
        await live.discardCampaign(draft);
        $('campForm').reset();
        document.querySelector('input[name=cmode][value=camp]').checked = true;
        showCampaignDraft(null);
      } catch (e) { showCampaignError(e.message); }
      finally { campBusy = false; campHint(); }
    };
  } else $('campReview').replaceChildren();
  campHint();
  if (draft && focus) {
    $('campReviewH').tabIndex = -1;
    $('campReviewH').focus();
  }
}
let routeT = null;
function routePreview() {
  clearTimeout(routeT);
  routeT = setTimeout(async () => {
    const text = $('campName').value.trim();
    if (!live.on || cmode() !== 'team' || text.length < 4) { $('campRoute').innerHTML = ''; return; }
    const list = await live.route(text).catch(() => []);
    $('campRoute').innerHTML = list.length ? `<span>Bu iş üçün ən uyğun:</span> ${list.slice(0, 4).map(x => `<span class="chip" title="${esc(x.role)}${x.ok + x.redo ? ` · qəbul ${x.ok}, geri ${x.redo}` : ''}">${esc(x.name)} <b>${Math.round(x.score * 100)}</b></span>`).join('')}` : '';
  }, 350);
}
document.querySelectorAll('input[name=cmode]').forEach(r => (r.onchange = () => { showCampaignError(); campHint(); }));
$('campName').oninput = () => cmode() === 'team' && routePreview();
$('btnCamp').onclick = async e => {
  if (campBusy) return;
  showCampaignError(); campBusy = live.on; campHint(); openDialog($('campDlg'), e.currentTarget);
  if (!live.on) return;
  try {
    const draft = (await live.campaigns()).find(c => c.status === 'draft');
    if (!$('campDlg').open) return;
    if (draft) document.querySelector('input[name=cmode][value=camp]').checked = true;
    showCampaignDraft(draft);
  } catch (err) { showCampaignError(err.message); }
  finally { campBusy = false; campHint(); }
};
$('campForm').onsubmit = async e => {
  e.preventDefault();
  if (campBusy) return;
  const mode = cmode(), i = $('campName'), name = i.value.trim();
  const review = reviewDraft && campaignDraft;
  showCampaignError(); campBusy = true; campHint();
  try {
    if (mode === 'team') {
      if (!live.on) throw new Error('Komanda işi server qoşulu olanda işləyir');
      if (!name) { i.focus(); return; }
      await live.team(name);
    } else if (!live.on) {
      startCampaign(name || 'Kampaniya');
    } else if (!review) {
      const brief = Object.fromEntries(Object.keys(briefLabels).map(key => [key, $('campForm').elements[key].value]));
      showCampaignDraft(await live.saveCampaign(brief, campaignDraft));
      return;
    } else {
      const accepted = $('campAcceptMissing')?.checked ? review.missing.map(p => p.agentId) : [];
      await live.approveCampaign(review, accepted);
      $('campForm').reset();
      showCampaignDraft(null, false);
    }
    i.value = ''; closeDlg(); select(null);
    if (mode === 'camp') setLeft(false);
    setRight(mode === 'team');
  } catch (err) {
    if (mode === 'camp' && err.status === 409) {
      const draft = (await live.campaigns().catch(() => [])).find(c => c.status === 'draft');
      if (draft) showCampaignDraft(draft, false);
    }
    showCampaignError(err.message);
  } finally { campBusy = false; campHint(); }
};
$('btnMeet').onclick = () => callMeeting();
// Hazır işlər: iki bölmə (sənədlər və şəkillər). Bölmə seçimi pəncərə bağlananda da yadda qalır.
let outTab = 'docs';
function setOutTab(t) {
  outTab = t;
  $('outDlg').querySelectorAll('[data-otab]').forEach(b => { const on = b.dataset.otab === t; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; });
  $('outItems').hidden = t !== 'docs'; $('outImgs').hidden = t !== 'imgs';
  if (t === 'imgs') showGallery($('outImgs'));
}
const campaignResultTitle = o => o.name ? `${o.status === 'partial' ? 'Yarımçıq kampaniya' : 'Kampaniya'} · ${o.name}` : '';
$('outDlg').querySelectorAll('[data-otab]').forEach(b => (b.onclick = () => setOutTab(b.dataset.otab)));
$('outTabDocs').parentElement.onkeydown = e => {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
  const n = outTab === 'docs' ? 'imgs' : 'docs'; e.preventDefault(); setOutTab(n); $(n === 'docs' ? 'outTabDocs' : 'outTabImgs').focus();
};
$('btnOut').onclick = async e => {
  openDialog($('outDlg'), e.currentTarget);
  setOutTab(outTab);
  const box = $('outItems');
  if (!live.on) { box.innerHTML = '<div class="empty">Server qoşulu deyil.</div>'; return; }
  box.innerHTML = '<div class="empty">Yüklənir…</div>';
  try {
    const list = await fetch('/api/outputs').then(r => r.json());
    box.innerHTML = list.length ? list.map(o => `<button type="button" data-file="${esc(o.f)}" data-title="${esc(campaignResultTitle(o) || o.f.split('/').pop())}"><span>${esc(campaignResultTitle(o) || o.f.replace(/^(tapsiriqlar|kampaniyalar)\//, ''))}</span><span>${new Date(o.t).toLocaleString('az-AZ', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span></button>`).join('')
      : '<div class="empty">Hələ nəticə yoxdur. Kiməsə tapşırıq verin və ya kampaniya başladın.</div>';
  } catch { box.innerHTML = '<div class="empty">Siyahı açılmadı.</div>'; }
};
/* ---------------- Komanda Mərkəzi: indi nə gedir, nə qədər xərcləndi, nə pozuldu, nə baş verdi ----------------
   Məlumat yalnız oxunur: /api/center və /api/log. Açıq olanda canlı hadisələrdən (500 ms gecikmə ilə) və hər 10 san-dən təzələnir. */
const SRC = { task: 'Tapşırıqlar', chat: 'Söhbət', social: 'Ulduzgram', plan: 'Komanda planı', docs: 'Ortaq qovluq' };
const TST = { planning: 'bölünür', running: 'işlənir', merging: 'birləşdirilir' };
const PST = { running: 'işləyir', done: 'hazırdır', error: 'alınmadı' };
const WHO = { team: 'Komanda', campaign: 'Kampaniya', feedback: 'Siz', chat: 'Siz', talk: 'Ofis', drive: 'Drive' };
const nameOf = id => byId(id)?.def.name || (id ? String(id) : '');
let ccType = '', ccSeq = 0, ccSoonT = null, ccPoll = null, ccTick = null, ccPrev = null;
const ccOpen = () => $('ccDlg').open;
const centerTabs = [...$('ccDlg').querySelectorAll('[role=tab]')];
function selectCenterTab(tab) {
  for (const button of centerTabs) {
    const active = button === tab;
    button.classList.toggle('on', active);
    button.setAttribute('aria-selected', active);
    button.tabIndex = active ? 0 : -1;
    $(button.getAttribute('aria-controls')).hidden = !active;
  }
}
for (const tab of centerTabs) tab.addEventListener('click', () => selectCenterTab(tab));
$('ccDlg').querySelector('[role=tablist]').addEventListener('keydown', e => {
  const i = centerTabs.indexOf(e.target);
  if (i < 0) return;
  const n = centerTabs.length;
  const next = { ArrowLeft: (i + n - 1) % n, ArrowRight: (i + 1) % n, Home: 0, End: n - 1 }[e.key];
  if (next == null) return;
  e.preventDefault();
  selectCenterTab(centerTabs[next]);
  centerTabs[next].focus();
});
const dayMs = d => { const [y, m, dd] = String(d).split('-').map(Number); return new Date(y, m - 1, dd).getTime(); };

function evPhrase(e) {
  const M = {
    job: { start: 'tapşırığa başladı', done: 'tapşırığı bitirdi', error: 'tapşırığı bacarmadı' },
    team: { start: 'işi qəbul etdi', plan: 'işi hissələrə böldü', merging: e.again ? 'yekunu yenidən birləşdirir' : 'hissələri birləşdirir', done: e.again ? 'yekunu yenilədi' : 'işi hazırdır', error: 'işi alınmadı' },
    campaign: { start: 'başladı', 'step-start': 'addıma başladı', 'step-done': e.skipped ? 'mərhələ buraxıldı' : 'addımı bitirdi', 'step-retry': 'addımı yenidən sınayır', done: 'bitdi', partial: 'yarımçıq bitdi', error: 'dayandı' },
    staff: { hire: 'işə götürüldü', fire: 'işdən çıxarıldı', market: 'başqa şirkətə keçdi' },
  };
  if (e.type === 'feedback') return e.verdict === 'ok' ? 'işi bəyəndiniz' : 'işi geri qaytardınız';
  if (e.type === 'chat') return 'sizdən mesaj aldı';
  if (e.type === 'idea') return 'Rəhbərə təklif yazdı';
  if (e.type === 'talk') return 'söhbəti';
  if (e.type === 'drive') return e.kind === 'sheet' ? 'cədvəl yaradıldı' : 'sənəd yaradıldı';
  return M[e.type]?.[e.phase] || [e.type, e.phase].filter(Boolean).join(' ');
}
// Təklif cavabları cümlənin əvvəlində "Rəhbər" ilə başlayır: "Rəhbər Leylanın təklifini qəbul etdi".
const evWho = e => e.type === 'idea' && (e.phase === 'accepted' || e.phase === 'dismissed')
  ? `Rəhbər <b>${esc(nameCase(nameOf(e.agentId), 'gen'))}</b> təklifini ${e.phase === 'accepted' ? 'qəbul etdi' : 'saxladı'}`
  : `<b>${esc(nameOf(e.agentId) || WHO[e.type] || 'Ofis')}</b> ${esc(evPhrase(e))}`;
const evRow = e => `<li class="cc-ev${e.error ? ' bad' : ''}"><time datetime="${new Date(e.t).toISOString()}">${hm(e.t)}</time>
  <span class="cc-b">${evWho(e)}${e.text ? ` <span class="muted">“${esc(e.text)}”</span>` : ''}${e.error ? ` <span class="cc-errtx">${esc(e.error)}</span>` : ''}</span>
  ${e.file ? fileLink(e.file, e.text || 'Nəticə', 'bax') : ''}</li>`;

function ccNow(c) {
  const q = c.queue || {}, qs = (x, name) => `<div class="cc-stat"><span class="small muted">${name}</span><b>${x.running} işləyir</b><span class="small muted">${x.waiting} gözləyir${x.max ? ` · eyni anda ən çox ${x.max}` : ''}</span></div>`;
  const run = c.running || [], tm = c.teams || [], ni = +c.ideas || 0;
  $('ccNow').innerHTML = `${ni ? `<p class="cc-ideas"><span><b>${ni}</b> cavabsız təklif</span><button class="btn sm" type="button" data-ideas>Təkliflərə bax</button></p>` : ''}<div class="cc-stats">${qs(q.work || { running: 0, waiting: 0 }, 'İş növbəsi')}${qs(q.social || { running: 0, waiting: 0 }, 'Sosial növbə')}
      <div class="cc-stat"><span class="small muted">Heyət</span><b>${c.staff.busy} məşğul</b><span class="small muted">${c.staff.hired} nəfərdən</span></div></div>
    ${run.length ? `<ul class="cc-list">${run.map(j => `<li><span class="cc-b"><b>${esc(nameOf(j.agentId))}</b> <span class="muted">${esc(j.text)}</span></span>${j.since ? `<span class="mono small" data-since="${j.since}">${dur(Date.now() - j.since)}</span>` : ''}</li>`).join('')}</ul>` : '<p class="empty cc-gap">Hazırda işləyən tapşırıq yoxdur.</p>'}
    ${tm.map(t => `<div class="cc-team"><div class="cc-th"><b>${esc(t.text)}</b><span class="chip">${TST[t.status] || esc(t.status)}</span></div>
      <div class="cc-parts"><span class="small muted">${esc(nameOf(t.lead))}:</span>${(t.parts || []).map(p => `<span class="chip st-${esc(p.status)}">${esc(nameOf(p.agentId))} · ${PST[p.status] || esc(p.status)}</span>`).join('') || '<span class="small muted">plan hazırlanır</span>'}</div></div>`).join('')}`;
}

function ccBar(label, used, lim, env, hitMsg) {
  const on = lim > 0, pct = on ? Math.min(100, used / lim * 100) : 0, hit = on && used >= lim, warn = on && !hit && pct >= 80;
  return `<div class="cc-meter${hit ? ' hit' : warn ? ' warn' : ''}"><div class="cc-mh"><b>${label}</b><span class="mono">${usd(used)}${on ? ` / ${usd(lim)}` : ''}</span></div>
    ${on ? `<div class="cc-bar" role="progressbar" aria-label="${label}" aria-valuemin="0" aria-valuemax="${lim}" aria-valuenow="${Math.min(used, lim)}" aria-valuetext="${usd(used)} / ${usd(lim)}"><i style="width:${pct}%"></i></div>` : ''}
    <p class="small ${hit ? 'cc-hit' : 'muted'}">${hit ? hitMsg : on ? `Gündəlik limitin ${Math.round(pct)}%-i işlənib.` : `Limit söndürülüb (${env}).`}</p></div>`;
}
function ccCost(c) {
  const { used, limits, today, recent } = c.cost, demo = live.mode !== 'live';
  const spent = today.total || today.calls || recent.some(d => d.total || d.calls);
  if (demo && !spent) { $('ccCost').innerHTML = `<p class="cc-demo">Demo rejimində xərc qeyd olunmur: model çağırılmır. Canlı rejimdə burada bu günkü xərc, limitlər və son 7 gün görünəcək.</p>`; return; }
  const ag = Object.entries(today.byAgent || {}), so = Object.entries(today.bySource || {});
  const tbl = (head, rows) => rows.length ? `<table class="cc-tbl"><thead><tr><th scope="col">${head}</th><th scope="col">Xərc</th></tr></thead><tbody>${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="mono">${usd(v)}</td></tr>`).join('')}</tbody></table>` : '';
  const max = Math.max(...recent.map(d => d.total), 0), today0 = dayKey(Date.now());
  $('ccCost').innerHTML = `${ccBar('İş xərci, bu gün', used.work, limits.work, 'COST_DAILY_USD', 'Limit dolub: yeni işlər qəbul olunmur.')}
    ${ccBar('Ulduzgram kvotası, bu gün', used.social, limits.social, 'SOCIAL_BUDGET_USD', 'Limit dolub: Ulduzgram yeni sorğu göndərmir, şablon mətnə keçir.')}
    <p class="small cc-gap">Bu gün cəmi <b>${usd(today.total)}</b>, ${today.calls} çağırış.${today.unknown > 0 ? ` ${today.unknown} çağırış üçün qiymət məlumatı gəlməyib: onlar məbləğə və limitə daxil deyil.` : ''}</p>
    <div class="cc-two">${tbl('İşçi', ag.slice(0, 6).map(([k, v]) => [nameOf(k), v]))}${tbl('Mənbə', so.map(([k, v]) => [SRC[k] || k, v]))}</div>
    ${recent.length ? `<h4 class="cc-sub">Son 7 gün, yalnız qeydi olan günlər</h4><ul class="cc-days">${recent.slice().reverse().map(d => `<li><span>${d.day === today0 ? 'Bu gün' : dayLabel(dayMs(d.day)).slice(0, 5)}</span><span class="cc-spark" aria-hidden="true"><i style="width:${max ? Math.max(d.total ? 2 : 0, d.total / max * 100) : 0}%"></i></span><span class="mono">${usd(d.total)}</span><span class="small muted">${d.calls} çağ.</span></li>`).join('')}</ul>` : ''}`;
}
function ccErr(c) {
  const list = c.errors || [], now = Date.now();
  $('ccErr').innerHTML = list.length ? `<ul class="cc-list">${list.map(e => `<li class="bad"><span class="cc-b"><b>${esc(nameOf(e.agentId) || WHO[e.type] || 'Ofis')}</b> ${esc(evPhrase(e))}${e.text ? ` <span class="muted">“${esc(e.text)}”</span>` : ''}<br><span class="cc-errtx">${esc(e.error)}</span></span><span class="mono small muted">${dayKey(e.t) === dayKey(now) ? '' : dayLabel(e.t, now).slice(0, 5) + ' '}${hm(e.t)}</span></li>`).join('')}</ul>`
    : '<p class="empty">Qeydə alınmış xəta yoxdur.</p>';
}
function ccTimeline(list) {
  if (!list.length) { $('ccLog').innerHTML = `<p class="empty cc-gap">${ccType ? 'Bu növdə hadisə yoxdur.' : 'Hələ hadisə yoxdur. Tapşırıq verin, burada görünəcək.'}</p>`; return; }
  let html = '', day = '', now = Date.now();
  for (const e of list.slice().reverse()) {
    const k = dayKey(e.t); if (k !== day) { day = k; html += `<li class="cc-day">${dayLabel(e.t, now)}</li>`; }
    html += evRow(e);
  }
  $('ccLog').innerHTML = `<ol class="cc-tl">${html}</ol>`;
}
async function ccLoad() {
  const seq = ++ccSeq;
  if (!live.on) { for (const id of ['ccNow', 'ccCost', 'ccErr', 'ccLog']) $(id).innerHTML = '<div class="empty">Server qoşulu deyil. Mərkəz server işləyəndə dolur.</div>'; return; }
  const get = u => fetch(u, { cache: 'no-store' }).then(r => (r.ok ? r.json() : Promise.reject(new Error(r.status))));
  const [c, l] = await Promise.all([get('/api/center').catch(() => null), get(`/api/log?limit=40${ccType ? '&type=' + ccType : ''}`).catch(() => null)]);
  if (seq !== ccSeq || !ccOpen()) return;
  if (c) { ccNow(c); ccCost(c); ccErr(c); $('ccAt').textContent = 'Yeniləndi ' + hm(c.at); }
  else if (!ccPrev) for (const id of ['ccNow', 'ccCost', 'ccErr']) $(id).innerHTML = '<div class="empty">Yüklənmədi. Yenilə düyməsini basın.</div>';
  if (l) ccTimeline(l); else if (!ccPrev) $('ccLog').innerHTML = '<div class="empty">Yüklənmədi.</div>';
  ccPrev = ccPrev || !!(c || l);
}
const ccSoon = () => { if (!ccOpen()) return; clearTimeout(ccSoonT); ccSoonT = setTimeout(ccLoad, 500); };
function openCenter(opener = document.activeElement) {
  ccPrev = null; ccType = '';
  $('ccDlg').querySelectorAll('[data-cct]').forEach(b => b.setAttribute('aria-pressed', b.dataset.cct === ''));
  for (const id of ['ccNow', 'ccCost', 'ccErr', 'ccLog']) $(id).innerHTML = '<div class="empty">Yüklənir…</div>';
  openDialog($('ccDlg'), opener);
  ccLoad(); refreshKpi(); clearInterval(ccPoll); clearInterval(ccTick);
  ccPoll = setInterval(ccLoad, 10000);
  ccTick = setInterval(() => $('ccNow').querySelectorAll('[data-since]').forEach(el => { el.textContent = dur(Date.now() - +el.dataset.since); }), 1000);
}
$('ccDlg').addEventListener('dlgclose', () => { clearInterval(ccPoll); clearInterval(ccTick); clearTimeout(ccSoonT); ccSeq++; });
$('ccRef').onclick = () => { ccLoad(); refreshKpi(); };
$('ccNow').addEventListener('click', e => { if (e.target.closest('[data-ideas]')) showIdeas(); });
$('ccDlg').querySelectorAll('[data-cct]').forEach(b => (b.onclick = () => {
  ccType = b.dataset.cct;
  $('ccDlg').querySelectorAll('[data-cct]').forEach(x => x.setAttribute('aria-pressed', x === b));
  ccLoad();
}));
$('btnCenter').onclick = e => openCenter(e.currentTarget);
for (const t of ['job', 'team', 'campaign', 'feedback', 'staff', 'chat', 'idea']) live.sub(t, ev => { if (ev.phase !== 'delta') ccSoon(); });
$('btnBook').onclick = () => { $('appMenu').open = false; openBook('xos', $('moreToggle')); };
$('btnSocial').onclick = () => {
  $('appMenu').open = false;
  $('moreToggle').focus();
  window.open('/sosial.html', '_blank', 'noopener');
};
document.addEventListener('pointerdown', e => { if (e.target instanceof Element && !e.target.closest('#appMenu')) $('appMenu').open = false; });
$('btnNames').onclick = e => { const off = document.body.classList.toggle('hide-names'); e.currentTarget.classList.toggle('on', !off); e.currentTarget.setAttribute('aria-pressed', !off); };
$('btnCam').onclick = () => { viewIdx = (viewIdx + 1) % VIEWS.length; const v = VIEWS[viewIdx] || stageView(); follow = false; tweenCam(new THREE.Vector3(...v.p), new THREE.Vector3(...v.t)); };
// Klaviatura: J/K və [ ] işçini dəyişir (3D səhnənin köməkçisi window.selectNextPerson varsa), Esc bağlayır, ? kitabı açır.
const selectStep = d => { if (typeof window.selectNextPerson !== 'function') return false; window.selectNextPerson(d); return true; };
addEventListener('keydown', e => {
  const el = document.activeElement, typing = !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);
  if (e.key === 'Escape') {
    if (document.querySelector('dialog[open]')) return; // yerli dialoq özü bağlanır
    if ($('appMenu').open) { $('appMenu').open = false; $('moreToggle').focus(); return; }
    if (typing) { el.blur(); return; }
    if (selected) { select(null); setRight(false); } else { setLeft(false); setRight(false); }
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey || typing || document.querySelector('dialog[open]')) return;
  const onPage = el === document.body || el?.matches('#stage, #stage canvas');
  if (e.key === 'Enter' && onPage && nearAgent && !selected) { e.preventDefault(); select(nearAgent, true); }
  else if (e.key === 'j' || e.key === 'J' || e.key === ']') { if (selectStep(1)) e.preventDefault(); }
  else if (e.key === 'k' || e.key === 'K' || e.key === '[') { if (selectStep(-1)) e.preventDefault(); }
  else if (e.key === '?') { e.preventDefault(); openBook('rehber', el); }
});

hooks.log = log; hooks.toast = toast;
renderOffice();

// Hər kadr: kamera keçidi və ya seçilmiş personajı izləmə.
export function stepCamera(rdt) {
  if (camAnim) {
    camAnim.t += rdt / camAnim.dur; const e = 1 - Math.pow(1 - Math.min(1, camAnim.t), 3);
    camera.position.lerpVectors(camAnim.fp, camAnim.tp, e); controls.target.lerpVectors(camAnim.ft, camAnim.tt, e);
    if (camAnim.t >= 1) camAnim = null;
  } else if (follow && selected) {
    const want = new THREE.Vector3(selected.pos.x, 1, selected.pos.z), d = want.sub(controls.target).multiplyScalar(Math.min(1, rdt * 3));
    controls.target.add(d); camera.position.add(d);
  }
  selRingFollow();
}

// Ofisdə boş yerə klik: seçimi götür və personaj panelini bağla.
export function deselect() { if (selected) { select(null); setRight(false); } }

renderTeam();

async function loadShared() {
  const el = $('sharedList'); if (!el) return;
  if (!live.on) { el.innerHTML = '<div class="empty">Server işləyəndə görünür.</div>'; return; }
  const list = (await fetch('/api/shared').then(r => r.json()).catch(() => [])).filter(m => m.stage !== 'unudulub');
  el.innerHTML = list.length ? list.slice(0, 12).map(m => `<div class="${m.stage === 'dumanlı' ? 'muted' : ''}">${m.kind === 'qayda' ? '<b>Qayda</b> · ' : ''}${esc(m.shown)}</div>`).join('')
    : '<div class="empty">Hələ ortaq heç nə yoxdur. İşə qiymət verib irad yazanda burada görünəcək.</div>';
}

// Komanda işləri: plan, hissələr, birləşdirmə. Server hadisələrindən yenilənir (teamsView faylın əvvəlində).
async function renderTeams() {
  const el = $('teamSec'); if (!el) return;
  if (live.on && !teamsView.size) for (const t of await fetch('/api/teams').then(r => r.json()).catch(() => [])) teamsView.set(t.id, t);
  const list = [...teamsView.values()].sort((a, b) => b.at - a.at).slice(0, 4);
  if (!list.length) { el.innerHTML = ''; return; }
  const ST = { planning: 'bölünür', running: 'işlənir', merging: 'birləşdirilir', done: 'hazırdır', error: 'alınmadı' };
  el.innerHTML = `<h3 class="lab">Komanda işləri</h3>` + list.map(t => `<div class="team-card">
      <div class="tc-h"><b>${esc(t.text)}</b><span class="stg">${ST[t.status] || t.status}</span></div>
      ${(t.parts || []).map(p => `<div class="tc-p"><span>${esc(byId(p.agentId)?.def.name || p.agentId)}</span><span class="muted">${esc(p.task)}</span>${p.file ? `<a href="#" data-file="${esc(p.file)}" data-title="${esc(p.task)}">aç</a>` : ''}</div>`).join('')}
      ${t.file ? `<p style="margin:8px 0 0"><button class="btn sm primary" type="button" data-file="${esc(t.file)}" data-title="${esc(t.text)}">Yekun nəticə</button></p>` : t.error ? `<p class="small muted">${esc(t.error)}</p>` : ''}
    </div>`).join('');
}
/* ---------------- İstefa ərizələri: yorğunluğu yığılan işçinin yazdığı ərizə ----------------
   Siyahı heyətin vəziyyəti ilə gəlir (staffInfo.resign: [{ id, at, text }]) və renderTeam ilə yenilənir.
   Saxla: işçi qalır. Qəbul et: təsdiqdən sonra gedir (sonra yenidən işə götürmək olar).
   Ofis panelində bölmə, işçinin öz panelində yuxarıda qısa bildiriş: ikisi də eyni düymələri işlədir. */
const resActs = (id, name, busy) => `<div class="idea-a"><button type="button" class="btn primary" data-r="keep" data-rid="${esc(id)}" aria-label="Saxla: ${esc(name)}"${busy ? ' disabled' : ''}>Saxla</button><button type="button" class="btn" data-r="accept" data-rid="${esc(id)}" aria-label="Qəbul et: ${esc(nameCase(name, 'gen'))} ərizəsi"${busy ? ' disabled' : ''}>Qəbul et</button></div>`;
function renderResign() {
  const list = (staffInfo?.resign || []).filter(r => byId(r.id));
  const sig = JSON.stringify([selected?.id || '', list.map(r => [r.id, r.text, ago(r.at), resBusy.has(r.id)])]);
  if (sig === resSig) return; // 45 saniyəlik yeniləmə dəyişməyən siyahını yenidən çəkməsin
  resSig = sig;
  // yenidən çəkiləndə klaviatura fokusu itməsin
  const ae = document.activeElement, keep = ae?.dataset?.r && right.contains(ae) ? { id: ae.dataset.rid, r: ae.dataset.r } : null;
  const sec = $('resSec');
  if (sec) {
    sec.hidden = !list.length;
    sec.innerHTML = !list.length ? '' : `<h3 class="lab" id="resH" tabindex="-1">İstefa ərizələri <span class="idea-n">${list.length}</span></h3><ul class="ideas">${list.map(r => {
      const a = byId(r.id), name = a.def.name;
      return `<li class="idea"><div class="idea-h"><button type="button" class="idea-who" data-rwho="${esc(r.id)}" title="Seç: ${esc(name)}">${esc(name)}</button><span class="chip">${esc(a.def.role)}</span><time class="small muted" datetime="${new Date(r.at).toISOString()}">${ago(r.at)}</time></div>
        <p class="idea-t">${esc(r.text)}</p>${resActs(r.id, name, resBusy.has(r.id))}</li>`;
    }).join('')}</ul>`;
  }
  const note = $('pResign');
  if (note) {
    const r = selected && list.find(x => x.id === selected.id);
    note.hidden = !r;
    note.innerHTML = !r ? '' : `<p class="small"><b>İstefa ərizəsi yazıb</b> <time class="muted" datetime="${new Date(r.at).toISOString()}">${ago(r.at)}</time></p><p class="small res-t">${esc(r.text)}</p>${resActs(r.id, selected.def.name, resBusy.has(r.id))}`;
  }
  if (keep) (right.querySelector(`[data-rid="${CSS.escape(keep.id)}"][data-r="${keep.r}"]`) || $('resH') || $('ideaH') || $('pX'))?.focus({ preventScroll: true });
}
async function resolveResign(id, action) {
  const a = byId(id); if (!a || resBusy.has(id)) return;
  if (!live.on) { toast('Bunun üçün server lazımdır'); return; }
  const name = a.def.name;
  if (action === 'accept' && !await confirmDialog({ title: `${name} işdən çıxacaq`, text: 'Ərizəni qəbul edirsiniz? İstəsəniz sonra onu yenidən işə götürə bilərsiniz.', ok: 'Qəbul et', danger: true })) return;
  resBusy.add(id); renderResign();
  let msg;
  try {
    const sv = await live.resign(id, action);
    resBusy.delete(id); setMoods(sv.mood); await renderTeam(sv);
    msg = action === 'accept' ? `${name} öz istəyi ilə işdən çıxdı` : `${name} qaldı`;
  } catch (e) {
    resBusy.delete(id); msg = e.message || 'Alınmadı';
    await renderTeam(); // başqa pəncərədən cavab verilibsə (404) siyahı təzələnir
  }
  resSig = ''; renderResign(); toast(msg); announce(msg);
}
$('right').addEventListener('click', e => {
  const who = e.target.closest('[data-rwho]'); if (who) { const a = byId(who.dataset.rwho); if (a) { select(a, true); if (mobile()) setLeft(false); } return; }
  const b = e.target.closest('[data-r]'); if (b) resolveResign(b.dataset.rid, b.dataset.r);
});

/* ---------------- Təkliflər: işçilərin özbaşına yazdığı qısa təkliflər ----------------
   Siyahı serverdən gəlir (GET /api/ideas?status=new). Qəbul et iş verir (adi 'job' axını), Saxla indilik kənara qoyur. */
function paintIdeaBadges() {
  const n = ideaList.length;
  for (const [id, base] of [['btnCenter', 'Komanda Mərkəzi'], ['dLog', 'Jurnal və iş izi']]) {
    const b = $(id); if (!b) continue;
    let nb = b.querySelector('.nbadge');
    if (!n) { nb?.remove(); b.removeAttribute('aria-label'); if (id === 'btnCenter') b.setAttribute('aria-label', base); continue; }
    if (!nb) { nb = document.createElement('span'); nb.className = 'nbadge'; nb.setAttribute('aria-hidden', 'true'); b.appendChild(nb); }
    nb.textContent = n > 9 ? '9+' : n;
    b.setAttribute('aria-label', `${base}, ${n} cavabsız təklif`);
  }
}
function renderIdeas() {
  const el = $('ideaSec'); if (!el) return;
  // SSE yeniləməsi siyahını yenidən çəkəndə klaviatura fokusu itməsin
  const ae = document.activeElement, keep = ae && el.contains(ae) ? { id: ae.closest('.idea')?.dataset.id, v: ae.dataset.v, who: ae.dataset.who, h: ae.id === 'ideaH' } : null;
  paintIdeas(el);
  if (!keep) return;
  const li = keep.id ? el.querySelector(`.idea[data-id="${CSS.escape(keep.id)}"]`) : null;
  (li?.querySelector(keep.v ? `[data-v="${keep.v}"]` : '[data-who]') || (keep.h ? $('ideaH') : null))?.focus({ preventScroll: true });
}
function paintIdeas(el) {
  const head = `<h3 class="lab" id="ideaH" tabindex="-1">Təkliflər${ideaList.length ? ` <span class="idea-n">${ideaList.length}</span>` : ''}</h3>`;
  if (!live.on) { el.innerHTML = head + '<p class="empty">Server işləyəndə görünür.</p>'; return; }
  if (!ideaLoaded) { el.innerHTML = head + '<p class="empty">Yüklənir…</p>'; return; }
  if (!ideaList.length) { el.innerHTML = head + '<p class="empty">Hələ təklif yoxdur. İşçilər bəzən özləri yazır.</p>'; return; }
  el.innerHTML = head + `<ul class="ideas">${ideaList.map(i => {
    const a = byId(i.agentId), name = a?.def.name || i.agentId, busy = ideaBusy.has(i.id);
    return `<li class="idea" data-id="${esc(i.id)}"><div class="idea-h">${a ? `<button type="button" class="idea-who" data-who="${esc(i.agentId)}" title="Seç: ${esc(name)}">${esc(name)}</button>` : `<b>${esc(name)}</b>`}${a ? `<span class="chip">${esc(a.def.role)}</span>` : ''}<time class="small muted" datetime="${new Date(i.t).toISOString()}">${ago(i.t)}</time></div>
      <p class="idea-t">${esc(i.text)}</p>${i.basis ? `<p class="idea-b small muted">Əsas: ${esc(i.basis)}</p>` : ''}
      <div class="idea-a"><button type="button" class="btn primary" data-v="accept" aria-label="Qəbul et: ${esc(name)} təklifi"${busy ? ' disabled' : ''}>Qəbul et</button><button type="button" class="btn" data-v="dismiss" aria-label="Saxla: ${esc(name)} təklifi"${busy ? ' disabled' : ''}>Saxla</button></div></li>`;
  }).join('')}</ul>`;
}
async function loadIdeas() {
  if (!live.on) return;
  try { ideaList = await live.ideas('new'); ideaLoaded = true; } catch { if (!ideaLoaded) { ideaLoaded = true; ideaList = []; } }
  paintIdeaBadges(); renderIdeas();
}
async function resolveIdea(id, verdict) {
  const idea = ideaList.find(i => i.id === id); if (!idea || ideaBusy.has(id)) return;
  const name = byId(idea.agentId)?.def.name || idea.agentId;
  ideaBusy.add(id); renderIdeas();
  const idx = ideaList.indexOf(idea);
  const drop = () => { ideaList = ideaList.filter(i => i.id !== id); };
  let msg = '';
  try {
    await live.resolveIdea(id, verdict);
    drop(); msg = verdict === 'accept' ? `${nameCase(name, 'dat')} iş verildi` : 'Təklif saxlanıldı';
    if (verdict === 'accept') log(byId(idea.agentId), `təklifi qəbul olundu: “${esc(idea.text)}”`);
  } catch (e) {
    if (e.status === 409 || e.status === 404) { drop(); msg = e.message; } // başqa yerdən cavab verilib və ya silinib
    else msg = e.message || 'Alınmadı'; // 429 (limit) və s.: təklif siyahıda qalır
  }
  ideaBusy.delete(id);
  paintIdeaBadges(); renderIdeas(); toast(msg); announce(msg);
  const next = $('ideaSec')?.querySelectorAll('.idea')[Math.min(idx, ideaList.length - 1)];
  (ideaList.some(i => i.id === id) ? $('ideaSec')?.querySelector(`.idea[data-id="${CSS.escape(id)}"] [data-v="accept"]`) : next?.querySelector('[data-v="accept"]') || $('ideaH'))?.focus();
}
$('right').addEventListener('click', e => {
  const sec = e.target.closest('#ideaSec'); if (!sec) return;
  const who = e.target.closest('[data-who]'); if (who) { const a = byId(who.dataset.who); if (a) { select(a, true); if (mobile()) setLeft(false); } return; }
  const b = e.target.closest('[data-v]'); if (b) resolveIdea(b.closest('.idea').dataset.id, b.dataset.v);
});
// Mərkəzdən: dialoqu bağla, ofis panelini aç, Təkliflər bölməsinə get.
function showIdeas() {
  // dialoq bağlananda fokus açana qayıdır; bölməyə fokusu ondan sonra veririk
  $('ccDlg').addEventListener('dlgclose', () => setTimeout(() => { $('ideaSec')?.scrollIntoView({ block: 'start' }); $('ideaH')?.focus({ preventScroll: true }); }, 0), { once: true });
  closeDlg(); if (selected) select(null); setRight(true);
}
live.sub('idea', ev => {
  if (ev.phase === 'new') {
    const a = byId(ev.agentId); if (a) { toast(`${a.def.name} sizə təklif yazdı`); log(a, 'sizə təklif yazdı'); }
  }
  loadIdeas();
});
// Serverə qoşulanda (və yenidən qoşulanda) ofis panelinin server bölmələri təzələnir.
live.sub('hello', () => { loadIdeas(); loadSetupInfo(); loadMarket(); marketWatch(); if (!selected && $('teamSec')) { loadBook(); loadShared(); renderTeams(); loadTrail(); } });
live.sub('team', ev => {
  if (ev.phase === 'done') trailSoon();
  const t = teamsView.get(ev.teamId) || { id: ev.teamId, text: ev.text, lead: ev.lead, status: 'planning', parts: [], at: Date.now() };
  if (ev.parts) t.parts = ev.parts;
  t.status = { start: 'planning', plan: 'running', merging: 'merging', done: 'done', error: 'error' }[ev.phase] || t.status;
  if (ev.file) t.file = ev.file; if (ev.error) t.error = ev.error;
  teamsView.set(t.id, t);
  const lead = byId(ev.lead);
  if (ev.phase === 'plan') log(lead, `komanda işini böldü: ${ev.parts.map(p => esc(byId(p.agentId)?.def.name || p.agentId)).join(', ')}`);
  if (ev.phase === 'merging' && ev.again) log(lead, `yenilənmiş hissəyə görə yekunu yenidən birləşdirir: “${esc(ev.text)}”`);
  if (ev.phase === 'done') { log(lead, ev.again ? `yekunu yenilədi: “${esc(ev.text)}”` : `komanda işini birləşdirdi: “${esc(ev.text)}”`); toast(ev.again ? 'Komanda işinin yekunu yeniləndi' : 'Komanda işi hazırdır'); }
  if (ev.phase === 'error') toast('Komanda işi alınmadı: ' + ev.error);
  renderTeams();
});
live.sub('job', ev => { if (ev.team && teamsView.has(ev.team)) { const t = teamsView.get(ev.team), p = t.parts.find(x => x.jobId === ev.jobId || (x.agentId === ev.agentId && !x.file)); if (p && ev.phase === 'done') { p.file = ev.file; renderTeams(); } } });
live.sub('feedback', ev => { const a = byId(ev.agentId); log(a, ev.verdict === 'ok' ? `işini bəyəndiniz: “${esc(ev.text)}”` : `işini geri qaytardınız: “${esc(ev.text)}”${ev.note ? ` (${esc(ev.note)})` : ''}`); a?.flash(ev.verdict === 'ok' ? 'Sağ olun!' : 'Başa düşdüm, düzəldirəm', 3); loadShared(); trailSoon(); });

// İş izi: son bitən işlər və qiymət vəziyyəti (qəbul / yenidən / gözləyir). Qiymətlənə bilməyən fayllarda vəziyyət göstərilmir.
const trailSoon = () => { clearTimeout(trailT); trailT = setTimeout(loadTrail, 250); };
async function loadTrail() {
  if (!$('trail')) return;
  if (!live.on) { $('trail').innerHTML = '<div class="empty">Server işləyəndə görünür.</div>'; return; }
  const seq = ++trailSeq;
  const list = (await fetch('/api/outputs', { cache: 'no-store' }).then(r => (r.ok ? r.json() : [])).catch(() => [])).slice(0, 6);
  const rs = await Promise.all(list.map(o => live.rating(o.f)));
  const el = $('trail'); if (!el || seq !== trailSeq) return;
  const RT = { ok: ['ok', 'qəbul'], redo: ['redo', 'yenidən'] };
  el.innerHTML = list.length ? list.map((o, i) => {
    const r = rs[i], ag = r?.agentId ? byId(r.agentId) : null, title = campaignResultTitle(o) || o.f.split('/').pop().replace(/\.md$/, '').replace(/^\d{4}-\d{2}-\d{2}_\d{6}_/, '').replace(new RegExp('^' + (r?.agentId || '\\0') + '_'), '').replace(/-/g, ' ');
    const [cls, txt] = !r?.rateable ? [null, ''] : r.rating ? RT[r.rating.verdict] || ['', 'gözləyir'] : ['', 'gözləyir'];
    return `<button type="button" data-file="${esc(o.f)}" data-title="${esc(title)}" title="${esc(new Date(o.t).toLocaleString('az-AZ'))}"><span class="tt">${esc(title)}</span>${ag ? `<span class="who">${esc(ag.def.name)}</span>` : ''}${cls === null ? '' : `<span class="rt ${cls}">${txt}</span>`}</button>`;
  }).join('') : '<div class="empty">Hələ bitən iş yoxdur. Kiməsə tapşırıq verin.</div>';
}
live.sub('job', ev => { if (ev.phase === 'done') trailSoon(); });
live.sub('campaign', ev => { if (ev.phase === 'done' || ev.phase === 'partial') trailSoon(); });

async function loadBook() {
  const el = $('bookList'); if (!el) return;
  if (!live.on) { el.innerHTML = '<div class="empty">Server işləyəndə görünür.</div>'; return; }
  const list = await fetch('/api/experience').then(r => r.json()).catch(() => []);
  el.innerHTML = list.length ? list.slice(0, 20).map(e => `<div><b>${esc(e.name)}</b> · ${esc(e.task)}<br><span class="small muted">${esc(e.summary.slice(0, 140))}…</span></div>`).join('')
    : '<div class="empty">Hələ bitən iş yoxdur. Kiməsə tapşırıq verin.</div>';
}

// Yükləmə bitəndə ekran oxuyucuya xəbər ver (#loading main.js tərəfindən silinir, özündə elan işləməz).
{
  const ld = document.getElementById('loading');
  if (ld) { const mo = new MutationObserver(() => { if (!ld.isConnected) { mo.disconnect(); announce('Ofis hazırdır.'); } }); mo.observe(document.body, { childList: true }); }
}

// Ayarlar başqa pəncərədə dəyişəndə: adlar səhifə yenilənəndə tətbiq olunur (səhnə adları yüklənəndə götürür). Düyməli bildiriş, özü itmir.
document.body.insertAdjacentHTML('beforeend', `<div id="setupNote" role="status" hidden><span>Ofisin ayarları dəyişdi. Yeni adlar səhifəni yeniləyəndə görünəcək.</span>
  <button class="btn sm primary" type="button" id="setupReload">${icon('refresh', 16)}Yenilə</button><button class="iconbtn" type="button" id="setupNoteX" aria-label="Bağla">${icon('x')}</button></div>`);
$('setupReload').onclick = () => location.reload();
$('setupNoteX').onclick = () => { $('setupNote').hidden = true; };
live.sub('setup', () => { loadSetupInfo(); if (mkReload) return; $('setupNote').hidden = false; loadMarket(); });

// Ofis daxili söhbət: jurnalda qısa sətir ("Söhbət · Leyla və Murad: çay və qəhvə"; qeybətdə "Leyla və Murad Aysel haqqında danışır"). Ada klik → həmin işçi seçilir, kamera ona keçir.
const nameNow = id => byId(id)?.def.name || TEAM.find(x => x.id === id)?.name || '';
live.sub('talk', ev => {
  if (ev.order) return; // göstərişlə gedən söhbətin jurnal sətri `order` hadisəsindən yazılır («… tapşırığı … ötürdü»)
  const a = nameNow(ev.a), b = nameNow(ev.b);
  const who = a && b ? `${a} və ${b}` : String(ev.text || '').split(':')[0];
  const topic = ev.topic || String(ev.text || '').split(':').slice(1).join(':').trim();
  const btn = byId(ev.a) ? `<button type="button" class="talk-l" data-talk-agent="${esc(ev.a)}" title="${esc(a)} seç">${esc(who)}</button>` : `<b>${esc(who)}</b>`;
  // qeybət: yanlarında olmayan üçüncü həmkar haqqında (ev.about). Jurnalda yalnız kim haqqında danışdıqları yazılır.
  const about = ev.about && a && b ? nameNow(ev.about) : '';
  if (about) { log(null, `${btn} ${esc(about)} haqqında danışır`); return; }
  log(null, `<span class="talk-k">Söhbət ·</span>${btn}${topic ? `: ${esc(topic)}` : ''}`);
});
document.addEventListener('click', e => {
  const b = e.target.closest('[data-talk-agent]'); if (!b) return;
  const a = byId(b.dataset.talkAgent); if (a) select(a, true);
});
async function startTalk(btn) {
  if (!live.on) { toast('Söhbət üçün server lazımdır'); return; }
  btn.disabled = true;
  try {
    const r = await fetch('/api/talk', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    if (r.status === 204) toast('İndi hamı məşğuldur');
    else if (!r.ok) { const j = await r.json().catch(() => ({})); toast(j.error || 'Söhbət alınmadı'); }
  } catch { toast('Server cavab vermədi'); }
  if (btn.isConnected) btn.disabled = false;
}
live.sub('drive', ev => { log(null, `${ev.kind === 'sheet' ? 'Cədvəl' : 'Sənəd'} Drive-a göndərildi${ev.link && /^https:\/\//.test(ev.link) ? `: <a href="${esc(ev.link)}" target="_blank" rel="noopener">aç</a>` : ''}`); });

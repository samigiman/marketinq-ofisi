// İnterfeys: binanın mərtəbələri, kənar panellər, dialoqlar və işçi kompüteri.
import { THREE, scene, camera, controls, setViewShift } from './kit.js';
import { STAGE, LOOK } from './office.js';
import { buildingCamera, buildingView, setBuildingView } from './building.js';
import { AGENTS, STATUS, byId, setSelectedAgent, setMoods, isHired, talkPending, ENTRY, setAgentFloorView } from './agents.js';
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
import { officeText as l, officeLocale } from './locale.js';
import { buildYekun, yekunCounts } from './yekun.js';
import { mountLifePanel, showSources, workspaceRequest } from './life-panel.js';
import { mountInquiryPane } from './inquiry.js';
import { mountCareerMarket } from './market-career.js';
import { makeWorkstation, paintComputer } from './workstation.js';
import { mountMessaging } from './messaging-panel.js';
import { bindWalkPad, clearWalkInput, handleWalkKey, isWalking, placeWalkCamera, setWalking, onWalkFloorChange } from './scene-navigation.js';

const $ = id => document.getElementById(id);
const CC_TYPES = [['', l('Hamısı', 'All')], ['job', l('Tapşırıq', 'Task')], ['team', l('Komanda işi', 'Team project')], ['campaign', l('Kampaniya', 'Campaign')], ['feedback', l('Qiymət', 'Feedback')], ['staff', l('Heyət', 'Staff')], ['chat', l('Söhbət', 'Chat')], ['talk', l('Ofis söhbəti', 'Office conversation')], ['idea', l('Təklif', 'Suggestion')]];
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
const simTag = () => live.mode === 'live' ? '' : `<span class="chip sim" title="${live.mode === 'mock' ? 'Demo: cavablar nümunədir, abunəlik işlənmir' : 'Server qoşulu deyil: yalnız animasiya'}">${live.mode === 'mock' ? 'demo' : 'simulyasiya'}</span>`;

/* ---------------- istəyə görə açılan kənar panellər ---------------- */
$('officeStatus').innerHTML = `<span class="office-time"><span>${l('Bakı', 'Baku')}</span> <time id="clock">–:–</time></span><span id="liveBadge" class="mode off"><i></i>${l('Simulyasiya', 'Simulation')}</span>`;
const closeLabel = l('Bağla', 'Close');
const centerLabel = l('Komanda Mərkəzi', 'Team Center');
const cameraLabel = l('Kamera bucağı', 'Camera angle');
const namesLabel = l('Adları göstər', 'Show name labels');
const bookLabel = l('Ofisin kitabı', 'Office guide');
const walkLabel = l('Ofisdə gəz', 'Walk around');
const overviewLabel = l('Ümumi görünüş', 'Return to overview');
const fullscreenLabel = l('Tam ekran', 'Full screen');
const immersiveLabel = l('Yalnız səhnə', 'Scene only');
const fullscreenAvailable = document.fullscreenEnabled && typeof document.documentElement.requestFullscreen === 'function';
const openSceneViewLabel = fullscreenAvailable ? fullscreenLabel : immersiveLabel;
let immersiveMode = false, fullscreenChanging = false;
$('sceneTools').innerHTML = [
  ['btnFit', 'expand', l('Kameranı mərkəzlə', 'Center camera')], ['btnCam', 'video', cameraLabel],
  ['btnFull', 'expand', openSceneViewLabel, 'aria-pressed="false"'],
  ['btnNames', 'tag', namesLabel, 'aria-pressed="true"'],
  ['btnDay', 'sun', l('Gündüz önizləməsi', 'Preview daylight'), 'aria-pressed="false"'],
  ['btnNight', 'moon', l('Gecə önizləməsi', 'Preview nighttime'), 'aria-pressed="false"'],
  ['btnCenter', 'gauge', centerLabel], ['btnBook', 'book', bookLabel],
].map(([id, glyph, label, attrs = '']) => `<button class="btn" type="button" id="${id}" ${attrs}>${icon(glyph, 18)}<span>${label}</span></button>`).join('');
// Əsas bölmələr bir kliklə: masaüstündə aşağıdakı paneldə, telefonda alt naviqasiya zolağında (Ofis, Komanda, Söhbət, İşlər, Daha çox).
// desk-only düymələr telefonda «Daha çox» vərəqindədir, ph-only düymələr yalnız telefonda görünür.
const dockItems = [
  ['dHome', 'home', l('Ofis', 'Office'), l('Ofisin ümumi görünüşü', 'Office overview'), 'ph-only'],
  ['dTeam', 'users', l('Komanda', 'Team'), l('Komanda', 'Team')],
  ['dChat', 'chat', l('Söhbət', 'Chat'), l('Son danışdığınız işçi ilə söhbət', 'Chat with the last person you talked to')],
  ['btnCamp', 'star', l('Rəhbər', 'Lead'), l('Rəhbərə iş ver: bölsün, müzakirə aparsın, heyəti idarə etsin', 'Give the lead work: split it, run a discussion, manage the team'), 'desk-only'],
  ['btnOut', 'flag', l('Yekun', 'Results'), l('Yekun otağı: bütün işlərin nəticəsi', 'Results room: the outcome of all work')],
  ['dLog', 'terminal', l('Jurnal', 'Journal'), l('Jurnal və iş izi', 'Journal and activity'), 'desk-only'],
  ['btnSocial', 'phone', l('Sosial', 'Social'), 'Ulduzgram', 'desk-only'],
  ['dMore', 'dots', l('Daha çox', 'More'), l('Digər bölmələr və görünüş', 'Other sections and view options'), 'ph-only'],
];
$('dock').innerHTML = dockItems.map(([id, glyph, label, title, cls = '']) =>
  `<button id="${id}" type="button"${cls ? ` class="${cls}"` : ''} aria-pressed="false" title="${title}">${icon(glyph, 20)}<span class="dl">${label}</span></button>`).join('');
$('dMore').setAttribute('aria-controls', 'sceneMenu');
const sceneButtons = [
  ['btnZoomOut', 'minus', l('Uzaqlaş', 'Zoom out'), 'aria-keyshortcuts="-"'],
  ['btnZoomIn', 'plus', l('Yaxınlaş', 'Zoom in'), 'aria-keyshortcuts="+"'],
  ['btnQuickWalk', 'walk', walkLabel, 'aria-keyshortcuts="V" aria-pressed="false"'],
  ['btnQuickFull', 'expand', openSceneViewLabel, 'aria-keyshortcuts="F" aria-pressed="false"'],
];
// «Daha çox» vərəqi (telefonda): bölmələr və görünüş ayarları. Mərtəbələr eyni vərəqdədir (floorNav).
const moreItems = [
  ['mCamp', 'star', l('Rəhbər', 'Lead')],
  ['mLog', 'terminal', l('Jurnal', 'Journal')], ['mCenter', 'gauge', centerLabel],
  ['mSocial', 'phone', 'Ulduzgram'], ['mSettings', 'settings', l('Ayarlar', 'Settings')], ['mBook', 'book', l('Bələdçi', 'Guide')],
];
$('moreNav').innerHTML = moreItems.map(([id, glyph, label]) => `<button class="btn" type="button" id="${id}">${icon(glyph, 18)}<span>${label}</span></button>`).join('');
$('moreView').innerHTML = [
  ['mNight', 'moon', l('Gecə görünüşü', 'Night view'), 'btnNight'], ['mNames', 'tag', namesLabel, 'btnNames'],
  ['mFull', 'expand', openSceneViewLabel, 'btnFull'],
].map(([id, glyph, label, source]) => `<button class="btn" type="button" id="${id}" data-source="${source}" aria-pressed="false">${icon(glyph, 18)}<span>${label}</span></button>`).join('');
$('floorH').textContent = l('Mərtəbələr', 'Floors');
$('moreViewH').textContent = l('Görünüş', 'View');
$('sceneViewTools').setAttribute('aria-label', l('Kamera alətləri', 'Camera tools'));
$('sceneViewTools').title = l('Klaviatura: W A S D və ya oxlar kameranı sürüşdürür, Q/E fırladır, + və − yaxınlaşdırır, Shift sürətləndirir. V: ofisdə gəz.',
  'Keyboard: W A S D or arrows move the camera, Q/E rotate, + and − zoom, Shift goes faster. V: walk around.');
$('sceneViewTools').innerHTML = sceneButtons.map(([id, glyph, label, attrs = '']) =>
  `<button id="${id}" class="iconbtn" type="button" aria-label="${label}" title="${label}" ${attrs}>${icon(glyph, 20)}</button>`).join('');
$('sceneViewTools').hidden = false;
$('walkPad').setAttribute('aria-label', l('Gəzinti istiqaməti', 'Walking direction'));
$('walkPad').innerHTML = [
  ['forward', 'arrowr', l('İrəli', 'Move forward')],
  ['left', 'arrowl', l('Sola', 'Move left')],
  ['back', 'arrowr', l('Geri', 'Move backward')],
  ['right', 'arrowr', l('Sağa', 'Move right')],
].map(([move, glyph, label]) => `<button class="iconbtn" type="button" data-move="${move}" aria-label="${label}">${icon(glyph, 20)}</button>`).join('');
bindWalkPad($('walkPad'));

/* ---------------- sol: komanda (üzən panel) ---------------- */
const rowEls = {};
$('left').innerHTML = `${gripHtml(true)}
  <div class="side-h"><h2>${l('Komanda', 'Team')}</h2><span class="small muted" id="teamCount"></span><button class="iconbtn" id="lX" aria-label="${closeLabel}">${icon('x')}</button></div>
  <p class="team-pick" id="teamPick" hidden>${l('Kiminlə danışmaq istəyirsiniz? Birini seçin.', 'Who would you like to talk to? Pick a person.')}</p>
  <div id="team"><div class="team-market-action"><button type="button" id="careerOpen" class="btn">${icon('users', 16)}${l('İş birjası', 'Job market')}</button></div><div id="teamList"></div><section id="mktSec" class="mk" aria-labelledby="mkH" hidden></section></div>`;
mountCareerMarket($('careerOpen'), workspaceRequest);
// Söhbət düyməsi ilə açılan komanda siyahısı: işçi seçiləndə birbaşa söhbət açılır.
let pickForChat = false;
const setLeft = (open, size = 'half') => {
  if (open) { clearWalkInput(); setRight(false); setManagement(false); setSceneMenu(false); }
  if (!open) pickForChat = false;
  $('teamPick').hidden = !pickForChat;
  $('left').classList.toggle('open', open); if (open) setSheet($('left'), size);
  marketWatch();
  if (open && mobile()) $('lX').focus({ preventScroll: true });
  syncNav();
};
const setRight = (open, size = 'half') => {
  if (open) { clearWalkInput(); setLeft(false); setManagement(false); setSceneMenu(false); }
  $('right').classList.toggle('open', open); if (open) setSheet($('right'), size);
  if (open && mobile()) ($('pX') || $('rX'))?.focus({ preventScroll: true });
  syncNav();
};
function setManagement(open) {
  if (open) { clearWalkInput(); setLeft(false); setRight(false); setSceneMenu(false); }
  $('officeManage').hidden = !open;
  $('btnManage').setAttribute('aria-expanded', String(open));
  $('barManage').setAttribute('aria-expanded', String(open));
  if (open) {
    if (!$('lifePage').hidden) refreshLife();
    if (!$('sourcesPage').hidden) showSources($('sourcesPage'));
    if (!$('messagingPage').hidden) refreshMessaging();
    $('manageClose').focus({ preventScroll: true });
  }
  syncNav();
}
function setSceneMenu(open) {
  if (open) { clearWalkInput(); setLeft(false); setRight(false); setManagement(false); }
  $('sceneMenu').hidden = !open;
  $('btnNavigate').setAttribute('aria-expanded', String(open));
  $('dMore').setAttribute('aria-expanded', String(open));
  if (open) $('sceneMenuClose').focus({ preventScroll: true });
  syncNav();
}
// Aktiv bölmə: alt zolaqda və masaüstü paneldə hansı düymənin açıq olduğu görünür.
function syncNav() {
  const leftOpen = $('left').classList.contains('open'), rightOpen = $('right').classList.contains('open');
  const moreOpen = !$('sceneMenu').hidden, manageOpen = !$('officeManage').hidden;
  const dialogOpen = id => !!$(id)?.open;
  const state = {
    dHome: !leftOpen && !rightOpen && !moreOpen && !manageOpen,
    dTeam: leftOpen && !pickForChat, dChat: (rightOpen && !!selected && curTab === 'chat') || (leftOpen && pickForChat),
    dLog: rightOpen && !selected, btnOut: dialogOpen('outDlg'), btnSocial: dialogOpen('socialDlg'), dMore: moreOpen,
    btnCamp: dialogOpen('campDlg'),
  };
  for (const [id, on] of Object.entries(state)) { const b = $(id); if (!b) continue; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
  document.body.classList.toggle('sheet-open', leftOpen || rightOpen || moreOpen || manageOpen);
  queueSheetShift();
}
const refreshMessaging = mountMessaging($('messagingPage'));
const refreshLife = mountLifePanel($('lifePage'), { names: id => byId(id)?.def.name });
$('btnManage').innerHTML = `<span>${icon('settings', 18)}${l('İdarəetmə', 'Manage')}</span>`;
$('btnNavigate').innerHTML = `<span>${icon('layers', 18)}${l('Bina', 'Building')}</span>`;
$('btnManage').setAttribute('aria-keyshortcuts', 'M');
$('btnNavigate').setAttribute('aria-keyshortcuts', 'B');
// Telefonda eyni vərəq «Daha çox» adlanır: bölmələr, mərtəbələr, görünüş. Masaüstündə yalnız mərtəbələr (Bina).
$('sceneMenuH').innerHTML = `<span class="desk-only">${l('Bina', 'Building')}</span><span class="ph-only">${l('Daha çox', 'More')}</span>`;
$('floorNav').setAttribute('aria-label', l('Mərtəbələr', 'Floors'));
$('sceneMenuClose').setAttribute('aria-label', closeLabel);
$('officeManageH').textContent = l('İdarəetmə', 'Manage office');
$('manageSettings').textContent = l('Ofis ayarlarını aç', 'Open office settings');
$('manageClose').setAttribute('aria-label', closeLabel);
$('btnManage').onclick = () => setManagement($('officeManage').hidden);
$('barManage').innerHTML = icon('settings', 20);
$('barManage').setAttribute('aria-label', l('İdarəetmə', 'Manage'));
$('barManage').title = l('İdarəetmə', 'Manage');
$('barManage').onclick = () => setManagement($('officeManage').hidden);
$('btnNavigate').onclick = () => setSceneMenu($('sceneMenu').hidden);
$('manageClose').onclick = () => { setManagement(false); focusScene(); };
$('sceneMenuClose').onclick = () => { setSceneMenu(false); focusScene(); };
function focusScene() {
  $('stage').querySelector('canvas')?.focus({ preventScroll: true });
}
const floorNames = {
  building: l('Binanın çölü', 'Building exterior'), office: l('1-ci mərtəbə · Ofis', 'Floor 1 · Office'),
  rest: l('2-ci mərtəbə · Mətbəx və istirahət', 'Floor 2 · Staff commons'),
};
for (const button of $('floorNav').querySelectorAll('[data-floor]')) {
  button.textContent = floorNames[button.dataset.floor];
  button.onclick = () => {
    enterFloor(button.dataset.floor);
    focusScene();
  };
}
const managementNames = {
  life: l('Növbə', 'Routine'), sources: l('Mənbələr', 'Sources'),
  messaging: l('Kanallar', 'Channels'), settings: l('Ayarlar', 'Settings'),
};
function openManagementPage(page, agentId) {
  for (const button of $('officeManage').querySelectorAll('[data-manage]')) {
    const current = button.dataset.manage === page;
    button.setAttribute('aria-pressed', String(current));
    $(button.getAttribute('aria-controls')).hidden = !current;
  }
  if (page === 'life') refreshLife();
  if (page === 'sources') showSources($('sourcesPage'));
  if (page === 'messaging') refreshMessaging(agentId);
}
function openAgentChannels(agent) {
  setManagement(true);
  openManagementPage('messaging', agent.id);
  $('officeManage').querySelector('[data-manage="messaging"]').focus();
}
for (const button of $('officeManage').querySelectorAll('[data-manage]')) {
  const page = button.dataset.manage;
  button.textContent = managementNames[page];
  button.onclick = () => openManagementPage(page);
}
/* ---------------- telefonda alt vərəq: üç hündürlük (peek / half / full) ----------------
   Tutacaq: toxunmaq peek ilə əvvəlki hündürlük arasında keçir, sürüşdürmək ən yaxın hündürlüyə yapışır, klaviaturada Enter eyni işi görür.
   Vərəq açıq olanda kamera kadrı vərəqin üstündəki görünən sahəyə sürüşür (kit.js setViewShift): seçilmiş işçi görünür qalır. */
const SHEETS = ['peek', 'half', 'full'];
const sheetLabel = size => size === 'peek' ? l('Paneli böyüt', 'Expand panel') : l('Paneli kiçilt', 'Collapse panel');
function setSheet(p, size) {
  if (!SHEETS.includes(size)) size = 'half';
  if (size !== 'peek') p.dataset.last = size;
  p.dataset.sheet = size;
  for (const k of SHEETS) p.classList.toggle(k, k === size);
  p.style.removeProperty('height'); p.style.removeProperty('top');
  const g = p.querySelector('.grip');
  if (g) { g.setAttribute('aria-expanded', String(size !== 'peek')); g.setAttribute('aria-label', sheetLabel(size)); }
  queueSheetShift();
}
const sheetHeights = p => {
  const stage = $('stage').getBoundingClientRect(), bottom = stage.bottom;
  return { peek: 104, half: Math.round((bottom - stage.top) * 0.56), full: Math.round(bottom - stage.top - 8), bottom };
};
for (const p of [$('left'), $('right')]) {
  let drag = null, moved = false;
  p.addEventListener('pointerdown', e => {
    if (!e.target.closest('.grip') || !mobile() || matchMedia('(max-height:500px)').matches) return;
    drag = { y: e.clientY, h: p.getBoundingClientRect().height, id: e.pointerId }; moved = false;
    e.target.closest('.grip').setPointerCapture?.(e.pointerId);
  });
  p.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dy = e.clientY - drag.y; if (Math.abs(dy) > 6) moved = true;
    if (moved) { const hs = sheetHeights(p); p.style.top = 'auto'; p.style.height = Math.max(hs.peek, Math.min(hs.full, drag.h - dy)) + 'px'; }
  });
  const end = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const h = p.getBoundingClientRect().height; drag = null;
    if (!moved) return;
    const hs = sheetHeights(p);
    setSheet(p, SHEETS.reduce((best, k) => Math.abs(hs[k] - h) < Math.abs(hs[best] - h) ? k : best, 'half'));
  };
  p.addEventListener('pointerup', end); p.addEventListener('pointercancel', end);
  p.addEventListener('click', e => {
    if (!e.target.closest('.grip')) return;
    if (moved) { moved = false; return; }
    setSheet(p, p.dataset.sheet === 'peek' ? p.dataset.last || 'half' : 'peek');
  });
}
// Vərəq səhnənin nə qədərini örtür: portretdə aşağıdan (hündürlük), üfüqi telefonda sağdan/soldan (en).
let shiftQueued = false;
function queueSheetShift() {
  if (shiftQueued) return; shiftQueued = true;
  requestAnimationFrame(() => requestAnimationFrame(() => { shiftQueued = false; applySheetShift(); }));
}
function applySheetShift() {
  if (!mobile() || isWalking()) { setViewShift(0, 0); return; }
  const stage = $('stage').getBoundingClientRect();
  const sheet = [$('left'), $('right')].find(p => p.classList.contains('open')) || [$('sceneMenu'), $('officeManage')].find(p => !p.hidden);
  if (!sheet) { setViewShift(0, 0); return; }
  const r = sheet.getBoundingClientRect();
  if (matchMedia('(max-height:500px)').matches) {
    const fromRight = r.left > stage.left + stage.width / 2;
    const covered = fromRight ? Math.max(0, stage.right - r.left) : Math.max(0, r.right - stage.left);
    setViewShift((fromRight ? 1 : -1) * covered / 2, 0);
  } else setViewShift(0, Math.max(0, stage.bottom - r.top) / 2);
}
addEventListener('resize', queueSheetShift);
for (const p of [$('left'), $('right')]) p.addEventListener('transitionend', queueSheetShift);
$('lX').onclick = () => { setLeft(false); focusScene(); };
$('dTeam').onclick = () => { if ($('left').classList.contains('open') && !pickForChat) setLeft(false); else { pickForChat = false; setLeft(true); } };
function openJournal() { if (selected) select(null); setRight(true); }
$('dLog').onclick = () => { if (!selected && right.classList.contains('open')) setRight(false); else openJournal(); };
// Ofis: bütün vərəqləri bağlayır və kameranı ümumi görünüşə qaytarır.
$('dHome').onclick = () => {
  closeAllDialogs();
  if (isWalking()) updateWalkMode(false);
  enterFloor(buildingView() === 'building' ? 'office' : buildingView());
  focusScene();
};
// Söhbət: son danışılan işçi (yaddaşda), yoxdursa komanda siyahısından seçmək.
const LAST_CHAT = 'ofis-last-chat';
const lastChatAgent = () => { try { const a = byId(localStorage.getItem(LAST_CHAT)); return a?.hired ? a : null; } catch { return null; } };
function rememberChat(a) { try { localStorage.setItem(LAST_CHAT, a.id); } catch {} }
$('dChat').onclick = () => {
  const a = lastChatAgent();
  if (a) { curTab = 'chat'; if (selected === a) { setRight(true, 'full'); setTab('chat'); } else select(a, true); return; }
  pickForChat = true; setLeft(true, 'full');
};
$('dMore').onclick = () => setSceneMenu($('sceneMenu').hidden);
const closeMore = () => setSceneMenu(false);
$('mCamp').onclick = () => { closeMore(); openCampaign($('dMore')); };
$('mLog').onclick = () => { closeMore(); openJournal(); };
$('mCenter').onclick = () => openCenter($('dMore'));
$('mSocial').onclick = () => { closeMore(); openSocial('', $('dMore')); };
$('mSettings').onclick = () => { setManagement(true); openManagementPage('settings'); };
$('mBook').onclick = () => { closeMore(); openBook('xos', $('dMore')); };
for (const b of $('moreView').querySelectorAll('[data-source]')) {
  const source = $(b.dataset.source);
  const mirror = () => {
    b.setAttribute('aria-pressed', source.getAttribute('aria-pressed') || 'false');
    if (b.id === 'mFull') { const label = source.getAttribute('aria-label') || openSceneViewLabel; b.querySelector('span').textContent = label; }
  };
  new MutationObserver(mirror).observe(source, { attributes: true, attributeFilter: ['aria-pressed', 'aria-label'] });
  mirror();
  b.onclick = () => { if (b.id === 'mFull') toggleFullscreen(); else source.click(); };
}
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
  const box = $('teamList'); box.innerHTML = '';
  for (const [k, dp] of Object.entries(DEPTS)) {
    const list = hired.filter(a => a.def.dept === k); if (!list.length) continue;
    const h = document.createElement('div'); h.className = 'dept'; h.textContent = dp.name; box.appendChild(h);
    for (const a of list) {
      const r = document.createElement('button'); r.type = 'button'; r.className = 'row' + (selected === a ? ' sel' : '');
      r.innerHTML = `<span class="av" style="--c:${a.color}">${esc(initials(a.def.name))}</span><span class="info"><span class="n">${esc(a.def.name)}<small>${esc(a.def.role)}</small>${lvChip(a.id)}</span>
        <span class="st"><i class="sdot"></i><span class="tx"></span></span></span>`;
      r.onclick = () => { if (pickForChat) curTab = 'chat'; select(a, true); if (mobile()) setLeft(false); };
      box.appendChild(r);
      rowEls[a.id] = { r, dot: r.querySelector('.sdot'), tx: r.querySelector('.tx') };
    }
  }
  if (cands.length) {
    const h = document.createElement('div'); h.className = 'dept'; h.textContent = 'İşə götürmək olar'; box.appendChild(h);
    for (const a of cands) {
      const p = PERSONAS[a.id] || {};
      const r = document.createElement('div'); r.className = 'cand';
      const past = staffInfo?.past?.includes(a.id), ex = staffInfo?.exp?.[a.id], onMarket = market[a.id] && !market[a.id].claimed;
      r.innerHTML = `<span class="av" style="--c:${a.color}">${esc(initials(a.def.name))}</span><span class="info"><span class="n">${esc(a.def.name)}<small>${esc(a.def.role)}</small></span>
        ${past || onMarket ? `<span class="tags">${past ? `<span class="tagx">əvvəl burada işləyib${ex?.n ? ` · ${ex.n} iş görüb` : ''}</span>` : ''}${onMarket ? '<span class="tagx mk-on" title="İş birjasındadır: başqa şirkət onu işə götürə bilər. Geri götürsəniz birjadan çəkilir.">birjada</span>' : ''}</span>` : ''}
        <span class="small muted">${p.age}, ${esc(p.from || '')}. ${esc(p.bio || '')}</span>
        ${payText(staffInfo?.compensation?.[a.id])}
        <span class="cand-a"><button class="btn sm" type="button" data-hire aria-label="${past ? 'Geri götür' : 'İşə götür'}: ${esc(a.def.name)}">${past ? 'Geri götür' : 'İşə götür'}</button><button class="btn sm" type="button" data-iv="${esc(a.id)}" aria-label="Müsahibə: ${esc(a.def.name)}">Müsahibə</button></span></span>`;
      r.querySelector('[data-hire]').onclick = () => hire(a);
      r.querySelector('[data-iv]').onclick = e => openInterview({ a, past }, e.currentTarget);
      box.appendChild(r);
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
        <label class="check"><input type="checkbox" id="fireMk" aria-describedby="fireMkOff"> Birjaya göndər: başqa şirkətlər onu işə götürə bilsin</label>
        <p class="hint" id="fireMkOff" hidden>Birja indi cavab vermir: göndərmək olmur.</p>
        <div id="fireOpts">
          <div class="fl"><label for="fireRef">Tövsiyəniz (istəyə görə)</label><span class="small muted" id="fireRefN" aria-hidden="true">0 / 400</span></div>
          <textarea id="fireRef" rows="3" maxlength="400" placeholder="məs: səliqəli işləyir, tapşırığı vaxtında təhvil verir" aria-describedby="fireRefErr"></textarea>
          <p class="mk-err" id="fireRefErr" hidden></p>
          <label class="check"><input type="checkbox" id="fireCo"> <span id="fireCoL">Şirkətin adını göstər</span></label>
          <p class="hint" id="fireNote">Birjaya ad, vəzifə, şöbə, peşə üzrə bacarıqlar, iş statistikası, maaş hesabı üçün ümumi bacarıq balı və yazdığınız tövsiyə göndərilir. Dərslər, yaddaş və iş materialları ofisdə qalır. Başqa şirkət namizədi götürəndən sonra onu geri götürmək olmur.</p>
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
  $('fireMk').checked = false; $('fireMk').disabled = down; $('fireMkOff').hidden = !down;
  $('fireRef').value = ''; $('fireRefN').textContent = '0 / 400'; $('fireCo').checked = false;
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
const azn = amount => `${new Intl.NumberFormat(l('az-AZ', 'en-US')).format(amount)} AZN`;
function payText(pay) {
  if (!Number.isFinite(pay?.monthlyAzn)) return '';
  return `<span class="small muted">${azn(pay.monthlyAzn)}${l('/ay · virtual', '/month · simulated')}</span>`;
}
function mkCard(c) {
  const v = c.cv || {}, p = v.persona || {}, s = v.stats || {}, id = esc(c.id), busy = mkt.busy.has(c.id);
  const tasks = +s.tasks || 0, acc = Math.round((+s.accepted || 0) * 100);
  const work = tasks ? `${tasks} tapşırıq görüb${acc ? `, ${acc}%-i qəbul olunub` : ''}` : 'Hələ tapşırıq görməyib';
  return `<article class="mk-c" data-mk="${id}" aria-labelledby="mkn-${id}">
    <div class="mk-h"><span class="av" style="--c:var(--ink-2)">${esc(initials(v.name || '?'))}</span><span class="mk-t"><b id="mkn-${id}">${esc(v.name)}</b><span class="small muted">${esc(v.role)}</span></span></div>
    <div class="tags"><span class="chip">${GENDER[v.gender] || GENDER.f}</span>${p.age ? `<span class="chip">${esc(p.age)} yaş</span>` : ''}${v.prevCompany ? `<span class="chip">əvvəl ${esc(v.prevCompany)}</span>` : ''}</div>
    <p class="small muted">${work}</p>
    ${payText(c.compensation)}
    ${c.compensation?.basis === 'role' ? `<p class="small muted">${l('Vəzifəyə görə təxmin', 'Role-based estimate')}</p>` : ''}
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
let refreshInquiryPane = null;
let ideaList = [], ideaLoaded = false; // Təkliflər bölməsi (aşağıda)
const ideaBusy = new Set();
const resBusy = new Set(); let resSig = ''; // İstefa ərizələri bölməsi (aşağıda)
const teamsView = new Map(); // komanda işləri (renderOffice ilk yüklənmədə də istifadə edir)
const selRing = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.68, 40), new THREE.MeshBasicMaterial({ color: '#1f5f4a', transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }));
selRing.rotation.x = -PI / 2; selRing.visible = false; scene.add(selRing);
export const followState = () => follow;
export const stopFollow = () => { follow = false; };

function renderOffice() {
  right.innerHTML = `${gripHtml(!right.classList.contains('peek'))}<div class="side-h"><h2>Ofis</h2><button class="btn sm" id="rCenter" type="button" title="Komanda Mərkəzi">${icon('gauge', 16)}Mərkəz</button><a class="btn sm" id="rSetup" href="/setup.html" title="Abunəliklər, ofisin və işçilərin adları">Ayarlar</a><button class="iconbtn" id="rX" aria-label="Bağla">${icon('x')}</button></div><div class="scroll"><section class="sec" id="resSec" aria-labelledby="resH" hidden></section><section class="sec" id="ideaSec" aria-labelledby="ideaH"></section><section class="sec" id="campSec"></section>
    <section class="sec" id="teamSec"></section>
    <section class="sec"><h3 class="lab">İş izi</h3><p class="hint" style="margin:0 0 var(--s2)">Son bitən işlər və sizin qiymətiniz. İşi açın, orada qəbul edin və ya yenidən etdirin.</p><div class="trail" id="trail"><div class="empty">Yüklənir…</div></div></section>
    <section class="sec"><div class="feed-h"><h3 class="lab">Ofis jurnalı</h3><button class="btn sm" id="rTalk" type="button" title="İki boş işçi qısa söhbət edir">Kimsə söhbət etsin</button></div><div class="feed" id="feed">${feed.join('') || '<div class="empty">Hələ heç nə olmayıb.</div>'}</div></section>
    <section class="sec"><h3 class="lab">Ortaq yaddaş</h3><p class="hint" style="margin:0 0 8px">Ofisdə hamının bildiyi: sizin iradlarınız heç vaxt unudulmur, ofis xəbərləri isə zamanla solur.</p><div class="feed" id="sharedList"><div class="empty">Yüklənir…</div></div></section>
    <section class="sec"><h3 class="lab">Təcrübə kitabı</h3><p class="hint" style="margin:0 0 8px">Bitən hər iş buraya yazılır. Hər kəs işə başlayanda öz sahəsinə aid olanı oxuyur.</p><div class="feed" id="bookList"><div class="empty">Yüklənir…</div></div></section><div class="foot-line">${versionLine()}${phoneLine()}</div></div>`;
  resSig = ''; renderResign();
  loadBook(); loadShared(); renderTeams(); loadTrail(); renderIdeas();
  $('rX').onclick = () => setRight(false);
  $('rCenter').onclick = e => openCenter(e.currentTarget);
  $('rTalk').onclick = e => startTalk(e.currentTarget);
  renderCampaign();
}

// Kampaniya addımları jurnalda, qısa vəziyyət idarəetmə panelindədir.
export function renderCampaign() {
  const c = camp.cur || camp.last, chip = $('campChip');
  const states = c && (live.camp?.id === c.id && camp.cur ? live.camp.steps : c.steps) || [];
  const plan = c?.plan || PIPE;
  const statusLabels = { paused: 'fasilədədir', review: 'təsdiq gözləyir', cancelled: 'ləğv edilib' };
  chip.hidden = !c;
  if (c) {
    const status = statusLabels[c.status] || (c.partial ? 'yarımçıqdır' : c.error ? 'dayandı' : c.done ? (c.sim ? 'simulyasiya bitdi' : 'hazırdır')
      : `${Math.min(c.step + 1, plan.length)}/${plan.length}`);
    chip.innerHTML = `${icon('rocket', 16)}<span>«${esc(c.name)}» · ${status}</span>`;
    chip.onclick = () => { select(null); setRight(true); };
  }
  const sec = $('campSec'); if (!sec) return;
  if (!c) { sec.innerHTML = `<h3 class="lab">Kampaniya</h3><div class="empty">Gedən kampaniya yoxdur.</div>`; return; }
  sec.innerHTML = `<h3 class="lab">Kampaniya: «${esc(c.name)}» ${simTag()}</h3>
    ${c.brief?.deadline ? `<p class="small">Son tarix: <time>${esc(c.brief.deadline)}</time>${c.brief.deadline < officeDay() && !c.done ? ' · Vaxtı keçib' : ''}</p>` : ''}
    ${statusLabels[c.status] ? `<p class="small">${statusLabels[c.status]}</p>` : ''}
    ${live.on && c.id ? `<div class="camp-actions">
      ${c.status === 'running' ? '<button class="btn sm" type="button" data-caction="pause">Fasilə ver</button>' : ''}
      ${c.status === 'paused' ? resumeLink(c.id, c.name) : ''}
      ${c.status === 'review' ? '<button class="btn sm primary" type="button" data-caction="accept">Mərhələni qəbul et</button>' : ''}
      ${['running', 'paused', 'review', 'interrupted', 'error'].includes(c.status) ? '<button class="btn sm" type="button" data-caction="cancel">Kampaniyanı ləğv et</button>' : ''}
      <a class="flink small" href="/operations.html">İdarəetmə paneli</a>
    </div>` : ''}
    ${c.error ? `<p class="small" style="color:var(--err)">${esc(c.error)} ${c.id ? resumeLink(c.id, c.name) : ''}</p>` : ''}
    ${c.partial ? `<p class="small" style="color:var(--wait)">${states.filter(s => s?.skipped).length} mərhələ buraxılıb.</p>` : ''}
    ${c.done && c.file ? `<p class="small">${fileLink(c.file, `Kampaniya: ${c.name}`, c.partial ? 'Yarımçıq nəticəni aç' : 'Yekun sənədi aç')}</p>` : ''}
    <div class="steps">${plan.map((s, i) => {
      const a = byId(s.id), item = states[i];
      const state = item?.skipped ? 'skip' : item?.done || item?.file ? 'done' : i === c.step && !c.done ? (c.error ? 'err' : 'run') : '';
      const txt = { skip: 'buraxılıb', done: 'hazırdır', run: 'işləyir', err: 'alınmadı' }[state] || 'gözləyir';
      return `<div class="step ${state}"><span class="ix">${String(i + 1).padStart(2, '0')}</span><span class="b"><b>${esc(a?.def.name || s.id)}</b> · ${esc(s.task)}<div class="s">${item?.review === 'accepted' ? 'qəbul edilib' : txt}
        ${item?.file ? fileLink(item.file, s.out, ' · aç') : ''}</div></span></div>`;
    }).join('')}</div>`;
  sec.querySelectorAll('[data-caction]').forEach(button => {
    button.onclick = async () => {
      const action = button.dataset.caction;
      if (action === 'cancel' && !window.confirm('Kampaniya ləğv edilsin? Hazır fayllar saxlanacaq.')) return;
      button.disabled = true;
      try {
        const updated = await live.controlCampaign(c.id, action, { step: states.length - 1 });
        if (updated.status !== 'running' && camp.cur?.id !== c.id) { camp.last = updated; renderCampaign(); }
      } catch (error) { toast(error.message); }
      finally { button.disabled = false; }
    };
  });
}
hooks.renderCampaign = renderCampaign;
live.sub('campaign', ev => { if (ev.phase === 'step-done') renderCampaign(); });

const SUGG = ['Bu gün nə üzərində işləyirsən?', 'Bu işə necə gəlmisən?', 'Komandada kimlə yaxşı işləyirsən?', 'Son araşdırmana əsasən fikrin nədir?'];
const CHATS = (() => { try { return JSON.parse(localStorage.getItem('ofis-chats') || '{}'); } catch { return {}; } })();
const saveChats = () => { try { localStorage.setItem('ofis-chats', JSON.stringify(CHATS)); } catch {} };
const rich = t => esc(t).replace(/\*([^*\n]{1,120})\*/g, '<em>$1</em>').replace(/_\(([^)]*)\)_/g, '<em>($1)</em>');
const activityOf = a => `${STATUS[a.status][0]}: ${a.task || a.bubbleText || 'masasında'}`;

export function select(a, focus = false) {
  if (selected) { selected.el.classList.remove('sel'); rowEls[selected.id]?.r.classList.remove('sel'); selected.faceBoss = false; }
  selected = a; setSelectedAgent(a);
  if (!a) { selRing.visible = false; follow = false; refreshInquiryPane = null; renderOffice(); syncNav(); return; }
  a.el.classList.add('sel'); rowEls[a.id]?.r.classList.add('sel');
  rowEls[a.id]?.r.scrollIntoView({ block: 'nearest' });
  selRing.visible = true;
  a.faceBoss = true; a.waveT = 1.2;
  announce(`${a.def.name}, ${a.def.role} seçildi`);
  renderPerson(a);
  setRight(true, 'full');
  if (focus && !isWalking()) {
    const floor = (a.group.position.y || 0) > 2.5 ? 'rest' : 'office';
    if (buildingView() !== floor) activateFloor(floor);
    follow = true; focusOn(a, mobile() ? 12.5 : 7.7);
  }
}
hooks.select = select;

function renderPerson(a) {
  const d = a.def, p = PERSONAS[a.id] || {};
  const modeHint = live.mode === 'live' ? `Tapşırıq ${d.name}-ın kompüterində real agentlə gedir.` : live.mode === 'mock' ? 'Demo rejim: nəticə nümunədir, abunəlik işlənmir.' : 'Server qoşulu deyil: yalnız animasiya gedir.';
  right.innerHTML = `${gripHtml(!right.classList.contains('peek'))}
    <div class="p-head"><span class="av lg" style="--c:${a.color}">${esc(initials(d.name))}</span>
      <div class="who"><h2>${esc(d.name)}</h2><div class="role">${esc(d.role)} · ${p.age}, ${esc(p.from || '')}</div><p class="p-bio" id="pBio">${esc(p.view || '')}</p></div>
      <div class="p-tools">
        <button class="btn sm p-about-btn ph-only" type="button" id="pAboutBtn" aria-expanded="false" aria-controls="pBio pAbout">${l('Haqqında', 'About')}${icon('chevron', 16)}</button>
        <button class="iconbtn" type="button" id="pInspect" aria-label="${l('Yaxından bax', 'Inspect up close')}">${icon('search')}</button>
        <button class="iconbtn" type="button" id="pX" aria-label="${l('Bağla', 'Close')}">${icon('x')}</button>
      </div></div>
    <div id="pResign" hidden></div>
    <div class="p-about" id="pAbout"><button class="btn sm p-inspect ph-only" type="button" id="pInspectPh">${icon('search', 16)}${l('Yaxından bax', 'Inspect up close')}</button><div class="p-now"><i class="sdot" id="nowDot"></i><span class="t" id="nowT"></span></div>
    <div class="p-meta" id="pMeta"></div>
    <p class="p-runs" id="pRuns"></p>
    <div class="bar" style="margin:0 16px"><i id="nowP"></i></div></div>
    <div class="tabs" role="tablist" aria-label="${esc(d.name)}">${[['chat', 'Söhbət'], ['work', 'Tapşırıq'], ['inquiry', l('Fikirlər', 'Ideas')], ['pc', 'Kompüter'], ['mem', 'Yaddaş'], ['skl', 'Bacarıqlar']].map(([k, t]) => `<button type="button" role="tab" id="tab-${k}" aria-controls="pane-${k}" data-tab="${k}">${t}</button>`).join('')}</div>
    <div class="pane" data-pane="chat" id="pane-chat" role="tabpanel" aria-labelledby="tab-chat">
      ${live.mode === 'live' ? '' : `<p class="sim-note small">${simTag()} Cavablar nümunədir, ${esc(d.name)} real cavab yazmır.</p>`}
      <div id="chatLog" role="log" aria-live="polite" aria-label="Söhbət"></div>
      <div class="sugg">${SUGG.map(s => `<button type="button">${esc(s)}</button>`).join('')}</div>
      <form class="composer" id="chatForm"><input type="text" id="chatIn" aria-label="Mesaj" maxlength="500" placeholder="${esc(d.name)} ilə danışın" autocomplete="off"><button class="btn primary" type="submit" aria-label="Göndər">${icon('send', 16)}</button></form>
    </div>
    <div class="pane" data-pane="work" id="pane-work" role="tabpanel" aria-labelledby="tab-work"><div class="scroll">
      <h3 class="lab">Tapşırıq ver</h3>
      <form class="inline" id="taskForm"><input type="text" id="taskIn" aria-label="Tapşırığın mətni" maxlength="300" placeholder="məs: ${esc(pick(d.tasks))}" autocomplete="off"><button class="btn primary" type="submit">Tapşırığı ver</button></form>
      <div id="taskAttachment" class="work-attachment" hidden><span></span><button type="button" class="iconbtn" aria-label="${l('Əlavəni sil', 'Remove attachment')}">${icon('x', 16)}</button></div>
      <label class="check">${l('İcra rejimi', 'Execution mode')} <select id="taskCapability" aria-describedby="taskCapabilityHint">
        <option value="auto">${l('Avtomatik', 'Automatic')}</option><option value="text">${l('Yalnız mətn', 'Text only')}</option>
        <option value="computer">${l('Kompüter və fayllar', 'Computer and files')}</option><option value="research">${l('Veb araşdırması', 'Web research')}</option>
      </select></label>
      <p class="small muted" id="taskCapabilityHint">${l('Kompüter və veb araşdırması canlı rejimdə Claude tələb edir.', 'Computer work and web research require Claude in live mode.')}</p>
      <label class="check"><input type="checkbox" id="taskDocs"> Ortaq qovluqdan material götür (Drive, Canva)</label>
      <p class="hint">${modeHint} Material götürüləndə yalnız oxunur, heç nə dəyişdirilmir; bu tapşırıqda internet bağlı olur.</p>
      ${imageBlock(a)}
      <h3 class="lab" style="margin-top:20px">Bacarıqlar</h3><div class="skills">${d.skills.map(s => `<span class="chip">${esc(s)}</span>`).join('')}</div>
      <h3 class="lab" style="margin-top:20px">Bu gün görülən işlər</h3><div class="hist" id="dH"></div>
      <h3 class="lab" style="margin-top:20px">Qorxusu</h3><p class="small muted" style="margin:0">${esc(p.fear || '')}</p>
      ${a.id !== 'cmo' ? '<p style="margin-top:20px"><button class="btn sm danger" id="fireBtn" type="button">İşdən çıxar</button></p>' : ''}
    </div></div>
    <div class="pane" data-pane="inquiry" id="pane-inquiry" role="tabpanel" aria-labelledby="tab-inquiry"><div class="scroll" id="inquiryBox"></div></div>
    <div class="pane" data-pane="pc" id="pane-pc" role="tabpanel" aria-labelledby="tab-pc"><div class="scroll" id="pcBox"></div></div>
    <div class="pane" data-pane="mem" id="pane-mem" role="tabpanel" aria-labelledby="tab-mem"><div class="scroll" id="memBox"></div></div>
    <div class="pane" data-pane="skl" id="pane-skl" role="tabpanel" aria-labelledby="tab-skl"><div class="scroll" id="sklBox"></div></div>`;
  refreshInquiryPane = mountInquiryPane($('inquiryBox'), a.id, workspaceRequest);
  $('pX').onclick = () => { select(null); setRight(false); };
  // Telefonda bio, əhval, abunəlik və vəziyyət «Haqqında» altındadır: söhbətə yer qalsın.
  right.classList.remove('about-open');
  $('pAboutBtn').onclick = e => {
    const open = right.classList.toggle('about-open');
    e.currentTarget.setAttribute('aria-expanded', String(open));
  };
  $('pInspect').onclick = $('pInspectPh').onclick = () => inspectSelectedAgent();
  $('taskAttachment').querySelector('button').onclick = () => setTaskAttachment();
  right.querySelectorAll('.tabs button').forEach(b => (b.onclick = () => setTab(b.dataset.tab)));
  $('tab-chat').parentElement.onkeydown = e => {
    const k = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!k) return;
    const bs = [...e.currentTarget.querySelectorAll('button')], n = bs[(bs.indexOf(document.activeElement) + k + bs.length) % bs.length];
    e.preventDefault(); n.focus(); setTab(n.dataset.tab);
  };
  right.querySelectorAll('.sugg button').forEach(b => (b.onclick = () => sendChat(a, b.textContent)));
  $('chatForm').onsubmit = e => { e.preventDefault(); const i = $('chatIn'); const v = i.value.trim(); if (v) { i.value = ''; sendChat(a, v); } };
  $('fireBtn') && ($('fireBtn').onclick = () => fire(a));
  $('taskForm').onsubmit = async e => {
    e.preventDefault();
    const input = $('taskIn'), capability = $('taskCapability').value, docs = $('taskDocs').checked;
    const prompt = input.value.trim() || input.placeholder.replace(/^məs: /, '');
    if (capability === 'research' && docs) { toast(l('Veb araşdırması üçün ortaq arxiv seçimini söndürün', 'Turn off the shared archive option for web research')); return; }
    const submit = e.currentTarget.querySelector('button[type=submit]');
    submit.disabled = true;
    try {
      const inputFile = $('taskAttachment').dataset.file || undefined;
      if (await assignTask(a, prompt, { docs, capability, inputFile }) !== false && $('taskIn') === input) {
        input.value = '';
        setTaskAttachment();
      }
    } finally { submit.disabled = false; }
  };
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
  if (t === 'inquiry' && selected) refreshInquiryPane?.();
  if (t === 'pc' && selected) loadComputer(selected);
  if (t === 'skl' && selected) paintSkills(selected, true);
  if (t === 'chat' && !mobile()) setTimeout(() => $('chatIn')?.focus(), 50);
  syncNav();
}
live.sub('office-life', ({ phase, activity }) => {
  if (selected && curTab === 'inquiry' && (!activity || activity.agentId === selected.id || phase !== 'running')) refreshInquiryPane?.();
});
live.sub('hello', () => { if (selected && curTab === 'inquiry') refreshInquiryPane?.(); });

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
  msgs.push({ role: 'me', text }); saveChats(); rememberChat(a);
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
  const box = $('memBox');
  if (!box) return;
  box.innerHTML = `<div class="empty" role="status">${live.on ? l('Yüklənir…', 'Loading…') : l('Yaddaş ofis serveri ilə açılır.', 'Connect to the office server to open memories.')}</div>`;
  if (!live.on) return;
  try {
    const j = await workspaceRequest('/api/agent?' + new URLSearchParams({ id: a.id }));
    if (selected !== a || !box.isConnected) return;
    const when = new Intl.DateTimeFormat(document.documentElement.lang === 'en' ? 'en-GB' : 'az-AZ', {
      timeZone: 'Asia/Baku', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
    });
    const stages = { is: l('İş', 'Work'), aydın: l('Aydın', 'Clear'), dumanlı: l('Dumanlı', 'Fading'), unudulub: l('Unudulub', 'Forgotten') };
    box.innerHTML = `<div class="memory-tools"><label>${l('Yaddaşda axtar', 'Search memories')}<input type="search" autocomplete="off"></label>
      <p class="small muted" role="status"></p></div><div data-memory-list></div>`;
    const input = box.querySelector('input'), results = box.querySelector('[data-memory-list]');
    const match = text => String(text || '').toLocaleLowerCase(document.documentElement.lang === 'en' ? 'en' : 'az');
    const render = () => {
      const q = match(input.value.trim());
      const rows = j.memories.filter(row => !q || match(row.text).includes(q) || match(row.shown).includes(q));
      box.querySelector('[role=status]').textContent = l(`${j.count} xatirədən ${rows.length} göstərilir`, `Showing ${rows.length} of ${j.count} memories`);
      results.innerHTML = rows.length ? rows.map(row => `<article class="mem">
        <small>${when.format(row.t)} <span class="stg">${esc(stages[row.stage] || row.stage)}</span></small>
        ${esc(row.stage === 'dumanlı' ? row.shown : row.text)}
        ${row.stage === 'dumanlı' ? `<details><summary>${l('İlk qeyd', 'Original note')}</summary><p>${esc(row.text)}</p></details>` : ''}</article>`).join('')
        : `<p class="empty">${q ? l('Uyğun xatirə tapılmadı.', 'No matching memory.') : l('Hələ xatirə yoxdur.', 'There are no memories yet.')}</p>`;
    };
    input.addEventListener('input', render);
    render();
  } catch (error) {
    if (box.isConnected) box.firstElementChild.textContent = error.message;
  }
}

/* ---------------- bacarıqlar və işçinin inkişafı ---------------- */
// Məlumat /api/staff-dan gəlir (skills, studying, exp). Mövzu `study` hadisəsindən və ya «Öyrənsin» cavabından bilinir.
const studyTopic = {}, sklOpen = new Set(), sklErr = {};
const teachForms = new Map(), evidenceOpen = new Set();
let sklSig = '', sklBusy = false;
const cap = s => { s = String(s || ''); return s ? s[0].toLocaleUpperCase('az') + s.slice(1) : ''; };
const meter = n => `<span class="skl-m" aria-hidden="true">${[1, 2, 3, 4, 5].map(i => `<i${i <= n ? ' class="on"' : ''}></i>`).join('')}</span>`;
const skillOrigin = {
  manual: l('Rəhbərin dərsi', 'Manager lesson'), research: l('Mənbəli araşdırma', 'Sourced research'),
  mixed: l('Dərs və araşdırma', 'Lesson and research'), demo: l('Demo məşqi', 'Demo exercise'), legacy: l('Əvvəlki qeyd', 'Earlier record'),
};
const skillStage = { explorer: l('İlk addımlar', 'Getting started'), practitioner: l('Praktik inkişaf', 'Practitioner'), mentor: l('Mentorluq', 'Mentor') };
function skillProfile(growth, pay) {
  return `${growth ? `<section class="skl" aria-label="${l('İnkişaf', 'Development')}">
    <div class="skl-h"><b>${l('İnkişaf', 'Development')}</b><span class="small muted">${skillStage[growth.stage] || ''}</span></div>
    <p class="skl-s">${l('Hazırkı öyrənmə istiqaməti', 'Current learning focus')} · <strong>${esc(growth.focus)}</strong></p>
    ${growth.personality ? `<p class="skl-s">${esc(growth.personality)}</p>` : ''}
    ${growth.goal ? `<p class="skl-s">${l('Məqsədi', 'Goal')} · ${esc(growth.goal)}</p>` : ''}
  </section>` : ''}
  ${pay ? `<section class="skl" aria-label="${l('Virtual maaş', 'Simulated salary')}">
    <div class="skl-h"><b>${l('Virtual maaş', 'Simulated salary')}</b><strong>${azn(pay.monthlyAzn)}${l('/ay', '/month')}</strong></div>
    <p class="skl-s">${l('Vəzifə', 'Role')} ${azn(pay.baseAzn)} · ${l('Bacarıq', 'Skills')} +${azn(pay.skillAzn)} · ${l('Töhfə', 'Contribution')} +${azn(pay.contributionAzn)}</p>
    <details class="skl-s" data-evidence="pay"><summary id="sklPay">${l('Maaş necə hesablanır?', 'How is salary calculated?')}</summary>
      <p>${l('Dərs və mənbəli araşdırma ilə inkişaf etmiş ən güclü dörd bacarığın hər səviyyəsi 30 AZN (baza maaşının 30%-dək), son 30 gündə qəbul edilmiş hər canlı iş 35 AZN (25%-dək) əlavə edir. Demo məşqləri hesablanmır.', 'Each level in the four strongest skills developed through lessons or sourced research adds 30 AZN (up to 30% of base pay). Each approved live task in the last 30 days adds 35 AZN (up to 25%). Demo exercises are excluded.')}</p>
    </details>
  </section>` : ''}`;
}
function trainingForm(a, form) {
  if (live.remote) return '';
  return `<details class="skl" id="teachDetails" data-evidence="teach">
    <summary id="teachToggle">${l('Bilik öyrət', 'Teach a skill')}</summary>
    <form class="skl-form" id="teachForm">
      <fieldset${form.busy ? ' disabled' : ''}>
        <label class="lab" for="teachName">${l('Bacarıq adı', 'Skill name')}</label>
        <input id="teachName" name="name" type="text" value="${esc(form.name)}" minlength="2" maxlength="48" required autocomplete="off">
        <label class="lab" for="teachLesson">${l('Dərs', 'Lesson')}</label>
        <textarea id="teachLesson" name="lesson" rows="4" minlength="12" maxlength="1800" required placeholder="${l('İşdə tətbiq edə biləcəyi qaydanı və ya nümunəni yazın', 'Describe a rule or example the agent can use in its work')}">${esc(form.lesson)}</textarea>
        <label class="lab" for="teachSource">${l('Mənbə qeydi (istəyə görə)', 'Source note (optional)')}</label>
        <input id="teachSource" name="reference" type="text" value="${esc(form.reference)}" maxlength="220" autocomplete="off">
        <button class="btn primary" id="teachSave" type="submit">${form.busy ? l('Saxlanır…', 'Saving…') : l('Dərsi saxla', 'Save lesson')}</button>
      </fieldset>
      ${form.error ? `<p class="mk-err" role="alert">${esc(form.error)}</p>` : ''}
      ${form.feedback ? `<p class="skl-s" role="status">${esc(form.feedback)}</p>` : ''}
      <p class="hint">${esc(a.def.name)} ${l('bu dərsdən uyğun tapşırıqlarda istifadə edə bilər.', 'can use this lesson in relevant tasks.')}</p>
    </form>
  </details>`;
}
function paintSkills(a, force = false) {
  const box = $('sklBox'); if (!box || selected !== a) return;
  if (!live.on) { box.innerHTML = '<div class="empty">Bacarıqlar server işləyəndə görünür.</div>'; return; }
  if (!staffInfo) { box.innerHTML = '<div class="empty">Yüklənir…</div>'; return; }
  const list = staffInfo.skills?.[a.id] || [], ex = staffInfo.exp?.[a.id], now = (staffInfo.studying || []).includes(a.id), topic = studyTopic[a.id] || '';
  const growth = staffInfo.growth?.[a.id], pay = staffInfo.compensation?.[a.id];
  if (!teachForms.has(a.id)) teachForms.set(a.id, {});
  const form = teachForms.get(a.id);
  const sig = JSON.stringify([a.id, list, ex, growth, pay, now, topic, sklErr[a.id] || '', sklBusy, form.busy, form.error, form.feedback, [...sklOpen], a.def.name, Math.floor(Date.now() / 60000)]);
  if (!force && sig === sklSig && box.firstChild) return;
  sklSig = sig;
  const inp = $('sklIn'), val = inp?.value || '', hadId = box.contains(document.activeElement) ? document.activeElement.id || document.activeElement.dataset.sk || '' : '';
  const head = [ex ? cap(ex.level) : '', ex ? `${ex.n} iş` : '', `${list.length} bacarıq`].filter(Boolean).join(' · ');
  box.innerHTML = `${skillProfile(growth, pay)}${trainingForm(a, form)}
    <p class="skl-top">${esc(head)}</p>
    ${list.length ? `<ul class="skl-list">${list.map((k, i) => {
      const lv = Math.max(1, Math.min(5, +k.level || 1)), open = sklOpen.has(a.id + '|' + k.name);
      return `<li class="skl">
        <div class="skl-h"><b>${esc(k.name)}</b>${meter(lv)}<span class="small muted">${l('Səviyyə', 'Level')} ${lv}/5</span></div>
        <div class="small muted">${skillOrigin[k.origin] || skillOrigin.legacy}</div>
        <p class="skl-s${open ? '' : ' clamp'}" id="sklS${i}">${esc(k.summary || '')}</p>
        <div class="skl-f"><span class="small muted">son dəfə: ${esc(ago(k.at))}</span><span class="skl-acts"><button class="tbtn" type="button" id="sklMore${i}" data-more="${i}" aria-expanded="${open}" aria-controls="sklS${i}"${open ? '' : ' hidden'}>${open ? 'Yığ' : 'Hamısını göstər'}</button>${k.file ? `<button class="tbtn" type="button" id="sklNote${i}" data-note="${i}" aria-label="Qeydi aç: ${esc(k.name)}">Qeydi aç</button>` : ''}</span></div>
        ${k.lessons?.length ? `<details class="skl-s" data-evidence="lesson-${i}"><summary id="sklEvidence${i}">${l('Dərslər və mənbələr', 'Lessons and sources')}</summary>
          <ul>${k.lessons.slice().reverse().map(item => `<li><b>${skillOrigin[item.origin] || skillOrigin.legacy}</b><p>${esc(item.summary)}</p>
            ${item.reference ? `<p>${l('Mənbə qeydi', 'Source note')} · ${esc(item.reference)}</p>` : ''}
            ${(item.sourceRefs || []).filter(ref => /^https?:\/\//i.test(ref)).map(ref => `<p><a href="${esc(ref)}" target="_blank" rel="noopener noreferrer">${esc(ref)}</a></p>`).join('')}</li>`).join('')}</ul>
        </details>` : ''}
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
  box.querySelectorAll('[data-evidence]').forEach(d => {
    const key = `${a.id}|${d.dataset.evidence}`;
    d.open = evidenceOpen.has(key);
    d.ontoggle = () => { if (d.open) evidenceOpen.add(key); else evidenceOpen.delete(key); };
  });
  const teach = $('teachForm');
  if (teach) {
    teach.oninput = e => { form[e.target.name] = e.target.value; };
    teach.onsubmit = e => { e.preventDefault(); askTeach(a, form); };
  }
  $('sklForm').onsubmit = e => { e.preventDefault(); askStudy(a, $('sklIn').value.trim()); };
  if (hadId) {
    const el = $(hadId);
    const restore = el && !el.matches(':disabled') && !el.hidden ? el : hadId.startsWith('teach') ? $('teachToggle') : ni && !ni.disabled ? ni : $('tab-skl');
    restore?.focus({ preventScroll: true });
  }
}
async function askTeach(a, form) {
  if (form.busy) return;
  const lesson = { name: form.name, lesson: form.lesson, reference: form.reference };
  Object.assign(form, { busy: true, feedback: '', error: '' });
  paintSkills(a);
  try {
    const response = await fetch('/api/agent/teach', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ agentId: a.id, ...lesson }) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    const message = data.changed ? l('Dərs saxlandı.', 'Lesson saved.') : l('Bu dərs artıq saxlanıb.', 'This lesson is already saved.');
    Object.assign(form, { name: '', lesson: '', reference: '', feedback: message });
    announce(message);
    await renderTeam();
  } catch (error) {
    form.error = error.message || l('Dərs saxlanmadı.', 'The lesson could not be saved.');
  } finally {
    form.busy = false;
    paintSkills(a);
  }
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
  if (ev.phase === 'taught') { renderTeam(); return; }
  if (ev.phase === 'start') { studyTopic[ev.agentId] = ev.topic; if (staffInfo && !(staffInfo.studying ||= []).includes(ev.agentId)) staffInfo.studying.push(ev.agentId); }
  else { delete studyTopic[ev.agentId]; if (staffInfo?.studying) staffInfo.studying = staffInfo.studying.filter(id => id !== ev.agentId); }
  if (ev.phase === 'error' && selected?.id === ev.agentId) sklErr[ev.agentId] = ev.error || 'Öyrənmə alınmadı.';
  if (selected) paintSkills(selected);
  renderTeam();
}

/* ---------------- kompüter ---------------- */
function setTaskAttachment(file) {
  const attachment = $('taskAttachment');
  if (!attachment) return;
  attachment.hidden = !file;
  attachment.dataset.file = file || '';
  attachment.querySelector('span').textContent = file || '';
}

const workstation = makeWorkstation({
  onAttach(agent, file) {
    workstation.close();
    if (selected !== agent) select(agent);
    setTab('work');
    setTaskAttachment(file);
    requestAnimationFrame(() => $('taskIn')?.focus());
  },
  onChannels(agent) {
    workstation.close();
    openAgentChannels(agent);
  },
});
function loadComputer(agent) {
  const host = $('pcBox');
  host.dataset.agent = agent.id;
  paintComputer(host, agent, { open: () => openComputer(agent), channels: () => openAgentChannels(agent) });
}
export async function openComputer(agent, file, missing) {
  if (!await workstation.open(agent, file, missing)) toast(l('Kompüter üçün ofis serverinə qoşulun.', 'Connect to the office server to open the computer.'));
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
  if (!selected && buildingView() !== 'building' && camD < 22) {
    const origin = isWalking() ? camera.position : controls.target;
    let bd = isWalking() ? 2.8 : 4.2;
    for (const a of AGENTS) { if (!a.hired || !a.group.visible) continue; const d = Math.hypot(a.pos.x - origin.x, a.pos.z - origin.z); if (d < bd) { bd = d; best = a; } }
  }
  if (best === nearAgent) return;
  nearAgent?.el.classList.remove('near');
  nearAgent = best;
  best?.el.classList.add('near');
}

/* ---------------- kamera ---------------- */
export let camAnim = null;
export const setCamAnim = v => { camAnim = v; };
function tweenCam(toP, toT, dur = 1.1) { camAnim = { fp: camera.position.clone(), ft: controls.target.clone(), tp: toP, tt: toT, t: 0, dur }; }
// Yaxın kamera masada: hədəf baş ilə monitor arasındadır, kamera çiyindən geniş bucaqla baxır ki, baş monitoru örtməsin.
// followOffset izləmə zamanı (stepCamera) hədəfin personaja nisbətən bu sürüşməsini saxlayır.
const followOffset = new THREE.Vector3();
function focusOn(a, dist = 7.7, deskAngle = false) {
  followOffset.set(0, 0, 0);
  const dir = camera.position.clone().sub(controls.target).normalize();
  if (deskAngle && a.sitAt?.home) {
    followOffset.set(Math.sin(a.rot) * 0.55, 0, Math.cos(a.rot) * 0.55);
    const shoulder = a.rot + Math.PI + 1.05;
    dir.set(Math.sin(shoulder), 0.62, Math.cos(shoulder)).normalize();
  }
  const tt = new THREE.Vector3(a.pos.x, (a.pos.y || 0) + 1, a.pos.z).add(followOffset);
  if (dir.y < 0.42) { dir.y = 0.42; dir.normalize(); }
  tweenCam(tt.clone().add(dir.multiplyScalar(dist)), tt);
}
export function inspectSelectedAgent() {
  if (!selected) return;
  updateWalkMode(false);
  const floor = selected.group.position.y > 2.5 ? 'rest' : 'office';
  if (buildingView() !== floor) activateFloor(floor);
  setRight(false);
  selected.faceBoss = false;
  follow = true;
  focusOn(selected, 4.4, true);
  focusScene();
}
function activateFloor(floor) {
  const view = setBuildingView(floor);
  setAgentFloorView(floor);
  document.body.dataset.floor = floor;
  for (const button of $('floorNav').querySelectorAll('[data-floor]')) button.setAttribute('aria-pressed', String(button.dataset.floor === floor));
  return view;
}
// Gəzintidə pilləkənlə qalxıb-enəndə mərtəbə özü dəyişir (kamera gəzən adamın gözündə qalır).
onWalkFloorChange(floor => { activateFloor(floor); announce(floorNames[floor]); });
export function enterFloor(floor) {
  select(null);
  setLeft(false); setRight(false); setManagement(false); setSceneMenu(false);
  const { p, t } = activateFloor(floor);
  viewIdx = 0;
  if (floor === 'building' && isWalking()) updateWalkMode(false);
  if (isWalking()) placeWalkCamera();
  else tweenCam(new THREE.Vector3(...p), new THREE.Vector3(...t));
  announce(floorNames[floor]);
}
hooks.onStage = (n, prev) => {
  if (buildingView() === 'office') {
    const { p, t } = setBuildingView('office');
    if (isWalking()) { if (n < prev) placeWalkCamera(); }
    else if (!follow) tweenCam(new THREE.Vector3(...p), new THREE.Vector3(...t), 1.8);
  }
  log(null, n > prev ? (n === 2 ? '<b>Ofis genişləndi:</b> yan otaqlar icarəyə götürüldü, arakəsmə divar söküldü.' : '<b>Ofis genişləndi:</b> artıq bütün mərtəbə bizimdir.')
    : '<b>Ofis kiçildi:</b> boş qalan hissə bağlandı.');
  toast(n > prev ? 'Ofis genişləndi' : 'Ofis kiçildi');
};
const VIEWS = [null, [0.72, 0.72, 0.55], [0, 1.16, 0.2], [-0.82, 0.55, 0.5], [0, 0.42, 0.92]];
let viewIdx = 0;
controls.addEventListener('start', () => { follow = false; camAnim = null; });
export const selRingFollow = () => { if (selected) selRing.position.set(selected.pos.x, (selected.pos.y || 0) + 0.03, selected.pos.z); };

function updateWalkMode(on) {
  if (isWalking() === on) return;
  follow = false;
  camAnim = null;
  if (on && buildingView() === 'building') activateFloor('office');
  setWalking(on);
  document.body.classList.toggle('walking', on);
  $('walkPad').hidden = !on;
  $('btnZoomIn').hidden = $('btnZoomOut').hidden = on;
  const label = on ? overviewLabel : walkLabel;
  $('btnQuickWalk').setAttribute('aria-pressed', String(on));
  $('btnQuickWalk').setAttribute('aria-label', label);
  $('btnQuickWalk').title = label;
  $('btnQuickWalk').innerHTML = icon(on ? 'layers' : 'walk', 20);
}

function toggleWalk() {
  const on = !isWalking();
  closeScenePanels();
  updateWalkMode(on);
  if (!on) enterFloor(buildingView());
  focusScene();
  revealSceneControls(true);
  announce(on ? walkLabel : overviewLabel);
}

function zoomScene(scale) {
  if (isWalking()) return;
  follow = false;
  camAnim = null;
  const offset = camera.position.clone().sub(controls.target);
  const distance = THREE.MathUtils.clamp(offset.length() * scale, controls.minDistance, controls.maxDistance);
  camera.position.copy(controls.target).add(offset.setLength(distance));
  controls.update();
  revealSceneControls();
}

function syncFullscreen() {
  const native = !!document.fullscreenElement, on = native || immersiveMode;
  const label = native ? l('Tam ekrandan çıx', 'Exit full screen')
    : immersiveMode ? l('Səhnə rejimindən çıx', 'Exit scene only') : openSceneViewLabel;
  for (const id of ['btnFull', 'btnQuickFull']) {
    const button = $(id);
    button.setAttribute('aria-pressed', String(on));
    button.setAttribute('aria-label', label);
    button.title = label;
    button.innerHTML = icon(on ? 'contract' : 'expand', 20) + (id === 'btnFull' ? `<span>${label}</span>` : '');
  }
  document.body.classList.toggle('immersive-office', immersiveMode);
}

async function toggleFullscreen() {
  if (fullscreenChanging) return;
  fullscreenChanging = true;
  if (immersiveMode) immersiveMode = false;
  else if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
  else if (!fullscreenAvailable) immersiveMode = true;
  else {
    try { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); }
    catch { immersiveMode = true; }
  }
  fullscreenChanging = false;
  syncFullscreen();
  closeScenePanels();
  focusScene();
  revealSceneControls();
  if (immersiveMode) announce(immersiveLabel);
}

/* ---------------- dialoqlar ---------------- */
const briefLabels = {
  name: l('Kampaniyanın adı', 'Campaign name'), objective: l('Məqsəd', 'Objective'),
  audience: l('Auditoriya', 'Audience'), channels: l('Kanallar', 'Channels'),
  deadline: l('Son tarix', 'Deadline'), materials: l('Materiallar', 'Reference material'),
};
const resultsLabel = l('Nəticələr', 'Results'), loadingLabel = l('Yüklənir…', 'Loading…');
const refreshLabel = l('Yenilə', 'Refresh');
document.body.insertAdjacentHTML('beforeend', `
  <dialog class="dlg" id="campDlg" aria-labelledby="campH"><div class="hd"><h3 id="campH">${l('Rəhbər masası', 'Lead desk')}</h3><span class="chip" id="campLead"></span><button class="iconbtn" type="button" data-close aria-label="${closeLabel}">${icon('x')}</button></div>
    <form class="bd" id="campForm">
      <div class="switch" role="radiogroup" aria-label="${l('Rəhbər nə etsin', 'What the lead should do')}"><label><input type="radio" name="cmode" value="team" checked> ${l('İşi böl', 'Split the work')}</label><label><input type="radio" name="cmode" value="talk"> ${l('Müzakirə', 'Discussion')}</label><label><input type="radio" name="cmode" value="camp"> ${l('Kampaniya', 'Campaign')}</label></div>
      <div id="teamEntry"><label class="sr" for="campName">${l('İşin mətni', 'Project description')}</label><input type="text" id="campName" placeholder="${l('məs: Yay endirimi üçün Instagram postu və slogan', 'e.g. Instagram post and slogan for a summer sale')}" autocomplete="off" maxlength="300" autofocus>
        <p class="hint" id="campHint"></p><div class="route" id="campRoute"></div></div>
      <div id="talkEntry" hidden><label class="sr" for="talkTopic">${l('Müzakirənin mövzusu', 'Discussion topic')}</label><textarea id="talkTopic" rows="2" maxlength="400" placeholder="${l('məs: Yeni il kampaniyasında büdcəni kanallara necə bölək?', 'e.g. How should we split the New Year campaign budget across channels?')}"></textarea>
        <p class="hint" id="talkHint"></p><p class="lead-links"><button type="button" class="btn sm" data-office-section="discuss">${l('Keçmiş müzakirələr və məsləhət', 'Past discussions and advice')}</button></p></div>
      <fieldset id="campBrief" class="camp-brief" hidden disabled>
        <label>${briefLabels.name} <input name="name" required maxlength="120"></label>
        <label>${briefLabels.objective} <textarea name="objective" required maxlength="600" rows="2"></textarea></label>
        <label>${briefLabels.audience} <textarea name="audience" required maxlength="600" rows="2"></textarea></label>
        <label>${briefLabels.channels} <input name="channels" required maxlength="240"></label>
        <label>${briefLabels.deadline} <input name="deadline" type="date" required></label>
        <label>${briefLabels.materials} <textarea name="materials" maxlength="1600" rows="2" placeholder="${l('İstinad linkləri və ya qısa qeydlər', 'Reference links or short notes')}"></textarea></label>
        <details><summary>${l('Mərhələlər və icraçılar', 'Stages and assignees')}</summary><div id="campPlan" class="camp-actions"></div></details>
        <label class="camp-ack"><input type="checkbox" name="pauseForReview"> ${l('Hər mərhələdən sonra təsdiq al', 'Require approval after each stage')}</label>
      </fieldset>
      <div class="camp-actions"><label for="campDraftPick" class="sr">${l('Kampaniya qaralamaları', 'Campaign drafts')}</label><select id="campDraftPick" hidden></select><a class="flink small" href="/operations.html">${l('Kampaniyaları idarə et', 'Manage campaigns')}</a></div>
      <section id="campReview" aria-labelledby="campReviewH" hidden></section>
      <p id="campError" class="cc-errtx small" role="status" hidden></p>
      <p class="acts"><button type="button" class="btn" data-close>${closeLabel}</button><button class="btn primary" id="campSubmit" type="submit">${l('Başlat', 'Start')}</button></p>
      <details class="lead-staff" id="leadStaff"><summary id="leadStaffSum">${l('Heyəti idarə et', 'Manage the team')}</summary><div id="leadStaffList"></div>
        <p class="lead-links"><button type="button" class="btn sm" id="leadHire">${l('İşə götür / çıxar', 'Hire or let go')}</button></p></details></form></dialog>
  <dialog class="dlg" id="outDlg" aria-labelledby="outH"><div class="hd"><h3 id="outH">${l('Yekun otağı', 'Results room')}</h3><span class="small muted" id="yekunSum"></span><button class="iconbtn" type="button" data-close aria-label="${closeLabel}">${icon('x')}</button></div><div class="tabs" role="tablist" aria-label="${resultsLabel}"><button type="button" role="tab" id="outTabYekun" aria-controls="outYekun" data-otab="yekun">${l('Yekunlar', 'Outcomes')}</button><button type="button" role="tab" id="outTabDocs" aria-controls="outItems" data-otab="docs">${l('Sənədlər', 'Documents')}</button><button type="button" role="tab" id="outTabImgs" aria-controls="outImgs" data-otab="imgs">${l('Şəkillər', 'Images')}</button></div>
    <div class="bd yekun" id="outYekun" role="tabpanel" aria-labelledby="outTabYekun" tabindex="-1" aria-live="polite"></div><div class="bd outs" id="outItems" role="tabpanel" aria-labelledby="outTabDocs" tabindex="-1" hidden></div><div class="bd" id="outImgs" role="tabpanel" aria-labelledby="outTabImgs" tabindex="-1" hidden></div></dialog>
  <dialog class="dlg" id="ccDlg" aria-labelledby="ccH"><div class="hd"><h3 id="ccH">${centerLabel}</h3><span class="small muted" id="ccAt"></span><button class="iconbtn" type="button" id="ccRef" aria-label="${refreshLabel}" title="${refreshLabel}">${icon('refresh')}</button><button class="iconbtn" type="button" data-close aria-label="${closeLabel}">${icon('x')}</button></div>
    <div class="bd cc">
      <section aria-labelledby="ccNowH"><h3 class="lab" id="ccNowH">${l('Hazırda', 'Current activity')}</h3><div id="ccNow"><div class="empty">${loadingLabel}</div></div></section>
      <section aria-labelledby="ccCostH"><h3 class="lab" id="ccCostH">${l('Xərc', 'Cost')}</h3><div id="ccCost"><div class="empty">${loadingLabel}</div></div></section>
      ${kpiPanel}
      <section class="wide" aria-labelledby="ccErrH"><h3 class="lab" id="ccErrH">${l('Problemlər', 'Issues')}</h3><div id="ccErr"><div class="empty">${loadingLabel}</div></div></section>
      <section class="wide" aria-labelledby="ccLogH"><h3 class="lab" id="ccLogH">${l('Zaman xətti', 'Timeline')}</h3>
        <div class="cc-chips" role="group" aria-label="${l('Hadisə növü', 'Event type')}">${CC_TYPES.map(([k, t]) => `<button type="button" data-cct="${k}" aria-pressed="${k === ''}">${t}</button>`).join('')}</div>
        <div id="ccLog"><div class="empty">${loadingLabel}</div></div></section>
    </div></dialog>
  `);
document.querySelectorAll('dialog.dlg').forEach(initDialog);
wireKpiPanel();
const closeDlg = closeAllDialogs;

// Komanda işi: CMO bölür, hissələr eyni vaxtda gedir. Kampaniya: hamı ardıcıl təhvil verir.
const cmode = () => document.querySelector('input[name=cmode]:checked')?.value || 'team';
// Rəhbər: CMO, o işləmirsə rəhbərlik şöbəsindən ilk işçi. Müzakirəni server də eyni qayda ilə seçir.
const leadAgent = () => (byId('cmo')?.hired ? byId('cmo') : AGENTS.find(a => a.hired && a.def.dept === 'lead')) || null;
const leadName = () => leadAgent()?.def.name || l('Rəhbər', 'The lead');
// Rəhbər masasında heyət: kim nə edir, bir kliklə söhbət və ya öyrənmə. İşə götürmə iş birjasından.
function renderLeadStaff() {
  const box = $('leadStaffList'); if (!box) return;
  const staff = AGENTS.filter(a => a.hired);
  const busy = staff.filter(a => ['work', 'think', 'assigned', 'campaign', 'meeting', 'research', 'learning'].includes(a.status)).length;
  $('leadStaffSum').textContent = l(`Heyəti idarə et · ${staff.length} nəfər, ${busy}-i məşğuldur`, `Manage the team · ${staff.length} people, ${busy} busy`);
  box.innerHTML = staff.length ? `<ul class="lead-rows">${staff.map(a => {
    const st = STATUS[a.status] || STATUS.idle;
    return `<li><span class="lead-who"><b>${esc(a.def.name)}</b> <span class="small muted">${esc(a.def.role)}</span></span>
      <span class="lead-st small" style="color:${st[1]}">${esc(st[0])}${a.task ? ` · ${esc(String(a.task).slice(0, 60))}` : ''}</span>
      <span class="lead-act"><button type="button" class="btn sm" data-lead-chat="${esc(a.id)}">${l('Söhbət', 'Chat')}</button><button type="button" class="btn sm" data-lead-learn="${esc(a.id)}">${l('Öyrənmə', 'Learning')}</button></span></li>`;
  }).join('')}</ul>` : `<div class="empty">${l('Heyətdə hələ heç kim yoxdur.', 'Nobody is on the team yet.')}</div>`;
}
const officeDay = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Baku', dateStyle: 'short' }).format(new Date());
let campaignDraft = null, reviewDraft = false, campBusy = false;
function paintCampaignPlan(draft) {
  const plan = draft?.plan;
  const hired = AGENTS.filter(agent => agent.hired);
  $('campForm').elements.deadline.min = officeDay();
  $('campForm').elements.pauseForReview.checked = !!draft?.pauseForReview;
  $('campPlan').innerHTML = PIPE.map(stage => {
    const assigned = plan?.find(item => item.key === stage.id);
    const selected = assigned?.id || stage.id;
    const options = [...new Set([stage.id, selected, ...hired.map(agent => agent.id)])];
    return `<div><label><input type="checkbox" data-stage="${esc(stage.id)}" ${(plan ? assigned : byId(stage.id)?.hired) ? 'checked' : ''}> ${esc(stage.out)}</label>
      <select data-assignee="${esc(stage.id)}" aria-label="${esc(stage.out)} · icraçı">${options.map(id =>
        `<option value="${esc(id)}" ${id === selected ? 'selected' : ''}>${esc(byId(id)?.def.name || id)}${byId(id)?.hired ? '' : ' · heyətdə yoxdur'}</option>`).join('')}</select></div>`;
  }).join('');
}
function showCampaignError(message = '') {
  $('campError').textContent = message;
  $('campError').hidden = !message;
}

function campHint() {
  const mode = cmode(), team = mode === 'team', talk = mode === 'talk';
  const reviewing = mode === 'camp' && live.on && reviewDraft && campaignDraft;
  $('teamEntry').hidden = live.on ? !team : talk;
  $('talkEntry').hidden = !talk;
  $('campBrief').hidden = team || talk || !live.on || !!reviewing;
  $('campBrief').disabled = $('campBrief').hidden;
  $('campReview').hidden = !reviewing;
  if ($('campAcceptMissing')) $('campAcceptMissing').disabled = !reviewing;
  $('campSubmit').textContent = reviewing ? l('Təsdiqlə və başlat', 'Approve and start') : talk ? l('Müzakirəni başlat', 'Start the discussion')
    : team || !live.on ? l('Başlat', 'Start') : l('Brifi yoxla', 'Review brief');
  $('campSubmit').disabled = campBusy || !!(reviewing && campaignDraft.missing.length === campaignDraft.total);
  const lead = leadName();
  $('campLead').textContent = lead;
  $('talkHint').textContent = live.on
    ? l(`${lead} mövzunu açır, uyğun işçiləri özü çağırır, müzakirəni aparır və yekun təklif yazır. Gedişi Yekun otağında görünür.`,
      `${lead} opens the topic, invites the right people, runs the discussion and writes the final proposal. Follow it in the Results room.`)
    : l(`${lead} komandanı görüşə çağırır. Əsl müzakirə server qoşulu olanda aparılır.`, `${lead} calls the team to a meeting. A real discussion needs the server.`);
  $('campHint').textContent = team
    ? l(`${lead} işi hissələrə bölür, ən uyğun 2–4 nəfər eyni vaxtda işləyir, sonra o birləşdirir.`,
      `${lead} divides the work among 2–4 team members, who work in parallel, then combines the results.`)
    : l('Kampaniya yalnız simulyasiya kimi işləyəcək.', 'The campaign will run in simulation mode.');
  $('campRoute').innerHTML = '';
  if (team) routePreview();
}

function showCampaignDraft(draft, focus = true) {
  campaignDraft = draft;
  reviewDraft = !!draft;
  paintCampaignPlan(draft);
  if (draft) {
    for (const key of Object.keys(briefLabels)) $('campForm').elements[key].value = draft.brief[key] || '';
    $('campReview').innerHTML = `<h3 id="campReviewH">${l('Brif təsdiqi', 'Approve brief')}</h3>
      <dl>${Object.entries(briefLabels).filter(([key]) => draft.brief[key])
        .map(([key, label]) => `<div><dt>${label}</dt><dd>${esc(draft.brief[key])}</dd></div>`).join('')}</dl>
      ${draft.missing.length ? `<p class="small cc-errtx">${l('Bu mərhələlər üçün işçi çatışmır.', 'These stages need an assignee.')}</p>
        <ul>${draft.missing.map(p => `<li>${esc(p.deliverable)} · ${esc(p.role)}</li>`).join('')}</ul>
        ${draft.missing.length === draft.total ? `<p class="small">${l('İcraya başlamaq üçün uyğun işçi götürün.', 'Hire an assignee to start the campaign.')}</p>`
          : `<label class="camp-ack"><input type="checkbox" id="campAcceptMissing" required> ${l('Bu mərhələlərsiz davam et', 'Proceed without these stages')}</label>`}`
        : `<p class="small">${l('Bütün mərhələlər üçün işçi var.', 'All stages have an assignee.')}</p>`}
      <div class="camp-actions"><button type="button" class="btn sm" id="campEdit">${l('Brifi düzəlt', 'Edit brief')}</button>
        <button type="button" class="btn sm" id="campDiscard">${l('Qaralamanı ləğv et', 'Discard draft')}</button></div>`;
    $('campEdit').onclick = () => { showCampaignError(); reviewDraft = false; campHint(); $('campForm').elements.name.focus(); };
    $('campDiscard').onclick = async () => {
      if (campBusy) return;
      campBusy = true; campHint(); showCampaignError();
      try {
        await live.discardCampaign(draft);
        $('campForm').reset();
        document.querySelector('input[name=cmode][value=camp]').checked = true;
        showCampaignDraft(null);
        $('campDraftPick').querySelector(`option[value="${CSS.escape(draft.id)}"]`)?.remove();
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
$('btnCamp').onclick = e => openCampaign(e.currentTarget);
$('leadStaffList').addEventListener('click', e => {
  const chat = e.target.closest('[data-lead-chat]'), learn = e.target.closest('[data-lead-learn]');
  const a = byId(chat?.dataset.leadChat || learn?.dataset.leadLearn || ''); if (!a) return;
  closeDlg();
  if (chat) { curTab = 'chat'; if (selected === a) { setRight(true, 'full'); setTab('chat'); } else select(a, true); return; }
  // Öyrənmə və kompüter bölməsi living-office.js-dədir: hadisə ilə açılır (dövri import olmasın).
  document.dispatchEvent(new CustomEvent('office:section', { detail: { section: 'learning', agentId: a.id, opener: $('btnCamp') } }));
});
$('leadHire').onclick = () => { closeDlg(); setLeft(true); $('careerOpen')?.click(); };
async function openCampaign(opener) {
  if (campBusy) return;
  renderLeadStaff();
  showCampaignError(); campBusy = live.on; campHint(); openDialog($('campDlg'), opener); syncNav();
  if (!live.on) return;
  try {
    const drafts = (await live.campaigns()).filter(c => c.status === 'draft');
    const draft = drafts[0];
    if (!$('campDlg').open) return;
    const picker = $('campDraftPick');
    picker.hidden = !drafts.length;
    picker.innerHTML = `<option value="">${l('Yeni kampaniya', 'New campaign')}</option>` + drafts.map(item => `<option value="${esc(item.id)}">${esc(item.name)}</option>`).join('');
    picker.value = draft?.id || '';
    picker.onchange = () => {
      const next = drafts.find(item => item.id === picker.value);
      if (!next) $('campForm').reset();
      document.querySelector('input[name=cmode][value=camp]').checked = true;
      showCampaignDraft(next);
    };
    if (draft) document.querySelector('input[name=cmode][value=camp]').checked = true;
    showCampaignDraft(draft);
  } catch (err) { showCampaignError(err.message); }
  finally { campBusy = false; campHint(); }
}
$('campForm').onsubmit = async e => {
  e.preventDefault();
  if (campBusy) return;
  const mode = cmode(), i = $('campName'), name = i.value.trim();
  const review = reviewDraft && campaignDraft;
  showCampaignError(); campBusy = true; campHint();
  try {
    if (mode === 'talk') {
      const topic = $('talkTopic').value.trim();
      if (!live.on) { callMeeting(); closeDlg(); return; }
      if (topic.length < 4) { $('talkTopic').focus(); throw new Error(l('Mövzunu bir cümlə ilə yazın', 'Write the topic in a sentence')); }
      await live.discuss(topic);
      $('talkTopic').value = '';
      toast(l(`${leadName()} müzakirəni açdı`, `${leadName()} opened the discussion`));
      closeDlg(); openYekun($('btnOut'));
      return;
    }
    if (mode === 'team') {
      if (!live.on) throw new Error('Komanda işi server qoşulu olanda işləyir');
      if (!name) { i.focus(); return; }
      await live.team(name);
    } else if (!live.on) {
      startCampaign(name || 'Kampaniya');
    } else if (!review) {
      const brief = Object.fromEntries(Object.keys(briefLabels).map(key => [key, $('campForm').elements[key].value]));
      const plan = [...$('campPlan').querySelectorAll('[data-stage]:checked')].map(input =>
        ({ key: input.dataset.stage, agentId: $('campPlan').querySelector(`[data-assignee="${CSS.escape(input.dataset.stage)}"]`).value }));
      showCampaignDraft(await live.saveCampaign(brief, campaignDraft, { plan, pauseForReview: $('campForm').elements.pauseForReview.checked }));
      return;
    } else {
      const accepted = $('campAcceptMissing')?.checked ? review.missing.map(p => p.stage) : [];
      await live.approveCampaign(review, accepted);
      $('campForm').reset();
      showCampaignDraft(null, false);
    }
    i.value = ''; closeDlg(); select(null); setRight(true);
  } catch (err) {
    if (mode === 'camp' && err.status === 409) {
      const draft = (await live.campaigns().catch(() => [])).find(c => c.status === 'draft' && c.id === campaignDraft?.id);
      if (draft) showCampaignDraft(draft, false);
    }
    showCampaignError(err.message);
  } finally { campBusy = false; campHint(); }
};
// Yekun otağı: üç bölmə. «Yekunlar» bütün böyük işləri (rəhbərin böldüyü iş, müzakirə, kampaniya) bir kart siyahısında
// göstərir: kim apardı, kim qatıldı, nə vəziyyətdədir və yekun sənəd. Sənədlər və şəkillər əvvəlki kimidir.
// Bölmə seçimi pəncərə bağlananda da yadda qalır.
const OUT_TABS = ['yekun', 'docs', 'imgs'];
let outTab = 'yekun';
function setOutTab(t) {
  outTab = t;
  $('outDlg').querySelectorAll('[data-otab]').forEach(b => { const on = b.dataset.otab === t; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; });
  $('outYekun').hidden = t !== 'yekun'; $('outItems').hidden = t !== 'docs'; $('outImgs').hidden = t !== 'imgs';
  if (t === 'imgs') showGallery($('outImgs'));
  if (t === 'yekun') renderYekun();
  if (t === 'docs') renderOutDocs();
}
const YEKUN_STATE = { running: 'run', waiting: 'wait', done: 'ok', partial: 'part', failed: 'bad' };
let yekunBusy = false, yekunAgain = false, yekunT = null;
async function renderYekun() {
  const box = $('outYekun');
  if (!live.on) { box.innerHTML = `<div class="empty">${l('Server qoşulu deyil.', 'The server is not connected.')}</div>`; $('yekunSum').textContent = ''; return; }
  if (yekunBusy) { yekunAgain = true; return; }
  yekunBusy = true;
  if (!box.children.length) box.innerHTML = `<div class="empty">${loadingLabel}</div>`;
  try {
    const items = buildYekun(await live.yekunSources(), { nameOf: id => byId(id)?.def.name || id, en: officeLocale() === 'en', leadId: leadAgent()?.id });
    const c = yekunCounts(items);
    $('yekunSum').textContent = [c.waiting && l(`${c.waiting} təsdiq gözləyir`, `${c.waiting} waiting for you`), c.running && l(`${c.running} gedir`, `${c.running} in progress`),
      c.ready && l(`${c.ready} hazırdır`, `${c.ready} ready`)].filter(Boolean).join(' · ');
    const keep = document.activeElement?.dataset?.yk;
    box.innerHTML = items.length ? items.slice(0, 30).map(it => `<article class="yk-card yk-${YEKUN_STATE[it.state] || 'run'}">
      <div class="yk-h"><span class="chip">${esc(it.kindLabel)}</span><b class="yk-t">${esc(it.title)}</b><span class="yk-st">${esc(it.statusLabel)}</span></div>
      <p class="small muted yk-who">${l('Aparan', 'Led by')}: <b>${esc(it.lead)}</b>${it.people.length ? ` · ${l('Qatılanlar', 'With')}: ${esc(it.people.join(', '))}` : ''}${it.at ? ` · <time datetime="${new Date(it.at).toISOString()}">${ago(it.at)}</time>` : ''}</p>
      ${it.note ? `<p class="small yk-note">${esc(it.note)}</p>` : ''}
      ${it.parts.length ? `<details class="yk-parts"><summary class="small">${l(`Hissələr (${it.parts.length})`, `Parts (${it.parts.length})`)}</summary><ul>${it.parts.map(p => `<li class="small"><span>${esc(p.who)}</span> · ${p.file ? `<a href="#" data-file="${esc(p.file)}" data-title="${esc(p.title)}">${esc(p.title || l('aç', 'open'))}</a>` : `<span class="muted">${esc(p.title)}</span>`}</li>`).join('')}</ul></details>` : ''}
      <div class="yk-a">${it.file ? `<button type="button" class="btn sm primary" data-yk="open:${esc(it.key)}" data-file="${esc(it.file)}" data-title="${esc(it.title)}">${l('Yekunu aç', 'Open the outcome')}</button>` : ''}
        ${it.action?.type === 'cancel-talk' ? `<button type="button" class="btn sm" data-yk="cancel:${esc(it.action.id)}">${l('Müzakirəni dayandır', 'Stop the discussion')}</button>` : ''}
        ${it.action?.type === 'retry-team' ? `<button type="button" class="btn sm" data-yk="retry:${esc(it.action.id)}">${l('Rəhbər yenidən bölsün', 'Have the lead redo it')}</button>` : ''}</div>
    </article>`).join('')
      : `<div class="empty">${l('Hələ yekun yoxdur. «Rəhbər» düyməsi ilə işi bölün və ya müzakirə açın, nəticə burada toplanacaq.', 'No outcomes yet. Use Lead to split work or start a discussion, and the results will gather here.')}</div>`;
    if (keep) box.querySelector(`[data-yk="${CSS.escape(keep)}"]`)?.focus({ preventScroll: true });
  } catch { box.innerHTML = `<div class="empty">${l('Yekunlar açılmadı.', 'Could not load the outcomes.')}</div>`; }
  finally {
    yekunBusy = false;
    if (yekunAgain) { yekunAgain = false; yekunSoon(); }
  }
}
// Canlı hadisələrdə otaq açıqdırsa yekunlar təzələnir (çox hadisə gəlsə də saniyədə bir dəfə).
function yekunSoon() {
  clearTimeout(yekunT);
  yekunT = setTimeout(() => { if ($('outDlg').open && outTab === 'yekun') renderYekun(); }, 800);
}
for (const t of ['team', 'campaign', 'campaign-v2', 'discussion']) live.sub(t, ev => { if (ev.phase !== 'delta' && ev.phase !== 'message') yekunSoon(); });
$('outYekun').addEventListener('click', async e => {
  const b = e.target.closest('[data-yk]'); if (!b) return;
  const [act, id] = b.dataset.yk.split(/:(.*)/s);
  if (act === 'open') return; // data-file ümumi açıcı ilə açılır
  b.disabled = true;
  try {
    if (act === 'cancel') { await live.cancelDiscussion(id); toast(l('Müzakirə dayandırıldı', 'Discussion stopped')); }
    if (act === 'retry') { await live.retryTeam(id); toast(l(`${leadName()} işi yenidən bölür`, `${leadName()} is splitting the work again`)); }
  } catch (err) { toast(err.message || l('Alınmadı', 'Failed')); b.disabled = false; }
  yekunSoon();
});
const campaignResultTitle = o => o.name ? `${o.status === 'partial' ? 'Yarımçıq kampaniya' : 'Kampaniya'} · ${o.name}` : '';
$('outDlg').querySelectorAll('[data-otab]').forEach(b => (b.onclick = () => setOutTab(b.dataset.otab)));
$('outTabDocs').parentElement.onkeydown = e => {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
  const i = OUT_TABS.indexOf(outTab), n = OUT_TABS[(i + (e.key === 'ArrowRight' ? 1 : OUT_TABS.length - 1)) % OUT_TABS.length];
  e.preventDefault(); setOutTab(n); $({ yekun: 'outTabYekun', docs: 'outTabDocs', imgs: 'outTabImgs' }[n]).focus();
};
function openYekun(opener) {
  openDialog($('outDlg'), opener); syncNav();
  setOutTab('yekun');
}
$('btnOut').onclick = e => { openDialog($('outDlg'), e.currentTarget); syncNav(); setOutTab(outTab); };
async function renderOutDocs() {
  const box = $('outItems');
  if (!live.on) { box.innerHTML = '<div class="empty">Server qoşulu deyil.</div>'; return; }
  box.innerHTML = '<div class="empty">Yüklənir…</div>';
  try {
    const list = await fetch('/api/outputs').then(r => r.json());
    box.innerHTML = list.length ? list.map(o => `<button type="button" data-file="${esc(o.f)}" data-title="${esc(campaignResultTitle(o) || o.f.split('/').pop())}"><span>${esc(campaignResultTitle(o) || o.f.replace(/^(tapsiriqlar|kampaniyalar)\//, ''))}</span><span>${new Date(o.t).toLocaleString('az-AZ', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span></button>`).join('')
      : '<div class="empty">Hələ nəticə yoxdur. Kiməsə tapşırıq verin və ya kampaniya başladın.</div>';
  } catch { box.innerHTML = '<div class="empty">Siyahı açılmadı.</div>'; }
}
/* ---------------- Komanda Mərkəzi: indi nə gedir, nə qədər xərcləndi, nə pozuldu, nə baş verdi ----------------
   Məlumat yalnız oxunur: /api/center və /api/log. Açıq olanda canlı hadisələrdən (500 ms gecikmə ilə) və hər 10 san-dən təzələnir. */
const SRC = { task: 'Tapşırıqlar', chat: 'Söhbət', social: 'Ulduzgram', plan: 'Komanda planı', docs: 'Ortaq qovluq' };
const TST = { planning: 'bölünür', running: 'işlənir', merging: 'birləşdirilir', done: 'hazırdır', partial: 'yarımçıqdır', interrupted: 'kəsilib', error: 'alınmadı' };
const PST = { running: 'işləyir', done: 'hazırdır', error: 'alınmadı', waiting: 'gözləyir' };
const WHO = { team: 'Komanda', campaign: 'Kampaniya', feedback: 'Siz', chat: 'Siz', talk: 'Ofis', drive: 'Drive', order: 'Ofis', staff: 'Heyət', idea: 'Ofis' };
// Tanınmayan işçi id-si ekranda xam görünməsin (məs. çıxarılmış və ya birjadan gələn işçi).
const nameOf = id => byId(id)?.def.name || (id ? 'Keçmiş işçi' : '');
let ccType = '', ccSeq = 0, ccSoonT = null, ccPoll = null, ccTick = null, ccPrev = null;
const ccOpen = () => $('ccDlg').open;
const dayMs = d => { const [y, m, dd] = String(d).split('-').map(Number); return new Date(y, m - 1, dd).getTime(); };

// Server hadisələrinin (server.mjs emit) hamısı üçün Azərbaycanca ifadə. Tanınmayan növ və ya mərhələ xam id kimi yox,
// ümumi ifadə ilə görünür.
const EV_PHRASES = {
  job: { start: 'tapşırığa başladı', execution: 'tapşırığı icraya götürdü', done: 'tapşırığı bitirdi', error: 'tapşırığı bacarmadı' },
  team: { start: 'işi qəbul etdi', plan: 'işi hissələrə böldü', merging: 'hissələri birləşdirir', done: 'işi hazırdır', partial: 'işi yarımçıq bitirdi', interrupted: 'işi yarımçıq qaldı', error: 'işi alınmadı' },
  campaign: { start: 'başladı', rejoin: 'davam edir', running: 'gedir', 'step-start': 'addıma başladı', 'step-done': 'addımı bitirdi', 'step-retry': 'addımı yenidən sınayır',
    review: 'təsdiqinizi gözləyir', paused: 'dayandırıldı', cancelled: 'ləğv edildi', interrupted: 'yarımçıq qaldı', done: 'bitdi', partial: 'yarımçıq bitdi', error: 'dayandı' },
  staff: { hire: 'işə götürüldü', fire: 'işdən çıxarıldı', market: 'başqa şirkətə keçdi', resign: 'istefa ərizəsi yazdı', kept: 'işdə qaldı' },
  order: { started: 'göstərişinizi icraya götürdü', confirm: 'göstərişinizi təsdiqinizə verdi', answer: 'soruşulana cavab verdi', invalid: 'göstərişi başa düşmədi',
    'not-lead': 'bu göstəriş üçün səlahiyyəti yoxdur', 'not-hired': 'göstərişi ötürə bilmədi: işçi ofisdə deyil', none: 'göstərişi qeyd etdi', error: 'göstərişi icra edə bilmədi' },
  idea: { new: 'Rəhbərə təklif yazdı' },
};
const EV_FALLBACK = { job: 'tapşırıqda yenilik', team: 'komanda işində yenilik', campaign: 'kampaniyada yenilik', staff: 'heyətdə dəyişiklik', order: 'göstərişdə yenilik', idea: 'təklifdə yenilik' };
function evPhrase(e) {
  if (e.type === 'team' && e.again && e.phase === 'merging') return 'yekunu yenidən birləşdirir';
  if (e.type === 'team' && e.again && e.phase === 'done') return 'yekunu yenilədi';
  if (e.type === 'campaign' && e.phase === 'step-done' && e.skipped) return 'mərhələ buraxıldı';
  if (e.type === 'feedback') return e.verdict === 'ok' ? 'işi bəyəndiniz' : 'işi geri qaytardınız';
  if (e.type === 'chat') return 'sizdən mesaj aldı';
  if (e.type === 'talk') return 'söhbəti';
  if (e.type === 'drive') return e.kind === 'sheet' ? 'cədvəl yaradıldı' : 'sənəd yaradıldı';
  return EV_PHRASES[e.type]?.[e.phase] || EV_FALLBACK[e.type] || 'ofisdə hadisə';
}
// Zaman xəttində göstərilməyən xidməti hadisələr: əhval yenilənməsi (staff, mərhələsiz) və axın parçaları.
const evShown = e => !(e.type === 'staff' && !e.phase) && e.phase !== 'delta';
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
    ${run.length ? `<ul class="cc-list">${run.map(j => {
      const execution = j.execution;
      const detail = execution ? [{ claude: 'Claude', codex: 'ChatGPT', gemini: 'Gemini' }[execution.provider],
        { text: 'mətn', research: 'veb araşdırması', computer: 'kompüter', demo: 'demo' }[execution.mode]].filter(Boolean).join(' · ') : '';
      return `<li><span class="cc-b"><b>${esc(nameOf(j.agentId))}</b> <span class="muted">${esc(j.text)}${detail ? ` · ${esc(detail)}` : ''}</span></span>${j.since ? `<span class="mono small" data-since="${j.since}">${dur(Date.now() - j.since)}</span>` : ''}</li>`;
    }).join('')}</ul>` : '<p class="empty cc-gap">Hazırda işləyən tapşırıq yoxdur.</p>'}
    ${tm.map(t => `<div class="cc-team"><div class="cc-th"><b>${esc(t.text)}</b><span class="chip">${TST[t.status] || esc(t.status)}</span></div>
      <div class="cc-parts"><span class="small muted">${esc(nameOf(t.lead))}:</span>${(t.parts || []).map(p => `<span class="chip st-${esc(p.status)}">${esc(nameOf(p.agentId))} · ${PST[p.status] || esc(p.status)}</span>`).join('') || '<span class="small muted">plan hazırlanır</span>'}</div></div>`).join('')}`;
}

function ccBar(label, used, lim, env, hitMsg) {
  const on = lim > 0, pct = on ? Math.min(100, used / lim * 100) : 0, hit = on && used >= lim, warn = on && !hit && pct >= 80;
  return `<div class="cc-meter${hit ? ' hit' : warn ? ' warn' : ''}"><div class="cc-mh"><b>${label}</b><span class="mono">${usd(used)}${on ? ` / ${usd(lim)}` : ''}</span></div>
    ${on ? `<div class="cc-bar" role="progressbar" aria-label="${label}" aria-valuemin="0" aria-valuemax="${lim}" aria-valuenow="${Math.min(used, lim)}" aria-valuetext="${usd(used)} / ${usd(lim)}"><i style="width:${pct}%"></i></div>` : ''}
    <p class="small ${hit ? 'cc-hit' : 'muted'}">${hit ? hitMsg : on ? `Gündəlik limitin ${Math.round(pct)}%-i işlənib.` : `Limit söndürülüb (${env}).`}</p></div>`;
}
const usageCount = value => new Intl.NumberFormat(document.documentElement.lang || 'az').format(value);
function usagePanel(usage = []) {
  const rows = [...usage].sort((a, b) => {
    const comparable = row => row.pricedCalls === row.calls && row.calls ? row.averageUsd : Infinity;
    return comparable(a) - comparable(b) || b.calls - a.calls;
  });
  const amount = value => value == null ? '—' : esc(usd(value));
  return rows.length ? `<h4 class="cc-sub">${l('İşçi üzrə son 30 gün', 'Last 30 days by agent')}</h4>
    <p class="small muted">${l('Orta xərc qiyməti məlum olan çağırışlardan hesablanır. Qiymət tam görünəndə müqayisə edilir.', 'The mean uses calls with a reported price. Agents with complete price coverage are ordered by it.')}</p>
    <ul class="agent-usage">${rows.map(row => `<li><div><b>${esc(nameOf(row.agentId))}</b><strong>${amount(row.averageUsd)} <small>${l('/ çağırış', '/ call')}</small></strong></div>
      <div class="small muted">${l('Qiyməti məlum', 'Priced')}: ${row.pricedCalls}/${row.calls} · ${l('Məlum cəm', 'Known total')}: ${amount(row.usd)}</div>
      <div class="small muted">${row.tokenCalls ? `${l('Giriş', 'Input')} ${usageCount(row.inputTokens)} · ${l('Çıxış', 'Output')} ${usageCount(row.outputTokens)} · ${l('Keş', 'Cache')} ${usageCount(row.cacheReadTokens)} (${row.tokenCalls}/${row.calls})` : l('Token ölçüsü yoxdur', 'Token counts unavailable')}</div></li>`).join('')}</ul>` : '';
}
function ccCost(c) {
  const { used, limits, today, recent, reservations, callsUsed, callLimits, agents } = c.cost, demo = live.mode !== 'live';
  const spent = today.total || today.calls || recent.some(d => d.total || d.calls);
  if (demo && !spent && !agents?.length) { $('ccCost').innerHTML = `<p class="cc-demo">Demo rejimində xərc qeyd olunmur: cavablar nümunədir. Canlı rejimdə burada bu günkü xərc, limitlər və son 7 gün görünəcək.</p>`; return; }
  const ag = Object.entries(today.byAgent || {}), so = Object.entries(today.bySource || {});
  const tbl = (head, rows) => rows.length ? `<table class="cc-tbl"><thead><tr><th scope="col">${head}</th><th scope="col">Xərc</th></tr></thead><tbody>${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="mono">${usd(v)}</td></tr>`).join('')}</tbody></table>` : '';
  const max = Math.max(...recent.map(d => d.total), 0), today0 = dayKey(Date.now());
  const quota = pool => `${callsUsed?.[pool] || 0}${callLimits?.[pool] > 0 ? ` / ${callLimits[pool]}` : ''}${reservations?.[pool]?.calls ? ` (${reservations[pool].calls} icrada)` : ''}`;
  const pendingUsd = (reservations?.work?.usd || 0) + (reservations?.social?.usd || 0);
  $('ccCost').innerHTML = `${ccBar('Təxmini iş xərci, bu gün', used.work, limits.work, 'COST_DAILY_USD', 'Limit dolub: yeni işlər qəbul olunmur.')}
    ${ccBar('Ulduzgram kvotası, bu gün', used.social, limits.social, 'SOCIAL_BUDGET_USD', 'Limit dolub: Ulduzgram yeni sorğu göndərmir, şablon mətnə keçir.')}
    <p class="small cc-gap">Bu gün cəmi <b>${usd(today.total)}</b> · iş çağırışları ${quota('work')} · sosial çağırışlar ${quota('social')}.</p>
    ${pendingUsd > 0 ? `<p class="small muted">Gedən Claude çağırışlarına ${usd(pendingUsd)} təxmini büdcə ayrılıb.</p>` : ''}
    ${today.unknown > 0 ? `<p class="small muted">${today.unknown} çağırışın qiyməti naməlumdur. Onlar çağırış sayına daxildir.</p>` : ''}
    ${usagePanel(agents)}
    <div class="cc-two">${tbl('İşçi', ag.slice(0, 6).map(([k, v]) => [nameOf(k), v]))}${tbl('Mənbə', so.map(([k, v]) => [SRC[k] || k, v]))}</div>
    ${recent.length ? `<h4 class="cc-sub">Son 7 gün, yalnız qeydi olan günlər</h4><ul class="cc-days">${recent.slice().reverse().map(d => `<li><span>${d.day === today0 ? 'Bu gün' : dayLabel(dayMs(d.day)).slice(0, 5)}</span><span class="cc-spark" aria-hidden="true"><i style="width:${max ? Math.max(d.total ? 2 : 0, d.total / max * 100) : 0}%"></i></span><span class="mono">${usd(d.total)}</span><span class="small muted">${d.calls} çağ.</span></li>`).join('')}</ul>` : ''}`;
}
function ccErr(c) {
  const list = c.errors || [], now = Date.now();
  $('ccErr').innerHTML = list.length ? `<ul class="cc-list">${list.map(e => `<li class="bad"><span class="cc-b"><b>${esc(nameOf(e.agentId) || WHO[e.type] || 'Ofis')}</b> ${esc(evPhrase(e))}${e.text ? ` <span class="muted">“${esc(e.text)}”</span>` : ''}<br><span class="cc-errtx">${esc(e.error)}</span></span><span class="mono small muted">${dayKey(e.t) === dayKey(now) ? '' : dayLabel(e.t, now).slice(0, 5) + ' '}${hm(e.t)}</span></li>`).join('')}</ul>`
    : '<p class="empty">Qeydə alınmış xəta yoxdur.</p>';
}
function ccTimeline(list) {
  list = list.filter(evShown);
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
  // Mərkəz açılanda arxada başqa panel qalmasın (idarəetmə, bina menyusu, yan panellər).
  setManagement(false); setSceneMenu(false); setLeft(false); setRight(false);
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
$('btnBook').onclick = e => openBook('xos', e.currentTarget);
/* ---------------- Ulduzgram ofisin içində ----------------
   Lent ayrıca pəncərədə yox, tam hündürlüklü vərəqdə açılır (telefonda tam ekran, geri düyməsi ilə). Məzmunu sosial.js çəkir
   (mountUlduzgram), vərəq bağlananda 5 saniyəlik yenilənmə dayanır. Ulduzgram-a aparan bütün linklər (məs. araşdırma qeydi) buranı açır. */
document.body.insertAdjacentHTML('beforeend', `<dialog class="dlg social-dlg" id="socialDlg" aria-labelledby="socialH">
  <div class="hd"><button class="btn social-back" type="button" data-close>${icon('arrowl', 18)}<span>${l('Ofisə qayıt', 'Back to office')}</span></button>
    <h3 id="socialH">Ulduzgram</h3><span data-ug-sim></span></div>
  <nav class="ug-nav social-nav" data-ug-nav aria-label="${l('Ulduzgram bölmələri', 'Ulduzgram sections')}"><button type="button" data-v="feed" aria-pressed="true">${l('Lent', 'Feed')}</button><button type="button" data-v="chat" aria-pressed="false">${l('Yazışma', 'Messages')}</button><button type="button" data-v="report" aria-pressed="false">${l('Hesabat', 'Report')}</button></nav>
  <div class="bd social-body" data-ug-view tabindex="-1"></div></dialog>`);
initDialog($('socialDlg'));
let ugram = null;
async function openSocial(postId = '', opener = document.activeElement) {
  closeAllDialogs(); setSceneMenu(false); setManagement(false); setLeft(false);
  if (right.classList.contains('open') && !selected) setRight(false);
  openDialog($('socialDlg'), opener);
  syncNav();
  try {
    ugram ||= (await import('../sosial.js')).mountUlduzgram($('socialDlg'));
    if ($('socialDlg').open) ugram.show(postId);
  } catch { $('socialDlg').querySelector('[data-ug-view]').innerHTML = `<div class="empty">${l('Ulduzgram açılmadı.', 'Ulduzgram did not open.')}</div>`; }
}
$('socialDlg').addEventListener('dlgclose', () => { ugram?.stop(); syncNav(); });
for (const id of ['outDlg', 'campDlg']) $(id).addEventListener('dlgclose', syncNav);
$('btnSocial').onclick = e => openSocial('', e.currentTarget);
document.addEventListener('click', e => {
  const a = e.target.closest?.('a[href^="/sosial.html"]');
  if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  openSocial((a.hash || '').replace(/^#post-/, ''), a);
});
// Adlar əvvəlcədən görünür; düymə onları gizlədir (seçilmiş və yaxındakı işçinin adı yenə görünür).
$('btnNames').onclick = e => {
  const hidden = document.body.classList.toggle('hide-names');
  e.currentTarget.classList.toggle('on', !hidden);
  e.currentTarget.setAttribute('aria-pressed', String(!hidden));
};
$('btnCam').onclick = () => {
  updateWalkMode(false);
  viewIdx = (viewIdx + 1) % VIEWS.length;
  const { p, t } = buildingCamera();
  const target = new THREE.Vector3(...t);
  const offset = VIEWS[viewIdx];
  const radius = buildingView() === 'office' ? STAGE.dist[STAGE.cur] : target.distanceTo(new THREE.Vector3(...p));
  const position = offset ? new THREE.Vector3(...offset).multiplyScalar(radius).add(target) : new THREE.Vector3(...p);
  follow = false;
  tweenCam(position, target);
};
$('btnFit').onclick = () => {
  updateWalkMode(false);
  enterFloor(buildingView());
  focusScene();
};
$('btnQuickWalk').onclick = toggleWalk;
$('btnFull').onclick = $('btnQuickFull').onclick = toggleFullscreen;
$('btnZoomIn').onclick = () => zoomScene(0.76);
$('btnZoomOut').onclick = () => zoomScene(1 / 0.76);
document.addEventListener('fullscreenchange', syncFullscreen);
document.body.dataset.floor = buildingView();
// Klaviatura: J/K və [ ] işçini dəyişir (3D səhnənin köməkçisi window.selectNextPerson varsa), Esc bağlayır, ? kitabı açır.
const selectStep = d => { if (typeof window.selectNextPerson !== 'function') return false; window.selectNextPerson(d); return true; };
function keepDrawerFocus(event) {
  const drawer = document.querySelector('#sceneMenu:not([hidden]),#officeManage:not([hidden]),#left.open,#right.open');
  if (!drawer) return;
  const focusable = [...drawer.querySelectorAll('button,[href],input,textarea,select,summary,[tabindex]')]
    .filter(el => el.tabIndex >= 0 && !el.disabled && el.getClientRects().length);
  if (!focusable.length) return;
  const first = focusable[0], last = focusable.at(-1), current = document.activeElement;
  if (!drawer.contains(current) || current === (event.shiftKey ? first : last)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus({ preventScroll: true });
  }
}
addEventListener('keydown', e => {
  const el = document.activeElement, typing = !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);
  if (e.key === 'Escape') {
    if (document.querySelector('dialog[open]')) return; // yerli dialoq özü bağlanır
    if (!$('officeManage').hidden) { setManagement(false); focusScene(); return; }
    if (!$('sceneMenu').hidden) { setSceneMenu(false); focusScene(); return; }
    if (typing) { el.blur(); return; }
    if (closeScenePanels()) focusScene();
    else if (immersiveMode) toggleFullscreen();
    else if (isWalking()) toggleWalk();
    return;
  }
  if (e.key === 'Tab' && mobile() && !document.querySelector('dialog[open]')) { keepDrawerFocus(e); return; }
  if (e.ctrlKey || e.metaKey || e.altKey || typing || document.querySelector('dialog[open]')) return;
  const onPage = el === document.body || el?.tagName === 'CANVAS';
  // Kamera: WASD/QE hər yerdə (yazı sahəsi və dialoq yuxarıda istisna olunub), oxlar yalnız səhnə fokusdadırsa (siyahılar oxla gəzilir).
  const cameraLetter = /^Key[WASDQE]$/.test(e.code) && !el?.closest?.('[role=tablist],[role=listbox],[role=menu],[role=radiogroup]');
  if ((onPage || cameraLetter) && handleWalkKey(e)) return;
  if (e.key === 'Enter' && onPage && nearAgent && !selected) { e.preventDefault(); select(nearAgent, true); }
  else if (e.key.toLowerCase() === 'b') { e.preventDefault(); if ($('sceneMenu').hidden) setSceneMenu(true); else { setSceneMenu(false); focusScene(); } }
  else if (e.key.toLowerCase() === 'm') { e.preventDefault(); if ($('officeManage').hidden) setManagement(true); else { setManagement(false); focusScene(); } }
  else if (onPage && e.key.toLowerCase() === 'v') { e.preventDefault(); if (!e.repeat) toggleWalk(); }
  else if (onPage && e.key.toLowerCase() === 'f') { e.preventDefault(); if (!e.repeat) toggleFullscreen(); }
  else if (onPage && (e.key === '+' || e.key === '=' || e.key === '-')) { e.preventDefault(); zoomScene(e.key === '-' ? 1 / 0.76 : 0.76); }
  else if (e.key === 'j' || e.key === 'J' || e.key === ']') { if (selectStep(1)) e.preventDefault(); }
  else if (e.key === 'k' || e.key === 'K' || e.key === '[') { if (selectStep(-1)) e.preventDefault(); }
  else if (e.key === '?') { e.preventDefault(); openBook('rehber', el); }
});

hooks.log = log; hooks.toast = toast;
renderOffice();

/* ---------------- yuxarı zolaq: şirkətin adı, loqo, canlı/demo vəziyyəti, yeniləmə nişanı ---------------- */
$('barName').textContent = WORLD.company;
$('officeBar').setAttribute('aria-label', WORLD.company);
if (LOOK.logo) {
  const img = new Image(); img.alt = ''; img.decoding = 'async';
  img.onload = () => { $('barLogo').replaceChildren(img); $('barLogo').classList.add('has-logo'); };
  img.src = '/api/setup/logo';
}
$('barLogo').textContent = (String(WORLD.company).trim()[0] || 'U').toLocaleUpperCase('az');
const paintBarMode = () => {
  const src = $('liveBadge'), dst = $('barMode'); if (!src) return;
  dst.className = src.className; dst.title = src.title || '';
  dst.querySelector('span').textContent = src.textContent.trim();
};
new MutationObserver(paintBarMode).observe($('liveBadge'), { attributes: true, childList: true, subtree: true });
paintBarMode();

/* ---------------- telefon: klaviatura və dönmə ----------------
   iOS-da klaviatura açılanda layout dəyişmir, yalnız visualViewport kiçilir: --kb fərqi vərəqi klaviaturanın üstünə qaldırır.
   Android-də viewport meta (interactive-widget=resizes-content) səhifəni özü kiçildir. Yazarkən alt zolaq gizlənir. */
const vv = window.visualViewport;
function syncKeyboard() {
  const kb = vv ? Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop)) : 0;
  document.documentElement.style.setProperty('--kb', kb + 'px');
  queueSheetShift();
}
vv?.addEventListener('resize', syncKeyboard); vv?.addEventListener('scroll', syncKeyboard);
const typingField = el => !!el?.matches?.('input:not([type=checkbox]):not([type=radio]):not([type=range]),textarea,select') && !!el.closest('#left,#right,#officeManage,#sceneMenu');
document.addEventListener('focusin', e => { if (mobile() && typingField(e.target)) { document.body.classList.add('typing'); syncKeyboard(); } });
document.addEventListener('focusout', () => setTimeout(() => { if (!typingField(document.activeElement)) { document.body.classList.remove('typing'); syncKeyboard(); } }, 60));
// Ekran dönəndə (və ya pəncərə ölçüsü kəskin dəyişəndə) ümumi görünüş yenidən kadrlanır ki, ofis eni doldursun.
let lastShape = innerWidth > innerHeight, refitT = null;
addEventListener('resize', () => {
  clearTimeout(refitT);
  refitT = setTimeout(() => {
    const shape = innerWidth > innerHeight;
    if (shape === lastShape) return;
    lastShape = shape;
    if (!mobile() || isWalking() || selected || follow) return;
    const { p, t } = buildingCamera();
    tweenCam(new THREE.Vector3(...p), new THREE.Vector3(...t), 0.6);
  }, 180);
});

// Hər kadr: kamera keçidi və ya seçilmiş personajı izləmə.
export function stepCamera(rdt) {
  if (isWalking()) { selRingFollow(); return; }
  if (camAnim) {
    camAnim.t += rdt / camAnim.dur; const e = 1 - Math.pow(1 - Math.min(1, camAnim.t), 3);
    camera.position.lerpVectors(camAnim.fp, camAnim.tp, e); controls.target.lerpVectors(camAnim.ft, camAnim.tt, e);
    if (camAnim.t >= 1) camAnim = null;
  } else if (follow && selected) {
    const want = new THREE.Vector3(selected.pos.x, (selected.pos.y || 0) + 1, selected.pos.z).add(followOffset), d = want.sub(controls.target).multiplyScalar(Math.min(1, rdt * 3));
    controls.target.add(d); camera.position.add(d);
  }
  selRingFollow();
}

// Ofisdə boş yerə klik: seçimi götür və personaj panelini bağla.
export function closeScenePanels() {
  const open = !$('officeManage').hidden || !$('sceneMenu').hidden || $('left').classList.contains('open') || right.classList.contains('open');
  if (!open && !selected) return false;
  if (selected) select(null);
  setSceneMenu(false); setManagement(false); setLeft(false); setRight(false);
  return open;
}

let controlsHintTimeout;
export function revealSceneControls(withHint = false) {
  const hint = $('sceneHint');
  hint.textContent = isWalking()
    ? (matchMedia('(pointer:coarse)').matches
      ? l('Ekrandakı oxlarla gəzin. Ətrafa baxmaq üçün boş sahəni sürüşdürün.', 'Move with the on-screen arrows. Drag an empty area to look around.')
      : l('Ox düymələri və ya WASD ilə gəzin, Q/E ilə dönün. Ətrafa baxmaq üçün ekranı sürüşdürün.', 'Move with the arrows or WASD, turn with Q/E. Drag to look around.'))
    : matchMedia('(pointer:coarse)').matches
      ? l('Bölmələr aşağıdakı paneldədir. Mərtəbələr soldadır, idarəetmə sağda.', 'Sections are in the bar below. Floors are on the left, management on the right.')
      : l('WASD və ya oxlarla kameranı sürüşdürün, Q/E ilə fırladın. Bölmələr aşağıdakı paneldədir.', 'Move the camera with WASD or the arrows, rotate with Q/E. Sections are in the bar below.');
  document.body.classList.add('reveal-scene-controls');
  hint.hidden = !withHint || (mobile() && !isWalking());
  clearTimeout(controlsHintTimeout);
  controlsHintTimeout = setTimeout(() => { document.body.classList.remove('reveal-scene-controls'); hint.hidden = true; }, withHint ? 3600 : 2300);
}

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
  const ST = { planning: 'bölünür', running: 'işlənir', merging: 'birləşdirilir', done: 'hazırdır', partial: 'yarımçıqdır', interrupted: 'kəsilib', error: 'alınmadı' };
  el.innerHTML = `<h3 class="lab">Komanda işləri</h3>` + list.map(t => `<div class="team-card">
      <div class="tc-h"><b>${esc(t.text)}</b><span class="stg">${ST[t.status] || t.status}</span></div>
      ${(t.parts || []).map(p => `<div class="tc-p"><span>${esc(byId(p.agentId)?.def.name || p.agentId)}</span><span class="muted">${esc(p.task)}${p.status === 'error' ? ` · ${esc(p.error || 'alınmadı')}` : ''}</span>${p.file ? `<a href="#" data-file="${esc(p.file)}" data-title="${esc(p.task)}">aç</a>` : ''}</div>`).join('')}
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
  for (const [id, base] of [['btnCenter', centerLabel], ['dLog', l('Jurnal və iş izi', 'Journal and activity')], ['dMore', l('Daha çox', 'More')], ['mLog', l('Jurnal', 'Journal')]]) {
    const b = $(id); if (!b) continue;
    let nb = b.querySelector('.nbadge');
    if (!n) { nb?.remove(); b.removeAttribute('aria-label'); if (id === 'btnCenter') b.setAttribute('aria-label', base); continue; }
    if (!nb) { nb = document.createElement('span'); nb.className = 'nbadge'; nb.setAttribute('aria-hidden', 'true'); b.appendChild(nb); }
    nb.textContent = n > 9 ? '9+' : n;
    b.setAttribute('aria-label', l(`${base}, ${n} cavabsız təklif`, `${base}, ${n} unresolved suggestions`));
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
  if (['done', 'partial'].includes(ev.phase)) trailSoon();
  const t = teamsView.get(ev.teamId) || { id: ev.teamId, text: ev.text, lead: ev.lead, status: 'planning', parts: [], at: Date.now() };
  if (ev.parts) t.parts = ev.parts;
  t.status = { start: 'planning', plan: 'running', merging: 'merging', done: 'done', partial: 'partial', error: 'error' }[ev.phase] || t.status;
  if (ev.file) t.file = ev.file; if (ev.error) t.error = ev.error;
  teamsView.set(t.id, t);
  const lead = byId(ev.lead);
  if (ev.phase === 'plan') log(lead, `komanda işini böldü: ${ev.parts.map(p => esc(byId(p.agentId)?.def.name || p.agentId)).join(', ')}`);
  if (ev.phase === 'merging' && ev.again) log(lead, `yenilənmiş hissəyə görə yekunu yenidən birləşdirir: “${esc(ev.text)}”`);
  if (ev.phase === 'done') { log(lead, ev.again ? `yekunu yenilədi: “${esc(ev.text)}”` : `komanda işini birləşdirdi: “${esc(ev.text)}”`); toast(ev.again ? 'Komanda işinin yekunu yeniləndi' : 'Komanda işi hazırdır'); }
  if (ev.phase === 'partial') toast('Komanda işi yarımçıqdır. Hazırlanmayan hissələr yekunda qeyd olunub.');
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

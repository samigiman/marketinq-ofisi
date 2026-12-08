// Başlanğıc, klik və əsas dövr.
// Ofisin saatı Bakı vaxtındadır. applyTime (kit.js) eyni saatla işığı, səmanı və lampaları idarə edir.
// Xaricə açılan: window.selectNextPerson(dir) (agents.js selectNext), window.playTalk(ev) (söhbəti əl ilə oynatmaq);
// sazlama üçün window.__setTime(dəq|null) saatı dondurur.
import { snapAndSend } from './snap.js';
import { THREE, renderer, labelRenderer, scene, camera, controls, applyTime, REDUCED } from './kit.js';
import { screenMeshes, updateOffice, updateWallCutaway } from './office.js';
import { setNicatLevel } from './nicat-corner.js';
import { buildingHitboxes, buildingView, updateBuildingCutaway } from './building.js';
import { AGENTS, timers, hitboxes, initStaff, syncStaff, arrive, leave, byId, setMoods, selectNext, updateBlobs, playTalk, setOfficeShift } from './agents.js';
import { flush, loadAll } from './monitors.js';
import { updateCat, catHit, meow } from './cat.js';
import { drawDash } from './kpi.js';
import { drawKanban, camp, followCampaign, finishCampaign, rememberCampaign, resumeLink } from './scenarios.js';
import { select, closeScenePanels, enterFloor, revealSceneControls, selected, log, toast, refreshPanels, updateNear, stepCamera, openComputer, renderTeam, studyEvent, focusNicatCorner } from './ui.js';
import { esc, clock } from './util.js';
import { officeTimeAt } from './office-time.js';
import { WORLD, START_STAFF } from '../team.js';
import { live } from '../live.js';
import { officeText as l } from './locale.js';
import { isWalking, stepWalking } from './scene-navigation.js';
import { mountOfficeAudio, updateOfficeAudio, playOfficeChime, officeStaffSound } from './office-audio.js';
import { openBook, bookSeen } from '../book.js';
import { updateCampus } from './campus.js';
import './campus-panel.js'; // «Tikinti»: yeni məkanlar (öz dünyası)

let holdMin = null, clockOffset = 0, nightShiftEnabled = false, lastSecond = -1;
function tickClock(immediate = false) {
  const now = Date.now() + clockOffset;
  const second = Math.floor(now / 1000);
  if (!immediate && lastSecond === second) return;
  lastSecond = second;
  const local = officeTimeAt(now, nightShiftEnabled);
  clock.min = holdMin ?? local.minute;
  setOfficeShift(local.shift, clock.min >= 21 * 60 || clock.min < 6 * 60);
  applyTime(clock.min);
}

let lifeRequest = 0, lifeRevision = 0;
const activityRevisions = new Map();
async function refreshOfficeLife() {
  const request = ++lifeRequest, started = Date.now(), revision = lifeRevision;
  try {
    const response = await fetch('/api/office-life', { cache: 'no-store' });
    if (!response.ok) return;
    const state = await response.json();
    if (request !== lifeRequest) return;
    if (Number.isFinite(state.now)) clockOffset = state.now - (started + Date.now()) / 2;
    nightShiftEnabled = !!state.config?.enabled && !!state.config?.overnight;
    tickClock(true);
    for (const a of AGENTS) {
      // Daha köhnə GET cavabı SSE ilə gələn yeni fəaliyyəti əvəz etməsin.
      if ((activityRevisions.get(a.id) || 0) > revision) continue;
      const entry = state.activities?.[a.id];
      a.setActivity('office', entry?.status === 'running' ? entry : null);
    }
  } catch {
    // Server cavab verənədək saat kompüterin Bakı vaxtından istifadə edir.
  }
}

live.sub('office-life', ({ phase, activity }) => {
  if (phase === 'config' || !activity) { refreshOfficeLife(); return; }
  const agent = byId(activity.agentId);
  if (!agent) return;
  activityRevisions.set(agent.id, ++lifeRevision);
  if (phase === 'running') agent.setActivity('office', activity);
  else agent.setActivity('office', null, activity.id);
});
live.sub('hello', event => {
  for (const a of AGENTS) {
    const job = (event.jobs || []).find(item => item.agentId === a.id && item.status === 'running');
    a.setActivity('job', job && { id: job.jobId, kind: 'work', title: job.text });
  }
  refreshOfficeLife();
});

/* ---------------- klik: personaj və ya monitor ---------------- */
const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
function pick3d(e) {
  const r = renderer.domElement.getBoundingClientRect();
  mouse.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(mouse, camera);
  const officeItems = buildingView() === 'office' ? [...screenMeshes, catHit] : [];
  const visibleAgents = hitboxes.filter(mesh => mesh.userData.agent?.group.visible);
  const hit = ray.intersectObjects([...buildingHitboxes(), ...officeItems, ...visibleAgents], false)[0];
  if (!hit) return null;
  if (hit.object.userData.floorView) return { floor: hit.object.userData.floorView };
  if (hit.object === catHit) return { cat: true };
  if (hit.object.userData.agent) return { agent: hit.object.userData.agent };
  return { agent: AGENTS.find(a => a.id === hit.object.userData.agentId), screen: true };
}
let downAt = null;
renderer.domElement.addEventListener('pointerdown', e => {
  downAt = e.isPrimary && e.button === 0 ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null;
});
renderer.domElement.addEventListener('pointercancel', () => { downAt = null; });
renderer.domElement.addEventListener('pointerup', e => {
  if (downAt?.id !== e.pointerId) return;
  downAt = null;
  if (e.button !== 0) return;
  const h = pick3d(e);
  if (!h) { if (!closeScenePanels() || e.pointerType === 'touch') revealSceneControls(); return; }
  if (h.floor) { enterFloor(h.floor); return; }
  if (h.cat) { meow(); return; }
  // Nicatın bədəninə klik: guşəyə yaxınlaş və kiçik kartı göstər. Monitor hələ də kompüteri açır.
  if (h.agent?.id === 'seo' && !h.screen) { focusNicatCorner(); return; }
  select(h.agent, true);
  if (h.screen) openComputer(h.agent);
});
let hoverT = 0;
renderer.domElement.addEventListener('pointermove', e => {
  if (downAt?.id === e.pointerId && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 5) downAt = null;
  if (e.pointerType === 'touch') return;
  const now = performance.now(); if (now - hoverT < 60) return; hoverT = now;
  renderer.domElement.style.cursor = pick3d(e) ? 'pointer' : 'grab';
});

/* ---------------- başlanğıc ---------------- */
drawDash(); drawKanban(true);
tickClock(true);
initStaff(START_STAFF); renderTeam();
enterFloor('office');
for (const a of AGENTS) if (a.hired) a.startLife();
log(null, l(`${esc(WORLD.company)} · Bakı vaxtı`, `${esc(WORLD.company)} · Baku time`));
live.sub('campaign', ev => {
  const { phase, campaignId, name, from } = ev;
  if (['done', 'partial', 'error', 'paused', 'review', 'cancelled'].includes(phase)) { finishCampaign(ev); return; }
  if (!['start', 'rejoin'].includes(phase) || camp.cur?.id === campaignId) return;
  camp.cur = null;
  if (phase === 'rejoin') log(null, `<b>«${esc(name)}»</b> kampaniyası gedir, ${from + 1}-ci addımdan izləyirik`);
  else if (from === 0) log(null, `<b>«${esc(name)}»</b> kampaniyasının icrası başladı`);
  followCampaign(campaignId, name, from, ev.camp?.plan);
});
live.init().then(async () => {
  if (live.mode === 'live') log(null, 'Canlı rejim: tapşırıqlar personajların kompüterində real agentlə gedir.');
  else if (live.mode === 'mock') log(null, 'Demo rejim: server işləyir, cavablar nümunədir.');
  if (!live.on) return;
  loadAll();
  const st = await live.staff().catch(() => null);
  if (st) { syncStaff(st.hired); setMoods(st.mood); renderTeam(st); }
  // əhval zamanla dəyişir (sakitləşir): hərdən yenilə
  setInterval(async () => { const s2 = await live.staff().catch(() => null); if (s2) { setMoods(s2.mood); renderTeam(s2); } }, 45000);
  const last = (await live.campaigns().catch(() => [])).find(c => ['partial', 'done', 'interrupted', 'error', 'paused', 'review', 'cancelled'].includes(c.status));
  if (last && !camp.last) rememberCampaign(last);
  if (last && ['interrupted', 'error'].includes(last.status))
    log(null, `<b>«${esc(last.name)}»</b> ${last.steps.length}/${last.total} addımda yarımçıq qalıb. ${resumeLink(last.id, last.name)}`);
});
// sosial şəbəkədə aktivlik: boş olan personaj bir az telefona baxır
live.sub('social', ({ kind, agentId, post }) => {
  if (kind === 'post' && post) setTimeout(() => snapAndSend(post), 1800);
  const a = byId(agentId); if (!a?.hired || a.mode !== 'free') return;
  const t = { post: l('Ulduzgram-da paylaşdı', 'Posted on Ulduzgram'), comment: l('Şərh yazdı', 'Left a comment'),
    like: l('Paylaşımı bəyəndi', 'Liked a post'), message: l('Mesaj göndərdi', 'Sent a message') }[kind];
  if (!t) return;
  a.showSocial(t);
});
// ofis daxili söhbət (server): iki nəfər yaxınlaşır, replikalar balonlarla növbə ilə gedir (agents.js playTalk)
live.sub('talk', ev => playTalk(ev));
// söhbət cavabı bitdi (server cavabın sonunda göndərir): yumşaq bildiriş səsi
live.sub('chat', () => playOfficeChime('reply'));
live.sub('job', ({ phase, jobId, agentId, text }) => {
  const a = byId(agentId);
  if (phase === 'start') a?.setActivity('job', { id: jobId, kind: 'work', title: text });
  if (phase === 'done') playOfficeChime('done');
  if (!a || !['done', 'error'].includes(phase)) return;
  const next = [...live.jobs].find(([id, job]) => id !== jobId && !job.done && job.agentId === agentId);
  a.setActivity('job', next ? { id: next[0], kind: 'work', title: next[1].text } : null, jobId);
});
window.playTalk = playTalk;
// işə götürmə / çıxarma / istefa (başqa pəncərədən də gələ bilər)
live.sub('staff', ({ phase, agentId, back, mood, resigned }) => {
  const a = byId(agentId); if (!a) return;
  setMoods(mood);
  officeStaffSound(phase, a); // giriş qapısının zəngi: gələndə dərhal, gedəndə qapıdan çıxanda
  if (phase === 'hire') { arrive(a, back); log(a, back ? 'yenidən işə götürüldü' : `işə götürüldü: ${esc(a.def.role)}`); }
  if (phase === 'fire') { if (selected?.id === a.id) closeScenePanels(); leave(a); log(a, resigned ? 'öz istəyi ilə işdən çıxdı' : 'işdən çıxarıldı'); }
  // istefa: ərizə yazıldı / saxlanıldı (siyahı renderTeam ilə yenilənir: ui.js «İstefa ərizələri»)
  if (phase === 'resign') { log(a, 'istefa ərizəsi yazdı'); toast(`${a.def.name} istefa ərizəsi yazdı`); }
  if (phase === 'kept') log(a, 'qaldı: ərizəsi geri götürüldü');
  renderTeam();
});
// öyrənmə: boş işçi öz kompüterində oxuyur, sonda yeni bacarıq jurnala düşür (panel: ui.js «Bacarıqlar»)
live.sub('study', ev => {
  const a = byId(ev.agentId);
  studyEvent(ev);
  if (!a) return;
  if (ev.phase === 'start') {
    log(a, `öyrənməyə başladı: ${esc(ev.topic)}`);
    a.setActivity('study', { id: ev.topic, kind: 'research', title: ev.topic });
  }
  if (ev.phase === 'done' || ev.phase === 'error') a.setActivity('study', null, ev.topic);
  if (ev.phase === 'done' && ev.skill) {
    const lv = `${ev.skill.name} (səviyyə ${+ev.skill.level || 1}/5)`;
    const what = ev.skill?.fresh === false ? 'bacarığı artdı' : 'yeni bacarıq';
    log(a, `${what}: ${esc(lv)}`); toast(`${a.def.name}: ${what}, ${lv}`);
  }
  if (ev.phase === 'error') log(a, `<span class="muted">öyrənmə alınmadı: ${esc(ev.error || '')}</span>`);
});

/* ---------------- dövr ---------------- */
const clk = new THREE.Clock();
let uiT = 0, kanT = 0, nearT = 0;
window.selectNextPerson = selectNext;
const lightPreviews = [
  { button: document.getElementById('btnDay'), minute: 12 * 60, floor: 'office' },
  { button: document.getElementById('btnNight'), minute: 23 * 60, floor: 'rest' },
];
window.__nicatLevel = setNicatLevel;
window.__setTime = minute => {
  holdMin = Number.isFinite(minute) ? ((minute % 1440) + 1440) % 1440 : null;
  for (const preview of lightPreviews) preview.button.setAttribute('aria-pressed', String(holdMin === preview.minute));
  tickClock(true);
};
for (const { button, minute, floor } of lightPreviews) {
  button.onclick = () => {
    window.__setTime(holdMin === minute ? null : minute);
    enterFloor(holdMin === null ? 'office' : floor);
    renderer.domElement.focus({ preventScroll: true });
  };
}
// boş vəziyyətdə (giriş, kamera hərəkəti yoxdur) ~30 kadr/san; gizli vərəqədə dayanır
let lastInput = performance.now(), lastFrame = 0;
const poke = () => { lastInput = performance.now(); };
for (const ev of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'touchstart']) window.addEventListener(ev, poke, { passive: true });
controls.addEventListener('change', poke);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { clk.getDelta(); tickClock(true); poke(); if (live.on) refreshOfficeLife(); }
});
setTimeout(() => {
  const loading = document.getElementById('loading'); loading.style.opacity = 0;
  setTimeout(() => loading.remove(), 400);
}, 150);
// İlk açılışda ofisin kitabı özü açılır (sonra ? düyməsi və ya İdarəetmə → Ayarlar → Ofisin kitabı ilə).
if (!bookSeen()) setTimeout(() => { if (!document.querySelector('dialog[open]')) openBook('xos'); }, 900);

function animate() {
  requestAnimationFrame(animate);
  if (document.hidden) return;
  const nowMs = performance.now();
  if (nowMs - lastInput > 4000 && nowMs - lastFrame < 30) return; // boş vəziyyət: 30 kadr/san (dt yığılır, getDelta aşağıda)
  lastFrame = nowMs;
  const rdt = Math.min(clk.getDelta(), 0.1), dt = rdt; // ofis real vaxtda yaşayır
  tickClock();
  for (const tm of timers) {
    tm.t -= dt;
    if (tm.t <= 0) { timers.delete(tm); if (tm.agent && tm.agent.progTimer === tm) tm.agent.progTimer = null; tm.res(); }
  }
  for (const a of AGENTS) if (a.inScene) a.update(dt);
  updateCat(dt); updateOffice(rdt); updateBlobs(); updateCampus(rdt);
  stepWalking(rdt);
  stepCamera(REDUCED.on ? 1e6 : rdt); // hərəkət azaldılıbsa kamera keçidi bir kadrda tamamlanır
  nearT += rdt; if (nearT > 0.25) { nearT = 0; updateNear(); }
  uiT += rdt; if (uiT > 0.4) { uiT = 0; refreshPanels(); document.body.classList.toggle('far', camera.position.distanceTo(controls.target) > 44); }
  kanT += rdt; if (kanT > 1.5) { kanT = 0; drawKanban(); }
  const view = buildingView();
  flush(AGENTS, view);
  updateOfficeAudio(rdt, { camera, target: controls.target, agents: AGENTS, view, night: clock.min >= 21 * 60 || clock.min < 6 * 60 });
  if (!isWalking()) controls.update();
  updateWallCutaway(camera.position);
  updateBuildingCutaway(camera.position);
  renderer.render(scene, camera);
  labelRenderer.render(scene, camera);
}
mountOfficeAudio();
animate();

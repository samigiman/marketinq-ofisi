// Başlanğıc, klik və əsas dövr.
// Gün/gecə: clock.min (util.js) 09:00-dan 19:00-a real vaxtda gedir (1 saniyə = 1 dəqiqə), sonra 19:00 → növbəti gün 09:00
// arası hamar "gecə" keçidi (≈40 san, hərəkət azaldılıbsa dərhal gecə kadrı) və applyTime (kit.js) işığı, səmanı, lampaları idarə edir.
// Xaricə açılan: window.selectNextPerson(dir) (agents.js selectNext), window.playTalk(ev) (söhbəti əl ilə oynatmaq);
// sazlama üçün window.__setTime(dəq|null) saatı dondurur.
import { snapAndSend } from './snap.js';
import { THREE, renderer, labelRenderer, scene, camera, controls, applyTime, REDUCED } from './kit.js';
import { screenMeshes, updateOffice } from './office.js';
import { AGENTS, timers, hitboxes, initStaff, syncStaff, arrive, leave, byId, setMoods, selectNext, updateBlobs, playTalk, tickTalk, heard } from './agents.js';
import { flush, loadAll } from './monitors.js';
import { updateCat, catHit, meow } from './cat.js';
import { drawDash } from './kpi.js';
import { drawKanban, callMeeting, meeting, camp, followCampaign, finishCampaign, rememberCampaign, resumeLink } from './scenarios.js';
import { select, deselect, selected, log, toast, refreshPanels, updateNear, stepCamera, openComputer, renderTeam, studyEvent } from './ui.js';
import { rand, pick, esc, clock } from './util.js';
import { WORLD, START_STAFF } from '../team.js';
import { live } from '../live.js';
import { openBook, bookSeen } from '../book.js';

/* ---------------- klik: personaj və ya monitor ---------------- */
const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
function pick3d(e) {
  const r = renderer.domElement.getBoundingClientRect();
  mouse.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(mouse, camera);
  const hit = ray.intersectObjects([...hitboxes, ...screenMeshes, catHit], false)[0];
  if (!hit) return null;
  if (hit.object === catHit) return { cat: true };
  if (hit.object.userData.agent) return { agent: hit.object.userData.agent };
  return { agent: AGENTS.find(a => a.id === hit.object.userData.agentId), screen: true };
}
let downAt = null;
renderer.domElement.addEventListener('pointerdown', e => { downAt = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', e => {
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5) return;
  const h = pick3d(e);
  if (!h) { deselect(); return; }
  if (h.cat) { meow(); return; }
  select(h.agent, true);
  if (h.screen) openComputer(h.agent);
});
let hoverT = 0;
renderer.domElement.addEventListener('pointermove', e => {
  const now = performance.now(); if (now - hoverT < 60) return; hoverT = now;
  renderer.domElement.style.cursor = pick3d(e) ? 'pointer' : 'grab';
});

/* ---------------- başlanğıc ---------------- */
drawDash(); drawKanban(true);
initStaff(START_STAFF); renderTeam();
for (const a of AGENTS.filter(a => a.hired)) {
  a.run(async () => {
    a.task = pick(a.def.tasks); a.status = 'work'; a.anim = 'type'; a.say(a.task);
    await a.sleep(rand(2, 14), true);
  }, 'free');
}
log(null, `Saat 09:00. ${esc(WORLD.company)} açıldı, komanda masalarına keçir.`);
live.sub('campaign', ev => {
  const { phase, campaignId, name, from } = ev;
  if (['done', 'partial', 'error'].includes(phase)) { finishCampaign(ev); return; }
  if (!['start', 'rejoin'].includes(phase) || camp.cur?.id === campaignId) return;
  camp.cur = null;
  if (phase === 'rejoin') log(null, `<b>«${esc(name)}»</b> kampaniyası gedir, ${from + 1}-ci addımdan izləyirik`);
  else if (from === 0) log(null, `<b>«${esc(name)}»</b> kampaniyasının icrası başladı`);
  followCampaign(campaignId, name, from);
});
live.init().then(async () => {
  if (live.mode === 'live') log(null, 'Canlı rejim: tapşırıqlar personajların kompüterində real agentlə gedir.');
  else if (live.mode === 'mock') log(null, 'Demo rejim: server işləyir, model çağırılmır.');
  if (!live.on) return;
  loadAll();
  const st = await live.staff().catch(() => null);
  if (st) { syncStaff(st.hired); setMoods(st.mood); renderTeam(st); }
  // əhval zamanla dəyişir (sakitləşir): hərdən yenilə
  setInterval(async () => { const s2 = await live.staff().catch(() => null); if (s2) { setMoods(s2.mood); renderTeam(s2); } }, 45000);
  const last = (await live.campaigns().catch(() => [])).find(c => ['partial', 'done', 'interrupted', 'error'].includes(c.status));
  if (last && !camp.last) rememberCampaign(last);
  if (last && ['interrupted', 'error'].includes(last.status))
    log(null, `<b>«${esc(last.name)}»</b> ${last.steps.length}/${last.total} addımda yarımçıq qalıb. ${resumeLink(last.id, last.name)}`);
});
if (!bookSeen()) setTimeout(() => openBook('xos'), 900);
// sosial şəbəkədə aktivlik: boş olan personaj bir az telefona baxır
live.sub('social', ({ kind, agentId, post }) => {
  if (kind === 'post' && post) { setTimeout(() => snapAndSend(post), 1800); heard('post', agentId, post.text); } // telefonu çıxarıb çəkir; balonlar üçün yadda qalır
  const a = byId(agentId); if (!a?.hired || a.mode !== 'free') return;
  const t = { post: 'Ulduzgram-da post paylaşdı', comment: 'Ulduzgram-da şərh yazdı', like: 'Ulduzgram-a baxır', message: 'Ulduz Chat-da yazışır' }[kind];
  if (!t) return;
  a.run(async () => { a.status = 'break'; a.anim = 'phone'; a.say(t); await a.sleep(kind === 'like' ? 3 : 6); }, 'free');
});
// ofis daxili söhbət (server): iki nəfər yaxınlaşır, replikalar balonlarla növbə ilə gedir (agents.js playTalk)
live.sub('talk', ev => playTalk(ev));
// real tapşırıq: kiçik görüşlərdə və həmkarın masasına gedəndə balonda bu görünür (agents.js REAL)
live.sub('job', ev => { if (ev.phase === 'start' && !ev.merge) heard('job', ev.agentId, ev.text); });
window.playTalk = playTalk;
// işə götürmə / çıxarma / istefa (başqa pəncərədən də gələ bilər)
live.sub('staff', ({ phase, agentId, back, mood, resigned }) => {
  const a = byId(agentId); if (!a) return;
  setMoods(mood);
  if (phase === 'hire') { arrive(a, back); log(a, back ? 'yenidən işə götürüldü' : `işə götürüldü: ${esc(a.def.role)}`); }
  if (phase === 'fire') { if (selected?.id === a.id) deselect(); leave(a); log(a, resigned ? 'öz istəyi ilə işdən çıxdı' : 'işdən çıxarıldı'); }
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
    if (a.hired && a.mode === 'free') a.run(async () => { a.status = 'work'; a.anim = 'type'; a.say(`${ev.topic} haqqında oxuyur`); await a.sleep(9); }, 'free');
  }
  if (ev.phase === 'done' && ev.skill) {
    const lv = `${ev.skill.name} (səviyyə ${+ev.skill.level || 1}/5)`;
    const what = ev.skill?.fresh === false ? 'bacarığı artdı' : 'yeni bacarıq';
    log(a, `${what}: ${esc(lv)}`); toast(`${a.def.name}: ${what}, ${lv}`);
  }
  if (ev.phase === 'error') log(a, `<span class="muted">öyrənmə alınmadı: ${esc(ev.error || '')}</span>`);
});

/* ---------------- dövr ---------------- */
const clk = new THREE.Clock();
let uiT = 0, kanT = 0, nextMeet = 55, simT = 0, nearT = 0;
const DAY_END = 19 * 60, NEXT_MORNING = 33 * 60, NIGHT_SEC = 40;
let nightT = -1, holdMin = null;
window.selectNextPerson = selectNext;
window.__setTime = m => { holdMin = m; if (m != null) { clock.min = m; nightT = -1; } };
function tickClock(dt) {
  if (holdMin != null) { clock.min = holdMin; return; }
  if (nightT < 0) {
    clock.min += dt;
    if (clock.min >= DAY_END) { clock.min = DAY_END; nightT = 0; log(null, 'Saat 19:00, iş günü bitdi. Növbəti səhər hamı yenidən masasındadır.'); }
    return;
  }
  nightT += dt;
  const red = REDUCED.on, u = Math.min(1, nightT / (red ? 12 : NIGHT_SEC));
  const e = red ? (u < 1 ? 0.3 : 1) : u * u * (3 - 2 * u); // hərəkət azaldılıbsa saatın sürətlə fırlanması yoxdur: gecə kadrı
  clock.min = DAY_END + e * (NEXT_MORNING - DAY_END);
  if (u >= 1) { clock.min = 9 * 60; nightT = -1; }
}
// boş vəziyyətdə (giriş, kamera hərəkəti yoxdur) ~30 kadr/san; gizli vərəqədə dayanır
let lastInput = performance.now(), lastFrame = 0;
const poke = () => { lastInput = performance.now(); };
for (const ev of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'touchstart']) window.addEventListener(ev, poke, { passive: true });
controls.addEventListener('change', poke);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { clk.getDelta(); poke(); } });
setTimeout(() => { const l = document.getElementById('loading'); l.style.opacity = 0; setTimeout(() => l.remove(), 400); }, 150);

function animate() {
  requestAnimationFrame(animate);
  if (document.hidden) return;
  const nowMs = performance.now();
  if (nowMs - lastInput > 4000 && nowMs - lastFrame < 30) return; // boş vəziyyət: 30 kadr/san (dt yığılır, getDelta aşağıda)
  lastFrame = nowMs;
  const rdt = Math.min(clk.getDelta(), 0.1), dt = rdt; // ofis real vaxtda yaşayır
  simT += dt; tickClock(dt); applyTime(clock.min);
  for (const tm of timers) {
    tm.t -= dt;
    if (tm.t <= 0) { timers.delete(tm); if (tm.agent && tm.agent.progTimer === tm) tm.agent.progTimer = null; tm.res(); }
  }
  for (const a of AGENTS) if (a.hired || a.group.visible) a.update(dt);
  updateCat(dt); updateOffice(rdt); updateBlobs(); tickTalk(dt);
  if (simT > nextMeet) { nextMeet = simT + rand(140, 200); if (!meeting && !camp.cur) callMeeting(); }
  stepCamera(REDUCED.on ? 1e6 : rdt); // hərəkət azaldılıbsa kamera keçidi bir kadrda tamamlanır
  nearT += rdt; if (nearT > 0.25) { nearT = 0; updateNear(); }
  uiT += rdt; if (uiT > 0.4) { uiT = 0; refreshPanels(); document.body.classList.toggle('far', camera.position.distanceTo(controls.target) > 44); }
  kanT += rdt; if (kanT > 1.5) { kanT = 0; drawKanban(); }
  flush();
  controls.update();
  renderer.render(scene, camera);
  labelRenderer.render(scene, camera);
}
animate();

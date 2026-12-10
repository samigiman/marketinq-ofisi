import * as THREE from 'three';
import { WORLD } from '../team.js';
import { live } from '../live.js';
import { openBook, bookSeen } from '../book.js';
import {
  pick,
  rand,
  esc,
  renderer,
  labelRenderer,
  scene,
  camera,
  controls,
  updateCamera,
} from './scene.js';
import {
  tickKPI,
  drawDash,
  drawKanban,
  setKanbanData,
  setKpiData,
} from './office.js';
import {
  AGENTS,
  byId,
  hitboxes,
  initAgents,
  updateAgents,
  tickTimers,
  callMeeting,
  isMeetingActive,
  isDiscussionActive,
  syncCampaignAgents,
  syncRosterAgents,
  syncDiscussionAgents,
  syncResearchAgent,
  syncConsultAgents,
} from './agent.js';
import {
  initUI,
  select,
  refreshPanels,
  updateNear,
  updateSelectionRing,
  log,
  toast,
  clockStr,
  advanceClock,
  getSimSpeed,
  getSelectedAgent,
  isLocalCampaignActive,
  renderPipe,
  refreshWorkCenter,
  refreshUsageUI,
  refreshWorkspaceUI,
  refreshAgentSheet,
  runAgentJobAnimation,
  rebuildTeamList,
  refreshMarketModal,
  refreshSettingsModal,
  refreshDiscussBar,
  refreshLearningUI,
  fileLink,
} from './ui.js';

/* ============================================================
   AGENTLƏR VƏ İNTERFEYS İNİSİALİZASİYASI
============================================================ */
initAgents({
  onSelect: select,
  onLog: log,
  clockStr,
  onDoneItem: () => drawKanban(false, AGENTS),
});

initUI();
drawDash();
drawKanban(true, AGENTS);

for (const a of AGENTS) {
  a.run(async () => {
    a.task = pick(a.def.tasks);
    a.status = 'work';
    a.anim = 'type';
    a.say(`${a.def.emoji} ${a.task}`);
    await a.sleep(rand(2, 14), true);
  }, 'free');
}

log(null, `🛗 ${esc(WORLD.lift)}in qapısı açıldı — komanda masalarına keçdi. Bayırdakı həyat qapının o tayında qaldı.`);

/* ============================================================
   CANLI SSE HADİSƏLƏRİNİN BAĞLANMASI
============================================================ */
function boostKpi() {
  for (let k = 0; k < 4; k++) tickKPI(1);
}

function handleCampaignDone(camp) {
  const name = camp?.name || camp?.brief?.name || 'Kampaniya';
  const file = camp?.file || camp?.finalFile;
  const link = file ? ' ' + fileLink(file, `Kampaniya: ${name}`) : '';
  log(null, `🎉 <b>«${esc(name)}»</b> hazırdır!${link}`);
  toast(`🎉 «${name}» kampaniyası hazırdır!`);
}

function syncCampaignState() {
  syncCampaignAgents({
    campaignState: live.camp,
    onLog: log,
    onToast: toast,
    onKpiBoost: boostKpi,
    onDone: handleCampaignDone,
  });
  renderPipe();
}

live.sub('snapshot', (ev) => {
  const activeDefs = Array.isArray(ev.roster) ? ev.roster : ev.roster?.active;
  if (Array.isArray(activeDefs)) {
    syncRosterAgents(activeDefs);
    if (getSelectedAgent() && !byId(getSelectedAgent().id)) {
      select(null);
    }
  }
  if (ev.kpi) setKpiData(ev.kpi);
  if (Array.isArray(ev.kanban) || Array.isArray(ev.tasks)) {
    setKanbanData(ev.kanban || ev.tasks);
  }
  for (const job of live.jobs.values()) {
    if (!job.done && job.status === 'running') {
      const a = byId(job.agentId);
      if (a) runAgentJobAnimation(a, job.jobId, job.text);
    }
  }
  if (live.camp) syncCampaignState();
  else renderPipe();
  if (ev.activeDiscussion) {
    syncDiscussionAgents({
      phase: ev.activeDiscussion.status === 'running' ? 'start' : ev.activeDiscussion.status,
      discussion: ev.activeDiscussion,
    });
  }
  refreshDiscussBar();
  refreshLearningUI();
  refreshMarketModal();
  refreshSettingsModal();
  refreshWorkspaceUI();
  refreshUsageUI();
  refreshWorkCenter();
  refreshAgentSheet();
  drawKanban(true, AGENTS);
});

live.sub('job', ({ phase, jobId, agentId, text, file, error, job }) => {
  const a = byId(agentId);
  if (a) {
    if (phase === 'start') {
      runAgentJobAnimation(a, jobId, text);
    } else if (phase === 'done') {
      a.completed(text || job?.text || 'Tapşırıq', true, file);
      a.flash('✅ Hazırdır!', 2.5);
    } else if (phase === 'error') {
      log(a, `⚠️ “${esc(text || job?.text || '')}” alınmadı: ${esc(error || 'Xəta')}`);
      a.flash('⚠️ Xəta', 3);
    } else if (phase === 'cancelled') {
      log(a, `🛑 “${esc(text || job?.text || '')}” dayandırıldı`);
      a.flash('🛑 Dayandırıldı', 2.5);
    }
  }
  refreshAgentSheet();
  refreshWorkCenter();
  drawKanban(true, AGENTS);
});

live.sub('campaign', () => {
  syncCampaignState();
  refreshWorkCenter();
});

live.sub('kanban', () => {
  setKanbanData(live.kanban);
  refreshWorkCenter();
  refreshAgentSheet();
});

live.sub('kpi', (kpi) => {
  setKpiData(kpi);
  refreshWorkCenter();
});

live.sub('usage', () => {
  refreshUsageUI();
  refreshWorkCenter();
});

live.sub('workspace', () => {
  refreshWorkspaceUI();
  refreshWorkCenter();
  refreshAgentSheet();
});

live.sub('hello', () => {
  refreshAgentSheet();
});

live.sub('roster', (ev) => {
  const activeDefs = Array.isArray(ev.roster)
    ? ev.roster
    : (ev.roster?.active || ev.active || live.roster?.active);
  if (Array.isArray(activeDefs)) {
    const res = syncRosterAgents(activeDefs);
    if (getSelectedAgent() && !byId(getSelectedAgent().id)) {
      select(null);
    }
    rebuildTeamList();
    if (ev.phase === 'hired' && ev.agent) {
      log(null, `🎉 <b>${esc(ev.agent.name)}</b> (${esc(ev.agent.role || '')}) komandaya qoşuldu!`);
    } else if (ev.phase === 'fired' && ev.agent) {
      log(null, `🧳 <b>${esc(ev.agent.name)}</b> komandadan ayrıldı`);
    } else if (res.added.length) {
      res.added.forEach(a => log(a, 'komandaya qoşuldu 🎉'));
    }
  }
  drawKanban(true, AGENTS);
  refreshMarketModal();
  refreshAgentSheet();
});

live.sub('discussion', (ev) => {
  syncDiscussionAgents(ev);
  refreshDiscussBar(ev);
  if (ev.phase === 'start') {
    log(null, `🗣️ <b>«${esc(ev.discussion?.topic || 'Müzakirə')}»</b> müzakirəsi başladı`);
  } else if (ev.phase === 'done') {
    const f = ev.file || ev.discussion?.proposalFile;
    log(null, `📄 <b>Müzakirə bitdi:</b> «${esc(ev.discussion?.topic || '')}»${f ? ' ' + fileLink(f, 'Komanda Təklifi') : ''}`);
    toast('📄 Komanda təklifi hazırdır!');
    refreshAgentSheet();
    refreshWorkCenter();
  } else if (ev.phase === 'cancelled') {
    log(null, '🛑 Komanda müzakirəsi dayandırıldı');
  } else if (ev.phase === 'error') {
    log(null, `⚠️ Müzakirə xətası: ${esc(ev.error || 'Xəta')}`);
  }
});

live.sub('research', (ev) => {
  syncResearchAgent(ev);
  const a = byId(ev.agentId);
  if (ev.phase === 'start' && a) {
    log(a, `🔍 “${esc(ev.topic || '')}” mövzusunda araşdırmaya başladı`);
  } else if (ev.phase === 'done') {
    if (a) {
      a.completed(`🔍 ${ev.topic || 'Araşdırma'}`, false, ev.file);
      log(a, `🧠 “${esc(ev.topic || '')}” araşdırmasını tamamladı${ev.file ? ' ' + fileLink(ev.file, ev.topic) : ''}`);
    }
    toast('🧠 Araşdırma tamamlandı!');
    refreshAgentSheet();
    refreshWorkCenter();
  } else if ((ev.phase === 'error' || ev.phase === 'cancelled') && a) {
    log(a, ev.phase === 'cancelled' ? '🛑 Araşdırma dayandırıldı' : `⚠️ Araşdırma xətası: ${esc(ev.error || '')}`);
  }
});

live.sub('consult', (ev) => {
  syncConsultAgents(ev);
  const fromA = byId(ev.fromAgentId);
  const toA = byId(ev.toAgentId);
  if (ev.phase === 'start' && fromA && toA) {
    log(fromA, `🤝 <b>${esc(toA.def.name)}</b> ilə məsləhətləşir: “${esc((ev.question || '').slice(0, 70))}”`);
  } else if (ev.phase === 'done' && fromA && toA) {
    log(toA, `💡 <b>${esc(fromA.def.name)}</b> üçün məsləhət verdi ✅`);
    refreshAgentSheet();
  }
});

live.sub('learning', () => {
  refreshLearningUI();
  refreshAgentSheet();
});

live.sub('settings', () => {
  refreshSettingsModal();
  refreshAgentSheet();
  refreshLearningUI();
});

live.init().then(() => {
  if (live.mode === 'live') log(null, '🟢 Canlı rejim: tapşırıqlar real AI agentlərinə gedir');
  else if (live.mode === 'mock') log(null, '🟡 Demo rejim: server işləyir, AI provayderi demo rejimdədir');
});

/* ============================================================
   3D SEÇİM (RAYCAST)
============================================================ */
const ray = new THREE.Raycaster();
const mouse = new THREE.Vector2();
let downAt = null;
let hoverT = 0;

function pickAgent(e) {
  mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(mouse, camera);
  const hit = ray.intersectObjects(hitboxes, false)[0];
  return hit ? hit.object.userData.agent : null;
}

renderer.domElement.addEventListener('pointerdown', (e) => {
  downAt = [e.clientX, e.clientY];
});

renderer.domElement.addEventListener('pointerup', (e) => {
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5) return;
  const a = pickAgent(e);
  if (a) select(a, true);
  else if (getSelectedAgent()) select(null);
});

renderer.domElement.addEventListener('pointermove', (e) => {
  const now = performance.now();
  if (now - hoverT < 60) return;
  hoverT = now;
  renderer.domElement.style.cursor = pickAgent(e) ? 'pointer' : 'grab';
});

/* ============================================================
   BAŞLANĞIC EKRANI VƏ ƏSAS DÖVRƏ
============================================================ */
window.__appReady = true;
setTimeout(() => {
  const l = document.getElementById('loading');
  if (l) {
    l.style.opacity = 0;
    setTimeout(() => l.remove(), 500);
  }
}, 150);

setTimeout(() => {
  const h = document.getElementById('hint');
  if (h) h.style.opacity = 0;
}, 12000);

if (!bookSeen()) setTimeout(() => openBook('xos'), 900);

const clock = new THREE.Clock();
let uiT = 0;
let kpiT = 0;
let kanT = 0;
let nextMeet = 55;
let simT = 0;
let nearT = 0;

function animate() {
  requestAnimationFrame(animate);
  const rdt = Math.min(clock.getDelta(), 0.1);
  const dt = rdt * getSimSpeed();

  simT += dt;
  advanceClock(dt);
  tickTimers(dt);
  updateAgents(dt);

  if (simT > nextMeet) {
    nextMeet = simT + rand(140, 200);
    const campActive = isLocalCampaignActive() || Boolean(live.camp && ['running', 'waiting_approval'].includes(live.camp.status));
    const discActive = isDiscussionActive() || live.activeDiscussion?.status === 'running';
    if (!isMeetingActive() && !discActive && !campActive) {
      callMeeting({ getCampaignActive: () => campActive, log, toast });
    }
  }

  updateCamera(rdt, getSelectedAgent());
  updateSelectionRing();

  nearT += rdt;
  if (nearT > 0.25) {
    nearT = 0;
    updateNear();
  }

  uiT += rdt;
  if (uiT > 0.4) {
    uiT = 0;
    refreshPanels();
    document.body.classList.toggle('far', camera.position.distanceTo(controls.target) > 44);
  }

  kpiT += dt;
  if (kpiT > 2) {
    kpiT = 0;
    tickKPI();
  }

  kanT += rdt;
  if (kanT > 1.5) {
    kanT = 0;
    drawKanban(false, AGENTS);
  }

  controls.update();
  renderer.render(scene, camera);
  labelRenderer.render(scene, camera);
}

animate();

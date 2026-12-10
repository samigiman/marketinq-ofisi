import * as THREE from 'three';
import { DEPTS, TEAM, PIPE, PERSONAS, WORLD } from '../team.js';
import { live } from '../live.js';
import { openBook } from '../book.js';
import { renderMarkdown, escapeHtml } from './markdown.js';
import {
  PI,
  pick,
  rand,
  esc,
  scene,
  camera,
  controls,
  focusOn,
  cycleView,
  setFollow,
} from './scene.js';
import {
  STATUS,
  tickKPI,
  setKpiData,
  KPI,
} from './office.js';
import {
  AGENTS,
  byId,
  setSelectedAgent,
  callMeeting,
  sideSpot,
  gsleep,
} from './agent.js';

/* ============================================================
   DEFAULT ŞABLONLAR (OFFLINE EHTİYAT)
============================================================ */
const FALLBACK_TEMPLATES = [
  { id: 'full-launch', name: 'Tam 360° Kampaniya (24 nəfər · 6 dalğa)', description: 'Bütün 24 nəfərlik ofis heyətini 6 paralel dalğada səfərbər edən tam dövrəli kampaniya.' },
  { id: 'performance', name: 'Performans & Satış (10 nəfər · 4 dalğa)', description: 'Birbaşa satış, lead toplama, ödənişli trafik və ROAS optimallaşdırması.' },
  { id: 'smm-content', name: 'SMM & Viral Kontent (11 nəfər · 4 dalğa)', description: 'Reels, TikTok, audio trendlər, icma aktivliyi və influenser dalğası.' },
  { id: 'seo-growth', name: 'SEO & Orqanik Böyümə (8 nəfər · 4 dalğa)', description: 'Axtarış motorları, ekspert kontent, texniki UX və digital PR.' },
  { id: 'classic-13', name: 'Klassik 13 addım (ardıcıl)', description: 'İlk 13 addımlı klassik pipeline-ın ardıcıl icrası.' },
];

const GREET = ['👋 Salam, Rəhbər!', '😊 Oo, xoş gəldiniz!', '👋 Buyurun, Rəhbər!', '🥰 Sizi görməyə şadam!'];
const SUGG = [
  'Nə iş görürsən?',
  'Günün necə keçir?',
  'Liftə minməmişdən əvvəl nə xatırlayırsan?',
  'Kimlə işləməyi sevirsən?',
];

/* ============================================================
   DAXİLİ VƏZİYYƏT
============================================================ */
let simMin = 9 * 60;
let simSpeed = 1;
let selected = null;
let curTab = 'chat';
let nearAgent = null;
let lastHist = '';
let localCampaign = null;
let cachedTemplates = null;
let cachedOutputs = [];
let workCenterTab = 'files';
let wsEditingId = null;
let marketTab = 'market';
let discussBarHidden = false;
let discussBarExpanded = true;
let discussSelectedIds = new Set();
let compSelectedFolder = 'all';
let compPreviewFile = null; // { path, content }
const cachedDashboards = new Map(); // agentId -> dashboard

const rowEls = {};
const busyChat = new Set();
const chatControllers = new Map();
const selectedCtxFiles = new Map(); // agentId -> string[]
const CHATS = (() => {
  try { return JSON.parse(localStorage.getItem('ofis-chats') || '{}'); } catch { return {}; }
})();

const selRing = new THREE.Mesh(
  new THREE.RingGeometry(0.62, 0.78, 40),
  new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false }),
);
selRing.rotation.x = -PI / 2;
selRing.visible = false;
scene.add(selRing);

/* ============================================================
   ZAMAN, LENT, TOAST
============================================================ */
export function getSimSpeed() { return simSpeed; }
export function getSelectedAgent() { return selected; }
export function isLocalCampaignActive() { return Boolean(localCampaign); }

export function clockStr() {
  const m = Math.floor(simMin) % (24 * 60);
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
}

export function advanceClock(dt) {
  simMin += dt;
  if (simMin >= 19 * 60) {
    simMin = 9 * 60;
    log(null, `🌙 Növbə bitdi, ${esc(WORLD.lift)} aşağı düşdü… 🛗 Səhər oldu — hamı yenidən masasında, dünən axşamdan heç nə xatırlamır.`);
  }
}

export function fileLink(file, title) {
  return `<span class="flink" data-file="${esc(file)}" data-title="${esc(title)}">📄 bax</span>`;
}

export function log(agent, html) {
  const feedList = document.getElementById('feedList');
  if (!feedList) return;
  const d = document.createElement('div');
  d.innerHTML = `<span class="tm">${clockStr()}</span>` + (agent ? `${agent.def.emoji} <b>${esc(agent.def.name)}</b> ` : '') + html;
  feedList.prepend(d);
  while (feedList.children.length > 60) feedList.lastChild.remove();
}

let toastT;
export function toast(msg) {
  const t = document.getElementById('toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), 2600);
}

/* ============================================================
   SÖHBƏT KEŞİ VƏ KÖMƏKÇİLƏR
============================================================ */
function chatKey(agentId) {
  const wsId = live.activeWorkspace?.id || 'default';
  return `${wsId}:${agentId}`;
}

function getLocalChat(agentId) {
  return CHATS[chatKey(agentId)] || CHATS[agentId] || [];
}

function setLocalChat(agentId, list) {
  CHATS[chatKey(agentId)] = list.slice(-60);
  try { localStorage.setItem('ofis-chats', JSON.stringify(CHATS)); } catch {}
}

function rich(t) {
  return esc(t)
    .replace(/\*([^*\n]{1,120})\*/g, '<em>*$1*</em>')
    .replace(/_\(([^)]*)\)_/g, '<em>($1)</em>');
}

function activityOf(a) {
  return `${STATUS[a.status][0]} — ${a.task || a.bubbleText || 'masasında'}`;
}

function cleanChatForTask(text) {
  return String(text || '')
    .replace(/\*[^*\n]{1,120}\*/g, ' ')
    .replace(/[#_`>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 360);
}

/* ============================================================
   ÜST PANEL: WORKSPACE & XƏRC PİLL-LƏRİ
============================================================ */
export function refreshWorkspaceUI() {
  const pill = document.getElementById('wsPill');
  if (pill) {
    const ws = live.activeWorkspace;
    const label = ws?.name || ws?.company || 'Əsas iş sahəsi';
    pill.innerHTML = `🏢 <b>${escapeHtml(label)}</b>`;
    pill.title = ws?.company ? `Müştəri: ${ws.company} (dəyişmək üçün klikləyin)` : 'Müştəri / İş sahəsini idarə et';
  }
  const modal = document.getElementById('wsModal');
  if (modal && modal.classList.contains('show')) {
    renderWorkspaceModal();
  }
}

export function refreshUsageUI() {
  const pill = document.getElementById('usagePill');
  if (pill) {
    const cost = Number(live.usage?.totalCostUsd || 0);
    const inTok = Number(live.usage?.totalInputTokens || 0);
    const outTok = Number(live.usage?.totalOutputTokens || 0);
    pill.innerHTML = `💳 <b>$${cost.toFixed(4)}</b>`;
    pill.title = `Giriş: ${inTok.toLocaleString('en-US')} · Çıxış: ${outTok.toLocaleString('en-US')} token (${live.usage?.calls || 0} çağırış)`;
  }
}

/* ============================================================
   KOMANDA PANELİ VƏ POPUP İDARƏETMƏSİ
============================================================ */
export function rebuildTeamList() {
  const teamEl = document.getElementById('team');
  const countEl = document.getElementById('teamCount');
  if (!teamEl) return;
  for (const k of Object.keys(rowEls)) delete rowEls[k];
  teamEl.innerHTML = '';

  const deptCount = Object.keys(DEPTS).filter(k => AGENTS.some(ag => ag.def.dept === k)).length;
  if (countEl) countEl.textContent = `${AGENTS.length} nəfər · ${deptCount} şöbə`;

  const dashById = new Map();
  for (const [id, d] of cachedDashboards.entries()) dashById.set(id, d);
  for (const d of live.learningDashboard?.agents || []) {
    if (d?.agentId) dashById.set(d.agentId, d);
  }

  for (const [k, dp] of Object.entries(DEPTS)) {
    const deptAgents = AGENTS.filter(ag => ag.def.dept === k);
    if (!deptAgents.length) continue;

    const h = document.createElement('div');
    h.className = 'dept';
    h.innerHTML = `<span class="dot" style="background:${dp.color}"></span>${esc(dp.name)}`;
    teamEl.appendChild(h);

    for (const a of deptAgents) {
      const r = document.createElement('div');
      r.className = 'row' + (selected === a ? ' sel' : '');
      r.style.setProperty('--c', a.color);
      const mood = a.def.persona?.mood || PERSONAS[a.id]?.mood || '';
      const lvl = dashById.get(a.id)?.level;
      const lvlBadge = lvl ? `<span class="lvl-badge">Lv.${lvl}</span>` : '';
      r.innerHTML = `
        <div class="av" style="background:${a.color}26">${a.def.emoji}</div>
        <div class="info">
          <div class="n">${esc(a.def.name)} ${mood}${lvlBadge} <span class="r">· ${esc(a.def.role)}</span></div>
          <div class="st"><i class="dot"></i><span class="stt"></span><span>·</span><span class="tk"></span></div>
        </div>`;
      r.addEventListener('click', () => select(a, true));
      teamEl.appendChild(r);
      rowEls[a.id] = { r, dot: r.querySelector('.dot'), st: r.querySelector('.stt'), tk: r.querySelector('.tk') };
    }
  }
}

function buildTeamList() {
  rebuildTeamList();
}

export function setPanel(open) {
  const panelEl = document.getElementById('panel');
  const btn = document.getElementById('btnTeam');
  if (panelEl) panelEl.classList.toggle('open', open);
  if (btn) btn.classList.toggle('on', open);
  if (open && selected) select(null);
}

export function togglePop(id, btnId, show) {
  const el = id ? document.getElementById(id) : null;
  const on = show ?? (el ? !el.classList.contains('show') : false);
  for (const [p, b] of [['campPop', 'btnCamp'], ['outPop', 'btnOut']]) {
    const pEl = document.getElementById(p);
    const bEl = document.getElementById(b);
    if (pEl) pEl.classList.toggle('show', p === id && on);
    if (bEl) bEl.classList.toggle('on', p === id && on);
  }
  return on;
}

/* ============================================================
   PERSONAJ KARTI (#sheet)
============================================================ */
export function select(a, focus = false) {
  if (selected) {
    selected.el.classList.remove('sel');
    rowEls[selected.id]?.r.classList.remove('sel');
    selected.faceBoss = false;
  }
  selected = a || null;
  setSelectedAgent(selected);

  const sheet = document.getElementById('sheet');
  if (!a) {
    sheet?.classList.remove('open');
    selRing.visible = false;
    setFollow(false);
    return;
  }

  setPanel(false);
  togglePop(null, null, false);
  a.el.classList.add('sel');
  if (rowEls[a.id]) {
    rowEls[a.id].r.classList.add('sel');
    rowEls[a.id].r.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  selRing.material.color.set(a.color);
  selRing.visible = true;
  a.faceBoss = true;
  a.waveT = 1.5;
  a.flash(pick(GREET), 2.6);

  renderSheet(a);
  sheet?.classList.add('open');

  if (focus) {
    setFollow(true);
    focusOn(a, 12);
  }
}

export function refreshAgentSheet() {
  if (!selected) return;
  if (!byId(selected.id)) {
    select(null);
    return;
  }
  const sheet = document.getElementById('sheet');
  if (!sheet || !sheet.classList.contains('open')) return;
  refreshDetail(true);
  renderActiveJobBox(selected);
  if (curTab === 'comp') loadComputer(selected);
  if (curTab === 'dash') loadDashboard(selected);
}

function downloadJsonFile(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function renderSheet(a) {
  const sheet = document.getElementById('sheet');
  if (!sheet) return;
  const d = a.def;
  const p = d.persona || PERSONAS[a.id] || {};
  const deptInfo = DEPTS[d.dept] || { name: d.dept || 'Komanda', color: a.color };
  sheet.style.setProperty('--c', a.color);

  const modeHint = live.mode === 'live'
    ? 'Tapşırıq real agentə gedir, hazır olanda 📄 nəticə qayıdır.'
    : live.mode === 'mock'
      ? 'Demo rejim: AI çağırılmır, cavablar nümunədir.'
      : 'Server qoşulu deyil: yalnız animasiya işləyir.';

  const peers = AGENTS.filter(ag => ag.id !== a.id);
  const tasksList = Array.isArray(d.tasks) && d.tasks.length ? d.tasks : ['Gündəlik marketinq analizi'];
  const skillsList = Array.isArray(d.skills) ? d.skills : [];

  sheet.innerHTML = `
    <div class="sh-top">
      <div class="sh-head">
        <div class="sh-av">${d.emoji || '👤'}<span class="md">${p.mood || ''}</span></div>
        <div>
          <div class="sh-dept">${esc(deptInfo.name)}</div>
          <div class="sh-name">${esc(d.name)}</div>
          <div class="sh-role">${esc(d.role)}</div>
        </div>
        <button id="shX" title="Bağla (Esc)">✕</button>
      </div>
      <div class="sh-vibe">${esc(p.vibe || '')}</div>
      <div class="now">
        <span class="dot" id="nowDot"></span>
        <div style="flex:1;min-width:0">
          <div class="lab" id="nowS"></div>
          <div id="nowT"></div>
          <div class="pbar"><i id="nowP"></i></div>
        </div>
      </div>
    </div>
    <div class="tabs">
      <button data-tab="chat">💬 Söhbət</button>
      <button data-tab="work">📋 İş</button>
      <button data-tab="mem">🧠 Yaddaş</button>
      <button data-tab="comp">💻 Kompüter</button>
      <button data-tab="dash">📊 Dashboard</button>
    </div>
    <div class="pane" data-pane="chat">
      <div class="chat-bar">
        <span class="hint2">${live.on ? 'Server yaddaşı ilə sinxron' : 'Yerli keş (offline)'}</span>
        <button type="button" class="btn-xs" id="chatClearBtn" title="Söhbəti təmizlə">🗑️ Təmizlə</button>
      </div>
      <div id="chatLog"></div>
      <div class="sugg">${SUGG.map(s => `<button type="button">${esc(s)}</button>`).join('')}</div>
      <div class="consult-box">
        <div class="consult-row">
          <select id="consultTarget" title="Həmkar seç">
            ${peers.map(ag => `<option value="${esc(ag.id)}">${ag.def.emoji || '👤'} ${esc(ag.def.name)} · ${esc(ag.def.role)}</option>`).join('')}
          </select>
          <input id="consultIn" maxlength="400" placeholder="🤝 Həmkarla məsləhətləş…" autocomplete="off">
          <button type="button" class="btn-xs" id="consultSend" title="1-ə-1 məsləhət al">🤝 Soruş</button>
        </div>
      </div>
      <form class="composer" id="chatForm">
        <input id="chatIn" maxlength="500" placeholder="${esc(d.name)} ilə danış…" autocomplete="off">
        <button type="button" class="btn hidden" id="chatStop" title="Cavabı dayandır">⏹ Dayandır</button>
        <button type="button" class="btn" id="chatToTask" title="Yazılan və ya son razılaşdırılan fikri tapşırığa çevir">📋 Tapşırığa çevir</button>
        <button type="submit" class="btn primary" id="chatSend" title="Göndər">➤</button>
      </form>
    </div>
    <div class="pane" data-pane="work">
      <div class="scroll">
        <div class="lab2">Tapşırıq ver</div>
        <form id="taskForm">
          <input id="taskIn" maxlength="400" placeholder="məs: ${esc(pick(tasksList))}" autocomplete="off">
          <button class="btn primary">Göndər</button>
        </form>
        <div class="ctx-box">
          <div class="ctx-row">
            <select id="taskCtxSel" title="Kontekst faylı əlavə et">
              <option value="">📎 Kontekst faylı əlavə et (istəyə bağlı)…</option>
            </select>
            <button type="button" class="btn-xs" id="taskCtxRefresh" title="Faylları yenilə">↻</button>
          </div>
          <div class="ctx-chips" id="taskCtxChips"></div>
        </div>
        <div id="activeJobBox"></div>
        <div class="hint2">${modeHint}</div>
        <div class="lab2">Bacarıqlar</div>
        <div class="skills">${skillsList.map(s => `<span class="chip">${esc(s)}</span>`).join('')}</div>
        <div class="lab2">Son görülən işlər</div>
        <div class="list" id="dH"></div>
      </div>
    </div>
    <div class="pane" data-pane="mem">
      <div class="scroll" id="memBox"></div>
    </div>
    <div class="pane" data-pane="comp">
      <div class="scroll" id="compBox"></div>
    </div>
    <div class="pane" data-pane="dash">
      <div class="scroll" id="dashBox"></div>
    </div>`;

  sheet.querySelector('#shX').onclick = () => select(null);
  sheet.querySelectorAll('.tabs button').forEach(b => (b.onclick = () => setTab(b.dataset.tab)));
  sheet.querySelectorAll('.sugg button').forEach(b => (b.onclick = () => sendChat(a, b.textContent)));

  const sendConsult = async () => {
    if (!live.on) {
      toast('⚪ Məsləhətləşmə üçün körpü server lazımdır');
      return;
    }
    const sel = sheet.querySelector('#consultTarget');
    const inp = sheet.querySelector('#consultIn');
    const btn = sheet.querySelector('#consultSend');
    const toId = sel?.value;
    const q = inp?.value.trim();
    if (!toId || !q) {
      toast('🤝 Həmkar seçib sual yazın');
      return;
    }
    const targetAgent = byId(toId);
    inp.value = '';
    if (btn) btn.disabled = true;
    toast(`🤝 ${a.def.name} → ${targetAgent?.def.name || toId} məsləhətləşir…`);
    try {
      const res = await live.consultAgent(a.id, toId, q);
      const ans = res?.answer || '';
      const nextMsgs = [
        ...getLocalChat(a.id),
        { role: 'me', text: `🤝 *${targetAgent?.def.name || toId} ilə məsləhətləş:* ${q}` },
        { role: 'them', text: `**${targetAgent?.def.emoji || '👤'} ${targetAgent?.def.name || toId} cavabı:**\n\n${ans}` },
      ];
      setLocalChat(a.id, nextMsgs);
      if (selected === a) renderChat(a);
    } catch (err) {
      toast('⚠️ ' + err.message);
    } finally {
      if (btn) btn.disabled = false;
    }
  };

  sheet.querySelector('#consultSend').onclick = sendConsult;
  sheet.querySelector('#consultIn').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      sendConsult();
    }
  });

  sheet.querySelector('#chatForm').onsubmit = (e) => {
    e.preventDefault();
    const i = sheet.querySelector('#chatIn');
    const v = i.value.trim();
    if (v) {
      i.value = '';
      sendChat(a, v);
    }
  };

  sheet.querySelector('#chatStop').onclick = () => {
    const ac = chatControllers.get(a.id);
    if (ac) ac.abort();
  };

  sheet.querySelector('#chatClearBtn').onclick = async () => {
    if (live.on) {
      try { await live.clearChat(a.id); } catch (e) { toast('⚠️ ' + e.message); return; }
    }
    setLocalChat(a.id, []);
    renderChat(a);
    toast('🗑️ Söhbət təmizləndi');
  };

  sheet.querySelector('#chatToTask').onclick = () => {
    const inp = sheet.querySelector('#chatIn');
    const typed = inp?.value.trim();
    const msgs = getLocalChat(a.id);
    const lastThem = [...msgs].reverse().find(m => m.role !== 'me');
    const taskText = cleanChatForTask(typed || lastThem?.text || '');
    if (!taskText) {
      toast('📋 Tapşırığa çevirmək üçün mesaj yazın və ya söhbət edin');
      return;
    }
    if (typed && inp) inp.value = '';
    assignTask(a, taskText, { fromChat: true });
    setTab('work');
  };

  sheet.querySelector('#taskForm').onsubmit = (e) => {
    e.preventDefault();
    const i = sheet.querySelector('#taskIn');
    const v = i.value.trim() || i.placeholder.replace(/^məs: /, '');
    i.value = '';
    const ctx = [...(selectedCtxFiles.get(a.id) || [])];
    assignTask(a, v, { contextFiles: ctx });
  };

  sheet.querySelector('#taskCtxSel').onchange = (e) => {
    const val = e.target.value;
    if (!val) return;
    e.target.value = '';
    const cur = selectedCtxFiles.get(a.id) || [];
    if (cur.includes(val)) return;
    if (cur.length >= 4) { toast('⚠️ Ən çox 4 kontekst faylı seçilə bilər'); return; }
    selectedCtxFiles.set(a.id, [...cur, val]);
    renderCtxChips(a);
  };

  sheet.querySelector('#taskCtxRefresh').onclick = () => loadOutputsForTaskSelect(a);

  renderChat(a);
  syncChatFromServer(a);
  renderCtxChips(a);
  loadOutputsForTaskSelect(a);
  renderActiveJobBox(a);
  updateChatStreamButtons(a);
  setTab(curTab);
  refreshDetail(true);
}

function setTab(t) {
  curTab = t;
  const sheet = document.getElementById('sheet');
  if (!sheet) return;
  sheet.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  sheet.querySelectorAll('.pane').forEach(p => p.classList.toggle('on', p.dataset.pane === t));
  if (t === 'mem' && selected) loadMemories(selected);
  if (t === 'comp' && selected) loadComputer(selected);
  if (t === 'dash' && selected) loadDashboard(selected);
  if (t === 'work' && selected) {
    renderActiveJobBox(selected);
    loadOutputsForTaskSelect(selected);
    refreshDetail(true);
  }
  if (t === 'chat') setTimeout(() => sheet.querySelector('#chatIn')?.focus(), 50);
}

async function syncChatFromServer(a) {
  if (!live.on) return;
  try {
    const res = await live.getChat(a.id);
    const list = Array.isArray(res) ? res : (Array.isArray(res?.messages) ? res.messages : null);
    if (list && !busyChat.has(a.id)) {
      setLocalChat(a.id, list);
      if (selected === a) renderChat(a);
    }
  } catch {
    // Offline və ya endpoint yoxdursa yerli keşlə davam edirik
  }
}

function updateChatStreamButtons(a) {
  const sheet = document.getElementById('sheet');
  if (!sheet || selected !== a) return;
  const streaming = busyChat.has(a.id);
  const stopBtn = sheet.querySelector('#chatStop');
  const sendBtn = sheet.querySelector('#chatSend');
  if (stopBtn) stopBtn.classList.toggle('hidden', !streaming);
  if (sendBtn) sendBtn.disabled = streaming;
}

function renderChat(a) {
  const sheet = document.getElementById('sheet');
  const logEl = sheet?.querySelector('#chatLog');
  if (!logEl) return;
  const msgs = getLocalChat(a.id);
  const mood = a.def.persona?.mood || PERSONAS[a.id]?.mood || '';
  const intro = `*${a.def.name} başını qaldırır* ${mood} Salam, Rəhbər! Nə lazımdır?`;

  if (!msgs.length) {
    logEl.innerHTML = `<div class="msg them">${rich(intro)}</div>`;
  } else {
    logEl.innerHTML = msgs.map((m, idx) => {
      const isMe = m.role === 'me';
      const body = isMe ? rich(m.text) : `<div class="msg-md">${renderMarkdown(m.text)}</div>`;
      const action = !isMe
        ? `<div class="msg-act"><button type="button" class="btn-xs" data-msg-task="${idx}">📋 Tapşırığa çevir</button></div>`
        : '';
      return `<div class="msg ${isMe ? 'me' : 'them'}">${body}${action}</div>`;
    }).join('');

    logEl.querySelectorAll('[data-msg-task]').forEach(btn => {
      btn.onclick = () => {
        const m = msgs[Number(btn.dataset.msgTask)];
        const txt = cleanChatForTask(m?.text || '');
        if (!txt) return;
        assignTask(a, txt, { fromChat: true });
        setTab('work');
      };
    });
  }
  logEl.scrollTop = logEl.scrollHeight;
}

async function sendChat(a, text) {
  if (busyChat.has(a.id)) return;
  if (!live.on) {
    toast('⚪ Söhbət üçün körpü server lazımdır: node server.mjs');
    return;
  }

  const msgs = [...getLocalChat(a.id), { role: 'me', text }];
  setLocalChat(a.id, msgs);
  const isOpen = () => selected === a;
  if (isOpen()) renderChat(a);

  const logEl = () => (isOpen() ? document.querySelector('#sheet #chatLog') : null);
  const bubble = document.createElement('div');
  bubble.className = 'msg them typing';
  bubble.textContent = '…';
  logEl()?.appendChild(bubble);
  if (logEl()) logEl().scrollTop = logEl().scrollHeight;

  const ac = new AbortController();
  chatControllers.set(a.id, ac);
  busyChat.add(a.id);
  a.speaking = true;
  a.faceBoss = true;
  updateChatStreamButtons(a);

  let reply = '';
  let aborted = false;
  try {
    const r = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: ac.signal,
      body: JSON.stringify({
        agentId: a.id,
        message: text,
        history: msgs.slice(0, -1).slice(-10),
        activity: activityOf(a),
      }),
    });
    if (!r.ok || !r.body) {
      const errJson = await r.json().catch(() => ({}));
      throw new Error(errJson.error || 'Cavab gəlmədi');
    }
    const rd = r.body.getReader();
    const dec = new TextDecoder();
    for (;;) {
      const { value, done } = await rd.read();
      if (done) break;
      reply += dec.decode(value, { stream: true });
      bubble.classList.remove('typing');
      bubble.innerHTML = rich(reply);
      if (logEl()) logEl().scrollTop = logEl().scrollHeight;
      const clean = reply.replace(/\*[^*]*\*/g, '').trim();
      if (clean) a.say('💬 ' + (clean.length > 70 ? '…' + clean.slice(-68) : clean));
    }
  } catch (e) {
    if (e?.name === 'AbortError' || ac.signal.aborted) {
      aborted = true;
      reply = (reply.trim() ? reply.trim() + '\n\n' : '') + '_(Dayandırıldı)_';
    } else {
      reply = `⚠️ ${e.message}`;
    }
  } finally {
    chatControllers.delete(a.id);
    busyChat.delete(a.id);
    a.speaking = false;
    updateChatStreamButtons(a);
  }

  reply = reply.trim() || (aborted ? '_(Dayandırıldı)_' : '…');
  const nextMsgs = [...getLocalChat(a.id), { role: 'them', text: reply }];
  setLocalChat(a.id, nextMsgs);

  const clean = reply.replace(/\*[^*]*\*/g, '').replace(/\s+/g, ' ').trim();
  a.flash('💬 ' + (clean.length > 80 ? clean.slice(0, 78) + '…' : clean), 5);
  if (isOpen()) renderChat(a);
  else log(a, `💬 Rəhbərə cavab verdi`);
}

function renderCtxChips(a) {
  const box = document.querySelector('#sheet #taskCtxChips');
  if (!box || selected !== a) return;
  const list = selectedCtxFiles.get(a.id) || [];
  box.innerHTML = list.map(f => `
    <span class="chip ctx-chip">
      📄 ${esc(f.split('/').pop())}
      <button type="button" data-rm-ctx="${esc(f)}" title="Sil">✕</button>
    </span>`).join('');
  box.querySelectorAll('[data-rm-ctx]').forEach(btn => {
    btn.onclick = () => {
      const cur = selectedCtxFiles.get(a.id) || [];
      selectedCtxFiles.set(a.id, cur.filter(x => x !== btn.dataset.rmCtx));
      renderCtxChips(a);
    };
  });
}

async function loadOutputsForTaskSelect(a) {
  const sel = document.querySelector('#sheet #taskCtxSel');
  if (!sel) return;
  if (!live.on) {
    sel.innerHTML = '<option value="">📎 Kontekst faylı (server qoşulduqda görünür)</option>';
    return;
  }
  try {
    const list = await fetch('/api/outputs').then(r => (r.ok ? r.json() : []));
    cachedOutputs = Array.isArray(list) ? list : [];
    if (selected !== a) return;
    const currentSel = document.querySelector('#sheet #taskCtxSel');
    if (!currentSel) return;
    currentSel.innerHTML = '<option value="">📎 Kontekst faylı əlavə et (istəyə bağlı)…</option>' +
      cachedOutputs.slice(0, 40).map(o =>
        `<option value="${esc(o.f)}">${esc(o.f.replace(/^(tapsiriqlar|kampaniyalar)\//, ''))}</option>`
      ).join('');
  } catch {}
}

export function renderActiveJobBox(a) {
  const box = document.querySelector('#sheet #activeJobBox');
  if (!box || selected !== a) return;
  const runningJob = [...live.jobs.values()].reverse().find(j => j.agentId === a.id && !j.done && j.status === 'running');
  if (!runningJob) {
    box.innerHTML = '';
    return;
  }
  const pct = Math.min(95, Math.round((0.04 + (runningJob.chars || 0) / 1800) * 100));
  box.innerHTML = `
    <div class="active-job">
      <div class="aj-top">
        <b>⏳ İcra olunur: ${esc(runningJob.text || 'Tapşırıq')}</b>
        <button type="button" class="btn-xs danger" id="stopActiveJob">⏹ Dayandır</button>
      </div>
      <div class="pbar"><i style="width:${pct}%"></i></div>
      ${runningJob.tail ? `<div class="aj-tail">${esc(runningJob.tail.replace(/\s+/g, ' ').slice(-110))}</div>` : ''}
    </div>`;
  const stopBtn = box.querySelector('#stopActiveJob');
  if (stopBtn) {
    stopBtn.onclick = async () => {
      try {
        await live.cancelTask(runningJob.taskId || runningJob.jobId);
        toast('🛑 Tapşırıq dayandırıldı');
      } catch (e) {
        toast('⚠️ ' + e.message);
      }
    };
  }
}

async function loadMemories(a) {
  const box = document.querySelector('#sheet #memBox');
  if (!box) return;
  if (!live.on) {
    box.innerHTML = '<div class="hint2">Yaddaş server işləyəndə görünür.</div>';
    return;
  }
  box.innerHTML = '<div class="hint2">Xatırlayır…</div>';
  try {
    const j = await fetch('/api/agent?id=' + encodeURIComponent(a.id)).then(r => r.json());
    if (selected !== a) return;

    const when = (t) => new Date(t).toLocaleString('az-AZ', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    const rufloErr = j.rufloError || live.rufloError || '';
    const allMems = Array.isArray(j.memories) ? j.memories : [];
    const lessonsList = Array.isArray(j.lessons) ? j.lessons : allMems.filter(m => m.kind === 'ders');
    const personalList = Array.isArray(j.lessons) ? allMems.filter(m => m.kind !== 'ders') : allMems.filter(m => m.kind !== 'ders');
    const sharedList = Array.isArray(j.shared) ? j.shared : [];

    const renderMemCards = (arr, emptyText) => arr.length
      ? arr.map(m => {
          const who = m.agentId ? ` · ${esc(byId(m.agentId)?.def?.name || m.agentId)}` : '';
          const fLink = m.file ? ` ${fileLink(m.file, m.text.slice(0, 40))}` : '';
          return `<div class="mem"><small>${when(m.t)} · ${esc(m.kind || 'qeyd')}${who}${fLink}</small>${esc(m.text)}</div>`;
        }).join('')
      : `<div class="hint2">${emptyText}</div>`;

    box.innerHTML = `
      <div class="mem-head">
        <span class="chip">${j.ruflo ? '🟢 Ruflo (AgentDB)' : '💾 Yerli JSONL yaddaşı'}</span>
        <span class="chip">Cəmi: <b>${j.count ?? allMems.length}</b></span>
        ${rufloErr ? `<span class="chip warn-chip" title="${esc(rufloErr)}">⚠️ Ruflo xətası: ${esc(rufloErr.slice(0, 48))}</span>` : ''}
      </div>
      <div class="hint2">${esc(a.def.name)} yalnız ofisdə yaşadıqlarını xatırlayır. ${esc(WORLD.lift)}lə qalxanda bayırdakı həyatı qapının o tayında qalır.</div>
      <div class="lab2">📝 Şəxsi xatirələr</div>
      ${renderMemCards(personalList, 'Hələ şəxsi xatirə yoxdur — onunla danışın və ya tapşırıq verin.')}
      <div class="lab2">🧠 Öyrənilən dərslər</div>
      ${renderMemCards(lessonsList, 'Hələ öyrənilən dərs yoxdur — düzəlişlər burada yadda saxlanır.')}
      <div class="lab2">🏢 Ümumi ofis yaddaşı</div>
      ${renderMemCards(sharedList, 'Ümumi ofis yaddaşında hələ qeyd yoxdur.')}`;
  } catch {
    box.innerHTML = '<div class="hint2">Yaddaş açılmadı.</div>';
  }
}

async function loadComputer(a) {
  const box = document.querySelector('#sheet #compBox');
  if (!box) return;
  if (!live.on) {
    box.innerHTML = '<div class="hint2">Agent kompüteri server qoşulu olanda aktiv olur.</div>';
    return;
  }
  box.innerHTML = '<div class="hint2">💻 Fayllar yüklənir…</div>';
  try {
    const res = await live.getComputer(a.id);
    if (selected !== a) return;
    const files = Array.isArray(res) ? res : (Array.isArray(res?.files) ? res.files : []);
    const folders = ['all', 'notes', 'research', 'skills', 'drafts'];
    const filtered = compSelectedFolder === 'all'
      ? files
      : files.filter(f => f.folder === compSelectedFolder || String(f.path).startsWith(compSelectedFolder + '/'));

    const previewHtml = compPreviewFile && compPreviewFile.agentId === a.id
      ? `<div class="comp-sec">
           <div class="sk-top">
             <b>📄 ${esc(compPreviewFile.path)}</b>
             <button type="button" class="btn-xs" id="compClosePreview">✕</button>
           </div>
           <div class="comp-preview">${esc(compPreviewFile.content)}</div>
         </div>`
      : '';

    box.innerHTML = `
      <div class="comp-sec">
        <div class="lab2">🔍 Araşdır &amp; Öyrən</div>
        <form id="compResearchForm" style="display:flex;flex-direction:column;gap:6px">
          <input id="compResearchTopic" maxlength="240" placeholder="Mövzu (məs: Azərbaycanda TikTok reklam trendləri 2026)" required autocomplete="off">
          <input id="compResearchUrls" maxlength="600" placeholder="URL-lər (istəyə bağlı, vergüllə ayır)" autocomplete="off">
          <button type="submit" class="btn primary" id="compResearchBtn">🔍 Araşdır və Kompüterə Yaz</button>
        </form>
        <div id="compResearchStatus" class="hint2"></div>
      </div>

      <div class="comp-sec">
        <div class="sk-top">
          <span class="lab2">📁 Fayl Sistemi (${files.length})</span>
          <button type="button" class="btn-xs" id="compRefreshBtn">↻</button>
        </div>
        <div style="display:flex;gap:4px;flex-wrap:wrap">
          ${folders.map(fl => `<button type="button" class="btn-xs ${compSelectedFolder === fl ? 'primary' : ''}" data-comp-folder="${fl}">${fl === 'all' ? 'Hamısı' : fl + '/'}</button>`).join('')}
        </div>
        <div style="display:flex;flex-direction:column;gap:4px;max-height:170px;overflow:auto">
          ${filtered.length ? filtered.map(f => `
            <div class="comp-file" data-comp-open="${esc(f.path)}">
              <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">📄 ${esc(f.path)}</span>
              <span class="dh-acts">
                <small class="muted">${Math.max(1, Math.round((f.size || 0) / 1024))}KB</small>
                <button type="button" class="btn-xs danger" data-comp-del="${esc(f.path)}" title="Sil">🗑️</button>
              </span>
            </div>`).join('') : '<div class="hint2">Bu qovluqda fayl yoxdur.</div>'}
        </div>
      </div>

      ${previewHtml}

      <div class="comp-sec">
        <div class="lab2">📝 Qeyd Yaz / Sənəd Yüklə (.md / .txt)</div>
        <form id="compWriteForm" style="display:flex;flex-direction:column;gap:6px">
          <div style="display:flex;gap:6px">
            <select id="compFolderSel" style="width:110px">
              <option value="notes">notes/</option>
              <option value="research">research/</option>
              <option value="drafts">drafts/</option>
              <option value="skills">skills/</option>
            </select>
            <input id="compFileName" placeholder="fayl-adi.md" required autocomplete="off" style="flex:1">
          </div>
          <input type="file" id="compFileUpload" accept=".md,.txt,.json,.csv">
          <textarea id="compFileContent" rows="4" placeholder="Qeyd və ya təlim materialı yazın — agent dərhal öyrənəcək…" required></textarea>
          <button type="submit" class="btn primary">💾 Kompüterə Yaz &amp; Öyrət</button>
        </form>
      </div>`;

    box.querySelector('#compRefreshBtn').onclick = () => loadComputer(a);
    box.querySelector('#compClosePreview')?.addEventListener('click', () => {
      compPreviewFile = null;
      loadComputer(a);
    });

    box.querySelectorAll('[data-comp-folder]').forEach(btn => {
      btn.onclick = () => {
        compSelectedFolder = btn.dataset.compFolder;
        loadComputer(a);
      };
    });

    box.querySelectorAll('[data-comp-open]').forEach(row => {
      row.onclick = async (e) => {
        if (e.target.closest('[data-comp-del]')) return;
        const p = row.dataset.compOpen;
        try {
          const fileData = await live.readComputerFile(a.id, p);
          compPreviewFile = { agentId: a.id, path: fileData.path || p, content: fileData.content || '' };
          loadComputer(a);
        } catch (err) {
          toast('⚠️ ' + err.message);
        }
      };
    });

    box.querySelectorAll('[data-comp-del]').forEach(btn => {
      btn.onclick = async (e) => {
        e.stopPropagation();
        const p = btn.dataset.compDel;
        try {
          await live.deleteComputerFile(a.id, p);
          if (compPreviewFile?.path === p) compPreviewFile = null;
          toast('🗑️ Fayl silindi');
          loadComputer(a);
        } catch (err) {
          toast('⚠️ ' + err.message);
        }
      };
    });

    const uploadIn = box.querySelector('#compFileUpload');
    if (uploadIn) {
      uploadIn.onchange = async () => {
        const f = uploadIn.files?.[0];
        if (!f) return;
        const txt = await f.text();
        const nameIn = box.querySelector('#compFileName');
        const contentIn = box.querySelector('#compFileContent');
        if (nameIn && !nameIn.value.trim()) nameIn.value = f.name;
        if (contentIn) contentIn.value = txt;
      };
    }

    box.querySelector('#compWriteForm').onsubmit = async (e) => {
      e.preventDefault();
      const folder = box.querySelector('#compFolderSel').value || 'notes';
      let fname = box.querySelector('#compFileName').value.trim().replace(/^\/+/, '');
      if (!/\.(md|txt|json|csv)$/i.test(fname)) fname += '.md';
      const content = box.querySelector('#compFileContent').value;
      const fullPath = `${folder}/${fname}`;
      try {
        const writeRes = await live.writeComputerFile(a.id, fullPath, content);
        if (writeRes?.dashboard) cachedDashboards.set(a.id, writeRes.dashboard);
        compPreviewFile = { agentId: a.id, path: fullPath, content };
        toast(`🧠 ${a.def.name} yeni materialı öyrəndi!`);
        rebuildTeamList();
        loadComputer(a);
      } catch (err) {
        toast('⚠️ ' + err.message);
      }
    };

    box.querySelector('#compResearchForm').onsubmit = async (e) => {
      e.preventDefault();
      const topicIn = box.querySelector('#compResearchTopic');
      const urlsIn = box.querySelector('#compResearchUrls');
      const btn = box.querySelector('#compResearchBtn');
      const statusEl = box.querySelector('#compResearchStatus');
      const topic = topicIn.value.trim();
      if (!topic) return;
      const urls = urlsIn.value
        .split(/[\s,]+/)
        .map(s => s.trim())
        .filter(Boolean);
      btn.disabled = true;
      if (statusEl) statusEl.textContent = '🔍 Veb və daxili bilik bazası araşdırılır…';
      try {
        const res = await live.startResearch(a.id, topic, urls);
        if (res?.dashboard) cachedDashboards.set(a.id, res.dashboard);
        topicIn.value = '';
        urlsIn.value = '';
        if (statusEl) {
          statusEl.innerHTML = `✅ Hazırdır! ${res?.file ? fileLink(res.file, topic) : ''}`;
        }
        toast('🧠 Araşdırma tamamlandı!');
        rebuildTeamList();
        loadComputer(a);
      } catch (err) {
        if (statusEl) statusEl.textContent = '⚠️ ' + err.message;
        toast('⚠️ ' + err.message);
      } finally {
        btn.disabled = false;
      }
    };
  } catch {
    box.innerHTML = '<div class="hint2">Kompüter məlumatı açılmadı.</div>';
  }
}

function renderLossSparkline(history = []) {
  if (!Array.isArray(history) || history.length < 2) return '';
  const vals = history.slice(-20).map(Number).filter(Number.isFinite);
  if (vals.length < 2) return '';
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = Math.max(1e-5, max - min);
  const w = 220;
  const h = 34;
  const pts = vals.map((v, i) => {
    const x = (i / (vals.length - 1)) * w;
    const y = h - 4 - ((v - min) / span) * (h - 8);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  return `<svg width="100%" height="${h}" viewBox="0 0 ${w} ${h}" style="display:block"><polyline fill="none" stroke="#8c6cf2" stroke-width="2" points="${pts}"/></svg>`;
}

async function loadDashboard(a) {
  const box = document.querySelector('#sheet #dashBox');
  if (!box) return;
  if (!live.on) {
    box.innerHTML = '<div class="hint2">Öyrənmə dashboard-u server qoşulu olanda görünür.</div>';
    return;
  }
  box.innerHTML = '<div class="hint2">📊 Dashboard yüklənir…</div>';
  try {
    const [dashRes, skillsRes] = await Promise.all([
      live.getAgentDashboard(a.id),
      live.getSkills(a.id),
    ]);
    if (selected !== a) return;

    const d = dashRes?.dashboard || dashRes || {};
    cachedDashboards.set(a.id, d);
    const skills = Array.isArray(skillsRes) ? skillsRes : (Array.isArray(skillsRes?.skills) ? skillsRes.skills : []);

    const xp = Number(d.xp) || 0;
    const lvl = Number(d.level) || 1;
    const prevLvlXp = 25 * (lvl - 1) * (lvl - 1);
    const nextLvlXp = Number(d.nextLevelXp) || (25 * lvl * lvl);
    const pct = Math.min(100, Math.max(4, Math.round(((xp - prevLvlXp) / Math.max(1, nextLvlXp - prevLvlXp)) * 100)));

    const currentAgentModels = { ...(live.settings?.agentModels || {}) };
    const curModel = currentAgentModels[a.id] || '';
    const modelPresets = ['', 'sonnet', 'haiku', 'opus', 'openai:gpt-4o', 'openai:gpt-4o-mini', 'gemini:gemini-2.5-flash', 'gemini:gemini-2.5-pro'];

    box.innerHTML = `
      <div class="xp-card">
        <div class="xp-head">
          <b>🏅 Səviyyə ${lvl}</b>
          <span class="muted">${xp} / ${nextLvlXp} XP</span>
        </div>
        <div class="xp-bar"><i style="width:${pct}%"></i></div>
        <div class="hint2">${esc(d.neuralArch || '128→48→24 Float32 MLP')} · Son mövzu: ${esc(d.lastTopic || '—')}</div>
      </div>

      <div class="nn-grid">
        <div class="nn-stat"><small>Epoxa (Epochs)</small><b>${d.epochs ?? 0}</b></div>
        <div class="nn-stat"><small>Orta itki (Loss)</small><b>${Number(d.avgLoss ?? 0).toFixed(4)}</b></div>
        <div class="nn-stat"><small>Ustalıq</small><b>${d.skillMastery ?? 0}%</b></div>
        <div class="nn-stat"><small>Tapşırıq</small><b>${d.tasksDone ?? 0}</b></div>
        <div class="nn-stat"><small>Müzakirə</small><b>${d.discussions ?? 0}</b></div>
        <div class="nn-stat"><small>Araşdırma</small><b>${d.researchCount ?? 0}</b></div>
      </div>

      ${d.lossHistory?.length > 1 ? `<div class="xp-card"><div class="lab2">📉 Neyron İtki (Loss) Dinamikası</div>${renderLossSparkline(d.lossHistory)}</div>` : ''}

      <div class="comp-sec">
        <div class="lab2">⚡ Bacarıq Ustalığı (${skills.length})</div>
        <div style="display:flex;flex-direction:column;gap:6px">
          ${skills.length ? skills.map(s => `
            <div class="sk-item">
              <div class="sk-top">
                <label style="display:flex;align-items:center;gap:6px;cursor:pointer;font-weight:700">
                  <input type="checkbox" data-sk-toggle="${esc(s.id)}" ${s.active !== false ? 'checked' : ''} style="width:auto">
                  <span>${esc(s.name)}</span>
                  <span class="lvl-badge">Lv.${s.level || 1}</span>
                </label>
                <span class="dh-acts">
                  <small class="muted">${s.xp || 0}/100</small>
                  <button type="button" class="btn-xs danger" data-sk-del="${esc(s.id)}" title="Bacarığı sil">🗑️</button>
                </span>
              </div>
              <div class="sk-bar"><i style="width:${Math.min(100, Number(s.xp) || 0)}%"></i></div>
              ${s.description ? `<div class="hint2">${esc(s.description)}</div>` : ''}
            </div>`).join('') : '<div class="hint2">Hələ bacarıq əlavə edilməyib.</div>'}
        </div>

        <form id="addSkillForm" style="display:flex;flex-direction:column;gap:6px;margin-top:6px;padding-top:8px;border-top:1px dashed var(--line)">
          <div class="lab2">+ Skill əlavə et</div>
          <input id="skName" maxlength="80" placeholder="Bacarıq adı (məs: TikTok Hook)" required autocomplete="off">
          <input id="skDesc" maxlength="200" placeholder="Qısa təsvir (istəyə bağlı)" autocomplete="off">
          <textarea id="skInstr" rows="2" placeholder="Agentə təlimat (prompt qaydası)"></textarea>
          <input id="skTags" maxlength="160" placeholder="Teqlər (vergüllə: tiktok, hook, viral)" autocomplete="off">
          <button type="submit" class="btn primary">➕ Bacarığı Əlavə Et</button>
        </form>
      </div>

      <div class="comp-sec">
        <div class="lab2">⚙️ Fərdi Model Ayarı (Override)</div>
        <form id="agentModelForm" style="display:flex;flex-direction:column;gap:6px">
          <select id="agentModelPreset">
            ${modelPresets.map(m => `<option value="${esc(m)}" ${curModel === m ? 'selected' : ''}>${m ? m : '(Ümumi ofis modeli)'}</option>`).join('')}
            ${curModel && !modelPresets.includes(curModel) ? `<option value="${esc(curModel)}" selected>${esc(curModel)}</option>` : ''}
          </select>
          <div style="display:flex;gap:6px">
            <input id="agentModelInput" value="${esc(curModel)}" placeholder="məs: openai:gpt-4o və ya boş burax" style="flex:1" autocomplete="off">
            <button type="submit" class="btn primary">💾 Saxla</button>
          </div>
        </form>
      </div>

      <div class="comp-sec">
        <div class="lab2">🏪 Bazar &amp; Heyət Əməliyyatları</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button type="button" class="btn" id="dashPublishBtn">📤 Bazarda Paylaş</button>
          <button type="button" class="btn" id="dashExportBtn">⬇️ .agent.json İxrac</button>
          <button type="button" class="btn danger" id="dashFireBtn">🚪 İşdən çıxar</button>
        </div>
      </div>`;

    box.querySelectorAll('[data-sk-toggle]').forEach(chk => {
      chk.onchange = async () => {
        try {
          await live.toggleSkill(a.id, chk.dataset.skToggle, chk.checked);
          toast(chk.checked ? '✅ Bacarıq aktiv edildi' : '⏸️ Bacarıq deaktiv edildi');
        } catch (err) {
          toast('⚠️ ' + err.message);
          loadDashboard(a);
        }
      };
    });

    box.querySelectorAll('[data-sk-del]').forEach(btn => {
      btn.onclick = async () => {
        try {
          await live.deleteSkill(a.id, btn.dataset.skDel);
          toast('🗑️ Bacarıq silindi');
          loadDashboard(a);
        } catch (err) {
          toast('⚠️ ' + err.message);
        }
      };
    });

    box.querySelector('#addSkillForm').onsubmit = async (e) => {
      e.preventDefault();
      const name = box.querySelector('#skName').value.trim();
      const description = box.querySelector('#skDesc').value.trim();
      const instructions = box.querySelector('#skInstr').value.trim();
      const tags = box.querySelector('#skTags').value.split(',').map(s => s.trim()).filter(Boolean);
      if (!name) return;
      try {
        await live.addSkill(a.id, { name, description, instructions, tags });
        toast(`⚡ «${name}» bacarığı öyrədildi!`);
        loadDashboard(a);
        rebuildTeamList();
      } catch (err) {
        toast('⚠️ ' + err.message);
      }
    };

    const presetSel = box.querySelector('#agentModelPreset');
    const modelIn = box.querySelector('#agentModelInput');
    if (presetSel && modelIn) {
      presetSel.onchange = () => { modelIn.value = presetSel.value; };
    }

    box.querySelector('#agentModelForm').onsubmit = async (e) => {
      e.preventDefault();
      const val = modelIn.value.trim();
      const nextAgentModels = { ...(live.settings?.agentModels || {}) };
      if (val) nextAgentModels[a.id] = val;
      else delete nextAgentModels[a.id];
      try {
        await live.saveSettings({ agentModels: nextAgentModels });
        toast(`⚙️ ${a.def.name} üçün model yeniləndi`);
      } catch (err) {
        toast('⚠️ ' + err.message);
      }
    };

    box.querySelector('#dashPublishBtn').onclick = async () => {
      const pitch = window.prompt(`📤 «${a.def.name}» üçün Bazar təqdimat mətni (pitch):`, `${a.def.name} — ${a.def.role} üzrə təcrübəli agent.`);
      if (pitch === null) return;
      try {
        await live.publishAgent({ agentId: a.id, pitch: pitch.trim() });
        toast(`🏪 ${a.def.name} Bazarda paylaşıldı!`);
        refreshMarketModal();
      } catch (err) {
        toast('⚠️ ' + err.message);
      }
    };

    box.querySelector('#dashExportBtn').onclick = async () => {
      try {
        const res = await live.exportAgentBundle(a.id);
        const bundle = res?.bundle || res;
        downloadJsonFile(`${a.id}.agent.json`, bundle);
        toast(`⬇️ ${a.id}.agent.json ixrac edildi`);
      } catch (err) {
        toast('⚠️ ' + err.message);
      }
    };

    box.querySelector('#dashFireBtn').onclick = async () => {
      const reason = window.prompt(`🚪 «${a.def.name}» niyə işdən çıxarılır? (istəyə bağlı):`, '');
      if (reason === null) return;
      try {
        await live.fireAgent(a.id, reason.trim());
        toast(`🧳 ${a.def.name} heyətdən çıxarıldı`);
        select(null);
      } catch (err) {
        toast('⚠️ ' + err.message);
      }
    };
  } catch {
    box.innerHTML = '<div class="hint2">Dashboard məlumatı açılmadı.</div>';
  }
}

function openInlineRevisePrompt(label, onSubmit) {
  const feedback = window.prompt(`✏️ «${label}» üçün düzəliş qeydinizi yazın:`);
  if (!feedback || !feedback.trim()) return;
  onSubmit(feedback.trim());
}

export function refreshDetail(force) {
  const sheet = document.getElementById('sheet');
  if (!selected || !sheet || !sheet.classList.contains('open')) return;
  const a = selected;
  const st = STATUS[a.status] || ['İşləyir', '#22c55e'];
  const nd = sheet.querySelector('#nowDot');
  if (!nd) return;
  nd.style.background = st[1];
  sheet.querySelector('#nowS').textContent = a.speaking ? 'Sizinlə danışır' : st[0];
  const cur = a.flashT > 0 ? a.flashText : (a.bubbleText || a.task || '—');
  const nt = sheet.querySelector('#nowT');
  if (nt && nt.textContent !== cur) nt.textContent = cur;
  const p = a.progress();
  const np = sheet.querySelector('#nowP');
  if (np) np.style.width = (p == null ? 0 : p * 100) + '%';

  const serverTasks = (live.kanban || []).filter(t => t.agentId === a.id);
  const hs = a.history.slice(0, 8).map(h => h.s ?? h).join('|') +
    '::' + serverTasks.slice(0, 8).map(t => `${t.id}:${t.status}:${t.updatedAt}`).join('|');

  if (force || hs !== lastHist) {
    lastHist = hs;
    const dH = sheet.querySelector('#dH');
    if (!dH) return;

    const itemsHtml = [];
    for (const t of serverTasks.slice(0, 8)) {
      const f = t.outputFile || t.file || '';
      const tm = t.updatedAt ? new Date(t.updatedAt).toLocaleTimeString('az-AZ', { hour: '2-digit', minute: '2-digit' }) : '';
      const icon = t.status === 'done' ? '✅' : t.status === 'error' ? '⚠️' : t.status === 'cancelled' ? '🛑' : '⏳';
      itemsHtml.push(`
        <div class="dh-row">
          <span>${tm ? esc(tm) + ' · ' : ''}${icon} ${esc(t.title || t.text || '')}</span>
          <span class="dh-acts">
            ${f ? fileLink(f, `${a.def.name}: ${t.title || ''}`) : ''}
            ${t.id && t.status !== 'in_progress' && live.on ? `<button type="button" class="btn-xs" data-revise-task="${esc(t.id)}" data-title="${esc(t.title || '')}">✏️ Düzəliş et</button>` : ''}
          </span>
        </div>`);
    }

    for (const h of a.history.slice(0, 8)) {
      if (h.file && serverTasks.some(t => t.outputFile === h.file)) continue;
      itemsHtml.push(
        h.file
          ? `<div class="dh-row"><span>${esc(h.s)}</span><span class="dh-acts">${fileLink(h.file, h.title)}</span></div>`
          : `<div class="dh-row"><span>${esc(h)}</span></div>`,
      );
    }

    dH.innerHTML = itemsHtml.length ? itemsHtml.join('') : '<div class="muted">Bu gün hələ bir iş bitməyib.</div>';
    dH.querySelectorAll('[data-revise-task]').forEach(btn => {
      btn.onclick = () => {
        openInlineRevisePrompt(btn.dataset.title || 'Tapşırıq', async (fb) => {
          try {
            await live.reviseTask(btn.dataset.reviseTask, fb);
            toast('✏️ Düzəliş tapşırığı göndərildi');
          } catch (e) {
            toast('⚠️ ' + e.message);
          }
        });
      };
    });
  }
}

export function refreshPanels() {
  const counts = {};
  for (const a of AGENTS) {
    counts[a.status] = (counts[a.status] || 0) + 1;
    const re = rowEls[a.id];
    const st = STATUS[a.status] || ['İşləyir', '#22c55e'];
    if (re) {
      re.dot.style.background = st[1];
      if (re.st.textContent !== st[0]) re.st.textContent = st[0];
      const tk = a.flashT > 0 ? a.flashText : (a.bubbleText || a.task);
      if (re.tk.textContent !== tk) re.tk.textContent = tk;
    }
  }
  const statsEl = document.getElementById('stats');
  if (statsEl) {
    statsEl.innerHTML = Object.entries(STATUS)
      .filter(([k]) => counts[k])
      .map(([k, v]) => `<span class="chip"><i class="dot" style="background:${v[1]}"></i>${v[0]} <b>${counts[k]}</b></span>`)
      .join('');
  }
  const clkEl = document.getElementById('clock');
  if (clkEl) clkEl.textContent = '🕘 ' + clockStr();
  refreshDetail();
}

export function updateSelectionRing() {
  if (selected) selRing.position.set(selected.pos.x, 0.035, selected.pos.z);
}

/* ============================================================
   YAXINLAŞANDA DANIŞ (#near)
============================================================ */
export function updateNear() {
  const nearEl = document.getElementById('near');
  if (!nearEl) return;
  let best = null;
  const camD = camera.position.distanceTo(controls.target);
  if (!selected && camD < 22) {
    let bd = 4.2;
    for (const a of AGENTS) {
      const d = Math.hypot(a.pos.x - controls.target.x, a.pos.z - controls.target.z);
      if (d < bd) { bd = d; best = a; }
    }
  }
  if (best === nearAgent) return;
  nearAgent?.el.classList.remove('near');
  nearAgent = best;
  if (best) {
    best.el.classList.add('near');
    nearEl.innerHTML = `${best.def.emoji} <span>${esc(best.def.name)} yaxınlıqdadır</span> <button class="btn primary" id="nearGo">💬 Danış</button> <kbd>Enter</kbd>`;
    nearEl.querySelector('#nearGo').onclick = () => select(best, true);
    nearEl.classList.add('show');
  } else {
    nearEl.classList.remove('show');
  }
}

/* ============================================================
   TAPŞIRIQ İCRASI
============================================================ */
export async function assignTask(a, text, opts = {}) {
  if (live.on) {
    let jobId;
    try {
      jobId = await live.task(a.id, text, opts);
    } catch (e) {
      toast('⚠️ ' + e.message);
      return;
    }
    log(a, `yeni tapşırıq aldı: “${esc(text)}”${live.mode === 'mock' ? ' <i>(demo)</i>' : ''}`);
    toast(`📝 ${a.def.name} tapşırığı aldı — ${live.mode === 'live' ? 'AI işləyir' : 'demo'}`);
    runAgentJobAnimation(a, jobId, text);
    renderActiveJobBox(a);
    return;
  }

  log(a, `yeni tapşırıq aldı: “${esc(text)}”`);
  toast(`📝 ${a.def.name} tapşırığı aldı`);
  a.run(async () => {
    a.task = text;
    a.say(`📝 ${text}`);
    if (!a.atHome()) {
      await a.goHome();
      a.say(`📝 ${text}`);
    }
    a.status = 'assigned';
    a.anim = 'type';
    await a.sleep(rand(10, 14), true);
    a.anim = 'idle';
    a.say(`✅ Hazırdır: ${text}`);
    a.completed(text, true);
    await a.sleep(3);
  }, 'task');
}

export function runAgentJobAnimation(a, jobId, text) {
  if (!a || !jobId) return;
  if (a.mode === 'task' && a._activeJobId === jobId) return;
  a._activeJobId = jobId;
  a.run(async () => {
    const job = () => live.jobs.get(jobId);
    a.task = text || job()?.text || 'Tapşırıq';
    a.say(`📝 ${a.task}`);
    if (!a.atHome()) {
      await a.goHome();
      a.say(`📝 ${a.task}`);
    }
    a.status = 'assigned';
    a.anim = 'type';
    try {
      while (!job()?.done) {
        const j = job();
        a.liveProg = j ? Math.min(0.95, 0.04 + (j.chars || 0) / 1800) : 0.04;
        if (j?.tail) a.say('✍️ …' + j.tail.replace(/\s+/g, ' ').slice(-70));
        await a.sleep(0.4);
      }
    } finally {
      a.liveProg = null;
      a._activeJobId = null;
    }
    const finalJob = job();
    a.anim = 'idle';
    if (finalJob?.status === 'cancelled') a.say('🛑 Dayandırıldı');
    else if (finalJob?.error) a.say(`⚠️ Alınmadı: ${a.task}`);
    else a.say(`✅ Hazırdır: ${a.task}`);
    await a.sleep(2.5);
  }, 'task');
}

/* ============================================================
   KAMPANİYA MODALI (#campPop) & PROGRESS BARI (#pipe)
============================================================ */
async function populateCampaignTemplates() {
  const sel = document.getElementById('campTemplate');
  const descEl = document.getElementById('campTplDesc');
  if (!sel) return;

  if (live.on) {
    try {
      const res = await live.getTemplates();
      const list = Array.isArray(res) ? res : (Array.isArray(res?.templates) ? res.templates : null);
      if (list && list.length) cachedTemplates = list;
    } catch {}
  }

  const list = cachedTemplates && cachedTemplates.length ? cachedTemplates : FALLBACK_TEMPLATES;
  const prev = sel.value;
  sel.innerHTML = list.map(t => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('');
  if (prev && list.some(t => t.id === prev)) sel.value = prev;

  const updateDesc = () => {
    const cur = list.find(t => t.id === sel.value) || list[0];
    if (descEl) descEl.textContent = cur?.description || '';
  };
  sel.onchange = updateDesc;
  updateDesc();
}

export function renderPipe() {
  const pipeEl = document.getElementById('pipe');
  const titleEl = document.getElementById('pipeTitle');
  const stepsEl = document.getElementById('pipeSteps');
  if (!pipeEl || !titleEl || !stepsEl) return;

  const c = live.on ? live.camp : localCampaign;
  if (!c) {
    pipeEl.classList.add('hidden');
    return;
  }
  pipeEl.classList.remove('hidden');

  // Offline klassik rejim
  if (!live.on && localCampaign) {
    const done = localCampaign.step >= PIPE.length;
    titleEl.innerHTML = `🚀 «${esc(localCampaign.name)}» <span>${done ? '🎉 Yayımlandı!' : `Addım ${localCampaign.step + 1}/${PIPE.length}`}</span>`;
    stepsEl.innerHTML = PIPE.map((s, i) => {
      const a = byId(s.id);
      const cls = i < localCampaign.step ? 'done' : i === localCampaign.step ? 'act' : '';
      return `<span class="ps ${cls}">${i < localCampaign.step ? '✓' : (a?.def.emoji || '👤')} ${esc(a?.def.name || s.id)} · ${esc(s.task)}</span>`;
    }).join('');
    return;
  }

  const status = String(c.status || '').toLowerCase();
  const isWaiting = status === 'waiting_approval' || status === 'checkpoint' || status === 'paused';
  const isDone = status === 'done' || status === 'completed';
  const isCancelled = status === 'cancelled';
  const isError = status === 'error';
  const isActive = !isDone && !isCancelled && !isError;

  const waveTotal = c.totalWaves || c.waves?.length || 1;
  const waveIdx = Math.min((c.currentWave ?? 0) + 1, waveTotal);
  const waveName = c.waves?.[c.currentWave]?.name || c.waitingCheckpoint?.waveName || '';

  let statusText = `Dalğa ${waveIdx}/${waveTotal}${waveName ? `: ${waveName}` : ''}`;
  if (isWaiting) statusText = `⏸️ Təsdiq gözləyir (Dalğa ${waveIdx}/${waveTotal})`;
  else if (isDone) statusText = '🎉 Hazırdır!';
  else if (isCancelled) statusText = '🛑 Ləğv edildi';
  else if (isError) statusText = `⚠️ Xəta: ${c.error || ''}`;

  const finalFile = c.file || c.finalFile;
  titleEl.innerHTML = `
    <div class="pipe-head-main">
      <b>🚀 «${esc(c.name || c.brief?.name || 'Kampaniya')}»</b>
      <span>${esc(statusText)}</span>
    </div>
    <div class="pipe-actions">
      ${isDone && finalFile ? `<button type="button" class="btn-xs" data-file="${esc(finalFile)}" data-title="Kampaniya: ${esc(c.name)}">📄 Tam hesabat</button>` : ''}
      ${isActive ? `<button type="button" class="btn-xs danger" id="pipeCancelBtn">⏹ Ləğv et</button>` : ''}
      ${!isActive ? `<button type="button" class="btn-xs" id="pipeHideBtn" title="Gizlət">✕</button>` : ''}
    </div>`;

  const steps = Array.isArray(c.steps) && c.steps.length ? c.steps : [];
  let html = steps.map((s) => {
    const a = byId(s.agentId);
    const st = String(s.status || (s.done ? 'done' : 'pending')).toLowerCase();
    const cls = st === 'done' ? 'done' : st === 'running' ? 'act' : st === 'error' ? 'err' : '';
    const icon = st === 'done' ? '✓' : (a?.def.emoji || '👤');
    const reviseBtn = st === 'done' && c.id
      ? `<button type="button" class="ps-btn" data-revise-step="${esc(s.agentId)}" title="Bu addıma düzəliş istə">✏️</button>`
      : '';
    const viewBtn = st === 'done' && s.file
      ? `<button type="button" class="ps-btn" data-file="${esc(s.file)}" data-title="${esc(a?.def.name || s.agentId)}: ${esc(s.task || '')}" title="Nəticəyə bax">📄</button>`
      : '';
    return `<span class="ps ${cls}">${icon} ${esc(a?.def.name || s.agentId)} · ${esc(s.out || s.task || '')}${viewBtn}${reviseBtn}</span>`;
  }).join('');

  if (isWaiting && c.id) {
    html += `
      <div class="pipe-checkpoint">
        <span>⏸️ <b>${esc(c.waitingCheckpoint?.waveName || waveName || 'Mərhələ')}</b> tamamlandı — davam etmək üçün təsdiqləyin:</span>
        <input id="pipeFeedback" placeholder="Rəhbər qeydi (istəyə bağlı)…" autocomplete="off">
        <button type="button" class="btn primary" id="pipeApproveBtn">⏸️ Təsdiqlə & Davam et</button>
      </div>`;
  }

  stepsEl.innerHTML = html;

  const cancelBtn = titleEl.querySelector('#pipeCancelBtn');
  if (cancelBtn && c.id) {
    cancelBtn.onclick = async () => {
      try {
        await live.cancelCampaign(c.id);
        toast('🛑 Kampaniya ləğv edildi');
      } catch (e) {
        toast('⚠️ ' + e.message);
      }
    };
  }

  const hideBtn = titleEl.querySelector('#pipeHideBtn');
  if (hideBtn) {
    hideBtn.onclick = () => {
      live.camp = null;
      renderPipe();
    };
  }

  const approveBtn = stepsEl.querySelector('#pipeApproveBtn');
  if (approveBtn && c.id) {
    approveBtn.onclick = async () => {
      const fb = stepsEl.querySelector('#pipeFeedback')?.value.trim() || '';
      approveBtn.disabled = true;
      try {
        await live.approveCampaign(c.id, fb);
        toast('▶️ Kampaniya davam edir');
      } catch (e) {
        approveBtn.disabled = false;
        toast('⚠️ ' + e.message);
      }
    };
  }

  stepsEl.querySelectorAll('[data-revise-step]').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const agentId = btn.dataset.reviseStep;
      const a = byId(agentId);
      openInlineRevisePrompt(`${a?.def.name || agentId} addımı`, async (fb) => {
        try {
          toast(`✏️ ${a?.def.name || agentId} düzəliş üzərində işləyir…`);
          await live.reviseCampaignStep(c.id, agentId, fb);
          toast('✅ Addım yeniləndi');
        } catch (err) {
          toast('⚠️ ' + err.message);
        }
      });
    };
  });
}

async function startCampaign(payload) {
  const briefName = typeof payload === 'string' ? payload : (payload?.brief?.name || 'Kampaniya');
  if (live.on) {
    try {
      await live.campaign(payload);
      log(null, `🚀 <b>«${esc(briefName)}»</b> kampaniyası başladı — ${live.mode === 'live' ? 'real agentlər işləyir' : 'demo'}`);
    } catch (e) {
      toast('⚠️ ' + e.message);
    }
    return;
  }

  if (localCampaign) {
    toast('🚀 Bir kampaniya artıq gedir');
    return;
  }
  localCampaign = { name: briefName, step: 0 };
  renderPipe();
  log(null, `🚀 <b>«${esc(briefName)}»</b> kampaniyası başladı — brif CMO-ya gedir`);

  for (let i = 0; i < PIPE.length; i++) {
    localCampaign.step = i;
    renderPipe();
    const st = PIPE[i];
    const a = byId(st.id);
    const nx = i + 1 < PIPE.length ? byId(PIPE[i + 1].id) : byId('cmo');
    if (a) {
      await a.run(async () => {
        a.task = `${st.task} («${briefName}»)`;
        a.say(`🚀 ${st.task}`);
        if (!a.atHome()) {
          await a.goHome();
          a.say(`🚀 ${st.task}`);
        }
        a.status = 'campaign';
        a.anim = 'type';
        await a.sleep(rand(5, 7), true);
        a.completed(`${st.task} — «${briefName}»`, true);
        if (nx && nx !== a) {
          if (i + 1 < PIPE.length) {
            nx.run(async () => {
              if (!nx.atHome()) await nx.goHome();
              nx.status = 'campaign';
              nx.anim = 'idle';
              nx.say('⏳ Təhvil gözləyir…');
              await nx.sleep(9999);
            }, 'campaign');
          }
          const sp = sideSpot(nx);
          await a.walkTo(sp.x, sp.z, sp.rot);
          a.anim = 'talk';
          a.say(`📦 ${st.out} hazırdır!`);
          nx.flash(i + 1 < PIPE.length ? '👍 Qəbul etdim, başlayıram!' : '🎉 Əla iş, komanda!', 3);
          await a.sleep(2.6);
        }
      }, 'campaign');
    }
  }

  localCampaign.step = PIPE.length;
  renderPipe();
  for (let k = 0; k < 4; k++) tickKPI(1);
  log(null, `🎉 <b>«${esc(briefName)}»</b> yayımlandı! Dashboard yeniləndi 📈`);
  toast(`🎉 «${briefName}» kampaniyası yayımlandı!`);
  AGENTS.forEach(a => {
    if (a.mode === 'free') a.flash(pick(['🎉', '🥳 Bravo!', '🙌', '🚀 Uğurlar!']), 2.5);
  });
  await gsleep(8);
  localCampaign = null;
  renderPipe();
}

/* ============================================================
   İŞ MƏRKƏZİ (#outPop / #workCenterModal)
============================================================ */
export function refreshWorkCenter() {
  const pop = document.getElementById('outPop');
  if (!pop || !pop.classList.contains('show')) return;
  renderWorkCenterTab();
}

function openWorkCenter(tab = 'files') {
  workCenterTab = tab;
  const open = togglePop('outPop', 'btnOut', true);
  if (open) renderWorkCenterTab();
}

async function renderWorkCenterTab() {
  const wc = document.getElementById('workCenterModal');
  if (!wc) return;

  wc.querySelectorAll('[data-wc-tab]').forEach(b => {
    b.classList.toggle('on', b.dataset.wcTab === workCenterTab);
  });

  const body = document.getElementById('wcBody');
  if (!body) return;

  if (workCenterTab === 'files') {
    if (!live.on) {
      body.innerHTML = '<div class="muted">Faylları görmək üçün körpü server qoşulu olmalıdır.</div>';
      return;
    }
    body.innerHTML = '<div class="muted">Yüklənir…</div>';
    try {
      const list = await fetch('/api/outputs').then(r => r.json());
      cachedOutputs = Array.isArray(list) ? list : [];
      body.innerHTML = cachedOutputs.length
        ? `<div class="wc-files">${cachedOutputs.map(o => `
            <div class="wc-file-row" data-file="${esc(o.f)}" data-title="${esc(o.f.split('/').pop())}">
              <span>📄 ${esc(o.f.replace(/^(tapsiriqlar|kampaniyalar)\//, ''))}</span>
              <span class="muted">${new Date(o.t).toLocaleString('az-AZ', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
            </div>`).join('')}</div>`
        : '<div class="muted">Hələ hazır iş yoxdur. Kiməsə tapşırıq verin və ya kampaniya başladın.</div>';
    } catch {
      body.innerHTML = '<div class="muted">Siyahı açılmadı.</div>';
    }
    return;
  }

  if (workCenterTab === 'kanban') {
    const tasks = Array.isArray(live.kanban) ? live.kanban : [];
    const cols = [
      { key: 'plan', title: 'Plan', match: s => s === 'plan' || s === 'todo' || s === 'backlog' },
      { key: 'in_progress', title: 'İcrada', match: s => s === 'in_progress' || s === 'doing' || s === 'active' },
      { key: 'review', title: 'Yoxlama', match: s => s === 'review' },
      { key: 'done', title: 'Hazır ✓', match: s => s === 'done' || s === 'completed' },
    ];

    if (!live.on) {
      body.innerHTML = '<div class="muted">Canlı Kanban server qoşulu olanda sinxronlaşır.</div>';
      return;
    }

    body.innerHTML = `
      <div class="kb-grid">
        ${cols.map(col => {
          const items = tasks.filter(t => col.match(String(t.status || 'plan').toLowerCase()));
          return `
            <div class="kb-col">
              <div class="kb-col-h"><b>${col.title}</b><span>${items.length}</span></div>
              <div class="kb-cards">
                ${items.length ? items.map(t => {
                  const ag = byId(t.agentId);
                  const f = t.outputFile || t.file || '';
                  return `
                    <div class="kb-card">
                      <div class="kb-who">${ag?.def.emoji || '👤'} <b>${esc(ag?.def.name || t.agentId || '')}</b></div>
                      <div class="kb-ttl">${esc(t.title || t.text || '')}</div>
                      <div class="kb-acts">
                        <select class="kb-move" data-kb-move="${esc(t.id)}">
                          ${cols.map(opt => `<option value="${opt.key}"${col.key === opt.key ? ' selected' : ''}>${opt.title}</option>`).join('')}
                        </select>
                        ${f ? `<button type="button" class="btn-xs" data-file="${esc(f)}" data-title="${esc(t.title || '')}">📄 bax</button>` : ''}
                        <button type="button" class="btn-xs" data-kb-revise="${esc(t.id)}" data-title="${esc(t.title || '')}">✏️ Düzəliş</button>
                      </div>
                    </div>`;
                }).join('') : '<div class="hint2">Boşdur</div>'}
              </div>
            </div>`;
        }).join('')}
      </div>`;

    body.querySelectorAll('[data-kb-move]').forEach(sel => {
      sel.onchange = async () => {
        try {
          await live.updateTask(sel.dataset.kbMove, { status: sel.value });
          renderWorkCenterTab();
        } catch (e) {
          toast('⚠️ ' + e.message);
        }
      };
    });

    body.querySelectorAll('[data-kb-revise]').forEach(btn => {
      btn.onclick = () => {
        openInlineRevisePrompt(btn.dataset.title || 'Tapşırıq', async (fb) => {
          try {
            await live.reviseTask(btn.dataset.kbRevise, fb);
            toast('✏️ Düzəliş göndərildi');
          } catch (e) {
            toast('⚠️ ' + e.message);
          }
        });
      };
    });
    return;
  }

  if (workCenterTab === 'kpi') {
    const kpi = live.kpi || KPI;
    const isReal = kpi.source && kpi.source !== 'demo';
    body.innerHTML = `
      <div class="kpi-panel">
        <div class="kpi-head">
          <span class="chip ${isReal ? 'real-chip' : 'demo-chip'}">${isReal ? '🟢 REAL DATA (' + esc(kpi.source) + ')' : '🟡 DEMO DATA'}</span>
          ${kpi.summary ? `<span class="hint2">${esc(kpi.summary)}</span>` : ''}
        </div>
        <div class="kpi-grid">
          <form id="kpiCsvForm" class="kpi-card">
            <div class="lab2">📥 CSV İdxalı (Meta / Google Ads / GA4)</div>
            <input type="file" id="kpiCsvFile" accept=".csv,text/csv">
            <textarea id="kpiCsvText" rows="5" placeholder="date,reach,clicks,spend,revenue,leads&#10;2026-01-01,45000,1200,350,1400,42"></textarea>
            <button type="submit" class="btn primary">📥 CSV Yüklə və TV-ni Yenilə</button>
          </form>
          <form id="kpiManualForm" class="kpi-card">
            <div class="lab2">✏️ Manual KPI Redaktəsi</div>
            <div class="kpi-fields">
              <label>Əhatə (Reach)<input name="reach" type="number" step="1" value="${Number(kpi.reach) || 0}"></label>
              <label>CTR (%)<input name="ctr" type="number" step="0.01" value="${Number(kpi.ctr) || 0}"></label>
              <label>ROAS (×)<input name="roas" type="number" step="0.1" value="${Number(kpi.roas) || 0}"></label>
              <label>Lead sayı<input name="leads" type="number" step="1" value="${Number(kpi.leads) || 0}"></label>
              <label>Xərc<input name="spend" type="number" step="0.01" value="${Number(kpi.spend) || 0}"></label>
              <label>Gəlir<input name="revenue" type="number" step="0.01" value="${Number(kpi.revenue) || 0}"></label>
              <label>Kliklər<input name="clicks" type="number" step="1" value="${Number(kpi.clicks) || 0}"></label>
            </div>
            <button type="submit" class="btn primary">💾 Yadda saxla</button>
          </form>
        </div>
      </div>`;

    const fileInput = body.querySelector('#kpiCsvFile');
    const txtArea = body.querySelector('#kpiCsvText');
    if (fileInput && txtArea) {
      fileInput.onchange = async () => {
        const f = fileInput.files?.[0];
        if (!f) return;
        txtArea.value = await f.text();
      };
    }

    body.querySelector('#kpiCsvForm').onsubmit = async (e) => {
      e.preventDefault();
      const csv = txtArea?.value.trim() || '';
      if (!csv) { toast('⚠️ CSV mətni və ya faylı seçin'); return; }
      if (!live.on) { toast('⚠️ CSV yükləmək üçün server lazımdır'); return; }
      try {
        const res = await live.uploadKpiCsv(csv);
        const nextKpi = res?.kpi || res;
        if (nextKpi) {
          live.kpi = nextKpi;
          setKpiData(nextKpi);
        }
        toast('✅ Real KPI CSV yükləndi — divar TV yeniləndi!');
        renderWorkCenterTab();
      } catch (err) {
        toast('⚠️ ' + err.message);
      }
    };

    body.querySelector('#kpiManualForm').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const next = {
        source: 'manual',
        reach: Number(fd.get('reach')) || 0,
        ctr: Number(fd.get('ctr')) || 0,
        roas: Number(fd.get('roas')) || 0,
        leads: Number(fd.get('leads')) || 0,
        spend: Number(fd.get('spend')) || 0,
        revenue: Number(fd.get('revenue')) || 0,
        clicks: Number(fd.get('clicks')) || 0,
        hist: kpi.hist,
      };
      if (live.on) {
        try {
          const res = await live.saveKpi(next);
          const saved = res?.kpi || res || next;
          live.kpi = saved;
          setKpiData(saved);
          toast('✅ Real KPI yadda saxlandı — divar TV yeniləndi!');
          renderWorkCenterTab();
        } catch (err) {
          toast('⚠️ ' + err.message);
        }
      } else {
        setKpiData(next);
        toast('✅ KPI yeniləndi (lokal)');
      }
    };
    return;
  }

  if (workCenterTab === 'usage') {
    const u = live.usage || {};
    const byAg = Object.entries(u.byAgent || {}).sort((a, b) => (b[1].costUsd || 0) - (a[1].costUsd || 0));
    body.innerHTML = `
      <div class="usage-panel">
        <div class="usage-summary">
          <div class="u-stat"><small>Ümumi xərc</small><b>$${Number(u.totalCostUsd || 0).toFixed(4)}</b></div>
          <div class="u-stat"><small>Giriş token</small><b>${Number(u.totalInputTokens || 0).toLocaleString('en-US')}</b></div>
          <div class="u-stat"><small>Çıxış token</small><b>${Number(u.totalOutputTokens || 0).toLocaleString('en-US')}</b></div>
          <div class="u-stat"><small>Çağırışlar</small><b>${Number(u.calls || 0)}</b></div>
        </div>
        <div class="lab2" style="margin-top:10px">Agentlər üzrə bölgü</div>
        <div class="usage-list">
          ${byAg.length ? byAg.map(([id, st]) => {
            const ag = byId(id);
            return `
              <div class="usage-row">
                <span>${ag?.def.emoji || '👤'} <b>${esc(ag?.def.name || id)}</b> <small class="muted">${st.calls || 0} çağırış</small></span>
                <span>${Number(st.inputTokens || 0).toLocaleString('en-US')} / ${Number(st.outputTokens || 0).toLocaleString('en-US')} tok · <b>$${Number(st.costUsd || 0).toFixed(4)}</b></span>
              </div>`;
          }).join('') : '<div class="muted">Hələ token istifadəsi qeydə alınmayıb.</div>'}
        </div>
      </div>`;
    return;
  }

  if (workCenterTab === 'learning') {
    if (!live.on) {
      body.innerHTML = '<div class="muted">Öyrənmə dashboard-u server qoşulu olanda görünür.</div>';
      return;
    }
    let dash = live.learningDashboard;
    if (!dash) {
      body.innerHTML = '<div class="muted">Yüklənir…</div>';
      try {
        const res = await live.getLearningDashboard();
        dash = res?.dashboard || res;
      } catch {
        body.innerHTML = '<div class="muted">Öyrənmə məlumatı açılmadı.</div>';
        return;
      }
    }
    if (!dash) return;
    for (const agD of dash.agents || []) {
      if (agD?.agentId) cachedDashboards.set(agD.agentId, agD);
    }

    const top = Array.isArray(dash.topLearners) ? dash.topLearners : [];
    body.innerHTML = `
      <div class="usage-panel">
        <div class="kpi-head">
          <span class="chip ${dash.autoStudy ? 'real-chip' : ''}">${dash.autoStudy ? '🟢 Fon Öyrənməsi Aktiv (CPU dostu)' : '⚪ Fon Öyrənməsi Söndürülüb'}</span>
          <button type="button" class="btn-xs" id="wcToggleAutoStudy">${dash.autoStudy ? '⏸️ Dayandır' : '▶️ Aktiv et'}</button>
          <button type="button" class="btn-xs" id="wcRefreshLearning">↻ Yenilə</button>
        </div>
        <div class="learn-grid">
          <div class="u-stat"><small>Ümumi Epoxa (Epochs)</small><b>${Number(dash.totalEpochs || 0)}</b></div>
          <div class="u-stat"><small>Ümumi XP</small><b>${Number(dash.totalXp || 0)}</b></div>
          <div class="u-stat"><small>Orta Səviyyə</small><b>Lv.${Number(dash.avgLevel || 1).toFixed(1)}</b></div>
          <div class="u-stat"><small>Bacarıq Sayı</small><b>${Number(dash.totalSkills || 0)}</b></div>
          <div class="u-stat"><small>Kompüter Faylları</small><b>${Number(dash.totalComputerFiles || 0)}</b></div>
          <div class="u-stat"><small>RAM İzi (Float32 MLP)</small><b>${Number(dash.ramFootprintMb || 0).toFixed(3)} MB</b></div>
        </div>
        <div class="lab2" style="margin-top:12px">🏆 Ən Çox Öyrənənlər</div>
        <div class="lb-list">
          ${top.length ? top.map((it, idx) => {
            const ag = byId(it.agentId);
            return `
              <div class="lb-row" data-lb-agent="${esc(it.agentId)}">
                <span><b>#${idx + 1}</b> ${ag?.def.emoji || '👤'} <b>${esc(ag?.def.name || it.agentId)}</b> <span class="lvl-badge">Lv.${it.level || 1}</span></span>
                <span class="muted">${it.xp || 0} XP · ${it.epochs || 0} epoxa · Loss ${Number(it.avgLoss || 0).toFixed(3)}</span>
              </div>`;
          }).join('') : '<div class="hint2">Hələ öyrənmə statistikası yoxdur.</div>'}
        </div>
      </div>`;

    body.querySelector('#wcRefreshLearning')?.addEventListener('click', async () => {
      try {
        await live.getLearningDashboard();
        renderWorkCenterTab();
        rebuildTeamList();
      } catch (e) {
        toast('⚠️ ' + e.message);
      }
    });

    body.querySelector('#wcToggleAutoStudy')?.addEventListener('click', async () => {
      try {
        await live.saveSettings({ autoStudy: !dash.autoStudy });
        await live.getLearningDashboard();
        renderWorkCenterTab();
        toast(!dash.autoStudy ? '🧠 Fon öyrənməsi aktiv edildi' : '⏸️ Fon öyrənməsi dayandırıldı');
      } catch (e) {
        toast('⚠️ ' + e.message);
      }
    });

    body.querySelectorAll('[data-lb-agent]').forEach(row => {
      row.onclick = () => {
        const ag = byId(row.dataset.lbAgent);
        if (ag) {
          togglePop('outPop', 'btnOut', false);
          select(ag, true);
          setTab('dash');
        }
      };
    });
  }
}

export function refreshLearningUI() {
  for (const agD of live.learningDashboard?.agents || []) {
    if (agD?.agentId) cachedDashboards.set(agD.agentId, agD);
  }
  rebuildTeamList();
  if (workCenterTab === 'learning') refreshWorkCenter();
}

/* ============================================================
   WORKSPACE / MÜŞTƏRİ MANAGER MODALI (#wsModal)
============================================================ */
function ensureWorkspaceModal() {
  if (document.getElementById('wsModal')) return;
  document.body.insertAdjacentHTML(
    'beforeend',
    `<div id="wsModal">
      <div class="ws-box glass">
        <div class="ws-hd">
          <b>🏢 Müştərilər / İş Sahələri</b>
          <button type="button" class="btn-xs" id="wsNewBtn">➕ Yeni</button>
          <button type="button" class="btn-xs" id="wsCloseBtn">✕</button>
        </div>
        <div class="ws-body" id="wsBody"></div>
      </div>
    </div>`,
  );
  const modal = document.getElementById('wsModal');
  modal.onclick = (e) => { if (e.target === modal) closeWorkspaceModal(); };
  document.getElementById('wsCloseBtn').onclick = closeWorkspaceModal;
  document.getElementById('wsNewBtn').onclick = () => {
    wsEditingId = '__new__';
    renderWorkspaceModal();
  };
}

export async function openWorkspaceModal() {
  ensureWorkspaceModal();
  if (live.on) {
    try {
      const res = await live.getWorkspaces();
      if (Array.isArray(res)) live.workspaces = res;
      else if (Array.isArray(res?.workspaces)) {
        live.workspaces = res.workspaces;
        if (res.activeWorkspace) live.activeWorkspace = res.activeWorkspace;
      }
    } catch {}
  }
  wsEditingId = live.activeWorkspace?.id || live.workspaces[0]?.id || 'default';
  renderWorkspaceModal();
  document.getElementById('wsModal').classList.add('show');
}

export function closeWorkspaceModal() {
  document.getElementById('wsModal')?.classList.remove('show');
}

function renderWorkspaceModal() {
  const body = document.getElementById('wsBody');
  if (!body) return;
  const list = live.workspaces.length
    ? live.workspaces
    : (live.activeWorkspace ? [live.activeWorkspace] : [{ id: 'default', name: 'Əsas iş sahəsi' }]);

  const activeId = live.activeWorkspace?.id || 'default';
  const current = wsEditingId === '__new__'
    ? { id: '', name: '', company: '', product: '', audience: '', tone: '', forbidden: '', channels: '', budget: '' }
    : (list.find(w => w.id === wsEditingId) || list[0]);

  const canDelete = current?.id && current.id !== 'default' && list.length > 1;

  body.innerHTML = `
    <div class="ws-layout">
      <div class="ws-list">
        ${list.map(w => `
          <div class="ws-item ${w.id === current?.id ? 'sel' : ''}" data-ws-edit="${esc(w.id)}">
            <div class="ws-item-t">
              <b>${w.id === activeId ? '🟢 ' : ''}${esc(w.name || w.company || w.id)}</b>
              ${w.company ? `<small>${esc(w.company)}</small>` : ''}
            </div>
            ${w.id !== activeId ? `<button type="button" class="btn-xs" data-ws-act="${esc(w.id)}">Seç</button>` : '<span class="chip">Aktiv</span>'}
          </div>`).join('')}
      </div>
      <form class="ws-form" id="wsForm">
        <div class="ws-grid">
          <label>Ad *<input name="name" required value="${esc(current?.name || '')}" placeholder="məs: Ulduz Kofe"></label>
          <label>Şirkət<input name="company" value="${esc(current?.company || '')}" placeholder="məs: Ulduz Coffee MMC"></label>
          <label>Məhsul / Xidmət<input name="product" value="${esc(current?.product || '')}" placeholder="Qəhvə və desertlər"></label>
          <label>Hədəf auditoriya<input name="audience" value="${esc(current?.audience || '')}" placeholder="20–38 yaş, ofis işçiləri"></label>
          <label>Brend tonu<input name="tone" value="${esc(current?.tone || '')}" placeholder="Səmimi, isti, müasir"></label>
          <label>Qadağan sözlər<input name="forbidden" value="${esc(current?.forbidden || '')}" placeholder="ucuz, keyfiyyətsiz"></label>
          <label>Aktiv kanallar<input name="channels" value="${esc(current?.channels || '')}" placeholder="Instagram, TikTok, Google"></label>
          <label>Aylıq büdcə<input name="budget" value="${esc(current?.budget || '')}" placeholder="3000 AZN"></label>
        </div>
        <div class="ws-form-acts">
          ${canDelete ? `<button type="button" class="btn danger" id="wsDelBtn">🗑️ Sil</button>` : '<span></span>'}
          <button type="submit" class="btn primary">💾 Yadda saxla</button>
        </div>
      </form>
    </div>`;

  body.querySelectorAll('[data-ws-edit]').forEach(el => {
    el.onclick = (e) => {
      if (e.target.closest('[data-ws-act]')) return;
      wsEditingId = el.dataset.wsEdit;
      renderWorkspaceModal();
    };
  });

  body.querySelectorAll('[data-ws-act]').forEach(btn => {
    btn.onclick = async (e) => {
      e.stopPropagation();
      try {
        await live.setActiveWorkspace(btn.dataset.wsAct);
        toast('🏢 İş sahəsi dəyişdirildi');
      } catch (err) {
        toast('⚠️ ' + err.message);
      }
    };
  });

  const delBtn = body.querySelector('#wsDelBtn');
  if (delBtn && current?.id) {
    delBtn.onclick = async () => {
      try {
        await live.deleteWorkspace(current.id);
        wsEditingId = 'default';
        toast('🗑️ İş sahəsi silindi');
        openWorkspaceModal();
      } catch (err) {
        toast('⚠️ ' + err.message);
      }
    };
  }

  body.querySelector('#wsForm').onsubmit = async (e) => {
    e.preventDefault();
    if (!live.on) { toast('⚠️ İş sahəsi üçün körpü server lazımdır'); return; }
    const fd = new FormData(e.target);
    const payload = {
      ...(current?.id ? { id: current.id } : {}),
      name: String(fd.get('name') || '').trim(),
      company: String(fd.get('company') || '').trim(),
      product: String(fd.get('product') || '').trim(),
      audience: String(fd.get('audience') || '').trim(),
      tone: String(fd.get('tone') || '').trim(),
      forbidden: String(fd.get('forbidden') || '').trim(),
      channels: String(fd.get('channels') || '').trim(),
      budget: String(fd.get('budget') || '').trim(),
    };
    try {
      const res = await live.saveWorkspace(payload);
      const saved = res?.workspace || res;
      if (saved?.id) {
        wsEditingId = saved.id;
        if (current?.id === '' || wsEditingId !== activeId) {
          await live.setActiveWorkspace(saved.id).catch(() => {});
        }
      }
      refreshWorkspaceUI();
      renderWorkspaceModal();
      toast('✅ İş sahəsi yadda saxlandı');
    } catch (err) {
      toast('⚠️ ' + err.message);
    }
  };
}

/* ============================================================
   ÇOX-AGENTLİ MÜZAKİRƏ MODALI (#discussModal) & CANLI BAR (#discussBar)
============================================================ */
function ensureDiscussModal() {
  if (document.getElementById('discussModal')) return;
  document.body.insertAdjacentHTML(
    'beforeend',
    `<div id="discussModal" class="modal-overlay">
      <div class="modal-box glass">
        <div class="modal-hd">
          <b>🗣️ Komanda Müzakirəsi Başlat</b>
          <button type="button" class="btn-xs" id="discCloseBtn">✕</button>
        </div>
        <div class="modal-body" id="discBody"></div>
      </div>
    </div>`,
  );
  const modal = document.getElementById('discussModal');
  modal.onclick = (e) => { if (e.target === modal) closeDiscussModal(); };
  document.getElementById('discCloseBtn').onclick = closeDiscussModal;
}

export function closeDiscussModal() {
  document.getElementById('discussModal')?.classList.remove('show');
}

export async function openDiscussModal() {
  ensureDiscussModal();
  const modal = document.getElementById('discussModal');
  modal.classList.add('show');
  await renderDiscussModal();
}

async function renderDiscussModal() {
  const body = document.getElementById('discBody');
  if (!body) return;

  let past = [];
  if (live.on) {
    try {
      const res = await live.getDiscussions();
      past = Array.isArray(res) ? res : (Array.isArray(res?.discussions) ? res.discussions : []);
    } catch {}
  }

  body.innerHTML = `
    <div style="display:flex;flex-direction:column;gap:14px">
      <form id="discForm" class="ws-form">
        <label class="set-field">Mövzu *
          <input id="discTopic" required maxlength="240" placeholder="məs: Yeni məhsul üçün TikTok &amp; Meta Ads kampaniya strategiyası" autocomplete="off">
        </label>
        <label class="set-field">Məqsəd (istəyə bağlı)
          <input id="discGoal" maxlength="240" placeholder="məs: İlk 30 gündə +40% lead və 4.0× ROAS" autocomplete="off">
        </label>
        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px">
            <span class="lab2">İştirakçılar (${discussSelectedIds.size ? `${discussSelectedIds.size} seçilib` : '✨ Avtomatik seç'})</span>
            <button type="button" class="btn-xs" id="discAutoBtn">✨ Avtomatik (Hamısını təmizlə)</button>
          </div>
          <div class="part-grid" id="discPartChips">
            ${AGENTS.map(a => `
              <button type="button" class="part-chip ${discussSelectedIds.has(a.id) ? 'on' : ''}" data-disc-part="${esc(a.id)}">
                ${a.def.emoji || '👤'} ${esc(a.def.name)} <small class="muted">${esc(a.def.role)}</small>
              </button>`).join('')}
          </div>
        </div>
        <div class="camp-row" style="align-items:center">
          <label class="set-field">Raund sayı
            <select id="discRounds">
              <option value="1">1 raund (Sürətli)</option>
              <option value="2" selected>2 raund (Balanslı)</option>
              <option value="3">3 raund (Dərin debat)</option>
            </select>
          </label>
          <label class="camp-check" style="margin-top:14px">
            <input type="checkbox" id="discResearch" checked> 🌐 Veb / bilik araşdırması daxil et
          </label>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px">
          <button type="submit" class="btn primary" id="discStartBtn">🗣️ Müzakirəni Başlat</button>
        </div>
      </form>

      ${past.length ? `
        <div>
          <div class="lab2" style="margin-bottom:6px">Son Müzakirələr</div>
          <div style="display:flex;flex-direction:column;gap:6px;max-height:180px;overflow:auto">
            ${past.slice(0, 8).map(d => `
              <div class="roster-row">
                <div style="min-width:0">
                  <b>${esc(d.topic)}</b>
                  <div class="hint2">${esc(d.status || '')} · ${d.rounds || 2} raund · ${(d.messages || []).length} çıxış</div>
                </div>
                <div class="dh-acts">
                  ${d.proposalFile ? `<button type="button" class="btn-xs" data-file="${esc(d.proposalFile)}" data-title="Təklif: ${esc(d.topic)}">📄 bax</button>` : ''}
                  <button type="button" class="btn-xs" data-disc-view="${esc(d.id)}">👁️ Aç</button>
                </div>
              </div>`).join('')}
          </div>
        </div>` : ''}
    </div>`;

  body.querySelector('#discAutoBtn').onclick = () => {
    discussSelectedIds.clear();
    renderDiscussModal();
  };

  body.querySelectorAll('[data-disc-part]').forEach(btn => {
    btn.onclick = () => {
      const id = btn.dataset.discPart;
      if (discussSelectedIds.has(id)) discussSelectedIds.delete(id);
      else {
        if (discussSelectedIds.size >= 5) {
          toast('⚠️ Ən çox 5 iştirakçı seçilə bilər');
          return;
        }
        discussSelectedIds.add(id);
      }
      renderDiscussModal();
    };
  });

  body.querySelectorAll('[data-disc-view]').forEach(btn => {
    btn.onclick = () => {
      const found = past.find(x => x.id === btn.dataset.discView);
      if (!found) return;
      live.activeDiscussion = found;
      discussBarHidden = false;
      discussBarExpanded = true;
      closeDiscussModal();
      refreshDiscussBar();
    };
  });

  body.querySelector('#discForm').onsubmit = async (e) => {
    e.preventDefault();
    if (!live.on) { toast('⚠️ Müzakirə üçün körpü server lazımdır'); return; }
    const topic = body.querySelector('#discTopic').value.trim();
    const goal = body.querySelector('#discGoal').value.trim();
    const rounds = Number(body.querySelector('#discRounds').value) || 2;
    const includeResearch = body.querySelector('#discResearch').checked;
    const participantIds = [...discussSelectedIds];
    const startBtn = body.querySelector('#discStartBtn');
    if (!topic) return;

    startBtn.disabled = true;
    try {
      const res = await live.startDiscussion({ topic, goal, participantIds, rounds, includeResearch });
      const disc = res?.discussion || res;
      if (disc && disc.id) live.activeDiscussion = disc;
      discussBarHidden = false;
      discussBarExpanded = true;
      closeDiscussModal();
      refreshDiscussBar();
      toast('🗣️ Komanda müzakirəsi başladı!');
    } catch (err) {
      toast('⚠️ ' + err.message);
      startBtn.disabled = false;
    }
  };
}

export function refreshDiscussBar(ev = null) {
  const bar = document.getElementById('discussBar');
  if (!bar) return;
  if (ev?.phase === 'start') {
    discussBarHidden = false;
    discussBarExpanded = true;
  }

  const d = live.activeDiscussion;
  if (!d || discussBarHidden) {
    bar.classList.add('hidden');
    return;
  }
  bar.classList.remove('hidden');

  const isRunning = d.status === 'running';
  const stLabel = isRunning
    ? (d._stream?.synthesizing ? '📝 Təklifi sintez edir…' : `🗣️ Raund ${d.currentRound || 1}/${d.rounds || 2}`)
    : d.status === 'done'
      ? '✅ Təklif hazırdır'
      : d.status === 'cancelled'
        ? '🛑 Dayandırıldı'
        : `⚠️ ${d.error || 'Xəta'}`;

  const stream = d._stream;
  const streamAgent = stream?.agentId ? byId(stream.agentId) : null;
  const streamTail = stream?.tail ? String(stream.tail).replace(/\s+/g, ' ').slice(-120) : '';

  const messages = Array.isArray(d.messages) ? d.messages : [];

  bar.innerHTML = `
    <div class="db-hd">
      <b style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">🗣️ ${esc(d.topic || 'Müzakirə')}</b>
      <span class="chip">${esc(stLabel)}</span>
      ${d.proposalFile ? `<button type="button" class="btn-xs" data-file="${esc(d.proposalFile)}" data-title="Komanda Təklifi: ${esc(d.topic)}">📄 bax</button>` : ''}
      ${isRunning ? `<button type="button" class="btn-xs danger" id="dbCancelBtn">⏹ Dayandır</button>` : ''}
      <button type="button" class="btn-xs" id="dbToggleBtn">${discussBarExpanded ? '▴' : '▾'}</button>
      ${!isRunning ? `<button type="button" class="btn-xs" id="dbHideBtn" title="Gizlət">✕</button>` : ''}
    </div>
    ${stream ? `
      <div class="db-stream">
        <b>${streamAgent?.def.emoji || '💬'} ${esc(streamAgent?.def.name || stream.agentName || stream.agentId || '')}:</b>
        ${streamTail ? esc(streamTail) : (stream.synthesizing ? 'Yekun təklif hazırlanır…' : 'Fikrini formalaşdırır…')}
      </div>` : ''}
    ${discussBarExpanded ? `
      <div class="db-log" id="dbLog">
        ${messages.length ? messages.map(m => `
          <div class="db-msg">
            <div class="db-msg-h">
              <span>${m.emoji || byId(m.agentId)?.def.emoji || '👤'} <b>${esc(m.name || m.agentId)}</b> <small class="muted">· ${esc(m.role || '')}</small></span>
              <span class="muted">Raund ${m.round || 1}</span>
            </div>
            <div>${renderMarkdown(m.text || '')}</div>
          </div>`).join('') : '<div class="hint2">İştirakçılar görüş otağına toplaşır…</div>'}
      </div>` : ''}`;

  const logEl = bar.querySelector('#dbLog');
  if (logEl) logEl.scrollTop = logEl.scrollHeight;

  bar.querySelector('#dbToggleBtn').onclick = () => {
    discussBarExpanded = !discussBarExpanded;
    refreshDiscussBar();
  };
  bar.querySelector('#dbHideBtn')?.addEventListener('click', () => {
    discussBarHidden = true;
    refreshDiscussBar();
  });
  bar.querySelector('#dbCancelBtn')?.addEventListener('click', async () => {
    try {
      await live.cancelDiscussion(d.id);
      toast('🛑 Müzakirə dayandırıldı');
    } catch (err) {
      toast('⚠️ ' + err.message);
    }
  });
}

/* ============================================================
   AGENT BAZARI MODALI (#marketModal)
============================================================ */
function ensureMarketModal() {
  if (document.getElementById('marketModal')) return;
  document.body.insertAdjacentHTML(
    'beforeend',
    `<div id="marketModal" class="modal-overlay">
      <div class="modal-box glass">
        <div class="modal-hd">
          <b>🏪 Agent Bazarı &amp; Heyət İdarəsi</b>
          <button type="button" class="btn-xs" id="mktCloseBtn">✕</button>
        </div>
        <div class="m-tabs" id="mktTabs">
          <button type="button" data-mkt-tab="market">🛒 Bazar</button>
          <button type="button" data-mkt-tab="active">👥 Aktiv Heyət</button>
          <button type="button" data-mkt-tab="alumni">🧳 Keçmiş İşçilər</button>
        </div>
        <div class="modal-body" id="mktBody"></div>
      </div>
    </div>`,
  );
  const modal = document.getElementById('marketModal');
  modal.onclick = (e) => { if (e.target === modal) closeMarketModal(); };
  document.getElementById('mktCloseBtn').onclick = closeMarketModal;
  modal.querySelectorAll('[data-mkt-tab]').forEach(btn => {
    btn.onclick = () => {
      marketTab = btn.dataset.mktTab;
      renderMarketModal();
    };
  });
}

export function closeMarketModal() {
  document.getElementById('marketModal')?.classList.remove('show');
}

export async function openMarketModal(tab = marketTab) {
  marketTab = tab;
  ensureMarketModal();
  document.getElementById('marketModal').classList.add('show');
  await renderMarketModal();
}

export function refreshMarketModal() {
  const modal = document.getElementById('marketModal');
  if (modal && modal.classList.contains('show')) {
    renderMarketModal();
  }
}

async function renderMarketModal() {
  const modal = document.getElementById('marketModal');
  const body = document.getElementById('mktBody');
  if (!modal || !body) return;

  modal.querySelectorAll('[data-mkt-tab]').forEach(b => b.classList.toggle('on', b.dataset.mktTab === marketTab));

  if (!live.on) {
    body.innerHTML = '<div class="muted">Bazar və dinamik heyət idarəsi körpü server qoşulu olanda işləyir.</div>';
    return;
  }

  body.innerHTML = '<div class="muted">Yüklənir…</div>';

  if (marketTab === 'market') {
    try {
      const res = await live.getMarketplace();
      const listings = Array.isArray(res) ? res : (Array.isArray(res?.listings) ? res.listings : []);
      body.innerHTML = `
        <div class="mkt-toolbar">
          <span class="hint2">${listings.length} təlimli mütəxəssis və ya paylaşılmış agent</span>
          <label class="btn" style="cursor:pointer">
            📥 .agent.json İdxal et
            <input type="file" id="mktImportFile" accept=".json,.agent.json" style="display:none">
          </label>
        </div>
        <div class="mkt-grid">
          ${listings.map(l => {
            const ag = l.agent || {};
            const deptCol = DEPTS[ag.dept]?.color || '#64748b';
            const skills = Array.isArray(ag.skills) ? ag.skills : [];
            const isInstalled = Boolean(l.installed || byId(ag.id));
            return `
              <div class="mkt-card">
                <div class="mkt-head">
                  <div class="mkt-av" style="background:${deptCol}26">${ag.emoji || '👤'}</div>
                  <div style="min-width:0;flex:1">
                    <div style="font-weight:800">${esc(ag.name || l.id)} <span class="lvl-badge">Lv.${l.level || 1}</span></div>
                    <div class="hint2">${esc(ag.role || '')}</div>
                  </div>
                </div>
                <div class="mkt-pitch">${esc(l.pitch || '')}</div>
                <div class="skills">${skills.slice(0, 5).map(s => `<span class="chip">${esc(s)}</span>`).join('')}</div>
                <div class="mkt-acts">
                  <span class="hint2">${esc(l.priceLabel || 'Pulsuz')} · ${l.skillsCount || skills.length} skill</span>
                  ${isInstalled
                    ? `<span class="chip real-chip">✅ İşdədir</span>`
                    : `<button type="button" class="btn primary" data-mkt-hire="${esc(l.id)}">➕ İşə götür</button>`}
                </div>
              </div>`;
          }).join('')}
        </div>`;

      body.querySelector('#mktImportFile')?.addEventListener('change', async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        try {
          const parsed = JSON.parse(await f.text());
          const impRes = await live.importAgentBundle(parsed, true);
          toast(`✅ ${impRes?.agent?.name || 'Agent'} idxal edildi və işə götürüldü!`);
          await live.getRoster().catch(() => {});
          renderMarketModal();
        } catch (err) {
          toast('⚠️ İdxal xətası: ' + err.message);
        }
      });

      body.querySelectorAll('[data-mkt-hire]').forEach(btn => {
        btn.onclick = async () => {
          btn.disabled = true;
          try {
            const resHire = await live.hireMarketplace(btn.dataset.mktHire);
            toast(`🎉 ${resHire?.agent?.name || 'Yeni işçi'} ofisə qoşuldu!`);
            await live.getRoster().catch(() => {});
            renderMarketModal();
          } catch (err) {
            btn.disabled = false;
            toast('⚠️ ' + err.message);
          }
        };
      });
    } catch {
      body.innerHTML = '<div class="muted">Bazar siyahısı açılmadı.</div>';
    }
    return;
  }

  if (marketTab === 'active' || marketTab === 'alumni') {
    try {
      await live.getRoster().catch(() => {});
    } catch {}
    const active = live.roster?.active?.length ? live.roster.active : AGENTS.map(a => a.def);
    const alumni = live.roster?.alumni || [];

    if (marketTab === 'active') {
      body.innerHTML = `
        <div style="display:flex;flex-direction:column;gap:8px">
          <div class="hint2">Aktiv heyət: <b>${active.length}</b> nəfər (minimum 2 nəfər qalmalıdır)</div>
          ${active.map(ag => `
            <div class="roster-row">
              <div class="roster-info">
                <div class="av" style="background:${(DEPTS[ag.dept]?.color || '#64748b')}26">${ag.emoji || '👤'}</div>
                <div>
                  <b>${esc(ag.name)}</b> <span class="muted">· ${esc(ag.role)}</span>
                  <div class="hint2">${esc(DEPTS[ag.dept]?.name || ag.dept)}</div>
                </div>
              </div>
              <div class="dh-acts">
                <button type="button" class="btn-xs" data-rost-pub="${esc(ag.id)}">📤 Bazarda Paylaş</button>
                <button type="button" class="btn-xs" data-rost-exp="${esc(ag.id)}">⬇️ .agent.json İxrac et</button>
                <button type="button" class="btn-xs danger" data-rost-fire="${esc(ag.id)}" ${active.length <= 2 ? 'disabled' : ''}>🚪 İşdən çıxar</button>
              </div>
            </div>`).join('')}
        </div>`;

      body.querySelectorAll('[data-rost-pub]').forEach(btn => {
        btn.onclick = async () => {
          const ag = active.find(x => x.id === btn.dataset.rostPub);
          const pitch = window.prompt(`📤 «${ag?.name || btn.dataset.rostPub}» üçün Bazar təqdimatı:`, `${ag?.name || ''} — ${ag?.role || ''}`);
          if (pitch === null) return;
          try {
            await live.publishAgent({ agentId: btn.dataset.rostPub, pitch: pitch.trim() });
            toast('🏪 Bazarda paylaşıldı!');
          } catch (err) {
            toast('⚠️ ' + err.message);
          }
        };
      });

      body.querySelectorAll('[data-rost-exp]').forEach(btn => {
        btn.onclick = async () => {
          const id = btn.dataset.rostExp;
          try {
            const res = await live.exportAgentBundle(id);
            downloadJsonFile(`${id}.agent.json`, res?.bundle || res);
            toast(`⬇️ ${id}.agent.json endirildi`);
          } catch (err) {
            toast('⚠️ ' + err.message);
          }
        };
      });

      body.querySelectorAll('[data-rost-fire]').forEach(btn => {
        btn.onclick = async () => {
          const id = btn.dataset.rostFire;
          const ag = active.find(x => x.id === id);
          const reason = window.prompt(`🚪 «${ag?.name || id}» üçün çıxarılma səbəbi (istəyə bağlı):`, '');
          if (reason === null) return;
          try {
            await live.fireAgent(id, reason.trim());
            toast(`🧳 ${ag?.name || id} işdən çıxarıldı`);
            renderMarketModal();
          } catch (err) {
            toast('⚠️ ' + err.message);
          }
        };
      });
    } else {
      body.innerHTML = `
        <div style="display:flex;flex-direction:column;gap:8px">
          ${alumni.length ? alumni.map(ag => `
            <div class="roster-row">
              <div class="roster-info">
                <div class="av" style="background:${(DEPTS[ag.dept]?.color || '#64748b')}26">${ag.emoji || '👤'}</div>
                <div>
                  <b>${esc(ag.name)}</b> <span class="muted">· ${esc(ag.role)}</span>
                  <div class="hint2">${ag.reason ? `Səbəb: ${esc(ag.reason)}` : 'Keçmiş əməkdaş'}</div>
                </div>
              </div>
              <button type="button" class="btn primary" data-rost-rehire="${esc(ag.id)}">♻️ Yenidən işə götür</button>
            </div>`).join('') : '<div class="muted">Hələ işdən çıxarılmış keçmiş əməkdaş yoxdur.</div>'}
        </div>`;

      body.querySelectorAll('[data-rost-rehire]').forEach(btn => {
        btn.onclick = async () => {
          const al = alumni.find(x => x.id === btn.dataset.rostRehire);
          if (!al) return;
          btn.disabled = true;
          try {
            await live.hireAgent(al);
            toast(`♻️ ${al.name} yenidən işə götürüldü!`);
            renderMarketModal();
          } catch (err) {
            btn.disabled = false;
            toast('⚠️ ' + err.message);
          }
        };
      });
    }
  }
}

/* ============================================================
   MODEL & API AYARLARI MODALI (#settingsModal)
============================================================ */
function ensureSettingsModal() {
  if (document.getElementById('settingsModal')) return;
  document.body.insertAdjacentHTML(
    'beforeend',
    `<div id="settingsModal" class="modal-overlay">
      <div class="modal-box glass">
        <div class="modal-hd">
          <b>⚙️ Model &amp; API Ayarları (Hot-Swap)</b>
          <button type="button" class="btn-xs" id="setCloseBtn">✕</button>
        </div>
        <div class="modal-body" id="setBody"></div>
      </div>
    </div>`,
  );
  const modal = document.getElementById('settingsModal');
  modal.onclick = (e) => { if (e.target === modal) closeSettingsModal(); };
  document.getElementById('setCloseBtn').onclick = closeSettingsModal;
}

export function closeSettingsModal() {
  document.getElementById('settingsModal')?.classList.remove('show');
}

export async function openSettingsModal() {
  ensureSettingsModal();
  document.getElementById('settingsModal').classList.add('show');
  if (live.on) {
    try { await live.getSettings(); } catch {}
  }
  renderSettingsModal();
}

export function refreshSettingsModal() {
  const modal = document.getElementById('settingsModal');
  if (modal && modal.classList.contains('show')) {
    renderSettingsModal();
  }
}

function renderSettingsModal() {
  const body = document.getElementById('setBody');
  if (!body) return;

  if (!live.on) {
    body.innerHTML = '<div class="muted">Model və API ayarlarını dəyişmək üçün körpü server qoşulu olmalıdır (`node server.mjs`).</div>';
    return;
  }

  const s = live.settings || {
    provider: live.provider || 'claude-cli',
    model: live.model || 'sonnet',
    chatModel: live.chatModel || 'haiku',
    baseUrl: '',
    autoStudy: false,
    maskedKeys: {},
  };

  const providersList = [
    ['claude-cli', 'Claude CLI (lokal sessiya)'],
    ['anthropic', 'Anthropic API'],
    ['openai', 'OpenAI API'],
    ['gemini', 'Google Gemini API'],
    ['custom', 'Custom / Ollama / OpenRouter (OpenAI-compatible)'],
    ['mock', 'Demo Rejim (AI çağırılmır)'],
  ];

  const presets = [
    ['Claude Sonnet/Haiku', 'sonnet', 'haiku'],
    ['GPT-4o / Mini', 'gpt-4o', 'gpt-4o-mini'],
    ['Gemini 2.5 Flash', 'gemini-2.5-flash', 'gemini-2.5-flash'],
    ['Gemini 2.5 Pro', 'gemini-2.5-pro', 'gemini-2.5-flash'],
    ['Llama 3.2 (Ollama)', 'llama3.2', 'llama3.2'],
  ];

  const keyMeta = [
    ['anthropic', 'Anthropic API Key', s.hasAnthropicKey, s.maskedKeys?.anthropic],
    ['openai', 'OpenAI API Key', s.hasOpenaiKey, s.maskedKeys?.openai],
    ['gemini', 'Gemini API Key', s.hasGeminiKey, s.maskedKeys?.gemini],
    ['custom', 'Custom / OpenRouter Key', s.hasCustomKey, s.maskedKeys?.custom],
  ];

  const clearSet = new Set();

  body.innerHTML = `
    <form class="set-form" id="settingsForm">
      <div class="set-status" id="setStatusBanner">
        ${live.mode === 'live' ? '🟢 <b>Canlı rejim</b>' : '🟡 <b>Demo rejim</b>'} · ${esc(live.detail || s.provider || '')}
      </div>

      <label class="set-field">AI Provayder
        <select id="setProvider">
          ${providersList.map(([val, lbl]) => `<option value="${val}" ${s.provider === val ? 'selected' : ''}>${lbl}</option>`).join('')}
        </select>
      </label>

      <div class="set-presets">
        <span class="hint2">Hazır model şablonları:</span>
        ${presets.map(([lbl, m, cm]) => `<button type="button" class="btn-xs" data-preset-m="${m}" data-preset-cm="${cm}">${lbl}</button>`).join('')}
      </div>

      <div class="set-grid">
        <label>Task Model (Tapşırıq &amp; Kampaniya)
          <input id="setModel" value="${esc(s.model || 'sonnet')}" placeholder="sonnet / gpt-4o / gemini-2.5-flash" required autocomplete="off">
        </label>
        <label>Chat Model (Söhbət)
          <input id="setChatModel" value="${esc(s.chatModel || 'haiku')}" placeholder="haiku / gpt-4o-mini / gemini-2.5-flash" required autocomplete="off">
        </label>
      </div>

      <label class="set-field">Base URL (Custom / Ollama / OpenRouter üçün)
        <input id="setBaseUrl" value="${esc(s.baseUrl || '')}" placeholder="http://127.0.0.1:11434/v1 və ya https://openrouter.ai/api/v1" autocomplete="off">
      </label>

      <div class="lab2">🔐 API Açarları (Serverdə maskalanmış saxlanır)</div>
      <div class="set-grid">
        ${keyMeta.map(([k, label, hasKey, masked]) => `
          <div class="key-card">
            <div class="sk-top">
              <span style="font-size:11.5px;font-weight:700">${label}</span>
              ${hasKey ? `<button type="button" class="btn-xs danger" data-clear-key="${k}">Təmizlə</button>` : ''}
            </div>
            <div class="key-row">
              <input type="password" id="key_${k}" autocomplete="new-password" placeholder="${hasKey ? 'Yeni açar yazaraq yenilə…' : 'Açar daxil et…'}">
            </div>
            <div class="hint2" id="keyHint_${k}">${hasKey ? `✅ Açar qeyd edilib (${esc(masked || '***')})` : 'Qeyd edilməyib'}</div>
          </div>`).join('')}
      </div>

      <label class="camp-check">
        <input type="checkbox" id="setAutoStudy" ${s.autoStudy ? 'checked' : ''}>
        🧠 Fon öyrənməsi — CPU dostu (Auto-Study: boş vaxtlarda agentlər bacarıq və qeydlərini təkrar edir)
      </label>

      <div style="display:flex;justify-content:flex-end;gap:8px">
        <button type="submit" class="btn primary" id="setSaveBtn">💾 Yadda Saxla &amp; Test Et</button>
      </div>
    </form>`;

  body.querySelectorAll('[data-preset-m]').forEach(btn => {
    btn.onclick = () => {
      body.querySelector('#setModel').value = btn.dataset.presetM;
      body.querySelector('#setChatModel').value = btn.dataset.presetCm;
    };
  });

  body.querySelectorAll('[data-clear-key]').forEach(btn => {
    btn.onclick = () => {
      const k = btn.dataset.clearKey;
      clearSet.add(k);
      const inp = body.querySelector(`#key_${k}`);
      if (inp) inp.value = '';
      const hint = body.querySelector(`#keyHint_${k}`);
      if (hint) hint.textContent = '🗑️ Yadda saxlandıqda silinəcək';
      btn.remove();
    };
  });

  body.querySelector('#settingsForm').onsubmit = async (e) => {
    e.preventDefault();
    const saveBtn = body.querySelector('#setSaveBtn');
    saveBtn.disabled = true;
    const apiKeys = {};
    for (const k of ['anthropic', 'openai', 'gemini', 'custom']) {
      const val = body.querySelector(`#key_${k}`)?.value.trim();
      if (val) apiKeys[k] = val;
    }

    const payload = {
      provider: body.querySelector('#setProvider').value,
      model: body.querySelector('#setModel').value.trim(),
      chatModel: body.querySelector('#setChatModel').value.trim(),
      baseUrl: body.querySelector('#setBaseUrl').value.trim(),
      autoStudy: body.querySelector('#setAutoStudy').checked,
      ...(Object.keys(apiKeys).length ? { apiKeys } : {}),
      ...(clearSet.size ? { clearKeys: [...clearSet] } : {}),
    };

    try {
      await live.saveSettings(payload);
      await live.recheckProvider().catch(() => {});
      toast('✅ Model və API ayarları yeniləndi!');
      renderSettingsModal();
    } catch (err) {
      toast('⚠️ ' + err.message);
      saveBtn.disabled = false;
    }
  };
}

/* ============================================================
   BAŞLANĞIC İNİSİALİZASİYA
============================================================ */
export function initUI() {
  buildTeamList();
  ensureWorkspaceModal();
  refreshWorkspaceUI();
  refreshUsageUI();
  populateCampaignTemplates();

  // Sürət düymələri
  document.querySelectorAll('#speed button').forEach(b => {
    b.onclick = () => {
      simSpeed = +b.dataset.s;
      document.querySelectorAll('#speed button').forEach(x => x.classList.toggle('on', x === b));
    };
  });

  // Dock düymələri
  const btnTeam = document.getElementById('btnTeam');
  if (btnTeam) {
    btnTeam.onclick = () => {
      const panelEl = document.getElementById('panel');
      setPanel(!panelEl?.classList.contains('open'));
    };
  }

  const btnCamp = document.getElementById('btnCamp');
  if (btnCamp) {
    btnCamp.onclick = () => {
      if (togglePop('campPop', 'btnCamp')) {
        populateCampaignTemplates();
        setTimeout(() => document.getElementById('campName')?.focus(), 60);
      }
    };
  }

  const btnMeet = document.getElementById('btnMeet');
  if (btnMeet) {
    btnMeet.onclick = () => callMeeting({
      getCampaignActive: () => Boolean(localCampaign || (live.camp && ['running', 'waiting_approval'].includes(live.camp.status))),
      log,
      toast,
      gsleep,
    });
  }

  const btnOut = document.getElementById('btnOut');
  if (btnOut) {
    btnOut.onclick = () => {
      const el = document.getElementById('outPop');
      if (el?.classList.contains('show')) togglePop('outPop', 'btnOut', false);
      else openWorkCenter(workCenterTab || 'files');
    };
  }

  const btnWs = document.getElementById('btnWs');
  if (btnWs) btnWs.onclick = () => openWorkspaceModal();

  const btnDiscuss = document.getElementById('btnDiscuss');
  if (btnDiscuss) btnDiscuss.onclick = () => { togglePop(null, null, false); openDiscussModal(); };

  const btnMarket = document.getElementById('btnMarket');
  if (btnMarket) btnMarket.onclick = () => { togglePop(null, null, false); openMarketModal('market'); };

  const btnSettings = document.getElementById('btnSettings');
  if (btnSettings) btnSettings.onclick = () => { togglePop(null, null, false); openSettingsModal(); };

  const wsPill = document.getElementById('wsPill');
  if (wsPill) wsPill.onclick = () => openWorkspaceModal();

  const usagePill = document.getElementById('usagePill');
  if (usagePill) usagePill.onclick = () => openWorkCenter('usage');

  const btnBook = document.getElementById('btnBook');
  if (btnBook) {
    btnBook.onclick = () => {
      togglePop(null, null, false);
      openBook();
    };
  }

  const btnCam = document.getElementById('btnCam');
  if (btnCam) btnCam.onclick = () => cycleView();

  const btnNames = document.getElementById('btnNames');
  if (btnNames) {
    btnNames.onclick = (e) => {
      const hidden = document.body.classList.toggle('hide-names');
      e.currentTarget.classList.toggle('on', !hidden);
    };
  }

  // Lent aç/bağla
  const feedH = document.getElementById('feedH');
  if (feedH) feedH.onclick = () => document.getElementById('feed')?.classList.toggle('open');

  // İş mərkəzi tabları və bağlama
  const wc = document.getElementById('workCenterModal');
  if (wc) {
    wc.querySelectorAll('[data-wc-tab]').forEach(btn => {
      btn.onclick = () => {
        workCenterTab = btn.dataset.wcTab;
        renderWorkCenterTab();
      };
    });
    const wcClose = document.getElementById('wcClose');
    if (wcClose) wcClose.onclick = () => togglePop('outPop', 'btnOut', false);
  }

  // Strukturlaşdırılmış kampaniya formu
  const campForm = document.getElementById('campForm');
  if (campForm) {
    campForm.onsubmit = (e) => {
      e.preventDefault();
      const nameInput = document.getElementById('campName');
      const goalInput = document.getElementById('campGoal');
      const audInput = document.getElementById('campAudience');
      const budInput = document.getElementById('campBudget');
      const chanInput = document.getElementById('campChannels');
      const tplSel = document.getElementById('campTemplate');
      const cpCheck = document.getElementById('campCheckpoints');

      const name = nameInput?.value.trim() || pick(['Novruz 2027', 'Yeni il endirimi', 'Black Friday', 'Yay kolleksiyası', 'Brend relaunch']);
      const payload = {
        templateId: tplSel?.value || 'full-launch',
        brief: {
          name,
          goal: goalInput?.value.trim() || '',
          audience: audInput?.value.trim() || '',
          budget: budInput?.value.trim() || '',
          channels: chanInput?.value.trim() || '',
        },
        pauseAtCheckpoints: cpCheck ? cpCheck.checked : true,
      };

      if (nameInput) nameInput.value = '';
      if (goalInput) goalInput.value = '';
      if (audInput) audInput.value = '';
      if (budInput) budInput.value = '';
      if (chanInput) chanInput.value = '';
      togglePop('campPop', 'btnCamp', false);
      startCampaign(live.on ? payload : name);
    };
  }

  // Klaviatura qısayolları
  addEventListener('keydown', (e) => {
    const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '');
    if (e.key === 'Escape') {
      if (typing) document.activeElement.blur();
      closeWorkspaceModal();
      closeDiscussModal();
      closeMarketModal();
      closeSettingsModal();
      select(null);
      setPanel(false);
      togglePop(null, null, false);
    }
    if (e.key === 'Enter' && !typing && nearAgent && !selected) {
      e.preventDefault();
      select(nearAgent, true);
    }
  });
}

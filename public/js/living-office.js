// Living Office extension: multi-agent discussions, neural learning & computer, marketplace,
// provider hot-swap, multi-client workspaces & wave-based campaign v2.
// Non-destructive addon mounted into #dock / #moreNav using origin/main's <dialog> pattern.

import { live, LIVING_EVENT_TYPES } from '../live.js';
import { AGENTS, byId } from './agents.js';
import { meetingSpots } from './office.js';
import { meeting as scenarioMeeting } from './scenarios.js';
import { createLabDirector } from './lab-3d.js';
import { toast, renderTeam } from './ui.js';
import { esc, icon, initDialog, openDialog, confirmDialog } from './util.js';
import { officeText as l } from './locale.js';
import { renderMarkdown } from './markdown.js';
import { DEPTS } from '../team.js';

const BRAIN_SVG = (size = 20) => `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 2A2.5 2.5 0 0 1 12 4.5v15a2.5 2.5 0 0 1-4.96.44 2.5 2.5 0 0 1-2.96-3.08 3 3 0 0 1-.34-5.58 2.5 2.5 0 0 1 1.32-4.24 2.5 2.5 0 0 1 4.44-2.54Z"/><path d="M14.5 2A2.5 2.5 0 0 0 12 4.5v15a2.5 2.5 0 0 0 4.96.44 2.5 2.5 0 0 0 2.96-3.08 3 3 0 0 0 .34-5.58 2.5 2.5 0 0 0-1.32-4.24 2.5 2.5 0 0 0-4.44-2.54Z"/></svg>`;

const TABS = [
  ['discuss', () => l('🗣️ Müzakirə & Məsləhət', '🗣️ Discuss & Consult')],
  ['learning', () => l('🧠 Öyrənmə & Kompüter', '🧠 Learning & Computer')],
  ['market', () => l('🏪 Agent Bazarı', '🏪 Agent Market')],
  ['settings', () => l('⚙️ Model & API', '⚙️ Model & API')],
  ['workspaces', () => l('🏢 İş Sahələri & Kampaniya v2', '🏢 Workspaces & Campaign v2')],
];

const state = {
  tab: 'discuss',
  marketSub: 'market',
  participants: new Set(),
  discussions: [],
  activeDiscussion: null,
  consultResult: null,
  officeLearning: null,
  selectedAgentId: '',
  agentDash: null,
  agentSkills: [],
  agentFiles: [],
  compFolder: 'all',
  compPreview: null,
  researchStatus: '',
  researchBusy: false,
  marketplace: { listings: [], active: [], alumni: [] },
  publishTarget: '',
  fireTarget: '',
  settings: null,
  clearKeys: new Set(),
  workspaces: [],
  activeWorkspace: null,
  editingWsId: 'default',
  templates: [],
  campaigns: [],
  activeCampaign: null,
  reviseTarget: null,
};


/* ---------------- HTTP helper ---------------- */
async function api(url, opts = {}) {
  const method = String(opts.method || 'GET').toUpperCase();
  const headers = { ...(opts.headers || {}) };
  const hasBody = opts.body !== undefined;
  if (hasBody || method !== 'GET') {
    headers['Content-Type'] = 'application/json';
  }
  const init = {
    cache: 'no-store',
    ...opts,
    method,
    headers,
    ...(hasBody
      ? { body: typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body) }
      : method !== 'GET' ? { body: '{}' } : {}),
  };
  const r = await fetch(url, init);
  const text = await r.text().catch(() => '');
  let data = {};
  if (text) {
    try { data = JSON.parse(text); } catch { data = { raw: text }; }
  }
  if (!r.ok) {
    const err = new Error(data.error || `Xəta ${r.status}`);
    err.status = r.status;
    err.data = data;
    throw err;
  }
  return data;
}

/* ---------------- Styles matching tokens.css / ofis.css ---------------- */
function injectStyles() {
  if (document.getElementById('livingLabStyles')) return;
  const style = document.createElement('style');
  style.id = 'livingLabStyles';
  style.textContent = `
dialog#livingLabDlg{width:min(940px,calc(100% - 24px));height:min(760px,calc(100dvh - 36px))}
dialog#livingLabDlg .hd{flex-wrap:wrap;gap:var(--s2)}
dialog#livingLabDlg .hd .lo-ws{margin-left:auto;max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lo-tabs{display:flex;gap:4px;padding:6px var(--s3);border-bottom:1px solid var(--line);background:var(--bg);overflow-x:auto;flex:none;scrollbar-width:thin}
.lo-tabs button{flex:none;min-height:36px;padding:0 var(--s3);border-radius:var(--r);font-size:var(--fs-1);font-weight:600;color:var(--ink-2);white-space:nowrap;border:1px solid transparent}
.lo-tabs button:hover{background:var(--bg-sunk);color:var(--ink)}
.lo-tabs button[aria-selected=true]{background:var(--acc-soft);color:var(--acc);border-color:var(--acc)}
dialog#livingLabDlg .bd{flex:1;min-height:0;overflow:auto;display:flex;flex-direction:column;gap:var(--s4);padding:var(--s4)}
.lo-subtabs{display:flex;gap:6px;flex-wrap:wrap}
.lo-subtabs button{min-height:34px;padding:0 var(--s3);border:1px solid var(--line-strong);border-radius:var(--r-pill);font-size:var(--fs-1);font-weight:600;color:var(--ink-2);background:var(--bg-raised)}
.lo-subtabs button[aria-pressed=true]{background:var(--ink);color:#fff;border-color:var(--ink)}
.lo-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--s3)}
.lo-grid-3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--s2)}
.lo-card{display:flex;flex-direction:column;gap:var(--s2);padding:var(--s3);border:1px solid var(--line);border-radius:var(--r);background:var(--bg);min-width:0;overflow-wrap:anywhere}
.lo-card h4,.lo-sec h4{margin:0;font-size:var(--fs-2);font-weight:650}
.lo-sec{display:flex;flex-direction:column;gap:var(--s2)}
.lo-row{display:flex;align-items:center;justify-content:space-between;gap:var(--s2);flex-wrap:wrap}
.lo-form{display:grid;gap:var(--s2)}
.lo-form label,.lo-field{display:grid;gap:4px;font-size:var(--fs-1);font-weight:600;color:var(--ink-2)}
.lo-form input:not([type=checkbox]):not([type=file]),.lo-form select,.lo-form textarea,.lo-input{width:100%;min-width:0;padding:6px 10px;border:1px solid var(--line-strong);border-radius:var(--r);background:#fff;color:var(--ink);font:inherit;font-weight:400}
.lo-form input:not([type=checkbox]):not([type=file]),.lo-form select,.lo-input{height:var(--hit)}
.lo-parts{display:flex;flex-wrap:wrap;gap:6px}
.lo-part{display:inline-flex;align-items:center;gap:6px;min-height:34px;padding:4px 10px;border:1px solid var(--line-strong);border-radius:var(--r-pill);background:var(--bg-raised);font-size:var(--fs-1);cursor:pointer}
.lo-part input{width:15px;height:15px;margin:0;accent-color:var(--acc)}
.lo-part:has(input:checked){background:var(--acc-soft);border-color:var(--acc);color:var(--acc);font-weight:600}
.lo-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:var(--s2)}
.lo-stat{display:flex;flex-direction:column;gap:2px;padding:var(--s2) var(--s3);border:1px solid var(--line);border-radius:var(--r);background:var(--bg-raised)}
.lo-stat small{font-size:var(--fs-1);color:var(--ink-2)}
.lo-stat b{font-size:var(--fs-3);font-weight:650;font-variant-numeric:tabular-nums}
.lo-bar{height:6px;border-radius:3px;background:var(--bg-sunk);overflow:hidden}
.lo-bar i{display:block;height:100%;background:var(--acc);transition:width .25s}
.lo-stream{padding:var(--s2) var(--s3);border:1px solid var(--acc);border-radius:var(--r);background:var(--acc-soft);font-size:var(--fs-1)}
.lo-transcript{display:flex;flex-direction:column;gap:var(--s2);max-height:280px;overflow:auto;padding-right:4px}
.lo-msg{padding:var(--s2) var(--s3);border:1px solid var(--line);border-radius:var(--r);background:var(--bg-raised);font-size:var(--fs-2)}
.lo-msg-h{display:flex;justify-content:space-between;gap:var(--s2);font-size:var(--fs-1);margin-bottom:4px;color:var(--ink-2)}
.lo-list{display:flex;flex-direction:column;gap:6px;max-height:240px;overflow:auto}
.lo-item{display:flex;align-items:center;justify-content:space-between;gap:var(--s2);padding:var(--s2);border:1px solid var(--line);border-radius:var(--r);background:var(--bg-raised);font-size:var(--fs-2);min-width:0}
.lo-item-main{min-width:0;flex:1;overflow-wrap:anywhere}
.lo-acts{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.lo-pre{margin:0;padding:var(--s3);border:1px solid var(--line);border-radius:var(--r);background:#1b1e1c;color:#ece7dc;font:var(--fs-1)/1.5 var(--mono);max-height:240px;overflow:auto;white-space:pre-wrap;word-break:break-word}
.lo-inline-prompt{display:flex;gap:6px;flex-wrap:wrap;align-items:center;padding:var(--s2);border:1px solid var(--line-strong);border-radius:var(--r);background:var(--wait-soft)}
.lo-inline-prompt input{flex:1;min-width:160px;height:36px;padding:0 8px;border:1px solid var(--line-strong);border-radius:var(--r);background:#fff}
.lo-wave{padding:var(--s2) var(--s3);border-left:3px solid var(--line-strong);background:var(--bg-raised);border-radius:0 var(--r) var(--r) 0;font-size:var(--fs-2)}
.lo-wave.run{border-left-color:var(--acc)}
.lo-wave.wait{border-left-color:var(--wait);background:var(--wait-soft)}
.lo-wave.done{border-left-color:var(--acc)}
.lo-wave.err{border-left-color:var(--err);background:var(--err-soft)}
.lo-status{margin:0;padding:var(--s2) var(--s3);border-radius:var(--r);background:var(--wait-soft);color:var(--wait);font-size:var(--fs-1)}
.lo-status:empty{display:none}
.lo-md{font-size:var(--fs-2);line-height:1.6;color:var(--ink);overflow-wrap:anywhere}
.lo-md h1,.lo-md h2,.lo-md h3{margin:.75em 0 .25em;line-height:1.3;font-weight:650}
.lo-md h1:first-child,.lo-md h2:first-child,.lo-md h3:first-child{margin-top:0}
.lo-md h1{font-size:var(--fs-4)}.lo-md h2{font-size:var(--fs-3)}.lo-md h3{font-size:var(--fs-2)}
.lo-md p{margin:.4em 0}
.lo-md ul,.lo-md ol{margin:.4em 0;padding-left:20px}
.lo-md blockquote{margin:8px 0;padding:6px 12px;border-left:3px solid var(--acc);background:var(--acc-soft);border-radius:0 var(--r) var(--r) 0}
.lo-md code{font:var(--fs-1) var(--mono);background:var(--bg-sunk);padding:1px 5px;border-radius:4px}
.lo-md pre{background:#1b1e1c;color:#ece7dc;padding:10px 12px;border-radius:var(--r);overflow:auto;margin:8px 0}
.lo-md pre code{background:transparent;color:inherit;padding:0}
.lo-md table{width:100%;border-collapse:collapse;margin:8px 0;font-size:var(--fs-1)}
.lo-md th,.lo-md td{border:1px solid var(--line);padding:6px 8px;text-align:left}
.lo-md th{background:var(--bg-sunk);font-weight:650}
dialog#loMdDlg{width:min(780px,calc(100% - 24px));height:min(700px,calc(100dvh - 40px))}
dialog#loMdDlg .bd{flex:1;min-height:0;overflow:auto}
@media (max-width:720px){
  .lo-grid,.lo-grid-3{grid-template-columns:minmax(0,1fr)}
  dialog#livingLabDlg{width:calc(100% - 12px);height:calc(100dvh - 16px)}
}
`;
  document.head.append(style);
}

/* ---------------- Agent list helpers ---------------- */
function getActiveAgentList() {
  if (state.marketplace.active?.length) return state.marketplace.active;
  const hired = AGENTS.filter(a => a.hired).map(a => ({
    id: a.id,
    name: a.def.name,
    role: a.def.role,
    dept: a.def.dept,
    emoji: a.def.emoji,
  }));
  return hired.length ? hired : AGENTS.map(a => ({
    id: a.id,
    name: a.def.name,
    role: a.def.role,
    dept: a.def.dept,
    emoji: a.def.emoji,
  }));
}

function agentLabel(id) {
  const fromMarket = state.marketplace.active.find(a => a.id === id)
    || state.marketplace.alumni.find(a => a.id === id);
  if (fromMarket) return fromMarket;
  const local = byId(id);
  return local ? { id: local.id, name: local.def.name, role: local.def.role, emoji: local.def.emoji, dept: local.def.dept } : { id, name: id, role: '', emoji: '👤', dept: '' };
}

// 3D ofis səhnəsi main «staff» hadisələri ilə yenilənir (işə gəliş/gediş animasiyası main.js-dədir).
// AI Lab heyəti main heyətinə bağlıdır, ona görə burada syncStaff çağırılmır — əks halda işdə olmayanlar
// da masaya oturardı. Yalnız komanda siyahısı təzələnir.
function syncRosterToScene() {
  renderTeam().catch?.(() => {});
}

/* ---------------- Dialogs & Buttons ---------------- */
injectStyles();

const dlg = document.createElement('dialog');
dlg.className = 'dlg lo-dlg';
dlg.id = 'livingLabDlg';
dlg.setAttribute('aria-labelledby', 'livingLabH');
dlg.innerHTML = `<div class="hd">
    <h3 id="livingLabH">${l('🧠 AI Lab · Living Office', '🧠 AI Lab · Living Office')}</h3>
    <span class="chip lo-ws" data-lo-ws></span>
    <span class="chip" data-lo-mode></span>
    <button class="iconbtn" data-close type="button" aria-label="${l('Bağla', 'Close')}">${icon('x')}</button>
  </div>
  <nav class="lo-tabs" role="tablist" aria-label="${l('AI Lab bölmələri', 'AI Lab sections')}">
    ${TABS.map(([id, label]) => `<button type="button" role="tab" data-lo-tab="${id}" aria-selected="${id === state.tab}">${label()}</button>`).join('')}
  </nav>
  <div class="bd" id="livingLabBody"></div>`;
document.body.append(dlg);
initDialog(dlg);

const mdDlg = document.createElement('dialog');
mdDlg.className = 'dlg lo-md-dlg';
mdDlg.id = 'loMdDlg';
mdDlg.setAttribute('aria-labelledby', 'loMdTitle');
mdDlg.innerHTML = `<div class="hd">
    <h3 id="loMdTitle"></h3>
    <small class="mono muted" data-lo-md-path></small>
    <button class="btn sm" type="button" data-lo-md-copy>${l('Kopyala', 'Copy')}</button>
    <button class="btn sm" type="button" data-lo-md-dl>${l('Yüklə', 'Download')}</button>
    <button class="iconbtn" data-close type="button" aria-label="${l('Bağla', 'Close')}">${icon('x')}</button>
  </div>
  <div class="bd lo-md" data-lo-md-body></div>`;
document.body.append(mdDlg);
initDialog(mdDlg);

let currentMdRaw = '';
let currentMdFile = '';

async function openMarkdownDoc(file, title = '', opener = document.activeElement) {
  currentMdFile = String(file || '');
  currentMdRaw = '';
  mdDlg.querySelector('#loMdTitle').textContent = title || currentMdFile;
  mdDlg.querySelector('[data-lo-md-path]').textContent = currentMdFile ? `outputs/${currentMdFile}` : '';
  mdDlg.querySelector('[data-lo-md-body]').textContent = l('Yüklənir…', 'Loading…');
  openDialog(mdDlg, opener);
  try {
    const r = await fetch('/api/output?f=' + encodeURIComponent(currentMdFile), { cache: 'no-store' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    currentMdRaw = await r.text();
    mdDlg.querySelector('[data-lo-md-body]').innerHTML = renderMarkdown(currentMdRaw);
  } catch {
    mdDlg.querySelector('[data-lo-md-body]').textContent = l('Fayl açılmadı.', 'Could not open file.');
  }
}

function openMarkdownText(title, pathLabel, text, opener = document.activeElement) {
  currentMdFile = pathLabel || 'sened.md';
  currentMdRaw = String(text || '');
  mdDlg.querySelector('#loMdTitle').textContent = title || pathLabel;
  mdDlg.querySelector('[data-lo-md-path]').textContent = pathLabel || '';
  mdDlg.querySelector('[data-lo-md-body]').innerHTML = renderMarkdown(currentMdRaw);
  openDialog(mdDlg, opener);
}

mdDlg.querySelector('[data-lo-md-copy]').addEventListener('click', async () => {
  if (!currentMdRaw) return;
  try {
    await navigator.clipboard.writeText(currentMdRaw);
    toast(l('Kopyalandı', 'Copied'));
  } catch {}
});

mdDlg.querySelector('[data-lo-md-dl]').addEventListener('click', () => {
  if (!currentMdRaw) return;
  const base = (currentMdFile.split('/').pop() || 'sened.md').replace(/[^\w.-]+/g, '_');
  const name = base.endsWith('.md') ? base : `${base}.md`;
  downloadBlob(name, currentMdRaw, 'text/markdown;charset=utf-8');
});

function downloadBlob(filename, content, mime = 'application/json;charset=utf-8') {
  const blob = new Blob([typeof content === 'string' ? content : JSON.stringify(content, null, 2)], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function mountButtons() {
  const dock = document.getElementById('dock');
  let dockBtn = document.getElementById('btnLivingLab');
  if (dock && !dockBtn) {
    dockBtn = document.createElement('button');
    dockBtn.id = 'btnLivingLab';
    dockBtn.className = 'desk-only';
    dockBtn.type = 'button';
    dockBtn.setAttribute('aria-pressed', 'false');
    dockBtn.title = l('Müzakirə, Öyrənmə, Bazar və Model', 'Discussions, Learning, Market & Model');
    dockBtn.innerHTML = `${BRAIN_SVG(20)}<span class="dl">${l('AI Lab', 'AI Lab')}</span>`;
    dock.append(dockBtn);
    dockBtn.addEventListener('click', () => openLivingLab(dockBtn));
  }

  const moreNav = document.getElementById('moreNav');
  let moreBtn = document.getElementById('mLivingLab');
  if (moreNav && !moreBtn) {
    moreBtn = document.createElement('button');
    moreBtn.id = 'mLivingLab';
    moreBtn.className = 'btn';
    moreBtn.type = 'button';
    moreBtn.innerHTML = `${BRAIN_SVG(18)}<span>${l('AI Lab · Laboratoriya', 'AI Lab · Laboratory')}</span>`;
    moreNav.append(moreBtn);
    moreBtn.addEventListener('click', () => {
      document.getElementById('sceneMenuClose')?.click();
      openLivingLab(document.getElementById('btnNavigate') || moreBtn);
    });
  }
}

function updateHeaderChips() {
  const wsEl = dlg.querySelector('[data-lo-ws]');
  const modeEl = dlg.querySelector('[data-lo-mode]');
  if (wsEl) {
    const wsName = state.activeWorkspace?.name || state.activeWorkspace?.company || '';
    wsEl.textContent = wsName ? `🏢 ${wsName}` : '';
    wsEl.hidden = !wsName;
  }
  if (modeEl) {
    const modeLabel = live.mode === 'live'
      ? l('Canlı', 'Live')
      : live.mode === 'mock' ? 'Demo' : l('Oflayn', 'Offline');
    modeEl.textContent = modeLabel;
    modeEl.className = `chip ${live.mode === 'live' ? 'ok' : live.mode === 'mock' ? 'sim' : ''}`;
  }
}

export function openLivingLab(opener = document.getElementById('btnLivingLab') || document.activeElement, tab = null) {
  if (tab && TABS.some(([id]) => id === tab)) state.tab = tab;
  const dockBtn = document.getElementById('btnLivingLab');
  if (dockBtn) {
    dockBtn.setAttribute('aria-pressed', 'true');
    dockBtn.classList.add('on');
  }
  openDialog(dlg, opener);
  updateHeaderChips();
  renderCurrentTab(true);
}

dlg.addEventListener('dlgclose', () => {
  const dockBtn = document.getElementById('btnLivingLab');
  if (dockBtn) {
    dockBtn.setAttribute('aria-pressed', 'false');
    dockBtn.classList.remove('on');
  }
});

dlg.querySelector('.lo-tabs').addEventListener('click', e => {
  const btn = e.target.closest('[data-lo-tab]');
  if (!btn) return;
  const next = btn.dataset.loTab;
  if (next === state.tab) return;
  state.tab = next;
  renderCurrentTab(true);
});

function syncTabButtons() {
  dlg.querySelectorAll('[data-lo-tab]').forEach(btn => {
    btn.setAttribute('aria-selected', String(btn.dataset.loTab === state.tab));
  });
}

function freshPane() {
  const container = dlg.querySelector('#livingLabBody');
  if (!container) return null;
  const pane = document.createElement('div');
  pane.className = 'lo-sec';
  container.replaceChildren(pane);
  return pane;
}

function renderCurrentTab(load = false) {
  syncTabButtons();
  updateHeaderChips();
  if (state.tab === 'discuss') {
    renderDiscussTab();
    if (load) loadDiscussData();
  } else if (state.tab === 'learning') {
    renderLearningTab();
    if (load) loadLearningData();
  } else if (state.tab === 'market') {
    renderMarketTab();
    if (load) loadMarketData();
  } else if (state.tab === 'settings') {
    renderSettingsTab();
    if (load) loadSettingsData();
  } else if (state.tab === 'workspaces') {
    renderWorkspacesTab();
    if (load) loadWorkspacesData();
  }
}

/* ---------------- Tab 1: Müzakirə & Məsləhət ---------------- */
async function loadDiscussData() {
  if (!live.on) return;
  try {
    const res = await api('/api/discussions');
    state.discussions = Array.isArray(res) ? res : (Array.isArray(res?.discussions) ? res.discussions : []);
    if (!state.activeDiscussion && state.discussions.length) {
      state.activeDiscussion = state.discussions.find(d => d.status === 'running') || state.discussions[0];
    }
    if (dlg.open && state.tab === 'discuss') updateDiscussLiveRegion();
  } catch {}
}

function renderDiscussLiveHtml() {
  const d = state.activeDiscussion;
  const past = state.discussions || [];
  let activeHtml = `<p class="muted small">${l('Aktiv və ya son müzakirə yoxdur. Yuxarıdan mövzu yazıb başladın.', 'No active discussion yet. Start one above.')}</p>`;
  if (d) {
    const running = d.status === 'running';
    const stream = d._stream;
    const sp = stream?.agentId ? agentLabel(stream.agentId) : null;
    const statusLabel = running
      ? (stream?.synthesizing ? l('📝 Yekun təklif hazırlanır…', '📝 Synthesizing proposal…') : l(`🗣️ Raund ${d.currentRound || 1}/${d.rounds || 2}`, `🗣️ Round ${d.currentRound || 1}/${d.rounds || 2}`))
      : d.status === 'done' ? l('✅ Tamamlandı', '✅ Completed')
      : d.status === 'cancelled' ? l('🛑 Dayandırıldı', '🛑 Cancelled')
      : `⚠️ ${esc(d.error || l('Xəta', 'Error'))}`;
    const messages = Array.isArray(d.messages) ? d.messages : [];
    activeHtml = `
      <div class="lo-row">
        <strong>${esc(d.topic || l('Müzakirə', 'Discussion'))}</strong>
        <div class="lo-acts">
          <span class="chip">${esc(statusLabel)}</span>
          ${d.proposalFile ? `<button type="button" class="btn sm primary" data-lo-open-md="${esc(d.proposalFile)}" data-lo-md-title="${esc(d.topic || 'Proposal')}">${l('📄 Təklifi aç (.md)', '📄 Open Proposal (.md)')}</button>` : ''}
          ${running && d.id ? `<button type="button" class="btn sm danger" data-lo-disc-cancel="${esc(d.id)}">⏹ ${l('Dayandır', 'Cancel')}</button>` : ''}
        </div>
      </div>
      ${stream ? `<div class="lo-stream"><b>${esc(sp?.emoji || '💬')} ${esc(sp?.name || stream.agentName || stream.agentId || '')}:</b> ${esc(stream.tail ? String(stream.tail).replace(/\s+/g, ' ').slice(-140) : l('Düşünür…', 'Thinking…'))}</div>` : ''}
      <div class="lo-transcript" data-lo-transcript>
        ${messages.length ? messages.map(m => {
          const ag = agentLabel(m.agentId);
          return `<article class="lo-msg">
            <div class="lo-msg-h">
              <span>${esc(m.emoji || ag.emoji || '👤')} <b>${esc(m.name || ag.name || m.agentId)}</b> · ${esc(m.role || ag.role || '')}</span>
              <span>Raund ${Number(m.round) || 1}</span>
            </div>
            <div class="lo-md">${renderMarkdown(m.text || '')}</div>
          </article>`;
        }).join('') : `<p class="muted small">${l('İştirakçılar fikirlərini hazırlayır…', 'Participants are preparing their thoughts…')}</p>`}
      </div>`;
  }

  const pastHtml = past.length ? `
    <div class="lo-sec">
      <h4>${l('Son müzakirələr', 'Recent discussions')}</h4>
      <div class="lo-list">
        ${past.slice(0, 8).map(item => `
          <div class="lo-item">
            <div class="lo-item-main">
              <b>${esc(item.topic)}</b>
              <div class="small muted">${esc(item.status || '')} · ${item.rounds || 2} raund · ${(item.messages || []).length} çıxış</div>
            </div>
            <div class="lo-acts">
              ${item.proposalFile ? `<button type="button" class="btn sm" data-lo-open-md="${esc(item.proposalFile)}" data-lo-md-title="${esc(item.topic)}">📄 .md</button>` : ''}
              <button type="button" class="btn sm" data-lo-disc-select="${esc(item.id)}">${l('Göstər', 'View')}</button>
            </div>
          </div>`).join('')}
      </div>
    </div>` : '';

  return `<div class="lo-card"><h4>${l('Canlı Transkript & Nəticə', 'Live Transcript & Result')}</h4>${activeHtml}</div>${pastHtml}`;
}

function updateDiscussLiveRegion() {
  const region = dlg.querySelector('[data-lo-disc-live]');
  if (!region) return;
  region.innerHTML = renderDiscussLiveHtml();
  const tr = region.querySelector('[data-lo-transcript]');
  if (tr) tr.scrollTop = tr.scrollHeight;
}

function renderDiscussTab() {
  const body = freshPane();
  if (!body) return;
  const agents = getActiveAgentList();
  const fromDef = agents[0]?.id || 'cmo';
  const toDef = agents[1]?.id || agents[0]?.id || 'copywriter';

  body.innerHTML = `
    <div class="lo-grid">
      <section class="lo-card">
        <h4>${l('🗣️ Çox-agentli Müzakirə Başlat', '🗣️ Start Multi-Agent Discussion')}</h4>
        <form class="lo-form" id="loDiscForm">
          <label>${l('Mövzu *', 'Topic *')}
            <input name="topic" required maxlength="240" placeholder="${l('məs: Yeni məhsul üçün TikTok & Meta Ads strategiyası', 'e.g. TikTok & Meta Ads launch strategy')}" autocomplete="off">
          </label>
          <label>${l('Məqsəd (istəyə bağlı)', 'Goal (optional)')}
            <input name="goal" maxlength="240" placeholder="${l('məs: İlk 30 gündə +40% lead və 4× ROAS', 'e.g. +40% leads in 30 days')}" autocomplete="off">
          </label>
          <div class="lo-sec">
            <span class="small muted">${l('İştirakçılar (boş buraxsanız avtomatik seçilər, max 5)', 'Participants (empty = auto-pick, max 5)')}</span>
            <div class="lo-parts">
              ${agents.map(a => `
                <label class="lo-part">
                  <input type="checkbox" name="part" value="${esc(a.id)}" ${state.participants.has(a.id) ? 'checked' : ''}>
                  <span>${esc(a.emoji || '👤')} ${esc(a.name)}</span>
                </label>`).join('')}
            </div>
          </div>
          <div class="lo-grid">
            <label>${l('Raund sayı', 'Rounds')}
              <select name="rounds">
                <option value="1">1 raund</option>
                <option value="2" selected>2 raund</option>
                <option value="3">3 raund</option>
              </select>
            </label>
            <label class="check" style="align-self:end">
              <input type="checkbox" name="includeResearch" checked>
              <span>${l('Veb / bilik araşdırması', 'Include research')}</span>
            </label>
          </div>
          <button type="submit" class="btn primary">${l('🗣️ Müzakirəni Başlat', '🗣️ Start Discussion')}</button>
        </form>
      </section>

      <section class="lo-card">
        <h4>${l('💬 1-ə-1 Həmkar Məsləhəti', '💬 1-on-1 Colleague Consult')}</h4>
        <form class="lo-form" id="loConsultForm">
          <div class="lo-grid">
            <label>${l('Soruşan', 'From')}
              <select name="fromAgentId">
                ${agents.map(a => `<option value="${esc(a.id)}" ${a.id === fromDef ? 'selected' : ''}>${esc(a.name)} (${esc(a.role)})</option>`).join('')}
              </select>
            </label>
            <label>${l('Məsləhət verən', 'To')}
              <select name="toAgentId">
                ${agents.map(a => `<option value="${esc(a.id)}" ${a.id === toDef ? 'selected' : ''}>${esc(a.name)} (${esc(a.role)})</option>`).join('')}
              </select>
            </label>
          </div>
          <label>${l('Sual *', 'Question *')}
            <textarea name="question" rows="3" required maxlength="500" placeholder="${l('Məs: Bu kampaniyada hansı mesaj tonu daha yaxşı işləyər?', 'e.g. Which messaging angle fits this campaign best?')}"></textarea>
          </label>
          <button type="submit" class="btn">${l('💬 Məsləhət Al', '💬 Ask Colleague')}</button>
        </form>
        <div data-lo-consult-out>
          ${state.consultResult ? `<div class="lo-msg"><div class="lo-msg-h"><b>${esc(agentLabel(state.consultResult.toAgentId).name)}</b><span>→ ${esc(agentLabel(state.consultResult.fromAgentId).name)}</span></div><div class="lo-md">${renderMarkdown(state.consultResult.answer || '')}</div></div>` : ''}
        </div>
      </section>
    </div>
    <div class="lo-sec" data-lo-disc-live>${renderDiscussLiveHtml()}</div>`;

  const discForm = body.querySelector('#loDiscForm');
  discForm.addEventListener('change', e => {
    if (e.target.name !== 'part') return;
    const id = e.target.value;
    if (e.target.checked) {
      if (state.participants.size >= 5) {
        e.target.checked = false;
        toast(l('Ən çox 5 iştirakçı seçilə bilər', 'Maximum 5 participants'));
        return;
      }
      state.participants.add(id);
    } else {
      state.participants.delete(id);
    }
  });

  discForm.addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(discForm);
    const topic = String(fd.get('topic') || '').trim();
    const goal = String(fd.get('goal') || '').trim();
    const rounds = Number(fd.get('rounds')) || 2;
    const includeResearch = Boolean(fd.get('includeResearch'));
    const participantIds = [...state.participants];
    const btn = discForm.querySelector('button[type=submit]');
    if (!topic) return;
    btn.disabled = true;
    try {
      const res = await api('/api/discussion', {
        method: 'POST',
        body: { topic, goal, participantIds, rounds, includeResearch },
      });
      const disc = res?.discussion || res;
      if (disc?.id) {
        state.activeDiscussion = disc;
        if (!state.discussions.some(x => x.id === disc.id)) state.discussions.unshift(disc);
      }
      updateDiscussLiveRegion();
      toast(l('🗣️ Müzakirə başladı', '🗣️ Discussion started'));
    } catch (err) {
      toast('⚠️ ' + err.message);
    } finally {
      btn.disabled = false;
    }
  });

  const consultForm = body.querySelector('#loConsultForm');
  consultForm.addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(consultForm);
    const fromAgentId = String(fd.get('fromAgentId') || '');
    const toAgentId = String(fd.get('toAgentId') || '');
    const question = String(fd.get('question') || '').trim();
    if (!question) return;
    const btn = consultForm.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      const res = await api('/api/consult', {
        method: 'POST',
        body: { fromAgentId, toAgentId, question },
      });
      state.consultResult = { fromAgentId, toAgentId, question, answer: res?.answer || '' };
      const out = body.querySelector('[data-lo-consult-out]');
      if (out) {
        out.innerHTML = `<div class="lo-msg"><div class="lo-msg-h"><b>${esc(agentLabel(toAgentId).name)}</b><span>→ ${esc(agentLabel(fromAgentId).name)}</span></div><div class="lo-md">${renderMarkdown(state.consultResult.answer || l('Cavab boşdur.', 'Empty response.'))}</div></div>`;
      }
      toast(l('💬 Məsləhət alındı', '💬 Consult completed'));
    } catch (err) {
      toast('⚠️ ' + err.message);
    } finally {
      btn.disabled = false;
    }
  });

  body.addEventListener('click', async e => {
    const mdBtn = e.target.closest('[data-lo-open-md]');
    if (mdBtn) {
      openMarkdownDoc(mdBtn.dataset.loOpenMd, mdBtn.dataset.loMdTitle || '', mdBtn);
      return;
    }
    const selBtn = e.target.closest('[data-lo-disc-select]');
    if (selBtn) {
      const found = state.discussions.find(x => x.id === selBtn.dataset.loDiscSelect);
      if (found) {
        state.activeDiscussion = found;
        updateDiscussLiveRegion();
      }
      return;
    }
    const cancelBtn = e.target.closest('[data-lo-disc-cancel]');
    if (cancelBtn) {
      cancelBtn.disabled = true;
      try {
        await api(`/api/discussion/${encodeURIComponent(cancelBtn.dataset.loDiscCancel)}/cancel`, { method: 'POST', body: {} });
        toast(l('🛑 Müzakirə dayandırıldı', '🛑 Discussion cancelled'));
      } catch (err) {
        toast('⚠️ ' + err.message);
        cancelBtn.disabled = false;
      }
    }
  });
}

/* ---------------- Tab 2: Öyrənmə & Kompüter ---------------- */
async function loadLearningData() {
  if (!live.on) return;
  const agents = getActiveAgentList();
  if (!state.selectedAgentId || !agents.some(a => a.id === state.selectedAgentId)) {
    state.selectedAgentId = agents[0]?.id || 'cmo';
  }
  const id = state.selectedAgentId;
  try {
    const [officeRes, dashRes, compRes, skillsRes] = await Promise.all([
      api('/api/learning/dashboard').catch(() => null),
      api(`/api/agent/dashboard?id=${encodeURIComponent(id)}`).catch(() => null),
      api(`/api/agent/computer?id=${encodeURIComponent(id)}`).catch(() => null),
      api(`/api/agent/skills?id=${encodeURIComponent(id)}`).catch(() => null),
    ]);
    if (officeRes) state.officeLearning = officeRes.dashboard || officeRes;
    if (dashRes) state.agentDash = dashRes.dashboard || dashRes;
    if (compRes) {
      state.agentFiles = Array.isArray(compRes) ? compRes : (Array.isArray(compRes.files) ? compRes.files : []);
      if (!state.agentDash && compRes.dashboard) state.agentDash = compRes.dashboard;
    }
    if (skillsRes) {
      state.agentSkills = Array.isArray(skillsRes) ? skillsRes : (Array.isArray(skillsRes.skills) ? skillsRes.skills : []);
    } else if (dashRes?.skills) {
      state.agentSkills = dashRes.skills;
    }
    if (dlg.open && state.tab === 'learning') renderLearningTab();
  } catch {}
}

function lossSparkline(history = []) {
  const vals = Array.isArray(history) ? history.slice(-20).map(Number).filter(Number.isFinite) : [];
  if (vals.length < 2) return '';
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = Math.max(1e-5, max - min);
  const w = 240;
  const h = 36;
  const pts = vals.map((v, i) => `${((i / (vals.length - 1)) * w).toFixed(1)},${(h - 4 - ((v - min) / span) * (h - 8)).toFixed(1)}`).join(' ');
  return `<svg width="100%" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><polyline fill="none" stroke="var(--acc)" stroke-width="2" points="${pts}"/></svg>`;
}

function renderLearningTab() {
  const body = freshPane();
  if (!body) return;
  const agents = getActiveAgentList();
  if (!state.selectedAgentId) state.selectedAgentId = agents[0]?.id || 'cmo';
  const off = state.officeLearning || {};
  const d = state.agentDash || {};
  const lvl = Number(d.level) || 1;
  const xp = Number(d.xp) || 0;
  const prevXp = 25 * (lvl - 1) * (lvl - 1);
  const nextXp = Number(d.nextLevelXp) || (25 * lvl * lvl);
  const pct = Math.min(100, Math.max(4, Math.round(((xp - prevXp) / Math.max(1, nextXp - prevXp)) * 100)));
  const folders = ['all', 'notes', 'research', 'skills', 'drafts'];
  const files = state.compFolder === 'all'
    ? state.agentFiles
    : state.agentFiles.filter(f => f.folder === state.compFolder || String(f.path).startsWith(`${state.compFolder}/`));

  body.innerHTML = `
    <section class="lo-card">
      <div class="lo-row">
        <h4>${l('📊 Ofis Öyrənmə İcmalı', '📊 Office Learning Summary')}</h4>
        <div class="lo-acts">
          <span class="chip ${off.autoStudy ? 'ok' : ''}">${off.autoStudy ? l('🟢 Auto-Study Aktiv', '🟢 Auto-Study On') : l('⚪ Auto-Study Söndürülüb', '⚪ Auto-Study Off')}</span>
          <button type="button" class="btn sm" id="loToggleAutoStudy">${off.autoStudy ? l('⏸ Dayandır', '⏸ Pause') : l('▶️ Aktiv et', '▶️ Enable')}</button>
          <button type="button" class="btn sm" id="loRefreshLearn">↻ ${l('Yenilə', 'Refresh')}</button>
        </div>
      </div>
      <div class="lo-stats">
        <div class="lo-stat"><small>${l('Ümumi Epoxa', 'Total Epochs')}</small><b>${Number(off.totalEpochs || 0)}</b></div>
        <div class="lo-stat"><small>${l('Ümumi XP', 'Total XP')}</small><b>${Number(off.totalXp || 0)}</b></div>
        <div class="lo-stat"><small>${l('Bacarıqlar', 'Total Skills')}</small><b>${Number(off.totalSkills || 0)}</b></div>
        <div class="lo-stat"><small>RAM (Float32 MLP)</small><b>${Number(off.ramFootprintMb || 0).toFixed(3)} MB</b></div>
      </div>
    </section>

    <section class="lo-card">
      <div class="lo-row">
        <h4>${l('🤖 İşçi Seçimi & Neyron Şəbəkə', '🤖 Agent Selector & Neural Dashboard')}</h4>
        <select class="lo-input" id="loAgentSel" style="max-width:280px" aria-label="${l('İşçi seçin', 'Select agent')}">
          ${agents.map(a => `<option value="${esc(a.id)}" ${a.id === state.selectedAgentId ? 'selected' : ''}>${esc(a.emoji || '👤')} ${esc(a.name)} · ${esc(a.role)}</option>`).join('')}
        </select>
      </div>
      <div class="lo-row">
        <b>🏅 ${l('Səviyyə', 'Level')} ${lvl}</b>
        <span class="small muted">${xp} / ${nextXp} XP · ${esc(d.neuralArch || '128→48→24 Float32 MLP')}</span>
      </div>
      <div class="lo-bar"><i style="width:${pct}%"></i></div>
      <div class="lo-stats">
        <div class="lo-stat"><small>Epochs</small><b>${Number(d.epochs || 0)}</b></div>
        <div class="lo-stat"><small>Avg Loss</small><b>${Number(d.avgLoss || 0).toFixed(4)}</b></div>
        <div class="lo-stat"><small>${l('Ustalıq', 'Mastery')}</small><b>${Number(d.skillMastery || 0)}%</b></div>
        <div class="lo-stat"><small>${l('Tapşırıqlar', 'Tasks')}</small><b>${Number(d.tasksDone || 0)}</b></div>
        <div class="lo-stat"><small>${l('Araşdırma', 'Research')}</small><b>${Number(d.researchCount || 0)}</b></div>
      </div>
      ${lossSparkline(d.lossHistory)}
      <p class="small muted">${l('Son mövzu', 'Last topic')}: ${esc(d.lastTopic || '—')}</p>
    </section>

    <div class="lo-grid">
      <section class="lo-card">
        <h4>🔍 ${l('Araşdır & Öyrən', 'Research & Learn')}</h4>
        <form class="lo-form" id="loResearchForm">
          <label>${l('Mövzu *', 'Topic *')}
            <input name="topic" required maxlength="240" placeholder="${l('məs: Azərbaycanda TikTok reklam trendləri 2026', 'e.g. TikTok ad benchmarks 2026')}" autocomplete="off">
          </label>
          <label>${l('Açıq URL-lər (istəyə bağlı, vergüllə)', 'Public URLs (optional, comma-separated)')}
            <input name="urls" maxlength="600" placeholder="https://..." autocomplete="off">
          </label>
          <button type="submit" class="btn primary" ${state.researchBusy ? 'disabled' : ''}>${state.researchBusy ? l('Araşdırılır…', 'Researching…') : l('🔍 Araşdır & Öyrən', '🔍 Research & Learn')}</button>
        </form>
        <p class="lo-status" data-lo-research-st>${esc(state.researchStatus)}</p>
      </section>

      <section class="lo-card">
        <h4>⚡ ${l(`Bacarıqlar (${state.agentSkills.length})`, `Skills (${state.agentSkills.length})`)}</h4>
        <div class="lo-list">
          ${state.agentSkills.length ? state.agentSkills.map(s => `
            <div class="lo-item">
              <label style="display:flex;align-items:center;gap:8px;flex:1;min-width:0;cursor:pointer">
                <input type="checkbox" data-lo-sk-toggle="${esc(s.id)}" ${s.active !== false ? 'checked' : ''}>
                <span class="lo-item-main"><b>${esc(s.name)}</b> <span class="chip">Lv.${Number(s.level) || 1}</span> <small class="muted">${Number(s.xp) || 0} XP</small></span>
              </label>
              <button type="button" class="btn sm danger" data-lo-sk-del="${esc(s.id)}" title="${l('Sil', 'Delete')}">✕</button>
            </div>`).join('') : `<p class="muted small">${l('Hələ bacarıq yoxdur.', 'No skills yet.')}</p>`}
        </div>
        <form class="lo-form" id="loAddSkillForm">
          <input name="name" required maxlength="80" placeholder="${l('Yeni bacarıq adı', 'New skill name')}" autocomplete="off">
          <input name="description" maxlength="200" placeholder="${l('Qısa təsvir', 'Short description')}" autocomplete="off">
          <textarea name="instructions" rows="2" placeholder="${l('Təlimat / prompt qaydası', 'Instructions')}"></textarea>
          <input name="tags" maxlength="160" placeholder="${l('Teqlər (vergüllə)', 'Tags (comma-separated)')}" autocomplete="off">
          <button type="submit" class="btn sm">${l('➕ Bacarıq Əlavə Et', '➕ Add Skill')}</button>
        </form>
      </section>
    </div>

    <section class="lo-card">
      <div class="lo-row">
        <h4>💻 ${l(`Virtual Kompüter Faylları (${state.agentFiles.length})`, `Virtual Computer Files (${state.agentFiles.length})`)}</h4>
        <div class="lo-acts">
          ${folders.map(fl => `<button type="button" class="btn sm ${state.compFolder === fl ? 'primary' : ''}" data-lo-folder="${fl}">${fl === 'all' ? l('Hamısı', 'All') : `${fl}/`}</button>`).join('')}
        </div>
      </div>
      <div class="lo-list">
        ${files.length ? files.map(f => `
          <div class="lo-item">
            <span class="lo-item-main mono small">📄 ${esc(f.path)} <span class="muted">(${Math.max(1, Math.round((f.size || 0) / 1024))}KB)</span></span>
            <div class="lo-acts">
              <button type="button" class="btn sm" data-lo-file-view="${esc(f.path)}">${l('Aç', 'View')}</button>
              <button type="button" class="btn sm danger" data-lo-file-del="${esc(f.path)}">${l('Sil', 'Delete')}</button>
            </div>
          </div>`).join('') : `<p class="muted small">${l('Bu qovluqda fayl yoxdur.', 'No files in this folder.')}</p>`}
      </div>
      ${state.compPreview && state.compPreview.agentId === state.selectedAgentId ? `
        <div class="lo-card">
          <div class="lo-row">
            <b class="mono small">📄 ${esc(state.compPreview.path)}</b>
            <div class="lo-acts">
              <button type="button" class="btn sm" id="loCompMdView">${l('Markdown kimi aç', 'View rendered')}</button>
              <button type="button" class="btn sm" id="loCompCloseView">✕</button>
            </div>
          </div>
          <pre class="lo-pre">${esc(state.compPreview.content)}</pre>
        </div>` : ''}
      <form class="lo-form" id="loWriteFileForm">
        <div class="lo-grid">
          <label>${l('Qovluq', 'Folder')}
            <select name="folder">
              <option value="notes">notes/</option>
              <option value="research">research/</option>
              <option value="drafts">drafts/</option>
              <option value="skills">skills/</option>
            </select>
          </label>
          <label>${l('Fayl adı', 'Filename')}
            <input name="filename" required placeholder="qeyd.md" autocomplete="off">
          </label>
        </div>
        <label>${l('Fayldan yüklə (.md / .txt)', 'Upload file (.md / .txt)')}
          <input type="file" id="loCompUpload" accept=".md,.txt,.json,.csv">
        </label>
        <label>${l('Məzmun', 'Content')}
          <textarea name="content" rows="4" required placeholder="${l('Material və ya təlim qeydi yazın…', 'Write notes or training content…')}"></textarea>
        </label>
        <button type="submit" class="btn primary">${l('💾 Kompüterə Yaz & Öyrət', '💾 Save to Computer')}</button>
      </form>
    </section>`;

  body.querySelector('#loRefreshLearn').addEventListener('click', loadLearningData);
  body.querySelector('#loToggleAutoStudy').addEventListener('click', async () => {
    try {
      await api('/api/settings', { method: 'POST', body: { autoStudy: !off.autoStudy } });
      await loadLearningData();
      toast(off.autoStudy ? l('Auto-Study dayandırıldı', 'Auto-Study paused') : l('Auto-Study aktiv edildi', 'Auto-Study enabled'));
    } catch (err) { toast('⚠️ ' + err.message); }
  });

  body.querySelector('#loAgentSel').addEventListener('change', e => {
    state.selectedAgentId = e.target.value;
    state.compPreview = null;
    loadLearningData();
  });

  body.querySelector('#loResearchForm').addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const topic = String(fd.get('topic') || '').trim();
    const urls = String(fd.get('urls') || '').split(/[\s,]+/).map(s => s.trim()).filter(Boolean);
    if (!topic) return;
    state.researchBusy = true;
    state.researchStatus = l('🔍 Araşdırma başladıldı…', '🔍 Research started…');
    renderLearningTab();
    try {
      const res = await api('/api/research', {
        method: 'POST',
        body: { agentId: state.selectedAgentId, topic, urls },
      });
      state.researchStatus = res?.started
        ? l('🔍 Arxa planda araşdırılır… Nəticə SSE ilə gələcək.', '🔍 Research running in background…')
        : l('✅ Araşdırma tamamlandı!', '✅ Research complete!');
      toast(l('🔍 Araşdırma başladıldı', '🔍 Research started'));
      loadLearningData();
    } catch (err) {
      state.researchStatus = `⚠️ ${err.message}`;
      toast('⚠️ ' + err.message);
    } finally {
      state.researchBusy = false;
      if (dlg.open && state.tab === 'learning') renderLearningTab();
    }
  });

  body.querySelector('#loAddSkillForm').addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const name = String(fd.get('name') || '').trim();
    if (!name) return;
    const tags = String(fd.get('tags') || '').split(',').map(s => s.trim()).filter(Boolean);
    try {
      await api('/api/agent/skills', {
        method: 'POST',
        body: {
          agentId: state.selectedAgentId,
          name,
          description: String(fd.get('description') || '').trim(),
          instructions: String(fd.get('instructions') || '').trim(),
          tags,
        },
      });
      toast(l('⚡ Bacarıq əlavə edildi', '⚡ Skill added'));
      loadLearningData();
    } catch (err) { toast('⚠️ ' + err.message); }
  });

  body.querySelector('#loCompUpload').addEventListener('change', async e => {
    const f = e.target.files?.[0];
    if (!f) return;
    const text = await f.text();
    const form = body.querySelector('#loWriteFileForm');
    if (!form.elements.filename.value.trim()) form.elements.filename.value = f.name;
    form.elements.content.value = text;
  });

  body.querySelector('#loWriteFileForm').addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const folder = String(fd.get('folder') || 'notes');
    let fname = String(fd.get('filename') || '').trim().replace(/^\/+/, '');
    if (!/\.(md|txt|json|csv)$/i.test(fname)) fname += '.md';
    const content = String(fd.get('content') || '');
    const fullPath = `${folder}/${fname}`;
    try {
      await api('/api/agent/computer/file', {
        method: 'POST',
        body: { agentId: state.selectedAgentId, path: fullPath, content },
      });
      state.compPreview = { agentId: state.selectedAgentId, path: fullPath, content };
      toast(l('💾 Fayl yazıldı', '💾 File saved'));
      loadLearningData();
    } catch (err) { toast('⚠️ ' + err.message); }
  });

  body.querySelector('#loCompCloseView')?.addEventListener('click', () => {
    state.compPreview = null;
    renderLearningTab();
  });
  body.querySelector('#loCompMdView')?.addEventListener('click', btn => {
    if (!state.compPreview) return;
    openMarkdownText(state.compPreview.path, state.compPreview.path, state.compPreview.content, btn.currentTarget);
  });

  body.querySelectorAll('[data-lo-sk-toggle]').forEach(chk => {
    chk.addEventListener('change', async () => {
      try {
        await api('/api/agent/skills', {
          method: 'PATCH',
          body: { agentId: state.selectedAgentId, skillId: chk.dataset.loSkToggle, active: chk.checked },
        });
        toast(chk.checked ? l('✅ Bacarıq aktivdir', '✅ Skill enabled') : l('⏸ Bacarıq deaktivdir', '⏸ Skill disabled'));
      } catch (err) { toast('⚠️ ' + err.message); chk.checked = !chk.checked; }
    });
  });

  body.querySelectorAll('[data-lo-sk-del]').forEach(btn => {
    btn.addEventListener('click', async () => {
      try {
        await api(`/api/agent/skills?id=${encodeURIComponent(state.selectedAgentId)}&skillId=${encodeURIComponent(btn.dataset.loSkDel)}`, { method: 'DELETE' });
        toast(l('🗑️ Bacarıq silindi', '🗑️ Skill deleted'));
        loadLearningData();
      } catch (err) { toast('⚠️ ' + err.message); }
    });
  });

  body.querySelectorAll('[data-lo-folder]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.compFolder = btn.dataset.loFolder;
      renderLearningTab();
    });
  });

  body.querySelectorAll('[data-lo-file-view]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const f = btn.dataset.loFileView;
      try {
        const res = await api(`/api/agent/computer/file?id=${encodeURIComponent(state.selectedAgentId)}&f=${encodeURIComponent(f)}`);
        state.compPreview = { agentId: state.selectedAgentId, path: res.path || f, content: res.content || '' };
        renderLearningTab();
      } catch (err) { toast('⚠️ ' + err.message); }
    });
  });

  body.querySelectorAll('[data-lo-file-del]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const f = btn.dataset.loFileDel;
      try {
        await api(`/api/agent/computer/file?id=${encodeURIComponent(state.selectedAgentId)}&f=${encodeURIComponent(f)}`, { method: 'DELETE' });
        if (state.compPreview?.path === f) state.compPreview = null;
        toast(l('🗑️ Fayl silindi', '🗑️ File deleted'));
        loadLearningData();
      } catch (err) { toast('⚠️ ' + err.message); }
    });
  });
}

/* ---------------- Tab 3: Agent Bazarı ---------------- */
async function loadMarketData() {
  if (!live.on) return;
  try {
    const [mkt, rost] = await Promise.all([
      api('/api/marketplace').catch(() => null),
      api('/api/roster').catch(() => null),
    ]);
    state.marketplace = {
      listings: Array.isArray(mkt?.listings) ? mkt.listings : (Array.isArray(mkt) ? mkt : []),
      active: rost?.active || mkt?.active || state.marketplace.active,
      alumni: rost?.alumni || mkt?.alumni || state.marketplace.alumni,
    };
    if (dlg.open && state.tab === 'market') renderMarketTab();
  } catch {}
}

function renderMarketTab() {
  const body = freshPane();
  if (!body) return;
  const listings = state.marketplace.listings || [];
  const active = getActiveAgentList();
  const alumni = state.marketplace.alumni || [];

  body.innerHTML = `
    <div class="lo-row">
      <div class="lo-subtabs" role="group" aria-label="${l('Bazar bölmələri', 'Market sections')}">
        <button type="button" data-lo-mkt-sub="market" aria-pressed="${state.marketSub === 'market'}">${l(`🛒 Bazar (${listings.length})`, `🛒 Market (${listings.length})`)}</button>
        <button type="button" data-lo-mkt-sub="active" aria-pressed="${state.marketSub === 'active'}">${l(`👥 Aktiv Heyət (${active.length})`, `👥 Active Staff (${active.length})`)}</button>
        <button type="button" data-lo-mkt-sub="alumni" aria-pressed="${state.marketSub === 'alumni'}">${l(`🧳 Keçmiş İşçilər (${alumni.length})`, `🧳 Alumni (${alumni.length})`)}</button>
      </div>
      <label class="btn sm" style="cursor:pointer">
        📥 ${l('.agent.json İdxal', 'Import .agent.json')}
        <input type="file" id="loImportBundle" accept=".json,.agent.json" hidden>
      </label>
    </div>
    <div class="lo-sec" data-lo-mkt-body></div>`;

  const subBody = body.querySelector('[data-lo-mkt-body]');
  if (state.marketSub === 'market') {
    subBody.innerHTML = listings.length ? `<div class="lo-grid">${listings.map(item => {
      const ag = item.agent || {};
      const skills = Array.isArray(ag.skills) ? ag.skills : [];
      const hired = Boolean(item.installed || active.some(x => x.id === ag.id));
      return `<article class="lo-card">
        <div class="lo-row">
          <b>${esc(ag.emoji || '👤')} ${esc(ag.name || item.id)}</b>
          <span class="chip">Lv.${Number(item.level) || 1}</span>
        </div>
        <div class="small muted">${esc(ag.role || '')}</div>
        <p>${esc(item.pitch || '')}</p>
        <div class="lo-acts">${skills.slice(0, 5).map(s => `<span class="chip">${esc(s)}</span>`).join('')}</div>
        <div class="lo-row" style="margin-top:auto">
          <span class="small muted">${esc(item.priceLabel || l('Pulsuz', 'Free'))}</span>
          ${hired
            ? `<span class="chip ok">✅ ${l('İşdədir', 'Hired')}</span>`
            : `<button type="button" class="btn sm primary" data-lo-mkt-hire="${esc(item.id)}">➕ ${l('İşə götür', 'Hire')}</button>`}
        </div>
      </article>`;
    }).join('')}</div>` : `<p class="muted small">${l('Bazarda hələ elan yoxdur.', 'No marketplace listings yet.')}</p>`;
  } else if (state.marketSub === 'active') {
    subBody.innerHTML = active.map(ag => `
      <div class="lo-card">
        <div class="lo-row">
          <div class="lo-item-main">
            <b>${esc(ag.emoji || '👤')} ${esc(ag.name)}</b>
            <span class="small muted"> · ${esc(ag.role)} (${esc(DEPTS[ag.dept]?.name || ag.dept || '')})</span>
          </div>
          <div class="lo-acts">
            <button type="button" class="btn sm" data-lo-pub="${esc(ag.id)}">📤 ${l('Bazarda Paylaş', 'Publish')}</button>
            <a class="btn sm" href="/api/marketplace/export?id=${encodeURIComponent(ag.id)}&download=1" download="${esc(ag.id)}.agent.json">⬇️ ${l('.agent.json İxrac', 'Export .agent.json')}</a>
            <button type="button" class="btn sm danger" data-lo-fire="${esc(ag.id)}" ${active.length <= 2 ? 'disabled' : ''}>🚪 ${l('İşdən çıxar', 'Fire')}</button>
          </div>
        </div>
        ${state.publishTarget === ag.id ? `
          <form class="lo-inline-prompt" data-lo-pub-form="${esc(ag.id)}">
            <input name="pitch" required maxlength="240" value="${esc(`${ag.name} — ${ag.role}`)}" placeholder="${l('Bazar təqdimatı (pitch)', 'Marketplace pitch')}">
            <button type="submit" class="btn sm primary">${l('Paylaş', 'Publish')}</button>
            <button type="button" class="btn sm" data-lo-cancel-inline>${l('Ləğv et', 'Cancel')}</button>
          </form>` : ''}
        ${state.fireTarget === ag.id ? `
          <form class="lo-inline-prompt" data-lo-fire-form="${esc(ag.id)}">
            <input name="reason" maxlength="200" placeholder="${l('Çıxarılma səbəbi (istəyə bağlı)', 'Reason (optional)')}">
            <button type="submit" class="btn sm danger fill">${l('Təsdiq et', 'Confirm fire')}</button>
            <button type="button" class="btn sm" data-lo-cancel-inline>${l('Ləğv et', 'Cancel')}</button>
          </form>` : ''}
      </div>`).join('');
  } else {
    subBody.innerHTML = alumni.length ? alumni.map(ag => `
      <div class="lo-item">
        <div class="lo-item-main">
          <b>${esc(ag.emoji || '👤')} ${esc(ag.name)}</b> <span class="small muted">· ${esc(ag.role)}</span>
          <div class="small muted">${ag.reason ? `${l('Səbəb', 'Reason')}: ${esc(ag.reason)}` : l('Keçmiş əməkdaş', 'Alumni')}</div>
        </div>
        <button type="button" class="btn sm primary" data-lo-rehire="${esc(ag.id)}">♻️ ${l('Yenidən işə götür', 'Re-hire')}</button>
      </div>`).join('') : `<p class="muted small">${l('Keçmiş işçi yoxdur.', 'No alumni yet.')}</p>`;
  }

  body.querySelectorAll('[data-lo-mkt-sub]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.marketSub = btn.dataset.loMktSub;
      renderMarketTab();
    });
  });

  body.querySelector('#loImportBundle').addEventListener('change', async e => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const bundle = JSON.parse(await f.text());
      const res = await api('/api/marketplace/import', { method: 'POST', body: { bundle, autoHire: true } });
      toast(`✅ ${res?.agent?.name || 'Agent'} ${l('idxal edildi', 'imported')}`);
      await loadMarketData();
      syncRosterToScene(state.marketplace.active);
    } catch (err) { toast('⚠️ ' + err.message); }
  });

  body.querySelectorAll('[data-lo-mkt-hire]').forEach(btn => {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        const res = await api('/api/marketplace/hire', {
          method: 'POST',
          body: { listingId: btn.dataset.loMktHire, id: btn.dataset.loMktHire },
        });
        toast(`🎉 ${res?.agent?.name || l('İşçi', 'Agent')} ${l('işə götürüldü', 'hired')}`);
        await loadMarketData();
        syncRosterToScene(state.marketplace.active);
      } catch (err) { toast('⚠️ ' + err.message); btn.disabled = false; }
    });
  });

  body.querySelectorAll('[data-lo-pub]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.fireTarget = '';
      state.publishTarget = state.publishTarget === btn.dataset.loPub ? '' : btn.dataset.loPub;
      renderMarketTab();
    });
  });

  body.querySelectorAll('[data-lo-fire]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.publishTarget = '';
      state.fireTarget = state.fireTarget === btn.dataset.loFire ? '' : btn.dataset.loFire;
      renderMarketTab();
    });
  });

  body.querySelectorAll('[data-lo-cancel-inline]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.publishTarget = '';
      state.fireTarget = '';
      renderMarketTab();
    });
  });

  body.querySelectorAll('[data-lo-pub-form]').forEach(form => {
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const pitch = String(new FormData(form).get('pitch') || '').trim();
      try {
        await api('/api/marketplace/publish', { method: 'POST', body: { agentId: form.dataset.loPubForm, pitch } });
        state.publishTarget = '';
        toast(l('🏪 Bazarda paylaşıldı!', '🏪 Published to marketplace!'));
        loadMarketData();
      } catch (err) { toast('⚠️ ' + err.message); }
    });
  });

  body.querySelectorAll('[data-lo-fire-form]').forEach(form => {
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const id = form.dataset.loFireForm;
      const reason = String(new FormData(form).get('reason') || '').trim();
      try {
        await api(`/api/roster/${encodeURIComponent(id)}/fire`, { method: 'POST', body: { reason } });
        state.fireTarget = '';
        toast(l('🚪 İşdən çıxarıldı', '🚪 Fired'));
        await loadMarketData();
        syncRosterToScene(state.marketplace.active);
      } catch (err) { toast('⚠️ ' + err.message); }
    });
  });

  body.querySelectorAll('[data-lo-rehire]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const al = alumni.find(x => x.id === btn.dataset.loRehire);
      if (!al) return;
      btn.disabled = true;
      try {
        await api('/api/roster/hire', { method: 'POST', body: al });
        toast(`♻️ ${al.name} ${l('yenidən işə götürüldü', 're-hired')}`);
        await loadMarketData();
        syncRosterToScene(state.marketplace.active);
      } catch (err) { toast('⚠️ ' + err.message); btn.disabled = false; }
    });
  });
}

/* ---------------- Tab 4: Model & API ---------------- */
async function loadSettingsData() {
  if (!live.on) return;
  try {
    const res = await api('/api/settings');
    state.settings = res.settings || res;
    state.clearKeys.clear();
    if (dlg.open && state.tab === 'settings') renderSettingsTab();
  } catch {}
}

function renderSettingsTab() {
  const body = freshPane();
  if (!body) return;
  const s = state.settings || {
    provider: 'main',
    model: 'sonnet',
    chatModel: 'haiku',
    baseUrl: '',
    autoStudy: false,
    maskedKeys: {},
  };
  const providers = [
    ['main', l('Ofisin abunəlikləri (Claude / Codex / Gemini, ümumi limit)', 'Office subscriptions (Claude / Codex / Gemini, shared limit)')],
    ['claude-cli', 'Claude CLI (lokal sessiya)'],
    ['anthropic', 'Anthropic API'],
    ['openai', 'OpenAI API'],
    ['gemini', 'Google Gemini API'],
    ['custom', 'Custom / Ollama / OpenRouter'],
    ['mock', 'Mock / Demo'],
  ];
  const presets = [
    ['Claude Sonnet / Haiku', 'sonnet', 'haiku'],
    ['GPT-4o / Mini', 'gpt-4o', 'gpt-4o-mini'],
    ['Gemini 2.5 Flash', 'gemini-2.5-flash', 'gemini-2.5-flash'],
    ['Ollama Llama 3.2', 'llama3.2', 'llama3.2'],
  ];
  const keys = [
    ['anthropic', 'Anthropic API Key', s.hasAnthropicKey, s.maskedKeys?.anthropic],
    ['openai', 'OpenAI API Key', s.hasOpenaiKey, s.maskedKeys?.openai],
    ['gemini', 'Gemini API Key', s.hasGeminiKey, s.maskedKeys?.gemini],
    ['custom', 'Custom / OpenRouter Key', s.hasCustomKey, s.maskedKeys?.custom],
  ];

  body.innerHTML = `
    <form class="lo-form" id="loSettingsForm">
      <div class="lo-card">
        <div class="lo-row">
          <h4>⚙️ ${l('Provayder & Model (Hot-Swap)', 'Provider & Model (Hot-Swap)')}</h4>
          <span class="chip ${live.mode === 'live' ? 'ok' : 'sim'}">${esc(live.detail || s.provider || live.mode)}</span>
        </div>
        <label>${l('AI Provayder', 'AI Provider')}
          <select name="provider">
            ${providers.map(([val, lbl]) => `<option value="${val}" ${s.provider === val ? 'selected' : ''}>${esc(lbl)}</option>`).join('')}
          </select>
        </label>
        <div class="lo-acts">
          ${presets.map(([lbl, m, cm]) => `<button type="button" class="btn sm" data-lo-preset-m="${m}" data-lo-preset-cm="${cm}">${esc(lbl)}</button>`).join('')}
        </div>
        <div class="lo-grid">
          <label>${l('Tapşırıq Modeli (Task)', 'Task Model')}
            <input name="model" required value="${esc(s.model || 'sonnet')}" autocomplete="off">
          </label>
          <label>${l('Söhbət Modeli (Chat)', 'Chat Model')}
            <input name="chatModel" required value="${esc(s.chatModel || 'haiku')}" autocomplete="off">
          </label>
        </div>
        <label>Base URL (Ollama / OpenRouter)
          <input name="baseUrl" value="${esc(s.baseUrl || '')}" placeholder="http://127.0.0.1:11434/v1" autocomplete="off">
        </label>
      </div>

      <div class="lo-card">
        <h4>🔐 ${l('API Açarları', 'API Keys')}</h4>
        <div class="lo-grid">
          ${keys.map(([k, label, hasKey, masked]) => `
            <div class="lo-card">
              <div class="lo-row">
                <b class="small">${esc(label)}</b>
                ${hasKey ? `<button type="button" class="btn sm danger" data-lo-clear-key="${k}">${l('Təmizlə', 'Clear')}</button>` : ''}
              </div>
              <input type="password" name="key_${k}" autocomplete="new-password" placeholder="${hasKey ? l('Yeni açar yaz…', 'Enter new key…') : l('Açar daxil et…', 'Enter key…')}">
              <span class="small muted" data-lo-key-hint="${k}">${hasKey ? `✅ Açar qeyd edilib (${esc(masked || '***')})` : l('Qeyd edilməyib', 'Not set')}</span>
            </div>`).join('')}
        </div>
        <label class="check">
          <input type="checkbox" name="autoStudy" ${s.autoStudy ? 'checked' : ''}>
          <span>🧠 ${l('Auto-Study (boş vaxtlarda CPU-dostu fon öyrənməsi)', 'Auto-Study (background learning when idle)')}</span>
        </label>
      </div>

      <div class="lo-acts" style="justify-content:flex-end">
        <button type="submit" class="btn primary">💾 ${l('Yadda Saxla & Tətbiq Et', 'Save & Apply')}</button>
      </div>
    </form>`;

  const form = body.querySelector('#loSettingsForm');
  body.querySelectorAll('[data-lo-preset-m]').forEach(btn => {
    btn.addEventListener('click', () => {
      form.elements.model.value = btn.dataset.loPresetM;
      form.elements.chatModel.value = btn.dataset.loPresetCm;
    });
  });

  body.querySelectorAll('[data-lo-clear-key]').forEach(btn => {
    btn.addEventListener('click', () => {
      const k = btn.dataset.loClearKey;
      state.clearKeys.add(k);
      form.elements[`key_${k}`].value = '';
      const hint = body.querySelector(`[data-lo-key-hint="${k}"]`);
      if (hint) hint.textContent = l('🗑️ Yadda saxlandıqda silinəcək', '🗑️ Will be removed on save');
      btn.remove();
    });
  });

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    const apiKeys = {};
    for (const k of ['anthropic', 'openai', 'gemini', 'custom']) {
      const val = form.elements[`key_${k}`]?.value.trim();
      if (val) apiKeys[k] = val;
    }
    const payload = {
      provider: form.elements.provider.value,
      model: form.elements.model.value.trim(),
      chatModel: form.elements.chatModel.value.trim(),
      baseUrl: form.elements.baseUrl.value.trim(),
      autoStudy: form.elements.autoStudy.checked,
      ...(Object.keys(apiKeys).length ? { apiKeys } : {}),
      ...(state.clearKeys.size ? { clearKeys: [...state.clearKeys] } : {}),
    };
    try {
      const res = await api('/api/settings', { method: 'POST', body: payload });
      state.settings = res.settings || state.settings;
      state.clearKeys.clear();
      await api('/api/recheck', { method: 'POST', body: {} }).catch(() => {});
      toast(l('✅ Model & API ayarları yeniləndi', '✅ Settings saved'));
      renderSettingsTab();
    } catch (err) {
      toast('⚠️ ' + err.message);
      btn.disabled = false;
    }
  });
}

/* ---------------- Tab 5: İş Sahələri & Kampaniya v2 ---------------- */
async function loadWorkspacesData() {
  if (!live.on) return;
  try {
    const [wsRes, tplRes, campRes] = await Promise.all([
      api('/api/workspaces').catch(() => null),
      api('/api/campaign/templates').catch(() => null),
      api('/api/v2/campaigns').catch(() => api('/api/campaigns').catch(() => null)),
    ]);
    if (wsRes) {
      state.workspaces = Array.isArray(wsRes.workspaces) ? wsRes.workspaces : [];
      state.activeWorkspace = wsRes.activeWorkspace || state.workspaces.find(w => w.id === wsRes.activeId) || state.activeWorkspace;
      if (!state.workspaces.some(w => w.id === state.editingWsId) && state.editingWsId !== '') {
        state.editingWsId = state.activeWorkspace?.id || 'default';
      }
    }
    if (tplRes) {
      state.templates = Array.isArray(tplRes.templates) ? tplRes.templates : (Array.isArray(tplRes) ? tplRes : []);
    }
    if (campRes) {
      state.campaigns = Array.isArray(campRes.campaigns) ? campRes.campaigns : (Array.isArray(campRes) ? campRes : []);
      if (campRes.active) state.activeCampaign = campRes.active;
      else if (!state.activeCampaign && state.campaigns.length) state.activeCampaign = state.campaigns[0];
    }
    updateHeaderChips();
    if (dlg.open && state.tab === 'workspaces') renderWorkspacesTab();
  } catch {}
}

function renderCampaignV2Html() {
  const c = state.activeCampaign;
  if (!c) return `<p class="muted small">${l('Aktiv dalğalı kampaniya yoxdur.', 'No active wave campaign.')}</p>`;
  const st = String(c.status || '').toLowerCase();
  const isWait = st === 'waiting_approval' || st === 'checkpoint' || st === 'paused';
  const isDone = st === 'done' || st === 'completed';
  const isStop = st === 'cancelled' || st === 'error';
  const isActive = !isDone && !isStop;
  const waves = Array.isArray(c.waves) ? c.waves : [];
  const steps = Array.isArray(c.steps) ? c.steps : [];
  const finalFile = c.file || c.finalFile;

  return `
    <div class="lo-row">
      <b>🚀 ${esc(c.name || c.brief?.name || l('Kampaniya v2', 'Campaign v2'))}</b>
      <div class="lo-acts">
        <span class="chip ${isWait ? 'sim' : isDone ? 'ok' : ''}">${esc(c.status || 'running')}</span>
        ${finalFile ? `<button type="button" class="btn sm primary" data-lo-open-md="${esc(finalFile)}" data-lo-md-title="${esc(c.name || 'Campaign')}">📄 ${l('Tam hesabat', 'Final report')}</button>` : ''}
        ${isActive && c.id ? `<button type="button" class="btn sm danger" data-lo-camp-cancel="${esc(c.id)}">⏹ ${l('Ləğv et', 'Cancel')}</button>` : ''}
      </div>
    </div>
    ${waves.length ? `<div class="lo-acts">${waves.map((w, i) => `<span class="chip ${w.status === 'waiting_approval' ? 'sim' : w.status === 'done' ? 'ok' : ''}">${i + 1}. ${esc(w.name || `Wave ${i + 1}`)} (${esc(w.status || 'pending')})</span>`).join('')}</div>` : ''}
    <div class="lo-sec">
      ${steps.map(s => {
        const sst = String(s.status || (s.done ? 'done' : 'pending')).toLowerCase(); // skipped: işdə olmayan işçi
        const cls = sst === 'done' ? 'done' : sst === 'running' ? 'run' : sst === 'error' ? 'err' : '';
        const ag = agentLabel(s.agentId);
        return `<div class="lo-wave ${cls}">
          <div class="lo-row">
            <span>${esc(ag.emoji || '👤')} <b>${esc(ag.name)}</b> · ${esc(s.out || s.task || '')}</span>
            <div class="lo-acts">
              <span class="small muted">${esc(sst)}</span>
              ${s.file ? `<button type="button" class="btn sm" data-lo-open-md="${esc(s.file)}" data-lo-md-title="${esc(ag.name)}">📄</button>` : ''}
              ${sst === 'done' && c.id ? `<button type="button" class="btn sm" data-lo-camp-revise-open="${esc(s.agentId)}">✏️ ${l('Düzəliş', 'Revise')}</button>` : ''}
            </div>
          </div>
          ${s.tail && sst === 'running' ? `<div class="small muted">${esc(String(s.tail).slice(-120))}</div>` : ''}
          ${state.reviseTarget === s.agentId ? `
            <form class="lo-inline-prompt" data-lo-revise-form="${esc(s.agentId)}">
              <input name="feedback" required maxlength="400" placeholder="${l('Düzəliş qeydi…', 'Revision feedback…')}">
              <button type="submit" class="btn sm primary">${l('Göndər', 'Send')}</button>
              <button type="button" class="btn sm" data-lo-revise-cancel>${l('Ləğv et', 'Cancel')}</button>
            </form>` : ''}
        </div>`;
      }).join('')}
    </div>
    ${isWait && c.id ? `
      <form class="lo-inline-prompt" id="loApproveCampForm">
        <input name="feedback" maxlength="300" placeholder="${l('Təsdiq qeydi (istəyə bağlı)…', 'Approval note (optional)…')}">
        <button type="submit" class="btn sm primary">⏸️ ${l('Təsdiqlə & Davam et', 'Approve & Continue')}</button>
      </form>` : ''}`;
}

function updateCampaignLiveRegion() {
  const region = dlg.querySelector('[data-lo-camp-live]');
  if (!region) return;
  region.innerHTML = renderCampaignV2Html();
}

function renderWorkspacesTab() {
  const body = freshPane();
  if (!body) return;
  const list = state.workspaces || [];
  const activeId = state.activeWorkspace?.id || 'default';
  const cur = state.editingWsId === ''
    ? { id: '', name: '', company: '', product: '', audience: '', tone: '', forbidden: '', channels: '', budget: '' }
    : (list.find(w => w.id === state.editingWsId) || state.activeWorkspace || { id: 'default', name: 'Əsas Ofis' });
  const canDelete = Boolean(cur.id && cur.id !== 'default');
  const templates = state.templates || [];

  body.innerHTML = `
    <div class="lo-grid">
      <section class="lo-card">
        <div class="lo-row">
          <h4>🏢 ${l('Müştərilər / İş Sahələri', 'Client Workspaces')}</h4>
          <button type="button" class="btn sm" id="loNewWsBtn">➕ ${l('Yeni', 'New')}</button>
        </div>
        <div class="lo-list">
          ${list.length ? list.map(ws => `
            <div class="lo-item">
              <div class="lo-item-main">
                <b>${esc(ws.name || ws.company || ws.id)}</b>
                ${ws.id === activeId ? `<span class="chip ok">${l('Aktiv', 'Active')}</span>` : ''}
                <div class="small muted">${esc(ws.company || '')}${ws.channels ? ` · ${esc(ws.channels)}` : ''}</div>
              </div>
              <div class="lo-acts">
                ${ws.id !== activeId ? `<button type="button" class="btn sm primary" data-lo-ws-use="${esc(ws.id)}">${l('Seç', 'Use')}</button>` : ''}
                <button type="button" class="btn sm" data-lo-ws-edit="${esc(ws.id)}">${l('Redaktə', 'Edit')}</button>
              </div>
            </div>`).join('') : `<p class="muted small">${l('İş sahəsi siyahısı yüklənmədi.', 'No workspaces loaded.')}</p>`}
        </div>
        <form class="lo-form" id="loWsForm">
          <div class="lo-grid">
            <label>${l('Sahə adı *', 'Workspace name *')}<input name="name" required value="${esc(cur.name || '')}"></label>
            <label>${l('Şirkət / Brend', 'Company / Brand')}<input name="company" value="${esc(cur.company || '')}"></label>
            <label>${l('Məhsul / Xidmət', 'Product / Service')}<input name="product" value="${esc(cur.product || '')}"></label>
            <label>${l('Hədəf auditoriya', 'Audience')}<input name="audience" value="${esc(cur.audience || '')}"></label>
            <label>${l('Ton / Üslub', 'Brand tone')}<input name="tone" value="${esc(cur.tone || '')}"></label>
            <label>${l('Qadağan sözlər', 'Forbidden words')}<input name="forbidden" value="${esc(cur.forbidden || '')}"></label>
            <label>${l('Kanallar', 'Channels')}<input name="channels" value="${esc(cur.channels || '')}"></label>
            <label>${l('Büdcə', 'Budget')}<input name="budget" value="${esc(cur.budget || '')}"></label>
          </div>
          <div class="lo-row">
            ${canDelete ? `<button type="button" class="btn sm danger" id="loWsDelBtn">🗑️ ${l('Sil', 'Delete')}</button>` : '<span></span>'}
            <button type="submit" class="btn primary">💾 ${l('Saxla', 'Save')}</button>
          </div>
        </form>
      </section>

      <section class="lo-card">
        <h4>🚀 ${l('Dalğalı Kampaniya v2', 'Wave Campaign v2')}</h4>
        <form class="lo-form" id="loCampV2Form">
          <label>${l('Şablon', 'Template')}
            <select name="templateId">
              ${templates.length ? templates.map(t => `<option value="${esc(t.id)}">${esc(t.name || t.id)}</option>`).join('') : '<option value="full-launch">Tam Buraxılış (Full Launch)</option>'}
            </select>
          </label>
          <label>${l('Kampaniya adı *', 'Campaign name *')}
            <input name="name" required maxlength="160" placeholder="${l('məs: Yay Kolleksiyası 2026', 'e.g. Summer Launch 2026')}" autocomplete="off">
          </label>
          <div class="lo-grid">
            <label>${l('Məqsəd', 'Goal')}<input name="goal" maxlength="200" placeholder="+35% satış"></label>
            <label>${l('Auditoriya', 'Audience')}<input name="audience" maxlength="200" placeholder="22–38 yaş, Bakı"></label>
            <label>${l('Büdcə', 'Budget')}<input name="budget" maxlength="100" placeholder="2500 AZN"></label>
            <label>${l('Kanallar', 'Channels')}<input name="channels" maxlength="160" placeholder="Instagram, TikTok"></label>
          </div>
          <label class="check">
            <input type="checkbox" name="pauseAtCheckpoints" checked>
            <span>${l('Hər dalğa sonunda rəhbər təsdiqi gözlə (checkpoint)', 'Pause at wave checkpoints for approval')}</span>
          </label>
          <button type="submit" class="btn primary">🚀 ${l('Kampaniya v2 Başlat', 'Launch Campaign v2')}</button>
        </form>
        <div class="lo-sec" data-lo-camp-live>${renderCampaignV2Html()}</div>
      </section>
    </div>`;

  body.querySelector('#loNewWsBtn').addEventListener('click', () => {
    state.editingWsId = '';
    renderWorkspacesTab();
  });

  body.querySelectorAll('[data-lo-ws-edit]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.editingWsId = btn.dataset.loWsEdit;
      renderWorkspacesTab();
    });
  });

  body.querySelectorAll('[data-lo-ws-use]').forEach(btn => {
    btn.addEventListener('click', async () => {
      try {
        const res = await api('/api/workspaces/active', { method: 'POST', body: { id: btn.dataset.loWsUse } });
        state.activeWorkspace = res.activeWorkspace || state.activeWorkspace;
        state.workspaces = res.workspaces || state.workspaces;
        updateHeaderChips();
        toast(l('🏢 İş sahəsi aktivləşdirildi', '🏢 Workspace activated'));
        renderWorkspacesTab();
      } catch (err) { toast('⚠️ ' + err.message); }
    });
  });

  body.querySelector('#loWsDelBtn')?.addEventListener('click', async () => {
    if (!cur.id || cur.id === 'default') return;
    const ok = await confirmDialog({
      title: l('İş sahəsi silinsin?', 'Delete workspace?'),
      text: l(`«${cur.name || cur.id}» silinəcək.`, `“${cur.name || cur.id}” will be deleted.`),
      ok: l('Sil', 'Delete'),
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`/api/workspaces/${encodeURIComponent(cur.id)}`, { method: 'DELETE' });
      state.editingWsId = 'default';
      toast(l('🗑️ İş sahəsi silindi', '🗑️ Workspace deleted'));
      loadWorkspacesData();
    } catch (err) { toast('⚠️ ' + err.message); }
  });

  body.querySelector('#loWsForm').addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = {
      ...(cur.id ? { id: cur.id } : {}),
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
      const res = await api('/api/workspaces', { method: 'POST', body: payload });
      const saved = res?.workspace || res;
      if (saved?.id) state.editingWsId = saved.id;
      toast(l('💾 İş sahəsi saxlandı', '💾 Workspace saved'));
      loadWorkspacesData();
    } catch (err) { toast('⚠️ ' + err.message); }
  });

  body.querySelector('#loCampV2Form').addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const name = String(fd.get('name') || '').trim();
    if (!name) return;
    const btn = e.target.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      const res = await api('/api/v2/campaign', {
        method: 'POST',
        body: {
          templateId: String(fd.get('templateId') || 'full-launch'),
          brief: {
            name,
            goal: String(fd.get('goal') || '').trim(),
            audience: String(fd.get('audience') || '').trim(),
            budget: String(fd.get('budget') || '').trim(),
            channels: String(fd.get('channels') || '').trim(),
          },
          pauseAtCheckpoints: Boolean(fd.get('pauseAtCheckpoints')),
          workspaceId: state.activeWorkspace?.id,
        },
      });
      if (res?.campaign) state.activeCampaign = res.campaign;
      updateCampaignLiveRegion();
      toast(l('🚀 Kampaniya v2 başladı', '🚀 Campaign v2 started'));
    } catch (err) { toast('⚠️ ' + err.message); }
    finally { btn.disabled = false; }
  });

  body.addEventListener('click', async e => {
    const mdBtn = e.target.closest('[data-lo-open-md]');
    if (mdBtn) {
      openMarkdownDoc(mdBtn.dataset.loOpenMd, mdBtn.dataset.loMdTitle || '', mdBtn);
      return;
    }
    const cancelBtn = e.target.closest('[data-lo-camp-cancel]');
    if (cancelBtn) {
      cancelBtn.disabled = true;
      try {
        const res = await api(`/api/v2/campaign/${encodeURIComponent(cancelBtn.dataset.loCampCancel)}/cancel`, { method: 'POST', body: {} });
        if (res?.campaign) state.activeCampaign = res.campaign;
        updateCampaignLiveRegion();
        toast(l('🛑 Kampaniya ləğv edildi', '🛑 Campaign cancelled'));
      } catch (err) { toast('⚠️ ' + err.message); cancelBtn.disabled = false; }
      return;
    }
    const revOpen = e.target.closest('[data-lo-camp-revise-open]');
    if (revOpen) {
      state.reviseTarget = revOpen.dataset.loCampReviseOpen;
      updateCampaignLiveRegion();
      return;
    }
    if (e.target.closest('[data-lo-revise-cancel]')) {
      state.reviseTarget = null;
      updateCampaignLiveRegion();
    }
  });

  body.addEventListener('submit', async e => {
    if (e.target.id === 'loApproveCampForm') {
      e.preventDefault();
      const cid = state.activeCampaign?.id;
      if (!cid) return;
      const fb = String(new FormData(e.target).get('feedback') || '').trim();
      try {
        const res = await api(`/api/v2/campaign/${encodeURIComponent(cid)}/approve`, { method: 'POST', body: { feedback: fb } });
        if (res?.campaign) state.activeCampaign = res.campaign;
        updateCampaignLiveRegion();
        toast(l('▶️ Kampaniya davam edir', '▶️ Campaign resumed'));
      } catch (err) { toast('⚠️ ' + err.message); }
      return;
    }
    if (e.target.matches('[data-lo-revise-form]')) {
      e.preventDefault();
      const cid = state.activeCampaign?.id;
      const agentId = e.target.dataset.loReviseForm;
      const feedback = String(new FormData(e.target).get('feedback') || '').trim();
      if (!cid || !feedback) return;
      try {
        const res = await api(`/api/v2/campaign/${encodeURIComponent(cid)}/revise`, { method: 'POST', body: { agentId, feedback } });
        if (res?.campaign) state.activeCampaign = res.campaign;
        state.reviseTarget = null;
        updateCampaignLiveRegion();
        toast(l('✏️ Addım yeniləndi', '✏️ Step revised'));
      } catch (err) { toast('⚠️ ' + err.message); }
    }
  });
}

/* ---------------- Live SSE handling ---------------- */
function applyDiscussionEvent(ev) {
  if (ev.discussion) {
    const prev = state.activeDiscussion;
    const next = { ...ev.discussion };
    if (prev && prev.id === next.id && prev._stream && next.status === 'running') next._stream = prev._stream;
    state.activeDiscussion = next;
    const idx = state.discussions.findIndex(x => x.id === next.id);
    if (idx >= 0) state.discussions[idx] = next;
    else state.discussions.unshift(next);
  } else if (state.activeDiscussion && (!ev.discussionId || state.activeDiscussion.id === ev.discussionId)) {
    const d = state.activeDiscussion;
    if (ev.round != null) d.currentRound = ev.round;
    if (ev.phase === 'turn-start') {
      d.status = 'running';
      d._stream = { agentId: ev.agentId, agentName: ev.agentName, round: ev.round, synthesizing: Boolean(ev.synthesizing), tail: '' };
    } else if (ev.phase === 'delta') {
      d._stream = { ...(d._stream || {}), agentId: ev.agentId, round: ev.round, tail: ev.tail || '' };
    } else if (ev.phase === 'turn-done') {
      d._stream = null;
      if (ev.message) {
        d.messages = Array.isArray(d.messages) ? [...d.messages] : [];
        if (!d.messages.some(m => m.round === ev.message.round && m.agentId === ev.message.agentId && m.at === ev.message.at)) {
          d.messages.push(ev.message);
        }
      }
    } else if (ev.phase === 'done') {
      d._stream = null;
      d.status = 'done';
      if (ev.file) d.proposalFile = ev.file;
    } else if (ev.phase === 'cancelled') {
      d._stream = null;
      d.status = 'cancelled';
    } else if (ev.phase === 'error') {
      d._stream = null;
      d.status = 'error';
      d.error = ev.error || 'Xəta';
    }
  }
  if (ev.phase === 'done') toast(l('✅ Müzakirə təklifi hazırdır', '✅ Discussion proposal ready'));
  if (dlg.open && state.tab === 'discuss') updateDiscussLiveRegion();
}

function applyCampaignEvent(ev) {
  // Yalnız «campaign-v2» hadisələri gəlir — main kampaniya paneli ilə qarışmır.
  if (ev.campaign) {
    state.activeCampaign = ev.campaign;
  } else if (state.activeCampaign && (!ev.campaignId || state.activeCampaign.id === ev.campaignId)) {
    const c = state.activeCampaign;
    if (ev.phase === 'checkpoint') {
      c.status = 'waiting_approval';
      c.waitingCheckpoint = { wave: ev.wave, waveName: ev.waveName };
    } else if (ev.phase === 'resumed') {
      c.status = 'running';
      c.waitingCheckpoint = null;
    } else if (ev.phase === 'done') {
      c.status = 'done';
      c.file = ev.file || c.finalFile || c.file;
    } else if (ev.phase === 'cancelled') {
      c.status = 'cancelled';
    } else if (ev.phase === 'error') {
      c.status = 'error';
      c.error = ev.error;
    } else if (ev.agentId && Array.isArray(c.steps)) {
      const s = c.steps.find(x => (ev.stepKey && x.stepKey === ev.stepKey) || x.agentId === ev.agentId);
      if (s) {
        if (ev.phase === 'step-start') s.status = 'running';
        if (ev.phase === 'delta') { s.status = 'running'; s.tail = ev.tail || s.tail; }
        if (ev.phase === 'step-done') { s.status = ev.skipped ? 'skipped' : 'done'; s.done = !ev.skipped; s.skipped = Boolean(ev.skipped); if (ev.file) s.file = ev.file; }
      }
    }
  }
  if (dlg.open && state.tab === 'workspaces') updateCampaignLiveRegion();
}

// AI Lab pəncərəsində mətn sahəsi fokusdadırsa (Rəhbər yazır), canlı hadisələr bölməni yenidən çəkməsin.
function isTypingInLab() {
  const el = document.activeElement;
  return Boolean(el && dlg.contains(el) && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable));
}

function handleLivingEvent(ev) {
  if (!ev || typeof ev !== 'object') return;

  if (ev.type === 'snapshot') {
    if (ev.workspaces) state.workspaces = ev.workspaces;
    if (ev.activeWorkspace) state.activeWorkspace = ev.activeWorkspace;
    if (ev.settings) state.settings = ev.settings;
    if (ev.learningDashboard) state.officeLearning = ev.learningDashboard;
    if (ev.activeDiscussion) state.activeDiscussion = ev.activeDiscussion;
    if (ev.roster) {
      state.marketplace.active = Array.isArray(ev.roster) ? ev.roster : (ev.roster.active || []);
      if (ev.alumni) state.marketplace.alumni = ev.alumni;
    }
    if (ev.campaign?.waves) state.activeCampaign = ev.campaign;
    updateHeaderChips();
    return;
  }
  if (ev.type === 'discussion') { applyDiscussionEvent(ev); return; }
  if (ev.type === 'research') {
    if (ev.agentId === state.selectedAgentId || !ev.agentId) {
      state.researchStatus = ev.phase === 'done'
        ? l('✅ Araşdırma tamamlandı!', '✅ Research finished!')
        : ev.phase === 'error' ? `⚠️ ${ev.error || l('Araşdırma alınmadı', 'Research failed')}`
        : ev.phase === 'cancelled' ? l('Araşdırma dayandırıldı', 'Research cancelled') : l('🔍 Araşdırılır…', '🔍 Researching…');
    }
    if (ev.phase === 'done') {
      toast(l('🔍 Araşdırma tamamlandı', '🔍 Research completed'));
      if (dlg.open && state.tab === 'learning' && !isTypingInLab()) loadLearningData();
    } else if (ev.phase === 'error' || ev.phase === 'cancelled') {
      toast(ev.phase === 'error'
        ? `⚠️ ${ev.error || l('Araşdırma alınmadı', 'Research failed')}`
        : l('Araşdırma dayandırıldı', 'Research cancelled'));
      if (dlg.open && state.tab === 'learning' && !isTypingInLab()) loadLearningData();
    }
    return;
  }
  if (ev.type === 'consult') {
    if (ev.answer) {
      state.consultResult = { fromAgentId: ev.fromAgentId, toAgentId: ev.toAgentId, question: ev.question || '', answer: ev.answer };
      if (dlg.open && state.tab === 'discuss') renderDiscussTab();
    }
    return;
  }
  if (ev.type === 'learning') {
    if (ev.learningDashboard || ev.officeDashboard) state.officeLearning = ev.learningDashboard || ev.officeDashboard;
    if (ev.dashboard && ev.agentId === state.selectedAgentId) state.agentDash = ev.dashboard;
    // Rəhbər bacarıq/qeyd/fayl yazırsa bölmə yenidən çəkilmir (yazdığı itməsin).
    if (dlg.open && state.tab === 'learning' && !isTypingInLab()) loadLearningData();
    return;
  }
  if (ev.type === 'roster') {
    if (Array.isArray(ev.active)) {
      state.marketplace.active = ev.active;
      syncRosterToScene(ev.active);
    }
    if (Array.isArray(ev.alumni)) state.marketplace.alumni = ev.alumni;
    if (dlg.open && state.tab === 'market') renderMarketTab();
    return;
  }
  if (ev.type === 'settings') {
    if (ev.settings) state.settings = ev.settings;
    if (dlg.open && state.tab === 'settings') renderSettingsTab();
    return;
  }
  if (ev.type === 'workspace') {
    if (Array.isArray(ev.workspaces)) state.workspaces = ev.workspaces;
    if (ev.activeWorkspace) state.activeWorkspace = ev.activeWorkspace;
    updateHeaderChips();
    if (dlg.open && state.tab === 'workspaces') renderWorkspacesTab();
    return;
  }
  if (ev.type === 'campaign-v2') {
    applyCampaignEvent(ev);
  }
}

// Hadisələr main live.js-in tək SSE axınından gəlir (ikinci EventSource açılmır).
// 3D ofis: müzakirə görüş masasında, araşdırma və öyrənmə işçinin öz kompüterində görünür.
const labDirector = createLabDirector({
  getAgent: byId,
  meetingSpots,
  meetingBusy: () => Boolean(scenarioMeeting),
});
for (const type of [...LIVING_EVENT_TYPES, 'snapshot']) {
  live.sub(type, ev => {
    handleLivingEvent({ type, ...ev });
    labDirector.handle({ type, ...ev });
  });
}
live.sub('hello', () => {
  updateHeaderChips();
});
// Main heyətdə qəbul/çıxarma oldu: AI Lab bazar bölməsi açıqdırsa siyahını təzələ.
live.sub('staff', ev => {
  if (ev?.phase !== 'hire' && ev?.phase !== 'fire') return;
  if (dlg.open && state.tab === 'market') loadMarketData();
});

mountButtons();

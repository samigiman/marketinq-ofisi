// Səhifə ilə körpü server arasında əlaqə: SSE hadisələri, tapşırıq/kampaniya sorğuları və nəticə pəncərəsi.

import { icon, initDialog, openDialog, hooks } from './js/util.js';
import { officeText as l } from './js/locale.js';

const listeners = {};
export const live = {
  mode: 'offline',          // offline (server yoxdur → köhnə simulyasiya) | mock (demo) | live (Claude)
  detail: '',
  jobs: new Map(),          // jobId → { agentId, text, chars, tail, done, error, output, file }
  camp: null,               // { id, name, step, steps: [{done, chars, tail, output, file}], done, error, file }
  get on() { return this.mode !== 'offline'; },
  sub(type, fn) { (listeners[type] ||= []).push(fn); },
};
// «AI Lab» (Living Office) hadisələri: öz tipləri var, main kampaniya/KPI panelinə toxunmur.
export const LIVING_EVENT_TYPES = ['discussion', 'research', 'consult', 'learning', 'roster', 'settings', 'workspace', 'campaign-v2', 'kpi-v2', 'usage'];
const LIVING_TYPES = new Set(LIVING_EVENT_TYPES);
const fire = (type, ev) => (listeners[type] || []).forEach(fn => { try { fn(ev); } catch (e) { console.error(e); } });

const badge = () => document.getElementById('liveBadge');
function paintBadge() {
  const b = badge(); if (!b) return;
  const map = { live: ['live', l('Canlı', 'Live')], mock: ['mock', 'Demo'], offline: ['off', l('Simulyasiya', 'Simulation')] };
  const [cls, t] = map[live.mode];
  b.className = 'mode ' + cls;
  b.innerHTML = `<i></i>${t}`;
  b.title = live.mode === 'offline' ? l('Server işləmir: npm start ilə başladın. Yalnız animasiya gedir.', 'Start the server with npm start. The office is currently running in simulation mode.')
    : live.mode === 'mock' ? l('Cavablar nümunədir.', 'Responses are simulated.') : live.detail;
}

async function post(url, data) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || `Xəta ${r.status}`), { status: r.status, data: j });
  return j;
}

live.task = async (agentId, text, docs = false, capability = 'auto', inputFile) => {
  const { jobId } = await post('/api/task', { agentId, text, docs, capability, inputFile });
  if (!live.jobs.has(jobId)) live.jobs.set(jobId, { agentId, text, chars: 0, tail: '', done: false });
  return jobId;
};
async function changeDraft(route, data) {
  const result = await post(route, data);
  fire('campaign-drafts', result);
  return result;
}
live.saveCampaign = (brief, draft, options = {}) => changeDraft('/api/campaign', { brief, campaignId: draft?.id, revision: draft?.revision, ...options });
live.approveCampaign = (draft, acceptedMissing) => post('/api/campaign/approve', { campaignId: draft.id, revision: draft.revision, acceptedMissing });
live.controlCampaign = (campaignId, action, options = {}) => post('/api/campaign/control', { campaignId, action, ...options });
live.discardCampaign = draft => changeDraft('/api/campaign/discard', { campaignId: draft.id, revision: draft.revision });
live.team = async (text) => post('/api/team', { text });
// Rəhbərin apardığı müzakirə: iştirakçıları rəhbər mövzuya görə özü seçir, sonda yekun təklif yazır.
live.discuss = async (topic) => post('/api/discussion', { topic });
live.cancelDiscussion = async (id) => post(`/api/discussion/${encodeURIComponent(id)}/cancel`, {});
live.retryTeam = async (id) => post('/api/team/retry', { id });
// Yekun otağı üçün mənbələr: komanda işləri, müzakirələr, kampaniyalar (köhnə və v2). Biri açılmasa boş siyahı.
live.yekunSources = async () => {
  const get = (url, map) => fetch(url, { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(map).catch(() => []);
  const [teams, discussions, campaigns, campaignsV2] = await Promise.all([
    get('/api/teams', j => (Array.isArray(j) ? j : [])),
    get('/api/discussions', j => (Array.isArray(j?.discussions) ? j.discussions : [])),
    get('/api/campaigns', j => (Array.isArray(j) ? j : [])),
    get('/api/v2/campaigns', j => (Array.isArray(j?.campaigns) ? j.campaigns : [])),
  ]);
  return { teams, discussions, campaigns, campaignsV2 };
};
live.feedback = async (file, verdict, note) => post('/api/feedback', { file, verdict, note });
live.route = async (text) => fetch('/api/route?text=' + encodeURIComponent(text), { cache: 'no-store' }).then(r => (r.ok ? r.json() : []));
live.resume = async (campaignId) => post('/api/campaign/resume', { campaignId });
live.staff = async () => fetch('/api/staff', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null));
live.hire = async id => post('/api/staff/hire', { id });
// opts: { market, reference, showCompany } — işçini iş birjasına da göndər (cavabda marketResult olur)
live.fire = async (id, opts = {}) => post('/api/staff/fire', { id, ...opts });
// İş birjası: başqa ofislərdən çıxarılan işçilər. Ad toqquşmasında 409 + data.needName gəlir, yeni adla təkrar göndərilir.
live.market = async () => fetch('/api/market', { cache: 'no-store' }).then(r => (r.ok ? r.json() : Promise.reject(new Error(`Xəta ${r.status}`))));
live.marketHire = async (id, name) => post('/api/market/hire', name ? { id, name } : { id });
// Müsahibə (işə götürməzdən əvvəl namizədlə söhbət): key = { id } (yerli namizəd) və ya { marketId } (birjadan)
live.interview = (key, text) => post('/api/interview', { ...key, text });
live.interviewHistory = async key => fetch('/api/interview?' + new URLSearchParams(key), { cache: 'no-store' }).then(r => (r.ok ? r.json() : Promise.reject(new Error(`Xəta ${r.status}`))));
// İstefa ərizəsi: action = 'accept' (gedir) | 'keep' (qalır). Cavab: heyətin yeni vəziyyəti.
live.resign = (id, action) => post('/api/staff/resign', { id, action });
live.ideas = async (status = 'new') => fetch('/api/ideas?status=' + encodeURIComponent(status), { cache: 'no-store' }).then(r => (r.ok ? r.json() : Promise.reject(new Error(`Xəta ${r.status}`))));
live.resolveIdea = (id, verdict) => post('/api/ideas/resolve', { id, verdict });
// Şəkillər: işçidən vektor dizayn və ya foto istəmək, hazır şəkli Drive-a göndərmək (siyahı və görünüş: js/images.js)
live.images = async () => fetch('/api/images', { cache: 'no-store' }).then(r => (r.ok ? r.json() : Promise.reject(new Error(`Xəta ${r.status}`))));
live.imageRequest = (agentId, brief, kind, format) => post('/api/image', { agentId, brief, kind, format });
live.imageDrive = id => post('/api/image/drive', { id });
live.campaigns = async () => fetch('/api/campaigns', { cache: 'no-store' })
  .then(r => (r.ok ? r.json() : Promise.reject(new Error('Kampaniya siyahısı açılmadı'))));
async function requestKpi(query = {}, options = {}) {
  const r = await fetch('/api/kpi?' + new URLSearchParams(query), { cache: 'no-store', ...options });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || `KPI sorğusu alınmadı (${r.status})`);
  return data;
}
live.kpi = query => requestKpi(query);
live.importKpi = (file, campaignId) => requestKpi(campaignId ? { campaignId } : {}, { method: 'POST', headers: { 'content-type': 'text/csv' }, body: file });
live.syncKpi = options => post('/api/kpi/sync', options);

// Kampaniya vəziyyətini (snapshot və ya davam) brauzerdə qurur: bitmiş addımlar "done" sayılır.
const campFrom = (id, name, done = [], plan) => {
  const c = { id, name, step: done.length, steps: [], done: false, plan };
  for (const d of done) c.steps[d.step] = { chars: 0, tail: '', done: true, file: d.file, skipped: d.skipped, review: d.review };
  return c;
};

// Hər (yenidən) qoşulmada serverin vəziyyəti ilə brauzerdəkini tutuşdurur. Qoşulma kəsiləndə
// buraxılmış `done` hadisələri təkrar gəlmir, ona görə bitmiş addım və tapşırıqları snapshot-dan götürürük.
function reconcile(ev) {
  for (const sj of ev.jobs || []) {
    let j = live.jobs.get(sj.jobId);
    if (!j) {
      if (sj.status !== 'running') continue; // bu səhifənin bilmədiyi köhnə iş
      live.jobs.set(sj.jobId, (j = { agentId: sj.agentId, text: sj.text, chars: 0, tail: '', done: false }));
    }
    if (sj.execution) j.execution = sj.execution;
    if (j.done || sj.status === 'running') continue;
    j.done = true;
    if (sj.status === 'done') j.file = sj.file; else j.error = sj.error || 'Alınmadı';
    fire('job', { type: 'job', phase: sj.status === 'done' ? 'done' : 'error', jobId: sj.jobId, agentId: sj.agentId, text: sj.text, file: sj.file, error: j.error, job: j });
  }
  // serverin artıq unutduğu iş (məs. server yenidən başlayıb): sonsuz gözləməsin
  const known = new Set((ev.jobs || []).map(j => j.jobId));
  for (const [id, j] of live.jobs) if (!j.done && !known.has(id)) {
    j.done = true; j.error = 'Server yenidən başladı';
    fire('job', { type: 'job', phase: 'error', jobId: id, agentId: j.agentId, text: j.text, error: j.error, job: j });
  }

  const sc = ev.campaign, c = live.camp;
  if (sc && (!c || c.id !== sc.id || c.done)) {
    live.camp = campFrom(sc.id, sc.name, sc.steps, sc.plan);
    fire('campaign', { phase: 'rejoin', campaignId: sc.id, name: sc.name, from: sc.steps.length, camp: live.camp });
    return;
  }
  if (!c || c.done) return;
  const settle = (summary) => {
    for (const d of summary.steps) {
      const s = (c.steps[d.step] ||= { chars: 0, tail: '', done: false });
      if (!s.done) {
        Object.assign(s, { done: true, file: d.file, skipped: d.skipped });
        fire('campaign', { type: 'campaign', phase: 'step-done', campaignId: c.id, ...d, camp: c });
      }
    }
    c.step = Math.max(c.step, summary.steps.length);
  };
  if (sc) { settle(sc); return; } // hələ gedir: yalnız buraxılmış addımları əlavə et
  // kampaniya snapshot-da yoxdur: ya bitib, ya da dayanıb — dəqiq vəziyyəti soruşuruq
  live.campaigns().then(list => {
    if (c.done || live.camp !== c) return;
    const s = list.find(x => x.id === c.id);
    if (s) settle(s);
    c.done = true;
    if (['done', 'partial'].includes(s?.status)) {
      c.file = s.file; c.partial = s.status === 'partial';
      fire('campaign', { type: 'campaign', phase: s.status, campaignId: c.id, name: c.name, file: s.file, camp: c });
    }
    else if (['paused', 'review', 'cancelled'].includes(s?.status)) {
      fire('campaign', { type: 'campaign', phase: s.status, campaignId: c.id, summary: s, camp: c });
    } else {
      c.error = s?.error || 'Server yenidən başladı, kampaniya yarımçıq qaldı';
      fire('campaign', { type: 'campaign', phase: 'error', campaignId: c.id, error: c.error, camp: c });
    }
  }).catch(() => {});
}

live.init = async () => {
  paintBadge();
  try {
    const h = await fetch('/api/health', { cache: 'no-store' }).then(r => (r.ok ? r.json() : Promise.reject()));
    live.mode = h.mode; live.detail = h.detail; live.remote = !!h.remote;
    document.documentElement.classList.toggle('remote', live.remote); // telefondan: ayarlar və Drive yalnız ofisin kompüterində
  } catch { live.mode = 'offline'; paintBadge(); return; }
  paintBadge();
  const es = new EventSource('/api/events');
  es.onmessage = m => {
    const ev = JSON.parse(m.data);
    if (ev.type === 'hello') {
      live.mode = ev.mode; live.detail = ev.detail; paintBadge();
      reconcile(ev);
      fire('hello', ev);
      return;
    }
    if (LIVING_TYPES.has(ev.type)) { fire(ev.type, ev); return; }
    if (ev.type === 'kpi' || ev.type === 'office-life' || ev.type === 'market-career') { fire(ev.type, ev); return; }
    if (ev.type === 'pc' || ev.type === 'chat' || ev.type === 'staff' || ev.type === 'social' || ev.type === 'team' || ev.type === 'feedback' || ev.type === 'idea' || ev.type === 'setup' || ev.type === 'talk' || ev.type === 'drive' || ev.type === 'image' || ev.type === 'update' || ev.type === 'study' || ev.type === 'order' || ev.type === 'world') { fire(ev.type, ev); return; }
    if (ev.type === 'job') {
      let j = live.jobs.get(ev.jobId);
      if (!j) live.jobs.set(ev.jobId, (j = { agentId: ev.agentId, text: ev.text, chars: 0, tail: '', done: false }));
      if (ev.execution) j.execution = ev.execution;
      if (ev.phase === 'delta') { j.chars = ev.chars; j.tail = ev.tail; }
      if (ev.phase === 'done') { j.done = true; j.output = ev.output; j.file = ev.file; }
      if (ev.phase === 'error') { j.done = true; j.error = ev.error; }
      fire('job', { ...ev, job: j });
    }
    if (ev.type === 'campaign') {
      if (ev.viewOnly) { fire('campaign', ev); return; }
      if (ev.phase === 'start') live.camp = campFrom(ev.campaignId, ev.name, ev.done, ev.plan);
      const c = live.camp;
      if ((!c || c.id !== ev.campaignId) && ev.phase !== 'delta') { fire('campaign', ev); return; }
      if (!c || c.id !== ev.campaignId) return;
      if (ev.step != null) { c.step = ev.step; c.steps[ev.step] ||= { chars: 0, tail: '', done: false }; }
      const s = ev.step != null ? c.steps[ev.step] : null;
      if (ev.phase === 'delta') { s.chars = ev.chars; s.tail = ev.tail; }
      if (ev.phase === 'step-done') Object.assign(s, { done: true, output: ev.output, file: ev.file, skipped: !!ev.skipped });
      if (ev.phase === 'done' || ev.phase === 'partial') {
        c.done = true; c.file = ev.file; c.partial = ev.phase === 'partial';
      }
      if (ev.phase === 'error') { c.done = true; c.error = ev.error; }
      if (['paused', 'review', 'cancelled'].includes(ev.phase)) c.done = true;
      fire('campaign', { ...ev, camp: c });
    }
  };
  es.onerror = () => { if (es.readyState === 2) { live.mode = 'offline'; paintBadge(); } };
};

/* ---------------- nəticə pəncərəsi (yerli <dialog>; stil: css/ofis.css) ---------------- */
document.body.insertAdjacentHTML('beforeend', `<dialog class="dlg" id="outModal" aria-labelledby="outT"><div class="hd"><b id="outT"></b><small id="outF"></small><button id="outCopy" class="btn sm" type="button">Kopyala</button><button id="outX" class="iconbtn" data-close type="button" aria-label="Bağla">${icon('x')}</button></div><div class="bd" id="outB"></div><div class="drv" id="outDrv" hidden></div><div class="ft" id="outFb"></div></dialog>`);
const modal = document.getElementById('outModal');
const escH = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// sadə markdown: başlıqlar, qalın, xətt — qalanı olduğu kimi
const md = t => escH(t)
  .replace(/^### (.*)$/gm, '<h3>$1</h3>').replace(/^## (.*)$/gm, '<h2>$1</h2>').replace(/^# (.*)$/gm, '<h1>$1</h1>')
  .replace(/^---$/gm, '<hr>').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n?(<\/?h\d>|<hr>)\n?/g, '$1');
let rawText = '';
live.open = async (file, title = '', opener = document.activeElement) => {
  document.getElementById('outT').textContent = title || file;
  document.getElementById('outF').textContent = 'outputs/' + file;
  document.getElementById('outB').textContent = 'Yüklənir…';
  openDialog(modal, opener);
  const fb = document.getElementById('outFb'); fb.classList.remove('show'); fb.innerHTML = '';
  const drv = document.getElementById('outDrv'); drv.hidden = true; drv.innerHTML = ''; drvFile = file;
  try { rawText = await fetch('/api/output?f=' + encodeURIComponent(file)).then(r => (r.ok ? r.text() : Promise.reject())); document.getElementById('outB').innerHTML = md(rawText); }
  catch { document.getElementById('outB').textContent = 'Fayl açılmadı.'; return; }
  renderDrive(file);
  renderFeedback(file);
};
// Drive-a göndərmə: nəticə Google Drive-da yeni sənəd (Doc) və ya cədvəl (Sheet) kimi yaradılır, "<Şirkət> ofisi" qovluğunda.
// Mövcud fayllara toxunulmur. Yalnız server işləyəndə (canlı və ya demo) görünür.
let drvFile = null;
const GRID = '<svg class="ic" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/></svg>';
const driveLink = u => (typeof u === 'string' && /^https:\/\/[^\s"'<>]+$/.test(u) ? u : '');
function renderDrive(file) {
  const el = document.getElementById('outDrv');
  if (!live.on || live.remote || drvFile !== file) { el.hidden = true; return; }
  el.hidden = false;
  el.innerHTML = `<span class="drv-l" id="drvL">Drive-a göndər</span><div class="drv-b" role="group" aria-labelledby="drvL">
    <button class="btn sm" type="button" data-as="doc">${icon('file', 16)}Sənəd (Doc)</button><button class="btn sm" type="button" data-as="sheet">${GRID}Cədvəl (Sheet)</button></div>
    <p class="drv-s" id="drvS" role="status"></p>`;
  el.querySelectorAll('[data-as]').forEach(b => (b.onclick = () => sendDrive(file, b.dataset.as, b)));
}
async function sendDrive(file, as, btn) {
  const el = document.getElementById('outDrv'), out = document.getElementById('drvS');
  const btns = el.querySelectorAll('[data-as]');
  btns.forEach(b => (b.disabled = true)); out.className = 'drv-s'; out.textContent = 'Göndərilir…';
  let r, j = {};
  try { r = await fetch('/api/drive/export', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ file, as }) }); j = await r.json().catch(() => ({})); }
  catch { r = null; }
  if (drvFile !== file || !out.isConnected) return; // başqa nəticə açılıb
  btns.forEach(b => (b.disabled = false));
  const kind = as === 'sheet' ? 'Cədvəl' : 'Sənəd';
  if (r?.ok && j.demo) { out.textContent = j.text || 'Demo rejim: Drive-a heç nə göndərilmədi.'; hooks.toast(out.textContent); }
  else if (r?.ok && driveLink(j.link)) {
    out.innerHTML = `${kind} yaradıldı: <a href="${escH(driveLink(j.link))}" target="_blank" rel="noopener">Drive-da aç${icon('external', 14)}</a>`;
    hooks.toast(`${kind} Drive-a göndərildi`);
  } else if (r?.ok) { out.textContent = `${kind} Drive-a göndərildi.`; hooks.toast(out.textContent); }
  else {
    out.className = 'drv-s bad';
    out.textContent = !r ? 'Server cavab vermədi. Yenidən cəhd edin.'
      : r.status === 422 ? 'Bu nəticədə cədvəl yoxdur. Sənəd (Doc) kimi göndərin.'
      : j.error || `Alınmadı (xəta ${r.status}).`;
  }
  btn.focus();
}
// Bir faylın qiymət vəziyyəti: { rateable, rating: {verdict, note} | null, agentId }
live.rating = file => fetch('/api/rating?f=' + encodeURIComponent(file), { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null);
// Rəhbərin qiyməti: Qəbul et / Yenidən et (irad ilə). İşçi bundan öyrənir.
async function renderFeedback(file, focusDone = false) {
  const fb = document.getElementById('outFb');
  const st = await live.rating(file);
  if (!st || !st.rateable) return;
  fb.classList.add('show');
  if (st.rating) {
    fb.innerHTML = `<div class="done" role="status" tabindex="-1"><b>${st.rating.verdict === 'ok' ? 'Qəbul etmisiniz' : 'Geri qaytarmısınız'}</b>${st.rating.note ? `: ${escH(st.rating.note)}` : ''}</div>`;
    if (focusDone) fb.querySelector('.done')?.focus();
    return;
  }
  fb.innerHTML = `<textarea id="fbNote" aria-label="İrad" maxlength="300" placeholder="Qısa irad və ya tərif (istəyə görə). Məs: çox uzundur, rəqəm əlavə et"></textarea>
    <button class="btn" id="fbRedo" type="button">Yenidən et</button><button class="btn primary" id="fbOk" type="button">Qəbul et</button>`;
  const send = async verdict => {
    const note = document.getElementById('fbNote').value.trim();
    fb.querySelectorAll('button').forEach(b => (b.disabled = true));
    try { await live.feedback(file, verdict, note); renderFeedback(file, true); }
    catch (e) { fb.querySelectorAll('button').forEach(b => (b.disabled = false)); document.getElementById('fbNote').placeholder = e.message; }
  };
  document.getElementById('fbOk').onclick = () => send('ok');
  document.getElementById('fbRedo').onclick = () => send('redo');
}
initDialog(modal);
document.getElementById('outCopy').onclick = async () => { try { await navigator.clipboard.writeText(rawText); document.getElementById('outCopy').textContent = 'Kopyalandı'; setTimeout(() => (document.getElementById('outCopy').textContent = 'Kopyala'), 1500); } catch {} };
// hər yerdə [data-file] linkinə klik → nəticəni aç
document.addEventListener('click', e => { const l = e.target.closest('[data-file]'); if (l) { e.preventDefault(); live.open(l.dataset.file, l.dataset.title || '', l); } });

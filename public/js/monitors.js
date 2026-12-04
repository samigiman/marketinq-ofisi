// Açıq masa ekranlarında faktiki iş mərhələləri görünür. Tam jurnal yalnız kompüter panelində açılır.
import { SCREENS } from './office.js';
import { FONT, MONO } from './kit.js';
import { officeText as l } from './locale.js';
import { live } from '../live.js';
import { TEAM } from '../team.js';

export const JOURNAL = {};
const listeners = new Set(), pcRuns = new Map(), jobStarts = new Map(), studyStarts = new Map();
const completed = new Map(), drawn = new Map();
// Son işin ekranda görünən addımları: iş bitəndə «Hazırdır» ekranında da qalır.
const runStarts = new Map(), lastEvents = new Map();
let nextDraw = 0, cursor = 0;
export const onJournal = fn => listeners.add(fn);

const operation = {
  search: ['Veb araşdırması', 'Web research', '#89c8ee'],
  read: ['Sənəd oxunur', 'Reading a document', '#9ddce3'],
  write: ['Fayl yenilənir', 'Updating a file', '#96e8b2'],
  command: ['Alət işləyir', 'Running a tool', '#f9cf94'],
  output: ['Nəticə alındı', 'Result received', '#c0b5fb'],
  error: ['Alət xətası', 'Tool error', '#fca4ae'],
};

function classify({ kind, text = '' }) {
  if (kind === 'file') {
    if (text.startsWith('açdı')) return 'read';
    if (text.startsWith('rəhbər əlavə etdi:')) return null;
    return 'write';
  }
  if (kind === 'cmd') return text.startsWith('brauzer:') ? 'search' : 'command';
  if (kind === 'out') return 'output';
  return kind === 'err' ? 'error' : null;
}

export function push(id, line) {
  const arr = (JOURNAL[id] ||= []); arr.push(line); if (arr.length > 200) arr.shift();
  if (line.kind === 'note') {
    if (line.text.startsWith('iş başladı')) { pcRuns.set(id, line.at); markRun(id, line.at); }
    else if (line.text === 'iş bitdi') pcRuns.delete(id);
  }
  listeners.forEach(fn => fn(id, line));
}

function markRun(agentId, at) {
  if (!Number.isFinite(at)) return;
  runStarts.set(agentId, at);
  lastEvents.delete(agentId);
}
const eventsSince = (id, start) => (JOURNAL[id] || []).filter(line => line.at >= start).flatMap(line => {
  const type = classify(line);
  return type ? [type] : [];
});

function appFor(kind, type) {
  if (kind === 'research') return { label: l('Tədqiqat paneli', 'Research workspace'), icon: 'browser', ink: '#89c8ee' };
  if (kind === 'social' || type === 'social') return { label: l('Sosial media', 'Social media'), icon: 'social', ink: '#f7a9c0' };
  if (type === 'design') return { label: l('Dizayn studiyası', 'Design studio'), icon: 'design', ink: '#c0b5fb' };
  if (type === 'video' || type === 'daw') return { label: l('Layihə montajı', 'Media timeline'), icon: 'timeline', ink: '#f9cf94' };
  if (type === 'dash') return { label: l('Analitika masası', 'Analytics workspace'), icon: 'grid', ink: '#96e8b2' };
  return { label: l('Sənəd masası', 'Document workspace'), icon: 'document', ink: '#9ddce3' };
}

function statusFor(agent, now) {
  const { id } = agent, real = live.on ? agent.activeActivity : null;
  const busyAt = live.on ? pcRuns.get(id) : null;
  const job = real && live.jobs.get(real.id);
  const recent = live.on ? completed.get(id) : null;
  const active = !!real || Number.isFinite(busyAt);
  const study = studyStarts.get(id);
  const studyAt = study?.topic === real?.id ? study?.at : null;
  const start = jobStarts.get(real?.id) ?? real?.at ?? studyAt ?? busyAt;
  const ended = !active && recent && now - recent.at < 14000;
  const events = active && real?.kind !== 'social' && Number.isFinite(start) ? eventsSince(id, start)
    : ended ? recent.events || [] : [];
  return {
    kind: real?.kind ?? (active ? 'work' : ended ? recent.kind : ''),
    stage: active ? 'working' : ended ? recent.ok ? 'done' : 'error' : agent.status === 'sleeping' ? 'sleeping' : 'ready',
    events, chars: job && !job.done && Number.isFinite(job.chars) ? job.chars : 0,
  };
}

function paint(g, surface, agent, view) {
  const { w, h, type } = surface, { stage, events, chars } = view;
  const app = appFor(view.kind, type), activity = events.at(-1);
  const [az, en, color] = operation[activity] || ['', '', app.ink];
  const copy = {
    working: [l('İş gedir', 'In progress'), events.length ? l(az, en) : chars ? l('Mətn hazırlanır', 'Drafting') : l('Tapşırıq icra olunur', 'Running assignment'), color],
    done: [l('Hazırdır', 'Done'), l('Tapşırıq tamamlandı', 'Assignment complete'), '#96e8b2'],
    error: [l('Dayandı', 'Stopped'), l('Tapşırıq başa çatmadı', 'Assignment did not finish'), '#fca4ae'],
    sleeping: [l('Gecə', 'Night'), l('Yuxu rejimi', 'Sleep mode'), '#a5aacf'],
    ready: [l('Hazır', 'Ready'), l('İş masası açıqdır', 'Workspace open'), '#a5b4ca'],
  }[stage];
  const [badge, status, tint] = copy;
  const rect = (x, y, width, height, fill) => { g.fillStyle = fill; g.fillRect(x, y, width, height); };
  const line = (value, x, y, size, fill, maxWidth, font = FONT) => {
    g.fillStyle = fill; g.font = `600 ${size}px ${font}`; g.fillText(value, x, y, maxWidth);
  };
  g.save();
  g.scale(w / 384, h / 240);
  rect(0, 0, 384, 240, '#101829');
  rect(0, 0, 384, 32, '#24334d');
  rect(11, 12, 8, 8, tint);
  line(app.label, 27, 21, 13, '#f1f5ff', 220);
  line(badge, 298, 21, 12, tint, 74);

  rect(11, 42, 205, 158, '#182438');
  rect(11, 42, 3, 158, app.ink);
  drawWorkspace(rect, app, stage);
  line(status, 23, 164, 16, '#f1f5ff', 183);
  const mode = live.mode === 'mock' ? 'Demo' : live.on ? l('Canlı', 'Live') : l('Yerli görünüş', 'Local view');
  line(`${mode} · ${agent.def.name}`, 23, 186, 12, '#a5b4ca', 183);

  rect(225, 42, 148, 158, '#1c2a40');
  line(l('SON FƏALİYYƏT', 'RECENT ACTIVITY'), 235, 62, 10, '#b8c5d9', 128);
  if (events.length) {
    for (const [i, event] of events.slice(-3).entries()) {
      const [eventAz, eventEn, eventColor] = operation[event];
      rect(235, 76 + i * 23, 4, 12, eventColor);
      line(l(eventAz, eventEn), 245, 86 + i * 23, 11, '#eef3ff', 116);
    }
  } else {
    line(l('Jurnal qeydi yoxdur', 'No log events'), 235, 88, 11, '#a5b4ca', 127);
  }
  if (chars > 0) line(`${chars} ${l('simvol', 'characters')}`, 235, 181, 12, app.ink, 130, MONO);
  else if (events.length) line(`${events.length} ${l('jurnal qeydi', 'log events')}`, 235, 181, 12, app.ink, 130, MONO);
  rect(11, 210, 362, 1, '#354560');
  line(l('Kompüteri açmaq üçün monitora toxunun', 'Select the monitor to open the computer'), 11, 228, 11, '#b8c5d9', 362);
  g.restore();
  surface.tex.needsUpdate = true;
}

function drawWorkspace(rect, app, stage) {
  const glass = '#30435d', ink = stage === 'sleeping' ? '#64738b' : app.ink;
  rect(23, 54, 182, 86, '#0f1829');
  rect(23, 54, 182, 13, '#30435d');
  for (let i = 0; i < 3; i++) rect(29 + i * 7, 59, 3, 3, ink);
  switch (app.icon) {
    case 'browser':
      rect(35, 75, 159, 8, glass);
      for (let i = 0; i < 3; i++) {
        rect(36, 90 + i * 14, 8, 8, ink);
        rect(50, 91 + i * 14, 74 + i * 19, 5, glass);
      }
      break;
    case 'design':
      rect(33, 75, 25, 55, glass);
      rect(66, 75, 127, 55, '#354765');
      rect(77, 83, 55, 39, ink);
      rect(140, 83, 42, 16, glass);
      rect(140, 103, 32, 19, '#b2bacf');
      break;
    case 'social':
      for (let i = 0; i < 3; i++) {
        rect(34 + i * 54, 75, 49, 56, glass);
        rect(40 + i * 54, 81, 37, 29, i === 1 ? '#8ba0be' : ink);
        rect(40 + i * 54, 117, 28, 4, '#9eb0cb');
      }
      break;
    case 'timeline':
      rect(33, 75, 52, 56, glass);
      for (let i = 0; i < 3; i++) {
        rect(92, 75 + i * 19, 100, 15, glass);
        rect(96 + i * 9, 79 + i * 19, 75 - i * 9, 7, ink);
      }
      break;
    case 'grid':
      for (let i = 0; i < 3; i++) {
        rect(34 + i * 53, 75, 48, 26, glass);
        rect(40 + i * 53, 83, 19, 3, ink);
        rect(34 + i * 53, 106, 48, 24, glass);
      }
      break;
    default:
      rect(34, 74, 153, 59, glass);
      for (let i = 0; i < 4; i++) rect(44, 83 + i * 11, 78 + i * 12, 4, i === 0 ? ink : '#8397b6');
  }
}

// Sallanan kamera və tez gələn SSE hadisələri hər kadrda bütün teksturaları yeniləmir.
export function flush(agents, floor = 'office') {
  const now = performance.now();
  if (floor !== 'office' || now < nextDraw || !agents?.length) return;
  nextDraw = now + 120;
  let updated = 0;
  for (let i = 0; i < agents.length && updated < 4; i++) {
    const agent = agents[cursor]; cursor = (cursor + 1) % agents.length;
    const screen = SCREENS[agent.id];
    if (!screen || screen.active === false) continue;
    const view = statusFor(agent, now);
    if (view.stage === 'working' && view.events.length) lastEvents.set(agent.id, view.events);
    const key = [screen.revision, live.mode, view.kind, view.stage, view.events.length, ...view.events.slice(-3), view.chars].join('|');
    if (drawn.get(agent.id) === key) continue;
    drawn.set(agent.id, key);
    for (const surface of [screen, screen.secondary]) {
      if (surface) paint(surface.ctx, surface, agent, view);
    }
    updated++;
  }
}

live.sub('pc', ev => push(ev.agentId, { at: ev.at, kind: ev.kind, text: ev.text }));
function finish(agentId, phase, kind) {
  const start = runStarts.get(agentId);
  const logged = kind !== 'social' && Number.isFinite(start) ? eventsSince(agentId, start) : [];
  const shown = lastEvents.get(agentId) || [];
  completed.set(agentId, { at: performance.now(), ok: phase === 'done', kind, events: logged.length >= shown.length ? logged : shown });
}
live.sub('job', ({ phase, jobId, agentId, at }) => {
  if (phase === 'start') { jobStarts.set(jobId, at); markRun(agentId, at); }
  if (phase === 'done' || phase === 'error') {
    jobStarts.delete(jobId);
    finish(agentId, phase, 'work');
  }
});
live.sub('study', ({ phase, agentId, topic, at }) => {
  if (phase === 'start') { studyStarts.set(agentId, { topic, at }); markRun(agentId, at); }
  if (phase === 'done' || phase === 'error') {
    studyStarts.delete(agentId);
    finish(agentId, phase, 'research');
  }
});
live.sub('office-life', ({ phase, activity }) => {
  if (activity && phase === 'running') markRun(activity.agentId, activity.at);
  if (activity && (phase === 'done' || phase === 'error')) finish(activity.agentId, phase, activity.kind);
});

export async function loadAll() {
  if (!live.on) return;
  await Promise.all(TEAM.map(async t => {
    try {
      const response = await fetch('/api/pc?id=' + t.id);
      if (!response.ok) return;
      const state = await response.json();
      // Bağlanarkən gələn son hadisələri köhnə snapshot ilə əvəz etmə.
      const recent = JOURNAL[t.id] || [];
      if (recent.length === 0 && Array.isArray(state.log)) {
        JOURNAL[t.id] = state.log.slice(-200);
        if (Number.isFinite(state.busy?.since)) pcRuns.set(t.id, state.busy.since);
      }
    } catch { /* Qoşulma bərpa olunanda yeni jurnal hadisələri işləyir. */ }
  }));
}

// Ssenarilər: görüş, kampaniya, tapşırıq; divardakı lövhə və ekran.
import { FONT } from './kit.js';
import { kanbanTex, meetingSpots } from './office.js';
import { AGENTS, byId, gsleep, sideSpot, DONE, BACKLOG } from './agents.js';
import { rand, shuffle, esc, hooks, fileLink } from './util.js';
import { PIPE, DEPTS } from '../team.js';
import { live } from '../live.js';

async function meetingAgenda() {
  if (!live.on) return ['Planlaşdırma görüşü · simulyasiya', 'Müzakirə üçün serveri işə salın'];
  const [campaigns, center] = await Promise.all([live.campaigns(),
    fetch('/api/center', { cache: 'no-store' }).then(response => response.ok ? response.json() : null)]);
  const campaign = campaigns.find(item => item.status === 'running') || campaigns.find(item => item.brief && item.status !== 'cancelled');
  const { report } = await live.kpi(campaign ? { campaignId: campaign.id } : {});
  return [
    campaign ? `${campaign.name} · ${campaign.steps.length}/${campaign.total} mərhələ` : 'Hazırda müzakirə ediləcək kampaniya yoxdur',
    campaign?.brief?.objective ? `Məqsəd: ${campaign.brief.objective}` : '',
    report ? `KPI · ${report.source} · ${report.periodStart} – ${report.periodEnd}${report.metrics.conversions === null ? '' : ` · ${report.metrics.conversions} konversiya`}` : 'Bu iş üçün ölçülmüş KPI əlavə edilməyib',
    ...(center?.running || []).slice(0, 2).map(job => `İcrada: ${job.text}`),
    ...(center?.errors || []).slice(0, 1).map(item => `Diqqət tələb edir: ${item.error}`),
  ].filter(Boolean);
}

/* ---------------- divar: mantar lövhə ---------------- */
function note(g, x, y, w, text, dept, R) {
  g.save(); g.translate(x + w / 2, y + 20); g.rotate((R - 0.5) * 0.03);
  g.fillStyle = '#f6f1e4'; g.shadowColor = 'rgba(0,0,0,.18)'; g.shadowBlur = 4; g.shadowOffsetY = 2; g.fillRect(-w / 2, -20, w, 40); g.shadowColor = 'transparent';
  g.fillStyle = DEPTS[dept]?.color || '#8a8f8a'; g.fillRect(-w / 2, -20, 4, 40);
  g.fillStyle = '#2d2f2c'; g.font = `500 18px ${FONT}`;
  let t = text; while (g.measureText(t).width > w - 24 && t.length > 3) t = t.slice(0, -2);
  if (t !== text) t = t.trimEnd() + '…';
  g.fillText(t, -w / 2 + 14, 7); g.restore();
}
let lastKanban = '';
export function drawKanban(force) {
  const doing = AGENTS.filter(a => ['work', 'campaign', 'assigned'].includes(a.status) && a.task).slice(0, 7).map(a => ({ text: `${a.def.name}: ${a.task}`, dept: a.def.dept }));
  const key = doing.map(d => d.text).join('|') + DONE.map(d => d.text).join('|');
  if (!force && key === lastKanban) return; lastKanban = key;
  const g = kanbanTex.userData.ctx, w = 1024, h = 446;
  g.fillStyle = '#b8936a'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(80,50,20,${Math.random() * 0.12})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
  const cols = [['Plan', BACKLOG], ['İcrada', doing], ['Hazır', DONE.slice(0, 7).map(d => ({ text: `${d.who}: ${d.text}`, dept: d.dept }))]];
  cols.forEach(([title, items], i) => {
    const x = 20 + i * 334;
    g.fillStyle = '#2d2f2c'; g.font = `600 22px ${FONT}`; g.fillText(`${title}  ${items.length}`, x + 10, 38);
    items.slice(0, 7).forEach((it, j) => note(g, x + 6, 54 + j * 54, 306, it.text, it.dept, ((j * 7 + i * 3) % 10) / 10));
  });
  kanbanTex.needsUpdate = true;
}

/* ---------------- görüş ---------------- */
export let meeting = null;
export async function callMeeting() {
  if (meeting) { hooks.toast('Görüş artıq gedir'); return; }
  const cmo = byId('cmo');
  const parts = shuffle(AGENTS.filter(a => a.mode === 'free' && a.hired && a !== cmo)).slice(0, 6);
  const m = meeting = { arrived: 0, done: false };
  const agenda = meetingAgenda().catch(() => ['Cari işlər alınmadı. Komanda Mərkəzində əlaqəni yoxlayın.']);
  const spots = meetingSpots(), PRESENT = spots.present;
  const seats = spots.seats.map(s => ({ ...s, busy: null }));
  hooks.log(null, '<b>Planlaşdırma görüşü</b> başlayır, komanda görüş otağına keçir');
  const cmoIn = cmo.mode !== 'campaign';
  if (cmoIn) cmo.run(async () => {
    await cmo.walkTo(PRESENT.x, PRESENT.z, PRESENT.rot);
    cmo.status = 'meeting'; cmo.anim = 'present'; cmo.say('Deməli belə, başlayaq'); m.arrived++;
    while (!m.done) await cmo.sleep(0.5);
  }, 'meeting');
  parts.forEach((a, i) => {
    const seat = seats[i]; seat.busy = a;
    a.run(async () => {
      a.meetSeat = seat;
      await a.walkTo(seat.x, seat.z, seat.rot, seat.drop);
      a.status = 'meeting'; a.anim = 'idle'; a.say('Qeyd götürür'); m.arrived++;
      while (!m.done) await a.sleep(0.5);
      a.meetSeat = null; seat.busy = null;
    }, 'meeting');
  });
  const expected = parts.length + (cmoIn ? 1 : 0);
  let t = 0; while (m.arrived < expected && t < 28) { await gsleep(0.5); t += 0.5; }
  for (const line of await agenda) {
    if (cmo.mode === 'meeting') cmo.say(line);
    hooks.log(null, esc(line));
    await gsleep(3.2);
  }
  m.done = true;
  hooks.log(null, 'Görüş bitdi, hamı masasına qayıdır');
  await gsleep(1); meeting = null;
}

/* ---------------- kampaniya ---------------- */
export const camp = { cur: null, last: null };
const render = () => hooks.renderCampaign();

export function rememberCampaign(summary) {
  const done = ['done', 'partial'].includes(summary.status);
  camp.last = { ...summary, done, partial: summary.status === 'partial' };
  render();
}

export function finishCampaign({ phase, camp: result, summary }) {
  result = summary || result;
  if (!result) return;
  if (camp.cur?.id === result.id) camp.cur = null;
  rememberCampaign({ ...result, status: phase });
  const name = esc(result.name);
  if (phase === 'error') {
    hooks.log(null, `<b>«${name}»</b> dayandı: ${esc(result.error)}. ${resumeLink(result.id, result.name)}`);
    hooks.toast('Kampaniya dayandı');
  } else if (['paused', 'review', 'cancelled'].includes(phase)) {
    const label = { paused: 'fasilədədir', review: 'mərhələ təsdiqi gözləyir', cancelled: 'ləğv edildi' }[phase];
    hooks.log(null, `<b>«${name}»</b> · ${label}`);
    hooks.toast(`«${name}» · ${label}`);
  } else {
    const label = phase === 'partial' ? 'yarımçıqdır' : 'hazırdır';
    hooks.log(null, `<b>«${name}»</b> ${label}. ${fileLink(result.file, `Kampaniya: ${result.name}`, 'yekun sənəd')}`);
    hooks.toast(`«${result.name}» ${label}`);
  }
}

async function handoff(a, i, plan = PIPE) {
  const st = plan[i], k = plan.findIndex((item, index) => index > i && byId(item.id)?.hired);
  const nx = k >= 0 ? byId(plan[k].id) : byId('cmo');
  if (nx === a || !nx?.hired) return;
  if (k >= 0) nx.run(async () => {
    if (!nx.atHome()) await nx.goHome();
    nx.status = 'campaign'; nx.anim = 'idle'; nx.say('Təhvil gözləyir');
    await nx.sleep(9999);
  }, 'campaign');
  const sp = sideSpot(nx);
  await a.walkTo(sp.x, sp.z, sp.rot);
  a.anim = 'talk'; a.say(`${st.out} hazırdır`);
  nx.flash(k >= 0 ? 'Aldım, başlayıram' : 'Yaxşı iş, komanda', 3);
  await a.sleep(2.6);
}

export async function resumeCampaign(cid, name) {
  let from;
  try { ({ from } = await live.resume(cid)); } catch (e) { hooks.toast(e.message); return; }
  hooks.log(null, `<b>«${esc(name)}»</b> ${from + 1}-ci addımdan davam edir`);
}
export const resumeLink = (id, name) => `<a href="#" class="flink" data-resume="${esc(id)}" data-name="${esc(name)}">davam et</a>`;
document.addEventListener('click', e => { const l = e.target.closest('[data-resume]'); if (l) { e.preventDefault(); resumeCampaign(l.dataset.resume, l.dataset.name); } });

// Serverdəki kampaniyanı izləyir: from-dan əvvəlki addımlar artıq hazırdır.
export async function followCampaign(cid, name, from, plan = PIPE) {
  if (camp.cur) return;
  const current = { id: cid, name, step: from, plan, status: 'running' };
  camp.cur = current; render();
  const C = () => (live.camp && live.camp.id === cid ? live.camp : null);
  const stepOf = i => C()?.steps[i];
  for (let i = from; i < plan.length; i++) {
    if (camp.cur !== current) break;
    current.step = i; render();
    const st = plan[i], a = byId(st.id);
    if (!a?.hired || stepOf(i)?.skipped) {
      while (camp.cur === current && !stepOf(i)?.done) await gsleep(0.4);
      continue;
    }
    await a.run(async () => {
      a.task = `${st.task} («${name}»)`; a.say(st.task);
      if (!a.atHome()) { await a.goHome(); a.say(st.task); }
      a.status = 'campaign'; a.anim = 'type';
      try {
        while (camp.cur === current && !stepOf(i)?.done) {
          const s = stepOf(i); a.liveProg = s ? Math.min(0.95, 0.04 + s.chars / 1800) : 0.04;
          if (s?.tail) a.say('…' + s.tail.replace(/\s+/g, ' ').slice(-70));
          await a.sleep(0.4);
        }
      } finally { a.liveProg = null; }
      if (camp.cur !== current || stepOf(i)?.skipped) return;
      a.completed(`${st.task}: «${name}»`, false, stepOf(i).file);
      await handoff(a, i, plan);
    }, 'campaign');
    while (camp.cur === current && !stepOf(i)?.done) await gsleep(0.4);
  }
}

// Server yoxdursa: yalnız animasiya.
export async function startCampaign(name) {
  if (camp.cur) { hooks.toast('Bir kampaniya artıq gedir'); return; }
  camp.cur = { id: null, name, step: 0, sim: true, steps: [] }; render();
  hooks.log(null, `<b>«${esc(name)}»</b> kampaniyası başladı (simulyasiya)`);
  for (let i = 0; i < PIPE.length; i++) {
    camp.cur.step = i; render();
    const st = PIPE[i], a = byId(st.id);
    if (!a.hired) { camp.cur.steps[i] = { skipped: true }; continue; }
    await a.run(async () => {
      a.task = `${st.task} («${name}»)`; a.say(st.task);
      if (!a.atHome()) { await a.goHome(); a.say(st.task); }
      a.status = 'campaign'; a.anim = 'type';
      await a.sleep(rand(5, 7), true);
      a.completed(`${st.task}: «${name}»`, true);
      await handoff(a, i);
    }, 'campaign');
    camp.cur.steps[i] = { done: true };
  }
  const result = camp.cur;
  camp.cur = null;
  rememberCampaign({ ...result, step: PIPE.length, status: result.steps.some(step => step.skipped) ? 'partial' : 'done' });
  hooks.log(null, `<b>«${esc(name)}»</b> simulyasiyası ${camp.last.partial ? 'yarımçıq bitdi' : 'bitdi'}`);
}

/* ---------------- tapşırıq ---------------- */
async function assignTaskLive(a, text, opts = {}) {
  let jobId;
  try { jobId = await live.task(a.id, text, opts.docs === true, opts.capability, opts.inputFile); }
  catch (e) { hooks.toast(e.message); return false; }
  hooks.log(a, `tapşırıq aldı: “${esc(text)}”${live.mode === 'mock' ? ' (demo)' : ''}`);
  hooks.toast(`${a.def.name} tapşırığı aldı`);
  workOn(a, jobId, text);
  return true;
}
// Server özü başlatdığı işlər (komanda hissələri, Rəhbərin geri qaytardığı işin yeni variantı): personaj masasına keçib işləyir.
live.sub('job', ({ phase, jobId, agentId, text, team, revision, merge }) => {
  if (phase !== 'start' || !(team || revision)) return;
  const a = byId(agentId); if (!a) return;
  hooks.log(a, revision ? `“${esc(text)}” işini yenidən edir` : merge ? `komandanın hissələrini birləşdirir: “${esc(text)}”` : `komanda işində öz hissəsini götürdü: “${esc(text)}”`);
  workOn(a, jobId, text);
});
export function workOn(a, jobId, text) {
  a.run(async () => {
    const job = () => live.jobs.get(jobId);
    a.task = text; a.say(text);
    if (!a.atHome()) { await a.goHome(); a.say(text); }
    a.status = 'assigned'; a.anim = 'type';
    try {
      while (!job()?.done) {
        const j = job(); a.liveProg = j ? Math.min(0.95, 0.04 + j.chars / 1800) : 0.04;
        if (j?.tail) a.say('…' + j.tail.replace(/\s+/g, ' ').slice(-70));
        await a.sleep(0.4);
      }
    } finally { a.liveProg = null; }
    a.anim = 'idle';
    a.say(job().error ? `Alınmadı: ${text}` : `Hazırdır: ${text}`);
    await a.sleep(3);
  }, 'task');
}
live.sub('job', ({ phase, agentId, text, file, error }) => {
  const a = byId(agentId); if (!a) return;
  if (phase === 'done') { a.completed(text, true, file); a.flash('Hazırdır', 2.5); }
  if (phase === 'error') { hooks.log(a, `“${esc(text)}” alınmadı: ${esc(error)}`); a.flash('Alınmadı', 3); }
});

export function assignTask(a, text, opts = {}) {
  if (live.on) return assignTaskLive(a, text, opts);
  hooks.log(a, `tapşırıq aldı: “${esc(text)}” (simulyasiya)`);
  a.run(async () => {
    a.task = text; a.say(text);
    if (!a.atHome()) { await a.goHome(); a.say(text); }
    a.status = 'assigned'; a.anim = 'type';
    await a.sleep(rand(10, 14), true);
    a.anim = 'idle'; a.say(`Hazırdır: ${text}`); a.completed(text, true);
    await a.sleep(3);
  }, 'task');
}

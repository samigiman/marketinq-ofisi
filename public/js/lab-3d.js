// «AI Lab» hadisələrini 3D ofisdə göstərir: müzakirə edənlər görüş masasına keçir, danışanın başı üstündə
// replika balonu olur; araşdıran və öyrənən işçi öz kompüterində «Araşdırır» / «Öyrənir» vəziyyətində oturur.
// Səhnədən asılılıqlar (agentlər, görüş yerləri) deps ilə verilir ki, məntiq brauzersiz test oluna bilsin.

const clip = (text, n) => {
  const t = String(text ?? '').replace(/\s+/g, ' ').replace(/[#*_`>]/g, '').trim();
  return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t;
};

// Müzakirə hadisəsi itərsə (SSE qırılması) işçilər görüşdə ilişib qalmasın.
const MAX_MEETING_SEC = 15 * 60;
const LEARN_SHOW_MS = 6000;

/**
 * @param {object} deps
 * @param {(id: string) => object|undefined} deps.getAgent  səhnədəki Agent (agents.js byId)
 * @param {() => {seats: object[], present: object}} deps.meetingSpots  görüş yerləri (office.js)
 * @param {() => boolean} [deps.meetingBusy]  Rəhbərin adi görüşü gedirsə true
 * @param {(fn: Function, ms: number) => any} [deps.setTimeout]
 * @param {(fn: Function) => void} [deps.log]  jurnal sətri (HTML olmayan mətn)
 */
export function createLabDirector(deps) {
  const getAgent = id => (id ? deps.getAgent(id) : undefined);
  const later = deps.setTimeout || ((fn, ms) => setTimeout(fn, ms));
  const log = deps.log || (() => {});
  const meetings = new Map(); // discussionId → { done, speaker, members: Set }
  const learnTimers = new Map(); // agentId → timer id (son öyrənmə hadisəsi)

  const hiredFree = a => a && a.hired && a.mode === 'free';

  function startMeeting(ev) {
    const d = ev.discussion || {};
    const id = ev.discussionId || d.id;
    if (!id || meetings.has(id)) return;
    const m = { done: false, speaker: null, members: new Set(), topic: clip(d.topic, 60) };
    meetings.set(id, m);
    log(`Komanda müzakirəsi başlayır: ${m.topic || 'mövzu'}`);
    if (deps.meetingBusy?.()) return; // görüş otağı doludur: yalnız balonlar göstərilir
    const spots = deps.meetingSpots();
    const seats = (spots?.seats || []).filter(s => !s.busy);
    const ids = Array.isArray(d.participants) ? d.participants : [];
    const moderatorId = d.moderatorId || ids[0];
    let seatIdx = 0;
    for (const agentId of ids) {
      const a = getAgent(agentId);
      if (!hiredFree(a)) continue; // işdə olmayan və ya başqa işlə məşğul olan yerində qalır
      const isModerator = agentId === moderatorId && spots?.present;
      const seat = isModerator ? null : seats[seatIdx++];
      if (!isModerator && !seat) continue;
      m.members.add(agentId);
      if (seat) seat.busy = a;
      a.run(async () => {
        if (seat) a.meetSeat = seat;
        const spot = isModerator ? spots.present : seat;
        await a.walkTo(spot.x, spot.z, spot.rot, isModerator ? null : spot.drop);
        a.status = 'meeting';
        a.anim = isModerator ? 'present' : 'idle';
        a.say(isModerator ? `Müzakirə: ${m.topic}` : 'Dinləyir');
        let waited = 0;
        while (!m.done && waited < MAX_MEETING_SEC) { await a.sleep(0.5); waited += 0.5; }
        a.say('');
        if (seat) { a.meetSeat = null; if (seat.busy === a) seat.busy = null; }
      }, 'meeting');
    }
  }

  function speak(m, agentId, text, anim = 'talk') {
    const a = getAgent(agentId);
    if (!a) return;
    if (m.members.has(agentId) && a.mode === 'meeting') {
      if (m.speaker && m.speaker !== a && m.speaker.mode === 'meeting') m.speaker.anim = 'idle';
      m.speaker = a;
      a.anim = anim;
      a.say(text);
    } else if (a.hired) {
      a.flash(text, 4); // görüşə gələ bilməyən iştirakçı yerindən danışır
    }
  }

  function onDiscussion(ev) {
    const id = ev.discussionId || ev.discussion?.id;
    if (ev.phase === 'start') { startMeeting(ev); return; }
    const m = meetings.get(id);
    if (!m) return;
    if (ev.phase === 'turn-start') speak(m, ev.agentId, ev.synthesizing ? 'Yekun təklifi yazır…' : 'Fikrini deyir…', ev.synthesizing ? 'present' : 'talk');
    else if (ev.phase === 'delta' && ev.tail) speak(m, ev.agentId, '…' + clip(ev.tail, 70));
    else if (ev.phase === 'turn-done') speak(m, ev.agentId, clip(ev.message?.text, 110) || 'Fikrimi dedim', 'idle');
    else if (['done', 'cancelled', 'error'].includes(ev.phase)) {
      m.done = true;
      meetings.delete(id);
      const mod = getAgent(ev.discussion?.moderatorId || ev.discussion?.participants?.[0]);
      if (ev.phase === 'done' && mod?.hired) mod.flash('Komanda təklifi hazırdır', 4);
      log(ev.phase === 'done' ? 'Müzakirə bitdi, təklif hazırdır' : 'Müzakirə dayandı');
    }
  }

  function onResearch(ev) {
    const a = getAgent(ev.agentId);
    if (!a?.hired) return;
    const key = `r:${ev.topic || ''}`;
    if (ev.phase === 'start' || ev.phase === 'delta') {
      a.setActivity('lab', { id: key, kind: 'research', title: `Araşdırır: ${clip(ev.topic, 40)}` });
    } else if (['done', 'error', 'cancelled'].includes(ev.phase)) {
      a.setActivity('lab', null, key);
      if (ev.phase === 'done') a.flash('Araşdırma hazırdır', 3);
    }
  }

  function onLearning(ev) {
    const a = getAgent(ev.agentId);
    if (!a?.hired) return;
    const key = `l:${Date.now()}`;
    const title = ev.phase === 'revision' ? 'Düzəlişdən öyrənir' : ev.phase === 'approval' ? 'Təsdiqdən öyrənir' : 'Öyrənir';
    a.setActivity('learn', { id: key, kind: 'learn', title });
    learnTimers.set(a.id, key);
    later(() => { if (learnTimers.get(a.id) === key) { learnTimers.delete(a.id); a.setActivity('learn', null, key); } }, LEARN_SHOW_MS);
  }

  function onConsult(ev) {
    const from = getAgent(ev.fromAgentId), to = getAgent(ev.toAgentId);
    if (from?.hired && ev.question) from.flash(`Sual: ${clip(ev.question, 70)}`, 4);
    if (to?.hired && ev.answer) to.flash(clip(ev.answer, 90), 5);
  }

  function handle(ev) {
    if (!ev || typeof ev !== 'object') return;
    try {
      if (ev.type === 'discussion') onDiscussion(ev);
      else if (ev.type === 'research') onResearch(ev);
      else if (ev.type === 'learning') onLearning(ev);
      else if (ev.type === 'consult') onConsult(ev);
    } catch (e) { console.error('AI Lab 3D:', e); }
  }

  return { handle, meetings };
}

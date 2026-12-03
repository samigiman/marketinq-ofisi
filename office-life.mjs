import { readFile, rename, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

const TIME_ZONE = 'Asia/Baku';
const BAKU = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short',
});
const SETTINGS = { enabled: false, overnight: false, research: true, work: true, social: true };
const KINDS = ['research', 'work', 'social'];
const MAX_HISTORY = 200;
const MINUTE = 60_000;
const LIFE_ERROR = (message, code = 409) => Object.assign(new Error(message), { code });

export function bakuClock(now, overnight = false) {
  const parts = Object.fromEntries(BAKU.formatToParts(now).map(({ type, value }) => [type, value]));
  const minutes = +parts.hour * 60 + +parts.minute;
  const businessHours = parts.weekday !== 'Sat' && parts.weekday !== 'Sun' && minutes >= 9 * 60 && minutes < 19 * 60;
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`, minutes,
    shift: businessHours ? 'day' : overnight ? 'overnight' : 'after-hours',
  };
}

function cleanSettings(input, fallback) {
  const config = { ...fallback };
  for (const key of Object.keys(SETTINGS)) if (typeof input?.[key] === 'boolean') config[key] = input[key];
  return config;
}

// Bir növbədə ən çox bir özbaşına iş. İş jurnala düşəndən sonra agent çağırılır,
// buna görə server yenidən başlayarsa natamam iş ikinci dəfə avtomatik icra edilmir.
export function createOfficeLife({
  file, mode, candidates, available, plan, perform, emit, now = Date.now,
  intervalMinutes = 12, dayLimit = 18, overnightLimit = 6, autoDemo = false,
}) {
  const initial = { ...SETTINGS, ...(autoDemo ? { enabled: true, overnight: true } : {}) };
  let config = { ...initial }, recent = [], current = null, timer = null, stopped = false;
  let writing = Promise.resolve();
  const interval = intervalMinutes * MINUTE;

  function save() {
    const contents = JSON.stringify({ config, recent }, null, 2) + '\n';
    const next = writing.catch(() => {}).then(async () => {
      await writeFile(file + '.tmp', contents, { mode: 0o600 });
      await rename(file + '.tmp', file);
    });
    writing = next;
    return next;
  }

  async function init() {
    let saved;
    try { saved = JSON.parse(await readFile(file, 'utf8')); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    config = cleanSettings(saved?.config, initial);
    recent = (Array.isArray(saved?.recent) ? saved.recent : []).filter(row =>
      row && typeof row.agentId === 'string' && KINDS.includes(row.kind) && Number.isFinite(row.at)).slice(0, MAX_HISTORY)
      .map(row => ({ ...row, day: bakuClock(row.at).date }));
    const unfinished = recent.filter(row => row.status === 'running');
    for (const row of unfinished) Object.assign(row, { status: 'error', detail: 'Server dayananda fəaliyyət yarımçıq qaldı.', finishedAt: now() });
    if (unfinished.length) await save();
  }

  function permits(kind) {
    return !stopped && config.enabled && !!config[kind] && available(kind) && bakuClock(now(), config.overnight).shift !== 'after-hours';
  }

  function view() {
    const time = now(), clock = bakuClock(time, config.overnight);
    const activities = new Map();
    for (const row of recent) if (!activities.has(row.agentId)) activities.set(row.agentId, { ...row });
    const daily = recent.filter(row => row.day === clock.date);
    return {
      timeZone: TIME_ZONE, now: time, calendarDate: clock.date, shift: clock.shift, running: !!current, mode: mode(),
      config: { ...config }, available: Object.fromEntries(KINDS.map(kind => [kind, available(kind)])),
      schedule: { start: '09:00', end: '19:00', intervalMinutes, nextAt: recent.length ? recent[0].at + interval : time },
      limits: { day: dayLimit, overnight: overnightLimit, used: daily.length, overnightUsed: daily.filter(row => row.shift === 'overnight').length },
      activities: Object.fromEntries(activities), recent: recent.slice(0, 24).map(row => ({ ...row })),
    };
  }

  async function configure(input) {
    for (const key of Object.keys(SETTINGS)) if (Object.hasOwn(input, key) && typeof input[key] !== 'boolean') {
      throw LIFE_ERROR('Növbə ayarı açıq və ya bağlı olmalıdır.', 400);
    }
    const previous = config;
    config = cleanSettings(input, config);
    const pending = config;
    try { await save(); }
    catch (error) { if (config === pending) config = previous; throw error; }
    emit({ phase: 'config' });
    return view();
  }

  function selectAgent({ agentId, kind, manual } = {}) {
    const kinds = KINDS.filter(name => (!kind || name === kind) && config[name] && available(name));
    const people = candidates().filter(person => !agentId || person.id === agentId);
    const lastAgent = new Map(), lastKind = new Map();
    for (const row of recent) {
      if (!lastAgent.has(row.agentId)) lastAgent.set(row.agentId, row.at);
      if (!lastKind.has(row.kind)) lastKind.set(row.kind, row.at);
    }
    // Ən çox gözləyən işçi və arada az görülmüş fəaliyyət seçilir.
    people.sort((a, b) => (lastAgent.get(a.id) ?? 0) - (lastAgent.get(b.id) ?? 0));
    for (const agent of people) {
      const preferences = agent.dept === 'content' ? ['social', 'work', 'research']
        : agent.dept === 'perf' ? ['research', 'work', 'social'] : ['work', 'research', 'social'];
      const ordered = [...kinds].sort((a, b) => (lastKind.get(a) ?? 0) - (lastKind.get(b) ?? 0) || preferences.indexOf(a) - preferences.indexOf(b));
      for (const type of ordered) {
        const action = plan(agent, type, recent, { manual });
        if (action) return { agent, kind: type, action };
      }
    }
    return null;
  }

  function completed(row, result, status) {
    if (current !== row) return;
    current = null;
    Object.assign(row, result, { status, finishedAt: now() });
    return save().then(() => emit({ phase: status, activity: row }));
  }

  async function run({ manual = false, kind, agentId } = {}) {
    const time = now(), runtimeMode = mode(), clock = bakuClock(time, config.overnight);
    const explicitDemo = manual && runtimeMode === 'mock';
    if (stopped || (!config.enabled && !explicitDemo)) throw LIFE_ERROR('Avtonom növbə bağlıdır. Əvvəl növbəni aktiv edin.');
    if (clock.shift === 'after-hours' && !explicitDemo) throw LIFE_ERROR('İş saatları bitib. Davam üçün gecə növbəsini aktiv edin.');
    if (current) throw LIFE_ERROR('Ofisdə artıq cari fəaliyyət var.');
    if (kind && !KINDS.includes(kind)) throw LIFE_ERROR('Fəaliyyət növü tanınmadı.', 400);
    if (agentId !== undefined && typeof agentId !== 'string') throw LIFE_ERROR('İşçi seçimi yanlışdır.', 400);
    const daily = recent.filter(row => row.day === clock.date);
    if (daily.length >= dayLimit || (clock.shift === 'overnight' && daily.filter(row => row.shift === 'overnight').length >= overnightLimit)) {
      throw LIFE_ERROR('Bu gün üçün ofis fəaliyyətinin limiti dolub.', 429);
    }
    const cooldown = manual ? 3000 : interval;
    if (recent.length && time - recent[0].at < cooldown) throw LIFE_ERROR('Növbəti fəaliyyət üçün bir az gözləyin.', 429);
    const selected = selectAgent({ agentId, kind, manual });
    if (!selected) throw LIFE_ERROR('Bu fəaliyyətə uyğun boş işçi yoxdur və ya fəaliyyət söndürülüb.');
    const row = {
      id: randomUUID(), at: time, agentId: selected.agent.id, kind: selected.kind, title: selected.action.title,
      status: 'running', detail: '', mode: runtimeMode, shift: clock.shift, day: clock.date,
    };
    current = row;
    recent.unshift(row);
    if (recent.length > MAX_HISTORY) recent.pop();
    try { await save(); }
    catch (error) { if (current === row) current = null; recent = recent.filter(item => item !== row); throw error; }
    if (stopped || !config[selected.kind] || (!explicitDemo && !permits(selected.kind))) {
      await completed(row, { detail: 'Növbənin ayarı dəyişdirildi.' }, 'error');
      return { ...view(), activity: { ...row } };
    }
    emit({ phase: 'running', activity: row });
    Promise.resolve().then(() => perform(selected, runtimeMode)).then(
      result => completed(row, result, 'done'),
      error => completed(row, { detail: String(error.message || error).slice(0, 260) }, 'error'),
    ).catch(error => console.error('Ofis fəaliyyəti yazılmadı:', error.message));
    return { ...view(), activity: { ...row } };
  }

  function tick() {
    if (!config.enabled || current || stopped || bakuClock(now(), config.overnight).shift === 'after-hours') return;
    run().catch(error => {
      if (error.code !== 409 && error.code !== 429) console.error('Avtonom ofis fəaliyyəti:', error.message);
    });
  }

  function start() {
    timer ||= setInterval(tick, Math.min(interval, MINUTE));
    timer.unref();
    tick();
  }

  function stop() {
    stopped = true;
    clearInterval(timer);
    if (current) return completed(current, { detail: 'Server bağlananda fəaliyyət dayandırıldı.' }, 'error');
    return writing;
  }

  return { init, configure, permits, view, run, start, stop };
}

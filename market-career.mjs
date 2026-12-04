import { randomUUID } from 'node:crypto';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { skillLevel } from './growth.mjs';
import { offRole } from './public/naming.js';

const DAY = 86_400_000;
const QUIET_PERIOD = 3 * DAY;
const AREAS = new Set(['lead', 'creative', 'content', 'perf', 'sound']);
const SKILL_FAMILIES = {
  strategy: /strateg|planlama|brif|positioning|bazar araşdırması/iu,
  brand: /brend|vizual dil|art direction/iu,
  design: /dizayn|figma|canva|photoshop|illustrator|tipoqrafiya|prototip/iu,
  video: /animasiya|motion|montaj|premiere|davinci|after effects|video|çəkiliş/iu,
  copy: /kopirayt|caption|ssenar|sloqan|storytell|ux.yazı/iu,
  social: /smm|instagram|tiktok|kontent|moderasiya|icma|influens/iu,
  measurement: /analiti|ölçmə|ölçüm|kpi|ga4|looker|sql|hesabat/iu,
  acquisition: /seo|ahrefs|search console|açar söz|keyword/iu,
  crm: /crm|email|seqment|loyallıq/iu,
  audio: /səs|musiqi|audio|mix|master|jingle/iu,
};

function marketError(message, code = 409) {
  return Object.assign(new Error(message), { code });
}

function text(value, max) {
  return typeof value === 'string' ? value.normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim().slice(0, max) : '';
}

function amount(value, maximum, minimum = 0) {
  return Number.isSafeInteger(value) && value >= minimum && value <= maximum;
}

export function careerSignal({ at, reviews, outputs, acknowledgedAt = 0, strain, strainLimit }) {
  const within = value => value > Math.max(at - 21 * DAY, acknowledgedAt) && value <= at;
  const recentReviews = reviews.filter(row => within(row.at)).sort((a, b) => b.at - a.at);
  const lastAcceptance = recentReviews.find(row => row.verdict === 'ok')?.at || 0;
  if (recentReviews.filter(row => row.verdict === 'redo' && row.at > lastAcceptance).length >= 2) return 'returns';
  const waiting = outputs.filter(row => within(row.at) && row.at <= at - 2 * DAY && !row.reviewed && row.at > lastAcceptance);
  if (waiting.length >= 3) return 'unreviewed';
  return strain > 0 && strain >= strainLimit ? 'strain' : null;
}

export function skillPassport({ area, baseSkills = [], skills = [], verifiedSkillPoints = 0, acceptedRecent = 0 }) {
  const matches = (pattern, label) => typeof label === 'string' && pattern.test(label);
  const capabilities = Object.entries(SKILL_FAMILIES).flatMap(([id, pattern]) => {
    const verified = skills.filter(skill => Number.isFinite(skill.verifiedXp) && skill.verifiedXp > 0 && matches(pattern, skill.name));
    const level = Math.max(baseSkills.some(name => matches(pattern, name)) ? 1 : 0,
      ...verified.map(skill => skillLevel(skill.verifiedXp)));
    return level ? [{ id, level, verified: verified.length > 0 }] : [];
  });
  return {
    version: 1,
    department: AREAS.has(area) ? area : 'lead',
    capabilities,
    verifiedSkillPoints: amount(verifiedSkillPoints, 20) ? verifiedSkillPoints : 0,
    approvedWorkLast30Days: Number.isSafeInteger(acceptedRecent) ? Math.max(0, Math.min(100, acceptedRecent)) : 0,
    simulated: true,
  };
}

export function createCareerMarket({ file, getAgent, now = Date.now }) {
  let state = { seekers: {}, vacancies: [], deals: [] };
  let writing = Promise.resolve();

  async function init() {
    try {
      const saved = JSON.parse(await readFile(file, 'utf8'));
      if (saved.version !== 1 || !Array.isArray(saved.vacancies) || !Array.isArray(saved.deals)
        || !saved.seekers || typeof saved.seekers !== 'object' || Array.isArray(saved.seekers)) {
        throw new Error('Bazar jurnalının formatı uyğun gəlmir');
      }
      state = { seekers: saved.seekers, vacancies: saved.vacancies, deals: saved.deals };
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }

  function change(edit) {
    const next = writing.then(async () => {
      const draft = structuredClone(state);
      const result = edit(draft);
      if (result === false) return false;
      const tmp = `${file}.${process.pid}.tmp`;
      await writeFile(tmp, JSON.stringify({ version: 1, ...draft }, null, 2) + '\n', { mode: 0o600 });
      await rename(tmp, file);
      state = draft;
      return result;
    });
    writing = next.catch(() => {});
    return next;
  }

  function seekers(current) {
    return Object.entries(current.seekers).flatMap(([id, row]) => {
      const agent = getAgent(id);
      if (!agent?.available || !row.activeAt) return [];
      return [{ id, at: row.activeAt, signal: row.signal, name: agent.name, role: agent.role, area: agent.area,
        monthlyAzn: agent.monthlyAzn, passport: agent.passport }];
    });
  }

  function applications(current, active = seekers(current)) {
    const vacancies = current.vacancies.filter(row => row.status === 'open');
    return active.flatMap(agent => {
      // İşçi öz şöbəsində hazırkı simulyasiya maaşına uyğun ən yaxşı açıq təklifi seçir.
      const matches = vacancies.filter(row => row.area === agent.area && row.monthlyAzn >= agent.monthlyAzn)
        .sort((a, b) => b.monthlyAzn - a.monthlyAzn || a.at - b.at || a.id.localeCompare(b.id));
      const vacancy = matches[0];
      return vacancy ? [{ agentId: agent.id, vacancyId: vacancy.id }] : [];
    });
  }

  async function consider(id, context) {
    // Artıq açıq olan axtarış, gözləmə müddəti və siqnalsız yoxlama diskə yazılmır.
    const row = state.seekers[id];
    if (row?.activeAt || !getAgent(id)?.available || (row?.acknowledgedAt && row.acknowledgedAt + QUIET_PERIOD > now())) return false;
    const signalFor = acknowledgedAt => careerSignal({ ...context, at: now(), acknowledgedAt });
    if (!signalFor(row?.acknowledgedAt)) return false;
    return change(draft => {
      const current = draft.seekers[id];
      if (!getAgent(id)?.available || current?.activeAt || (current?.acknowledgedAt && current.acknowledgedAt + QUIET_PERIOD > now())) return false;
      const signal = signalFor(current?.acknowledgedAt);
      if (!signal) return false;
      draft.seekers[id] = { ...current, activeAt: now(), signal };
      return true;
    });
  }

  function resolve(id, draft) {
    draft.seekers[id] = { acknowledgedAt: now() };
  }

  function pause(id) {
    return change(draft => {
      if (!draft.seekers[id]?.activeAt) return false;
      resolve(id, draft);
      return true;
    });
  }

  function view() {
    const active = seekers(state);
    return { seekers: active, vacancies: state.vacancies.filter(row => row.status === 'open'),
      applications: applications(state, active), deals: state.deals.slice(0, 25).map(({ id, at, title, agentName, area, monthlyAzn, licenseAzn, simulated }) =>
        ({ id, at, title, agentName, area, monthlyAzn, licenseAzn, simulated })) };
  }

  async function update(input) {
    await change(draft => {
      if (input?.action === 'create') {
        const title = text(input.title, 60), { area, monthlyAzn, licenseAzn = 0 } = input;
        if (title.length < 3 || offRole(title) || !AREAS.has(area) || !amount(monthlyAzn, 25_000, 100) || !amount(licenseAzn, 100_000)) {
          throw marketError('Vəzifəni, şöbəni və 100–25 000 AZN aylıq təklifi yazın. Virtual lisenziya qiyməti 0–100 000 AZN ola bilər.', 400);
        }
        if (draft.vacancies.filter(row => row.status === 'open').length >= 24) throw marketError('Əvvəl açıq vakansiyalardan birini bağlayın');
        draft.vacancies.unshift({ id: randomUUID(), at: now(), title, area, monthlyAzn, licenseAzn, status: 'open' });
        return true;
      }
      if (input?.action === 'retain') {
        if (!getAgent(input.agentId)?.available || !draft.seekers[input.agentId]?.activeAt) throw marketError('Bu işçi bazarda aktiv deyil', 404);
        resolve(input.agentId, draft);
        return true;
      }
      if (!['close', 'settle'].includes(input?.action)) throw marketError('Birja əməliyyatı tanınmadı', 400);
      const index = draft.vacancies.findIndex(row => row.id === input.vacancyId);
      if (index < 0) {
        if (input.action === 'settle' && draft.deals.some(row => row.vacancyId === input.vacancyId && row.agentId === input.agentId)) return false;
        throw marketError('Vakansiya tapılmadı', 404);
      }
      const vacancy = draft.vacancies[index];
      if (input.action === 'close') {
        draft.vacancies.splice(index, 1);
        return true;
      }
      const active = seekers(draft);
      const agent = active.find(row => row.id === input.agentId);
      if (!agent || !applications(draft, active).some(row => row.agentId === agent.id && row.vacancyId === vacancy.id)) {
        throw marketError('Bu vakansiyaya aktiv müraciət yoxdur');
      }
      draft.vacancies.splice(index, 1);
      resolve(agent.id, draft);
      draft.deals.unshift({ id: randomUUID(), at: now(), title: vacancy.title, agentName: agent.name, area: vacancy.area,
        vacancyId: vacancy.id, agentId: agent.id,
        monthlyAzn: vacancy.monthlyAzn, licenseAzn: vacancy.licenseAzn, simulated: true, passport: agent.passport });
      return true;
    });
    return view();
  }

  return { init, consider, pause, view, update, passport: id => state.deals.find(row => row.id === id)?.passport || null, flush: () => writing };
}

import { createHash } from 'node:crypto';

const XP_LEVELS = [0, 2, 5, 9, 14];
const STUDY_HISTORY_LIMIT = 30;
const LESSON_HISTORY_LIMIT = 12;
const MONTH = 30 * 24 * 60 * 60 * 1000;
const DEPARTMENT_BASE = { lead: 1500, creative: 1150, content: 1050, perf: 1350, sound: 1100 };
const ROLE_BASE = { cmo: 2400, marketer: 1400, brand: 1550, pm: 1500, account: 1350, artdir: 1700, junior: 850, analyst: 1550, seo: 1300, crm: 1300 };
export const COMPENSATION_VERSION = 1;
export const MAX_SKILLS = 32;

const normalize = value => String(value ?? '').normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('az');
const points = value => Math.max(0, Math.min(999, Number.isFinite(value) ? Math.trunc(value) : 0));
const lessonKey = item => createHash('sha256').update(JSON.stringify([normalize(item.summary), normalize(item.reference)])).digest('hex');

export function skillLevel(xp) {
  return XP_LEVELS.findLastIndex(threshold => points(xp) >= threshold) + 1;
}

export function sourceUrl(value) {
  if (typeof value !== 'string' || value.length > 1000) return null;
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    url.hash = '';
    url.search = '';
    return url.href;
  } catch { return null; }
}

const kindOf = (lesson, previous) => {
  if (lesson === 'demo' && previous) return previous;
  if (!previous || previous === 'legacy' || previous === 'demo') return lesson;
  if (previous === lesson) return previous;
  return 'mixed';
};

export function learnSkill(list, { name, topic = name, summary, origin, file, reference, sourceRefs = [], at = Date.now() }) {
  const key = normalize(name), topicKey = normalize(topic);
  const index = list.findIndex(skill => [normalize(skill.name), normalize(skill.topic)].some(label => label && (label === key || label === topicKey)));
  const previous = list[index];
  if (!previous && list.length >= MAX_SKILLS) throw Object.assign(new Error('Bacarıq kitabxanası doludur'), { code: 409 });
  const lesson = { origin, summary, at, ...(reference ? { reference } : {}), ...(sourceRefs.length ? { sourceRefs } : {}) };
  const history = previous?.lessons || [];
  const identity = origin === 'manual' ? lessonKey(lesson) : null;
  const ownLessons = previous?.taughtLessons || history.filter(item => item.origin === 'manual').map(lessonKey);
  if (identity && ownLessons.includes(identity)) {
    return { skill: previous, changed: false, fresh: false };
  }
  const sources = [...new Set([...(previous?.sourceRefs || []), ...sourceRefs])].slice(-12);
  const preserve = origin === 'demo' && !!previous && previous.origin !== 'demo';
  const verifiedXp = points(previous?.verifiedXp) + (origin === 'demo' ? 0 : 2);
  const nextHistory = [...history, lesson];
  const retained = [...nextHistory.filter(item => item.origin !== 'demo').slice(-(LESSON_HISTORY_LIMIT - 2)),
    ...nextHistory.filter(item => item.origin === 'demo').slice(-2)].sort((a, b) => a.at - b.at);
  const skill = {
    ...previous, name: previous?.name || name, topic: previous?.topic || topic,
    xp: points(points(previous?.xp) + 2), verifiedXp: points(verifiedXp),
    at, summary: preserve ? previous.summary : summary, origin: kindOf(origin, previous?.origin || (previous ? 'legacy' : null)),
    lessons: retained,
    ...(origin === 'manual' ? {
      taughtLessons: [...ownLessons, identity].slice(-200),
      taught: (previous?.taught || 0) + 1,
    } : {}),
    sourceRefs: sources, sources: sources.length,
    ...(file && !preserve ? { file } : {}),
    log: origin === 'manual' ? previous?.log || [] : [...(previous?.log || []), at].slice(-STUDY_HISTORY_LIMIT),
  };
  if (previous) list[index] = skill;
  else list.push(skill);
  return { skill, changed: true, fresh: !previous };
}

const wordsOf = value => normalize(value).match(/[\p{L}\p{N}]+/gu) || [];
export function skillRelevance(name, task) {
  const keywords = wordsOf(name).filter(word => word.length >= 3);
  if (!keywords.length) return 0;
  const words = new Set(wordsOf(task));
  return keywords.filter(word => words.has(word)).length / keywords.length;
}

export function practiceSkill(list, task, { verified = false } = {}) {
  for (const skill of list) {
    if (skillRelevance(skill.name, task) !== 1) continue;
    skill.xp = points(points(skill.xp) + 1);
    if (verified) skill.verifiedXp = points(points(skill.verifiedXp) + 1);
  }
}

export function skillView(skill) {
  const { name, xp, at, summary, file, origin, lessons, sourceRefs, verifiedXp } = skill;
  return { name, xp: points(xp), verifiedXp: points(verifiedXp), at, summary, file: file || null,
    origin: origin || 'legacy', lessons: lessons || [], sourceRefs: sourceRefs || [], sources: sourceRefs?.length || 0, level: skillLevel(xp) };
}

export function compensationFor(agent, skills = [], ratings = [], { at = Date.now(), verifiedWork = () => false } = {}) {
  const verifiedSkillPoints = skills.map(skill => points(skill.verifiedXp) ? skillLevel(skill.verifiedXp) : 0)
    .sort((a, b) => b - a).slice(0, 4).reduce((total, value) => total + value, 0);
  const verifiedReviews = ratings.filter(rating => rating.verdict === 'ok' && rating.at > at - MONTH && rating.at <= at && verifiedWork(rating.file));
  const acceptedRecent = new Set(verifiedReviews.map(rating => rating.file)).size;
  return payBands(ROLE_BASE[agent?.id] ?? DEPARTMENT_BASE[agent?.dept] ?? 1000, verifiedSkillPoints, acceptedRecent);
}

export function marketCompensation(cv, roster) {
  const match = roster.find(agent => normalize(agent.role) === normalize(cv.role));
  const verifiedSkillPoints = Math.min(20, points(cv.stats?.verifiedSkillPoints));
  return { ...payBands(ROLE_BASE[match?.id] ?? DEPARTMENT_BASE[cv.dept] ?? 1000, verifiedSkillPoints, points(cv.stats?.acceptedRecent)),
    basis: cv.stats?.verifiedSkillPoints == null ? 'role' : 'published' };
}

function payBands(baseAzn, verifiedSkillPoints, acceptedRecent) {
  const skillAzn = Math.min(Math.floor(baseAzn * 0.3), 30 * verifiedSkillPoints);
  const contributionAzn = Math.min(Math.floor(baseAzn * 0.25), 35 * acceptedRecent);
  return { version: COMPENSATION_VERSION, monthlyAzn: baseAzn + skillAzn + contributionAzn, baseAzn, skillAzn, contributionAzn,
    verifiedSkillPoints, acceptedRecent, currency: 'AZN', simulated: true };
}

export function growthFor(agent, persona, skills, completed, compensation) {
  const trained = skills.filter(skill => points(skill.verifiedXp) > 0);
  const focus = [...trained].sort((a, b) => points(b.verifiedXp) - points(a.verifiedXp) || (b.at || 0) - (a.at || 0))[0]?.name
    || agent.skills?.[0] || agent.role;
  const taught = skills.reduce((total, skill) => total + (skill.taught || 0), 0);
  const stage = compensation.verifiedSkillPoints >= 8 || compensation.acceptedRecent >= 4 ? 'mentor'
    : trained.length || compensation.acceptedRecent ? 'practitioner' : 'explorer';
  return { stage, focus, taught, learned: trained.length, completed: points(completed), approvedRecent: compensation.acceptedRecent,
    goal: persona?.goal || '', personality: persona?.vibe || persona?.view || '' };
}

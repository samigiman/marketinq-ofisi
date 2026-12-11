// Yekun otağı: ofisin bütün böyük işlərinin nəticəsi bir yerdə.
// Komanda işi (rəhbər bölür, hissələr birləşir), rəhbərin apardığı müzakirə və kampaniyalar (köhnə və v2)
// eyni kart formasına gətirilir. Bu modul DOM-a toxunmur: həm brauzerdə, həm node testlərində işləyir.

const KIND = {
  team: ['Komanda işi', 'Team project'],
  talk: ['Müzakirə', 'Discussion'],
  camp: ['Kampaniya', 'Campaign'],
};

// Hər mənbənin statusu üç sadə vəziyyətə düşür: gedir, hazırdır, alınmadı. Ekranda əlavə söz statusun özündən gəlir.
const STATE = {
  planning: 'running', running: 'running', merging: 'running',
  waiting_approval: 'waiting', review: 'waiting', checkpoint: 'waiting', paused: 'waiting',
  done: 'done', completed: 'done', partial: 'partial', interrupted: 'failed', error: 'failed', cancelled: 'failed',
};
const STATUS_TEXT = {
  planning: ['Rəhbər bölür', 'Lead is splitting it'], running: ['İşlənir', 'In progress'], merging: ['Rəhbər birləşdirir', 'Lead is combining it'],
  waiting_approval: ['Təsdiqinizi gözləyir', 'Waiting for your approval'], review: ['Təsdiqinizi gözləyir', 'Waiting for your approval'],
  checkpoint: ['Təsdiqinizi gözləyir', 'Waiting for your approval'], paused: ['Saxlanılıb, davam etdirə bilərsiniz', 'Paused, you can resume it'],
  done: ['Hazırdır', 'Ready'], completed: ['Hazırdır', 'Ready'], partial: ['Yarımçıqdır', 'Partly done'], interrupted: ['Kəsilib', 'Interrupted'],
  error: ['Alınmadı', 'Failed'], cancelled: ['Dayandırılıb', 'Stopped'],
};

const pick = (pair, en) => (en ? pair[1] : pair[0]);
const uniq = list => [...new Set(list.filter(Boolean))];

/**
 * @param {{teams?: any[], discussions?: any[], campaigns?: any[], campaignsV2?: any[]}} src
 * @param {{ nameOf?: (id: string) => string, en?: boolean, leadId?: string }} [opts]
 * @returns {Array<{key: string, kind: 'team'|'talk'|'camp', kindLabel: string, title: string, state: string,
 *   statusLabel: string, at: number, lead: string, people: string[], file: string|null, parts: Array<{title: string, who: string, file: string|null}>,
 *   action: null|{type: 'cancel-talk'|'retry-team', id: string}}>}
 */
export function buildYekun(src = {}, opts = {}) {
  const en = !!opts.en;
  const nameOf = typeof opts.nameOf === 'function' ? opts.nameOf : id => id;
  const leadName = nameOf(opts.leadId || 'cmo');
  const items = [];
  // Tanınmayan status: yekun sənədi varsa hazır sayılır, yoxdursa gedən iş kimi, öz adı ilə göstərilir.
  const status = (s, file = null) => {
    const state = STATE[s] || (file ? 'done' : 'running');
    const text = STATUS_TEXT[s] || (STATE[s] ? STATUS_TEXT[STATE[s]] : null) || (file ? STATUS_TEXT.done : [s || '', s || '']);
    return { state, statusLabel: pick(text, en) };
  };

  for (const t of src.teams || []) {
    if (!t || !t.id) continue;
    const parts = (t.parts || []).map(p => ({ title: String(p.task || ''), who: nameOf(p.agentId), file: p.file || null }));
    items.push({
      key: `team:${t.id}`, kind: 'team', kindLabel: pick(KIND.team, en), title: String(t.text || ''),
      ...status(t.status, t.file), at: Number(t.at) || 0, lead: t.lead ? nameOf(t.lead) : leadName,
      people: uniq((t.parts || []).map(p => nameOf(p.agentId))), file: t.file || null, parts,
      action: ['partial', 'error', 'interrupted'].includes(t.status) ? { type: 'retry-team', id: t.id } : null,
      note: t.error ? String(t.error) : '',
    });
  }

  for (const d of src.discussions || []) {
    if (!d || !d.id) continue;
    const people = (d.participantDetails || []).map(p => p.name || nameOf(p.id));
    items.push({
      key: `talk:${d.id}`, kind: 'talk', kindLabel: pick(KIND.talk, en), title: String(d.topic || ''),
      ...status(d.status, d.proposalFile), at: Number(d.finishedAt || d.updatedAt || d.createdAt) || 0,
      lead: d.moderatorId ? nameOf(d.moderatorId) : leadName,
      people: uniq(people.length ? people : (d.participants || []).map(nameOf)), file: d.proposalFile || null, parts: [],
      action: d.status === 'running' ? { type: 'cancel-talk', id: d.id } : null,
      note: d.status === 'running' && d.rounds ? (en ? `Round ${d.currentRound || 1} of ${d.rounds}` : `${d.rounds} raunddan ${d.currentRound || 1}-ci`) : (d.error ? String(d.error) : ''),
    });
  }

  for (const c of src.campaigns || []) {
    if (!c || !c.id || c.status === 'draft' || c.status === 'discarded') continue;
    const steps = c.steps || [];
    items.push({
      key: `camp:${c.id}`, kind: 'camp', kindLabel: pick(KIND.camp, en), title: String(c.name || ''),
      ...status(c.status, c.file), at: Number(c.updatedAt || c.createdAt) || 0, lead: leadName,
      people: uniq(steps.map(s => nameOf(s.agentId))), file: c.file || null,
      parts: steps.filter(s => s.file).map(s => ({ title: String(s.file).split('/').pop().replace(/\.md$/, ''), who: nameOf(s.agentId), file: s.file })),
      action: null, note: c.error ? String(c.error) : '',
    });
  }

  for (const c of src.campaignsV2 || []) {
    if (!c || !c.id) continue;
    const steps = c.steps || [];
    items.push({
      key: `camp2:${c.id}`, kind: 'camp', kindLabel: pick(KIND.camp, en), title: String(c.brief?.name || c.name || c.templateName || ''),
      ...status(c.status, c.finalFile), at: Number(c.finishedAt || c.updatedAt || c.createdAt) || 0, lead: leadName,
      people: uniq(steps.map(s => nameOf(s.agentId))), file: c.finalFile || null,
      parts: steps.filter(s => s.file).map(s => ({ title: String(s.out || s.task || s.stepKey || ''), who: nameOf(s.agentId), file: s.file })),
      action: null, note: c.error ? String(c.error) : '',
    });
  }

  // Gedən işlər yuxarıda (rəhbər hələ idarə edir), sonra hazır olanlar ən təzədən köhnəyə.
  const rank = s => (s === 'waiting' ? 0 : s === 'running' ? 1 : 2);
  return items.sort((a, b) => rank(a.state) - rank(b.state) || b.at - a.at);
}

/** Yekun otağının başlığı üçün qısa say: neçə iş gedir, neçəsi hazırdır. */
export function yekunCounts(items = []) {
  let running = 0, ready = 0, waiting = 0;
  for (const it of items) {
    if (it.state === 'running') running++;
    else if (it.state === 'waiting') waiting++;
    else if (it.file) ready++;
  }
  return { running, ready, waiting };
}

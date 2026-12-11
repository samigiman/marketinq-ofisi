import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { TEAM, PIPE } from '../public/team.js';

/* ---------------- Köməkçilər ---------------- */

export const slug = s =>
  String(s)
    .toLowerCase()
    .replace(/[əä]/g, 'e')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'is';

export const stamp = () => {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
};

export const uid = () => Math.random().toString(36).slice(2, 10);

export const clip = (s, n) => {
  const str = String(s ?? '');
  return str.length > n ? `${str.slice(0, n)}\n…(qısaldıldı)` : str;
};

/* ---------------- Kampaniya Şablonları (5 şablon · 21 agent) ---------------- */

export const CAMPAIGN_TEMPLATES = [
  {
    id: 'full-launch',
    name: 'Tam 360° Kampaniya (21 nəfər · 6 dalğa)',
    description: 'Bütün 21 nəfərlik ofis heyətini 6 paralel dalğada səfərbər edən tam dövrəli kampaniya.',
    waves: [
      {
        name: 'Strategiya və Brif',
        checkpoint: true,
        steps: [
          { id: 'cmo', task: 'Kampaniya strategiyası, büdcə bölgüsü və KPI hədəflərini təsdiqləyir', out: 'Strateji brif və KPI-lar' },
          { id: 'marketer', task: 'Bazar, rəqib analizi və hədəf auditoriya personalarını hazırlayır', out: 'Auditoriya və bazar insight-ı' },
          { id: 'brand', task: 'Brend mövqelənməsi, tone of voice və əsas brend mesajlarını müəyyənləşdirir', out: 'Brend tonu və mesaj çərçivəsi' },
          { id: 'account', task: 'Müştəri gözləntiləri, kommersiya çərçivəsi və təqdimat planını hazırlayır', out: 'Müştəri və kommunikasiya tələbləri' },
        ],
      },
      {
        name: 'Plan və Konsepsiya',
        checkpoint: true,
        steps: [
          { id: 'pm', task: 'Dalğalar üzrə sprint planı, resurs bölgüsü və deadline cədvəlini qurur', out: 'İcra və deadline planı' },
          { id: 'artdir', task: 'Kampaniyanın əsas kreativ konsepsiyasını və vizual istiqamətini yaradır', out: 'Kreativ konsepsiya və moodboard' },
          { id: 'strateg', task: 'Kanal üzrə kontent rubrikalarını və redaksiya təqvimini planlaşdırır', out: 'Kontent strategiyası və təqvim' },
          { id: 'copy', task: 'Əsas kampaniya sloqanını, manifestini və kampaniya mətnlərini yazır', out: 'Sloqan və əsas kopiraytinq' },
        ],
      },
      {
        name: 'Kreativ və Məzmun İstehsalı',
        steps: [
          { id: 'designer', task: 'Key visual, əsas bannerlər və vizual maketlərin texniki tapşırığını hazırlayır', out: 'Key visual və dizayn sistemi' },
          { id: 'uiux', task: 'Kampaniya landing page strukturunu, wireframe və UX axınını qurur', out: 'Landing page UX maketi' },
          { id: 'video', task: 'Video çəkiliş planını, kadr siyahısını (shot list) və montaj ssenarisini yazır', out: 'Çəkiliş və video ssenarisi' },
          { id: 'smmcopy', task: 'Sosial media post mətnləri, Reels caption-ları və hashtag setini yazır', out: 'SMM mətnləri və caption paketi' },
        ],
      },
      {
        name: 'Adaptasiya, Motion və Səs',
        steps: [
          { id: 'junior', task: 'Bütün formatlar (Story, Post, Banner, Display) üçün ölçü və adaptasiya matrisini hazırlayır', out: 'Çoxölçülü adaptasiya paketi' },
          { id: 'motion', task: 'Reels və banner animasiyaları üçün storyboard və motion qaydalarını yazır', out: 'Motion və animasiya ssenarisi' },
          { id: 'composer', task: '15 saniyəlik jingle, sonic logo və video üçün səs dizaynı brifini hazırlayır', out: 'Jingle və səs dizaynı konsepsiyası' },
          { id: 'seo', task: 'Landing page və kontent üçün açar sözlər, meta teqlər və texniki SEO qaydalarını yazır', out: 'SEO açar söz və meta paketi' },
        ],
      },
      {
        name: 'Yayım, PR və CRM',
        steps: [
          { id: 'smm', task: 'Instagram, TikTok və digər sosial kanallar üçün həftəlik paylaşım cədvəlini qurur', out: 'SMM yayım planı' },
          { id: 'pr', task: 'Press-reliz, media siyahısı və influenser əməkdaşlıq brifini hazırlayır', out: 'PR və influenser paketi' },
          { id: 'crm', task: 'Lead-lər üçün email zənciri, push bildirişləri və CRM seqmentasiya axınını hazırlayır', out: 'Email və CRM avtomatlaşdırması' },
          { id: 'community', task: 'Şərh/DM cavab şablonları, UGC aktivasiyası və kriz kommunikasiya qaydalarını yazır', out: 'İcma idarəetmə və FAQ kitabı' },
        ],
      },
      {
        name: 'Analitika və Yekun',
        steps: [
          { id: 'analyst', task: 'Bütün kampaniyanın GA4 izləmə planını, ROMI proqnozunu və yekun icra hesabatını hazırlayır', out: 'Yekun analitika və ROMI hesabatı' },
        ],
      },
    ],
  },
  {
    id: 'performance',
    name: 'Performans & Satış (8 nəfər · 4 dalğa)',
    description: 'Birbaşa satış, lead toplama, orqanik axtarış, landing konversiyası və CRM optimallaşdırmasına fokuslanan sürətli axın.',
    waves: [
      {
        name: 'Strategiya',
        checkpoint: true,
        steps: [
          { id: 'cmo', task: 'Satış hədəfləri, büdcə limiti və maksimum CPA/ROMI çərçivəsini təsdiqləyir', out: 'Performans KPI və büdcə brifi' },
          { id: 'marketer', task: 'Alıcı personaları, ağrı nöqtələri və dəyər təklifini formalaşdırır', out: 'Alıcı insight və təklif matrisi' },
        ],
      },
      {
        name: 'Kreativ & Landing',
        steps: [
          { id: 'copy', task: 'Konversiya yönümlü başlıqlar, CTA-lar və landing mətnlərini yazır', out: 'Satış mətnləri və CTA paketi' },
          { id: 'designer', task: 'Yüksək CTR-lı vizual bannerlər və A/B kreativ variantlarını dizayn edir', out: 'Performans kreativ seti' },
          { id: 'uiux', task: 'Konversiyanı maksimuma çatdıran landing page və form/ödəniş axınını layihələndirir', out: 'Konversiya yönümlü landing UX' },
        ],
      },
      {
        name: 'SEO & CRM',
        steps: [
          { id: 'seo', task: 'Yüksək niyyətli açar söz klasterləri, landing meta teqləri və UTM/axtarış strukturunu qurur', out: 'SEO trafik və açar söz planı' },
          { id: 'crm', task: 'Səbəti tərk edənlər və yeni lead-lər üçün təkrar satış email/push axını yazır', out: 'Retargeting və CRM axını' },
        ],
      },
      {
        name: 'Analitika',
        steps: [
          { id: 'analyst', task: 'ROMI, CAC, konversiya dərəcəsi və atribusiya hesabatı çərçivəsini hazırlayır', out: 'Performans və ROMI hesabatı' },
        ],
      },
    ],
  },
  {
    id: 'smm-content',
    name: 'SMM & Viral Kontent (11 nəfər · 4 dalğa)',
    description: 'Reels, TikTok, audio trendlər, icma aktivliyi və influenser dalğası üçün yaradıcı kontent axını.',
    waves: [
      {
        name: 'Kontent Strategiyası',
        checkpoint: true,
        steps: [
          { id: 'strateg', task: 'Viral kontent sütunları, TikTok/Reels trendləri və həftəlik rubrikaları müəyyən edir', out: 'Viral kontent strategiyası' },
          { id: 'brand', task: 'Sosial mediada brend səsi, vizual qaydalar və qadağan olunmuş mövzuları təsdiqləyir', out: 'Sosial brend tonu' },
        ],
      },
      {
        name: 'Məzmun & Çəkiliş',
        steps: [
          { id: 'artdir', task: 'Reels, karusel və story seriyaları üçün vahid vizual estetika və moodboard yaradır', out: 'Sosial vizual konsepsiya' },
          { id: 'smmcopy', task: 'Hook-lu Reels caption-ları, karusel mətnləri və trend hashtag paketini yazır', out: 'Viral caption və mətnlər' },
          { id: 'video', task: 'Şaquli video (9:16) çəkiliş ssenarisi, kadr keçidləri və dinamik montaj planını qurur', out: 'Reels/TikTok çəkiliş planı' },
        ],
      },
      {
        name: 'Animasiya, Səs & Yayım',
        steps: [
          { id: 'motion', task: 'Dinamik titrlər, stikerlər və Reels giriş/çıxış animasiya şablonlarını hazırlayır', out: 'Motion və titr paketi' },
          { id: 'composer', task: 'Orijinal trend beat, səs effektləri və 3 saniyəlik audio hook hazırlayır', out: 'Audio hook və beat brifi' },
          { id: 'smm', task: 'Paylaşım saatları, story ardıcıllığı və cross-posting təqvimini planlayır', out: 'Həftəlik SMM paylaşım planı' },
          { id: 'community', task: 'Şərhlərdə viral aktivlik, müsabiqə mexanikası və UGC toplama planını yazır', out: 'İcma və UGC aktivasiya planı' },
          { id: 'pr', task: 'Trend yaradıcıları (creator) və mikro-inflüenserlərlə kolaborasiya brifini hazırlayır', out: 'İnfluenser və creator brifi' },
        ],
      },
      {
        name: 'Nəticə',
        steps: [
          { id: 'analyst', task: 'ER, reach, saxlanma, paylaşım və viral əmsal KPI hesabatını qurur', out: 'SMM təsir və viral hesabatı' },
        ],
      },
    ],
  },
  {
    id: 'seo-growth',
    name: 'SEO & Orqanik Böyümə (7 nəfər · 4 dalğa)',
    description: 'Axtarış motorları, ekspert kontent, texniki UX və digital PR ilə uzunmüddətli orqanik trafik.',
    waves: [
      {
        name: 'Audit & Araşdırma',
        checkpoint: true,
        steps: [
          { id: 'marketer', task: 'Orqanik axtarış tələbi, rəqib mövqe boşluqları və müştəri axtarış niyyətini analiz edir', out: 'Bazar və axtarış niyyəti analizi' },
          { id: 'seo', task: 'Semantik nüvə, açar söz klasterləri, texniki SEO auditi və backlink strategiyasını qurur', out: 'SEO audit və semantik nüvə' },
        ],
      },
      {
        name: 'Kontent & UX',
        steps: [
          { id: 'strateg', task: 'Pillar-cluster bloq arxitekturasını və uzunmüddətli orqanik kontent təqvimini qurur', out: 'SEO kontent klaster planı' },
          { id: 'copy', task: 'SEO uyğun əsas səhifə, pillar məqalə və FAQ mətnlərini H1–H3 strukturu ilə yazır', out: 'SEO məqalə və səhifə mətnləri' },
          { id: 'uiux', task: 'Core Web Vitals, oxunaqlılıq, daxili keçid və konversiya UX-ni layihələndirir', out: 'SEO-dostu səhifə UX strukturu' },
        ],
      },
      {
        name: 'PR & Dağıtım',
        steps: [
          { id: 'pr', task: 'Yüksək nüfuzlu mediada məqalə yerləşdirmə və keyfiyyətli backlink əməkdaşlıqlarını planlayır', out: 'Digital PR və backlink planı' },
        ],
      },
      {
        name: 'Analitika',
        steps: [
          { id: 'analyst', task: 'Orqanik mövqe artımı, qeyri-brend trafik və orqanik konversiya hesabatını hazırlayır', out: 'Orqanik böyümə hesabatı' },
        ],
      },
    ],
  },
  {
    id: 'classic-13',
    name: 'Klassik Kampaniya (ardıcıl)',
    description: 'Klassik pipeline addımlarının ardıcıl icrası (Art Direktor mərhələsində təsdiq nöqtəsi ilə).',
    waves: PIPE.map((s, idx) => ({
      name: `${idx + 1}. ${s.out}`,
      ...(idx === 2 ? { checkpoint: true } : {}),
      steps: [{ id: s.id, task: s.task, out: s.out }],
    })),
  },
];

/* ---------------- Daxili köməkçilər ---------------- */

const DEFAULT_BY_ID = Object.fromEntries(TEAM.map(t => [t.id, t]));

function normalizeBrief(brief) {
  if (typeof brief === 'string') {
    return {
      name: brief.trim() || 'Yeni Kampaniya',
      goal: '',
      audience: '',
      budget: '',
      channels: '',
      notes: '',
    };
  }
  const b = brief && typeof brief === 'object' ? brief : {};
  return {
    name: String(b.name || b.title || '').trim() || 'Yeni Kampaniya',
    goal: String(b.goal || '').trim(),
    audience: String(b.audience || '').trim(),
    budget: String(b.budget || '').trim(),
    channels: String(b.channels || '').trim(),
    notes: String(b.notes || '').trim(),
  };
}

function formatBrief(brief) {
  const lines = [`**Kampaniya adı:** ${brief.name}`];
  if (brief.goal) lines.push(`**Məqsəd:** ${brief.goal}`);
  if (brief.audience) lines.push(`**Hədəf auditoriya:** ${brief.audience}`);
  if (brief.budget) lines.push(`**Büdcə:** ${brief.budget}`);
  if (brief.channels) lines.push(`**Kanallar:** ${brief.channels}`);
  if (brief.notes) lines.push(`**Əlavə qeydlər:** ${brief.notes}`);
  return lines.join('\n');
}

function makeHttpError(message, status) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function makeAbortError(message = 'Kampaniya dayandırıldı') {
  const err = new Error(message);
  err.name = 'AbortError';
  return err;
}

function isAbortError(err, run) {
  if (run?.cancelled || run?.ac?.signal?.aborted) return true;
  if (!err) return false;
  return err.name === 'AbortError' || err.code === 'ABORT_ERR';
}

function fallbackDistill(output, maxChars = 340) {
  const clean = String(output || '')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/\r/g, '')
    .split('\n')
    .map(l => l.trim())
    .filter(l => l && !/^_.*_$/.test(l) && !/^---+$/.test(l));
  const compact = clean.join(' | ').replace(/\s+/g, ' ').trim();
  return compact.length > maxChars ? `${compact.slice(0, maxChars)}…` : compact;
}

async function distillOutput(output, memory, maxChars = 360) {
  if (typeof memory?.distill === 'function') {
    try {
      const distilled = await Promise.resolve(memory.distill(output, 'kampaniya'));
      if (typeof distilled === 'string' && distilled.trim()) {
        const clean = distilled.replace(/\s+/g, ' ').trim();
        return clean.length > maxChars ? `${clean.slice(0, maxChars)}…` : clean;
      }
    } catch {
      // Yaddaş xülasəsi alınmasa, yerli qısaltmaya keçirik
    }
  }
  return fallbackDistill(output, maxChars);
}

/**
 * Əvvəlki dalğaların nəticələrini yığcam saxlayır ki, kontekst kvadratik böyüməsin.
 */
function buildUpstreamContext(camp, currentWave, agentLookup) {
  const sections = [];
  const TOTAL_CHAR_BUDGET = 4800;
  let usedChars = 0;

  // Ən yaxın dalğadan geriyə doğru büdcə ayırırıq, sonra xronoloji düzürük
  const earlierWaves = [];
  for (let w = currentWave - 1; w >= 0; w--) {
    const waveSteps = camp.steps.filter(s => s.wave === w && s.status === 'done' && s.output);
    if (!waveSteps.length) continue;
    const perStepLimit = w === currentWave - 1 ? 360 : 200;
    const lines = [];
    for (const s of waveSteps) {
      const ag = agentLookup[s.agentId] || {};
      const body = clip(s.summary || fallbackDistill(s.output, perStepLimit), perStepLimit);
      lines.push(`- **${ag.name || s.agentId} (${ag.role || s.agentId}) — ${s.out}:** ${body}`);
    }
    const block = `### Dalğa ${w + 1}: ${camp.waves[w]?.name || ''}\n${lines.join('\n')}`;
    if (usedChars + block.length > TOTAL_CHAR_BUDGET && earlierWaves.length > 0) continue;
    usedChars += block.length;
    earlierWaves.unshift(block);
  }

  if (earlierWaves.length) {
    sections.push(`Əvvəlki dalğaların yığcam nəticələri:\n\n${earlierWaves.join('\n\n')}`);
  }

  if (Array.isArray(camp.feedbacks) && camp.feedbacks.length) {
    const fbLines = camp.feedbacks
      .slice(-4)
      .map(f => `- Dalğa ${Number(f.wave) + 1} (${f.waveName || 'Təsdiq'}): ${f.feedback}`);
    sections.push(`Rəhbərin əvvəlki təsdiq qeydləri (mütləq nəzərə al):\n${fbLines.join('\n')}`);
  }

  return sections.join('\n\n');
}

function buildStepPrompt({ camp, waveIndex, wave, step, template, upstreamContext, agentLookup }) {
  const isFirstWave = waveIndex === 0;
  const isLastWave = waveIndex === template.waves.length - 1;
  const peers = wave.steps
    .filter(s => s.id !== step.id && agentLookup[s.id])
    .map(s => agentLookup[s.id]?.name || s.id);

  const lines = [
    `KAMPANİYA: «${camp.brief.name}»`,
    `ŞABLON: ${template.name}`,
    '',
    'BRİF:',
    formatBrief(camp.brief),
    '',
    `DALĞA ${waveIndex + 1}/${template.waves.length}: ${wave.name}`,
    `TAPŞIRIQ: ${step.task}`,
    `GÖZLƏNİLƏN NƏTİCƏ: ${step.out}`,
  ];

  if (peers.length) {
    lines.push(`Bu dalğada səninlə paralel işləyən həmkarlar: ${peers.join(', ')}.`);
  }
  if (isLastWave) {
    lines.push('Sən yekun dalğadasan: əvvəlki dalğaların nəticələrini birləşdirib kampaniyanın ölçmə və yekun hesabatını yaz.');
  } else {
    const nextWave = template.waves[waveIndex + 1];
    lines.push(`Nəticən növbəti dalğaya («${nextWave.name}») ötürüləcək.`);
  }

  if (upstreamContext) {
    lines.push('', upstreamContext);
  } else if (isFirstWave) {
    lines.push('', 'Sən başlanğıc dalğadasan: brif əsasında öz sahən üzrə əsas istiqaməti formalaşdır.');
  }

  lines.push('', 'Yalnız öz tapşırığının peşəkar nəticəsini yaz; əvvəlki addımları təkrarlama.');
  return lines.join('\n');
}

function buildRevisionPrompt({ camp, step, previousOutput, feedback }) {
  const lines = [
    `KAMPANİYA: «${camp.brief.name}»`,
    'BRİF:',
    formatBrief(camp.brief),
    '',
    `DÜZƏLİŞ TƏLƏB OLUNAN ADDIM: ${step.task} (${step.out})`,
    '',
    'ƏVVƏLKİ NƏTİCƏN:',
    clip(previousOutput || '', 3200),
    '',
    `RƏHBƏRİN DÜZƏLİŞ QEYDİ: ${feedback}`,
    '',
    'Rəhbərin qeydini əsas götürərək bu sənədi yenilə və tam, hazır versiyasını yaz. Yalnız yenilənmiş yekun mətni təqdim et.',
  ];
  return lines.join('\n');
}

function mockStepOutput(agent, step, camp) {
  return [
    `## ${agent.role}: ${step.out}`,
    '',
    `_Demo rejim — «${camp.brief.name}» kampaniyası üçün nümunə nəticə._`,
    '',
    `- **Tapşırıq:** ${step.task}`,
    `- **Hədəf auditoriya:** ${camp.brief.audience || 'Əsas istehlakçı seqmenti'}`,
    `- **Əsas fokus:** ${(agent.skills || []).slice(0, 2).join(', ') || agent.role}`,
    '',
    'Növbəti addım: canlı rejimdə tam fərdi nəticə üçün AI provayderini aktivləşdirin.',
  ].join('\n');
}

function formatStepMarkdown(stepNum, agent, step, output) {
  const revNote = Array.isArray(step.revisions) && step.revisions.length
    ? `\n_Düzəliş sayı: ${step.revisions.length}_\n`
    : '';
  return `# ${stepNum}. ${agent.name} · ${agent.role}\n\n**${step.task}** → ${step.out}\n${revNote}\n---\n\n${output}\n`;
}

function formatFullCampaignMarkdown(camp, agentLookup) {
  const waveBlocks = camp.waves.map((w, wi) => {
    const stepBlocks = camp.steps
      .filter(s => s.wave === wi)
      .map(s => {
        const ag = agentLookup[s.agentId] || { name: s.agentId, role: '' };
        return `### ${s.stepNum}. ${ag.name} · ${ag.role} — ${s.out}\n\n${s.output || '_Nəticə yoxdur_'}`;
      })
      .join('\n\n');
    return `## Dalğa ${wi + 1}: ${w.name}\n\n${stepBlocks}`;
  });

  const fbBlock = Array.isArray(camp.feedbacks) && camp.feedbacks.length
    ? `\n\n## Rəhbərin Təsdiq Qeydləri\n\n${camp.feedbacks.map(f => `- **Dalğa ${Number(f.wave) + 1} (${f.waveName}):** ${f.feedback}`).join('\n')}`
    : '';

  return `# Kampaniya: ${camp.brief.name}\n\n**Şablon:** ${camp.templateName}\n\n${formatBrief(camp.brief)}${fbBlock}\n\n---\n\n${waveBlocks.join('\n\n---\n\n')}\n`;
}

/* ---------------- Kampaniya İcraçısı ---------------- */

/**
 * Dalğa əsaslı paralel kampaniya icraçısını yaradır.
 */
export function createCampaignRunner({
  store,
  memory,
  providers,
  outDir,
  emit = () => {},
  buildSystemPrompt,
  byId,
  // anyById: işdə olmayanlar da daxil bütün tanınan agentlər (ad/vəzifə göstərmək üçün).
  anyById,
}) {
  const agentLookup = byId || DEFAULT_BY_ID;
  const displayLookup = anyById || agentLookup;

  /**
   * Aktiv icraların işləmə vəziyyəti:
   * Map<campaignId, { id, camp, ac, checkpointResolve, cancelled, cancelEmitted }>
   */
  const activeRun = new Map();

  async function findCampaign(campaignId) {
    const activeEntry = activeRun.get(campaignId);
    if (activeEntry?.camp) return activeEntry.camp;

    if (typeof store?.getCampaign === 'function') {
      const c = await store.getCampaign(campaignId);
      if (c) return c;
    }

    if (typeof store?.getActiveCampaign === 'function') {
      const active = await store.getActiveCampaign();
      const list = Array.isArray(active) ? active : (active ? [active] : []);
      const found = list.find(c => c.id === campaignId);
      if (found) return found;
    }

    if (typeof store?.listCampaigns === 'function') {
      const all = await store.listCampaigns();
      if (Array.isArray(all)) {
        const found = all.find(c => c.id === campaignId);
        if (found) return found;
      }
    }

    return null;
  }

  async function saveCampaign(camp) {
    camp.updatedAt = Date.now();
    if (typeof store?.saveCampaign === 'function') {
      await store.saveCampaign(camp);
    }
  }

  async function recordStepUsage(camp, agentId, result) {
    if (typeof store?.recordUsage !== 'function') return;
    if (!result || typeof result !== 'object') return;
    const usage = result.usage || {};
    try {
      await store.recordUsage({
        workspaceId: camp.workspaceId,
        campaignId: camp.id,
        agentId,
        model: result.model || usage.model || '',
        provider: result.provider || '',
        mode: result.mode || '',
        inputTokens: usage.inputTokens ?? usage.input_tokens ?? 0,
        outputTokens: usage.outputTokens ?? usage.output_tokens ?? 0,
        costUsd: usage.costUsd ?? usage.cost_usd ?? 0,
        durationMs: result.durationMs ?? 0,
      });
    } catch {
      // İstifadə statistikası yazılmasa belə kampaniya davam etməlidir
    }
  }

  function getTemplates() {
    return CAMPAIGN_TEMPLATES.map(tpl => ({
      id: tpl.id,
      name: tpl.name,
      description: tpl.description,
      waves: tpl.waves.map(w => ({
        name: w.name,
        ...(w.checkpoint ? { checkpoint: true } : {}),
        steps: w.steps.map(s => {
          const ag = displayLookup[s.id] || {};
          return {
            id: s.id,
            hired: Boolean(agentLookup[s.id]),
            name: ag.name || s.id,
            role: ag.role || '',
            emoji: ag.emoji || '👤',
            task: s.task,
            out: s.out,
          };
        }),
      })),
    }));
  }

  async function executeStep({ camp, run, waveIndex, wave, step, stepRecord, template, campDirAbs, signal = run.ac.signal }) {
    if (run.cancelled || signal.aborted) throw makeAbortError();

    const agent = agentLookup[step.id];
    if (!agent) {
      // Tanınan, amma hazırda işdə olmayan işçi (main heyətdə çıxarılıb və ya hələ işə götürülməyib):
      // kampaniya dayanmır, addım «buraxıldı» kimi qeyd olunur.
      const known = displayLookup[step.id];
      if (!known) throw new Error(`Agent tapılmadı: ${step.id}`);
      stepRecord.status = 'skipped';
      stepRecord.skipped = true;
      stepRecord.output = `_${known.name || step.id} hazırda ofisdə işləmir — bu addım buraxıldı._`;
      stepRecord.finishedAt = Date.now();
      emit({
        type: 'campaign-v2',
        phase: 'step-done',
        campaignId: camp.id,
        wave: waveIndex,
        stepKey: stepRecord.stepKey,
        agentId: step.id,
        task: step.task,
        out: step.out,
        skipped: true,
      });
      return;
    }

    stepRecord.status = 'running';
    stepRecord.startedAt = Date.now();

    emit({
      type: 'campaign-v2',
      phase: 'step-start',
      campaignId: camp.id,
      wave: waveIndex,
      stepKey: stepRecord.stepKey,
      agentId: step.id,
      task: step.task,
      out: step.out,
    });

    const upstreamContext = buildUpstreamContext(camp, waveIndex, displayLookup);
    const prompt = buildStepPrompt({
      camp,
      waveIndex,
      wave,
      step,
      template,
      upstreamContext,
      agentLookup,
    });

    const system = typeof buildSystemPrompt === 'function'
      ? await buildSystemPrompt(agent, {
          workspaceId: camp.workspaceId,
          campaignId: camp.id,
          topic: `${camp.brief.name} ${step.task}`,
          mode: 'campaign',
        })
      : '';

    if (run.cancelled || signal.aborted) throw makeAbortError();

    let lastDeltaAt = 0;
    const result = await providers.run({
      agentId: step.id,
      model: undefined,
      system,
      prompt,
      signal,
      onDelta: acc => {
        if (run.cancelled || signal.aborted) return;
        const now = Date.now();
        if (now - lastDeltaAt < 120) return;
        lastDeltaAt = now;
        const text = typeof acc === 'string' ? acc : String(acc ?? '');
        emit({
          type: 'campaign-v2',
          phase: 'delta',
          campaignId: camp.id,
          wave: waveIndex,
          stepKey: stepRecord.stepKey,
          agentId: step.id,
          chars: text.length,
          tail: text.slice(-90),
        });
      },
      mockFn: () => mockStepOutput(agent, step, camp),
    });

    if (run.cancelled || signal.aborted) throw makeAbortError();

    const output = typeof result === 'string' ? result : String(result?.text ?? result?.output ?? '');
    const fileName = `${String(stepRecord.stepNum).padStart(2, '0')}-${step.id}.md`;
    const relFile = path.join('kampaniyalar', camp.dir, fileName);

    await writeFile(path.join(campDirAbs, fileName), formatStepMarkdown(stepRecord.stepNum, agent, step, output));
    await recordStepUsage(camp, step.id, result);

    const summary = await distillOutput(output, memory);
    if (run.cancelled || signal.aborted) throw makeAbortError(); // yazılış zamanı dayandırılıbsa «done» olmasın
    stepRecord.output = output;
    stepRecord.summary = summary;
    stepRecord.file = relFile;
    stepRecord.status = 'done';
    stepRecord.finishedAt = Date.now();

    const isSharedWave = waveIndex === 0 || waveIndex === template.waves.length - 1;
    if (typeof memory?.remember === 'function') {
      await Promise.resolve(
        memory.remember(
          step.id,
          `«${camp.brief.name}» kampaniyasında (${wave.name}) "${step.task}" işini gördüm: ${summary}`,
          'kampaniya',
          { shared: isSharedWave, campaignId: camp.id, workspaceId: camp.workspaceId },
        ),
      ).catch(() => {});
    }

    emit({
      type: 'campaign-v2',
      phase: 'step-done',
      campaignId: camp.id,
      wave: waveIndex,
      stepKey: stepRecord.stepKey,
      agentId: step.id,
      task: step.task,
      out: step.out,
      output,
      file: relFile,
    });
  }

  async function runCampaignWaves(camp, template, run, campDirAbs) {
    try {
      for (let w = 0; w < template.waves.length; w++) {
        if (run.cancelled || run.ac.signal.aborted) throw makeAbortError();

        const wave = template.waves[w];
        camp.currentWave = w;
        if (camp.waves[w]) camp.waves[w].status = 'running';
        await saveCampaign(camp);

        emit({
          type: 'campaign-v2',
          phase: 'wave-start',
          campaignId: camp.id,
          wave: w,
          waveName: wave.name,
          steps: wave.steps.map(s => s.id),
        });

        const waveRecords = camp.steps.filter(s => s.wave === w);
        // Dalğanın öz siqnalı: addım xətası yalnız bu dalğanı dayandırır, eyni kampaniyada gedən
        // düzəliş (reviseStep, run.ac) kəsilmir. Rəhbərin ləğvi (run.ac) dalğanı da dayandırır.
        const waveAc = new AbortController();
        const waveSignal = AbortSignal.any([run.ac.signal, waveAc.signal]);
        // allSettled: xəta olsa da bütün addımların bitməsi (dayandırılması) gözlənilir,
        // sonra kampaniya bir dəfə «error» kimi saxlanır — gec bitən addım statusu geri yazmasın.
        const settled = await Promise.allSettled(
          wave.steps.map((step, idx) =>
            executeStep({
              camp,
              run,
              waveIndex: w,
              wave,
              step,
              stepRecord: waveRecords[idx],
              template,
              campDirAbs,
              signal: waveSignal,
            }).catch(err => {
              // Bir addım xəta verdisə dalğanın qalan model çağırışları dayandırılır (limit boşuna xərclənməsin).
              if (!run.cancelled && !waveSignal.aborted) {
                run.failure = err;
                waveAc.abort(err);
              }
              throw err;
            }),
          ),
        );
        const rejected = settled.find(r => r.status === 'rejected');
        if (rejected) throw run.failure || rejected.reason;

        if (run.cancelled || run.ac.signal.aborted) throw makeAbortError();

        if (camp.waves[w]) camp.waves[w].status = 'done';
        await saveCampaign(camp);

        const isLastWave = w === template.waves.length - 1;
        if (wave.checkpoint && camp.pauseAtCheckpoints && !isLastWave) {
          // Təsdiq qəbuledicisi status «waiting_approval» olmamışdan ƏVVƏL qurulur: status görünən kimi
          // gələn təsdiq/ləğv sorğusu «Aktiv təsdiq nöqtəsi tapılmadı» (409) almasın.
          let decided = null;
          const decisionPromise = new Promise(resolve => {
            run.checkpointResolve = d => { decided = d || {}; resolve(d); };
          });
          camp.status = 'waiting_approval';
          camp.waitingCheckpoint = { wave: w, waveName: wave.name };
          if (camp.waves[w]) camp.waves[w].status = 'waiting_approval';
          await saveCampaign(camp);

          if (!decided) {
            emit({
              type: 'campaign-v2',
              phase: 'checkpoint',
              campaignId: camp.id,
              wave: w,
              waveName: wave.name,
              campaign: camp,
            });
          }

          const decision = await decisionPromise;
          run.checkpointResolve = null;

          if (run.cancelled || decision?.cancelled || run.ac.signal.aborted) {
            throw makeAbortError();
          }

          if (camp.waves[w]) camp.waves[w].status = 'done';
          camp.waitingCheckpoint = null;
          camp.status = 'running';
          await saveCampaign(camp);
        }
      }

      if (run.cancelled || run.ac.signal.aborted) throw makeAbortError();

      const finalFile = path.join('kampaniyalar', camp.dir, '00-tam-kampaniya.md');
      await writeFile(path.join(campDirAbs, '00-tam-kampaniya.md'), formatFullCampaignMarkdown(camp, displayLookup));

      camp.finalFile = finalFile;
      camp.status = 'done';
      camp.waitingCheckpoint = null;
      camp.finishedAt = Date.now();
      await saveCampaign(camp);

      emit({
        type: 'campaign-v2',
        phase: 'done',
        campaignId: camp.id,
        name: camp.brief.name,
        file: camp.finalFile,
        campaign: camp,
      });
    } catch (caught) {
      const e = run.failure || caught;
      // Rəhbər ləğv edibsə (cancel artıq saxlayıb və bildirib) xəta onu üstələməsin.
      if (run.cancelled || (!run.failure && isAbortError(e, run))) {
        if (!run.cancelEmitted) {
          run.cancelEmitted = true;
          camp.status = 'cancelled';
          camp.waitingCheckpoint = null;
          camp.finishedAt = Date.now();
          for (const st of camp.steps) {
            if (st.status === 'running' || st.status === 'pending') st.status = 'cancelled';
          }
          for (const wv of camp.waves) {
            if (wv.status === 'running' || wv.status === 'waiting_approval') wv.status = 'cancelled';
          }
          await saveCampaign(camp);
          emit({ type: 'campaign-v2', phase: 'cancelled', campaignId: camp.id, campaign: camp });
        }
      } else {
        camp.status = 'error';
        camp.error = e?.message || 'Bilinməyən kampaniya xətası';
        camp.waitingCheckpoint = null;
        camp.finishedAt = Date.now();
        for (const st of camp.steps) {
          if (st.status === 'running') st.status = 'error';
        }
        if (camp.waves[camp.currentWave]) camp.waves[camp.currentWave].status = 'error';
        await saveCampaign(camp);
        emit({
          type: 'campaign-v2',
          phase: 'error',
          campaignId: camp.id,
          error: camp.error,
          campaign: camp,
        });
      }
    } finally {
      activeRun.delete(camp.id);
    }
  }

  // Eyni anda gələn iki start (məs. telefon və ofis) hər ikisi yoxlamadan keçməsin.
  let starting = false;

  async function start(opts) {
    if (starting) throw makeHttpError('Artıq aktiv kampaniya icra olunur', 409);
    starting = true;
    try {
      return await startCampaign(opts);
    } finally {
      starting = false;
    }
  }

  async function startCampaign({ workspaceId, templateId = 'full-launch', brief, pauseAtCheckpoints = true }) {
    for (const r of activeRun.values()) {
      if (!r.cancelled && (r.camp.status === 'running' || r.camp.status === 'waiting_approval')) {
        throw makeHttpError('Artıq aktiv kampaniya icra olunur', 409);
      }
    }

    if (typeof store?.getActiveCampaign === 'function') {
      const active = await store.getActiveCampaign();
      const activeList = Array.isArray(active) ? active : (active ? [active] : []);
      if (activeList.some(c => c.status === 'running' || c.status === 'waiting_approval')) {
        throw makeHttpError('Artıq aktiv kampaniya icra olunur', 409);
      }
    }

    const normalizedBrief = normalizeBrief(brief);
    const template = CAMPAIGN_TEMPLATES.find(t => t.id === templateId)
      || CAMPAIGN_TEMPLATES.find(t => t.id === 'full-launch')
      || CAMPAIGN_TEMPLATES[0];

    let stepNum = 0;
    const steps = [];
    const waves = template.waves.map((w, wi) => {
      for (const s of w.steps) {
        stepNum += 1;
        steps.push({
          stepKey: `${wi}:${s.id}`,
          stepNum,
          wave: wi,
          waveName: w.name,
          agentId: s.id,
          task: s.task,
          out: s.out,
          status: 'pending',
          output: '',
          summary: '',
          file: null,
          revisions: [],
        });
      }
      return {
        index: wi,
        name: w.name,
        checkpoint: Boolean(w.checkpoint),
        status: 'pending',
        steps: w.steps.map(s => s.id),
      };
    });

    const camp = {
      id: uid(),
      workspaceId: workspaceId || 'default',
      templateId: template.id,
      templateName: template.name,
      brief: normalizedBrief,
      pauseAtCheckpoints: Boolean(pauseAtCheckpoints),
      status: 'running',
      dir: `${stamp()}_${slug(normalizedBrief.name)}`,
      currentWave: 0,
      totalWaves: template.waves.length,
      waves,
      steps,
      feedbacks: [],
      waitingCheckpoint: null,
      finalFile: null,
      error: null,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      finishedAt: null,
    };

    const campDirAbs = path.join(outDir, 'kampaniyalar', camp.dir);
    await mkdir(campDirAbs, { recursive: true });
    await saveCampaign(camp);

    const run = {
      id: camp.id,
      camp,
      ac: new AbortController(),
      checkpointResolve: null,
      cancelled: false,
      cancelEmitted: false,
    };
    activeRun.set(camp.id, run);

    emit({ type: 'campaign-v2', phase: 'start', campaignId: camp.id, campaign: camp });

    // Arxa planda dalğaları işə salırıq
    void runCampaignWaves(camp, template, run, campDirAbs);

    return camp;
  }

  async function approve(campaignId, feedback = '') {
    const camp = await findCampaign(campaignId);
    if (!camp) throw makeHttpError('Kampaniya tapılmadı', 404);
    if (camp.status !== 'waiting_approval') {
      throw makeHttpError('Kampaniya təsdiq gözləmə vəziyyətində deyil', 409);
    }

    const run = activeRun.get(campaignId);
    if (!run || typeof run.checkpointResolve !== 'function') {
      throw makeHttpError('Aktiv təsdiq nöqtəsi tapılmadı', 409);
    }

    const cleanFeedback = String(feedback || '').trim();
    if (!Array.isArray(camp.feedbacks)) camp.feedbacks = [];

    if (cleanFeedback) {
      camp.feedbacks.push({
        wave: camp.waitingCheckpoint?.wave ?? camp.currentWave,
        waveName: camp.waitingCheckpoint?.waveName ?? camp.waves[camp.currentWave]?.name ?? '',
        feedback: cleanFeedback,
        at: Date.now(),
      });

      if (typeof memory?.remember === 'function') {
        await Promise.resolve(
          memory.remember(
            'cmo',
            `«${camp.brief.name}» kampaniyasında Rəhbər təsdiq nöqtəsində qeyd bildirdi: ${cleanFeedback}`,
            'qeyd',
            { shared: true, campaignId: camp.id, workspaceId: camp.workspaceId },
          ),
        ).catch(() => {});
      }
    }

    camp.waitingCheckpoint = null;
    camp.status = 'running';
    await saveCampaign(camp);

    const resolveGate = run.checkpointResolve;
    run.checkpointResolve = null;
    resolveGate({ approved: true, feedback: cleanFeedback });

    emit({ type: 'campaign-v2', phase: 'resumed', campaignId: camp.id, feedback: cleanFeedback });
    return camp;
  }

  async function reviseStep(campaignId, agentId, feedback) {
    const cleanFeedback = String(feedback || '').trim();
    if (!cleanFeedback) throw makeHttpError('Düzəliş üçün qeyd yazılmalıdır', 400);

    const camp = await findCampaign(campaignId);
    if (!camp) throw makeHttpError('Kampaniya tapılmadı', 404);

    const agent = agentLookup[agentId];
    if (!agent) throw makeHttpError(`Agent tapılmadı: ${agentId}`, 404);

    const matchingSteps = (camp.steps || []).filter(s => s.agentId === agentId);
    const step = [...matchingSteps].reverse().find(s => s.status === 'done') || matchingSteps[0];
    if (!step) throw makeHttpError(`Bu kampaniyada ${agentId} üçün addım tapılmadı`, 404);
    if (step.status === 'running') throw makeHttpError('Bu addım hazırda icra olunur', 409);

    const run = activeRun.get(campaignId);
    const previousOutput = step.output || '';

    emit({
      type: 'campaign-v2',
      phase: 'step-start',
      campaignId: camp.id,
      wave: step.wave,
      stepKey: step.stepKey,
      agentId,
      task: step.task,
      out: step.out,
      revising: true,
    });

    const prompt = buildRevisionPrompt({
      camp,
      step,
      previousOutput,
      feedback: cleanFeedback,
    });

    const system = typeof buildSystemPrompt === 'function'
      ? await buildSystemPrompt(agent, {
          workspaceId: camp.workspaceId,
          campaignId: camp.id,
          topic: `${camp.brief.name} ${step.task} düzəliş`,
          mode: 'campaign',
        })
      : '';

    let lastDeltaAt = 0;
    const result = await providers.run({
      agentId,
      model: undefined,
      system,
      prompt,
      signal: run?.ac?.signal,
      onDelta: acc => {
        const now = Date.now();
        if (now - lastDeltaAt < 120) return;
        lastDeltaAt = now;
        const text = typeof acc === 'string' ? acc : String(acc ?? '');
        emit({
          type: 'campaign-v2',
          phase: 'delta',
          campaignId: camp.id,
          wave: step.wave,
          stepKey: step.stepKey,
          agentId,
          chars: text.length,
          tail: text.slice(-90),
        });
      },
      mockFn: () => `${mockStepOutput(agent, step, camp)}\n\n### Rəhbərin düzəlişinə əsasən yenilənmə\n- ${cleanFeedback}`,
    });

    const output = typeof result === 'string' ? result : String(result?.text ?? result?.output ?? '');
    if (!Array.isArray(step.revisions)) step.revisions = [];
    step.revisions.push({
      feedback: cleanFeedback,
      previousOutput: clip(previousOutput, 1500),
      at: Date.now(),
    });

    step.output = output;
    step.summary = await distillOutput(output, memory);
    step.status = 'done';
    step.updatedAt = Date.now();

    const campDirAbs = path.join(outDir, 'kampaniyalar', camp.dir);
    await mkdir(campDirAbs, { recursive: true });
    const fileName = step.file
      ? path.basename(step.file)
      : `${String(step.stepNum || 1).padStart(2, '0')}-${agentId}.md`;
    const relFile = path.join('kampaniyalar', camp.dir, fileName);
    step.file = relFile;

    await writeFile(path.join(campDirAbs, fileName), formatStepMarkdown(step.stepNum || 1, agent, step, output));
    await recordStepUsage(camp, agentId, result);

    if (camp.status === 'done' || camp.finalFile) {
      const finalFile = camp.finalFile || path.join('kampaniyalar', camp.dir, '00-tam-kampaniya.md');
      camp.finalFile = finalFile;
      await writeFile(path.join(outDir, finalFile), formatFullCampaignMarkdown(camp, displayLookup));
    }

    if (typeof memory?.remember === 'function') {
      await Promise.resolve(
        memory.remember(
          agentId,
          `«${camp.brief.name}» kampaniyasında "${step.task}" işimə Rəhbər düzəliş istədi: "${cleanFeedback}". Dərs: bunu əvvəlcədən nəzərə almalıyam.`,
          'ders',
          { lesson: true, campaignId: camp.id, workspaceId: camp.workspaceId },
        ),
      ).catch(() => {});
    }

    await saveCampaign(camp);

    emit({
      type: 'campaign-v2',
      phase: 'step-done',
      campaignId: camp.id,
      wave: step.wave,
      stepKey: step.stepKey,
      agentId,
      task: step.task,
      out: step.out,
      output,
      file: relFile,
      revised: true,
    });

    return { campaign: camp, step };
  }

  async function cancel(campaignId) {
    const run = activeRun.get(campaignId);
    const camp = run?.camp || await findCampaign(campaignId);
    if (!camp) throw makeHttpError('Kampaniya tapılmadı', 404);

    if (run) {
      if (run.cancelled) return camp;
      run.cancelled = true;
      run.cancelEmitted = true;
      run.ac.abort(makeAbortError());
      if (typeof run.checkpointResolve === 'function') {
        const resolveGate = run.checkpointResolve;
        run.checkpointResolve = null;
        resolveGate({ approved: false, cancelled: true });
      }
    }

    if (camp.status === 'running' || camp.status === 'waiting_approval' || run) {
      camp.status = 'cancelled';
      camp.waitingCheckpoint = null;
      camp.finishedAt = Date.now();
      for (const st of camp.steps || []) {
        if (st.status === 'running' || st.status === 'pending') st.status = 'cancelled';
      }
      for (const wv of camp.waves || []) {
        if (wv.status === 'running' || wv.status === 'waiting_approval') wv.status = 'cancelled';
      }
      await saveCampaign(camp);
      emit({ type: 'campaign-v2', phase: 'cancelled', campaignId: camp.id, campaign: camp });
    }

    return camp;
  }

  return {
    getTemplates,
    start,
    approve,
    reviseStep,
    cancel,
  };
}

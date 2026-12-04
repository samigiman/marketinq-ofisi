import { randomUUID } from 'node:crypto';
import { readFile, rename, writeFile } from 'node:fs/promises';

const HISTORY_LIMIT = 30;
const clean = (value, max) => typeof value === 'string'
  ? value.normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
  : '';
const folded = value => clean(value, 24_000).normalize('NFKC').toLocaleLowerCase('az').replace(/\s+/g, ' ');
const questionWords = value => new Set(folded(value).match(/[\p{L}\p{N}]+/gu) || []);

export function inquirySourceUrl(value) {
  if (typeof value !== 'string' || value.length > 1000) return null;
  try {
    const url = new URL(value), host = url.hostname.toLowerCase();
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !/^(?:[a-z\d-]+\.)+[a-z]{2,}$/i.test(host)) return null;
    if (['.example', '.invalid', '.local', '.localhost', '.internal', '.test', '.onion'].some(suffix => host.endsWith(suffix))) return null;
    if (['example.com', 'example.net', 'example.org'].some(domain => host === domain || host.endsWith('.' + domain))) return null;
    for (const key of [...url.searchParams.keys()]) {
      if (/^(?:utm_.+|fbclid|gclid)$/i.test(key)) url.searchParams.delete(key);
      else if (/(?:token|secret|key|session|passwd|password|authorization|signature)/i.test(key)) return null;
    }
    url.hash = '';
    return url.href;
  } catch { return null; }
}

function similarQuestion(left, right) {
  const a = questionWords(left), b = questionWords(right);
  if (!a.size || !b.size) return false;
  const common = [...a].filter(word => b.has(word)).length;
  return common / (a.size + b.size - common) >= 0.84;
}

export function validateInquiry(output, receipts, previous = []) {
  let data;
  try { data = JSON.parse(String(output).trim().replace(/^```(?:json)?\s*|\s*```$/gi, '')); }
  catch { throw new Error('Agent araşdırmanı oxuna bilən formatda qaytarmadı'); }
  const topic = clean(data?.topic, 90), question = clean(data?.question, 200), finding = clean(data?.finding, 560);
  const opinion = clean(data?.opinion, 450), followUp = clean(data?.followUp, 220);
  if (topic.length < 3 || !question.endsWith('?') || question.length < 12 || finding.length < 25 || opinion.length < 16 || !followUp.endsWith('?')
      || followUp.length < 12 || similarQuestion(question, followUp) || typeof data.share !== 'boolean') {
    throw new Error('Araşdırma sualı, müşahidə, fikir və davam sualı tam olmalıdır');
  }
  if (previous.some(row => similarQuestion(row.question, question))) throw new Error('Agent əvvəl yoxladığı eyni sualı seçdi');
  const sources = new Map();
  for (const item of Array.isArray(data.sources) ? data.sources.slice(0, 8) : []) {
    const url = inquirySourceUrl(item?.url), receipt = receipts.get(url);
    const title = clean(item?.title, 115), evidence = clean(item?.evidence, 135);
    if (!receipt || title.length < 3 || evidence.length < 20 || evidence.split(' ').length > 16 || !folded(receipt.text).includes(folded(evidence))) continue;
    if (!sources.has(url) && sources.size < 4) sources.set(url, { url, title, evidence, observedAt: receipt.at });
  }
  if (sources.size < 2 || new Set([...sources.values()].map(source => folded(source.evidence))).size < 2) {
    throw new Error('Ən azı iki oxunmuş mənbədən yoxlana bilən, fərqli sübut lazımdır');
  }
  return makeInquiry({ topic, question, finding, opinion, followUp, share: data.share, sources: [...sources.values()] }, 'live');
}

function makeInquiry(input, mode) {
  return { id: randomUUID(), at: Date.now(), mode, ...input };
}

const DEMO_TOPICS = {
  perf: [
    ['Kampaniyanın ölçülməsi', 'Sayt ziyarətini satış yolunun hansı mərhələsindən ayırmaq lazımdır?', 'Bu məşqdə klik, sayt ziyarəti və sifariş ayrı mərhələlər kimi göstərilir.', 'Mən ayrıca ölçülən mərhələlər üzərindən hesabat verməyi seçərdim.', 'Kampaniyalar arasında müqayisə üçün hansı dövr eyni qalmalıdır?'],
    ['Müqayisəli hesabat', 'Kampaniyalar arasında müqayisə üçün hansı dövr eyni qalmalıdır?', 'Bu məşqdə bir kampaniyanın həftəsi eyni gün sayına malik başqa dövrlə müqayisə olunur.', 'Mən qısa müddətli dəyişikliklərə yekun nəticə kimi baxmazdım.', 'Təkrarlanan sifarişlər hesabatın hansı hissəsində göstərilməlidir?'],
  ],
  content: [
    ['Paylaşımın ilk cümləsi', 'İlk cümlədə məhsulu göstərmək, yoxsa onun həll etdiyi problemi demək daha aydındır?', 'Bu məşqdə eyni məlumat sual şəklində və birbaşa təsvirlə verilir; iki mətn fərqli məqama diqqət çəkir.', 'Mən praktik faydanı ilk cümlədə deməklə başlayardım, çünki oxucu dərhal mövzunu anlayar.', 'Faydanı saxlamaq şərti ilə mətni bir cümlə qısaltmaq olarmı?'],
    ['Qısa paylaşım mətni', 'Faydanı saxlamaq şərti ilə mətni bir cümlə qısaltmaq olarmı?', 'Nümunə mətnlərdə sifətləri çıxardıqda əsas vəd qaldı, amma istifadənin nümunəsi itdi.', 'Mən sifəti ixtisar edib istifadəyə dair bir konkret nümunəni saxlayardım.', 'Nümunənin aydınlığını iki fərqli auditoriyada necə yoxlamaq olar?'],
  ],
  general: [
    ['Brif və nəticə', 'Komandanın brifi oxuduqdan sonra eyni nəticəni təsəvvür etməsinə nə kömək edir?', 'Nümunədə “yaxşı görünməlidir” tələbi iki cür yozulduğu halda, təhvil formatı və ölçülən nəticə eyni başa düşülür.', 'Mən hər brifdə nəticəni yoxlamaq üçün bir ölçü seçərdim.', 'Yaradıcı komandanı məhdudlaşdırmadan nəticəni necə ölçmək olar?'],
    ['Yaradıcı yoxlama', 'Yaradıcı komandanı məhdudlaşdırmadan nəticəni necə ölçmək olar?', 'Nümunədə ümumi istiqamət saxlanılır, işin qiymətləndirməsi isə konkret təhvil şərtlərindən istifadə edir.', 'Mən ilk eskizdən sonra yalnız bir dəyişikliyi ayrıca yoxlamağı seçərdim.', 'Bir düzəlişin təsirini növbəti işdə hansı nümunə ilə ayırmaq olar?'],
  ],
};

export function demoInquiry(agent, history = []) {
  const examples = DEMO_TOPICS[agent.dept] || DEMO_TOPICS.general;
  const [topic, question, finding, opinion, followUp] = examples[history.length % examples.length];
  return makeInquiry({ topic, question, finding, opinion, followUp, share: true, sources: [] }, 'demo');
}

export function inquiryNote(item) {
  const link = source => `- ${source.url}\n  ${source.evidence}`;
  return `# ${item.topic}\n\n${item.mode === 'demo' ? '**Demo araşdırması.** Nümunədir.\n\n' : ''}` +
    `## Sual\n${item.question}\n\n## Müşahidə\n${item.finding}\n\n## Fikrim\n${item.opinion}\n\n## Davam sualı\n${item.followUp}\n` +
    (item.sources.length ? `\n## Oxunmuş mənbələr\n${item.sources.map(link).join('\n')}\n` : '');
}

export function createInquiryJournal(file) {
  let entries = {};
  let writing = Promise.resolve();

  async function init() {
    try {
      const saved = JSON.parse(await readFile(file, 'utf8'));
      entries = Object.fromEntries(Object.entries(saved.agents || {}).filter(([, rows]) => Array.isArray(rows)));
    } catch (error) { if (error.code !== 'ENOENT') console.error('Araşdırma jurnalı oxunmadı:', error.message); }
  }

  function change(agentId, update) {
    const job = writing.then(async () => {
      const current = Object.hasOwn(entries, agentId) ? entries[agentId] : [];
      const next = { ...entries, [agentId]: update(current) };
      await writeFile(file + '.tmp', JSON.stringify({ version: 1, agents: next }, null, 2) + '\n', { mode: 0o600 });
      await rename(file + '.tmp', file);
      entries = next;
    });
    writing = job.catch(() => {});
    return job;
  }

  function history(agentId, mode) {
    const rows = Object.hasOwn(entries, agentId) ? entries[agentId] : [];
    return rows.filter(row => !mode || row.mode === mode);
  }

  return {
    init,
    history,
    view: agentId => ({ agentId, current: history(agentId)[0] || null, history: history(agentId).slice(0, 12) }),
    record: (agentId, item) => change(agentId, rows => [item, ...rows].slice(0, HISTORY_LIMIT)),
    publication: (agentId, mode) => history(agentId, mode).find(row => row.share && !row.publishedAt),
    markPublished: (agentId, id, post) => change(agentId, rows => rows.map(row => row.id === id ? { ...row, publishedAt: row.publishedAt || post.at, postId: row.postId || post.id } : row)),
    flush: () => writing,
  };
}

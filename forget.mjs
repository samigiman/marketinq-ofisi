// Unudaraq öyrənmə: insan yaddaşı kimi.
//  - İşlə bağlı hər şey (tapşırıq, kampaniya, işdən danışılan söhbət) unudulmur və tam qalır.
//  - Gündəlik hadisələr Ebbinghaus əyrisi ilə solur: R = e^(-t/S). t — son dəfə yada düşəndən keçən vaxt,
//    S — xatirənin möhkəmliyi (gün).
//  - Hər dəfə yada düşəndə (axtarışda tapılanda) möhkəmlik artır: təkrar xatırlanan şey gec unudulur.
//  - Emosional hadisələr (işə götürülmək, kiminsə çıxarılması) gündəlik söhbətdən çox gec solur.
//  - Mərhələlər: aydın (tam mətn) → dumanlı (yalnız ümumi məzmun) → unudulub (artıq yada düşmür).

export const DAY = Number(process.env.MEMORY_DAY_MS) || 24 * 3600 * 1000;

// Söhbət işdən gedirsə, iş xatirəsidir.
const WORK_WORDS = /kampaniya|tapşırıq|müştəri|brend|büdcə|reklam|post|dizayn|loqo|slogan|sloqan|hesabat|təqdimat|strategi|plan|rəqib|satış|auditoriya|kontent|mətn|banner|video|çəkiliş|hədəf|kpi|romi|seo|qiymət|təklif|layihə|maket|deadline|son tarix|briff?|konsepsiya|kreativ/i;

// kind → sinif və ilkin möhkəmlik (gün). İş sinfi solmur.
const BASE = { gundelik: 3, rehber: 6, hadise: 45 };

export function classify(kind, text) {
  // qayda: Rəhbərin iradı, ortaq yaddaşda daimi; dusunce (əks etdirmə) və bilik (gecə ümumiləşdirməsi) də solmur
  if (kind === 'is' || kind === 'kampaniya' || kind === 'tapşırıq' || kind === 'qayda' || kind === 'dusunce' || kind === 'bilik') return 'is';
  if (kind === 'xeber') return 'gundelik'; // ofis xəbəri: kim nə bitirdi, kim gəldi-getdi
  if (kind === 'heyet') return 'hadise';
  if (kind === 'sosial') return 'gundelik'; // sosial şəbəkədəki söhbət işdən danışsa da gündəlikdir
  // Rəhbərlə söhbətdə Rəhbərin dediyinə baxırıq (agentin cavabı təsadüfən iş sözü işlədə bilər).
  const said = kind === 'sohbet' ? String(text).split('Mən dedim:')[0] : String(text);
  if (WORK_WORDS.test(said)) return 'is';
  if (kind === 'sohbet') return 'rehber'; // Rəhbərlə şəxsi söhbət adi gündəlikdən bir az yaxşı qalır
  return 'gundelik';
}

export const initialStrength = cls => BASE[cls] ?? BASE.gundelik;

// Yada düşmə möhkəmliyi necə artırır: ilk təkrarlar daha çox, sonra azalan addımla (məhdud).
export const reinforce = (s, hits) => Math.min(s * (hits < 3 ? 2.2 : 1.5), 365);

export function retention(item, st, now = Date.now()) {
  if (item.cls === 'is') return 1;
  const s = st?.s ?? initialStrength(item.cls);
  const since = now - (st?.seen ?? item.t);
  return Math.exp(-since / (s * DAY));
}

export const AYDIN = 0.5, DUMANLI = 0.15;
export function stageOf(item, st, now = Date.now()) {
  if (item.cls === 'is') return 'is';
  if (st?.forgotten) return 'unudulub';
  const r = retention(item, st, now);
  return r >= AYDIN ? 'aydın' : r >= DUMANLI ? 'dumanlı' : 'unudulub';
}

// Dumanlı xatirə: detallar (sitatlar, rəqəmlər, mötərizələr) gedir, ümumi məzmun qalır.
export function gist(text) {
  const g = String(text)
    .replace(/[«"“][^»"”]*[»"”]/g, '…')
    .replace(/\([^)]*\)/g, '')
    .replace(/\d[\d.,:]*\s*(manat|azn|\$|%|dəq|saat)?/gi, '')
    .replace(/\s+/g, ' ').trim();
  const words = g.split(' ');
  return words.length > 9 ? words.slice(0, 9).join(' ').replace(/[,:;.…]+$/, '') + '…' : g;
}

// Xatirənin indiki görünüşü: mərhələ və promptda göstəriləcək mətn.
export function view(item, st, now = Date.now()) {
  const stage = stageOf(item, st, now);
  return { ...item, stage, r: Number(retention(item, st, now).toFixed(3)), shown: stage === 'dumanlı' ? gist(item.text) : stage === 'unudulub' ? '' : item.text };
}

// ---- Əhəmiyyət (1..10): yazılan anda yerli, ucuz qiymətləndirmə (LLM yoxdur) ----
const IMP_BASE = { qayda: 8, 'tapşırıq': 8, kampaniya: 8, heyet: 7, is: 6, hadise: 5, sohbet: 5, qeyd: 4, gundelik: 3, xeber: 3, sosial: 2, dusunce: 8, bilik: 9 };
const IMP_CAP = { sosial: 4, xeber: 5 }; // gündəlik söhbət nə qədər rəqəm/emosiya daşısa da vacib sayılmasın
const RE_NUM = /\d/, RE_MONEY = /manat|azn|\$|₼|büdcə|qiymət|ödəniş|faktura/i;
const RE_DEADLINE = /son tarix|deadline|təcili|sabaha qədər|bu gün axşam|həftə sonu|vaxtında|gecikm/i;
const RE_EMO = /qəzəb|əsəbi|narazı|xoşagəlməz|ağır|qorx|narahat|məyus|təəssüf|şikayət|çıxar|əla|super|möhtəşəm|çox yaxşı|razı|təşəkkür|bəyən|sevin|təbrik/i;
const RE_RATING = /işimi (qəbul etdi|geri qaytardı)|işinə (bəyənərək|geri qaytararaq)/i;

export const clampImp = n => { const v = Math.round(Number(n)); return Number.isFinite(v) ? Math.min(10, Math.max(1, v)) : 4; };

export function importanceOf(kind, text) {
  const t = String(text || '');
  let imp = IMP_BASE[kind] ?? 4;
  if (kind === 'sohbet' && classify(kind, t) === 'is') imp += 1; // Rəhbər işdən danışıb: 6
  if (RE_NUM.test(t)) imp += 1;
  if (RE_MONEY.test(t)) imp += 1;
  if (RE_DEADLINE.test(t)) imp += 1;
  if (RE_EMO.test(t)) imp += 1;
  if (RE_RATING.test(t)) imp += 2;
  return clampImp(Math.min(imp, IMP_CAP[kind] ?? 10));
}

// Əhval duyğusallığı: neytraldan (0.5) uzaq əhvalda yaranan xatirə daha yavaş solur (ilkin möhkəmlik 1.0..1.6 dəfə).
export function moodFactor(mood) {
  const m = Number(mood);
  if (!Number.isFinite(m)) return 1;
  const d = Math.abs(Math.min(1, Math.max(0, m)) - 0.5);
  return d > 0.25 ? 1 + 0.6 * Math.min(1, (d - 0.25) / 0.25) : 1;
}

// ---- Oxşarlıq (Mem0 tipli yazma qərarı üçün): normallaşmış söz çoxluğunun Jaccard-ı ----
export function tokens(text) {
  const t = String(text || '').toLowerCase().replace(/\u0307/g, '');
  return new Set(t.split(/[^\p{L}\p{N}]+/u).filter(w => w.length >= 3));
}
export function jaccard(a, b) {
  const A = tokens(a), B = tokens(b);
  if (!A.size || !B.size) return String(a).trim().toLowerCase() === String(b).trim().toLowerCase() && String(a).trim() ? 1 : 0;
  let inter = 0; for (const w of A) if (B.has(w)) inter++;
  return inter / (A.size + B.size - inter);
}

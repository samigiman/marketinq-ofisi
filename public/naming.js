// Adlar və ofis ayarları: həm server, həm brauzer bunu işlədir.
//  - az(name, hal): Azərbaycan dilinin ahəng qanunu ilə şəkilçi (Muradın, Elvinə, Leylayla, Turaldan).
//  - renameIn(text, köhnə, yeni): mətndə adı şəkilçisi ilə birlikdə dəyişir ("Muradla" → "Kamranla", "Elvinə" → "Turala").
//  - applySetup(cfg, {TEAM, WORLD, PERSONAS}): ofis adı, Rəhbərin adı, işçilərin adı, cinsi və vəzifəsi; obyektlər yerində dəyişir.
//  - validateSetup(cfg): istifadəçidən gələn ayarları yoxlayır və təmizləyir (server POST /api/setup üçün).

const BACK = 'aıou', FRONT = 'əeiöü', VOWELS = BACK + FRONT;
const lower = s => s.toLocaleLowerCase('az');
const lastVowel = w => { const l = lower(w); for (let i = l.length - 1; i >= 0; i--) if (VOWELS.includes(l[i])) return l[i]; return 'ə'; };
const endsVowel = w => VOWELS.includes(lower(w).slice(-1));
const isBack = w => BACK.includes(lastVowel(w));
const i4 = w => ({ a: 'ı', ı: 'ı', o: 'u', u: 'u', e: 'i', ə: 'i', i: 'i', ö: 'ü', ü: 'ü' }[lastVowel(w)]); // dörd variantlı saitlər
const a2 = w => (isBack(w) ? 'a' : 'ə');

// Hallar: gen (yiyəlik), dat (yönlük), acc (təsirlik), loc (yerlik), abl (çıxışlıq), com (birgəlik), cop (-dır), san (sən -san).
export function az(name, hal) {
  const n = String(name || ''), v = endsVowel(n), I = i4(n), A = a2(n);
  const d = 'd'; // Azərbaycan yazısında -da/-dan/-dır həmişə d ilə (türkcədəki kimi t-yə keçmir): Ayşətdə, Tələtdən
  switch (hal) {
    case 'gen': return n + (v ? 'n' : '') + I + 'n';
    case 'dat': return n + (v ? 'y' : '') + A;
    case 'acc': return n + (v ? 'n' : '') + I;
    case 'loc': return n + d + A;
    case 'abl': return n + d + A + 'n';
    case 'com': return n + (v ? 'y' : '') + 'l' + A;
    case 'cop': return n + d + I + 'r';
    case 'san': return n + 's' + A + 'n';
    default: return n;
  }
}

// Mətndə adın arxasınca gələ bilən şəkilçilər (uzundan qısaya): hansı hal olduğunu tapıb yeni ad üçün yenidən qururuq.
const SUFFIX_CASE = [
  [/^(ının|inin|unun|ünün|nın|nin|nun|nün|ın|in|un|ün)/, 'gen'],
  [/^(ya|yə|a|ə)(?![a-zəıöüçşğ])/i, 'dat'],
  [/^(dan|dən|tan|tən)/, 'abl'],
  [/^(da|də|ta|tə)(?![a-zəıöüçşğ])/i, 'loc'],
  [/^(yla|ylə|la|lə)(?![a-zəıöüçşğ])/i, 'com'],
  [/^(dır|dir|dur|dür|tır|tir|tur|tür)/, 'cop'],
  [/^(san|sən)(?![a-zəıöüçşğ])/i, 'san'],
  [/^(nı|ni|nu|nü|ı|i|u|ü)(?![a-zəıöüçşğ])/i, 'acc'],
];
const LETTER = 'A-Za-zƏəIıİiÖöÜüÇçŞşĞğ';
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function renameIn(text, from, to) {
  if (!text || !from || from === to) return text;
  const re = new RegExp(`(?<![${LETTER}])${escRe(from)}(-?)([${LETTER}]*)`, 'g');
  return String(text).replace(re, (all, dash, rest) => {
    if (!rest) return to + dash;
    for (const [rx, hal] of SUFFIX_CASE) {
      const m = rest.match(rx);
      if (m) {
        const tail = rest.slice(m[0].length);
        // "Murad-a" kimi defisli yazılış saxlanılır, şəkilçi yeni ada uyğunlaşır
        const built = az(to, hal).slice(to.length);
        return to + dash + built + tail;
      }
    }
    // tanınmayan şəkilçi (məs. "Muradgil"): adı dəyiş, qalanına toxunma
    return to + dash + rest;
  });
}

// İstifadəçinin daxil etdiyi adlar: hərf, boşluq, defis, apostrof; 1–24 simvol. Vəzifə: 2–60 simvol.
const NAME_RE = new RegExp(`^[${LETTER}][${LETTER} '’-]{0,23}$`);
const clean = s => String(s ?? '').replace(/\s+/g, ' ').trim();
export const PROVIDERS = ['claude', 'codex', 'gemini'];
export const ASSIGN = ['auto', ...PROVIDERS];

export function validateSetup(input, team) {
  const errors = [], out = { version: 1 };
  const ids = new Set(team.map(t => t.id));
  out.lang = input?.lang === 'en' ? 'en' : 'az';
  const company = clean(input?.company);
  if (company) { if (company.length > 40 || !/^[^<>{}`]+$/.test(company)) errors.push('company'); else out.company = company; }
  const boss = clean(input?.boss);
  if (boss) { if (!NAME_RE.test(boss)) errors.push('boss'); else out.boss = boss; }
  out.staff = {};
  const used = new Map();
  for (const [id, s] of Object.entries(input?.staff || {})) {
    if (!ids.has(id)) { errors.push(`staff.${id}`); continue; }
    const e = {};
    const name = clean(s?.name), role = clean(s?.role);
    if (name) { if (!NAME_RE.test(name)) errors.push(`staff.${id}.name`); else e.name = name; }
    if (role) { if (role.length < 2 || role.length > 60 || /[<>{}`]/.test(role)) errors.push(`staff.${id}.role`); else e.role = role; }
    if (s?.gender === 'f' || s?.gender === 'm') e.gender = s.gender;
    if (Object.keys(e).length) out.staff[id] = e;
  }
  // eyni ad iki nəfərdə olmasın (adla yazışmalar qarışar)
  for (const t of team) { const n = lower(out.staff[t.id]?.name || t.name); if (used.has(n)) errors.push(`staff.${t.id}.name.dup`); used.set(n, t.id); }
  const p = input?.providers || {};
  out.providers = { assign: {}, models: {}, order: [] };
  for (const [id, a] of Object.entries(p.assign || {})) if (ids.has(id) && ASSIGN.includes(a) && a !== 'auto') out.providers.assign[id] = a;
  for (const pr of PROVIDERS) { const m = clean(p.models?.[pr]); if (m) { if (!/^[A-Za-z0-9._:\-/]{1,60}$/.test(m)) errors.push(`model.${pr}`); else out.providers.models[pr] = m; } }
  out.providers.order = (Array.isArray(p.order) ? p.order : PROVIDERS).filter((x, i, a) => PROVIDERS.includes(x) && a.indexOf(x) === i);
  for (const pr of PROVIDERS) if (!out.providers.order.includes(pr)) out.providers.order.push(pr);
  out.providers.disabled = (Array.isArray(p.disabled) ? p.disabled : []).filter(x => PROVIDERS.includes(x));
  out.providers.strategy = p.strategy === 'spread' ? 'spread' : 'priority';
  out.done = input?.done !== false;
  return { ok: !errors.length, errors, config: out };
}

// Ayarları tətbiq et. Əsl dəyərlər `orig`-də saxlanılır ki, ikinci dəfə tətbiq olunanda (ayar dəyişəndə) köhnə ad düzgün tapılsın.
export function applySetup(cfg, { TEAM, WORLD, PERSONAS }) {
  if (!cfg) return;
  WORLD.__orig ||= { company: WORLD.company, boss: WORLD.boss, story: [...WORLD.story] };
  for (const t of TEAM) t.__orig ||= { name: t.name, role: t.role, gender: t.gender || null };
  const P0 = PERSONAS.__orig ||= JSON.parse(JSON.stringify(PERSONAS));
  // əvvəl hər şeyi əslinə qaytar, sonra yeni ayarları tətbiq et
  WORLD.company = WORLD.__orig.company; WORLD.boss = WORLD.__orig.boss; WORLD.story = [...WORLD.__orig.story];
  for (const t of TEAM) { t.name = t.__orig.name; t.role = t.__orig.role; t.gender = t.__orig.gender; }
  for (const id of Object.keys(P0)) PERSONAS[id] = JSON.parse(JSON.stringify(P0[id]));

  const swaps = []; // [köhnə, yeni]
  if (cfg.company && cfg.company !== WORLD.company) {
    // "Ulduz Marketinqi" kimi şəkilçili formalar da dəyişsin: ilk söz ayrıca əvəz olunmur, yalnız tam ad
    swaps.push([WORLD.company, cfg.company]); WORLD.company = cfg.company;
  }
  if (cfg.boss && cfg.boss !== WORLD.boss) { swaps.push([WORLD.boss, cfg.boss]); WORLD.boss = cfg.boss; }
  for (const t of TEAM) {
    const s = cfg.staff?.[t.id]; if (!s) continue;
    if (s.name && s.name !== t.name) { swaps.push([t.name, s.name]); t.name = s.name; }
    if (s.role) t.role = s.role;
    if (s.gender) t.gender = s.gender;
  }
  if (!swaps.length) return;
  // Uzun adlar əvvəl (məs. "Ulduz Marketinq" "Ulduz"-dan əvvəl). Ad dəyişimi zəncirvari olmasın deyə müvəqqəti işarələrdən keçir.
  swaps.sort((a, b) => b[0].length - a[0].length);
  const mark = i => `\u0000${i}\u0000`;
  const apply = s => {
    if (typeof s !== 'string') return s;
    let r = s;
    swaps.forEach(([from], i) => { r = renameIn(r, from, mark(i)); });
    swaps.forEach(([, to], i) => { r = renameMarked(r, mark(i), to); });
    return r;
  };
  WORLD.story = WORLD.story.map(apply);
  for (const id of Object.keys(PERSONAS)) for (const k of Object.keys(PERSONAS[id])) PERSONAS[id][k] = apply(PERSONAS[id][k]);
}

// İşarə + şəkilçi → yeni ad + ahəngə uyğun şəkilçi. renameIn işarəni ad kimi işlədib şəkilçini saxlayıb, burada düzəldirik.
function renameMarked(text, mark, to) {
  const re = new RegExp(`${escRe(mark)}(-?)([${LETTER}]*)`, 'g');
  return text.replace(re, (all, dash, rest) => {
    if (!rest) return to + dash;
    for (const [rx, hal] of SUFFIX_CASE) {
      const m = rest.match(rx);
      if (m) return to + dash + az(to, hal).slice(to.length) + rest.slice(m[0].length);
    }
    return to + dash + rest;
  });
}

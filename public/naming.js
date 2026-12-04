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
// Şəxsiləşdirmə. Ofisdə 25 iş yeri var (direktorun otağı + 4 masa × 6): standart heyətdən boş qalan yerlərə yeni işçi qoyulur.
export const SEAT_CAPACITY = 25;
export const WALLS = ['isti', 'ag', 'kerpic', 'beton', 'yasil', 'goy', 'tund'];
export const FURNITURE = ['tebii', 'tund', 'ag', 'qara']; // masa çaları
export const CHAIRS = ['yasil', 'boz', 'goy', 'qirmizi', 'bej', 'qara']; // stul rəngi
export const PLANTS = ['az', 'orta', 'cox']; // bitkilərin sayı
export const ART = ['afisa', 'sade', 'yox']; // divardakı afişalar
export const LIGHT = ['isti', 'neytral', 'soyuq']; // işığın tonu
// Bayram bəzəyi: 'auto' tarixə görə özü seçir (15 dekabr–14 yanvar Yeni il, 10–31 mart Novruz), '' bəzəksiz.
export const DECOR = ['', 'auto', 'yeni-il', 'novruz', 'ad-gunu'];
export function decorFor(look, now = new Date()) {
  const d = look?.decor || '';
  if (d !== 'auto') return DECOR.includes(d) ? d : '';
  const m = now.getMonth() + 1, day = now.getDate();
  if ((m === 12 && day >= 15) || (m === 1 && day <= 14)) return 'yeni-il';
  if (m === 3 && day >= 10) return 'novruz';
  return '';
}
// İşçinin görünüşü: yalnız bu siyahılardan (3D personaj bunları tanıyır).
export const APPEARANCE = {
  skin: ['#ffdbac', '#f1c27d', '#e0ac69', '#d9a066', '#c68642', '#8d5524'],
  hair: ['#1a1a1a', '#2b1d14', '#4a2c1a', '#9b5b34', '#c9a063', '#8a8f8a'],
  style: ['short', 'long', 'bun', 'curly', 'cap'],
  acc: ['', 'glasses', 'headphones', 'beret', 'tie'],
  top: ['#1f5f4a', '#36546b', '#7a3e33', '#b8862f', '#5b4b8a', '#2b2e33', '#c0392b', '#e9e2d4'],
};
// Xasiyyət: hər işçiyə 3-ə qədər. Promptda personajın xasiyyəti və danışığı bundan qurulur.
export const TRAITS = {
  sakit: { az: 'sakit', en: 'calm', voice: 'yavaş, ölçülü danışır' },
  enerjili: { az: 'enerjili', en: 'energetic', voice: 'cəld, həvəslə danışır' },
  zarafatcil: { az: 'zarafatcıl', en: 'witty', voice: 'zarafat qatır, amma işi ciddi tutur' },
  telebkar: { az: 'tələbkar', en: 'demanding', voice: 'birbaşa, qısa danışır' },
  yaradici: { az: 'yaradıcı', en: 'creative', voice: 'obrazlı, ideyalarla danışır' },
  analitik: { az: 'analitik', en: 'analytical', voice: 'faktlara və rəqəmlərə söykənir' },
  sosial: { az: 'ünsiyyətcil', en: 'sociable', voice: 'səmimi, söhbətcil' },
  diqqetli: { az: 'diqqətli', en: 'meticulous', voice: 'detallara fikir verir, dəqiq danışır' },
  iddiali: { az: 'iddialı', en: 'ambitious', voice: 'özünə inamlı, hədəfdən danışır' },
  mehriban: { az: 'mehriban', en: 'kind', voice: 'yumşaq, qayğıkeş danışır' },
  sebirli: { az: 'səbirli', en: 'patient', voice: 'izah etməyi sevir, tələsmir' },
  cesaretli: { az: 'cəsarətli', en: 'bold', voice: 'açıq fikir deyir, risk etməkdən çəkinmir' },
};
function checkLook(lk) {
  const out = {};
  for (const k of Object.keys(APPEARANCE)) if (lk?.[k] !== undefined && lk[k] !== null) { if (!APPEARANCE[k].includes(lk[k])) return null; if (lk[k] !== '' || k === 'acc') out[k] = lk[k]; }
  return out;
}
// İşçinin öz məlumatı: şəhər, yaş, qısa tərcümeyi-hal. Rəhbər real işçisinin məlumatını yazır.
function checkAbout(a) {
  const out = {}; if (!a || typeof a !== 'object') return out;
  const city = clean(a.city), bio = clean(a.bio);
  if (city) { if (city.length > 40 || !/^[\p{L}][\p{L} .'-]*$/u.test(city)) return null; out.city = city; }
  if (a.age !== undefined && a.age !== null && a.age !== '') { const n = +a.age; if (!Number.isInteger(n) || n < 18 || n > 75) return null; out.age = n; }
  if (bio) { if (bio.length > 400 || !SAFE(bio)) return null; out.bio = bio; }
  return out;
}
function checkTraits(t) {
  if (!Array.isArray(t)) return [];
  const u = [...new Set(t)];
  return u.length <= 3 && u.every(x => TRAITS[x]) ? u : null;
}
export const FLOORS = ['travertin', 'palid', 'qoz', 'beton', 'kafel', 'ag-taxta', 'tund-taxta'];
export const PROFILE_FIELDS = { kind: 40, about: 800, city: 40, place: 140, story: 1200, clients: 400, brand: 400 };
const HEX = /^#[0-9a-fA-F]{6}$/;
const SAFE = s => !/[<>{}`]/.test(s);
// Bu ofisdə olmayan vəzifələr: vəzifə adı və bacarıqlar bu siyahıya düşürsə işçi əlavə olunmur və işə götürülmür.
// Yoxlama hər yerdə eynidir: ayarlar, birjadan gələn namizəd, köhnə nüsxədən qalan işçi.
const OFF_ROLE = /(^|[^a-zəıöüçşğ])(ppc|sem|cpc|cpm|ads?|adwords|smm\s*ads)($|[^a-zəıöüçşğ])|reklam|advert|digital|dijital|d[iı]c[iı]tal|rəqəmsal|reqemsal|targ[ei]t|tarqet|hədəfləm|performance|performans|media\s*ba[yi]|media\s*buy|paid|ödənişli|trafik|traffic|arbitraj/i;
export const OFF_IDS = ['digital', 'target', 'ppc'];
export const offRole = (...texts) => texts.some(t => OFF_ROLE.test(String(t || '').toLowerCase()));
export const ASSIGN = ['auto', ...PROVIDERS];

export function validateSetup(input, team, depts = null) {
  const errors = [], out = { version: 1 };
  const base = team.filter(t => !t.extra);
  const ids = new Set(base.map(t => t.id));
  const deptOk = d => !depts || Object.prototype.hasOwnProperty.call(depts, d);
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
    if (role) { if (role.length < 2 || role.length > 60 || /[<>{}`]/.test(role) || offRole(role)) errors.push(`staff.${id}.role`); else e.role = role; }
    if (s?.gender === 'f' || s?.gender === 'm') e.gender = s.gender;
    if (s?.dept) { if (deptOk(s.dept)) e.dept = s.dept; else errors.push(`staff.${id}.dept`); }
    if (s?.look) { const l = checkLook(s.look); if (!l) errors.push(`staff.${id}.look`); else if (Object.keys(l).length) e.look = l; }
    if (s?.traits) { const tr = checkTraits(s.traits); if (!tr) errors.push(`staff.${id}.traits`); else if (tr.length) e.traits = tr; }
    const ab = checkAbout(s?.about); if (ab === null) errors.push(`staff.${id}.about`); else if (Object.keys(ab).length) e.about = ab;
    if (Object.keys(e).length) out.staff[id] = e;
  }
  // yeni işçilər: boş iş yerləri qədər (x1, x2, ...), ad, cins, vəzifə, şöbə, qısa tərcümeyi-hal və bacarıqlar
  out.extra = [];
  const room = Math.max(0, SEAT_CAPACITY - base.length);
  const extras = Array.isArray(input?.extra) ? input.extra : [];
  if (extras.length > room) errors.push('extra.count');
  // Server yeni işçilərə monoton artan id verir. Buradakı id seçimi formanın ilkin yoxlaması üçündür.
  const extraId = /^x[1-9]\d*$/;
  const taken = new Set(extras.map(x => x?.id).filter(v => extraId.test(v || '')));
  const seen = new Set();
  extras.slice(0, room).forEach((x, i) => {
    let id = extraId.test(x?.id || '') && !seen.has(x.id) ? x.id : null;
    for (let k = 1; !id; k++) if (!taken.has(`x${k}`) && !seen.has(`x${k}`)) id = `x${k}`;
    seen.add(id);
    const e = { id };
    const name = clean(x?.name), role = clean(x?.role), bio = clean(x?.bio), skills = clean(x?.skills);
    if (!NAME_RE.test(name)) errors.push(`extra.${i}.name`); else e.name = name;
    if (role.length < 2 || role.length > 60 || !SAFE(role) || offRole(role)) errors.push(`extra.${i}.role`); else e.role = role;
    e.gender = x?.gender === 'm' ? 'm' : 'f';
    e.dept = x?.dept && deptOk(x.dept) ? x.dept : (depts ? Object.keys(depts)[0] : 'lead');
    if (bio.length > 300 || !SAFE(bio)) errors.push(`extra.${i}.bio`); else if (bio) e.bio = bio;
    if (skills.length > 120 || !SAFE(skills) || offRole(skills)) errors.push(`extra.${i}.skills`); else if (skills) e.skills = skills;
    if (x?.look) { const l = checkLook(x.look); if (!l) errors.push(`extra.${i}.look`); else if (Object.keys(l).length) e.look = l; }
    if (x?.traits) { const tr = checkTraits(x.traits); if (!tr) errors.push(`extra.${i}.traits`); else if (tr.length) e.traits = tr; }
    { const ab = checkAbout({ city: x?.city, age: x?.age }); if (ab === null) errors.push(`extra.${i}.about`); else Object.assign(e, ab); }
    // birjadan gələn işçi: personası və əvvəlki iş yeri saxlanılır
    if (x?.from === 'birja') {
      e.from = 'birja';
      const prev = clean(x?.prev); if (prev && prev.length <= 40 && SAFE(prev)) e.prev = prev;
      const P = {}; const LIM = { from: 40, bio: 400, view: 200, voice: 120, vibe: 120, quirk: 120, likes: 120, goal: 160, fear: 200 };
      for (const [k, max] of Object.entries(LIM)) { const v = clean(x?.persona?.[k]); if (v && v.length <= max && SAFE(v)) P[k] = v; }
      if (Number.isInteger(x?.persona?.age) && x.persona.age >= 18 && x.persona.age <= 75) P.age = x.persona.age;
      if (Object.keys(P).length) e.persona = P;
    }
    out.extra.push(e);
  });
  // eyni ad iki nəfərdə olmasın (adla yazışmalar qarışar)
  for (const t of base) { const n = lower(out.staff[t.id]?.name || t.name); if (used.has(n)) errors.push(`staff.${t.id}.name.dup`); used.set(n, t.id); }
  out.extra.forEach((x, i) => { if (!x.name) return; const n = lower(x.name); if (used.has(n)) errors.push(`extra.${i}.name.dup`); used.set(n, x.id); });
  // şirkətin işi və hekayəsi
  const pr = input?.profile || {}; out.profile = {};
  for (const [k, max] of Object.entries(PROFILE_FIELDS)) {
    const v = clean(pr[k]); if (!v) continue;
    if (v.length > max || !SAFE(v)) errors.push(`profile.${k}`); else out.profile[k] = v;
  }
  // görünüş
  const lk = input?.look || {}; out.look = {};
  if (lk.accent) { if (HEX.test(lk.accent)) out.look.accent = lk.accent.toLowerCase(); else errors.push('look.accent'); }
  if (lk.wall) { if (WALLS.includes(lk.wall)) out.look.wall = lk.wall; else errors.push('look.wall'); }
  if (lk.floor) { if (FLOORS.includes(lk.floor)) out.look.floor = lk.floor; else errors.push('look.floor'); }
  if (lk.logo === true) out.look.logo = true;
  if (lk.furniture) { if (FURNITURE.includes(lk.furniture)) out.look.furniture = lk.furniture; else errors.push('look.furniture'); }
  for (const [k, list] of [['chairs', CHAIRS], ['plants', PLANTS], ['art', ART], ['light', LIGHT], ['decor', DECOR]])
    if (lk[k]) { if (list.includes(lk[k])) out.look[k] = lk[k]; else errors.push(`look.${k}`); }
  // Drive: şirkətin iş qovluğu (id Drive-dan gəlir, ad yalnız göstərmək üçündür); auto = hər tapşırıqda əvvəl ora baxılsın
  const dr = input?.drive;
  if (dr?.folderId) {
    const name = clean(dr.folderName);
    if (!/^[A-Za-z0-9_-]{10,80}$/.test(dr.folderId) || name.length > 120 || !SAFE(name)) errors.push('drive');
    else out.drive = { folderId: dr.folderId, folderName: name || 'Drive qovluğu', ...(dr.auto === true ? { auto: true } : {}) };
  }
  const p = input?.providers || {};
  out.providers = { assign: {}, models: {}, order: [] };
  for (const [id, a] of Object.entries(p.assign || {})) if (ids.has(id) && ASSIGN.includes(a) && a !== 'auto') out.providers.assign[id] = a;
  for (const pr of PROVIDERS) { const m = clean(p.models?.[pr]); if (m) { if (!/^[A-Za-z0-9._:\-/]{1,60}$/.test(m)) errors.push(`model.${pr}`); else out.providers.models[pr] = m; } }
  out.providers.order = (Array.isArray(p.order) ? p.order : PROVIDERS).filter((x, i, a) => PROVIDERS.includes(x) && a.indexOf(x) === i);
  for (const pr of PROVIDERS) if (!out.providers.order.includes(pr)) out.providers.order.push(pr);
  out.providers.disabled = (Array.isArray(p.disabled) ? p.disabled : []).filter(x => PROVIDERS.includes(x));
  out.providers.strategy = p.strategy === 'spread' ? 'spread' : 'priority';
  const bu = clean(input?.birja?.url);
  if (input?.birja && !bu) out.birja = { url: '' }; // boş: birja söndürülüb (ilkin ünvana qayıtmır)
  if (bu) { if (/^https:\/\/[\w.-]+(:\d+)?(\/[\w./-]*)?$/.test(bu) && bu.length <= 200) out.birja = { url: bu }; else errors.push('birja.url'); }
  out.done = input?.done !== false;
  return { ok: !errors.length, errors, config: out };
}

// Ayarları tətbiq et. Əsl dəyərlər `orig`-də saxlanılır ki, ikinci dəfə tətbiq olunanda (ayar dəyişəndə) köhnə ad düzgün tapılsın.
export function applySetup(cfg, { TEAM, WORLD, PERSONAS }) {
  if (!cfg) return;
  WORLD.__orig ||= { company: WORLD.company, boss: WORLD.boss, story: [...WORLD.story], place: WORLD.place };
  // əvvəlki tətbiqdən qalan yeni işçiləri çıxar
  for (let i = TEAM.length - 1; i >= 0; i--) if (TEAM[i].extra) { delete PERSONAS[TEAM[i].id]; TEAM.splice(i, 1); }
  for (const t of TEAM) t.__orig ||= { name: t.name, role: t.role, gender: t.gender || null, dept: t.dept, look: t.look ? { ...t.look } : null };
  const P0 = PERSONAS.__orig ||= JSON.parse(JSON.stringify(PERSONAS));
  // əvvəl hər şeyi əslinə qaytar, sonra yeni ayarları tətbiq et
  WORLD.company = WORLD.__orig.company; WORLD.boss = WORLD.__orig.boss; WORLD.story = [...WORLD.__orig.story]; WORLD.place = WORLD.__orig.place;
  WORLD.profile = cfg.profile && Object.keys(cfg.profile).length ? { ...cfg.profile } : null;
  WORLD.look = cfg.look && Object.keys(cfg.look).length ? { ...cfg.look } : null;
  if (WORLD.profile?.place) WORLD.place = WORLD.profile.place;
  if (WORLD.profile?.story) WORLD.story = WORLD.profile.story.split(/(?<=[.!?])\s+/).filter(Boolean);
  for (const t of TEAM) { t.name = t.__orig.name; t.role = t.__orig.role; t.gender = t.__orig.gender; t.dept = t.__orig.dept; if (t.__orig.look) t.look = { ...t.__orig.look }; }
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
    if (s.role && !offRole(s.role)) t.role = s.role;
    if (s.gender) t.gender = s.gender;
    if (s.dept) t.dept = s.dept;
    if (s.look) t.look = { ...t.look, ...s.look };
    if (s.traits?.length) applyTraits(PERSONAS, t.id, s.traits);
    // Ad dəyişibsə bu artıq Rəhbərin real işçisidir: hazır hekayədəki şəhər, yaş və həyat ona aid deyil.
    // Rəhbər yazdığını alır; yazmadığı yerdə uydurma hekayə yox, neytral məlumat qalır.
    const p = PERSONAS[t.id], renamed = t.name !== t.__orig.name, ab = s.about || {};
    if (p && (renamed || ab.city || ab.age || ab.bio)) {
      if (ab.city || renamed) p.from = ab.city || WORLD.profile?.city || 'Bakı';
      if (ab.age) p.age = ab.age;
      if (ab.bio || renamed) p.bio = ab.bio || `${WORLD.company} komandasında ${t.role} işləyir.`;
    }
  }
  // yeni işçilər: komandaya əlavə olunur (işə götürülməyiblər, Rəhbər istəsə götürür)
  for (const x of cfg.extra || []) {
    if (!x?.name || !x?.role || offRole(x.role, x.skills)) continue;
    TEAM.push({ id: x.id, name: x.name, role: x.role, dept: x.dept, gender: x.gender, extra: true, screen: 'text', look: lookFor(x.id, x.gender),
      tasks: [`${x.role}: gündəlik iş`, 'Komanda ilə görüş', 'Həftəlik plan'], skills: (x.skills || x.role).split(/[,;]/).map(v => v.trim()).filter(Boolean).slice(0, 5),
      __orig: { name: x.name, role: x.role, gender: x.gender, dept: x.dept } });
    PERSONAS[x.id] = {
      age: x.age || 28 + (hashStr(x.id + x.name) % 15), from: x.city || WORLD.profile?.city || 'Bakı',
      bio: x.bio || `${WORLD.company} komandasına bu yaxınlarda qoşulub.`,
      view: 'İşi səliqəli və vaxtında görməyi sevir.', voice: 'sakit, konkret danışır', vibe: 'diqqətli, yardımsevər', quirk: 'qeyd dəftəri gəzdirir',
      likes: 'aydın tapşırıq, yaxşı qəhvə', ties: 'Komandada yenidir, hamı ilə tanış olmağa çalışır.', goal: 'Komandada öz yerini tutmaq.',
      fear: 'Yeni yerdə səhv edib pis təəssürat yaratmaqdan qorxur.',
    };
    if (x.persona) Object.assign(PERSONAS[x.id], x.persona);
    if (x.look) TEAM.at(-1).look = { ...TEAM.at(-1).look, ...x.look };
    if (x.traits?.length) applyTraits(PERSONAS, x.id, x.traits);
    if (x.from === 'birja') { TEAM.at(-1).market = true; if (x.prev) PERSONAS[x.id].bio = `${PERSONAS[x.id].bio} Əvvəl ${x.prev} şirkətində işləyib, oradan çıxarılıb.`.trim(); }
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

function hashStr(t) { let h = 0; for (const c of String(t)) h = (h * 31 + c.codePointAt(0)) >>> 0; return h; }
// Yeni işçinin görünüşü: id-yə bağlı sabit seçim (hər açılışda eyni).
export function lookFor(id, gender) {
  const h = hashStr(id);
  const skins = ['#f1c27d', '#e0ac69', '#ffdbac', '#c68642', '#d9a066'], hairs = ['#2b1d14', '#1a1a1a', '#4a2c1a', '#9b5b34', '#3b2416'];
  const fStyles = ['long', 'bun', 'curly', 'short'], mStyles = ['short', 'short', 'curly', 'cap'];
  const st = (gender === 'm' ? mStyles : fStyles)[h % 4];
  const accs = [null, 'glasses', null, 'headphones', null];
  const look = { skin: skins[h % skins.length], hair: hairs[(h >> 3) % hairs.length], style: st };
  const acc = accs[(h >> 5) % accs.length]; if (acc) look.acc = acc;
  return look;
}

// Seçilmiş xasiyyətlər personanın "xasiyyət" və "danışıq" sətirlərini əvəz edir (həyat hekayəsi qalır).
function applyTraits(PERSONAS, id, traits) {
  const p = PERSONAS[id]; if (!p) return;
  p.vibe = traits.map(k => TRAITS[k].az).join(', ');
  p.voice = traits.map(k => TRAITS[k].voice).join('; ');
  p.traits = [...traits];
}

// İlk açılış: abunəliklər, ofisin adı, Rəhbərin adı, işçilərin adı, cinsi, vəzifəsi və kimin hansı abunəlikdə işlədiyi.
// Məlumat: GET /api/setup (vəziyyət), POST /api/setup/recheck (girişləri yenidən yoxla), POST /api/setup (saxla).
// POST bütün ayarları əvəz edir: ona görə həmişə tam ayar göndərilir (dəyişən adlar əsl adla müqayisə olunur, modellər saxlanılır).
// Yoxlama serverdəki ilə eynidir (naming.js validateSetup), xəta açarları da eynidir.
import { validateSetup } from './naming.js';
import { icon, esc } from './js/util.js';

// Standart cins: js/cute.js-dəki FEMALE ilə eyni siyahı (orada three.js yüklənir, ona görə buradan import olunmur).
const FEMALE = new Set(['marketer', 'brand', 'artdir', 'junior', 'uiux', 'smm', 'smmcopy', 'strateg', 'pr', 'digital', 'crm']);
const defGender = id => (FEMALE.has(id) ? 'f' : 'm');
const lowerAz = s => String(s).toLocaleLowerCase('az');
const hm = ms => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const $ = id => document.getElementById(id);

/* ---------------- mətnlər ---------------- */
const T = {
  az: {
    title: 'Ofisin ayarları', langGroup: 'Dil', stepsNav: 'Addımlar', loading: 'Yüklənir…',
    steps: ['Başlanğıc', 'Abunəliklər', 'Ofis', 'Komanda', 'Hazırdır'],
    stepOf: (i, n) => `Addım ${i} / ${n}`, hasErr: 'səhv var',
    back: 'Geri', next: 'Davam et',
    welcomeH: 'Ofisi özünüz üçün qurun',
    welcomeP: 'Ofisdəki işçiləri sizin öz abunəlikləriniz işlədir: Claude, ChatGPT (Codex CLI ilə) və ya Gemini CLI. Hər proqrama girişi onun öz əmri ilə terminalda edirsiniz: bu sayt şifrə və ya açar görmür və saxlamır. Burada yalnız seçimləriniz yadda qalır: ofisin adı, sizin adınız, işçilərin adları və kimin hansı abunəlikdə işlədiyi. Hamısını sonra bu səhifədə yenə dəyişə bilərsiniz.',
    start: 'Başla', skipNew: 'Hazırkı ayarlarla davam et', skipBack: 'Heç nə dəyişmədən ofisə qayıt',
    subsH: 'Abunəliklər',
    subsP: 'Siyahıdakı sıra üstünlükdür. Avtomatik rejimdə necə bölünsün:',
    stratPri: 'Üstünlük sırası ilə (tövsiyə)', stratPriD: 'Hamı siyahıdakı birinci qoşulu abunəlikdə işləyir, qalanları ehtiyatdır: limit dolanda iş növbətiyə keçir.',
    stratSpr: 'Bərabər bölgü', stratSprD: 'İşdə olan işçilər qoşulu abunəliklər arasında bərabər bölünür. ChatGPT və Gemini-dəkilər mətn rejimində işləyir.',
    recheck: 'Yenidən yoxla', rechecking: 'Yoxlanılır…', recheckDone: 'Yoxlanıldı', recheckFail: 'Server cavab vermədi',
    noneOn: 'Heç bir abunəlik qoşulmayıb. Ofis demo rejimdə işləyəcək: işçilər gəzir və danışır, amma cavablar nümunədir. Aşağıdakı əmrlərlə birinə girib «Yenidən yoxla» düyməsini basın. Davam etmək olar.',
    stNoInstall: 'Quraşdırılmayıb', stNoLogin: 'Giriş yoxdur', stOk: 'Girişli', stOff: 'Söndürülüb',
    stLimit: t => `Limit dolub, ${t}-dək`, stPause: t => `Fasilə, ${t}-dək`,
    capFull: 'Tam kompüter:', capFullT: 'fayl, terminal, internet axtarışı, Drive/Canva arxivi.',
    capText: 'Mətn rejimi:', capTextT: 'söhbət və tapşırıq mətn kimi, fayl və terminal yoxdur.',
    capWhy: 'Bu CLI-lərin sandbox-u Claude-unku qədər sərt deyil (məsələn, ev qovluğunu oxuya bilir), ona görə ofis onlara alət vermir.',
    use: 'İstifadə et', envOff: 'Server AI_PROVIDERS ilə söndürülüb', up: n => `${n}: sırada yuxarı`, down: n => `${n}: sırada aşağı`,
    cmds: 'Əmrlər', cmdInstall: 'Quraşdırma', cmdLogin: 'Giriş', geminiLogin: 'Açılan pəncərədə «Sign in with Google» seçin.',
    copy: 'Kopyala', copied: 'Kopyalandı', selected: 'Seçildi, Ctrl+C basın', version: 'versiya',
    officeH: 'Ofis', company: 'Ofisin adı', companyHint: 'Divardakı lövhədə, başlıqda və kitabda görünür.',
    boss: 'Sizin adınız', bossHint: 'İşçilər sizə belə müraciət edəcək.', sign: 'Lövhə',
    teamH: 'Komanda', teamP: 'Adı, cinsi və vəzifəni dəyişə bilərsiniz. Hamının adı fərqli olmalıdır: yazışmalarda adla tanınırlar.',
    hired: 'işdədir', notHired: n => `Hələ işə götürülməyənlər (${n})`,
    name: 'Ad', gender: 'Cins', female: 'Qadın', male: 'Kişi', role: 'Vəzifə', sub: 'Abunəlik', auto: 'Avtomatik',
    now: 'indi', demo: 'demo', reset: 'Sıfırla', resetL: n => `${n}: standart ad, cins və vəzifə`, orig: (n, r) => `Standart: ${n}, ${r}`,
    eRequired: 'Ad lazımdır.', eName: 'Yalnız hərf, boşluq, defis və apostrof; ən çox 24 simvol.', eDup: 'Bu ad başqa işçidədir.',
    eRole: 'Vəzifə 2–60 simvol olmalıdır, < > { } ` olmadan.', eCompany: 'Ən çox 40 simvol, < > { } ` olmadan.', eGeneric: 'Bu sahədə səhv var.',
    fixFirst: 'Əvvəl qırmızı ilə göstərilən sahələri düzəldin.',
    finH: 'Hazırdır', finP: 'Saxlayandan sonra ofis yeni adlarla açılır.',
    sumOffice: 'Ofis', sumBoss: 'Rəhbər', sumRuns: 'Kim harada işləyir', sumHiredOnly: 'İşdə olanlar, indiki vəziyyətə görə.',
    sumNone: 'Heç kim', sumChanges: 'Dəyişən adlar və vəzifələr', sumNoChanges: 'Dəyişiklik yoxdur.',
    demoWarn: 'Heç bir abunəlik qoşulmayıb: ofis demo rejimdə açılacaq. Sonra ayarlara qayıdıb girişi yoxlaya bilərsiniz.',
    open: 'Ofisi aç', saving: 'Saxlanılır…', saveFail: 'Saxlanmadı. Server işləyirmi? Yenidən cəhd edin.', saveBad: 'Server ayarları qəbul etmədi: səhvlər sahələrdə göstərilib.',
    loadFail: 'Ayarlar yüklənmədi. Server işləmir və ya cavab vermir.', retry: 'Yenidən cəhd et', toOffice: 'Ofisə keç',
    gender_f: 'qadın', gender_m: 'kişi',
  },
  en: {
    title: 'Office settings', langGroup: 'Language', stepsNav: 'Steps', loading: 'Loading…',
    steps: ['Start', 'Subscriptions', 'Office', 'Team', 'Done'],
    stepOf: (i, n) => `Step ${i} of ${n}`, hasErr: 'has errors',
    back: 'Back', next: 'Continue',
    welcomeH: 'Set up the office for yourself',
    welcomeP: 'The staff in this office run on your own subscriptions: Claude, ChatGPT (through Codex CLI) or Gemini CLI. You sign in to each one with its own command in the terminal: this site never sees or stores passwords or keys. Only your choices are saved here: the office name, your name, the staff names and which subscription runs whom. You can change all of it later on this page.',
    start: 'Start', skipNew: 'Continue with defaults', skipBack: 'Back to the office without changes',
    subsH: 'Subscriptions',
    subsP: 'The order of the list is the priority. In automatic mode, how should the staff be shared:',
    stratPri: 'By priority (recommended)', stratPriD: 'Everyone works on the first connected subscription in the list; the others are backups: when it hits its limit, work moves to the next.',
    stratSpr: 'Evenly', stratSprD: 'The staff at work are shared evenly between connected subscriptions. Those on ChatGPT and Gemini work in text mode.',
    recheck: 'Check again', rechecking: 'Checking…', recheckDone: 'Checked', recheckFail: 'The server did not answer',
    noneOn: 'No subscription is connected. The office will run in demo mode: the staff walk and talk, but the answers are samples. Sign in to one with the commands below and press “Check again”. You can still continue.',
    stNoInstall: 'Not installed', stNoLogin: 'Not signed in', stOk: 'Signed in', stOff: 'Turned off',
    stLimit: t => `Limit reached until ${t}`, stPause: t => `Paused until ${t}`,
    capFull: 'Full computer:', capFullT: 'files, terminal, web search, Drive/Canva archive.',
    capText: 'Text mode:', capTextT: 'chat and tasks as text, no files or terminal.',
    capWhy: 'These CLIs have looser sandboxes than Claude (they can read your home folder, for example), so the office gives them no tools.',
    use: 'Use', envOff: 'Turned off on the server with AI_PROVIDERS', up: n => `Move ${n} up`, down: n => `Move ${n} down`,
    cmds: 'Commands', cmdInstall: 'Install', cmdLogin: 'Sign in', geminiLogin: 'In the window that opens, choose “Sign in with Google”.',
    copy: 'Copy', copied: 'Copied', selected: 'Selected, press Ctrl+C', version: 'version',
    officeH: 'Office', company: 'Office name', companyHint: 'Shown on the wall sign, in the header and in the book.',
    boss: 'Your name', bossHint: 'This is how the staff will address you.', sign: 'Sign',
    teamH: 'Team', teamP: 'You can change the name, gender and job title. Every name must be different: the staff know each other by name.',
    hired: 'working', notHired: n => `Not hired yet (${n})`,
    name: 'Name', gender: 'Gender', female: 'Female', male: 'Male', role: 'Job title', sub: 'Subscription', auto: 'Automatic',
    now: 'now', demo: 'demo', reset: 'Reset', resetL: n => `${n}: default name, gender and job title`, orig: (n, r) => `Default: ${n}, ${r}`,
    eRequired: 'A name is required.', eName: 'Letters, spaces, hyphens and apostrophes only; 24 characters at most.', eDup: 'Another staff member has this name.',
    eRole: 'Job title must be 2–60 characters, without < > { } `.', eCompany: '40 characters at most, without < > { } `.', eGeneric: 'This field has an error.',
    fixFirst: 'Fix the fields marked in red first.',
    finH: 'Done', finP: 'After saving, the office opens with the new names.',
    sumOffice: 'Office', sumBoss: 'Boss', sumRuns: 'Who runs where', sumHiredOnly: 'Staff at work, as things stand now.',
    sumNone: 'Nobody', sumChanges: 'Changed names and job titles', sumNoChanges: 'No changes.',
    demoWarn: 'No subscription is connected: the office will open in demo mode. You can come back to settings later and check the sign-in.',
    open: 'Open the office', saving: 'Saving…', saveFail: 'Not saved. Is the server running? Try again.', saveBad: 'The server did not accept the settings: the errors are shown next to the fields.',
    loadFail: 'Settings did not load. The server is not running or not answering.', retry: 'Try again', toOffice: 'Go to the office',
    gender_f: 'female', gender_m: 'male',
  },
};
let L = 'az';
const t = (k, ...a) => { const v = T[L][k] ?? T.az[k]; return typeof v === 'function' ? v(...a) : v; };

/* ---------------- vəziyyət ---------------- */
const STEPS = ['welcome', 'subs', 'office', 'team', 'finish'];
let view = null, initial = null;
const st = { step: 0, company: '', boss: '', staff: {}, order: [], off: new Set(), strategy: 'priority', errors: {}, busy: false, msg: '' };
const P = id => view.providers.find(p => p.id === id);
const envOff = p => p.disabled && !(view.config?.providers?.disabled || []).includes(p.id);
const isOff = id => st.off.has(id) || envOff(P(id));
const cooling = p => p.cooldownUntil && p.cooldownUntil > Date.now();
const usable = id => { const p = P(id); return p.installed && p.loggedIn && !isOff(id) && !cooling(p); };
const label = id => P(id)?.label || id;

function fromView(v) {
  view = v;
  const cfg = v.config || {};
  st.company = cfg.company || ''; st.boss = cfg.boss || '';
  st.staff = {};
  for (const m of v.team) {
    const s = cfg.staff?.[m.id] || {};
    st.staff[m.id] = { name: s.name || m.original.name, role: s.role || m.original.role, gender: s.gender || m.gender || defGender(m.id), assign: m.assign || 'auto' };
  }
  const known = v.providers.map(p => p.id);
  st.order = [...(cfg.providers?.order || []), ...known].filter((x, i, a) => known.includes(x) && a.indexOf(x) === i);
  st.off = new Set(cfg.providers?.disabled || []);
  st.strategy = cfg.providers?.strategy === 'spread' ? 'spread' : 'priority';
  L = cfg.lang || (v.config ? 'az' : (navigator.language || '').toLowerCase().startsWith('az') ? 'az' : 'en');
  initial = payload();
}

// Göndəriləcək tam ayar. Ad və vəzifə əsl dəyərlə müqayisə olunur: yalnız fərqli olan yazılır.
function payload() {
  const staff = {};
  for (const m of view.team) {
    const s = st.staff[m.id], e = {}, name = s.name.replace(/\s+/g, ' ').trim(), role = s.role.replace(/\s+/g, ' ').trim();
    if (name !== m.original.name) e.name = name;
    if (role !== m.original.role) e.role = role;
    if (s.gender !== defGender(m.id)) e.gender = s.gender;
    if (Object.keys(e).length) staff[m.id] = e;
  }
  const assign = Object.fromEntries(Object.entries(st.staff).filter(([, s]) => s.assign !== 'auto').map(([id, s]) => [id, s.assign]));
  const company = st.company.trim(), boss = st.boss.trim();
  return {
    lang: L, ...(company && company !== view.defaults.company ? { company } : {}), ...(boss && boss !== view.defaults.boss ? { boss } : {}),
    staff, providers: { assign, order: [...st.order], disabled: [...st.off], strategy: st.strategy, models: { ...(view.config?.providers?.models || {}) } }, done: true,
  };
}

/* ---------------- yoxlama: açar → mesaj ---------------- */
// Sahə açarları: company, boss, <id>.name, <id>.role. Server açarları (staff.<id>.name.dup və s.) bura çevrilir.
function mapServer(keys) {
  const out = {};
  for (const k of keys) {
    if (k === 'company') out.company = t('eCompany');
    else if (k === 'boss') out.boss = t('eName');
    else {
      const m = k.match(/^staff\.([^.]+)(?:\.(name|role))?(\.dup)?$/);
      if (!m) continue;
      const f = `${m[1]}.${m[2] || 'name'}`;
      out[f] = m[3] ? t('eDup') : m[2] === 'role' ? t('eRole') : out[f] || t('eName');
    }
  }
  return out;
}
function validate() {
  const errs = mapServer(validateSetup(payload(), view.team.map(m => ({ id: m.id, name: m.original.name }))).errors);
  const byName = new Map();
  for (const m of view.team) {
    const n = st.staff[m.id].name.trim();
    if (!n) { errs[`${m.id}.name`] = t('eRequired'); continue; }
    const k = lowerAz(n); byName.set(k, [...(byName.get(k) || []), m.id]);
  }
  for (const ids of byName.values()) if (ids.length > 1) for (const id of ids) errs[`${id}.name`] = t('eDup'); // ikisini də göstər
  return errs;
}
const stepOfKey = k => (k === 'company' || k === 'boss' ? 2 : 3);
const errId = k => 'e-' + k.replace(/\./g, '-');

/* ---------------- çəkmə ---------------- */
function paintChrome() {
  document.documentElement.lang = L;
  document.title = t('title');
  $('suBrand').textContent = t('title');
  document.querySelector('.su-lang').setAttribute('aria-label', t('langGroup'));
  document.querySelectorAll('[data-lang]').forEach(b => b.setAttribute('aria-pressed', b.dataset.lang === L));
  document.querySelector('.su-steps').setAttribute('aria-label', t('stepsNav'));
  const bad = new Set(Object.keys(st.errors).map(stepOfKey));
  $('suSteps').innerHTML = t('steps').map((name, i) => `<li><button type="button" data-step="${i}"${i === st.step ? ' aria-current="step"' : ''} class="${i < st.step ? 'done' : ''}${bad.has(i) ? ' bad' : ''}">
    <span class="n" aria-hidden="true">${i + 1}</span><span class="l">${esc(name)}</span>${bad.has(i) ? `<span class="sr">, ${t('hasErr')}</span>` : ''}</button></li>`).join('');
}

function render(focus = false) {
  paintChrome();
  const main = $('suMain');
  main.innerHTML = `<p class="su-kicker small muted">${t('stepOf', st.step + 1, STEPS.length)}</p>` + ({ welcome, subs, office, team, finish })[STEPS[st.step]]();
  wire();
  paintErrors();
  if (focus) main.querySelector('h1')?.focus({ preventScroll: true });
  if (focus) window.scrollTo({ top: 0 });
}
const nav = (prev = true, next = true) => `<div class="su-nav">${prev ? `<button type="button" class="btn" data-go="-1">${icon('arrowl', 16)}${t('back')}</button>` : '<span></span>'}${next ? `<button type="button" class="btn primary" data-go="1">${t('next')}${icon('arrowr', 16)}</button>` : ''}</div>`;

function welcome() {
  return `<h1 tabindex="-1">${t('welcomeH')}</h1><p class="su-lead">${t('welcomeP')}</p>
    <div class="su-nav"><button type="button" class="btn primary" data-go="1">${t('start')}${icon('arrowr', 16)}</button>
    ${view.needsSetup ? `<button type="button" class="btn su-link" id="suSkip">${t('skipNew')}</button>` : `<a class="btn su-link" href="/">${t('skipBack')}</a>`}</div>
    <p class="su-status" id="suMsg" role="status">${esc(st.msg)}</p>`;
}

function chipFor(p) {
  if (isOff(p.id)) return `<span class="chip">${t('stOff')}</span>`;
  if (!p.installed) return `<span class="chip">${t('stNoInstall')}</span>`;
  if (!p.loggedIn) return `<span class="chip warn">${t('stNoLogin')}</span>`;
  if (cooling(p)) return `<span class="chip warn">${p.cooldownWhy === 'limit dolub' ? t('stLimit', hm(p.cooldownUntil)) : t('stPause', hm(p.cooldownUntil))}</span>`;
  return `<span class="chip ok">${icon('check', 14)}${t('stOk')}</span>`;
}
const cmd = (what, text) => `<dt>${what}</dt><dd><code>${esc(text)}</code><button type="button" class="btn sm" data-copy="${esc(text)}">${icon('copy', 16)}<span>${t('copy')}</span></button></dd>`;
function subs() {
  const any = view.providers.some(p => usable(p.id));
  const strat = (v, k) => `<label class="su-strat"><input type="radio" name="suStrat" value="${v}" data-strat${st.strategy === v ? ' checked' : ''}><span><b>${t(k)}</b><span class="small muted">${t(k + 'D')}</span></span></label>`;
  return `<h1 tabindex="-1">${t('subsH')}</h1><p class="su-lead">${t('subsP')}</p>
    <fieldset class="su-strats"><legend class="sr-only">${t('subsP')}</legend>${strat('priority', 'stratPri')}${strat('spread', 'stratSpr')}</fieldset>
    <div class="su-bar"><button type="button" class="btn" id="suRecheck">${icon('refresh', 16)}${t('recheck')}</button><span class="small muted" id="suRecheckSt" role="status"></span></div>
    ${any ? '' : `<p class="su-note warn">${t('noneOn')}</p>`}
    <ol class="su-provs">${st.order.map((id, i) => {
      const p = P(id), full = p.mode === 'computer', ready = p.installed && p.loggedIn, forced = envOff(p);
      return `<li class="su-prov${isOff(id) ? ' off' : ''}" data-p="${id}">
        <div class="su-prov-h"><span class="su-rank" aria-hidden="true">${i + 1}</span>
          <div class="su-prov-t"><h2>${esc(p.label)}</h2><span class="small muted">${esc(p.plan)}${p.version ? ` · ${t('version')} ${esc(p.version)}` : ''}</span></div>
          ${chipFor(p)}
          <div class="su-prov-a">
            <label class="check"><input type="checkbox" data-use="${id}"${isOff(id) ? '' : ' checked'}${forced ? ' disabled' : ''}> ${t('use')}</label>
            <button type="button" class="iconbtn" data-move="-1" data-id="${id}" aria-label="${esc(t('up', p.label))}"${i === 0 ? ' disabled' : ''}>${icon('chevron', 18).replace('class="ic"', 'class="ic flip"')}</button>
            <button type="button" class="iconbtn" data-move="1" data-id="${id}" aria-label="${esc(t('down', p.label))}"${i === st.order.length - 1 ? ' disabled' : ''}>${icon('chevron', 18)}</button>
          </div></div>
        ${forced ? `<p class="small muted su-indent">${t('envOff')}</p>` : ''}
        <p class="su-cap su-indent"><b>${full ? t('capFull') : t('capText')}</b> ${full ? t('capFullT') : t('capTextT')}${full ? '' : `<br><span class="small muted">${t('capWhy')}</span>`}</p>
        <details class="su-cmds su-indent"${ready ? '' : ' open'}><summary>${t('cmds')}</summary><dl>${cmd(t('cmdInstall'), p.install)}${cmd(t('cmdLogin'), p.login)}</dl>
          ${id === 'gemini' ? `<p class="small muted">${t('geminiLogin')}</p>` : ''}</details>
      </li>`;
    }).join('')}</ol>${nav()}`;
}

function office() {
  const def = view.defaults;
  return `<h1 tabindex="-1">${t('officeH')}</h1>
    <div class="su-form">
      <div class="su-f"><label for="fCompany">${t('company')}</label><input type="text" id="fCompany" data-f="company" maxlength="40" autocomplete="organization" placeholder="${esc(def.company)}" value="${esc(st.company)}" aria-describedby="hCompany ${errId('company')}">
        <p class="hint" id="hCompany">${t('companyHint')}</p><p class="su-err" id="${errId('company')}" hidden></p></div>
      <div class="su-f"><label for="fBoss">${t('boss')}</label><input type="text" id="fBoss" data-f="boss" maxlength="24" autocomplete="given-name" placeholder="${esc(def.boss)}" value="${esc(st.boss)}" aria-describedby="hBoss ${errId('boss')}">
        <p class="hint" id="hBoss">${t('bossHint')}</p><p class="su-err" id="${errId('boss')}" hidden></p></div>
      <figure class="su-sign"><figcaption class="lab">${t('sign')}</figcaption><div class="su-plaque" id="suPlaque" aria-live="polite"></div></figure>
    </div>${nav()}`;
}
const plaque = () => { const el = $('suPlaque'); if (el) el.textContent = (st.company.trim() || view.defaults.company).toUpperCase(); }; // office.js lövhəsi ilə eyni

function provOptions(id) {
  const cur = st.staff[id].assign;
  return `<option value="auto"${cur === 'auto' ? ' selected' : ''}>${t('auto')}</option>` + st.order.map(pid => {
    const p = P(pid), why = isOff(pid) ? t('stOff') : !p.installed ? t('stNoInstall') : !p.loggedIn ? t('stNoLogin') : '';
    return `<option value="${pid}"${cur === pid ? ' selected' : ''}${why && cur !== pid ? ' disabled' : ''}>${esc(p.label)}${why ? ` (${why.toLocaleLowerCase(L)})` : ''}</option>`;
  }).join('');
}
function row(m) {
  const s = st.staff[m.id], id = m.id, now = m.runsOn ? label(m.runsOn) : t('demo');
  return `<li class="su-row" data-id="${id}">
    <div class="su-row-h"><span class="small muted">${esc(t('orig', m.original.name, m.original.role))}</span>${m.hired ? `<span class="chip ok">${t('hired')}</span>` : ''}
      <span class="small muted">${t('now')}: ${esc(now)}</span>
      <button type="button" class="btn sm su-reset" data-reset="${id}" aria-label="${esc(t('resetL', m.original.name))}">${t('reset')}</button></div>
    <div class="su-fields">
      <div class="su-f"><label for="n-${id}">${t('name')}</label><input type="text" id="n-${id}" data-s="name" data-id="${id}" maxlength="24" autocomplete="off" value="${esc(s.name)}" aria-describedby="${errId(id + '.name')}"></div>
      <fieldset class="su-g"><legend>${t('gender')}</legend>
        <label><input type="radio" name="g-${id}" value="f" data-s="gender" data-id="${id}"${s.gender === 'f' ? ' checked' : ''}> ${t('female')}</label>
        <label><input type="radio" name="g-${id}" value="m" data-s="gender" data-id="${id}"${s.gender === 'm' ? ' checked' : ''}> ${t('male')}</label></fieldset>
      <div class="su-f"><label for="r-${id}">${t('role')}</label><input type="text" id="r-${id}" data-s="role" data-id="${id}" maxlength="60" autocomplete="off" value="${esc(s.role)}" aria-describedby="${errId(id + '.role')}"></div>
      <div class="su-f"><label for="p-${id}">${t('sub')}</label><select id="p-${id}" data-s="assign" data-id="${id}">${provOptions(id)}</select></div>
    </div>
    <p class="su-err" id="${errId(id + '.name')}" hidden></p><p class="su-err" id="${errId(id + '.role')}" hidden></p>
  </li>`;
}
function team() {
  const hired = view.team.filter(m => m.hired), rest = view.team.filter(m => !m.hired);
  const restBad = rest.some(m => st.errors[`${m.id}.name`] || st.errors[`${m.id}.role`]);
  return `<h1 tabindex="-1">${t('teamH')}</h1><p class="su-lead">${t('teamP')}</p>
    <ul class="su-team">${hired.map(row).join('')}</ul>
    ${rest.length ? `<details class="su-more"${restBad ? ' open' : ''}><summary>${t('notHired', rest.length)}</summary><ul class="su-team">${rest.map(row).join('')}</ul></details>` : ''}
    ${nav()}`;
}

// Kim harada işləyir: serverdəki providerOrder ilə eyni qayda (əl ilə seçilən, yoxsa qoşulanlar arasında növbə ilə).
function runsPreview() {
  const avail = st.order.filter(usable), out = Object.fromEntries(avail.map(id => [id, []]));
  if (!avail.length) return out;
  view.team.forEach((m, i) => {
    if (!m.hired) return;
    const fixed = st.staff[m.id].assign;
    out[fixed !== 'auto' && avail.includes(fixed) ? fixed : avail[i % avail.length]].push(st.staff[m.id].name.trim() || m.original.name);
  });
  return out;
}
function finish() {
  const runs = runsPreview(), any = Object.keys(runs).length;
  const changes = view.team.map(m => {
    const s = st.staff[m.id], parts = [];
    if (s.name.trim() !== m.original.name) parts.push(`${esc(m.original.name)} → <b>${esc(s.name.trim())}</b>`);
    if (s.role.trim() !== m.original.role) parts.push(esc(s.role.trim()));
    if (s.gender !== defGender(m.id)) parts.push(t('gender_' + s.gender));
    return parts.length ? `<li>${parts.length && s.name.trim() === m.original.name ? `<b>${esc(m.original.name)}</b>: ` : ''}${parts.join(', ')}</li>` : '';
  }).join('');
  return `<h1 tabindex="-1">${t('finH')}</h1><p class="su-lead">${t('finP')}</p>
    <dl class="su-sum">
      <dt>${t('sumOffice')}</dt><dd>${esc(st.company.trim() || view.defaults.company)}</dd>
      <dt>${t('sumBoss')}</dt><dd>${esc(st.boss.trim() || view.defaults.boss)}</dd>
      <dt>${t('sumRuns')}</dt><dd>${any ? `<ul>${Object.entries(runs).map(([id, names]) => `<li><b>${esc(label(id))}</b> (${P(id).mode === 'computer' ? t('capFull').replace(':', '') : t('capText').replace(':', '')}): ${names.length ? names.map(esc).join(', ') : t('sumNone')}</li>`).join('')}</ul><p class="small muted">${t('sumHiredOnly')}</p>` : `<p class="su-note warn">${t('demoWarn')}</p>`}</dd>
      <dt>${t('sumChanges')}</dt><dd>${changes ? `<ul>${changes}</ul>` : t('sumNoChanges')}</dd>
    </dl>
    <div class="su-nav"><button type="button" class="btn" data-go="-1">${icon('arrowl', 16)}${t('back')}</button><button type="button" class="btn primary" id="suSave"${st.busy ? ' disabled' : ''}>${st.busy ? t('saving') : t('open')}</button></div>
    <p class="su-status" id="suMsg" role="status">${esc(st.msg)}</p>`;
}

/* ---------------- xətalar ---------------- */
function paintErrors() {
  document.querySelectorAll('.su-err').forEach(p => {
    const k = p.id.slice(2).replace(/-(name|role)$/, '.$1'), msg = st.errors[k];
    p.hidden = !msg; p.textContent = msg || '';
    const input = document.querySelector(`[aria-describedby~="${p.id}"]`);
    if (input) { if (msg) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid'); }
  });
}
function recheckErrors() {
  const before = Object.keys(st.errors).map(stepOfKey).sort().join();
  st.errors = validate(); paintErrors();
  if (Object.keys(st.errors).map(stepOfKey).sort().join() !== before) paintChrome();
}
function focusFirstError() {
  const k = Object.keys(st.errors).sort((a, b) => stepOfKey(a) - stepOfKey(b))[0]; if (!k) return false;
  const s = stepOfKey(k);
  if (st.step !== s) { st.step = s; render(); }
  const input = document.querySelector('#suMain [aria-invalid=true]'); // səhifədəki sıra ilə birinci
  input?.closest('details')?.setAttribute('open', '');
  input?.focus(); input?.scrollIntoView({ block: 'center' });
  say(t('fixFirst'));
  return true;
}
const say = msg => { const el = $('sr'); el.textContent = ''; setTimeout(() => { el.textContent = msg; }, 40); };

/* ---------------- hadisələr ---------------- */
function go(d) {
  if (d > 0 && (STEPS[st.step] === 'office' || STEPS[st.step] === 'team')) {
    st.errors = validate();
    if (Object.keys(st.errors).some(k => stepOfKey(k) === st.step)) { paintChrome(); paintErrors(); focusFirstError(); return; }
  }
  st.step = Math.max(0, Math.min(STEPS.length - 1, st.step + d)); st.msg = '';
  render(true);
}
async function post(url, data) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data ?? {}) });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, j };
}
async function save(data) {
  st.busy = true; st.msg = t('saving'); render(); say(t('saving'));
  try {
    const { ok, status, j } = await post('/api/setup', data);
    if (ok) { location.href = '/'; return; }
    st.busy = false;
    if (status === 400 && Array.isArray(j.fields)) { st.errors = mapServer(j.fields); st.msg = t('saveBad'); render(); if (!focusFirstError()) say(st.msg); return; }
    st.msg = j.error || t('saveFail');
  } catch { st.busy = false; st.msg = t('saveFail'); }
  render(); say(st.msg); $('suSave')?.focus();
}
async function copy(btn) {
  const text = btn.dataset.copy, lab = btn.querySelector('span');
  try { await navigator.clipboard.writeText(text); lab.textContent = t('copied'); }
  catch {
    const code = btn.previousElementSibling, r = document.createRange(); r.selectNodeContents(code);
    const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r); lab.textContent = t('selected');
  }
  say(lab.textContent);
  setTimeout(() => { if (lab.isConnected) lab.textContent = t('copy'); }, 2000);
}
async function recheck(btn) {
  const out = $('suRecheckSt'); btn.disabled = true; out.textContent = t('rechecking');
  try {
    const { ok, j } = await post('/api/setup/recheck');
    if (!ok) throw new Error();
    view.providers = j.providers; view.team = j.team.map(m => ({ ...m })); // runsOn yenilənir, istifadəçinin yazdıqları st-də qalır
    render(); $('suRecheck')?.focus(); $('suRecheckSt').textContent = t('recheckDone');
  } catch { btn.disabled = false; out.textContent = t('recheckFail'); }
}
function move(id, d) {
  const i = st.order.indexOf(id), j = i + d; if (j < 0 || j >= st.order.length) return;
  [st.order[i], st.order[j]] = [st.order[j], st.order[i]];
  render();
  const again = document.querySelector(`[data-move="${d}"][data-id="${id}"]`);
  (again && !again.disabled ? again : document.querySelector(`[data-move="${-d}"][data-id="${id}"]`))?.focus();
}
function reset(id) {
  const m = view.team.find(x => x.id === id);
  Object.assign(st.staff[id], { name: m.original.name, role: m.original.role, gender: defGender(id) });
  $(`n-${id}`).value = m.original.name; $(`r-${id}`).value = m.original.role;
  document.querySelectorAll(`input[name="g-${id}"]`).forEach(r => { r.checked = r.value === st.staff[id].gender; });
  recheckErrors();
}

function wire() {
  const main = $('suMain');
  main.querySelectorAll('[data-go]').forEach(b => (b.onclick = () => go(+b.dataset.go)));
  main.querySelectorAll('[data-copy]').forEach(b => (b.onclick = () => copy(b)));
  main.querySelectorAll('[data-move]').forEach(b => (b.onclick = () => move(b.dataset.id, +b.dataset.move)));
  main.querySelectorAll('[data-reset]').forEach(b => (b.onclick = () => reset(b.dataset.reset)));
  main.querySelectorAll('[data-use]').forEach(c => (c.onchange = () => {
    if (c.checked) st.off.delete(c.dataset.use); else st.off.add(c.dataset.use);
    render(); document.querySelector(`[data-use="${c.dataset.use}"]`)?.focus();
  }));
  main.querySelectorAll('[data-f]').forEach(i => (i.oninput = () => { st[i.dataset.f] = i.value; if (i.dataset.f === 'company') plaque(); recheckErrors(); }));
  main.querySelectorAll('[data-s]').forEach(i => {
    const set = () => { st.staff[i.dataset.id][i.dataset.s] = i.value; recheckErrors(); };
    if (i.type === 'radio' || i.tagName === 'SELECT') i.onchange = set; else i.oninput = set;
  });
  main.querySelectorAll('[data-strat]').forEach(r => (r.onchange = () => { st.strategy = r.value; }));
  $('suRecheck') && ($('suRecheck').onclick = e => recheck(e.currentTarget));
  $('suSave') && ($('suSave').onclick = () => { st.errors = validate(); if (focusFirstError()) { paintChrome(); return; } save(payload()); });
  $('suSkip') && ($('suSkip').onclick = () => save(view.config ? { ...initial, lang: L } : { done: true, lang: L }));
  plaque();
}
$('suSteps').addEventListener('click', e => { const b = e.target.closest('[data-step]'); if (b) { st.step = +b.dataset.step; st.msg = ''; render(true); } });
document.querySelectorAll('[data-lang]').forEach(b => (b.onclick = () => {
  L = b.dataset.lang;
  if (!view) { load(); return; }
  if (Object.keys(st.errors).length) st.errors = validate(); // mesajlar yeni dildə
  render(); b.focus();
}));

/* ---------------- yükləmə ---------------- */
async function load() {
  const main = $('suMain');
  main.innerHTML = `<p class="empty" role="status">${t('loading')}</p>`;
  try {
    const r = await fetch('/api/setup', { cache: 'no-store' });
    if (!r.ok) throw new Error(r.status);
    fromView(await r.json());
    render();
  } catch {
    if (!view) L = (navigator.language || '').toLowerCase().startsWith('az') ? 'az' : 'en';
    paintChromeBare();
    main.innerHTML = `<h1 tabindex="-1">${t('title')}</h1><p class="su-note warn" role="alert">${t('loadFail')}</p>
      <div class="su-nav"><button type="button" class="btn primary" id="suRetry">${icon('refresh', 16)}${t('retry')}</button><a class="btn su-link" href="/?skip">${t('toOffice')}</a></div>`;
    $('suRetry').onclick = load;
  }
}
function paintChromeBare() {
  document.documentElement.lang = L; document.title = t('title'); $('suBrand').textContent = t('title');
  $('suSteps').innerHTML = '';
  document.querySelectorAll('[data-lang]').forEach(b => b.setAttribute('aria-pressed', b.dataset.lang === L));
}
load();

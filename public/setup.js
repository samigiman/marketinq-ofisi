// Ayarlar sehrbazı: abunəliklər (bir düymə ilə qoşulma), ofisin adı, şirkət haqqında, görünüş və loqo, komanda (şöbə, yeni işçilər).
// Məlumat: GET /api/setup (vəziyyət), POST /api/setup/recheck (girişləri yenidən yoxla), POST /api/setup (saxla),
// /api/setup/connect (quraşdır / daxil ol), /api/setup/logo (yüklə, bax, sil).
// POST /api/setup bütün ayarları əvəz edir: ona görə həmişə tam ayar göndərilir (profil, görünüş, yeni işçilər öz id-ləri ilə, abunəliklər).
// Yoxlama serverdəki ilə eynidir (naming.js validateSetup), xəta açarları da eynidir.
import { validateSetup, PROFILE_FIELDS, WALLS, FLOORS } from './naming.js';
import { icon, esc } from './js/util.js';

// Standart cins: js/cute.js-dəki FEMALE ilə eyni siyahı (orada three.js yüklənir, ona görə buradan import olunmur).
const FEMALE = new Set(['marketer', 'brand', 'artdir', 'junior', 'uiux', 'smm', 'smmcopy', 'strateg', 'pr', 'crm']);
const defGender = id => (FEMALE.has(id) ? 'f' : 'm');
const lowerAz = s => String(s).toLocaleLowerCase('az');
const hm = ms => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const $ = id => document.getElementById(id);
const clean = s => String(s ?? '').replace(/\s+/g, ' ').trim();
const LOGO_MAX = 1024 * 1024;
const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const DEF_ACCENT = '#1f5f4a'; // tokens.css --acc
const ACCENTS = ['#1f5f4a', '#245a8d', '#a63d2a', '#8a6512', '#1f6f78', '#3b4045'];
const INK_DARK = '#1d211f';

/* ---------------- mətnlər ---------------- */
const T = {
  az: {
    title: 'Ofisin ayarları', langGroup: 'Dil', stepsNav: 'Addımlar', loading: 'Yüklənir…',
    steps: ['Başlanğıc', 'Abunəliklər', 'Ofis', 'Şirkət', 'Görünüş', 'Komanda', 'Hazırdır'],
    stepOf: (i, n) => `Addım ${i} / ${n}`, hasErr: 'səhv var',
    back: 'Geri', next: 'Davam et',
    welcomeH: 'Ofisi özünüz üçün qurun',
    welcomeP: 'Ofisdəki işçiləri sizin öz abunəlikləriniz işlədir: Claude, ChatGPT və ya Gemini. Burada onları qoşursunuz, ofisə və şirkətinizə ad verirsiniz, görünüşü seçirsiniz və komandanı düzəldirsiniz. Bu sayt şifrə və ya açar görmür və saxlamır. Hamısını sonra bu səhifədə yenə dəyişə bilərsiniz.',
    start: 'Başla', skipNew: 'Hazırkı ayarlarla davam et', skipBack: 'Heç nə dəyişmədən ofisə qayıt',
    subsH: 'Abunəliklər',
    subsIntro: 'Abunəlik sizin Claude, ChatGPT və ya Google hesabınızdır: işçilər onunla düşünür və yazır. Qoşmaq üçün kompüterə kiçik proqram quraşdırılır, sonra brauzerdə öz hesabınızla daxil olursunuz. Giriş birbaşa həmin xidmətin səhifəsində olur: bu sayt şifrənizi görmür və saxlamır. Bir abunəlik kifayətdir.',
    subsP: 'Bir neçəsi qoşulubsa, siyahıdakı sıra üstünlükdür. Avtomatik rejimdə necə bölünsün:',
    stratPri: 'Üstünlük sırası ilə (tövsiyə)', stratPriD: 'Hamı siyahıdakı birinci qoşulu abunəlikdə işləyir, qalanları ehtiyatdır: limit dolanda iş növbətiyə keçir.',
    stratSpr: 'Bərabər bölgü', stratSprD: 'İşdə olan işçilər qoşulu abunəliklər arasında bərabər bölünür. ChatGPT və Gemini-dəkilər mətn rejimində işləyir.',
    recheck: 'Yenidən yoxla', rechecking: 'Yoxlanılır…', recheckDone: 'Yoxlanıldı', recheckFail: 'Server cavab vermədi',
    noneOn: 'Hələ heç bir abunəlik qoşulmayıb. Ofis demo rejimdə işləyəcək: işçilər gəzir və danışır, amma cavablar nümunədir. Aşağıda birini qoşun və ya sonra qayıdın: davam etmək olar.',
    stNoInstall: 'Quraşdırılmayıb', stNoLogin: 'Giriş yoxdur', stOk: 'Qoşulub', stOff: 'Söndürülüb',
    stLimit: t => `Limit dolub, ${t}-dək`, stPause: t => `Fasilə, ${t}-dək`,
    capFull: 'Tam kompüter:', capFullT: 'fayl, terminal, internet axtarışı, Drive/Canva arxivi.',
    capText: 'Mətn rejimi:', capTextT: 'söhbət və tapşırıq mətn kimi, fayl və terminal yoxdur.',
    capWhy: 'Bu proqramların qorunması Claude-unku qədər sərt deyil (məsələn, ev qovluğunu oxuya bilir), ona görə ofis onlara alət vermir.',
    use: 'İstifadə et', envOff: 'Server AI_PROVIDERS ilə söndürülüb', up: n => `${n}: sırada yuxarı`, down: n => `${n}: sırada aşağı`,
    install: 'Quraşdır', installL: n => `${n}: quraşdır`, login: 'Daxil ol', loginL: n => `${n}: daxil ol`,
    installing: 'Quraşdırılır…', installingP: 'Bir-iki dəqiqə çəkə bilər. Bu səhifəni bağlamayın.',
    loggingIn: 'Girişi gözləyir…', loginP: 'Brauzerdə pəncərə açılır: orada öz hesabınızla daxil olun. Bitirəndə bu səhifə özü yenilənəcək.',
    geminiP: 'Terminal pəncərəsi açıldı. Orada «Sign in with Google» seçin, brauzerdə girişi bitirin, sonra «Yenidən yoxla» basın.',
    geminiManual: 'Terminal proqramını açıb gemini yazın və «Sign in with Google» seçin. Sonra «Yenidən yoxla» basın.',
    noBrowser: 'Brauzer açılmadısa, bu linki açın', elapsed: s => `${s} san`,
    installedOk: n => `${n} quraşdırıldı. İndi daxil olun.`, connectedOk: n => `${n} qoşuldu.`,
    loginNotDone: 'Giriş başa çatmadı. Yenidən cəhd edin.', failed: 'Alınmadı.', retry: 'Yenidən cəhd et', retryL: n => `${n}: yenidən cəhd et`,
    hintPerm: 'Bu kompüterdə proqram quraşdırmağa icazə çatmadı. Terminal proqramını açın, bu əmri yapışdırıb Enter basın, sonra «Yenidən yoxla»:',
    hintMissing: 'Proqram tapılmadı: əvvəl quraşdırın.', hintTimeout: 'Vaxt bitdi (10 dəqiqə). Yenidən cəhd edin.',
    log: 'Texniki jurnal', manual: 'Əl ilə (texniki)', cmdInstall: 'Quraşdırma', cmdLogin: 'Giriş',
    geminiLogin: 'Açılan pəncərədə «Sign in with Google» seçin.',
    copy: 'Kopyala', copied: 'Kopyalandı', selected: 'Seçildi, Ctrl+C basın', version: 'versiya',
    officeH: 'Ofis', company: 'Ofisin adı', companyHint: 'Divardakı lövhədə, başlıqda və kitabda görünür.',
    boss: 'Sizin adınız', bossHint: 'İşçilər sizə belə müraciət edəcək.', sign: 'Lövhə',
    birjaH: 'İş birjası', birja: 'Birjanın ünvanı', birjaPh: 'https://…',
    birjaHint: 'Birja ayrı-ayrı adamların ofisləri arasında ortaq siyahıdır: işdən çıxardığınız işçini oraya göndərə, başqa ofisin çıxardığını işə götürə bilərsiniz. Hər dəfə çıxaranda soruşulur. Boş qoysanız, ofis birjaya qoşulmur.',
    birjaEnv: 'İş birjası server ayarından qoşulub (BIRJA_URL).', eBirja: 'Ünvan https:// ilə başlamalıdır və boşluqsuz yazılmalıdır.',
    sumBirja: 'İş birjası', sumBirjaOff: 'Qoşulmayıb', sumBirjaEnv: 'Server ayarından qoşulub',
    profH: 'Şirkət', profP: 'Şirkətiniz haqqında bir neçə söz yazın. İşçilər danışanda və iş görəndə buna əsaslanacaq: kimə satırsınız, necə danışırsınız, nəyə önəm verirsiniz. Hamısı istəyə görədir: boş qalsa, ofis öz hekayəsi ilə işləyir.',
    p_kind: 'Sahə', p_kindPh: 'məs. onlayn mağaza, klinika, restoran',
    p_about: 'Nə edirsiniz', p_aboutPh: 'məs. Bakıda elektronika satırıq, çatdırılma bir gündə',
    p_city: 'Şəhər', p_cityPh: 'məs. Bakı',
    p_place: 'Ofisin yeri', p_placePh: 'məs. Nərimanovda, metronun yanında, ikinci mərtəbə',
    p_story: 'Qısa tarixçə', p_storyPh: 'məs. 2019-da iki dost kiçik mağaza açdı, indi üç filial var',
    p_clients: 'Müştərilər', p_clientsPh: 'məs. 25–40 yaşlı gənc ailələr, kiçik ofislər',
    p_brand: 'Brend və ton', p_brandPh: 'məs. səmimi, qısa cümlələr, «siz» ilə müraciət, jarqon yox',
    count: (n, m) => `${n} / ${m}`,
    lookH: 'Görünüş', lookP: 'Ofisin rəngini, divarını və döşəməsini seçin, loqonuzu yükləyin. Saxlayandan sonra ofis yeni görünüşlə açılır.',
    accent: 'Əsas rəng', accentHint: 'Düymələrdə, işarələrdə və lövhədə görünür.', custom: 'Öz rənginiz', preview: 'Nümunə',
    sampleBtn: 'Tapşırıq ver', inkWhite: 'ağ yazı', inkDark: 'tünd yazı', contrast: (ink, r) => `${ink}, kontrast ${r}:1`,
    lowContrast: 'Bu rəngdə yazı zəif oxunur. Bir az tünd və ya açıq rəng seçin.',
    acc_0: 'Meşə yaşılı', acc_1: 'Göy', acc_2: 'Terrakota', acc_3: 'Xardal', acc_4: 'Firuzəyi', acc_5: 'Qrafit',
    wall: 'Divar', floor: 'Döşəmə', lookUnset: 'Seçilməsə, ofis indiki kimi qalır.',
    w_isti: 'İsti suvaq', w_ag: 'Ağ', w_kerpic: 'Kərpic', w_beton: 'Beton',
    f_palid: 'Palıd', f_qoz: 'Qoz', f_beton: 'Beton', f_kafel: 'Kafel',
    lookReset: 'Standart görünüş', lookResetDone: 'Standart görünüşə qaytarıldı',
    logo: 'Loqo', logoHint: 'PNG, JPEG və ya WebP, ən çox 1 MB. Ofisin divarında görünür. Dərhal yüklənir.',
    logoPick: 'Şəkil seç', logoChange: 'Başqa şəkil seç', logoDel: 'Sil', logoNone: 'Loqo yoxdur.', logoAlt: 'Yüklənmiş loqo',
    logoBig: 'Fayl 1 MB-dan böyükdür. Kiçik şəkil seçin.', logoType: 'Yalnız PNG, JPEG və ya WebP.',
    logoUp: 'Yüklənir…', logoOk: 'Loqo yükləndi', logoGone: 'Loqo silindi', logoFail: 'Loqo yüklənmədi',
    teamH: 'Komanda', teamP: 'Adı, cinsi, vəzifəni və şöbəni dəyişə bilərsiniz. Hamının adı fərqli olmalıdır: yazışmalarda adla tanınırlar.',
    hired: 'işdədir', notHired: n => `Hələ işə götürülməyənlər (${n})`,
    name: 'Ad', gender: 'Cins', female: 'Qadın', male: 'Kişi', role: 'Vəzifə', dept: 'Şöbə', sub: 'Abunəlik', auto: 'Avtomatik',
    now: 'indi', demo: 'demo', reset: 'Sıfırla', resetL: n => `${n}: standart ad, cins, vəzifə və şöbə`, orig: (n, r) => `Standart: ${n}, ${r}`,
    exH: 'Yeni işçi əlavə et', exRoom: n => (n ? `Ofisdə daha ${n} boş yer var.` : 'Ofisdə boş yer qalmayıb.'),
    exP: 'Yeni işçilər dərhal işə götürülmür. Saxlayandan sonra ofisdə namizədlər arasında görünürlər: Komanda → İşə götür.',
    exAdd: 'Yeni işçi əlavə et', exNew: i => `Yeni işçi ${i}`, exRemove: 'Çıxar', exRemoveL: n => `${n}: siyahıdan çıxar`,
    bio: 'Qısa tərcümeyi-hal', bioPh: 'məs. 5 il pərakəndədə işləyib, anbarı yaxşı tanıyır', skills: 'Bacarıqlar', skillsPh: 'vergüllə: çatdırılma, anbar, Excel',
    exRemoved: n => `${n} çıxarıldı`,
    eRequired: 'Ad lazımdır.', eName: 'Yalnız hərf, boşluq, defis və apostrof; ən çox 24 simvol.', eDup: 'Bu ad başqa işçidədir.',
    eRole: 'Vəzifə 2–60 simvol olmalıdır, < > { } ` olmadan.', eCompany: 'Ən çox 40 simvol, < > { } ` olmadan.', eGeneric: 'Bu sahədə səhv var.',
    eText: m => `Ən çox ${m} simvol, < > { } \` olmadan.`, eDept: 'Bu şöbə yoxdur.', eAccent: 'Rəng #rrggbb şəklində olmalıdır.',
    eCount: n => `Ən çox ${n} yeni işçi əlavə etmək olar.`, eLook: 'Siyahıdan seçin.',
    fixFirst: 'Əvvəl qırmızı ilə göstərilən sahələri düzəldin.',
    finH: 'Hazırdır', finP: 'Saxlayandan sonra ofis yeni ayarlarla açılır.',
    sumOffice: 'Ofis', sumBoss: 'Rəhbər', sumProfile: 'Şirkət', sumProfileNone: 'Doldurulmayıb: ofis öz hekayəsi ilə işləyəcək.',
    sumLook: 'Görünüş', sumStd: 'standart', sumLogo: 'Loqo', yes: 'var', no: 'yoxdur',
    sumExtra: 'Yeni işçilər', sumExtraNone: 'Yoxdur.', sumExtraNote: 'Ofisdə namizədlər arasında olacaqlar.',
    sumPlan: 'Abunəliklər', sumStrat: 'Bölgü', sumOrder: 'Sıra',
    sumRuns: 'Kim harada işləyir', sumHiredOnly: 'İşdə olanlar, indiki vəziyyətə görə.',
    sumNone: 'Heç kim', sumChanges: 'Dəyişən adlar, vəzifələr və şöbələr', sumNoChanges: 'Dəyişiklik yoxdur.',
    demoWarn: 'Heç bir abunəlik qoşulmayıb: ofis demo rejimdə açılacaq. Sonra ayarlara qayıdıb qoşa bilərsiniz.',
    open: 'Saxla və ofisi aç', saving: 'Saxlanılır…', saveFail: 'Saxlanmadı. Server işləyirmi? Yenidən cəhd edin.', saveBad: 'Server ayarları qəbul etmədi: səhvlər sahələrdə göstərilib.',
    loadFail: 'Ayarlar yüklənmədi. Server işləmir və ya cavab vermir.', toOffice: 'Ofisə keç',
    gender_f: 'qadın', gender_m: 'kişi',
  },
  en: {
    title: 'Office settings', langGroup: 'Language', stepsNav: 'Steps', loading: 'Loading…',
    steps: ['Start', 'Subscriptions', 'Office', 'Company', 'Look', 'Team', 'Done'],
    stepOf: (i, n) => `Step ${i} of ${n}`, hasErr: 'has errors',
    back: 'Back', next: 'Continue',
    welcomeH: 'Set up the office for yourself',
    welcomeP: 'The staff in this office run on your own subscriptions: Claude, ChatGPT or Gemini. Here you connect them, name the office, describe the business, choose the look and adjust the team. This site never sees or stores passwords or keys. You can change all of it later on this page.',
    start: 'Start', skipNew: 'Continue with defaults', skipBack: 'Back to the office without changes',
    subsH: 'Subscriptions',
    subsIntro: 'A subscription is your Claude, ChatGPT or Google account: the staff think and write with it. To connect one, a small program is installed on this computer, then you sign in with your own account in the browser. Sign-in happens on that service’s own page: this site never sees or stores your password. One subscription is enough.',
    subsP: 'If more than one is connected, the order of the list is the priority. In automatic mode, how should the staff be shared:',
    stratPri: 'By priority (recommended)', stratPriD: 'Everyone works on the first connected subscription in the list; the others are backups: when it hits its limit, work moves to the next.',
    stratSpr: 'Evenly', stratSprD: 'The staff at work are shared evenly between connected subscriptions. Those on ChatGPT and Gemini work in text mode.',
    recheck: 'Check again', rechecking: 'Checking…', recheckDone: 'Checked', recheckFail: 'The server did not answer',
    noneOn: 'No subscription is connected yet. The office will run in demo mode: the staff walk and talk, but the answers are samples. Connect one below or come back later: you can still continue.',
    stNoInstall: 'Not installed', stNoLogin: 'Not signed in', stOk: 'Connected', stOff: 'Turned off',
    stLimit: t => `Limit reached until ${t}`, stPause: t => `Paused until ${t}`,
    capFull: 'Full computer:', capFullT: 'files, terminal, web search, Drive/Canva archive.',
    capText: 'Text mode:', capTextT: 'chat and tasks as text, no files or terminal.',
    capWhy: 'These programs are less locked down than Claude (they can read your home folder, for example), so the office gives them no tools.',
    use: 'Use', envOff: 'Turned off on the server with AI_PROVIDERS', up: n => `Move ${n} up`, down: n => `Move ${n} down`,
    install: 'Install', installL: n => `Install ${n}`, login: 'Sign in', loginL: n => `Sign in to ${n}`,
    installing: 'Installing…', installingP: 'This can take a minute or two. Keep this page open.',
    loggingIn: 'Waiting for sign-in…', loginP: 'A browser window opens: sign in there with your own account. This page updates by itself when you finish.',
    geminiP: 'A Terminal window opened. Choose “Sign in with Google” there, finish in the browser, then press “Check again”.',
    geminiManual: 'Open the Terminal app, type gemini and choose “Sign in with Google”. Then press “Check again”.',
    noBrowser: 'If the browser did not open, open this link', elapsed: s => `${s} s`,
    installedOk: n => `${n} is installed. Now sign in.`, connectedOk: n => `${n} is connected.`,
    loginNotDone: 'Sign-in did not finish. Try again.', failed: 'It did not work.', retry: 'Try again', retryL: n => `${n}: try again`,
    hintPerm: 'This computer did not allow the install. Open the Terminal app, paste this command, press Enter, then “Check again”:',
    hintMissing: 'The program was not found: install it first.', hintTimeout: 'Timed out (10 minutes). Try again.',
    log: 'Technical log', manual: 'By hand (technical)', cmdInstall: 'Install', cmdLogin: 'Sign in',
    geminiLogin: 'In the window that opens, choose “Sign in with Google”.',
    copy: 'Copy', copied: 'Copied', selected: 'Selected, press Ctrl+C', version: 'version',
    officeH: 'Office', company: 'Office name', companyHint: 'Shown on the wall sign, in the header and in the book.',
    boss: 'Your name', bossHint: 'This is how the staff will address you.', sign: 'Sign',
    birjaH: 'Job market', birja: 'Market address', birjaPh: 'https://…',
    birjaHint: 'The job market is a shared list between offices run by different people: you can send staff you let go there and hire people other offices let go. You are asked every time you let someone go. Leave it empty to stay offline.',
    birjaEnv: 'The job market is connected in the server settings (BIRJA_URL).', eBirja: 'The address must start with https:// and have no spaces.',
    sumBirja: 'Job market', sumBirjaOff: 'Not connected', sumBirjaEnv: 'Connected in the server settings',
    profH: 'Company', profP: 'Write a few words about the business. The staff will talk and work according to it: who you sell to, how you speak, what matters to you. Everything is optional: if left empty, the office uses its own story.',
    p_kind: 'Field', p_kindPh: 'e.g. online shop, clinic, restaurant',
    p_about: 'What you do', p_aboutPh: 'e.g. we sell electronics in Baku with next-day delivery',
    p_city: 'City', p_cityPh: 'e.g. Baku',
    p_place: 'Where the office is', p_placePh: 'e.g. Narimanov, next to the metro, second floor',
    p_story: 'Short history', p_storyPh: 'e.g. two friends opened a small shop in 2019, now there are three branches',
    p_clients: 'Customers', p_clientsPh: 'e.g. young families aged 25–40, small offices',
    p_brand: 'Brand and tone', p_brandPh: 'e.g. friendly, short sentences, polite form, no jargon',
    count: (n, m) => `${n} / ${m}`,
    lookH: 'Look', lookP: 'Choose the office colour, wall and floor, and upload your logo. After saving, the office opens with the new look.',
    accent: 'Main colour', accentHint: 'Used on buttons, markers and the sign.', custom: 'Your own colour', preview: 'Preview',
    sampleBtn: 'Give a task', inkWhite: 'white text', inkDark: 'dark text', contrast: (ink, r) => `${ink}, contrast ${r}:1`,
    lowContrast: 'Text is hard to read on this colour. Pick a slightly darker or lighter one.',
    acc_0: 'Forest green', acc_1: 'Blue', acc_2: 'Terracotta', acc_3: 'Mustard', acc_4: 'Teal', acc_5: 'Graphite',
    wall: 'Wall', floor: 'Floor', lookUnset: 'If nothing is chosen, the office stays as it is.',
    w_isti: 'Warm plaster', w_ag: 'White', w_kerpic: 'Brick', w_beton: 'Concrete',
    f_palid: 'Oak', f_qoz: 'Walnut', f_beton: 'Concrete', f_kafel: 'Tile',
    lookReset: 'Default look', lookResetDone: 'Back to the default look',
    logo: 'Logo', logoHint: 'PNG, JPEG or WebP, 1 MB at most. Shown on the office wall. Uploaded right away.',
    logoPick: 'Choose image', logoChange: 'Choose another image', logoDel: 'Remove', logoNone: 'No logo.', logoAlt: 'Uploaded logo',
    logoBig: 'The file is larger than 1 MB. Choose a smaller image.', logoType: 'PNG, JPEG or WebP only.',
    logoUp: 'Uploading…', logoOk: 'Logo uploaded', logoGone: 'Logo removed', logoFail: 'The logo was not uploaded',
    teamH: 'Team', teamP: 'You can change the name, gender, job title and department. Every name must be different: the staff know each other by name.',
    hired: 'working', notHired: n => `Not hired yet (${n})`,
    name: 'Name', gender: 'Gender', female: 'Female', male: 'Male', role: 'Job title', dept: 'Department', sub: 'Subscription', auto: 'Automatic',
    now: 'now', demo: 'demo', reset: 'Reset', resetL: n => `${n}: default name, gender, job title and department`, orig: (n, r) => `Default: ${n}, ${r}`,
    exH: 'Add new staff', exRoom: n => (n ? `There ${n === 1 ? 'is' : 'are'} ${n} more free ${n === 1 ? 'seat' : 'seats'} in the office.` : 'There are no free seats left in the office.'),
    exP: 'New people are not hired automatically. After saving they appear among the candidates in the office: Team → Hire.',
    exAdd: 'Add a new person', exNew: i => `New person ${i}`, exRemove: 'Remove', exRemoveL: n => `Remove ${n} from the list`,
    bio: 'Short bio', bioPh: 'e.g. 5 years in retail, knows the warehouse well', skills: 'Skills', skillsPh: 'comma separated: delivery, warehouse, Excel',
    exRemoved: n => `${n} removed`,
    eRequired: 'A name is required.', eName: 'Letters, spaces, hyphens and apostrophes only; 24 characters at most.', eDup: 'Another staff member has this name.',
    eRole: 'Job title must be 2–60 characters, without < > { } `.', eCompany: '40 characters at most, without < > { } `.', eGeneric: 'This field has an error.',
    eText: m => `${m} characters at most, without < > { } \`.`, eDept: 'This department does not exist.', eAccent: 'The colour must look like #rrggbb.',
    eCount: n => `You can add at most ${n} new people.`, eLook: 'Choose from the list.',
    fixFirst: 'Fix the fields marked in red first.',
    finH: 'Done', finP: 'After saving, the office opens with the new settings.',
    sumOffice: 'Office', sumBoss: 'Boss', sumProfile: 'Company', sumProfileNone: 'Not filled in: the office will use its own story.',
    sumLook: 'Look', sumStd: 'default', sumLogo: 'Logo', yes: 'yes', no: 'none',
    sumExtra: 'New staff', sumExtraNone: 'None.', sumExtraNote: 'They will be among the candidates in the office.',
    sumPlan: 'Subscriptions', sumStrat: 'Sharing', sumOrder: 'Order',
    sumRuns: 'Who runs where', sumHiredOnly: 'Staff at work, as things stand now.',
    sumNone: 'Nobody', sumChanges: 'Changed names, job titles and departments', sumNoChanges: 'No changes.',
    demoWarn: 'No subscription is connected: the office will open in demo mode. You can come back to settings later and connect one.',
    open: 'Save and open the office', saving: 'Saving…', saveFail: 'Not saved. Is the server running? Try again.', saveBad: 'The server did not accept the settings: the errors are shown next to the fields.',
    loadFail: 'Settings did not load. The server is not running or not answering.', toOffice: 'Go to the office',
    gender_f: 'female', gender_m: 'male',
  },
};
let L = 'az';
const t = (k, ...a) => { const v = T[L][k] ?? T.az[k]; return typeof v === 'function' ? v(...a) : v; };

/* ---------------- vəziyyət ---------------- */
const STEPS = ['welcome', 'subs', 'office', 'company', 'look', 'team', 'finish'];
const SI = name => STEPS.indexOf(name);
const PKEYS = Object.keys(PROFILE_FIELDS);
const LONG = new Set(['about', 'story', 'clients', 'brand', 'place']); // çoxsətirli sahələr (sayğacla)
let view = null, initial = null, exSeq = 0;
const st = {
  step: 0, company: '', boss: '', birja: '', staff: {}, order: [], off: new Set(), strategy: 'priority', errors: {}, busy: false, msg: '',
  profile: {}, look: { accent: '', wall: '', floor: '' }, hasLogo: false, logoTs: 0, logoMsg: '', logoBusy: false,
  extra: [], jobs: {}, connMsg: {},
};
const P = id => view.providers.find(p => p.id === id);
const envOff = p => p.disabled && !(view.config?.providers?.disabled || []).includes(p.id);
const isOff = id => st.off.has(id) || envOff(P(id));
const cooling = p => p.cooldownUntil && p.cooldownUntil > Date.now();
const usable = id => { const p = P(id); return p.installed && p.loggedIn && !isOff(id) && !cooling(p); };
const label = id => P(id)?.label || id;
const base = () => view.team.filter(m => !m.extra);
const deptName = id => view.depts.find(d => d.id === id)?.name || id;
const deptsObj = () => Object.fromEntries(view.depts.map(d => [d.id, d]));

function fromView(v) {
  view = v;
  const cfg = v.config || {};
  st.company = cfg.company || ''; st.boss = cfg.boss || ''; st.birja = v.birja?.url || '';
  st.staff = {};
  for (const m of base()) {
    const s = cfg.staff?.[m.id] || {};
    st.staff[m.id] = { name: s.name || m.original.name, role: s.role || m.original.role, gender: s.gender || m.gender || defGender(m.id), dept: s.dept || m.original.dept, assign: m.assign || 'auto' };
  }
  const known = v.providers.map(p => p.id);
  st.order = [...(cfg.providers?.order || []), ...known].filter((x, i, a) => known.includes(x) && a.indexOf(x) === i);
  st.off = new Set(cfg.providers?.disabled || []);
  st.strategy = cfg.providers?.strategy === 'spread' ? 'spread' : 'priority';
  const pr = cfg.profile || v.profile || {};
  st.profile = Object.fromEntries(PKEYS.map(k => [k, pr[k] || '']));
  const lk = cfg.look || v.look || {};
  st.look = { accent: lk.accent || '', wall: lk.wall || '', floor: lk.floor || '' };
  st.hasLogo = !!v.hasLogo; st.logoTs = Date.now();
  st.extra = (cfg.extra || v.extra || []).map(x => ({ key: ++exSeq, id: x.id, name: x.name || '', role: x.role || '', gender: x.gender === 'm' ? 'm' : 'f', dept: x.dept || v.depts[0]?.id || '', bio: x.bio || '', skills: x.skills || '' }));
  st.jobs = v.connect || {};
  L = cfg.lang || (v.config ? 'az' : (navigator.language || '').toLowerCase().startsWith('az') ? 'az' : 'en');
  initial = payload();
  if (Object.values(st.jobs).some(j => j.status === 'running')) pollSoon();
}

// Göndəriləcək tam ayar. Ad, vəzifə, cins və şöbə əsl dəyərlə müqayisə olunur: yalnız fərqli olan yazılır.
// Profil, görünüş və yeni işçilər həmişə tam göndərilir (saxlama bütün ayarı əvəz edir).
function payload() {
  const staff = {};
  for (const m of base()) {
    const s = st.staff[m.id], e = {}, name = clean(s.name), role = clean(s.role);
    if (name !== m.original.name) e.name = name;
    if (role !== m.original.role) e.role = role;
    if (s.gender !== defGender(m.id)) e.gender = s.gender;
    if (s.dept && s.dept !== m.original.dept) e.dept = s.dept;
    if (Object.keys(e).length) staff[m.id] = e;
  }
  const assign = Object.fromEntries(Object.entries(st.staff).filter(([, s]) => s.assign !== 'auto').map(([id, s]) => [id, s.assign]));
  const company = st.company.trim(), boss = st.boss.trim();
  const profile = Object.fromEntries(PKEYS.map(k => [k, clean(st.profile[k])]).filter(([, v]) => v));
  const look = {};
  if (st.look.accent) look.accent = st.look.accent;
  if (st.look.wall) look.wall = st.look.wall;
  if (st.look.floor) look.floor = st.look.floor;
  if (st.hasLogo) look.logo = true;
  const extra = st.extra.map(x => ({ ...(x.id ? { id: x.id } : {}), name: clean(x.name), role: clean(x.role), gender: x.gender, dept: x.dept, bio: clean(x.bio), skills: clean(x.skills) }));
  return {
    lang: L, ...(company && company !== view.defaults.company ? { company } : {}), ...(boss && boss !== view.defaults.boss ? { boss } : {}),
    staff, profile, look, extra,
    // birja ünvanı server mühitindən gəlmirsə həmişə göndərilir: boş ünvan birjanı söndürür
    ...(view.birja?.fromEnv ? {} : { birja: { url: clean(st.birja) } }),
    providers: { assign, order: [...st.order], disabled: [...st.off], strategy: st.strategy, models: { ...(view.config?.providers?.models || {}) } }, done: true,
  };
}

/* ---------------- yoxlama: açar → mesaj ---------------- */
// Sahə açarları: company, boss, <id>.name|role|dept, profile.<k>, look.<k>, extra.<i>.<sahə>, extra.count.
// Server açarları (staff.<id>.name.dup, extra.0.name.dup və s.) bura çevrilir.
const exKey = (i, f) => `extra.${st.extra[i]?.key ?? i}.${f}`; // indeks → sabit açar (sətir silinəndə qarışmasın)
function mapServer(keys) {
  const out = {};
  for (const k of keys) {
    let m;
    if (k === 'company') out.company = t('eCompany');
    else if (k === 'boss') out.boss = t('eName');
    else if (k === 'birja.url') out[k] = t('eBirja');
    else if (k === 'extra.count') out['extra.count'] = t('eCount', view.room);
    else if ((m = k.match(/^profile\.(\w+)$/))) out[k] = t('eText', PROFILE_FIELDS[m[1]] || 0);
    else if ((m = k.match(/^look\.(\w+)$/))) out[k] = m[1] === 'accent' ? t('eAccent') : t('eLook');
    else if ((m = k.match(/^extra\.(\d+)\.(name|role|bio|skills)(\.dup)?$/))) {
      const f = exKey(+m[1], m[2]);
      out[f] = m[3] ? t('eDup') : m[2] === 'name' ? (clean(st.extra[+m[1]]?.name) ? t('eName') : t('eRequired')) : m[2] === 'role' ? t('eRole') : t('eText', m[2] === 'bio' ? 300 : 120);
    } else if ((m = k.match(/^staff\.([^.]+)(?:\.(name|role|dept))?(\.dup)?$/))) {
      const f = `${m[1]}.${m[2] || 'name'}`;
      out[f] = m[3] ? t('eDup') : m[2] === 'role' ? t('eRole') : m[2] === 'dept' ? t('eDept') : out[f] || t('eName');
    }
  }
  return out;
}
function validate() {
  const errs = mapServer(validateSetup(payload(), base().map(m => ({ id: m.id, name: m.original.name })), deptsObj()).errors);
  const byName = new Map();
  const note = (k, n) => { const l = lowerAz(n); byName.set(l, [...(byName.get(l) || []), k]); };
  for (const m of base()) {
    const n = st.staff[m.id].name.trim();
    if (!n) { errs[`${m.id}.name`] = t('eRequired'); continue; }
    note(`${m.id}.name`, n);
  }
  st.extra.forEach(x => { const n = x.name.trim(); if (n) note(`extra.${x.key}.name`, n); });
  for (const ks of byName.values()) if (ks.length > 1) for (const k of ks) errs[k] = t('eDup'); // hamısını göstər
  return errs;
}
function stepOfKey(k) {
  if (k === 'company' || k === 'boss' || k === 'birja.url') return SI('office');
  if (k.startsWith('profile.')) return SI('company');
  if (k.startsWith('look.')) return SI('look');
  return SI('team');
}
const errId = k => 'e-' + k.replace(/\./g, '-');
const errP = k => `<p class="su-err" id="${errId(k)}" data-k="${esc(k)}" hidden></p>`;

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

const PAGES = { welcome, subs, office, company, look, team, finish };
function render(focus = false) {
  paintChrome();
  const main = $('suMain');
  main.innerHTML = `<p class="su-kicker small muted">${t('stepOf', st.step + 1, STEPS.length)}</p>` + PAGES[STEPS[st.step]]();
  wire();
  paintErrors();
  if (focus) main.querySelector('h1')?.focus({ preventScroll: true });
  if (focus) window.scrollTo({ top: 0 });
}
// Fokusu saxlayaraq yenidən çək (qoşulma vəziyyəti dəyişəndə): eyni id-li element varsa ona, yoxsa verilən ehtiyata.
function rerender(fallback) {
  const a = document.activeElement, id = a && a !== document.body ? a.id : '';
  const inCard = a?.closest?.('[data-p]')?.dataset.p;
  render();
  const same = id && $(id);
  if (same) { same.focus({ preventScroll: true }); return; }
  if (!a || a === document.body) return;
  const fb = [fallback, inCard && `cs-${inCard}`, inCard && `cb-${inCard}`, inCard && `ph-${inCard}`].find(x => x && $(x));
  if (fb) $(fb).focus({ preventScroll: true });
}
const nav = (prev = true, next = true) => `<div class="su-nav">${prev ? `<button type="button" class="btn" data-go="-1">${icon('arrowl', 16)}${t('back')}</button>` : '<span></span>'}${next ? `<button type="button" class="btn primary" data-go="1">${t('next')}${icon('arrowr', 16)}</button>` : ''}</div>`;

function welcome() {
  return `<h1 tabindex="-1">${t('welcomeH')}</h1><p class="su-lead">${t('welcomeP')}</p>
    <div class="su-nav"><button type="button" class="btn primary" data-go="1">${t('start')}${icon('arrowr', 16)}</button>
    ${view.needsSetup ? `<button type="button" class="btn su-link" id="suSkip">${t('skipNew')}</button>` : `<a class="btn su-link" href="/">${t('skipBack')}</a>`}</div>
    <p class="su-status" id="suMsg" role="status">${esc(st.msg)}</p>`;
}

/* ---------------- abunəliklər ---------------- */
function chipFor(p) {
  if (isOff(p.id)) return `<span class="chip">${t('stOff')}</span>`;
  if (!p.installed) return `<span class="chip">${t('stNoInstall')}</span>`;
  if (!p.loggedIn) return `<span class="chip warn">${t('stNoLogin')}</span>`;
  if (cooling(p)) return `<span class="chip warn">${p.cooldownWhy === 'limit dolub' ? t('stLimit', hm(p.cooldownUntil)) : t('stPause', hm(p.cooldownUntil))}</span>`;
  return `<span class="chip ok">${icon('check', 14)}${t('stOk')}</span>`;
}
const cmdRow = (what, text) => `<dt>${what}</dt><dd><code>${esc(text)}</code><button type="button" class="btn sm" data-copy="${esc(text)}">${icon('copy', 16)}<span>${t('copy')}</span></button></dd>`;
const safeUrl = u => (typeof u === 'string' && /^https:\/\/[^\s"'<>]+$/.test(u) ? u : '');
// Serverin Azərbaycan dilindəki ipucusunu sadə sözlərə çevir. İcazə xətası: əl ilə işlədiləcək əmri ayrıca qaytar.
function hintOf(p, j) {
  const h = String(j?.hint || '');
  if (/icazə yoxdur|EACCES|permission denied/i.test(h + (j?.log || ''))) return { text: t('hintPerm'), cmd: p.install };
  if (/tapılmadı/.test(h)) return { text: t('hintMissing') };
  if (/Vaxt bitdi/.test(h)) return { text: t('hintTimeout') };
  return { text: L === 'az' && h ? h : t('failed') };
}
// Bir kartın qoşulma bölməsi: vəziyyətə görə bir əsas düymə (Quraşdır / Daxil ol) və ya mesaj.
function connBlock(p) {
  const id = p.id, j = st.jobs[id], msg = st.connMsg[id];
  if (envOff(p)) return '';
  const status = (txt, extra = '') => `<p class="su-cst" id="cs-${id}" tabindex="-1" role="status">${txt}</p>${extra}`;
  const link = j?.url && safeUrl(j.url) ? `<p class="su-clink"><a href="${esc(safeUrl(j.url))}" target="_blank" rel="noopener">${t('noBrowser')}${icon('external', 14)}</a></p>` : '';
  const btn = (action, cls = 'primary') => `<button type="button" class="btn ${cls}" id="cb-${id}" data-conn="${action}" data-id="${id}" aria-label="${esc(action === 'install' ? t('installL', p.label) : t('loginL', p.label))}">${action === 'install' ? t('install') : t('login')}</button>`;
  const note = msg ? `<p class="small su-cmsg">${esc(msg)}</p>` : '';
  if (j?.status === 'running') {
    const secs = `<span class="muted" data-since="${j.startedAt || Date.now()}"></span>`;
    return j.action === 'install'
      ? status(`<b>${t('installing')}</b> ${secs}`, `<p class="small muted su-cp">${t('installingP')}</p>`)
      : status(`<b>${t('loggingIn')}</b> ${secs}`, `<p class="small muted su-cp">${id === 'gemini' ? t('geminiP') : t('loginP')}</p>${link}`);
  }
  if (p.installed && p.loggedIn) return '';
  const relevant = j && ((j.action === 'install' && !p.installed) || (j.action === 'login' && p.installed));
  if (relevant && j.status === 'error') {
    const h = hintOf(p, j);
    return status(`<span class="su-bad">${esc(h.text)}</span>`, `${h.cmd ? `<dl class="su-cmds su-fix">${cmdRow(t('cmdInstall'), h.cmd)}</dl>` : ''}
      <div class="su-cact"><button type="button" class="btn primary" id="cb-${id}" data-conn="${j.action}" data-id="${id}" aria-label="${esc(t('retryL', p.label))}">${icon('refresh', 16)}${t('retry')}</button></div>
      ${j.log ? `<details class="su-log"><summary>${t('log')}</summary><pre>${esc(j.log.slice(-1200))}</pre></details>` : ''}${note}`);
  }
  if (relevant && j.action === 'login' && (j.status === 'manual' || (j.status === 'done' && id === 'gemini'))) {
    return status(esc(j.status === 'manual' ? t('geminiManual') : t('geminiP')), `<div class="su-cact">${btn('login', '')}</div>${note}`);
  }
  if (relevant && j.action === 'login' && j.status === 'done') return status(t('loginNotDone'), `${link}<div class="su-cact">${btn('login')}</div>${note}`);
  return `<div class="su-cact">${btn(p.installed ? 'login' : 'install')}</div>${note}`;
}
function subs() {
  const any = view.providers.some(p => usable(p.id));
  const strat = (v, k) => `<label class="su-strat"><input type="radio" name="suStrat" value="${v}" data-strat${st.strategy === v ? ' checked' : ''}><span><b>${t(k)}</b><span class="small muted">${t(k + 'D')}</span></span></label>`;
  return `<h1 tabindex="-1">${t('subsH')}</h1><p class="su-lead">${t('subsIntro')}</p>
    ${any ? '' : `<p class="su-note warn">${t('noneOn')}</p>`}
    <div class="su-bar"><button type="button" class="btn" id="suRecheck">${icon('refresh', 16)}${t('recheck')}</button><span class="small muted" id="suRecheckSt" role="status"></span></div>
    <ol class="su-provs">${st.order.map((id, i) => {
      const p = P(id), full = p.mode === 'computer', forced = envOff(p);
      return `<li class="su-prov${isOff(id) ? ' off' : ''}" data-p="${id}">
        <div class="su-prov-h"><span class="su-rank" aria-hidden="true">${i + 1}</span>
          <div class="su-prov-t"><h2 id="ph-${id}" tabindex="-1">${esc(p.label)}</h2><span class="small muted">${esc(p.plan)}${p.version ? ` · ${t('version')} ${esc(p.version)}` : ''}</span></div>
          ${chipFor(p)}
          <div class="su-prov-a">
            <label class="check"><input type="checkbox" data-use="${id}"${isOff(id) ? '' : ' checked'}${forced ? ' disabled' : ''}> ${t('use')}</label>
            <button type="button" class="iconbtn" data-move="-1" data-id="${id}" aria-label="${esc(t('up', p.label))}"${i === 0 ? ' disabled' : ''}>${icon('chevron', 18).replace('class="ic"', 'class="ic flip"')}</button>
            <button type="button" class="iconbtn" data-move="1" data-id="${id}" aria-label="${esc(t('down', p.label))}"${i === st.order.length - 1 ? ' disabled' : ''}>${icon('chevron', 18)}</button>
          </div></div>
        ${forced ? `<p class="small muted su-indent">${t('envOff')}</p>` : ''}
        <div class="su-conn su-indent">${connBlock(p)}</div>
        <p class="su-cap su-indent"><b>${full ? t('capFull') : t('capText')}</b> ${full ? t('capFullT') : t('capTextT')}${full ? '' : `<br><span class="small muted">${t('capWhy')}</span>`}</p>
        <details class="su-cmds su-indent"><summary>${t('manual')}</summary><dl>${cmdRow(t('cmdInstall'), p.install)}${cmdRow(t('cmdLogin'), p.login)}</dl>
          ${id === 'gemini' ? `<p class="small muted">${t('geminiLogin')}</p>` : ''}</details>
      </li>`;
    }).join('')}</ol>
    <h2 class="su-h2">${t('subsP')}</h2>
    <fieldset class="su-strats"><legend class="sr-only">${t('subsP')}</legend>${strat('priority', 'stratPri')}${strat('spread', 'stratSpr')}</fieldset>
    ${nav()}`;
}

/* ---------------- ofis ---------------- */
function office() {
  const def = view.defaults;
  return `<h1 tabindex="-1">${t('officeH')}</h1>
    <div class="su-form">
      <div class="su-f"><label for="fCompany">${t('company')}</label><input type="text" id="fCompany" data-f="company" maxlength="40" autocomplete="organization" placeholder="${esc(def.company)}" value="${esc(st.company)}" aria-describedby="hCompany ${errId('company')}">
        <p class="hint" id="hCompany">${t('companyHint')}</p>${errP('company')}</div>
      <div class="su-f"><label for="fBoss">${t('boss')}</label><input type="text" id="fBoss" data-f="boss" maxlength="24" autocomplete="given-name" placeholder="${esc(def.boss)}" value="${esc(st.boss)}" aria-describedby="hBoss ${errId('boss')}">
        <p class="hint" id="hBoss">${t('bossHint')}</p>${errP('boss')}</div>
      <figure class="su-sign"><figcaption class="lab">${t('sign')}</figcaption><div class="su-plaque" id="suPlaque" aria-live="polite"></div></figure>
    </div>
    <h2 class="su-h2">${t('birjaH')}</h2>
    ${view.birja?.fromEnv ? `<p class="su-lead">${t('birjaEnv')}</p>` : `<div class="su-form">
      <div class="su-f wide"><label for="fBirja">${t('birja')}</label><input type="text" id="fBirja" data-f="birja" inputmode="url" maxlength="200" autocomplete="url" spellcheck="false" placeholder="${esc(t('birjaPh'))}" value="${esc(st.birja)}" aria-describedby="hBirja ${errId('birja.url')}">
        <p class="hint" id="hBirja">${t('birjaHint')}</p>${errP('birja.url')}</div></div>`}
    ${nav()}`;
}
const plaque = () => { const el = $('suPlaque'); if (el) el.textContent = (st.company.trim() || view.defaults.company).toUpperCase(); }; // office.js lövhəsi ilə eyni

/* ---------------- şirkət ---------------- */
function company() {
  const field = k => {
    const max = PROFILE_FIELDS[k], v = st.profile[k] || '', ek = `profile.${k}`, long = LONG.has(k);
    const input = long
      ? `<textarea id="pf-${k}" data-pf="${k}" maxlength="${max}" rows="${max > 600 ? 5 : 3}" placeholder="${esc(t(`p_${k}Ph`))}" aria-describedby="pc-${k} ${errId(ek)}">${esc(v)}</textarea>`
      : `<input type="text" id="pf-${k}" data-pf="${k}" maxlength="${max}" placeholder="${esc(t(`p_${k}Ph`))}" value="${esc(v)}" aria-describedby="${errId(ek)}"${k === 'city' ? ' autocomplete="address-level2"' : ' autocomplete="off"'}>`;
    return `<div class="su-f${long ? ' wide' : ''}"><div class="su-fl"><label for="pf-${k}">${t(`p_${k}`)}</label>${long ? `<span class="su-count small muted" id="pc-${k}">${t('count', v.length, max)}</span>` : ''}</div>${input}${errP(ek)}</div>`;
  };
  return `<h1 tabindex="-1">${t('profH')}</h1><p class="su-lead">${t('profP')}</p>
    <div class="su-form">${['kind', 'city', 'about', 'place', 'story', 'clients', 'brand'].map(field).join('')}</div>${nav()}`;
}

/* ---------------- görünüş ---------------- */
const lum = hex => {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
// Rəngin üstündə hansı yazı daha yaxşı oxunur: ağ və ya tünd. Kontrast hesablanır, uydurulmur.
function inkFor(hex) {
  const w = ratio(hex, '#ffffff'), d = ratio(hex, INK_DARK);
  return w >= d ? { ink: '#ffffff', name: t('inkWhite'), r: w } : { ink: INK_DARK, name: t('inkDark'), r: d };
}
function previewHtml() {
  const acc = st.look.accent || DEF_ACCENT, k = inkFor(acc), r = Math.floor(k.r * 10) / 10;
  return `<span class="su-chipprev" style="background:${acc};color:${k.ink}">${t('sampleBtn')}</span>
    <span class="small muted">${esc(acc)} · ${t('contrast', k.name, r)}</span>${k.r < 4.5 ? `<span class="small su-bad">${t('lowContrast')}</span>` : ''}`;
}
function logoBlock() {
  return `<div class="su-logo">
      <div class="su-logobox">${st.hasLogo ? `<img src="/api/setup/logo?ts=${st.logoTs}" alt="${esc(t('logoAlt'))}" width="96" height="96">` : `<span class="small muted">${t('logoNone')}</span>`}</div>
      <div class="su-logoa">
        <span class="su-file"><input type="file" id="fLogo" accept="${LOGO_TYPES.join(',')}" class="sr-only" aria-describedby="hLogo suLogoMsg"${st.logoBusy ? ' disabled' : ''}><label for="fLogo" class="btn">${st.hasLogo ? t('logoChange') : t('logoPick')}</label></span>
        ${st.hasLogo ? `<button type="button" class="btn" id="suLogoDel"${st.logoBusy ? ' disabled' : ''}>${t('logoDel')}</button>` : ''}
      </div>
    </div>
    <p class="hint" id="hLogo">${t('logoHint')}</p><p class="small su-cmsg" id="suLogoMsg" role="status">${esc(st.logoMsg)}</p>`;
}
function look() {
  const card = (group, val, cls, lab) => `<label class="su-card"><input type="radio" name="lk-${group}" value="${val}" data-look="${group}"${st.look[group] === val ? ' checked' : ''}>
    <span class="su-sw ${cls}" aria-hidden="true"></span><span class="su-cardl">${lab}</span></label>`;
  const presetIdx = ACCENTS.indexOf(st.look.accent);
  return `<h1 tabindex="-1">${t('lookH')}</h1><p class="su-lead">${t('lookP')}</p>
    <fieldset class="su-group"><legend>${t('accent')}</legend><p class="hint" id="hAccent">${t('accentHint')}</p>
      <div class="su-accents">${ACCENTS.map((c, i) => `<label class="su-acc" title="${esc(t('acc_' + i))}"><input type="radio" name="lk-accent" value="${c}" data-accent${presetIdx === i ? ' checked' : ''}><span class="su-dot" style="background:${c}" aria-hidden="true"></span><span class="sr-only">${esc(t('acc_' + i))}</span></label>`).join('')}
        <label class="su-acc su-own"><input type="color" id="fAccent" value="${esc(st.look.accent || DEF_ACCENT)}" aria-describedby="hAccent ${errId('look.accent')}"><span class="small">${t('custom')}</span></label></div>
      <div class="su-prev" aria-live="polite"><span class="lab">${t('preview')}</span><span id="suPrev">${previewHtml()}</span></div>${errP('look.accent')}</fieldset>
    <fieldset class="su-group"><legend>${t('wall')}</legend><div class="su-cards">${WALLS.map(w => card('wall', w, 'sw-w-' + w, t('w_' + w))).join('')}</div>${errP('look.wall')}</fieldset>
    <fieldset class="su-group"><legend>${t('floor')}</legend><div class="su-cards">${FLOORS.map(f => card('floor', f, 'sw-f-' + f, t('f_' + f))).join('')}</div>${errP('look.floor')}</fieldset>
    <p class="hint su-lookreset">${t('lookUnset')} <button type="button" class="btn sm" id="suLookReset">${t('lookReset')}</button></p>
    <fieldset class="su-group"><legend>${t('logo')}</legend>${logoBlock()}</fieldset>
    ${nav()}`;
}
const paintLogo = () => { const g = $('fLogo')?.closest('fieldset'); if (g) { g.innerHTML = `<legend>${t('logo')}</legend>${logoBlock()}`; wireLogo(); } };

/* ---------------- komanda ---------------- */
function provOptions(id) {
  const cur = st.staff[id].assign;
  return `<option value="auto"${cur === 'auto' ? ' selected' : ''}>${t('auto')}</option>` + st.order.map(pid => {
    const p = P(pid), why = isOff(pid) ? t('stOff') : !p.installed ? t('stNoInstall') : !p.loggedIn ? t('stNoLogin') : '';
    return `<option value="${pid}"${cur === pid ? ' selected' : ''}${why && cur !== pid ? ' disabled' : ''}>${esc(p.label)}${why ? ` (${why.toLocaleLowerCase(L)})` : ''}</option>`;
  }).join('');
}
const deptOptions = cur => view.depts.map(d => `<option value="${esc(d.id)}"${cur === d.id ? ' selected' : ''}>${esc(d.name)}</option>`).join('');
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
      <div class="su-f"><label for="d-${id}">${t('dept')}</label><select id="d-${id}" data-s="dept" data-id="${id}" aria-describedby="${errId(id + '.dept')}">${deptOptions(s.dept)}</select></div>
      <div class="su-f"><label for="p-${id}">${t('sub')}</label><select id="p-${id}" data-s="assign" data-id="${id}">${provOptions(id)}</select></div>
    </div>
    ${errP(id + '.name')}${errP(id + '.role')}${errP(id + '.dept')}
  </li>`;
}
function exRow(x, i) {
  const k = x.key, ek = f => `extra.${k}.${f}`, title = clean(x.name) || t('exNew', i + 1);
  return `<li class="su-row su-xrow" data-x="${k}">
    <div class="su-row-h"><h3 class="su-xh" id="xh-${k}">${esc(title)}</h3>
      <button type="button" class="btn sm su-reset" data-xdel="${k}" aria-label="${esc(t('exRemoveL', title))}">${t('exRemove')}</button></div>
    <div class="su-fields su-xf">
      <div class="su-f"><label for="xn-${k}">${t('name')}</label><input type="text" id="xn-${k}" data-x="${k}" data-xf="name" maxlength="24" autocomplete="off" value="${esc(x.name)}" aria-describedby="${errId(ek('name'))}"></div>
      <fieldset class="su-g"><legend>${t('gender')}</legend>
        <label><input type="radio" name="xg-${k}" value="f" data-x="${k}" data-xf="gender"${x.gender === 'f' ? ' checked' : ''}> ${t('female')}</label>
        <label><input type="radio" name="xg-${k}" value="m" data-x="${k}" data-xf="gender"${x.gender === 'm' ? ' checked' : ''}> ${t('male')}</label></fieldset>
      <div class="su-f"><label for="xr-${k}">${t('role')}</label><input type="text" id="xr-${k}" data-x="${k}" data-xf="role" maxlength="60" autocomplete="off" value="${esc(x.role)}" aria-describedby="${errId(ek('role'))}"></div>
      <div class="su-f"><label for="xd-${k}">${t('dept')}</label><select id="xd-${k}" data-x="${k}" data-xf="dept">${deptOptions(x.dept)}</select></div>
      <div class="su-f wide"><div class="su-fl"><label for="xb-${k}">${t('bio')}</label><span class="su-count small muted" id="xbc-${k}">${t('count', x.bio.length, 300)}</span></div>
        <textarea id="xb-${k}" data-x="${k}" data-xf="bio" maxlength="300" rows="2" placeholder="${esc(t('bioPh'))}" aria-describedby="xbc-${k} ${errId(ek('bio'))}">${esc(x.bio)}</textarea></div>
      <div class="su-f wide"><label for="xs-${k}">${t('skills')}</label><input type="text" id="xs-${k}" data-x="${k}" data-xf="skills" maxlength="120" autocomplete="off" placeholder="${esc(t('skillsPh'))}" value="${esc(x.skills)}" aria-describedby="${errId(ek('skills'))}"></div>
    </div>
    ${errP(ek('name'))}${errP(ek('role'))}${errP(ek('bio'))}${errP(ek('skills'))}
  </li>`;
}
function team() {
  const all = base(), hired = all.filter(m => m.hired), rest = all.filter(m => !m.hired);
  const restBad = rest.some(m => st.errors[`${m.id}.name`] || st.errors[`${m.id}.role`] || st.errors[`${m.id}.dept`]);
  const left = Math.max(0, view.room - st.extra.length);
  return `<h1 tabindex="-1">${t('teamH')}</h1><p class="su-lead">${t('teamP')}</p>
    <ul class="su-team">${hired.map(row).join('')}</ul>
    ${rest.length ? `<details class="su-more"${restBad ? ' open' : ''}><summary>${t('notHired', rest.length)}</summary><ul class="su-team">${rest.map(row).join('')}</ul></details>` : ''}
    <section class="su-extra" aria-labelledby="exH">
      <h2 id="exH" tabindex="-1">${t('exH')}</h2>
      <p class="su-cp"><b id="exRoom">${t('exRoom', left)}</b> ${t('exP')}</p>
      ${st.extra.length ? `<ul class="su-team">${st.extra.map(exRow).join('')}</ul>` : ''}
      ${errP('extra.count')}
      <button type="button" class="btn" id="suAdd"${left ? '' : ' disabled'}>${icon('users', 16)}${t('exAdd')}</button>
    </section>
    ${nav()}`;
}

/* ---------------- yekun ---------------- */
// Kim harada işləyir: serverdəki providerOrder ilə eyni qayda (əl ilə seçilən, yoxsa qoşulanlar arasında növbə ilə).
function runsPreview() {
  const avail = st.order.filter(usable), out = Object.fromEntries(avail.map(id => [id, []]));
  if (!avail.length) return out;
  const live = view.team.filter(m => m.hired && (!m.extra || st.extra.some(x => x.id === m.id)));
  live.forEach((m, i) => {
    const fixed = st.staff[m.id]?.assign || 'auto';
    const name = m.extra ? clean(st.extra.find(x => x.id === m.id).name) || m.name : clean(st.staff[m.id].name) || m.original.name;
    out[fixed !== 'auto' && avail.includes(fixed) ? fixed : st.strategy === 'spread' ? avail[i % avail.length] : avail[0]].push(name);
  });
  return out;
}
function finish() {
  const runs = runsPreview(), any = Object.keys(runs).length;
  const changes = base().map(m => {
    const s = st.staff[m.id], parts = [];
    if (clean(s.name) !== m.original.name) parts.push(`${esc(m.original.name)} → <b>${esc(clean(s.name))}</b>`);
    if (clean(s.role) !== m.original.role) parts.push(esc(clean(s.role)));
    if (s.gender !== defGender(m.id)) parts.push(t('gender_' + s.gender));
    if (s.dept !== m.original.dept) parts.push(`${t('dept').toLocaleLowerCase(L)}: ${esc(deptName(s.dept))}`);
    return parts.length ? `<li>${clean(s.name) === m.original.name ? `<b>${esc(m.original.name)}</b>: ` : ''}${parts.join(', ')}</li>` : '';
  }).join('');
  const prof = PKEYS.filter(k => clean(st.profile[k])).map(k => { const v = clean(st.profile[k]); return `<li><b>${t('p_' + k)}:</b> ${esc(v.length > 140 ? v.slice(0, 140) + '…' : v)}</li>`; }).join('');
  const acc = st.look.accent;
  const lookLine = `<ul>
      <li><b>${t('accent')}:</b> ${acc ? `<span class="su-mini" style="background:${acc}" aria-hidden="true"></span>${esc(acc)}` : t('sumStd')}</li>
      <li><b>${t('wall')}:</b> ${st.look.wall ? t('w_' + st.look.wall) : t('sumStd')}</li>
      <li><b>${t('floor')}:</b> ${st.look.floor ? t('f_' + st.look.floor) : t('sumStd')}</li>
      <li><b>${t('sumLogo')}:</b> ${st.hasLogo ? t('yes') : t('no')}</li></ul>`;
  const ex = st.extra.map(x => `<li><b>${esc(clean(x.name))}</b>, ${esc(clean(x.role))} (${esc(deptName(x.dept))}, ${t('gender_' + x.gender)})</li>`).join('');
  const order = st.order.filter(id => !isOff(id)).map(id => `${esc(label(id))}${usable(id) ? '' : ` (${(P(id).installed ? t('stNoLogin') : t('stNoInstall')).toLocaleLowerCase(L)})`}`).join(' → ');
  return `<h1 tabindex="-1">${t('finH')}</h1><p class="su-lead">${t('finP')}</p>
    <dl class="su-sum">
      <dt>${t('sumOffice')}</dt><dd>${esc(st.company.trim() || view.defaults.company)}</dd>
      <dt>${t('sumBoss')}</dt><dd>${esc(st.boss.trim() || view.defaults.boss)}</dd>
      <dt>${t('sumProfile')}</dt><dd>${prof ? `<ul>${prof}</ul>` : t('sumProfileNone')}</dd>
      <dt>${t('sumLook')}</dt><dd>${lookLine}</dd>
      <dt>${t('sumExtra')}</dt><dd>${ex ? `<ul>${ex}</ul><p class="small muted">${t('sumExtraNote')}</p>` : t('sumExtraNone')}</dd>
      <dt>${t('sumPlan')}</dt><dd><ul><li><b>${t('sumStrat')}:</b> ${st.strategy === 'spread' ? t('stratSpr') : t('stratPri')}</li><li><b>${t('sumOrder')}:</b> ${order || t('sumNone')}</li></ul></dd>
      <dt>${t('sumRuns')}</dt><dd>${any ? `<ul>${Object.entries(runs).map(([id, names]) => `<li><b>${esc(label(id))}</b> (${P(id).mode === 'computer' ? t('capFull').replace(':', '') : t('capText').replace(':', '')}): ${names.length ? names.map(esc).join(', ') : t('sumNone')}</li>`).join('')}</ul><p class="small muted">${t('sumHiredOnly')}</p>` : `<p class="su-note warn">${t('demoWarn')}</p>`}</dd>
      <dt>${t('sumBirja')}</dt><dd>${view.birja?.fromEnv ? t('sumBirjaEnv') : clean(st.birja) ? esc(clean(st.birja)) : t('sumBirjaOff')}</dd>
      <dt>${t('sumChanges')}</dt><dd>${changes ? `<ul>${changes}</ul>` : t('sumNoChanges')}</dd>
    </dl>
    <div class="su-nav"><button type="button" class="btn" data-go="-1">${icon('arrowl', 16)}${t('back')}</button><button type="button" class="btn primary" id="suSave"${st.busy ? ' disabled' : ''}>${st.busy ? t('saving') : t('open')}</button></div>
    <p class="su-status" id="suMsg" role="status">${esc(st.msg)}</p>`;
}

/* ---------------- xətalar ---------------- */
function paintErrors() {
  document.querySelectorAll('.su-err').forEach(p => {
    const msg = st.errors[p.dataset.k];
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
  const target = document.querySelector('#suMain [aria-invalid=true]') || document.querySelector('#suMain .su-err:not([hidden])'); // səhifədəki sıra ilə birinci
  target?.closest('details')?.setAttribute('open', '');
  if (target?.classList.contains('su-err')) { target.setAttribute('tabindex', '-1'); }
  target?.focus(); target?.scrollIntoView({ block: 'center' });
  say(t('fixFirst'));
  return true;
}
const say = msg => { const el = $('sr'); el.textContent = ''; setTimeout(() => { el.textContent = msg; }, 40); };

/* ---------------- abunəliyə qoşulma ---------------- */
let pollT = null;
const jobSig = j => (j ? `${j.action}|${j.status}|${j.url || ''}|${j.hint || ''}` : '');
function pollSoon() { if (!pollT) pollT = setInterval(poll, 1500); }
function tickElapsed() {
  document.querySelectorAll('[data-since]').forEach(el => { const s = Math.max(0, Math.round((Date.now() - +el.dataset.since) / 1000)); el.textContent = `· ${t('elapsed', s)}`; });
}
async function poll() {
  let jobs;
  try { const r = await fetch('/api/setup/connect', { cache: 'no-store' }); if (!r.ok) return; jobs = await r.json(); } catch { return; }
  const prev = st.jobs, changed = [], finished = [];
  for (const id of new Set([...Object.keys(prev), ...Object.keys(jobs)])) {
    if (jobSig(prev[id]) !== jobSig(jobs[id])) changed.push(id);
    if (prev[id]?.status === 'running' && jobs[id]?.status !== 'running') finished.push(id);
  }
  st.jobs = jobs;
  if (!Object.values(jobs).some(j => j.status === 'running')) { clearInterval(pollT); pollT = null; }
  if (finished.length) await refreshProviders();
  if (changed.length || finished.length) {
    for (const id of finished) {
      const p = P(id), j = jobs[id];
      if (j.status === 'error') say(`${p.label}: ${hintOf(p, j).text}`);
      else if (p.installed && p.loggedIn) say(t('connectedOk', p.label));
      else if (j.action === 'install' && p.installed) say(t('installedOk', p.label));
    }
    if (STEPS[st.step] === 'subs') rerender();
  }
  tickElapsed();
}
// Girişləri yenidən yoxla və provayder vəziyyətini yenilə (istifadəçinin yazdıqları st-də qalır).
async function refreshProviders() {
  try {
    const { ok, j } = await post('/api/setup/recheck');
    if (!ok) return false;
    view.providers = j.providers; view.team = j.team.map(m => ({ ...m }));
    if (j.connect) st.jobs = j.connect;
    return true;
  } catch { return false; }
}
async function connect(btn) {
  const id = btn.dataset.id, action = btn.dataset.conn;
  btn.disabled = true; st.connMsg[id] = '';
  try {
    const { ok, j } = await post('/api/setup/connect', { provider: id, action });
    if (ok) { st.jobs = j; pollSoon(); }
    else st.connMsg[id] = j.error || t('failed');
  } catch { st.connMsg[id] = t('recheckFail'); }
  render();
  ($(`cs-${id}`) || $(`cb-${id}`))?.focus({ preventScroll: true });
  const j = st.jobs[id];
  if (j?.status === 'running') say(j.action === 'install' ? `${label(id)}: ${t('installing')}` : `${label(id)}: ${id === 'gemini' ? t('geminiP') : t('loginP')}`);
  else if (st.connMsg[id]) say(st.connMsg[id]);
  tickElapsed();
}

/* ---------------- loqo ---------------- */
async function uploadLogo(file) {
  if (!file) return;
  if (!LOGO_TYPES.includes(file.type)) { st.logoMsg = t('logoType'); paintLogo(); $('fLogo')?.focus(); return; }
  if (file.size > LOGO_MAX) { st.logoMsg = t('logoBig'); paintLogo(); $('fLogo')?.focus(); return; }
  st.logoBusy = true; st.logoMsg = t('logoUp'); paintLogo();
  try {
    const r = await fetch('/api/setup/logo', { method: 'POST', headers: { 'content-type': file.type }, body: file });
    const j = await r.json().catch(() => ({}));
    if (r.ok) { st.hasLogo = true; st.logoTs = Date.now(); st.logoMsg = t('logoOk'); }
    else st.logoMsg = r.status === 413 ? t('logoBig') : r.status === 415 ? t('logoType') : j.error || t('logoFail');
  } catch { st.logoMsg = t('logoFail'); }
  st.logoBusy = false; paintLogo(); $('fLogo')?.focus();
}
async function deleteLogo() {
  st.logoBusy = true; paintLogo();
  try {
    const r = await fetch('/api/setup/logo', { method: 'DELETE' });
    if (r.ok) { st.hasLogo = false; st.logoMsg = t('logoGone'); } else st.logoMsg = t('saveFail');
  } catch { st.logoMsg = t('saveFail'); }
  st.logoBusy = false; paintLogo(); $('fLogo')?.focus();
}
function wireLogo() {
  const f = $('fLogo'); if (f) f.onchange = () => { const file = f.files?.[0]; f.value = ''; uploadLogo(file); };
  const d = $('suLogoDel'); if (d) d.onclick = deleteLogo;
}

/* ---------------- hadisələr ---------------- */
function go(d) {
  const cur = STEPS[st.step];
  if (d > 0 && ['office', 'company', 'look', 'team'].includes(cur)) {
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
  if (await refreshProviders()) { render(); $('suRecheck')?.focus(); $('suRecheckSt').textContent = t('recheckDone'); say(t('recheckDone')); }
  else { btn.disabled = false; out.textContent = t('recheckFail'); }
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
  Object.assign(st.staff[id], { name: m.original.name, role: m.original.role, gender: defGender(id), dept: m.original.dept });
  $(`n-${id}`).value = m.original.name; $(`r-${id}`).value = m.original.role; $(`d-${id}`).value = m.original.dept;
  document.querySelectorAll(`input[name="g-${id}"]`).forEach(r => { r.checked = r.value === st.staff[id].gender; });
  recheckErrors();
}
function addExtra() {
  if (st.extra.length >= view.room) return;
  const k = ++exSeq;
  st.extra.push({ key: k, name: '', role: '', gender: 'f', dept: view.depts[0]?.id || '', bio: '', skills: '' });
  if (Object.keys(st.errors).length) st.errors = validate();
  render(); $(`xn-${k}`)?.focus();
  say(t('exRoom', view.room - st.extra.length));
}
function removeExtra(k) {
  const i = st.extra.findIndex(x => x.key === k); if (i < 0) return;
  const name = clean(st.extra[i].name) || t('exNew', i + 1);
  st.extra.splice(i, 1);
  if (Object.keys(st.errors).length) st.errors = validate(); // indekslər sürüşür: yenidən yoxla
  render();
  const next = st.extra[i] || st.extra[i - 1];
  (next ? $(`xn-${next.key}`) : $('suAdd'))?.focus();
  say(`${t('exRemoved', name)}. ${t('exRoom', view.room - st.extra.length)}`);
}
function setAccent(v, fromPicker = false) {
  st.look.accent = v;
  const prev = $('suPrev'); if (prev) prev.innerHTML = previewHtml();
  if (fromPicker) document.querySelectorAll('[data-accent]').forEach(r => { r.checked = r.value === v; });
  else if ($('fAccent')) $('fAccent').value = v || DEF_ACCENT;
  if (st.errors['look.accent']) recheckErrors();
}

function wire() {
  const main = $('suMain');
  main.querySelectorAll('[data-go]').forEach(b => (b.onclick = () => go(+b.dataset.go)));
  main.querySelectorAll('[data-copy]').forEach(b => (b.onclick = () => copy(b)));
  main.querySelectorAll('[data-move]').forEach(b => (b.onclick = () => move(b.dataset.id, +b.dataset.move)));
  main.querySelectorAll('[data-reset]').forEach(b => (b.onclick = () => reset(b.dataset.reset)));
  main.querySelectorAll('[data-conn]').forEach(b => (b.onclick = () => connect(b)));
  main.querySelectorAll('[data-use]').forEach(c => (c.onchange = () => {
    if (c.checked) st.off.delete(c.dataset.use); else st.off.add(c.dataset.use);
    render(); document.querySelector(`[data-use="${c.dataset.use}"]`)?.focus();
  }));
  main.querySelectorAll('[data-f]').forEach(i => (i.oninput = () => { st[i.dataset.f] = i.value; if (i.dataset.f === 'company') plaque(); recheckErrors(); }));
  main.querySelectorAll('[data-pf]').forEach(i => (i.oninput = () => {
    const k = i.dataset.pf; st.profile[k] = i.value;
    if ($(`pc-${k}`)) $(`pc-${k}`).textContent = t('count', i.value.length, PROFILE_FIELDS[k]);
    if (st.errors[`profile.${k}`]) recheckErrors();
  }));
  main.querySelectorAll('[data-s]').forEach(i => {
    const set = () => { st.staff[i.dataset.id][i.dataset.s] = i.value; recheckErrors(); };
    if (i.type === 'radio' || i.tagName === 'SELECT') i.onchange = set; else i.oninput = set;
  });
  main.querySelectorAll('[data-xf]').forEach(i => {
    const set = () => {
      const x = st.extra.find(e => e.key === +i.dataset.x); if (!x) return;
      x[i.dataset.xf] = i.value;
      if (i.dataset.xf === 'bio') $(`xbc-${x.key}`).textContent = t('count', i.value.length, 300);
      if (i.dataset.xf === 'name') {
        const title = clean(x.name) || t('exNew', st.extra.indexOf(x) + 1);
        $(`xh-${x.key}`).textContent = title;
        document.querySelector(`[data-xdel="${x.key}"]`)?.setAttribute('aria-label', t('exRemoveL', title));
      }
      recheckErrors();
    };
    if (i.type === 'radio' || i.tagName === 'SELECT') i.onchange = set; else i.oninput = set;
  });
  main.querySelectorAll('[data-xdel]').forEach(b => (b.onclick = () => removeExtra(+b.dataset.xdel)));
  main.querySelectorAll('[data-strat]').forEach(r => (r.onchange = () => { st.strategy = r.value; }));
  main.querySelectorAll('[data-accent]').forEach(r => (r.onchange = () => setAccent(r.value)));
  main.querySelectorAll('[data-look]').forEach(r => (r.onchange = () => { st.look[r.dataset.look] = r.value; }));
  $('fAccent') && ($('fAccent').oninput = e => setAccent(e.target.value.toLowerCase(), true));
  $('suLookReset') && ($('suLookReset').onclick = () => {
    st.look = { accent: '', wall: '', floor: '' };
    render(); $('suLookReset')?.focus(); say(t('lookResetDone'));
  });
  $('suAdd') && ($('suAdd').onclick = addExtra);
  $('suRecheck') && ($('suRecheck').onclick = e => recheck(e.currentTarget));
  $('suSave') && ($('suSave').onclick = () => { st.errors = validate(); if (focusFirstError()) { paintChrome(); return; } save(payload()); });
  $('suSkip') && ($('suSkip').onclick = () => save(view.config ? { ...initial, lang: L } : { done: true, lang: L }));
  wireLogo();
  plaque();
  tickElapsed();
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

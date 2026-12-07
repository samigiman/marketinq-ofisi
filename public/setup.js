// Ayarlar sehrbazı: 4 addım (şirkət, abunəlik, görünüş, komanda) və sağda canlı "ofisiniz" önizləməsi.
// İlk açılış: yalnız şirkətin adı lazımdır, 1-ci addımdan «Sonra tamamlayaram» ilə ofis açılır. Ayarı olan ofis: icmal səhifəsi, hər bölməyə birbaşa keçid.
// Drive: GET /api/setup/drive (?q=) şirkətin iş qovluğunu seçmək üçün qovluq siyahısı.
// Məlumat: GET /api/setup (vəziyyət), POST /api/setup/recheck (girişləri yenidən yoxla), POST /api/setup (saxla),
// /api/setup/connect (quraşdır / daxil ol), /api/setup/logo (yüklə, bax, sil).
// POST /api/setup bütün ayarları əvəz edir: ona görə həmişə tam ayar göndərilir (profil, görünüş, yeni işçilər öz id-ləri ilə, abunəliklər,
// işçilərin görünüşü və xasiyyəti). Sehrbazın tanımadığı sahələr köhnə ayardan olduğu kimi saxlanılır.
// Yoxlama serverdəki ilə eynidir (naming.js validateSetup), xəta açarları da eynidir.
import { validateSetup, PROFILE_FIELDS, WALLS, FLOORS, FURNITURE, CHAIRS, PLANTS, ART, LIGHT, DECOR, APPEARANCE, TRAITS, lookFor, decorFor } from './naming.js';
import { TEAM as TEAM0 } from './team.js';
import { icon as icon0, esc, hash, initials } from './js/util.js';
import { mountConnections } from './connections-ui.js';

// Standart cins: js/cute.js-dəki FEMALE ilə eyni siyahı (orada three.js yüklənir, ona görə buradan import olunmur).
const FEMALE = new Set(['marketer', 'brand', 'artdir', 'junior', 'uiux', 'smm', 'smmcopy', 'strateg', 'pr', 'crm']);
const defGender = id => (FEMALE.has(id) ? 'f' : 'm');
// Geyim rəngi: js/agents.js-dəki topColor ilə eyni (ayarda seçilməyibsə).
const TOPS = ['#4a5a6a', '#6b4e3d', '#3f5a4a', '#8a6f4e', '#2f3640', '#7a3e33', '#b9ab95', '#55606e', '#9a8a6a', '#dcd5c8', '#5c4a5e', '#46606a'];
const TOP_OVERRIDE = { cmo: '#2b2f36', account: '#e4ddd0', artdir: '#2a2a2a', video: '#5d6b4f', composer: '#4a3b33', junior: '#c9b8a3' };
const topColor = id => TOP_OVERRIDE[id] || TOPS[hash(id + 'top') % TOPS.length];
const lowerAz = s => String(s).toLocaleLowerCase('az');
const hm = ms => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const $ = id => document.getElementById(id);
const clean = s => String(s ?? '').replace(/\s+/g, ' ').trim();
const LOGO_MAX = 1024 * 1024;
const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const DEF_ACCENT = '#1f5f4a'; // tokens.css --acc
const ACCENTS = ['#1f5f4a', '#245a8d', '#a63d2a', '#8a6512', '#1f6f78', '#3b4045'];
const INK_DARK = '#1d211f';
// js/office.js ilə eyni rənglər: masa çaları
const DESK = { tebii: ['#a07a55', '#8f6c4c'], tund: ['#4a3426', '#3b2b20'], ag: ['#ece6da', '#e4dccb'], qara: ['#2e2f31', '#232425'] };
const CHAIR = { yasil: '#3f6b57', boz: '#7f858a', goy: '#36546b', qirmizi: '#a63d2a', bej: '#cdbfa6', qara: '#2b2e33' };
const PLANT_N = { az: 1, orta: 2, cox: 4 };
const DESK_MIX = ['#9a7650', '#8f6c4c', '#e4dccb', '#b7c8bd'];
// Hazır interyer üslubları: bir kliklə divar, döşəmə, mebel və rəng
const STYLES = [
  { id: 'studio', wall: 'isti', floor: 'travertin', furniture: 'tund', accent: '#1f5f4a', chairs: 'yasil', plants: 'orta', art: 'afisa', light: 'isti' },
  { id: 'minimal', wall: 'ag', floor: 'kafel', furniture: 'ag', accent: '#3b4045', chairs: 'boz', plants: 'az', art: 'sade', light: 'neytral' },
  { id: 'loft', wall: 'kerpic', floor: 'qoz', furniture: 'tund', accent: '#8a6512', chairs: 'qara', plants: 'orta', art: 'afisa', light: 'isti' },
  { id: 'industrial', wall: 'beton', floor: 'beton', furniture: 'tund', accent: '#1f6f78', chairs: 'boz', plants: 'az', art: 'yox', light: 'soyuq' },
  { id: 'yasil', wall: 'yasil', floor: 'palid', furniture: 'tebii', accent: '#1f5f4a', chairs: 'bej', plants: 'cox', art: 'sade', light: 'neytral' },
  { id: 'tund', wall: 'tund', floor: 'tund-taxta', furniture: 'qara', accent: '#8a6512', chairs: 'qara', plants: 'az', art: 'afisa', light: 'isti' },
  { id: 'skandi', wall: 'ag', floor: 'ag-taxta', furniture: 'ag', accent: '#245a8d', chairs: 'bej', plants: 'cox', art: 'sade', light: 'soyuq' },
  { id: 'deniz', wall: 'goy', floor: 'ag-taxta', furniture: 'tebii', accent: '#245a8d', chairs: 'goy', plants: 'orta', art: 'afisa', light: 'neytral' },
];
const STYLE_KEYS = ['wall', 'floor', 'furniture', 'accent', 'chairs', 'plants', 'art', 'light'];
// Görünüş açarları: siyahıdan seçilənlər (rəng və loqo ayrıca). Mətn açarının ön şəkilçisi: t('w_isti'), t('c_boz') və s.
const LOOK_LISTS = { wall: WALLS, floor: FLOORS, furniture: FURNITURE, chairs: CHAIRS, plants: PLANTS, art: ART, light: LIGHT, decor: DECOR };
const LOOK_PRE = { wall: 'w_', floor: 'f_', furniture: 'm_', chairs: 'c_', plants: 'pl_', art: 'ar_', light: 'li_', decor: 'dc_' };
const LOOK_SET = ['accent', ...Object.keys(LOOK_LISTS)];
const LOOK_KEYS = Object.keys(APPEARANCE);

// util.js-də olmayan bir neçə ikon (eyni üslub: 24 px, 1.5 xətt)
const MORE = {
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5M12 3v12"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.09-3.09a2 2 0 0 0-2.82 0L6 21"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  shuffle: '<path d="M2 18h1.4c1.3 0 2.5-.6 3.3-1.7l6.1-8.6c.7-1.1 2-1.7 3.3-1.7H22"/><path d="m18 2 4 4-4 4"/><path d="M2 6h1.9c1.5 0 2.9.9 3.6 2.2"/><path d="M22 18h-5.9c-1.3 0-2.6-.7-3.3-1.8l-.5-.8"/><path d="m18 14 4 4-4 4"/>',
  chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
};
const icon = (name, size = 18) => (MORE[name]
  ? `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${MORE[name]}</svg>`
  : icon0(name, size));

/* ---------------- mətnlər ---------------- */
const T = {
  az: {
    title: 'Ofisin ayarları', langGroup: 'Dil', stepsNav: 'Addımlar', loading: 'Yüklənir…', skipLink: 'Əsas hissəyə keç',
    steps: ['Şirkət', 'Abunəlik', 'Görünüş', 'Komanda'],
    stepOf: (i, n) => `Addım ${i} / ${n}`, hasErr: 'səhv var', toOffice: 'Ofisə qayıt', accounts: 'Hesablar',
    back: 'Geri', nextTo: s => `Növbəti: ${s}`, saveNow: 'Saxla və ofisi aç',
    hero: 'Şirkətinizin adını yazın və ofisi açın.', heroNote: 'Qalan hər şeyin hazır ayarı var: istədiyiniz vaxt bu səhifədə tamamlayarsınız.',
    onlyName: 'yalnız şirkətin adı lazımdır', optional: 'istəyə görə',
    later: 'Sonra tamamlayaram, ofisi aç', laterNeed: 'Şirkətin adını yazın: ondan sonra ofisi dərhal aça bilərsiniz.',
    laterOk: 'Qalan addımlar istəyə görədir. İndi açsanız, ofis hazır ayarlarla açılır; hamısını sonra Ayarlardan dəyişmək olar.',
    homeLead: 'Nəyi dəyişmək istəyirsiniz? Bölməni açın, dəyişin və saxlayın.', homeEdit: 'Dəyiş', homeEditL: s => `${s}: dəyiş`, allSettings: 'Bütün ayarlar',
    homeNoDrive: 'Drive qovluğu seçilməyib', homeDrive: n => `Drive qovluğu: ${n}`, homeNoSub: 'Abunəlik qoşulmayıb: demo rejim', homeDirty: 'Saxlanmamış dəyişiklik var.',
    moreN: n => (n ? `${n} sahə dolub` : 'boşdur'),
    drvH: 'Şirkətin iş qovluğu (Google Drive)', drvP: 'İşçilər şirkətinizin sənədlərinə buradan baxır, hazır işləri də bura göndərir.',
    drvPick: 'Drive-dan qovluq seç', drvLoading: 'Qovluqlar axtarılır…', drvLoadingP: 'Bir dəqiqəyə qədər çəkə bilər. Gözləmək istəməsəniz, ləğv edin: qalan ayarlar işləyir.',
    drvCancel: 'Ləğv et', drvCancelled: 'Axtarış ləğv edildi', drvSearch: 'Qovluğun adı ilə axtar', drvSearchPh: 'məs. Marketinq', drvFind: 'Axtar',
    drvList: 'Qovluqlar', drvDemo: 'nümunə', drvEmpty: 'Qovluq tapılmadı. Başqa adla axtarın.', drvFound: n => `${n} qovluq tapıldı`,
    drvChoose: 'Seç', drvChooseL: n => `${n}: bu qovluğu seç`, drvChosen: n => `Seçildi: ${n}`, drvChange: 'Dəyiş', drvRemove: 'Sil', drvRemoved: 'Qovluq silindi',
    drvAuto: 'Hər tapşırıqda əvvəl bu qovluğa baxılsın', drvClose: 'Bağla', drvFail: 'Drive cavab vermədi. Yenidən cəhd edin.', eDrive: 'Bu qovluq qəbul olunmadı. Başqasını seçin.',
    // 1. şirkət
    coH: 'Şirkətiniz', company: 'Şirkətin adı', companyPh: 'Şirkətinizin adı, məs. Microsoft',
    companyHint: 'Ofisin divarındakı lövhədə və başlıqda görünür.', companyDef: n => `Boş qalsa: ${n}.`,
    logo: 'Loqo', logoDrop: 'Loqonu bura atın', logoOr: 'və ya', logoPick: 'Fayl seçin', logoChange: 'Başqa fayl seçin',
    logoHint: 'PNG, JPEG və ya WebP, 1 MB-a qədər. Divarda adın yanında görünür.',
    logoDel: 'Loqonu sil', logoAlt: 'Şirkətin loqosu',
    logoBig: 'Fayl 1 MB-dan böyükdür. Kiçik şəkil seçin.', logoType: 'Yalnız PNG, JPEG və ya WebP.',
    logoUp: 'Yüklənir…', logoOk: 'Loqo yükləndi', logoGone: 'Loqo silindi', logoFail: 'Loqo yüklənmədi',
    kindH: 'Nə ilə məşğulsunuz?', kinds: ['Marketinq agentliyi', 'Onlayn mağaza', 'Texnologiya', 'Restoran', 'Klinika'], kindOther: 'Digər',
    kindOtherL: 'Sahəni yazın', kindOtherPh: 'məs. mebel istehsalı',
    boss: 'Sizə necə müraciət etsinlər?', bossHint: 'İşçilər sizi belə çağıracaq.',
    more: 'Şirkət haqqında ətraflı', moreHint: 'İstəyə görə. İşçilər danışanda və iş görəndə buna əsaslanır. Boş qalsa, ofis öz hekayəsi ilə işləyir.',
    p_about: 'Nə edirsiniz', p_aboutPh: 'məs. Bakıda elektronika satırıq, çatdırılma bir gündə',
    p_city: 'Şəhər', p_cityPh: 'məs. Bakı',
    p_place: 'Ofisin yeri', p_placePh: 'məs. Nərimanovda, metronun yanında, ikinci mərtəbə',
    p_story: 'Qısa tarixçə', p_storyPh: 'məs. 2019-da iki dost kiçik mağaza açdı, indi üç filial var',
    p_clients: 'Müştərilər', p_clientsPh: 'məs. 25–40 yaşlı gənc ailələr, kiçik ofislər',
    p_brand: 'Brend və ton', p_brandPh: 'məs. səmimi, qısa cümlələr, «siz» ilə müraciət',
    p_kind: 'Sahə', count: (n, m) => `${n} / ${m}`,
    // 2. abunəlik
    aiH: 'Abunəliyinizi qoşun',
    aiLead: 'Komanda sizin Claude, ChatGPT və ya Gemini abunəliyinizlə işləyir. Biri kifayətdir. Giriş həmin xidmətin öz səhifəsində olur: bu sayt şifrənizi görmür və saxlamır.',
    noneOn: 'Hələ heç biri qoşulmayıb. Aşağıdakı düymə ilə başlayın. Qoşmasanız, ofis demo rejimdə açılır: işçilər gəzir və danışır, amma cavablar nümunədir.',
    aiOk: n => `${n} qoşulub. Komanda işə hazırdır.`, aiRec: 'Buradan başlayın', aiOthers: n => `Başqa abunəliklər (${n})`,
    recheck: 'Yenidən yoxla', rechecking: 'Yoxlanılır…', recheckDone: 'Yoxlanıldı', recheckFail: 'Server cavab vermədi',
    stNoInstall: 'Qoşulmayıb', stNoLogin: 'Giriş lazımdır', stOk: 'Qoşulub', stOff: 'Söndürülüb',
    stLimit: t => `Limit dolub, ${t}-dək`, stPause: t => `Fasilə, ${t}-dək`,
    capFull: 'Tam iş yeri: fayllar, internet axtarışı, Google Drive.', capText: 'Mətn rejimi: söhbət və tapşırıqlar mətn kimi.',
    capWhy: 'Bu proqramların qorunması Claude-unku qədər sərt deyil, ona görə ofis onlara fayl və terminal vermir.',
    envOff: 'Server ayarında söndürülüb (AI_PROVIDERS).',
    install: 'Quraşdır', installL: n => `${n}: quraşdır`, login: 'Daxil ol', loginL: n => `${n}: daxil ol`,
    installing: 'Quraşdırılır…', installingP: 'Bir-iki dəqiqə çəkə bilər. Səhifəni bağlamayın.',
    loggingIn: 'Girişi gözləyir…', loginP: 'Brauzerdə pəncərə açılır: öz hesabınızla daxil olun. Bitirəndə bu səhifə özü yenilənəcək.',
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
    route: 'Kim hansı abunəlikdə işləsin',
    ikH: 'Şəkil üçün açar (istəyə görə)',
    ikP: 'ChatGPT abunəliyi qoşuludursa, şəkillər onunla yaradılır. Daha keyfiyyətli nəticə üçün OpenAI və ya Gemini API açarı yazmaq olar (ödənişlidir). Açar yalnız bu kompüterdə saxlanır.',
    ikSet: 'Yazılıb', ikNone: 'Yoxdur', ikEnv: 'Mühit dəyişənindən gəlir', ikLabel: n => `${n} API açarı`, ikPh: 'API açarı',
    ikSave: 'Saxla', ikSaveL: n => `${n} açarını saxla`, ikDel: 'Sil', ikDelL: n => `${n} açarını sil`,
    ikEmpty: 'Açarı yazın.', ikSaved: n => `${n} açarı saxlanıldı.`, ikDeleted: n => `${n} açarı silindi.`, ikFail: 'Saxlanmadı. Server işləyirmi?',
    routeP: 'Bir neçəsi qoşulubsa, siyahıdakı sıra üstünlükdür. Avtomatik rejimdə iş necə bölünsün:',
    stratPri: 'Üstünlük sırası ilə (tövsiyə)', stratPriD: 'Hamı birinci qoşulu abunəlikdə işləyir, qalanları ehtiyatdır: limit dolanda iş növbətiyə keçir.',
    stratSpr: 'Bərabər bölgü', stratSprD: 'İşdə olanlar qoşulu abunəliklər arasında bərabər bölünür.',
    use: 'İstifadə et', up: n => `${n}: sırada yuxarı`, down: n => `${n}: sırada aşağı`,
    runs: 'İndi kim harada işləyəcək', runsNone: 'Heç kim', runsDemo: 'Qoşulu abunəlik yoxdur: hamı demo rejimdədir.',
    // 3. görünüş
    lookH: 'Ofisin görünüşü', lookLead: 'Hazır üslubu seçin. İstəsəniz, aşağıdakı bölmələrdə hər hissəni ayrıca dəyişin. Önizləmədə dərhal görünür.',
    styleH: 'Hazır üslublar', style_studio: 'İsti studiya', style_minimal: 'Ağ minimal', style_loft: 'Loft kərpic', style_industrial: 'Beton sənaye',
    style_yasil: 'Yaşıl ofis', style_tund: 'Tünd studiya', style_skandi: 'Skandinav ağ', style_deniz: 'Dəniz göyü',
    styleD_studio: 'İsti suvaq, travertin və qoz', styleD_minimal: 'Ağ divar, kafel, boz stullar', styleD_loft: 'Kərpic, qoz, qara stullar', styleD_industrial: 'Beton, soyuq işıq, afişasız',
    styleD_yasil: 'Yaşıl divar, çox bitki', styleD_tund: 'Tünd divar, qara mebel', styleD_skandi: 'Ağ taxta, bej stullar, çox bitki', styleD_deniz: 'Göy divar, ağ taxta',
    gWalls: 'Divar və döşəmə', gFurn: 'Mebel', gGreen: 'Bitki və divar', gLight: 'İşıq', gDecor: 'Bayram bəzəyi', gBrand: 'Loqo və rəng', sumStd: 'standart', sumLogo: 'loqo var',
    accent: 'Əsas rəng', accentHint: 'Afişalarda və işarələrdə görünür. Stul rəngi seçilməyibsə, önizləmədə stullar da bu rəngdədir.', custom: 'Öz rənginiz',
    acc_0: 'Meşə yaşılı', acc_1: 'Göy', acc_2: 'Terrakota', acc_3: 'Xardal', acc_4: 'Firuzəyi', acc_5: 'Qrafit',
    contrast: (ink, r) => `${ink} yazı ilə kontrast ${r}:1`, inkWhite: 'ağ', inkDark: 'tünd',
    lowContrast: 'Bu rəngdə yazı zəif oxunur. Bir az tünd və ya açıq rəng seçin.',
    wall: 'Divar', floor: 'Döşəmə', furniture: 'Masalar', chairs: 'Stullar', plants: 'Bitkilər', art: 'Divardakı şəkillər', light: 'İşığın tonu', decor: 'Bayram bəzəyi',
    w_isti: 'İsti suvaq', w_ag: 'Ağ', w_kerpic: 'Kərpic', w_beton: 'Beton', w_yasil: 'Yaşıl', w_goy: 'Göy', w_tund: 'Tünd',
    f_travertin: 'Travertin', f_palid: 'Palıd', f_qoz: 'Qoz', f_beton: 'Beton', f_kafel: 'Kafel', 'f_ag-taxta': 'Ağ taxta', 'f_tund-taxta': 'Tünd taxta',
    m_tebii: 'Təbii taxta', m_tund: 'Tünd taxta', m_ag: 'Ağ', m_qara: 'Qara',
    c_yasil: 'Yaşıl', c_boz: 'Boz', c_goy: 'Göy', c_qirmizi: 'Qırmızı', c_bej: 'Bej', c_qara: 'Qara',
    pl_az: 'Az', pl_orta: 'Orta', pl_cox: 'Çox', ar_afisa: 'Afişalar', ar_sade: 'Sadə çərçivələr', ar_yox: 'Yoxdur',
    li_isti: 'İsti', li_neytral: 'Neytral', li_soyuq: 'Soyuq',
    dc_: 'Yoxdur', dc_auto: 'Təqvimə görə', 'dc_yeni-il': 'Yeni il', dc_novruz: 'Novruz', 'dc_ad-gunu': 'Ad günü',
    decorAutoHint: 'Təqvimə görə: Yeni il və Novruz vaxtı özü bəzənir.', pvDecor: n => `Bayram bəzəyi: ${n}`, pvDecorOff: 'indi bayram vaxtı deyil',
    lookReset: 'Standart görünüşə qaytar', lookResetDone: 'Standart görünüşə qaytarıldı', lookUnset: 'Seçilməyən hissə ofisdə indiki kimi qalır.',
    // 4. komanda
    teamH: 'Komandanız', teamLead: 'Sətrə basın: ad, vəzifə, şəhər, yaş, görünüş və xasiyyət açılır. Adlar təkrarlanmamalıdır: işçilər bir-birini adla tanıyır.',
    city: 'Şəhər', age: 'Yaş', agePh: 'məs. 30', cityPh: 'məs. Gəncə', aboutL: 'Haqqında',
    aboutPhStd: 'Hazır tərcümeyi-halı qalır. Dəyişmək üçün yazın.', aboutPhNew: (c, r) => `Boş qalsa: «${c} komandasında ${r} işləyir.»`,
    renamedHint: 'Adı dəyişdiniz: şəhəri və qısa məlumatı yazın, yoxsa neytral qalacaq.',
    eCity: 'Yalnız hərf, ən çox 40 simvol.', eAge: 'Yaş 18 ilə 75 arasında olmalıdır.',
    hiredH: n => `İşdə olanlar (${n})`, notHired: n => `Hələ işə götürülməyənlər (${n})`,
    name: 'Ad', gender: 'Cins', female: 'Qadın', male: 'Kişi', role: 'Vəzifə', dept: 'Şöbə', sub: 'Abunəlik', auto: 'Avtomatik',
    now: 'İndi', demo: 'demo', reset: 'Sıfırla', resetL: n => `${n}: standart ad, cins, vəzifə, şöbə, məlumat və görünüş`, orig: (n, r) => `Standart: ${n}, ${r}`,
    hiredChip: 'işdədir', candChip: 'namizəd',
    charH: 'Görünüş və xasiyyət', moreCard: 'Ətraflı',
    skin: 'Dəri', hair: 'Saç rəngi', hstyle: 'Saç düzümü', accs: 'Aksesuar', top: 'Geyim rəngi',
    st_short: 'Qısa', st_long: 'Uzun', st_bun: 'Topuz', st_curly: 'Buruq', st_cap: 'Papaq',
    ac_: 'Yoxdur', ac_glasses: 'Eynək', ac_headphones: 'Qulaqlıq', ac_beret: 'Beret', ac_tie: 'Qalstuk',
    tone: i => `Ton ${i}`, hairs: ['Qara', 'Tünd qəhvəyi', 'Qəhvəyi', 'Şabalıdı', 'Sarı', 'Çal'],
    tops: ['Yaşıl', 'Göy', 'Kərpici', 'Xardal', 'Bənövşəyi', 'Qrafit', 'Qırmızı', 'Krem'],
    traitsH: 'Xasiyyət', traitsHint: n => `3-ə qədər seçin. Seçilib: ${n} / 3.`, traitsMax: 'Ən çox 3 xasiyyət seçmək olar.',
    random: 'Təsadüfi görünüş', randomL: n => `${n}: təsadüfi görünüş`, randomDone: n => `${n}: yeni görünüş`,
    exH: 'Yeni işçilər', exRoom: n => (n ? `Daha ${n} boş iş yeri var.` : 'Boş iş yeri qalmayıb.'),
    exP: 'Yeni işçilər saxlayandan sonra ofisdə namizədlər arasında görünür: Komanda → İşə götür.',
    exAdd: 'Yeni işçi', exNew: i => `Yeni işçi ${i}`, exRemove: 'Çıxar', exRemoveL: n => `${n}: siyahıdan çıxar`, exRemoved: n => `${n} çıxarıldı`,
    bio: 'Qısa tərcümeyi-hal', bioPh: 'məs. 5 il pərakəndədə işləyib, anbarı yaxşı tanıyır', skills: 'Bacarıqlar', skillsPh: 'vergüllə: çatdırılma, anbar, Excel',
    adv: 'Əlavə ayarlar', birja: 'İş birjasının ünvanı', birjaPh: 'https://…',
    birjaHint: 'Birja ayrı-ayrı ofislər arasında ortaq siyahıdır: çıxardığınız işçini oraya göndərə, başqa ofisin çıxardığını işə götürə bilərsiniz. Boş qoysanız, ofis birjaya qoşulmur.',
    eBirja: 'Ünvan https:// ilə başlamalıdır və boşluqsuz yazılmalıdır.',
    open: 'Ofisi aç', saving: 'Saxlanılır…', saveFail: 'Saxlanmadı. Server işləyirmi? Yenidən cəhd edin.', saveBad: 'Server ayarları qəbul etmədi: səhvlər sahələrdə göstərilib.',
    loadFail: 'Ayarlar yüklənmədi. Server işləmir və ya cavab vermir.', openOffice: 'Ofisə keç',
    // xətalar
    eRequired: 'Ad lazımdır.', eName: 'Yalnız hərf, boşluq, defis və apostrof; ən çox 24 simvol.', eDup: 'Bu ad başqa işçidədir.',
    eRole: 'Vəzifə 2–60 simvol olmalıdır, < > { } ` olmadan.', eCompany: 'Ən çox 40 simvol, < > { } ` olmadan.',
    eText: m => `Ən çox ${m} simvol, < > { } \` olmadan.`, eDept: 'Bu şöbə yoxdur.', eAccent: 'Rəng #rrggbb şəklində olmalıdır.',
    eCount: n => `Ən çox ${n} yeni işçi əlavə etmək olar.`, eLook: 'Siyahıdan seçin.', eTraits: 'Ən çox 3 xasiyyət.',
    fixFirst: 'Əvvəl qırmızı ilə göstərilən sahələri düzəldin.',
    // önizləmə
    pvH: 'Ofisiniz', pvLive: 'Dəyişdikcə yenilənir',
    pvTeam: (n, x) => `İşdə ${n} nəfər${x ? `, ${x} yeni namizəd` : ''}`,
    pvSubs: 'Abunəlik', pvDemo: 'Demo rejim: abunəlik qoşulana qədər cavablar nümunədir.',
    pvBoss: n => `Rəhbər: ${n}`, pvReady: 'Hazırdır',
    pvSum: 'Yekun', pvSumSubs: 'Abunəlik', pvSumLook: 'Görünüş', pvSumNew: 'Yeni işçilər', pvStd: 'standart', pvNone: 'yoxdur',
    pvTeamSr: names => `Komanda: ${names}`,
    gender_f: 'qadın', gender_m: 'kişi',
  },
  en: {
    title: 'Office settings', langGroup: 'Language', stepsNav: 'Steps', loading: 'Loading…', skipLink: 'Skip to main content',
    steps: ['Company', 'Subscription', 'Look', 'Team'],
    stepOf: (i, n) => `Step ${i} of ${n}`, hasErr: 'has errors', toOffice: 'Back to the office', accounts: 'Accounts',
    back: 'Back', nextTo: s => `Next: ${s}`, saveNow: 'Save and open the office',
    hero: 'Type your company name and open the office.', heroNote: 'Everything else has a ready default: finish it on this page whenever you like.',
    onlyName: 'only the company name is needed', optional: 'optional',
    later: 'Finish later, open the office', laterNeed: 'Type the company name: after that you can open the office right away.',
    laterOk: 'The other steps are optional. If you open now, the office starts with ready defaults; you can change everything later in Settings.',
    homeLead: 'What would you like to change? Open a section, edit it and save.', homeEdit: 'Edit', homeEditL: s => `Edit: ${s}`, allSettings: 'All settings',
    homeNoDrive: 'No Drive folder chosen', homeDrive: n => `Drive folder: ${n}`, homeNoSub: 'No subscription connected: demo mode', homeDirty: 'There are unsaved changes.',
    moreN: n => (n ? `${n} ${n === 1 ? 'field' : 'fields'} filled` : 'empty'),
    drvH: 'Company work folder (Google Drive)', drvP: 'The staff read your company documents here and send finished work to it.',
    drvPick: 'Choose a folder from Drive', drvLoading: 'Looking for folders…', drvLoadingP: 'This can take up to a minute. If you would rather not wait, cancel: the rest of the settings still work.',
    drvCancel: 'Cancel', drvCancelled: 'Search cancelled', drvSearch: 'Search by folder name', drvSearchPh: 'e.g. Marketing', drvFind: 'Search',
    drvList: 'Folders', drvDemo: 'sample', drvEmpty: 'No folder found. Try another name.', drvFound: n => `${n} ${n === 1 ? 'folder' : 'folders'} found`,
    drvChoose: 'Choose', drvChooseL: n => `Choose the folder ${n}`, drvChosen: n => `Chosen: ${n}`, drvChange: 'Change', drvRemove: 'Remove', drvRemoved: 'Folder removed',
    drvAuto: 'Look in this folder first on every task', drvClose: 'Close', drvFail: 'Drive did not answer. Try again.', eDrive: 'This folder was not accepted. Choose another one.',
    coH: 'The company', company: 'Company name', companyPh: 'Company name, e.g. Microsoft',
    companyHint: 'Shown on the office wall sign and in the header.', companyDef: n => `If empty: ${n}.`,
    logo: 'Logo', logoDrop: 'Drop your logo here', logoOr: 'or', logoPick: 'Choose a file', logoChange: 'Choose another file',
    logoHint: 'PNG, JPEG or WebP, up to 1 MB. Shown on the wall next to the name.',
    logoDel: 'Remove logo', logoAlt: 'Company logo',
    logoBig: 'The file is larger than 1 MB. Choose a smaller image.', logoType: 'PNG, JPEG or WebP only.',
    logoUp: 'Uploading…', logoOk: 'Logo uploaded', logoGone: 'Logo removed', logoFail: 'The logo was not uploaded',
    kindH: 'What does the company do?', kinds: ['Marketing agency', 'Online shop', 'Technology', 'Restaurant', 'Clinic'], kindOther: 'Other',
    kindOtherL: 'Type your field', kindOtherPh: 'e.g. furniture making',
    boss: 'What should the staff call you?', bossHint: 'This is how the staff will address you.',
    more: 'More about the company', moreHint: 'Optional. The staff talk and work according to it. If left empty, the office uses its own story.',
    p_about: 'What you do', p_aboutPh: 'e.g. we sell electronics in Baku with next-day delivery',
    p_city: 'City', p_cityPh: 'e.g. Baku',
    p_place: 'Where the office is', p_placePh: 'e.g. Narimanov, next to the metro, second floor',
    p_story: 'Short history', p_storyPh: 'e.g. two friends opened a small shop in 2019, now there are three branches',
    p_clients: 'Customers', p_clientsPh: 'e.g. young families aged 25–40, small offices',
    p_brand: 'Brand and tone', p_brandPh: 'e.g. friendly, short sentences, polite form',
    p_kind: 'Field', count: (n, m) => `${n} / ${m}`,
    aiH: 'Connect your subscription',
    aiLead: 'The team works on your own Claude, ChatGPT or Gemini subscription. One is enough. Sign-in happens on that service’s own page: this site never sees or stores your password.',
    noneOn: 'None is connected yet. Start with the button below. If you skip this, the office opens in demo mode: the staff walk and talk, but the answers are samples.',
    aiOk: n => `${n} is connected. The team is ready to work.`, aiRec: 'Start here', aiOthers: n => `Other subscriptions (${n})`,
    recheck: 'Check again', rechecking: 'Checking…', recheckDone: 'Checked', recheckFail: 'The server did not answer',
    stNoInstall: 'Not connected', stNoLogin: 'Sign-in needed', stOk: 'Connected', stOff: 'Turned off',
    stLimit: t => `Limit reached until ${t}`, stPause: t => `Paused until ${t}`,
    capFull: 'Full workspace: files, web search, Google Drive.', capText: 'Text mode: chat and tasks as text.',
    capWhy: 'These programs are less locked down than Claude, so the office gives them no files or terminal.',
    envOff: 'Turned off in the server settings (AI_PROVIDERS).',
    install: 'Install', installL: n => `Install ${n}`, login: 'Sign in', loginL: n => `Sign in to ${n}`,
    installing: 'Installing…', installingP: 'This can take a minute or two. Keep this page open.',
    loggingIn: 'Waiting for sign-in…', loginP: 'A browser window opens: sign in with your own account. This page updates by itself when you finish.',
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
    route: 'Who works on which subscription',
    ikH: 'Image key (optional)',
    ikP: 'If a ChatGPT subscription is connected, images are made with it. For higher quality you can add an OpenAI or Gemini API key (paid). The key is stored only on this computer.',
    ikSet: 'Saved', ikNone: 'None', ikEnv: 'Set by environment variable', ikLabel: n => `${n} API key`, ikPh: 'API key',
    ikSave: 'Save', ikSaveL: n => `Save the ${n} key`, ikDel: 'Remove', ikDelL: n => `Remove the ${n} key`,
    ikEmpty: 'Enter the key.', ikSaved: n => `${n} key saved.`, ikDeleted: n => `${n} key removed.`, ikFail: 'Not saved. Is the server running?',
    routeP: 'If more than one is connected, the list order is the priority. In automatic mode, how should work be shared:',
    stratPri: 'By priority (recommended)', stratPriD: 'Everyone works on the first connected subscription; the others are backups: when it hits its limit, work moves to the next.',
    stratSpr: 'Evenly', stratSprD: 'The staff at work are shared evenly between connected subscriptions.',
    use: 'Use', up: n => `Move ${n} up`, down: n => `Move ${n} down`,
    runs: 'Who will work where', runsNone: 'Nobody', runsDemo: 'No subscription is connected: everyone is in demo mode.',
    lookH: 'Office look', lookLead: 'Pick a ready style. If you like, change any part on its own in the sections below. The preview updates right away.',
    styleH: 'Ready styles', style_studio: 'Warm studio', style_minimal: 'White minimal', style_loft: 'Brick loft', style_industrial: 'Concrete industrial',
    style_yasil: 'Green office', style_tund: 'Dark studio', style_skandi: 'Scandinavian white', style_deniz: 'Sea blue',
    styleD_studio: 'Warm plaster, travertine and walnut', styleD_minimal: 'White wall, tile, grey chairs', styleD_loft: 'Brick, walnut, black chairs', styleD_industrial: 'Concrete, cool light, no posters',
    styleD_yasil: 'Green wall, many plants', styleD_tund: 'Dark wall, black furniture', styleD_skandi: 'White wood, beige chairs, many plants', styleD_deniz: 'Blue wall, white wood',
    gWalls: 'Wall and floor', gFurn: 'Furniture', gGreen: 'Plants and wall art', gLight: 'Light', gDecor: 'Holiday decor', gBrand: 'Logo and colour', sumStd: 'default', sumLogo: 'logo added',
    accent: 'Main colour', accentHint: 'Used on posters and markers. If no chair colour is chosen, the chairs in the preview use it too.', custom: 'Your own colour',
    acc_0: 'Forest green', acc_1: 'Blue', acc_2: 'Terracotta', acc_3: 'Mustard', acc_4: 'Teal', acc_5: 'Graphite',
    contrast: (ink, r) => `Contrast with ${ink} text ${r}:1`, inkWhite: 'white', inkDark: 'dark',
    lowContrast: 'Text is hard to read on this colour. Pick a slightly darker or lighter one.',
    wall: 'Wall', floor: 'Floor', furniture: 'Desks', chairs: 'Chairs', plants: 'Plants', art: 'Wall art', light: 'Light tone', decor: 'Holiday decor',
    w_isti: 'Warm plaster', w_ag: 'White', w_kerpic: 'Brick', w_beton: 'Concrete', w_yasil: 'Green', w_goy: 'Blue', w_tund: 'Dark',
    f_travertin: 'Travertine', f_palid: 'Oak', f_qoz: 'Walnut', f_beton: 'Concrete', f_kafel: 'Tile', 'f_ag-taxta': 'White wood', 'f_tund-taxta': 'Dark wood',
    m_tebii: 'Natural wood', m_tund: 'Dark wood', m_ag: 'White', m_qara: 'Black',
    c_yasil: 'Green', c_boz: 'Grey', c_goy: 'Blue', c_qirmizi: 'Red', c_bej: 'Beige', c_qara: 'Black',
    pl_az: 'Few', pl_orta: 'Some', pl_cox: 'Many', ar_afisa: 'Posters', ar_sade: 'Plain frames', ar_yox: 'None',
    li_isti: 'Warm', li_neytral: 'Neutral', li_soyuq: 'Cool',
    dc_: 'None', dc_auto: 'By the calendar', 'dc_yeni-il': 'New Year', dc_novruz: 'Novruz', 'dc_ad-gunu': 'Birthday',
    decorAutoHint: 'By the calendar: the office decorates itself for New Year and Novruz.', pvDecor: n => `Holiday decor: ${n}`, pvDecorOff: 'no holiday right now',
    lookReset: 'Back to the default look', lookResetDone: 'Back to the default look', lookUnset: 'Anything not chosen stays as it is in the office.',
    teamH: 'Your team', teamLead: 'Press a row to open the name, job title, city, age, look and character. Names must be different: the staff know each other by name.',
    city: 'City', age: 'Age', agePh: 'e.g. 30', cityPh: 'e.g. Ganja', aboutL: 'About',
    aboutPhStd: 'The ready-made bio stays. Type here to change it.', aboutPhNew: (c, r) => `If empty: “Works as ${r} in the ${c} team.”`,
    renamedHint: 'You changed the name: add the city and a short note, otherwise they stay neutral.',
    eCity: 'Letters only, 40 characters at most.', eAge: 'Age must be between 18 and 75.',
    hiredH: n => `At work (${n})`, notHired: n => `Not hired yet (${n})`,
    name: 'Name', gender: 'Gender', female: 'Female', male: 'Male', role: 'Job title', dept: 'Department', sub: 'Subscription', auto: 'Automatic',
    now: 'Now', demo: 'demo', reset: 'Reset', resetL: n => `${n}: default name, gender, job title, department, details and look`, orig: (n, r) => `Default: ${n}, ${r}`,
    hiredChip: 'at work', candChip: 'candidate',
    charH: 'Look and character', moreCard: 'More',
    skin: 'Skin', hair: 'Hair colour', hstyle: 'Hairstyle', accs: 'Accessory', top: 'Clothes colour',
    st_short: 'Short', st_long: 'Long', st_bun: 'Bun', st_curly: 'Curly', st_cap: 'Cap',
    ac_: 'None', ac_glasses: 'Glasses', ac_headphones: 'Headphones', ac_beret: 'Beret', ac_tie: 'Tie',
    tone: i => `Tone ${i}`, hairs: ['Black', 'Dark brown', 'Brown', 'Auburn', 'Blond', 'Grey'],
    tops: ['Green', 'Blue', 'Brick', 'Mustard', 'Purple', 'Graphite', 'Red', 'Cream'],
    traitsH: 'Character', traitsHint: n => `Choose up to 3. Selected: ${n} of 3.`, traitsMax: 'You can choose at most 3 traits.',
    random: 'Random look', randomL: n => `Random look for ${n}`, randomDone: n => `${n}: new look`,
    exH: 'New staff', exRoom: n => (n ? `${n} more free ${n === 1 ? 'seat' : 'seats'}.` : 'No free seats left.'),
    exP: 'After saving, new people appear among the candidates in the office: Team → Hire.',
    exAdd: 'New person', exNew: i => `New person ${i}`, exRemove: 'Remove', exRemoveL: n => `Remove ${n} from the list`, exRemoved: n => `${n} removed`,
    bio: 'Short bio', bioPh: 'e.g. 5 years in retail, knows the warehouse well', skills: 'Skills', skillsPh: 'comma separated: delivery, warehouse, Excel',
    adv: 'More settings', birja: 'Job market address', birjaPh: 'https://…',
    birjaHint: 'The job market is a shared list between offices: you can send staff you let go there and hire people other offices let go. Leave it empty to stay offline.',
    eBirja: 'The address must start with https:// and have no spaces.',
    open: 'Open the office', saving: 'Saving…', saveFail: 'Not saved. Is the server running? Try again.', saveBad: 'The server did not accept the settings: the errors are shown next to the fields.',
    loadFail: 'Settings did not load. The server is not running or not answering.', openOffice: 'Go to the office',
    eRequired: 'A name is required.', eName: 'Letters, spaces, hyphens and apostrophes only; 24 characters at most.', eDup: 'Another staff member has this name.',
    eRole: 'Job title must be 2–60 characters, without < > { } `.', eCompany: '40 characters at most, without < > { } `.',
    eText: m => `${m} characters at most, without < > { } \`.`, eDept: 'This department does not exist.', eAccent: 'The colour must look like #rrggbb.',
    eCount: n => `You can add at most ${n} new people.`, eLook: 'Choose from the list.', eTraits: 'At most 3 traits.',
    fixFirst: 'Fix the fields marked in red first.',
    pvH: 'Your office', pvLive: 'Updates as you go',
    pvTeam: (n, x) => `${n} at work${x ? `, ${x} new ${x === 1 ? 'candidate' : 'candidates'}` : ''}`,
    pvSubs: 'Subscription', pvDemo: 'Demo mode: answers are samples until a subscription is connected.',
    pvBoss: n => `Boss: ${n}`, pvReady: 'Ready',
    pvSum: 'Summary', pvSumSubs: 'Subscription', pvSumLook: 'Look', pvSumNew: 'New staff', pvStd: 'default', pvNone: 'none',
    pvTeamSr: names => `Team: ${names}`,
    gender_f: 'female', gender_m: 'male',
  },
};
let L = 'az';
const t = (k, ...a) => { const v = T[L][k] ?? T.az[k]; return typeof v === 'function' ? v(...a) : v; };

/* ---------------- vəziyyət ---------------- */
const STEPS = ['company', 'ai', 'look', 'team'];
const SI = name => STEPS.indexOf(name);
const PKEYS = Object.keys(PROFILE_FIELDS);
const MORE_KEYS = ['about', 'city', 'place', 'story', 'clients', 'brand'];
const LONG = new Set(['about', 'story', 'clients', 'brand', 'place']); // çoxsətirli sahələr (sayğacla)
const STAFF_OWN = ['name', 'role', 'gender', 'dept', 'look', 'traits', 'about']; // sehrbazın idarə etdiyi işçi sahələri
const EXTRA_OWN = ['id', 'name', 'role', 'gender', 'dept', 'bio', 'skills', 'look', 'traits', 'city', 'age'];
const LOOK_OWN = [...LOOK_SET, 'logo'];
const noLook = () => Object.fromEntries(LOOK_SET.map(k => [k, '']));
let view = null, exSeq = 0, initial = null;
const st = {
  step: 0, home: false, panel: '', seen: new Set(), company: '', boss: '', birja: '', staff: {}, order: [], off: new Set(), strategy: 'priority', errors: {}, busy: false, msg: '',
  profile: {}, kindOther: false, look: noLook(), lookKeep: {},
  drive: null, drv: { state: 'idle', list: [], demo: false, error: '', q: '', since: 0 }, // Drive qovluğu: seçilən və seçim pəncərəsinin vəziyyəti
  hasLogo: false, logoSrc: '', logoMsg: '', logoBusy: false,
  extra: [], jobs: {}, connMsg: {}, open: {}, ikMsg: {},
};
const P = id => view.providers.find(p => p.id === id);
const envOff = p => p.disabled && !(view.config?.providers?.disabled || []).includes(p.id);
const isOff = id => st.off.has(id) || envOff(P(id));
const cooling = p => p.cooldownUntil && p.cooldownUntil > Date.now();
const usable = id => { const p = P(id); return p.installed && p.loggedIn && !isOff(id) && !cooling(p); };
const label = id => P(id)?.label || id;
const base = () => view.team.filter(m => !m.extra);
const deptsObj = () => Object.fromEntries(view.depts.map(d => [d.id, d]));
const omit = (o, keys) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => !keys.includes(k)));
const okLook = lk => Object.fromEntries(Object.entries(lk || {}).filter(([k, v]) => LOOK_KEYS.includes(k) && APPEARANCE[k].includes(v)));
const okTraits = tr => (Array.isArray(tr) ? [...new Set(tr)].filter(k => TRAITS[k]).slice(0, 3) : []);

function fromView(v) {
  view = v;
  const cfg = v.config || {};
  st.company = cfg.company || ''; st.boss = cfg.boss || ''; st.birja = v.birja?.url || '';
  st.staff = {};
  for (const m of base()) {
    const s = cfg.staff?.[m.id] || {};
    st.staff[m.id] = {
      name: s.name || m.original.name, role: s.role || m.original.role, gender: s.gender || m.gender || defGender(m.id), dept: s.dept || m.original.dept,
      assign: m.assign || 'auto', lk: okLook(s.look), traits: okTraits(s.traits), keep: omit(s, STAFF_OWN),
      city: s.about?.city || '', age: s.about?.age ? String(s.about.age) : '', bio: s.about?.bio || '', wasRenamed: !!s.name && s.name !== m.original.name,
    };
  }
  const known = v.providers.map(p => p.id);
  st.order = [...(cfg.providers?.order || []), ...known].filter((x, i, a) => known.includes(x) && a.indexOf(x) === i);
  st.off = new Set(cfg.providers?.disabled || []);
  st.strategy = cfg.providers?.strategy === 'spread' ? 'spread' : 'priority';
  const pr = cfg.profile || v.profile || {};
  st.profile = Object.fromEntries(PKEYS.map(k => [k, pr[k] || '']));
  st.kindOther = !!st.profile.kind && kindIndex(st.profile.kind) < 0;
  const lk = cfg.look || v.look || {};
  st.look = Object.fromEntries(LOOK_SET.map(k => [k, (k === 'accent' ? lk.accent : LOOK_LISTS[k].includes(lk[k]) && lk[k]) || '']));
  const dr = cfg.drive || v.drive;
  st.drive = dr?.folderId ? { folderId: dr.folderId, folderName: dr.folderName || '', auto: dr.auto === true } : null;
  st.lookKeep = omit(lk, LOOK_OWN);
  st.hasLogo = !!v.hasLogo;
  st.extra = (cfg.extra || v.extra || []).map(x => ({
    key: ++exSeq, id: x.id, name: x.name || '', role: x.role || '', gender: x.gender === 'm' ? 'm' : 'f', dept: x.dept || v.depts[0]?.id || '',
    bio: x.bio || '', skills: x.skills || '', city: x.city || '', age: x.age ? String(x.age) : '', lk: okLook(x.look), traits: okTraits(x.traits), keep: omit(x, EXTRA_OWN),
  }));
  st.home = !v.needsSetup;
  st.jobs = v.connect || {};
  L = cfg.lang || (v.config ? 'az' : (navigator.language || '').toLowerCase().startsWith('az') ? 'az' : 'en');
  initial = payload();
  if (Object.values(st.jobs).some(j => j.status === 'running')) pollSoon();
}
const kindIndex = k => { const l = lowerAz(clean(k)); return [T.az.kinds, T.en.kinds].map(a => a.findIndex(x => lowerAz(x) === l)).find(i => i >= 0) ?? -1; };

// İşçinin öz məlumatı (şəhər, yaş, haqqında): yalnız dolu sahələr. Yaş rəqəm deyilsə olduğu kimi gedir ki, yoxlama səhvi göstərsin.
function aboutOf(o) {
  const city = clean(o.city), age = clean(o.age), bio = clean(o.bio);
  return { ...(city ? { city } : {}), ...(age ? { age: /^\d+$/.test(age) ? +age : age } : {}), ...(bio ? { bio } : {}) };
}
// Şəhər / yaş / haqqında səhvi: server bir açar qaytarır (…about), hansı sahənin səhv olduğunu burada ayırırıq.
function aboutErrs(out, pre, o, bioMax) {
  const c = clean(o.city), g = clean(o.age), b = clean(o.bio), n = Object.keys(out).length;
  if (c && (c.length > 40 || !/^[\p{L}][\p{L} .'-]*$/u.test(c))) out[pre + 'city'] = t('eCity');
  if (g && !(/^\d+$/.test(g) && +g >= 18 && +g <= 75)) out[pre + 'age'] = t('eAge');
  if (bioMax && b && (b.length > bioMax || /[<>{}`]/.test(b))) out[pre + 'bio'] = t('eText', bioMax);
  if (Object.keys(out).length === n) out[pre + 'city'] = t('eCity');
}
// Göndəriləcək tam ayar. Ad, vəzifə, cins və şöbə əsl dəyərlə müqayisə olunur: yalnız fərqli olan yazılır.
// Profil, görünüş və yeni işçilər həmişə tam göndərilir (saxlama bütün ayarı əvəz edir).
function payload() {
  const staff = {};
  for (const m of base()) {
    const s = st.staff[m.id], e = { ...s.keep }, name = clean(s.name), role = clean(s.role);
    if (name !== m.original.name) e.name = name;
    if (role !== m.original.role) e.role = role;
    if (s.gender !== defGender(m.id)) e.gender = s.gender;
    if (s.dept && s.dept !== m.original.dept) e.dept = s.dept;
    if (Object.keys(s.lk).length) e.look = { ...s.lk };
    if (s.traits.length) e.traits = [...s.traits];
    const about = aboutOf(s); if (Object.keys(about).length) e.about = about;
    if (Object.keys(e).length) staff[m.id] = e;
  }
  const assign = Object.fromEntries(Object.entries(st.staff).filter(([, s]) => s.assign !== 'auto').map(([id, s]) => [id, s.assign]));
  const company = st.company.trim(), boss = st.boss.trim();
  const profile = Object.fromEntries(PKEYS.map(k => [k, clean(st.profile[k])]).filter(([, v]) => v));
  const look = { ...st.lookKeep };
  for (const k of LOOK_SET) if (st.look[k]) look[k] = st.look[k];
  if (st.hasLogo) look.logo = true;
  const extra = st.extra.map(x => ({
    ...(x.keep || {}), ...(x.id ? { id: x.id } : {}), name: clean(x.name), role: clean(x.role), gender: x.gender, dept: x.dept, bio: clean(x.bio), skills: clean(x.skills),
    ...omit(aboutOf(x), ['bio']),
    ...(Object.keys(x.lk).length ? { look: { ...x.lk } } : {}), ...(x.traits.length ? { traits: [...x.traits] } : {}),
  }));
  return {
    lang: L, ...(company && company !== view.defaults.company ? { company } : {}), ...(boss && boss !== view.defaults.boss ? { boss } : {}),
    staff, profile, look, extra,
    ...(st.drive?.folderId ? { drive: { folderId: st.drive.folderId, folderName: st.drive.folderName, ...(st.drive.auto ? { auto: true } : {}) } } : {}),
    // birja ünvanı server mühitindən gəlmirsə həmişə göndərilir: boş ünvan birjanı söndürür
    ...(view.birja?.fromEnv ? {} : { birja: { url: clean(st.birja) } }),
    providers: { assign, order: [...st.order], disabled: [...st.off], strategy: st.strategy, models: { ...(view.config?.providers?.models || {}) } }, done: true,
  };
}

/* ---------------- yoxlama: açar → mesaj ---------------- */
// Sahə açarları: company, boss, birja.url, <id>.name|role|dept|look|traits, profile.<k>, look.<k>, extra.<key>.<sahə>, extra.count.
// Server açarları (staff.<id>.name.dup, extra.0.name.dup və s.) bura çevrilir.
const exKey = (i, f) => `extra.${st.extra[i]?.key ?? i}.${f}`; // indeks → sabit açar (sətir silinəndə qarışmasın)
function mapServer(keys) {
  const out = {};
  for (const k of keys) {
    let m;
    if (k === 'company') out.company = t('eCompany');
    else if (k === 'boss') out.boss = t('eName');
    else if (k === 'birja.url') out[k] = t('eBirja');
    else if (k === 'drive') out.drive = t('eDrive');
    else if ((m = k.match(/^staff\.([^.]+)\.about$/)) && st.staff[m[1]]) aboutErrs(out, `${m[1]}.`, st.staff[m[1]], 400);
    else if ((m = k.match(/^extra\.(\d+)\.about$/)) && st.extra[+m[1]]) aboutErrs(out, `extra.${st.extra[+m[1]].key}.`, st.extra[+m[1]], 0);
    else if (k === 'extra.count') out['extra.count'] = t('eCount', view.room);
    else if ((m = k.match(/^profile\.(\w+)$/))) out[k] = t('eText', PROFILE_FIELDS[m[1]] || 0);
    else if ((m = k.match(/^look\.(\w+)$/))) out[k] = m[1] === 'accent' ? t('eAccent') : t('eLook');
    else if ((m = k.match(/^extra\.(\d+)\.(name|role|bio|skills|look|traits)(\.dup)?$/))) {
      const f = exKey(+m[1], m[2]);
      out[f] = m[3] ? t('eDup') : m[2] === 'name' ? (clean(st.extra[+m[1]]?.name) ? t('eName') : t('eRequired'))
        : m[2] === 'role' ? t('eRole') : m[2] === 'look' ? t('eLook') : m[2] === 'traits' ? t('eTraits') : t('eText', m[2] === 'bio' ? 300 : 120);
    } else if ((m = k.match(/^staff\.([^.]+)(?:\.(name|role|dept|look|traits))?(\.dup)?$/))) {
      const f = `${m[1]}.${m[2] || 'name'}`;
      out[f] = m[3] ? t('eDup') : m[2] === 'role' ? t('eRole') : m[2] === 'dept' ? t('eDept') : m[2] === 'look' ? t('eLook') : m[2] === 'traits' ? t('eTraits') : out[f] || t('eName');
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
  if (k === 'company' || k === 'boss' || k === 'drive' || k.startsWith('profile.')) return SI('company');
  if (k.startsWith('look.')) return SI('look');
  return SI('team'); // işçilər, yeni işçilər, birja (Əlavə ayarlar komanda addımındadır)
}
const errId = k => 'e-' + k.replace(/[.:]/g, '-');
const errP = k => `<p class="su-err" id="${errId(k)}" data-k="${esc(k)}" hidden></p>`;
const hasErr = prefix => Object.keys(st.errors).some(k => k.startsWith(prefix));

/* ---------------- ortaq hissələr ---------------- */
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
// Açılan bölmə: açıq olub-olmaması st.open-da saxlanılır (yenidən çəkiləndə bağlanmasın), səhv varsa açıq olur.
const disc = (key, summary, body, { cls = '', force = false, sumCls = '' } = {}) =>
  `<details class="su-disc ${cls}" data-open="${esc(key)}"${st.open[key] || force ? ' open' : ''}><summary class="${sumCls}">${icon('chevron', 16)}<span>${summary}</span></summary><div class="su-disc-b">${body}</div></details>`;

// İşçinin görünüşü: standart (team.js və ya yeni işçi üçün lookFor) + ayarda seçilənlər.
const who = pk => (pk.startsWith('x-') ? st.extra.find(x => x.key === +pk.slice(2)) : st.staff[pk]);
function effLook(pk) {
  const o = who(pk); if (!o) return null;
  const def = pk.startsWith('x-') ? lookFor(o.id || `new${o.key}`, o.gender) : (TEAM0.find(m => m.id === pk)?.look || lookFor(pk, o.gender));
  const lk = { skin: def.skin, hair: def.hair, style: def.style, acc: def.acc || '', top: pk.startsWith('x-') ? topColor(o.id || `new${o.key}`) : topColor(pk), ...o.lk };
  if (o.gender === 'm' && (lk.style === 'long' || lk.style === 'bun')) lk.style = 'short'; // js/cute.js ilə eyni
  return lk;
}
const nameOf = pk => { const o = who(pk); if (pk.startsWith('x-')) return clean(o.name) || t('exNew', st.extra.indexOf(o) + 1); return clean(o.name) || view.team.find(m => m.id === pk).original.name; };
// CSS ilə çəkilmiş kiçik personaj: saç, üz, geyim (rəng ayarlardan), geyimdə adın baş hərfləri.
function fig(pk, cls = '') {
  const lk = effLook(pk); if (!lk) return '';
  const ink = inkFor(lk.top).ink, ini = esc(initials(nameOf(pk)) || '?');
  const acc = lk.acc ? `<i class="fg-${lk.acc}"></i>` : '';
  return `<span class="fg ${cls}" style="--skin:${lk.skin};--hair:${lk.hair};--top:${lk.top};--tink:${ink}" aria-hidden="true">
    <span class="fg-h hs-${lk.style}">${lk.acc && lk.acc !== 'tie' ? acc : ''}</span><span class="fg-b">${lk.acc === 'tie' ? acc : ''}<b>${ini}</b></span></span>`;
}

/* ---------------- çəkmə ---------------- */
// Addım "hazırdır" işarəsi uydurulmur: şirkət = ad yazılıb, abunəlik = ən azı biri qoşulub, qalanları = baxılıb.
const stepDone = i => (i === 0 ? !!st.company.trim() || !view.needsSetup : i === 1 ? view.providers.some(p => usable(p.id)) : !view.needsSetup || st.seen.has(i));
function paintChrome() {
  document.documentElement.lang = L;
  document.title = t('title');
  $('suBrand').textContent = t('title');
  $('suSkipLink').textContent = t('skipLink');
  document.querySelector('.su-lang').setAttribute('aria-label', t('langGroup'));
  document.querySelectorAll('[data-lang]').forEach(b => b.setAttribute('aria-pressed', b.dataset.lang === L));
  $('suStepsNav').setAttribute('aria-label', t('stepsNav'));
  const back = $('suToOffice'); back.hidden = !!view?.needsSetup; back.textContent = t('toOffice');
  const accountsBtn = $('suAccounts'); if (accountsBtn) { accountsBtn.hidden = !view; accountsBtn.textContent = t('accounts'); accountsBtn.setAttribute('aria-pressed', String(st.panel === 'accounts')); }
  if (!view) { $('suSteps').innerHTML = ''; return; }
  const bad = new Set(Object.keys(st.errors).map(stepOfKey));
  const cur = i => !st.home && i === st.step;
  $('suSteps').innerHTML = t('steps').map((name, i) => `<li><button type="button" data-step="${i}"${cur(i) ? ' aria-current="step"' : ''} class="${stepDone(i) && !cur(i) ? 'done' : ''}${bad.has(i) ? ' bad' : ''}">
    <span class="n" aria-hidden="true">${bad.has(i) ? '!' : stepDone(i) && !cur(i) ? icon('check', 14) : i + 1}</span><span class="l">${esc(name)}</span>${bad.has(i) ? `<span class="sr">, ${t('hasErr')}</span>` : ''}</button></li>`).join('');
}

const PAGES = { company, ai, look, team };
// Addımın başlığı: qayıdan istifadəçi üçün icmala keçid, ilk açılışda nəyin məcburi olduğu.
const kicker = () => `${view.needsSetup ? '' : `<p class="su-crumb"><button type="button" class="su-linkbtn" data-home>${icon('arrowl', 16)}${t('allSettings')}</button></p>`}
  <p class="su-kicker">${t('stepOf', st.step + 1, STEPS.length)}${view.needsSetup ? ` · ${t(st.step === 0 ? 'onlyName' : 'optional')}` : ''}</p>`;
function render(focus = false) {
  if (!st.home && st.panel !== 'accounts') st.seen.add(st.step);
  paintChrome();
  const main = $('suMain');
  if (st.panel === 'accounts') {
    main.innerHTML = '';
    mountConnections(main, { lang: L, onBack() { st.panel = ''; st.home = !view.needsSetup; render(true); } });
    const side = $('suSide'); if (side) side.hidden = true;
    if (focus) main.querySelector('h1')?.focus({ preventScroll: true });
    return;
  }
  main.innerHTML = st.home ? home() : kicker() + PAGES[STEPS[st.step]]();
  wire();
  paintErrors();
  paintPreview();
  if (focus) { main.querySelector('h1')?.focus({ preventScroll: true }); window.scrollTo({ top: 0 }); }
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
// Aşağı düymələr. Əsas düymə həmişə növbəti nə olacağını deyir. İlk açılışda ad yazılan kimi «Sonra tamamlayaram» yolu açılır.
function nav() {
  const i = st.step, last = i === STEPS.length - 1, first = view.needsSetup, named = !!st.company.trim(), dis = st.busy ? ' disabled aria-busy="true"' : '';
  const prev = i > 0 ? `<button type="button" class="btn" data-go="-1">${icon('arrowl', 16)}${t('back')}</button>` : '';
  const side = last ? '' : first
    ? `<button type="button" class="btn ghost" id="suLater" data-save aria-describedby="suLaterH"${named && !st.busy ? '' : ' disabled'}>${t('later')}</button>`
    : `<button type="button" class="btn ghost" data-save${dis}>${t('saveNow')}</button>`;
  const next = last
    ? `<button type="button" class="btn primary su-cta" id="suSave"${dis}>${st.busy ? t('saving') : first ? t('open') : t('saveNow')}${st.busy ? '' : icon('arrowr', 18)}</button>`
    : `<button type="button" class="btn primary" data-go="1">${t('nextTo', t('steps')[i + 1])}${icon('arrowr', 16)}</button>`;
  return `<div class="su-nav"><div class="su-nav-l">${prev}</div><div class="su-nav-r">${side}${next}</div></div>
    ${first && !last ? `<p class="small muted su-later" id="suLaterH">${named ? t('laterOk') : t('laterNeed')}</p>` : ''}
    <p class="su-status" id="suMsg" role="status">${esc(st.msg)}</p>`;
}
function syncLater() {
  const b = $('suLater'); if (!b) return;
  const named = !!st.company.trim();
  b.disabled = !named || st.busy; $('suLaterH').textContent = named ? t('laterOk') : t('laterNeed');
}

/* ---------------- icmal (ayarı olan ofis) ---------------- */
// Qayıdan istifadəçi addım-addım keçmir: dörd bölmənin qısa vəziyyəti və hər birinə birbaşa keçid.
const lookTxt = () => ['wall', 'floor', 'furniture', 'chairs'].map(k => st.look[k] && t(LOOK_PRE[k] + st.look[k])).filter(Boolean).join(', ') || t('pvStd');
function home() {
  const subs = view.providers.filter(p => usable(p.id)).map(p => p.label);
  const hired = base().filter(m => m.hired).length;
  const co = [st.company.trim() || view.defaults.company, clean(st.profile.kind), clean(st.profile.city)].filter(Boolean).join(' · ');
  const drive = view.docs === false ? '' : st.drive ? t('homeDrive', st.drive.folderName) : t('homeNoDrive');
  const decor = st.look.decor ? `, ${lowerAz(t('decor'))}: ${t(LOOK_PRE.decor + st.look.decor)}` : '';
  const rows = [
    ['tag', co, drive],
    ['monitor', subs.length ? subs.join(', ') : t('homeNoSub'), ''],
    ['image', lookTxt() + decor, ''],
    ['users', t('pvTeam', hired, st.extra.length), ''],
  ];
  const dirty = JSON.stringify(payload()) !== JSON.stringify(initial);
  return `<h1 tabindex="-1">${t('title')}</h1><p class="su-lead">${t('homeLead')}</p>
    <ul class="su-home">${rows.map(([ic, a, b], i) => `<li><button type="button" class="su-hrow" data-step="${i}" aria-label="${esc(t('homeEditL', t('steps')[i]))}">
      <span class="su-hrow-ic" aria-hidden="true">${icon(ic, 22)}</span>
      <span class="su-hrow-t"><b>${esc(t('steps')[i])}</b><span class="small muted">${esc(a)}</span>${b ? `<span class="small muted">${esc(b)}</span>` : ''}</span>
      <span class="su-hrow-a" aria-hidden="true">${t('homeEdit')}${icon('arrowr', 16)}</span></button></li>`).join('')}</ul>
    <div class="su-nav"><div class="su-nav-l"><a class="btn" href="/">${icon('arrowl', 16)}${t('toOffice')}</a></div>
      <div class="su-nav-r">${dirty ? `<span class="small muted">${t('homeDirty')}</span>` : ''}<button type="button" class="btn primary su-cta" id="suSave"${st.busy ? ' disabled aria-busy="true"' : ''}>${st.busy ? t('saving') : t('saveNow')}${st.busy ? '' : icon('arrowr', 18)}</button></div></div>
    <p class="su-status" id="suMsg" role="status">${esc(st.msg)}</p>`;
}

/* ---------------- 1. şirkət ---------------- */
function logoBlock() {
  const img = st.hasLogo && st.logoSrc ? `<img src="${esc(st.logoSrc)}" alt="${esc(t('logoAlt'))}">` : icon('image', 28);
  return `<div class="su-drop${st.hasLogo ? ' has' : ''}" id="suDrop">
      <div class="su-drop-img">${img}</div>
      <div class="su-drop-t">
        ${st.hasLogo ? '' : `<p class="su-drop-h">${t('logoDrop')}</p>`}
        <div class="su-drop-a">
          ${st.hasLogo ? '' : `<span class="small muted">${t('logoOr')}</span>`}
          <span class="su-file"><input type="file" id="fLogo" accept="${LOGO_TYPES.join(',')}" class="sr-only" aria-describedby="hLogo suLogoMsg"${st.logoBusy ? ' disabled' : ''}><label for="fLogo" class="btn sm">${icon('upload', 16)}${st.hasLogo ? t('logoChange') : t('logoPick')}</label></span>
          ${st.hasLogo ? `<button type="button" class="btn sm su-quiet" id="suLogoDel"${st.logoBusy ? ' disabled' : ''}>${icon('trash', 16)}${t('logoDel')}</button>` : ''}
        </div>
        <p class="hint small muted" id="hLogo">${t('logoHint')}</p>
      </div>
    </div>
    <p class="small su-cmsg" id="suLogoMsg" role="status">${esc(st.logoMsg)}</p>`;
}
function pfield(k) {
  const max = PROFILE_FIELDS[k], v = st.profile[k] || '', ek = `profile.${k}`, long = LONG.has(k);
  const input = long
    ? `<textarea id="pf-${k}" data-pf="${k}" maxlength="${max}" rows="${max > 600 ? 4 : 2}" placeholder="${esc(t(`p_${k}Ph`))}" aria-describedby="pc-${k} ${errId(ek)}">${esc(v)}</textarea>`
    : `<input type="text" id="pf-${k}" data-pf="${k}" maxlength="${max}" placeholder="${esc(t(`p_${k}Ph`))}" value="${esc(v)}" aria-describedby="${errId(ek)}"${k === 'city' ? ' autocomplete="address-level2"' : ' autocomplete="off"'}>`;
  return `<div class="su-f${long ? ' wide' : ''}"><div class="su-fl"><label for="pf-${k}">${t(`p_${k}`)}</label>${long ? `<span class="su-count" id="pc-${k}">${t('count', v.length, max)}</span>` : ''}</div>${input}${errP(ek)}</div>`;
}
// Şirkətin Drive qovluğu: seçilmiş qovluq (Dəyiş / Sil, «hər tapşırıqda bax») və seçim siyahısı (axtarış, yüklənmə, ləğv, xəta).
function driveBlock() {
  const d = st.drive, v = st.drv;
  const chosen = d ? `<div class="su-drv-c"><span class="su-drv-ic" aria-hidden="true">${icon('folder', 22)}</span><b class="su-drv-n" id="drvName" tabindex="-1">${esc(d.folderName)}</b>
      <span class="su-drv-a"><button type="button" class="btn sm" id="drvChange"${v.state === 'loading' ? ' disabled' : ''}>${t('drvChange')}</button><button type="button" class="btn sm su-quiet" id="drvRemove">${icon('trash', 16)}${t('drvRemove')}</button></span></div>
    <label class="su-check su-drv-auto"><input type="checkbox" id="drvAuto"${d.auto ? ' checked' : ''}> ${t('drvAuto')}</label>` : '';
  let pick = '';
  if (v.state === 'loading') pick = `<div class="su-drv-p"><p class="su-cst" id="drvSt" tabindex="-1" role="status"><span class="su-spin" aria-hidden="true"></span><b>${t('drvLoading')}</b> <span class="muted" data-since="${v.since}"></span></p>
      <p class="small muted su-cp">${t('drvLoadingP')}</p><div class="su-drv-f"><button type="button" class="btn" id="drvCancel">${t('drvCancel')}</button></div></div>`;
  else if (v.state === 'list' || v.state === 'error') pick = `<div class="su-drv-p">
      <div class="su-drv-s"><label class="sr-only" for="drvQ">${t('drvSearch')}</label><input type="text" id="drvQ" maxlength="60" autocomplete="off" placeholder="${esc(t('drvSearchPh'))}" value="${esc(v.q)}"><button type="button" class="btn" id="drvFind">${t('drvFind')}</button></div>
      ${v.state === 'error' ? `<p class="su-drv-e" id="drvErr">${esc(v.error)}</p>`
        : `<p class="su-drv-h"><b id="drvListH">${t('drvList')}</b>${v.demo ? `<span class="chip">${t('drvDemo')}</span>` : ''}</p>
        ${v.list.length ? `<ul class="su-drv-l" aria-labelledby="drvListH">${v.list.map((f, i) => `<li><button type="button" class="su-drv-i" data-drv="${i}" aria-label="${esc(t('drvChooseL', f.name))}"${d?.folderId === f.id ? ' aria-current="true"' : ''}>
          ${icon(d?.folderId === f.id ? 'check' : 'folder', 18)}<span class="su-drv-n">${esc(f.name)}</span><span class="su-drv-go" aria-hidden="true">${t('drvChoose')}</span></button></li>`).join('')}</ul>`
          : `<p class="small muted">${t('drvEmpty')}</p>`}`}
      <div class="su-drv-f"><button type="button" class="btn sm su-quiet" id="drvClose">${t('drvClose')}</button></div></div>`;
  else if (!d) pick = `<button type="button" class="btn" id="drvPick">${icon('folder', 18)}${t('drvPick')}</button>`;
  return `${chosen}${pick}${errP('drive')}`;
}
let drvAbort = null, drvTick = null;
function paintDrive(focusId) {
  const box = $('suDrive'); if (!box) return;
  box.innerHTML = driveBlock(); wireDrive(); paintErrors(); tickElapsed();
  if (focusId) [focusId].flat().map($).find(Boolean)?.focus({ preventScroll: true });
}
async function loadDrive(q = '') {
  drvAbort?.abort();
  const ac = drvAbort = new AbortController();
  st.drv = { ...st.drv, state: 'loading', q, error: '', since: Date.now() };
  paintDrive('drvSt'); say(t('drvLoading'));
  clearInterval(drvTick); drvTick = setInterval(tickElapsed, 1000);
  let next;
  try {
    const r = await fetch('/api/setup/drive' + (q ? `?q=${encodeURIComponent(q)}` : ''), { cache: 'no-store', signal: ac.signal });
    const j = await r.json().catch(() => ({}));
    next = !r.ok || j.error ? { state: 'error', error: L === 'az' && j.error ? String(j.error) : t('drvFail'), list: [] }
      : { state: 'list', list: (Array.isArray(j.folders) ? j.folders : []).filter(f => f?.id && f?.name).map(f => ({ id: String(f.id), name: String(f.name) })), demo: !!j.demo };
  } catch { next = { state: 'error', error: t('drvFail'), list: [] }; }
  if (ac !== drvAbort) return; // ləğv olunub və ya yeni axtarış başlayıb
  drvAbort = null; clearInterval(drvTick);
  st.drv = { ...st.drv, ...next };
  paintDrive('drvQ');
  say(next.state === 'error' ? next.error : next.list.length ? t('drvFound', next.list.length) : t('drvEmpty'));
}
function closeDrive(msg) {
  drvAbort?.abort(); drvAbort = null; clearInterval(drvTick);
  st.drv = { ...st.drv, state: 'idle' };
  paintDrive(['drvChange', 'drvPick']); if (msg) say(msg);
}
function wireDrive() {
  const on = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };
  on('drvPick', () => loadDrive('')); on('drvChange', () => loadDrive(''));
  on('drvCancel', () => closeDrive(t('drvCancelled'))); on('drvClose', () => closeDrive(''));
  on('drvFind', () => loadDrive(clean($('drvQ').value)));
  on('drvRemove', () => { st.drive = null; if (st.errors.drive) st.errors = validate(); closeDrive(t('drvRemoved')); });
  const q = $('drvQ'); if (q) q.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); loadDrive(clean(q.value)); } };
  const a = $('drvAuto'); if (a) a.onchange = () => { st.drive.auto = a.checked; };
  document.querySelectorAll('[data-drv]').forEach(b => (b.onclick = () => {
    const f = st.drv.list[+b.dataset.drv]; if (!f) return;
    st.drive = { folderId: f.id, folderName: f.name, auto: st.drive?.auto || false };
    st.drv = { ...st.drv, state: 'idle' };
    if (st.errors.drive) st.errors = validate();
    paintDrive('drvChange'); say(t('drvChosen', f.name));
  }));
}
const moreCount = () => (st.boss.trim() ? 1 : 0) + MORE_KEYS.filter(k => clean(st.profile[k])).length;
function company() {
  const def = view.defaults, ki = kindIndex(st.profile.kind);
  const kindChip = (i, lab) => `<label class="su-pill"><input type="radio" name="kind" value="${i}" data-kind${(i === 'other' ? st.kindOther : !st.kindOther && ki === i) ? ' checked' : ''}><span>${esc(lab)}</span></label>`;
  const moreBad = !!st.errors.boss || MORE_KEYS.some(k => st.errors[`profile.${k}`]);
  const drive = view.docs === false ? '' : `<section class="su-sec" aria-labelledby="drvH"><h2 class="su-h2" id="drvH">${t('drvH')}</h2>
      <p class="su-dhint muted" id="drvP">${t('drvP')}</p><div class="su-drv" id="suDrive">${driveBlock()}</div></section>`;
  return `${view.needsSetup ? `<div class="su-hero"><p class="su-hero-t">${t('hero')}</p><p class="su-hero-n">${t('heroNote')}</p></div>` : ''}
    <h1 tabindex="-1">${t('coH')}</h1>
    <div class="su-f su-big"><label for="fCompany">${t('company')}</label>
      <input type="text" id="fCompany" data-f="company" maxlength="40" autocomplete="organization" placeholder="${esc(t('companyPh'))}" value="${esc(st.company)}" aria-describedby="hCompany ${errId('company')}">
      <p class="hint small muted" id="hCompany">${t('companyHint')}${def.company && !view.needsSetup ? ` ${esc(t('companyDef', def.company))}` : ''}</p>${errP('company')}</div>
    <section class="su-sec" aria-labelledby="logoH"><h2 class="su-h2" id="logoH">${t('logo')}</h2><div id="suLogo">${logoBlock()}</div></section>
    <fieldset class="su-sec su-pills-f"><legend class="su-h2">${t('kindH')}</legend>
      <div class="su-pills">${t('kinds').map((k, i) => kindChip(i, k)).join('')}${kindChip('other', t('kindOther'))}</div>
      <div class="su-f su-other"${st.kindOther ? '' : ' hidden'} id="kindOtherBox"><label for="pf-kind">${t('kindOtherL')}</label>
        <input type="text" id="pf-kind" data-pf="kind" maxlength="${PROFILE_FIELDS.kind}" autocomplete="off" placeholder="${esc(t('kindOtherPh'))}" value="${esc(st.kindOther ? st.profile.kind : '')}" aria-describedby="${errId('profile.kind')}"></div>
      ${errP('profile.kind')}</fieldset>
    ${drive}
    ${disc('more', `${t('more')}<span class="su-dsum" id="moreN">${t('moreN', moreCount())}</span>`, `<p class="small muted su-dhint">${t('moreHint')}</p>
      <div class="su-f su-half su-gap"><label for="fBoss">${t('boss')}</label><input type="text" id="fBoss" data-f="boss" maxlength="24" autocomplete="given-name" placeholder="${esc(def.boss)}" value="${esc(st.boss)}" aria-describedby="hBoss ${errId('boss')}">
        <p class="hint small muted" id="hBoss">${t('bossHint')}</p>${errP('boss')}</div>
      <div class="su-form">${MORE_KEYS.map(pfield).join('')}</div>`, { force: moreBad, cls: 'su-sec' })}
    ${nav()}`;
}

/* ---------------- 2. abunəlik ---------------- */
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
// Bir plitənin qoşulma bölməsi: vəziyyətə görə bir əsas düymə (Quraşdır / Daxil ol) və ya mesaj.
let mainTile = null;
function connBlock(p) {
  const id = p.id, j = st.jobs[id], msg = st.connMsg[id];
  if (envOff(p)) return '';
  const status = (txt, extra = '') => `<p class="su-cst" id="cs-${id}" tabindex="-1" role="status">${txt}</p>${extra}`;
  const link = j?.url && safeUrl(j.url) ? `<p class="su-clink"><a href="${esc(safeUrl(j.url))}" target="_blank" rel="noopener">${t('noBrowser')}${icon('external', 14)}</a></p>` : '';
  const pc = id === mainTile ? 'primary' : ''; // bir vurğulu düymə: yalnız «buradan başlayın» plitəsində
  const btn = (action, cls = pc) => `<button type="button" class="btn ${cls}" id="cb-${id}" data-conn="${action}" data-id="${id}" aria-label="${esc(action === 'install' ? t('installL', p.label) : t('loginL', p.label))}">${action === 'install' ? t('install') : t('login')}</button>`;
  const note = msg ? `<p class="small su-cmsg">${esc(msg)}</p>` : '';
  if (j?.status === 'running') {
    const secs = `<span class="muted" data-since="${j.startedAt || Date.now()}"></span>`;
    return j.action === 'install'
      ? status(`<span class="su-spin" aria-hidden="true"></span><b>${t('installing')}</b> ${secs}`, `<p class="small muted su-cp">${t('installingP')}</p>`)
      : status(`<span class="su-spin" aria-hidden="true"></span><b>${t('loggingIn')}</b> ${secs}`, `<p class="small muted su-cp">${id === 'gemini' ? t('geminiP') : t('loginP')}</p>${link}`);
  }
  if (p.installed && p.loggedIn) return '';
  const relevant = j && ((j.action === 'install' && !p.installed) || (j.action === 'login' && p.installed));
  if (relevant && j.status === 'error') {
    const h = hintOf(p, j);
    return status(`<span class="su-bad">${esc(h.text)}</span>`, `${h.cmd ? `<dl class="su-cmds su-fix">${cmdRow(t('cmdInstall'), h.cmd)}</dl>` : ''}
      <div class="su-cact"><button type="button" class="btn ${pc}" id="cb-${id}" data-conn="${j.action}" data-id="${id}" aria-label="${esc(t('retryL', p.label))}">${icon('refresh', 16)}${t('retry')}</button></div>
      ${j.log ? `<details class="su-log"><summary>${t('log')}</summary><pre>${esc(j.log.slice(-1200))}</pre></details>` : ''}${note}`);
  }
  if (relevant && j.action === 'login' && (j.status === 'manual' || (j.status === 'done' && id === 'gemini'))) {
    return status(esc(j.status === 'manual' ? t('geminiManual') : t('geminiP')), `<div class="su-cact">${btn('login', '')}</div>${note}`);
  }
  if (relevant && j.action === 'login' && j.status === 'done') return status(t('loginNotDone'), `${link}<div class="su-cact">${btn('login')}</div>${note}`);
  return `<div class="su-cact">${btn(p.installed ? 'login' : 'install')}</div>${note}`;
}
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
// Şəkil üçün API açarları (istəyə görə). Açar heç vaxt geri gəlmir və sahəyə yazılmır: yalnız «var / yox» göstərilir.
const IK = [['openai', 'OpenAI'], ['gemini', 'Gemini']];
function keyRow(id, name) {
  const im = view.images || {}, env = !!im.env?.[id], has = !!im[id], m = st.ikMsg[id];
  return `<li class="su-key" data-ik="${id}">
    <div class="su-key-h"><b>${name}</b><span class="chip${has ? ' ok' : ''}" id="iks-${id}">${has && !env ? icon('check', 14) : ''}${env ? t('ikEnv') : has ? t('ikSet') : t('ikNone')}</span></div>
    ${env ? '' : `<div class="su-key-f"><label class="sr-only" for="ik-${id}">${esc(t('ikLabel', name))}</label>
      <input type="password" id="ik-${id}" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="220" placeholder="${esc(t('ikPh'))}" aria-describedby="ikm-${id}">
      <button type="button" class="btn" id="ikb-${id}" data-iksave="${id}" aria-label="${esc(t('ikSaveL', name))}">${t('ikSave')}</button>
      <button type="button" class="btn" id="ikd-${id}" data-ikdel="${id}" aria-label="${esc(t('ikDelL', name))}"${has ? '' : ' disabled'}>${t('ikDel')}</button></div>`}
    <p class="small su-key-m${m?.bad ? ' su-bad' : ' muted'}" id="ikm-${id}" role="status">${esc(m?.text || '')}</p></li>`;
}
async function saveKey(id, remove) {
  const name = IK.find(x => x[0] === id)[1], inp = $(`ik-${id}`), key = remove ? '' : inp.value.trim();
  const done = (text, bad, focus) => { st.ikMsg[id] = { text, bad }; const li = document.querySelector(`[data-ik="${id}"]`); if (li) { li.outerHTML = keyRow(id, name); wireKeys(); $(focus)?.focus({ preventScroll: true }); } say(text); };
  if (!remove && !key) { done(t('ikEmpty'), true, `ik-${id}`); return; }
  document.querySelectorAll(`[data-ik="${id}"] button`).forEach(b => (b.disabled = true));
  try {
    const { ok, j } = await post('/api/setup/imagekey', { provider: id, key });
    if (!ok) { inp.value = ''; done(j.error || t('ikFail'), true, `ik-${id}`); return; }
    view.images = j.images;
    done(remove ? t('ikDeleted', name) : t('ikSaved', name), false, `ik-${id}`);
  } catch { inp.value = ''; done(t('ikFail'), true, `ik-${id}`); }
}
function wireKeys() {
  document.querySelectorAll('[data-iksave]').forEach(b => (b.onclick = () => saveKey(b.dataset.iksave, false)));
  document.querySelectorAll('[data-ikdel]').forEach(b => (b.onclick = () => saveKey(b.dataset.ikdel, true)));
  document.querySelectorAll('.su-key-f input').forEach(i => (i.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); saveKey(i.id.slice(3), false); } }));
}
// Bir növbəti addım: heç biri qoşulmayıbsa bir vurğulu plitə (qalanları bağlı bölmədə), qoşulubsa yaşıl təsdiq və «Növbəti».
function ai() {
  const any = view.providers.some(p => usable(p.id));
  const ordered = st.order.map(P), on = ordered.filter(p => usable(p.id));
  const cand = ordered.filter(p => !envOff(p));
  const start = any ? null : cand.find(p => st.jobs[p.id]?.status === 'running') || cand.find(p => !st.off.has(p.id)) || cand[0] || null;
  mainTile = start?.id || null;
  const shown = any ? on : start ? [start] : ordered, rest = ordered.filter(p => !shown.includes(p));
  const restBusy = rest.some(p => ['running', 'error', 'manual'].includes(st.jobs[p.id]?.status));
  const tile = p => {
    const id = p.id, full = p.mode === 'computer', ok = p.installed && p.loggedIn && !isOff(id);
    return `<li class="su-tile${ok ? ' ok' : ''}${isOff(id) ? ' off' : ''}${id === mainTile ? ' rec' : ''}" data-p="${id}">
      <div class="su-tile-h"><span class="su-tile-ic" aria-hidden="true">${icon(full ? 'monitor' : 'chat', 22)}</span>
        <div class="su-tile-t"><h2 id="ph-${id}" tabindex="-1">${esc(p.label)}</h2><span class="small muted">${esc(p.plan)}${p.version ? ` · ${t('version')} ${esc(p.version)}` : ''}</span></div>
        <span class="su-tile-ch">${id === mainTile ? `<span class="chip ok">${t('aiRec')}</span>` : ''}${chipFor(p)}</span></div>
      <p class="su-cap">${full ? t('capFull') : t('capText')}</p>
      ${envOff(p) ? `<p class="small muted">${t('envOff')}</p>` : ''}
      <div class="su-conn">${connBlock(p)}</div>
      ${disc(`cmd-${id}`, t('manual'), `<dl class="su-cmds">${cmdRow(t('cmdInstall'), p.install)}${cmdRow(t('cmdLogin'), p.login)}</dl>
        ${id === 'gemini' ? `<p class="small muted">${t('geminiLogin')}</p>` : ''}${full ? '' : `<p class="small muted">${t('capWhy')}</p>`}`, { cls: 'su-tech', sumCls: 'small' })}
    </li>`;
  };
  const strat = (v, k) => `<label class="su-strat"><input type="radio" name="suStrat" value="${v}" data-strat${st.strategy === v ? ' checked' : ''}><span><b>${t(k)}</b><span class="small muted">${t(k + 'D')}</span></span></label>`;
  const runs = runsPreview(), anyRun = Object.keys(runs).length;
  const routeBody = `<p class="su-dhint">${t('routeP')}</p>
    <fieldset class="su-strats"><legend class="sr-only">${t('routeP')}</legend>${strat('priority', 'stratPri')}${strat('spread', 'stratSpr')}</fieldset>
    <ol class="su-order">${st.order.map((id, i) => {
      const p = P(id), forced = envOff(p);
      return `<li><span class="su-rank" aria-hidden="true">${i + 1}</span><span class="su-order-n">${esc(p.label)}</span>
        <label class="su-check"><input type="checkbox" data-use="${id}"${isOff(id) ? '' : ' checked'}${forced ? ' disabled' : ''}> ${t('use')}</label>
        <button type="button" class="iconbtn" data-move="-1" data-id="${id}" aria-label="${esc(t('up', p.label))}"${i === 0 ? ' disabled' : ''}>${icon('chevron', 18).replace('class="ic"', 'class="ic flip"')}</button>
        <button type="button" class="iconbtn" data-move="1" data-id="${id}" aria-label="${esc(t('down', p.label))}"${i === st.order.length - 1 ? ' disabled' : ''}>${icon('chevron', 18)}</button></li>`;
    }).join('')}</ol>
    <p class="su-h3">${t('runs')}</p>
    ${anyRun ? `<ul class="su-runs">${Object.entries(runs).map(([id, names]) => `<li><b>${esc(label(id))}:</b> ${names.length ? names.map(esc).join(', ') : t('runsNone')}</li>`).join('')}</ul>` : `<p class="small muted">${t('runsDemo')}</p>`}`;
  return `<h1 tabindex="-1">${t('aiH')}</h1><p class="su-lead">${t('aiLead')}</p>
    ${any ? `<p class="su-note ok" id="suAiOk">${icon('check', 18)}<span>${esc(t('aiOk', on.map(p => p.label).join(', ')))}</span></p>` : `<p class="su-note warn" id="suNone">${t('noneOn')}</p>`}
    <ul class="su-tiles${shown.length === 1 ? ' one' : ''}">${shown.map(tile).join('')}</ul>
    ${rest.length ? disc('aiRest', t('aiOthers', rest.length), `<ul class="su-tiles">${rest.map(tile).join('')}</ul>`, { force: restBusy, cls: 'su-airest' }) : ''}
    <div class="su-bar"><button type="button" class="btn sm" id="suRecheck">${icon('refresh', 16)}${t('recheck')}</button><span class="small muted" id="suRecheckSt" role="status"></span></div>
    ${disc('route', t('route'), routeBody, { cls: 'su-sec' })}
    ${disc('imgkey', t('ikH'), `<p class="su-dhint">${t('ikP')}</p><ul class="su-keys">${IK.map(([id, name]) => keyRow(id, name)).join('')}</ul>`, { cls: 'su-sec' })}
    ${nav()}`;
}

/* ---------------- 3. görünüş ---------------- */
function contrastHtml() {
  const acc = st.look.accent || DEF_ACCENT, k = inkFor(acc), r = Math.floor(k.r * 10) / 10;
  return `<span class="su-mini" style="background:${acc}" aria-hidden="true"></span><span>${esc(acc)} · ${t('contrast', k.name, r)}</span>${k.r < 4.5 ? `<span class="su-bad">${t('lowContrast')}</span>` : ''}`;
}
const styleOn = s => STYLE_KEYS.every(k => st.look[k] === s[k]);
const lookVal = (k, v) => t(LOOK_PRE[k] + v);
// Bölmələr: başlıqda indiki seçimin qısa xülasəsi görünür (bağlı olanda da nə seçildiyi bilinsin).
const GROUPS = { walls: ['wall', 'floor'], furn: ['furniture', 'chairs'], green: ['plants', 'art'], light: ['light'], decor: ['decor'], brand: ['accent'] };
function lookSum(g) {
  if (g === 'decor') return lookVal('decor', st.look.decor);
  if (g === 'brand') { const i = ACCENTS.indexOf(st.look.accent); return [st.hasLogo && t('sumLogo'), st.look.accent && (i >= 0 ? t('acc_' + i) : st.look.accent)].filter(Boolean).join(', ') || t('sumStd'); }
  return GROUPS[g].map(k => st.look[k] && lookVal(k, st.look[k])).filter(Boolean).join(', ') || t('sumStd');
}
const paintLookSums = () => Object.keys(GROUPS).forEach(g => { const el = $(`ds-${g}`); if (el) el.textContent = lookSum(g); });
function look() {
  const tile = (group, val, swCls, style = '') => `<label class="su-card"><input type="radio" name="lk-${group}" value="${val}" data-look="${group}"${st.look[group] === val ? ' checked' : ''}>
    <span class="su-sw ${swCls}"${style} aria-hidden="true"></span><span class="su-cardl">${lookVal(group, val)}</span></label>`;
  const pills = k => `<div class="su-pills">${LOOK_LISTS[k].map(v => `<label class="su-pill"><input type="radio" name="lk-${k}" value="${v}" data-look="${k}"${st.look[k] === v ? ' checked' : ''}><span>${lookVal(k, v)}</span></label>`).join('')}</div>`;
  const group = (k, body, hint = '') => `<fieldset class="su-group"><legend>${t(k)}</legend>${hint}${body}${errP('look.' + k)}</fieldset>`;
  const sec = (g, body) => disc(`lk-${g}`, `${t('g' + g[0].toUpperCase() + g.slice(1))}<span class="su-dsum" id="ds-${g}">${esc(lookSum(g))}</span>`, body, { cls: 'su-lg', force: GROUPS[g].some(k => st.errors['look.' + k]) });
  const presetIdx = ACCENTS.indexOf(st.look.accent);
  const styles = STYLES.map(s => `<label class="su-style"><input type="radio" name="lk-style" value="${s.id}" data-style${styleOn(s) ? ' checked' : ''}>
      ${room(s, 'mini')}
      <span class="su-style-t"><b>${t('style_' + s.id)}</b><span class="small muted">${t('styleD_' + s.id)}</span></span></label>`).join('');
  return `<h1 tabindex="-1">${t('lookH')}</h1><p class="su-lead">${t('lookLead')}</p>
    <fieldset class="su-group"><legend>${t('styleH')}</legend><div class="su-styles">${styles}</div></fieldset>
    <div class="su-lgs">
    ${sec('walls', group('wall', `<div class="su-cards">${WALLS.map(w => tile('wall', w, 'sw-w-' + w)).join('')}</div>`)
      + group('floor', `<div class="su-cards">${FLOORS.map(f => tile('floor', f, 'sw-f-' + f)).join('')}</div>`))}
    ${sec('furn', group('furniture', `<div class="su-cards">${FURNITURE.map(f => tile('furniture', f, 'sw-m', ` style="--d1:${DESK[f][0]};--d2:${DESK[f][1]}"`)).join('')}</div>`)
      + group('chairs', `<div class="su-cards su-cards6">${CHAIRS.map(c => tile('chairs', c, 'sw-c', ` style="background:${CHAIR[c]}"`)).join('')}</div>`))}
    ${sec('green', group('plants', pills('plants')) + group('art', pills('art')))}
    ${sec('light', group('light', pills('light')))}
    ${sec('decor', group('decor', pills('decor'), `<p class="hint small muted">${t('decorAutoHint')}</p>`))}
    ${sec('brand', `<section class="su-group" aria-labelledby="logoH"><h2 class="su-legend" id="logoH">${t('logo')}</h2><div id="suLogo">${logoBlock()}</div></section>
      <fieldset class="su-group"><legend>${t('accent')}</legend><p class="hint small muted" id="hAccent">${t('accentHint')}</p>
      <div class="su-accents">${ACCENTS.map((c, i) => `<label class="su-acc" title="${esc(t('acc_' + i))}"><input type="radio" name="lk-accent" value="${c}" data-accent${presetIdx === i ? ' checked' : ''}><span class="su-dot" style="background:${c}" aria-hidden="true"></span><span class="sr-only">${esc(t('acc_' + i))}</span></label>`).join('')}
        <label class="su-acc su-own"><input type="color" id="fAccent" value="${esc(st.look.accent || DEF_ACCENT)}" aria-describedby="hAccent suPrevC ${errId('look.accent')}"><span class="small">${t('custom')}</span></label></div>
      <p class="su-contrast small" id="suPrevC">${contrastHtml()}</p>${errP('look.accent')}</fieldset>`)}
    </div>
    <p class="su-lookreset small muted">${t('lookUnset')} <button type="button" class="btn sm" id="suLookReset">${t('lookReset')}</button></p>
    ${nav()}`;
}

/* ---------------- 4. komanda ---------------- */
function provOptions(id) {
  const cur = st.staff[id].assign;
  return `<option value="auto"${cur === 'auto' ? ' selected' : ''}>${t('auto')}</option>` + st.order.map(pid => {
    const p = P(pid), why = isOff(pid) ? t('stOff') : !p.installed ? t('stNoInstall') : !p.loggedIn ? t('stNoLogin') : '';
    return `<option value="${pid}"${cur === pid ? ' selected' : ''}${why && cur !== pid ? ' disabled' : ''}>${esc(p.label)}${why ? ` (${why.toLocaleLowerCase(L)})` : ''}</option>`;
  }).join('');
}
const deptOptions = cur => view.depts.map(d => `<option value="${esc(d.id)}"${cur === d.id ? ' selected' : ''}>${esc(d.name)}</option>`).join('');
// Görünüş və xasiyyət redaktoru (açılanda çəkilir). pk: işçinin id-si və ya yeni işçi üçün "x-<açar>".
function charBody(pk) {
  const o = who(pk), lk = effLook(pk), ek = pk.startsWith('x-') ? f => `extra.${o.key}.${f}` : f => `${pk}.${f}`;
  const sw = (k, vals, names) => `<fieldset class="su-chg"><legend>${t(k === 'style' ? 'hstyle' : k === 'acc' ? 'accs' : k)}</legend><div class="su-sws">${vals.map((v, i) =>
    `<label class="su-swr" title="${esc(names[i])}"><input type="radio" name="ch-${pk}-${k}" value="${v}" data-ch="${pk}" data-ck="${k}"${lk[k] === v ? ' checked' : ''}><span style="background:${v}" aria-hidden="true"></span><span class="sr-only">${esc(names[i])}</span></label>`).join('')}</div></fieldset>`;
  const chips = (k, vals) => `<fieldset class="su-chg"><legend>${t(k === 'style' ? 'hstyle' : 'accs')}</legend><div class="su-pills sm">${vals.map(v =>
    `<label class="su-pill"><input type="radio" name="ch-${pk}-${k}" value="${v}" data-ch="${pk}" data-ck="${k}"${(lk[k] || '') === v ? ' checked' : ''}><span>${t((k === 'style' ? 'st_' : 'ac_') + v)}</span></label>`).join('')}</div></fieldset>`;
  const styles = APPEARANCE.style.filter(s => o.gender === 'f' || (s !== 'long' && s !== 'bun'));
  const n = o.traits.length;
  return `<div class="su-char">
      ${sw('skin', APPEARANCE.skin, APPEARANCE.skin.map((_, i) => t('tone', i + 1)))}
      ${sw('hair', APPEARANCE.hair, t('hairs'))}
      ${chips('style', styles)}
      ${chips('acc', APPEARANCE.acc)}
      ${sw('top', APPEARANCE.top, t('tops'))}
      ${errP(ek('look'))}
      <fieldset class="su-chg" aria-describedby="trh-${pk} ${errId(ek('traits'))}"><legend>${t('traitsH')}</legend><p class="small muted" id="trh-${pk}">${t('traitsHint', n)}</p>
        <div class="su-pills sm">${Object.entries(TRAITS).map(([k, v]) => `<label class="su-pill"><input type="checkbox" value="${k}" data-tr="${pk}"${o.traits.includes(k) ? ' checked' : ''}${n >= 3 && !o.traits.includes(k) ? ' disabled' : ''}><span>${esc(L === 'en' ? v.en : v.az)}</span></label>`).join('')}</div>
        ${errP(ek('traits'))}</fieldset>
      <button type="button" class="btn sm" id="rnd-${pk}" data-rnd="${pk}" aria-label="${esc(t('randomL', nameOf(pk)))}">${icon('shuffle', 16)}${t('random')}</button>
    </div>`;
}
const charDisc = pk => {
  const o = who(pk), ek = pk.startsWith('x-') ? `extra.${o.key}.` : `${pk}.`, key = `char-${pk}`, bad = !!(st.errors[ek + 'look'] || st.errors[ek + 'traits']);
  const open = st.open[key] || bad;
  return `<details class="su-disc su-cdisc" data-open="${key}" data-char="${pk}"${open ? ' open' : ''}><summary>${icon('chevron', 16)}<span>${t('charH')}</span></summary><div class="su-disc-b" id="chb-${pk}">${open ? charBody(pk) : ''}</div></details>`;
};
const genderSeg = (pk, name, cur, attrs) => `<fieldset class="su-seg"><legend class="sr-only">${t('gender')}</legend>
  <label><input type="radio" name="${name}" value="f" ${attrs}${cur === 'f' ? ' checked' : ''}><span>${t('female')}</span></label>
  <label><input type="radio" name="${name}" value="m" ${attrs}${cur === 'm' ? ' checked' : ''}><span>${t('male')}</span></label></fieldset>`;
// Şəhər, yaş və «haqqında» üçün nə işlənəcək (boş qalanda): ad dəyişibsə şirkətin şəhəri və neytral cümlə, dəyişməyibsə hazır həyat hekayəsi.
const cityNow = () => clean(st.profile.city) || 'Bakı';
const renamed = m => clean(st.staff[m.id].name) !== m.original.name;
function aboutPh(m) {
  const s = st.staff[m.id], rn = renamed(m);
  const cityReal = rn ? cityNow() : s.wasRenamed ? '' : m.city || '';
  return { cityReal, city: cityReal || t('cityPh'), age: m.age ? String(m.age) : t('agePh'),
    bio: rn ? t('aboutPhNew', st.company.trim() || view.defaults.company, clean(s.role) || m.original.role) : t('aboutPhStd'), hint: rn && !clean(s.city) && !clean(s.bio) };
}
const mOf = pk => view.team.find(m => m.id === pk);
function rowSub(pk) {
  const o = who(pk), x = pk.startsWith('x-');
  return [clean(o.role) || (x ? '' : mOf(pk).original.role), clean(o.city) || (x ? cityNow() : aboutPh(mOf(pk)).cityReal)].filter(Boolean).join(' · ');
}
// Yığcam sətir (avatar, ad, vəzifə, şəhər): basanda tam redaktor açılır. Səhv varsa açıq gəlir.
function prow(pk, chip, body, force) {
  const key = `p-${pk}`;
  return `<li class="su-pr${pk.startsWith('x-') ? ' su-xpr' : ''}"><details data-open="${key}"${st.open[key] || force ? ' open' : ''}>
    <summary><span class="su-av" id="av-${pk}">${fig(pk)}</span><span class="su-pr-t"><b id="pt-${pk}">${esc(nameOf(pk))}</b><span class="small muted" id="ps-${pk}">${esc(rowSub(pk))}</span></span>${chip}${icon('chevron', 18)}</summary>
    <div class="su-pe">${body}</div></details></li>`;
}
function paintRow(pk) {
  const a = $(`pt-${pk}`), b = $(`ps-${pk}`); if (a) a.textContent = nameOf(pk); if (b) b.textContent = rowSub(pk);
  if (pk.startsWith('x-')) return;
  const ph = aboutPh(mOf(pk)), set = (id, v) => { const el = $(id); if (el) el.placeholder = v; };
  set(`c-${pk}`, ph.city); set(`a-${pk}`, ph.age); set(`b-${pk}`, ph.bio);
  const h = $(`ah-${pk}`); if (h) h.hidden = !ph.hint;
}
const txt = (id, lab, attrs, val, ek, extra = '') => `<div class="su-f"><label for="${id}">${lab}</label><input type="text" id="${id}" ${attrs} autocomplete="off" value="${esc(val)}" aria-describedby="${errId(ek)}${extra}">${errP(ek)}</div>`;
function card(m) {
  const s = st.staff[m.id], id = m.id, now = m.runsOn ? label(m.runsOn) : t('demo'), ph = aboutPh(m);
  const moreBody = `<p class="small muted">${esc(t('orig', m.original.name, m.original.role))}</p><p class="small muted">${t('now')}: ${esc(now)}</p>
    <div class="su-f"><label for="p-${id}">${t('sub')}</label><select id="p-${id}" data-s="assign" data-id="${id}">${provOptions(id)}</select></div>`;
  return prow(id, m.hired ? `<span class="chip ok">${t('hiredChip')}</span>` : '', `
    <div class="su-pe-4">
      ${txt(`n-${id}`, t('name'), `data-s="name" data-id="${id}" maxlength="24"`, s.name, `${id}.name`)}
      ${txt(`r-${id}`, t('role'), `data-s="role" data-id="${id}" maxlength="60"`, s.role, `${id}.role`)}
      ${txt(`c-${id}`, t('city'), `data-s="city" data-id="${id}" maxlength="40" placeholder="${esc(ph.city)}"`, s.city, `${id}.city`, ` ah-${id}`)}
      ${txt(`a-${id}`, t('age'), `data-s="age" data-id="${id}" maxlength="2" inputmode="numeric" placeholder="${esc(ph.age)}"`, s.age, `${id}.age`)}
    </div>
    <p class="small su-pe-hint" id="ah-${id}"${ph.hint ? '' : ' hidden'}>${t('renamedHint')}</p>
    <div class="su-pc-row"><div class="su-f"><label for="d-${id}">${t('dept')}</label><select id="d-${id}" data-s="dept" data-id="${id}" aria-describedby="${errId(id + '.dept')}">${deptOptions(s.dept)}</select>${errP(id + '.dept')}</div>
      <div class="su-f"><span class="su-flab" aria-hidden="true">${t('gender')}</span>${genderSeg(id, `g-${id}`, s.gender, `data-s="gender" data-id="${id}"`)}</div></div>
    <div class="su-f"><div class="su-fl"><label for="b-${id}">${t('aboutL')}</label><span class="su-count" id="bc-${id}">${t('count', s.bio.length, 400)}</span></div>
      <textarea id="b-${id}" data-s="bio" data-id="${id}" maxlength="400" rows="2" placeholder="${esc(ph.bio)}" aria-describedby="bc-${id} ${errId(id + '.bio')}">${esc(s.bio)}</textarea>${errP(id + '.bio')}</div>
    ${charDisc(id)}
    ${disc(`more-${id}`, t('moreCard'), moreBody, { cls: 'su-cdisc' })}
    <div class="su-pc-f"><button type="button" class="btn sm su-quiet" data-reset="${id}" aria-label="${esc(t('resetL', m.original.name))}">${icon('refresh', 14)}${t('reset')}</button></div>`, hasErr(`${id}.`));
}
function exCard(x, i) {
  const k = x.key, pk = `x-${k}`, ek = f => `extra.${k}.${f}`, title = clean(x.name) || t('exNew', i + 1);
  return prow(pk, `<span class="chip">${t('candChip')}</span>`, `
    <div class="su-pe-4">
      ${txt(`xn-${k}`, t('name'), `data-x="${k}" data-xf="name" maxlength="24" placeholder="${esc(t('exNew', i + 1))}"`, x.name, ek('name'))}
      ${txt(`xr-${k}`, t('role'), `data-x="${k}" data-xf="role" maxlength="60"`, x.role, ek('role'))}
      ${txt(`xc-${k}`, t('city'), `data-x="${k}" data-xf="city" maxlength="40" placeholder="${esc(cityNow())}"`, x.city, ek('city'))}
      ${txt(`xa-${k}`, t('age'), `data-x="${k}" data-xf="age" maxlength="2" inputmode="numeric" placeholder="${esc(t('agePh'))}"`, x.age, ek('age'))}
    </div>
    <div class="su-pc-row"><div class="su-f"><label for="xd-${k}">${t('dept')}</label><select id="xd-${k}" data-x="${k}" data-xf="dept">${deptOptions(x.dept)}</select></div>
      <div class="su-f"><span class="su-flab" aria-hidden="true">${t('gender')}</span>${genderSeg(pk, `xg-${k}`, x.gender, `data-x="${k}" data-xf="gender"`)}</div></div>
    <div class="su-f"><div class="su-fl"><label for="xb-${k}">${t('bio')}</label><span class="su-count" id="xbc-${k}">${t('count', x.bio.length, 300)}</span></div>
      <textarea id="xb-${k}" data-x="${k}" data-xf="bio" maxlength="300" rows="2" placeholder="${esc(t('bioPh'))}" aria-describedby="xbc-${k} ${errId(ek('bio'))}">${esc(x.bio)}</textarea>${errP(ek('bio'))}</div>
    <div class="su-f"><label for="xs-${k}">${t('skills')}</label><input type="text" id="xs-${k}" data-x="${k}" data-xf="skills" maxlength="120" autocomplete="off" placeholder="${esc(t('skillsPh'))}" value="${esc(x.skills)}" aria-describedby="${errId(ek('skills'))}">${errP(ek('skills'))}</div>
    ${charDisc(pk)}
    <div class="su-pc-f"><button type="button" class="btn sm su-quiet" data-xdel="${k}" aria-label="${esc(t('exRemoveL', title))}">${icon('x', 14)}${t('exRemove')}</button></div>`, hasErr(`extra.${k}.`));
}
function team() {
  const all = base(), hired = all.filter(m => m.hired), rest = all.filter(m => !m.hired);
  const restBad = rest.some(m => hasErr(`${m.id}.`));
  const left = Math.max(0, view.room - st.extra.length);
  const birja = view.birja?.fromEnv ? '' : disc('adv', t('adv'), `<div class="su-f"><label for="fBirja">${t('birja')}</label><input type="text" id="fBirja" data-f="birja" inputmode="url" maxlength="200" autocomplete="url" spellcheck="false" placeholder="${esc(t('birjaPh'))}" value="${esc(st.birja)}" aria-describedby="hBirja ${errId('birja.url')}">
      <p class="hint small muted" id="hBirja">${t('birjaHint')}</p>${errP('birja.url')}</div>`, { force: !!st.errors['birja.url'], cls: 'su-sec' });
  return `<h1 tabindex="-1">${t('teamH')}</h1><p class="su-lead">${t('teamLead')}</p>
    <h2 class="su-h2">${t('hiredH', hired.length)}</h2>
    <ul class="su-plist">${hired.map(card).join('')}</ul>
    ${rest.length ? disc('notHired', t('notHired', rest.length), `<ul class="su-plist">${rest.map(card).join('')}</ul>`, { force: restBad, cls: 'su-sec su-more' }) : ''}
    <section class="su-sec" aria-labelledby="exH">
      <h2 class="su-h2" id="exH" tabindex="-1">${t('exH')}</h2>
      <p class="small muted su-exp"><b id="exRoom">${t('exRoom', left)}</b> ${t('exP')}</p>
      ${st.extra.length ? `<ul class="su-plist">${st.extra.map(exCard).join('')}</ul>` : ''}
      ${left ? `<button type="button" class="btn su-add" id="suAdd">${icon('plus', 18)}${t('exAdd')}</button>` : ''}
      ${errP('extra.count')}
    </section>
    ${birja}
    ${nav()}`;
}

/* ---------------- önizləmə ---------------- */
// Otaq: divar (lövhə: loqo + ad böyük hərflə, afişa vurğu rəngində), personajlar, masalar, döşəmə.
// Bayram bəzəyi: kiçik, tanınan şəkil (Yeni il: nöqtəli küknar; Novruz: lentli səməni; ad günü: şarlar).
const DECOR_SVG = {
  'yeni-il': '<path fill="#6b4e3d" d="M13 42h4v7h-4z"/><path fill="#2f6b4f" d="M15 5 23 20H7zM15 14l10 18H5zM15 24l12 20H3z"/><circle cx="15" cy="5" r="2.2" fill="#d9a441"/><g fill="#c0392b"><circle cx="12" cy="18" r="1.6"/><circle cx="19" cy="28" r="1.6"/><circle cx="9" cy="38" r="1.6"/></g><g fill="#d9a441"><circle cx="18" cy="17" r="1.4"/><circle cx="11" cy="29" r="1.4"/><circle cx="21" cy="39" r="1.4"/><circle cx="15" cy="34" r="1.4"/></g>',
  novruz: '<path fill="#4f9a4a" d="M7 44V27l2 4 1.5-6L12 31l1.5-7L15 31l1.5-7L18 31l1.5-6L21 31l2-4v17z"/><path fill="#c0392b" d="M6 36h18v3.2H6z"/><path fill="#c0392b" d="m15 37.6-4-3.2v6.4zM15 37.6l4-3.2v6.4z"/><ellipse cx="15" cy="45.5" rx="13.5" ry="3" fill="#efe9dc" stroke="#b9b4a8" stroke-width=".8"/>',
  'ad-gunu': '<g fill="none" stroke="#4a504c" stroke-width=".7"><path d="M8 19 15 48M16 15 15 48M23 21 15 48"/></g><ellipse cx="8" cy="12" rx="5.2" ry="6.8" fill="#c0392b"/><ellipse cx="16" cy="8" rx="5.2" ry="6.8" fill="#d9a441"/><ellipse cx="23" cy="14" rx="5.2" ry="6.8" fill="#36546b"/>',
};
// Otaq: divar (lövhə: loqo + ad böyük hərflə, afişa və ya çərçivə), bitkilər, bayram bəzəyi, personajlar, masalar və stullar, döşəmə, işıq çaları.
function room(lk, cls = '', people = '') {
  const wall = lk.wall || 'isti', floor = lk.floor || 'travertin', acc = lk.accent || DEF_ACCENT, mini = cls === 'mini';
  const desks = lk.furniture ? DESK[lk.furniture] : DESK_MIX, chair = CHAIR[lk.chairs] || acc;
  const dark = wall === 'kerpic' || wall === 'tund';
  const sign = mini ? '' : `<div class="pv-sign" style="color:${dark ? '#f4ede2' : '#34312b'}">${st.hasLogo && st.logoSrc ? `<img src="${esc(st.logoSrc)}" alt="">` : ''}<span>${esc((st.company.trim() || view.defaults.company).toUpperCase())}</span></div>`;
  const ink = inkFor(acc).ink, art = lk.art || 'afisa';
  const wallArt = art === 'yox' ? '' : art === 'sade' ? '<span class="pv-poster pv-frame"></span><span class="pv-poster pv-frame f2"></span>'
    : `<span class="pv-poster" style="background:${acc}"><i style="background:${ink}"></i><i style="background:${ink}"></i></span>`;
  const plants = Array.from({ length: PLANT_N[lk.plants] ?? 2 }, (_, i) => `<span class="pv-plant p${i + 1}"></span>`).join('');
  const dec = mini ? '' : decorFor(lk), light = lk.light === 'isti' || lk.light === 'soyuq' ? `<span class="pv-light li-${lk.light}"></span>` : '';
  return `<div class="pv-room ${cls}" aria-hidden="true">
    <div class="pv-wall sw-w-${wall}">${sign}${wallArt}<span class="pv-win"></span>${plants}${dec ? `<svg class="pv-decor" viewBox="0 0 30 50">${DECOR_SVG[dec]}</svg>` : ''}</div>
    <div class="pv-people">${people}</div>
    <div class="pv-desks">${[0, 1, 2].map(i => `<span class="pv-desk" style="background:${desks[i % desks.length]}"><i style="background:${chair}"></i></span>`).join('')}</div>
    <div class="pv-floor sw-f-${floor}"></div>${light}</div>`;
}
function paintPreview() {
  const side = $('suSide'); if (!side || !view) return;
  side.hidden = false;
  const hired = base().filter(m => m.hired).map(m => m.id), ex = st.extra.map(x => `x-${x.key}`);
  const show = [...hired.slice(0, 7), ...ex.slice(0, Math.max(0, 9 - Math.min(7, hired.length)))];
  const people = show.map(pk => fig(pk, pk.startsWith('x-') ? 'cand' : '')).join('');
  const subs = view.providers.filter(p => !isOff(p.id)).map(p => {
    const on = usable(p.id);
    return `<li class="${on ? 'on' : ''}">${on ? icon('check', 14) : '<span class="pv-dot" aria-hidden="true"></span>'}<span>${esc(p.label)}</span><span class="sr-only">: ${on ? t('stOk') : t('stNoInstall')}</span></li>`;
  }).join('');
  const any = view.providers.some(p => usable(p.id));
  const kind = clean(st.profile.kind), city = clean(st.profile.city);
  const last = st.home || st.step === STEPS.length - 1;
  const decNow = decorFor(st.look), decTxt = st.look.decor ? t('pvDecor', t(LOOK_PRE.decor + st.look.decor)) + (st.look.decor === 'auto' && !decNow ? ` (${t('pvDecorOff')})` : '') : '';
  const sum = last ? `<dl class="pv-sum">
      <dt>${t('pvSumSubs')}</dt><dd>${any ? view.providers.filter(p => usable(p.id)).map(p => esc(p.label)).join(', ') : t('demo')}</dd>
      <dt>${t('pvSumLook')}</dt><dd>${esc(lookTxt())}</dd>
      <dt>${t('pvSumNew')}</dt><dd>${st.extra.length ? st.extra.map(x => esc(clean(x.name) || '…')).join(', ') : t('pvNone')}</dd></dl>` : '';
  side.innerHTML = `<div class="pv">
    <div class="pv-top"><h2 id="pvH">${t('pvH')}</h2><span class="small muted">${t('pvLive')}</span></div>
    ${room(st.look, '', people)}
    <p class="sr-only">${esc(t('pvTeamSr', show.map(nameOf).join(', ')))}</p>
    <div class="pv-meta">
      <p class="pv-co">${esc(st.company.trim() || view.defaults.company)}${kind || city ? `<span class="small muted">${esc([kind, city].filter(Boolean).join(' · '))}</span>` : ''}</p>
      <p class="small muted">${esc(t('pvBoss', st.boss.trim() || view.defaults.boss))} · ${esc(t('pvTeam', hired.length, st.extra.length))}</p>
      ${decTxt ? `<p class="small muted">${esc(decTxt)}</p>` : ''}
    </div>
    <div class="pv-subs"><p class="pv-lab">${t('pvSubs')}</p><ul>${subs}</ul>${any ? '' : `<p class="small pv-demo">${t('pvDemo')}</p>`}</div>
    ${sum}</div>`;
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
  if (st.home || st.step !== s) { st.home = false; st.step = s; render(); }
  const target = document.querySelector('#suMain [aria-invalid=true]') || document.querySelector('#suMain .su-err:not([hidden])'); // səhifədəki sıra ilə birinci
  for (let d = target?.closest('details'); d; d = d.parentElement?.closest('details')) { d.open = true; if (d.dataset.open) st.open[d.dataset.open] = true; } // iç-içə bölmələrin hamısı
  if (target?.classList.contains('su-err')) target.setAttribute('tabindex', '-1');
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
    if (STEPS[st.step] === 'ai') rerender(); else paintPreview();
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
    paintPreview();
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
// Loqo bir dəfə yüklənir və yerli obyekt linki ilə göstərilir: server no-store göndərir, hər çəkilişdə yenidən sorğu olmasın.
function setLogoSrc(file) { if (st.logoSrc) URL.revokeObjectURL(st.logoSrc); st.logoSrc = file ? URL.createObjectURL(file) : ''; }
async function fetchLogo() {
  if (!st.hasLogo) return;
  try { const r = await fetch('/api/setup/logo', { cache: 'no-store' }); if (r.ok) { setLogoSrc(new File([await r.arrayBuffer()], 'logo', { type: r.headers.get('content-type') || 'image/png' })); paintLogo(); paintPreview(); } } catch { /* loqo görünməsə də ayarlar işləyir */ }
}
const paintLogo = () => { const box = $('suLogo'); if (box) { box.innerHTML = logoBlock(); wireLogo(); } paintLookSums(); };
async function uploadLogo(file) {
  if (!file) return;
  if (!LOGO_TYPES.includes(file.type)) { st.logoMsg = t('logoType'); paintLogo(); $('fLogo')?.focus(); say(st.logoMsg); return; }
  if (file.size > LOGO_MAX) { st.logoMsg = t('logoBig'); paintLogo(); $('fLogo')?.focus(); say(st.logoMsg); return; }
  st.logoBusy = true; st.logoMsg = t('logoUp'); paintLogo();
  try {
    const r = await fetch('/api/setup/logo', { method: 'POST', headers: { 'content-type': file.type }, body: file });
    const j = await r.json().catch(() => ({}));
    if (r.ok) { st.hasLogo = true; setLogoSrc(file); st.logoMsg = t('logoOk'); }
    else st.logoMsg = r.status === 413 ? t('logoBig') : r.status === 415 ? t('logoType') : j.error || t('logoFail');
  } catch { st.logoMsg = t('logoFail'); }
  st.logoBusy = false; paintLogo(); paintPreview(); $('fLogo')?.focus(); say(st.logoMsg);
}
async function deleteLogo() {
  st.logoBusy = true; paintLogo();
  try {
    const r = await fetch('/api/setup/logo', { method: 'DELETE' });
    if (r.ok) { st.hasLogo = false; setLogoSrc(null); st.logoMsg = t('logoGone'); } else st.logoMsg = t('saveFail');
  } catch { st.logoMsg = t('saveFail'); }
  st.logoBusy = false; paintLogo(); paintPreview(); $('fLogo')?.focus(); say(st.logoMsg);
}
function wireLogo() {
  const f = $('fLogo'); if (f) f.onchange = () => { const file = f.files?.[0]; f.value = ''; uploadLogo(file); };
  const d = $('suLogoDel'); if (d) d.onclick = deleteLogo;
  const z = $('suDrop'); if (!z) return;
  z.ondragover = e => { e.preventDefault(); z.classList.add('over'); };
  z.ondragleave = () => z.classList.remove('over');
  z.ondrop = e => { e.preventDefault(); z.classList.remove('over'); if (!st.logoBusy) uploadLogo(e.dataTransfer?.files?.[0]); };
}
// Zonadan kənara atılan fayl brauzerdə açılıb yazılanları silməsin
window.addEventListener('dragover', e => e.preventDefault());
window.addEventListener('drop', e => e.preventDefault());

/* ---------------- hadisələr ---------------- */
function go(d) {
  if (st.home) return;
  if (d > 0) {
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
  render(); say(st.msg); ($('suSave') || document.querySelector('[data-save]'))?.focus();
}
const trySave = () => { st.errors = validate(); if (focusFirstError()) { paintChrome(); return; } save(payload()); };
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
  Object.assign(st.staff[id], { name: m.original.name, role: m.original.role, gender: defGender(id), dept: m.original.dept, lk: {}, traits: [], city: '', age: '', bio: '' });
  if (Object.keys(st.errors).length) st.errors = validate();
  render();
  document.querySelector(`[data-reset="${id}"]`)?.focus();
  say(`${m.original.name}: ${t('reset')}`);
}
function addExtra() {
  if (st.extra.length >= view.room) return;
  const k = ++exSeq;
  st.extra.push({ key: k, name: '', role: '', gender: 'f', dept: view.depts[0]?.id || '', bio: '', skills: '', city: '', age: '', lk: {}, traits: [], keep: {} });
  st.open[`p-x-${k}`] = true;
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
  (next ? $(`xn-${next.key}`) : $('suAdd') || $('exH'))?.focus();
  say(`${t('exRemoved', name)}. ${t('exRoom', view.room - st.extra.length)}`);
}
function setAccent(v, fromPicker = false) {
  st.look.accent = v;
  const c = $('suPrevC'); if (c) c.innerHTML = contrastHtml();
  if (fromPicker) document.querySelectorAll('[data-accent]').forEach(r => { r.checked = r.value === v; });
  else if ($('fAccent')) $('fAccent').value = v || DEF_ACCENT;
  syncStyles(); paintLookSums();
  if (st.errors['look.accent']) recheckErrors();
  paintPreview();
}
const syncStyles = () => document.querySelectorAll('[data-style]').forEach(r => { r.checked = styleOn(STYLES.find(s => s.id === r.value)); });
// Personaj dəyişəndə: kartdakı avatar və önizləmə yenilənir, forma yenidən çəkilmir (fokus qalır).
function paintPerson(pk) { const av = $(`av-${pk}`); if (av) av.innerHTML = fig(pk); paintRow(pk); paintPreview(); }
function randomLook(pk) {
  const o = who(pk), r = a => a[Math.floor(Math.random() * a.length)];
  const styles = APPEARANCE.style.filter(s => o.gender === 'f' || (s !== 'long' && s !== 'bun'));
  o.lk = { skin: r(APPEARANCE.skin), hair: r(APPEARANCE.hair), style: r(styles), acc: r(APPEARANCE.acc), top: r(APPEARANCE.top) };
  const body = $(`chb-${pk}`); if (body) { body.innerHTML = charBody(pk); wireChar(body); }
  paintPerson(pk); $(`rnd-${pk}`)?.focus();
  say(t('randomDone', nameOf(pk)));
}
function wireChar(root) {
  root.querySelectorAll('[data-ch]').forEach(i => (i.onchange = () => { const o = who(i.dataset.ch); o.lk = { ...o.lk, [i.dataset.ck]: i.value }; paintPerson(i.dataset.ch); if (hasErr(i.dataset.ch)) recheckErrors(); }));
  root.querySelectorAll('[data-tr]').forEach(c => (c.onchange = () => {
    const pk = c.dataset.tr, o = who(pk);
    if (c.checked) { if (o.traits.length >= 3) { c.checked = false; say(t('traitsMax')); return; } o.traits = [...o.traits, c.value]; }
    else o.traits = o.traits.filter(x => x !== c.value);
    const box = c.closest('fieldset');
    box.querySelectorAll('[data-tr]').forEach(x => { x.disabled = o.traits.length >= 3 && !x.checked; });
    $(`trh-${pk}`).textContent = t('traitsHint', o.traits.length);
    recheckErrors();
  }));
  root.querySelectorAll('[data-rnd]').forEach(b => (b.onclick = () => randomLook(b.dataset.rnd)));
}

function wire() {
  const main = $('suMain');
  main.querySelectorAll('[data-go]').forEach(b => (b.onclick = () => go(+b.dataset.go)));
  main.querySelectorAll('[data-save]').forEach(b => (b.onclick = trySave));
  main.querySelectorAll('[data-copy]').forEach(b => (b.onclick = () => copy(b)));
  main.querySelectorAll('[data-move]').forEach(b => (b.onclick = () => move(b.dataset.id, +b.dataset.move)));
  main.querySelectorAll('[data-reset]').forEach(b => (b.onclick = () => reset(b.dataset.reset)));
  main.querySelectorAll('[data-conn]').forEach(b => (b.onclick = () => connect(b)));
  main.querySelectorAll('[data-use]').forEach(c => (c.onchange = () => {
    if (c.checked) st.off.delete(c.dataset.use); else st.off.add(c.dataset.use);
    render(); document.querySelector(`[data-use="${c.dataset.use}"]`)?.focus();
  }));
  main.querySelectorAll('[data-home]').forEach(b => (b.onclick = () => { st.home = true; st.msg = ''; render(true); }));
  main.querySelectorAll('[data-step]').forEach(b => (b.onclick = () => { st.home = false; st.step = +b.dataset.step; st.msg = ''; render(true); }));
  const moreN = () => { const el = $('moreN'); if (el) el.textContent = t('moreN', moreCount()); };
  main.querySelectorAll('[data-f]').forEach(i => (i.oninput = () => { st[i.dataset.f] = i.value; recheckErrors(); paintPreview(); syncLater(); moreN(); }));
  main.querySelectorAll('[data-pf]').forEach(i => (i.oninput = () => {
    const k = i.dataset.pf; st.profile[k] = i.value;
    if ($(`pc-${k}`)) $(`pc-${k}`).textContent = t('count', i.value.length, PROFILE_FIELDS[k]);
    if (st.errors[`profile.${k}`]) recheckErrors();
    paintPreview(); moreN();
  }));
  main.querySelectorAll('[data-kind]').forEach(r => (r.onchange = () => {
    const other = r.value === 'other', box = $('kindOtherBox'), inp = $('pf-kind');
    st.kindOther = other; box.hidden = !other;
    if (other) { st.profile.kind = inp.value; inp.focus(); } else st.profile.kind = t('kinds')[+r.value];
    recheckErrors(); paintPreview();
  }));
  main.querySelectorAll('[data-s]').forEach(i => {
    const set = () => {
      const s = st.staff[i.dataset.id], f = i.dataset.s;
      if (f === 'age') i.value = i.value.replace(/\D/g, '');
      s[f] = i.value;
      if (f === 'bio') $(`bc-${i.dataset.id}`).textContent = t('count', i.value.length, 400);
      if (f === 'gender' && i.value === 'm' && ['long', 'bun'].includes(s.lk.style)) delete s.lk.style;
      recheckErrors();
      if (['name', 'gender'].includes(f)) { paintPerson(i.dataset.id); if (f === 'gender') refreshChar(i.dataset.id); } else paintRow(i.dataset.id);
    };
    if (i.type === 'radio' || i.tagName === 'SELECT') i.onchange = set; else i.oninput = set;
  });
  main.querySelectorAll('[data-xf]').forEach(i => {
    const set = () => {
      const x = st.extra.find(e => e.key === +i.dataset.x); if (!x) return;
      if (i.dataset.xf === 'age') i.value = i.value.replace(/\D/g, '');
      x[i.dataset.xf] = i.value;
      if (i.dataset.xf === 'bio') $(`xbc-${x.key}`).textContent = t('count', i.value.length, 300);
      if (i.dataset.xf === 'gender' && i.value === 'm' && ['long', 'bun'].includes(x.lk.style)) delete x.lk.style;
      if (i.dataset.xf === 'name') document.querySelector(`[data-xdel="${x.key}"]`)?.setAttribute('aria-label', t('exRemoveL', clean(x.name) || t('exNew', st.extra.indexOf(x) + 1)));
      recheckErrors();
      if (['name', 'gender'].includes(i.dataset.xf)) { paintPerson(`x-${x.key}`); if (i.dataset.xf === 'gender') refreshChar(`x-${x.key}`); } else paintRow(`x-${x.key}`);
    };
    if (i.type === 'radio' || i.tagName === 'SELECT') i.onchange = set; else i.oninput = set;
  });
  main.querySelectorAll('[data-xdel]').forEach(b => (b.onclick = () => removeExtra(+b.dataset.xdel)));
  main.querySelectorAll('[data-strat]').forEach(r => (r.onchange = () => { st.strategy = r.value; }));
  main.querySelectorAll('[data-accent]').forEach(r => (r.onchange = () => setAccent(r.value)));
  main.querySelectorAll('[data-look]').forEach(r => (r.onchange = () => { st.look[r.dataset.look] = r.value; syncStyles(); paintLookSums(); paintPreview(); }));
  main.querySelectorAll('[data-style]').forEach(r => (r.onchange = () => {
    const s = STYLES.find(x => x.id === r.value);
    for (const k of STYLE_KEYS) if (k !== 'accent') st.look[k] = s[k];
    document.querySelectorAll('[data-look]').forEach(x => { x.checked = x.value === st.look[x.dataset.look]; });
    setAccent(s.accent);
    document.querySelectorAll('[data-accent]').forEach(x => { x.checked = x.value === s.accent; });
    say(t('style_' + s.id));
  }));
  $('fAccent') && ($('fAccent').oninput = e => setAccent(e.target.value.toLowerCase(), true));
  $('suLookReset') && ($('suLookReset').onclick = () => {
    st.look = noLook();
    render(); $('suLookReset')?.focus(); say(t('lookResetDone'));
  });
  $('suAdd') && ($('suAdd').onclick = addExtra);
  $('suRecheck') && ($('suRecheck').onclick = e => recheck(e.currentTarget));
  $('suSave') && ($('suSave').onclick = trySave);
  wireDrive();
  wireChar(main);
  wireKeys();
  wireLogo();
  tickElapsed();
}
// Görünüş redaktoru açıqdırsa yenidən çək (cins dəyişəndə saç düzümü siyahısı dəyişir)
function refreshChar(pk) { const body = $(`chb-${pk}`); if (body && body.childElementCount) { body.innerHTML = charBody(pk); wireChar(body); paintErrors(); } }
// Açılan bölmələrin vəziyyəti; görünüş redaktoru açılanda çəkilir
$('suMain').addEventListener('toggle', e => {
  const d = e.target; if (d.tagName !== 'DETAILS' || !d.dataset.open) return;
  st.open[d.dataset.open] = d.open;
  if (d.open && d.dataset.char) { const body = $(`chb-${d.dataset.char}`); if (!body.childElementCount) { body.innerHTML = charBody(d.dataset.char); wireChar(body); paintErrors(); } }
}, true);
$('suSteps').addEventListener('click', e => { const b = e.target.closest('[data-step]'); if (b) { st.home = false; st.panel = ''; st.step = +b.dataset.step; st.msg = ''; render(true); } });
$('suAccounts')?.addEventListener('click', () => { st.panel = 'accounts'; st.home = false; st.msg = ''; render(true); });
document.querySelectorAll('[data-lang]').forEach(b => (b.onclick = () => {
  L = b.dataset.lang;
  if (!view) { load(); return; }
  if (Object.keys(st.errors).length) st.errors = validate(); // mesajlar yeni dildə
  render(); b.focus();
}));

/* ---------------- yükləmə ---------------- */
async function load() {
  const main = $('suMain');
  main.innerHTML = `<p class="su-empty" role="status">${t('loading')}</p>`;
  try {
    const r = await fetch('/api/setup', { cache: 'no-store' });
    if (!r.ok) throw new Error(r.status);
    fromView(await r.json());
    if (new URLSearchParams(location.search).has('hesab')) { st.panel = 'accounts'; st.home = false; }
    render();
    fetchLogo();
  } catch {
    if (!view) L = (navigator.language || '').toLowerCase().startsWith('az') ? 'az' : 'en';
    paintChrome();
    main.innerHTML = `<h1 tabindex="-1">${t('title')}</h1><p class="su-note warn" role="alert">${t('loadFail')}</p>
      <div class="su-nav"><button type="button" class="btn primary" id="suRetry">${icon('refresh', 16)}${t('retry')}</button><a class="btn" href="/?skip">${t('openOffice')}</a></div>`;
    $('suRetry').onclick = load;
  }
}
load();

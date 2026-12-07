# Marketinq HQ: canlı agentlərin yaşadığı 3D ofis

> **Ulduz Marketinq**, Bakıda kiçik marketinq agentliyi. Burada 21 nəfər işləyir, siz isə onun rəhbərisiniz.
> Yaxınlaşıb danışırsınız, tapşırıq verirsiniz. Hər birinin öz həyatı, öz fikri və öz danışıq tərzi var.

![Marketinq HQ, gündüz](docs/screenshot-gunduz.jpg)

**[English version →](README.en.md)**

Marketinq HQ brauzerdə işləyən 3D ofis simulyasiyasıdır. İçindəki hər personaj real dil modeli agentidir: öz xarakteri, öz yaddaşı və öz peşəsi var. Kopirayter sloqan yazır, SEO mütəxəssisi açar sözləri seçir, analitik hesabat çıxarır. Bir kampaniya başladanda 11 nəfər işi növbə ilə bir-birinə təhvil verir.

Layihə Three.js, kiçik Node.js server, [Claude Code](https://docs.anthropic.com/en/docs/claude-code) CLI və yaddaş üçün [Ruflo](https://github.com/ruvnet/ruflo) üzərində qurulub. Heç bir build addımı yoxdur. Three.js `public/vendor/` qovluğunda yerli saxlanır, brauzer kənar saytdan heç nə yükləmir.

---

## Mündəricat

- [Hekayə](#hekayə)
- [Nə edə bilərsiniz](#nə-edə-bilərsiniz)
- [Kampaniya brifi və KPI hesabatı](#kampaniya-brifi-və-kpi-hesabatı)
- [Real hesablar](#real-hesablar)
- [Ekran görüntüləri](#ekran-görüntüləri)
- [Tez başlanğıc](#tez-başlanğıc)
- [İlk işə salma siyahısı](#ilk-işə-salma-siyahısı)
- [Mühit dəyişənləri](#mühit-dəyişənləri)
- [Abunəliklər](#abunəliklər)
- [Rejimlər](#rejimlər)
- [Xərc və limitlər](#xərc-və-limitlər)
- [Komanda](#komanda)
- [Necə işləyir](#necə-işləyir)
- [Yaddaş və Ruflo](#yaddaş-və-ruflo)
- [Təhlükəsizlik](#təhlükəsizlik)
- [Fərdiləşdirmə](#fərdiləşdirmə)
- [Layihə strukturu](#layihə-strukturu)
- [Hüdudlar](#hüdudlar)
- [Töhfə vermək](#töhfə-vermək)
- [Lisenziya](#lisenziya)

---

## Hekayə

Ulduz Marketinqi siz (**Rəhbər**) 2018-ci ildə iki otaqda açmısınız. İndi agentliyin ofisi Fəvvarələr meydanının yaxınlığındakı binanın aşağı mərtəbəsindədir. Ofis ilkin 6 nəfərlə başlayır və heyəti genişləndirmək olur.

Hər personajın öz tarixi var: Murad bağlanan qəzetdən gəlib və roman yazır, Nərmin Mingəçevirdən təzə gəlib və hamıya "siz" deyir, Zaur Statistika Komitəsindən gəlib və mənbəsiz rəqəmə inanmır. İş haqqında fikirləri var və zəif ideyaya "bəli" demirlər. Kimin kimlə dost olduğu, kimin kimlə mübahisə etdiyi söhbətlərdə görünür. Gördükləri iş və sizinlə söhbətlər yaddaşlarında qalır.

Qaydalar: [docs/WORLD.md](docs/WORLD.md).

Bütün hekayə və bələdçi sağ paneldəki **İdarəetmə → Ayarlar → Ofisin kitabı** bölməsindədir (`?`).

## Nə edə bilərsiniz

| | |
|---|---|
| **İzləmək** | Binanın çölünə, aşağı ofisə və yuxarıdakı mətbəx və istirahət sahəsinə keçin. Kameranı fırladın və yaxınlaşın. Personajların işi və istirahəti Bakı vaxtına uyğun görünür. |
| **Danışmaq** | Kiminsə yanına yaxınlaşın, **Danış** düyməsi çıxır (`Enter`). Personaj sizə dönür, əl yelləyir və öz xarakterində cavab verir. |
| **Tapşırıq vermək** | Personajın kartında **Tapşırıq** tabı. Tapşırıq real agentə gedir; yazdığı mətn nitq balonunda axır, hazır olanda nəticə linki çıxır. Altında **Qəbul et** və **Yenidən et** (irad ilə) düymələri var. |
| **Kampaniya** | Brifi yazın, heyəti yoxlayın və təsdiqləyin. Komanda 11 mərhələni ardıcıllıqla icra edir. Buraxılan mərhələlər yekunda ayrıca göstərilir. |
| **Komanda işi** | Böyük tapşırığı Elvin (CMO) hissələrə bölür, bir neçə nəfər eyni vaxtda işləyir, sonra Elvin birləşdirir. |
| **Yaddaş** | Hər personaj ofisdə yaşadıqlarını xatırlayır. Dünən nə danışdığınızı bu gün yada sala bilər. Kartdakı **Yaddaş** tabında xatirələr görünür. |
| **Şəxsiləşdirmə** | Sehrbazda şirkətin sahəsi, hekayəsi, müştəriləri və brendi; ofisin rəngi, divar və döşəmə, divarda loqo; işçilərin adı, cinsi, vəzifəsi, şöbəsi; boş masalara 4-ə qədər yeni işçi. İşçilər sizin şirkətinizə uyğun danışır və işləyir. |
| **İş birjası** | Çıxardığınız işçini (razı olsanız) başqa ofislər işə götürə bilir, siz də onların çıxardıqlarını. Yalnız CV gedir, yaddaş və şirkət məlumatı sizdə qalır. Cloudflare-də pulsuz qurulur: [docs/BIRJA.md](docs/BIRJA.md). |
| **Ofis daxili söhbət** | İşçilər arada bir-biri ilə qısa danışır: iş, ofis xəbərləri, gündəlik mövzular. Söhbət ekranda balonlarla görünür və hər ikisinin yaddaşına düşür. |
| **Google Drive** | Nəticəni bir düymə ilə Drive-da yeni Doc və ya Sheet kimi yaradın (şirkətin ofis qovluğunda). Mövcud fayllarınız dəyişmir. Claude abunəliyi ilə. |
| **Təkliflər** | İşçilər bəzən özləri Rəhbərə qısa təklif yazır (son işlərinə əsaslanaraq). Ofis panelindəki "Təkliflər" bölməsində qəbul edirsiniz (həmin işçiyə tapşırıq verilir) və ya saxlayırsınız. Gündə ən çox 3, yalnız gündəlik iş limitinin yarısı aşılmayıbsa. `INITIATIVE=0` söndürür. |
| **Komanda Mərkəzi** | Göstərici düyməsindən gedən işləri, növbəni, xərci, son hadisələri və yüklənmiş KPI hesabatını görün. |
| **Nəticələr** | Bütün işlər `outputs/` qovluğuna Markdown kimi yazılır. |

## Kampaniya brifi və KPI hesabatı

- **İdarəetmə paneli** (`/operations.html`) kampaniyaları, tapşırıqları, KPI tarixçəsini və nəticələr arxivini 3D səhnəsiz açır. 3D ofisdən də eyni işlərə keçmək mümkündür.
- **Kampaniya → Brifi yoxla.** Məqsədi, auditoriyanı, kanalları, son tarixi və materialları yazın. İlkin seçim heyətdəki icraçılara uyğun mərhələləri daxil edir. Mərhələləri və icraçıları dəyişmək, bir neçə qaralama saxlamaq, hər mərhələdən sonra insan təsdiqi istəmək, icraya fasilə vermək və davam etmək mümkündür. `MAX_ACTIVE_CAMPAIGNS` paralel icra sayını təyin edir (ilkin 2).
- **İdarəetmə paneli → Kampaniyalar.** Mərhələnin nəticəsini açın, qəbul edin və ya iradla qaytarın. İraddan sonra asılı olan mərhələlər yeni nəticə əsasında yenidən işlənir. Motion mərhələsinin kadrlarından uyğun brauzerdə WebM, jingle mərhələsindən WAV faylı yükləmək olur.
- **KPI hesabatı → CSV şablonu.** Hər mənbə və hesabat dövrü üçün ayrı sətir yükləyə bilərsiniz. Mənbə və tarixlər (`YYYY-MM-DD`) vacibdir. Ölçülməyən xanaları boş saxlayın və hər sətirdə pul məbləğləri üçün bir valyuta kodundan istifadə edin. Tarixçədə eyni mənbənin dövrlərini müqayisə etmək və hesabatı kampaniyaya bağlamaq olur. Divar ekranı ən son hesabatı göstərir.
- **KPI və mənbələr → Mənbə ayarları.** Google Analytics 4, Instagram Professional üçün yalnız oxuma icazəli bağlantı saxlamaq olur. GA4 üçün davamlı bağlantı OAuth müştəri məlumatları və yeniləmə tokenindən istifadə edir. Instagram hesab üzrə hesabat verir. Digər mənbələrdə ofis kampaniyasına bağlamaq üçün platformadakı kampaniya ID-sini, GA4 üçün kampaniya adını yazın. Canlı avtonom növbədə gündəlik oxunu ayrıca aktivləşdirmək və ya seçilmiş hesabatı agentə vermək mümkündür.

## Real hesablar

Ayarlar səhifəsində **Hesablar**: Search Console, GA4 və Google Ads bir dəfə qoşulur, hər işçi yalnız öz rolunun hesabını oxuyur. Açar `outputs/marketing-accounts.json` faylında qalır (0600) və işçinin prosesinə düşmür. Addımlar: [docs/HESABLAR.md](docs/HESABLAR.md). Vəziyyət: `npm run connections`. KPI panelindəki köhnə mənbə forması ayrıdır və işçilərə getmir.

## Ekran görüntüləri

![Ofis gündüz](docs/screenshot-gunduz.jpg)

![Ofis gecə](docs/screenshot-gece.jpg)

![Komanda Mərkəzi](docs/screenshot-merkez.jpg)

Gündüz görünüşü, gecə keçidindən sonrakı görünüş və Komanda Mərkəzi paneli.

## Tez başlanğıc

**Ən asan yol:** repo-nu öz AI köməkçinizə (Codex, Claude Code, Gemini CLI) verin və deyin: *"Bu ofisi mənim üçün quraşdır"*. Köməkçi [AGENTS.md](AGENTS.md)-dəki təlimatla hər şeyi özü edir, sizə yalnız abunəliyə giriş etmək qalır.

Əl ilə: tələblər **Node.js 20+** və ən azı bir abunəliyin CLI-si (canlı rejim üçün): **Claude** (Claude Code), **ChatGPT** (Codex CLI) və ya **Gemini** (Gemini CLI).

```bash
git clone https://github.com/samigiman/marketinq-ofisi.git
cd marketinq-ofisi
npm install
```

Hansı abunəliyiniz varsa, onun CLI-sini quraşdırıb bir dəfə giriş edin (birini və ya bir neçəsini):

```bash
npm install -g @anthropic-ai/claude-code && claude auth login   # Claude
npm install -g @openai/codex && codex login                      # ChatGPT
npm install -g @google/gemini-cli && gemini                      # Gemini: "Sign in with Google"
```

Serveri başladın, brauzer özü açılır (`npm start` isə brauzeri açmadan başladır):

```bash
npm run app
```

**Proqram kimi:** Chrome və ya Edge-də ünvan sətrindəki "Quraşdır" ikonu (və ya menyu → "Install app"), Safari-də (macOS) File → Add to Dock. Ofis şirkətinizin adı ilə ayrıca pəncərədə açılır.

İlk açılışda quraşdırma sehrbazı abunəlikləri yoxlayır. Orada ofisin və işçilərin adlarını, vəzifələrini və abunəliklərini seçə bilərsiniz. Sonradan sağ paneldən **Ayarlar → Ofis ayarlarını aç** və ya `http://localhost:5180/setup.html` ünvanına keçin. [Abunəlik bələdçisi](docs/PROVIDERS.md)

Claude olmadan sınamaq üçün demo rejim:

```bash
npm run demo
```

Testlər (Claude çağırılmır): `npm test`.


## Proqram kimi işə salmaq (terminalsız)

Bir dəfə bu əmri işlədin:

```bash
npm run install-app
```

Bundan sonra ofis adi proqram kimi açılır: **macOS**-da `~/Applications` qovluğunda (Launchpad və Spotlight-da da görünür), **Windows**-da Başlat menyusunda və masaüstündə, **Linux**-da proqramlar menyusunda «Şirkətinizin adı ofisi» ikonu yaranır. İkona iki dəfə basanda ofis arxa planda başlayır və açılır; artıq işləyirsə sadəcə açılır.

**macOS-da** ofis öz proqramı kimi açılır: öz pəncərəsi, şirkətin adı və Dock-da öz ikonu olur (Chrome lazım deyil). Dock-da ikonun üstündə sağ klik → Seçimlər → «Dock-da saxla» ilə ikon həmişə orada qalır. Pəncərəni bağlasanız (⌘W) ofis arxa planda işləməyə davam edir, Dock ikonuna basanda pəncərə qayıdır. ⌘Q proqramı bağlayır, ofis yenə işləyir; ofisi tam söndürmək üçün proqram menyusunda «Ofisi söndür». ⌘R səhifəni yeniləyir. Başqa saytlara (Drive, GitHub, giriş səhifələri) keçidlər adi brauzerdə açılır, hesabatlar «Endirilənlər» qovluğuna yüklənir. Proqram quraşdırma zamanı bu kompüterdə yığılır, buna Apple-ın Command Line Tools paketi lazımdır. O yoxdursa, ofis əvvəlki kimi Chrome pəncərəsində açılır və əmr nə edəcəyinizi yazır: `xcode-select --install`, sonra `npm run install-app` yenidən.

**Windows və Linux-da** ofis ünvan sətri olmayan ayrıca brauzer pəncərəsində açılır (Chrome, Edge və ya Brave varsa; yoxdursa adi brauzerdə).

- **Kompüter açılanda özü başlasın:** `npm run install-app -- --login`.
- **Söndürmək:** Ofis panelinin sonunda «Ofisi söndür» və ya `npm run stop`.
- **Ayarlar:** arxa planda işləyən ofis mühit dəyişənlərini layihə qovluğundakı `.env` faylından oxuyur (`.env.example`-a baxın). Jurnal `outputs/server.log` faylındadır.
- **Silmək:** `npm run install-app -- --remove`. Yalnız ikon silinir, ofisin məlumatı qalır.
- İkon bu qovluğa işarə edir, ona görə ofis yenilənəndən sonra da işləyir. Qovluğu köçürsəniz və ya ofisin adını dəyişsəniz, əmri yenidən işlədin. Heç nə internetdən yüklənmir, admin icazəsi lazım deyil. Windows və Linux başladıcıları real cihazda hələ sınanmayıb.

## Yeniləmə

Yeni versiya çıxanda ofisin yuxarı sol küncündə **Yeniləmə var** görünür. Üstünə basanda nələrin dəyişdiyi yazılır. **Yenilə** düyməsi kodu endirir və `npm start` və ya `npm run app` ilə işə salınmış ofisi yenidən başladır. Jurnalın sonunda cari versiya və **Yeniləməni yoxla** düyməsi var.

- **Nə qalır:** ayarlarınız, işçiləriniz, yaddaş, işlər və şəkillər (`outputs/` və `yaddas/` qovluqları) yeniləmədən təsirlənmir.
- **Nə vaxt işləmir:** ofis git ilə yüklənməyibsə (zip), kodda yerli dəyişiklik varsa və ya iş gedirsə. Səbəb dialoqda yazılır, heç nə silinmir.
- **Təhlükəsizlik:** yeniləmə yalnız yüklədiyiniz mənbədən (`git remote` ünvanı) və yalnız irəli çəkilir. Düyməni yalnız ofisin kompüterindən basmaq olur, telefondan yox. Asılılıqlar quraşdırılmasa əvvəlki versiya saxlanılır.
- **Əl ilə:**

```bash
git pull
```

```bash
npm ci
```

Sonra serveri dayandırıb (Ctrl+C) yenidən başladın. Avtomatik yoxlama 6 saatdan bir olur; `UPDATE_CHECK=0` onu söndürür (düymə ilə yoxlamaq qalır).

## İlk işə salma siyahısı

1. **Node.js 20 və ya yuxarı.** `node -v` ilə yoxlayın.
2. **`npm install`.** Asılılıq yalnız Ruflo-dur (`ruflo@3.80.9`).
3. **Abunəlik CLI-si və giriş.** Ən azı biri: `claude auth login`, `codex login` və ya `gemini` ("Sign in with Google"). Heç biri girişli deyilsə server açılır, amma özü demo rejimə keçir. Vəziyyəti sehrbazdakı "Abunəliklər" addımı göstərir.
4. **Ruflo modeli.** İlk açılışda server çoxdilli embedding modelini (`multilingual-e5-small`, 8-bit, təxminən 118 MB) Hugging Face-dən `~/.cache/ruflo/models` qovluğuna endirir. Server bunu gözləmir. Model gələnə qədər xatirələr yalnız `yaddas/*.jsonl` fayllarına yazılır və semantik axtarış boş qayıdır. Növbəti açılışlarda yenidən endirilmir. İnternet yoxdursa və ya Ruflo lazım deyilsə: `MEMORY_RUFLO=0`.
5. **Demo rejim.** Claude olmadan baxmaq üçün `npm run demo`. Animasiya, söhbət balonları və görüşlər işləyir, cavablar nümunədir, xərc qeyd olunmur.
6. **Yoxlama.** Server açılanda konsolda rejim yazılır. Brauzerdə sağdakı **İdarəetmə** panelinin başlığı altında `Canlı`, `Demo` və ya `Simulyasiya` görünür. Rejimi əmr sətrindən də yoxlamaq olar.

   ```bash
   curl -s http://localhost:5180/api/health
   ```

   Cavabda `mode` (`live` və ya `mock`), `detail`, `model`, `chatModel`, `ruflo` (quraşdırılıb), `rufloReady` (model hazırdır), `rufloError` və `cost` sahələri var. Giriş edəndən sonra serveri söndürmədən `curl -s -X POST http://localhost:5180/api/recheck` rejimi yenidən yoxlayır.

Problem çıxsa: [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md).

## Mühit dəyişənləri

Server `.env` faylını özü oxumur, yalnız `process.env` işlədir. `.env.example` faylını kopyalayıb belə yükləyin:

```bash
cp .env.example .env
set -a; . ./.env; set +a; npm start
```

Hamısı ixtiyaridir. Standart dəyərlər koddan götürülüb. Qruplanmış və şərhli siyahı: [.env.example](.env.example).

| Dəyişən | Standart | Nə edir |
|---|---|---|
| `PORT` | `5180` | Server portu (yalnız `127.0.0.1`) |
| `OUT_DIR` | `./outputs` | Nəticələr, xərc qeydi, hadisə jurnalı, heyət faylı |
| `MODEL` | `sonnet` | Tapşırıq, kampaniya və komanda işi modeli |
| `CHAT_MODEL` | `haiku` | Söhbət, Ulduzgram, komanda planı və yaddaş əks etdirməsi modeli |
| `DOCS_MODEL` | `sonnet` | Ortaq qovluqdan material axtaran model |
| `CODEX_MODEL` | Codex-in standartı | Codex personajları üçün model (yalnız `CODEX=1`) |
| `MEMORY_DIR` | `./yaddas` | Xatirələrin və Ruflo bazasının qovluğu |
| `MEMORY_RUFLO` | açıq | `0`: Ruflo istifadə olunmur, yalnız yerli JSONL |
| `MEMORY_MODEL` | `e5` | `minilm`: köhnə ingilis modeli |
| `RUFLO_MAX` | `2` | Eyni anda ən çox Ruflo prosesi |
| `BACKFILL_MS` | `600000` | Ruflo-ya düşməyən xatirələrin sonradan köçürülmə aralığı, ms |
| `TRANSFORMERS_CACHE`, `HF_HOME` | `~/.cache/ruflo/models` | Embedding modelinin qovluğu |
| `MEMORY_DAY_MS` | `86400000` | Yaddaşda bir "günün" uzunluğu, ms (unutma sürəti) |
| `SWEEP_MS` | `3600000` | Unudulmuş xatirələrin qeyd olunma aralığı, ms |
| `CONSOLIDATE_MS` | `86400000` | Köhnə iş xatirələrinin yığılma aralığı, ms |
| `CONSOLIDATE_MIN_AGE_DAYS` | `14` | Yığımda xatirənin "köhnə" sayılma yaşı, gün |
| `CONSOLIDATE_KEEP_RECENT` | `60` | Hər işçidə yığımdan çıxarılan ən yeni işlə bağlı xatirə sayı |
| `CONSOLIDATE_FIRST_MS` | `600000` | Server açılandan ilk yığıma qədər, ms |
| `REFLECT_THRESHOLD` | `40` | Əks etdirmə üçün yığılmış əhəmiyyət balı həddi |
| `MOOD_TAU` | `40` | Əhvalın normala qayıtma müddəti, dəqiqə |
| `SOCIAL` | açıq | `0`: Ulduzgram söndürülür |
| `SOCIAL_MAX_PER_HOUR` | `40` | Ulduzgram üçün saatlıq model çağırışı limiti |
| `OFFICE_LIFE_INTERVAL_MIN` | `12` | Avtonom fəaliyyət cəhdləri arasında ən az vaxt, dəqiqə |
| `OFFICE_LIFE_DAILY` / `OFFICE_LIFE_OVERNIGHT_DAILY` | `18` / `6` | Bütün gün və gecə növbəsi üçün fəaliyyət limitləri |
| `SOCIAL_BUDGET_USD` | `1` | Ulduzgram-ın gündəlik xərc kvotası |
| `INITIATIVE` | açıq | `0`: işçilərin Rəhbərə özləri təklif yazması söndürülür |
| `INITIATIVE_MS` | `14400000` | Təklif cəhdləri arasında vaxt, ms (4 saat) |
| `INITIATIVE_MAX_PER_DAY` | `3` | Gündə ən çox təklif (bir işçidən ən çox bir) |
| `TALKS` | açıq | `0`: ofis daxili söhbətlər söndürülür |
| `BIRJA_URL` | ortaq birja | İş birjasının ünvanı, `off` söndürür ([docs/BIRJA.md](docs/BIRJA.md)) |
| `TALK_MS` | `360000` | Söhbətlər arasında vaxt, ms (6 dəq) |
| `COST_DAILY_USD` | `10` | İşlərin gündəlik xərc kvotası |
| `MAX_PARALLEL` | `3` | Eyni anda işləyən Claude prosesi |
| `QUEUE_MAX` | `40` | İş növbəsində gözləyən ən çox çağırış |
| `AI_PROVIDERS` | `claude,codex,gemini` | İcazə verilən abunəliklər (vergüllə). Siyahıda olmayan söndürülür |
| `TEAM_MAX` | `4` | Komanda işində ən çox hissə (2 ilə 5 arası) |
| `STUDY` | açıq | `0` özbaşına öyrənməni söndürür |
| `STUDY_MIN` | `45` | Özbaşına öyrənmə aralığı, dəqiqə |
| `STUDY_DAILY` | `4` | Gündə ən çox neçə öyrənmə (`0` limiti söndürür) |
| `WORLD_DAILY` | `2` | Gündə ən çox neçə yeni məkan tikilir (`0` və ya `off` limiti söndürür) |
| `WORLD_BUILD_MS` | `6000` | Tikinti animasiyasının və «tikilir» mərhələsinin uzunluğu (ms) |
| `WORLD_IDEAS` | açıq | `0`: işçilər özləri tikinti təklif etmir (Təşəbbüs açıq olsa da) |
| `CLOUDFLARED` | `cloudflared` | Müvəqqəti link üçün proqramın yolu |
| `UPDATE_CHECK` | açıq | `0` yeni versiyanın avtomatik yoxlanmasını söndürür |
| `UPDATE_CHECK_H` | `6` | Yoxlama aralığı, saat |
| `RESIGN` | açıq | `0` istefa ərizələrini söndürür |
| `RESIGN_AT` | `1` | Yorğunluq həddi: kiçik dəyər ərizəni tezləşdirir |
| `RESIGN_TAU_H` | `24` | Yorğunluğun keçmə müddəti, saat |
| `RESIGN_GAP_H` | `6` | İki istefa ərizəsi arasında ən az fasilə, saat |
| `GOSSIP` | `0.3` | Ofis söhbətlərinin hansı hissəsi qeybət olsun (`0` söndürür) |
| `IMAGE_DAILY` | `20` | Gündə ən çox neçə foto yaradılsın (`0` limiti söndürür) |
| `OPENAI_API_KEY`, `GEMINI_API_KEY` | boş | Foto üçün ödənişli açar (istəyə görə); işçilərin mühitinə verilmir |
| `IMAGE_MODEL_OPENAI`, `IMAGE_MODEL_GEMINI` | `gpt-image-1`, `gemini-2.5-flash-image` | Açarla işləyəndə şəkil modeli |
| `REMOTE_CONTROL` | boş | `1` olanda telefondan idarə açılır (yalnız `OFFICE_PASSWORD` ilə birlikdə) |
| `OFFICE_PASSWORD` | boş | Telefondan idarə üçün ofis şifrəsi, ən azı 12 simvol |
| `SOCIAL_PASSWORD` | boş | İnternetdən Ulduzgram-a baxmaq üçün şifrə (istifadəçi `rehber`). Boşdursa uzaq giriş bağlıdır |
| `PC_DIR` | macOS: `/Users/Shared/marketinq-ofisi/kompyuterler`, digər: `/var/tmp/marketinq-ofisi/kompyuterler` | Personajların kompüterləri |
| `WEB` | açıq | `0`: agentlərin brauzeri söndürülür |
| `DOCS` | açıq | `0`: ortaq qovluqdan (Drive + Canva) material gətirmə söndürülür |
| `CODEX` | söndürülü | `1`: `engine: 'codex'` personajlar Codex ilə işləyir |
| `SKILLS_DIR` | boş | Skill-lər üçün əlavə qovluq (`~/.claude/plugins` həmişə yoxlanır) |
| `MOCK` | boş | `1`: Claude çağırılmır (demo) |
| `MOCK_DELAY` | `45` | Demo axınının sürəti, sözə ms |

`COST_DAILY_USD` və `SOCIAL_BUDGET_USD` üçün `0` və ya `off` limiti söndürür.

### Ulduzgram: komandanın öz sosial şəbəkəsi

Ofisdə aşağıdakı **Sosial** düyməsi (telefonda **Daha çox → Ulduzgram**) lenti ofisin içində açır; ayrıca səhifə `http://localhost:5180/sosial.html`-dir: lent (post, şəkil, bəyənmə, şərh), yazışma (Ofis qrupu, şöbə qrupları, şəxsi yazışmalar) və hesabat (kim nə qədər vaxt keçirir).
Post paylaşanda işçi ofisdən real kadr çəkir (selfi, masa, komanda, pişik): kadr açıq ofis səhifəsinin 3D səhnəsindən götürülür və `outputs/sosial-sekil/` qovluğunda saxlanır. Ofis səhifəsi bağlıdırsa post illüstrasiya ilə çıxır.
Kim nə qədər aktivdir: xasiyyətinə (məs. SMM menecer çox, SEO az), əhvalına və iş yükünə görə. İşə götürmə, çıxarma və bitən işlər də yazdırır.
Canlı rejimdə mətnləri ucuz model (`CHAT_MODEL`) yazır: `SOCIAL_MAX_PER_HOUR` saatlıq limitdir, `SOCIAL_BUDGET_USD` gündəlik xərc kvotasıdır, `SOCIAL=0` şəbəkəni söndürür. Limit dolanda mətnlər hazır şablonlardan götürülür.

Telefondan və ya internetdən baxmaq (yalnız sosial şəbəkə, ofisin idarəsi bağlı qalır):

```bash
openssl rand -base64 33 > ~/.marketinq-sosial-sifre   # bir dəfə; şifrəni heç bir fayla yazmayın
SOCIAL_PASSWORD="$(cat ~/.marketinq-sosial-sifre)" npm start
cloudflared tunnel --url http://localhost:5180
```

Bəzi şəbəkələr cloudflared-in ilkin QUIC (UDP) protokolunu bloklayır və link `530` qaytarır. Bu halda `cloudflared tunnel --protocol http2 --url http://localhost:5180` işlədin (bax: [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md)).

Açılan linkdə istifadəçi adı `rehber`, şifrə `SOCIAL_PASSWORD`-dur. Şifrəsiz internetdən heç nə açılmır. Tunel yalnız `GET` sorğularına və Ulduzgram səhifələrinə icazə verir.

### Öz işçiləriniz, ofisin dizaynı və şirkətin qovluğu

- **Real işçilər.** Ayarlar → Komanda: hər işçinin adı və vəzifəsi ilə yanaşı **şəhərini, yaşını və qısa məlumatını** yazmaq olur. Adı dəyişdirdiyiniz işçi hazır hekayəni daşımır: yazmadığınız yerdə uydurma tərcümeyi-hal yox, neytral məlumat qalır (şəhər şirkətin şəhəri olur). Sonradan əlavə etdiyiniz işçilər üçün də eyni sahələr var.
- **Ofisin dizaynı.** Ayarlar → Görünüş: hazır üslublar, divar (7 seçim), döşəmə (6), masa tonu (4), stul rəngi (6), bitkilərin sayı, divardakı afişalar, işığın tonu.
- **Bayram bəzəyi.** Yeni il (yolka, işıqlar, hədiyyələr), Novruz (səməni, xonça) və Ad günü (şarlar, tort). «Təqvimə görə» seçsəniz, ofis 15 dekabr–14 yanvar arası Yeni ilə, 10–31 mart arası Novruza özü bəzənir.
- **Şirkətin iş qovluğu.** Ayarlar → Şirkət → «Drive-dan qovluq seç»: Google Drive-dakı qovluqlarınızdan birini seçirsiniz. İşçilər materialı əvvəl orada axtarır, hazır sənəd və şəkillər də ora (şöbə alt-qovluqlarına) göndərilir. «Hər tapşırıqda əvvəl bu qovluğa baxılsın» seçilsə, hər iş şirkətin sənədlərinə baxmaqla başlayır (hər tapşırığa əlavə bir Drive sorğusu deməkdir). Claude abunəliyi və Claude-da qoşulmuş Google Drive lazımdır; ofis Drive-da heç nəyi dəyişmir və silmir.

### Öyrənmə və bacarıqlar

İşçilər boş vaxtında **öz kompüterlərində** peşələrini inkişaf etdirir: internetdə axtarır (GitHub-dakı açıq layihələr, bələdçilər, nümunələr), 3–5 mənbə oxuyur və kompüterlərində `bacariqlar/<mövzu>.md` faylına öz sözləri ilə qeyd yazır. Qeydin özəyi sonrakı işlərdə yadlarında olur.

- **Bacarıq səviyyəsi 1–5:** eyni mövzunu təkrar öyrənmək və o sahədə iş görmək artırır. Öyrənmə işçinin ümumi təcrübə səviyyəsinə də (yeni → təcrübəli → usta) sayılır.
- **Görmək və yönləndirmək:** işçinin panelində **Bacarıqlar** tabı: siyahı, səviyyə, qeydi açmaq və «Öyrənsin» (mövzu verə bilərsiniz). Öyrənərkən nə axtardığı **Kompüter** tabında görünür.
- **Bilik öyrət.** İşçiyə yazılı dərs və mənbə əlavə edin. O, mövzuya uyğun sonrakı tapşırıqlarda dərsi xatırlayır. Simulyasiya maaşı vəzifə bazasına, təsdiqlənmiş bacarıq səviyyələrinə və son 30 gündə qəbul edilən canlı işlərə əsaslanır.
- **Nə vaxt.** Avtonom növbə açıq olanda boş işçilər araşdırma da seçə bilir. İlkin aralıq 45 dəqiqə, gündəlik canlı öyrənmə həddi 4-dür. `STUDY_MIN`, `STUDY_DAILY` və `STUDY=0` bu davranışı idarə edir. Canlı araşdırma Claude-a qoşulmuş işçilərdə işləyir.
- **Qoruma:** öyrənərkən işçi əmr işlədə bilmir (yalnız axtarış, oxumaq və öz qovluğuna yazmaq); səhifələrdəki mətn məlumat kimi qəbul olunur, göstəriş kimi yox.

### Öz dünyası: yeni məkanlar

İşçilər ofisin ətrafında öz dünyalarını qururlar: yeni bina, ofis və məkanlar. **Bina → Tikinti · yeni məkanlar** (telefonda **Daha çox** vərəqində) paneli açır: boş sahələr, təkliflər, tikilən və hazır məkanlar, **Yeni məkan təklif et** forması.

- **Kim təklif edir.** Siz paneldən və ya söhbətdə («Leyla, ofisin yanında podkast studiyası tikək»). Söhbətdəki tikinti əmri dərhal araşdırmaya gedir. İşçilər də hərdən özləri təklif yazır: bu, **Təkliflər** siyahısında kart kimi görünür və təşəbbüsün limitləri ilə gəlir (gündə ən çox 3, iş kvotasının yarısından çox deyil).
- **Araşdırma.** Qəbul edəndən sonra məsul işçi öz kompüterində (öyrənmə ilə eyni məhdud alətlər: axtarış, sayt oxumaq, öz qovluğuna yazmaq, terminal yoxdur) belə məkanların real nümunələrinə baxır, `tikinti/<ad>.md` qısa layihəsini yazır və kataloqdan layihə seçir. Canlı araşdırma Claude ilə işləyən işçidə olur, xərci iş kvotasına yazılır.
- **Yalnız kataloq.** Tikinti internetdən model və ya kod götürmür: növ (studiya, kafe, podkast studiyası, bağ evi, qalereya, təlim otağı, anbar, park, kiçik ofis, kitabxana, idman zalı), ölçü, 1–3 mərtəbə, fasad, dam, rəng palitrası və hazır mebel dəstləri `public/world-catalog.js`-dədir. Server hər layihəni yoxlayır; kataloqdan kənar cavab gəlsə həmin növün standart layihəsi tikilir və bu, kartda qeyd olunur.
- **Tikinti.** Bina binanın çölündəki sahəsində iskələ → divarlar → dam ardıcıllığı ilə bir neçə saniyəyə ucalır (hərəkət azaldılıbsa dərhal görünür). Ad lövhəsinə basanda kart açılır: məqsəd, hekayə, kim və nə vaxt tikib, layihə qeydi; adı dəyişmək və sökmək (təsdiqlə) olur.
- **Limitlər.** Eyni anda bir tikinti, gündə `WORLD_DAILY` (ilkin 2), sahə sayı qədər bina (10). Telefondan baxmaq olur, dəyişmək yalnız redaktor (Rəhbər) sessiyası ilə; baxış hesabı və Ulduzgram şifrəsi heç nə dəyişə bilmir.
- **Dünyada.** İşçilər bu məkanları bilir: «Ofisin ətrafındakı məkanlar: …» sətri onların söhbətinə və Ulduzgram paylaşımlarına düşür. Vəziyyət `outputs/dunya.json`-dadır. Demo rejimdə (MOCK=1) hamısı nümunə araşdırma ilə işləyir, model çağırılmır.

### İşçi kompüteri və mesaj kanalları

İşçini seçib **Kompüter → Kompüterə qoşul** düyməsini basın. Həmin işçinin qovluqları və canlı fəaliyyət jurnalı açılır. Mətn sənədini kompüterdə saxlayıb **Tapşırığa əlavə et** düyməsi ilə müraciətə bağlamaq olur. Xatirələr **Yaddaş** bölməsində axtarışla görünür.

**İdarəetmə → Kanallar** bölməsindən Telegram botunu və ya WhatsApp Business nömrəsini qoşub cavab verəcək işçini seçin. Canlı kanallar yalnız qoşulmuş sahib hesabından gələn mesajlara cavab verir. Ofisdən tələb edilən cavablar həmin sahib hesabına göndərilir. [Mesajlaşma təlimatı](docs/MESSAGING.md)

Komanda Mərkəzində hər işçinin son 30 gündə qeydə alınmış tokenləri, çağırış sayı və məlum xərci görünür. Abunəliyin qaytarmadığı qiymət naməlum göstərilir.

### Agentin fikirləri

**Fikirlər** bölməsində agentin seçdiyi mövzunu, oxuduğu mənbələri, müşahidəsini, şəxsi fikrini və növbəti sualını görmək olur. Canlı araşdırma üçün həmin agentin provayderlərində Claude əlçatan olmalı, veb icazəsi və avtonom növbə açıq olmalıdır. Canlı qeyd ən azı iki oxunmuş mənbədən qısa sübut saxlayır. Son qeydlər növbəti araşdırmada və söhbətdə kontekst kimi istifadə olunur. Agent paylaşmağa qərar verəndə və sosial fəaliyyət aktivdirsə, növbəti paylaşım imkanında qeyd ofisdaxili Ulduzgram-a düşür. Demo qeydlərində veb mənbə göstərilmir.

### Canlı ofis və gecə növbəsi

Əsas bölmələr (Komanda, Söhbət, Kampaniya, Görüş, İşlər, Jurnal, Sosial) aşağıdakı paneldədir, şirkətin adı və vəziyyəti yuxarıda solda. Soldakı **Bina** düyməsi (və ya **B**) binanın çölünü və mərtəbələri açır. Ofis birinci mərtəbədədir. İkinci mərtəbədə açıq mətbəx, yemək masası, söhbət sahəsi və üç sakit otaq var. Sağdakı **İdarəetmə** düyməsi (və ya **M**) idarəetməni açır. **Esc** paneli bağlayır. Telefonda yuxarıda nazik zolaq (ad, vəziyyət, İdarəetmə), aşağıda beş bölmə var: Ofis, Komanda, Söhbət, İşlər, Daha çox. Mərtəbələr, Kampaniya, Görüş, Jurnal, Ulduzgram və görünüş ayarları **Daha çox** bölməsindədir.

Saat Bakı vaxtı ilə işləyir. Adi növbə iş günləri 09:00–19:00 arasındadır. 21:00–06:00 aralığında sakit otaqlarda altı əməkdaş dincələ bilir. Yerlər dolanda qalan əməkdaşlar ofisdən çıxır. Gecə növbəsində işə çağırılan əməkdaş masasına qayıdır, iş bitəndə isə dincəlməyə gedir. Ayarlardan gecə səhnəsini önizləmək olur. Server işlədiyi müddətdə brauzeri bağlamaq olar. Fəaliyyət tarixçəsi diskdə qalır.

Canlı rejimdə avtonom növbə ilkin olaraq bağlıdır. Avtonom işlər yalnız daxili nəticə hazırlayır və mövcud model kvotalarına tabedir. `OFFICE_LIFE_AUTO_DEMO=1` yalnız demo rejimində ilk açılışdan nümunə növbəsini aktivləşdirir.

### Müsahibə, istefa və qeybət

- **Müsahibə.** Komanda siyahısında namizədin (ofisdəki boş vəzifə və ya birjadan gələn adam) yanında **Müsahibə** düyməsi var: işə götürməzdən əvvəl 20 suala qədər soruşmaq olur. İşə götürsəniz, müsahibə onun yadında qalır.
- **İstefa.** Hər işçinin yavaş keçən yorğunluğu var: geri qaytarılan işlər, həmkarın çıxarılması və ardıcıl işlər onu artırır, tərif azaldır. Hədd aşılanda işçi istefa ərizəsi yazır (Ofis paneli → İstefa ərizələri). **Saxla** yorğunluğu azaldır və o, 3 gün yenidən yazmır; **Qəbul et** ilə öz istəyi ilə gedir, sonra yenidən işə götürmək olar. Direktor ərizə yazmır. Eyni anda ən çox 2 açıq ərizə olur, iki ərizə arasında ən azı 6 saat keçir (`RESIGN_GAP_H`).
- **Qeybət.** Ofisdəki söhbətlərin bir hissəsi yanlarında olmayan üçüncü həmkar haqqındadır: kefsizdir, yeni gəlib, işdən çıxmaq istəyir. Danışanlar bunu yadda saxlayır, haqqında danışılan isə bilmir.

### Şəkil: vektor dizayn və foto

İşçinin panelində **Tapşırıq → Şəkil hazırla**. İki növ var:

- **Vektor dizayn** (poster, banner, post maketi): işçi dizaynı SVG kimi özü çəkir, ofis onu PNG-yə çevirir. Qoşulu istənilən abunəliklə işləyir.
- **Foto**: işçi təsviri yazır, şəkli xidmət yaradır. Mənbələr bu sıra ilə sınanır:
  1. **API açarı** (ödənişli, daha keyfiyyətli): OpenAI və ya Gemini. Açarı Ayarlar → Abunəlik → "Şəkil üçün açar" bölməsində yazırsınız, ya da `OPENAI_API_KEY` / `GEMINI_API_KEY` ilə başladırsınız. Sehrbazda yazılan açar yalnız bu kompüterdə, `outputs/sekil-acar.json` faylında saxlanır; brauzerə, işçilərə və jurnala verilmir.
  2. **ChatGPT abunəliyi**: Codex CLI-nin daxili şəkil aləti, açar lazım deyil.

Fayllar `outputs/sekiller/` qovluğundadır. **İşlər → Şəkillər**-də baxmaq, yükləmək və **Drive-a göndərmək** olur: şəkil «Şirkət ofisi / Şöbənin adı» qovluğuna yeni fayl kimi düşür (Claude abunəliyi ilə). Gündəlik foto limiti `IMAGE_DAILY`-dir (ilkin 20).

### Telefonda proqram kimi: sabit ünvan (Tailscale)

Ofisi telefona proqram kimi qoymaq üçün ünvan dəyişməməlidir. Müvəqqəti link (`trycloudflare.com`) ofis hər yenidən başlayanda dəyişir və telefondakı proqram işləməyi dayandırır. Ona görə tövsiyə olunan yol Tailscale-dir (pulsuz, domen lazım deyil):

1. Bu kompüterə və telefona Tailscale qurun ([tailscale.com/download](https://tailscale.com/download)), hər ikisində **eyni hesabla** daxil olun.
2. Ofis panelinin sonunda **Telefondan giriş**: əvvəl giriş şifrəsi yaradın, sonra **Sabit ünvanı aç**. İlk dəfə Tailscale HTTPS-i təsdiqləməyi istəyə bilər: pəncərədəki keçidi açıb bir dəfə təsdiqləyin.
3. Telefonda göstərilən `https://<kompüter>.<şəbəkə>.ts.net` ünvanını açın, daxil olun və brauzerin menyusundan **Əsas ekrana əlavə et** seçin.

Ünvan yalnız sizin Tailscale hesabınızdakı cihazlarda açılır və heç vaxt dəyişmir. Ofis proqram kimi quraşdırılır: öz ikonu, ayrıca pəncərə, server əlçatan olmayanda «Ofis əlçatan deyil» səhifəsi.

### Telefondan giriş (ofisin özündən)

Terminal və `.env` lazım deyil. Ofis panelinin sonunda **Telefondan giriş**:

1. **Fərdi giriş hesabları** bölməsində istifadəçi adı seçin. **Baxış** hesabı kampaniya və KPI ekranını açır. **Redaktə** hesabı ofisdə işləri də idarə edir. Şifrə bir dəfə göstərilir və diskdə duzlu heşi saxlanır (`outputs/uzaq.json`). Ulduzgram və əvvəlki ortaq ofis şifrəsi ayrıca idarə edilir.
2. **Linki aç**: ofis müvəqqəti ünvan yaradır (`cloudflared` quraşdırılıbsa: macOS `brew install cloudflared`, Windows `winget install Cloudflare.cloudflared`). Link yalnız kompüter və ofis açıq olanda işləyir.
3. Telefonda linki açın və hesabın adı ilə şifrəsini yazın. Ulduzgram üçün istifadəçi adı `rehber`-dir. Ortaq ofis şifrəsi ilə istifadəçi adı boş qalır.

Hesabın şifrəsini yeniləyəndə və ya girişi ləğv edəndə onun açıq sessiyaları bağlanır. Ofis kompüterində **Giriş və fəaliyyət jurnalı** son girişləri və dəyişiklik sorğularını hesab adı ilə göstərir. Son uzaqdan giriş üsulu söndürüləndə link də bağlanır. Aşağıdakı mühit dəyişənləri ortaq şifrə üçün işləyir.

### Telefondan idarə (mühit dəyişənləri ilə)

İlkin halda bağlıdır: ofisi yalnız bu kompüterdən idarə etmək olur. Açmaq üçün ayrıca ofis şifrəsi (ən azı 12 simvol) lazımdır, Ulduzgram şifrəsindən fərqli:

```bash
openssl rand -base64 24 > ~/.marketinq-ofis-sifre   # bir dəfə
REMOTE_CONTROL=1 OFFICE_PASSWORD="$(cat ~/.marketinq-ofis-sifre)" npm start
cloudflared tunnel --url http://localhost:5180
```

Telefonda açılan `https://...trycloudflare.com` linkinə girin, ofis şifrəsini yazın. Brauzerin menyusundan "Əsas ekrana əlavə et" seçsəniz, ofis telefonda proqram kimi açılır. Giriş 30 gün yadda qalır.

- **Telefondan olar:** baxmaq, işçilərlə danışmaq, tapşırıq və komanda işi vermək, kampaniya başlatmaq, nəticəni qəbul etmək və ya geri qaytarmaq, təkliflərə cavab vermək, işə götürmək və çıxarmaq.
- **Yalnız ofisin kompüterindən:** ayarlar, abunəlik quraşdırmaq və giriş, loqo, Drive-a göndərmək, KPI CSV-si yükləmək.
- **Qoruma:** şifrə yalnız HTTPS tunel ilə gedir; giriş kukisi `HttpOnly` və `SameSite=Strict`-dir; 5 səhv cəhddən sonra gözləmə başlayır; başqa saytdan gələn sorğu rədd olunur. Linki və şifrəni heç kimlə paylaşmayın: şifrəni bilən adam sizin abunəliyinizlə iş verə bilər.
- **Söndürmək:** serveri `REMOTE_CONTROL` olmadan başladın. Bütün girişləri silmək üçün `outputs/sessiyalar.json` faylını silin.

### Agentlərin brauzeri və iş metodikası

Tapşırıqda agentlər internetdə axtarış edir və saytları oxuyur (`WEB=0` söndürür). Kompüterinizdəki marketinq skill-ləri (`~/.claude/plugins`, və ya `SKILLS_DIR`) hər rola uyğun iş metodikası kimi əlavə olunur.

### Rəhbərin qiyməti, komanda işi və ortaq yaddaş

İdeyalar [Ruflo](https://github.com/ruvnet/ruflo)-nun hive-mind, ortaq yaddaş və Q-learning marşrutlaşdırmasından götürülüb, amma işi Ruflo yox, ofisin öz sandbox-u görür. Ruflo-nun `hive-mind` əmri Claude Code-u `--dangerously-skip-permissions` ilə açır və işçilərin hekayəsini pozardı.

- **Qəbul et / Yenidən et.** Hər nəticənin altında. İrad yazmaq olar. Qəbul əhvalı qaldırır, geri qaytarmaq endirir və işçi iradı nəzərə alıb dərhal yeni variant hazırlayır. Qiymət işçinin daimi xatirəsi olur, son iradlar hər işdə ona xatırladılır. Çox iş geri qaytarılanda işdən çıxarılmaqdan qorxur.
- **Kimə verim?** ([router.mjs](router.mjs)) Kimin hansı iş növündə güclü olduğu əvvəl roldan götürülür, sonra sizin qiymətlərinizdən öyrənilir (Q-learning: `Q ← Q + 0.35·(r − Q)`). Kampaniya pəncərəsində yazdıqca ən uyğun adamlar görünür.
- **Komanda işi.** Kampaniya pəncərəsində "Komanda işi": Elvin (CMO) işi 2–4 hissəyə bölür, hissələr eyni vaxtda müxtəlif işçilərin kompüterində görülür (`MAX_PARALLEL` limiti ilə), sonra o birləşdirir. Yekuna da qiymət vermək olar; hissəni geri qaytarsanız yekun yenidən birləşdirilir. `TEAM_MAX` (ilkin 4, 2 ilə 5 arası) ən çox hissə sayıdır. Komanda işi üçün ən azı 3 işçi lazımdır.
- **Ortaq yaddaş.** Sizin iradlarınız bütün ofisin daimi qaydası olur, hamı Rəhbərin zövqünü öyrənir. Kim nəyi bitirdi kimi ofis xəbərləri isə gündəlik xatirə kimi solur. Ofis panelində görünür.

### Ortaq qovluq: Google Drive və Canva

Tapşırıq formasında "Ortaq qovluqdan material götür" işarələnəndə, agent işə başlamazdan əvvəl ayrıca axtarış Drive və Canva hesablarınızdan tapşırığa aid materialları tapır. Agent onları şirkətin ortaq qovluğundan gələn sənəd kimi alır.

- Connector-lar `claude` CLI-nin claude.ai girişindən gəlir: terminalda `claude` → `/login` → claude.ai hesabı.
- Yalnız 13 oxuma aləti icazəlidir (axtarış, oxuma, siyahı). Yaratmaq, dəyişmək, paylaşmaq, silmək `dontAsk` rejimində rədd olunur, qalan connector-lar ümumiyyətlə gizlədilir.
- Agentin özü hesablara qoşulmur. Material götürülən tapşırıqda agentin brauzeri söndürülür ki, hesablardan gələn məlumat internetə çıxmasın.
- `DOCS=0` söndürür, `DOCS_MODEL` (default `sonnet`) axtarışın modelidir. Bir axtarış təxminən 1 dəqiqə və ~$0.1 çəkir.

## Abunəliklər

| Provayder | İşçi nə edə bilir |
|---|---|
| Claude (Pro/Max və ya API açarı) | Tam kompüter: fayl, terminal, internet axtarışı, Drive/Canva arxivi, sandbox daxilində |
| ChatGPT (Codex CLI) | Mətn rejimi: söhbət və tapşırıq mətn kimi, alət yoxdur |
| Gemini (Gemini CLI) | Mətn rejimi |

- İlkin qayda "üstünlük sırası"dır: hamı siyahıdakı birinci qoşulu abunəlikdə işləyir (ilkin Claude, tam kompüterlə), qalanları ehtiyatdır. Sehrbazda "Bərabər bölgü" seçmək və istənilən işçini əl ilə istənilən abunəliyə vermək olar.
- Abunəliyin limiti dolanda mətn işi uyğun ehtiyat provayderlə davam edə bilər. Fayl və ya veb araşdırması üçün tapşırıq formasında müvafiq icra rejimini seçin. Bu rejimlər canlı iş üçün Claude-u tələb edir və ehtiyat mətn provayderinə keçmir.
- Server açar və şifrə saxlamır: giriş hər CLI-nin öz əmri ilə olur.
- Codex və Gemini-nin sandbox-u Claude qədər sıx olmadığından onlara alət verilmir. Model alət işlətməyə cəhd etsə proses dayandırılır. Təfərrüat: [docs/PROVIDERS.md](docs/PROVIDERS.md).

## Rejimlər

Yuxarı sol küncdəki nişanda görünür:

- **Canlı**: server işləyir, CLI-yə giriş var. Söhbət və işlər real agentlərlə gedir.
- **Demo**: server işləyir, amma Claude yoxdur (`MOCK=1` və ya giriş edilməyib). Cavablar nümunədir, test üçün.
- **Simulyasiya**: server yoxdur (səhifə başqa statik serverdən açılıb). Yalnız animasiya.

Animasiya, gəzmək, söhbət balonları və görüşlər **heç vaxt** model çağırmır və pulsuzdur. Token siz danışanda, tapşırıq verəndə və ya kampaniya başladanda xərclənir. Bundan əlavə, canlı rejimdə server arxa planda bunları edir:

- Ulduzgram-da işçilər özləri yazır: saatda ən çox `SOCIAL_MAX_PER_HOUR` (40) qısa `CHAT_MODEL` çağırışı, `SOCIAL=0` şəbəkəni tam söndürür.
- Yaddaşın əks etdirilməsi və gündəlik yığımı (bax [Yaddaş və Ruflo](#yaddaş-və-ruflo)): `CHAT_MODEL` ilə qısa çağırışlar.
- Komanda işinin planı da `CHAT_MODEL` ilə qurulur.

## Xərc və limitlər

Model çağırışları `outputs/xerc.jsonl`-a yazılır. Claude-un `total_cost_usd` sahəsi provayderin təxmini xərcidir. İş və Ulduzgram üçün məbləğ və çağırış sayı ayrıca məhdudlaşdırılır:

| Dəyişən | İlkin | Nə üçün |
|---|---|---|
| `COST_DAILY_USD` | `10` | söhbət, tapşırıq, kampaniya, komanda işi, arxiv axtarışı, yaddaşın əks etdirilməsi və yığımı |
| `SOCIAL_BUDGET_USD` | `1` | Ulduzgram-da işçilərin öz-özünə yazdıqları |
| `COST_DAILY_CALLS` | `120` | İş üçün gündəlik model çağırışı sayı |
| `SOCIAL_DAILY_CALLS` | `60` | Ulduzgram üçün gündəlik model çağırışı sayı |
| `CLAUDE_RUN_BUDGET_USD` | `1` | İş üçün hər Claude çağırışına ayrılan ən çox təxmini məbləğ |
| `CLAUDE_SOCIAL_RUN_BUDGET_USD` | `0.1` | Ulduzgram üçün hər Claude çağırışına ayrılan ən çox təxmini məbləğ |

- İş kvotası dolanda yeni iş, söhbət və kampaniya `429` alır, mesajda hansı dəyişənin artırılacağı yazılır. Gedən işlər tamamlanır. Yaddaşın əks etdirilməsi və yığımı kvota dolanda sakitcə buraxılır.
- Sosial kvota dolanda şəbəkə şablon mətnə keçir, real işlər dayanmır. Sosial çağırışlar ayrı növbədədir (1 paralel), real işləri gözlətmir.
- `COST_DAILY_USD=off` limiti söndürür, qeyd davam edir. Demo rejimdə heç nə qeyd olunmur.
- Qiymət CLI-dən gəlmirsə, çağırış məbləğdə "naməlum" göstərilir və say kvotasına daxil edilir. `0` və ya `off` müvafiq kvotanı söndürür.
- Gündəlik dollar limiti açıqdırsa, gedən Claude çağırışlarına qalan büdcədən məbləğ ayrılır. CLI təxmini həddi son addımda aşa bilər. [Claude Code CLI sənədləri](https://code.claude.com/docs/en/cli-reference)
- İş növbəsi (`MAX_PARALLEL` paralel) `QUEUE_MAX` (ilkin 40) çağırışdan uzun olarsa yeni iş `429` alır.
- Gün server saatının təqvim günüdür.
- Oxumaq üçün: `GET /api/cost` (bu gün, mənbə və işçi üzrə, 14 gün), `GET /api/center` (indi nə işləyir, növbə, son xətalar), `GET /api/log` (hadisə jurnalı, `outputs/hadise.jsonl`). Eyni məlumat paneldə **Komanda Mərkəzi** pəncərəsindədir.

## Komanda

21 personaj, 5 şöbə. Hər birinin bioqrafiyası, fikirləri və danışıq tərzi `public/team.js` faylındadır. Heyət kiçik başlayır (`START_STAFF`): Rəhbər işə götürür və çıxarır, vəziyyət `outputs/heyet.json`-dadır.

| Şöbə | Personajlar |
|---|---|
| **Rəhbərlik & Strategiya** | Elvin (CMO), Nigar (Marketoloq), Aysel (Brend Menecer), Rauf (Layihə Meneceri), Kamran (Account Menecer) |
| **Kreativ & Dizayn** | Leyla (Art Direktor), Tural (Qrafik Dizayner), Nərmin (Junior Dizayner), Orxan (Motion), Fərid (Foto & Video), Səbinə (UI/UX) |
| **Kontent & SMM** | Günay (SMM), Aynur (SMM Kopirayter), Murad (Kopirayter), Lalə (Kontent Strateq), Cavid (Community), Ülviyyə (PR & İnfluenser) |
| **Performans & Dijital** | Nicat (SEO), Zaur (Data Analitik), Könül (Email & CRM) |
| **Səs studiyası** | Tofiq (Bəstəkar & Səs Dizayneri) |

## Necə işləyir

```
 Brauzer (Three.js)                    Node server (server.mjs)                 Xarici
┌──────────────────────┐   HTTP/SSE   ┌──────────────────────────┐   spawn   ┌─────────────────┐
│ 3D ofis, animasiya   │ ───────────▶ │ /api/chat  (söhbət)      │ ────────▶ │ claude -p        │
│ personaj kartı, söhbət│ ◀─────────── │ /api/task  (tapşırıq)    │           │ alətsiz, izolə   │
│ kampaniya xətti      │   axın       │ /api/campaign (11 addım) │           └─────────────────┘
│ Komanda Mərkəzi      │              │ persona + dünya qaydası  │   spawn   ┌─────────────────┐
│ Ofisin kitabı        │              │ yaddaş (memory.mjs)      │ ────────▶ │ ruflo memory     │
└──────────────────────┘              └──────────────────────────┘           │ (AgentDB)        │
                                                                             └─────────────────┘
```

1. Brauzer ofisi çəkir. Gündəlik həyat (iş, fasilə, söhbətlər, görüşlər) tamamilə brauzerdədir.
2. Siz danışanda server personajın **sistem promptunu** qurur: personajın bioqrafiyası, fikirləri, danışıq tərzi, münasibətləri, agentliyin tarixçəsi, həmkarlar, indi nə etdiyi, əhvalı, təcrübəsi və Ruflo-dan gələn xatirələr.
3. Söhbətdə `claude -p` alətsiz işə salınır, cavab axınla (stream) brauzerə gəlir və nitq balonunda görünür. Tapşırıqda isə personaj öz kompüterində (sandbox qovluğu) fayl və terminalla işləyir; hər əmr və fayl monitor jurnalına düşür.
4. Söhbətdən və ya işdən sonra qısa xatirə Ruflo-ya yazılır.
5. Kampaniyada hər addımın nəticəsi növbəti agentin promptuna əlavə olunur; brauzer personajların bir-birinə işi "təhvil verməsini" animasiya edir. Kampaniyanın vəziyyəti hər addımdan sonra diskə yazılır: server dayansa, kampaniya qaldığı addımdan davam etdirilə bilər.
6. Claude prosesləri iki növbədən keçir: iş növbəsi (`MAX_PARALLEL`) və Ulduzgram növbəsi (1). Hər çağırışın qiyməti qeyd olunur, gündəlik limit dolanda yeni iş `429` alır.
7. Tapşırıq, komanda, kampaniya, qiymət, heyət və söhbət hadisələri `outputs/hadise.jsonl` jurnalına yazılır (axın xətləri və uzun mətnlər yox). Komanda Mərkəzi bu jurnalı və `/api/center`-i oxuyur. Fayl 5 MB-dan böyükdürsə növbəti açılışda adı dəyişdirilir.

Ətraflı: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

## Yaddaş və Ruflo

Personajların xatirələri [Ruflo](https://github.com/ruvnet/ruflo)-nun yaddaşında (AgentDB, vektor axtarışı) saxlanır:

- Hər personajın öz namespace-i var: `ofis-<id>`. Ofisin ortaq yaddaşı `_ofis` adındadır.
- Danışanda mövzuya uyğun xatirələr semantik axtarışla gəlir.
- Ehtiyat üçün hər xatirə `yaddas/<id>.jsonl` faylına da yazılır. Ruflo işləməsə belə son xatirələr itmir.
- Yaddaşı sıfırlamaq, yəni ofisi "ilk günə" qaytarmaq üçün `yaddas/` qovluğunu silin.
- Model: Ruflo-nun standart modeli (`all-MiniLM-L6-v2`) yalnız ingiliscədir, ona görə çoxdilli `multilingual-e5-small` (8-bit, ~118 MB) qoşulur. Server ilk işə düşəndə modeli bir dəfə Hugging Face-dən `~/.cache/ruflo/models`-ə endirir, o vaxta qədər xatirələr yalnız JSONL-ə yazılır. Aidiyyəti olmayan sorğuda heç nə qaytarılmır.
- Baza köhnə modellə qurulubsa, `kohne-…` adı ilə kənara qoyulur və bütün xatirələr JSONL-dən yeni modelə yenidən yazılır. `MEMORY_MODEL=minilm` köhnə modelə qaytarır.
- Axtarış xatirənin tam mətnini qaytarır.

**Unudaraq öyrənmə** ([forget.mjs](forget.mjs)). Yaddaş insan yaddaşı kimi işləyir:

| Xatirə | Nə olur |
|---|---|
| İş: tapşırıq, kampaniya, Rəhbərlə işdən söhbət, Rəhbərin iradı | Heç vaxt solmur, tam qalır |
| Rəhbərlə şəxsi söhbət | ~6 günə solur |
| Ulduzgram, chat və digər gündəlik şeylər | ~3 günə solur |
| İşə götürülmə, kiminsə çıxarılması | ~45 günə solur |

- Solma Ebbinghaus əyrisi ilə gedir: `R = e^(-t/S)`. Əvvəl aydın olur (tam mətn), sonra dumanlı (yalnız ümumi məzmun; rəqəm və sitatlar gedir), sonda unudulur və axtarışdan çıxır.
- Yada düşən xatirə (axtarışda tapılan) möhkəmlənir, ona görə gec unudulur.
- Xatirə güclü əhvalda (çox yaxşı və ya çox pis) yaranıbsa, daha gec solur.
- JSONL arxivdir, heç nə silinmir. Rəhbər **Yaddaş** tabında hər xatirənin vəziyyətini və aslını görür, işçi isə yalnız yadında qalanı bilir.
- `MEMORY_DAY_MS` bir "günün" uzunluğudur (test üçün), `MEMORY_RUFLO=0` isə yalnız yerli yaddaşı saxlayır.

**Yazma qərarı.** Yeni xatirə yazılmazdan əvvəl eyni növdən son 40 xatirə ilə söz üst-üstə düşməsinə (Jaccard) görə müqayisə olunur. Çox oxşardırsa heç nə yazılmır, orta dərəcədə oxşardırsa köhnənin üstünə yazılır (möhkəmlik artır), fərqlidirsə yeni xatirə əlavə olunur. Rəhbərin iradları və kadr hadisələri yalnız demək olar ki, eyni mətndə təkrar sayılır, başqa halda üstünə yazılmır.

**Əhəmiyyət (1-dən 10-a).** Hər xatirənin əhəmiyyəti yazılanda yerli qaydalarla hesablanır, model çağırılmır: növdən başlayır, mətndə rəqəm, pul, son tarix və ya güclü hiss varsa artır. Ulduzgram və ofis xəbərləri üçün yuxarı hədd var ki, gündəlik söhbət vacib sayılmasın.

**Əks etdirmə.** Son əks etdirmədən bəri yazılan xatirələrin əhəmiyyət cəmi 40-a çatanda işçi özü haqqında 2-4 cümləlik şəxsi "düşüncə" yazır (`CHAT_MODEL`, canlı rejimdə, kvota icazə verəndə). Düşüncə daimi xatirə olur, sayğac `yaddas/<id>.meta.json`-da saxlanır.

**Gündəlik yığım.** Gündə bir dəfə (server açılandan 10 dəqiqə sonra ilk dəfə) 14 gündən köhnə iş xatirələri, ən yeni 60-dan kənarda, 25-lik dəstələrlə qısa "bilik" qeydinə yığılır. Qeyd daimi xatirə olur, əsl xatirələr silinmir, `yaddas/<id>.arxiv.jsonl` faylına köçür.

> Ruflo `CLAUDE_PROJECT_DIR` kimi Claude Code mühit dəyişənlərini oxuyur. Ofis serveri Claude Code-un içindən işə salınsa belə yaddaşın başqa layihəyə qarışmaması üçün Ruflo yalnız `yaddas/` qovluğunda, bu dəyişənlər olmadan işə salınır. Bu layihə Ruflo-nu yalnız yaddaş üçün işlədir, `ruflo init` lazım deyil.
> Ətraflı: [docs/RUFLO.md](docs/RUFLO.md)

## Təhlükəsizlik

- **Söhbət, Ulduzgram və planlaşdırma** alətsizdir (`claude -p --tools ""`).
- **Tapşırıq və kampaniya** personajın öz kompüterində gedir: `/Users/Shared/marketinq-ofisi/kompyuterler/<id>/` (macOS; dəyişmək üçün `PC_DIR`). Orada fayl yaradır, oxuyur və əmr işlədir. Claude sandbox-u (`--restricted` + `sandbox`) bunları bağlayır:
  - yazmaq yalnız öz qovluğunda;
  - bütün ev qovluğu (layihə faylları, `~/.ssh`, açarlar), qonşu personajların qovluqları və jurnal oxumağa bağlıdır;
  - Bash-dan şəbəkə bağlıdır; internetə yalnız agentin brauzeri (`WebSearch`, `WebFetch`) ilə çıxış var, `WEB=0` onu söndürür.
- **Agentin mühiti icazə siyahısı ilə təmizlənir.** Agent prosesinə yalnız işləməsi üçün lazım olan dəyişənlər (`PATH`, `HOME`, `LANG`, proxy, `ANTHROPIC_*`, `CLAUDE_*` və s.) ötürülür. `SOCIAL_PASSWORD`, `GH_TOKEN`, `AWS_*` kimi dəyərlər agentin terminalına düşmür.
- **Uzaq giriş qapısı.** Ofisin idarəsi yalnız bu kompüterdən işləyir. Sorğu loopback ünvanından, `Host: localhost` ilə və tunel başlıqları (`cf-connecting-ip`, `x-forwarded-for` və s.) olmadan gəlməlidir, yoxsa uzaq sayılır. Uzaq sorğu üçün `SOCIAL_PASSWORD` təyin olunmalıdır (`rehber` + şifrə, Basic auth), onda da yalnız Ulduzgram-a `GET` ilə baxmaq olar.
- **Yanlış şifrə cəhdləri məhdudlaşdırılır.** Ünvan başına 5 uğursuz cəhddən sonra gözləmə 30 saniyədən başlayır, hər cəhddə ikiqat artır, 15 dəqiqədən çox olmur (`429`).
- **CSRF qoruması.** Başqa saytdan gələn POST (`Origin`, `Sec-Fetch-Site`) rədd olunur (`403`).
- Sorğu gövdəsi 64 KB ilə məhdudlaşır. `/api/output` yalnız `outputs/` içindəki `.md` faylları qaytarır. Cavablara `nosniff`, `X-Frame-Options: DENY` və HTML üçün Content-Security-Policy başlıqları əlavə olunur.
- **Codex** personajları (`engine: 'codex'`) yalnız `CODEX=1` ilə Codex-də işləyir. Codex sandbox-u yazmağı qovluqla məhdudlaşdırır, amma **oxumağı yox**: ev qovluğunu görə bilər. Ona görə default olaraq onlar da Claude ilə işləyir.
- İstifadəçinin öz hook, plugin və MCP serverləri yüklənmir (`--setting-sources ""`, `--strict-mcp-config`). Hesabı qoşulmuş işçinin kompüterinə ofis yalnız öz `ofis-hesabat` alətini əlavə edir. Google açarı həmin prosesə düşmür; alət `127.0.0.1`-dəki ofisdən oxuyur.
- Server yalnız `127.0.0.1` ünvanında dinləyir.
- `outputs/` və `yaddas/` git-ə düşmür (`.gitignore`).

Təhlükəsizlik problemi tapsanız: [SECURITY.md](SECURITY.md)

## Fərdiləşdirmə

- **Şirkətiniz:** `company.md` faylını doldurun (ad, auditoriya, ton, kanallar). Bütün komanda onu bilər.
- **Personajlar:** `public/team.js`
  - `TEAM`: ad, rol, şöbə, bacarıqlar, görünüş (dəri, saç, aksesuar).
  - `PERSONAS`: xarakter, vərdiş, sevdikləri, əhval emojisi.
  - `PIPE`: kampaniya addımları və ardıcıllığı.
  - `WORLD`: şirkət, ofis, tarixçə, Rəhbər.
- **Kitab:** `public/book.js`, oyundakı hekayə fəsilləri.

## Layihə strukturu

```
marketinq-ofisi/
├── server.mjs          # körpü server: söhbət, tapşırıq, kampaniya, komanda işi, SSE, API, statik fayllar
├── memory.mjs          # Ruflo yaddaşı + JSONL ehtiyat, yazma qərarı, əks etdirmə, yığım
├── forget.mjs          # unutma əyrisi, əhəmiyyət, oxşarlıq
├── cost.mjs            # xərc qeydi və gündəlik limitlər
├── pc.mjs              # personajların kompüterləri və sandbox
├── marketing-accounts.mjs  # Search Console, GA4, Ads, Meta, TikTok (yerli açar, yalnız oxuma)
├── marketing-mcp.mjs   # işçinin çağırdığı yerli hesabat aləti (açar daşımır)
├── social.mjs          # Ulduzgram və Ulduz Chat
├── docs.mjs            # ortaq qovluq (Drive + Canva), yalnız oxuma
├── router.mjs          # "kimə verim" öyrənən marşrutlaşdırma
├── skills.mjs          # rola uyğun skill-lərin tapılması
├── proc.mjs            # uşaq proseslərin izlənməsi və bağlanması
├── company.md          # şirkət konteksti (siz doldurursunuz)
├── public/
│   ├── index.html      # səhifənin skeleti
│   ├── sosial.html     # Ulduzgram səhifəsi
│   ├── css/            # tokenlər və interfeysin stili
│   ├── js/             # 3D ofis (kit, nav, office, agents, monitors), ssenarilər, interfeys
│   ├── vendor/three/   # Three.js, yerli nüsxə
│   ├── models/         # 3D modellər
│   ├── team.js         # komanda, xarakterlər, dünya, kampaniya xətti
│   ├── live.js         # server əlaqəsi, nəticə pəncərəsi
│   └── book.js         # oyundaxili kitab
├── test/               # node:test testləri (Claude çağırılmır)
├── docs/               # arxitektura, Ruflo, dünya qaydaları, problemlərin həlli, ekran görüntüləri
├── .env.example        # mühit dəyişənlərinin siyahısı
├── outputs/            # hazır işlər, xərc qeydi, hadisə jurnalı (git-ə düşmür)
└── yaddas/             # personaj xatirələri (git-ə düşmür)
```

## Hüdudlar

- Kampaniya media faylları ilkin kreativ variantlardır. Animasiya ixracı WebM dəstəkləyən brauzer tələb edir.
- Brauzer tabı gizlənəndə animasiya dayanır, server isə işləməyə davam edir.
- `index.html` birbaşa fayl kimi (`file://`) açılmır; modullar server tələb edir.
- Canlı kampaniyada hər icra olunan mərhələ üçün model çağırılır.
- Gündəlik xərc limiti yalnız bu serverin başlatdığı çağırışları sayır, Claude hesabınızdakı başqa istifadəni yox.

## Töhfə vermək

Töhfələr xoşdur: yeni personaj, yeni otaq, daha yaxşı animasiya, real data inteqrasiyası, tərcümə.
Başlamazdan əvvəl [CONTRIBUTING.md](CONTRIBUTING.md) faylını oxuyun. İdeyalar üçün [issues](../../issues) bölməsinə baxın.

## Lisenziya

[MIT](LICENSE). Three.js MIT lisenziyalıdır, Ruflo MIT lisenziyalıdır.

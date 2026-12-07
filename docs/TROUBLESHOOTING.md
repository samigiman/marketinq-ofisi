# Problemlərin həlli / Troubleshooting

Hər bənd: əlamət, səbəb, həll. Əvvəlcə serverin vəziyyətinə baxın:

```bash
curl -s http://localhost:5180/api/health
```

*Each item below lists the symptom, the cause and the fix. Start with the health check above.*

## Port 5180 məşğuldur (`EADDRINUSE`)

*Port 5180 is already in use.*

**Əlamət.** `npm start` `Error: listen EADDRINUSE: address already in use 127.0.0.1:5180` yazıb dayanır.

**Səbəb.** Başqa proses (çox vaxt əvvəlki server) bu portu tutub. Server portu yalnız `127.0.0.1` ünvanında açır.

**Həll.** Portu kimin tutduğuna baxın və dayandırın, ya da başqa port seçin:

```bash
lsof -nP -iTCP:5180 -sTCP:LISTEN     # PID-i göstərir
kill <PID>
# və ya başqa port:
PORT=5181 npm start
```

## `claude` girişi yoxdur, server demo rejimdədir

*Claude CLI is not logged in, so the server runs in demo mode.*

**Əlamət.** Yuxarı soldakı nişan `Demo` göstərir, konsolda `Claude CLI-yə giriş yoxdur (claude auth login) — demo rejim` və ya ``claude CLI tapılmadı — demo rejim`` yazılıb. Cavablar nümunədir.

**Səbəb.** Server açılanda `claude auth status` işlədir. Giriş yoxdursa və ya `claude` əmri `PATH`-da deyilsə, özü demo rejimə keçir.

**Həll.**

```bash
claude auth status          # girişi yoxlayır
claude auth login           # claude.ai hesabı və ya API açarı
curl -s -X POST http://localhost:5180/api/recheck    # serveri söndürmədən rejimi yenidən yoxlayır
```

`claude` tapılmırsa, Claude Code CLI-ni quraşdırın və `which claude` ilə yolu yoxlayın. Demo rejimi qəsdən istəyirsinizsə: `npm run demo`.

## Ruflo yavaşdır və ya semantik axtarış boşdur

*Ruflo is slow, or semantic recall returns nothing (first run, model download).*

**Əlamət.** İlk açılışdan sonra xatirələr danışıqda görünmür. `/api/health` cavabında `"rufloReady": false` və `"rufloError": "model hazırlanır"` var. Və ya söhbət gecikir, `rufloError`-da `ruflo vaxt aşımı` yazılır.

**Səbəb.**
- İlk işə düşəndə server çoxdilli embedding modelini (`multilingual-e5-small`, təxminən 118 MB) Hugging Face-dən `~/.cache/ruflo/models` qovluğuna endirir. Server bunu gözləmir: model gələnə qədər xatirələr yalnız `yaddas/*.jsonl` fayllarına yazılır və axtarış boş qayıdır.
- Hər Ruflo prosesi modeli ayrıca yükləyir, ona görə eyni anda işləyən proseslərin sayı `RUFLO_MAX` ilə (ilkin 2) məhdudlaşır. Qalanları növbə gözləyir.
- İnternet yoxdursa endirmə `model yüklənmədi: ...` xətası ilə dayanır.

**Həll.**

```bash
curl -s http://localhost:5180/api/health      # rufloReady true olana qədər gözləyin
ls ~/.cache/ruflo/models/Xenova/multilingual-e5-small/onnx
```

- Endirmə yarımçıq qalıbsa, modelin qovluğunu silib serveri yenidən başladın:
  `rm -rf ~/.cache/ruflo/models/Xenova/multilingual-e5-small`
- Ruflo-ya ehtiyac yoxdursa və ya oflayndırsınızsa: `MEMORY_RUFLO=0 npm start`. Xatirələr yalnız yerli JSONL-də qalır, son xatirələr yenə promptda olur.
- Yavaşlıq davam edirsə `RUFLO_MAX`-ı artırmayın: hər proses ayrıca yaddaş götürür və modeli yenidən yükləyir.
- Köhnə ingilis modeli: `MEMORY_MODEL=minilm`.

## Agentlər fayl oxuya və ya yaza bilmir

*Agents cannot read or write files (the PC_DIR folder).*

**Əlamət.** Tapşırıq xəta ilə bitir, personajın **Kompüter** tabında `permission denied` və ya `Operation not permitted` görünür, `isler/` qovluğu boş qalır.

**Səbəb.** Hər personajın iş qovluğu `PC_DIR` altındadır: macOS-da `/Users/Shared/marketinq-ofisi/kompyuterler`, digər sistemlərdə `/var/tmp/marketinq-ofisi/kompyuterler`. Qovluq ev qovluğundan kənardadır, çünki sandbox bütün ev qovluğunu oxumağa bağlayır. Bu qovluğu yaratmaq və ya yazmaq icazəniz yoxdursa agent işləyə bilmir.

**Həll.**

```bash
ls -ld /Users/Shared /Users/Shared/marketinq-ofisi
mkdir -p /Users/Shared/marketinq-ofisi/kompyuterler
# icazə yoxdursa, yazıla bilən başqa yer seçin (ev qovluğundan kənarda olması məsləhətdir):
PC_DIR=/var/tmp/marketinq-ofisi/kompyuterler npm start
```

`PC_DIR` ev qovluğunun içində olsa da işləyir, amma onda sandbox evi bütövlükdə yox, yalnız `~/.ssh`, `~/.aws`, `~/Documents` kimi həssas alt qovluqları bağlayır. Bir personajın vəziyyətini yoxlamaq: `curl -s "http://localhost:5180/api/pc?id=cmo"`.

## Tunel `401`, `403` və ya `429` qaytarır

*The tunnel returns 401, 403 or 429.*

Uzaq giriş yalnız Ulduzgram-a baxmaq üçündür. Mesajın mətni səbəbi göstərir.

| Cavab | Mesaj | Səbəb və həll |
|---|---|---|
| `401` | `Şifrə lazımdır` | Şifrə yoxdur və ya səhvdir. İstifadəçi adı `rehber`, şifrə `SOCIAL_PASSWORD`-dur. |
| `403` | `Bağlıdır: şifrə təyin edilməyib` | Hələ şifrə yoxdur. Ofis paneli → «Telefondan giriş» → «Şifrə yarat». |
| `403` | `İnternetdən yalnız sosial şəbəkəyə baxmaq olar` | Uzaq sorğu yalnız `GET` ilə və Ulduzgram ünvanlarına (`/`, `/sosial.html`, `/api/social/*`) icazəlidir. Ofisin idarəsi yalnız bu kompüterdən işləyir. |
| `403` | `Başqa saytdan sorğu qəbul edilmir` | Başqa saytdan gələn POST rədd olunur (CSRF qoruması). Ofisi yalnız `http://localhost:5180` ünvanından istifadə edin. |
| `429` | `Çox cəhd. Bir az sonra yenidən yoxlayın` | Eyni ünvandan 5 yanlış şifrədən sonra gözləmə 30 saniyədən başlayır, hər uğursuz cəhddə ikiqat artır, 15 dəqiqədə dayanır. Cavabdakı `Retry-After` başlığı qalan saniyəni göstərir. Serveri yenidən başlatmaq sayğacı sıfırlayır. |

Diqqət: sorğuda tunel başlıqları (`x-forwarded-for`, `cf-connecting-ip` və s.) varsa, `Host: localhost` olsa belə uzaq sayılır. Ofisi yerli əks proksi (reverse proxy) arxasında açsanız, siz də `403` alarsınız. Ofisi birbaşa `http://localhost:5180` ilə açın.

## Tunel linki `530` qaytarır, cloudflared QUIC xətası yazır

*The tunnel link returns 530 and cloudflared logs QUIC dial errors.*

Əlamət: `cloudflared tunnel --url ...` link verir, amma link `530` qaytarır, cloudflared-in jurnalında `failed to dial to edge with quic: timeout` sətirləri təkrarlanır.

Səbəb: şəbəkə (ofis, bəzi provayderlər, VPN) cloudflared-in ilkin QUIC protokolunu (UDP 7844) bloklayır. Tunel Cloudflare-ə qoşula bilmir, link isə hələ də verilir.

Həll: protokolu TCP üzərindəki `http2`-yə keçirin. Link hər dəfə yenidir və qoşulandan bir neçə saniyə sonra açılır.

```bash
cloudflared tunnel --protocol http2 --url http://localhost:5180
```

Bu sınaqdan keçib: `http2` ilə tunelin arxasında ofisin idarəsi bağlı qalır, yalnız şifrə ilə Ulduzgram açılır, `Host` başlığı `localhost`-a çevrilsə də.

## `429`: gündəlik xərc limiti dolub

*429 "Gündəlik xərc limiti dolub": the daily cost quota is used up.*

**Əlamət.** Yeni söhbət, tapşırıq, komanda işi və ya kampaniya `429` ilə rədd olunur: `Gündəlik xərc limiti dolub (X / Y USD). Sabah davam edin və ya COST_DAILY_USD dəyərini artırın.` Ulduzgram-da isə işçilər şablon mətnlə yazır.

**Səbəb.** İş kvotası `COST_DAILY_USD` (ilkin 10 USD), sosial kvota `SOCIAL_BUDGET_USD` (ilkin 1 USD) bu günlük (server saatının təqvim günü) dolub. `Növbə dolub, bir az gözləyin` mesajı isə fərqlidir: iş növbəsində `QUEUE_MAX` (ilkin 40) çağırış gözləyir.

**Həll.**

```bash
curl -s http://localhost:5180/api/cost        # bu gün nə qədər, mənbə və işçi üzrə
COST_DAILY_USD=25 npm start                   # limiti artırır
COST_DAILY_USD=off npm start                  # limiti söndürür, qeyd davam edir
```

Gedən işlər tamamlanır. Limit yeni gün başlayanda avtomatik sıfırlanır.

## Yaddaş server yenidən açılandan sonra boş görünür

*Memory looks empty after a restart.*

**Əlamət.** Personaj dünənki söhbəti xatırlamır, **Yaddaş** tabı boşdur, `outputs/` və ya heyət əvvəlki kimi deyil.

**Səbəb və həll.**
- **Fərqli qovluq.** `MEMORY_DIR` və `OUT_DIR` nisbi yol verilərsə, cari qovluğa görə həll olunur. Serveri başqa qovluqdan başlatsanız, başqa (boş) qovluğa baxır. Açılışda konsolda `Nəticələr: ...` və `Yaddaş: ... → ...` sətirləri hansı qovluqların işlədiyini göstərir. Mütləq yol verin: `MEMORY_DIR=/tam/yol/yaddas OUT_DIR=/tam/yol/outputs npm start`.
- **Demo rejim.** Söhbət və kampaniya xatirələri yalnız canlı rejimdə yazılır. `Demo` nişanı varsa, əvvəlcə girişi düzəldin (yuxarıdakı bölmə).
- **Unudulma.** Gündəlik xatirələr solur: Ulduzgram və adi söhbət təxminən 3 günə, Rəhbərlə şəxsi söhbət təxminən 6 günə. İş xatirələri solmur. Hər xatirənin vəziyyəti (aydın, dumanlı, unudulub) **Yaddaş** tabında görünür, fayllarda heç nə silinmir.
- **`yaddas/` silinib.** Qovluq silinibsə ofis "ilk günə" qayıdır. Köhnə işlər `outputs/`-da qalır.
- Ruflo semantik axtarışı hələ hazır deyilsə, "son xatirələr" yenə JSONL-dən gəlir, amma mövzuya uyğun axtarış işləmir (yuxarıda Ruflo bölməsinə baxın).

## Səhifə boşdur, 3D ofis görünmür və ya CSP xətası var

*Blank page, no 3D office, or a CSP error (including offline).*

**Əlamət.** Ağ və ya boş ekran, brauzer konsolunda `Content Security Policy` və ya modul yükləmə xətası, ya da nişan `Simulyasiya` göstərir.

**Səbəb və həll.**
- **`file://` ilə açılıb.** `index.html` birbaşa fayl kimi işləmir, modullar server tələb edir. `npm start` edib `http://localhost:5180` açın.
- **Başqa statik serverdən açılıb.** Onda `/api/*` yoxdur və ofis `Simulyasiya` rejimindədir. Layihənin öz serveri ilə açın.
- **Oflayn.** Three.js və şriftlər yerlidir (`public/vendor/three`, sistem şriftləri), səhifə internetsiz açılmalıdır. `ls public/vendor/three/build/three.module.js` faylı yoxdursa, klon tam deyil: yenidən klonlayın və ya `git status` ilə baxın.
- **CSP.** Server HTML-ə yalnız öz mənbələrinə icazə verən başlıq qoyur (`default-src 'self'`, kənar sorğu yoxdur). Brauzer əlavələri (extension) səhifəyə skript və ya sorğu əlavə edirsə, konsolda CSP xətası görünə bilər: gizli pəncərədə və ya əlavələrsiz yoxlayın. Layihənin öz kodu kənar ünvana sorğu göndərmir.
- **WebGL.** Brauzerdə WebGL söndürülübsə 3D səhnə açılmır. Aparat sürətləndirməsini yoxlayın.

## Abunəlik "Giriş yoxdur" görünür

*A subscription shows "Not signed in".*

| Provayder | Yoxlama | Giriş |
|---|---|---|
| Claude | `claude auth status` | `claude auth login` |
| ChatGPT | `codex login status` | `codex login` |
| Gemini | `~/.gemini/oauth_creds.json` var? | terminalda `gemini`, "Sign in with Google" |

Girişdən sonra sehrbazda "Yenidən yoxla" basın (və ya `curl -s -X POST http://localhost:5180/api/setup/recheck`). Server yenidən başlatmaq lazım deyil.

## İşçi "Cavab alınmadı" deyir, jurnalda "limit dolub" var

*A character answers "no reply" and the log says the limit was reached.*

Abunəliyin limiti dolub (`usage limit`, `quota`, `RESOURCE_EXHAUSTED`). Provayder 15 dəqiqəlik kənara qoyulur və iş başqa qoşulmuş abunəliyə keçir. Başqa abunəlik qoşulmayıbsa, limit yenilənənə qədər gözləyin və ya ikinci abunəliyi qoşun. Vəziyyəti sehrbazın "Abunəliklər" addımı göstərir.

## Testlər lokalda düşür

*Tests fail locally.*

```bash
node -v                                   # 20 və ya yuxarı olmalıdır
npm test                                  # node --test test/*.test.mjs
node --test test/cost.test.mjs            # bir fayl
node --test --experimental-test-coverage test/*.test.mjs
```

- **Node versiyası.** `package.json` `node >=20` tələb edir. Köhnə versiyada `node --test` və ya əlavə bayraqlar işləməyə bilər.
- **Port.** Server testləri serveri `PORT=0` ilə (sistemin seçdiyi boş port), `MOCK=1` və müvəqqəti `OUT_DIR`, `MEMORY_DIR`, `PC_DIR` ilə açır, ona görə 5180-i tutan server testlərə mane olmur. Claude çağırılmır.
- **Mühit dəyişənləri.** Testlər cari mühiti miras alır. Shell-də `COST_DAILY_USD`, `SOCIAL_PASSWORD`, `QUEUE_MAX` kimi dəyişənlər qalıbsa, testlər fərqli davrana bilər: `env -u COST_DAILY_USD -u SOCIAL_PASSWORD npm test` və ya təmiz terminal yoxlayın.
- **Yarımçıq proseslər.** Əvvəlki test işi dayandırılıbsa `ps aux | grep server.mjs` ilə qalıq prosesləri tapıb bağlayın.
- Hələ də düşürsə, tam çıxışı və `node -v` nəticəsini issue-ya əlavə edin.

## Hesablar qoşulmur (Search Console, Analytics, Ads)

Addım-addım: [HESABLAR.md](HESABLAR.md). Vəziyyət: `npm run connections` və ya `curl -s -X POST 'http://127.0.0.1:5180/api/connections/doctor'`. Hər sətir `ok`, `not configured` və ya `error`-dur. `error`-un səbəbi yanındadır. Canlı yoxlama başqa saytın `GET` sorğusu ilə açılmır.

- **`redirect_uri_mismatch`:** OAuth client **Desktop app** olmalıdır, Web application yox. Web client-dirsə, ofisin göstərdiyi `http://127.0.0.1:<port>/api/connections/oauth/callback` ünvanını redirect siyahısına eyni portla əlavə edin.
- **`access_denied` və ya pəncərə bağlandı:** OAuth consent screen **Testing** olsun və Gmail **Test users** siyahısında olsun. «Google hasn’t verified this app» çıxanda **Advanced → Go to Ofis**.
- **Client ID / Secret:** Credentials-dən yenidən köçürün, kənar boşluğu silin.
- **API aktiv deyil:** Cloud layihəsində Google Search Console API, Google Analytics Data API və Google Analytics Admin API **Enable** olmalıdır. Reklam üçün Google Ads API də.
- **403, baxış icazəsi yoxdur:** doktorun yazdığı servis hesabı e-poçtunu Search Console-da istifadəçi (Tam), GA4-də **Viewer** kimi əlavə edin. Bir neçə dəqiqə sonra **Yoxla**.
- **Reklam servis hesabı ilə açılmır:** Google Ads üçün masaüstü OAuth və API Mərkəzindən developer token lazımdır. Test token yalnız test hesabında işləyir. Real kabinet üçün Google-un Basic access təsdiqi lazımdır.
- **KPI formasına token yapışdırdım, işçi görmür:** o forma ayrıdır. İşçilər **Hesablar** səhifəsindən oxuyur.

## Abunəliyi qoşdum, amma ofis «Demo» göstərir

Yuxarı soldakı «Demo» nişanının üstünə gəlin: hər abunəlik üçün səbəb yazılır.

- **«bu kompüterdə tapılmadı»:** proqram (claude, codex, gemini) ofisin gördüyü yolda deyil. Ayarlar → Abunəlik → «Quraşdır». Ofisi proqram ikonu ilə açırsınızsa və proqramı sonradan qurmusunuzsa, `npm run install-app` əmrini yenidən işlədin (ikon yolu yenidən yadda saxlayır).
- **«tapıldı, amma giriş edilməyib»:** Ayarlar → Abunəlik → «Daxil ol». Girişi öz terminalınızda etmisinizsə, ofis bir dəqiqə ərzində özü canlı rejimə keçir.
- **Windows:** köhnə versiyalarda npm ilə qurulan proqramlar tapılmırdı. Ofisi yeniləyin (`git pull`, sonra `npm ci`).
- **`npm run demo` ilə başlatmısınız:** bu əmr həmişə demo rejimdir. `npm start` və ya `npm run app` işlədin.

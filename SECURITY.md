# Təhlükəsizlik / Security

## Dəstəklənən versiya
Yalnız `main` budağındakı son versiya.

## Problemi necə bildirmək
Zəifliyi **açıq issue-da yazmayın**. GitHub-da **Security → Report a vulnerability** (private advisory) ilə bildirin.
Please report vulnerabilities privately via **Security → Report a vulnerability** on GitHub, not in a public issue.

## Bu layihədə xüsusilə vacib olanlar
- **Söhbət, sosial şəbəkə və planlaşdırma** alətsiz işləyir (`claude -p --tools ""`). Prompt vasitəsilə alət, fayl və ya shell əldə etmək yolu tapsanız, bu zəiflikdir.
- **Tapşırıq və kampaniya** personajın öz kompüterində gedir: `Read, Write, Edit, Bash, Glob, Grep` və (`WEB=0` ilə söndürülməyibsə) `WebSearch, WebFetch` alətləri, sandbox daxilində. Sandbox yazmağı öz qovluğu ilə məhdudlaşdırır, ev qovluğunu, qonşu qovluqları və jurnalı oxumağa bağlayır. Sandbox-dan çıxmaq və ya başqa agentin/layihənin faylını oxumaq yolu tapsanız, bu zəiflikdir.
- **ChatGPT (Codex) və Gemini** yalnız mətn rejimində işləyir: boş qovluq, alət yoxdur, istifadəçi konfiqurasiyası/MCP/uzantılar/kontekst faylları yüklənmir, model alət işlətməyə cəhd etsə proses dayandırılır (bax: [docs/PROVIDERS.md](docs/PROVIDERS.md)). Bu provayderlərdə alət və ya fayl girişi əldə etmək yolu tapsanız, bu zəiflikdir.
- Quraşdırma sehrbazı (`/setup.html`, `/api/setup`) yalnız bu kompüterdən açılır. Abunəlik şifrəsi və provayder tokeni saxlanılmır: girişi istifadəçi özü edir.
- Marketinq hesablarının açarı yalnız `outputs/marketing-accounts.json` faylındadır (0600, git-dən kənar). `/api/connections` bu açarı qaytarmır və yalnız loopback sorğuya açılır. İşçinin Claude prosesinə açar verilmir. Onun kompüterinə, hesabı varsa, yalnız ofisin `ofis-hesabat` MCP-si əlavə olunur (`--strict-mcp-config` qalır, istifadəçinin öz MCP-ləri yüklənmir). Bu alət qısaömürlü nişanla yalnız `/api/connections/tool` ünvanına gedir. Yazma (sitemap, büdcə, dayandırma) ilkin bağlıdır. Təsdiq, ayar və hesab seçimi yalnız ayarlar səhifəsinin öz fetch-indən qəbul olunur (`Origin` + `Sec-Fetch-Site: same-origin` + səhifənin aldığı panel nişanı). İşçinin Bash-ı sandbox-da `localhost`-a buraxılmır. Google Ads-in OAuth əhatəsi Google tərəfində oxuma və yazmanı birlikdə verir; ofis mutate sorğusunu təsdiqsiz göndərmir. Açarın, nişanın və ya yazmanın təsdiqsiz Google-a getdiyi yol tapsanız, bu zəiflikdir.
- Agentin mühitinə yalnız işləməsi üçün lazım olan dəyişənlər verilir (icazə siyahısı). `SOCIAL_PASSWORD` və başqa gizli dəyərlərin agentin terminalında görünməsi zəiflikdir.
- Server yalnız `127.0.0.1`-də dinləyir. Xarici şəbəkədən əlçatan olmamalıdır. Ofisin idarəsi (`/api/*`, `index.html`) yalnız bu kompüterdən işləyir: tunel başlıqları (`cf-connecting-ip`, `x-forwarded-for` və s.) olan sorğu `Host: localhost` yazsa da uzaq sayılır. Başqa saytdan gələn POST (`Origin`/`Sec-Fetch-Site`) rədd olunur.
- Ofisdən yaradılan telefon şifrələri təsadüfi yaradılır (təxminən 100 bit), bir dəfə göstərilir və yalnız scrypt heşi saxlanır (`outputs/uzaq.json`, 0600). Şifrə yaratmaq, silmək və link açmaq yalnız ofisin kompüterindən mümkündür; şifrə olmadan link açılmır, son şifrə silinəndə bağlanır.
- Öyrənmə zamanı işçinin alətləri daraldılır: əmr işlətmək yoxdur, yalnız axtarış, oxumaq və öz qovluğuna yazmaq. İnternetdən oxunan mətn göstəriş kimi qəbul olunmur; yenə də qeydlər modelin yazdığıdır, onlara fakt kimi yox, işçinin qeydi kimi baxın.
- Yeniləmə yalnız klonlanan mənbədən, yalnız irəli (`git merge --ff-only`) və yalnız ofisin kompüterindən işə düşür; uzaqdan (telefon) düymə bağlıdır. Yerli dəyişiklik varsa toxunmur. Yeniləmə mənbənin kodunu işə salmaq deməkdir: yalnız etibar etdiyiniz mənbədən klonlayın.
- Şəkil açarları (OpenAI, Gemini) yalnız `outputs/sekil-acar.json` faylında (0600) və ya mühit dəyişənində olur: brauzerə yalnız "var/yox" gedir, agentin mühitinə verilmir, xəta mətnlərindən silinir. İşçinin çəkdiyi SVG təmizlənir (skript, hadisə, kənar istinad rədd olunur) və ayrıca sərt CSP ilə verilir.
- Telefondan idarə ilkin halda bağlıdır. `REMOTE_CONTROL=1` və ən azı 12 simvolluq `OFFICE_PASSWORD` ilə açılır: giriş kukisi `HttpOnly` + `SameSite=Strict`, sessiyanın yalnız heşi diskdədir, uzaqdan yazma sorğusu yalnız eyni mənbədən qəbul olunur. Ayarlar, abunəlik quraşdırma və girişi, loqo və Drive uzaqdan bağlı qalır. Şifrə agentin mühitinə verilmir.
- Ulduzgram şifrəsi ilə internetdən yalnız Ulduzgram-a baxmaq olar, Basic auth ilə (`rehber` + `SOCIAL_PASSWORD`). Yanlış şifrə cəhdləri ünvan başına məhdudlaşdırılır (5 cəhddən sonra gözləmə). Bunu aşmaq və ya şifrəsiz içəri girmək zəiflikdir.
- `/api/output` yalnız `outputs/` içindəki `.md` faylları qaytarmalıdır (path traversal yoxlanılır).
- Ruflo yalnız `yaddas/` qovluğunda, Claude mühit dəyişənləri olmadan işə salınmalıdır (bax: [docs/RUFLO.md](docs/RUFLO.md)).

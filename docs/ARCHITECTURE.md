# Arxitektura

## Ümumi baxış

Layihə iki hissədən ibarətdir: brauzerdə işləyən 3D ofis və onu dil modellərinə bağlayan kiçik Node server. Build addımı, framework və verilənlər bazası serveri yoxdur.

| Fayl | Rolu |
|---|---|
| `public/index.html` | Səhifənin skeleti: səhnə, yuxarı zolaqlar, dok və yan panellər. Three.js `importmap` ilə `public/vendor/three/`-dən yüklənir |
| `public/css/tokens.css`, `public/css/ofis.css` | İnterfeysin stili: tokenlər (rəng, şrift, boşluq), panellər, yerli `<dialog>` pəncərələri, 3D etiketlər, kitab. Şriftlər sistem şriftləridir, kənardan heç nə yüklənmir |
| `public/js/kit.js` | Three.js əsasları: renderer, kamera, gün/gecə işığı (`applyTime`, `daylight`), material və geometriya köməkçiləri |
| `public/js/nav.js` | 0.5 m-lik grid üzərində A* naviqasiya |
| `public/js/office.js` | Bina və mebel: otaqlar, masalar (`SEATS`), görüş yerləri, fasilə nöqtələri (`POIS`), monitor kanvasları |
| `public/js/agents.js` | `Agent` sinfi: görünüş, gündəlik həyat, kadr yeniləməsi |
| `public/js/monitors.js` | Masadakı monitorlar: personajın kompüter jurnalını ekrana çəkir |
| `public/js/scenarios.js` | Görüş, kampaniya, tapşırıq; divardakı lövhə və ekran |
| `public/js/ui.js` | Panellər, söhbət, kompüter pəncərəsi, dialoqlar, kamera keçidləri, Komanda Mərkəzi (`/api/center`, `/api/log`) |
| `public/js/main.js` | Başlanğıc, klik (personaj və ya monitor), əsas dövr, ofisin saatı və gün/gecə keçidi |
| `public/vendor/three/` | Three.js və istifadə olunan `examples/jsm` modulları, yerli nüsxə |
| `public/sosial.html`, `public/sosial.js` | Ulduzgram səhifəsi |
| `public/team.js` | `DEPTS`, `TEAM`, `PIPE`, `PERSONAS`, `WORLD`. Həm brauzer, həm server bunu oxuyur |
| `public/live.js` | Server ilə əlaqə: `/api/health`, SSE (`/api/events`), tapşırıq və kampaniya sorğuları, nəticə pəncərəsi |
| `public/book.js` | Oyundaxili kitab |
| `server.mjs` | HTTP + SSE server, Claude çağırışları, promptlar, iki növbə, hadisə jurnalı, uzaq giriş qapısı |
| `memory.mjs` | Ruflo yaddaşı (store, search) + JSONL ehtiyat, yazma qərarı, əks etdirmə, yığım |
| `forget.mjs` | Unutma əyrisi, xatirənin sinfi və əhəmiyyəti, oxşarlıq (Jaccard) |
| `cost.mjs` | Hər Claude çağırışının qiymətini `xerc.jsonl`-a yazır, gündəlik limiti yoxlayır |
| `providers.mjs` | Abunəlik CLI-ləri (Claude, Codex, Gemini): giriş yoxlaması, mətn çağırışı, xəta növü (limit, giriş), müvəqqəti kənara qoyma. Bax: [PROVIDERS.md](PROVIDERS.md) |
| `public/naming.js` | Ofis, Rəhbər və işçi adları: ahəng qanunu ilə şəkilçi, mətndə əvəzləmə, ayarların yoxlanması (server və brauzer) |
| `initiative.mjs` | İşçinin Rəhbərə yazdığı təkliflər: saxlama, gündəlik və işçi başına limit, cavabsız təklif tavanı (`outputs/teklifler.jsonl`) |
| `proc.mjs` | Uşaq proseslər (`claude`, `ruflo`) izlənir; söndürmədə `SIGTERM`, 5 saniyədən sonra `SIGKILL` |
| `pc.mjs` | Personajların kompüterləri və sandbox (aşağıda) |
| `social.mjs` | Ulduzgram və Ulduz Chat |
| `docs.mjs` | Ortaq qovluq (Drive + Canva), yalnız oxuma alətləri |
| `router.mjs` | "Kimə verim": Rəhbərin qiymətlərindən öyrənən marşrutlaşdırma |
| `skills.mjs` | Rola uyğun skill-lərin (`SKILL.md`) tapılması |

## Brauzer

- **Səhnə:** `WebGLRenderer` + `CSS2DRenderer` (ad etiketləri və nitq balonları HTML-dir).
- **Naviqasiya:** 0.5 m-lik grid üzərində A*, sonra görmə xətti ilə yol hamarlanır (`findPath`).
- **Agent:** hər personajın vəziyyəti (`status`, `anim`, `task`), asinxron ssenariləri (`run`, `sleep`, `walkTo`) və kadr yeniləməsi (`update`) var. `run()` əvvəlki ssenarini kəsir (`interrupt`), ona görə görüş, kampaniya və tapşırıq bir-birini təhlükəsiz əvəz edir.
- **Vaxt:** bütün taymerlər simulyasiya vaxtı ilə gedir (`simSpeed`). Tab gizlənəndə `requestAnimationFrame` dayanır.
- **Gün və gecə:** ofisin saatı (`clock.min`) 09:00-dan 19:00-a gedir, sonra təxminən 40 saniyəlik hamar gecə keçidi olur və saat səhər 09:00-a qayıdır (hərəkət azaldılıbsa dərhal gecə kadrı). `applyTime` (`kit.js`) bu saata görə günəşi, səmanı, işığı və lampaları dəyişir.
- **Canlı iş:** tapşırıq zamanı personaj masasında "yazır"; irəliləyiş xətti gələn simvol sayına görə dolur (`liveProg`).

## Server API

| Endpoint | Metod | Nə edir |
|---|---|---|
| `/api/health` | GET | rejim (`live` / `mock`), modellər, Ruflo vəziyyəti (`ruflo`, `rufloReady`, `rufloError`), bu günkü xərc və limitlər |
| `/api/recheck` | POST | `claude auth status`-u yenidən yoxlayır, rejimi qaytarır |
| `/api/cost` | GET | bu gün və son 14 gün üzrə xərc (mənbə, işçi), limitlər, növbə |
| `/api/center` | GET | Komanda Mərkəzi: gedən işlər və komanda işləri, son xətalar, xərc, növbələr, heyət |
| `/api/log?since=&limit=&type=` | GET | hadisə jurnalı (yaddaşdakı son 1000 hadisə, `limit` ≤ 500) |
| `/api/setup` | GET | ayarlar, provayderlərin vəziyyəti (versiya, giriş, quraşdırma/giriş əmri, limit), kimin hansı abunəlikdə işlədiyi |
| `/api/setup` | POST | ayarları yoxlayıb yazır (`outputs/ofis.json`) və dərhal tətbiq edir; `400 {fields}` səhvlərdə |
| `/api/setup/recheck` | POST | CLI girişlərini yenidən yoxlayır |
| `/api/ideas?status=` | GET | işçilərin yazdığı təkliflər (`new`, `accepted`, `dismissed`), yeniləri əvvəldə |
| `/api/ideas/resolve` | POST | `{id, verdict: accept\|dismiss}`: qəbulda həmin işçiyə tapşırıq verilir (`409` artıq cavab verilibdirsə, `429` limit) |
| `/api/ideas/generate` | POST | sınaq üçün: dərhal bir təklif yazdırır (demo rejimdə şablon, canlıda model); `204` limit və ya təklif yoxdursa |
| `/api/events` | GET (SSE) | tapşırıq və kampaniya hadisələri: `start`, `delta`, `done`, `partial`, `error`, `step-*`. KPI idxalı: `kpi/imported` |
| `/api/chat` | POST | `{agentId, message, history, activity}` → mətn axını (chunked) |
| `/api/task` | POST | `{agentId, text}` → `{jobId}`; nəticə SSE ilə gəlir |
| `/api/campaign` | POST | `{brief, campaignId?, revision?}`; brif qaralamasını yaradır və ya redaktə edir, çatışmayan rolları qaytarır |
| `/api/campaign/approve` | POST | `{campaignId, revision, acceptedMissing}`; yoxlanmış brif versiyasını təsdiqləyir və icranı başladır |
| `/api/campaign/discard` | POST | `{campaignId, revision}`; qaralamanı ləğv edir |
| `/api/campaign/resume` | POST | `{campaignId}` → `{campaignId, from}`; restart və ya xəta ilə dayanmış kampaniyanı qaldığı addımdan davam etdirir |
| `/api/campaigns` | GET | son 50 kampaniya, status (`draft`, `running`, `done`, `partial`, `error`, `interrupted`), mərhələlər və fayllar |
| `/api/kpi` | GET, POST | son hesabatı qaytarır. Yerli POST bir sətirlik CSV qəbul edir və hesabatı atomik olaraq `outputs/kpi.json`-a yazır |
| `/api/kpi/template` | GET | KPI CSV sütunlarının şablonunu endirir |
| `/api/team`, `/api/teams` | POST, GET | komanda işi başlatmaq; son 10 komanda işi |
| `/api/feedback`, `/api/rating?f=` | POST, GET | Rəhbərin qiyməti (`ok` / `redo` + irad); bir işin qiyməti |
| `/api/route?text=` | GET | mətnə ən uyğun 5 işçi |
| `/api/staff`, `/api/staff/hire`, `/api/staff/fire` | GET, POST | heyət: kim işləyir, işə götür, çıxar |
| `/api/shared`, `/api/experience` | GET | ortaq yaddaş; təcrübə kitabı |
| `/api/social/feed`, `/api/social/chats`, `/api/social/chat?id=`, `/api/social/report` | GET | Ulduzgram |
| `/api/agent?id=` | GET | personajın son xatirələri, mərhələlər üzrə sayı |
| `/api/outputs` | GET | hazır işlərin siyahısı |
| `/api/output?f=` | GET | bir nəticə faylı (yalnız `outputs/*.md`) |

## Promptlar

`server.mjs` daxilində:

- `worldRules(agent)`: bioqrafiya, fikir, danışıq tərzi, münasibətlər, agentliyin tarixçəsi, Rəhbərə münasibət (bax `docs/WORLD.md`).
- `memoryBlock(recent, recalled)`: son xatirələr və Ruflo axtarışının nəticələri.
- `chatSystem(...)`: söhbət üçün qısa, canlı cavab qaydaları.
- `systemPrompt(...)`: iş üçün peşəkar sənəd qaydaları, `company.md` konteksti.

## Claude çağırışı

```
claude -p "<prompt>" --output-format stream-json --verbose --include-partial-messages \
  --tools "" --setting-sources "" --strict-mcp-config --disable-slash-commands \
  --no-session-persistence --model <model> --system-prompt "<...>"
```

- Mühitdən `CLAUDECODE`, `CLAUDE_CODE_*`, `CLAUDE_AGENT_SDK_*` silinir. Claude Code-un içindən işə salınanda bunlar girişi pozur.
- Agent prosesinə mühit icazə siyahısı ilə verilir (`cleanEnv`): `PATH`, `HOME`, `USER`, `SHELL`, `TMPDIR`, `LANG`/`LC_*`, `TZ`, proxy və sertifikat dəyişənləri, `ANTHROPIC_*`, `CLAUDE_*`. Qalan hər şey (`SOCIAL_PASSWORD`, `GH_TOKEN`, `AWS_*`) ötürülmür. `ANTHROPIC_BASE_URL` yalnız `ANTHROPIC_API_KEY` də varsa qalır.
- İşçi qovluq: `.agent-workdir/` (boş).
- Vaxt limiti: söhbət və planlaşdırma üçün 90 saniyə, yaddaş əks etdirməsi və Ulduzgram üçün 60 saniyə, personajın kompüterindəki tapşırıq üçün 10 dəqiqə.
- `CHAT_MODEL` söhbət, Ulduzgram, komanda planı və yaddaş əks etdirməsi/yığımı üçün, `MODEL` tapşırıq, kampaniya və komanda işi üçün işlədilir.
- İstifadəçinin MCP-si yüklənmir. Hesabı qoşulmuş Claude kompüter tapşırığına `--mcp-config` ilə yalnız `ofis-hesabat` əlavə olunur (`marketing-mcp.mjs`). Həmin prosesdə Google açarı yoxdur: alət `http://127.0.0.1:<port>/api/connections/tool` ünvanına qısaömürlü nişanla gedir. Söhbət və mətn rejimi (Codex, Gemini) nişan almır; sual hesabata aiddirsə, server rəqəmi özü oxuyub prompta qısa dəftər kimi qoyur. Açar `outputs/marketing-accounts.json` (0600). Bax [HESABLAR.md](HESABLAR.md).

## Növbə və xərc

İki ayrı növbə var (`server.mjs`, `pools`): iş növbəsi (`MAX_PARALLEL`, ilkin 3) və Ulduzgram növbəsi (1). Sosial çağırışlar real işləri gözlətmir. Hər çağırış növbəyə girməzdən əvvəl `admission()`-dan keçir: gündəlik kvota dolubsa və ya gözləyən çağırış sayı `QUEUE_MAX`-dan (ilkin 40) çoxdursa `429` atılır. `POST /api/task`, `/api/team`, `/api/campaign` və `/api/chat` bunu dərhal yoxlayır.

`cost.mjs` hər çağırışın nəticə hadisəsindəki `total_cost_usd` və `usage` sahələrini `outputs/xerc.jsonl`-a yazır (bir sətir bir çağırış; mənbə: `chat`, `task`, `plan`, `docs`, `memory`, `social`). İki kvota var: `COST_DAILY_USD` (`social` xaricindəki hər şey) və `SOCIAL_BUDGET_USD`. Qiymət gəlməyən çağırış "naməlum" sayılır.

**Təşəbbüs.** `server.mjs`-dəki `proposeIdea` hər `INITIATIVE_MS`-dən bir (ilkin 4 saat, açılışdan 20 dəqiqə sonra ilk cəhd) boş işçilərdən birini seçir və ucuz modelə onun son işlərinə və xatirələrinə əsaslanan qısa təklif yazdırır. Cavab `YOX`-dursa təklif yazılmır. Yalnız canlı rejimdə, gündəlik iş limitinin yarısı aşılmayıbsa və `initiative.mjs`-in limitləri imkan verirsə işləyir. Rəhbər `POST /api/ideas/resolve` ilə qəbul edir (həmin işçiyə adi tapşırıq verilir, əhvalı qalxır) və ya saxlayır. Xərc `initiative` mənbəyi ilə yazılır.

## Hadisə jurnalı

`emit()` hər SSE hadisəsini göndərir, `job`, `team`, `campaign`, `feedback`, `staff` və `chat` növlərini (axın `delta`-ları xaric) qısaldılmış şəkildə `outputs/hadise.jsonl`-a yazır. Yaddaşda son 1000 hadisə saxlanır; açılışda fayl 5 MB-dan böyükdürsə `hadise-<vaxt>.jsonl` adı ilə kənara qoyulur. `GET /api/log` və Komanda Mərkəzi buradan oxuyur.

## Fayllar

- `outputs/tapsiriqlar/<tarix>_<agent>_<mövzu>.md`
- `outputs/kampaniyalar/<tarix>_<ad>/NN-<agent>.md` və `00-tam-kampaniya.md`
- `outputs/kampaniyalar/<tarix>_<ad>/state.json`: kampaniyanın vəziyyəti, hər addımdan sonra yazılır
- `outputs/`-un qalanı: `xerc.jsonl` (xərc), `hadise.jsonl` (hadisə jurnalı), `isler.jsonl` (iş izi), `qiymetler.jsonl` (Rəhbərin qiymətləri), `tecrube.jsonl` (təcrübə kitabı), `heyet.json` (heyət, əhval), `marsrut.json` (marşrutlaşdırma), `sosial.json` (Ulduzgram)
- `yaddas/`: `<agent>.jsonl` (xatirələr), `<agent>.guc.json` (möhkəmlik), `<agent>.meta.json` (əhəmiyyət cəmi, son əks etdirmə), `<agent>.arxiv.jsonl` (yığımdan sonra arxivə köçənlər), `ofis.db` (Ruflo). Ortaq yaddaş `_ofis` adı ilədir

## Etibarlılıq

- Kampaniyanın vəziyyəti diskdə saxlanılır. Server dayansa, açılışda yarımçıq kampaniya `interrupted` olur; ofisin lentində **↻ davam et** linki çıxır və iş qaldığı addımdan davam edir.
- Addım alınmasa bir dəfə də yoxlanılır (`step-retry` hadisəsi), sonra kampaniya `error` ilə dayanır və yenə davam etdirilə bilər.
- SSE-nin `hello` hadisəsi gedən kampaniyanı və tapşırıqları da göndərir: səhifəni yeniləyəndə animasiya gedən kampaniyaya qoşulur.
- Komanda işləri server açılanda `isler.jsonl`-dən bərpa olunur.
- Server `SIGINT`/`SIGTERM` alanda yaddaş və heyət yazılır, uşaq proseslər bağlanır (`proc.mjs`).

## Testlər

`npm test` (`node --test test/*.test.mjs`) serveri demo rejimdə (`MOCK=1`, `MOCK_DELAY=0`, `PORT=0`, müvəqqəti `OUT_DIR`, `MEMORY_DIR`, `PC_DIR`, `MEMORY_RUFLO=0`) işə salır və API-ni yoxlayır: tapşırıq, tam kampaniya, server dayananda davam etdirmə. Ayrıca `cost`, `forget` və `memory` modulları birbaşa test olunur. Claude çağırılmır.

## Kompüterlər (`pc.mjs`)

Hər personajın iş qovluğu: `PC_DIR` (default macOS-da `/Users/Shared/marketinq-ofisi/kompyuterler`, digər sistemlərdə `/var/tmp/marketinq-ofisi/kompyuterler`), içində `<id>/isler/`. Qovluq ev qovluğundan kənardadır, çünki sandbox bütün ev qovluğunu oxumağa bağlayır.

- **Claude:** `claude -p --restricted --tools Read,Write,Edit,Bash,Glob,Grep[,WebSearch,WebFetch] --settings <sandbox> --permission-mode acceptEdits`, işçi qovluq personajın qovluğudur. `sandbox.filesystem.denyRead`: `~/`, layihə qovluğu, qonşuların qovluqları, `.jurnal/`. Yazmaq yalnız öz qovluğunda. Bash-dan şəbəkə bağlıdır; internetə yalnız `WebSearch`/`WebFetch` ilə çıxış var (`WEB=0` söndürür).
- **Codex:** `codex exec --json -C <qovluq> -s workspace-write -c mcp_servers={}`. Yalnız `CODEX=1` ilə (model: `CODEX_MODEL`). Oxumağı məhdudlaşdırmır. Uğursuz olsa iş Claude ilə təkrarlanır.
- **Demo rejim:** model çağırılmır, amma qovluqda real fayl yaranır və jurnal yazılır.
- **Jurnal:** hər alət çağırışı `{type:'pc', agentId, kind: cmd|out|err|file|note, text}` SSE hadisəsidir; son 200 sətir yaddaşda, hamısı `PC_DIR/.jurnal/<id>.jsonl`-də.

| Endpoint | Nə edir |
|---|---|
| `GET /api/pc?id=` | engine, hansı alətlə işlədiyi, məşğuldurmu, fayl ağacı, jurnal |
| `GET /api/pc/file?id=&f=` | faylın mətni (≤256 KB, yalnız mətn; `../`, mütləq yol və simlink ilə qovluqdan çıxmaq olmur) |

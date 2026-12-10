# Arxitektura

## Ümumi baxış

Layihə build addımı və xarici verilənlər bazası olmadan işləyən iki əsas qatdan ibarətdir:
1. **Brauzer (3D ofis və idarəetmə interfeysi):** Three.js əsaslı 3D səhnə, A* naviqasiya, dinamik heyətli (başlanğıcda 24 personaj) gündəlik simulyasiya və iş mərkəzi (`public/`).
2. **Node.js körpü serveri:** HTTP + SSE server, təhlükəsizlik/CSRF və SSRF qoruması, runtime hot-swap dəstəkli çox-provayderli AI mühərriki, atomik JSON saxlama, dalğa əsaslı kampaniya icraçısı, sıfır-asılılıqlı onlayn MLP öyrənmə mühərriki, fərdi agent kompüterləri, heyət/bazar idarəetməsi və çox-agentli müzakirə sistemi (`server.mjs`, `src/*.mjs`, `memory.mjs`).

## Modullar və fayl strukturu

### Backend (`server.mjs`, `src/*.mjs`, `memory.mjs`)

| Fayl | Rolu |
|---|---|
| `server.mjs` | HTTP + SSE server (`createServer`), marşrutlar, `byId` dinamik heyət Proxy-si, `resolveAgentProviderModel` (agent-əsaslı model/provayder override), `buildSystemPrompt` (yaddaş + bacarıq + fərdi kompüter qeydləri + neyron səviyyə), tapşırıq icrası və `public/` statik fayl xidməti |
| `src/security.mjs` | Lokal host (`localhost`, `127.0.0.1`, `[::1]`), `Origin` və `Sec-Fetch-Site` CSRF yoxlaması (`checkSecurity`), `Content-Type` və bayt limiti ilə JSON oxuma (`readJsonBody`), URL dekodlaşdırma (`safeDecodePathname`) və path traversal qoruması (`resolveSafe`) |
| `src/providers.mjs` | Çox-provayderli AI mühərriki (`createProviderEngine`): `claude-cli`, `anthropic`, `openai`, `gemini`, `custom` (OpenAI-uyğun `baseUrl`), `mock`; runtime `reconfigure()`, `MAX_PARALLEL` növbəsi, axın (SSE/JSONL) oxunması, token/xərc hesablanması və `cleanEnv()` |
| `src/store.mjs` | Atomik (`*.tmp` → `rename`) JSON saxlama qatı (`createStore`): iş sahələri (`workspaces.json`, ilkin `company.md` miqrasiyası), Kanban tapşırıqları (`tasks.json`), kampaniyalar (`campaigns.json`), müzakirələr (`discussions.json`), söhbətlər (`chats.json`), istifadə/KPI metrikləri (`metrics.json`) və `0o600` icazəli ayarlar (`settings.json`, `getPublicSettings()` ilə API açarlarının maskalanması) |
| `src/tools.mjs` | Kontekst `.md` fayllarının təhlükəsiz oxunması (`readContextFiles` — `realpath` yoxlaması və simvol limiti), çox-ayırıcılı (`,`, `;`, `\t`) KPI CSV analizi (`parseKpiCsv`) və prompt formatlaması (`formatKpiContext`) |
| `src/campaigns.mjs` | Dalğa əsaslı paralel kampaniya icraçısı (`createCampaignRunner`): 5 şablon (`CAMPAIGN_TEMPLATES`), paralel addım icrası, təsdiq nöqtələri (`waiting_approval`), əvvəlki dalğaların yığcam konteksti, addım düzəlişi (`reviseStep`) və ləğv (`cancel`) |
| `src/learning.mjs` | Sıfır-asılılıqlı onlayn dərin öyrənmə, bacarıq və fərdi agent kompüteri mühərriki (`createLearningEngine`): `128→48→24` (`Float32Array`) MLP + keyfiyyət başlığı, `trainStep` micro-SGD, Azərbaycan normallaşdırması (`normalizeAz`, `featurize`, `cosine`), bacarıq CRUD və semantik seçimi (`selectRelevantSkills`), virtual kompüter fayl sistemi (`computer/{notes,research,skills,drafts}`), donmayan `autoStudy` döngüsü və beyin ixrac/idxalı (`exportAgentBrain`, `importAgentBrain`) |
| `src/research.mjs` | SSRF-dən qorunan ictimai bazar araşdırması mühərriki (`createResearchEngine`, `isSafePublicUrl`): özəl/loopback/metadata IP-lərin bloklanması, DuckDuckGo Instant Answer + Wikipedia (`az`/`en`) + fərdi URL-lər + daxili agent kompüteri/ortaq yaddaş birləşdirilməsi, nəticələrin `outputs/arasdirmalar/` və agentin `computer/research/` qovluğuna yazılması |
| `src/roster.mjs` | Dinamik ofis heyəti idarəetməsi (`createRoster`): `data/roster.json` üzərində aktiv işçilər (`active`, başlanğıcda `TEAM`-dən 24 nəfər) və işdən çıxarılanlar/məzunlar (`alumni`), `hireAgent` və `fireAgent` (minimum 2 aktiv işçi limiti) |
| `src/marketplace.mjs` | Mütəxəssis agent bazarı (`createMarketplace`): `data/marketplace.json` daxilində 6 hazır təlimli agent (`tiktok-prod`, `b2b-linkedin`, `cro-ecom`, `ai-prompt`, `crisis-pr`, `brand-legal`), bazarda dərc (`publishAgent`), işə götürmə (`hireFromListing`) və portativ `.agent.json` (`marketinq-hq-agent-v1`) ixrac/idxalı (`exportBundle`, `importBundle`) |
| `src/discussions.mjs` | Çox-agentli komanda müzakirələri və 1-ə-1 konsultasiya icraçısı (`createDiscussionRunner`): mövzuya görə iştirakçı seçimi (`selectParticipants`), raund əsaslı debat (`start`, `cancel`), moderatorun **Komanda Təklifi** sintezi (`outputs/muzakireler/*.md`) və həmkar konsultasiyası (`consult`) |
| `memory.mjs` | Agent yaddaşı (`createMemory`, `distill`): zədələnmiş sətirləri ötürən JSONL oxuma (`yaddas/<agent>.jsonl`, `_shared.jsonl`), Azərbaycan əlifbası normallaşdırması ilə BM25 `recall`, düzəliş dərsləri (`kind: 'ders'`), ortaq yaddaş və istəyə bağlı Ruflo (AgentDB) inteqrasiyası |

### Frontend (`public/`)

| Fayl | Rolu |
|---|---|
| `public/index.html` | Səhifə strukturu, import map (Three.js) və HUD elementləri |
| `public/team.js` | `DEPTS`, `TEAM` (24 nəfər), `PIPE` (13 addım), `PERSONAS`, `WORLD` — həm brauzer, həm server tərəfindən paylaşılır |
| `public/live.js` | Serverlə əlaqə: `/api/health`, `/api/events` (SSE), `snapshot` və real vaxt hadisə yayımı, REST sorğuları |
| `public/book.js` | Oyundaxili bələdçi kitab |
| `public/js/app.js` | Əsas giriş nöqtəsi: agent/UI inisializasiyası, SSE hadisələrinin səhnəyə bağlanması, raycast seçim və `animate()` dövrəsi |
| `public/js/scene.js` | `WebGLRenderer`, `CSS2DRenderer`, kamera, `OrbitControls`, səhnə köməkçiləri və `esc` |
| `public/js/office.js` | Ofis mebeli, POI nöqtələri, 0.5 m grid üzərində A* naviqasiya (`findPath`), 3D KPI və Kanban lövhələri |
| `public/js/agent.js` | `Agent` sinfi, asinxron gündəlik həyat ssenariləri (`run`, `sleep`, `walkTo`), görüşlər və kampaniya sinxronizasiyası |
| `public/js/ui.js` | İdarəetmə panelləri, iş mərkəzi, iş sahəsi redaktoru, agent vərəqi (kompüter, bacarıqlar, təlim paneli), bazar, müzakirə və model/API ayarları |
| `public/js/markdown.js` | XSS-dən qorunan Markdown rendereri (`escapeHtml`, `renderMarkdown`): HTML escape, cədvəllər, kod blokları və `javascript:`/`data:` linklərinin bloklanması |

## Faza 4 Alt Sistemlərinin Memarlığı

### 1. Onlayn Neyron Öyrənmə (`128→48→24` Float32 MLP) və Donmayan `autoStudy`
- **Vektorlaşdırma (`featurize`):** Mətn `normalizeAz` ilə Azərbaycan əlifbasından (`ə, ı, ö, ü, ş, ç, ğ`) normallaşdırılır, FNV-1a hash ilə unigram (`1.0`), bigram (`0.8`) və 3-simvollu trigram (`0.45`) əlamətləri 128 ölçülü L2-normallaşdırılmış `Float32Array` vektoruna proyeksiyalanır.
- **Şəbəkə arxitekturası:** `128 → 48 (ReLU) → 24 (L2 norm)` proyeksiya gövdəsi + `24 → 1 (sigmoid)` keyfiyyət başlığı. Tək-axınlı V8-də sıfır-GC üçün əvvəlcədən ayrılmış `scratch*` `Float32Array` buferlərindən istifadə olunur.
- **Sürətli micro-SGD (`trainStep`):** Özünənəzarətli rekonstruksiya/kontrastiv hədəf (`0.6 * foldTarget128to24 + 0.4 * augEmb`) və mükafat (`reward`) itkisi üzərindən 2 gradient addımı (`lr = 0.03`, `decay = 1e-4`) icra edir, epoxaları (`epochs`), agent XP/səviyyəsini (`level = floor(sqrt(xp / 25)) + 1`) və uyğun bacarıqların XP-sini yeniləyərək atomik saxlayır (`profile.json`, `brain.weights.json`, `skills.json`).
- **Donmayan `autoStudy`:** Aktiv olduqda `setInterval` (`autoStudyIntervalMs`, defolt 25000 ms, `.unref()`) daxilində `setImmediate` ilə növbələnərək hər dəfə round-robin qaydasında yalnız 1 agentin 1 kompüter faylını və ya aktiv bacarığını öyrənir; paralel icra kilidi (`autoStudyRunning`) yığılmanın qarşısını alır.

### 2. Fərdi Agent Kompüterləri və Bacarıqlar
- Hər agent üçün `data/agents/<id>/computer/` altında 4 icazəli qovluq yaradılır: `notes/`, `research/`, `skills/` və `drafts/`.
- Fayl əməliyyatları yalnız `.md`, `.txt`, `.json`, `.csv` uzantılarına və maksimum `100 KB` ölçüyə icazə verir; `validateComputerRelPath` + `resolveSafe` ilə path traversal (`..`, backslash, icazəsiz qovluq) bloklanır.
- Yeni qeyd yazıldıqda və ya bacarıq əlavə edildikdə dərhal `trainStep` işə düşür. Tapşırıq və araşdırma zamanı `selectRelevantSkills` (65% neyron kosinus oxşarlığı + 35% açar söz kəsişməsi + ad/səviyyə bonusu) və `searchComputer` müvafiq bilikləri sistem promptuna əlavə edir.

### 3. SSRF-dən Qorunan İctimai Araşdırma (`src/research.mjs`)
- `isSafePublicUrl(rawUrl)` yalnız `http:` və `https:` protokollarına, nöqtəli ictimai domen adlarına və ictimai IPv4/IPv6 ünvanlarına icazə verir.
- Aşağıdakı ünvanlar rədd edilir: `localhost`, `.localhost`, `.local`, `.internal`, `.localdomain`, tək-ədədli və ya hex IPv4 (`^\d+$`, `^0x...`), `0.0.0.0/8`, `10.0.0.0/8`, `100.64.0.0/10`, `127.0.0.0/8`, `169.254.0.0/16` (bulud metadata), `172.16.0.0/12`, `192.0.0.0/24`, `192.168.0.0/16`, `198.18.0.0/15`, multicast/reserved (`>= 224`), özəl IPv6 (`::`, `::1`, `::ffff:0:0/96`, `fc00::/7`, `fe80::/10`, `fec0::/10`, `ff00::/8`) və `file://` kimi digər sxemlər.
- `safeFetchPublic` `redirect: 'manual'` rejimi ilə maksimum 2 yönləndirməni hər addımda yenidən `isSafePublicUrl` ilə yoxlayır, sorğu başına `4000 ms` vaxt limiti və `40 KB` oxuma limiti tətbiq edir.

### 4. Heyət, Bazar və `.agent.json` Portativliyi
- **Heyət (`src/roster.mjs`):** Aktiv işçilər işə qəbul (`hireAgent`) və işdən çıxarma (`fireAgent` → `alumni`) ilə canlı yenilənir; `server.mjs`-dəki `byId` Proxy aktiv heyəti dərhal tapşırıq, söhbət, kampaniya, araşdırma və müzakirə axınlarına açır.
- **Bazar (`src/marketplace.mjs`):** 6 əvvəlcədən təlim keçmiş mütəxəssis paketi başlanğıc XP, bacarıqlar və kompüter qeydləri ilə gəlir.
- **Portativ beyin (`marketinq-hq-agent-v1`):** İxrac edilən `.agent.json` faylı agentin profilini, `128→48→24→1` neyron çəkilərini, bacarıqlarını, kompüter fayllarını, son xatirələrini və düzəliş dərslərini bir paketdə daşıyır; idxal zamanı yeni işçi dərhal işə götürülüb bərpa oluna bilər.

### 5. Çox-agentli Müzakirələr və 1-ə-1 Konsultasiya (`src/discussions.mjs`)
- **Müzakirə:** Mövzu üzrə 3–5 uyğun iştirakçı (və moderator) seçilir, isteğe bağlı ictimai araşdırma və ortaq yaddaş konteksti toplanır, 1–3 raund debat aparılır və sonda moderator vahid `outputs/muzakireler/*.md` təklif sənədini yazır; bütün iştirakçılar `trainStep`, `recordActivity('discussion')` və kompüter qeydi alır.
- **Konsultasiya (`consult`):** Bir agent digər aktiv həmkardan sual soruşur; cavab həmkarın rolu, xatirələri, bacarıqları və kompüter qeydləri əsasında yaradılır və hər iki tərəfin yaddaşına/təliminə yazılır.

## Server API

### Sağlamlıq, Ayarlar (Hot-Swap) və SSE axını

| Endpoint | Metod | Nə edir |
|---|---|---|
| `/api/health` | `GET` | Provayder rejimi (`live`/`mock`), aktiv `provider`/`model`/`chatModel`, aktiv agent sayı, Ruflo vəziyyəti və iş sahələri |
| `/api/recheck` | `POST` | Provayder və Ruflo statusunu yenidən yoxlayır |
| `/api/settings` | `GET` | Maskalanmış ictimai ayarları (`maskedKeys`, `has*Key`, `agentModels`, `autoStudy`) və provayder statusunu qaytarır |
| `/api/settings` | `POST` | Provayder, model, `chatModel`, `baseUrl`, `apiKeys`, `clearKeys`, `agentModels` və `autoStudy` ayarlarını runtime-da yeniləyir (`0o600` ilə saxlayır) və SSE ilə yayır |
| `/api/events` | `GET` (SSE) | Qoşulanda ilkin `snapshot` (`mode`, `provider`, `activeWorkspace`, `workspaces`, `roster`, `alumni`, `settings` [maskalanmış], `learningDashboard`, `activeDiscussion`, `jobs`, `campaign`, `kanban`, `kpi`, `usage`) göndərir; sonra `job`, `campaign`, `kanban`, `kpi`, `usage`, `workspace`, `chat`, `learning`, `roster`, `research`, `discussion`, `consult` və `settings` hadisələrini ötürür |

### İş sahələri (Workspaces & Company Context)

| Endpoint | Metod | Nə edir |
|---|---|---|
| `/api/workspaces` | `GET` | Aktiv iş sahəsini (`activeId`, `activeWorkspace`) və bütün iş sahələrinin siyahısını qaytarır |
| `/api/workspaces` | `POST` / `PUT` | Yeni iş sahəsi yaradır və ya mövcud olanı yeniləyir (`activate: true` ilə aktivləşdirə bilər) |
| `/api/workspaces/active` | `POST` | `{ id }` ilə aktiv iş sahəsini dəyişir və həmin sahənin `kanban`, `kpi`, `usage` məlumatlarını qaytarır |
| `/api/workspaces/:id` | `DELETE` | İş sahəsini silir (sonuncu qalan iş sahəsini silməyə `400` ilə icazə vermir) |

### Tapşırıqlar və Kanban

| Endpoint | Metod | Nə edir |
|---|---|---|
| `/api/tasks` | `GET` | Seçilmiş və ya aktiv iş sahəsinin Kanban tapşırıqlarını qaytarır |
| `/api/task` | `POST` | `{ agentId, text, contextFiles?, workspaceId? }` → tapşırıq yaradır, `outputs/tapsiriqlar/` altında `.md` yazır, neyron `trainStep` edir və nəticəni SSE ilə yayır |
| `/api/task/:id` | `PATCH` | Tapşırığın `status` (`plan`, `in_progress`, `review`, `done`, `error`, `cancelled`), `title`, `brief` və ya `agentId` sahələrini yeniləyir |
| `/api/task/:id/revise` | `POST` | `{ feedback, contextFiles? }` → tapşırığı yenidən icra edir və agent yaddaşına `kind: 'ders'` qeydi yazır |
| `/api/task/:id/cancel` | `POST` | İcra olunan tapşırığı `AbortController` ilə dayandırır və statusu `cancelled` edir |

### Kampaniyalar (Şablonlar, Dalğalar və Təsdiq Nöqtələri)

| Endpoint | Metod | Nə edir |
|---|---|---|
| `/api/campaign/templates` | `GET` | 5 kampaniya şablonunu qaytarır (`full-launch` 24 nəfər · 6 dalğa, `performance`, `smm-content`, `seo-growth`, `classic-13`) |
| `/api/campaigns` | `GET` | İş sahəsi üzrə kampaniyaları və aktiv kampaniyanı qaytarır |
| `/api/campaign` | `POST` | `{ templateId, brief, pauseAtCheckpoints?, workspaceId? }` → paralel dalğalarla kampaniyanı başladır (aktiv kampaniya varsa `409` qaytarır) |
| `/api/campaign/:id/approve` | `POST` | `{ feedback? }` → `waiting_approval` təsdiq nöqtəsini təsdiqləyir və qalan dalğaları davam etdirir; sonda `00-tam-kampaniya.md` yaradır |
| `/api/campaign/:id/revise` | `POST` | `{ agentId, feedback }` → seçilmiş agentin addımını yeniləyir, `.md` faylları yenidən yazır və agentə `ders` xatirəsi əlavə edir |
| `/api/campaign/:id/cancel` | `POST` | Aktiv və ya təsdiq gözləyən kampaniyanı dayandırır (`cancelled`) |

### Heyət (Roster) və Bazar (Marketplace)

| Endpoint | Metod | Nə edir |
|---|---|---|
| `/api/roster` | `GET` | Aktiv heyət (`active`) və məzun/işdən çıxarılanlar (`alumni`) siyahısını qaytarır |
| `/api/roster/hire` | `POST` | Yeni işçi obyektini heyətə əlavə edir, kompüterini yaradır və SSE ilə `roster` (`hire`) hadisəsi yayır |
| `/api/roster/:id/fire` | `POST` | `{ reason? }` → işçini `alumni` siyahısına köçürür, aktiv tapşırıqlarını dayandırır və SSE ilə `roster` (`fire`) yayır |
| `/api/marketplace` | `GET` | Bazarda mövcud hazır təlimli/dərc olunmuş agent elanlarını (`listings`) qaytarır |
| `/api/marketplace/publish` | `POST` | `{ agentId, pitch?, author?, priceLabel? }` → mövcud agentin beynini, bacarıqlarını və qeydlərini bazara çıxarır |
| `/api/marketplace/hire` | `POST` | `{ listingId }` → bazar elanındakı agenti starter bacarıqlar, qeydlər və XP ilə işə götürür |
| `/api/marketplace/export` | `GET` | `?id=&download=1` → `marketinq-hq-agent-v1` formatında `.agent.json` paketini qaytarır |
| `/api/marketplace/import` | `POST` | `{ bundle, autoHire? }` → `.agent.json` paketini yoxlayıb bazara əlavə edir və istəyə bağlı olaraq çəkiləri/bacarıqları/dərsləri ilə işə götürür |

### Agent Kompüteri, Bacarıqlar və Öyrənmə Paneli

| Endpoint | Metod | Nə edir |
|---|---|---|
| `/api/agent/computer` | `GET` | `?id=` → agentin fərdi kompüterindəki faylları və öyrənmə panelini qaytarır |
| `/api/agent/computer/file` | `GET` | `?id=&f=` → fərdi kompüterdən icazəli qovluq/uzantı daxilində fayl oxuyur |
| `/api/agent/computer/file` | `POST` | `{ agentId, path, content }` → faylı atomik yazır və agent üzərində `study` `trainStep` icra edir |
| `/api/agent/computer/file` | `DELETE` | `?id=&f=` → fərdi kompüter faylını silir |
| `/api/agent/skills` | `GET` | `?id=` → agentin bacarıq siyahısını və panelini qaytarır |
| `/api/agent/skills` | `POST` | `{ agentId, name, description?, instructions?, tags? }` → yeni bacarıq yaradır, `skills/<id>.md` yazır və `trainStep` edir |
| `/api/agent/skills` | `PATCH` | `{ agentId, skillId, active }` → bacarığı aktiv/deaktiv edir |
| `/api/agent/skills` | `DELETE` | `?id=&skillId=` → bacarığı və uyğun `.md` faylını silir |
| `/api/agent/dashboard` | `GET` | `?id=` → agentin səviyyə, XP, epoxa, itki (`avgLoss`, `lossHistory`), bacarıq ustalığı və fəaliyyət saylarını qaytarır |
| `/api/learning/dashboard` | `GET` | Ofis üzrə ümumi öyrənmə xülasəsini (`totalEpochs`, `totalXp`, `ramFootprintMb`, `topLearners`, `agents`) qaytarır |

### İctimai Araşdırma, Çox-Agentli Müzakirələr və Konsultasiya

| Endpoint | Metod | Nə edir |
|---|---|---|
| `/api/research` | `POST` | `{ agentId, topic, urls?, workspaceId? }` → SSRF-təhlükəsiz araşdırmanı asinxron başladır; nəticəni `outputs/arasdirmalar/` və `computer/research/` altına yazır |
| `/api/discussions` | `GET` | `?workspaceId=` → iş sahəsi üzrə müzakirələrin siyahısını qaytarır |
| `/api/discussion` | `POST` | `{ topic, goal?, participantIds?, rounds?, includeResearch?, workspaceId? }` → çox-agentli müzakirəni başladır və sonda `outputs/muzakireler/*.md` yaradır |
| `/api/discussion/:id/cancel` | `POST` | Aktiv müzakirəni `AbortController` ilə dayandırır (`cancelled`) |
| `/api/consult` | `POST` | `{ fromAgentId, toAgentId, question, workspaceId? }` → 1-ə-1 həmkar konsultasiyasını icra edir və `{ answer, usage }` qaytarır |

### Söhbət, Yaddaş, KPI və Nəticələr

| Endpoint | Metod | Nə edir |
|---|---|---|
| `/api/chat` | `GET` / `DELETE` | `?agentId=&workspaceId=` → saxlanılmış söhbət tarixçəsini qaytarır və ya təmizləyir |
| `/api/chat` | `POST` | `{ agentId, message, history?, activity?, workspaceId? }` → `text/plain` mətn axını qaytarır, `chats.json`, yaddaş və `learning` üzərinə yazır |
| `/api/agent` | `GET` | `?id=&workspaceId=` → aktiv agentin son xatirələrini (`memories`), düzəliş dərslərini (`lessons`), ortaq xatirələrini (`sharedMemories`) və sayını qaytarır |
| `/api/kpi` | `GET` / `POST` | İş sahəsinin KPI göstəricilərini oxuyur və ya əl ilə yeniləyir (`source: 'manual'`) |
| `/api/kpi/csv` | `POST` | `{ csv, workspaceId? }` → CSV mətnini analiz edir və real KPI (`source: 'csv'`) kimi saxlayır |
| `/api/metrics` | `GET` | İş sahəsi üzrə token/xərc xülasəsini (`usage`) və KPI məlumatlarını qaytarır |
| `/api/outputs` | `GET` | `outputs/tapsiriqlar`, `outputs/kampaniyalar`, `outputs/arasdirmalar` və `outputs/muzakireler` altındakı `.md` fayllarını siyahılayır |
| `/api/output` | `GET` | `?f=` → `resolveSafe` yoxlamasından keçən `.md` nəticə faylını qaytarır |

## İş sahəsi izolyasiyası və Təhlükəsizlik

- **İş sahəsi izolyasiyası:** Tapşırıqlar (`tasks`), müzakirələr (`discussions`), söhbətlər (`chats`), KPI (`kpiByWorkspace`), token/xərc statistikası (`usage`) və agent yaddaşı (`workspaceId` filtri) hər iş sahəsi üçün ayrılır.
- **Təhlükəsizlik & CSRF:** Yalnız lokal `Host` başlıqları qəbul edilir; dəyişdirici metodlarda (`POST`, `PUT`, `PATCH`, `DELETE`) `Sec-Fetch-Site: cross-site` və xarici `Origin` `403` ilə bloklanır; JSON sorğularında `Content-Type: application/json` məcburidir (`415`); fayl oxumalarında `resolveSafe` və `realpath` ilə yol aşımı (path traversal) bloklanır.
- **SSRF və Açar Məxfiliyi:** Xarici araşdırma URL-ləri `isSafePublicUrl` ilə yoxlanılır; API açarları `settings.json`-da `0o600` icazəsi ilə saxlanır və `GET /api/settings`, `POST /api/settings` və `GET /api/events` cavablarında yalnız maskalanmış şəkildə (`maskedKeys`) verilir.

## Test və CI

- **Test paketi:** `tests/server.test.mjs` (`node:test` + `node:assert/strict`) vahid testlərini (`memory.mjs`, `public/js/markdown.js`, `src/tools.mjs`, `src/learning.mjs`, `src/research.mjs`) və tam HTTP/SSE server inteqrasiya testlərini (təhlükəsizlik, iş sahələri, söhbət, KPI/CSV, tapşırıq/Kanban, kampaniya, öyrənmə/kompüter/bacarıqlar/araşdırma, heyət/bazar/`.agent.json`, müzakirə/konsultasiya və runtime model/API hot-swap) icra edir.
- **İzolyasiya:** Hər test dəsti `os.tmpdir()` altında müvəqqəti qovluq (`mkdtemp`), `port: 0`, `forceMock: true`, `enableRuflo: false`, `autoStudy: false` ilə işləyir və `after()` blokunda `srv.stop()` + qovluğun silinməsi ilə iş sahəsini çirkləndirmədən bağlanır.
- **Əmr:** `npm test`
- **CI:** `.github/workflows/ci.yml` `main` branch-ə `push` və `pull_request` zamanı Node.js `20` və `24` versiyalarında `npm ci`, `.mjs`/`.js` sintaksis yoxlaması (`node --check`) və `npm test` addımlarını işə salır.

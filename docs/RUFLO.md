# Ruflo inteqrasiyası

[Ruflo](https://github.com/ruvnet/ruflo) (əvvəlki adı Claude Flow) agentlər üçün yaddaş, swarm və hook-lar təqdim edən "meta-harness"dır. Bu layihə ondan **yalnız yaddaş** üçün istifadə edir.

## Nə üçün

Personajlar ofisdə yaşadıqlarını xatırlamalıdır. Ruflo-nun `memory` əmrləri AgentDB (SQLite + vektor indeksi) üzərində semantik axtarış verir: "sloqan" soruşanda personaja keçən həftəki sloqan tapşırığı yada düşür.

## Necə

`memory.mjs`:

- **Yazmaq:** `ruflo memory store -k <agent>-<xatirə id> --value "<xatirə>" -n ofis-<agent> --path yaddas/ofis.db` (e5 modeli üçün mətnin əvvəlinə `passage: ` əlavə olunur).
- **Axtarmaq:** `ruflo memory search -q "<mesaj>" -n ofis-<agent> -l 4 --format json` (e5 üçün sorğunun əvvəlinə `query: `). e5-in balları sıxdır (adətən 0.75–0.9), ona görə sabit hədd yox, ən yaxşı nəticəyə nisbət işlədilir: bal `max(0.78, ən yaxşı bal − 0.02)`-dən aşağı olanlar atılır. `MEMORY_MODEL=minilm` ilə hədd 0.35-dir. Unudulmuş xatirələr nəticədən çıxarılır.
- Yazmalar növbəyə düşür, eyni anda ən çox `RUFLO_MAX` (ilkin 2) Ruflo prosesi işləyir. Axtarışın vaxt limiti 20 saniyə, yazmanın 120 saniyədir.
- Hər xatirə həm də `yaddas/<agent>.jsonl` faylına yazılır. Ruflo işləməsə belə "son xatirələr" bölməsi işləyir. Ruflo-nu söndürmək üçün `MEMORY_RUFLO=0`.

## Model

Ruflo-nun standart modeli (`all-MiniLM-L6-v2`) yalnız ingiliscədir. Ona görə `memory.mjs` çoxdilli `multilingual-e5-small` (384 ölçü, 8-bit, təxminən 118 MB) qoşur: ilk işə düşəndə faylları Hugging Face-dən `~/.cache/ruflo/models` qovluğuna (`TRANSFORMERS_CACHE` və ya `HF_HOME` ilə dəyişir) endirir və Ruflo-nun axtardığı `model.onnx` adı ilə bağlayır. Server modeli gözləmir: hazır olana qədər (`/api/health` → `rufloReady`) xatirələr yalnız JSONL-ə yazılır. Bu xatirələr (və Ruflo xətası/vaxt aşımı zamanı yazılanlar) sonradan `backfill()` ilə Ruflo-ya köçürülür, aşağıya bax. Baza başqa modellə qurulubsa `ofis.db*` faylları `kohne-<vaxt>-...` adı ilə kənara qoyulur və bütün xatirələr JSONL-dən yenidən yazılır.

## Köçürmə (backfill)

Ruflo hazır olmayanda (ilk model yüklənməsi) və ya Ruflo çağırışı uğursuz olanda xatirə yalnız JSONL-ə düşür. `backfill({ limit = 200 })` bunları sonradan Ruflo-ya yazır.

- **Nəyin Ruflo-da olduğu:** hər agent üçün `yaddas/<agent>.rf.json` = `{ ids, at, sync, stale }`. Xatirə Ruflo-ya uğurla yazılanda id əlavə olunur; Ruflo-dan silinəndə (yeniləmə, unutma, arxivə köçürmə) çıxarılır. Yazı atomikdir (tmp + rename), korlanmış fayl "naməlum" sayılır.
- **Köhnə versiyadan qalanlar:** `sync` olmayan agent üçün ilk köçürmə `ruflo memory list -n ofis-<agent>` ilə Ruflo-nun öz açarlarını soruşur və yalnız çatışanları yazır. Siyahı alınmasa, hamısı yenidən yazılır (`store` upsert-dir, təkrar zərərsizdir). Ruflo hazır olmayanda köhnəlmiş xatirə (`stale`) siyahıda olsa da yenidən yazılır.
- **Nə köçürülür:** canlı xatirələr (arxivlənməyən, unudulmayan, mətni boş olmayan), bütün agentlər və ortaq namespace. Hər çağırış ən çox `limit` xatirə yazır, hər biri adi yazma növbəsindən və `RUFLO_MAX` limitindən keçir; ardıcıl 3 xətadan sonra dayanır. Heç vaxt xəta atmır, təkrar çağırış artıq yazılanlara toxunmur. Nəticə: `{ stored, remaining, failed }`.
- **Avtomatik:** Ruflo hazır olanda bir dəfə, sonra hər `BACKFILL_MS` (ilkin 600000 = 10 dəqiqə, timer prosesi saxlamır). Nəyin köçürüləcəyi yoxdursa Ruflo çağırılmır. Baza yenidən qurulanda (`kohne-...`) id siyahıları sıfırlanır.
- **Vəziyyət:** `ruflo.backfill = { remaining, stored, at }` (`stored` prosesin başlanğıcından cəmi, `at` son cəhdin vaxtı, ms).

## Yaddaşın qalan hissəsi (Ruflo-suz)

Unutma, əhəmiyyət, yazma qərarı, əks etdirmə və gündəlik yığım `memory.mjs` və `forget.mjs`-də yerli işləyir; Ruflo yalnız semantik axtarış üçündür.

- **Unutma:** `forget.mjs`. İş xatirələri solmur, gündəlik xatirələr Ebbinghaus əyrisi ilə solur (aydın, dumanlı, unudulub). Möhkəmlik `yaddas/<agent>.guc.json`-dadır. Unudulanlar saatda bir dəfə (`SWEEP_MS`) Ruflo-dan silinir; JSONL-də qalır.
- **Əhəmiyyət (1–10):** yazılanda yerli qaydalarla hesablanır, model çağırılmır.
- **Yazma qərarı (`write`):** eyni növdən son 40 xatirə ilə söz çoxluğu (Jaccard) müqayisə olunur: ≥ 0.85 `noop`, ≥ 0.6 `update` (köhnənin üstünə yazılır), qalanı `add`. `qayda` və `heyet` növləri yalnız ≥ 0.97-də `noop` olur. Köhnə xatirənin Ruflo qeydi silinib yenisi yazılır.
- **Əks etdirmə (`reflect`):** yeni xatirələrin əhəmiyyət cəmi 40-a çatanda `CHAT_MODEL` ilə qısa `dusunce` xatirəsi yazılır; sayğac `yaddas/<agent>.meta.json`-dadır.
- **Yığım (`consolidate`):** `CONSOLIDATE_MS` aralığı ilə (ilkin gündə bir, ilk dəfə server açılandan 10 dəqiqə sonra) 14 gündən köhnə, ən yeni 60-dan kənar iş xatirələri 25-lik dəstələrlə `bilik` qeydinə yığılır. Əsillər `yaddas/<agent>.arxiv.jsonl`-ə köçür (əvvəl arxivə yazılır, sonra canlı fayldan çıxarılır) və Ruflo-dan silinir.
- Əks etdirmə və yığım yalnız canlı rejimdə və iş kvotası icazə verəndə işləyir (xərc `memory` mənbəyi ilə qeyd olunur).

## İzolyasiya

Ruflo `CLAUDE_PROJECT_DIR` kimi Claude Code mühit dəyişənlərini oxuyur və layihə qovluğunu onlara görə seçir. Ofis serveri Claude Code-un içindən (məsələn, başqa layihədə açıq sessiyadan) işə salınsa, yaddaş həmin layihənin Ruflo qurulumuna qarışa bilər. Ona görə `memory.mjs` Ruflo-nu belə işə salır:

- bütün `CLAUDE*`, `ANTHROPIC*`, `RUFLO*`, `CLAUDE_FLOW*` dəyişənləri silinir;
- `CLAUDE_PROJECT_DIR` = `yaddas/`, işçi qovluq = `yaddas/`;
- `CLAUDE_FLOW_HOOKS_ENABLED=false`, `RUFLO_NO_SKILLS_SH=1`.

Nəticədə ofisin yaddaşı yalnız `yaddas/` içində (`.claude-flow/`, `.swarm/`, `ofis.db`) saxlanır.

## Qaydalar

- Bu layihə Ruflo-nu yalnız yaddaş üçün işlədir; repoda `ruflo init` lazım deyil.
- Ruflo-nun yaratdığı `.claude/`, `.claude-flow/`, `.swarm/`, `.mcp.json`, `CLAUDE.md` fayllarını commit etməyin.
- Ruflo-nu yeniləyəndə versiyanı dəqiq saxlayın (`package.json`-da `3.80.9`) və izolyasiyanı yenidən yoxlayın: test zamanı `yaddas/` xaricində yeni fayl yaranmamalıdır.
- Ruflo prosesləri `proc.mjs` ilə izlənir: server söndürüləndə bağlanır, yetim proses qalmır.
- Testlər `MEMORY_RUFLO=0` ilə işləyir: Ruflo və model endirilməsi tələb olunmur.

## Gələcək ideyalar

- Ruflo-nun `distill` əmri ilə xatirələri "təcrübəyə" çevirmək (personaj zamanla öyrənir).
- Personajlararası paylaşılan yaddaş: kampaniyadan sonra komandanın ümumi xatirəsi.

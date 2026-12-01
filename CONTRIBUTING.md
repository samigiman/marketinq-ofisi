# Töhfə vermək / Contributing

Marketinq HQ-yə kömək etmək istədiyiniz üçün təşəkkürlər! ✦
*Thanks for wanting to help! The English version is below.*

## Nə ilə kömək edə bilərsiniz

- **Yeni personaj:** `public/team.js` faylında `TEAM`-a bir sətir, `PERSONAS`-a xarakter əlavə edin. Masa yeri `public/js/office.js`-də (`PODS`, `SEATS`).
- **Yeni otaq və ya mebel:** `public/js/office.js`. Personajların keçə bilmədiyi yerləri `block()` ilə işarələyin.
- **Animasiya:** `Agent.update()` (göz qırpma, əl yelləmə, yeriş).
- **Hekayə:** `public/book.js` fəsilləri, dünya qaydaları (`server.mjs` → `worldRules`).
- **Real data:** divardakı dashboard (`drawDash`, `tickKPI`) hələ nümunə rəqəmlər göstərir.
- **Tərcümə:** interfeys və personajlar Azərbaycan dilindədir. İngilis, türk və başqa dillər xoşdur.
- **Xəta tapmaq:** [issue açın](../../issues/new/choose).

## Başlamaq

```bash
git clone https://github.com/samigiman/marketinq-ofisi.git
cd marketinq-ofisi
npm install
npm run demo        # Claude olmadan, http://localhost:5180
```

Canlı test üçün `claude auth login`, sonra `npm start`. Mühit dəyişənləri: [.env.example](.env.example). Problem çıxsa: [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md).

## Testlər və lint

```bash
npm test                                                  # node --test test/*.test.mjs, Claude çağırılmır
node --test --experimental-test-coverage test/*.test.mjs  # əhatə hesabatı ilə
npx eslint .                                              # lint (eslint.config.mjs)
```

Testlər serveri demo rejimdə, boş portda və müvəqqəti qovluqlarda işə salır, ona görə işləyən serverə mane olmur. Node 20 və ya yuxarı lazımdır. Server, yaddaş, xərc və ya unutma məntiqini dəyişirsinizsə, `test/` altında uyğun test əlavə edin.

## Qaydalar

1. **Bir PR, bir mövzu.** Kiçik, oxunaqlı dəyişikliklər daha tez qəbul olunur.
2. **Build addımı yoxdur.** Asılılıq əlavə etməzdən əvvəl issue-da müzakirə edin. Three.js `public/vendor/three/` qovluğunda yerli saxlanır, brauzer kodu kənar sayta sorğu göndərmir (server CSP başlığı da buna əsaslanır).
3. **Dünya qaydalarına hörmət.** Personajlar real həyatı və fikri olan insanlardır; bioqrafiyalarına sadiq qalırlar. Bax [docs/WORLD.md](docs/WORLD.md).
4. **Təhlükəsizlik.** Agentlərə alət (fayl, shell, internet) verən və ya sandbox-u, uzaq giriş qapısını (`remoteGate`), agent mühitinin icazə siyahısını dəyişən işlər ayrıca müzakirə tələb edir. Söhbət, sosial şəbəkə və planlaşdırma `--tools ""` ilə qalmalıdır; alətlər yalnız personajın öz kompüterində (`pc.mjs`) sandbox ilə verilir.
5. **Ruflo.** Yaddaş yalnız `memory.mjs` vasitəsilədir. Lokal Ruflo qurulumunun fayllarını (`.claude/`, `.claude-flow/`, `CLAUDE.md`) commit etməyin.
6. **Gizli məlumat yoxdur.** `company.md`-yə real şirkət datası yazmısınızsa, commit etməyin.
7. **Yoxlayın.** `npm test` keçməlidir. Demo rejimdə səhifəni açın, konsolda xəta olmadığını, söhbət, tapşırıq və kampaniyanın işlədiyini görün.
8. **Yeni mühit dəyişəni** əlavə edirsinizsə, onu `.env.example` və README-dəki cədvələ də yazın.

## Commit və PR

- Commit mesajı qısa və aydın olsun: `Personaj: Səs studiyasına ikinci səs mühəndisi`.
- PR şablonunu doldurun; vizual dəyişiklikdirsə, ekran şəkli əlavə edin.

## Davranış qaydaları

Bu layihədə hər kəsə hörmətlə yanaşırıq. [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)

---

## English

**Ways to help:** new characters (`public/team.js` → `TEAM` + `PERSONAS`, desk in `public/js/office.js` → `PODS`/`SEATS`), new rooms and furniture, animation (`Agent.update()`), story chapters (`public/book.js`), world rules (`server.mjs` → `worldRules`), real data for the wall dashboard, translations, bug reports.

**Setup:** `npm install`, then `npm run demo` (no Claude needed) or `claude auth login` + `npm start`. Environment variables are listed in `.env.example`.

**Checks:** `npm test`; coverage with `node --test --experimental-test-coverage test/*.test.mjs`; lint with `npx eslint .`.

**Rules:**
1. One topic per PR.
2. No build step; discuss new dependencies in an issue first. Three.js is vendored in `public/vendor/three/`; the browser makes no requests to other sites.
3. Respect the world rules: characters are people with real lives and opinions, and stay true to their biographies. See docs/WORLD.md.
4. Chat, social and planning calls stay tool-less (`--tools ""`). Tools exist only inside each persona's sandboxed computer (`pc.mjs`). Changes to the sandbox, the remote gate or the agent environment allow-list need discussion first.
5. Memory goes through `memory.mjs` only; don't commit local Ruflo setup files (`.claude/`, `.claude-flow/`, `CLAUDE.md`).
6. Don't commit real company data in `company.md`.
7. `npm test` passes. In demo mode, no console errors; chat, tasks and campaigns work.
8. A new environment variable goes into `.env.example` and the README table.

Please follow the [Code of Conduct](CODE_OF_CONDUCT.md).

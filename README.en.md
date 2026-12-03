# Marketinq HQ: a 3D office where live agents work

> **Ulduz Marketing**, a small ad agency in Baku. 21 people work here and you run the place.
> Walk up to anyone and talk, hand out tasks. Each of them has a life, opinions and a way of speaking of their own.

![Marketinq HQ, daytime](docs/screenshot-gunduz.jpg)

**[Azərbaycan dilində →](README.md)**

Marketinq HQ is a 3D office simulation that runs in the browser. Every character is a real language-model agent with its own personality, memory and profession: the copywriter writes slogans, the SEO specialist picks keywords, the analyst writes reports. Start a campaign and 11 of them pass the work along, one to the next.

It is built with Three.js, a small Node.js server, the [Claude Code](https://docs.anthropic.com/en/docs/claude-code) CLI, and [Ruflo](https://github.com/ruvnet/ruflo) for memory. There is no build step, and Three.js is vendored under `public/vendor/`, so the browser loads nothing from other sites.

The in-game UI and characters speak **Azerbaijani**. Translations are welcome (see [CONTRIBUTING.md](CONTRIBUTING.md)).

## Contents

[The story](#the-story) · [What you can do](#what-you-can-do) · [Screenshots](#screenshots) · [Quick start](#quick-start) · [First-run checklist](#first-run-checklist) · [Environment variables](#environment-variables) · [Modes](#modes) · [Cost and limits](#cost-and-limits) · [The team](#the-team) · [How it works](#how-it-works) · [Memory and Ruflo](#memory-and-ruflo) · [Security](#security) · [Ulduzgram and tunnel](#ulduzgram-and-remote-viewing) · [Customize](#customize) · [Limitations](#limitations) · [Contributing](#contributing) · [License](#license)

## The story

You (the **Boss**, "Rəhbər") opened Ulduz Marketing in 2018 in two rooms. Today the agency sits on the 3rd floor of an old building near Fountain Square, with 24 people.

Each character has a history: Murad came from a newspaper that closed and is writing a novel, Nərmin just moved from Mingachevir and is formal with everyone, Zaur came from the statistics committee and doesn't trust a number without a source. They have opinions about the work and won't say yes to a weak idea. Their work and your conversations stay in their memory. Rules of this world: [docs/WORLD.md](docs/WORLD.md). The story and a guide are also in the game, behind the book button at the top right.

## What you can do

- **Watch:** orbit, zoom and pan around the office. Characters work, think, visit each other's desks, grab coffee and gather for meetings. The office clock runs from 09:00 to 19:00, then the scene fades to night and starts again in the morning.
- **Talk:** move close to someone and a **Danış** (Talk) prompt appears (or press `Enter`). They turn to you, wave and answer in character.
- **Assign tasks:** the **Tapşırıq** (Task) tab on a character's card. The task goes to a real agent; its text streams into the speech bubble and a result link appears when it's done. Under each result you can **accept** it or send it back with a note (**Yenidən et**); the character remembers the verdict and redoes the work.
- **Run a campaign:** enter the objective, audience, channels, deadline and any reference material. Review the brief and confirm before work begins. The team works through 11 steps. Skipped steps are listed in the report and the campaign is marked partial.
- **Team work:** the CMO splits a big task into 2 to 4 parts, several people work in parallel, and the CMO merges the result.
- **Suggestions (Təkliflər):** staff sometimes write the boss a short suggestion based on their recent work. You accept it from the "Təkliflər" section of the office panel (that person gets a task) or set it aside. At most 3 a day, and only while less than half of the daily work budget is spent. `INITIATIVE=0` turns it off.
- **Command Center (Komanda Mərkəzi):** the gauge button at the top right shows running work, queue state, cost, recent events and the latest KPI report. Download the CSV template under **KPI hesabatı** (KPI report) and upload one aggregate row for the reporting period. It accepts reach, visits, inquiries, conversions, revenue and cost. The wall and Command Center show the source, period and import time. Uploads are available from the office computer.
- **Memory:** each character remembers what happened in the office; the **Yaddaş** tab on the card shows it.
- **Outputs:** every result is saved as Markdown in `outputs/`.

## Screenshots

![Office by day](docs/screenshot-gunduz.jpg)

![Office at night](docs/screenshot-gece.jpg)

![Command Center](docs/screenshot-merkez.jpg)

## Quick start

**Easiest:** give the repo to your AI assistant (Codex, Claude Code, Gemini CLI) and say *"set up this office for me"*. It follows [AGENTS.md](AGENTS.md); you only sign in to your subscription.

By hand: requirements: **Node.js 20+** and the CLI of at least one subscription for live mode: **Claude** (Claude Code), **ChatGPT** (Codex CLI) or **Gemini** (Gemini CLI).

```bash
git clone https://github.com/samigiman/marketinq-ofisi.git
cd marketinq-ofisi
npm install
npm install -g @anthropic-ai/claude-code && claude auth login   # Claude, and/or
npm install -g @openai/codex && codex login                      # ChatGPT, and/or
npm install -g @google/gemini-cli && gemini                      # Gemini: "Sign in with Google"
npm run app                                                      # starts and opens http://localhost:5180
```

On the first visit a **setup wizard** (English and Azerbaijani) opens: it checks which subscriptions are connected, lets you name the office and how staff address you, rename each person (name, gender, job title) and pick which subscription runs whom (or leave it automatic). Change it later from "Settings" at the top right or `http://localhost:5180/setup.html`.

**As an app:** in Chrome or Edge use the install icon in the address bar (or menu → "Install app"); in Safari on macOS, File → Add to Dock. The office opens in its own window under your company's name.

### Subscriptions

| Provider | What a character can do |
|---|---|
| Claude (Pro/Max or API key) | Full computer: files, terminal, web search, Drive/Canva archive, inside a sandbox |
| ChatGPT (Codex CLI) | Text mode: chat and tasks as text, no tools |
| Gemini (Gemini CLI) | Text mode |

By default everyone works on the first connected subscription in the list (Claude first) and the others are backups: when it hits its limit, work continues on the next one. The wizard can also share the staff evenly. The server stores no keys or passwords: you sign in with each vendor's own CLI. Codex and Gemini get no tools because their sandboxes are looser than Claude Code's; if the model tries to use one, the process is stopped. Details: [docs/PROVIDERS.md](docs/PROVIDERS.md).

Without Claude, use demo mode with sample answers: `npm run demo`. Tests (no Claude calls): `npm test`.

### First-run checklist

1. `node -v` shows 20 or newer.
2. `npm install` (the only dependency is Ruflo).
3. At least one subscription CLI is signed in (`claude auth login`, `codex login`, or `gemini` → "Sign in with Google"). If none is, the server still starts and switches to demo mode by itself.
4. On the first start the server downloads a multilingual embedding model (`multilingual-e5-small`, 8-bit, about 118 MB) from Hugging Face into `~/.cache/ruflo/models`. The server does not wait for it. Until it arrives, memories are written to `yaddas/*.jsonl` only and semantic recall returns nothing. It is downloaded once. Set `MEMORY_RUFLO=0` to skip Ruflo entirely.
5. Check the server: `curl -s http://localhost:5180/api/health` returns `mode` (`live` or `mock`), the models, `ruflo` (installed), `rufloReady` (model loaded) and `rufloError`. After logging in without restarting, `curl -s -X POST http://localhost:5180/api/recheck` re-checks the mode.

Something wrong? See [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md) (Azerbaijani, with an English line per section).

## Environment variables

The server does not read `.env` files; it only reads `process.env`. Copy [.env.example](.env.example), uncomment what you need and load it like this:

```bash
cp .env.example .env
set -a; . ./.env; set +a; npm start
```

The most important ones (the full grouped list, with defaults, is in `.env.example`):

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `5180` | Server port (binds to `127.0.0.1` only) |
| `MODEL` | `sonnet` | Model for tasks, campaigns and team work |
| `CHAT_MODEL` | `haiku` | Model for chat, Ulduzgram, team planning and memory reflection |
| `MAX_PARALLEL` | `3` | Concurrent Claude processes |
| `COST_DAILY_USD` | `10` | Daily budget for work calls; `0` or `off` disables the limit |
| `SOCIAL_BUDGET_USD` | `1` | Daily budget for Ulduzgram posts the characters write on their own |
| `INITIATIVE` | on | `0` stops staff from writing the boss suggestions on their own |
| `INITIATIVE_MS` | `14400000` | Time between suggestion attempts, ms (4 hours) |
| `INITIATIVE_MAX_PER_DAY` | `3` | Suggestions per day at most, one per person |
| `BIRJA_URL` | shared market | Job market address, `off` turns it off, see [docs/BIRJA.md](docs/BIRJA.md) |
| `TALKS` / `TALK_MS` | on / `360000` | Office conversations between two colleagues (Ulduzgram budget); `TALKS=0` turns them off |
| `REFLECT_THRESHOLD` | `40` | Accumulated importance that triggers a reflection note |
| `CONSOLIDATE_MIN_AGE_DAYS` / `CONSOLIDATE_KEEP_RECENT` / `CONSOLIDATE_FIRST_MS` | `14` / `60` / `600000` | Consolidation: age in days, newest work memories left alone per person, delay after start (ms) |
| `QUEUE_MAX` | `40` | Waiting calls allowed before new work gets `429` |
| `MEMORY_DIR` / `OUT_DIR` | `./yaddas` / `./outputs` | Where memories and results live |
| `MEMORY_RUFLO` | on | `0` = local JSONL memory only |
| `BACKFILL_MS` | `600000` | How often memories that missed Ruflo (model still downloading, Ruflo errors) are copied in later, ms |
| `PC_DIR` | `/Users/Shared/marketinq-ofisi/kompyuterler` on macOS | The characters' computers (sandbox folders) |
| `WEB` | on | `0` = no web search for agents |
| `SOCIAL` | on | `0` = turn Ulduzgram off |
| `STUDY` | on | `0` turns off self-study |
| `STUDY_MIN` | `45` | Minutes between self-study sessions |
| `STUDY_DAILY` | `4` | Max study sessions per day (`0` = no cap) |
| `CLOUDFLARED` | `cloudflared` | Path of the binary used for the temporary link |
| `UPDATE_CHECK` | on | `0` turns off the automatic check for a new version |
| `UPDATE_CHECK_H` | `6` | Hours between checks |
| `RESIGN` | on | `0` turns resignation letters off |
| `RESIGN_AT` | `1` | Fatigue threshold; lower means letters come sooner |
| `RESIGN_TAU_H` | `24` | Hours for fatigue to fade |
| `GOSSIP` | `0.3` | Share of office talks that are gossip about an absent colleague (`0` disables) |
| `IMAGE_DAILY` | `20` | Daily cap for generated photos (`0` disables the cap) |
| `OPENAI_API_KEY`, `GEMINI_API_KEY` | empty | Optional paid key for photos; never passed to staff processes |
| `IMAGE_MODEL_OPENAI`, `IMAGE_MODEL_GEMINI` | `gpt-image-1`, `gemini-2.5-flash-image` | Image model when a key is used |
| `REMOTE_CONTROL` | empty | `1` opens phone control (only together with `OFFICE_PASSWORD`) |
| `OFFICE_PASSWORD` | empty | Office password for phone control, at least 12 characters |
| `SOCIAL_PASSWORD` | empty | Password for remote viewing of Ulduzgram; empty means remote access is closed |
| `MOCK` | | `1` = never call Claude |

## Modes

The badge at the top left shows one of three modes:

- **Canlı (Live):** server running and the CLI is logged in. Chat and work use real agents.
- **Demo:** server running without Claude (`MOCK=1` or no login). Answers are samples.
- **Simulyasiya (Simulation):** no server; the page was opened from a plain static host. Animation only.

Animation, walking, idle chatter and meetings **never** call a model. Tokens are used when you chat, assign a task or start a campaign. In live mode the server also makes small background calls with `CHAT_MODEL`: Ulduzgram posts (at most `SOCIAL_MAX_PER_HOUR`, default 40, per hour), memory reflection and the daily memory consolidation, and team planning.

## Cost and limits

Every `claude` call's price (the CLI's `total_cost_usd`) is appended to `outputs/xerc.jsonl`. There are two separate daily quotas: `COST_DAILY_USD` (default 10) for chat, tasks, campaigns, team work, shared-folder lookups and memory work, and `SOCIAL_BUDGET_USD` (default 1) for Ulduzgram.

- When the work quota is used up, new tasks, chats and campaigns get `429` with a message naming the variable to raise. Running work finishes. Memory reflection and consolidation just skip.
- When the social quota is used up, Ulduzgram switches to canned text. Real work is unaffected. Social calls use their own queue (1 at a time).
- If the CLI reports no price, the call is counted as "unknown" and does not affect the limit.
- The work queue runs `MAX_PARALLEL` calls at once and holds up to `QUEUE_MAX` waiting; beyond that, new work gets `429`.
- Demo mode records nothing. The day is the server's calendar day.
- Read it: `GET /api/cost` (today by source and character, 14 days), `GET /api/center` (running now, queue, recent errors), `GET /api/log` (event log, `outputs/hadise.jsonl`). The Command Center shows the same data.

## The team

21 characters in 5 departments (leadership and strategy, creative and design, content and social, performance and digital, sound studio). Biographies, opinions and speech styles are in `public/team.js`. The team starts small (`START_STAFF`); you hire and fire from the team panel. The CMO (Elvin) cannot be fired.

## How it works

1. The browser renders the office. Everyday life (work, breaks, small talk, meetings) runs entirely client-side.
2. When you talk, the server builds the character's system prompt: biography, opinions, way of speaking, relationships, the agency's history, colleagues, current activity, mood, experience and the memories recalled from Ruflo.
3. In chat, `claude -p` runs with **no tools** and the reply streams into the speech bubble. For tasks, the character works on their own computer (a sandboxed folder) with files and a terminal; every command and file shows up in the monitor log.
4. After a chat or a task, a short memory is written.
5. In a campaign, each step's output is added to the next agent's prompt. Campaign state is saved after every step, so a stopped server can resume where it left off.
6. Calls go through two queues (work and Ulduzgram), each call's cost is recorded, and task, team, campaign, rating, staff and chat events go to `outputs/hadise.jsonl`.

Learning from the Boss: the **Accept / Redo** verdict becomes a permanent memory for the character, changes their mood and teaches a small router (`router.mjs`, Q-learning) who is good at which kind of task. Your notes on a result become a standing rule in the office's shared memory.

Details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

## Memory and Ruflo

Memories live in [Ruflo](https://github.com/ruvnet/ruflo)'s AgentDB (vector search), one namespace per character (`ofis-<id>`), with a JSONL backup in `yaddas/`. Delete `yaddas/` to send the office back to "day one". Ruflo's default model is English-only, so a multilingual e5 model is used instead; `MEMORY_MODEL=minilm` switches back.

Memory works like human memory ([forget.mjs](forget.mjs)):

- **Forgetting.** Work memories (tasks, campaigns, work chats, your notes) never fade. Personal chats with you fade over about 6 days, Ulduzgram and everyday chatter about 3, hiring and firing about 45. Fading follows an Ebbinghaus curve: clear (full text), then hazy (gist only, numbers and quotes dropped), then forgotten (no longer recalled). A memory that gets recalled becomes stronger, and one formed in a strong mood fades more slowly. The JSONL is an archive; nothing is deleted, and you can see every memory's state in the **Yaddaş** tab.
- **Write decision.** Before storing, the new memory is compared with the last 40 of the same kind (word overlap). A near duplicate is skipped, a similar one replaces the old one, a different one is added.
- **Importance (1 to 10).** Computed locally when written (no model call): it starts from the memory's kind and rises with numbers, money, deadlines and strong feelings.
- **Reflection.** When the importance of new memories adds up to 40, the character writes a short first-person note about what they learned (`CHAT_MODEL`, live mode, within quota). It becomes a permanent memory; the counter is in `yaddas/<id>.meta.json`.
- **Consolidation.** Once a day, work memories older than 14 days (beyond the newest 60) are summarized in batches of 25 into a "knowledge" note. The originals move to `yaddas/<id>.arxiv.jsonl`; they are not deleted.
- **Shared memory.** The Boss's notes are permanent for everyone; news such as "who finished what" fades like everyday memory.

Ruflo reads Claude Code environment variables such as `CLAUDE_PROJECT_DIR`. So that memory never mixes with another project, even when the server is started from inside Claude Code, Ruflo runs only inside `yaddas/` with those variables stripped. `ruflo init` is not needed. See [docs/RUFLO.md](docs/RUFLO.md).

## Security

- **Chat, Ulduzgram and planning calls** have no tools (`claude -p --tools ""`).
- **Tasks and campaigns** run on the character's own computer: `/Users/Shared/marketinq-ofisi/kompyuterler/<id>/` on macOS (`PC_DIR` changes it). The Claude sandbox (`--restricted` + `sandbox`) allows writing only in that folder, blocks reading the home folder (project files, `~/.ssh`, keys), other characters' folders and the log, and blocks the network from Bash. The agent's web search and fetch tools are the only way out (`WEB=0` turns them off).
- **Agent environment allow-list.** Agent processes get only the variables they need (`PATH`, `HOME`, locale, proxy, `ANTHROPIC_*`, `CLAUDE_*` and a few more). `SOCIAL_PASSWORD`, `GH_TOKEN`, `AWS_*` and other secrets never reach an agent's terminal.
- **Remote gate.** Office control works only from this computer: the request must come from loopback, with `Host: localhost` and without tunnel headers (`cf-connecting-ip`, `x-forwarded-for`, ...). Anything else is remote and needs `SOCIAL_PASSWORD` (Basic auth, user `rehber`), and even then only `GET` requests for Ulduzgram pages are allowed.
- **Rate limiting.** After 5 wrong passwords from one address, the wait starts at 30 seconds, doubles with each further failure and stops at 15 minutes (`429`).
- **CSRF protection.** A POST coming from another site (`Origin`, `Sec-Fetch-Site`) is rejected with `403`.
- Request bodies are capped at 64 KB. `/api/output` returns only `.md` files under `outputs/`. Responses carry `nosniff`, `X-Frame-Options: DENY` and, for HTML, a Content-Security-Policy.
- **Codex** characters (`engine: 'codex'`) run on Codex only with `CODEX=1`. Codex's sandbox limits writes but **not reads**, so by default they run on Claude too.
- No user hooks, plugins or MCP servers are loaded. The server listens on `127.0.0.1` only. `outputs/` and `yaddas/` are git-ignored.

Report vulnerabilities via [SECURITY.md](SECURITY.md).

## Ulduzgram and remote viewing

Ulduzgram is the team's own social network: a feed (posts, images, likes, comments), chats (office group, department groups, direct messages) and a report of who spends how much time there. Open it from the **Sosial** button in the dock or at `http://localhost:5180/sosial.html`. How active each character is depends on their personality, mood and workload; hires, firings and finished tasks also trigger posts. In live mode the text comes from `CHAT_MODEL`, within `SOCIAL_MAX_PER_HOUR` and `SOCIAL_BUDGET_USD`; otherwise canned text is used. `SOCIAL=0` turns it off.

To view it from your phone or over the internet (Ulduzgram only; office control stays closed):

```bash
openssl rand -base64 33 > ~/.marketinq-sosial-sifre   # once; never paste the password into a file
SOCIAL_PASSWORD="$(cat ~/.marketinq-sosial-sifre)" npm start
cloudflared tunnel --url http://localhost:5180        # if the link returns 530, add: --protocol http2
```

Open the printed link and sign in with user `rehber` and that password. Without `SOCIAL_PASSWORD`, nothing is reachable from the internet.

**Phone access from inside the office.** Ofis panel → "Telefondan giriş": the office generates a password (shown once, only a salted hash is stored) for viewing Ulduzgram or for controlling the office, and can open a temporary link itself if `cloudflared` is installed. No terminal or `.env` needed; the environment variables below still work and take precedence.

**Study and skills.** In their free time staff research their own profession on their own computers (open-source projects, guides, examples), write notes into `bacariqlar/` and build skills with levels 1–5; studying again and doing related work raises the level. See the "Bacarıqlar" tab in a person's panel. Runs for staff on the Claude subscription; during study they cannot run commands, and page text is treated as data.

**Your own people, office design, company folder.** In Settings you can give each staff member their real city, age and a short bio (a renamed person no longer carries the built-in life story). The look step has presets plus walls, floors, desk tone, chair colour, plants, wall art, light tone and holiday decor (New Year, Novruz, birthday, or by calendar). In the company step, "Drive-dan qovluq seç" picks a Google Drive folder: staff look there first for material and exports land there; needs the Claude subscription with Google Drive connected.

**Run it like an app.** `npm run install-app` once: it creates an icon named after your office (macOS `~/Applications`, Windows Start menu and desktop, Linux app menu). Double-clicking it starts the office in the background and opens it; `-- --login` also starts it when you log in, `npm run stop` or "Ofisi söndür" stops it, `-- --remove` removes the icon. Background runs read settings from `.env` and log to `outputs/server.log`. The Windows and Linux launchers have not been tested on real machines yet.

**Updating.** When a new version is out, "Yeniləmə var" appears at the top left: the dialog lists what changed and "Yenilə" pulls the code and restarts the office by itself (when started with `npm start` or `npm run app`). Your settings, staff, memory and files (`outputs/`, `yaddas/`) are untouched. It only fast-forwards from the remote you cloned from, only from the office computer, and refuses when there are local code changes. By hand: `git pull`, then `npm ci`, then restart. `UPDATE_CHECK=0` disables the automatic check.

**Interviews, resignations, gossip.** Before hiring, the "Müsahibə" button lets you ask a candidate up to 20 questions; once hired they remember it. Staff build up slow-fading fatigue from returned work, colleagues being fired and back-to-back tasks; past a threshold they write a resignation letter that you either accept (they leave and can be rehired later) or decline (they stay and will not write again for 3 days). Some office talks are about an absent third colleague, who never learns of it.

**Images.** In a person's panel, Task → "Şəkil hazırla": a *vector design* (the staff member draws an SVG, the office converts it to PNG; works with any subscription) or a *photo* (the staff member writes the description; the image comes from an OpenAI or Gemini API key if you added one in Settings, otherwise from your ChatGPT subscription through Codex's built-in image tool). Files live in `outputs/sekiller/`; from the gallery you can download them or send them to Drive, into "<Company> ofisi / <Department>".

**Phone control (off by default).** Start with `REMOTE_CONTROL=1 OFFICE_PASSWORD="$(cat ~/.marketinq-ofis-sifre)" npm start` (a separate password, at least 12 characters) and open the tunnel link on your phone. After signing in you can watch the office, chat, give tasks, run campaigns, accept or return results, hire and fire. Settings, subscription install and sign-in, the logo and Drive export stay on the office computer. The session cookie is `HttpOnly` + `SameSite=Strict`, wrong passwords are rate-limited, and cross-site requests are refused. Anyone with the link and password can spend your subscription, so share neither.

## Customize

- `company.md`: your company, audience, tone and channels. The whole team will know it.
- `public/team.js`: `TEAM` (roles, skills, looks), `PERSONAS` (personality), `PIPE` (campaign steps), `WORLD` (company, office, history).
- `public/book.js`: the in-game story chapters.
- Marketing skills installed on your machine (`~/.claude/plugins`, or `SKILLS_DIR`) are added to each role's prompt as working methods.
- Shared folder: tick "Ortaq qovluqdan material götür" on a task and a read-only lookup pulls matching material from your Google Drive and Canva (through the `claude` CLI's claude.ai login) before the agent starts. `DOCS=0` turns it off.

## Limitations

- Design, video and music characters don't produce files; they write briefs, scripts and structures.
- The dashboard displays the latest manually imported KPI report.
- The page doesn't open from `file://`; modules need the server. When the browser tab is hidden the animation pauses and the server keeps working.
- A live campaign makes a model call for each step it runs. The daily limit counts calls started by this server.

## Contributing

New characters, rooms, animations, real data integrations and translations are all welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first. Run `npm test` before you open a PR.

## License

[MIT](LICENSE)

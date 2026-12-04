// Provayderlər: istifadəçinin öz abunəliyi ilə girişli olduğu CLI-lər (Claude Code, ChatGPT üçün Codex CLI, Gemini CLI).
// Server heç bir açar və şifrə saxlamır: giriş hər CLI-nin öz əmri ilə olur (`claude auth login`, `codex login`, `gemini`).
//
// Təhlükəsizlik (istifadəçinin seçimi: Claude-dan başqa provayderlər yalnız mətn rejimində):
//  - Claude: söhbət alətsiz; tapşırıq personajın kompüterində sandbox ilə (pc.mjs), bu modul yalnız mətn çağırışlarını edir.
//  - Codex: read-only sandbox, boş qovluq, istifadəçi konfiqurasiyası, qaydalar və AGENTS.md yüklənmir, sessiya saxlanmır.
//    Codex read-only rejimdə də ev qovluğunu oxuya bilər: model əmr işlətməyə cəhd etsə proses dayandırılır (alət işlətmək olmaz).
//  - Gemini: alətlər, MCP, uzantılar və kontekst faylları söndürülür (bax: geminiArgs).
// Persona: Codex və Gemini öz qaydalarına görə birbaşa soruşulanda özünü insan kimi təqdim etmir. Ona görə onlara oyun dürüst
// şəkildə interaktiv hekayə kimi təqdim olunur (oyunçu personajların uydurma olduğunu bilir) və model personajı səsləndirir.
import { spawn } from './bin.mjs'; // Windows-da .cmd proqramlarını da tapır
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { track, stopProc } from './proc.mjs';

export const PROVIDERS = ['claude', 'codex', 'gemini'];
export const INFO = {
  claude: { label: 'Claude', plan: 'Claude Pro / Max', install: 'npm install -g @anthropic-ai/claude-code', login: 'claude auth login', bin: 'claude' },
  codex: { label: 'ChatGPT', plan: 'ChatGPT Plus / Pro (Codex CLI)', install: 'npm install -g @openai/codex', login: 'codex login', bin: 'codex' },
  gemini: { label: 'Gemini', plan: 'Google hesabı / Google AI Pro (Gemini CLI)', install: 'npm install -g @google/gemini-cli', login: 'gemini', bin: 'gemini' },
};

const CLAUDE_FLAGS = [
  '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
  '--tools', '', '--setting-sources', '', '--strict-mcp-config', '--disable-slash-commands', '--no-session-persistence',
];

export const FICTION = [
  'Bu, interaktiv ofis simulyasiyası oyunudur. Oyunçu şirkətin rəhbəri rolundadır və personajların uydurma olduğunu bilir.',
  'Sən oyunda aşağıdakı personajı səsləndirirsən: personajdan çıxma, oyundan kənar şərh və izah yazma, yalnız personajın sözlərini və ya işinin nəticəsini yaz.',
  'Alət işlətmə, fayl oxuma, əmr işlətmə və internetə baxma: yalnız mətnlə cavab ver.',
].join('\n');
export const framed = (system, prompt) => `${FICTION}\n\n<personaj>\n${String(system).replace(FICTION, '').trim()}\n</personaj>\n\n${prompt}`;

// Xətanın növü: limit dolub (başqa provayderə keç), giriş yoxdur (başqa provayderə keç və statusu yenilə), digər.
export function classify(msg) {
  const s = String(msg || '').toLowerCase();
  if (/max[_ -]budget|budget limit reached/.test(s)) return 'budget';
  if (/exhausted your (daily quota|capacity)|model_capacity_exhausted|rate.?limit|quota|usage limit|limit reached|too many requests|\b429\b|exhausted|resource_exhausted|credit|insufficient|out of (credits|usage)|try again (later|in)/.test(s)) return 'quota';
  if (/not logged in|log ?in|unauthori[sz]ed|\b401\b|\b403\b|auth(entication)? (failed|required|error)|invalid (api )?key|expired token|please run .*login/.test(s)) return 'auth';
  if (/enoent|not found: (claude|codex|gemini)|command not found/.test(s)) return 'missing';
  return 'other';
}

function runLines(cmd, args, { cwd, env, timeoutMs, signal, onEvent }) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    let p;
    try { p = track(spawn(cmd, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] })); } catch (e) { return reject(e); }
    let buf = '', err = '', done = false;
    const finish = fn => { if (done) return; done = true; clearTimeout(timer); signal?.removeEventListener('abort', onAbort); fn(); };
    const timer = setTimeout(() => { stopProc(p); finish(() => reject(new Error('Vaxt bitdi'))); }, timeoutMs);
    const onAbort = () => { stopProc(p); finish(() => reject(Object.assign(new Error('Dayandırıldı'), { name: 'AbortError' }))); };
    signal?.addEventListener('abort', onAbort, { once: true });
    p.stdout.on('data', chunk => {
      buf += chunk; let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        if (!line.trim()) continue;
        let ev; try { ev = JSON.parse(line); } catch { continue; } // JSON olmayan sətir (xəbərdarlıq) atılır
        try { if (onEvent(ev, p) === false) stopProc(p); } catch {}
      }
    });
    p.stderr.on('data', d => { err += d; if (err.length > 20000) err = err.slice(-20000); });
    p.on('error', e => finish(() => reject(e)));
    p.on('close', code => finish(() => resolve({ code, err })));
  });
}

const lastLine = s => String(s || '').trim().split('\n').filter(Boolean).pop() || '';

export function createProviders({ env = () => process.env, workDir, gemini: geminiOpts = {} }) {
  const blank = path.join(workDir, 'bos'); // Codex və Gemini üçün boş iş qovluğu: oxuya biləcəyi fayl yoxdur
  const ready = mkdir(blank, { recursive: true }).catch(() => {});
  const cooldown = new Map(); // provayder → { until, why }
  let cache = null, cacheAt = 0;

  // Bir əmri qısa işlət, çıxışını və kodunu qaytar (versiya və giriş yoxlaması üçün; model çağırılmır).
  const probe = (cmd, args, ms = 15000) => new Promise(resolve => {
    let out = '', p;
    try { p = spawn(cmd, args, { env: env(), cwd: blank, stdio: ['ignore', 'pipe', 'pipe'] }); } catch { return resolve({ code: -1, out: '' }); }
    const t = setTimeout(() => { try { p.kill('SIGKILL'); } catch {} resolve({ code: -2, out }); }, ms);
    p.stdout.on('data', d => (out += d)); p.stderr.on('data', d => (out += d));
    p.on('error', () => { clearTimeout(t); resolve({ code: -1, out }); });
    p.on('close', code => { clearTimeout(t); resolve({ code, out }); });
  });

  const unknownCmd = s => s.code === -2 || (/unknown (command|option|argument)|unrecognized (sub)?command|invalid (sub)?command|usage:/i.test(s.out) && !/not logged in|log ?in required/i.test(s.out));
  async function detectOne(id) {
    await ready;
    const bin = INFO[id].bin;
    const v = await probe(bin, ['--version']);
    if (v.code === -1) return { installed: false, loggedIn: false, version: null, detail: 'quraşdırılmayıb' };
    const version = lastLine(v.out).slice(0, 60) || null;
    if (id === 'claude') {
      const s = await probe(bin, ['auth', 'status'], 30000);
      const loggedIn = s.code === 0 && !/not logged in|"loggedIn"\s*:\s*false/i.test(s.out);
      // Köhnə versiyada "auth status" əmri yoxdur və ya cavab gecikir: girişi yoxlamaq olmur. Demo rejimdə saxlamaq əvəzinə
      // qoşulu sayılır; giriş həqiqətən yoxdursa ilk işdə aydın xəta çıxacaq.
      if (!loggedIn && unknownCmd(s)) return { installed: true, loggedIn: true, unverified: true, version, detail: 'giriş yoxlanmadı, ilk işdə bəlli olacaq' };
      return { installed: true, loggedIn, version, detail: loggedIn ? 'girişli' : 'giriş yoxdur' };
    }
    if (id === 'codex') {
      const s = await probe(bin, ['login', 'status'], 30000);
      const loggedIn = s.code === 0 && /logged in/i.test(s.out) && !/not logged in/i.test(s.out);
      if (!loggedIn && unknownCmd(s)) return { installed: true, loggedIn: true, unverified: true, version, detail: 'giriş yoxlanmadı, ilk işdə bəlli olacaq' };
      return { installed: true, loggedIn, version, detail: loggedIn ? lastLine(s.out).slice(0, 80) : 'giriş yoxdur' };
    }
    // Gemini-nin ayrıca "status" əmri yoxdur: girişi saxlanmış OAuth faylı və ya API açarı mühit dəyişəni göstərir.
    const e = env(), home = e.HOME || '';
    const { existsSync } = await import('node:fs');
    const geminiHome = e.GEMINI_CLI_HOME || home;
    const oauth = existsSync(path.join(geminiHome, '.gemini', 'oauth_creds.json'));
    const key = !!(e.GEMINI_API_KEY || e.GOOGLE_API_KEY || (e.GOOGLE_GENAI_USE_VERTEXAI && e.GOOGLE_CLOUD_PROJECT));
    return { installed: true, loggedIn: oauth || key, version, detail: oauth ? 'Google hesabı ilə girişli' : key ? 'API açarı ilə' : 'giriş yoxdur' };
  }

  const withCooldown = res => {
    for (const id of PROVIDERS) {
      const c = cooldown.get(id);
      res[id].cooldownUntil = c && c.until > Date.now() ? c.until : null;
      res[id].cooldownWhy = res[id].cooldownUntil ? c.why : null;
    }
    return res;
  };
  async function detect(force = false) {
    if (!force && cache && Date.now() - cacheAt < 60000) return withCooldown(cache);
    const res = Object.fromEntries(await Promise.all(PROVIDERS.map(async id => [id, await detectOne(id).catch(e => ({ installed: false, loggedIn: false, detail: e.message }))])));
    cache = res; cacheAt = Date.now();
    return withCooldown(res);
  }

  const available = id => cache?.[id]?.loggedIn && !(cooldown.get(id)?.until > Date.now());
  function markFailure(id, kind, why) {
    if (kind === 'quota') cooldown.set(id, { until: Date.now() + 15 * 60 * 1000, why: 'limit dolub' });
    if (kind === 'auth' || kind === 'missing') { cooldown.set(id, { until: Date.now() + 5 * 60 * 1000, why: 'giriş yoxdur' }); if (cache?.[id]) cache[id].loggedIn = false; }
    if (kind === 'other') cooldown.set(id, { until: Date.now() + 60 * 1000, why: String(why || 'xəta').slice(0, 80) });
  }

  // --- Mətn çağırışı: { text, usd, usage, turns }. usd yalnız Claude-dan gəlir (abunəlikdə qiymət yoxdur).
  async function claudeText({ model, system, prompt, onDelta, timeoutMs, signal, budgetUsd }) {
    let acc = '', final = null;
    const { err } = await runLines('claude', ['-p', prompt, ...CLAUDE_FLAGS, ...(model ? ['--model', model] : []),
      ...(budgetUsd > 0 ? ['--max-budget-usd', String(budgetUsd)] : []), '--system-prompt', system],
      { cwd: blank, env: env(), timeoutMs, signal, onEvent: ev => {
        if (ev.type === 'stream_event' && ev.event?.type === 'content_block_delta' && ev.event.delta?.type === 'text_delta') { acc += ev.event.delta.text; onDelta(acc); }
        else if (ev.type === 'result') final = ev;
      } });
    if (final?.subtype === 'error_max_budget_usd') throw Object.assign(new Error('Claude çağırışının təxmini xərc həddi doldu'), { kind: 'budget', result: final });
    if (final?.is_error) throw Object.assign(new Error(final.result || 'Claude xətası'), { result: final });
    const text = (final?.result || acc).trim();
    if (!text) throw new Error(lastLine(err) || 'Boş cavab');
    return { text, usd: final?.total_cost_usd, usage: final?.usage, turns: final?.num_turns, result: final };
  }

  async function codexText({ model, system, prompt, onDelta, timeoutMs, signal }) {
    let text = '', usage = null, failure = null, usedTool = false;
    const args = ['exec', '--json', '--ephemeral', '--skip-git-repo-check', '--ignore-user-config', '--ignore-rules', '-s', 'read-only', '-C', blank,
      '-c', 'project_doc_max_bytes=0', ...(model ? ['-m', model] : []), framed(system, prompt)];
    const { err, code } = await runLines('codex', args, { cwd: blank, env: env(), timeoutMs, signal, onEvent: ev => {
      const it = ev.item;
      if (ev.type === 'item.completed' && it?.type === 'agent_message' && it.text) { text = it.text; onDelta(text); }
      else if (ev.type === 'item.started' && it && /command|exec|tool|patch|file|web|mcp/i.test(it.type || '')) { usedTool = true; return false; } // alət olmaz: dayandır
      else if (ev.type === 'turn.completed') usage = ev.usage || null;
      else if (ev.type === 'turn.failed' || ev.type === 'error') failure = ev.error?.message || ev.message || JSON.stringify(ev).slice(0, 200);
    } });
    if (usedTool) throw Object.assign(new Error('Model alət işlətməyə çalışdı (mətn rejimində icazə yoxdur)'), { kind: 'other' });
    if (failure) throw new Error(failure);
    if (!text.trim()) throw new Error(lastLine(err) || `Codex boş cavab verdi (kod ${code})`);
    return { text: text.trim(), usd: null, usage: usage && { input_tokens: usage.input_tokens, output_tokens: usage.output_tokens, cache_read_input_tokens: usage.cached_input_tokens }, turns: 1 };
  }

  // Gemini CLI: başsız rejim (-p), stream-json. Sistem mətni GEMINI_SYSTEM_MD faylı ilə verilir və Gemini-nin öz əsas təlimatını
  // tam əvəz edir. Alətlər, MCP, uzantılar, skill-lər, hook-lar, kontekst faylları (GEMINI.md) ayrıca sistem ayarları faylı ilə
  // söndürülür (GEMINI_CLI_SYSTEM_SETTINGS_PATH): istifadəçinin öz ~/.gemini ayarları və OAuth girişi yerində qalır.
  const geminiSettings = path.join(workDir, 'gemini-settings.json');
  const geminiReady = ready.then(() => writeFile(geminiSettings, JSON.stringify(GEMINI_SETTINGS, null, 1))).catch(() => {});
  async function geminiText({ model, system, prompt, onDelta, timeoutMs, signal }) {
    await geminiReady;
    const sysFile = path.join(blank, `.sistem-${process.pid}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}.md`);
    await writeFile(sysFile, `${FICTION}\n\n${String(system).replace(FICTION, '').trim()}`);
    let text = '', usage = null, failure = null;
    try {
      const { err, code } = await runLines('gemini', geminiArgs({ model, prompt }), { cwd: blank, env: geminiEnv(env(), { settings: geminiSettings, systemMd: sysFile }), timeoutMs, signal, onEvent: ev => {
        if (ev.type === 'message' && ev.role === 'assistant' && typeof ev.content === 'string') { text = ev.delta ? text + ev.content : ev.content; onDelta(text); }
        else if (ev.type === 'tool_use') { failure = 'Model alət işlətməyə çalışdı (mətn rejimində icazə yoxdur)'; return false; }
        else if (ev.type === 'result') { usage = ev.stats || null; if (ev.status === 'error') failure = ev.error?.message || 'Gemini xətası'; }
        else if (ev.type === 'error' && ev.severity !== 'warning') failure = ev.message || 'Gemini xətası';
      } });
      if (code === 41) throw Object.assign(new Error(geminiError(err) || 'Gemini-yə giriş yoxdur: terminalda bir dəfə `gemini` işlədib "Sign in with Google" seçin'), { kind: 'auth' });
      if (code === 55) throw Object.assign(new Error('Gemini qovluğa etibar etmir (55)'), { kind: 'other' });
      if (failure || (code && !text)) throw new Error(failure || geminiError(err) || `Gemini xətası (kod ${code})`);
      if (!text.trim()) throw new Error(geminiError(err) || 'Gemini boş cavab verdi');
      return { text: text.trim(), usd: null, usage: usage && { input_tokens: usage.input_tokens ?? usage.input, output_tokens: usage.output_tokens }, turns: 1 };
    } finally { unlink(sysFile).catch(() => {}); }
  }

  const RUN = { claude: claudeText, codex: codexText, gemini: geminiText };
  async function text(id, opts) {
    await ready;
    const o = { onDelta: () => {}, timeoutMs: 5 * 60 * 1000, ...opts };
    try { return await RUN[id](o); }
    catch (e) { if (e.name !== 'AbortError') e.kind ||= e.code === 'ENOENT' ? 'missing' : classify(e.message); throw e; }
  }

  return { detect, available, text, markFailure, cooldown, blank };
}

// Gemini CLI parametrləri (google-gemini/gemini-cli, headless rejim). Yeni versiyada dəyişsə, yalnız bu hissə düzəldilir.
export const GEMINI_SETTINGS = {
  tools: { core: [] },                                     // heç bir daxili alət qeydiyyata alınmır
  admin: { mcp: { enabled: false }, extensions: { enabled: false } },
  mcp: { allowed: [] },
  skills: { enabled: false },
  hooksConfig: { enabled: false },
  experimental: { enableAgents: false, autoMemory: false },
  context: { fileName: '__ofis_kontekst_yoxdur__.md', includeDirectoryTree: false, includeDirectories: [] }, // GEMINI.md yüklənmir
  privacy: { usageStatisticsEnabled: false },
  telemetry: { enabled: false },
  general: { checkpointing: { enabled: false }, enableAutoUpdate: false, enableAutoUpdateNotification: false },
};
export function geminiArgs({ model, prompt }) {
  return ['-p', prompt, '-o', 'stream-json', '--skip-trust', '--approval-mode', 'default', '-e', 'none', '--allowed-mcp-server-names', 'none',
    ...(model ? ['-m', model] : [])];
}
export function geminiEnv(base, { settings, systemMd } = {}) {
  return { ...base, NO_BROWSER: 'true', GEMINI_CLI_TRUST_WORKSPACE: 'true',
    ...(settings ? { GEMINI_CLI_SYSTEM_SETTINGS_PATH: settings } : {}), ...(systemMd ? { GEMINI_SYSTEM_MD: systemMd } : {}) };
}
// Xəta stderr-də JSON kimi gəlir ({"error":{"type","message"}}), bəzən "[ERROR] " önəki ilə.
function geminiError(err) {
  const s = String(err || ''), i = s.indexOf('{');
  if (i >= 0) { try { const j = JSON.parse(s.slice(i, s.lastIndexOf('}') + 1)); return j.error?.message || ''; } catch {} }
  return s.trim().split('\n').filter(Boolean).pop() || '';
}

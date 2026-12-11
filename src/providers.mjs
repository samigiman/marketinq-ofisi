import { spawn } from 'node:child_process';

const ENV_OK = /^(Path|PATHEXT|SystemRoot|SYSTEMROOT|windir|ComSpec|COMSPEC|USERPROFILE|APPDATA|LOCALAPPDATA|ProgramData|ProgramFiles|ProgramFiles\(x86\)|TEMP|TMP|HOMEDRIVE|HOMEPATH|USERNAME|OS|PROCESSOR_ARCHITECTURE|NUMBER_OF_PROCESSORS|PATH|HOME|USER|LOGNAME|SHELL|TMPDIR|TERM|LANG|TZ|COLORTERM|SSL_CERT_FILE|SSL_CERT_DIR|NODE_EXTRA_CA_CERTS|NO_COLOR|__CF_USER_TEXT_ENCODING|LC_[A-Z_]+|XDG_[A-Z_]+|(HTTPS?|NO|ALL)_PROXY|(https?|no|all)_proxy|ANTHROPIC_[A-Z_]+|CLAUDE_[A-Z_]+)$/;

/**
 * Masaüstü tətbiqin içindən işə salınanda miras qalan dəyişənlər girişi pozur — təmizləyirik.
 * Yalnız işləməsi üçün lazım olan icazəli mühit dəyişənlərini ötürürük (SOCIAL_PASSWORD, GH_TOKEN, AWS_* və OPENAI_API_KEY gizli qalır).
 * @returns {NodeJS.ProcessEnv}
 */
export function cleanEnv(src = process.env) {
  const env = {};
  for (const [k, v] of Object.entries(src)) {
    if (!ENV_OK.test(k) || v == null) continue;
    if (k === 'CLAUDECODE' || k.startsWith('CLAUDE_CODE_') || k.startsWith('CLAUDE_AGENT_SDK_')) continue;
    env[k] = v;
  }
  if (!env.ANTHROPIC_API_KEY) delete env.ANTHROPIC_BASE_URL;
  return env;
}

export const CLAUDE_FLAGS = [
  '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
  '--tools', '',                 // alət yoxdur: agentlər yalnız mətn yazır, fayl/əmr/internet yoxdur
  '--setting-sources', '',       // istifadəçi hook və plugin-ləri yüklənmir
  '--strict-mcp-config',         // MCP serverləri yüklənmir
  '--disable-slash-commands',
  '--no-session-persistence',
];

// 'main': ofisin əsas provayderləri (server.mjs-in Claude/Codex/Gemini abunəlikləri, xərc limiti və növbəsi).
const SUPPORTED_PROVIDERS = new Set(['main', 'claude-cli', 'anthropic', 'openai', 'gemini', 'custom', 'mock']);

const MODEL_ALIASES = {
  anthropic: {
    sonnet: 'claude-sonnet-4-20250514',
    haiku: 'claude-haiku-4-5-20251001',
    opus: 'claude-opus-4-20250514',
  },
  openai: {
    sonnet: 'gpt-4o',
    haiku: 'gpt-4o-mini',
    opus: 'gpt-4o',
  },
  gemini: {
    sonnet: 'gemini-2.5-flash',
    haiku: 'gemini-2.5-flash',
    opus: 'gemini-2.5-pro',
  },
};

function resolveModel(provider, model, fallbackModel) {
  const raw = String(model || fallbackModel || 'sonnet').trim();
  if (provider === 'claude-cli' || provider === 'custom') return raw;
  return MODEL_ALIASES[provider]?.[raw] || raw;
}

function parseModelSpec(rawModel, explicitProvider) {
  let targetProvider = explicitProvider ? String(explicitProvider).trim().toLowerCase() : '';
  let targetModel = rawModel == null ? '' : String(rawModel).trim();
  if (targetModel.includes(':')) {
    const colonIdx = targetModel.indexOf(':');
    const prefix = targetModel.slice(0, colonIdx).trim().toLowerCase();
    const rest = targetModel.slice(colonIdx + 1).trim();
    if (SUPPORTED_PROVIDERS.has(prefix)) {
      if (!targetProvider) targetProvider = prefix;
      targetModel = rest;
    }
  }
  return { targetProvider, targetModel };
}

// 1M token üçün təxmini USD qiymətləri
function estimateCostUsd(model, { inputTokens = 0, cacheReadTokens = 0, cacheCreateTokens = 0, outputTokens = 0 }, provider = '') {
  const m = String(model || '').toLowerCase();
  let inRate = 3.0;
  let outRate = 15.0;
  let matched = true;

  if (m.includes('opus')) {
    inRate = 15.0; outRate = 75.0;
  } else if (m.includes('haiku')) {
    inRate = 0.8; outRate = 4.0;
  } else if (m.includes('sonnet')) {
    inRate = 3.0; outRate = 15.0;
  } else if (m.includes('gpt-4o-mini') || m.includes('o4-mini') || m.includes('o3-mini')) {
    inRate = 0.15; outRate = 0.6;
  } else if (m.includes('gpt-4o')) {
    inRate = 2.5; outRate = 10.0;
  } else if (m.includes('o1') || m.includes('o3')) {
    inRate = 10.0; outRate = 40.0;
  } else if (m.includes('gemini') && m.includes('flash')) {
    inRate = 0.15; outRate = 0.6;
  } else if (m.includes('gemini') && m.includes('pro')) {
    inRate = 1.25; outRate = 10.0;
  } else {
    matched = false;
  }

  if (!matched && provider === 'custom') return 0;

  const total =
    (inputTokens * inRate +
      cacheReadTokens * inRate * 0.1 +
      cacheCreateTokens * inRate * 1.25 +
      outputTokens * outRate) / 1_000_000;

  return Math.round(total * 1e6) / 1e6;
}

function defaultMock(prompt) {
  const firstLine = String(prompt || '').split('\n').find(l => l.trim())?.trim().slice(0, 80) || 'tapşırıq';
  return `_Demo rejim — canlı provayder aktiv deyil._\n\n**Sorğu:** ${firstLine}\n\nNövbəti addım: canlı rejimi açmaq üçün seçilmiş provayderin girişini və ya API açarını konfiqurasiya edin.`;
}

function abortableSleep(ms, signal) {
  if (signal?.aborted) return Promise.reject(new Error('Dayandırıldı'));
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('Dayandırıldı'));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function terminateChild(proc, graceMs = 3000) {
  try {
    if (!proc.killed) proc.kill('SIGTERM');
  } catch {}
  const killTimer = setTimeout(() => {
    try { proc.kill('SIGKILL'); } catch {}
  }, graceMs);
  killTimer.unref?.();
  proc.once('close', () => clearTimeout(killTimer));
}

/**
 * Fetch SSE axınını sətir-sətir oxuyub JSON payload-ları callback-ə ötürür.
 * @param {ReadableStream<Uint8Array> | null} body
 * @param {(ev: any) => void} onJson
 */
async function readSse(body, onJson) {
  if (!body) return;
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let idx;
      while ((idx = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, idx).replace(/\r$/, '');
        buf = buf.slice(idx + 1);
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        let parsed;
        try { parsed = JSON.parse(payload); } catch { continue; }
        onJson(parsed);
      }
    }
    buf += decoder.decode();
    const tail = buf.trim();
    if (tail.startsWith('data:')) {
      const payload = tail.slice(5).trim();
      if (payload && payload !== '[DONE]') {
        try { onJson(JSON.parse(payload)); } catch {}
      }
    }
  } finally {
    reader.releaseLock();
  }
}

/**
 * Çox-provayderli AI çağırış mühərriki yaradır (claude-cli, anthropic, openai, gemini, custom, mock).
 * @param {{
 *   provider?: string,
 *   model?: string,
 *   chatModel?: string,
 *   baseUrl?: string,
 *   apiKeys?: { anthropic?: string, openai?: string, gemini?: string, custom?: string },
 *   maxParallel?: number,
 *   forceMock?: boolean,
 *   workDir?: string
 * }} [config]
 */
export function createProviderEngine(config = {}) {
  const maxParallel = Math.max(1, Number(config.maxParallel) || 3);
  // config.main (server.mjs verir): { mode() → 'live'|'mock', detail(), run(opts), gate(meta, fn, signal) }.
  // run: main provayderləri ilə çağırış (main növbə + günlük limit daxilində).
  // gate: başqa provayder (API açarı) ilə çağırışı main növbəsi və günlük limitindən keçirir.
  const main = config.main && typeof config.main === 'object' ? config.main : null;
  const mainLive = () => Boolean(main && typeof main.run === 'function' && main.mode?.() === 'live');

  const runtime = {
    provider: String(config.provider || (main ? 'main' : 'claude-cli')).trim().toLowerCase(),
    model: String(config.model || 'sonnet').trim() || 'sonnet',
    chatModel: String(config.chatModel || 'haiku').trim() || 'haiku',
    baseUrl: String(config.baseUrl || '').trim().replace(/\/+$/, ''),
    apiKeys: {
      anthropic: String(config.apiKeys?.anthropic || '').trim(),
      openai: String(config.apiKeys?.openai || '').trim(),
      gemini: String(config.apiKeys?.gemini || '').trim(),
      custom: String(config.apiKeys?.custom || '').trim(),
    },
    forceMock: Boolean(config.forceMock),
    workDir: config.workDir || process.cwd(),
  };

  const activeProcs = new Set();
  const activeAborts = new Set();

  let state = {
    mode: 'unknown',
    provider: runtime.forceMock ? 'mock' : runtime.provider,
    model: runtime.model,
    chatModel: runtime.chatModel,
    baseUrl: runtime.baseUrl,
    detail: '',
  };

  function resolveApiKey(targetProvider) {
    const runtimeKey = String(runtime.apiKeys?.[targetProvider] || '').trim();
    if (runtimeKey) return runtimeKey;
    if (targetProvider === 'anthropic') return String(process.env.ANTHROPIC_API_KEY || '').trim();
    if (targetProvider === 'openai') return String(process.env.OPENAI_API_KEY || '').trim();
    if (targetProvider === 'gemini') return String(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '').trim();
    if (targetProvider === 'custom') return String(process.env.CUSTOM_API_KEY || '').trim();
    return '';
  }

  function resolveCustomBaseUrl() {
    return String(runtime.baseUrl || process.env.CUSTOM_BASE_URL || '').trim().replace(/\/+$/, '');
  }

  function isProviderConfigured(targetProvider) {
    if (targetProvider === 'anthropic' || targetProvider === 'openai' || targetProvider === 'gemini') {
      return Boolean(resolveApiKey(targetProvider));
    }
    if (targetProvider === 'custom') {
      return Boolean(resolveCustomBaseUrl());
    }
    if (targetProvider === 'claude-cli') {
      return state.provider === 'claude-cli' && state.mode === 'live';
    }
    return false;
  }

  let running = 0;
  const waiting = [];

  function slot(signal) {
    if (signal?.aborted) {
      return Promise.reject(new Error('Dayandırıldı'));
    }
    if (running < maxParallel) {
      running++;
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const entry = {
        aborted: false,
        resolve: () => {
          signal?.removeEventListener('abort', onAbort);
          resolve();
        },
        reject,
      };
      const onAbort = () => {
        if (entry.aborted) return;
        entry.aborted = true;
        const idx = waiting.indexOf(entry);
        if (idx >= 0) waiting.splice(idx, 1);
        reject(new Error('Dayandırıldı'));
      };
      waiting.push(entry);
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }

  function release() {
    while (waiting.length > 0) {
      const next = waiting.shift();
      if (!next.aborted) {
        next.resolve();
        return;
      }
    }
    if (running > 0) running--;
  }

  function killAllActive() {
    for (const ac of activeAborts) {
      try { ac.abort(new Error('Dayandırıldı')); } catch {}
    }
    for (const proc of activeProcs) {
      terminateChild(proc, 1500);
    }
  }

  async function checkStatus() {
    const { provider, model, chatModel, baseUrl, forceMock, workDir } = runtime;

    if (forceMock || provider === 'mock') {
      state = {
        mode: 'mock',
        provider: 'mock',
        model,
        chatModel,
        baseUrl,
        detail: forceMock ? 'MOCK=1 ilə işə salınıb' : 'Demo rejim',
      };
      return state;
    }

    if (provider === 'main') {
      const live = mainLive();
      state = {
        mode: live ? 'live' : 'mock',
        provider: 'main',
        model,
        chatModel,
        baseUrl,
        detail: live
          ? `Ofisin abunəlikləri · ${main.detail?.() || 'main provayderlər'}`
          : 'Ofisin abunəlikləri qoşulmayıb — demo rejim',
      };
      return state;
    }

    if (!SUPPORTED_PROVIDERS.has(provider)) {
      state = {
        mode: 'mock',
        provider,
        model,
        chatModel,
        baseUrl,
        detail: `Naməlum provayder (${provider}) — demo rejim`,
      };
      return state;
    }

    if (provider === 'anthropic') {
      const ok = Boolean(resolveApiKey('anthropic'));
      state = ok
        ? { mode: 'live', provider: 'anthropic', model, chatModel, baseUrl, detail: `Anthropic API · model: ${model}` }
        : { mode: 'mock', provider: 'anthropic', model, chatModel, baseUrl, detail: 'ANTHROPIC_API_KEY tapılmadı — demo rejim' };
      return state;
    }

    if (provider === 'openai') {
      const ok = Boolean(resolveApiKey('openai'));
      state = ok
        ? { mode: 'live', provider: 'openai', model, chatModel, baseUrl, detail: `OpenAI API · model: ${model}` }
        : { mode: 'mock', provider: 'openai', model, chatModel, baseUrl, detail: 'OPENAI_API_KEY tapılmadı — demo rejim' };
      return state;
    }

    if (provider === 'gemini') {
      const ok = Boolean(resolveApiKey('gemini'));
      state = ok
        ? { mode: 'live', provider: 'gemini', model, chatModel, baseUrl, detail: `Gemini API · model: ${model}` }
        : { mode: 'mock', provider: 'gemini', model, chatModel, baseUrl, detail: 'GEMINI_API_KEY tapılmadı — demo rejim' };
      return state;
    }

    if (provider === 'custom') {
      const customBase = resolveCustomBaseUrl();
      state = customBase
        ? { mode: 'live', provider: 'custom', model, chatModel, baseUrl: customBase, detail: `Custom API (${customBase}) · model: ${model}` }
        : { mode: 'mock', provider: 'custom', model, chatModel, baseUrl: '', detail: 'Custom baseUrl təyin edilməyib (məs: http://127.0.0.1:11434/v1) — demo rejim' };
      return state;
    }

    // claude-cli
    return new Promise((resolve) => {
      const p = spawn('claude', ['auth', 'status'], {
        env: cleanEnv(),
        cwd: workDir,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let out = '';
      let settled = false;

      const finish = (nextState) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        state = nextState;
        resolve(state);
      };

      const timer = setTimeout(() => {
        terminateChild(p, 1500);
        finish({
          mode: 'mock',
          provider: 'claude-cli',
          model,
          chatModel,
          baseUrl,
          detail: '`claude auth status` vaxt aşımı — demo rejim',
        });
      }, 5000);

      p.stdout.on('data', d => (out += d));
      p.stderr.on('data', d => (out += d));
      p.on('error', () => {
        finish({
          mode: 'mock',
          provider: 'claude-cli',
          model,
          chatModel,
          baseUrl,
          detail: '`claude` CLI tapılmadı — demo rejim',
        });
      });
      p.on('close', (code) => {
        const loggedIn = code === 0 && !/not logged in|"loggedIn"\s*:\s*false/i.test(out);
        finish(loggedIn
          ? { mode: 'live', provider: 'claude-cli', model, chatModel, baseUrl, detail: `Claude CLI · model: ${model}` }
          : { mode: 'mock', provider: 'claude-cli', model, chatModel, baseUrl, detail: 'Claude CLI-yə giriş yoxdur (`claude auth login`) — demo rejim' });
      });
    });
  }

  async function reconfigure(nextSettings = {}) {
    if (nextSettings && typeof nextSettings === 'object') {
      if (nextSettings.provider !== undefined) {
        const p = String(nextSettings.provider || '').trim().toLowerCase();
        if (p) {
          runtime.provider = p;
          if (p === 'mock') {
            runtime.forceMock = true;
          } else if (nextSettings.forceMock === undefined) {
            runtime.forceMock = false;
          }
        }
      }
      if (nextSettings.forceMock !== undefined) {
        runtime.forceMock = Boolean(nextSettings.forceMock);
      }
      if (nextSettings.model !== undefined) {
        const m = String(nextSettings.model || '').trim();
        if (m) runtime.model = m;
      }
      if (nextSettings.chatModel !== undefined) {
        const cm = String(nextSettings.chatModel || '').trim();
        if (cm) runtime.chatModel = cm;
      }
      if (nextSettings.baseUrl !== undefined) {
        runtime.baseUrl = String(nextSettings.baseUrl ?? '').trim().replace(/\/+$/, '');
      }
      if (nextSettings.apiKeys && typeof nextSettings.apiKeys === 'object') {
        for (const k of ['anthropic', 'openai', 'gemini', 'custom']) {
          if (k in nextSettings.apiKeys) {
            runtime.apiKeys[k] = String(nextSettings.apiKeys[k] ?? '').trim();
          }
        }
      }
    }
    return checkStatus();
  }

  async function runMock({ prompt, onDelta, signal, mockFn }) {
    if (signal?.aborted) throw new Error('Dayandırıldı');
    const full = String(mockFn ? mockFn() : defaultMock(prompt));
    let acc = '';
    for (const chunk of full.split(/(?<=\s)/)) {
      if (signal?.aborted) throw new Error('Dayandırıldı');
      acc += chunk;
      onDelta(acc);
      await abortableSleep(35, signal);
    }
    return {
      text: full,
      usage: { inputTokens: 0, outputTokens: 0, costUsd: 0 },
      model: 'demo',
      provider: 'mock',
    };
  }

  async function runClaudeCli({ model, system, prompt, onDelta, timeoutMs, signal }) {
    const useModel = resolveModel('claude-cli', model, runtime.model);
    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(new Error('Dayandırıldı'));
        return;
      }

      const p = spawn(
        'claude',
        ['-p', ...CLAUDE_FLAGS, '--model', useModel, '--system-prompt', String(system ?? '')],
        { env: cleanEnv(), cwd: runtime.workDir, stdio: ['pipe', 'pipe', 'pipe'] },
      );

      activeProcs.add(p);
      p.stdout.setEncoding('utf8');
      p.stderr.setEncoding('utf8');

      // Child tez bağlanarsa EPIPE xətasını udaraq prosesi sabit saxlayırıq
      p.stdin.on('error', () => {});
      p.stdin.end(String(prompt ?? ''));

      let buf = '';
      let acc = '';
      let final = null;
      let errOut = '';
      let settled = false;

      const cleanup = () => {
        clearTimeout(timer);
        activeProcs.delete(p);
        signal?.removeEventListener('abort', onAbort);
      };

      const fail = (err) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      };

      const succeed = (val) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(val);
      };

      const onAbort = () => {
        terminateChild(p, 3000);
        fail(new Error('Dayandırıldı'));
      };

      const timer = setTimeout(() => {
        terminateChild(p, 3000);
        fail(new Error('Vaxt bitdi'));
      }, timeoutMs);

      signal?.addEventListener('abort', onAbort, { once: true });

      const processLine = (line) => {
        if (!line.trim()) return;
        let ev;
        try { ev = JSON.parse(line); } catch { return; }
        if (ev.type === 'stream_event' && ev.event?.type === 'content_block_delta' && ev.event.delta?.type === 'text_delta') {
          acc += ev.event.delta.text;
          onDelta(acc);
        } else if (ev.type === 'result') {
          final = ev;
        }
      };

      p.stdout.on('data', (chunk) => {
        buf += chunk;
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i);
          buf = buf.slice(i + 1);
          processLine(line);
        }
      });

      p.stderr.on('data', (d) => { errOut += d; });
      p.on('error', (e) => fail(e));
      p.on('close', () => {
        if (settled) return;
        if (buf.trim()) processLine(buf);

        if (final?.is_error) {
          fail(new Error(final.result || 'Claude xətası'));
          return;
        }

        const text = (final?.result || acc).trim();
        if (!text) {
          fail(new Error(errOut.trim().split('\n').pop() || 'Boş cavab'));
          return;
        }

        const u = final?.usage || {};
        const rawInput = Number(u.input_tokens) || 0;
        const cacheRead = Number(u.cache_read_input_tokens) || 0;
        const cacheCreate = Number(u.cache_creation_input_tokens) || 0;
        const outputTokens = Number(u.output_tokens) || 0;
        const inputTokens = rawInput + cacheRead + cacheCreate;
        const costUsd = typeof final?.total_cost_usd === 'number'
          ? final.total_cost_usd
          : estimateCostUsd(useModel, {
              inputTokens: rawInput,
              cacheReadTokens: cacheRead,
              cacheCreateTokens: cacheCreate,
              outputTokens,
            });

        succeed({
          text,
          usage: { inputTokens, outputTokens, costUsd },
          model: useModel,
          provider: 'claude-cli',
        });
      });
    });
  }

  async function runFetchStream({ targetProvider, model, system, prompt, onDelta, timeoutMs, signal }) {
    const useModel = resolveModel(targetProvider, model, runtime.model);
    const timeoutSig = AbortSignal.timeout(timeoutMs);
    const fetchSignal = signal ? AbortSignal.any([signal, timeoutSig]) : timeoutSig;

    let url;
    let headers;
    let body;

    if (targetProvider === 'anthropic') {
      const apiKey = resolveApiKey('anthropic');
      if (!apiKey) throw new Error('ANTHROPIC_API_KEY tapılmadı');
      const base = (process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/+$/, '');
      url = `${base}/v1/messages`;
      headers = {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      };
      body = {
        model: useModel,
        max_tokens: 4096,
        ...(system ? { system: String(system) } : {}),
        messages: [{ role: 'user', content: String(prompt ?? '') }],
        stream: true,
      };
    } else if (targetProvider === 'openai') {
      const apiKey = resolveApiKey('openai');
      if (!apiKey) throw new Error('OPENAI_API_KEY tapılmadı');
      const base = (process.env.OPENAI_BASE_URL || 'https://api.openai.com').replace(/\/+$/, '');
      url = `${base}/v1/chat/completions`;
      headers = {
        authorization: `Bearer ${apiKey}`,
        'content-type': 'application/json',
      };
      body = {
        model: useModel,
        messages: [
          ...(system ? [{ role: 'system', content: String(system) }] : []),
          { role: 'user', content: String(prompt ?? '') },
        ],
        stream: true,
        stream_options: { include_usage: true },
      };
    } else if (targetProvider === 'custom') {
      const apiKey = resolveApiKey('custom');
      const base = resolveCustomBaseUrl() || 'http://127.0.0.1:11434/v1';
      url = base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;
      headers = {
        'content-type': 'application/json',
        ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
      };
      body = {
        model: useModel,
        messages: [
          ...(system ? [{ role: 'system', content: String(system) }] : []),
          { role: 'user', content: String(prompt ?? '') },
        ],
        stream: true,
        stream_options: { include_usage: true },
      };
    } else if (targetProvider === 'gemini') {
      const apiKey = resolveApiKey('gemini');
      if (!apiKey) throw new Error('GEMINI_API_KEY tapılmadı');
      url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(useModel)}:streamGenerateContent?alt=sse`;
      headers = {
        'x-goog-api-key': apiKey,
        'content-type': 'application/json',
      };
      body = {
        ...(system ? { systemInstruction: { parts: [{ text: String(system) }] } } : {}),
        contents: [{ role: 'user', parts: [{ text: String(prompt ?? '') }] }],
      };
    } else {
      throw new Error(`Dəstəklənməyən provayder: ${targetProvider}`);
    }

    let acc = '';
    let inputTokens = 0;
    let cacheReadTokens = 0;
    let cacheCreateTokens = 0;
    let outputTokens = 0;

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: fetchSignal,
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        let msg = `${targetProvider} API xətası (${res.status})`;
        try {
          const parsed = JSON.parse(errText);
          const detail = parsed?.error?.message || parsed?.message;
          if (detail) msg = `${msg}: ${detail}`;
        } catch {
          if (errText.trim()) msg = `${msg}: ${errText.trim().slice(0, 200)}`;
        }
        throw new Error(msg);
      }

      await readSse(res.body, (ev) => {
        if (targetProvider === 'anthropic') {
          if (ev.type === 'error') {
            throw new Error(ev.error?.message || 'Anthropic xətası');
          }
          if (ev.type === 'message_start' && ev.message?.usage) {
            const u = ev.message.usage;
            inputTokens = Number(u.input_tokens) || 0;
            cacheReadTokens = Number(u.cache_read_input_tokens) || 0;
            cacheCreateTokens = Number(u.cache_creation_input_tokens) || 0;
          } else if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta' && typeof ev.delta.text === 'string') {
            acc += ev.delta.text;
            onDelta(acc);
          } else if (ev.type === 'message_delta' && ev.usage) {
            if (ev.usage.output_tokens != null) outputTokens = Number(ev.usage.output_tokens) || 0;
            if (ev.usage.input_tokens != null) inputTokens = Number(ev.usage.input_tokens) || inputTokens;
          }
        } else if (targetProvider === 'openai' || targetProvider === 'custom') {
          if (ev.error) {
            throw new Error(ev.error.message || `${targetProvider === 'custom' ? 'Custom' : 'OpenAI'} xətası`);
          }
          const delta = ev.choices?.[0]?.delta?.content;
          if (typeof delta === 'string' && delta.length > 0) {
            acc += delta;
            onDelta(acc);
          }
          if (ev.usage) {
            inputTokens = Number(ev.usage.prompt_tokens) || 0;
            outputTokens = Number(ev.usage.completion_tokens) || 0;
          }
        } else if (targetProvider === 'gemini') {
          if (ev.error) {
            throw new Error(ev.error.message || 'Gemini xətası');
          }
          const parts = ev.candidates?.[0]?.content?.parts;
          if (Array.isArray(parts)) {
            for (const part of parts) {
              if (typeof part?.text === 'string' && part.text.length > 0) {
                acc += part.text;
                onDelta(acc);
              }
            }
          }
          if (ev.usageMetadata) {
            inputTokens = Number(ev.usageMetadata.promptTokenCount) || 0;
            outputTokens = Number(ev.usageMetadata.candidatesTokenCount) || 0;
          }
        }
      });
    } catch (err) {
      if (signal?.aborted) throw new Error('Dayandırıldı');
      if (timeoutSig.aborted || err?.name === 'TimeoutError') throw new Error('Vaxt bitdi');
      throw err;
    }

    const text = acc.trim();
    if (!text) throw new Error('Boş cavab');

    const totalInput = inputTokens + cacheReadTokens + cacheCreateTokens;
    const costUsd = estimateCostUsd(useModel, {
      inputTokens,
      cacheReadTokens,
      cacheCreateTokens,
      outputTokens,
    }, targetProvider);

    return {
      text,
      usage: { inputTokens: totalInput, outputTokens, costUsd },
      model: useModel,
      provider: targetProvider,
    };
  }

  async function run({ model, providerOverride, system, prompt, onDelta = () => {}, timeoutMs = 300000, signal, mockFn, agentId = null } = {}) {
    if (state.mode === 'unknown' || state.provider === 'main') {
      await checkStatus(); // main rejimi dəyişə bilər (məs. demo → canlı giriş)
    }

    const { targetProvider: parsedProvider, targetModel } = parseModelSpec(model, providerOverride);
    const activeProvider = parsedProvider || state.provider;
    const hasOverride = Boolean(parsedProvider && parsedProvider !== state.provider);
    const canRunLive = !runtime.forceMock
      && SUPPORTED_PROVIDERS.has(activeProvider)
      && activeProvider !== 'mock'
      && (activeProvider === 'main'
        ? mainLive()
        : (hasOverride ? (state.mode === 'live' || isProviderConfigured(activeProvider)) : state.mode === 'live'));

    const internalAc = new AbortController();
    activeAborts.add(internalAc);
    const runSignal = signal ? AbortSignal.any([signal, internalAc.signal]) : internalAc.signal;

    try {
      if (!canRunLive) {
        return await runMock({ prompt, onDelta, signal: runSignal, mockFn });
      }

      if (activeProvider === 'main') {
        return await main.run({ agentId, model: targetModel || runtime.model, system, prompt, onDelta, timeoutMs, signal: runSignal });
      }

      const call = async () => {
        await slot(runSignal);
        try {
          if (activeProvider === 'claude-cli') {
            return await runClaudeCli({ model: targetModel, system, prompt, onDelta, timeoutMs, signal: runSignal });
          }
          return await runFetchStream({
            targetProvider: activeProvider,
            model: targetModel,
            system,
            prompt,
            onDelta,
            timeoutMs,
            signal: runSignal,
          });
        } finally {
          release();
        }
      };
      // Başqa provayder seçilsə də çağırış ofisin günlük limiti və növbəsindən keçir.
      if (typeof main?.gate === 'function') {
        return await main.gate({ agentId, provider: activeProvider, model: targetModel || runtime.model }, call, runSignal);
      }
      return await call();
    } finally {
      activeAborts.delete(internalAc);
    }
  }

  return {
    checkStatus,
    reconfigure,
    getStatus: () => {
      // main rejimi server tərəfdə dəyişə bilər (demo → canlı): hər oxunuşda təzələnir.
      if (runtime.provider === 'main' && !runtime.forceMock) void checkStatus();
      return { ...state };
    },
    run,
    killAllActive,
    activeProcs,
    activeAborts,
  };
}

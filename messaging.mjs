import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { readFile, rename, writeFile } from 'node:fs/promises';

const CHANNELS = ['telegram', 'whatsapp'];
export const WHATSAPP_WEBHOOK_PATH = '/api/messaging/whatsapp/webhook';
const MINUTE = 60_000, DAY = 24 * 60 * MINUTE;
const GRAPH_VERSION = 'v25.0';
const MAX_TEXT = 1200, MAX_JOURNAL = 180, MAX_PENDING = 20;
const PHONE = /^[1-9]\d{6,14}$/;
const BSUID = /^[A-Z]{2}\.[0-9]{4,30}$/;
const idOf = value => typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : typeof value === 'string' ? value : '';
const textOf = value => typeof value === 'string' ? value.replace(/[^\S\n]+/g, ' ').trim().slice(0, MAX_TEXT) : '';
const serviceError = (message, code = 409) => Object.assign(new Error(message), { code });
const empty = () => ({
  telegram: { enabled: false, agentId: '', token: '', ownerId: '', offset: 0 },
  whatsapp: { enabled: false, agentId: '', token: '', ownerNumber: '', ownerUserId: '', phoneNumberId: '', appSecret: '', verifyToken: '', apiVersion: GRAPH_VERSION },
});
const settingsKeys = {
  telegram: ['token', 'ownerId', 'agentId'],
  whatsapp: ['token', 'agentId', 'ownerNumber', 'ownerUserId', 'phoneNumberId', 'appSecret', 'verifyToken', 'apiVersion'],
};
const secureEqual = (a, b) => {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
const isConfigured = (provider, config) => provider === 'telegram' ? Boolean(config.token)
  : Boolean(config.token && config.phoneNumberId && config.appSecret && config.verifyToken);

function cleanField(provider, key, value) {
  if (typeof value !== 'string') throw serviceError('Sahənin dəyəri düzgün deyil.', 400);
  let data = value.trim();
  if (!data) return '';
  if (key === 'ownerNumber') data = data.replace(/^\+/, '').replace(/[ ()-]/g, '');
  const rules = {
    token: provider === 'telegram' ? /^[1-9]\d{4,14}:[A-Za-z0-9_-]{16,96}$/ : /^[A-Za-z0-9._|~-]{8,4096}$/,
    ownerId: /^[1-9]\d{2,19}$/,
    ownerNumber: PHONE,
    ownerUserId: BSUID,
    phoneNumberId: /^[1-9]\d{5,24}$/,
    appSecret: /^[A-Za-z0-9_-]{16,160}$/,
    verifyToken: /^[A-Za-z0-9_.~-]{16,160}$/,
    apiVersion: /^v[2-9]\d\.0$/,
    agentId: /^[\w-]{1,60}$/,
  };
  if (!rules[key].test(data)) throw serviceError(`${key} sahəsinin formatı düzgün deyil.`, 400);
  return data;
}

function providerApi(fetcher) {
  async function call(url, options, timeout = 15_000) {
    const controller = new AbortController(), abort = () => controller.abort();
    options.signal?.addEventListener('abort', abort, { once: true });
    if (options.signal?.aborted) abort();
    const timer = setTimeout(abort, timeout);
    timer.unref?.();
    try {
      const response = await fetcher(url, { ...options, signal: controller.signal, redirect: 'error' });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data || data.ok === false || data.error) {
        const status = response.status;
        const hint = status === 409 ? ' Bot başqa prosesdə və ya webhook rejimində işləyir.' : '';
        throw serviceError(`Mesaj provayderi sorğunu qəbul etmədi (HTTP ${status}).${hint}`, 502);
      }
      return data.result ?? data;
    } catch (error) {
      if (error.code === 502) throw error;
      throw serviceError('Mesaj provayderinə qoşulmaq mümkün olmadı.', 502);
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', abort);
    }
  }
  const telegram = (config, method, body, signal, timeout) => call(
    `https://api.telegram.org/bot${config.token}/${method}`,
    { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' }, signal }, timeout,
  );
  const whatsapp = (config, suffix = '', body) => call(
    `https://graph.facebook.com/${config.apiVersion}/${config.phoneNumberId}${suffix}`,
    { method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined,
      headers: { authorization: `Bearer ${config.token}`, 'content-type': 'application/json' } },
  );
  return {
    check: (provider, config) => provider === 'telegram'
      ? telegram(config, 'getMe', {}) : whatsapp(config, '?fields=id,display_phone_number,verified_name'),
    updates: (config, signal) => telegram(config, 'getUpdates', {
      offset: config.offset, timeout: 20, limit: 20, allowed_updates: ['message'],
    }, signal, 25_000),
    send(provider, config, text) {
      if (provider === 'telegram') return telegram(config, 'sendMessage', {
        chat_id: config.ownerId, text, link_preview_options: { is_disabled: true },
      });
      const owner = config.ownerUserId ? { recipient: config.ownerUserId } : { to: config.ownerNumber };
      return whatsapp(config, '/messages', { messaging_product: 'whatsapp', recipient_type: 'individual', ...owner,
        type: 'text', text: { preview_url: false, body: text } });
    },
  };
}

export function createMessaging({ file, mode, agents, reply, fetcher = globalThis.fetch, now = Date.now } = {}) {
  const api = providerApi(fetcher);
  let data = { config: empty(), journal: [] }, changes = Promise.resolve();
  let running = false, draining = null, polling = null, pollTimer = null;
  const pairing = { telegram: null, whatsapp: null };
  const health = { telegram: {}, whatsapp: {} };
  const known = provider => {
    if (!CHANNELS.includes(provider)) throw serviceError('Mesaj kanalı tanınmadı.', 400);
    return data.config[provider];
  };
  const live = () => mode() === 'live';
  const available = id => agents().find(agent => agent.id === id);
  const redact = text => {
    const secrets = Object.values(data.config).flatMap(config => [config.token, config.appSecret, config.verifyToken]).filter(Boolean);
    return secrets.reduce((value, secret) => value.replaceAll(secret, '•••'), text);
  };
  const windowOpen = cfg => Boolean(cfg.lastInboundAt && now() - cfg.lastInboundAt < DAY);
  const ready = (provider, config) => config.enabled && isConfigured(provider, config)
    && Boolean(provider === 'telegram' ? config.ownerId : config.ownerUserId || config.ownerNumber);
  const agentFor = (config, id) => {
    const agent = id || config.agentId ? available(id || config.agentId) : agents()[0];
    if (!agent) throw serviceError('Bu kanal üçün ofisdə işləyən agent seçin.');
    return agent;
  };
  function persist(edit) {
    const job = changes.then(async () => {
      const next = structuredClone(data);
      const value = edit(next);
      if (value === false) return false;
      await writeFile(`${file}.tmp`, JSON.stringify(next) + '\n', { mode: 0o600 });
      await rename(`${file}.tmp`, file);
      data = next;
      return value;
    });
    changes = job.catch(() => {});
    return job;
  }

  async function init() {
    let saved;
    try { saved = JSON.parse(await readFile(file, 'utf8')); }
    catch (error) {
      if (error.code !== 'ENOENT') for (const channel of CHANNELS) health[channel].error = 'Yerli kanal ayarları oxunmadı.';
      return;
    }
    for (const provider of CHANNELS) {
      const cfg = saved?.config?.[provider];
      if (!cfg || typeof cfg !== 'object') continue;
      try {
        const fields = Object.fromEntries(settingsKeys[provider].filter(key => Object.hasOwn(cfg, key))
          .map(key => [key, cleanField(provider, key, cfg[key])]));
        const dates = Object.fromEntries(['offset', 'lastInboundAt', 'lastOutboundAt', 'webhookVerifiedAt']
          .filter(key => Number.isSafeInteger(cfg[key]) && cfg[key] >= 0).map(key => [key, cfg[key]]));
        Object.assign(data.config[provider], fields, dates, { enabled: cfg.enabled === true });
        if (!data.config[provider].apiVersion && provider === 'whatsapp') data.config[provider].apiVersion = GRAPH_VERSION;
      } catch { health[provider].error = 'Yerli kanal ayarları düzgün deyil.'; }
    }
    data.journal = (Array.isArray(saved?.journal) ? saved.journal : []).filter(row => CHANNELS.includes(row?.provider)).slice(-MAX_JOURNAL);
    if (data.journal.some(row => row.status === 'working' || row.status === 'sending')) {
      await persist(next => {
        for (const row of next.journal) if (row.status === 'working' || row.status === 'sending') row.status = 'interrupted';
      });
    }
  }

  function view() {
    const common = provider => {
      const cfg = data.config[provider], status = health[provider];
      const last = data.journal.findLast(row => row.provider === provider);
      return { enabled: !!cfg.enabled, configured: isConfigured(provider, cfg),
        connected: live() && ready(provider, cfg) && Boolean(status.checkedAt || cfg.lastInboundAt || cfg.webhookVerifiedAt),
        lastDelivery: last ? { id: last.id, status: last.status, at: last.at } : null,
        pairCode: pairing[provider]?.expiresAt > now() ? pairing[provider].code : null,
        pairExpiresAt: pairing[provider]?.expiresAt > now() ? pairing[provider].expiresAt : null,
        agentId: cfg.agentId, lastInboundAt: cfg.lastInboundAt || null, lastOutboundAt: cfg.lastOutboundAt || null,
        error: status.error || '', checkedAt: status.checkedAt || null, displayName: status.displayName || '' };
    };
    return { mode: mode(), agents: agents().map(({ id, name, role }) => ({ id, name, role })), channels: {
      telegram: { ...common('telegram'), ownerId: data.config.telegram.ownerId },
      whatsapp: { ...common('whatsapp'), ownerNumber: data.config.whatsapp.ownerNumber, ownerUserId: data.config.whatsapp.ownerUserId,
        phoneNumberId: data.config.whatsapp.phoneNumberId,
        apiVersion: data.config.whatsapp.apiVersion, webhookPath: WHATSAPP_WEBHOOK_PATH,
        webhookVerifiedAt: data.config.whatsapp.webhookVerifiedAt || null, windowOpen: windowOpen(data.config.whatsapp) },
    } };
  }

  async function configure(input) {
    const provider = input?.provider;
    const before = known(provider);
    if (Object.hasOwn(input, 'enabled') && typeof input.enabled !== 'boolean') throw serviceError('Kanalın statusu düzgün deyil.', 400);
    const fields = {};
    for (const key of settingsKeys[provider]) {
      if (!Object.hasOwn(input, key)) continue;
      const value = cleanField(provider, key, input[key]);
      if (['token', 'appSecret', 'verifyToken'].includes(key) && !value) continue;
      if (key === 'agentId' && value && !available(value)) throw serviceError('Bu agent ofisdə işləmir.', 400);
      fields[key] = key === 'apiVersion' && !value ? GRAPH_VERSION : value;
    }
    const senderChanged = Object.entries(fields).some(([key, value]) => key !== 'agentId' && value !== before[key]);
    await persist(next => {
      const config = next.config[provider];
      if (provider === 'whatsapp' && Object.hasOwn(fields, 'ownerNumber') && fields.ownerNumber !== config.ownerNumber
          && !Object.hasOwn(fields, 'ownerUserId')) config.ownerUserId = '';
      Object.assign(config, fields);
      if (Object.hasOwn(input, 'enabled')) config.enabled = input.enabled;
      if (!senderChanged) return;
      delete config.lastInboundAt;
      delete config.lastOutboundAt;
      delete config.webhookVerifiedAt;
      if (provider === 'telegram' && fields.token && fields.token !== before.token) config.offset = 0;
      next.journal = next.journal.filter(row => row.provider !== provider);
    });
    if (input.enabled === false) pairing[provider] = null;
    if (senderChanged) {
      health[provider] = {};
      pairing[provider] = null;
      if (provider === 'telegram') polling?.abort();
    }
    if (provider === 'telegram') resumePoll();
    return view();
  }

  async function check(provider) {
    const cfg = known(provider);
    if (!live()) throw serviceError('Canlı mesaj kanalı demo rejimində şəbəkəyə çıxmır.');
    if (!isConfigured(provider, cfg)) throw serviceError('Əvvəl kanalın ayarlarını doldurun.');
    try {
      const result = await api.check(provider, cfg);
      if (!targetUnchanged(provider, cfg)) throw serviceError('Kanal ayarları dəyişib. Yenidən yoxlayın.');
      if (provider === 'telegram' ? !result.username || !result.is_bot : idOf(result.id) !== cfg.phoneNumberId) {
        throw serviceError('Provayder kanal məlumatlarını təsdiqləmədi.', 502);
      }
      health[provider] = { checkedAt: now(), displayName: provider === 'telegram' ? result.username : result.verified_name || '', error: '' };
      return view();
    } catch (error) {
      health[provider] = { error: error.message };
      throw error;
    }
  }

  function pair(provider) {
    const cfg = known(provider);
    if (!live() || !cfg.enabled || !isConfigured(provider, cfg)) throw serviceError('Canlı mesaj kanalını qoşub aktiv edin.');
    pairing[provider] = { code: randomBytes(9).toString('base64url'), expiresAt: now() + 10 * MINUTE };
    if (provider === 'telegram') resumePoll();
    return view();
  }

  function targetUnchanged(provider, config) {
    const latest = data.config[provider];
    return settingsKeys[provider].filter(key => key !== 'agentId').every(key => latest[key] === config[key]);
  }

  async function enqueue(provider, ref, text, agentId, source = 'inbound', expected = data.config[provider], messageAt = now()) {
    const acceptedAt = now();
    return persist(next => {
      const config = next.config[provider];
      if (!running || !live() || !ready(provider, config) || !targetUnchanged(provider, expected)) return false;
      if (next.journal.some(row => row.provider === provider && row.ref === ref)) return false;
      const recent = next.journal.filter(row => row.provider === provider && row.at > acceptedAt - MINUTE);
      if (recent.length >= 8 || next.journal.filter(row => row.status === 'queued').length >= MAX_PENDING) return false;
      if (source !== 'requested') config.lastInboundAt = Math.max(config.lastInboundAt || 0, Math.min(messageAt, acceptedAt));
      const row = { id: randomUUID(), provider, ref, agentId, text: redact(text), source, at: acceptedAt, status: 'queued' };
      next.journal.push(row);
      next.journal = next.journal.slice(-MAX_JOURNAL);
      return row;
    });
  }

  function setStatus(id, fields) {
    return persist(next => {
      const row = next.journal.find(item => item.id === id);
      if (!row) return false;
      Object.assign(row, fields);
      if (fields.status === 'done') next.config[row.provider].lastOutboundAt = now();
      return true;
    });
  }

  async function deliver(row) {
    const { provider, id } = row, cfg = data.config[provider];
    if (!live() || !ready(provider, cfg) || (provider === 'whatsapp' && !windowOpen(cfg))) {
      await setStatus(id, { status: 'closed' });
      return;
    }
    if (!await setStatus(id, { status: 'working' })) return;
    try {
      const agent = agentFor(cfg, row.agentId);
      const history = data.journal.filter(item => item.provider === provider && item.status === 'done' && item.agentId === agent.id && item.source === 'inbound')
        .slice(-5).flatMap(item => [{ role: 'me', text: item.text }, { role: 'agent', text: item.response }]);
      const answer = row.source === 'command' ? row.text : textOf(await reply({ provider, agent, text: row.text, source: row.source, history }));
      if (!answer) throw serviceError('Agent boş cavab qaytardı.');
      if (!running || !live() || !targetUnchanged(provider, cfg) || !data.config[provider].enabled || !available(agent.id)
        || (provider === 'whatsapp' && !windowOpen(data.config[provider]))) {
        await setStatus(id, { status: 'closed' });
        return;
      }
      const safeAnswer = redact(answer);
      if (!await setStatus(id, { status: 'sending' })) return;
      const outcome = await api.send(provider, cfg, `${agent.name}: ${safeAnswer}`);
      const receipt = provider === 'telegram' ? outcome.message_id : outcome.messages?.[0]?.id;
      if (!receipt) throw serviceError('Mesaj provayderi göndərişi təsdiqləmədi.', 502);
      await setStatus(id, { status: 'done', response: safeAnswer });
      health[provider].error = '';
    } catch (error) {
      await setStatus(id, { status: 'failed' });
      health[provider].error = Number.isInteger(error.code) ? error.message : 'Agentin mesajını hazırlamaq mümkün olmadı.';
    }
  }

  function drain() {
    if (!running || !live() || draining) return;
    draining = (async () => {
      let next;
      while (running && live() && (next = data.journal.find(row => row.status === 'queued'))) await deliver(next);
    })().catch(() => {}).finally(() => {
      draining = null;
    });
  }

  function pickCommand(text) {
    return text.match(/^\/agent(?:@\w+)?\s+([\w-]{1,60})(?:\s+([\s\S]+))?$/i);
  }

  async function accept(provider, ref, text, expected, at) {
    if (!text) return false;
    const config = data.config[provider], command = pickCommand(text);
    if (!agents().length) return false;
    if (/^\/agents(?:@\w+)?$/i.test(text) || (command && !available(command[1]))) {
      const options = agents().map(({ id, name }) => `${id} · ${name}`).join('\n');
      return enqueue(provider, ref, 'Agent seçmək üçün /agent ID yazın.\n' + options, config.agentId, 'command', expected, at);
    }
    if (command) {
      const member = available(command[1]);
      await persist(next => {
        if (!targetUnchanged(provider, expected) || !next.config[provider].enabled) return false;
        next.config[provider].agentId = member.id;
      });
      if (!command[2]) return enqueue(provider, ref, `Bu söhbətdə artıq mənimlə danışırsınız.`, member.id, 'command', expected, at);
      return enqueue(provider, ref, textOf(command[2]), member.id, 'inbound', expected, at);
    }
    return enqueue(provider, ref, text, config.agentId, 'inbound', expected, at);
  }

  const codeIn = text => text.match(/^\/pair(?:@\w+)?\s+([A-Za-z0-9_-]+)$/)?.[1];

  async function claim(provider, code, identity, expected, ref, at) {
    const current = pairing[provider];
    if (!current || current.expiresAt <= now() || !secureEqual(code, current.code)) return false;
    const accepted = await persist(next => {
      const config = next.config[provider];
      if (!targetUnchanged(provider, expected) || !config.enabled || pairing[provider] !== current) return false;
      if (next.journal.some(row => row.provider === provider && row.ref === ref)) return false;
      if (Object.entries(identity).some(([key, val]) => config[key] !== val)) {
        next.journal = next.journal.filter(row => row.provider !== provider);
        config.lastOutboundAt = null;
      }
      Object.assign(config, identity);
      return true;
    });
    if (!accepted) return false;
    if (pairing[provider] === current) pairing[provider] = null;
    const config = data.config[provider];
    await enqueue(provider, ref, 'Şəxsi söhbət qoşuldu. /agents yazaraq işçilərə baxa bilərsiniz.', config.agentId, 'command', config, at);
    return true;
  }

  async function telegramUpdate(update, expected) {
    const id = update?.update_id;
    if (!Number.isSafeInteger(id) || id < 0 || !targetUnchanged('telegram', expected)) return;
    const message = update.message, from = idOf(message?.from?.id), to = idOf(message?.chat?.id);
    const text = textOf(message?.text), code = codeIn(text);
    if (from && from === to && message.chat.type === 'private' && !message.from.is_bot) {
      const at = Number(message.date) * 1000;
      if (Number.isFinite(at) && at >= now() - DAY && at < now() + MINUTE) {
        if (code && await claim('telegram', code, { ownerId: from }, expected, String(id), at)) {
          expected = data.config.telegram;
        } else if (!code && from === expected.ownerId && !/^\/start(?:\s|$)/.test(text)) {
          await accept('telegram', String(id), text, expected, at);
        }
      }
    }
    await persist(next => {
      if (!targetUnchanged('telegram', expected)) return false;
      next.config.telegram.offset = Math.max(next.config.telegram.offset, id + 1);
    });
  }

  function resumePoll(delay = 0) {
    clearTimeout(pollTimer);
    pollTimer = null;
    if (!running) return;
    const config = data.config.telegram;
    if (!live() || !config.enabled || !isConfigured('telegram', config) || (!config.ownerId && !(pairing.telegram?.expiresAt > now()))) {
      polling?.abort();
      return;
    }
    if (polling) return;
    pollTimer = setTimeout(poll, delay);
    pollTimer.unref?.();
  }

  async function poll() {
    pollTimer = null;
    if (!running) return;
    const config = data.config.telegram;
    if (!live() || !config.enabled || !isConfigured('telegram', config) || (!config.ownerId && !(pairing.telegram?.expiresAt > now()))) return;
    const controller = new AbortController();
    polling = controller;
    let delay = 350;
    try {
      const updates = await api.updates(config, controller.signal);
      if (!running || !data.config.telegram.enabled || !targetUnchanged('telegram', config)) return;
      health.telegram.checkedAt = now();
      health.telegram.error = '';
      for (const update of Array.isArray(updates) ? updates : []) {
        if (!running || !data.config.telegram.enabled || config.token !== data.config.telegram.token) break;
        await telegramUpdate(update, data.config.telegram);
      }
      drain();
    } catch (error) {
      if (!controller.signal.aborted) health.telegram.error = error.code === 502 ? error.message : 'Telegram mesajı yadda saxlanmadı.';
      delay = 5000;
    } finally {
      if (polling === controller) polling = null;
      resumePoll(delay);
    }
  }

  async function webhookVerify(params) {
    const cfg = data.config.whatsapp;
    if (!running || !live() || !cfg.enabled || !isConfigured('whatsapp', cfg)) throw serviceError('Webhook aktiv deyil.', 404);
    const challenge = params.get('hub.challenge');
    if (params.get('hub.mode') !== 'subscribe' || !secureEqual(params.get('hub.verify_token'), cfg.verifyToken)
        || !/^[A-Za-z0-9_.~-]{1,120}$/.test(challenge || '')) throw serviceError('Webhook təsdiqlənmədi.', 403);
    await persist(next => {
      if (!targetUnchanged('whatsapp', cfg) || !next.config.whatsapp.enabled) throw serviceError('Webhook aktiv deyil.', 404);
      next.config.whatsapp.webhookVerifiedAt = now();
    });
    return challenge;
  }

  async function webhookEvent(signature, raw) {
    const cfg = data.config.whatsapp;
    if (!running || !live() || !cfg.enabled || !isConfigured('whatsapp', cfg)) throw serviceError('Webhook aktiv deyil.', 404);
    const expected = 'sha256=' + createHmac('sha256', cfg.appSecret).update(raw).digest('hex');
    if (!secureEqual(signature, expected)) throw serviceError('Webhook imzası doğrulanmadı.', 403);
    let event;
    try { event = JSON.parse(raw.toString('utf8')); }
    catch { throw serviceError('Webhook məlumatı oxunmadı.', 400); }
    if (event?.object !== 'whatsapp_business_account' || !Array.isArray(event.entry)) return;
    for (const entry of event.entry) {
      const changes = Array.isArray(entry?.changes) ? entry.changes : [];
      for (const change of changes) {
        const value = change?.value;
        if (change?.field !== 'messages' || idOf(value?.metadata?.phone_number_id) !== cfg.phoneNumberId || !Array.isArray(value.messages)) continue;
        for (const message of value.messages) {
          if (message?.type !== 'text' || typeof message.id !== 'string' || !/^wamid\.[\w+=/-]{1,350}$/.test(message.id)) continue;
          const at = Number(message.timestamp) * 1000;
          if (!Number.isFinite(at) || at < now() - DAY || at > now() + MINUTE) continue;
          const ownerNumber = PHONE.test(idOf(message.from)) ? idOf(message.from) : '';
          const ownerUserId = BSUID.test(idOf(message.from_user_id)) ? idOf(message.from_user_id) : '';
          if (!ownerNumber && !ownerUserId) continue;
          const text = textOf(message.text?.body), code = codeIn(text);
          const current = data.config.whatsapp;
          if (current.appSecret !== cfg.appSecret || !current.enabled || current.phoneNumberId !== cfg.phoneNumberId) continue;
          if (code) {
            await claim('whatsapp', code, { ownerNumber, ownerUserId }, current, message.id, at);
            continue;
          }
          const isOwner = current.ownerUserId && ownerUserId ? current.ownerUserId === ownerUserId
            : Boolean(current.ownerNumber && current.ownerNumber === ownerNumber);
          if (isOwner) await accept('whatsapp', message.id, text, current, at);
        }
      }
    }
    drain();
  }

  async function send(input) {
    const provider = input?.provider, cfg = known(provider), text = textOf(input?.text);
    if (!text) throw serviceError('Agent üçün mesaj yazın.', 400);
    if (!live() || !ready(provider, cfg)) throw serviceError('Canlı və qoşulmuş mesaj kanalı lazımdır.');
    if (provider === 'telegram' && !cfg.lastInboundAt) throw serviceError('Əvvəl Telegram botuna şəxsi söhbətdən mesaj yazın.');
    if (provider === 'whatsapp' && !windowOpen(cfg)) throw serviceError('Əvvəl WhatsApp-dan ofis nömrəsinə bir mesaj yazın. Cavab pəncərəsi 24 saat açıqdır.');
    const agent = agentFor(cfg, input?.agentId);
    const queued = await enqueue(provider, randomUUID(), text, agent.id, 'requested', cfg);
    if (!queued) throw serviceError('Bir qədər gözləyib yenidən cəhd edin.', 429);
    drain();
    return { ...view(), queued: queued.id };
  }

  let tick;
  function start() {
    if (running) return;
    running = true;
    tick = setInterval(() => { if (!polling && !pollTimer) resumePoll(); drain(); }, 3000);
    tick.unref?.();
    resumePoll();
    drain();
  }
  function stop() {
    running = false;
    clearInterval(tick);
    clearTimeout(pollTimer);
    polling?.abort();
    return changes;
  }
  return { init, start, stop, view, configure, check, pair, send, webhookVerify, webhookEvent };
}

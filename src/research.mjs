import { mkdir, writeFile } from 'node:fs/promises';
import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import path from 'node:path';

const MAX_FETCH_BYTES = 40 * 1024;
const REQUEST_TIMEOUT_MS = 4000;
const MAX_CUSTOM_URLS = 3;
const MAX_COMPUTER_FILE_BYTES = 100 * 1024;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

const AZ_CHAR_MAP = {
  ə: 'e', Ə: 'e',
  ı: 'i', I: 'i', İ: 'i',
  ö: 'o', Ö: 'o',
  ü: 'u', Ü: 'u',
  ş: 's', Ş: 's',
  ç: 'c', Ç: 'c',
  ğ: 'g', Ğ: 'g',
};

function slug(s) {
  return String(s || '')
    .replace(/[əƏıIİöÖüÜşŞçÇğĞ]/g, ch => AZ_CHAR_MAP[ch] || ch)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'arasdirma';
}

function stamp() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function isPrivateIpv4Parts(a, b, c, d) {
  if ([a, b, c, d].some(n => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15
  if (a >= 224) return true; // 224.0.0.0/4 multicast & 240.0.0.0/4 reserved
  return false;
}

function parseIpv6Groups(rawIp) {
  const ip = String(rawIp || '').trim().replace(/^\[|\]$/g, '').split('%')[0].toLowerCase();
  if (!ip || !ip.includes(':')) return null;

  let normalized = ip;
  if (ip.includes('.')) {
    const lastColon = ip.lastIndexOf(':');
    const ipv4Part = ip.slice(lastColon + 1);
    if (!net.isIPv4(ipv4Part)) return null;
    const octets = ipv4Part.split('.').map(Number);
    const hi = ((octets[0] << 8) | octets[1]).toString(16);
    const lo = ((octets[2] << 8) | octets[3]).toString(16);
    normalized = `${ip.slice(0, lastColon)}:${hi}:${lo}`;
  }

  const dblSplit = normalized.split('::');
  if (dblSplit.length > 2) return null;

  let groups = [];
  if (dblSplit.length === 2) {
    const left = dblSplit[0] ? dblSplit[0].split(':') : [];
    const right = dblSplit[1] ? dblSplit[1].split(':') : [];
    const missing = 8 - (left.length + right.length);
    if (missing < 1) return null;
    groups = [...left, ...Array(missing).fill('0'), ...right];
  } else {
    groups = normalized.split(':');
  }

  if (groups.length !== 8) return null;
  const out = new Uint16Array(8);
  for (let i = 0; i < 8; i++) {
    if (!/^[0-9a-f]{1,4}$/.test(groups[i])) return null;
    out[i] = parseInt(groups[i], 16);
  }
  return out;
}

function isPrivateIpv6(rawIp) {
  const g = parseIpv6Groups(rawIp);
  if (!g) return true;

  const isAllZero = g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0
    && g[4] === 0 && g[5] === 0 && g[6] === 0 && g[7] === 0;
  if (isAllZero) return true; // ::

  const isLoopback = g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0
    && g[4] === 0 && g[5] === 0 && g[6] === 0 && g[7] === 1;
  if (isLoopback) return true; // ::1

  // IPv4-mapped (::ffff:0:0/96) və IPv4-uyğun (::0:0/96)
  const isV4Mapped = g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0
    && g[4] === 0 && (g[5] === 0xffff || g[5] === 0);
  if (isV4Mapped) {
    const a = (g[6] >> 8) & 0xff;
    const b = g[6] & 0xff;
    const c = (g[7] >> 8) & 0xff;
    const d = g[7] & 0xff;
    return isPrivateIpv4Parts(a, b, c, d);
  }

  if ((g[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 (ULA)
  if ((g[0] & 0xffc0) === 0xfe80) return true; // fe80::/10 (Link-local)
  if ((g[0] & 0xffc0) === 0xfec0) return true; // fec0::/10 (Site-local)
  if ((g[0] & 0xff00) === 0xff00) return true; // ff00::/8 (Multicast)

  // NAT64 (64:ff9b::/96), 6to4 (2002::/16), Documentation (2001:db8::/32)
  if (g[0] === 0x0064 && g[1] === 0xff9b && g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0) {
    return true;
  }
  if (g[0] === 0x2002) return true;
  if (g[0] === 0x2001 && g[1] === 0x0db8) return true;

  return false;
}

/**
 * IPv4 və ya IPv6 ünvanının daxili/qeyri-ictimai diapazona düşüb-düşmədiyini yoxlayır.
 * Etibarsız ünvanlar üçün təhlükəsizlik naminə `true` qaytarır.
 * @param {string} ip
 * @returns {boolean}
 */
export function isPrivateIp(ip) {
  if (typeof ip !== 'string') return true;
  const clean = ip.trim().replace(/^\[|\]$/g, '').split('%')[0].toLowerCase();
  if (!clean) return true;

  if (net.isIPv4(clean)) {
    const [a, b, c, d] = clean.split('.').map(Number);
    return isPrivateIpv4Parts(a, b, c, d);
  }

  if (clean.includes(':') || net.isIPv6(clean)) {
    return isPrivateIpv6(clean);
  }

  return true;
}

/**
 * SSRF qoruması: sintaktik olaraq ictimai HTTP/HTTPS URL-lərini yoxlayır.
 * @param {string} rawUrl
 * @returns {boolean}
 */
export function isSafePublicUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return false;

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return false;
  }

  if (parsed.username || parsed.password) {
    return false;
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  if (!host) return false;

  if (
    host === 'localhost'
    || host.endsWith('.localhost')
    || host === 'local'
    || host.endsWith('.local')
    || host.endsWith('.internal')
    || host.endsWith('.localdomain')
  ) {
    return false;
  }

  // Rəqəmsal və ya hex tək-ədədli IPv4 formaları
  if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) {
    return false;
  }

  if (net.isIPv4(host) || host.includes(':') || net.isIPv6(host.split('%')[0])) {
    return !isPrivateIp(host);
  }

  // İctimai domen adında ən azı bir nöqtə olmalıdır
  if (!host.includes('.')) {
    return false;
  }

  return true;
}

/**
 * URL-i DNS səviyyəsində həll edir və bütün qaytarılan IP-lərin ictimai olduğunu təsdiqləyir.
 * @param {string} rawUrl
 * @param {{ lookup?: Function }} [opts]
 */
export async function resolveSafePublicUrl(rawUrl, { lookup = dns.lookup } = {}) {
  if (!isSafePublicUrl(rawUrl)) {
    return { ok: false, reason: 'Etibarsız və ya icazəsiz URL' };
  }

  const parsedUrl = new URL(rawUrl.trim());
  const hostname = parsedUrl.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');

  const literalFamily = net.isIP(hostname);
  if (literalFamily) {
    if (isPrivateIp(hostname)) {
      return { ok: false, reason: 'Daxili və ya qeyri-ictimai IP ünvanı bloklandı' };
    }
    return {
      ok: true,
      url: parsedUrl.toString(),
      hostname,
      address: hostname,
      family: literalFamily,
    };
  }

  let records;
  try {
    records = await lookup(hostname, { all: true, verbatim: true });
  } catch {
    return { ok: false, reason: 'DNS həlli alınmadı' };
  }

  if (!Array.isArray(records) || records.length === 0) {
    return { ok: false, reason: 'DNS ünvanı tapılmadı' };
  }

  for (const entry of records) {
    if (!entry?.address || isPrivateIp(entry.address)) {
      return { ok: false, reason: 'Daxili və ya qeyri-ictimai IP ünvanı bloklandı' };
    }
  }

  const first = records[0];
  const family = first.family || (net.isIPv4(first.address) ? 4 : 6);
  return {
    ok: true,
    url: parsedUrl.toString(),
    hostname,
    address: first.address,
    family,
  };
}

function stripHtmlToText(html) {
  return String(html || '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

async function readLimitedStreamText(body, maxBytes = MAX_FETCH_BYTES) {
  if (!body) return '';
  const reader = body.getReader();
  const chunks = [];
  let received = 0;

  try {
    while (received < maxBytes) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      const remaining = maxBytes - received;
      const slice = value.byteLength > remaining ? value.subarray(0, remaining) : value;
      chunks.push(Buffer.from(slice));
      received += slice.byteLength;
      if (received >= maxBytes) break;
    }
  } finally {
    reader.cancel().catch(() => {});
    reader.releaseLock();
  }

  return Buffer.concat(chunks).toString('utf8');
}

function makeTimeoutSignal(signal, ms = REQUEST_TIMEOUT_MS) {
  const timeoutSig = AbortSignal.timeout(ms);
  return signal ? AbortSignal.any([signal, timeoutSig]) : timeoutSig;
}

function requestWithPinnedIp(resolved, reqSignal, maxBytes) {
  const parsed = new URL(resolved.url);
  const isHttps = parsed.protocol === 'https:';
  const transport = isHttps ? https : http;

  const pinnedLookup = (_hostname, opts, cb) => {
    const callback = typeof opts === 'function' ? opts : cb;
    const wantAll = typeof opts === 'object' && opts !== null && Boolean(opts.all);
    if (wantAll) {
      callback(null, [{ address: resolved.address, family: resolved.family }]);
    } else {
      callback(null, resolved.address, resolved.family);
    }
  };

  return new Promise((resolve) => {
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };

    const reqOpts = {
      protocol: parsed.protocol,
      hostname: parsed.hostname,
      port: parsed.port || (isHttps ? 443 : 80),
      path: `${parsed.pathname}${parsed.search}`,
      method: 'GET',
      lookup: pinnedLookup,
      signal: reqSignal,
      headers: {
        'user-agent': 'MarketinqOfisi-ResearchBot/1.0 (+https://localhost)',
        accept: 'application/json, text/html, text/plain;q=0.9',
      },
      ...(isHttps && !net.isIP(resolved.hostname) ? { servername: resolved.hostname } : {}),
    };

    const req = transport.request(reqOpts, (res) => {
      const status = res.statusCode || 0;
      if (REDIRECT_STATUSES.has(status)) {
        const rawLoc = res.headers?.location;
        const location = Array.isArray(rawLoc) ? rawLoc[0] : rawLoc;
        res.destroy();
        finish({ kind: 'redirect', location: location ? String(location) : null });
        return;
      }

      if (status < 200 || status >= 300) {
        res.destroy();
        finish({ kind: 'error' });
        return;
      }

      const contentType = String(res.headers?.['content-type'] || '').toLowerCase();
      const chunks = [];
      let received = 0;

      res.on('data', (chunk) => {
        if (settled || !chunk || chunk.length === 0) return;
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        const remaining = maxBytes - received;
        if (remaining <= 0) return;
        const slice = buf.length > remaining ? buf.subarray(0, remaining) : buf;
        chunks.push(slice);
        received += slice.length;
        if (received >= maxBytes) {
          res.destroy();
          finish({ kind: 'ok', contentType, rawText: Buffer.concat(chunks).toString('utf8') });
        }
      });

      res.on('end', () => {
        finish({ kind: 'ok', contentType, rawText: Buffer.concat(chunks).toString('utf8') });
      });

      res.on('close', () => {
        finish({ kind: 'ok', contentType, rawText: Buffer.concat(chunks).toString('utf8') });
      });

      res.on('error', () => {
        finish({ kind: 'error' });
      });
    });

    req.on('error', () => {
      finish({ kind: 'error' });
    });

    req.end();
  });
}

/**
 * DNS pinning və manuel yönləndirmə doğrulaması ilə təhlükəsiz ictimai mətn gətirir.
 * @param {string} rawUrl
 * @param {{
 *   signal?: AbortSignal,
 *   timeoutMs?: number,
 *   maxBytes?: number,
 *   maxRedirects?: number,
 *   lookup?: Function,
 *   fetchImpl?: Function | null,
 * }} [opts]
 * @returns {Promise<string | null>}
 */
export async function fetchSafePublicText(
  rawUrl,
  {
    signal,
    timeoutMs = REQUEST_TIMEOUT_MS,
    maxBytes = MAX_FETCH_BYTES,
    maxRedirects = 3,
    lookup = dns.lookup,
    fetchImpl = null,
  } = {},
) {
  let currentUrl = rawUrl;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    if (signal?.aborted) return null;

    const resolved = await resolveSafePublicUrl(currentUrl, { lookup });
    if (!resolved.ok) return null;

    const reqSignal = makeTimeoutSignal(signal, timeoutMs);

    if (typeof fetchImpl === 'function') {
      let res;
      try {
        res = await fetchImpl(resolved.url, {
          method: 'GET',
          redirect: 'manual',
          headers: {
            'user-agent': 'MarketinqOfisi-ResearchBot/1.0 (+https://localhost)',
            accept: 'application/json, text/html, text/plain;q=0.9',
          },
          signal: reqSignal,
        });
      } catch {
        return null;
      }

      if (!res) return null;

      if (REDIRECT_STATUSES.has(res.status)) {
        const location = res.headers?.get?.('location');
        res.body?.cancel?.().catch(() => {});
        if (!location) return null;
        try {
          currentUrl = new URL(location, resolved.url).toString();
        } catch {
          return null;
        }
        continue;
      }

      if (res.status < 200 || res.status >= 300) {
        res.body?.cancel?.().catch(() => {});
        return null;
      }

      const contentType = String(res.headers?.get?.('content-type') || '').toLowerCase();
      let rawText = '';
      if (res.body && typeof res.body.getReader === 'function') {
        rawText = await readLimitedStreamText(res.body, maxBytes);
      } else if (typeof res.arrayBuffer === 'function') {
        const buf = Buffer.from(await res.arrayBuffer());
        rawText = buf.subarray(0, maxBytes).toString('utf8');
      } else if (typeof res.text === 'function') {
        const buf = Buffer.from(await res.text(), 'utf8');
        rawText = buf.subarray(0, maxBytes).toString('utf8');
      }

      return contentType.includes('json') ? rawText.trim() : stripHtmlToText(rawText);
    }

    const outcome = await requestWithPinnedIp(resolved, reqSignal, maxBytes);
    if (outcome.kind === 'redirect') {
      if (!outcome.location) return null;
      try {
        currentUrl = new URL(outcome.location, resolved.url).toString();
      } catch {
        return null;
      }
      continue;
    }

    if (outcome.kind !== 'ok') return null;

    return outcome.contentType.includes('json')
      ? outcome.rawText.trim()
      : stripHtmlToText(outcome.rawText);
  }

  return null;
}

function wikiTitleSlug(topic) {
  return encodeURIComponent(String(topic || '').trim().replace(/\s+/g, '_'));
}

/**
 * İctimai mənbələrdən və daxili bilik bazasından araşdırma toplayan mühərrik yaradır.
 * @param {{
 *   learning?: any,
 *   memory?: any,
 *   providers?: any,
 *   store?: any,
 *   outDir?: string,
 *   emit?: (ev: any) => void,
 *   buildSystemPrompt?: (agent: any, ctx?: any) => Promise<string>,
 *   lookup?: Function,
 *   fetchImpl?: Function | null,
 * }} [deps]
 */
export function createResearchEngine({
  learning,
  memory,
  providers,
  store,
  outDir,
  emit,
  buildSystemPrompt,
  lookup = dns.lookup,
  fetchImpl = null,
} = {}) {
  async function fetchPublicResearch(topic, urls = [], signal = undefined, opts = {}) {
    const cleanTopic = String(topic || '').trim();
    const sources = [];
    const summaryParts = [];

    // 1. Daxili agent kompüteri və ortaq yaddaş axtarışı
    if (opts?.agentId && typeof learning?.searchComputer === 'function') {
      try {
        const compHits = await learning.searchComputer(opts.agentId, cleanTopic, 3);
        if (Array.isArray(compHits) && compHits.length > 0) {
          const lines = compHits.map(h => `- [${h.path}] (${h.score}): ${h.snippet}`);
          sources.push({
            kind: 'computer',
            title: 'Agentin öz kompüteri',
            url: null,
            snippet: compHits.map(h => h.snippet).join(' | ').slice(0, 600),
          });
          summaryParts.push(`Agentin kompüterindən tapılan qeydlər:\n${lines.join('\n')}`);
        }
      } catch {}
    }

    const sharedLoader = typeof memory?.recentShared === 'function'
      ? () => memory.recentShared(5, opts?.workspaceId)
      : (typeof memory?.recent === 'function' ? () => memory.recent('_ofis', 5) : null);

    if (sharedLoader) {
      try {
        const shared = await sharedLoader();
        const sharedTexts = (Array.isArray(shared) ? shared : [])
          .map(s => (s?.text ? (s.agentId ? `[${s.agentId}] ${s.text}` : s.text) : ''))
          .filter(Boolean);
        if (sharedTexts.length > 0) {
          sources.push({
            kind: 'memory',
            title: 'Komandanın ortaq yaddaşı',
            url: null,
            snippet: sharedTexts.join(' · ').slice(0, 600),
          });
          summaryParts.push(`Komandanın ortaq yaddaşı:\n- ${sharedTexts.join('\n- ')}`);
        }
      } catch {}
    }

    // 2. İctimai veb mənbələri (paralel, hər biri max 4000ms, şəbəkə bağlı olsa belə xəta atmır)
    const tasks = [];

    const safeCustomUrls = (Array.isArray(urls) ? urls : [])
      .map(u => String(u || '').trim())
      .filter(u => isSafePublicUrl(u))
      .slice(0, MAX_CUSTOM_URLS);

    for (const targetUrl of safeCustomUrls) {
      tasks.push((async () => {
        const text = await fetchSafePublicText(targetUrl, { signal, lookup, fetchImpl });
        if (!text) return null;
        const snippet = text.slice(0, 1200);
        if (!snippet) return null;
        return {
          kind: 'url',
          title: new URL(targetUrl).hostname,
          url: targetUrl,
          snippet,
        };
      })().catch(() => null));
    }

    if (cleanTopic) {
      // DuckDuckGo Instant Answer JSON API
      const ddgUrl = `https://api.duckduckgo.com/?q=${encodeURIComponent(cleanTopic)}&format=json&no_html=1&skip_disambig=1`;
      tasks.push((async () => {
        const rawText = await fetchSafePublicText(ddgUrl, { signal, lookup, fetchImpl });
        if (!rawText) return null;
        const data = JSON.parse(rawText);
        const parts = [];
        if (data?.AbstractText) parts.push(String(data.AbstractText).trim());
        if (Array.isArray(data?.RelatedTopics)) {
          for (const item of data.RelatedTopics.slice(0, 3)) {
            if (item?.Text) parts.push(String(item.Text).trim());
          }
        }
        const snippet = parts.filter(Boolean).join(' | ').slice(0, 1200);
        if (!snippet) return null;
        return {
          kind: 'duckduckgo',
          title: data?.Heading ? `DuckDuckGo: ${data.Heading}` : `DuckDuckGo: ${cleanTopic}`,
          url: data?.AbstractURL && isSafePublicUrl(data.AbstractURL) ? data.AbstractURL : ddgUrl,
          snippet,
        };
      })().catch(() => null));

      // Wikipedia REST summary (az və en)
      const wikiSlug = wikiTitleSlug(cleanTopic);
      for (const lang of ['az', 'en']) {
        const wikiUrl = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${wikiSlug}`;
        tasks.push((async () => {
          const rawText = await fetchSafePublicText(wikiUrl, { signal, lookup, fetchImpl });
          if (!rawText) return null;
          const data = JSON.parse(rawText);
          const extract = String(data?.extract || '').trim();
          if (!extract) return null;
          const pageUrl = data?.content_urls?.desktop?.page;
          return {
            kind: `wikipedia-${lang}`,
            title: `Wikipedia (${lang.toUpperCase()}): ${data?.title || cleanTopic}`,
            url: pageUrl && isSafePublicUrl(pageUrl) ? pageUrl : wikiUrl,
            snippet: extract.slice(0, 1200),
          };
        })().catch(() => null));
      }
    }

    const settled = await Promise.allSettled(tasks);
    for (const item of settled) {
      if (item.status === 'fulfilled' && item.value) {
        sources.push(item.value);
        const label = item.value.url ? `${item.value.title} (${item.value.url})` : item.value.title;
        summaryParts.push(`Mənbə [${label}]:\n${item.value.snippet}`);
      }
    }

    return {
      sources,
      textSummary: summaryParts.join('\n\n').trim() || 'Əlavə ictimai mənbə tapılmadı; mövzu üzrə analitik biliklərdən istifadə et.',
    };
  }

  async function conductResearch({ agent, topic, urls = [], workspaceId, signal } = {}) {
    if (!agent?.id) throw new Error('Agent məlumatı tələb olunur');
    const cleanTopic = String(topic || '').trim();
    if (!cleanTopic) throw new Error('Araşdırma mövzusu tələb olunur');

    const activeWs = workspaceId || store?.getActiveWorkspace?.()?.id || 'default';

    emit?.({
      type: 'research',
      phase: 'start',
      agentId: agent.id,
      topic: cleanTopic,
    });

    try {
      const [researchData, skillSelection, baseSystem] = await Promise.all([
        fetchPublicResearch(cleanTopic, urls, signal, { agentId: agent.id, workspaceId: activeWs }),
        typeof learning?.selectRelevantSkills === 'function'
          ? learning.selectRelevantSkills(agent.id, cleanTopic, 3).catch(() => ({ skills: [], promptBlock: '' }))
          : Promise.resolve({ skills: [], promptBlock: '' }),
        typeof buildSystemPrompt === 'function'
          ? buildSystemPrompt(agent, { workspaceId: activeWs, topic: cleanTopic, mode: 'research' }).catch(() => '')
          : Promise.resolve(''),
      ]);

      if (signal?.aborted) throw new Error('Dayandırıldı');

      const system = [
        baseSystem,
        skillSelection?.promptBlock || '',
        'Sən bazar və rəqib araşdırması aparırsan. Faktlarla fərziyyələri ayır, mənbələri qeyd et və əməli tövsiyələr ver.',
      ].filter(Boolean).join('\n\n');

      const prompt = [
        `ARAŞDIRMA MÖVZUSU: ${cleanTopic}`,
        '',
        'TOPLANMIŞ İCTİMAİ VƏ DAXİLİ MƏNBƏLƏR:',
        researchData.textSummary,
        '',
        'TƏLƏB:',
        'Yuxarıdakı mənbələri və öz ixtisas biliklərini sintez edərək Azərbaycan dilində strukturlaşdırılmış bazar araşdırması hazırla:',
        '1. Əsas tapıntılar (mənbələrə istinadla)',
        '2. Bazar / auditoriya / rəqib müşahidələri',
        '3. Praktiki marketinq tövsiyələri və test ideyaları',
        '4. Sonda "Növbəti addım:" cümləsi',
      ].join('\n');

      let lastDeltaAt = 0;
      const runRes = await providers.run({
        agentId: agent.id,
        model: undefined,
        system,
        prompt,
        timeoutMs: 90000,
        signal,
        onDelta: (acc) => {
          const now = Date.now();
          if (now - lastDeltaAt < 120) return;
          lastDeltaAt = now;
          const text = typeof acc === 'string' ? acc : String(acc ?? '');
          emit?.({
            type: 'research',
            phase: 'delta',
            agentId: agent.id,
            topic: cleanTopic,
            chars: text.length,
            tail: text.slice(-90),
          });
        },
        mockFn: () => {
          const srcLines = researchData.sources.length
            ? researchData.sources.map(s => `- **${s.title}**${s.url ? ` (${s.url})` : ''}: ${s.snippet.slice(0, 140)}`).join('\n')
            : '- Daxili bazar bilikləri əsasında ilkin qiymətləndirmə';
          return [
            `## Araşdırma: ${cleanTopic}`,
            '',
            '_Demo rejim — AI provayder çağırılmadı._',
            '',
            '### Xülasə',
            `${agent.name} (${agent.role}) olaraq "${cleanTopic}" mövzusunda ilkin bazar və kommunikasiya analizi aparıldı.`,
            '',
            '### Mənbələrdən əsas qeydlər',
            srcLines,
            '',
            '### Marketinq tövsiyələri',
            '- Hədəf auditoriya seqmentlərini mesaj və kanal üzrə test etmək',
            '- İlk 2 həftəlik nəticələri CTR və konversiya üzrə izləmək',
            '',
            'Növbəti addım: bu araşdırmanı kampaniya brifinə və ya A/B test planına əlavə edin.',
          ].join('\n');
        },
      });

      if (signal?.aborted) throw new Error('Dayandırıldı');

      const output = typeof runRes === 'string' ? runRes : String(runRes?.text ?? '').trim();
      const stampVal = stamp();
      const slugVal = slug(cleanTopic);
      const fileName = `${stampVal}_${agent.id}_${slugVal}.md`;
      const relOutFile = path.posix.join('arasdirmalar', fileName);

      const sourcesBlock = researchData.sources.length
        ? researchData.sources.map(s => `- ${s.title}${s.url ? ` — ${s.url}` : ''}`).join('\n')
        : '- İctimai xarici mənbə əlçatan olmadı (yalnız daxili kontekst)';

      const report = [
        `# Araşdırma: ${cleanTopic}`,
        '',
        `- **Hazırlayan:** ${agent.name} (${agent.role})`,
        `- **Tarix:** ${new Date().toISOString()}`,
        `- **İş sahəsi:** ${activeWs}`,
        '',
        '## Mənbələr',
        sourcesBlock,
        '',
        '---',
        '',
        output,
        '',
      ].join('\n');

      if (outDir) {
        const outSubdir = path.join(outDir, 'arasdirmalar');
        await mkdir(outSubdir, { recursive: true });
        await writeFile(path.join(outSubdir, fileName), report, 'utf8');
      }

      let computerFile = null;
      if (typeof learning?.writeComputerFile === 'function') {
        const compRel = `research/${stampVal}_${slugVal}.md`;
        const clippedReport = Buffer.byteLength(report, 'utf8') > MAX_COMPUTER_FILE_BYTES
          ? report.slice(0, 40000)
          : report;
        const compRes = await learning.writeComputerFile(agent.id, compRel, clippedReport);
        computerFile = compRes?.path || compRel;
      }

      if (typeof learning?.trainStep === 'function') {
        await learning.trainStep(agent.id, {
          text: output,
          topic: cleanTopic,
          skillNames: (skillSelection.skills || []).map(s => s.name),
          reward: 1,
          kind: 'research',
        });
      }

      const dashboard = typeof learning?.recordActivity === 'function'
        ? await learning.recordActivity(agent.id, 'research', { topic: cleanTopic })
        : null;

      if (typeof memory?.remember === 'function') {
        const summary = typeof memory.distill === 'function'
          ? memory.distill(output, 'is')
          : output.slice(0, 320);
        await memory.remember(
          agent.id,
          `"${cleanTopic}" mövzusunda araşdırma apardım: ${summary}`,
          'arasdirma',
          { workspaceId: activeWs, shared: true },
        );
      }

      emit?.({
        type: 'research',
        phase: 'done',
        agentId: agent.id,
        topic: cleanTopic,
        file: relOutFile,
        computerFile,
        dashboard,
        output,
      });

      return {
        topic: cleanTopic,
        file: relOutFile,
        computerFile,
        dashboard,
        output,
        sources: researchData.sources,
      };
    } catch (err) {
      const cancelled = Boolean(signal?.aborted || err?.name === 'AbortError' || err?.message === 'Dayandırıldı');
      emit?.({
        type: 'research',
        phase: cancelled ? 'cancelled' : 'error',
        agentId: agent.id,
        topic: cleanTopic,
        error: err?.message || 'Araşdırma xətası',
      });
      throw err;
    }
  }

  return {
    isSafePublicUrl,
    resolveSafePublicUrl,
    fetchSafePublicText,
    fetchPublicResearch,
    conductResearch,
  };
}

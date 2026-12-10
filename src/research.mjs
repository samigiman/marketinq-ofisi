import { mkdir, writeFile } from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';

const MAX_FETCH_BYTES = 40 * 1024;
const REQUEST_TIMEOUT_MS = 4000;
const MAX_CUSTOM_URLS = 3;
const MAX_COMPUTER_FILE_BYTES = 100 * 1024;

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
  if (a >= 224) return true; // Multicast & reserved/broadcast
  return false;
}

function parseIpv6Groups(rawIp) {
  const ip = String(rawIp || '').split('%')[0].toLowerCase();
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

  return false;
}

/**
 * SSRF qoruması: yalnız təhlükəsiz ictimai HTTP/HTTPS URL-lərinə icazə verir.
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

  if (net.isIPv4(host)) {
    const [a, b, c, d] = host.split('.').map(Number);
    return !isPrivateIpv4Parts(a, b, c, d);
  }

  if (host.includes(':') || net.isIPv6(host.split('%')[0])) {
    return !isPrivateIpv6(host);
  }

  // İctimai domen adında ən azı bir nöqtə olmalıdır
  if (!host.includes('.')) {
    return false;
  }

  return true;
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

async function readLimitedText(body, maxBytes = MAX_FETCH_BYTES) {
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

async function safeFetchPublic(rawUrl, signal, maxRedirects = 2) {
  let currentUrl = rawUrl;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    if (!isSafePublicUrl(currentUrl)) return null;
    const reqSignal = makeTimeoutSignal(signal, REQUEST_TIMEOUT_MS);
    const res = await fetch(currentUrl, {
      method: 'GET',
      redirect: 'manual',
      headers: {
        'user-agent': 'MarketinqOfisi-ResearchBot/1.0 (+https://localhost)',
        accept: 'application/json, text/html, text/plain;q=0.9',
      },
      signal: reqSignal,
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      res.body?.cancel().catch(() => {});
      if (!location) return null;
      try {
        currentUrl = new URL(location, currentUrl).toString();
      } catch {
        return null;
      }
      continue;
    }

    if (!res.ok) {
      res.body?.cancel().catch(() => {});
      return null;
    }

    const contentType = String(res.headers.get('content-type') || '').toLowerCase();
    const rawText = await readLimitedText(res.body, MAX_FETCH_BYTES);
    return { url: currentUrl, contentType, rawText };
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
 * }} deps
 */
export function createResearchEngine({
  learning,
  memory,
  providers,
  store,
  outDir,
  emit,
  buildSystemPrompt,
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

    if (typeof memory?.recentShared === 'function') {
      try {
        const shared = await memory.recentShared(5, opts?.workspaceId);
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
        const fetched = await safeFetchPublic(targetUrl, signal);
        if (!fetched) return null;
        const text = fetched.contentType.includes('html')
          ? stripHtmlToText(fetched.rawText)
          : fetched.rawText.replace(/\s+/g, ' ').trim();
        const snippet = text.slice(0, 1200);
        if (!snippet) return null;
        return {
          kind: 'url',
          title: new URL(fetched.url).hostname,
          url: fetched.url,
          snippet,
        };
      })().catch(() => null));
    }

    if (cleanTopic) {
      // DuckDuckGo Instant Answer JSON API
      const ddgUrl = `https://api.duckduckgo.com/?q=${encodeURIComponent(cleanTopic)}&format=json&no_html=1&skip_disambig=1`;
      tasks.push((async () => {
        const fetched = await safeFetchPublic(ddgUrl, signal);
        if (!fetched) return null;
        const data = JSON.parse(fetched.rawText);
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
          const fetched = await safeFetchPublic(wikiUrl, signal);
          if (!fetched) return null;
          const data = JSON.parse(fetched.rawText);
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
    emit?.({ type: 'research', phase: 'start', agentId: agent.id, topic: cleanTopic });

    try {
      if (signal?.aborted) throw new Error('Dayandırıldı');

      const researchData = await fetchPublicResearch(cleanTopic, urls, signal, {
        agentId: agent.id,
        workspaceId: activeWs,
      });

      if (signal?.aborted) throw new Error('Dayandırıldı');

      const skillSelection = typeof learning?.selectRelevantSkills === 'function'
        ? await learning.selectRelevantSkills(agent.id, cleanTopic, 3).catch(() => ({ skills: [], promptBlock: '' }))
        : { skills: [], promptBlock: '' };

      let system = typeof buildSystemPrompt === 'function'
        ? await buildSystemPrompt(agent, { workspaceId: activeWs, topic: cleanTopic, mode: 'research' })
        : `Sən ${agent.name}san (${agent.role}). Azərbaycan dilində peşəkar marketinq araşdırması aparırsan.`;

      if (skillSelection.promptBlock) {
        system = `${system}\n\n${skillSelection.promptBlock}`;
      }

      const prompt = [
        `Mövzu üzrə dərin və praktik marketinq araşdırması hazırla: "${cleanTopic}"`,
        '',
        'Toplanmış mənbələr və kontekst:',
        researchData.textSummary,
        '',
        'Tələblər:',
        '- Cavabı Azərbaycan dilində, aydın Markdown başlıqları ilə yaz (Xülasə, Əsas tapıntılar, Marketinq və kampaniya tövsiyələri, Risklər/boşluqlar, Növbəti addım: ...).',
        '- Yalnız real mənbələrdən və daxili kontekstdən gələn faktlara istinad et; data olmayan yerdə fərziyyə olduğunu açıq qeyd et.',
      ].join('\n');

      let lastDeltaAt = 0;
      const runRes = await providers.run({
        system,
        prompt,
        signal,
        onDelta: (acc) => {
          if (signal?.aborted) return;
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
    fetchPublicResearch,
    conductResearch,
  };
}

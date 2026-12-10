import path from 'node:path';

const LOCAL_HOST_RE = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const ALLOWED_ORIGIN_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

/**
 * HTTP sorğusunun yalnız lokal host və icazəli origin-dən gəldiyini yoxlayır.
 * @param {import('node:http').IncomingMessage | { headers?: Record<string, any>, method?: string }} req
 * @param {number} [port]
 * @returns {{ ok: true } | { ok: false, status: number, error: string }}
 */
export function checkSecurity(req, port) {
  const rawHost = typeof req?.headers?.host === 'string' ? req.headers.host.trim() : '';
  const hostMatch = rawHost ? LOCAL_HOST_RE.exec(rawHost) : null;
  if (!hostMatch) {
    return { ok: false, status: 403, error: 'Yalnız lokal sorğulara icazə verilir' };
  }

  // Port verilibsə, eyni port və ya standart rəqəmsal lokal portlar qəbul edilir
  if (hostMatch[2]) {
    const hostPort = Number(hostMatch[2].slice(1));
    const validStdPort = Number.isInteger(hostPort) && hostPort >= 1 && hostPort <= 65535;
    const matchesPort = typeof port === 'number' && port > 0 && hostPort === port;
    if (!validStdPort && !matchesPort) {
      return { ok: false, status: 403, error: 'Yalnız lokal sorğulara icazə verilir' };
    }
  }

  const method = String(req?.method || 'GET').toUpperCase();
  if (MUTATING_METHODS.has(method)) {
    const fetchSite = String(req?.headers?.['sec-fetch-site'] || '').trim().toLowerCase();
    if (fetchSite === 'cross-site') {
      return { ok: false, status: 403, error: 'Cross-site sorğu bloklandı' };
    }

    const origin = req?.headers?.origin;
    if (origin !== undefined) {
      try {
        const parsed = new URL(String(origin));
        if (parsed.protocol !== 'http:' || !ALLOWED_ORIGIN_HOSTS.has(parsed.hostname.toLowerCase())) {
          return { ok: false, status: 403, error: 'Yanlış Origin başlığı' };
        }
      } catch {
        return { ok: false, status: 403, error: 'Yanlış Origin başlığı' };
      }
    }
  }

  return { ok: true };
}

/**
 * JSON sorğu gövdəsini Content-Type və bayt limiti yoxlaması ilə oxuyur.
 * @param {import('node:http').IncomingMessage} req
 * @param {number} [maxBytes=200000]
 * @returns {Promise<any>}
 */
export async function readJsonBody(req, maxBytes = 200000) {
  const ct = typeof req?.headers?.['content-type'] === 'string'
    ? req.headers['content-type'].trim().toLowerCase()
    : '';

  const isJsonCt = ct === 'application/json' || ct.startsWith('application/json;') || ct.startsWith('application/json ');
  if (!isJsonCt) {
    throw httpError(415, 'Content-Type application/json olmalıdır');
  }

  const contentLengthHeader = req?.headers?.['content-length'];
  if (contentLengthHeader !== undefined) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw httpError(413, 'Çox böyük sorğu');
    }
  }

  const chunks = [];
  let totalBytes = 0;

  await new Promise((resolve, reject) => {
    let settled = false;
    const finish = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (err) reject(err);
      else resolve();
    };

    const onData = (chunk) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes > maxBytes) {
        if (typeof req.destroy === 'function') {
          try { req.destroy(); } catch {}
        }
        finish(httpError(413, 'Çox böyük sorğu'));
        return;
      }
      chunks.push(buf);
    };

    const onEnd = () => finish();
    const onError = (err) => finish(err);
    const onAborted = () => finish(httpError(400, 'Sorğu yarımçıq kəsildi'));

    const cleanup = () => {
      req.off?.('data', onData);
      req.off?.('end', onEnd);
      req.off?.('error', onError);
      req.off?.('aborted', onAborted);
      // Node <18 və ya minimal EventEmitter uyğunluğu üçün removeListener dəstəyi
      if (!req.off && typeof req.removeListener === 'function') {
        req.removeListener('data', onData);
        req.removeListener('end', onEnd);
        req.removeListener('error', onError);
        req.removeListener('aborted', onAborted);
      }
    };

    req.on('data', onData);
    req.on('end', onEnd);
    req.on('error', onError);
    req.on('aborted', onAborted);
  });

  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) return {};

  try {
    return JSON.parse(text);
  } catch {
    throw httpError(400, 'Yanlış JSON formatı');
  }
}

/**
 * URL yolunu təhlükəsiz şəkildə dekod edir; səhv kodlamada 400 xətası atır.
 * @param {string} pathname
 * @returns {string}
 */
export function safeDecodePathname(pathname) {
  try {
    return decodeURIComponent(String(pathname ?? ''));
  } catch {
    throw httpError(400, 'Yanlış URL yolu');
  }
}

/**
 * Nisbi yolu baseDir daxilində təhlükəsiz həll edir (traversal və null-byte qoruması).
 * @param {string} baseDir
 * @param {string} relPath
 * @param {string[] | null} [exts=null]
 * @returns {string | null}
 */
export function resolveSafe(baseDir, relPath, exts = null) {
  if (typeof baseDir !== 'string' || typeof relPath !== 'string') return null;
  if (!relPath || relPath.includes('\0') || path.isAbsolute(relPath)) return null;

  const base = path.resolve(baseDir);
  const resolved = path.resolve(base, relPath);
  const prefix = base.endsWith(path.sep) ? base : base + path.sep;

  if (!resolved.startsWith(prefix)) return null;

  if (Array.isArray(exts)) {
    const ext = path.extname(resolved).toLowerCase();
    const allowed = exts.map(e => String(e).toLowerCase());
    if (!allowed.includes(ext)) return null;
  }

  return resolved;
}

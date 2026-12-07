// Ofisin hesabat aləti. Agentin prosesində Google açarı yoxdur: sorğu 127.0.0.1-dəki ofisə gedir.
// Claude CLI bunu --mcp-config ilə, --strict-mcp-config yanında işə salır (istifadəçinin öz MCP-ləri yüklənmir).
import { pathToFileURL } from 'node:url';

const READ = {
  gsc: [
    ['gsc_queries', 'Search Console-da ən çox klik gətirən axtarış sorğuları (yalnız oxumaq).', { siteUrl: 'seçilmiş sayt, boşdursa birincisi', start: 'YYYY-MM-DD', end: 'YYYY-MM-DD', limit: '1-25' }],
    ['gsc_pages', 'Search Console-da ən çox klik gətirən səhifələr (yalnız oxumaq).', { siteUrl: 'seçilmiş sayt', start: 'YYYY-MM-DD', end: 'YYYY-MM-DD', limit: '1-25' }],
  ],
  ga4: [
    ['ga4_report', 'GA4-də sessiya, istifadəçi, konversiya və gəlir (yalnız oxumaq).', { propertyId: 'seçilmiş property', start: 'YYYY-MM-DD', end: 'YYYY-MM-DD' }],
  ],
  ads: [
    ['ads_campaigns', 'Google Ads kampaniyalarının göstəriş, klik, xərc və konversiyası (yalnız oxumaq).', { customerId: '10 rəqəm', start: 'YYYY-MM-DD', end: 'YYYY-MM-DD', limit: '1-25' }],
  ],
  meta: [
    ['meta_campaigns', 'Meta reklam kampaniyalarının göstəriş, klik və xərci (yalnız oxumaq).', { start: 'YYYY-MM-DD', end: 'YYYY-MM-DD', limit: '1-25' }],
  ],
  tiktok: [
    ['tiktok_campaigns', 'TikTok reklam kampaniyalarının göstəriş, klik və xərci (yalnız oxumaq).', { start: 'YYYY-MM-DD', end: 'YYYY-MM-DD', limit: '1-25' }],
  ],
};
const WRITE = {
  gsc: [['gsc_submit_sitemap', 'Sitemap göndərmək ÜÇÜN TƏSDİQ SORĞUSU yaradır, özü göndərmir.', { siteUrl: 'sayt', sitemapUrl: 'https://…' }]],
  ads: [
    ['ads_set_status', 'Kampaniyanı dayandırmaq və ya açmaq ÜÇÜN TƏSDİQ SORĞUSU yaradır.', { customerId: '10 rəqəm', campaignId: 'rəqəm', status: 'PAUSED və ya ENABLED' }],
    ['ads_set_budget', 'Gündəlik büdcəni dəyişmək ÜÇÜN TƏSDİQ SORĞUSU yaradır.', { customerId: '10 rəqəm', campaignId: 'rəqəm', amount: 'valyuta vahidi' }],
  ],
};

export function toolList(providers, writes = false) {
  const rows = providers.flatMap(id => READ[id] || []);
  if (writes) rows.push(...providers.flatMap(id => WRITE[id] || []));
  return rows.map(([name, description, props]) => ({
    name,
    description,
    inputSchema: {
      type: 'object',
      properties: Object.fromEntries(Object.entries(props).map(([key, hint]) => [key, { type: 'string', description: hint }])),
      additionalProperties: false,
    },
  }));
}

export function loopbackUrl(value) {
  let url;
  try { url = new URL(value || ''); } catch { return null; }
  if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(url.hostname)) return null;
  return url;
}

export async function handleRpc(message, { providers, writes, call }) {
  if (!message || message.jsonrpc !== '2.0') return null;
  if (message.method === 'notifications/initialized' || message.method === 'notifications/cancelled') return null;
  const reply = (result) => ({ jsonrpc: '2.0', id: message.id, result });
  const fail = (code, text) => ({ jsonrpc: '2.0', id: message.id, error: { code, message: text } });
  if (message.method === 'initialize') {
    return reply({ protocolVersion: '2024-11-05', capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'ofis-hesabat', version: '1.0.0' } });
  }
  if (message.method === 'tools/list') return reply({ tools: toolList(providers, writes) });
  if (message.method === 'ping') return reply({});
  if (message.method === 'tools/call') {
    const name = message.params?.name;
    const args = message.params?.arguments || {};
    const known = toolList(providers, writes).some(tool => tool.name === name);
    if (!known) return reply({ isError: true, content: [{ type: 'text', text: 'Bu işçi üçün bu hesabat bağlıdır.' }] });
    try {
      const data = await call(name, args);
      return reply({ content: [{ type: 'text', text: JSON.stringify(data) }] });
    } catch (error) {
      return reply({ isError: true, content: [{ type: 'text', text: error.message || 'Hesabat açılmadı' }] });
    }
  }
  if (message.id != null) return fail(-32601, 'Metod tapılmadı');
  return null;
}

export async function callOffice(url, token, name, args, fetchImpl = fetch) {
  const target = loopbackUrl(url);
  if (!target || !/^[a-f0-9]{64}$/.test(token || '')) throw new Error('Hesabat aləti yalnız yerli ofisə bağlanır');
  let response;
  try {
    response = await fetchImpl(target, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20000),
      headers: { 'content-type': 'application/json', accept: 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ name, arguments: args || {} }),
    });
  } catch { throw new Error('Ofis hesabat servisi cavab vermədi. Ofis açıqdır?'); }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || 'Hesabat açılmadı');
  return payload;
}

// stdio nəqliyyatı: hər mesaj bir sətir JSON. İçində xam sətir sonu olmur.
export function encodeMessage(message) {
  return JSON.stringify(message) + '\n';
}

export function createParser(onMessage) {
  let buf = Buffer.alloc(0);
  return chunk => {
    buf = Buffer.concat([buf, chunk]);
    const out = [];
    for (;;) {
      const headerEnd = buf.indexOf('\r\n\r\n');
      const lineEnd = buf.indexOf('\n');
      if (/^\s*Content-Length:/i.test(buf.toString('utf8'))) {
        if (headerEnd < 0) break;
        const header = buf.slice(0, headerEnd).toString('utf8');
        const match = /Content-Length:\s*(\d+)/i.exec(header);
        if (!match) { buf = buf.slice(headerEnd + 4); continue; }
        const length = Number(match[1]);
        const start = headerEnd + 4;
        if (buf.length < start + length) break;
        out.push(JSON.parse(buf.slice(start, start + length).toString('utf8')));
        buf = buf.slice(start + length);
      } else if (lineEnd >= 0) {
        const line = buf.slice(0, lineEnd).toString('utf8').trim();
        buf = buf.slice(lineEnd + 1);
        if (line) out.push(JSON.parse(line));
      } else break;
    }
    for (const message of out) onMessage(message);
  };
}

async function main() {
  const providers = (process.env.OFIS_PROVIDERS || '').split(',').map(s => s.trim()).filter(Boolean);
  const writes = process.env.OFIS_WRITES === '1';
  const url = process.env.OFIS_URL || '';
  const token = process.env.OFIS_TOKEN || '';
  const push = createParser(async message => {
    const result = await handleRpc(message, {
      providers, writes, call: (name, args) => callOffice(url, token, name, args),
    });
    if (result) process.stdout.write(encodeMessage(result));
  });
  process.stdin.on('data', push);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) main();

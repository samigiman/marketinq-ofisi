import { readFile, realpath } from 'node:fs/promises';
import path from 'node:path';

const AZ_CHAR_MAP = {
  ə: 'e', Ə: 'e',
  ı: 'i', I: 'i', İ: 'i',
  ö: 'o', Ö: 'o',
  ü: 'u', Ü: 'u',
  ş: 's', Ş: 's',
  ç: 'c', Ç: 'c',
  ğ: 'g', Ğ: 'g',
};

const KPI_COLUMN_ALIASES = {
  date: ['date', 'tarix', 'day', 'gun'],
  reach: ['reach', 'impressions', 'ehate', 'baxis'],
  clicks: ['clicks', 'klik', 'kliks'],
  ctr: ['ctr'],
  spend: ['spend', 'cost', 'xerc', 'budce'],
  revenue: ['revenue', 'gelir', 'satis'],
  roas: ['roas'],
  leads: ['leads', 'lead', 'conversions', 'konversiya', 'muraciet'],
};

const ALIAS_LOOKUP = new Map();
for (const [metric, aliases] of Object.entries(KPI_COLUMN_ALIASES)) {
  for (const alias of aliases) {
    ALIAS_LOOKUP.set(alias, metric);
  }
}

function normalizeAz(str) {
  return String(str || '')
    .replace(/[əƏıIİöÖüÜşŞçÇğĞ]/g, ch => AZ_CHAR_MAP[ch] || ch)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '');
}

async function safeOutPath(outDir, rel) {
  if (!outDir || typeof rel !== 'string') return null;
  const trimmed = rel.trim();
  if (!trimmed || trimmed.includes('\0') || path.isAbsolute(trimmed)) return null;

  const base = path.resolve(outDir);
  const target = path.resolve(base, trimmed);
  if (target === base || !target.startsWith(base + path.sep)) return null;
  if (path.extname(target).toLowerCase() !== '.md') return null;

  try {
    const [realBase, realTarget] = await Promise.all([realpath(base), realpath(target)]);
    if (realTarget === realBase || !realTarget.startsWith(realBase + path.sep)) return null;
    return {
      fullPath: realTarget,
      relPath: path.relative(realBase, realTarget).split(path.sep).join('/'),
    };
  } catch {
    return null;
  }
}

export async function readContextFiles(outDir, relPaths = [], maxCharsPerFile = 3500) {
  const list = Array.isArray(relPaths) ? relPaths : [];
  const limitChars = Math.max(100, Number(maxCharsPerFile) || 3500);
  const seen = new Set();
  const files = [];
  const sections = [];

  for (const rawRel of list) {
    if (files.length >= 4) break;
    const resolved = await safeOutPath(outDir, rawRel);
    if (!resolved || seen.has(resolved.relPath)) continue;
    seen.add(resolved.relPath);

    try {
      let content = (await readFile(resolved.fullPath, 'utf8')).trim();
      if (!content) continue;
      if (content.length > limitChars) {
        const suffix = '\n... [qısaldıldı]';
        content = content.slice(0, Math.max(0, limitChars - suffix.length)).trimEnd() + suffix;
      }
      files.push(resolved.relPath);
      sections.push(`--- Fayl: ${resolved.relPath} ---\n${content}`);
    } catch {
      // Oxunmayan və ya mövcud olmayan faylları sakitcə ötür
    }
  }

  if (files.length === 0) {
    return { text: '', files: [] };
  }

  return {
    text: `Əlavə edilmiş sənədlər (yalnız oxumaq üçün):\n\n${sections.join('\n\n')}`,
    files,
  };
}

function detectDelimiter(headerLine) {
  const candidates = [',', ';', '\t'];
  const counts = { ',': 0, ';': 0, '\t': 0 };
  let inQuotes = false;

  for (let i = 0; i < headerLine.length; i++) {
    const ch = headerLine[i];
    if (ch === '"') {
      if (inQuotes && headerLine[i + 1] === '"') {
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (!inQuotes && ch in counts) {
      counts[ch]++;
    }
  }

  let best = ',';
  let bestCount = 0;
  for (const delim of candidates) {
    if (counts[delim] > bestCount) {
      bestCount = counts[delim];
      best = delim;
    }
  }
  return best;
}

function parseCsvRows(text, delimiter) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some(cell => cell !== '')) rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(field.trim());
      if (row.some(cell => cell !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some(cell => cell !== '')) rows.push(row);
  return rows;
}

function matchColumnMetric(header) {
  const norm = normalizeAz(header).trim();
  if (!norm) return null;

  const compact = norm.replace(/[^a-z0-9]/g, '');
  if (ALIAS_LOOKUP.has(compact)) return ALIAS_LOOKUP.get(compact);

  const tokens = norm.split(/[^a-z0-9]+/).filter(Boolean);
  for (const tok of tokens) {
    if (ALIAS_LOOKUP.has(tok)) return ALIAS_LOOKUP.get(tok);
  }
  return null;
}

function parseKpiNumber(raw) {
  if (raw == null) return null;
  let s = String(raw).trim();
  if (!s) return null;

  s = s.replace(/[%$€₼]/g, '').replace(/\b(?:azn|usd|eur)\b/gi, '').replace(/\s+/g, '');
  if (!s || !/^-?[\d.,]+$/.test(s)) return null;

  const hasComma = s.includes(',');
  const hasDot = s.includes('.');

  if (hasComma && hasDot) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (hasComma) {
    if (/^-?\d{1,3}(,\d{3})+$/.test(s)) {
      s = s.replace(/,/g, '');
    } else {
      s = s.replace(',', '.');
    }
  }

  const num = Number(s);
  return Number.isFinite(num) ? num : null;
}

function buildTrendHist(series) {
  const valid = series.filter(v => Number.isFinite(v));
  if (valid.length === 0) {
    return [38, 42, 40, 45, 49, 47, 52, 55, 51, 58, 60, 57, 63, 65, 62, 68];
  }

  const sampled = [];
  if (valid.length === 1) {
    for (let i = 0; i < 16; i++) sampled.push(valid[0]);
  } else {
    for (let i = 0; i < 16; i++) {
      const pos = (i * (valid.length - 1)) / 15;
      const lo = Math.floor(pos);
      const hi = Math.min(valid.length - 1, Math.ceil(pos));
      const frac = pos - lo;
      sampled.push(valid[lo] * (1 - frac) + valid[hi] * frac);
    }
  }

  const min = Math.min(...sampled);
  const max = Math.max(...sampled);
  if (max === min) {
    return sampled.map(() => 46);
  }
  return sampled.map(v => Math.round(15 + ((v - min) / (max - min)) * (78 - 15)));
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

export function parseKpiCsv(csvText) {
  if (!csvText || typeof csvText !== 'string' || !csvText.trim()) {
    throw new Error('CSV mətni boşdur');
  }

  const cleanText = csvText.replace(/^\uFEFF/, '');
  const firstLine = cleanText.split(/\r?\n/).find(l => l.trim().length > 0) || '';
  const delimiter = detectDelimiter(firstLine);
  const rows = parseCsvRows(cleanText, delimiter);

  if (rows.length < 2) {
    throw new Error('CSV faylında başlıq və ən azı bir məlumat sətri olmalıdır');
  }

  const headers = rows[0];
  const dataRows = rows.slice(1);
  const colIndex = {};
  headers.forEach((h, idx) => {
    const metric = matchColumnMetric(h);
    if (metric && !(metric in colIndex)) {
      colIndex[metric] = idx;
    }
  });

  const numericMetrics = ['reach', 'clicks', 'ctr', 'spend', 'revenue', 'roas', 'leads'];
  const matchedNumeric = numericMetrics.filter(m => m in colIndex);
  if (matchedNumeric.length === 0) {
    throw new Error(
      'CSV faylında tanınan rəqəmsal KPI sütunu tapılmadı (reach/ehate, clicks/klik, ctr, spend/xerc, revenue/gelir, roas, leads/muraciet)'
    );
  }

  let reach = 0;
  let clicks = 0;
  let spend = 0;
  let revenue = 0;
  let leads = 0;
  let ctrSum = 0;
  let ctrCount = 0;
  let roasSum = 0;
  let roasCount = 0;
  let numericValuesFound = 0;

  const perRow = {
    revenue: [],
    leads: [],
    clicks: [],
    reach: [],
    roas: [],
    ctr: [],
    spend: [],
  };

  for (const r of dataRows) {
    const getVal = metric => {
      if (!(metric in colIndex)) return null;
      const val = parseKpiNumber(r[colIndex[metric]]);
      if (val !== null) numericValuesFound++;
      return val;
    };

    const rReach = getVal('reach');
    const rClicks = getVal('clicks');
    const rCtr = getVal('ctr');
    const rSpend = getVal('spend');
    const rRevenue = getVal('revenue');
    const rRoas = getVal('roas');
    const rLeads = getVal('leads');

    if (rReach !== null) { reach += rReach; perRow.reach.push(rReach); }
    if (rClicks !== null) { clicks += rClicks; perRow.clicks.push(rClicks); }
    if (rSpend !== null) { spend += rSpend; perRow.spend.push(rSpend); }
    if (rRevenue !== null) { revenue += rRevenue; perRow.revenue.push(rRevenue); }
    if (rLeads !== null) { leads += rLeads; perRow.leads.push(rLeads); }
    if (rCtr !== null) { ctrSum += rCtr; ctrCount++; perRow.ctr.push(rCtr); }
    if (rRoas !== null) { roasSum += rRoas; roasCount++; perRow.roas.push(rRoas); }
  }

  if (numericValuesFound === 0) {
    throw new Error('CSV faylının KPI sütunlarında etibarlı rəqəmsal dəyər tapılmadı');
  }

  const ctr = ctrCount > 0
    ? round2(ctrSum / ctrCount)
    : reach > 0 && clicks > 0
      ? round2((clicks / reach) * 100)
      : 0;

  const roas = roasCount > 0
    ? round2(roasSum / roasCount)
    : spend > 0 && revenue > 0
      ? round2(revenue / spend)
      : 0;

  const trendOrder = ['revenue', 'leads', 'clicks', 'reach', 'roas', 'ctr', 'spend'];
  const primaryTrendKey = trendOrder.find(k => perRow[k].length > 0);
  const hist = buildTrendHist(primaryTrendKey ? perRow[primaryTrendKey] : []);

  const finalReach = Math.round(reach);
  const finalClicks = Math.round(clicks);
  const finalLeads = Math.round(leads);
  const finalSpend = round2(spend);
  const finalRevenue = round2(revenue);
  const count = dataRows.length;

  const parts = [`Sətir: ${count}`];
  if (finalReach > 0) parts.push(`Əhatə: ${finalReach.toLocaleString('en-US')}`);
  if (finalClicks > 0) parts.push(`Klik: ${finalClicks.toLocaleString('en-US')}`);
  if (ctr > 0) parts.push(`CTR: ${ctr}%`);
  if (finalSpend > 0) parts.push(`Xərc: ${finalSpend}`);
  if (finalRevenue > 0) parts.push(`Gəlir: ${finalRevenue}`);
  if (roas > 0) parts.push(`ROAS: ${roas}x`);
  if (finalLeads > 0) parts.push(`Lid: ${finalLeads.toLocaleString('en-US')}`);

  return {
    source: 'csv',
    reach: finalReach,
    ctr,
    roas,
    leads: finalLeads,
    spend: finalSpend,
    revenue: finalRevenue,
    clicks: finalClicks,
    rows: count,
    hist,
    summary: parts.join(' · '),
    updatedAt: new Date().toISOString(),
  };
}

export function formatKpiContext(kpi) {
  if (!kpi || kpi.source === 'demo') return '';

  const lines = [`Real KPI göstəriciləri (${kpi.source === 'csv' ? 'CSV idxalı' : kpi.source}):`];
  if (kpi.reach) lines.push(`- Əhatə (Reach/Impressions): ${Number(kpi.reach).toLocaleString('en-US')}`);
  if (kpi.clicks) lines.push(`- Kliklər: ${Number(kpi.clicks).toLocaleString('en-US')}`);
  if (kpi.ctr) lines.push(`- CTR: ${kpi.ctr}%`);
  if (kpi.spend) lines.push(`- Reklam xərci: ${kpi.spend}`);
  if (kpi.revenue) lines.push(`- Gəlir: ${kpi.revenue}`);
  if (kpi.roas) lines.push(`- ROAS: ${kpi.roas}x`);
  if (kpi.leads) lines.push(`- Lid / Konversiya: ${Number(kpi.leads).toLocaleString('en-US')}`);
  if (kpi.rows) lines.push(`- Məlumat sətirləri: ${kpi.rows}`);
  if (kpi.summary) lines.push(`- Xülasə: ${kpi.summary}`);

  return lines.length > 1 ? lines.join('\n') : '';
}

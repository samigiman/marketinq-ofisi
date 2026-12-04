import { randomUUID } from 'node:crypto';
import { readFile, rename, unlink, writeFile } from 'node:fs/promises';

const REQUIRED = ['source', 'period_start', 'period_end'];
const COUNTS = ['reach', 'visits', 'inquiries', 'conversions'];
const AMOUNTS = ['cost', 'revenue'];
const COLUMNS = [...REQUIRED, ...COUNTS, ...AMOUNTS, 'currency'];
const OPTIONAL = ['impressions', 'clicks', 'attributed_conversions'];
const CURRENCIES = new Set(Intl.supportedValuesOf('currency'));
export const KPI_CSV_HEADER = COLUMNS.join(',') + '\n';

const csvError = message => Object.assign(new Error(message), { code: 400 });

function csvCells(line, separator) {
  const token = new RegExp(`(?:"((?:[^"]|"")*)"|([^"${separator}]*))(${separator}|$)`, 'y');
  const cells = [];
  for (;;) {
    const match = token.exec(line);
    if (!match) throw csvError('CSV sətrində ayırıcı və ya dırnaq səhvi var');
    cells.push((match[1]?.replaceAll('""', '"') ?? match[2]).trim());
    if (!match[3]) return cells;
  }
}

export function validReportDay(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}

function readNumber(value, name, count, separator) {
  if (!value) return null;
  const text = separator === ';' ? value.replace(',', '.') : value;
  const valid = count ? /^\d+$/.test(text) : /^-?\d+(?:\.\d{1,6})?$/.test(text);
  const number = Number(text);
  if (!valid || Math.abs(number) > Number.MAX_SAFE_INTEGER) {
    throw csvError(`${name} sahəsində qruplaşdırılmamış ${count ? 'mənfi olmayan tam' : 'onluq'} ədəd yazın`);
  }
  return number;
}

function parseReport(csv) {
  const lines = csv.replace(/^\uFEFF/, '').split(/\r?\n/).filter(line => line.trim());
  if (lines.length < 2) throw csvError('CSV-də başlıq və ən azı bir məlumat sətri olmalıdır');
  const separator = lines[0].includes(';') ? ';' : ',';
  const headers = csvCells(lines[0], separator).map(s => s.toLowerCase());
  if (new Set(headers).size !== headers.length || headers.some(c => !COLUMNS.includes(c) && !OPTIONAL.includes(c)) || REQUIRED.some(c => !headers.includes(c))) {
    throw csvError('CSV şablonundakı sütun adlarından istifadə edin. Mənbə və hər iki tarix mütləqdir');
  }
  return lines.slice(1).map((line, index) => {
    try { return parseRow(line, separator, headers); }
    catch (error) { throw csvError(`Sətir ${index + 2}: ${error.message}`); }
  });
}

function parseRow(line, separator, headers) {
  const cells = csvCells(line, separator);
  if (cells.length !== headers.length) throw csvError('Məlumat və başlıq sətirlərində sütun sayı fərqlidir');
  const row = Object.fromEntries(headers.map((header, i) => [header, cells[i]]));
  if (!row.source || row.source.length > 100) throw csvError('Mənbəni yazın (ən çox 100 simvol)');
  if (!validReportDay(row.period_start) || !validReportDay(row.period_end) || row.period_start > row.period_end) {
    throw csvError('Hesabat dövrünü YYYY-MM-DD formatında və düzgün ardıcıllıqla yazın');
  }
  const metrics = Object.fromEntries([...COUNTS, ...AMOUNTS].map(name => [name, readNumber(row[name], name, COUNTS.includes(name), separator)]));
  for (const key of OPTIONAL) if (row[key] !== undefined) metrics[key === 'attributed_conversions' ? 'attributedConversions' : key] = readNumber(row[key], key, key !== 'attributed_conversions', separator);
  if (Object.values(metrics).every(value => value === null)) throw csvError('Ən azı bir göstərici daxil edin');
  const currency = row.currency?.toUpperCase() || null;
  if ((currency || metrics.cost !== null || metrics.revenue !== null) && !CURRENCIES.has(currency)) {
    throw csvError('Pul məbləğləri üçün tanınan valyuta kodu yazın (məs. AZN)');
  }
  return { source: row.source, periodStart: row.period_start, periodEnd: row.period_end, currency, metrics };
}

export async function readKpiHistory(file) {
  try {
    const stored = JSON.parse(await readFile(file, 'utf8'));
    if (Array.isArray(stored?.reports)) return stored.reports;
    return stored ? [{ id: 'legacy', ...stored }] : [];
  }
  catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

export async function importKpi(file, csv, campaignId = null) {
  return saveKpiReports(file, parseReport(csv), campaignId);
}

export async function saveKpiReports(file, rows, campaignId = null) {
  const importedAt = Date.now();
  const imported = rows.map(report => ({ id: randomUUID(), ...report, importedAt, campaignId }));
  const reports = [...await readKpiHistory(file), ...imported];
  const temporary = file + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(temporary, JSON.stringify({ version: 1, reports }, null, 2) + '\n', { mode: 0o600 });
    await rename(temporary, file);
  } catch (error) {
    await unlink(temporary).catch(() => {});
    throw error;
  }
  return imported;
}

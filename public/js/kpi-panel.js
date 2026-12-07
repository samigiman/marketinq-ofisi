import { esc, fileLink } from './util.js';
import { live } from '../live.js';
import { officeLocale, officeText as l } from './locale.js';

const coreMetrics = ['reach', 'visits', 'inquiries', 'conversions', 'revenue', 'cost'];
const metricLabels = {
  reach: ['Əhatə', 'Reach'], visits: ['Ziyarət', 'Visits'], inquiries: ['Müraciət', 'Inquiries'],
  conversions: ['Konversiya', 'Conversions'], revenue: ['Gəlir', 'Revenue'], cost: ['Xərc', 'Cost'],
  impressions: ['Göstəriş', 'Impressions'], clicks: ['Klik', 'Clicks'],
  views: ['Baxış', 'Views'], interactions: ['Qarşılıqlı əlaqə', 'Interactions'],
  attributedConversions: ['Atribusiya edilmiş konversiyalar', 'Attributed conversions'],
};
export const metricLabel = key => l(...metricLabels[key]);
const labels = {
  title: ['KPI hesabatı', 'KPI report'], campaign: ['Kampaniya', 'Campaign'],
  all: ['Hamısı', 'All campaigns'], report: ['Hesabat', 'Report'],
  more: ['Daha əvvəlki hesabatlar', 'Older reports'], loading: ['Yüklənir…', 'Loading…'],
  csv: ['KPI hesabatı (CSV)', 'KPI report (CSV)'], choose: ['CSV seç', 'Choose CSV'], upload: ['CSV-ni yüklə', 'Upload CSV'],
  template: ['CSV şablonu', 'CSV template'],
  analyze: ['Agentə təhlil etdir', 'Have an agent analyze'],
  hint: ['Hər mənbə və dövr üçün bir sətir. Seçilmiş kampaniya yeni hesabatlara bağlanır.', 'Use one row per source and period. New reports are linked to the selected campaign.'],
};
const region = () => officeLocale() === 'en' ? 'en-GB' : 'az-AZ';
const formatNumber = value => new Intl.NumberFormat(region(), { maximumFractionDigits: 6 }).format(value);
export const formatReportDate = value => new Intl.DateTimeFormat(region(), { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Baku' }).format(value);
export const reportPeriod = report => `${report.periodStart} – ${report.periodEnd}`;
const monetary = key => key === 'cost' || key === 'revenue';
export function displayMetric(report, key) {
  const value = report.metrics[key];
  return value == null ? '—' : formatNumber(value) + (monetary(key) ? ` ${report.currency}` : '');
}

export const kpiPanel = `<section class="wide" aria-labelledby="kpiH">
  <h3 class="lab" id="kpiH" data-kpi-label="title">${labels.title[0]}</h3>
  <div class="kpi-controls"><div class="kpi-selection"><label for="kpiFilter" data-kpi-label="campaign">${labels.campaign[0]}</label> <select id="kpiFilter"><option value="" data-kpi-label="all">${labels.all[0]}</option></select></div>
    <div class="kpi-selection"><label for="kpiHistory" data-kpi-label="report">${labels.report[0]}</label> <select id="kpiHistory"></select></div>
    <button type="button" class="btn sm" id="kpiMore" hidden data-kpi-label="more">${labels.more[0]}</button></div>
  <div id="kpiReadout"><p class="empty" data-kpi-label="loading">${labels.loading[0]}</p></div>
  <div id="kpiAnalysis" class="kpi-analysis" hidden>
    <button type="button" class="btn sm" id="kpiAnalyze" data-kpi-label="analyze">${labels.analyze[0]}</button>
    <span id="kpiAnalysisStatus" class="small" role="status"></span>
    <span id="kpiAnalysisResult"></span>
  </div>
  <form id="kpiImport" class="kpi-import" hidden>
    <div class="kpi-input"><span class="su-file"><input type="file" id="kpiFile" class="sr-only" accept=".csv,text/csv"><label for="kpiFile" class="btn" id="kpiFileBtn" data-kpi-label="choose">${labels.choose[0]}</label></span>
      <span id="kpiFileName" class="small muted"></span></div>
    <button type="submit" class="btn primary" data-kpi-label="upload">${labels.upload[0]}</button>
    <a class="flink small" href="/api/kpi/template" download data-kpi-label="template">${labels.template[0]}</a>
    <p class="hint" data-kpi-label="hint">${labels.hint[0]}</p>
  </form>
  <p id="kpiMessage" class="small" role="status" hidden></p>
</section>`;

let history = [], total = 0, selectedId = '', refreshVersion = 0;
let onLatest = () => {}, analysisEnabled = false;
const analyses = new Map();
const element = id => document.getElementById(id);
function localize() {
  document.querySelectorAll('[data-kpi-label]').forEach(node => { node.textContent = l(...labels[node.dataset.kpiLabel]); });
}

function message(text, error = false) {
  const status = element('kpiMessage');
  if (!status) return;
  status.hidden = !text;
  status.textContent = text;
  status.classList.toggle('cc-errtx', error);
}

function paintAnalysis() {
  const container = element('kpiAnalysis');
  if (!container) return;
  container.hidden = !analysisEnabled || !live.on || live.remote || !selectedId;
  if (container.hidden) return;
  const state = analyses.get(selectedId);
  const job = state?.jobId ? live.jobs.get(state.jobId) : null;
  const error = job?.error || state?.error;
  const busy = !!state && !error && !job?.done;
  element('kpiAnalyze').disabled = busy;
  const status = element('kpiAnalysisStatus');
  status.classList.toggle('cc-errtx', Boolean(error));
  status.textContent = error || (busy ? l('Təhlil hazırlanır…', 'Analysis in progress…')
    : job?.done ? l('Təhlil hazırdır.', 'Analysis complete.') : '');
  element('kpiAnalysisResult').innerHTML = job?.file ? fileLink(job.file, l('KPI təhlili', 'KPI analysis'), l('Nəticəni aç', 'Open analysis')) : '';
}

async function analyzeReport() {
  const reportId = selectedId;
  if (!reportId || element('kpiAnalyze').disabled) return;
  analyses.set(reportId, {});
  paintAnalysis();
  try {
    const response = await fetch('/api/kpi/analyze', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ reportId }) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || l('Təhlil başlatılmadı.', 'Could not start analysis.'));
    analyses.set(reportId, { jobId: data.jobId });
    if (!live.jobs.has(data.jobId)) live.jobs.set(data.jobId, { agentId: data.agentId, text: 'KPI', done: false });
  } catch (error) { analyses.set(reportId, { error: error.message }); }
  paintAnalysis();
}

function paint() {
  const box = element('kpiReadout');
  if (!box) return;
  const picker = element('kpiHistory');
  picker.replaceChildren();
  for (const row of history) picker.add(new Option(`${row.source} · ${reportPeriod(row)}`, row.id));
  picker.disabled = !history.length;
  picker.value = selectedId;
  element('kpiMore').hidden = history.length >= total;
  element('kpiImport').hidden = !live.on || live.remote;
  paintAnalysis();
  const report = history.find(row => row.id === selectedId);
  if (!report) { box.innerHTML = `<p class="empty">${l('KPI hesabatı yüklənməyib.', 'No KPI report has been uploaded.')}</p>`; return; }
  const previous = history.filter(row => row.source === report.source && row.campaignId === report.campaignId && row.periodEnd < report.periodStart)
    .sort((a, b) => b.periodEnd.localeCompare(a.periodEnd))[0];
  const metrics = Object.keys(metricLabels).filter(key =>
    coreMetrics.includes(key) || report.metrics[key] != null || previous?.metrics[key] != null);
  box.innerHTML = `<p class="small kpi-meta"><strong>${esc(report.source)}</strong> · ${esc(reportPeriod(report))}<br>
    <span class="muted">${l('Yüklənib', 'Uploaded')} · ${formatReportDate(report.importedAt)}</span></p>
    ${previous ? `<p class="small muted">${l('Əvvəlki dövrlə fərq', 'Change from previous period')} · ${esc(reportPeriod(previous))}</p>` : ''}
    <div class="cc-stats">${metrics.map(key => {
      const comparable = previous?.metrics[key] != null && report.metrics[key] != null && (!monetary(key) || report.currency === previous.currency);
      const change = comparable ? report.metrics[key] - previous.metrics[key] : null;
      return `<div class="cc-stat"><span class="small muted">${metricLabel(key)}</span><b>${displayMetric(report, key)}</b>
        ${change == null ? '' : `<span class="small muted">${change > 0 ? '+' : ''}${formatNumber(change)}</span>`}</div>`;
    }).join('')}</div>`;
}

export async function refreshKpi({ append = false, reportId } = {}) {
  if (!element('kpiFilter')) return;
  localize();
  if (!live.on) return;
  if (reportId) selectedId = reportId;
  const version = ++refreshVersion;
  const campaignId = element('kpiFilter').value;
  const offset = append ? history.length : 0;
  try {
    const [result, campaigns, overall] = await Promise.all([
      live.kpi({ campaignId, offset }),
      live.campaigns(),
      campaignId ? live.kpi() : Promise.resolve(null),
    ]);
    if (version !== refreshVersion) return;
    const filter = element('kpiFilter');
    filter.replaceChildren(new Option(l(...labels.all), ''));
    for (const campaign of campaigns) filter.add(new Option(campaign.name, campaign.id));
    filter.value = campaignId;
    history = append ? [...history, ...result.reports] : result.reports;
    total = result.total;
    if (!history.some(row => row.id === selectedId)) selectedId = history[0]?.id || '';
    paint();
    onLatest((overall || result).report);
  } catch (error) {
    if (version === refreshVersion) message(error.message, true);
  }
}

export function wireKpiPanel(callback = () => {}, { analysis = false } = {}) {
  localize();
  onLatest = callback;
  analysisEnabled = analysis;
  const form = element('kpiImport');
  element('kpiFilter').onchange = () => { selectedId = ''; message(''); refreshKpi(); };
  element('kpiHistory').onchange = event => { selectedId = event.target.value; paint(); };
  element('kpiMore').onclick = () => refreshKpi({ append: true });
  element('kpiAnalyze').onclick = analyzeReport;
  element('kpiFile').onchange = () => {
    const named = element('kpiFileName');
    if (named) named.textContent = element('kpiFile').files?.[0]?.name || '';
  };
  form.onsubmit = async event => {
    event.preventDefault();
    const input = element('kpiFile'), submit = form.querySelector('button');
    const file = input.files[0];
    if (!file || submit.disabled) return;
    submit.disabled = true;
    message('');
    try {
      const result = await live.importKpi(file, element('kpiFilter').value);
      input.value = '';
      const named = element('kpiFileName');
      if (named) named.textContent = '';
      selectedId = result.report.id;
      await refreshKpi();
      message(l(`${result.imported} hesabat yükləndi.`,
        result.imported === 1 ? '1 report uploaded.' : `${result.imported} reports uploaded.`));
    } catch (error) { message(error.message, true); }
    finally { submit.disabled = false; }
  };
}

live.sub('hello', () => refreshKpi());
live.sub('kpi', () => refreshKpi());
live.sub('campaign-drafts', () => refreshKpi());
live.sub('job', event => {
  if (event.jobId === analyses.get(selectedId)?.jobId && ['done', 'error'].includes(event.phase)) paintAnalysis();
});

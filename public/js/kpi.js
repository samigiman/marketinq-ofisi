import { FONT } from './kit.js';
import { dashTex } from './office.js';
import { esc } from './util.js';
import { live } from '../live.js';

const labels = {
  reach: 'Əhatə', visits: 'Ziyarət', inquiries: 'Müraciət',
  conversions: 'Konversiya', revenue: 'Gəlir', cost: 'Xərc',
};
const primary = ['visits', 'inquiries', 'conversions', 'revenue'];
const number = new Intl.NumberFormat('az-AZ', { maximumFractionDigits: 2 });
const time = new Intl.DateTimeFormat('az-AZ', { dateStyle: 'short', timeStyle: 'short' });
const period = r => `${r.periodStart} – ${r.periodEnd}`;
let report = null;
let refreshVersion = 0;

function displayMetric(r, key) {
  const value = r.metrics[key];
  if (value == null) return '—';
  const unit = key === 'cost' || key === 'revenue' ? ` ${r.currency}` : '';
  return number.format(value) + unit;
}

export function drawDash() {
  const g = dashTex.userData.ctx;
  g.fillStyle = '#1b1e1c'; g.fillRect(0, 0, 1024, 444);
  g.fillStyle = '#ece7dc'; g.font = `600 36px ${FONT}`; g.fillText('KPI hesabatı', 36, 63);
  g.fillStyle = '#b2b6af'; g.font = `400 25px ${FONT}`;
  if (report) {
    g.fillText(`${report.source} · ${period(report)}`, 36, 107, 950);
    primary.forEach((key, i) => {
      const x = 36 + i * 242;
      g.fillStyle = '#292d29'; g.fillRect(x, 148, 226, 142);
      g.fillStyle = '#b2b6af'; g.font = `400 24px ${FONT}`; g.fillText(labels[key], x + 16, 190);
      g.fillStyle = '#ece7dc'; g.font = `600 39px ${FONT}`; g.fillText(displayMetric(report, key), x + 16, 254, 194);
    });
    g.fillStyle = '#b2b6af'; g.font = `400 24px ${FONT}`;
    g.fillText(`Yüklənib · ${time.format(report.importedAt)}`, 36, 353, 950);
  } else {
    g.fillText('Hesabat yüklənməyib', 36, 136);
    g.fillText('Komanda Mərkəzi → KPI hesabatı', 36, 182);
  }
  dashTex.needsUpdate = true;
}

export const kpiPanel = `<section class="wide" aria-labelledby="kpiH">
  <h3 class="sr" id="kpiH">KPI hesabatı</h3>
  <div id="kpiReadout"><p class="empty">Yüklənir…</p></div>
  <form id="kpiImport" class="kpi-import" hidden>
    <div class="kpi-actions">
      <div class="kpi-input">
        <input class="sr" type="file" id="kpiFile" accept=".csv,text/csv" required>
        <label class="btn" for="kpiFile">CSV seç</label>
      </div>
      <button type="submit" class="btn primary" disabled>CSV-ni yüklə</button>
      <a class="btn" href="/api/kpi/template" download>CSV şablonu</a>
    </div>
    <p id="kpiSelection" class="small muted" hidden></p>
    <p class="hint">Bir dövrün yekun göstəricilərini CSV-də bir sətirə yazın. Yüklənən fayl əvvəlki hesabatı əvəz edir.</p>
  </form>
  <p id="kpiMessage" class="small" role="status" hidden></p>
</section>`;

function kpiMessage(text, error = false) {
  const message = document.getElementById('kpiMessage');
  if (!message) return;
  message.hidden = !text;
  message.textContent = text;
  message.classList.toggle('cc-errtx', error);
}

function paintKpiPanel() {
  const box = document.getElementById('kpiReadout');
  if (!box) return;
  document.getElementById('kpiImport').hidden = !live.on || live.remote;
  if (!report) { box.innerHTML = '<p class="kpi-empty">KPI hesabatı yüklənməyib.</p>'; return; }
  box.innerHTML = `<div class="kpi-meta"><h4>${esc(report.source)}</h4><p class="small muted">${period(report)} · Yüklənib ${time.format(report.importedAt)}</p></div>
    <dl class="kpi-values">${Object.entries(labels).map(([key, label]) =>
      `<div><dt>${label}</dt><dd>${displayMetric(report, key)}</dd></div>`).join('')}</dl>`;
}

function showReport(value) {
  report = value;
  drawDash();
  paintKpiPanel();
}

export async function refreshKpi() {
  const version = ++refreshVersion;
  paintKpiPanel();
  if (!live.on) return;
  try {
    const value = await live.kpi();
    if (version === refreshVersion) showReport(value);
  } catch (e) {
    if (version === refreshVersion) kpiMessage(e.message, true);
  }
}

export function wireKpiPanel() {
  const form = document.getElementById('kpiImport');
  const input = document.getElementById('kpiFile');
  const selection = document.getElementById('kpiSelection');
  const submit = form.querySelector('button');
  let importing = false;
  const paintSelection = () => {
    const file = input.files[0];
    selection.hidden = !file;
    selection.textContent = file?.name || '';
    submit.disabled = importing || !file;
  };
  input.addEventListener('change', () => { kpiMessage(''); paintSelection(); });
  form.onsubmit = async e => {
    e.preventDefault();
    const file = input.files[0];
    if (!file || importing) return;
    importing = true;
    input.disabled = true;
    paintSelection();
    kpiMessage('');
    try {
      const uploaded = await live.importKpi(file);
      input.value = '';
      if (!report || uploaded.importedAt >= report.importedAt) {
        refreshVersion++;
        showReport(uploaded);
      }
      kpiMessage('Hesabat yükləndi.');
    } catch (error) { kpiMessage(error.message, true); }
    finally { importing = false; input.disabled = false; paintSelection(); }
  };
}

live.sub('hello', refreshKpi);
live.sub('kpi', ({ report: updated }) => {
  refreshVersion++;
  showReport(updated);
});

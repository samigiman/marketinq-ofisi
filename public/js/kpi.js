import { FONT } from './kit.js';
import { dashTex } from './office.js';
import { displayMetric, metricLabel, reportPeriod, formatReportDate, wireKpiPanel as wire } from './kpi-panel.js';
import { officeText as l } from './locale.js';
export { kpiPanel, refreshKpi } from './kpi-panel.js';

const primary = ['visits', 'inquiries', 'conversions', 'revenue'];
let report = null;

export function wireKpiPanel() {
  wire(latest => { report = latest; drawDash(); });
}

export function drawDash() {
  const g = dashTex.userData.ctx;
  g.fillStyle = '#1b1e1c'; g.fillRect(0, 0, 1024, 444);
  g.fillStyle = '#ece7dc'; g.font = `600 36px ${FONT}`; g.fillText(l('KPI hesabatı', 'KPI report'), 36, 63);
  g.fillStyle = '#b2b6af'; g.font = `400 25px ${FONT}`;
  if (report) {
    g.fillText(`${report.source} · ${reportPeriod(report)}`, 36, 107, 950);
    primary.forEach((key, i) => {
      const x = 36 + i * 242;
      g.fillStyle = '#292d29'; g.fillRect(x, 148, 226, 142);
      g.fillStyle = '#b2b6af'; g.font = `400 24px ${FONT}`; g.fillText(metricLabel(key), x + 16, 190);
      g.fillStyle = '#ece7dc'; g.font = `600 39px ${FONT}`; g.fillText(displayMetric(report, key), x + 16, 254, 194);
    });
    g.fillStyle = '#b2b6af'; g.font = `400 24px ${FONT}`;
    g.fillText(`${l('Yüklənib', 'Uploaded')} · ${formatReportDate(report.importedAt)}`, 36, 353, 950);
  } else {
    g.fillText(l('Hesabat yüklənməyib', 'No report uploaded'), 36, 136);
    g.fillText(l('Komanda Mərkəzi → KPI hesabatı', 'Team Center → KPI report'), 36, 182);
  }
  dashTex.needsUpdate = true;
}

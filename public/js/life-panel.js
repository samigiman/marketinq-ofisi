import { live } from '../live.js';
import { esc, icon, fileLink } from './util.js';
import { officeText as l } from './locale.js';
import { inquirySources } from './inquiry.js';

const activityIcon = { enabled: 'gauge', overnight: 'moon', research: 'search', work: 'file', social: 'phone' };
const titles = () => ({
  enabled: l('Avtomatik iş', 'Background work'), overnight: l('Gecə növbəsi', 'Overnight shift'),
  research: l('Müstəqil veb araşdırması', 'Independent web research'), work: l('Tapşırıqlar', 'Assignments'), social: 'Ulduzgram',
});
const shiftLabels = () => ({
  day: l('İş vaxtı', 'Working hours'), 'after-hours': l('İş vaxtından kənar', 'Outside working hours'),
  overnight: l('Gecə növbəsi', 'Overnight shift'),
});

export async function workspaceRequest(path, input) {
  const response = await fetch(path, {
    cache: 'no-store',
    ...(input && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input) }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || l('Ofis məlumatı alınmadı', 'Could not load office activity'));
  return data;
}

export function mountLifePanel(host, { names = id => id } = {}) {
  if (!host) return () => {};
  let selected = null, pending = false, error = '';
  const time = new Intl.DateTimeFormat(document.documentElement.lang === 'en' ? 'en-GB' : 'az-AZ', {
    timeZone: 'Asia/Baku', hour: '2-digit', minute: '2-digit', day: '2-digit', month: 'short',
  });
  host.classList.add('life-sheet');
  host.innerHTML = `<h3>${l('Ofis rejimi', 'Office routine')}</h3>
    <p data-life-shift class="life-shift"></p>
    <p data-life-web class="life-web" hidden></p>
    <div>${Object.entries(titles()).map(([key, title]) => `<label class="life-setting">
      <span class="life-icon">${icon(activityIcon[key], 17)}</span><span>${esc(title)}</span>
      <input type="checkbox" role="switch" class="life-switch" data-life-key="${key}" disabled>
    </label>`).join('')}</div>
    <button class="btn primary life-action" type="button" data-life-run disabled>${icon('refresh', 16)} ${l('İndi yoxla', 'Run a check now')}</button>
    <p class="life-result" role="status" data-life-result></p>
    <div class="life-history"><h3>${l('Son fəaliyyət', 'Recent activity')}</h3><div data-life-recent></div></div>`;
  const fields = [...host.querySelectorAll('[data-life-key]')];
  const run = host.querySelector('[data-life-run]');
  const update = () => {
    const config = selected?.config;
    const phase = shiftLabels()[selected?.shift];
    const schedule = selected?.schedule;
    const hours = schedule?.start && schedule?.end ? ` · ${schedule.start}–${schedule.end}` : '';
    host.querySelector('[data-life-shift]').textContent = phase ? phase + hours : l('Ofisə qoşulur…', 'Connecting to the office…');
    const web = host.querySelector('[data-life-web]');
    web.hidden = !selected;
    if (selected) web.textContent = selected.mode === 'mock'
      ? l('Demo · araşdırma qeydləri nümunədir.', 'Demo · research entries are samples.')
      : selected.available?.research
        ? l('Açıq veb araşdırması əlçatandır.', 'Open-web research is available.')
        : l('Açıq veb araşdırması üçün Claude bağlantısını və veb icazəsini yoxlayın.', 'Check the Claude connection and web permissions for open-web research.');
    for (const field of fields) {
      const key = field.dataset.lifeKey;
      field.disabled = pending || !config || live.remote || selected?.available?.[key] === false;
      field.checked = !!config?.[key];
    }
    run.disabled = pending || !config || live.remote || selected?.running || !['research', 'work', 'social'].some(key => config?.[key]);
    host.querySelector('[data-life-result]').textContent = error;
    const recent = selected?.recent || [];
    const status = { running: l('İcradadır', 'Running'), done: l('Tamamlandı', 'Complete'), error: l('Alınmadı', 'Failed') };
    const inside = host.querySelector('[data-life-recent]');
    inside.innerHTML = recent.length
      ? `<ol class="life-recent">${recent.slice(0, 6).map(event => {
        const when = Number.isFinite(event.at) ? time.format(event.at) : '';
        const name = names(event.agentId);
        return `<li><strong>${esc(name || event.agentId || '')} · ${esc(event.title || titles()[event.kind] || '')}</strong>
          <small>${esc([status[event.status], when, event.mode === 'mock' && 'Demo'].filter(Boolean).join(' · '))}</small>
          ${event.detail ? `<small>${esc(event.detail)}</small>` : ''}
          ${event.opinion || event.sources?.length ? `<details class="life-inquiry"><summary>${l('Mövqe və mənbələr', 'View take and sources')}</summary>
            ${event.opinion ? `<p>${esc(event.opinion)}</p>` : ''}${inquirySources(event.sources)}</details>` : ''}
          ${event.file && event.kind === 'work' ? fileLink(event.file, event.title, l('Nəticəni aç', 'Open result')) : ''}</li>`;
      }).join('')}</ol>`
      : `<p class="life-empty">${l('Hələ fəaliyyət qeydi yoxdur.', 'No activity yet.')}</p>`;
  };
  const refresh = async () => {
    try { selected = await workspaceRequest('/api/office-life'); }
    catch (err) { error = err.message; }
    update();
  };
  const change = async input => {
    pending = true; error = ''; update();
    try {
      const data = await workspaceRequest('/api/office-life', input);
      if (data.config) selected = data;
      else await refresh();
    } catch (err) { error = err.message; }
    finally { pending = false; update(); }
  };
  for (const field of fields) field.addEventListener('change', () => change({ action: 'configure', [field.dataset.lifeKey]: field.checked }));
  run.addEventListener('click', () => change({ action: 'run' }));
  live.sub('hello', refresh);
  live.sub('office-life', refresh);
  update();
  return refresh;
}

export async function showSources(host) {
  if (!host) return;
  host.classList.add('source-list');
  const sources = await workspaceRequest('/api/kpi/sources').then(data => data.sources).catch(() => []);
  host.innerHTML = `<h3>${l('Məlumat mənbələri', 'Data sources')}</h3>
    ${sources.length ? `<ul>${sources.map(source => `<li><span>${esc(source.label)}</span><span>${source.available ? l('Qoşulub', 'Connected') : l('Qoşulmayıb', 'Disconnected')}</span></li>`).join('')}</ul>`
      : `<p>${l('Mənbə ayarları ofisin kompüterində açılır.', 'Source settings are available on the office computer.')}</p>`}
    <a class="btn" href="/operations.html#insights">${l('KPI və mənbələr', 'KPIs and sources')}</a>`;
}

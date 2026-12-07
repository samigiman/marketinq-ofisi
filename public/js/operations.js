import { PIPE } from '../team.js';
import { live } from '../live.js';
import { kpiPanel, refreshKpi, wireKpiPanel } from './kpi-panel.js';
import { esc, fileLink, initDialog, openDialog } from './util.js';
import { downloadCampaignVideo } from './campaign-media.js';
import { mountLifePanel } from './life-panel.js';

const text = {
  skip: ['Əsas hissəyə keç', 'Skip to main content'], title: ['İdarəetmə paneli', 'Operations'],
  scene: ['Ofisə qayıt', 'Back to office'], settings: ['Ayarlar', 'Settings'], campaigns: ['Kampaniyalar', 'Campaigns'],
  routine: ['Ofis rejimi', 'Office routine'], workNav: ['Tapşırıqlar', 'Tasks'], insights: ['KPI və mənbələr', 'KPIs and sources'],
  archiveNav: ['Arxiv', 'Archive'], connections: ['Mənbə ayarları', 'Source settings'],
  newCampaign: ['Yeni kampaniya', 'New campaign'], searchCampaign: ['Kampaniya axtar', 'Search campaigns'],
  search: ['Axtar', 'Search'], more: ['Daha çox', 'Load more'], work: ['Tapşırıqlar və komanda işi', 'Tasks and team work'],
  assignee: ['İcraçı', 'Assignee'], task: ['Tapşırıq', 'Task'], send: ['Göndər', 'Send'],
  archive: ['Nəticələr arxivi', 'Results archive'], searchArchive: ['Sənədlərdə axtar', 'Search documents'],
  brief: ['Kampaniya brifi', 'Campaign brief'], close: ['Bağla', 'Close'], name: ['Kampaniyanın adı', 'Campaign name'],
  objective: ['Məqsəd', 'Objective'], audience: ['Auditoriya', 'Audience'], channels: ['Kanallar', 'Channels'],
  deadline: ['Son tarix', 'Deadline'], materials: ['Materiallar', 'Reference material'], stages: ['Mərhələlər və icraçılar', 'Stages and assignees'],
  reviewEach: ['Hər mərhələdən sonra təsdiq al', 'Require approval after each stage'],
  revise: ['Mərhələni düzəlt', 'Revise stage'], revisionNote: ['Düzəliş iradı', 'Revision notes'],
  rerun: ['Bu mərhələdən sonrakı işlər yenilənmiş nəticə əsasında təkrar aparılacaq.', 'Subsequent stages will run again using the corrected result.'],
  edit: ['Brifi düzəlt', 'Edit brief'], saveDraft: ['Qaralamanı saxla', 'Save draft'], approve: ['Təsdiqlə və başlat', 'Approve and start'],
  discard: ['Qaralamanı ləğv et', 'Discard draft'], acceptMissing: ['Bu mərhələlərsiz davam et', 'Proceed without these stages'],
  accept: ['Mərhələni qəbul et', 'Accept stage'], pause: ['Fasilə ver', 'Pause'], cancel: ['Ləğv et', 'Cancel'],
  resume: ['Davam et', 'Resume'], output: ['Nəticəni aç', 'Open result'], retry: ['Təkrar başlat', 'Retry'],
  empty: ['Nəticə tapılmadı', 'No results'],
  emptyCampaign: ['Hələ kampaniya yoxdur. Birincisini buradan başladın.', 'No campaigns yet. Start the first one here.'],
  emptySearch: ['Bu axtarışa uyğun nəticə yoxdur.', 'Nothing matches this search.'],
  emptyWork: ['Hələ tapşırıq yoxdur. Yuxarıdan birini göndərin.', 'No tasks yet. Send one from the form above.'],
  emptyArchive: ['Arxiv boşdur. Bitən işlərin sənədləri burada görünəcək.', 'The archive is empty. Finished documents will show up here.'],
  saved: ['Qaralama saxlanıldı', 'Draft saved'],
  offline: ['Ofis serveri ilə əlaqə alınmadı', 'Could not connect to the office server'],
  confirm: ['Bu əməliyyatı yerinə yetirək?', 'Perform this action?'],
  draft: ['Qaralama', 'Draft'], planning: ['Planlaşdırılır', 'Planning'], running: ['İcradadır', 'Running'],
  paused: ['Fasilədədir', 'Paused'], review: ['Təsdiq gözləyir', 'Awaiting approval'], cancelled: ['Ləğv edilib', 'Cancelled'],
  discarded: ['Ləğv edilib', 'Discarded'], done: ['Hazırdır', 'Complete'], partial: ['Yarımçıqdır', 'Partial'],
  error: ['Xəta', 'Failed'], interrupted: ['Kəsilib', 'Interrupted'], merging: ['Birləşdirilir', 'Merging'],
  skipped: ['Buraxılıb', 'Skipped'], accepted: ['Qəbul edilib', 'Accepted'], overdue: ['Vaxtı keçib', 'Overdue'],
  sync: ['Platformadan KPI gətir', 'Import platform KPIs'], source: ['Mənbə', 'Source'],
  start: ['Başlanğıc', 'Start'], end: ['Son', 'End'], sourceScope: ['Platformadakı kampaniyanın adı və ya ID-si', 'Campaign name or ID on the platform'],
  syncHelp: ['Kampaniya seçmisinizsə, platformadakı uyğun kampaniyanı da göstərin.', 'If you selected an office campaign, enter the matching platform campaign.'],
  instagramScope: ['Instagram göstəriciləri bütün hesab üçündür və ofis kampaniyasına bağlanmır.', 'Instagram insights cover the whole account and are imported without a campaign link.'],
  connectionHelp: ['Oxuma icazəli tokenlər bu ofis kompüterində saxlanır. Qoşulmuş mənbədən hesabatı burada gətirə bilərsiniz.', 'Read-only tokens are stored on this office computer. You can import reports from connected sources here.'],
  connected: ['Ayarlar saxlanıb', 'Settings saved'], configured: ['Serverdə konfiqurasiya edilib', 'Configured on server'], unconnected: ['Qoşulmayıb', 'Disconnected'],
  accessToken: ['Giriş tokeni', 'Access token'], keepSecret: ['Mövcud dəyəri saxlamaq üçün boş saxlayın', 'Leave blank to keep the saved value'],
  gaAuthHelp: ['Giriş tokeni və ya üç OAuth sahəsinin hamısı tələb olunur. OAuth sahələri ilə token avtomatik yenilənir.', 'Provide an access token or all three OAuth fields. OAuth credentials renew the token automatically.'],
  dailyImport: ['Son yeddi tam günün hesabatını hər gün gətir', 'Import the last seven complete days daily'],
  saveSource: ['Bağlantını saxla', 'Save connection'], removeSource: ['Bağlantını sil', 'Remove connection'],
  sourceSaved: ['Bağlantı saxlanıldı', 'Connection saved'], sourceRemoved: ['Yerli bağlantı silindi', 'Local connection removed'],
  reportSaved: ['Hesabat saxlanıldı', 'Report saved'], audio: ['Jingle (WAV)', 'Jingle (WAV)'], video: ['Animasiya (WebM)', 'Animation (WebM)'],
  capability: ['İcra rejimi', 'Execution mode'], auto: ['Avtomatik', 'Automatic'], text: ['Mətn', 'Text'],
  computer: ['Fayl və terminal', 'Files and terminal'], research: ['İnternet araşdırması', 'Web research'], demo: ['Demo', 'Demo'],
  logout: ['Çıxış', 'Sign out'],
};
const $ = id => document.getElementById(id);
const t = key => text[key]?.[document.documentElement.lang === 'en' ? 1 : 0] || key;
const day = (daysAgo = 0) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Baku', dateStyle: 'short' }).format(Date.now() - daysAgo * 86400000);
const briefFields = ['name', 'objective', 'audience', 'channels', 'deadline', 'materials'];
const archive = { q: '', rows: [], total: 0 }, campaignList = { q: '', rows: [], total: 0 };
let members = [], editDraft = null, revision = null, readOnly = false;
let savingConnection = false;
const refreshTimers = new Map();

async function read(route) {
  const response = await fetch(route, { cache: 'no-store' });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || `${t('error')} ${response.status}`);
  return { body, total: Number(response.headers.get('x-total-count') || 0) };
}
async function post(route, data) {
  const response = await fetch(route, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || `${t('error')} ${response.status}`);
  return body;
}

function status(target, message, error = false) {
  target.hidden = !message;
  target.textContent = message;
  target.classList.toggle('ops-error', error);
}

function updateSyncScope() {
  const form = $('sourceForm'), instagram = form.elements.provider.value === 'instagram';
  $('scopeField').hidden = instagram;
  form.elements.scope.disabled = instagram;
  form.elements.scope.required = !instagram && Boolean($('kpiFilter').value);
  $('syncHelp').textContent = t(instagram ? 'instagramScope' : 'syncHelp');
}

function renderConnections(sources, changed = '') {
  const container = $('sourceConnections');
  const open = [...container.querySelectorAll('details[open]')].map(item => item.dataset.source);
  const current = $('sourceForm').elements.provider.value;
  const available = sources.filter(source => source.available);
  $('sourceForm').elements.provider.replaceChildren(...available.map(source => new Option(source.label, source.id)));
  if (available.some(source => source.id === current)) $('sourceForm').elements.provider.value = current;
  $('opsSync').hidden = !available.length;
  updateSyncScope();

  const cards = sources.filter(source => !changed || source.id === changed).map(source => {
    const id = esc(source.id), ga = source.id === 'analytics';
    const state = source.available ? (source.saved ? 'connected' : 'configured') : 'unconnected';
    return `<details data-source="${id}"${open.includes(source.id) ? ' open' : ''}>
      <summary id="connection-${id}"><span>${esc(source.label)}</span><span class="ops-source-state">${t(state)}</span></summary>
      <form class="ops-form ops-source-form" data-connection="${id}">
        <div class="ops-source-fields">
          <label><span>${esc(source.accountLabel)}</span><input name="account" inputmode="numeric" maxlength="28" value="${esc(source.account)}" required autocomplete="off"></label>
          <label><span>${t('accessToken')}</span><input type="password" name="token" maxlength="4096" autocomplete="new-password"${!ga && !source.saved ? ' required' : ''}${source.saved ? ` placeholder="${t('keepSecret')}"` : ''}></label>
          ${source.options.map(field => `<label><span>${esc(field.label)}</span><input name="option-${esc(field.name)}" type="${field.secret ? 'password' : 'text'}" value="${esc(field.value)}" maxlength="${field.secret ? 4096 : 120}" autocomplete="${field.secret ? 'new-password' : 'off'}"${field.secret && source.saved ? ` placeholder="${t('keepSecret')}"` : ''}></label>`).join('')}
        </div>
        ${ga ? `<p class="small muted">${t('gaAuthHelp')}</p>` : ''}
        <label class="ops-check"><input type="checkbox" name="daily"${source.daily ? ' checked' : ''}> ${t('dailyImport')}</label>
        <div class="ops-actions"><button class="btn primary" type="submit" value="save">${t('saveSource')}</button>
          ${source.saved ? `<button class="btn" type="submit" value="disconnect" formnovalidate>${t('removeSource')}</button>` : ''}</div>
      </form>
    </details>`;
  }).join('');
  if (changed) {
    const summary = $(`connection-${changed}`);
    if (summary) summary.parentElement.outerHTML = cards;
    $(`connection-${changed}`)?.focus({ preventScroll: true });
  } else container.innerHTML = cards;
}

const button = (action, label = action, attributes = '') => {
  const kind = action === 'approve' || action === 'accept' ? ' primary' : action === 'discard' || action === 'cancel' ? ' danger' : '';
  return `<button type="button" class="btn sm${kind}" data-action="${action}" ${attributes}>${esc(t(label))}</button>`;
};
const stageTitle = (stage, id) => stage?.out || id;
function campaignCard(campaign) {
  const { id, brief, status: state, steps = [], plan = PIPE } = campaign;
  const reviewStep = steps.length - 1;
  return `<details class="ops-entry" data-campaign="${esc(id)}"><summary><span class="ops-summary"><b>${esc(campaign.name)}</b>
    <span class="ops-progress"><progress value="${steps.length}" max="${campaign.total}" aria-label="${t('stages')}"></progress>${steps.length}/${campaign.total}</span><small>${t(state)}</small></span></summary>
    ${brief ? `<dl>${briefFields.slice(1).filter(key => brief[key]).map(key =>
      `<dt class="ops-meta">${t(key)}</dt><dd>${esc(brief[key])}${key === 'deadline' && brief[key] < day() && !['done', 'cancelled', 'partial'].includes(state) ? ` · ${t('overdue')}` : ''}</dd>`).join('')}</dl>` : ''}
    ${campaign.error ? `<p class="ops-error">${esc(campaign.error)}</p>` : ''}
    ${campaign.missing?.length ? `<p>${campaign.missing.map(item => esc(item.deliverable)).join(', ')}</p>
      <label class="ops-check"><input type="checkbox" data-missing> ${t('acceptMissing')}</label>` : ''}
    <div class="ops-actions">
      ${campaign.file ? fileLink(campaign.file, campaign.name, t('output')) : ''}
      ${readOnly ? '' : state === 'draft' ? `${button('edit')}${button('approve')}${button('discard')}` : ''}
      ${!readOnly && state === 'running' ? button('pause') : ''}
      ${!readOnly && ['paused', 'interrupted', 'error'].includes(state) ? button('resume') : ''}
      ${!readOnly && state === 'review' ? button('accept', 'accept', `data-step="${reviewStep}"`) : ''}
      ${!readOnly && ['running', 'paused', 'review', 'interrupted', 'error'].includes(state) ? button('cancel') : ''}
    </div>
    ${steps.map((step, index) => `<div class="ops-line"><span>${index + 1}. ${esc(stageTitle(plan[index], step.agentId))} · ${step.skipped ? t('skipped') : step.review ? t('accepted') : t('done')}</span>
      <span class="ops-actions">${step.file ? fileLink(step.file, stageTitle(plan[index], step.agentId), t('output')) : ''}
      ${step.asset?.kind === 'audio' ? `<a href="/api/campaign/asset?${esc(new URLSearchParams({ id, step: index }))}" download>${t('audio')}${step.asset.demo ? ' · Demo' : ''}</a>` : ''}
      ${step.asset?.kind === 'motion' ? button('video', 'video', `data-step="${index}"`) : ''}
      ${!readOnly && step.file && ['review', 'paused', 'done', 'partial', 'error', 'interrupted'].includes(state) ? button('revise', 'revise', `data-step="${index}"`) : ''}</span></div>`).join('')}
  </details>`;
}

async function loadCampaigns(append = false) {
  const params = new URLSearchParams({ q: campaignList.q, offset: append ? campaignList.rows.length : 0 });
  const old = new Map([...$('campaigns').querySelectorAll('details[open]')].map(item => [item.dataset.campaign, !!item.querySelector('[data-missing]')?.checked]));
  const active = document.activeElement;
  const focusedCard = $('campaigns').contains(active) ? active.closest('details')?.dataset.campaign : null;
  const { body, total } = await read('/api/campaigns?' + params);
  campaignList.rows = append ? campaignList.rows.concat(body) : body;
  campaignList.total = total;
  const noCampaigns = !campaignList.q && campaignList.rows.length === 0;
  $('campaignSearch').hidden = noCampaigns;
  $('newCampaign').hidden = readOnly || noCampaigns;
  $('campaigns').innerHTML = campaignList.rows.map(campaignCard).join('') || (campaignList.q
    ? `<p class="ops-empty">${t('emptySearch')}</p>`
    : `<div class="ops-empty"><p>${t('emptyCampaign')}</p>${readOnly ? '' : `<button type="button" class="btn primary" id="emptyCampaign">${t('newCampaign')}</button>`}</div>`);
  $('emptyCampaign')?.addEventListener('click', () => $('newCampaign').click());
  for (const [id, marked] of old) {
    const item = $('campaigns').querySelector(`[data-campaign="${CSS.escape(id)}"]`);
    if (!item) continue;
    item.open = true;
    const checkbox = item.querySelector('[data-missing]');
    if (checkbox) checkbox.checked = marked;
    if (id === focusedCard) {
      const same = active.dataset.action && [...item.querySelectorAll('[data-action]')]
        .find(button => button.dataset.action === active.dataset.action && button.dataset.step === active.dataset.step);
      (same || (active.matches('[data-missing]') && checkbox) || item.querySelector('summary')).focus({ preventScroll: true });
    }
  }
  $('moreCampaigns').hidden = campaignList.rows.length >= total;
}

function editCampaign(draft, trigger) {
  editDraft = draft;
  const form = $('editForm');
  form.reset();
  form.elements.deadline.min = day();
  form.elements.deadline.value = day();
  for (const key of briefFields) if (draft?.brief?.[key]) form.elements[key].value = draft.brief[key];
  form.elements.review.checked = !!draft?.pauseForReview;
  $('editPlan').innerHTML = PIPE.map(stage => {
    const assignment = draft?.plan.find(item => item.key === stage.id);
    const selected = assignment?.id || stage.id;
    const candidates = [...new Set([selected, ...members.filter(member => member.hired).map(member => member.id)])];
    const checked = draft ? !!assignment : members.some(member => member.id === selected && member.hired);
    return `<div class="ops-plan"><label class="ops-check"><input type="checkbox" data-plan="${esc(stage.id)}" ${checked ? 'checked' : ''}> ${esc(stage.out)}</label>
      <select data-assigned="${esc(stage.id)}" aria-label="${esc(stage.out)} · ${t('assignee')}">${candidates.map(id =>
        `<option value="${esc(id)}" ${id === selected ? 'selected' : ''}>${esc(members.find(member => member.id === id)?.name || id)}</option>`).join('')}</select></div>`;
  }).join('');
  status($('editError'), '');
  openDialog($('editCampaign'), trigger);
}

async function loadArchive(append = false) {
  const params = new URLSearchParams({ q: archive.q, limit: 20, offset: append ? archive.rows.length : 0 });
  const { body, total } = await read('/api/outputs?' + params);
  archive.rows = append ? archive.rows.concat(body) : body;
  archive.total = total;
  $('archiveItems').innerHTML = archive.rows.map(item =>
    `<div class="ops-line"><span>${esc(item.name || item.f.split(/[/\\]/).at(-1))}${item.status ? ` · ${t(item.status)}` : ''}</span>${fileLink(item.f, item.name || item.f, t('output'))}</div>`
  ).join('') || `<p class="ops-empty">${archive.q ? t('emptySearch') : t('emptyArchive')}</p>`;
  $('moreArchive').hidden = archive.rows.length >= total;
}

async function loadWork() {
  const [{ body: jobs }, { body: teams }] = await Promise.all([read('/api/tasks'), read('/api/teams')]);
  const lines = jobs.filter(job => !job.team).slice(0, 12).map(job =>
    `<div class="ops-line"><span>${esc(job.text)} · ${t(job.status)}${job.execution ? ` · ${esc(job.execution.provider || '')} ${t(job.execution.mode)}` : ''}${job.error ? ` · ${esc(job.error)}` : ''}</span>
      ${job.file ? fileLink(job.file, job.text, t('output')) : ''}
      ${!readOnly && !job.retryId && ['error', 'interrupted'].includes(job.status) ? button('retry-task', 'retry', `data-id="${esc(job.id)}"`) : ''}</div>`);
  for (const team of teams) {
    lines.push(`<details class="ops-entry"><summary>${esc(team.text)} · ${t(team.status)}</summary>
      ${team.parts.map(part => `<p>${esc(part.task)} · ${t(part.status)} ${esc(part.error || '')}</p>`).join('')}
      ${team.file ? fileLink(team.file, team.text, t('output')) : ''}
      ${!readOnly && ['partial', 'error', 'interrupted'].includes(team.status) ? button('retry-team', 'retry', `data-id="${esc(team.id)}"`) : ''}</details>`);
  }
  $('workItems').innerHTML = lines.join('') || `<p class="ops-empty">${t('emptyWork')}</p>`;
}

function refresh() {
  return Promise.all(readOnly ? [loadCampaigns()] : [loadCampaigns(), loadWork(), loadArchive()])
    .catch(error => status($('opsMessage'), error.message, true));
}

function showPage() {
  const allowed = readOnly ? ['campaigns', 'insights'] : ['routine', 'campaigns', 'work', 'insights', 'archive'];
  const target = location.hash.slice(1);
  const page = allowed.includes(target) ? target : 'campaigns';
  for (const link of document.querySelectorAll('[data-ops-page]')) {
    link.hidden = !allowed.includes(link.dataset.opsPage);
    if (link.dataset.opsPage === page) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  for (const section of document.querySelectorAll('[data-ops-section]')) section.hidden = section.dataset.opsSection !== page;
  if (page === 'insights') refreshKpi().catch(() => {});
}

function scheduleRefresh(area, load) {
  clearTimeout(refreshTimers.get(area));
  refreshTimers.set(area, setTimeout(() => {
    load().catch(error => status($('opsMessage'), error.message, true));
  }, 350));
}

document.querySelectorAll('dialog').forEach(initDialog);
$('opsKpi').innerHTML = kpiPanel;
wireKpiPanel(undefined, { analysis: true });
$('newCampaign').onclick = event => editCampaign(null, event.currentTarget);
$('campaignSearch').onsubmit = event => { event.preventDefault(); campaignList.q = event.target.elements.q.value; refresh(); };
$('archiveSearch').onsubmit = event => { event.preventDefault(); archive.q = event.target.elements.q.value; refresh(); };
$('moreCampaigns').onclick = () => loadCampaigns(true).catch(error => status($('opsMessage'), error.message, true));
$('moreArchive').onclick = () => loadArchive(true).catch(error => status($('opsMessage'), error.message, true));
$('editForm').onsubmit = async event => {
  event.preventDefault();
  const form = event.currentTarget, submit = form.querySelector('[type=submit]');
  const brief = Object.fromEntries(briefFields.map(key => [key, form.elements[key].value]));
  const plan = [...form.querySelectorAll('[data-plan]:checked')].map(input => ({
    key: input.dataset.plan, agentId: form.querySelector(`[data-assigned="${CSS.escape(input.dataset.plan)}"]`).value,
  }));
  submit.disabled = true;
  try {
    const saved = await live.saveCampaign(brief, editDraft, { plan, pauseForReview: form.elements.review.checked });
    $('editCampaign').close();
    status($('opsMessage'), t('saved'));
    await loadCampaigns();
    const details = $('campaigns').querySelector(`[data-campaign="${CSS.escape(saved.id)}"]`);
    if (details) { details.open = true; details.querySelector('summary').focus(); }
  } catch (error) { status($('editError'), error.message, true); }
  finally { submit.disabled = false; }
};
$('campaigns').onclick = async event => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const card = button.closest('[data-campaign]');
  const campaign = campaignList.rows.find(item => item.id === card.dataset.campaign);
  const action = button.dataset.action, step = Number(button.dataset.step);
  if (action === 'edit') return editCampaign(campaign, button);
  if (action === 'video') {
    button.disabled = true;
    try { await downloadCampaignVideo('/api/campaign/asset?' + new URLSearchParams({ id: campaign.id, step }), 'kampaniya-' + campaign.id); }
    catch (error) { status($('opsMessage'), error.message, true); }
    finally { button.disabled = false; }
    return;
  }
  if (action === 'revise') {
    revision = { id: campaign.id, step };
    $('revisionForm').reset();
    status($('revisionError'), '');
    openDialog($('reviseStage'), button);
    return;
  }
  if (['cancel', 'discard'].includes(action) && !window.confirm(t('confirm'))) return;
  button.disabled = true;
  try {
    if (action === 'approve') {
      const accepted = card.querySelector('[data-missing]')?.checked ? campaign.missing.map(item => item.stage) : [];
      await live.approveCampaign(campaign, accepted);
    } else if (action === 'discard') await live.discardCampaign(campaign);
    else if (action === 'resume') await live.resume(campaign.id);
    else await live.controlCampaign(campaign.id, action, { step });
    await loadCampaigns();
  } catch (error) { status($('opsMessage'), error.message, true); }
  finally { button.disabled = false; }
};
$('revisionForm').onsubmit = async event => {
  event.preventDefault();
  const submit = event.currentTarget.querySelector('button');
  submit.disabled = true;
  try {
    await live.controlCampaign(revision.id, 'revise', { step: revision.step, note: event.currentTarget.elements.note.value });
    $('reviseStage').close();
    await loadCampaigns();
  } catch (error) { status($('revisionError'), error.message, true); }
  finally { submit.disabled = false; }
};
$('newTask').onsubmit = async event => {
  event.preventDefault();
  try {
    const form = event.currentTarget;
    await live.task(form.elements.agentId.value, form.elements.text.value, false, form.elements.capability.value);
    form.elements.text.value = '';
    await loadWork();
  } catch (error) { status($('opsMessage'), error.message, true); }
};
$('workItems').onclick = async event => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  button.disabled = true;
  try {
    await post(button.dataset.action === 'retry-task' ? '/api/task/retry' : '/api/team/retry', { id: button.dataset.id });
    await loadWork();
  } catch (error) { status($('opsMessage'), error.message, true); }
  finally { button.disabled = false; }
};
$('sourceForm').onsubmit = async event => {
  event.preventDefault();
  const form = event.currentTarget, submit = form.querySelector('button');
  submit.disabled = true;
  status($('syncStatus'), '');
  try {
    const data = Object.fromEntries(new FormData(form));
    const filter = $('kpiFilter');
    const { report } = await live.syncKpi({ ...data, campaignId: data.provider === 'instagram' ? '' : filter.value });
    if (data.provider === 'instagram') filter.value = '';
    updateSyncScope();
    await refreshKpi({ reportId: report?.id });
    status($('syncStatus'), t('reportSaved'));
  } catch (error) { status($('syncStatus'), error.message, true); }
  finally { submit.disabled = false; }
};
$('sourceForm').elements.provider.onchange = updateSyncScope;
$('kpiFilter').addEventListener('change', updateSyncScope);
$('sourceConnections').onsubmit = async event => {
  event.preventDefault();
  if (savingConnection) return;
  const form = event.target, provider = form.dataset.connection;
  const action = event.submitter?.value || 'save';
  if (action === 'disconnect' && !window.confirm(t('removeSource') + '?')) return;
  const fields = new FormData(form);
  const options = Object.fromEntries([...fields].filter(([name]) => name.startsWith('option-')).map(([name, value]) => [name.slice(7), value]));
  savingConnection = true;
  const buttons = [...$('sourceConnections').querySelectorAll('button')];
  buttons.forEach(button => { button.disabled = true; });
  status($('connectionStatus'), '');
  try {
    const { sources } = await post('/api/kpi/sources', action === 'disconnect' ? { action, provider }
      : { action, provider, account: fields.get('account'), token: fields.get('token'), daily: fields.has('daily'), options });
    renderConnections(sources, provider);
    status($('connectionStatus'), t(action === 'disconnect' ? 'sourceRemoved' : 'sourceSaved'));
  } catch (error) { status($('connectionStatus'), error.message, true); }
  finally { savingConnection = false; buttons.forEach(button => { button.disabled = false; }); }
};
$('opsLogout').onclick = async () => {
  try { await post('/api/logout', {}); location.replace('/giris.html'); }
  catch (error) { status($('opsMessage'), error.message, true); }
};
live.sub('campaign', event => {
  if (event.phase === 'delta') return;
  scheduleRefresh('campaigns', loadCampaigns);
  if (!readOnly && ['done', 'partial'].includes(event.phase)) scheduleRefresh('archive', loadArchive);
});
live.sub('job', event => {
  if (readOnly || event.phase === 'delta') return;
  scheduleRefresh('work', loadWork);
  if (event.phase === 'done') scheduleRefresh('archive', loadArchive);
});
live.sub('team', () => { if (!readOnly) scheduleRefresh('work', loadWork); });

try {
  const [{ body: health }, { body: setup }] = await Promise.all([read('/api/health'), read('/api/setup')]);
  const lang = setup.lang === 'en' ? 'en' : 'az';
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-text]').forEach(element => { element.textContent = t(element.dataset.text); });
  $('companyName').textContent = setup.company;
  $('opsMonogram').textContent = setup.company.trim().charAt(0).toLocaleUpperCase('az') || 'M';
  document.title = `${t('title')} · ${setup.company}`;
  members = setup.team;
  readOnly = health.role === 'viewer';
  $('opsSettings').hidden = health.remote;
  $('opsLogout').hidden = !health.remote;
  for (const id of ['newCampaign', 'opsScene']) $(id).hidden = readOnly;
  window.addEventListener('hashchange', showPage);
  showPage();
  $('taskAssignee').replaceChildren(...members.filter(member => member.hired).map(member => new Option(member.name, member.id)));
  if (!health.remote && !readOnly) {
    $('sourceForm').elements.start.value = day(7);
    $('sourceForm').elements.end.value = day(1);
    $('opsConnections').hidden = false;
    try {
      const { body: { sources } } = await read('/api/kpi/sources');
      renderConnections(sources);
    } catch (error) { status($('connectionStatus'), error.message, true); }
  }
  await live.init();
  const refreshLife = readOnly ? () => {} : mountLifePanel($('opsLife'), { names: id => members.find(member => member.id === id)?.name });
  await Promise.all([refresh(), refreshKpi(), refreshLife()]);
} catch (error) {
  status($('opsMessage'), readOnly ? error.message : `${t('offline')}. ${error.message}`, true);
}

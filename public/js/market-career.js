import { live } from '../live.js';
import { DEPTS } from '../team.js';
import { esc, icon, initDialog, openDialog, confirmDialog } from './util.js';
import { officeText as l, officeLocale } from './locale.js';

const endpoint = '/api/market/career';
const departments = { lead: 'Strategy', creative: 'Design', content: 'Content', perf: 'Analytics', sound: 'Audio' };
const areaName = key => l(DEPTS[key]?.name || '', departments[key] || '');
const signals = key => ({
  returns: l('Son işləri bir neçə dəfə geri qaytarılıb.', 'Several recent submissions were returned.'),
  unreviewed: l('Bir neçə hazır işi qiymət gözləyir.', 'Several completed assignments are awaiting review.'),
  strain: l('Son dövrdə işdən narazılığı artıb.', 'Dissatisfaction with work has built up.'),
})[key] || '';
const skillNames = () => ({
  strategy: l('Strategiya', 'Strategy'), brand: l('Brendinq', 'Branding'), design: l('Dizayn', 'Design'), video: l('Video', 'Video'),
  copy: l('Mətn', 'Copywriting'), social: l('Sosial media', 'Social media'), measurement: l('Ölçmə', 'Measurement'),
  acquisition: l('SEO və analitika', 'SEO and analytics'), crm: 'CRM', audio: l('Səs', 'Audio'),
});
const nf = options => new Intl.NumberFormat(officeLocale() === 'en' ? 'en-US' : 'az-AZ', options);
const azn = value => nf({ style: 'currency', currency: 'AZN', maximumFractionDigits: 0 }).format(value);
const dollars = value => nf({ style: 'currency', currency: 'USD', minimumFractionDigits: 3, maximumFractionDigits: 5 }).format(value);
const readyCost = usage => usage?.calls >= 2 && usage.pricedCalls === usage.calls && Number.isFinite(usage.averageUsd);

function costLine(usage, siblings) {
  if (!usage?.calls) return l('30 günlük token ölçüsü yoxdur.', '30-day token usage is unavailable.');
  const tokens = usage.tokenCalls ? l(
    ` · ${nf().format(usage.inputTokens || 0)} giriş, ${nf().format(usage.outputTokens || 0)} çıxış tokeni`,
    ` · ${nf().format(usage.inputTokens || 0)} input and ${nf().format(usage.outputTokens || 0)} output tokens`,
  ) : '';
  if (!readyCost(usage)) return l(
    `30 gün · qiyməti məlum olan çağırışlar ${usage.pricedCalls}/${usage.calls}`,
    `30 days · priced calls ${usage.pricedCalls}/${usage.calls}`,
  ) + tokens;
  const other = siblings.filter(readyCost).filter(row => row !== usage);
  const lower = other.some(row => row.averageUsd > usage.averageUsd) && other.every(row => row.averageUsd >= usage.averageUsd);
  const marker = lower ? l(' · şöbədə aşağı müşahidə olunan xərc', ' · lowest observed cost in department') : '';
  return l(`30 gün · orta ${dollars(usage.averageUsd)} / çağırış`, `30 days · ${dollars(usage.averageUsd)} average per call`) + tokens + marker;
}

function applicantCard(agent, seekers) {
  const labels = skillNames();
  const badges = (agent.passport?.capabilities || []).map(skill => {
    const label = labels[skill.id];
    return label ? `<li>${esc(label)} · ${esc(skill.level)}/5</li>` : '';
  }).join('');
  const department = seekers.filter(row => row.area === agent.area).map(row => row.usage);
  return `<article class="career-card">
    <header><div><strong>${esc(agent.name)}</strong><p>${esc(agent.role)}</p></div><small>${esc(azn(agent.monthlyAzn))}${l('/ay', '/mo')}</small></header>
    <p>${esc(signals(agent.signal))}</p>
    ${badges ? `<ul class="career-chips" aria-label="${l('Bacarıq pasportu', 'Skill passport')}">${badges}</ul>` : ''}
    <small>${esc(costLine(agent.usage, department))}</small>
    <button class="btn sm" type="button" data-career-action="retain" data-agent="${esc(agent.id)}">${l('Qalmasını müzakirə et', 'Discuss staying')}</button>
  </article>`;
}

function vacancyCard(vacancy, applicants) {
  return `<article class="career-card">
    <header><div><strong>${esc(vacancy.title)}</strong><p>${esc(areaName(vacancy.area))}</p></div>
      <button class="btn sm" type="button" data-career-action="close" data-vacancy="${esc(vacancy.id)}"
        aria-label="${l('Vakansiyanı bağla', 'Close vacancy')}: ${esc(vacancy.title)}">${l('Bağla', 'Close')}</button></header>
    <p>${esc(azn(vacancy.monthlyAzn))}${l('/ay · ', '/mo · ')}${l('Lisenziya', 'License')} ${esc(azn(vacancy.licenseAzn))}</p>
    <div class="career-applications">${applicants.length ? applicants.map(agent => `<div><span>${esc(agent.name)}</span>
      <button class="btn sm primary" type="button" data-career-action="settle" data-agent="${esc(agent.id)}" data-vacancy="${esc(vacancy.id)}">
        ${l('Sınaq sövdələşməsi', 'Simulate deal')}</button></div>`).join('') : `<p>${l('Hələ uyğun müraciət yoxdur.', 'No matching applications yet.')}</p>`}</div>
  </article>`;
}

export function mountCareerMarket(opener, request) {
  if (!opener) return;
  const dialog = document.createElement('dialog');
  dialog.id = 'career-market';
  dialog.className = 'dlg';
  dialog.setAttribute('aria-labelledby', 'careerH');
  dialog.innerHTML = `
    <div class="hd"><h3 id="careerH">${l('İş birjası', 'Job market')}</h3>
      <button class="iconbtn" data-close type="button" aria-label="${l('Bağla', 'Close')}">${icon('x')}</button></div>
    <div class="bd">
      <p class="career-intro">${l('Yerli bazar · maaşlar və sövdələşmələr simulyasiyadır.', 'Local market · salaries and deals are simulated.')}</p>
      <div class="career-layout">
        <section aria-labelledby="careerVacancies">
          <h4 id="careerVacancies" tabindex="-1">${l('Vakansiyalar', 'Vacancies')}</h4>
          <details class="career-create">
            <summary>${l('Vakansiya yarat', 'Create a vacancy')}</summary>
            <form class="career-form">
              <label>${l('Vəzifə adı', 'Job title')}<input name="title" required minlength="3" maxlength="60"></label>
              <label>${l('Şöbə', 'Department')}<select name="area">${Object.keys(DEPTS).map(key => `<option value="${key}">${esc(areaName(key))}</option>`).join('')}</select></label>
              <label>${l('Aylıq maaş · AZN', 'Monthly salary · AZN')}<input name="monthlyAzn" type="number" min="100" max="25000" step="1" inputmode="numeric" required></label>
              <label>${l('Lisenziya qiyməti · AZN', 'License price · AZN')}<input name="licenseAzn" type="number" min="0" max="100000" step="1" inputmode="numeric" value="0" required></label>
              <button class="btn primary" type="submit">${l('Vakansiyanı aç', 'Post vacancy')}</button>
            </form>
          </details>
          <div data-career-vacancies></div>
        </section>
        <section aria-labelledby="careerSeekers">
          <h4 id="careerSeekers" tabindex="-1">${l('İş axtaranlar', 'Seeking work')}</h4>
          <div data-career-seekers></div>
        </section>
      </div>
      <section data-career-deals hidden aria-labelledby="careerDeals">
        <h4 id="careerDeals" tabindex="-1">${l('Sınaq sövdələşmələri', 'Simulated deals')}</h4>
        <div data-career-deal-list></div>
      </section>
      <p role="status" data-career-status></p>
    </div>`;
  document.body.append(dialog);
  initDialog(dialog);

  const find = selector => dialog.querySelector(selector);
  const results = {
    seekers: find('[data-career-seekers]'), vacancies: find('[data-career-vacancies]'),
    deals: find('[data-career-deals]'), dealList: find('[data-career-deal-list]'),
  };
  const form = find('.career-form');
  const message = find('[data-career-status]');
  let state = null, busy = false, requestNo = 0, refreshLater = false;

  function render() {
    if (!state) return;
    const { seekers = [], vacancies = [], applications = [], deals = [] } = state;
    const active = document.activeElement?.dataset;
    const agentMap = new Map(seekers.map(person => [person.id, person]));
    results.seekers.innerHTML = seekers.length
      ? seekers.map(agent => applicantCard(agent, seekers)).join('')
      : `<p class="career-empty">${l('Hazırda iş axtaran əməkdaş yoxdur.', 'No employees are seeking work right now.')}</p>`;
    results.vacancies.innerHTML = vacancies.length ? vacancies.map(vacancy => {
      const applicants = applications.filter(row => row.vacancyId === vacancy.id).map(row => agentMap.get(row.agentId)).filter(Boolean);
      return vacancyCard(vacancy, applicants);
    }).join('') : `<p class="career-empty">${l('Açıq vakansiya yoxdur.', 'No open vacancies.')}</p>`;
    results.deals.hidden = !deals.length;
    results.dealList.innerHTML = deals.map(deal => `<article class="career-card">
      <header><div><strong>${esc(deal.title)}</strong><p>${esc(deal.agentName)} · ${esc(azn(deal.monthlyAzn))}${l('/ay', '/mo')} ·
        ${l('Lisenziya', 'License')} ${esc(azn(deal.licenseAzn))}</p></div></header>
      <a class="btn sm" href="${endpoint}/passport?id=${encodeURIComponent(deal.id)}" download>${l('Bacarıq pasportunu endir', 'Download skill passport')}</a>
    </article>`).join('');
    if (!active?.careerAction) return;
    const selector = `[data-career-action="${CSS.escape(active.careerAction)}"]`
      + (active.agent ? `[data-agent="${CSS.escape(active.agent)}"]` : '')
      + (active.vacancy ? `[data-vacancy="${CSS.escape(active.vacancy)}"]` : '');
    (find(selector) || find(active.careerAction === 'retain' ? '#careerSeekers' : '#careerVacancies')).focus({ preventScroll: true });
  }

  async function load() {
    if (!dialog.open) return;
    if (busy) { refreshLater = true; return; }
    const id = ++requestNo;
    try {
      const next = await request(endpoint);
      if (id !== requestNo || !dialog.open) return;
      state = next;
      message.textContent = '';
      render();
    } catch (error) { if (id === requestNo && dialog.open) message.textContent = error.message; }
  }

  async function update(input, item) {
    if (busy) return;
    busy = true;
    ++requestNo;
    message.textContent = l('Saxlanır…', 'Saving…');
    item.disabled = true;
    try {
      state = await request(endpoint, input);
      message.textContent = l('Dəyişiklik saxlandı.', 'Changes saved.');
      if (input.action === 'create') { form.reset(); find('.career-create').open = false; find('#careerVacancies').focus(); }
      item.disabled = false;
      render();
    } catch (error) { message.textContent = error.message; }
    finally {
      busy = false;
      item.disabled = false;
      if (refreshLater) { refreshLater = false; load(); }
    }
  }

  form.onsubmit = event => {
    event.preventDefault();
    const data = new FormData(form);
    update({ action: 'create', title: data.get('title'), area: data.get('area'),
      monthlyAzn: Number(data.get('monthlyAzn')), licenseAzn: Number(data.get('licenseAzn')) }, form.querySelector('button'));
  };
  dialog.addEventListener('click', async event => {
    const button = event.target.closest('[data-career-action]');
    if (!button || busy) return;
    const { careerAction: action, agent: agentId, vacancy: vacancyId } = button.dataset;
    if (action === 'settle' && !await confirmDialog({
      title: l('Sınaq sövdələşməsini tamamla', 'Complete the simulated deal'),
      text: l('Vakansiya bağlanacaq və bacarıq pasportu yaranacaq.',
        'The vacancy will close and a skill passport will be created.'),
      ok: l('Sövdələşməni simulyasiya et', 'Simulate the deal'), cancel: l('Geri', 'Back'),
    })) return;
    update({ action, agentId, vacancyId }, button);
  });
  opener.addEventListener('click', () => {
    openDialog(dialog, opener);
    message.textContent = l('Birja açılır…', 'Loading the market…');
    load();
  });
  live.sub('market-career', load);
  live.sub('staff', event => { if (['hire', 'fire', 'kept'].includes(event.phase)) load(); });
  live.sub('hello', load);
}

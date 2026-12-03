import { live } from '../live.js';
import { esc, icon } from './util.js';
import { officeLocale, officeText as l } from './locale.js';

function externalSource(source) {
  try {
    const url = new URL(source?.url);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    return { url: url.href, label: source.title || url.hostname };
  } catch { return null; }
}

export function inquirySources(sources) {
  const links = (Array.isArray(sources) ? sources : []).slice(0, 6).map(externalSource).filter(Boolean);
  return links.length ? `<ul class="inquiry-sources" aria-label="${l('Oxunmuş mənbələr', 'Sources consulted')}">${links.map(source =>
    `<li><a href="${esc(source.url)}" target="_blank" rel="noopener noreferrer">${esc(source.label)} ${icon('external', 12)}</a></li>`
  ).join('')}</ul>` : '';
}

function dateLabel(timestamp) {
  return Number.isFinite(timestamp) ? new Intl.DateTimeFormat(officeLocale() === 'en' ? 'en-GB' : 'az-AZ', {
    timeZone: 'Asia/Baku', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).format(timestamp) : '';
}

function detailsContent(row) {
  const notes = [
    [l('Agentin sualı', 'Agent’s question'), row.question],
    [l('Tapıntı', 'Finding'), row.finding],
    [l('Öz mövqeyi', 'Own take'), row.opinion],
    [l('Davam etmək istədiyi mövzu', 'Next question'), row.followUp],
  ].filter(([, value]) => value);
  const mode = row.mode === 'live' ? l('Canlı araşdırma', 'Live research') : l('Demo qeydi', 'Demo entry');
  const shared = Number.isFinite(row.publishedAt)
    ? `<a class="inquiry-share" href="/sosial.html${/^[\w-]{1,64}$/.test(row.postId || '') ? '#post-' + row.postId : ''}">${l('Ulduzgram-da paylaşılıb', 'Shared on Ulduzgram')} ${icon('external', 12)}</a>` : '';
  return `<p class="inquiry-meta">${esc([mode, dateLabel(row.at)].filter(Boolean).join(' · '))}</p>
    <dl class="inquiry-notes">${notes.map(([label, value]) => `<dt>${label}</dt><dd>${esc(value)}</dd>`).join('')}</dl>
    ${inquirySources(row.sources)}${shared}`;
}

export function mountInquiryPane(host, agentId, request) {
  host.classList.add('inquiry-pane');
  host.innerHTML = `<h3>${l('Müstəqil araşdırmalar', 'Independent research')}</h3>
    <p class="inquiry-state" data-inquiry-access></p>
    <button type="button" class="btn primary" data-inquiry-run disabled>${icon('search', 16)}${l('Özü araşdırsın', 'Let the agent research')}</button>
    <p class="inquiry-state" data-inquiry-message role="status"></p>
    <div data-inquiry-records></div>`;
  const button = host.querySelector('[data-inquiry-run]'), access = host.querySelector('[data-inquiry-access]');
  const message = host.querySelector('[data-inquiry-message]'), records = host.querySelector('[data-inquiry-records]');
  let state = null, eligible = null, requestCount = 0, sending = false, contentKey = '';

  function updateAction() {
    const mode = state?.mode, enabled = state?.config?.research;
    button.disabled = sending || !live.on || !!live.remote || eligible !== true || !state?.available?.research || !enabled || state.running
      || (mode === 'live' && (!state.config.enabled || state.shift === 'after-hours'));
    access.textContent = !live.on ? l('Ofis serverinə qoşulun.', 'Connect to the office server.')
      : !state ? l('Veb bağlantısı yoxlanır…', 'Checking web access…')
      : !eligible && mode === 'mock' ? l('Bu agent üçün nümunə araşdırması bağlıdır.', 'Sample research is disabled for this agent.')
      : mode === 'mock' ? l('Demo rejimi · nümunə araşdırması', 'Demo mode · sample research')
      : !eligible ? l('Bu agent üçün Claude bağlantısını və veb icazəsini yoxlayın.', 'Check this agent’s Claude connection and web permissions.')
      : !enabled || !state.config.enabled ? l('Növbə ayarlarından müstəqil araşdırmanı aktiv edin.', 'Enable independent research in the office routine.')
      : state.shift === 'after-hours' ? l('Növbədən kənar. Gecə növbəsini aktiv etmək olar.', 'Outside the working shift. The overnight shift can be enabled.')
      : l('Agent mövzunu özü seçir və açıq mənbələri oxuyur.', 'The agent chooses a question and reads public sources.');
  }

  async function refresh() {
    const revision = ++requestCount;
    updateAction();
    if (!live.on) return;
    try {
      const [log, routine] = await Promise.all([
        request('/api/agent/inquiry?' + new URLSearchParams({ id: agentId })),
        request('/api/office-life'),
      ]);
      if (revision !== requestCount || !host.isConnected) return;
      state = routine;
      eligible = log.available;
      const history = Array.isArray(log.history) ? log.history : [];
      const rows = log.current ? [log.current, ...history.filter(row => row.id !== log.current.id)] : history;
      const signature = JSON.stringify(rows);
      if (signature !== contentKey) {
        contentKey = signature;
        records.innerHTML = rows.length ? rows.map((row, i) => i === 0
          ? `<article class="inquiry-record"><h4>${esc(row.topic || row.question)}</h4>${detailsContent(row)}</article>`
          : `<details class="inquiry-record"><summary>${esc(row.topic || row.question)}</summary>${detailsContent(row)}</details>`).join('')
          : `<p class="empty">${l('Bu agentin hələ araşdırma qeydi yoxdur.', 'This agent has no research entries yet.')}</p>`;
      }
      updateAction();
      const activity = routine.activities?.[agentId];
      if (activity?.kind === 'research' && activity.status === 'running') message.textContent = l('Araşdırır…', 'Researching…');
      else if (activity?.kind === 'research' && activity.status === 'error') message.textContent = activity.detail || l('Araşdırma tamamlanmadı.', 'Research did not finish.');
      else if (!sending) message.textContent = '';
    } catch {
      if (revision === requestCount && host.isConnected) message.textContent = l('Araşdırma qeydləri açılmadı.', 'Could not load the research history.');
    }
  }

  button.onclick = async () => {
    sending = true;
    updateAction();
    try {
      state = await request('/api/office-life', { action: 'run', kind: 'research', agentId });
      message.textContent = l('Araşdırır…', 'Researching…');
    } catch (error) {
      message.textContent = error.message;
    } finally {
      sending = false;
      updateAction();
    }
  };
  return refresh;
}

import { live } from '../live.js';
import { JOURNAL, onJournal } from './monitors.js';
import { esc, icon, initDialog, openDialog } from './util.js';
import { officeText as l } from './locale.js';
import { workspaceRequest } from './life-panel.js';

const pcUrl = id => '/api/pc?' + new URLSearchParams({ id });
const fileUrl = (id, f) => '/api/pc/file?' + new URLSearchParams({ id, f });
const fileName = file => file.split('/').filter(Boolean).at(-1);
const fileSize = n => n >= 1024 ? (n / 1024).toFixed(1) + ' KB' : n + ' B';
const status = pc => pc.busy ? l('İşləyir', 'Working') : l('Hazırdır', 'Ready');
const engine = pc => pc.mode === 'mock' ? 'Demo' : ({ claude: 'Claude', codex: 'ChatGPT', gemini: 'Gemini' })[pc.busy?.engine] || l('Şəxsi iş sahəsi', 'Personal workspace');
const lines = list => list.slice(-80).map(row => `<span class="${esc(row.kind)}">${esc(row.text)}</span>`).join('\n');
const noLog = () => `<span class="note">${l('Fəaliyyət hələ qeydə alınmayıb.', 'There is no recorded activity yet.')}</span>`;

function button(label, symbol, attrs = '', style = '') {
  return `<button type="button" class="btn ${style}" ${attrs}>${icon(symbol, 16)}<span>${label}</span></button>`;
}

export async function paintComputer(host, agent, { open, channels }) {
  host.innerHTML = `<p class="empty" role="status">${l('Kompüter açılır…', 'Opening workspace…')}</p>`;
  if (!live.on) {
    host.firstElementChild.textContent = l('Kompüter ofis serveri ilə açılır.', 'Connect to the office server to open the workspace.');
    return;
  }
  try {
    const pc = await workspaceRequest(pcUrl(agent.id));
    if (!host.isConnected) return;
    JOURNAL[agent.id] = pc.log;
    host.innerHTML = `<div class="pc-summary">
      <div class="pc-summary-icon">${icon('monitor', 22)}</div>
      <div><h3>${l('Şəxsi kompüter', 'Personal computer')}</h3><p>${status(pc)} · ${engine(pc)}</p></div></div>
      <p class="small muted">${pc.files.filter(file => !file.dir).length} ${l('fayl', 'files')}</p>
      <div class="pc-summary-actions">
        ${button(l('Kompüterə qoşul', 'Connect to computer'), 'monitor', 'data-pc-open', 'primary')}
        ${live.remote ? '' : button(l('Mesaj kanalları', 'Messaging channels'), 'phone', 'data-pc-channel')}
      </div>
      <details class="pc-small-log"><summary>${l('Son fəaliyyət', 'Recent activity')}</summary><div class="term" data-pc-log>${lines(pc.log) || noLog()}</div></details>`;
    host.querySelector('[data-pc-open]').onclick = open;
    const connection = host.querySelector('[data-pc-channel]');
    if (connection) connection.onclick = channels;
  } catch (error) {
    if (host.isConnected) host.firstElementChild.textContent = error.message;
  }
}

export function makeWorkstation({ onAttach, onChannels }) {
  document.body.insertAdjacentHTML('beforeend', `<dialog class="dlg workstation" id="pcDlg" aria-labelledby="pcH">
    <div class="hd"><span class="pc-summary-icon">${icon('monitor', 20)}</span><div><h3 id="pcH"></h3><p id="pcState" role="status"></p></div>
      <button class="iconbtn" type="button" data-close aria-label="${l('Bağla', 'Close')}">${icon('x')}</button></div>
    <div class="pc-toolbar" role="group" aria-label="${l('Kompüter bölmələri', 'Workspace sections')}">
      ${button(l('Fayllar', 'Files'), 'folder', 'data-pc-page="files" aria-pressed="true"')}
      ${button(l('Fəaliyyət', 'Activity'), 'terminal', 'data-pc-page="activity" aria-pressed="false"')}
      ${button(l('Mesaj kanalları', 'Messaging channels'), 'phone', 'data-pc-channels')}
      ${button(l('Yenilə', 'Refresh'), 'refresh', 'data-pc-refresh')}
    </div>
    <div class="pc-desk" id="pcFiles">
      <div class="ftree files" id="pcTree"></div>
      <section class="pc-document" aria-label="${l('Fayl görünüşü', 'File viewer')}">
        <div class="pc-document-actions">
          ${button(l('Fayllara qayıt', 'Back to files'), 'folder', 'id="pcBack"')}
          ${button(l('Tapşırığa əlavə et', 'Attach to task'), 'plus', 'id="pcAttach" disabled')}
          ${button(l('Endir', 'Download'), 'download', 'id="pcDownload" disabled')}
        </div>
        <div class="view" id="pcView" tabindex="0" role="region" aria-label="${l('Fayl', 'File')}"></div>
      </section>
    </div>
    <div class="term" id="pcDlgTerm" tabindex="0" role="log" aria-label="${l('Fəaliyyət jurnalı', 'Activity log')}" hidden></div>
  </dialog>`);
  const dlg = document.getElementById('pcDlg');
  const nodes = Object.fromEntries([...dlg.querySelectorAll('[id]')].map(node => [node.id, node]));
  let person, folder = '', current = '', documentText = '', data, version = 0, fileVersion = 0;
  const page = name => {
    for (const tab of dlg.querySelectorAll('[data-pc-page]')) tab.setAttribute('aria-pressed', String(tab.dataset.pcPage === name));
    nodes.pcFiles.hidden = name !== 'files';
    nodes.pcDlgTerm.hidden = name !== 'activity';
  };
  const notice = text => { nodes.pcState.textContent = text; };
  const toolbar = () => {
    nodes.pcAttach.disabled = !documentText;
    nodes.pcDownload.disabled = !documentText;
  };
  const paintLog = list => {
    nodes.pcDlgTerm.innerHTML = lines(list) || noLog();
    nodes.pcDlgTerm.scrollTop = nodes.pcDlgTerm.scrollHeight;
  };

  function renderTree() {
    const rows = data.files.filter(entry => {
      if (!entry.f.startsWith(folder)) return false;
      const rest = entry.f.slice(folder.length).replace(/\/$/, '');
      return rest && !rest.includes('/');
    });
    nodes.pcTree.innerHTML = `<div class="pc-folder-title"><strong>${esc(folder ? fileName(folder) : l('Mənim fayllarım', 'My files'))}</strong>
      ${folder ? `<button type="button" data-pc-parent aria-label="${l('Bir səviyyə yuxarı', 'Parent folder')}">↰</button>` : ''}</div>
      ${rows.map(row => `<button type="button" data-pc-entry="${esc(row.f)}" aria-current="${row.f === current}">${icon(row.dir ? 'folder' : 'file', 15)}
        <span>${esc(fileName(row.f))}</span>${row.dir ? '' : `<span class="sz">${fileSize(row.size)}</span>`}</button>`).join('') || `<p class="empty">${l('Qovluq boşdur.', 'This folder is empty.')}</p>`}
      <details class="pc-create"><summary>${l('Mətn sənədi əlavə et', 'Add a text document')}</summary>
        <form><label>${l('Sənədin adı', 'Document name')}<input name="title" maxlength="80" required></label>
        <label>${l('Mətn', 'Text')}<textarea name="text" rows="5" maxlength="16000" required></textarea></label>
        <button class="btn primary" type="submit">${l('Kompüterə saxla', 'Save to computer')}</button>
        <p class="small muted" role="status"></p></form>
      </details>`;
  }

  async function showFile(file, missing) {
    const stamp = ++fileVersion, id = person.id;
    current = file; documentText = ''; toolbar(); renderTree();
    nodes.pcFiles.classList.add('doc-open');
    nodes.pcView.textContent = l('Fayl açılır…', 'Opening file…');
    try {
      const result = await workspaceRequest(fileUrl(id, file));
      if (stamp !== fileVersion || person?.id !== id) return;
      documentText = result.text || '';
      nodes.pcView.textContent = result.binary ? l('Önizləmə mətn faylları üçündür.', 'Preview is available for text files.')
        : result.tooBig ? l('Bu fayl önizləmə üçün çox böyükdür.', 'This file is too large for preview.') : (documentText || l('Boş sənəd', 'Empty document'));
      nodes.pcView.scrollTop = 0;
      toolbar();
    } catch (error) {
      if (stamp === fileVersion) nodes.pcView.textContent = missing || error.message;
    }
  }

  async function refresh() {
    const stamp = version;
    try {
      const pc = await workspaceRequest(pcUrl(person.id));
      if (stamp !== version) return;
      data = pc; JOURNAL[person.id] = pc.log;
      notice(`${status(pc)} · ${engine(pc)}`); paintLog(pc.log);
      const draft = nodes.pcTree.querySelector('.pc-create[open] textarea');
      if (!draft?.value) renderTree();
    } catch (error) {
      if (stamp === version) notice(error.message);
    }
  }

  async function open(agent, file, missing) {
    if (!live.on) return false;
    const stamp = ++version;
    person = agent; folder = ''; current = ''; data = null; documentText = ''; fileVersion++;
    nodes.pcH.textContent = l(`${agent.def.name} · Kompüter`, `${agent.def.name} · Computer`);
    nodes.pcState.textContent = l('Qoşulur…', 'Connecting…');
    nodes.pcTree.replaceChildren(); nodes.pcFiles.classList.remove('doc-open');
    nodes.pcView.textContent = l('Açmaq üçün fayl seçin.', 'Select a file to open it.');
    dlg.querySelector('[data-pc-channels]').hidden = !!live.remote;
    paintLog([]); page('files'); toolbar();
    if (!dlg.open) openDialog(dlg, document.activeElement);
    try {
      const pc = await workspaceRequest(pcUrl(agent.id));
      if (stamp !== version) return true;
      data = pc; JOURNAL[agent.id] = pc.log;
      notice(`${status(pc)} · ${engine(pc)}`); paintLog(pc.log); renderTree();
      if (file) {
        folder = file.includes('/') ? file.slice(0, file.lastIndexOf('/') + 1) : '';
        await showFile(file, missing);
      }
    } catch (error) {
      if (stamp === version) notice(error.message);
    }
    return true;
  }

  dlg.addEventListener('click', event => {
    const target = event.target.closest('button');
    if (!target) return;
    if (target.dataset.pcPage) page(target.dataset.pcPage);
    const entry = target.dataset.pcEntry;
    if (entry?.endsWith('/')) {
      folder = entry;
      nodes.pcFiles.classList.remove('doc-open');
      renderTree();
    } else if (entry) showFile(entry);
    if (target.hasAttribute('data-pc-parent')) {
      folder = folder.replace(/[^/]+\/$/, '');
      renderTree();
    }
    if (target === nodes.pcBack) nodes.pcFiles.classList.remove('doc-open');
    if (target === nodes.pcAttach && documentText) onAttach(person, current);
    if (target.hasAttribute('data-pc-channels') && person) onChannels(person);
    if (target.hasAttribute('data-pc-refresh') && person) refresh();
    if (target === nodes.pcDownload && documentText) {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([documentText], { type: 'text/plain;charset=utf-8' }));
      link.download = fileName(current); link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }
  });
  nodes.pcTree.addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.target, submit = form.querySelector('button'), feedback = form.querySelector('[role="status"]');
    const stamp = version;
    submit.disabled = true;
    try {
      const fields = Object.fromEntries(new FormData(form));
      const saved = await workspaceRequest('/api/pc/file', { agentId: person.id, ...fields });
      if (stamp !== version) return;
      data.files.unshift({ f: saved.file, size: new Blob([fields.text]).size });
      folder = '';
      await showFile(saved.file);
    } catch (error) { feedback.textContent = error.message; }
    finally { submit.disabled = false; }
  });
  dlg.addEventListener('dlgclose', () => { version++; fileVersion++; person = null; });
  onJournal(id => {
    if (person?.id === id) paintLog(JOURNAL[id] || []);
    const summaryLog = document.querySelector('#pcBox[data-agent="' + CSS.escape(id) + '"] [data-pc-log]');
    if (summaryLog) summaryLog.innerHTML = lines(JOURNAL[id] || []) || noLog();
  });
  initDialog(dlg);
  return { open, close: () => dlg.querySelector('[data-close]').click() };
}

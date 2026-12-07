// Hesablar paneli: Google Search Console, GA4, Google Ads və istəyə bağlı Meta / TikTok.
// Açarlar bu səhifəyə qayıtmır. Server yalnız vəziyyəti (qoşulub / yox / xəta) göndərir.
import { esc } from './js/util.js';

const COPY = {
  az: {
    title: 'Hesablar', back: 'Ayarlara qayıt',
    lead: 'İşçilər rəqəmi bu hesablardan oxuyur. Büdcə, dayandırma və sitemap yalnız siz təsdiq edəndə dəyişir.',
    statusH: 'Vəziyyət',
    check: 'Yenidən yoxla', checking: 'Yoxlanır…',
    ok: 'Qoşulub', missing: 'Qoşulmayıb', bad: 'Xəta',
    recommend: 'Search Console və Analytics üçün JSON açarını seçin. Sonra göstərilən e-poçtu sayta istifadəçi kimi əlavə edin. Addımlar: docs/HESABLAR.md.',
    sa: 'Servis hesabı', saPick: 'Açar faylını seç', saOk: 'Servis hesabı saxlandı. İndi bu e-poçtu saytlara əlavə edin.',
    email: 'Servis hesabının e-poçtu', copy: 'Köçür', copied: 'Köçürüldü', copyFail: 'Buferə köçürülmədi. E-poçtu seçib özünüz köçürün.',
    oauth: 'Google girişi',
    oauthHint: 'Google Cloud-da client növü Desktop app olsun, Web application yox. Web client yaratmısınızsa, bu ünvanı redirect siyahısına əlavə edin:',
    clientId: 'Client ID', secret: 'Client Secret',
    gsc: 'Search Console', ga4: 'Analytics', ads: 'Google Ads', meta: 'Meta', tiktok: 'TikTok',
    connect: 'Google-a qoşul', opening: 'Google açılır…',
    discover: 'Sayt və hesabları göstər', discovering: 'Siyahı gəlir…',
    savePick: 'Seçilənləri saxla', saved: 'Saxlandı',
    devToken: 'Google Ads developer token', saveToken: 'Tokeni saxla',
    tokenHint: 'Google Ads → Alətlər → API Mərkəzi. Test token yalnız test hesabında işləyir.',
    tokenSaved: 'Developer token saxlanılıb. Yeni dəyər köhnəsinin yerini tutur.',
    login: 'MCC login customer id (istəyə bağlı, 10 rəqəm)',
    more: 'Meta və TikTok (istəyə bağlı)',
    metaToken: 'Meta token (ads_read)', metaAct: 'Reklam hesabı (act_)',
    ttToken: 'TikTok token', ttId: 'Advertiser ID',
    saveMeta: 'Meta-nı saxla', saveTt: 'TikTok-u saxla',
    off: 'Ayır',
    who: 'Kim nə görür',
    defaultsNote: 'İşarələr rolun ilkin seçimidir. Dəyişiklik «İcazələri saxla» ilə yazılır.',
    writes: 'Yazmağa icazə ver (yenə də hər əməliyyat sizin təsdiqinizi gözləyir)',
    writesWarn: 'Bunu açsanız işçi sizdən təsdiq istəyə bilər. Saxlama və təsdiq kompüterdə ayrıca pəncərə açır: orada İcazə ver seçilməyincə heç nə yazılmır.',
    saveAccess: 'İcazələri saxla',
    pending: 'Təsdiq gözləyir', approve: 'Təsdiq et', reject: 'Rədd et',
    done: 'Google qoşuldu. İndi sayt və property seçin.',
    fail: 'Alınmadı',
    none: 'Siyahı boşdur və ya bu hesab görünmür.',
    disconnect: 'Google girişini sil',
  },
  en: {
    title: 'Accounts', back: 'Back to settings',
    lead: 'Staff read numbers from these accounts. Budget, pause and sitemap changes wait until you approve them.',
    statusH: 'Status',
    check: 'Check again', checking: 'Checking…',
    ok: 'Connected', missing: 'Not configured', bad: 'Error',
    recommend: 'Most reliable for Search Console and Analytics: a Google Cloud service-account key. Add its email as a user in Search Console and GA4. Steps: docs/HESABLAR.md.',
    sa: 'Service account JSON', saPick: 'Choose key file', saOk: 'Service account saved. Add this email to the sites.',
    email: 'Service account email', copy: 'Copy', copied: 'Copied', copyFail: 'Could not copy. Select the email and copy it yourself.',
    oauth: 'Google sign-in (for Ads, or instead of a service account)',
    oauthHint: 'Create a Desktop app client, not a Web application. If you already made a Web client, add this redirect URI:',
    clientId: 'Client ID', secret: 'Client Secret',
    gsc: 'Search Console', ga4: 'Analytics', ads: 'Google Ads', meta: 'Meta', tiktok: 'TikTok',
    connect: 'Connect Google', opening: 'Opening Google…',
    discover: 'Show sites and accounts', discovering: 'Loading list…',
    savePick: 'Save selection', saved: 'Saved',
    devToken: 'Google Ads developer token', saveToken: 'Save token',
    tokenHint: 'Google Ads → Tools → API Center. A test token only works on a test account.',
    tokenSaved: 'Developer token is saved. A new value replaces it.',
    login: 'MCC login customer id (optional, 10 digits)',
    more: 'Meta and TikTok (optional)',
    metaToken: 'Meta token (ads_read)', metaAct: 'Ad account (act_)',
    ttToken: 'TikTok token', ttId: 'Advertiser ID',
    saveMeta: 'Save Meta', saveTt: 'Save TikTok',
    off: 'Disconnect',
    who: 'Who can read what',
    defaultsNote: 'Checks start from each role. Save access writes any change.',
    writes: 'Allow writes (each action still waits for your approval)',
    writesWarn: 'Staff can ask for a sitemap, a pause or a budget change. Saving and approving opens a window on this computer. Nothing is written until you choose Allow.',
    saveAccess: 'Save access',
    pending: 'Waiting for approval', approve: 'Approve', reject: 'Reject',
    done: 'Google is connected. Choose the sites and properties next.',
    fail: 'Could not finish',
    none: 'Nothing is listed, or this account cannot see it.',
    disconnect: 'Remove Google sign-in',
  },
};
const STATUS = { ok: 'ok', not_configured: 'missing', error: 'bad' };
const SOURCES = ['gsc', 'ga4', 'ads', 'meta', 'tiktok'];
const ARG_KEYS = ['customerId', 'campaignId', 'status', 'amount', 'sitemapUrl'];

function pendingLine(row) {
  const args = row.args && typeof row.args === 'object' ? row.args : {};
  const bits = [row.agentId, row.action];
  for (const key of ARG_KEYS) if (args[key] != null && args[key] !== '') bits.push(String(args[key]));
  for (const [key, value] of Object.entries(args)) {
    if (ARG_KEYS.includes(key) || value == null || typeof value === 'object') continue;
    bits.push(`${key}: ${value}`);
  }
  return bits.map(part => esc(part)).join(' · ');
}

function accessMatrix(agents, t) {
  const heads = SOURCES.map(id => `<span>${esc(t[id] || id)}</span>`).join('');
  const rows = agents.map(agent => `<div class="cn-row">
    <span class="cn-who"><b>${esc(agent.name)}</b><small>${esc(agent.role || '')}</small></span>
    <div class="cn-cells">${SOURCES.map(id => `<label class="cn-cell"><input type="checkbox" data-agent="${esc(agent.id)}" value="${id}"${agent.providers?.includes(id) ? ' checked' : ''} aria-label="${esc(agent.name)}, ${esc(t[id] || id)}"><span aria-hidden="true">${esc(t[id] || id)}</span></label>`).join('')}</div>
  </div>`).join('');
  return `<div class="cn-matrix-h" aria-hidden="true"><span></span><div class="cn-heads">${heads}</div></div>${rows}`;
}

let opened = Promise.resolve();
async function api(path, body) {
  if (body || String(path).includes('probe=1')) await opened;
  const headers = {};
  if (body) headers['content-type'] = 'application/json';
  const response = await fetch(path, body
    ? { method: 'POST', headers, body: JSON.stringify(body), credentials: 'same-origin' }
    : { cache: 'no-store', headers, credentials: 'same-origin' });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Alınmadı');
  return data;
}

export function mountConnections(root, { lang = 'az', onBack }) {
  const t = COPY[lang] || COPY.az;
  const notice = new URLSearchParams(location.search);
  let view = null, found = null, msg = notice.get('hesab') === 'ok' ? t.done : (notice.get('hesab') === 'xeta' ? (notice.get('mesaj') || t.fail) : ''), bad = notice.get('hesab') === 'xeta';
  const redirect = `http://127.0.0.1:${location.port || '5180'}/api/connections/oauth/callback`;
  let draft = null, picks = null, accessDraft = null;
  const readForm = () => {
    const value = id => root.querySelector('#' + id)?.value;
    const on = id => root.querySelector('#' + id)?.checked;
    if (!root.querySelector('#cnId')) return null;
    return {
      cnId: value('cnId'), cnSecret: value('cnSecret'), cnDev: value('cnDev'), cnLogin: value('cnLogin'),
      cnMetaTok: value('cnMetaTok'), cnMetaAct: value('cnMetaAct'), cnTtTok: value('cnTtTok'), cnTtId: value('cnTtId'),
      cnGsc: on('cnGsc'), cnGa4: on('cnGa4'), cnAds: on('cnAds'), cnWrites: on('cnWrites'),
    };
  };
  const readPicks = () => {
    const nodes = [...root.querySelectorAll('[data-pick]')];
    if (!nodes.length) return picks;
    const grouped = { gsc: [], ga4: [], ads: [] };
    for (const node of nodes) if (grouped[node.dataset.pick]) grouped[node.dataset.pick].push({ value: node.value, checked: node.checked });
    return grouped;
  };
  const readAccess = () => {
    const nodes = [...root.querySelectorAll('[data-agent]')];
    if (!nodes.length) return accessDraft;
    const access = {};
    for (const node of nodes) (access[node.dataset.agent] ||= {})[node.value] = node.checked;
    return access;
  };
  const say = (text, isBad = false) => { draft = readForm(); picks = readPicks(); accessDraft = readAccess(); msg = text; bad = isBad; paint(); };
  const field = (id, label, type = 'text') => `<label class="su-f" for="${id}"><span class="su-fl">${esc(label)}</span><input id="${id}" type="${type}" autocomplete="off"></label>`;

  function paint() {
    const items = view?.items || [];
    const email = view?.google?.email || '';
    const chip = item => `<span class="chip ${esc(STATUS[item.status] || '')}">${esc(t[STATUS[item.status]] || item.status)}</span>`;
    root.innerHTML = `<div class="cn-page">
      <div class="cn-intro"><h1 tabindex="-1">${esc(t.title)}</h1><p class="su-lead">${esc(t.lead)}</p></div>
      ${msg ? `<p class="su-note ${bad ? 'warn' : 'ok'}" role="status">${esc(msg)}</p>` : ''}
      <section class="card cn-card" aria-labelledby="cnStatH">
        <div class="cn-card-h"><h2 id="cnStatH">${esc(t.statusH)}</h2><button type="button" class="btn" id="cnCheck">${esc(t.check)}</button></div>
        <ul class="cn-list">${items.map(item => `<li><div><b>${esc(item.label)}</b>${item.reason ? `<span class="small muted">${esc(item.reason)}</span>` : ''}</div>${chip(item)}</li>`).join('')}</ul>
        ${(view?.pending || []).length ? `<h3>${esc(t.pending)}</h3><ul class="cn-list">${view.pending.map(row => `<li class="cn-pending"><span>${pendingLine(row)}</span>
          <span class="cn-actions"><button type="button" class="btn sm primary" data-yes="${esc(row.id)}">${esc(t.approve)}</button>
          <button type="button" class="btn sm danger" data-no="${esc(row.id)}">${esc(t.reject)}</button></span></li>`).join('')}</ul>` : ''}
      </section>
      <section class="card cn-card" aria-labelledby="cnSaH">
        <h2 id="cnSaH"><span class="cn-step">1</span>${esc(t.sa)}</h2>
        <p class="small muted">${esc(t.recommend)}</p>
        ${email ? `<p><span class="small">${esc(t.email)}</span><br><code id="cnEmail">${esc(email)}</code> <button type="button" class="btn sm" id="cnCopy">${esc(t.copy)}</button></p>` : ''}
        <p class="cn-actions"><span class="su-file"><input type="file" id="cnSa" accept="application/json,.json" class="sr-only"><label for="cnSa" class="btn primary">${esc(t.saPick)}</label></span></p>
      </section>
      <section class="card cn-card" aria-labelledby="cnGoH">
        <h2 id="cnGoH"><span class="cn-step">2</span>${esc(t.oauth)}</h2>
        <p class="small muted">${esc(t.oauthHint)} <code>${esc(redirect)}</code></p>
        ${field('cnId', t.clientId)}
        ${field('cnSecret', t.secret, 'password')}
        <div class="cn-checks"><label class="check"><input type="checkbox" id="cnGsc" checked> ${esc(t.gsc)}</label>
          <label class="check"><input type="checkbox" id="cnGa4" checked> ${esc(t.ga4)}</label>
          <label class="check"><input type="checkbox" id="cnAds"> ${esc(t.ads)}</label></div>
        <p class="cn-actions"><button type="button" class="btn primary" id="cnGo">${esc(t.connect)}</button>
          ${view?.google?.connected ? `<button type="button" class="btn danger" id="cnOff">${esc(t.disconnect)}</button>` : ''}</p>
        <h3>${esc(t.devToken)}</h3>
        ${field('cnDev', t.devToken, 'password')}
        <p class="small muted">${esc(t.tokenHint)}</p>
        ${view?.ads?.developerToken ? `<p class="small">${esc(t.tokenSaved)}</p>` : ''}
        ${field('cnLogin', t.login)}
        <p class="cn-actions"><button type="button" class="btn" id="cnDevSave">${esc(t.saveToken)}</button></p>
      </section>
      <section class="card cn-card" aria-labelledby="cnFindH">
        <h2 id="cnFindH"><span class="cn-step">3</span>${esc(t.discover)}</h2>
        <p class="cn-actions"><button type="button" class="btn" id="cnFind">${esc(t.discover)}</button></p>
        <div id="cnFound"></div>
      </section>
      <details class="card cn-card"><summary>${esc(t.more)}</summary>
        ${field('cnMetaTok', t.metaToken, 'password')}
        ${field('cnMetaAct', t.metaAct)}
        <p class="cn-actions"><button type="button" class="btn sm" id="cnMeta">${esc(t.saveMeta)}</button> <button type="button" class="btn sm danger" id="cnMetaOff">${esc(t.off)}</button></p>
        ${field('cnTtTok', t.ttToken, 'password')}
        ${field('cnTtId', t.ttId)}
        <p class="cn-actions"><button type="button" class="btn sm" id="cnTt">${esc(t.saveTt)}</button> <button type="button" class="btn sm danger" id="cnTtOff">${esc(t.off)}</button></p>
      </details>
      <details class="card cn-card">
        <summary id="cnWhoH">${esc(t.who)}</summary>
        <p class="small muted">${esc(t.defaultsNote)}</p>
        <div class="cn-matrix">${accessMatrix(view?.access || [], t)}</div>
        <p class="su-note warn">${esc(t.writesWarn)}</p>
        <label class="check"><input type="checkbox" id="cnWrites"${view?.writes ? ' checked' : ''}> ${esc(t.writes)}</label>
        <p class="cn-actions"><button type="button" class="btn primary" id="cnAccess">${esc(t.saveAccess)}</button></p>
      </details>
      <p class="cn-actions"><button type="button" class="btn ghost" id="cnBack">${esc(t.back)}</button></p>
    </div>`;
    const login = (view?.selected?.ads || []).find(row => row.loginCustomerId)?.loginCustomerId || '';
    const loginInput = root.querySelector('#cnLogin');
    if (loginInput && !draft?.cnLogin) loginInput.value = login;
    if (draft) {
      for (const [id, value] of Object.entries(draft)) {
        const node = root.querySelector('#' + id);
        if (!node || value == null || value === '') continue;
        if (node.type === 'checkbox') node.checked = value;
        else node.value = value;
      }
    }
    if (accessDraft) {
      for (const node of root.querySelectorAll('[data-agent]')) {
        const flag = accessDraft[node.dataset.agent]?.[node.value];
        if (typeof flag === 'boolean') node.checked = flag;
      }
    }
    wire();
    if (msg) root.querySelector('[role="status"]')?.scrollIntoView({ block: 'center' });
    if (found) paintFound();
  }

  function paintFound() {
    const box = root.querySelector('#cnFound');
    if (!box || !found) return;
    const selected = new Set(view?.selected?.gsc || []);
    const ga = new Set((view?.selected?.ga4 || []).map(row => row.propertyId));
    const ads = new Set((view?.selected?.ads || []).map(row => row.customerId));
    const ticked = (kind, value, saved) => {
      const known = picks?.[kind];
      if (!known) return saved;
      const row = known.find(item => item.value === value);
      return row ? row.checked : saved;
    };
    const err = Object.entries(found.errors || {}).map(([key, text]) => `${key}: ${text}`).join(' ');
    box.innerHTML = `${err ? `<p class="su-note warn">${esc(err)}</p>` : ''}
      <div class="cn-access">
        ${(found.gsc || []).map(site => `<label><input type="checkbox" data-pick="gsc" value="${esc(site.siteUrl)}"${ticked('gsc', site.siteUrl, selected.has(site.siteUrl)) ? ' checked' : ''}> ${esc(site.siteUrl)}</label>`).join('')}
        ${(found.ga4 || []).map(row => `<label><input type="checkbox" data-pick="ga4" value="${esc(row.propertyId)}" data-label="${esc(row.label)}"${ticked('ga4', row.propertyId, ga.has(row.propertyId)) ? ' checked' : ''}> ${esc(row.label || row.propertyId)}</label>`).join('')}
        ${(found.ads || []).map(row => `<label><input type="checkbox" data-pick="ads" value="${esc(row.customerId)}" data-label="${esc(row.label)}"${ticked('ads', row.customerId, ads.has(row.customerId)) ? ' checked' : ''}> ${esc(row.label || row.customerId)}</label>`).join('')}
      </div>
      ${!(found.gsc || []).length && !(found.ga4 || []).length && !(found.ads || []).length ? `<p class="small muted">${esc(t.none)}</p>` : ''}
      <p class="cn-actions"><button type="button" class="btn primary" id="cnSavePick">${esc(t.savePick)}</button></p>`;
    box.querySelector('#cnSavePick')?.addEventListener('click', savePick);
  }

  function wire() {
    root.querySelector('#cnBack')?.addEventListener('click', () => onBack?.());
    root.querySelector('#cnCheck')?.addEventListener('click', async event => {
      event.currentTarget.disabled = true;
      event.currentTarget.setAttribute('aria-busy', 'true');
      try { view = await api('/api/connections?probe=1'); say(''); }
      catch (error) { say(error.message, true); }
    });
    root.querySelector('#cnCopy')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard?.writeText(view?.google?.email || '');
        say(t.copied);
      } catch { say(t.copyFail, true); }
    });
    root.querySelector('#cnSa')?.addEventListener('change', async event => {
      const file = event.target.files?.[0];
      if (!file) return;
      try {
        const serviceAccount = JSON.parse(await file.text());
        view = await api('/api/connections/google/service-account', { serviceAccount });
        say(t.saOk);
      } catch (error) { say(error.message, true); }
      event.target.value = '';
    });
    root.querySelector('#cnGo')?.addEventListener('click', async event => {
      event.currentTarget.disabled = true;
      event.currentTarget.setAttribute('aria-busy', 'true');
      const services = ['gsc', 'ga4', 'ads'].filter(id => root.querySelector('#cn' + (id === 'gsc' ? 'Gsc' : id === 'ga4' ? 'Ga4' : 'Ads'))?.checked);
      try {
        const data = await api('/api/connections/google/start', {
          clientId: root.querySelector('#cnId').value.trim(),
          clientSecret: root.querySelector('#cnSecret').value.trim(),
          services,
        });
        location.href = data.url;
      } catch (error) { say(error.message, true); }
    });
    root.querySelector('#cnOff')?.addEventListener('click', async () => {
      try { view = await api('/api/connections/disconnect', { provider: 'google' }); found = null; say(t.saved); }
      catch (error) { say(error.message, true); }
    });
    root.querySelector('#cnFind')?.addEventListener('click', async event => {
      event.currentTarget.disabled = true;
      event.currentTarget.setAttribute('aria-busy', 'true');
      try { found = await api('/api/connections/discover', {}); say(''); }
      catch (error) { say(error.message, true); }
    });
    root.querySelector('#cnDevSave')?.addEventListener('click', async () => {
      try { view = await api('/api/connections/ads-token', { developerToken: root.querySelector('#cnDev').value.trim() }); say(t.saved); }
      catch (error) { say(error.message, true); }
    });
    root.querySelector('#cnMeta')?.addEventListener('click', () => saveChannel('meta'));
    root.querySelector('#cnTt')?.addEventListener('click', () => saveChannel('tiktok'));
    root.querySelector('#cnMetaOff')?.addEventListener('click', () => drop('meta'));
    root.querySelector('#cnTtOff')?.addEventListener('click', () => drop('tiktok'));
    root.querySelector('#cnAccess')?.addEventListener('click', saveAccess);
    root.querySelectorAll('[data-yes]').forEach(button => button.addEventListener('click', () => decide(button.dataset.yes, true)));
    root.querySelectorAll('[data-no]').forEach(button => button.addEventListener('click', () => decide(button.dataset.no, false)));
  }

  async function savePick() {
    const picked = kind => [...root.querySelectorAll(`[data-pick="${kind}"]:checked`)];
    const body = {};
    if (Array.isArray(found?.gsc) && !found.errors?.gsc) body.gsc = picked('gsc').map(node => node.value);
    if (Array.isArray(found?.ga4) && !found.errors?.ga4) body.ga4 = picked('ga4').map(node => ({ propertyId: node.value, label: node.dataset.label || '' }));
    if (Array.isArray(found?.ads) && !found.errors?.ads) {
      body.ads = picked('ads').map(node => ({ customerId: node.value, label: node.dataset.label || '', loginCustomerId: root.querySelector('#cnLogin')?.value.trim() || '' }));
    }
    if (!Object.keys(body).length) { say(t.none, true); return; }
    try {
      view = await api('/api/connections/select', body);
      picks = null;
      say(t.saved);
    } catch (error) { say(error.message, true); }
  }
  async function saveChannel(kind) {
    try {
      view = await api(kind === 'meta' ? '/api/connections/meta' : '/api/connections/tiktok', kind === 'meta'
        ? { accessToken: root.querySelector('#cnMetaTok').value.trim(), adAccountId: root.querySelector('#cnMetaAct').value.trim() }
        : { accessToken: root.querySelector('#cnTtTok').value.trim(), advertiserId: root.querySelector('#cnTtId').value.trim() });
      say(t.saved);
    } catch (error) { say(error.message, true); }
  }
  async function drop(provider) {
    try { view = await api(provider === 'meta' ? '/api/connections/meta' : '/api/connections/tiktok', { action: 'disconnect' }); say(t.saved); }
    catch (error) { say(error.message, true); }
  }
  async function saveAccess() {
    const access = {};
    for (const agent of view?.access || []) access[agent.id] = [...root.querySelectorAll(`[data-agent="${agent.id}"]:checked`)].map(node => node.value);
    try { view = await api('/api/connections/settings', { access, writes: root.querySelector('#cnWrites').checked }); say(t.saved); }
    catch (error) { say(error.message, true); }
  }
  async function decide(id, yes) {
    try {
      if (yes) await api('/api/connections/approve', { id });
      view = yes ? await api('/api/connections') : await api('/api/connections/reject', { id });
      say(t.saved);
    } catch (error) { say(error.message, true); }
  }

  const load = api('/api/connections');
  opened = load.then(data => { view = data; paint(); }, error => say(error.message, true));
  paint();
}

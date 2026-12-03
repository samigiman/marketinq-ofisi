import { esc, icon } from './util.js';
import { officeText as l } from './locale.js';
import { live } from '../live.js';

const endpoint = '/api/messaging';
const titles = { telegram: 'Telegram', whatsapp: 'WhatsApp' };

async function request(method = 'GET', data) {
  const response = await fetch(endpoint, {
    method, cache: 'no-store', headers: { 'content-type': 'application/json' },
    ...(data && { body: JSON.stringify(data) }),
  });
  const state = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(state.error || l('Mesaj kanalı açılmadı.', 'Could not open messaging.'));
  return state;
}

const dateText = at => at ? new Intl.DateTimeFormat(document.documentElement.lang === 'en' ? 'en-GB' : 'az-AZ', {
  timeZone: 'Asia/Baku', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
}).format(at) : '—';

export function mountMessaging(host) {
  let state, sequence = 0, preferredAgent = '', poll;
  const changed = new Set();
  const field = (name, label, value = '', opts = '') => `<label>${label}<input name="${name}" value="${esc(value)}" ${opts}></label>`;
  const secret = (name, label) => field(name, label, '', 'type="password" autocomplete="new-password" spellcheck="false" placeholder="••••••••"');
  const agents = value => state.agents.map(agent => `<option value="${esc(agent.id)}"${agent.id === value ? ' selected' : ''}>${esc(agent.name)} · ${esc(agent.role)}</option>`).join('');
  const whenActive = channel => state.mode === 'live' && channel.enabled && channel.configured;

  function renderCard(provider) {
    const wa = provider === 'whatsapp', channel = state.channels[provider];
    const agentId = preferredAgent || channel.agentId;
    return `<section class="message-card" data-provider="${provider}" aria-label="${titles[provider]}">
      <header><span class="message-symbol">${icon('phone', 18)}</span><h3>${titles[provider]}</h3><span class="message-health"></span></header>
      <details ${preferredAgent ? 'open' : ''}><summary>${l('Bağlantı ayarları', 'Connection settings')}</summary>
        <form data-config>
          <label class="message-enable"><input type="checkbox" name="enabled" ${channel.enabled ? 'checked' : ''}>${l('Kanalı aktiv et', 'Enable this channel')}</label>
          <label>${l('Cavab verən işçi', 'Replying agent')}<select name="agentId" required>${agents(agentId)}</select></label>
          ${secret('token', wa ? l('Meta giriş tokeni', 'Meta access token') : l('Bot tokeni', 'Bot token'))}
          ${wa ? `${field('ownerNumber', l('Sizin WhatsApp nömrəniz', 'Your WhatsApp number'), channel.ownerNumber || '', 'inputmode="tel" placeholder="+994…"')}
            ${field('phoneNumberId', 'Phone Number ID', channel.phoneNumberId || '', 'inputmode="numeric"')}
            ${secret('appSecret', 'Meta App Secret')}${secret('verifyToken', 'Webhook Verify Token')}
            ${channel.ownerUserId ? `<p class="small muted">${l('WhatsApp hesabı kodla qoşulub.', 'WhatsApp account linked by pairing code.')}</p>` : ''}
            <p class="small muted">${l('Meta tətbiqində ictimai HTTPS webhook ünvanı tələb olunur. Ofisdə istifadə olunan yol', 'The Meta app requires a public HTTPS webhook. Office endpoint')} <code>${esc(channel.webhookPath || '/api/messaging/whatsapp/webhook')}</code></p>`
            : `${field('ownerId', l('Telegram hesab ID-si (istəyə görə)', 'Telegram account ID (optional)'), channel.ownerId || '', 'inputmode="numeric"')}
            <p class="small muted">${l('BotFather-dan bot tokenini əlavə edin. Şəxsi hesabınızı aşağıdakı kodla bağlaya bilərsiniz.', 'Add your bot token from BotFather. Use a pairing code to link your account in a private chat.')}</p>`}
          <button class="btn primary" type="submit">${l('Saxla', 'Save')}</button>
        </form>
      </details>
      <div data-channel-events></div>
      <div class="message-actions">
        <button class="btn" type="button" data-action="check">${l('Bağlantını yoxla', 'Check connection')}</button>
        <button class="btn" type="button" data-action="pair">${l('Bağlama kodu al', 'Get pairing code')}</button>
      </div>
      <div data-pair></div>
      <form data-send>
        <label>${l('Agentə yaz', 'Ask the agent')}<textarea name="text" rows="2" maxlength="1200" required></textarea></label>
        <button type="submit" class="btn">${l('Cavabı telefonuma göndər', 'Send reply to my phone')}</button>
      </form>
      <p class="message-result" role="status"></p>
    </section>`;
  }

  function updateStatus() {
    for (const card of host.querySelectorAll('[data-provider]')) {
      const provider = card.dataset.provider, channel = state.channels[provider];
      const status = channel.connected ? l('Qoşulub', 'Connected') : !channel.enabled ? l('Bağlıdır', 'Off')
        : channel.configured ? l('Yoxlama gözləyir', 'Needs verification') : l('Ayar lazımdır', 'Setup needed');
      card.querySelector('.message-health').textContent = status;
      card.querySelector('.message-health').dataset.ready = String(channel.connected);
      card.querySelector('[data-channel-events]').innerHTML = `<dl>
        <div><dt>${l('Son gələn', 'Last received')}</dt><dd>${dateText(channel.lastInboundAt)}</dd></div>
        <div><dt>${l('Son göndərilən', 'Last sent')}</dt><dd>${dateText(channel.lastOutboundAt)}</dd></div>
        ${provider === 'whatsapp' ? `<div><dt>${l('24 saatlıq cavab pəncərəsi', '24-hour reply window')}</dt><dd>${channel.windowOpen ? l('Açıqdır', 'Open') : l('Mesaj gözləyir', 'Waiting for a message')}</dd></div>` : ''}</dl>`;
      card.querySelector('[data-pair]').textContent = channel.pairCode ? `/pair ${channel.pairCode}` : '';
      card.querySelector('[data-action="check"]').disabled = state.mode !== 'live' || !channel.configured;
      const pair = card.querySelector('[data-action="pair"]');
      if (pair) pair.disabled = !whenActive(channel);
      card.querySelector('[data-send]').hidden = !(whenActive(channel) && channel.connected && (provider !== 'whatsapp' || channel.windowOpen));
      const statusBox = card.querySelector('.message-result');
      const delivery = channel.lastDelivery;
      if (statusBox.dataset.delivery && delivery?.id === statusBox.dataset.delivery) {
        const message = { queued: l('Növbədədir.', 'Queued.'), sending: l('Göndərilir…', 'Sending…'), working: l('Agent cavab hazırlayır…', 'Agent is preparing a reply…'), done: l('Göndərildi.', 'Sent.'), closed: l('Cavab pəncərəsi bağlıdır.', 'Reply window is closed.'), interrupted: l('Göndəriş yarımçıq qaldı.', 'Delivery was interrupted.'), failed: l('Göndərilmədi.', 'Delivery failed.') }[delivery.status];
        if (message) statusBox.textContent = message;
      }
    }
  }

  async function refresh({ draw = false, agentId = '' } = {}) {
    if (draw) preferredAgent = agentId;
    const current = ++sequence;
    if (live.remote || !live.on) {
      host.innerHTML = `<p class="empty">${l('Mesaj kanallarını ofisin işlədiyi kompüterdə açın.', 'Open messaging on the computer that runs the office.')}</p>`;
      return;
    }
    if (draw && !host.querySelector('[data-provider]')) host.innerHTML = `<p class="empty">${l('Yüklənir…', 'Loading…')}</p>`;
    try {
      const value = await request();
      if (current !== sequence) return;
      state = value;
      if (draw && (!host.querySelector('[data-provider]') || (agentId && !changed.size))) {
        host.innerHTML = `<h3>${l('Mesaj kanalları', 'Messaging channels')}</h3>
          ${state.mode === 'live' ? '' : `<p class="small muted">${l('Demo rejimində telefon mesajları göndərilmir.', 'Demo mode does not send phone messages.')}</p>`}
          ${Object.keys(titles).map(renderCard).join('')}`;
      }
      updateStatus();
      if (!poll) poll = setInterval(() => { if (host.offsetParent && !document.hidden) refresh(); }, 5000);
    } catch (error) {
      if (current === sequence && !host.querySelector('[data-provider]')) host.textContent = error.message;
    }
  }

  host.addEventListener('input', event => {
    const card = event.target.closest('[data-provider]');
    if (card && event.target.closest('[data-config]')) changed.add(card.dataset.provider);
  });

  async function apply(card, action, form, submit) {
    if (!state) return;
    sequence++;
    const provider = card.dataset.provider, result = card.querySelector('.message-result');
    delete result.dataset.delivery;
    submit.disabled = true;
    result.textContent = l('Gözləyin…', 'Working…');
    try {
      if (action === 'configure') {
        const fields = Object.fromEntries(new FormData(form));
        fields.enabled = form.elements.namedItem('enabled').checked;
        const next = await request('PATCH', { provider, ...fields });
        state = next;
        changed.delete(provider);
        for (const secret of form.querySelectorAll('input[type=password]')) secret.value = '';
        result.textContent = l('Ayarlar saxlandı.', 'Settings saved.');
      } else {
        const fields = action === 'send' ? Object.fromEntries(new FormData(form)) : {};
        state = await request('POST', { provider, action, ...fields, ...(action === 'send' && { agentId: preferredAgent || state.channels[provider].agentId }) });
        if (action === 'send') { result.dataset.delivery = state.queued; form.reset(); }
        result.textContent = action === 'pair'
          ? provider === 'whatsapp' ? l('Kodu WhatsApp biznes nömrəsinə yazın.', 'Send the code to the WhatsApp business number.')
            : l('Kodu botun şəxsi çatına yazın.', 'Send the code in a private chat to the bot.')
          : action === 'check' ? l('Bağlantı yoxlandı.', 'Connection checked.') : l('Növbəyə alındı.', 'Queued.');
      }
    } catch (error) { result.textContent = error.message; }
    finally { submit.disabled = false; updateStatus(); }
  }

  host.addEventListener('submit', event => {
    event.preventDefault();
    const form = event.target, card = form.closest('[data-provider]');
    if (card) apply(card, form.hasAttribute('data-config') ? 'configure' : 'send', form, form.querySelector('[type=submit]'));
  });
  host.addEventListener('click', event => {
    const button = event.target.closest('[data-action]');
    if (button) apply(button.closest('[data-provider]'), button.dataset.action, null, button);
  });
  return (agentId = '') => refresh({ draw: true, agentId });
}

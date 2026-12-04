// «Tikinti» paneli və bina kartı: işçilərin tikdiyi yeni məkanlar (server: world.mjs, 3D: campus.js).
// Açılış düyməsi «Bina» menyusundadır (masaüstündə Bina, telefonda «Daha çox»): mərtəbələrin altında.
import { live } from '../live.js';
import { THREE, camera, controls } from './kit.js';
import { TYPES, SIZES, typeOf } from '../world-catalog.js';
import { syncCampus, onCampusPick, plotView, campusOverview } from './campus.js';
import { buildingView } from './building.js';
import { byId } from './agents.js';
import { enterFloor, toast, log, setCamAnim, openComputer } from './ui.js';
import { esc, icon, initDialog, openDialog, confirmDialog } from './util.js';
import { officeText as l } from './locale.js';

const typeName = id => l(typeOf(id)?.az || id, typeOf(id)?.en || id);
const sizeName = s => l(SIZES[s]?.az || s, SIZES[s]?.en || s);
const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avqust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr'];
const when = t => {
  if (!t) return '';
  const d = new Date(t), hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return l(`${d.getDate()} ${MONTHS[d.getMonth()]}, ${hm}`, `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}, ${hm}`);
};
let world = null, busy = false;
const nameOf = id => world?.names?.[id] || byId(id)?.def?.name || id || '';

async function request(url, input) {
  const r = await fetch(url, { cache: 'no-store', ...(input && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input) }) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || l('Tikinti məlumatı alınmadı', 'Could not load the campus'));
  return data;
}

/* ---------------- kamera ---------------- */
const portrait = () => camera.aspect < 0.9;
function fly(view) {
  if (!view) return;
  if (buildingView() !== 'building') enterFloor('building');
  setCamAnim({ t: 0, dur: 1.3, fp: camera.position.clone(), tp: new THREE.Vector3(...view.p), ft: controls.target.clone(), tt: new THREE.Vector3(...view.t) });
}
const flyPlot = plot => fly(plotView(plot, portrait()));
const flyOverview = () => fly(campusOverview(portrait()));

/* ---------------- açılış düyməsi ---------------- */
const opener = document.createElement('nav');
opener.className = 'floor-nav world-nav';
opener.setAttribute('aria-label', l('Tikinti', 'Construction'));
opener.innerHTML = `<button type="button" id="btnWorld">${l('Tikinti · yeni məkanlar', 'Construction · new places')}</button>`;
document.getElementById('floorNav')?.after(opener);
const openBtn = opener.querySelector('button');

/* ---------------- Tikinti paneli ---------------- */
const dlg = document.createElement('dialog');
dlg.className = 'dlg world-dlg'; dlg.id = 'worldDlg';
dlg.setAttribute('aria-labelledby', 'worldH');
dlg.innerHTML = `<div class="hd"><h3 id="worldH">${l('Tikinti', 'Construction')}</h3>
  <button class="iconbtn" data-close type="button" aria-label="${l('Bağla', 'Close')}">${icon('x')}</button></div>
  <div class="bd">
    <p class="world-intro">${l('Ofisin ətrafında boş sahələr var. İşçilər yeni məkan təklif edir, əvvəl araşdırır, sonra tikir.', 'There are empty plots around the office. Staff propose a new place, research it, then build it.')}</p>
    <div class="world-top"><p class="world-sum" data-sum></p><button class="btn sm" type="button" data-overview>${l('Kampusa bax', 'View campus')}</button></div>
    <section data-running hidden aria-labelledby="worldRunH"><h4 id="worldRunH">${l('İndi gedir', 'In progress')}</h4><div data-run></div></section>
    <section aria-labelledby="worldPropH"><h4 id="worldPropH" tabindex="-1">${l('Təkliflər', 'Proposals')}</h4><div data-props></div></section>
    <section aria-labelledby="worldBuiltH"><h4 id="worldBuiltH" tabindex="-1">${l('Məkanlar', 'Places')}</h4><div data-built></div></section>
    <details class="world-new" data-new>
      <summary>${l('Yeni məkan tik', 'Build a new place')}</summary>
      <form class="world-form">
        <label>${l('Nə tikilsin', 'What to build')}<select name="type" required></select></label>
        <label>${l('Kim araşdırsın', 'Who researches it')}<select name="agentId"><option value="">${l('Direktor seçsin', 'Let the director pick')}</option></select></label>
        <label class="wide">${l('Qısa istək', 'Short brief')}<textarea name="text" rows="2" maxlength="300" placeholder="${l('Məsələn: müştərilərlə podkast yazmaq üçün sakit studiya', 'For example: a quiet studio to record podcasts with clients')}"></textarea></label>
        <button class="btn primary wide" type="submit">${l('Tik', 'Build')}</button>
      </form>
    </details>
    <p role="status" class="world-status" data-status></p>
  </div>`;
document.body.append(dlg);
initDialog(dlg);
const $ = s => dlg.querySelector(s);
const form = $('.world-form'), status = $('[data-status]');

function card(item) {
  const by = item.by === 'staff' ? nameOf(item.agentId) : l('Siz', 'You');
  const builder = item.agentId ? nameOf(item.agentId) : l('direktor seçəcək', 'the director will pick');
  if (item.status === 'proposed') {
    return `<article class="world-card" data-id="${esc(item.id)}"><header><strong>${esc(typeName(item.type))}</strong><small>${l('təklif edən', 'proposed by')}: ${esc(by)}</small></header>
      <p>${esc(item.text)}</p><small>${l('Araşdıracaq', 'Research by')}: ${esc(builder)}</small>
      <div class="acts"><button class="btn sm primary" type="button" data-act="accept">${l('Qəbul et', 'Accept')}</button><button class="btn sm" type="button" data-act="reject">${l('Rədd et', 'Decline')}</button></div></article>`;
  }
  const name = item.spec?.name || typeName(item.type);
  const phase = { researching: l(`${builder} araşdırır`, `${builder} is researching`), building: l('tikilir', 'under construction'), error: l('alınmadı', 'failed') }[item.status] || '';
  return `<article class="world-card" data-id="${esc(item.id)}"><header><strong>${esc(name)}</strong><small>${esc(typeName(item.type))}${item.spec ? ` · ${esc(sizeName(item.spec.size))} · ${item.spec.floors} ${l('mərtəbə', item.spec.floors > 1 ? 'floors' : 'floor')}` : ''}</small></header>
    ${phase ? `<p class="world-phase">${esc(phase)}${item.error ? `: ${esc(item.error)}` : ''}</p>` : `<p>${esc(item.spec?.purpose || '')}</p>`}
    <div class="acts">${item.plot ? `<button class="btn sm" type="button" data-act="show">${l('Göstər', 'Show')}</button>` : ''}${item.status === 'built' ? `<button class="btn sm" type="button" data-act="info">${l('Ətraflı', 'Details')}</button>` : ''}${item.status === 'error' ? `<button class="btn sm" type="button" data-act="demolish">${l('Siyahıdan sil', 'Remove')}</button>` : ''}</div></article>`;
}

function render() {
  if (!world) return;
  const { items, limits, plots } = world;
  const free = plots.filter(p => p.free);
  const bySize = ['S', 'M', 'L'].map(s => `${sizeName(s)} ${free.filter(p => p.size === s).length}`).join(', ');
  $('[data-sum]').textContent = l(
    `Sahələr: ${limits.built}/${limits.maxBuildings} dolu (boş: ${bySize})${limits.daily ? ` · bu gün ${limits.usedToday}/${limits.daily} tikinti` : ''}`,
    `Plots: ${limits.built}/${limits.maxBuildings} used (free: ${bySize})${limits.daily ? ` · today ${limits.usedToday}/${limits.daily} builds` : ''}`);
  const running = items.filter(x => x.status === 'researching' || x.status === 'building');
  $('[data-running]').hidden = !running.length;
  $('[data-run]').innerHTML = running.map(card).join('');
  const props = items.filter(x => x.status === 'proposed');
  $('[data-props]').innerHTML = props.length ? props.map(card).join('') : `<p class="world-empty">${l('Təklif yoxdur. İşçilər bəzən özləri təklif edir, ya da aşağıdan yazın.', 'No proposals. Staff sometimes suggest one, or write your own below.')}</p>`;
  const built = items.filter(x => x.status === 'built' || x.status === 'error');
  $('[data-built]').innerHTML = built.length ? built.map(card).join('') : `<p class="world-empty">${l('Hələ yeni məkan tikilməyib.', 'Nothing has been built yet.')}</p>`;
  const typeSel = form.elements.type, keep = typeSel.value;
  typeSel.innerHTML = TYPES.map(t => {
    const room = free.some(p => t.sizes.some(s => SIZES[s].rank <= SIZES[p.size].rank));
    return `<option value="${t.id}"${room ? '' : ' disabled'}>${esc(l(t.az, t.en))}${room ? '' : l(' (yer yoxdur)', ' (no room)')}</option>`;
  }).join('');
  if (keep) typeSel.value = keep;
  const agentSel = form.elements.agentId, keepAgent = agentSel.value;
  agentSel.innerHTML = `<option value="">${l('Direktor seçsin', 'Let the director pick')}</option>` + Object.entries(world.names || {}).map(([id, n]) => `<option value="${esc(id)}">${esc(n)}</option>`).join('');
  agentSel.value = keepAgent;
}

async function refresh() {
  try {
    world = await request('/api/world');
    syncCampus(world, { names: world.names });
    render(); paintCard();
  } catch (e) { if (dlg.open) status.textContent = e.message; }
}

async function act(id, action, input = {}, button = null) {
  if (busy) return null;
  busy = true; if (button) button.disabled = true;
  status.textContent = l('Göndərilir…', 'Sending…');
  try {
    const item = await request(`/api/world/${encodeURIComponent(id)}/${action}`, input);
    status.textContent = '';
    await refresh();
    return item;
  } catch (e) { status.textContent = e.message; cardStatus.textContent = e.message; toast(e.message); return null; }
  finally { busy = false; if (button) button.disabled = false; }
}

dlg.addEventListener('click', async e => {
  if (e.target.closest('[data-overview]')) { dlg.close(); flyOverview(); return; }
  const b = e.target.closest('[data-act]'); if (!b) return;
  const id = b.closest('[data-id]')?.dataset.id, item = world?.items.find(x => x.id === id); if (!item) return;
  if (b.dataset.act === 'accept') {
    const done = await act(id, 'accept', {}, b);
    if (done) { dlg.close(); flyPlot(done.plot); toast(l(`${nameOf(done.agentId)} araşdırmaya başladı`, `${nameOf(done.agentId)} started researching`)); }
  }
  if (b.dataset.act === 'reject') await act(id, 'reject', {}, b);
  if (b.dataset.act === 'show') { dlg.close(); flyPlot(item.plot); }
  if (b.dataset.act === 'info') openCard(id, b);
  if (b.dataset.act === 'demolish') await act(id, 'demolish', {}, b);
});
form.addEventListener('submit', async e => {
  e.preventDefault();
  if (busy) return;
  const data = new FormData(form), button = form.querySelector('button[type=submit]');
  busy = true; button.disabled = true; status.textContent = l('Göndərilir…', 'Sending…');
  try {
    const item = await request('/api/world/propose', { type: data.get('type'), agentId: data.get('agentId') || undefined, text: String(data.get('text') || '').trim() || `${typeName(data.get('type'))}` });
    form.reset(); $('[data-new]').open = false;
    // Rəhbərin öz istəyi ayrıca təsdiq gözləmir: dərhal araşdırma və tikinti başlayır. Alınmasa təklif siyahıda qalır və səbəb yazılır.
    try {
      if (item?.id) await request(`/api/world/${item.id}/accept`, {});
      status.textContent = l('Tikinti başladı: əvvəl araşdırılır, sonra binanın çölündə tikilir.', 'Construction started: research first, then it is built outside.');
    } catch (err) { status.textContent = l(`Təklif saxlanıldı, amma tikinti başlamadı: ${err.message}`, `Saved as a proposal, but construction did not start: ${err.message}`); }
    await refresh();
    $('#worldPropH').focus({ preventScroll: true });
  } catch (err) { status.textContent = err.message; }
  finally { busy = false; button.disabled = false; }
});
export function openWorld(from = openBtn) {
  status.textContent = '';
  openDialog(dlg, from);
  refresh();
}
openBtn.addEventListener('click', () => {
  if (buildingView() !== 'building') enterFloor('building');
  else document.getElementById('sceneMenuClose')?.click(); // Bina menyusu bağlanır, səhnə görünsün
  openWorld(document.getElementById('btnNavigate') || openBtn);
});

/* ---------------- bina kartı: lövhəyə klik ---------------- */
const cardDlg = document.createElement('dialog');
cardDlg.className = 'dlg world-dlg world-card-dlg'; cardDlg.id = 'worldCard';
cardDlg.setAttribute('aria-labelledby', 'worldCardH');
cardDlg.innerHTML = `<div class="hd"><h3 id="worldCardH"></h3><button class="iconbtn" data-close type="button" aria-label="${l('Bağla', 'Close')}">${icon('x')}</button></div>
  <div class="bd"><p class="world-meta" data-meta></p><div data-body></div>
    <form class="world-rename" data-rename hidden><label>${l('Yeni ad', 'New name')}<input name="name" required minlength="2" maxlength="40"></label><button class="btn sm" type="submit">${l('Adını dəyiş', 'Rename')}</button></form>
    <div class="acts" data-acts></div><p role="status" class="world-status" data-cstatus></p></div>`;
document.body.append(cardDlg);
initDialog(cardDlg);
const cardStatus = cardDlg.querySelector('[data-cstatus]');
let cardId = null;
function paintCard() {
  if (!cardDlg.open || !cardId) return;
  const item = world?.items.find(x => x.id === cardId);
  if (!item) { cardDlg.close(); return; }
  const name = item.spec?.name || typeName(item.type), who = nameOf(item.agentId);
  cardDlg.querySelector('#worldCardH').textContent = name;
  const facts = item.spec ? [typeName(item.type), sizeName(item.spec.size), `${item.spec.floors} ${l('mərtəbə', item.spec.floors > 1 ? 'floors' : 'floor')}`] : [typeName(item.type)];
  cardDlg.querySelector('[data-meta]').textContent = facts.join(' · ');
  const phase = item.status === 'researching' ? l(`${who} bu məkan üçün nümunələri araşdırır.`, `${who} is researching references for this place.`)
    : item.status === 'building' ? l('Tikinti gedir.', 'Construction is underway.') : '';
  cardDlg.querySelector('[data-body]').innerHTML = `${phase ? `<p class="world-phase">${esc(phase)}</p>` : ''}
    ${item.spec?.purpose ? `<h4>${l('Nə üçündür', 'Purpose')}</h4><p>${esc(item.spec.purpose)}</p>` : ''}
    ${item.spec?.story ? `<h4>${l('Hekayəsi', 'Story')}</h4><p>${esc(item.spec.story)}</p>` : ''}
    <p class="small">${item.builtAt ? l(`Tikən: ${esc(who)} · ${esc(when(item.builtAt))}`, `Built by ${esc(who)} · ${esc(when(item.builtAt))}`) : l(`Məsul: ${esc(who)}`, `In charge: ${esc(who)}`)}</p>
    ${item.fallback ? `<p class="world-note small">${l('Qeyd', 'Note')}: ${esc(item.fallback)}</p>` : ''}
    ${item.brief ? `<p><button class="btn sm" type="button" data-brief>${icon('file', 16)}${l('Layihə qeydi', 'Design brief')}</button></p>` : ''}`;
  const ren = cardDlg.querySelector('[data-rename]');
  ren.hidden = item.status !== 'built';
  if (!ren.contains(document.activeElement)) ren.elements.name.value = name;
  cardDlg.querySelector('[data-acts]').innerHTML = `<button class="btn sm" type="button" data-cact="show">${l('Yaxından bax', 'Look closer')}</button>${item.status === 'built' ? `<button class="btn sm danger" type="button" data-cact="demolish">${l('Sök', 'Demolish')}</button>` : ''}`;
}
function openCard(id, from) {
  cardId = id; cardStatus.textContent = '';
  if (dlg.open) dlg.close();
  openDialog(cardDlg, from);
  paintCard();
}
cardDlg.addEventListener('click', async e => {
  const item = world?.items.find(x => x.id === cardId); if (!item) return;
  if (e.target.closest('[data-brief]')) {
    const agent = byId(item.agentId);
    if (agent) { cardDlg.close(); openComputer(agent, item.brief, l('Qeyd faylı tapılmadı.', 'The brief file was not found.')); }
    return;
  }
  const b = e.target.closest('[data-cact]'); if (!b) return;
  if (b.dataset.cact === 'show') { cardDlg.close(); flyPlot(item.plot); }
  if (b.dataset.cact === 'demolish') {
    const name = item.spec?.name || typeName(item.type);
    if (!await confirmDialog({ title: l(`«${name}» sökülsün?`, `Demolish “${name}”?`), text: l('Bina yox olacaq və sahə boşalacaq. Bunu geri qaytarmaq olmur.', 'The building will be removed and the plot freed. This cannot be undone.'),
      ok: l('Sök', 'Demolish'), cancel: l('Saxla', 'Keep it'), danger: true })) return;
    const done = await act(item.id, 'demolish', {}, b);
    if (done) { cardDlg.close(); toast(l(`«${name}» söküldü`, `“${name}” was demolished`)); }
  }
});
cardDlg.querySelector('[data-rename]').addEventListener('submit', async e => {
  e.preventDefault();
  const name = String(new FormData(e.target).get('name') || '').trim();
  const done = await act(cardId, 'rename', { name }, e.target.querySelector('button'));
  if (done) cardStatus.textContent = l('Ad dəyişdi.', 'Renamed.');
});
onCampusPick((id, el) => openCard(id, el));

/* ---------------- canlı hadisələr ---------------- */
live.sub('world', ev => {
  const it = ev.item || {}, a = byId(it.agentId), name = it.spec?.name || typeName(it.type);
  if (ev.phase === 'researching') {
    a?.setActivity?.('world', { id: `world-${it.id}`, kind: 'research', title: l(`${typeName(it.type)} üçün araşdırma`, `Research: ${typeName(it.type)}`) });
    log(a || null, l(`<b>${esc(typeName(it.type))}</b> üçün araşdırmaya başladı`, `started researching a <b>${esc(typeName(it.type))}</b>`));
  }
  if (['building', 'error', 'built'].includes(ev.phase)) a?.setActivity?.('world', null, `world-${it.id}`);
  if (ev.phase === 'building') {
    log(a || null, l(`<b>«${esc(name)}»</b> tikilir`, `<b>${esc(name)}</b> is going up`));
    if (ev.fallback) log(null, `<span class="muted">${esc(ev.fallback)}</span>`);
    if (buildingView() === 'building' && !document.querySelector('dialog[open]')) flyPlot(it.plot);
  }
  if (ev.phase === 'built') { toast(l(`«${name}» tikildi`, `“${name}” is built`)); log(a || null, l(`<b>«${esc(name)}»</b> tikildi`, `finished <b>${esc(name)}</b>`)); }
  if (ev.phase === 'proposed' && it.by === 'staff') log(a || null, l(`tikinti təklif etdi: <b>${esc(typeName(it.type))}</b>`, `proposed building a <b>${esc(typeName(it.type))}</b>`));
  if (ev.phase === 'error') log(a || null, `<span class="muted">${l('tikinti alınmadı', 'construction failed')}: ${esc(it.error || '')}</span>`);
  refresh();
});
live.sub('hello', refresh);
live.sub('staff', () => { if (dlg.open) refresh(); });
refresh();
export const worldState = () => world;

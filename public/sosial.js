// Ulduzgram: lent, yazışma, hesabat. Həm ayrıca səhifədə (sosial.html), həm ofisin içindəki vərəqdə (js/ui.js) işləyir.
// Bütün axtarışlar kök elementin içindədir (data-ug-*), siniflər ug- ilə başlayır: ofisin öz stilləri ilə toqquşmur.
// Server iframe-i qadağan edir (x-frame-options) və internetdən yalnız sosial.html/sosial.js açılır, ona görə modul və onun
// stili bu bir faylda qalır: sosial.html onu səhifə kimi işə salır, ofis isə mountUlduzgram ilə öz vərəqinə qoşur.
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const COLORS = ['#4a5a6a', '#6b4e3d', '#3f5a4a', '#7a5f3e', '#2f3640', '#7a3e33', '#7d6f52', '#55606e', '#5c4a5e', '#46606a'];
const hash = s => { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) | 0; return Math.abs(h); };
const av = (id, name) => `<span class="ug-av" style="background:${COLORS[hash(id) % COLORS.length]}">${esc(String(name).slice(0, 1))}</span>`;
const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'indicə' : m < 60 ? `${m} dəq əvvəl` : m < 1440 ? `${Math.round(m / 60)} saat əvvəl` : new Date(t).toLocaleDateString('az-AZ'); };

// "Şəkil": mövzuya görə sadə illüstrasiya
function photo(kind, seed) {
  const r = n => ((hash(seed + n) % 1000) / 1000);
  const bg = { coffee: '#e9dcc6', desk: '#dfe6e3', cat: '#f1e4d2', city: '#cfdde6', food: '#f3e2cf', notes: '#f6f1e4', plant: '#e3ece0', sunset: '#f2c9a0', screen: '#20242a' }[kind] || '#e9e4da';
  let g = '';
  if (kind === 'coffee') g = `<ellipse cx="200" cy="230" rx="110" ry="22" fill="#c9b48a"/><rect x="140" y="120" width="120" height="110" rx="18" fill="#f7f4ee"/><ellipse cx="200" cy="124" rx="58" ry="12" fill="#6b4a30"/><path d="M260 145 q40 5 30 45 q-8 25 -32 22" fill="none" stroke="#f7f4ee" stroke-width="14"/><path d="M180 95 q10 -20 0 -40 M210 95 q10 -20 0 -40" stroke="#fff" stroke-width="5" fill="none" opacity=".7"/>`;
  else if (kind === 'desk') g = `<rect x="40" y="190" width="320" height="16" fill="#b8936b"/><rect x="130" y="90" width="150" height="95" rx="6" fill="#1f2320"/><rect x="140" y="100" width="130" height="75" fill="#36546b"/><rect x="190" y="185" width="30" height="8" fill="#1f2320"/><rect x="60" y="160" width="40" height="30" fill="#b4643f"/><circle cx="80" cy="148" r="20" fill="#4f6b48"/><rect x="300" y="170" width="16" height="20" fill="#f3d36b"/>`;
  else if (kind === 'cat') g = `<ellipse cx="200" cy="200" rx="110" ry="50" fill="#d98c4a"/><circle cx="290" cy="165" r="45" fill="#d98c4a"/><path d="M262 130 l10 -35 l20 30 Z M300 125 l18 -32 l10 38 Z" fill="#d98c4a"/><path d="M275 165 q6 6 12 0 M300 165 q6 6 12 0" stroke="#2a2522" stroke-width="4" fill="none"/><path d="M100 200 q-60 -10 -40 -60" stroke="#d98c4a" stroke-width="20" fill="none" stroke-linecap="round"/><rect x="40" y="240" width="320" height="20" fill="#2b2d2f"/>`;
  else if (kind === 'city') g = `${[0, 1, 2, 3, 4, 5, 6].map(i => `<rect x="${30 + i * 50}" y="${120 - r(i) * 70}" width="42" height="${160 + r(i) * 70}" fill="${['#8aa1b1', '#6f8797', '#a3b5c2'][i % 3]}"/>`).join('')}<path d="M260 60 q30 -50 60 0 q-10 70 -30 140 q-20 -70 -30 -140" fill="#5d7586"/><rect x="0" y="250" width="400" height="50" fill="#7fa2b4"/>`;
  else if (kind === 'food') g = `<circle cx="200" cy="170" r="105" fill="#f7f4ee"/><circle cx="200" cy="170" r="80" fill="#e9dcc6"/>${[0, 1, 2, 3, 4].map(i => `<ellipse cx="${160 + (i % 3) * 40}" cy="${145 + Math.floor(i / 3) * 45}" rx="26" ry="16" fill="#5f7a3a"/>`).join('')}`;
  else if (kind === 'notes') g = `<rect x="40" y="40" width="320" height="220" fill="#fbfbf8" stroke="#dcd8cf"/>${[0, 1, 2, 3, 4, 5].map(i => `<rect x="${60 + (i % 3) * 100}" y="${60 + Math.floor(i / 3) * 95}" width="80" height="70" fill="${['#f3d36b', '#f2a7a0', '#a9d3b0', '#a8c6e8'][i % 4]}" transform="rotate(${(r(i) - 0.5) * 8} ${100 + (i % 3) * 100} ${95 + Math.floor(i / 3) * 95})"/>`).join('')}`;
  else if (kind === 'plant') g = `<rect x="160" y="190" width="80" height="70" rx="8" fill="#b4643f"/>${[0, 1, 2, 3, 4, 5].map(i => `<ellipse cx="${200 + Math.sin(i) * 45}" cy="${150 - i * 12}" rx="38" ry="18" fill="${i % 2 ? '#4f6b48' : '#647f56'}" transform="rotate(${i * 30 - 75} ${200 + Math.sin(i) * 45} ${150 - i * 12})"/>`).join('')}`;
  else if (kind === 'sunset') g = `<circle cx="200" cy="190" r="70" fill="#e98a52"/><rect x="0" y="200" width="400" height="100" fill="#36546b"/>${[0, 1, 2].map(i => `<rect x="${60 + i * 25}" y="${215 + i * 18}" width="${280 - i * 50}" height="6" fill="#e98a52" opacity=".6"/>`).join('')}`;
  else g = `<rect x="30" y="30" width="340" height="240" rx="8" fill="#2a2e2b"/>${[0, 1, 2, 3, 4, 5, 6, 7].map(i => `<rect x="${60 + i * 38}" y="${240 - 40 - r(i) * 140}" width="24" height="${40 + r(i) * 140}" fill="#5f7f6c"/>`).join('')}`;
  return `<svg viewBox="0 0 400 300" role="img" aria-label="${esc(kind)}"><rect width="400" height="300" fill="${bg}"/>${g}</svg>`;
}


const get = u => fetch(u, { cache: 'no-store' }).then(r => (r.ok ? r.json() : Promise.reject(r.status)));
function sourcesList(sources) {
  const links = (Array.isArray(sources) ? sources : []).slice(0, 6).flatMap(source => {
    try {
      const url = new URL(source?.url);
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return [];
      return [`<a href="${esc(url.href)}" target="_blank" rel="noopener noreferrer">${esc(source.title || url.hostname)}</a>`];
    } catch { return []; }
  });
  return links.length ? `<div class="ug-sources">${links.join('')}</div>` : '';
}

// root içində: [data-ug-view] (məzmun), [data-ug-nav] button[data-v] (bölmələr), [data-ug-sim] (demo nişanı, istəyə görə).
// Qaytarır: show(postId) — açır və lazımsa posta sürüşür; stop() — 5 saniyəlik yenilənməni dayandırır.
export function mountUlduzgram(root) {
  addStyle();
  const viewEl = root.querySelector('[data-ug-view]'), navButtons = [...root.querySelectorAll('[data-ug-nav] button[data-v]')];
  let view = 'feed', curThread = null, openPostId = '', timer = null;
  const focusedIn = sel => root.contains(document.activeElement) ? document.activeElement.closest(sel) : null;

  async function renderFeed() {
    const posts = await get('/api/social/feed');
    if (focusedIn('.ug-post') && !openPostId) return;
    viewEl.innerHTML = `<div class="ug-feed">${posts.length ? posts.map(p => `<article id="post-${esc(p.id)}" class="ug-post ug-card">
      <div class="ug-hd">${av(p.author, p.name)}<div><b>${esc(p.name)}</b><small>${esc(p.role || '')} · ${ago(p.at)}${p.inquiryId ? (p.mode === 'demo' ? ' · Demo araşdırması' : ' · Araşdırma qeydi') : ''}</small></div></div>
      ${p.inquiryId ? '' : p.img ? `<img class="ug-ph" src="/api/social/photo?id=${encodeURIComponent(p.id)}" width="960" height="720" loading="lazy" alt="${esc(p.name)} ofisdə çəkib">` : photo(p.photo, p.id)}
      <div class="ug-tx">${esc(p.text)}</div>
      ${p.inquiryId ? sourcesList(p.sources) : ''}
      <div class="ug-meta">${p.likes.length ? `${p.likes.length} bəyənmə: ${esc(p.likeNames.slice(0, 4).join(', '))}${p.likes.length > 4 ? '…' : ''}` : 'Hələ bəyənən yoxdur'}</div>
      ${p.comments.length ? `<div class="ug-cm">${p.comments.slice(-4).map(c => `<div><b>${esc(c.name)}</b> ${esc(c.text)}</div>`).join('')}</div>` : ''}
    </article>`).join('') : '<div class="ug-empty">Hələ post yoxdur. Komanda tezliklə nəsə paylaşacaq.</div>'}</div>`;
    const requested = openPostId && viewEl.querySelector(`#${CSS.escape(openPostId)}`);
    if (requested) { requested.classList.add('ug-target'); requested.scrollIntoView({ block: 'start' }); }
    openPostId = '';
  }
  async function renderChat() {
    const list = await get('/api/social/chats');
    if (!curThread && list[0]) curThread = list[0].id;
    const c = curThread ? await get('/api/social/chat?id=' + encodeURIComponent(curThread)) : { messages: [] };
    const t = list.find(x => x.id === curThread);
    viewEl.innerHTML = `<div class="ug-chat"><div class="ug-threads ug-card">${list.length ? list.map(x => `<button type="button" data-t="${esc(x.id)}" aria-pressed="${x.id === curThread}">${av(x.id, x.title)}<span class="ug-t"><b>${esc(x.title)}</b><small>${x.last ? `${esc(x.last.name)}: ${esc(x.last.text)}` : ''}</small></span></button>`).join('') : '<div class="ug-empty">Yazışma yoxdur.</div>'}</div>
      <div class="ug-msgs ug-card"><div class="ug-top">${esc(t?.title || '')}<span> ${t ? '· ' + esc(t.members.join(', ')) : ''}</span></div>
      <div class="ug-list" data-ug-ml>${c.messages.map(m => `<div class="ug-bub"><small>${esc(m.name)}</small>${esc(m.text)}<i>${new Date(m.at).toLocaleTimeString('az-AZ', { hour: '2-digit', minute: '2-digit' })}</i></div>`).join('') || '<div class="ug-empty">Mesaj yoxdur.</div>'}</div></div></div>`;
    viewEl.querySelectorAll('[data-t]').forEach(b => (b.onclick = () => { curThread = b.dataset.t; renderChat(); }));
    const ml = viewEl.querySelector('[data-ug-ml]'); if (ml) ml.scrollTop = ml.scrollHeight;
  }
  async function renderReport() {
    const { people, usage } = await get('/api/social/report');
    const max = Math.max(1, ...people.map(p => p.total.minutes));
    viewEl.innerHTML = `<div class="ug-card ug-tbl"><p class="ug-note">Kim sosial şəbəkədə nə qədər vaxt keçirir: hər post ~5 dəq, şərh ~2, mesaj ~1, bəyənmə yarım dəqiqə sayılır. Abunəliyə sorğular son saatda: ${usage.llmLastHour}/${usage.max}.</p>
      <table><thead><tr><th>Ad</th><th>Bu gün</th><th>Cəmi vaxt</th><th></th><th>Post</th><th>Şərh</th><th>Mesaj</th><th>Bəyənmə</th><th>Son aktivlik</th></tr></thead><tbody>
      ${people.map(p => `<tr class="${p.hired ? '' : 'ug-off'}"><td>${esc(p.name)}<br><small>${esc(p.role)}${p.hired ? '' : ' · işləmir'}</small></td>
        <td class="ug-num">${Math.round(p.today.minutes)} dəq</td><td class="ug-num">${p.total.minutes} dəq</td><td><span class="ug-bar"><i style="width:${Math.round(p.total.minutes / max * 100)}%"></i></span></td>
        <td class="ug-num">${p.total.posts}</td><td class="ug-num">${p.total.comments}</td><td class="ug-num">${p.total.messages}</td><td class="ug-num">${p.total.likes}</td><td>${p.last ? ago(p.last) : 'yoxdur'}</td></tr>`).join('')}
      </tbody></table></div>`;
  }
  const render = () => {
    const t = focusedIn('[data-t]')?.dataset.t;
    return (view === 'feed' ? renderFeed() : view === 'chat' ? renderChat() : renderReport())
      .then(() => { if (t) viewEl.querySelector(`[data-t="${CSS.escape(t)}"]`)?.focus(); })
      .catch(e => { viewEl.innerHTML = `<div class="ug-empty">Açılmadı (${esc(e)}). Server işləyirmi?</div>`; });
  };
  const setView = v => {
    view = v;
    for (const b of navButtons) b.setAttribute('aria-pressed', String(b.dataset.v === v));
  };
  for (const b of navButtons) b.onclick = () => { setView(b.dataset.v); render(); };
  // Server demo və ya simulyasiya rejimindədirsə, yazılar və yazışmalar modelin yox, nümunədir: bunu bir dəfə göstər.
  const sim = root.querySelector('[data-ug-sim]');
  if (sim) fetch('/api/health', { cache: 'no-store' }).then(r => r.json()).then(h => { if (h.mode !== 'live') sim.innerHTML = '<span class="ug-chip" title="Yazılar və yazışmalar nümunədir">demo, nümunə məzmun</span>'; }).catch(() => {});
  const stop = () => { clearInterval(timer); timer = null; };
  return {
    show(postId = '') {
      if (/^[\w-]{1,64}$/.test(postId)) { openPostId = 'post-' + postId; setView('feed'); }
      render();
      stop();
      timer = setInterval(() => { if (!document.hidden && !(view === 'chat' && window.getSelection()?.toString())) render(); }, 5000);
    },
    stop,
  };
}

// Stil bir dəfə əlavə olunur (sosial.html və ofis eyni qaydaları işlədir). Tokenlər css/tokens.css-dəndir.
const STYLE = `
.ug-card{background:var(--bg-raised);border:1px solid var(--line);border-radius:var(--r)}
.ug-av{width:36px;height:36px;border-radius:50%;display:grid;place-items:center;color:#fff;font-size:var(--fs-2);font-weight:600;flex:none}
.ug-chip{display:inline-flex;align-items:center;height:24px;padding:0 var(--s2);border:1px solid var(--wait);border-radius:var(--r-pill);font-size:var(--fs-1);color:var(--wait);background:var(--wait-soft);white-space:nowrap}
.ug-feed{max-width:560px;margin:0 auto;display:flex;flex-direction:column;gap:var(--s4)}
.ug-post{overflow:hidden;scroll-margin-top:var(--s4)}
.ug-post.ug-target{outline:2px solid var(--acc);outline-offset:2px}
.ug-hd{display:flex;gap:10px;align-items:center;padding:var(--s3) 14px}
.ug-hd small{display:block;color:var(--ink-2);font-size:var(--fs-1)}
.ug-post svg,.ug-post img.ug-ph{display:block;width:100%;height:auto;aspect-ratio:4/3;background:var(--bg-sunk)}
.ug-tx{padding:10px 14px 4px;font-size:var(--fs-2);line-height:1.5}
.ug-sources{display:flex;flex-wrap:wrap;gap:4px 10px;padding:5px 14px 10px;font-size:var(--fs-1)}
.ug-sources a{color:var(--acc);overflow-wrap:anywhere;text-underline-offset:3px}
.ug-meta{padding:0 14px 6px;color:var(--ink-2);font-size:var(--fs-1)}
.ug-cm{padding:0 14px var(--s3);font-size:var(--fs-2)}
.ug-cm div{padding:2px 0} .ug-cm b{font-weight:600}
.ug-chat{display:grid;grid-template-columns:300px minmax(0,1fr);gap:var(--s4);height:calc(100dvh - 100px)}
.ug-threads{overflow:auto;padding:var(--s2)}
.ug-threads button{display:flex;gap:10px;width:100%;min-height:var(--hit);text-align:left;padding:10px;border-radius:var(--r);align-items:center}
.ug-threads button:hover{background:var(--bg-sunk)}
.ug-threads button[aria-pressed=true]{background:var(--acc-soft)}
.ug-t{min-width:0;flex:1} .ug-t b{display:block;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ug-t small{display:block;color:var(--ink-2);font-size:var(--fs-1);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ug-msgs{display:flex;flex-direction:column;overflow:hidden;min-height:0}
.ug-top{padding:var(--s3) var(--s4);border-bottom:1px solid var(--line);font-weight:600}
.ug-top span{font-weight:400;color:var(--ink-2);font-size:var(--fs-1)}
.ug-list{flex:1;overflow:auto;padding:var(--s4);display:flex;flex-direction:column;gap:var(--s2)}
.ug-bub{max-width:75%;padding:var(--s2) var(--s3);border-radius:var(--r);background:var(--bg-sunk);align-self:flex-start;font-size:var(--fs-2)}
.ug-bub small{display:block;font-size:var(--fs-1);color:var(--acc);font-weight:600}
.ug-bub i{display:block;font-style:normal;font-size:var(--fs-1);color:var(--ink-3);text-align:right}
.ug-tbl{overflow-x:auto;padding:var(--s4)}
.ug-tbl table{width:100%;border-collapse:collapse;font-size:var(--fs-2)}
.ug-tbl th,.ug-tbl td{text-align:left;padding:10px var(--s3);border-bottom:1px solid var(--line)} .ug-tbl th{font-size:var(--fs-1);color:var(--ink-2);font-weight:600}
.ug-tbl td small{color:var(--ink-2);font-size:var(--fs-1)}
.ug-num{font-variant-numeric:tabular-nums}
.ug-off{opacity:.7}
.ug-bar{display:block;height:6px;border-radius:3px;background:var(--acc-soft);overflow:hidden;width:120px} .ug-bar i{display:block;height:100%;background:var(--acc)}
.ug-empty{color:var(--ink-2);text-align:start;padding:var(--s5) var(--s4);border:1px solid var(--line);border-radius:var(--r);background:var(--bg-raised)}
.ug-note{color:var(--ink-2);font-size:var(--fs-1);margin:0 0 var(--s3)}
.ug-nav{display:flex;gap:var(--s1)}
.ug-nav button{min-height:var(--hit);padding:0 var(--s3);border-radius:var(--r);color:var(--ink-2);font-weight:600}
.ug-nav button:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
.ug-nav button:hover{background:var(--bg-sunk);color:var(--ink)}
.ug-nav button[aria-pressed=true]{background:var(--acc-soft);color:var(--acc)}
@media (max-width:760px){
  .ug-chat{grid-template-columns:minmax(0,1fr);height:auto}
  .ug-threads{max-height:240px}
  .ug-msgs{height:60dvh}
}
@media (max-width:480px){.ug-nav{width:100%} .ug-nav button{flex:1}}
`;
function addStyle() {
  if (document.getElementById('ugStyle')) return;
  const el = document.createElement('style'); el.id = 'ugStyle'; el.textContent = STYLE; document.head.append(el);
}

// Ayrıca səhifə (sosial.html): özü işə düşür. Telefondan giriş ayarı burada yoxdur: o yalnız ofisin İdarəetmə panelindədir.
if (document.body?.dataset.page === 'ulduzgram') {
  const post = /^#post-[\w-]{1,64}$/.test(location.hash) ? location.hash.slice(6) : '';
  mountUlduzgram(document.body).show(post);
}

// Ofisin səsi: real yazılar (CC0 / ictimai mülkiyyət, mənbələr public/audio/office/CREDITS.md-də), heç biri yerində sintez edilmir.
// Səs standart olaraq bağlıdır, «Ofis səsi» düyməsi ilə açılır; həcm sürgüsü ilə birlikdə localStorage-da qalır.
// Fayllar yalnız səs ilk dəfə açılanda yüklənir (bağlı ikən şəbəkə sorğusu yoxdur), bir dəfə dekod olunub yaddaşda qalır.
// Səhnə səsləri məkanlıdır: kameradan uzaqlıq həcmi, sağ/sol mövqe stereo panı verir, uzaqda susur.
// Eyni anda ən çox MAX_VOICES qısa səs çalır; yer yoxdursa daha vacib səs (bildiriş, pişik, danışıq) ayaq səsini kəsir.
// Personajları yalnız oxuyur (agents.js-ə yazmır): yerimə (walkPhase), oturma (sit), replika (flashText, mouthT, bubbleText).
import { officeText as l } from './locale.js';
import { FEMALE } from './cute.js';
import { ENTRY } from './agents.js';

const preference = 'marketinq-office-audio';
const volumePreference = 'marketinq-office-audio-volume';
const uiControl = 'button:not(:disabled), a[href], select, summary, [role=button]:not([aria-disabled=true]), input:is([type=checkbox],[type=radio])';
const speakerIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4Z"/><path class="audio-on" d="M16 9a5 5 0 0 1 0 6m2.5-9a9 9 0 0 1 0 12"/><path class="audio-off" d="m16 10 4 4m0-4-4 4"/></svg>';
const MASTER = 0.58;
export const MAX_VOICES = 4;
// Prioritet: ayaq səsi ən aşağı, bildiriş/pişik/interfeys ən yuxarı.
const STEP = 0, SCENE = 1, TALK = 2, TOP = 3;
const PRINTER = { x: -12, y: 0, z: -0.6 };
const KITCHEN_UP = { x: -16.4, y: 4.45, z: 6.1 };
const COFFEE_POIS = new Set(['coffee', 'coffee3', 'tea']);
// Xalçalar və xalçalı otaqlar [mərkəz x, mərkəz z, en, dərinlik]: üstündə addım daha yumşaq və boğuqdur.
const OFFICE_RUGS = [[-6.75, 0.75, 5.15, 5.1], [-16.5, -10.5, 7, 7], [16.5, -10.75, 7, 6.5], [16.5, 10.5, 5, 4]];
const REST_RUGS = [[-12, 7.82, 1.38, 9.28], [-18.65, 13.1, 2.26, 1.46], [-8.05, 5.26, 5.58, 3.86], [-8.1, 10.7, 5.66, 4.78]];

/* ---------------- səs faylları ---------------- */
// loop: [başlanğıc, uzunluq] — fayl kənarlarında artıq hissə var, mp3 boşluğu dövrəyə düşmür.
// sprite: bir faylda bir neçə ayrı yazı [başlanğıc, uzunluq]; hər çalınışda biri təsadüfi seçilir.
const office = name => new URL(`../audio/office/${name}.mp3`, import.meta.url);
const SOUNDS = {
  room: { url: office('room'), loop: [0.25, 16] },
  hvac: { url: office('hvac'), loop: [0.25, 10] },
  murmur: { url: office('murmur') },
  typing: { url: office('typing'), sprite: [[0.1, 1.55], [1.77, 2.23], [4.12, 2.55], [6.79, 1.75], [8.66, 1.86], [10.64, 1.3], [12.06, 2.43], [14.61, 2.58], [17.31, 2.4], [19.83, 1.84], [21.79, 2.44]] },
  keys: { url: office('keys'), sprite: [[0.1, 0.24], [0.46, 0.24], [0.82, 0.24], [1.18, 0.24], [1.54, 0.24], [1.9, 0.24]] },
  clicks: { url: office('clicks'), sprite: [[0.1, 0.16], [0.38, 0.113], [0.613, 0.165], [0.898, 0.17]] },
  steps: { url: office('steps'), sprite: [[0.1, 0.3], [0.52, 0.3], [0.94, 0.3], [1.36, 0.3], [1.78, 0.3], [2.2, 0.3], [2.62, 0.242], [2.982, 0.3], [3.402, 0.242], [3.764, 0.242]] },
  chair: { url: office('chair'), sprite: [[0.1, 1], [1.22, 1.1], [2.44, 1], [3.56, 0.978], [4.658, 0.9], [5.678, 1]] },
  paper: { url: office('paper'), sprite: [[0.1, 0.619], [0.839, 0.43], [1.389, 0.231], [1.74, 0.8], [2.66, 0.9], [3.68, 0.798]] },
  kitchen: { url: office('kitchen'), sprite: [[0.1, 1.2], [1.42, 1.5], [3.04, 0.8], [3.96, 1]] },
  printer: { url: office('printer') },
  coffee: { url: office('coffee') },
  door: { url: office('door') },
  notify: { url: office('notify') },
  meow: { url: new URL('../audio/cat-meow.mp3', import.meta.url) },
};
const TOTAL = Object.keys(SOUNDS).length;

let buttons = [], sliders = [], audio, enabled = false, remembered = false, volume = 0.8;
let camera, listener = null, focus = 0, currentView = 'office', roomMix = '', scan = 0, lastMeow = -Infinity;
let resync = true, nextAmbient = 4, nextPrinter = 0, nextKitchen = 0, nextAnyStep = 0, lastChime = -Infinity;
const states = new WeakMap();
const leaving = new Map();
const stats = { started: {}, peak: 0, dropped: 0, stolen: 0 };
const fade = (param, value, time, speed = 0.15) => {
  param.cancelScheduledValues(time);
  param.setTargetAtTime(value, time, speed);
};
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pick = list => list[Math.floor(Math.random() * list.length)];
function hashOf(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967295;
}

function background(context, output, frequency) {
  const gain = context.createGain();
  gain.gain.value = 0;
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.value = 0.5;
  filter.frequency.value = frequency;
  filter.connect(gain);
  gain.connect(output);
  return { gain, filter };
}

function createAudio(AudioContext) {
  const context = new AudioContext();
  const master = context.createGain();
  master.gain.value = 0;
  master.connect(context.destination);
  const room = background(context, master, 5000);
  const hvac = background(context, master, 2000);
  const panner = typeof context.createStereoPanner === 'function';
  // Sabit səs yuvaları: gain → filtr (xalça üstündə addım boğuq olsun) → pan. Hər səs üçün yalnız mənbə yaradılır.
  const slots = Array.from({ length: MAX_VOICES }, () => {
    const gain = context.createGain(), filter = context.createBiquadFilter(), pan = panner ? context.createStereoPanner() : null;
    gain.gain.value = 0;
    filter.type = 'lowpass';
    filter.frequency.value = 16000;
    gain.connect(filter);
    if (pan) { filter.connect(pan); pan.connect(master); } else filter.connect(master);
    return { gain, filter, pan, source: null, prio: 0, inScene: false, at: 0 };
  });
  return { context, master, room, hvac, slots, buffers: {}, loading: null, loaded: 0 };
}

function startLoop(name, bed) {
  const buffer = audio.buffers[name], [start, length] = SOUNDS[name].loop;
  const source = audio.context.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  source.loopStart = start;
  source.loopEnd = Math.min(start + length, buffer.duration);
  source.officeSound = name;
  source.connect(bed.filter);
  // hər dəfə dövrənin təsadüfi yerindən: səs açılanda eyni an təkrarlanmasın
  source.start(0, start + Math.random() * length * 0.9);
  stats.started[name] = (stats.started[name] || 0) + 1;
}

// Bütün fayllar bir dəfə: səs ilk açılanda. Hər biri gələn kimi istifadəyə hazırdır; gəlməyən səs sadəcə çalınmır.
function loadSounds(channel) {
  channel.loading ??= Promise.all(Object.entries(SOUNDS).map(([name, sound]) => fetch(sound.url).then(response => {
    if (!response.ok) throw new Error('Office audio unavailable: ' + name);
    return response.arrayBuffer();
  }).then(bytes => channel.context.decodeAudioData(bytes)).then(buffer => {
    channel.buffers[name] = buffer;
    channel.loaded++;
    if (name === 'room') startLoop('room', channel.room);
    if (name === 'hvac') startLoop('hvac', channel.hvac);
    return buffer;
  }).catch(() => null)));
  return channel.loading;
}

function playbackReady() {
  return enabled && !document.hidden && audio?.context.state === 'running';
}

/* ---------------- səs yuvaları ---------------- */
function release(slot) {
  const source = slot.source;
  slot.source = null;
  if (!source) return;
  try { source.stop(); } catch { /* artıq dayanıb */ }
  source.disconnect();
}
function pickSlot(prio) {
  let free = null, victim = null;
  for (const slot of audio.slots) {
    if (!slot.source) { free ??= slot; continue; }
    if (slot.prio < prio && (!victim || slot.prio < victim.prio || (slot.prio === victim.prio && slot.at < victim.at))) victim = slot;
  }
  if (free) return free;
  if (victim) stats.stolen++;
  return victim;
}
function activeVoices() {
  let count = 0;
  for (const slot of audio.slots) if (slot.source) count++;
  return count;
}

// name: SOUNDS açarı. Sprite-dan təsadüfi biri, slice verilibsə [offset, uzunluq], yoxsa bütün fayl.
// Kəsilən parçanın kənarları yumşaldılır. muffle > 0: o tezlikdən yuxarısı kəsilir (xalça).
function play(name, level, { pan = 0, speed = 1, inScene = false, prio = TOP, label = name, when = 0, slice = null, muffle = 0 } = {}) {
  const buffer = audio?.buffers[name];
  if (!buffer || !playbackReady() || !(level > 0.0005)) return 0;
  const slot = pickSlot(prio);
  if (!slot) { stats.dropped++; return 0; }
  release(slot);
  const part = slice || (SOUNDS[name].sprite ? pick(SOUNDS[name].sprite) : null);
  const offset = part ? Math.min(part[0], buffer.duration - 0.05) : 0;
  const length = part ? Math.min(part[1], buffer.duration - offset) : buffer.duration;
  const { context } = audio, now = context.currentTime, at = Math.max(now, when);
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.value = speed;
  source.officeSound = label;
  const gain = slot.gain.gain, out = length / speed;
  gain.cancelScheduledValues(now);
  gain.setValueAtTime(0, at);
  gain.linearRampToValueAtTime(level, at + 0.006);
  gain.setTargetAtTime(0, at + Math.max(0.02, out - 0.05), 0.015);
  slot.filter.frequency.cancelScheduledValues(now);
  slot.filter.frequency.setValueAtTime(muffle || 16000, at);
  if (slot.pan) { slot.pan.pan.cancelScheduledValues(now); slot.pan.pan.setValueAtTime(pan, at); }
  source.connect(slot.gain);
  slot.source = source; slot.prio = prio; slot.inScene = inScene; slot.at = at;
  source.onended = () => {
    if (slot.source === source) slot.source = null;
    source.disconnect();
  };
  source.start(at, offset, length);
  stats.started[label] = (stats.started[label] || 0) + 1;
  stats.peak = Math.max(stats.peak, activeVoices());
  return out;
}

function pause() {
  if (!audio) return;
  const time = audio.context.currentTime;
  audio.master.gain.cancelScheduledValues(time);
  audio.master.gain.setValueAtTime(0, time);
  for (const slot of audio.slots) release(slot);
  void audio.context.suspend().catch(() => {});
}

async function resume() {
  if (!audio || !enabled || document.hidden) return;
  try {
    await audio.context.resume();
    resync = true;
    if (playbackReady()) fade(audio.master.gain, MASTER * volume, audio.context.currentTime, 0.065);
  } catch {
    enabled = false;
    updateButtons();
  }
}

function updateButtons() {
  for (const button of buttons) {
    button.setAttribute('aria-pressed', String(enabled));
    button.title = enabled ? l('Ofis səsini söndür', 'Mute office audio') : l('Ofis səsini aç', 'Enable office audio');
  }
  for (const slider of sliders) slider.value = String(Math.round(volume * 100));
}

function setEnabled(on, AudioContext) {
  if (on && !audio) {
    try { audio = createAudio(AudioContext); }
    catch { return; }
  }
  enabled = on;
  remembered = on;
  try { localStorage.setItem(preference, String(on)); } catch { /* storage can be restricted */ }
  updateButtons();
  if (on) {
    resync = true;
    void resume();
    void loadSounds(audio);
  } else pause();
}

function setVolume(value) {
  volume = clamp(Number(value) || 0, 0, 1);
  try { localStorage.setItem(volumePreference, String(volume)); } catch { /* storage can be restricted */ }
  updateButtons();
  if (playbackReady()) fade(audio.master.gain, MASTER * volume, audio.context.currentTime, 0.05);
}

export function mountOfficeAudio() {
  if (buttons.length) return;
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return;
  try {
    remembered = localStorage.getItem(preference) === 'true';
    const saved = localStorage.getItem(volumePreference);
    if (saved !== null && saved !== '' && Number.isFinite(Number(saved))) volume = clamp(Number(saved), 0, 1);
  } catch { /* storage can be restricted */ }
  for (const [containerId, buttonId, showText] of [
    ['sceneViewTools', 'btnOfficeAudioQuick', false],
    ['sceneTools', 'btnOfficeAudio', true],
    ['moreView', 'btnOfficeAudioMore', true], // telefonda «Daha çox» vərəqi
  ]) {
    const container = document.getElementById(containerId);
    if (!container) continue;
    const button = document.createElement('button');
    button.id = buttonId;
    button.type = 'button';
    button.className = (showText ? 'btn' : 'iconbtn') + ' office-audio-toggle';
    const label = l('Ofis səsi', 'Office audio');
    button.setAttribute('aria-label', label);
    button.innerHTML = speakerIcon + (showText ? '<span>' + label + '</span>' : '');
    button.addEventListener('click', event => {
      if (event.isTrusted) setEnabled(!enabled, AudioContext);
    });
    buttons.push(button);
    container.append(button);
    if (!showText) continue;
    // Həcm sürgüsü toggle-un yanında: masaüstündə İdarəetmə → Ayarlar, telefonda «Daha çox».
    const row = document.createElement('label');
    row.className = 'office-audio-volume';
    const text = document.createElement('span');
    text.textContent = l('Həcm', 'Volume');
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = '0';
    slider.max = '100';
    slider.step = '5';
    slider.id = buttonId + 'Volume';
    slider.setAttribute('aria-label', l('Ofis səsinin həcmi', 'Office sound volume'));
    slider.addEventListener('input', () => setVolume(slider.value / 100));
    row.append(text, slider);
    sliders.push(slider);
    container.append(row);
  }
  updateButtons();
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause();
    else void resume();
  });
  document.addEventListener('click', event => {
    if (!event.isTrusted || !(event.target instanceof Element) || event.target.closest('.office-audio-toggle')) return;
    if (!event.target.closest(uiControl + ', #stage canvas')) return;
    // A saved preference takes effect at the first deliberate interaction of the new page.
    if (remembered && !enabled) setEnabled(true, AudioContext);
    else if (playbackReady()) play('clicks', 0.13, { speed: rand(0.96, 1.04), label: 'click' });
  }, { capture: true });
  document.addEventListener('keydown', event => {
    if (!event.isTrusted || !playbackReady() || event.repeat || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    if (!(event.target instanceof Element) || !event.target.closest('textarea, input[type=text], input[type=search], [contenteditable=true]')) return;
    if (event.key.length === 1 || event.key === 'Backspace' || event.key === 'Enter') {
      play('keys', rand(0.1, 0.13), { speed: rand(0.94, 1.06), label: 'input-key' });
    }
  }, { capture: true });
}

/* ---------------- məkan ---------------- */
const sp = { volume: 0, pan: 0 };
// Nəticə paylaşılan obyektdədir (kadrda yeni obyekt yaradılmır): çağıran rəqəmləri dərhal götürməlidir.
// Eşidən nöqtə kameranın baxdığı hədəfdir (listener), üstəgəl kameranın ondan uzaqlığının bir hissəsi: ümumi görünüşdə
// bütün ofis sakitcə eşidilir, yaxınlaşanda yaxındakı masa aydınlaşır, uzaqdakılar susur. Hədəf verilməyibsə kameradan ölçülür.
function spatial(position, reach) {
  if (!camera?.position || !position) { sp.volume = 0.5; sp.pan = 0; return sp; }
  const dx = position.x - camera.position.x;
  const dy = (position.y || 0) - camera.position.y;
  const dz = position.z - camera.position.z;
  const fromCamera = Math.max(Math.hypot(dx, dy, dz), 1);
  const distance = listener
    ? Math.hypot(position.x - listener.x, (position.y || 0) - listener.y, position.z - listener.z) + focus * 0.25
    : fromCamera;
  const q = camera.quaternion;
  const right = q ? dx * (1 - 2 * (q.y * q.y + q.z * q.z)) + dy * (2 * (q.x * q.y + q.w * q.z)) + dz * (2 * (q.x * q.z - q.w * q.y)) : dx;
  sp.volume = (1 - Math.min(distance / reach, 1)) ** 1.5;
  sp.pan = Math.max(-0.8, Math.min(0.8, right / fromCamera));
  return sp;
}
function inside(rugs, x, z) {
  for (const rug of rugs) if (Math.abs(x - rug[0]) < rug[2] / 2 && Math.abs(z - rug[1]) < rug[3] / 2) return true;
  return false;
}
const onRug = position => inside((position.y || 0) > 2 ? REST_RUGS : OFFICE_RUGS, position.x, position.z);

export function playOfficeMeow(position) {
  if (!playbackReady() || currentView !== 'office' || performance.now() - lastMeow < 1500) return;
  const { volume: near, pan } = spatial(position, 39);
  if (near < 0.02) return;
  lastMeow = performance.now();
  if (audio.buffers.meow) play('meow', 0.37 * near, { pan, inScene: true });
  else {
    const triggered = lastMeow;
    void loadSounds(audio).then(() => {
      if (currentView === 'office' && triggered === lastMeow && performance.now() - triggered < 650) play('meow', 0.37 * near, { pan, inScene: true });
    });
  }
}

// Bildiriş: söhbət cavabı bitdi və ya iş hazır oldu. Məkansızdır, otaq səsindən yüksək deyil.
export function playOfficeChime(kind = 'done') {
  if (!playbackReady() || performance.now() - lastChime < 1200) return;
  lastChime = performance.now();
  const reply = kind === 'reply';
  play('notify', reply ? 0.06 : 0.07, { speed: reply ? 1.12 : 1, label: reply ? 'chime-reply' : 'chime-done' });
}

// İşə götürmə: giriş qapısı dərhal yumşaq örtülür. Çıxma: personaj girişdən çıxıb səhnədən gedəndə (updateOfficeAudio izləyir).
export function officeStaffSound(phase, agent) {
  if (phase === 'fire' && agent) { leaving.set(agent, performance.now() + 90000); return; }
  if (phase === 'hire' && playbackReady() && currentView === 'office') door();
}
function door() {
  const { volume: near, pan } = spatial({ x: ENTRY.x, y: 1.2, z: ENTRY.z }, 48);
  if (near > 0.01) play('door', 0.14 * near, { pan, inScene: true });
}

// Yoxlama və sazlama üçün: hazırkı fon, səs sayı, çalınan səslərin sayı, yüklənən faylların sayı.
export function officeAudioDebug() {
  return { enabled, volume, view: currentView, mix: roomMix, maxVoices: MAX_VOICES, active: audio ? activeVoices() : 0,
    peak: stats.peak, dropped: stats.dropped, stolen: stats.stolen, started: { ...stats.started },
    loaded: audio ? audio.loaded : 0, total: TOTAL,
    room: audio ? +audio.room.gain.gain.value.toFixed(3) : 0, hvac: audio ? +audio.hvac.gain.gain.value.toFixed(3) : 0 };
}

/* ---------------- hər kadr ---------------- */
// Fon: [otaq səsi, filtr tezliyi, ventilyasiya uğultusu]. Gecə ofis boşdur: yalnız ventilyasiya.
const MIXES = {
  outside: [0.02, 900, 0], 'office-day': [0.05, 5000, 0], 'office-night': [0, 3000, 0.06],
  'rest-day': [0.035, 1600, 0.02], 'rest-night': [0, 1200, 0.05],
};
// Ən yaxın iki yeriyən və iki yazan (yuvaları ayaq və klaviatura səsləri doldurmasın). Massivlər bir dəfə yaradılır.
const walkers = Array.from({ length: 2 }, () => ({ volume: 0, pan: 0, rate: 1, soft: false, state: null }));
const typists = Array.from({ length: 2 }, () => ({ volume: 0, pan: 0, state: null, reading: false }));
function insert(list, volume) {
  let i = list.length - 1;
  if (volume <= list[i].volume) return null;
  const spare = list[i];
  while (i > 0 && list[i - 1].volume < volume) { list[i] = list[i - 1]; i--; }
  list[i] = spare;
  spare.volume = volume;
  return spare;
}

function stateOf(agent, position) {
  let state = states.get(agent);
  if (!state) {
    const id = String(agent.id || agent.def?.id || '');
    const female = agent.def?.gender ? agent.def.gender === 'f' : FEMALE.has(id);
    const h = hashOf(id || String(Math.random()));
    state = { phase: agent.walkPhase || 0, x: position.x, z: position.z, distance: 0, sit: agent.sit ?? 0,
      bubble: agent.bubbleText || '', flash: agent.flashT > 0 ? agent.flashText || '' : '', mouth: agent.mouthT || 0,
      typing: false, nextKey: 0, nextTalk: 0, nextStep: 0, coffee: null,
      stepRate: 0.94 + h * 0.12, voice: female ? 1.03 + h * 0.05 : 0.95 + h * 0.05 };
    states.set(agent, state);
  }
  return state;
}

// Danışıq: real, uzaqdan gələn ofis uğultusundan (söz seçilmir) replikanın uzunluğuna görə qısa parça.
function talk(text, near, pan, state, now) {
  const buffer = audio.buffers.murmur;
  if (!buffer) return;
  const length = clamp(0.6 + String(text).length * 0.025, 0.8, 2.4);
  const offset = Math.random() * Math.max(0, buffer.duration - length - 0.3) + 0.15;
  const out = play('murmur', 0.2 * near, { pan, speed: state.voice, inScene: true, prio: TALK, slice: [offset, length] });
  if (out) state.nextTalk = now + out * 0.9;
}

export function updateOfficeAudio(dt, { camera: viewCamera, target = null, agents, view, night }) {
  camera = viewCamera;
  listener = target?.isVector3 || Number.isFinite(target?.x) ? target : null;
  focus = listener && camera?.position ? Math.hypot(camera.position.x - listener.x, camera.position.y - listener.y, camera.position.z - listener.z) : 0;
  if (view !== currentView) {
    currentView = view;
    scan = 0;
    resync = true;
    if (audio) for (const slot of audio.slots) if (slot.inScene) release(slot);
  }
  if (!playbackReady()) return;
  nextAmbient -= dt;
  if ((scan -= dt) > 0) return;
  scan = 0.085;
  const outside = view === 'building';
  const upstairs = view === 'rest';
  const { context } = audio, now = context.currentTime;
  const mix = outside ? 'outside' : upstairs ? (night ? 'rest-night' : 'rest-day') : night ? 'office-night' : 'office-day';
  if (mix !== roomMix) {
    roomMix = mix;
    const [room, frequency, hvac] = MIXES[mix];
    fade(audio.room.gain.gain, room, now, 0.5);
    fade(audio.room.filter.frequency, frequency, now, 0.5);
    fade(audio.hvac.gain.gain, hvac, now, 0.8);
  }
  if (outside) return;

  // Səs təzə açılanda, vərəq qayıdanda və ya mərtəbə dəyişəndə əvvəlcə vəziyyət səssiz qeyd olunur (hamı birdən danışmasın).
  const react = !resync;
  resync = false;
  let printer = null, kitchen = false, ambientPick = null, ambientCount = 0;
  for (const w of walkers) w.volume = 0;
  for (const t of typists) t.volume = 0;
  for (const agent of agents) {
    const group = agent.group;
    if (!group) continue;
    const position = group.position, state = stateOf(agent, position);
    // çıxan işçi: girişə çatıb səhnədən gedəndə qapı örtülür
    const until = leaving.get(agent);
    if (until !== undefined && (agent.inScene === false || performance.now() > until)) {
      leaving.delete(agent);
      if (agent.inScene === false && react && !upstairs) door();
    }
    const visible = group.visible && agent.inScene !== false;

    // addımlar: walkPhase hər π-də bir addımdır (ayaqlarla eyni anda); yoxdursa yerdəyişmədən
    let steps = 0;
    if (typeof agent.walkPhase === 'number') {
      steps = Math.floor(agent.walkPhase / Math.PI) - Math.floor(state.phase / Math.PI);
      state.phase = agent.walkPhase;
    } else {
      const moved = Math.hypot(position.x - state.x, position.z - state.z);
      if (moved > 0.004 && moved < 1.2) {
        state.distance += moved;
        if (state.distance >= 0.41) { steps = 1; state.distance = 0; }
      }
    }
    state.x = position.x; state.z = position.z;

    const sit = agent.sit ?? 0, sat = state.sit;
    state.sit = sit;
    // danışıq: yeni replika (flash), söhbət ağzı (mouthT), söhbət/iclas balonu. Rəhbərlə yazışmanın axını sayılmır.
    const flash = agent.flashT > 0 ? agent.flashText || '' : '';
    const mouth = agent.mouthT || 0, bubble = agent.bubbleText || '';
    let line = null;
    if (flash && flash !== state.flash) line = flash;
    else if (mouth > state.mouth + 0.2) line = flash || bubble || 'replika';
    else if (bubble && bubble !== state.bubble && !agent.speaking
      && (agent.status === 'chat' || agent.status === 'meeting' || agent.anim === 'talk' || agent.anim === 'present')) line = bubble;
    state.flash = flash; state.mouth = mouth; state.bubble = bubble;

    const reading = agent.anim === 'read';
    const typing = !upstairs && sit >= 0.9 && !agent.path?.length && (agent.anim === 'type' || reading);
    // yazmağa yeni başlayan dərhal yox, bir azdan başlayır (hamı eyni anda yox)
    if (typing && !state.typing) state.nextKey = now + rand(0.1, 1.4);
    state.typing = typing;
    if (!visible) continue;

    // addım səsi ən çox ~0.3 saniyədə bir (tələsik yeriş tıqqıltı yağışına dönməsin); gecə yalnız ən yaxın biri
    if (react && steps > 0 && steps < 5 && now >= state.nextStep) {
      const near = spatial(position, 34);
      const slot = near.volume > 0.03 && insert(walkers, near.volume);
      if (slot) { slot.pan = near.pan; slot.rate = state.stepRate; slot.soft = onRug(position); slot.state = state; }
    }
    // oturma / qalxma (teleport kimi böyük sıçrayışlar sayılmır)
    if (react && Math.abs(sit - sat) < 0.45 && ((sat < 0.5 && sit >= 0.5) || (sat >= 0.5 && sit < 0.5))) {
      const near = spatial(position, 30), down = sit >= 0.5;
      if (near.volume > 0.02) play('chair', 0.13 * near.volume, { pan: near.pan, speed: rand(0.94, 1.06), inScene: true, prio: SCENE, label: down ? 'sit' : 'stand' });
    }
    if (react && line && now >= state.nextTalk) {
      const near = spatial(position, 34);
      if (near.volume > 0.02) talk(line, near.volume, near.pan, state, now);
    }
    if (typing && now >= state.nextKey) {
      const near = spatial(position, 38);
      const slot = near.volume > 0.02 && insert(typists, near.volume);
      if (slot) { slot.pan = near.pan; slot.state = state; slot.reading = reading; }
    }
    const still = !agent.path?.length;
    if (!upstairs && still && sit < 0.3 && (agent.poi?.id === 'printer' || Math.hypot(position.x - PRINTER.x, position.z - PRINTER.z) < 1.4)) printer = position;
    // qəhvə maşını: fasilə yerinə çatanda bir dəfə
    const coffee = still && COFFEE_POIS.has(agent.poi?.id) ? agent.poi : null;
    if (coffee && coffee !== state.coffee && react) {
      const near = spatial(position, 32);
      if (near.volume > 0.02) play('coffee', 0.13 * near.volume, { pan: near.pan, speed: rand(0.97, 1.03), inScene: true, prio: SCENE });
    }
    state.coffee = coffee;
    if (upstairs && (position.y || 0) > 2 && Math.hypot(position.x - KITCHEN_UP.x, position.z - KITCHEN_UP.z) < 2.6) kitchen = true;
    // təsadüfi fon səsi üçün oturan biri (rezervuar seçimi, massiv yaradılmır)
    if (sit > 0.9 && Math.random() * ++ambientCount < 1) ambientPick = agent;
  }

  for (let i = 0; i < (night ? 1 : walkers.length); i++) {
    const walker = walkers[i];
    // bütün ofis üçün də hədd: hamı birdən yeriyəndə (gecə yuxuya gedəndə) addımlar yağış kimi səslənməsin
    if (!walker.volume || now < nextAnyStep) continue;
    nextAnyStep = now + (night ? 0.45 : 0.15);
    play('steps', (walker.soft ? 0.055 : 0.085) * (night ? 0.7 : 1) * walker.volume * rand(0.8, 1.1), { pan: walker.pan, speed: walker.rate * rand(0.95, 1.05),
      inScene: true, prio: STEP, label: walker.soft ? 'footstep-rug' : 'footstep', when: now + 0.012 + Math.random() * 0.025,
      muffle: walker.soft ? 750 : 0 });
    walker.state.nextStep = now + 0.3;
  }
  for (const typist of typists) {
    if (!typist.volume) continue;
    const state = typist.state;
    if (typist.reading) {
      // oxuyan: arabir siçan düyməsi (bəzən iki dəfə)
      play('clicks', 0.13 * typist.volume * rand(0.8, 1.1), { pan: typist.pan, speed: rand(0.95, 1.05), inScene: true, prio: SCENE, label: 'mouse' });
      if (Math.random() < 0.25) play('clicks', 0.12 * typist.volume, { pan: typist.pan, inScene: true, prio: SCENE, label: 'mouse', when: now + rand(0.12, 0.2) });
      state.nextKey = now + rand(1.2, 4.5) * (night ? 2 : 1);
    } else {
      // yazan: real yazının 1.3–2.6 saniyəlik bir seriyası, sonra fasilə (fikirləşir, oxuyur)
      const out = play('typing', 0.3 * typist.volume * rand(0.8, 1.1), { pan: typist.pan, speed: rand(0.95, 1.05), inScene: true, prio: SCENE, label: 'keyboard' });
      state.nextKey = now + (out || 0.5) + rand(0.5, 3.2) * (night ? 2.5 : 1);
    }
  }
  if (printer && now >= nextPrinter) {
    const near = spatial(printer, 32);
    if (near.volume > 0.02) play('printer', 0.13 * near.volume, { pan: near.pan, inScene: true, prio: SCENE });
    nextPrinter = now + 6.5;
  }
  if (kitchen && react && now >= nextKitchen) {
    const near = spatial(KITCHEN_UP, 30);
    if (near.volume > 0.02) play('kitchen', 0.09 * near.volume, { pan: near.pan, speed: rand(0.95, 1.05), inScene: true, prio: SCENE });
    nextKitchen = now + rand(7, 16);
  }
  if (nextAmbient <= 0) {
    nextAmbient = night ? rand(25, 50) : upstairs ? rand(10, 22) : rand(7, 16);
    if (upstairs && !night && Math.random() < 0.5) {
      const near = spatial(KITCHEN_UP, 32);
      if (near.volume > 0.02) play('kitchen', 0.06 * near.volume, { pan: near.pan, speed: rand(0.95, 1.05), inScene: true, prio: SCENE });
    } else if (ambientPick) {
      const paper = !upstairs && !night && (ambientPick.anim === 'read' || ambientPick.anim === 'type') && Math.random() < 0.55;
      const near = spatial(ambientPick.group.position, 32);
      if (near.volume > 0.02) play(paper ? 'paper' : 'chair', (paper ? 0.09 : 0.07) * near.volume, { pan: near.pan, speed: rand(0.94, 1.06), inScene: true, prio: SCENE, label: paper ? 'paper' : 'creak' });
    }
  }
}

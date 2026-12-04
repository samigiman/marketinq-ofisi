// Ofisin səsi: hamısı Web Audio ilə yerində yaradılır (pişik miyovu istisna), fayl yüklənmir.
// Səs standart olaraq bağlıdır, «Ofis səsi» düyməsi ilə açılır; həcm sürgüsü ilə birlikdə localStorage-da qalır.
// Səhnə səsləri məkanlıdır: kameradan uzaqlıq həcmi, sağ/sol mövqe stereo panı verir, uzaqda susur.
// Eyni anda ən çox MAX_VOICES qısa səs çalır; yer yoxdursa daha vacib səs (bildiriş, pişik, yuxu) ayaq səsini kəsir.
// Personajları yalnız oxuyur (agents.js-ə yazmır): yerimə (walkPhase), oturma (sit), replika (flashText, mouthT, bubbleText).
import { officeText as l } from './locale.js';
import { FEMALE } from './cute.js';
import { ENTRY } from './agents.js';

const preference = 'marketinq-office-audio';
const volumePreference = 'marketinq-office-audio-volume';
const meowUrl = new URL('../audio/cat-meow.mp3', import.meta.url);
const uiControl = 'button:not(:disabled), a[href], select, summary, [role=button]:not([aria-disabled=true]), input:is([type=checkbox],[type=radio])';
const speakerIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4Z"/><path class="audio-on" d="M16 9a5 5 0 0 1 0 6m2.5-9a9 9 0 0 1 0 12"/><path class="audio-off" d="m16 10 4 4m0-4-4 4"/></svg>';
const MASTER = 0.58;
export const MAX_VOICES = 6;
// Prioritet: ayaq səsi ən aşağı, bildiriş/pişik/yuxu/interfeys ən yuxarı.
const STEP = 0, SCENE = 1, TALK = 2, TOP = 3;
const PRINTER = { x: -12, y: 0, z: -0.6 };
const KITCHEN_UP = { x: -16.4, y: 4.45, z: 6.1 };
const COFFEE_POIS = new Set(['coffee', 'coffee3', 'tea']);
// Xalçalar və xalçalı otaqlar [mərkəz x, mərkəz z, en, dərinlik]: üstündə addım daha yumşaq və boğuqdur.
const OFFICE_RUGS = [[-6.75, 0.75, 5.15, 5.1], [-16.5, -10.5, 7, 7], [16.5, -10.75, 7, 6.5], [16.5, 10.5, 5, 4]];
const REST_RUGS = [[-12, 7.82, 1.38, 9.28], [-18.65, 13.1, 2.26, 1.46], [-8.05, 5.26, 5.58, 3.86], [-8.1, 10.7, 5.66, 4.78]];

let buttons = [], sliders = [], audio, enabled = false, remembered = false, volume = 0.8;
let camera, listener = null, focus = 0, currentView = 'office', roomMix = '', scan = 0, elapsed = 0, nextBreath = 0, lastMeow = -Infinity;
let resync = true, nextAmbient = 4, nextPrinter = 0, nextKitchen = 0, lastChime = -Infinity;
const states = new WeakMap();
const leaving = new Map();
const stats = { started: {}, peak: 0, dropped: 0, stolen: 0 };
const fade = (param, value, time, speed = 0.15) => {
  param.cancelScheduledValues(time);
  param.setTargetAtTime(value, time, speed);
};
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function hashOf(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967295;
}

/* ---------------- səslərin hazırlanması (bir dəfə, səs açılanda) ---------------- */
function sample(context, duration, render) {
  const length = Math.ceil(context.sampleRate * duration);
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = render(i / context.sampleRate, i / length);
  return buffer;
}
function normalize(buffer, peak) {
  const data = buffer.getChannelData(0);
  let max = 0;
  for (let i = 0; i < data.length; i++) max = Math.max(max, Math.abs(data[i]));
  if (max > 0) for (let i = 0; i < data.length; i++) data[i] *= peak / max;
  return buffer;
}
// İkiqütblü rezonator (bandpass): formantlar, taxta və metal tonları üçün.
function resonator(freq, q, rate) {
  const r = { b0: 0, a1: 0, a2: 0, x1: 0, x2: 0, y1: 0, y2: 0 };
  tune(r, freq, q, rate);
  return r;
}
function tune(r, freq, q, rate) {
  const w = 2 * Math.PI * freq / rate, alpha = Math.sin(w) / (2 * q), a0 = 1 + alpha;
  r.b0 = alpha / a0; r.a1 = -2 * Math.cos(w) / a0; r.a2 = (1 - alpha) / a0;
}
function ring(r, x) {
  const y = r.b0 * x - r.b0 * r.x2 - r.a1 * r.y1 - r.a2 * r.y2;
  r.x2 = r.x1; r.x1 = x; r.y2 = r.y1; r.y1 = y;
  return y;
}

function tap(context, key) {
  const tone = key ? 620 : 1100;
  const decay = key ? 140 : 255;
  return sample(context, key ? 0.09 : 0.056, t => {
    const first = Math.min(t * 1500, 1) * Math.exp(-t * decay);
    const second = t > 0.018 ? Math.exp(-(t - 0.018) * 310) * 0.18 : 0;
    return (Math.random() * 2 - 1) * (first * 0.48 + second * 0.46) + Math.sin(t * tone * 2 * Math.PI) * first * 0.27;
  });
}

function roomTone(context) {
  let low = 0, middle = 0;
  return sample(context, 8, (t, phase) => {
    const noise = Math.random() * 2 - 1;
    low += (noise - low) * 0.035;
    middle += (noise - middle) * 0.12;
    const seam = Math.min(phase * 100, (1 - phase) * 100, 1);
    const hum = Math.sin(t * 56 * 2 * Math.PI) * 0.024 + Math.sin(t * 112 * 2 * Math.PI) * 0.004;
    return (low * 0.9 + (middle - low) * 0.08 + hum) * seam;
  });
}

// Gecə: ventilyasiyanın alçaq uğultusu və hava axını.
function hvacTone(context) {
  let air = 0, slow = 0;
  return sample(context, 6, (t, phase) => {
    const noise = Math.random() * 2 - 1;
    air += (noise - air) * 0.06;
    slow += (noise - slow) * 0.004;
    const seam = Math.min(phase * 80, (1 - phase) * 80, 1);
    const hum = Math.sin(t * 50 * 2 * Math.PI) * 0.05 + Math.sin(t * 100 * 2 * Math.PI) * 0.018 + Math.sin(t * 150 * 2 * Math.PI) * 0.006;
    return (air * 0.55 * (1 + slow * 6) + hum) * seam;
  });
}

function sleepBreath(context) {
  let low = 0, warm = 0;
  return sample(context, 2.85, (t, phase) => {
    const noise = Math.random() * 2 - 1;
    low += (noise - low) * 0.031;
    warm += (noise - warm) * 0.18;
    // A shorter inhale and softer exhale, with a pause between both.
    const inhale = phase < 0.37 ? Math.sin(Math.PI * phase / 0.37) ** 1.7 : 0;
    const exhale = phase > 0.43 ? Math.sin(Math.PI * (phase - 0.43) / 0.57) ** 1.5 : 0;
    return (low * 0.82 + (warm - low) * 0.4) * (inhale * 0.63 + exhale * 0.36) * (1 + Math.sin(t * 21) * 0.08);
  });
}

// Ayaqqabı addımı: daban zərbəsi (alçaq tıqqıltı) və qısa sürtünmə. soft: xalça üstündə, daha boğuq.
function footstep(context, soft) {
  let low = 0, mid = 0;
  const k = soft ? 0.05 : 0.16;
  return normalize(sample(context, soft ? 0.15 : 0.13, t => {
    const noise = Math.random() * 2 - 1;
    low += (noise - low) * k;
    mid += (noise - mid) * 0.4;
    const heel = Math.min(t * 900, 1) * Math.exp(-t * (soft ? 55 : 75));
    const toe = t > 0.045 ? Math.exp(-(t - 0.045) * 90) * 0.45 : 0;
    const body = Math.sin(t * (soft ? 70 : 95) * 2 * Math.PI) * heel * 0.6;
    return low * (heel + toe) * 1.4 + (soft ? 0 : (mid - low) * heel * 0.25) + body;
  }), 0.8);
}

// Söz olmayan danışıq: hecaya bənzər səslər (qlottal impuls + iki formant), sözlər arası qısa fasilələr.
// Bir yataq hazırlanır, hər replika ondan bir parça çalır; hündürlüyü personajın səsinə görə playbackRate verir.
const VOWELS = [[780, 1250], [520, 1850], [330, 2250], [520, 950], [360, 820], [580, 1650]];
function babbleBed(context) {
  const rate = context.sampleRate, f1 = resonator(500, 4, rate), f2 = resonator(1500, 6, rate);
  const syllables = [];
  for (let t = 0.02; t < 2.95;) {
    const count = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < count && t < 2.95; i++) {
      const dur = rand(0.085, 0.15);
      syllables.push({ start: t, dur, vowel: VOWELS[Math.floor(Math.random() * VOWELS.length)], pitch: rand(0.9, 1.12), rise: rand(-0.12, 0.1) });
      t += dur + rand(0.008, 0.03);
    }
    t += rand(0.07, 0.17);
  }
  let index = 0, phase = 0, smooth = 0, current = null;
  return normalize(sample(context, 3, t => {
    while (index < syllables.length && t >= syllables[index].start + syllables[index].dur) index++;
    const syl = syllables[index];
    if (!syl || t < syl.start) { smooth *= 0.995; return ring(f1, 0) * 0.6 + ring(f2, 0) * 0.3; }
    if (current !== syl) { current = syl; tune(f1, syl.vowel[0], 4, rate); tune(f2, syl.vowel[1], 6, rate); }
    const u = (t - syl.start) / syl.dur;
    const f0 = 205 * syl.pitch * (1 + syl.rise * u);
    phase = (phase + f0 / rate) % 1;
    const pulse = phase < 0.35 ? Math.sin(Math.PI * phase / 0.35) : 0;
    const env = Math.min(u * 7, 1) * Math.min((1 - u) * 4, 1);
    const source = (pulse - 0.22 + (Math.random() * 2 - 1) * 0.06) * env;
    smooth += (source - smooth) * 0.5;
    return ring(f1, smooth) * 0.6 + ring(f2, smooth) * 0.3;
  }), 0.75);
}

// Yumşaq bildiriş: iki zəng notu, yavaş sönür.
function chimeTone(context) {
  return normalize(sample(context, 1.4, t => {
    const note = (freq, at) => t < at ? 0 : Math.min((t - at) * 300, 1) * Math.exp(-(t - at) * 3.4)
      * (Math.sin((t - at) * freq * 2 * Math.PI) + Math.sin((t - at) * freq * 2.01 * 2 * Math.PI) * 0.12);
    return note(880, 0) * 0.7 + note(1318.5, 0.13) * 0.55;
  }), 0.7);
}

// Giriş qapısı / lift zəngi: «dinq-donq», qeyri-harmonik obertonla.
function doorTone(context) {
  return normalize(sample(context, 1.9, t => {
    const bell = (freq, at) => t < at ? 0 : Math.min((t - at) * 400, 1) * Math.exp(-(t - at) * 2.4)
      * (Math.sin((t - at) * freq * 2 * Math.PI) + Math.sin((t - at) * freq * 2.76 * 2 * Math.PI) * 0.18 * Math.exp(-(t - at) * 6));
    return bell(659.3, 0) * 0.8 + bell(523.3, 0.42) * 0.8;
  }), 0.7);
}

// Stul: qısa cırıltı və təkərlərin diyirlənməsi.
function chairTone(context) {
  const rate = context.sampleRate, wheel = resonator(180, 1.4, rate);
  let squeak = 0;
  return normalize(sample(context, 0.5, t => {
    const s = t < 0.16 ? Math.sin(Math.PI * t / 0.16) : 0;
    squeak += (980 + 520 * t / 0.16 + Math.sin(t * 90) * 60) / rate;
    const roll = t > 0.08 ? Math.min((t - 0.08) * 12, 1) * Math.exp(-(t - 0.08) * 6) : 0;
    const flutter = 0.6 + 0.4 * Math.sin(t * 2 * Math.PI * 23);
    return Math.sin(squeak * 2 * Math.PI) * s * s * 0.25 + ring(wheel, Math.random() * 2 - 1) * roll * flutter * 1.6;
  }), 0.7);
}

// Taxta cırıltısı: sürətlənib-yavaşlayan impulslar, ~420 Hz rezonansla.
function creakTone(context) {
  const rate = context.sampleRate, wood = resonator(420, 9, rate), body = resonator(160, 3, rate);
  let phase = 0;
  return normalize(sample(context, 0.55, (t, u) => {
    phase += (26 + 40 * Math.sin(Math.PI * u)) / rate;
    let click = 0;
    if (phase >= 1) { phase -= 1; click = 1; }
    const env = Math.sin(Math.PI * u) ** 0.7;
    const x = click * env + (Math.random() * 2 - 1) * 0.02 * env;
    return ring(wood, x) * 0.8 + ring(body, x) * 0.5;
  }), 0.6);
}

// Kağız xışıltısı: yüksək tezlikli küy, qırıq-qırıq.
function paperTone(context) {
  let prev = 0, gate = 0, next = 0;
  return normalize(sample(context, 0.7, (t, u) => {
    const noise = Math.random() * 2 - 1, high = noise - prev;
    prev = noise;
    if (t >= next) { gate = rand(0.2, 1); next = t + rand(0.01, 0.05); }
    return high * gate * Math.sin(Math.PI * u) ** 0.5;
  }), 0.45);
}

// Printer: alçaq mühərrik uğultusu, ritmik mexaniki addımlar, kağızın çıxması.
function printerTone(context) {
  const rate = context.sampleRate, mech = resonator(900, 3, rate);
  let low = 0;
  return normalize(sample(context, 3.2, (t, u) => {
    const noise = Math.random() * 2 - 1;
    low += (noise - low) * 0.08;
    const env = Math.min(t * 6, 1) * Math.min((1 - u) * 8, 1);
    const hum = Math.sin(t * 120 * 2 * Math.PI) * 0.25 + Math.sin(t * 240 * 2 * Math.PI) * 0.06;
    const beat = (t * 6.2) % 1, chunk = beat < 0.18 ? Math.sin(Math.PI * beat / 0.18) : 0;
    const feed = u > 0.7 ? low * 0.8 * Math.sin(Math.PI * (u - 0.7) / 0.3) : 0;
    return (hum + ring(mech, noise) * chunk * 1.2 + low * 0.3 + feed) * env;
  }), 0.6);
}

// Qəhvə maşını: üyüdmə (modullaşan küy), sonra buxar və tökülmə.
function coffeeTone(context) {
  const rate = context.sampleRate, grind = resonator(1400, 2, rate);
  let low = 0, hiss = 0;
  return normalize(sample(context, 3.6, t => {
    const noise = Math.random() * 2 - 1;
    low += (noise - low) * 0.05;
    hiss += (noise - hiss) * 0.5;
    const grinding = t < 1.5 ? Math.min(t * 10, 1) * Math.min((1.5 - t) * 10, 1) : 0;
    const pour = t > 1.7 ? Math.min((t - 1.7) * 3, 1) * Math.min((3.6 - t) * 2.5, 1) : 0;
    return ring(grind, noise) * grinding * (0.7 + 0.3 * Math.sin(t * 2 * Math.PI * 48)) * 1.3
      + (hiss - low) * pour * 0.25 + low * pour * 0.6;
  }), 0.55);
}

// Mətbəx: fincan və boşqab cingiltisi.
function clatterTone(context) {
  const hits = Array.from({ length: 3 }, () => ({ at: rand(0, 0.22), f: rand(1900, 3600), g: rand(0.5, 1) }));
  return normalize(sample(context, 0.48, t => {
    let sum = 0;
    for (const hit of hits) if (t >= hit.at) {
      const d = t - hit.at;
      sum += Math.exp(-d * 22) * hit.g * (Math.sin(d * hit.f * 2 * Math.PI) + Math.sin(d * hit.f * 1.53 * 2 * Math.PI) * 0.5)
        + (d < 0.006 ? (Math.random() * 2 - 1) * 0.6 : 0);
    }
    return sum;
  }), 0.5);
}

function loop(context, buffer, label, output) {
  const gain = context.createGain();
  gain.gain.value = 0;
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.value = 0.24;
  filter.frequency.value = 550;
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  source.officeSound = label;
  source.connect(filter);
  filter.connect(gain);
  gain.connect(output);
  source.start();
  return { gain, filter };
}

function createAudio(AudioContext) {
  const context = new AudioContext();
  const master = context.createGain();
  master.gain.value = 0;
  master.connect(context.destination);
  const room = loop(context, roomTone(context), 'room', master);
  const hvac = loop(context, hvacTone(context), 'hvac', master);
  hvac.filter.frequency.value = 420;
  const panner = typeof context.createStereoPanner === 'function';
  // Sabit səs yuvaları: hər yuvanın öz gain/pan düyünü var, hər səs üçün yalnız mənbə yaradılır.
  const slots = Array.from({ length: MAX_VOICES }, () => {
    const gain = context.createGain(), pan = panner ? context.createStereoPanner() : null;
    gain.gain.value = 0;
    if (pan) { gain.connect(pan); pan.connect(master); } else gain.connect(master);
    return { gain, pan, source: null, prio: 0, inScene: false, at: 0 };
  });
  return { context, master, roomGain: room.gain, roomFilter: room.filter, hvacGain: hvac.gain, slots, meow: null, meowLoaded: null,
    click: tap(context, false), key: tap(context, true), breath: sleepBreath(context),
    step: footstep(context, false), stepSoft: footstep(context, true), babble: babbleBed(context), chime: chimeTone(context),
    door: doorTone(context), chair: chairTone(context), creak: creakTone(context), paper: paperTone(context),
    printer: printerTone(context), coffee: coffeeTone(context), clatter: clatterTone(context) };
}

function loadMeow(channel) {
  channel.meowLoaded ??= fetch(meowUrl).then(response => {
    if (!response.ok) throw new Error('Cat audio unavailable');
    return response.arrayBuffer();
  }).then(bytes => channel.context.decodeAudioData(bytes)).then(buffer => {
    channel.meow = buffer;
    return buffer;
  }).catch(() => null);
  return channel.meowLoaded;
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

// length > 0: buferin [offset, offset + length) hissəsi, kənarları yumşaldılır (danışıq parçası üçün).
function play(buffer, level, pan = 0, speed = 1, inScene = false, prio = TOP, label = 'ui', when = 0, offset = 0, length = 0) {
  if (!buffer || !playbackReady()) return false;
  const slot = pickSlot(prio);
  if (!slot) { stats.dropped++; return false; }
  release(slot);
  const { context } = audio, now = context.currentTime, at = Math.max(now, when);
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.value = speed;
  source.officeSound = label;
  const gain = slot.gain.gain;
  gain.cancelScheduledValues(now);
  if (length) {
    const out = length / speed;
    gain.setValueAtTime(0, at);
    gain.linearRampToValueAtTime(level, at + 0.025);
    gain.setTargetAtTime(0, at + Math.max(0.05, out - 0.07), 0.025);
  } else gain.setValueAtTime(level, at);
  if (slot.pan) { slot.pan.pan.cancelScheduledValues(now); slot.pan.pan.setValueAtTime(pan, at); }
  source.connect(slot.gain);
  slot.source = source; slot.prio = prio; slot.inScene = inScene; slot.at = at;
  source.onended = () => {
    if (slot.source === source) slot.source = null;
    source.disconnect();
  };
  if (length) source.start(at, offset, length);
  else source.start(at);
  stats.started[label] = (stats.started[label] || 0) + 1;
  stats.peak = Math.max(stats.peak, activeVoices());
  return true;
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
    void loadMeow(audio);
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
    else if (playbackReady()) play(audio.click, 0.16, 0, 1, false, TOP, 'click');
  }, { capture: true });
  document.addEventListener('keydown', event => {
    if (!event.isTrusted || !playbackReady() || event.repeat || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    if (!(event.target instanceof Element) || !event.target.closest('textarea, input[type=text], input[type=search], [contenteditable=true]')) return;
    if (event.key.length === 1 || event.key === 'Backspace' || event.key === 'Enter') {
      play(audio.key, 0.15, 0, 0.83 + Math.random() * 0.26, false, TOP, 'input-key');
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
  if (audio.meow) play(audio.meow, 0.37 * near, pan, 1, true, TOP, 'meow');
  else {
    const triggered = lastMeow;
    void loadMeow(audio).then(buffer => {
      if (currentView === 'office' && triggered === lastMeow && performance.now() - triggered < 650) {
        play(buffer, 0.37 * near, pan, 1, true, TOP, 'meow');
      }
    });
  }
}

// Bildiriş: söhbət cavabı bitdi və ya iş hazır oldu. Məkansızdır, otaq səsindən yüksək deyil.
export function playOfficeChime(kind = 'done') {
  if (!playbackReady() || performance.now() - lastChime < 1200) return;
  lastChime = performance.now();
  const reply = kind === 'reply';
  play(audio.chime, reply ? 0.045 : 0.05, 0, reply ? 1.12 : 1, false, TOP, reply ? 'chime-reply' : 'chime-done');
}

// İşə götürmə: qapı zəngi dərhal. Çıxma: personaj girişdən çıxıb səhnədən gedəndə (updateOfficeAudio izləyir).
export function officeStaffSound(phase, agent) {
  if (phase === 'fire' && agent) { leaving.set(agent, performance.now() + 90000); return; }
  if (phase === 'hire' && playbackReady() && currentView === 'office') doorChime();
}
function doorChime() {
  const { volume: near, pan } = spatial({ x: ENTRY.x, y: 1.2, z: ENTRY.z }, 48);
  if (near > 0.01) play(audio.door, 0.2 * near, pan, 1, true, TOP, 'door');
}

// Yoxlama və sazlama üçün: hazırkı fon, səs sayı, çalınan səslərin sayı.
export function officeAudioDebug() {
  return { enabled, volume, view: currentView, mix: roomMix, maxVoices: MAX_VOICES, active: audio ? activeVoices() : 0,
    peak: stats.peak, dropped: stats.dropped, stolen: stats.stolen, started: { ...stats.started },
    room: audio ? +audio.roomGain.gain.value.toFixed(3) : 0, hvac: audio ? +audio.hvacGain.gain.value.toFixed(3) : 0 };
}

/* ---------------- hər kadr ---------------- */
// Fon: [otaq səsi, filtr tezliyi, ventilyasiya uğultusu]
const MIXES = {
  outside: [0.025, 820, 0], 'office-day': [0.18, 640, 0], 'office-night': [0.075, 300, 0.055],
  'rest-day': [0.11, 470, 0.012], 'rest-night': [0.055, 260, 0.045],
};
// Ən yaxın üç yeriyən və iki yazan (yuvaları ayaq və klaviatura səsləri doldurmasın). Massivlər bir dəfə yaradılır.
const walkers = Array.from({ length: 3 }, () => ({ volume: 0, pan: 0, steps: 0, rate: 1, soft: false }));
const typists = Array.from({ length: 2 }, () => ({ volume: 0, pan: 0, state: null, reading: false }));
const sleeper = { volume: 0, pan: 0 };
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
      burst: 0, pause: 0, first: false, nextBabble: 0, coffee: null,
      stepRate: 0.88 + h * 0.24, voice: female ? 1.16 + h * 0.18 : 0.8 + h * 0.14 };
    states.set(agent, state);
  }
  return state;
}

function babble(text, near, pan, state, now) {
  const seconds = clamp(0.35 + String(text).length * 0.04, 0.45, 2);
  const length = seconds * state.voice;
  const offset = Math.random() * Math.max(0, audio.babble.duration - length - 0.01);
  if (play(audio.babble, 0.24 * near, pan, state.voice, true, TALK, 'babble', 0, offset, length)) state.nextBabble = now + seconds * 0.8;
}

export function updateOfficeAudio(dt, { camera: viewCamera, target = null, agents, view, night }) {
  camera = viewCamera;
  listener = target?.isVector3 || Number.isFinite(target?.x) ? target : null;
  focus = listener && camera?.position ? Math.hypot(camera.position.x - listener.x, camera.position.y - listener.y, camera.position.z - listener.z) : 0;
  if (view !== currentView) {
    currentView = view;
    scan = nextBreath = 0;
    resync = true;
    if (audio) for (const slot of audio.slots) if (slot.inScene) release(slot);
  }
  if (!playbackReady()) return;
  nextBreath -= dt;
  nextAmbient -= dt;
  elapsed += dt;
  if ((scan -= dt) > 0) return;
  scan = 0.085;
  const step = Math.min(elapsed, 0.5);
  elapsed = 0;
  const outside = view === 'building';
  const upstairs = view === 'rest';
  const { context } = audio, now = context.currentTime;
  const mix = outside ? 'outside' : upstairs ? (night ? 'rest-night' : 'rest-day') : night ? 'office-night' : 'office-day';
  if (mix !== roomMix) {
    roomMix = mix;
    const [room, frequency, hvac] = MIXES[mix];
    fade(audio.roomGain.gain, room, now, 0.38);
    fade(audio.roomFilter.frequency, frequency, now, 0.38);
    fade(audio.hvacGain.gain, hvac, now, 0.6);
  }
  if (outside) return;

  // Səs təzə açılanda, vərəq qayıdanda və ya mərtəbə dəyişəndə əvvəlcə vəziyyət səssiz qeyd olunur (hamı birdən danışmasın).
  const react = !resync;
  resync = false;
  let printer = null, kitchen = false, ambientPick = null, ambientCount = 0;
  sleeper.volume = 0;
  for (const w of walkers) w.volume = 0;
  for (const t of typists) t.volume = 0;
  for (const agent of agents) {
    const group = agent.group;
    if (!group) continue;
    const position = group.position, state = stateOf(agent, position);
    // çıxan işçi: girişə çatıb səhnədən gedəndə qapı zəngi
    const until = leaving.get(agent);
    if (until !== undefined && (agent.inScene === false || performance.now() > until)) {
      leaving.delete(agent);
      if (agent.inScene === false && react && !upstairs) doorChime();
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
    if (typing) {
      // klaviatura: qısa seriyalar, aralarında fasilə (metronom kimi bərabər yox)
      if (state.pause > 0) state.pause -= step;
      else if (state.burst <= 0) { state.burst = reading ? 1 : 4 + Math.floor(Math.random() * 18); state.first = true; }
    } else { state.burst = 0; state.pause = 0; }
    if (!visible) continue;

    if (react && steps > 0 && steps < 5) {
      const near = spatial(position, 38);
      const slot = near.volume > 0.02 && insert(walkers, near.volume);
      if (slot) { slot.pan = near.pan; slot.steps = steps; slot.rate = state.stepRate; slot.soft = onRug(position); }
    }
    // oturma / qalxma (teleport kimi böyük sıçrayışlar sayılmır)
    if (react && Math.abs(sit - sat) < 0.45 && ((sat < 0.5 && sit >= 0.5) || (sat >= 0.5 && sit < 0.5))) {
      const near = spatial(position, 30), down = sit >= 0.5;
      if (near.volume > 0.02) play(audio.chair, 0.2 * near.volume, near.pan, down ? rand(0.92, 1.02) : rand(1.06, 1.18), true, SCENE, down ? 'sit' : 'stand');
    }
    if (react && line && now >= state.nextBabble) {
      const near = spatial(position, 36);
      if (near.volume > 0.02) babble(line, near.volume, near.pan, state, now);
    }
    if (typing && state.pause <= 0 && state.burst > 0) {
      const near = spatial(position, 40);
      const slot = near.volume > 0.02 && insert(typists, near.volume);
      if (slot) { slot.pan = near.pan; slot.state = state; slot.reading = reading; }
    }
    if (upstairs && nextBreath <= 0 && agent.status === 'sleeping') {
      const near = spatial(position, 30);
      if (near.volume > sleeper.volume) { sleeper.volume = near.volume; sleeper.pan = near.pan; }
    }
    const still = !agent.path?.length;
    if (!upstairs && still && sit < 0.3 && (agent.poi?.id === 'printer' || Math.hypot(position.x - PRINTER.x, position.z - PRINTER.z) < 1.4)) printer = position;
    // qəhvə maşını: fasilə yerinə çatanda bir dəfə
    const coffee = still && COFFEE_POIS.has(agent.poi?.id) ? agent.poi : null;
    if (coffee && coffee !== state.coffee && react) {
      const near = spatial(position, 34);
      if (near.volume > 0.02) play(audio.coffee, 0.17 * near.volume, near.pan, rand(0.95, 1.05), true, SCENE, 'coffee');
    }
    state.coffee = coffee;
    if (upstairs && (position.y || 0) > 2 && Math.hypot(position.x - KITCHEN_UP.x, position.z - KITCHEN_UP.z) < 2.6) kitchen = true;
    // təsadüfi fon səsi üçün oturan biri (rezervuar seçimi, massiv yaradılmır)
    if (sit > 0.9 && Math.random() * ++ambientCount < 1) ambientPick = agent;
  }

  for (const walker of walkers) {
    if (!walker.volume) continue;
    for (let i = 0; i < Math.min(walker.steps, 2); i++) {
      play(walker.soft ? audio.stepSoft : audio.step, (walker.soft ? 0.12 : 0.17) * walker.volume, walker.pan,
        walker.rate * rand(0.94, 1.06), true, STEP, walker.soft ? 'footstep-rug' : 'footstep', now + 0.012 + i * 0.11 + Math.random() * 0.025);
    }
  }
  for (const typist of typists) {
    if (!typist.volume) continue;
    const state = typist.state;
    // seriyanın ilk düyməsi həmişə, qalanları arabir buraxılır: canlı yazı ritmi
    if (state.first || Math.random() < 0.72) {
      // vaxt yoxlama addımına bağlı qalmasın: düymə addım daxilində təsadüfi anda, bəzən ardınca ikincisi
      const space = !typist.reading && Math.random() < 0.12, at = now + Math.random() * 0.06;
      play(typist.reading ? audio.click : audio.key, (space ? 0.26 : 0.32) * typist.volume, typist.pan,
        space ? 0.7 : 0.83 + Math.random() * 0.4, true, SCENE, typist.reading ? 'mouse' : 'keyboard', at);
      if (!typist.reading && Math.random() < 0.2) {
        play(audio.key, 0.28 * typist.volume, typist.pan, 0.85 + Math.random() * 0.35, true, SCENE, 'keyboard', at + rand(0.03, 0.06));
      }
      state.first = false;
      if (--state.burst <= 0) state.pause = typist.reading ? rand(1.3, 3.3) : rand(0.6, 3);
    }
  }
  if (sleeper.volume > 0.02) {
    play(audio.breath, 0.32 * sleeper.volume, sleeper.pan, 0.93 + Math.random() * 0.12, true, TOP, 'breath');
    nextBreath = 2.9 + Math.random() * 1.1;
  }
  if (printer && now >= nextPrinter) {
    const near = spatial(printer, 34);
    if (near.volume > 0.02) play(audio.printer, 0.16 * near.volume, near.pan, 1, true, SCENE, 'printer');
    nextPrinter = now + 3.1;
  }
  if (kitchen && react && now >= nextKitchen) {
    const near = spatial(KITCHEN_UP, 32);
    if (near.volume > 0.02) play(audio.clatter, 0.14 * near.volume, near.pan, rand(0.85, 1.2), true, SCENE, 'kitchen');
    nextKitchen = now + rand(5, 14);
  }
  if (nextAmbient <= 0) {
    nextAmbient = night ? rand(20, 40) : upstairs ? rand(9, 20) : rand(6, 15);
    if (upstairs && !night && Math.random() < 0.5) {
      const near = spatial(KITCHEN_UP, 34);
      if (near.volume > 0.02) play(audio.clatter, 0.08 * near.volume, near.pan, rand(0.8, 1.15), true, SCENE, 'kitchen');
    } else if (ambientPick) {
      const paper = !upstairs && !night && (ambientPick.anim === 'read' || ambientPick.anim === 'type') && Math.random() < 0.55;
      const near = spatial(ambientPick.group.position, 34);
      if (near.volume > 0.02) play(paper ? audio.paper : audio.creak, (paper ? 0.1 : 0.12) * near.volume, near.pan, rand(0.85, 1.15), true, SCENE, paper ? 'paper' : 'creak');
    }
  }
}

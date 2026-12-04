import { officeText as l } from './locale.js';

const preference = 'marketinq-office-audio';
const meowUrl = new URL('../audio/cat-meow.mp3', import.meta.url);
const uiControl = 'button:not(:disabled), a[href], select, summary, [role=button]:not([aria-disabled=true]), input:is([type=checkbox],[type=radio])';
const speakerIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4Z"/><path class="audio-on" d="M16 9a5 5 0 0 1 0 6m2.5-9a9 9 0 0 1 0 12"/><path class="audio-off" d="m16 10 4 4m0-4-4 4"/></svg>';

let buttons = [], audio, enabled = false, remembered = false;
let camera, currentView = 'office', roomMix = '', scan = 0, nextKey = 0, nextBreath = 0, lastMeow = -Infinity;
const fade = (param, value, time, speed = 0.15) => {
  param.cancelScheduledValues(time);
  param.setTargetAtTime(value, time, speed);
};

function sample(context, duration, render) {
  const length = Math.ceil(context.sampleRate * duration);
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = render(i / context.sampleRate, i / length);
  return buffer;
}

function tap(context, key) {
  const ring = key ? 620 : 1100;
  const decay = key ? 140 : 255;
  return sample(context, key ? 0.09 : 0.056, t => {
    const first = Math.min(t * 1500, 1) * Math.exp(-t * decay);
    const second = t > 0.018 ? Math.exp(-(t - 0.018) * 310) * 0.18 : 0;
    return (Math.random() * 2 - 1) * (first * 0.48 + second * 0.46) + Math.sin(t * ring * 2 * Math.PI) * first * 0.27;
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

function createAudio(AudioContext) {
  const context = new AudioContext();
  const master = context.createGain();
  master.gain.value = 0;
  master.connect(context.destination);
  const roomGain = context.createGain();
  roomGain.gain.value = 0;
  const roomFilter = context.createBiquadFilter();
  roomFilter.type = 'lowpass';
  roomFilter.Q.value = 0.24;
  roomFilter.frequency.value = 550;
  const roomSource = context.createBufferSource();
  roomSource.buffer = roomTone(context);
  roomSource.loop = true;
  roomSource.connect(roomFilter);
  roomFilter.connect(roomGain);
  roomGain.connect(master);
  roomSource.start();
  const channel = { context, master, roomGain, roomFilter, voices: new Map(), meow: null, meowLoaded: null,
    click: tap(context, false), key: tap(context, true), breath: sleepBreath(context) };
  return channel;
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

function play(buffer, level, pan = 0, speed = 1, inScene = false) {
  if (!buffer || !playbackReady()) return;
  const { context, master, voices } = audio;
  // Restrict overlapping transient sounds even if keyboard repeat and scene events land together.
  if (voices.size >= 9) return;
  const source = context.createBufferSource(), gain = context.createGain();
  const stereo = typeof context.createStereoPanner === 'function' ? context.createStereoPanner() : null;
  source.buffer = buffer;
  source.playbackRate.value = speed;
  gain.gain.value = level;
  source.connect(gain);
  if (stereo) {
    stereo.pan.value = pan;
    gain.connect(stereo);
    stereo.connect(master);
  } else gain.connect(master);
  voices.set(source, inScene);
  source.onended = () => {
    voices.delete(source);
    source.disconnect();
    gain.disconnect();
    stereo?.disconnect();
  };
  source.start();
}

function pause() {
  if (!audio) return;
  const time = audio.context.currentTime;
  audio.master.gain.cancelScheduledValues(time);
  audio.master.gain.setValueAtTime(0, time);
  for (const source of audio.voices.keys()) source.stop();
  audio.voices.clear();
  void audio.context.suspend().catch(() => {});
}

async function resume() {
  if (!audio || !enabled || document.hidden) return;
  try {
    await audio.context.resume();
    if (playbackReady()) fade(audio.master.gain, 0.58, audio.context.currentTime, 0.065);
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
    void resume();
    void loadMeow(audio);
  } else pause();
}

export function mountOfficeAudio() {
  if (buttons.length) return;
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return;
  try { remembered = localStorage.getItem(preference) === 'true'; } catch { /* storage can be restricted */ }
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
    else if (playbackReady()) play(audio.click, 0.16);
  }, { capture: true });
  document.addEventListener('keydown', event => {
    if (!event.isTrusted || !playbackReady() || event.repeat || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    if (!(event.target instanceof Element) || !event.target.closest('textarea, input[type=text], input[type=search], [contenteditable=true]')) return;
    if (event.key.length === 1 || event.key === 'Backspace' || event.key === 'Enter') {
      play(audio.key, 0.15, 0, 0.83 + Math.random() * 0.26);
    }
  }, { capture: true });
}

function spatial(position, reach) {
  if (!camera?.position || !position) return { volume: 0.5, pan: 0 };
  const dx = position.x - camera.position.x;
  const dy = position.y - camera.position.y;
  const dz = position.z - camera.position.z;
  const distance = Math.max(Math.hypot(dx, dy, dz), 1);
  const q = camera.quaternion;
  const right = q ? dx * (1 - 2 * (q.y * q.y + q.z * q.z)) + dy * (2 * (q.x * q.y + q.w * q.z)) + dz * (2 * (q.x * q.z - q.w * q.y)) : dx;
  return { volume: (1 - Math.min(distance / reach, 1)) ** 1.5, pan: Math.max(-0.8, Math.min(0.8, right / distance)) };
}

export function playOfficeMeow(position) {
  if (!playbackReady() || currentView !== 'office' || performance.now() - lastMeow < 1500) return;
  const { volume, pan } = spatial(position, 39);
  if (volume < 0.02) return;
  lastMeow = performance.now();
  if (audio.meow) play(audio.meow, 0.37 * volume, pan, 1, true);
  else {
    const triggered = lastMeow;
    void loadMeow(audio).then(buffer => {
      if (currentView === 'office' && triggered === lastMeow && performance.now() - triggered < 650) {
        play(buffer, 0.37 * volume, pan, 1, true);
      }
    });
  }
}

export function updateOfficeAudio(dt, { camera: viewCamera, agents, view, night }) {
  camera = viewCamera;
  if (view !== currentView) {
    currentView = view;
    scan = nextKey = nextBreath = 0;
    if (audio) for (const [source, inScene] of audio.voices) if (inScene) source.stop();
  }
  if (!playbackReady()) return;
  nextKey -= dt;
  nextBreath -= dt;
  if ((scan -= dt) > 0) return;
  scan = 0.085;
  const outside = view === 'building';
  const upstairs = view === 'rest';
  const { context } = audio;
  const mix = outside ? 'outside' : night ? 'night' : 'day';
  if (mix !== roomMix) {
    roomMix = mix;
    fade(audio.roomGain.gain, outside ? 0.025 : night ? 0.09 : 0.18, context.currentTime, 0.38);
    fade(audio.roomFilter.frequency, outside ? 820 : night ? 320 : 640, context.currentTime, 0.38);
  }
  if (outside) return;

  let work = null, sleep = null;
  for (const agent of agents) {
    if (!agent.group.visible || !agent.hired) continue;
    if (upstairs && nextBreath <= 0 && agent.status === 'sleeping') {
      const position = spatial(agent.group.position, 25);
      if (position.volume > (sleep?.volume || 0)) sleep = position;
    } else if (!upstairs && nextKey <= 0 && agent.sit >= 0.9 && !agent.path?.length
      && (agent.anim === 'type' || agent.anim === 'read')) {
      const position = spatial(agent.group.position, 38);
      if (position.volume > (work?.volume || 0)) work = { ...position, reading: agent.anim === 'read' };
    }
  }
  if (sleep?.volume > 0.02) {
    play(audio.breath, 0.32 * sleep.volume, sleep.pan, 0.93 + Math.random() * 0.12, true);
    nextBreath = 2.9 + Math.random() * 1.1;
  }
  if (work?.volume > 0.02) {
    play(work.reading ? audio.click : audio.key, 0.32 * work.volume, work.pan, 0.83 + Math.random() * 0.34, true);
    nextKey = work.reading ? 1.3 + Math.random() * 2 : 0.17 + Math.random() ** 2 * 0.53;
  }
}

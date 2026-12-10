import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { DEPTS, TEAM, PIPE } from '../team.js';
import {
  PI,
  rand,
  pick,
  lerp,
  clamp,
  wrapA,
  shuffle,
  hash,
  esc,
  M,
  box,
  cyl,
  sph,
  scene,
  camera,
} from './scene.js';
import {
  STATUS,
  ASK,
  REPLIES,
  THOUGHTS,
  PRESENT_LINES,
  COMMENTS,
  POIS,
  MEET_SEATS,
  PRESENT,
  findPath,
  ensureSeatFor,
  addDoneItem,
} from './office.js';

/* ============================================================
   ZAMANLAYICILAR VƏ KÖMƏKÇİLƏR
============================================================ */
const CANCEL = Symbol('cancel');
export const timers = new Set();
export const gsleep = sec => new Promise(res => timers.add({ t: sec, res, agent: null }));

export function tickTimers(dt) {
  for (const tm of timers) {
    tm.t -= dt;
    if (tm.t <= 0) {
      timers.delete(tm);
      if (tm.agent && tm.agent.progTimer === tm) tm.agent.progTimer = null;
      tm.res();
    }
  }
}

export const AGENTS = [];
export const hitboxes = [];
export const byId = id => AGENTS.find(a => a.id === id);

const hitMat = new THREE.MeshBasicMaterial({ visible: false });
const hitGeo = new THREE.CylinderGeometry(0.5, 0.5, 2.4, 8);

let _onSelect = null;
let _onLog = null;
let _clockStr = () => '09:00';
let _onDoneItem = null;
let _selectedAgent = null;

export function setSelectedAgent(a) {
  _selectedAgent = a || null;
}

const fileLinkHtml = (file, title) =>
  `<span class="flink" data-file="${esc(file)}" data-title="${esc(title)}">📄 bax</span>`;

/* ============================================================
   AGENT SİNFİ
============================================================ */
export class Agent {
  constructor(def, seat) {
    this.def = def;
    this.id = def.id;
    this.seat = seat;
    this.pos = new THREE.Vector3(seat.x, 0, seat.z);
    this.rot = this.targetRot = seat.rot;
    this.sit = 1;
    this.sitTarget = 1;
    this.sitDrop = seat.drop;
    this.path = [];
    this.gen = 0;
    this.mode = 'free';
    this.anim = 'type';
    this.t = Math.random() * 10;
    this.seed = Math.random() * 10;
    this.walkPhase = 0;
    this.status = 'work';
    this.task = '';
    this.bubbleText = '';
    this.flashText = '';
    this.flashT = 0;
    this.progTimer = null;
    this.liveProg = null;
    this.history = [];
    this.poi = null;
    this.meetSeat = null;
    this._campStepKey = null;
    this._campStepDone = false;
    this.color = DEPTS[def.dept]?.color || '#64748b';
    this.build();
    this.buildLabel();
  }

  build() {
    const d = this.def;
    const L = d.look || { skin: '#f1c27d', hair: '#2b1d14', style: 'short' };
    const g = (this.group = new THREE.Group());
    scene.add(g);

    const shirtC = new THREE.Color(this.color).offsetHSL(0, -0.04, ((hash(d.id) % 9) - 4) / 50);
    const shirt = new THREE.MeshStandardMaterial({ color: shirtC, roughness: 0.82 });
    const skin = M(L.skin || '#f1c27d');
    const hair = M(L.hair || '#2b1d14');
    const pants = M(L.pants || '#363c4f');
    const shoe = M('#1f2230');
    const hip = 0.9;

    const leg = x => {
      const p = new THREE.Group();
      p.position.set(x, hip, 0);
      box(p, 0.23, 0.84, 0.26, pants, 0, -0.42, 0, 0.07);
      box(p, 0.24, 0.1, 0.34, shoe, 0, -0.86, 0.04, 0.04);
      g.add(p);
      return p;
    };
    this.legL = leg(-0.14);
    this.legR = leg(0.14);

    box(g, 0.64, 0.7, 0.42, shirt, 0, hip + 0.35, 0, 0.18);

    const arm = x => {
      const p = new THREE.Group();
      p.position.set(x, hip + 0.66, 0);
      box(p, 0.17, 0.6, 0.19, shirt, 0, -0.27, 0, 0.07);
      box(p, 0.15, 0.13, 0.16, skin, 0, -0.62, 0, 0.05);
      g.add(p);
      return p;
    };
    this.armL = arm(-0.41);
    this.armR = arm(0.41);

    box(g, 0.17, 0.12, 0.17, skin, 0, hip + 0.79, 0, 0.03);

    // böyük, yumru baş: sevimli "chibi" nisbəti
    const h = (this.head = new THREE.Group());
    h.position.set(0, hip + 1.16, 0);
    g.add(h);
    const H = new THREE.Group();
    H.scale.setScalar(1.55);
    h.add(H);
    box(H, 0.46, 0.44, 0.44, skin, 0, 0, 0, 0.17);

    const eyeD = M('#262833', { r: 0.25 });
    const shine = M('#ffffff', { r: 0.2, e: '#ffffff', ei: 0.7 });
    this.eyes = [];
    for (const sx of [-0.1, 0.1]) {
      const e = new THREE.Group();
      e.position.set(sx, -0.005, 0.224);
      H.add(e);
      box(e, 0.085, 0.11, 0.014, eyeD, 0, 0, 0, 0.035, false);
      box(e, 0.03, 0.03, 0.01, shine, 0.018, 0.028, 0.009, 0.01, false);
      this.eyes.push(e);
    }

    for (const sx of [-0.155, 0.155]) {
      box(H, 0.075, 0.04, 0.008, M('#ff8f9c', { o: 0.7 }), sx, -0.075, 0.223, 0.018, false);
    }

    this.mouth = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.009, 6, 12, PI), M('#8a3d3d'));
    this.mouth.rotation.z = PI;
    this.mouth.position.set(0, -0.075, 0.226);
    H.add(this.mouth);

    const st = L.style;
    if (st !== 'cap') {
      box(H, 0.5, 0.14, 0.48, hair, 0, 0.21, -0.01, 0.06);
    }
    if (st === 'short') {
      box(H, 0.5, 0.32, 0.12, hair, 0, 0.04, -0.19, 0.05);
      box(H, 0.5, 0.08, 0.07, hair, 0, 0.16, 0.2, 0.03);
    }
    if (st === 'long') {
      box(H, 0.52, 0.66, 0.13, hair, 0, -0.12, -0.2, 0.06);
      box(H, 0.07, 0.5, 0.34, hair, -0.245, -0.03, -0.04, 0.03);
      box(H, 0.07, 0.5, 0.34, hair, 0.245, -0.03, -0.04, 0.03);
      box(H, 0.5, 0.09, 0.07, hair, 0, 0.16, 0.2, 0.03);
    }
    if (st === 'bun') {
      box(H, 0.5, 0.34, 0.12, hair, 0, 0.04, -0.19, 0.05);
      sph(H, 0.13, hair, 0, 0.33, -0.12, 12);
    }
    if (st === 'curly') {
      for (let i = 0; i < 3; i++) {
        for (let j = 0; j < 3; j++) {
          sph(H, 0.12, hair, -0.15 + i * 0.15, 0.26, -0.15 + j * 0.15, 8);
        }
      }
      box(H, 0.5, 0.3, 0.12, hair, 0, 0.04, -0.19, 0.05);
    }
    if (st === 'cap') {
      box(H, 0.5, 0.15, 0.48, this.color, 0, 0.22, -0.01, 0.07);
      box(H, 0.42, 0.03, 0.2, this.color, 0, 0.16, 0.3, 0.01);
      box(H, 0.5, 0.22, 0.1, hair, 0, 0.02, -0.2, 0.03);
    }

    if (L.acc === 'glasses') {
      const lens = M('#bfe3ff', { o: 0.45, r: 0.1 });
      box(H, 0.15, 0.11, 0.015, lens, -0.1, 0.02, 0.235, 0);
      box(H, 0.15, 0.11, 0.015, lens, 0.1, 0.02, 0.235, 0);
      box(H, 0.36, 0.02, 0.02, '#222', 0, 0.075, 0.238, 0);
    }
    if (L.acc === 'headphones') {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.035, 8, 18, PI), M('#222'));
      band.position.set(0, 0.02, 0);
      H.add(band);
      for (const sx of [-0.27, 0.27]) {
        const c = cyl(H, 0.1, 0.1, 0.08, '#2a2a2a', sx, 0, 0, 14);
        c.rotation.z = PI / 2;
      }
    }
    if (L.acc === 'beret') {
      const b = cyl(H, 0.28, 0.27, 0.09, '#c0392b', 0.03, 0.31, -0.02, 16);
      b.rotation.z = -0.2;
    }
    if (L.acc === 'tie') {
      box(g, 0.08, 0.42, 0.02, '#c0392b', 0, hip + 0.42, 0.185, 0);
      box(g, 0.24, 0.06, 0.02, '#ffffff', 0, hip + 0.68, 0.183, 0);
    }

    g.traverse(o => {
      if (o.isMesh) o.castShadow = true;
    });
    const hb = new THREE.Mesh(hitGeo, hitMat);
    hb.position.y = 1.2;
    hb.userData.agent = this;
    g.add(hb);
    hitboxes.push(hb);
  }

  buildLabel() {
    const el = document.createElement('div');
    el.className = 'lbl';
    el.style.setProperty('--c', this.color);
    el.innerHTML = `<div class="inner"><div class="bubble hide"><div class="bt"></div><div class="pbar"><i style="background:${this.color}"></i></div></div>
      <div class="tag"><span class="dot"></span><span class="nm">${this.def.emoji} ${esc(this.def.name)}</span><span class="rl">· ${esc(this.def.role)}</span></div></div>`;
    this.el = el;
    this.elBubble = el.querySelector('.bubble');
    this.elBT = el.querySelector('.bt');
    this.elBar = el.querySelector('.pbar');
    this.elBarI = this.elBar.querySelector('i');
    this.elDot = el.querySelector('.dot');
    el.querySelector('.tag').addEventListener('pointerdown', e => {
      e.stopPropagation();
      _onSelect?.(this, true);
    });
    const obj = new CSS2DObject(el);
    obj.position.set(0, 2.8, 0);
    this.group.add(obj);
  }

  /* --- asinxron primitivlər --- */
  sleep(sec, progress = false) {
    return new Promise((res, rej) => {
      const tm = { t: sec, dur: sec, res, rej, agent: this };
      timers.add(tm);
      if (progress) this.progTimer = tm;
    });
  }

  walkTo(x, z, rot = null, drop = null) {
    return new Promise((res, rej) => {
      this.path = findPath(this.pos.x, this.pos.z, x, z);
      this.arriveRot = rot;
      this.arriveDrop = drop;
      this.sitTarget = 0;
      this.status = 'walk';
      this.anim = 'idle';
      this.walkRes = res;
      this.walkRej = rej;
      if (!this.path.length) this.arrive();
    });
  }

  arrive() {
    if (this.arriveRot != null) this.targetRot = this.arriveRot;
    if (this.arriveDrop != null) {
      this.sitDrop = this.arriveDrop;
      this.sitTarget = 1;
    }
    const r = this.walkRes;
    this.walkRes = this.walkRej = null;
    if (r) r();
  }

  interrupt() {
    this.gen++;
    for (const tm of [...timers]) {
      if (tm.agent === this) {
        timers.delete(tm);
        tm.rej(CANCEL);
      }
    }
    this.progTimer = null;
    if (this.walkRej) {
      const r = this.walkRej;
      this.walkRes = this.walkRej = null;
      this.path = [];
      r(CANCEL);
    }
    if (this.poi) {
      this.poi.busy = null;
      this.poi = null;
    }
    if (this.meetSeat) {
      this.meetSeat.busy = null;
      this.meetSeat = null;
    }
    this.bubbleText = '';
  }

  async run(script, mode = 'task') {
    this.interrupt();
    const g = this.gen;
    this.mode = mode;
    try {
      await script();
    } catch (e) {
      if (e !== CANCEL) console.error(e);
      return;
    }
    if (g === this.gen) this.startLife();
  }

  startLife() {
    this.run(() => this.routine(), 'free');
  }

  atHome() {
    return Math.hypot(this.pos.x - this.seat.x, this.pos.z - this.seat.z) < 0.15;
  }

  goHome() {
    return this.walkTo(this.seat.x, this.seat.z, this.seat.rot, this.seat.drop);
  }

  say(t) {
    this.bubbleText = t;
  }

  flash(t, sec = 3) {
    this.flashText = t;
    this.flashT = sec;
  }

  completed(task, loud = false, file = null) {
    const tm = _clockStr();
    this.history.unshift(
      file ? { s: `${tm} · ✅ ${task}`, file, title: `${this.def.name}: ${task}` } : `${tm} · ✅ ${task}`,
    );
    if (this.history.length > 12) this.history.pop();

    const item = { text: task, dept: this.def.dept, who: this.def.name, file };
    addDoneItem(item);
    _onDoneItem?.(item);

    if (file) {
      _onLog?.(this, `“${esc(task)}” hazırdır ✅ ${fileLinkHtml(file, `${this.def.name}: ${task}`)}`);
    } else if (loud || Math.random() < 0.3) {
      _onLog?.(this, `“${esc(task)}” tapşırığını bitirdi ✅`);
    }
  }

  /* --- gündəlik həyat --- */
  async routine() {
    if (!this.atHome()) await this.goHome();
    this.sitTarget = 1;
    while (true) {
      const r = Math.random();
      if (r < 0.5) await this.doWork();
      else if (r < 0.63) await this.doThink();
      else if (r < 0.8) await this.doCollab();
      else await this.doBreak();
    }
  }

  async doWork(dur) {
    const task = pick(this.def.tasks);
    this.task = task;
    this.status = 'work';
    this.anim = 'type';
    this.say(`${this.def.emoji} ${task}`);
    await this.sleep(dur ?? rand(12, 26), true);
    this.completed(task);
  }

  async doThink() {
    this.status = 'think';
    this.anim = 'think';
    this.say('💭 ' + pick(THOUGHTS));
    await this.sleep(rand(4, 7));
  }

  async doCollab() {
    const others = AGENTS.filter(a => a !== this && a.mode === 'free' && a.atHome());
    if (!others.length) return this.doWork();
    const same = others.filter(a => a.def.dept === this.def.dept);
    const b = same.length && Math.random() < 0.55 ? pick(same) : pick(others);
    const sp = sideSpot(b);
    await this.walkTo(sp.x, sp.z, sp.rot);
    this.status = 'chat';
    this.anim = 'talk';
    const q = pick(ASK[b.id] || ['bir dəqiqən var?']);
    this.say(`💬 ${b.def.name}, ${q}`);
    await this.sleep(2.6);
    const rep = pick(REPLIES);
    if (b.mode === 'free') b.flash('💬 ' + rep, 3.4);
    if (Math.random() < 0.3) _onLog?.(this, `→ <b>${esc(b.def.name)}</b>: “${esc(q)}”`);
    await this.sleep(3.4);
    await this.goHome();
  }

  async doBreak() {
    const opts = POIS.filter(p => !p.busy && !(p.id === 'studio' && this.id === 'composer'));
    if (!opts.length) return this.doThink();
    const p = pick(opts);
    p.busy = this;
    this.poi = p;
    await this.walkTo(p.x, p.z, p.rot, p.drop ?? null);
    this.status = p.status || 'break';
    this.anim = p.anim || 'idle';
    this.say(p.text);
    await this.sleep(rand(6, 12));
    p.busy = null;
    this.poi = null;
    await this.goHome();
  }

  /* --- kadr yeniləməsi --- */
  update(dt) {
    this.t += dt;
    if (this.path.length) {
      if (this.sit > 0.15) this.sitTarget = 0;
      else {
        const tg = this.path[0];
        const dx = tg.x - this.pos.x;
        const dz = tg.y - this.pos.z;
        const d = Math.hypot(dx, dz);
        const step = 2.4 * dt;
        if (d > 0.001) this.targetRot = Math.atan2(dx, dz);
        if (d <= step) {
          this.pos.x = tg.x;
          this.pos.z = tg.y;
          this.path.shift();
          if (!this.path.length) this.arrive();
        } else {
          this.pos.x += (dx / d) * step;
          this.pos.z += (dz / d) * step;
        }
        this.walkPhase += dt * 9.5;
      }
    }
    this.sit += clamp(this.sitTarget - this.sit, -dt * 4, dt * 4);
    const s = this.sit;
    const walking = this.path.length > 0 && s <= 0.15;
    const sw = walking ? Math.sin(this.walkPhase) * 0.55 : 0;
    this.legL.rotation.x = lerp(sw, -1.45, s);
    this.legR.rotation.x = lerp(-sw, -1.45, s);
    const bob = walking ? Math.abs(Math.cos(this.walkPhase)) * 0.05 : 0;
    this.group.position.set(this.pos.x, this.sitDrop * s + bob, this.pos.z);
    this.rot += wrapA(this.targetRot - this.rot) * Math.min(1, dt * 9);
    this.group.rotation.y = this.rot;

    let aL = 0;
    let aR = 0;
    let zL = -0.06;
    let zR = 0.06;
    let hx = 0;
    let hy = Math.sin(this.t * 0.4 + this.seed) * 0.15;
    let hz = 0;

    if (this.faceBoss && !walking) {
      const tgt = Math.atan2(camera.position.x - this.pos.x, camera.position.z - this.pos.z);
      this.targetRot = this.rot + wrapA(tgt - this.rot) * 0.6;
    }
    if (walking) {
      aL = -sw * 0.9;
      aR = sw * 0.9;
    } else {
      switch (this.anim) {
        case 'type':
          aL = -1.2 + Math.sin(this.t * 16) * 0.07;
          aR = -1.2 + Math.sin(this.t * 16 + 2) * 0.07;
          zL = 0.18;
          zR = -0.18;
          hx = 0.12;
          hy *= 0.3;
          break;
        case 'think':
          aR = -2.35;
          zR = -0.45;
          aL = -0.5;
          zL = 0.35;
          hz = 0.15;
          hx = -0.1;
          break;
        case 'talk':
          aL = -0.5 + Math.sin(this.t * 3) * 0.35;
          aR = -0.7 + Math.sin(this.t * 3.7 + 1) * 0.4;
          hy = Math.sin(this.t * 1.5) * 0.2;
          break;
        case 'present':
          aR = -1.7 + Math.sin(this.t * 1.8) * 0.35;
          zR = 0.3;
          aL = -0.3;
          break;
        case 'drink':
          aR = -2.1 + Math.sin(this.t * 0.8) * 0.15;
          zR = -0.35;
          break;
        case 'phone':
          aR = -1.5;
          zR = -0.45;
          aL = -1.3;
          zL = 0.4;
          hx = 0.3;
          hy = 0;
          break;
        default:
          aL = Math.sin(this.t * 1.2) * 0.04;
          aR = -aL;
      }
    }
    if (this.waveT > 0) {
      this.waveT -= dt;
      aR = -2.9 + Math.sin(this.t * 14) * 0.25;
      zR = -0.35;
    }

    // göz qırpma, sevinc, danışan ağız
    this.blinkT = (this.blinkT ?? rand(1, 4)) - dt;
    let ey = 1;
    if (this.blinkT < 0) {
      ey = 0.08;
      if (this.blinkT < -0.14) this.blinkT = rand(2.2, 5.5);
    }
    const happy = this.waveT > 0 || this.speaking;
    const kk = Math.min(1, dt * 22);
    for (const e of this.eyes) e.scale.y += ((happy ? Math.min(ey, 0.45) : ey) - e.scale.y) * kk;
    const talking = this.speaking || (this.anim === 'talk' && !walking);
    this.mouth.scale.set(
      talking ? 1.15 : 1,
      talking ? 1 + Math.abs(Math.sin(this.t * 13)) * 1.4 : 1,
      1,
    );

    const k = Math.min(1, dt * 10);
    this.armL.rotation.x += (aL - this.armL.rotation.x) * k;
    this.armR.rotation.x += (aR - this.armR.rotation.x) * k;
    this.armL.rotation.z += (zL - this.armL.rotation.z) * k;
    this.armR.rotation.z += (zR - this.armR.rotation.z) * k;
    this.head.rotation.x += (hx - this.head.rotation.x) * k;
    this.head.rotation.y += (hy - this.head.rotation.y) * k;
    this.head.rotation.z += (hz - this.head.rotation.z) * k;
    if (this.flashT > 0) this.flashT -= dt;
    this.updateLabel();
  }

  progress() {
    if (this.liveProg != null) return this.liveProg;
    return this.progTimer ? clamp(1 - this.progTimer.t / this.progTimer.dur, 0, 1) : null;
  }

  updateLabel() {
    const txt = this.flashT > 0 ? this.flashText : this.bubbleText;
    if (txt !== this._lt) {
      this._lt = txt;
      this.elBT.textContent = txt;
      this.elBubble.classList.toggle('hide', !txt);
    }
    const p = this.flashT > 0 ? null : this.progress();
    const sb = p != null;
    if (sb !== this._sb) {
      this._sb = sb;
      this.elBar.style.display = sb ? 'block' : 'none';
    }
    if (sb) {
      const w = Math.round(p * 100);
      if (w !== this._pw) {
        this._pw = w;
        this.elBarI.style.width = w + '%';
      }
    }
    if (this.status !== this._ls) {
      this._ls = this.status;
      this.elDot.style.background = STATUS[this.status]?.[1] || '#94a3b8';
    }
    const calm =
      this.flashT <= 0 &&
      (this.status === 'work' || this.status === 'think') &&
      this !== _selectedAgent;
    if (calm !== this._calm) {
      this._calm = calm;
      this.el.classList.toggle('calm', calm);
    }
  }
}

export function sideSpot(b) {
  const s = b.seat;
  const fx = Math.sin(s.rot);
  const fz = Math.cos(s.rot);
  const px = Math.cos(s.rot);
  const pz = -Math.sin(s.rot);
  let best = null;
  let bd = -1;
  const others = AGENTS.filter(a => a !== b);
  for (const sg of [1, -1]) {
    const x = s.x + px * 0.95 * sg - fx * 0.1;
    const z = s.z + pz * 0.95 * sg - fz * 0.1;
    const d = others.length
      ? Math.min(...others.map(a => Math.hypot(a.seat.x - x, a.seat.z - z)))
      : 10;
    if (d > bd) {
      bd = d;
      best = { x, z };
    }
  }
  best.rot = Math.atan2(s.x - best.x, s.z - best.z);
  return best;
}

export function initAgents({ onSelect, onLog, clockStr, onDoneItem } = {}) {
  if (onSelect !== undefined) _onSelect = onSelect;
  if (onLog !== undefined) _onLog = onLog;
  if (clockStr !== undefined) _clockStr = clockStr;
  if (onDoneItem !== undefined) _onDoneItem = onDoneItem;

  if (AGENTS.length === 0) {
    TEAM.forEach((def, idx) => {
      const seat = ensureSeatFor(def, idx);
      AGENTS.push(new Agent(def, seat));
    });
  }
  return AGENTS;
}

export function updateAgents(dt) {
  for (const a of AGENTS) a.update(dt);
}

/* ============================================================
   GÖRÜŞ SSENARİSİ
============================================================ */
let meeting = null;

export function isMeetingActive() {
  return Boolean(meeting);
}

export async function callMeeting({
  getCampaignActive,
  log = _onLog,
  toast,
  gsleep: sleepFn = gsleep,
} = {}) {
  if (meeting) {
    toast?.('📅 Görüş artıq gedir');
    return;
  }
  const cmo = byId('cmo');
  const cands = shuffle(AGENTS.filter(a => a.mode === 'free' && a !== cmo));
  const parts = cands.slice(0, Math.min(6, MEET_SEATS.length));
  const cmoIn = Boolean(cmo && cmo.mode !== 'campaign' && !getCampaignActive?.());
  if (!parts.length && !cmoIn) {
    toast?.('📅 İndi görüş üçün sərbəst işçi yoxdur');
    return;
  }

  const m = (meeting = { arrived: 0, done: false });
  const seats = MEET_SEATS.map(s => ({ ...s, busy: null }));
  log?.(null, '📅 <b>Planlaşdırma görüşü</b> başlayır — görüş otağına toplaşırlar');

  try {
    if (cmoIn) {
      cmo.run(async () => {
        await cmo.walkTo(PRESENT.x, PRESENT.z, PRESENT.rot);
        cmo.status = 'meeting';
        cmo.anim = 'present';
        cmo.say('📅 Hamı gəldi? Başlayaq!');
        m.arrived++;
        while (!m.done) await cmo.sleep(0.5);
      }, 'meeting');
    }

    parts.forEach((a, i) => {
      const seat = seats[i];
      seat.busy = a;
      a.run(async () => {
        a.meetSeat = seat;
        await a.walkTo(seat.x, seat.z, seat.rot, seat.drop);
        a.status = 'meeting';
        a.anim = 'idle';
        a.say('📝 Qeyd götürür');
        m.arrived++;
        while (!m.done) await a.sleep(0.5);
        a.meetSeat = null;
        seat.busy = null;
      }, 'meeting');
    });

    const expected = parts.length + (cmoIn ? 1 : 0);
    let t = 0;
    while (m.arrived < expected && t < 28) {
      await sleepFn(0.5);
      t += 0.5;
    }

    for (const line of PRESENT_LINES) {
      if (cmo && cmo.mode === 'meeting') cmo.say(line);
      await sleepFn(3.2);
      if (parts.length) {
        const p = pick(parts);
        if (p.mode === 'meeting') p.flash('💬 ' + pick(COMMENTS), 3);
      }
      await sleepFn(1.6);
    }

    log?.(null, '✅ Görüş bitdi — hamı öz masasına qayıdır');
  } finally {
    m.done = true;
    await sleepFn(1);
    if (meeting === m) meeting = null;
  }
}

/* ============================================================
   KAMPANİYA SİNXRONİZASİYASI (DALĞALI / PARALEL / CHECKPOINT)
============================================================ */
let activeCampaignId = null;
const completedCampSteps = new Set();
const terminalEmittedIds = new Set();
const checkpointEmittedKeys = new Set();

function releaseCampaignAgents(flashText = null, flashSec = 3) {
  for (const a of AGENTS) {
    if (a.mode === 'campaign') {
      a._campStepKey = null;
      a._campStepDone = true;
      a.liveProg = null;
      a.task = '';
      a.startLife();
      if (flashText) a.flash(flashText, flashSec);
    }
  }
}

function normalizeCampaignEntries(campaignState) {
  const active = [];
  const done = [];

  const pushEntry = (raw, fallbackPipe, idx) => {
    if (!raw && !fallbackPipe) return;
    const id = raw?.agentId || raw?.id || fallbackPipe?.id;
    if (!id) return;
    const task = raw?.task || fallbackPipe?.task || '';
    const out = raw?.out || fallbackPipe?.out || '';
    const chars = raw?.chars ?? 0;
    const tail = raw?.tail || '';
    const progress = raw?.progress;
    const file = raw?.file || null;
    const key = raw?.stepKey || `${id}:${idx}`;
    const st = String(raw?.status || '').toLowerCase();
    const isDone = Boolean(raw?.done || st === 'done' || st === 'completed');
    const isActive =
      !isDone &&
      (st === 'running' ||
        st === 'active' ||
        st === 'in_progress' ||
        raw?.active === true ||
        raw?.running === true);
    const entry = { id, task, out, chars, tail, progress, file, key, isDone, isActive };
    if (isDone) done.push(entry);
    else if (isActive) active.push(entry);
    return entry;
  };

  if (Array.isArray(campaignState.activeAgents) || Array.isArray(campaignState.waveAgents) || Array.isArray(campaignState.activeSteps)) {
    const list = campaignState.activeAgents || campaignState.waveAgents || campaignState.activeSteps;
    list.forEach((raw, idx) => {
      const e = pushEntry(raw, null, `w${campaignState.currentWave ?? 0}_${idx}`);
      if (e && !e.isDone && !e.isActive) active.push(e);
    });
  }

  if (Array.isArray(campaignState.waves)) {
    campaignState.waves.forEach((wave, wi) => {
      const items = Array.isArray(wave) ? wave : wave?.steps || wave?.agents || [];
      items.forEach((raw, si) => {
        const e = pushEntry(raw, null, `wave${wi}_${si}`);
        if (e && wi === (campaignState.currentWave ?? 0) && !e.isDone && !e.isActive && wave?.status === 'running') {
          active.push(e);
        }
      });
    });
  }

  if (Array.isArray(campaignState.steps)) {
    const hasExplicitActive = campaignState.steps.some(
      s => s && (s.status === 'running' || s.status === 'active' || s.status === 'in_progress' || s.active || s.running),
    );
    campaignState.steps.forEach((raw, i) => {
      const fallbackPipe = PIPE[i] || null;
      const e = pushEntry(raw, fallbackPipe, i);
      if (e && !hasExplicitActive && i === campaignState.step && !e.isDone) {
        active.push(e);
      }
    });
  } else if (!active.length && campaignState.step != null && PIPE[campaignState.step]) {
    const i = campaignState.step;
    const e = pushEntry({ id: PIPE[i].id, task: PIPE[i].task, out: PIPE[i].out, active: true }, PIPE[i], i);
    if (e && !e.isDone) active.push(e);
  }

  return { active, done };
}

export function syncCampaignAgents({
  campaignState,
  onLog = _onLog,
  onToast,
  onKpiBoost,
  onDone,
} = {}) {
  if (!campaignState) {
    releaseCampaignAgents();
    activeCampaignId = null;
    completedCampSteps.clear();
    return;
  }

  const cid = campaignState.id || campaignState.campaignId || campaignState.name || 'default';
  const cname = campaignState.name || '';
  if (cid !== activeCampaignId) {
    activeCampaignId = cid;
    completedCampSteps.clear();
  }

  const status = String(campaignState.status || campaignState.phase || '').toLowerCase();
  const isCancelled = Boolean(campaignState.cancelled || status === 'cancelled' || status === 'canceled');
  const isError = Boolean(campaignState.error || status === 'error' || status === 'failed');
  const isCheckpoint = Boolean(
    campaignState.checkpoint ||
      campaignState.paused ||
      status === 'checkpoint' ||
      status === 'paused' ||
      status === 'waiting_approval',
  );
  const isDone = Boolean(campaignState.done || status === 'done' || status === 'completed');

  if (isError || isCancelled) {
    releaseCampaignAgents(isError ? '⚠️ Kampaniya dayandı' : '🛑 Dayandırıldı', 3);
    const termKey = `${cid}:${isError ? 'error' : 'cancelled'}`;
    if (!terminalEmittedIds.has(termKey)) {
      terminalEmittedIds.add(termKey);
      if (isError) {
        onLog?.(null, `⚠️ <b>«${esc(cname)}»</b> dayandı: ${esc(campaignState.error || 'Xəta')}`);
        onToast?.('⚠️ Kampaniya dayandı');
      } else {
        onLog?.(null, `🛑 <b>«${esc(cname)}»</b> dayandırıldı`);
        onToast?.('🛑 Kampaniya dayandırıldı');
      }
    }
    return;
  }

  if (isCheckpoint) {
    // Heç bir agenti əbədi gözlətmə — status göstərib sərbəst idle həyatına qaytar
    releaseCampaignAgents('⏸️ Təsdiq gözləyir', 5);
    const cpKey = `${cid}:cp:${campaignState.currentWave ?? campaignState.step ?? ''}`;
    if (!checkpointEmittedKeys.has(cpKey)) {
      checkpointEmittedKeys.add(cpKey);
      onLog?.(null, `⏸️ <b>«${esc(cname)}»</b> təsdiq gözləyir`);
      onToast?.('⏸️ Təsdiq gözləyir');
    }
    return;
  }

  const { active, done } = normalizeCampaignEntries(campaignState);

  // Bitmiş addımları qeyd et
  for (const step of done) {
    const stepKey = `${cid}:${step.key}`;
    if (completedCampSteps.has(stepKey)) continue;
    completedCampSteps.add(stepKey);
    const a = byId(step.id);
    if (!a) continue;
    a._campStepDone = true;
    a.liveProg = null;
    const label = cname ? `${step.task} — «${cname}»` : step.task;
    a.completed(label, false, step.file);
    a.flash('✅ Hazırdır!', 2.5);
    if (a.mode === 'campaign') {
      a.task = '';
      a.startLife();
    }
  }

  if (isDone) {
    releaseCampaignAgents();
    const doneKey = `${cid}:done`;
    if (!terminalEmittedIds.has(doneKey)) {
      terminalEmittedIds.add(doneKey);
      onKpiBoost?.();
      onDone?.(campaignState);
      AGENTS.forEach(a => {
        if (a.mode === 'free') a.flash(pick(['🎉', '🥳 Bravo!', '🙌', '🚀 Uğurlar!']), 2.5);
      });
    }
    return;
  }

  // Paralel dalğa və ya aktiv addımlar
  const activeIdsThisTick = new Set();
  for (const step of active) {
    const a = byId(step.id);
    if (!a) continue;
    activeIdsThisTick.add(a.id);

    const stepKey = `${cid}:${step.key}`;
    const taskLabel = cname ? `${step.task} («${cname}»)` : step.task;
    const prog =
      step.progress != null
        ? clamp(step.progress, 0, 0.99)
        : Math.min(0.95, 0.04 + (step.chars || 0) / 1800);
    const bubbleText = step.tail
      ? '✍️ …' + step.tail.replace(/\s+/g, ' ').slice(-70)
      : `🚀 ${step.task || cname}`;

    if (a.mode !== 'campaign' || a._campStepKey !== stepKey) {
      a._campStepDone = false;
      a._campStepKey = stepKey;
      a.run(async () => {
        a.task = taskLabel;
        a.say(`🚀 ${step.task || cname}`);
        if (!a.atHome()) {
          await a.goHome();
          a.say(`🚀 ${step.task || cname}`);
        }
        a.status = 'campaign';
        a.anim = 'type';
        while (a.mode === 'campaign' && a._campStepKey === stepKey && !a._campStepDone) {
          await a.sleep(0.35);
        }
      }, 'campaign');
    }

    a.liveProg = prog;
    a.task = taskLabel;
    if (a.status === 'campaign' && a.atHome()) {
      a.say(bubbleText);
    }
  }

  // Bu dalğada artıq aktiv olmayan kampaniya agentlərini azad et
  for (const a of AGENTS) {
    if (a.mode === 'campaign' && !activeIdsThisTick.has(a.id)) {
      a._campStepKey = null;
      a._campStepDone = true;
      a.liveProg = null;
      a.task = '';
      a.startLife();
    }
  }
}

/* ============================================================
   DİNAMİK HEYƏT (İŞƏ QƏBUL / İŞDƏN ÇIXARMA)
============================================================ */
export function addAgentToScene(def) {
  if (!def || !def.id) return null;
  const existing = byId(def.id);
  if (existing) {
    existing.def = { ...existing.def, ...def };
    return existing;
  }
  const seat = ensureSeatFor(def, AGENTS.length);
  if (!seat) return null;
  const agent = new Agent(def, seat);
  AGENTS.push(agent);
  agent.startLife();
  return agent;
}

export function removeAgentFromScene(agentId) {
  const idx = AGENTS.findIndex(a => a.id === agentId);
  if (idx < 0) return false;
  const agent = AGENTS[idx];
  agent.interrupt();
  agent.speaking = false;
  agent.faceBoss = false;
  if (_selectedAgent === agent) _selectedAgent = null;

  if (agent.group) scene.remove(agent.group);
  if (agent.el) agent.el.remove();

  for (let i = hitboxes.length - 1; i >= 0; i--) {
    if (hitboxes[i].userData?.agent === agent) {
      hitboxes.splice(i, 1);
    }
  }

  AGENTS.splice(idx, 1);
  return true;
}

export function syncRosterAgents(activeDefs) {
  if (!Array.isArray(activeDefs)) return { added: [], removed: [] };
  const activeIds = new Set(activeDefs.map(d => d?.id).filter(Boolean));
  const removed = [];
  const added = [];

  for (const a of [...AGENTS]) {
    if (!activeIds.has(a.id)) {
      if (removeAgentFromScene(a.id)) removed.push(a.id);
    }
  }

  for (const def of activeDefs) {
    if (!def?.id) continue;
    const existing = byId(def.id);
    if (existing) {
      existing.def = { ...existing.def, ...def };
      const nextColor = DEPTS[def.dept]?.color || existing.color;
      existing.color = nextColor;
    } else {
      const created = addAgentToScene(def);
      if (created) added.push(created);
    }
  }

  return { added, removed };
}

/* ============================================================
   3D ÇOX-AGENTLİ MÜZAKİRƏ, ARAŞDIRMA VƏ KONSULTASİYA
============================================================ */
let activeDiscussionId = null;
let discussionParticipants = [];

export function isDiscussionActive() {
  return Boolean(activeDiscussionId) || AGENTS.some(a => a.mode === 'discussion');
}

function releaseDiscussionAgents(flashText = null, flashSec = 3) {
  for (const a of AGENTS) {
    if (a.mode === 'discussion') {
      a.speaking = false;
      a.liveProg = null;
      a.task = '';
      a.startLife();
      if (flashText) a.flash(flashText, flashSec);
    }
  }
}

function startDiscussionChoreography(discussion) {
  const rawList = Array.isArray(discussion?.participants) ? discussion.participants : [];
  const parts = rawList.map(id => byId(id)).filter(Boolean);
  if (!parts.length) return;

  releaseDiscussionAgents();
  activeDiscussionId = discussion?.id || discussion?.discussionId || 'active';
  discussionParticipants = parts.map(a => a.id);

  const seats = MEET_SEATS.map(s => ({ ...s, busy: null }));
  const presenter = parts[0];
  presenter.run(async () => {
    presenter.task = discussion?.topic || 'Müzakirə';
    presenter.say('🗣️ Müzakirə başlayır…');
    await presenter.walkTo(PRESENT.x, PRESENT.z, PRESENT.rot);
    presenter.status = 'meeting';
    presenter.anim = 'present';
    presenter.say('🗣️ Hamı hazırdırsa başlayaq!');
    while (presenter.mode === 'discussion') {
      await presenter.sleep(0.4);
    }
  }, 'discussion');

  parts.slice(1).forEach((a, i) => {
    const seat = seats[i % seats.length];
    a.run(async () => {
      a.task = discussion?.topic || 'Müzakirə';
      a.say('👂 Toplaşır…');
      if (seat && i < seats.length) {
        seat.busy = a;
        a.meetSeat = seat;
        await a.walkTo(seat.x, seat.z, seat.rot, seat.drop);
      } else {
        const sp = sideSpot(presenter);
        await a.walkTo(sp.x, sp.z, sp.rot);
      }
      a.status = 'meeting';
      a.anim = 'idle';
      a.say('👂 Dinləyir…');
      while (a.mode === 'discussion') {
        await a.sleep(0.4);
      }
      a.meetSeat = null;
      if (seat) seat.busy = null;
    }, 'discussion');
  });
}

export function syncDiscussionAgents(ev) {
  if (!ev || typeof ev !== 'object') return;
  const phase = String(ev.phase || ev.status || '').toLowerCase();
  const discId = ev.discussionId || ev.discussion?.id || null;

  if (phase === 'start' || phase === 'running') {
    const disc = ev.discussion || ev;
    if (activeDiscussionId && activeDiscussionId === (disc?.id || discId) && AGENTS.some(a => a.mode === 'discussion')) {
      return;
    }
    startDiscussionChoreography(disc);
    return;
  }

  if (phase === 'turn-start' || phase === 'delta') {
    if (!AGENTS.some(a => a.mode === 'discussion') && ev.discussion?.participants) {
      startDiscussionChoreography(ev.discussion);
    }
    const speakerId = ev.agentId;
    const moderatorId = discussionParticipants[0];
    const cleanTail = String(ev.tail || '').replace(/\s+/g, ' ').trim();

    for (const a of AGENTS) {
      if (a.mode !== 'discussion') continue;
      if (a.id === speakerId) {
        a.speaking = true;
        a.status = 'meeting';
        a.anim = a.id === moderatorId ? 'present' : 'talk';
        if (phase === 'delta' && cleanTail) {
          a.say('💬 ' + (cleanTail.length > 72 ? '…' + cleanTail.slice(-70) : cleanTail));
        } else if (phase === 'turn-start') {
          a.say(ev.synthesizing ? '📝 Təklifi sintez edir…' : '💬 Fikir bildirir…');
        }
      } else {
        a.speaking = false;
        a.status = 'meeting';
        a.anim = 'idle';
        a.say('👂 Dinləyir…');
      }
    }
    return;
  }

  if (phase === 'turn-done') {
    const a = byId(ev.agentId);
    if (a && a.mode === 'discussion') {
      a.speaking = false;
      a.anim = 'idle';
      const summary = String(ev.message?.text || '').replace(/\s+/g, ' ').trim();
      a.flash(summary ? '💬 ' + (summary.length > 60 ? summary.slice(0, 58) + '…' : summary) : '✅ Fikrini bildirdi', 2.8);
    }
    return;
  }

  if (phase === 'done' || phase === 'cancelled' || phase === 'error') {
    activeDiscussionId = null;
    discussionParticipants = [];
    const flashMsg = phase === 'done'
      ? '📄 Təklif hazırdır!'
      : phase === 'cancelled'
        ? '🛑 Müzakirə dayandırıldı'
        : '⚠️ Müzakirə xətası';
    releaseDiscussionAgents(flashMsg, 3.2);
  }
}

export function syncResearchAgent(ev) {
  if (!ev || typeof ev !== 'object') return;
  const a = byId(ev.agentId);
  if (!a) return;
  const phase = String(ev.phase || '').toLowerCase();
  const topic = String(ev.topic || 'Araşdırma').trim();

  if (phase === 'start' || phase === 'delta') {
    if (a.mode !== 'research') {
      a.run(async () => {
        a.task = `🔍 ${topic}`;
        a.say('🔍 Araşdırır…');
        if (!a.atHome()) {
          await a.goHome();
        }
        a.status = 'think';
        a.anim = 'type';
        a.say('🔍 Araşdırır…');
        while (a.mode === 'research') {
          await a.sleep(0.35);
        }
      }, 'research');
    }
    if (phase === 'delta') {
      a.liveProg = Math.min(0.95, 0.05 + (ev.chars || 0) / 1800);
      const tail = String(ev.tail || '').replace(/\s+/g, ' ').trim();
      if (a.atHome() || a.status === 'think') {
        a.say(tail ? '🔍 …' + (tail.length > 65 ? tail.slice(-65) : tail) : '🔍 Araşdırır…');
      }
    }
    return;
  }

  if (phase === 'done' || phase === 'error' || phase === 'cancelled') {
    a.liveProg = null;
    a.task = '';
    if (a.mode === 'research') {
      a.startLife();
    }
    if (phase === 'done') a.flash('🧠 Öyrəndi!', 3.2);
    else if (phase === 'cancelled') a.flash('🛑 Dayandırıldı', 2.6);
    else a.flash('⚠️ Araşdırma xətası', 2.8);
  }
}

export function syncConsultAgents(ev) {
  if (!ev || typeof ev !== 'object') return;
  const phase = String(ev.phase || '').toLowerCase();
  const fromA = byId(ev.fromAgentId);
  const toA = byId(ev.toAgentId);

  if (phase === 'start') {
    if (toA) {
      toA.flash('🤔 Məsləhət hazırlayır…', 4);
    }
    if (fromA && toA) {
      const q = String(ev.question || '').replace(/\s+/g, ' ').trim();
      const qShort = q ? (q.length > 65 ? q.slice(0, 63) + '…' : q) : 'məsləhətinə ehtiyacım var';
      fromA.run(async () => {
        fromA.task = `🤝 ${toA.def.name} ilə məsləhətləşir`;
        const sp = sideSpot(toA);
        await fromA.walkTo(sp.x, sp.z, sp.rot);
        fromA.status = 'chat';
        fromA.anim = 'talk';
        fromA.say(`💬 ${qShort}`);
        while (fromA.mode === 'consult') {
          await fromA.sleep(0.35);
        }
      }, 'consult');
    }
    return;
  }

  if (phase === 'done') {
    const ans = String(ev.answer || '').replace(/\s+/g, ' ').trim();
    const ansShort = ans ? (ans.length > 72 ? ans.slice(0, 70) + '…' : ans) : 'Buyur, tövsiyəm hazırdır!';
    if (toA) {
      toA.flash(`💬 ${ansShort}`, 4.5);
    }
    if (fromA) {
      if (fromA.mode === 'consult') {
        fromA.run(async () => {
          fromA.status = 'chat';
          fromA.anim = 'idle';
          fromA.say('🙏 Təşəkkürlər, qeyd etdim!');
          await fromA.sleep(2.2);
          fromA.task = '';
          await fromA.goHome();
        }, 'consult');
      } else {
        fromA.flash('🙏 Məsləhət alındı!', 3);
      }
    }
    return;
  }

  if (phase === 'error' || phase === 'cancelled') {
    if (fromA && fromA.mode === 'consult') {
      fromA.task = '';
      fromA.startLife();
      fromA.flash('⚠️ Konsultasiya alınmadı', 2.8);
    }
  }
}

// Personajlar: görünüş, gündəlik həyat (iş, fikir, həmkara sual, fasilə) və kadr yeniləməsi.
//
// UI qatı üçün: selectNext(dir = 1) – işdə olan növbəti (dir=1) və ya əvvəlki (dir=-1) personajı seçir və onu qaytarır.
// Klaviatura ilə gəzmək üçün çağırın (məs. "[" / "]" düymələri, ya da düymə). main.js bunu window.selectNextPerson kimi də açır.
import { THREE, scene, camera, M, REDUCED, canvasTex } from './kit.js';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { findPath, walkable } from './nav.js';
import { SEATS, POIS, DESKS, setDesk, assignSeat, releaseSeat, poiOpen, setStage, stageFor, STAGE } from './office.js';
import { COMMONS_SPOTS, REST_BEDS, REST_FLOOR_Y, STAIR_ROUTE } from './building.js';
import { PI, rand, pick, lerp, clamp, wrapA, hash, esc, clockStr, hooks, fileLink, shuffle, plainText } from './util.js';
import { TEAM, DEPTS, PERSONAS } from '../team.js';
import { buildCute, LEG_RIG } from './cute.js';
import { officeText as l } from './locale.js';

export const STATUS = {
  idle:     [l('Hazırdır', 'Available'), '#608070'],
  offshift: [l('Növbədən kənar', 'Off shift'), '#7b8194'],
  night:    [l('Gecə növbəsində', 'On the night shift'), '#7872aa'],
  sleeping: [l('Yatır', 'Asleep'), '#9c89c9'],
  offsite:  [l('Ofisdən kənarda dincəlir', 'Resting off-site'), '#7b8194'],
  research: [l('Araşdırır', 'Researching'), '#7558a1'],
  social:   [l('Sosial şəbəkədə', 'On social media'), '#3b8a96'],
  work:     [l('İşləyir', 'Working'), '#2f7d5b'],
  think:    [l('Düşünür', 'Thinking'), '#a1791f'],
  walk:     [l('Yolda', 'Walking'), '#4a6fa5'],
  break:    [l('Fasilədə', 'On a break'), '#7d6b98'],
  chat:     [l('Söhbətdə', 'In conversation'), '#3b8a96'],
  meeting:  [l('Görüşdə', 'In a meeting'), '#b2622f'],
  campaign: [l('Kampaniyada', 'On a campaign'), '#a33a2e'],
  assigned: [l('Tapşırıqda', 'On an assignment'), '#1f5f4a'],
  away:     [l('Bizdə işləmir', 'Not on staff'), '#9a9a95'],
};

// Geyim: hər personaja öz rəngi (departament rəngi yox). Bəzilərinə xüsusi.
const TOPS = ['#4a5a6a', '#6b4e3d', '#3f5a4a', '#8a6f4e', '#2f3640', '#7a3e33', '#b9ab95', '#55606e', '#9a8a6a', '#dcd5c8', '#5c4a5e', '#46606a'];
const TOP_OVERRIDE = { cmo: '#2b2f36', account: '#e4ddd0', artdir: '#2a2a2a', video: '#5d6b4f', composer: '#4a3b33', junior: '#c9b8a3' };
export const topColor = id => TOP_OVERRIDE[id] || TOPS[hash(id + 'top') % TOPS.length];

export const CANCEL = Symbol('cancel');
export const timers = new Set();
export const gsleep = sec => new Promise(res => timers.add({ t: sec, res, agent: null }));
export const AGENTS = [];
export const hitboxes = [];
export const DONE = [];
export const BACKLOG = [];
let officeShift = 'day', officeNight = false, floorView = 'all';
export function setOfficeShift(shift, isNight = shift !== 'day') {
  if (officeShift === shift && officeNight === isNight) return;
  officeShift = shift; officeNight = isNight;
  for (const a of AGENTS) {
    if (a.hired && a.mode === 'free' && !a.speaking && !a.activeActivity) a.startLife();
  }
}
export function setAgentFloorView(view) {
  if (floorView === view) return;
  floorView = view;
  for (const agent of AGENTS) agent.updateVisibility();
}
const hitMat = new THREE.MeshBasicMaterial({ visible: false });
const hitGeo = new THREE.CylinderGeometry(0.5, 0.5, 2.2, 8);
const boxCarry = new THREE.BoxGeometry(0.46, 0.3, 0.34);
// Telefon və fincan sağ biləyə bağlıdır və yalnız həmin hərəkətdə görünür.
const phoneGeo = new THREE.BoxGeometry(0.075, 0.14, 0.012), mugGeo = new THREE.CylinderGeometry(0.04, 0.034, 0.085, 12).rotateX(Math.PI / 2);
// Addım fazası qət olunan məsafədən asılıdır. Dayaq ayağı bədən irəlilədikcə eyni nöqtədə qalır.
const WALK = 1.7, STRIDE = 0.82, STRIDE_K = 2 * PI / STRIDE, SUPPORT = 0.59;
const REST_WALK = 2.4;
const IDLE_STATUS = { day: 'idle', 'after-hours': 'offshift', overnight: 'night' };
const ease = t => t * t * (3 - 2 * t);
function poseLeg(hip, knee, foot, phase, walk, pelvis, seated) {
  const step = ((phase / (2 * PI)) % 1 + 1) % 1;
  const travel = STRIDE * SUPPORT / 2 * walk;
  const swing = Math.max(0, (step - SUPPORT) / (1 - SUPPORT));
  const forward = travel * (step < SUPPORT ? 1 - 2 * step / SUPPORT : -1 + 2 * ease(swing));
  const lift = Math.sin(PI * swing) * 0.13 * walk;
  const pitch = -Math.sin(2 * PI * swing) * 0.17 * walk;
  const { hip: height, thigh, shin, sole } = LEG_RIG;
  const down = height - sole + pelvis - lift;
  const distance = Math.min(thigh + shin - 0.00001, Math.hypot(forward, down));
  const bend = Math.acos(clamp((distance * distance - thigh * thigh - shin * shin) / (2 * thigh * shin), -1, 1));
  const lean = -(Math.atan2(forward, down) + Math.atan2(shin * Math.sin(bend), thigh + shin * Math.cos(bend)));
  hip.rotation.x = lerp(lean, -1.52, seated);
  knee.rotation.x = lerp(bend, 1.44, seated);
  foot.rotation.x = lerp(pitch - lean - bend, 0.08, seated);
}
const TURN = 7.5, TURN_SEATED = 4.2, STAND_FRONT = 0.36;
const AVOID_R = 1.0, BODY_R = 0.42;
// kameraya yaxın personajlar kölgə salır (həqiqi kölgə xəritəsi bahalıdır); uzaqdakılar yumşaq dairəvi kölgə ilə yerə oturur: bütün personajlar üçün 1 çəkiliş
const blobTex = canvasTex(64, 64, g => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(30,22,14,.42)'); r.addColorStop(0.6, 'rgba(30,22,14,.18)'); r.addColorStop(1, 'rgba(30,22,14,0)'); g.clearRect(0, 0, 64, 64); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
const BLOB_MAX = 40;
const blobs = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, toneMapped: false }), BLOB_MAX);
blobs.frustumCulled = false; blobs.renderOrder = 2; scene.add(blobs);
const _bm = new THREE.Matrix4(), _bp = new THREE.Vector3(), _bs = new THREE.Vector3(), _bq = new THREE.Quaternion();
export function updateBlobs() {
  AGENTS.forEach((a, i) => {
    const on = a.group.visible && !a.shadowOn && a.restProgress == null;
    if (i >= BLOB_MAX) return;
    _bp.set(a.pos.x, a.pos.y + 0.03, a.pos.z); _bs.setScalar(on ? 1.05 : 0.0001);
    blobs.setMatrixAt(i, _bm.compose(_bp, _bq, _bs));
  });
  blobs.instanceMatrix.needsUpdate = true;
}
const SHADOW_NEAR = 30, SHADOW_FAR = 36; // kameradan məsafə (histerezis)
export let selectedAgent = null;
export const setSelectedAgent = a => { selectedAgent = a; };

export class Agent {
  constructor(def, seat) {
    this.def = def; this.id = def.id; this.seat = seat;
    this.inScene = false;
    this.pos = new THREE.Vector3(seat.x, 0, seat.z);
    this.rot = this.targetRot = seat.rot;
    this.sit = 1; this.sitTarget = 1; this.sitDrop = seat.drop;
    this.sitAt = { x: seat.x, z: seat.z, rot: seat.rot, dir: seat.rot, f: STAND_FRONT, s: 0, home: true }; // oturduğu yer (yoxdursa null)
    this.arriveSeat = null; this.swivelTo = null; this.speed = 0; this.stuckT = 0; this.ghostT = 0;
    this.pose = [0, 0, 0, 0, 0, 0, -0.15, -0.15]; // qol: çiyin əyilməsi L/R, yana açılma L/R, içəri dönmə L/R, dirsək L/R
    this.path = []; this.gen = 0; this.mode = 'free';
    this.anim = 'idle'; this.t = Math.random() * 10; this.seed = Math.random() * 10; this.walkPhase = 0;
    this.status = 'idle'; this.task = ''; this.bubbleText = ''; this.flashText = ''; this.flashT = 0;
    this.activities = {}; this.firstBreak = true;
    this.bed = null; this.bedPath = []; this.restPath = []; this.restProgress = null; this.restTravel = null;
    this.commonsSpot = null; this.offsite = false;
    this.sleepTarget = 0; this.sleepBlend = 0; this.nightWake = false;
    this.progTimer = null; this.history = []; this.poi = null; this.meetSeat = null;
    this.color = topColor(def.id);
    this.build(); this.buildLabel();
  }
  build() {
    const g = this.group = new THREE.Group(); scene.add(g);
    const { root, ...rig } = buildCute(this.def, this.def.look?.top || this.color);
    g.add(root); this.rigRoot = root;
    Object.assign(this, rig);
    this.shMeshes = []; root.traverse(o => { if (o.isMesh) this.shMeshes.push(o); }); this.shadowOn = true;
    const hb = this.hitbox = new THREE.Mesh(hitGeo, hitMat); hb.position.y = 0.9; hb.userData.agent = this; g.add(hb); hitboxes.push(hb);
    // işdən çıxanda əlində apardığı qutu
    this.boxMesh = new THREE.Mesh(boxCarry, M('#b8936b')); this.boxMesh.position.set(0, 0.92, 0.34); this.boxMesh.visible = false; this.boxMesh.castShadow = true; g.add(this.boxMesh);
    this.phoneMesh = new THREE.Mesh(phoneGeo, M('#1d1f22')); this.phoneMesh.position.set(0, -0.045, 0.057); this.phoneMesh.visible = false; this.handR.add(this.phoneMesh);
    this.mugMesh = new THREE.Mesh(mugGeo, M('#efe9dc')); this.mugMesh.position.set(0, -0.01, 0.075); this.mugMesh.visible = false; this.handR.add(this.mugMesh);
  }
  buildLabel() {
    const el = document.createElement('div'); el.className = 'lbl';
    el.innerHTML = `<div class="inner"><div class="bubble hide"><div class="bt"></div><div class="pbar"><i></i></div></div>
      <button class="tag" type="button"><span class="sdot"></span><span class="nm">${esc(this.def.name)}</span><span class="rl">${esc(this.def.role)}</span></button></div>`;
    this.el = el; this.elBubble = el.querySelector('.bubble'); this.elBT = el.querySelector('.bt');
    this.elBar = el.querySelector('.pbar'); this.elBarI = this.elBar.querySelector('i'); this.elDot = el.querySelector('.sdot');
    const tag = el.querySelector('.tag');
    tag.setAttribute('aria-label', `${this.def.name}, ${this.def.role}`);
    tag.addEventListener('pointerdown', e => e.stopPropagation()); // kamera sürüşməsini başlatmasın
    tag.addEventListener('click', e => { e.stopPropagation(); hooks.select(this, true); }); // siçan, toxunuş, Enter və Space
    const obj = this.labelObj = new CSS2DObject(el); obj.position.set(0, 1.95, 0); this.group.add(obj);
  }

  /* --- asinxron primitivlər --- */
  sleep(sec, progress = false) {
    return new Promise((res, rej) => { const tm = { t: sec, dur: sec, res, rej, agent: this }; timers.add(tm); if (progress) this.progTimer = tm; });
  }
  // Oturacağa gedəndə (drop verilib) hədəf oturacağın özü yox, qabağındakı dayanma nöqtəsidir: adam ora çatır, arxasını stula
  // çevirir və oturur (update). Öz iş stulu fırlanandır: stul hara baxırsa adam onun qabağına gəlir, oturandan sonra masaya dönür.
  // o.front / o.side: dayanma nöqtəsinin oturacaqdan irəli / yana məsafəsi (masaya dirənən stullar üçün).
  async walkTo(x, z, rot = null, drop = null, o = null) {
    if (this.restProgress != null) await this.leaveRestFloor();
    this.offsite = false;
    return this.walkOnOffice(x, z, rot, drop, o);
  }
  walkOnOffice(x, z, rot = null, drop = null, o = null) {
    return new Promise((res, rej) => {
      let gx = x, gz = z; this.arriveSeat = null;
      if (drop != null) {
        const r = rot ?? this.rot, ch = this.chairAt(x, z);
        if (ch && Math.abs(wrapA(ch.rotation.y - r)) < 1.9) ch.rotation.y = r + PI; // stul masaya baxırsa (ilk gəliş): arxaya çevrilmiş olsun
        const dir = ch ? wrapA(ch.rotation.y) : r, f = o?.front ?? STAND_FRONT, sd = ch ? 0 : o?.side ?? 0;
        this.arriveSeat = { x, z, rot: r, dir, f, s: sd, swivel: !!ch, home: Math.abs(x - this.seat.x) + Math.abs(z - this.seat.z) < 0.02 };
        gx = x + Math.sin(dir) * f - Math.cos(dir) * sd; gz = z + Math.cos(dir) * f + Math.sin(dir) * sd;
      }
      this.path = findPath(this.pos.x, this.pos.z, gx, gz);
      this.arriveRot = rot; this.arriveDrop = drop;
      this.status = 'walk'; this.anim = 'idle';
      this.walkRes = res; this.walkRej = rej;
      if (!this.path.length) this.arrive();
    });
  }
  arrive() {
    const st = this.arriveSeat; this.arriveSeat = null;
    if (st && this.arriveDrop != null) {
      this.sitAt = st; this.sitDrop = this.arriveDrop; this.sitTarget = 1; this.sit = Math.min(this.sit, 0.15);
      this.targetRot = st.dir; this.swivelTo = st.swivel ? st.rot : null;
    } else {
      if (this.arriveRot != null) this.targetRot = this.arriveRot;
      if (!this.sitAt) this.sitTarget = 0;
    }
    const r = this.walkRes; this.walkRes = this.walkRej = null; r && r();
  }
  // bu nöqtədəki öz fırlanan iş stulu (yalnız öz masasında)
  chairAt(x, z) { return Math.abs(x - this.seat.x) + Math.abs(z - this.seat.z) < 0.02 ? DESKS[this.id]?.chair || null : null; }
  // dərhal öz yerində oturmuş vəziyyət (ilk yükləmə, serverlə tutuşdurma)
  placeAtSeat() {
    const st = this.seat;
    this.pos.set(st.x, 0, st.z); this.rot = this.targetRot = st.rot; this.sit = this.sitTarget = 1; this.sitDrop = st.drop;
    this.sitAt = { x: st.x, z: st.z, rot: st.rot, dir: st.rot, f: STAND_FRONT, s: 0, home: true }; this.swivelTo = null; this.speed = 0; this.path = []; this.arriveSeat = null;
    this.restProgress = null; this.restTravel = null; this.sleepTarget = this.sleepBlend = 0;
    this.nightWake = false; this.commonsSpot = null; this.offsite = false;
  }
  interrupt() {
    this.gen++;
    for (const tm of [...timers]) if (tm.agent === this) { timers.delete(tm); tm.rej(CANCEL); }
    this.progTimer = null;
    if (this.walkRej) { const r = this.walkRej; this.walkRes = this.walkRej = null; this.path = []; this.arriveSeat = null; r(CANCEL); }
    if (this.restTravel) { this.restTravel.rej(CANCEL); this.restTravel = null; }
    if (this.restProgress == null) this.commonsSpot = null;
    // oturduğu yerdə yolun əvvəlində kəsildisə (stulu döndərirdi və ya qalxırdı): yenidən düz otursun, tərs/yan qalmasın
    if (this.sitAt && this.sit > 0.15) { this.sitTarget = 1; if (this.swivelTo == null) this.targetRot = this.sitAt.rot; }
    if (this.poi) { this.poi.busy = null; this.poi = null; }
    if (this.meetSeat) { this.meetSeat.busy = null; this.meetSeat = null; }
    this.bubbleText = '';
  }
  async run(script, mode = 'task') {
    this.interrupt(); const g = this.gen; this.mode = mode;
    try { await script(); }
    catch (e) { if (e !== CANCEL) console.error(e); }
    finally { if (g === this.gen) this.startLife(); }
  }
  startLife() { if (this.hired) this.run(() => this.routine(), 'free'); }
  get activeActivity() { return this.activities.job || this.activities.study || this.activities.office || this.activities.social; }
  setActivity(source, entry, expectedId) {
    const previous = this.activeActivity;
    const current = this.activities[source];
    if (expectedId !== undefined && current?.id !== expectedId) return;
    if (entry ? current?.id === entry.id && current.kind === entry.kind && current.title === entry.title : !current) return;
    if (entry) this.activities[source] = entry;
    else delete this.activities[source];
    if (entry && officeNight && this.mode === 'free') this.nightWake = true;
    if (this.activeActivity !== previous && this.hired && this.mode === 'free' && !this.speaking) this.startLife();
  }
  showSocial(title) {
    const id = Date.now();
    this.setActivity('social', { id, kind: 'social', title });
    setTimeout(() => this.setActivity('social', null, id), 4500);
  }
  // öz stulunda oturub (və ya oturur): yaxınlıqda ayaq üstə dayanmaq "yerində" sayılmır (ayaq üstə havada yazmasın)
  atHome() { const st = this.sitAt; return !!st && this.sitTarget === 1 && Math.abs(st.x - this.seat.x) + Math.abs(st.z - this.seat.z) < 0.02; }
  goHome() {
    if (REDUCED.on) { this.placeAtSeat(); return Promise.resolve(); }
    return this.walkTo(this.seat.x, this.seat.z, this.seat.rot, this.seat.drop);
  }
  setRestBed(bed) {
    this.bed = bed;
    this.bedPath = bed ? [...STAIR_ROUTE, ...bed.route, bed.approach].filter((point, i, route) => {
      const last = route[i - 1];
      return !last || Math.hypot(point.x - last.x, point.y - last.y, point.z - last.z) > 0.01;
    }) : [];
  }
  async goToBed() {
    if (this.commonsSpot) await this.leaveRestFloor();
    await this.goUpstairs(this.bedPath);
    this.sitAt = null; this.sit = this.sitTarget = 0;
    this.targetRot = this.bed.rot; this.sleepTarget = 1;
    this.status = 'sleeping'; this.anim = 'sleep'; this.say('');
  }
  async goUpstairs(path) {
    if (this.restProgress == null) {
      this.restPath = path;
      const landing = path[0];
      this.offsite = false;
      if (!REDUCED.on) await this.walkOnOffice(landing.x, landing.z);
      this.pos.set(landing.x, landing.y, landing.z);
      this.restProgress = 0;
    }
    await this.moveOnRestRoute(this.restPath.length - 1);
  }
  async goOffsite() {
    if (!REDUCED.on) await this.walkOnOffice(ENTRY.x, ENTRY.z);
    this.pos.set(ENTRY.x, 0, ENTRY.z);
    this.sitAt = null; this.sit = this.sitTarget = 0;
    this.status = 'offsite'; this.anim = 'idle'; this.say('');
    this.offsite = true;
    this.updateVisibility();
  }
  async leaveRestFloor() {
    if (this.commonsSpot && this.sitAt) {
      this.sitTarget = 0; this.anim = 'idle'; this.status = 'walk';
      if (!REDUCED.on) await this.sleep(0.45);
      this.sitAt = null; this.sit = this.sitTarget = 0;
    }
    if (this.sleepTarget || this.sleepBlend > 0.03) {
      this.sleepTarget = 0; this.status = 'walk'; this.anim = 'idle';
      if (!REDUCED.on) await this.sleep(0.65);
      else this.sleepBlend = 0;
    }
    await this.moveOnRestRoute(0);
    this.restProgress = null; this.commonsSpot = null;
  }
  moveOnRestRoute(goal) {
    if (this.restProgress === goal) return Promise.resolve();
    if (REDUCED.on) {
      const p = this.restPath[goal];
      this.pos.set(p.x, p.y, p.z); this.restProgress = goal;
      return Promise.resolve();
    }
    this.status = 'walk'; this.anim = 'idle';
    return new Promise((res, rej) => { this.restTravel = { goal, res, rej }; });
  }
  stepRestRoute(dt) {
    const travel = this.restTravel;
    if (!travel) return false;
    const progress = this.restProgress, up = travel.goal > progress;
    const start = up ? Math.floor(progress) : Math.ceil(progress);
    const next = start + (up ? 1 : -1), target = this.restPath[next];
    const separation = Math.hypot(target.x - this.pos.x, target.z - this.pos.z);
    if (separation > 0.005) this.targetRot = Math.atan2(target.x - this.pos.x, target.z - this.pos.z);
    const from = this.restPath[start], heightDelta = target.y - from.y;
    const dx = target.x - this.pos.x, dz = target.z - this.pos.z;
    const nearingPeer = separation > 0.01 && AGENTS.some(a => {
      if (a === this || !a.restTravel || (a.restTravel.goal > a.restProgress) !== up) return false;
      if (Math.abs(a.pos.y - this.pos.y) > 0.48) return false;
      const peerTarget = a.restPath[up ? Math.floor(a.restProgress) + 1 : Math.ceil(a.restProgress) - 1];
      const sameDirection = (peerTarget.x - a.pos.x) * dx + (peerTarget.z - a.pos.z) * dz > 0.01;
      const ox = a.pos.x - this.pos.x, oz = a.pos.z - this.pos.z;
      const ahead = (ox * dx + oz * dz) / separation;
      return sameDirection && ahead > 0.02 && ahead < 0.58 && Math.hypot(ox, oz) < 0.64;
    });
    if (nearingPeer) { this.speed = 0; return false; }
    const length = Math.hypot(target.x - from.x, heightDelta, target.z - from.z);
    this.speed = REST_WALK * clamp(1 - (Math.abs(wrapA(this.targetRot - this.rot)) - 0.45), 0.15, 1);
    const step = Math.min(Math.abs(next - progress), this.speed * dt / length);
    const fraction = Math.abs(progress - start) + step;
    this.restProgress = Math.abs(next - progress) === step ? next : start + fraction * (up ? 1 : -1);
    this.pos.set(lerp(from.x, target.x, fraction), lerp(from.y, target.y, fraction), lerp(from.z, target.z, fraction));
    this.walkPhase += step * length * STRIDE_K;
    if (this.restProgress === travel.goal) { this.restTravel = null; travel.res(); }
    return true;
  }
  // Balon və status sətri düz mətndir: markdown işarələri (_(demo)_, **qalın**) görünməsin.
  say(t) { this.bubbleText = plainText(t); }
  flash(t, sec = 3) { this.flashText = plainText(t); this.flashT = sec; }
  completed(task, loud = false, file = null) {
    const tm = clockStr();
    this.history.unshift(file ? { s: `${tm} · ${task}`, file, title: `${this.def.name}: ${task}` } : `${tm} · ${task}`); if (this.history.length > 12) this.history.pop();
    DONE.unshift({ text: task, dept: this.def.dept, who: this.def.name }); if (DONE.length > 10) DONE.pop();
    if (file) hooks.log(this, `“${esc(task)}” hazırdır. ${fileLink(file, `${this.def.name}: ${task}`)}`);
    else if (loud || Math.random() < 0.3) hooks.log(this, `“${esc(task)}” işini bitirdi`);
  }

  /* --- gündəlik həyat --- */
  // Əhval işi uydurmadan duruşa və gündəlik fasilələrə təsir edir.
  get moodV() { return this.mood?.v ?? 0.7; }
  async routine() {
    while (true) {
      const active = this.activeActivity;
      this.task = active?.title || '';
      if (officeNight && !active && !this.nightWake) {
        if (this.bed && !this.sleepTarget) await this.goToBed();
        else if (!this.bed && !this.offsite) await this.goOffsite();
        await this.sleep(30);
        continue;
      }
      const wasWaking = this.nightWake;
      if (!this.atHome()) await this.goHome();
      if (wasWaking || this.nightWake) {
        this.nightWake = false;
        if (!active) { this.status = IDLE_STATUS[officeShift]; this.anim = 'idle'; await this.sleep(1); continue; }
      }
      this.status = active?.kind === 'research' ? 'research' : active?.kind === 'social' ? 'social'
        : active ? 'work' : IDLE_STATUS[officeShift];
      this.anim = { research: 'read', social: 'phone', work: 'type' }[active?.kind] || (active ? 'read' : 'idle');
      this.say(active?.title || '');
      if (active) { await this.sleep(0.8); continue; }
      const first = this.firstBreak;
      await this.sleep(officeShift === 'day' ? (first ? rand(8, 30) : rand(38, 82)) : rand(35, 65));
      this.firstBreak = false;
      const takingBreak = AGENTS.filter(a => a.poi || a.commonsSpot).length;
      if (officeShift === 'day' && !officeNight && !this.activeActivity && !this.speaking && !REDUCED.on
          && takingBreak < Math.max(1, Math.floor(AGENTS.filter(a => a.hired).length / 5))
          && Math.random() < (this.moodV < 0.45 ? 0.72 : 0.56)) {
        const available = COMMONS_SPOTS.filter(spot => AGENTS.every(a => a.commonsSpot !== spot));
        if (available.length && Math.random() < 0.65) await this.useCommons(pick(available));
        else await this.doBreak();
      }
    }
  }
  async useCommons(spot) {
    this.commonsSpot = spot;
    await this.goUpstairs([...STAIR_ROUTE, ...spot.route]);
    this.sitAt = { x: spot.x, z: spot.z, dir: spot.rot, rot: spot.rot, f: 0, s: 0 };
    this.sitDrop = spot.height - 0.735; this.sitTarget = 1; this.targetRot = spot.rot;
    this.status = 'break'; this.anim = spot.anim;
    await this.sleep(rand(18, 36));
    await this.goHome();
  }
  async doBreak() {
    const opts = POIS.filter(p => !p.busy && poiOpen(p) && ['coffee', 'tea', 'coffee3', 'win1', 'kt2', 'sofa0', 'sofc0'].includes(p.id));
    if (!opts.length) return;
    const p = pick(opts); p.busy = this; this.poi = p;
    await this.walkTo(p.x, p.z, p.rot, p.drop ?? null, p);
    this.status = 'break'; this.anim = p.anim === 'drink' ? 'drink' : 'idle';
    await this.sleep(rand(6, 12));
    p.busy = null; this.poi = null;
    await this.goHome();
  }

  /* --- kadr yeniləməsi --- */
  update(dt) {
    this.t += dt;
    if ((this._shT = (this._shT ?? Math.random() * 0.3) - dt) <= 0) { // kölgə: yalnız kameraya yaxın olanda
      this._shT = 0.3;
      const d = camera.position.distanceTo(this.group.position), want = d < (this.shadowOn ? SHADOW_FAR : SHADOW_NEAR);
      if (want !== this.shadowOn) { this.shadowOn = want; for (const m of this.shMeshes) m.castShadow = want; }
    }
    const P = this.pos;
    let walking = false;
    if (this.restTravel) walking = this.stepRestRoute(dt);
    else if (this.path.length) {
      const tg = this.path[0], dx = tg.x - P.x, dz = tg.y - P.z, d = Math.hypot(dx, dz);
      const want = d > 0.001 ? Math.atan2(dx, dz) : this.rot;
      if (this.sit > 0.15) {
        // oturub: öz fırlanan stulunda əvvəl çıxış istiqamətinə dönür (stul da dönür), sonra qalxır: stulun söykənəcəyindən keçmir
        const st = this.sitAt, ch = st && this.sitTarget === 1 && this.chairAt(st.x, st.z);
        if (ch && this.sit > 0.9 && Math.abs(wrapA(want - this.rot)) > 0.35) { this.targetRot = want; this.swivelTo = null; }
        else { if (ch) { st.dir = this.rot; st.f = STAND_FRONT; st.s = 0; } this.sitTarget = 0; this.swivelTo = null; }
      } else {
        if (this.sitAt) { this.sitAt = null; this.sitTarget = 0; this.swivelTo = null; }
        walking = true; this.targetRot = want;
        // sürət: kəskin döngədə yavaşıyır, arxaya dönəndə yerində dönür; son nöqtəyə yaxınlaşanda yumşaq dayanır
        const err = Math.abs(wrapA(want - this.rot)), last = this.path.length === 1;
        let v = WALK * clamp(1 - (err - 0.25) / 0.4, 0, 1), side = 0, occupied = false, held = false; // üzü yola dönməmiş yerimir (yanakı/arxaya sürüşmə yoxdur)
        if (last) v = Math.min(v, 0.45 + d * 3.2);
        const ux = d > 0.001 ? dx / d : 0, uz = d > 0.001 ? dz / d : 0;
        // sadə yayınma: qabaqdakı ayaq üstə adamın yanından keçir (hər kəs öz sağına çəkilir), çox yaxındırsa gözləyir
        if (this.ghostT > 0) this.ghostT -= dt;
        else if (d > 0.001) {
          const gl = this.path[this.path.length - 1];
          for (const o of AGENTS) {
            if (o === this || !o.group.visible || o.sit > 0.5 || o.restProgress != null) continue;
            const ox = o.pos.x - P.x, oz = o.pos.z - P.z, od2 = ox * ox + oz * oz;
            if (last && !o.path.length && Math.abs(o.pos.x - gl.x) < BODY_R && Math.abs(o.pos.z - gl.y) < BODY_R) occupied = true;
            if (od2 > AVOID_R * AVOID_R || od2 < 1e-6) continue;
            const od = Math.sqrt(od2), ahead = (ox * ux + oz * uz) / od;
            const lat = (oz * ux - ox * uz) / od; // müsbət: o mənim sağımdadır
            if (ahead < 0.25) { // yanaşı eyni yolla gedən: bir-birinin içində yox, çiyin-çiyinə
              if (od < 0.5 && ahead > -0.5 && o.path.length) side += (Math.abs(lat) < 0.05 ? (this.id < o.id ? 1 : -1) : lat > 0 ? -1 : 1) * (1 - od / 0.5);
              continue;
            }
            side += (lat > 0.1 ? -1 : 1) * (1 - od / AVOID_R) * ahead;
            if (od < BODY_R + 0.2 && ahead > 0.6) { const lim = WALK * clamp((od - BODY_R) / 0.2, 0, 1); if (lim < v) { v = lim; held = lim < 0.2; } }
          }
        }
        if (held) { if ((this.stuckT += dt) > 1.1) { this.stuckT = 0; this.ghostT = 1.3; } } else if (this.stuckT > 0) this.stuckT = Math.max(0, this.stuckT - dt);
        if (occupied && !this.arriveSeat && d < 0.8) { this.path.length = 0; this.speed = 0; this.arrive(); } // hədəf nöqtədə başqası dayanıb: yanında dayanır
        else {
          this.speed += clamp(v - this.speed, -dt * 9, dt * 5);
          const step = this.speed * dt;
          if (d <= step || (!last && d < 0.14)) { if (last) { P.x = tg.x; P.z = tg.y; } this.path.shift(); if (!this.path.length) { this.speed = 0; this.arrive(); } }
          else {
            // üzü hara baxırsa ora addımlayır (döngəni qövslə keçir); yalnız son 0.3 m-də düz hədəfə gedir ki, tam nöqtədə dayansın
            if (last && d < 0.3) { P.x += ux * step; P.z += uz * step; } else { P.x += Math.sin(this.rot) * step; P.z += Math.cos(this.rot) * step; }
            if (side) { // yan addım: bədən də getdiyi tərəfə dönür
              const sl = clamp(side, -1, 1) * 0.9 * dt * Math.min(1, d), sg = sl < 0 ? -0.22 : 0.22, nx = P.x - uz * sl, nz = P.z + ux * sl;
              if (walkable(nx - uz * sg, nz + ux * sg)) { P.x = nx; P.z = nz; this.targetRot = Math.atan2(ux * (step + 0.004) - uz * sl, uz * (step + 0.004) + ux * sl); this.walkPhase += Math.abs(sl) * STRIDE_K; }
            }
          }
          this.walkPhase += step * STRIDE_K;
        }
      }
    } else {
      this.speed = 0; this.stuckT = 0;
      // ayaq üstə iki nəfər eyni nöqtədə dayanıbsa biri kiçik addımla kənara çəkilir
      if (this.restProgress == null && !this.sitAt && this.sit < 0.05) for (const o of AGENTS) {
        if (o === this || !o.group.visible || o.sit > 0.5 || o.path.length || o.id < this.id || o.restProgress != null) continue;
        const ox = P.x - o.pos.x, oz = P.z - o.pos.z, od2 = ox * ox + oz * oz;
        if (od2 >= BODY_R * BODY_R) continue;
        const od = Math.sqrt(od2), ax = od > 0.01 ? ox / od : Math.sin(this.rot + 1.6), az = od > 0.01 ? oz / od : Math.cos(this.rot + 1.6), stp = 0.7 * dt;
        if (walkable(P.x + ax * 0.25, P.z + az * 0.25)) { P.x += ax * stp; P.z += az * stp; this.speed = 0.7; this.walkPhase += stp * STRIDE_K; walking = true; }
        break;
      }
    }
    // oturma: stulun qabağında arxasını stula çevirəndən sonra oturur (dönə-dönə oturmur); fırlanan stulda oturandan sonra masaya dönür
    const st = this.sitAt;
    if (!(st && this.sitTarget > this.sit && this.sit < 0.05 && Math.abs(wrapA(this.targetRot - this.rot)) > 0.3))
      this.sit += clamp(this.sitTarget - this.sit, -dt * 3.2, dt * 2.6);
    const s = this.sit;
    if (st) {
      if (this.swivelTo != null && s > 0.92) { this.targetRot = this.swivelTo; this.swivelTo = null; }
      if (!this.path.length && this.sitTarget === 0 && s <= 0) this.sitAt = null;
      // oturanda omba dayanma nöqtəsindən oturacağın mərkəzinə sürüşür, qalxanda geri
      const out = 1 - s * s * (3 - 2 * s), sd = Math.sin(st.dir), cd = Math.cos(st.dir);
      P.x = st.x + (sd * st.f - cd * st.s) * out; P.z = st.z + (cd * st.f + sd * st.s) * out;
    }
    // kimə baxır: Rəhbər (kamera, ui.js faceBoss) və ya söhbət yoldaşı (lookAt). Oturan adam başını çevirir (boyun həddi ±0.95 rad);
    // öz fırlanan stulunda söhbət yoldaşına tərəf stulla birlikdə bir qədər dönür. Ayaq üstə olan bədəni ilə dönür.
    let lookYaw = null;
    const lk = this.faceBoss ? camera.position : this.lookAt, seated = !!st && s > 0.9 && !this.path.length && this.swivelTo == null;
    let seatRot = seated ? st.rot : 0;
    if (lk && !walking && !this.path.length && this.restProgress == null) {
      const tgt = Math.atan2(lk.x - P.x, lk.z - P.z);
      if (st || this.headOnly) {
        if (seated && !this.faceBoss && this.chairAt(st.x, st.z)) seatRot += clamp(wrapA(tgt - st.rot), -1.5, 1.5) * 0.6;
        const rel = wrapA(tgt - this.rot); lookYaw = Math.abs(rel) > 2.5 ? 0 : clamp(rel, -0.95, 0.95); // tam arxadakına boynunu burmur
      } else { const rel = wrapA(tgt - this.rot); this.targetRot = this.rot + rel * 0.6; lookYaw = clamp(rel, -0.6, 0.6); }
    }
    if (seated) this.targetRot = seatRot; // oturan həmişə oturacağın istiqamətinə qayıdır (tərs/yan oturmuş qalmır)
    const dr = wrapA(this.targetRot - this.rot), mx = (s > 0.5 ? TURN_SEATED : TURN) * dt;
    this.rot += clamp(dr * Math.min(1, dt * 12), -mx, mx);
    this.group.rotation.y = this.rot;
    if (st && s > 0.4) { const ch = this.chairAt(st.x, st.z); if (ch) ch.rotation.y = this.rot; }
    const g = this.gait = lerp(this.gait || 0, walking ? Math.min(1, this.speed / WALK * 1.2) : 0, 1 - Math.exp(-dt * 12));
    const ph = this.walkPhase, strideSwing = Math.sin(ph), motion = REDUCED.on ? 0 : 1;
    const stepWeight = g * (motion ? 1 : 0.38), pelvis = (-0.076 + 0.019 * Math.abs(Math.sin(ph))) * stepWeight;
    const sitBlend = ease(s);
    poseLeg(this.legL, this.kneeL, this.footL, ph, stepWeight, pelvis, sitBlend);
    poseLeg(this.legR, this.kneeR, this.footR, ph + PI, stepWeight, pelvis, sitBlend);
    this.sleepBlend = REDUCED.on ? this.sleepTarget : this.sleepBlend + clamp(this.sleepTarget - this.sleepBlend, -dt * 1.8, dt * 1.42);
    const rest = ease(this.sleepBlend), bed = this.bed;
    this.rigRoot.rotation.x = -PI / 2 * rest;
    this.rigRoot.position.z = 0.76 * rest;
    this.labelObj.position.set(0, lerp(1.95, 0.67, rest), -0.45 * rest);
    this.hitbox.position.y = lerp(0.9, 0.18, rest);
    this.hitbox.scale.set(1, lerp(1, 0.34, rest), lerp(1, 1.6, rest));
    const ground = P.y + (this.sitDrop + 0.22) * sitBlend + pelvis * (1 - sitBlend);
    if (bed && rest > 0) this.group.position.set(lerp(P.x, bed.x, rest), lerp(ground, bed.y + 0.16, rest), lerp(P.z, bed.z, rest));
    else this.group.position.set(P.x, ground, P.z);
    if (rest > 0) for (const [hip, knee, foot, drift] of [[this.legL, this.kneeL, this.footL, -0.05], [this.legR, this.kneeR, this.footR, 0.08]]) {
      hip.rotation.x = lerp(hip.rotation.x, drift, rest);
      knee.rotation.x = lerp(knee.rotation.x, 0.12, rest);
      foot.rotation.x = lerp(foot.rotation.x, -0.08, rest);
    }

    // Duruşlar bir-birinə yumşaq keçir. Dövrlər fərqli uzunluqdadır ki, masadakı insanlar eyni anda tərpənməsin.
    const t = this.t, anim = this.anim, moving = walking || g > 0.15, sat = s > 0.6;
    this.gazeT = (this.gazeT ?? this.seed * 0.5) - dt;
    if (this.gazeT < 0) {
      this.gazeT = rand(2.4, 6.8);
      this.gazeTarget = rand(-0.34, 0.34);
    }
    this.gaze = lerp(this.gaze || 0, this.gazeTarget || 0, 1 - Math.exp(-dt * 3.7));
    const breath = Math.sin(t * 1.55 + this.seed) * 0.018 * motion;
    let sxL = 0, sxR = 0, oL = 0.07, oR = 0.07, iL = 0, iR = 0, eL = -0.15, eR = -0.15, leanT = 0;
    let hx = 0, hy = this.gaze * motion, hz = 0, wL = 0, wR = 0;
    this.boxMesh.visible = !!this.carry;
    if (rest > 0.05) {
      sxL = -0.22; sxR = -0.38; eL = -0.60; eR = -0.88; iL = 0.36; iR = 0.55; hy *= 1 - rest;
      hz = 0.07 * rest;
    } else if (this.carry) { sxL = sxR = -0.45; eL = eR = -1.25; oL = oR = 0.05; iL = iR = -0.1; }
    else if (moving) {
      sxL = -strideSwing * 0.43 * stepWeight; sxR = -sxL;
      eL = -0.28 - Math.max(0, strideSwing) * 0.38 * stepWeight; eR = -0.28 - Math.max(0, -strideSwing) * 0.38 * stepWeight;
      oL = oR = 0.08; leanT = 0.05 * g; hy *= 0.25;
    } else if ((anim === 'type' || anim === 'read') && seated && Math.abs(dr) < 0.5) {
      const reading = anim === 'read';
      const focus = motion * ease(clamp(Math.sin(t * (reading ? 0.43 : 0.68) + this.seed) * 1.2 + (reading ? -0.1 : 0.55), 0, 1));
      const tapL = Math.sin(t * 13 + this.seed) * focus;
      const tapR = Math.sin(t * 17 + this.seed + 1.4) * focus;
      sxL = -0.5; sxR = reading ? -0.44 : -0.5;
      eL = -0.95 + tapL * 0.07; eR = lerp(-0.82, -0.97 + tapR * 0.08, focus);
      iL = 0.2; iR = lerp(0.08, 0.2, focus); oL = 0.02; oR = lerp(0.16, 0.02, focus);
      wL = tapL * 0.12; wR = tapR * 0.14; hx = lerp(reading ? 0.01 : 0.04, 0.13, focus);
      hy *= reading ? 0.47 : 0.26; leanT = reading ? 0.095 : 0.075;
    } else if (anim === 'think') {
      sxR = -1.3; eR = -1.6; iR = 0.6; oR = 0; sxL = -0.25; eL = -1.45; iL = 0.85; hz = 0.09; hx = -0.08;
    } else if (anim === 'talk' || (anim === 'idle' && this.status === 'chat' && this.mouthT > 0)) {
      const emphasis = motion * (Math.sin(t * 2.4 + this.seed) * 0.24 + Math.sin(t * 4.7) * 0.1);
      sxR = -0.51 + emphasis; eR = -1.15 - emphasis; iR = 0.1; oR = 0.12;
      sxL = -0.24 - emphasis * 0.28; eL = -0.64 + emphasis * 0.4; wR = emphasis * 0.55; hx = -emphasis * 0.25;
    } else if (anim === 'present') {
      sxR = -1.45 + Math.sin(t * 1.8) * 0.2 * motion; eR = -0.3; oR = 0.3; sxL = -0.15; eL = -0.5;
    } else if (anim === 'drink') {
      const sip = motion * ease(clamp(Math.sin(t * 0.9 + this.seed) * 2 - 0.6, 0, 1));
      sxR = lerp(-0.55, -1.45, sip); eR = lerp(-1.3, -1.7, sip); iR = 0.3; hx = -0.1 * sip; wR = -sip * 0.16;
      if (sat) { sxL = -0.4; eL = -0.95; iL = 0.25; }
    } else if (anim === 'phone') {
      const tap = motion * ease(clamp(Math.sin(t * 3.6) * 1.5, 0, 1));
      sxR = -0.35; eR = -1.78; iR = 0.42; sxL = -0.3; eL = -1.47 - tap * 0.12; iL = 0.45; wL = tap * 0.15; wR = -0.1; hx = 0.26; hy = 0;
    } else if (sat) {
      const stretch = (t + this.seed * 4) % 36;
      const shift = motion * (stretch > 31 && stretch < 34 ? Math.sin((stretch - 31) / 3 * PI) ** 2 : 0);
      sxL = -0.4 - 0.16 * shift; sxR = -0.4; eL = -0.95 + 0.2 * shift; eR = -0.95; iL = iR = 0.25;
      oL += 0.13 * shift; leanT = -0.04 * shift;
    } else { sxL = breath * 1.4; sxR = -sxL; }
    this.phoneMesh.visible = anim === 'phone' && !moving && !this.carry; this.mugMesh.visible = anim === 'drink' && !moving && !this.carry;
    // əhval duruşu: pis əhvalda baş aşağı, çiyinlər düşük, bədən azca irəli; yaxşı əhvalda baş qalxıq
    const mv = this.moodV, slump = mv < 0.45 ? 1 : mv > 0.8 ? -0.5 : 0;
    if (slump && !moving && rest < 0.05) { hx += 0.14 * slump; sxL += 0.1 * slump; sxR += 0.1 * slump; if (slump > 0) leanT += 0.07; }
    this.torso.rotation.x = lerp(this.torso.rotation.x, leanT + breath, 1 - Math.exp(-dt * 5));
    this.torso.rotation.y = lerp(this.torso.rotation.y, strideSwing * 0.11 * stepWeight, 1 - Math.exp(-dt * 9));
    this.torso.rotation.z = lerp(this.torso.rotation.z, Math.cos(ph) * 0.034 * stepWeight, 1 - Math.exp(-dt * 9));
    if (lookYaw != null) hy = lookYaw;
    if (this.waveT > 0) { this.waveT -= dt; if (!rest) { sxR = -2.46; oR = 0.28 + Math.sin(t * 10) * 0.17 * motion; eR = -0.44; iR = 0; wR = Math.sin(t * 10) * 0.34 * motion; } }
    this.blinkT = (this.blinkT ?? rand(1, 4)) - dt;
    let ey = 1; if (this.blinkT < 0) { if (motion) ey = 0.12; if (this.blinkT < -0.105) this.blinkT = rand(2.1, 6.7); }
    const kk = Math.min(1, dt * 22);
    for (const e of this.eyes) e.scale.y += (lerp(ey, 0.08, rest) - e.scale.y) * kk;
    if (this.mouthT > 0) this.mouthT -= dt; // ofis söhbətində replika deyir (ui.js-in speaking bayrağına toxunmur)
    const talking = this.speaking || this.mouthT > 0 || (anim === 'talk' && !walking);
    const vowel = talking ? (motion ? 0.18 + Math.abs(Math.sin(t * 9.7) * Math.cos(t * 5.1)) * 1.55 : 0.35) : 0;
    this.mouth.scale.y = lerp(this.mouth.scale.y, 1 + vowel, 1 - Math.exp(-dt * 16));
    this.mouth.rotation.z = this.moodV < 0.45 && !talking ? 0 : Math.PI; // pis əhvalda qaşqabaq
    const k = 1 - Math.exp(-dt * 10), ka = 1 - Math.exp(-dt * (moving ? 18 : 9)), p = this.pose;
    p[0] += (sxL - p[0]) * ka; p[1] += (sxR - p[1]) * ka; p[2] += (oL - p[2]) * ka; p[3] += (oR - p[3]) * ka;
    p[4] += (iL - p[4]) * ka; p[5] += (iR - p[5]) * ka; p[6] += (eL - p[6]) * ka; p[7] += (eR - p[7]) * ka;
    this.armL.rotation.set(p[0], -p[4], p[2]); this.armR.rotation.set(p[1], p[5], -p[3]);
    this.elbowL.rotation.x = p[6]; this.elbowR.rotation.x = p[7];
    this.handL.rotation.x = lerp(this.handL.rotation.x, wL, ka);
    this.handR.rotation.x = lerp(this.handR.rotation.x, wR, ka);
    this.head.rotation.x += (hx - this.head.rotation.x) * k; this.head.rotation.y += (hy - this.head.rotation.y) * k; this.head.rotation.z += (hz - this.head.rotation.z) * k;
    if (this.flashT > 0) this.flashT -= dt;
    this.updateVisibility();
    this.updateLabel();
  }
  updateVisibility() {
    const height = this.pos.y;
    const visible = this.inScene && !this.offsite && (floorView === 'all' || (floorView === 'rest' && height > 0.02) || (floorView === 'office' && height < REST_FLOOR_Y - 0.02));
    this.group.visible = this.labelObj.visible = visible;
  }
  progress() { if (this.liveProg != null) return this.liveProg; return this.progTimer ? clamp(1 - this.progTimer.t / this.progTimer.dur, 0, 1) : null; }
  updateLabel() {
    const txt = this.flashT > 0 ? this.flashText : this.bubbleText;
    if (txt !== this._lt) { this._lt = txt; this.elBT.textContent = txt; this.elBubble.classList.toggle('hide', !txt); }
    const p = this.flashT > 0 ? null : this.progress();
    const sb = p != null;
    if (sb !== this._sb) { this._sb = sb; this.elBar.style.display = sb ? 'block' : 'none'; }
    if (sb) { const w = Math.round(p * 100); if (w !== this._pw) { this._pw = w; this.elBarI.style.width = w + '%'; } }
    if (this.status !== this._ls) { this._ls = this.status; this.elDot.style.background = STATUS[this.status][1]; }
    // masada sakit işləyəndə balon gizlənir: yalnız ad görünür
    const calm = this.flashT <= 0 && ['work', 'think', 'research'].includes(this.status) && this !== selectedAgent;
    if (calm !== this._calm) { this._calm = calm; this.el.classList.toggle('calm', calm); }
  }
}

// (cx, cz) ətrafında r məsafədə keçilən nöqtə: əvvəl ang istiqamətində, mebelin içinə düşürsə yana doğru axtarır
const SPOT_TRY = [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9, 2.6, -2.6, PI];
function freeSpot(cx, cz, ang, r) {
  for (const k of SPOT_TRY) { const x = cx + Math.sin(ang + k) * r, z = cz + Math.cos(ang + k) * r; if (walkable(x, z)) return { x, z }; }
  return { x: cx + Math.sin(ang) * r, z: cz + Math.cos(ang) * r };
}
export function sideSpot(b) {
  const s = b.seat, fx = Math.sin(s.rot), fz = Math.cos(s.rot), px = Math.cos(s.rot), pz = -Math.sin(s.rot);
  let best = null, bd = -1;
  for (const sg of [1, -1]) {
    const x = s.x + px * 0.95 * sg - fx * 0.4, z = s.z + pz * 0.95 * sg - fz * 0.4;
    const d = Math.min(...AGENTS.filter(a => a !== b).map(a => Math.hypot(a.seat.x - x, a.seat.z - z)));
    if (d > bd) { bd = d; best = { x, z }; }
  }
  best.rot = Math.atan2(s.x - best.x, s.z - best.z);
  return best;
}

for (const def of TEAM) AGENTS.push(new Agent(def, SEATS[def.id]));
// yalnız mövcud personajlar qədər kölgə çəkilir: istifadə olunmayan nüsxələr (vahid matris) dünyanın mərkəzində (0,0) qara ləkə kimi görünürdü
blobs.count = Math.min(BLOB_MAX, AGENTS.length);

/* ---------------- heyət: kim ofisdədir ---------------- */
export const ENTRY = { x: -14, z: 13.3 }; // giriş: kiçik otağın cənubunda
export const isHired = id => AGENTS.find(a => a.id === id)?.hired;
function show(a, on) {
  if (on) a.seat = assignSeat(a.id); else releaseSeat(a.id); // masa yeri: ilk boş yer
  a.inScene = on; a.updateVisibility(); setDesk(a.id, on);
}
function assignRestBeds() {
  const unavailable = new Set(AGENTS.map(agent => agent.bed).filter(Boolean));
  for (const agent of AGENTS) {
    if (!agent.hired || agent.bed) continue;
    const bed = REST_BEDS.find(slot => !unavailable.has(slot));
    if (!bed) break;
    agent.setRestBed(bed);
    unavailable.add(bed);
    if (agent.offsite && officeNight && agent.mode === 'free' && !agent.speaking) agent.startLife();
  }
}
// ilk yükləmədə: animasiyasız
// ofisin mərhələsi işçi sayına görə; böyüyəndə hooks.onStage xəbər verir
function fitStage(count, animate) { const prev = STAGE.cur, changed = setStage(stageFor(count), animate); reseat(); if (changed && animate) hooks.onStage?.(STAGE.cur, prev); }
// Ofis kiçiləndə bağlanan hissədəki masalar içəriyə köçür (office.js setStage). Köhnə yerində oturan (və ya ora gedən) adam boşluqda,
// otaqdan kənarda qalmasın: boşdursa yeni masasına yeriyir, məşğuldursa (tapşırıq, kampaniya) dərhal yeni yerində oturur.
function reseat() {
  for (const a of AGENTS) {
    const st = a.arriveSeat || a.sitAt;
    if (!a.hired || !st?.home || Math.abs(st.x - a.seat.x) + Math.abs(st.z - a.seat.z) < 0.02) continue;
    if (a.mode === 'free' && !REDUCED.on) a.startLife(); else { if (a.walkRes) { const r = a.walkRes; a.walkRes = a.walkRej = null; a.placeAtSeat(); r(); } else a.placeAtSeat(); }
  }
}
export function initStaff(ids) {
  fitStage(ids.length, false);
  for (const a of AGENTS) if (!ids.includes(a.id)) { a.hired = false; show(a, false); a.interrupt(); a.setRestBed(null); a.mode = 'away'; a.status = 'away'; a.task = ''; }
  for (const id of ids) { const a = byId(id); if (!a) continue; a.hired = true; show(a, true); a.placeAtSeat(); }
  assignRestBeds();
}
// serverdən gələn siyahı ilə tutuşdur (animasiyasız)
export function syncStaff(ids) {
  fitStage(ids.length, false);
  for (const a of AGENTS) if (!ids.includes(a.id) && a.hired) {
    a.hired = false; a.interrupt(); show(a, false); a.placeAtSeat(); a.setRestBed(null); a.mode = 'away'; a.status = 'away'; a.task = '';
  }
  const arriving = [];
  for (const id of ids) {
    const a = byId(id); if (!a || a.hired) continue;
    a.hired = true; show(a, true); a.placeAtSeat(); arriving.push(a);
  }
  assignRestBeds();
  for (const a of arriving) a.startLife();
}
// işə götürüldü: girişdən içəri girir və masasına keçir
// yaxınlar: münasibətlərində bir-birinin adı keçənlər, sonra eyni şöbə
const closeTo = a => AGENTS.filter(o => o !== a && o.hired && ((PERSONAS[o.id]?.ties || '').includes(a.def.name) || (PERSONAS[a.id]?.ties || '').includes(o.def.name)));
export function setMoods(m) { for (const a of AGENTS) if (m?.[a.id]) a.mood = m[a.id]; }

// işə götürüldü: girişdən içəri girir, masasına keçir, Elvin və bir-iki həmkarı qarşılayır
export function arrive(a, back = false) {
  if (a.hired) return;
  fitStage(AGENTS.filter(o => o.hired).length + 1, true);
  a.hired = true; a.pos.set(ENTRY.x, 0, ENTRY.z); a.sit = 0; a.sitTarget = 0; a.sitAt = null; a.swivelTo = null; a.rot = a.targetRot = PI; show(a, true);
  assignRestBeds();
  a.run(async () => {
    a.say(back ? 'Yenidən buradayam…' : 'Salam, bu gün ilk günümdür');
    await a.goHome(); a.anim = 'idle'; a.faceBoss = false;
    a.flash(back ? 'Bu dəfə özümü göstərəcəm' : 'Masam buradır?', 3); await a.sleep(9);
  }, 'free');
  const hosts = [AGENTS.find(o => o.id === 'cmo'), ...closeTo(a), ...shuffle(AGENTS.filter(o => o.hired && o.def.dept === a.def.dept && o !== a))]
    .filter((o, i, arr) => o && o.hired && o !== a && o.mode === 'free' && arr.indexOf(o) === i).slice(0, 3);
  hosts.forEach((o, i) => o.run(async () => {
    await o.sleep(2 + i * 1.5);
    const sp = sideSpot(a); await o.walkTo(sp.x + (i - 1) * 0.6, sp.z + (i - 1) * 0.3, sp.rot);
    o.status = 'chat'; o.anim = 'talk'; o.waveT = 1.2;
    o.say(back ? pick(['Xoş gördük yenidən', 'Qayıtdın? Yaxşı oldu', 'Səni darıxmışdıq']) : o.id === 'cmo' ? `Xoş gəldin, ${a.def.name}. Deməli belə, burada…` : pick(['Xoş gəldin!', 'Kömək lazım olsa, de', 'Qəhvə maşını oradadır']));
    await o.sleep(4); await o.goHome();
  }, 'free'));
}
// işdən çıxarıldı: əşyalarını qutuya yığır, dostları qapıya qədər ötürür, qalanlar sarsılır
export function leave(a) {
  if (!a.hired) return;
  a.hired = false;
  const friends = [...closeTo(a), ...shuffle(AGENTS.filter(o => o.hired && o !== a && o.def.dept === a.def.dept))].filter((o, i, arr) => o.mode === 'free' && arr.indexOf(o) === i).slice(0, 2);
  a.run(async () => {
    a.status = 'away'; a.anim = 'idle'; a.say('Əşyalarımı yığıram'); await a.sleep(3);
    setDesk(a.id, false); a.carry = true; a.anim = 'carry';
    a.say('Hamıya uğurlar…');
    await a.walkTo(ENTRY.x, ENTRY.z); a.carry = false; await a.sleep(2.5);
    show(a, false); a.setRestBed(null); assignRestBeds(); a.mode = 'away'; a.task = '';
    fitStage(AGENTS.filter(o => o.hired).length, true);
    await a.sleep(1e9);
  }, 'away');
  friends.forEach((o, i) => o.run(async () => {
    await o.sleep(3.5);
    await o.walkTo(ENTRY.x + (i ? 1.2 : -1.2), ENTRY.z - 1.0, PI);
    o.status = 'chat'; o.anim = 'talk'; o.say(pick(['Səni darıxacağıq', 'Əlaqədə qalaq', 'Bu düzgün olmadı', 'Uğurlar, dostum']));
    await o.sleep(5); await o.goHome();
  }, 'free'));
  for (const o of AGENTS) if (o !== a && o.hired && o.mode === 'free' && !friends.includes(o) && Math.random() < 0.5) o.flash(pick(['Ciddi?', 'Növbəti kim olacaq…', 'Yazıq oldu', 'Bunu gözləmirdim']), 3.5);
}
export const byId = id => AGENTS.find(a => a.id === id);
// İşdə olan növbəti (dir=1) / əvvəlki (dir=-1) personajı seçir (klaviatura üçün). Seçilən personajı qaytarır.
export function selectNext(dir = 1) {
  const list = AGENTS.filter(a => a.hired); if (!list.length) return null;
  const i = list.indexOf(selectedAgent), n = list[(((i < 0 ? (dir > 0 ? -1 : 0) : i) + dir) % list.length + list.length) % list.length];
  hooks.select(n, true); return n;
}
export { DEPTS };

/* ---------------- ofis söhbətləri ----------------
   Server SSE ilə { type: 'talk', talkId, a, b, topic, lines: [{ who, text }] } göndərir (main.js: live.sub('talk', playTalk)).
   İkisi də boşdursa `a` `b`-nin yanına gedir (uzaqdadırlarsa ortadakı açıq fasilə yerində görüşürlər), üz-üzə dayanıb replikaları
   növbə ilə deyirlər (hər biri 2.5-4.5 san), sonra işə qayıdırlar. Biri tapşırıqdadırsa masasında qalır, başını çevirir, balon yenə görünür.
   Hərəkət azaldılıbsa heç kim yerimir, yalnız balonlar. Eyni anda ən çox 2 söhbət.
   Sınaq üçün: window.playTalk(ev). */
const TALKS = new Map(); // talkId → söhbət
const TALK_QUEUE = [];   // gözləyən server söhbətləri (ən çox 3)
const MAX_TALKS = 2;
const inTalk = a => [...TALKS.values()].some(t => t.who.includes(a));
// söhbətdədir və ya növbədə gözləyən söhbəti var (göstərişlə ötürülən iş söhbət bitəndən sonra başlasın deyə)
export const talkPending = a => inTalk(a) || TALK_QUEUE.some(q => q.a === a.id || q.b === a.id);
// Rəhbərin göstərişi ilə gedən söhbətdə (ev.order) gedən həmişə `a`-dır (direktor hədəfin yanına gedir, əksinə yox).
// Rəhbərlə yazışması (speaking) ona mane olmur; yalnız iclasda, kampaniyada və ya öz tapşırığındadırsa yerində qalır.
const orderWalk = a => a.hired && (a.mode === 'free' || a.mode === 'talk');
const canWalk = a => a.hired && a.mode === 'free' && !a.speaking && !a.activeActivity;
const lineSec = t => clamp(2.5 + String(t).length * 0.035, 2.5, 4.5);
export function playTalk(ev) {
  const A = byId(ev?.a), B = byId(ev?.b);
  const who = w => (w === 'A' ? ev.a : w === 'B' ? ev.b : w); // modelin A/B forması da qəbul olunur
  const lines = (Array.isArray(ev?.lines) ? ev.lines : []).map(l => l && { ...l, who: who(l.who) }).filter(l => l && typeof l.text === 'string' && l.text.trim() && (l.who === ev.a || l.who === ev.b)).slice(0, 6);
  if (!A || !B || A === B || !A.hired || !B.hired || !lines.length) return false;
  if (!ev.order && officeNight) return false;
  if ((TALKS.size >= MAX_TALKS && !ev.order) || inTalk(A) || inTalk(B)) {
    if (!ev.local && TALK_QUEUE.length < 3 && !TALK_QUEUE.some(q => q.talkId === ev.talkId)) { if (ev.order) TALK_QUEUE.unshift(ev); else TALK_QUEUE.push(ev); }
    return false;
  }
  const T = { id: ev.talkId || 'loc' + Math.random().toString(36).slice(2, 8), who: [A, B], done: false, order: !!ev.order };
  TALKS.set(T.id, T);
  runTalk(T, A, B, lines).catch(e => { if (e !== CANCEL) console.error(e); }).finally(() => {
    T.done = true; TALKS.delete(T.id);
    for (const x of T.who) { if (x.lookAt) x.lookAt = null; x.headOnly = false; }
    const nx = TALK_QUEUE.shift(); if (nx) setTimeout(() => playTalk(nx), 600);
  });
  return true;
}
async function runTalk(T, A, B, lines) {
  const walk = !REDUCED.on;
  // kim yeriyir: söhbəti başlayan (a), o məşğuldursa b; ikisi də məşğuldursa heç kim. Göstərişdə yalnız a gedir, b masasında qalır.
  const mover = !walk ? null : T.order ? (orderWalk(A) ? A : null) : canWalk(A) ? A : canWalk(B) ? B : null, host = mover === A ? B : A;
  const free = T.order ? [A, B].filter(x => x === mover || (x === B && orderWalk(B))) : [A, B].filter(canWalk); // göstərişdə b yerində dayanıb gözləyir
  if (T.order) for (const a of [A, B]) a.faceBoss = false; // Rəhbərə yox, bir-birinə baxsınlar
  let meetPoi = null, spot = null, hostSpot = null;
  if (mover) {
    const far = !T.order && Math.hypot(A.pos.x - B.pos.x, A.pos.z - B.pos.z) > 12 && canWalk(host);
    if (far) { // uzaqdadırlar: ortada açıq ayaqüstü fasilə yeri (qəhvə, lövhə, pəncərə)
      const mx = (A.pos.x + B.pos.x) / 2, mz = (A.pos.z + B.pos.z) / 2;
      meetPoi = POIS.filter(p => p.drop == null && !p.busy && poiOpen(p)).sort((p, q) => Math.hypot(p.x - mx, p.z - mz) - Math.hypot(q.x - mx, q.z - mz))[0] || null;
    }
    if (meetPoi) {
      meetPoi.busy = mover;
      const mx = (A.pos.x + B.pos.x) / 2 - meetPoi.x, mz = (A.pos.z + B.pos.z) / 2 - meetPoi.z;
      spot = { x: meetPoi.x, z: meetPoi.z }; hostSpot = freeSpot(meetPoi.x, meetPoi.z, Math.atan2(mx, mz), 1.0);
    } else if (host.atHome() || host.restProgress != null) spot = sideSpot(host);
    else spot = freeSpot(host.pos.x, host.pos.z, Math.atan2(mover.pos.x - host.pos.x, mover.pos.z - host.pos.z), 0.9);
  }
  let arrived = !mover;
  const stay = async a => { while (!T.done) await a.sleep(0.4); };
  for (const a of free) {
    a.run(async () => {
      a.bubbleText = ''; a.flashT = 0; a.status = 'chat';
      if (a === mover) {
        await a.walkTo(spot.x, spot.z, null, null);
        if (meetPoi) meetPoi.busy = null; arrived = true;
      } else if (hostSpot) await a.walkTo(hostSpot.x, hostSpot.z, null, null);
      else if (a.restProgress != null) await a.goHome();
      a.status = 'chat'; a.anim = 'idle'; a.lookAt = (a === A ? B : A).pos;
      await stay(a);
    }, 'talk');
  }
  // tapşırıqda olanlar masada qalır: yalnız başını çevirir
  for (const a of [A, B]) if (!free.includes(a)) { a.lookAt = (a === A ? B : A).pos; a.headOnly = true; }
  let t = 0; while (!arrived && t < 14) { await gsleep(0.3); t += 0.3; if (mover && mover.mode !== 'talk') break; }
  if (meetPoi && meetPoi.busy === mover) meetPoi.busy = null;
  for (const l of lines) {
    const sp = byId(l.who); if (!sp?.hired) continue;
    const sec = lineSec(l.text);
    sp.flash(l.text.trim().slice(0, 220), sec); sp.mouthT = sec * 0.85;
    await gsleep(sec + 0.35);
  }
}

// Personajlar: görünüş, gündəlik həyat (iş, fikir, həmkara sual, fasilə) və kadr yeniləməsi.
//
// UI qatı üçün: selectNext(dir = 1) – işdə olan növbəti (dir=1) və ya əvvəlki (dir=-1) personajı seçir və onu qaytarır.
// Klaviatura ilə gəzmək üçün çağırın (məs. "[" / "]" düymələri, ya da düymə). main.js bunu window.selectNextPerson kimi də açır.
import { THREE, scene, camera, M, REDUCED, canvasTex } from './kit.js';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { findPath, pathFound, standable } from './nav.js';
import { SEATS, POIS, DESKS, setDesk, assignSeat, releaseSeat, poiOpen, setStage, stageFor, STAGE, seatApproach } from './office.js';
import { COMMONS_SPOTS, REST_BEDS, REST_FLOOR_Y, STAIR_ROUTE, walkableCommons } from './building.js';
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
// nöqtədən parçaya məsafə (xz müstəvisi)
function segDist(x, z, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  const t = l2 > 1e-9 ? clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1) : 0;
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
}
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
const TURN = 7.5, TURN_SEATED = 4.2, STAND_FRONT = 0.4, STAND_SWIVEL = 0.55;
// Bir-birinin içindən keçməmə. Hər adamın şəxsi sahəsi var: yolda bir-birinə SEP-dən yaxın düşməməyə çalışırlar (sağa çəkilir,
// qarşıdakına yol verir, arxadakı qabaqdakını izləyir). MIN_SEP isə sərt həddir: addım heç vaxt kimisə ondan yaxına gətirmir
// (oturanın ombası üçün MIN_SEAT). Yol bağlıdırsa ayaq üstə dayananlar müvəqqəti maneə sayılıb yol yenidən qurulur; kimin yol
// verəcəyi AGENTS sırası ilə həll olunur (sabit, hər iki tərəf eyni nəticəyə gəlir). "N saniyədən sonra içindən keç" yoxdur.
const LOOK = 1.9, SEP = 0.62, MIN_SEP = 0.5, MIN_SEAT = 0.42, LANE = 0.3;
const NUDGE = [PI / 2, -PI / 2, PI * 0.75, -PI * 0.75, PI / 4, -PI / 4, PI];
const _avoid = []; // findPath üçün təkrar istifadə olunan maneə siyahısı (kadrda yeni massiv yaranmır)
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
    this.arriveSeat = null; this.swivelTo = null; this.speed = 0;
    this.vx = 0; this.vz = 0; this.waitT = 0; this.replanT = 0; this.holdT = 0; this.goalX = 0; this.goalZ = 0; this.goalSeat = false;
    this.claim = { x: seat.x, z: seat.z, on: false }; this.leavingPoi = null; this.leavingMeet = null; this.laneX = 0; this.laneZ = 0; this.restWait = 0; this.prio = AGENTS.length; this.cap = WALK; this.yieldTo = null; this.evadePt = null; this.nudgeT = 0; this.nudgeX = 0; this.nudgeZ = 0; this.oppWait = 0;
    this.pose = [0, 0, 0, 0, 0, 0, -0.15, -0.15]; // qol: çiyin əyilməsi L/R, yana açılma L/R, içəri dönmə L/R, dirsək L/R
    this.path = []; this.gen = 0; this.mode = 'free';
    this.anim = 'idle'; this.t = Math.random() * 10; this.seed = Math.random() * 10; this.walkPhase = 0;
    this.status = 'idle'; this.task = ''; this.bubbleText = ''; this.flashText = ''; this.flashT = 0;
    this.activities = {}; this.firstBreak = true;
    this.bed = null; this.bedPath = []; this.restPath = []; this.restCum = new Float32Array(1); this.restProgress = null; this.restTravel = null;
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
    tag.addEventListener('click', e => {
      e.stopPropagation();
      // Nicatın guşəsinə yaxın kadr: böyük panel yox, kiçik kart (ui.js focusNicatCorner).
      if (this.id === 'seo' && hooks.focusCorner?.(this)) return;
      hooks.select(this, true);
    });
    if (this.id === 'seo') {
      const thought = document.createElement('div');
      thought.className = 'thought';
      thought.setAttribute('aria-hidden', 'true');
      thought.innerHTML = '<svg viewBox="0 0 48 48"><circle cx="20" cy="20" r="8" fill="none" stroke="#243044" stroke-width="3"/><path d="M26.5 26.5 34 34" stroke="#243044" stroke-width="3" stroke-linecap="round"/><path d="M20 15.5v5l4 2.2" fill="none" stroke="#243044" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg><i></i><i></i>';
      el.querySelector('.inner').prepend(thought);
      this.elThought = thought;
    }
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
    // ofisdən kənardan qayıdanlar giriş nöqtəsində bir-bir görünür (hamı eyni nöqtədə üst-üstə çıxmasın)
    if (this.offsite && !REDUCED.on) while (this.entryBusy()) await this.sleep(0.3);
    this.offsite = false;
    return this.walkOnOffice(x, z, rot, drop, o);
  }
  walkOnOffice(x, z, rot = null, drop = null, o = null, exact = false) {
    return new Promise((res, rej) => {
      let gx = x, gz = z; this.arriveSeat = null;
      if (drop != null) {
        const r = rot ?? this.rot, ch = this.chairAt(x, z);
        o = o ?? seatApproach(x, z);
        // Öz fırlanan stulu masaya baxırsa adam keçid tərəfdən gəlir; stul gələndə ona tərəf fırlanır (update), birdən çevrilmir.
        const dir = ch ? (Math.abs(wrapA(ch.rotation.y - r)) < 1.9 ? wrapA(r + PI) : wrapA(ch.rotation.y)) : r;
        const f = ch ? STAND_SWIVEL : o?.front ?? STAND_FRONT, sd = ch ? 0 : o?.side ?? 0;
        this.arriveSeat = { x, z, rot: r, dir, f, s: sd, swivel: !!ch, home: Math.abs(x - this.seat.x) + Math.abs(z - this.seat.z) < 0.02 };
        gx = x + Math.sin(dir) * f - Math.cos(dir) * sd; gz = z + Math.cos(dir) * f + Math.sin(dir) * sd;
      } else if (!exact) { this.reserveSpot(x, z); gx = this.claim.x; gz = this.claim.z; }
      this.claim.x = gx; this.claim.z = gz; this.claim.on = true;
      this.goalX = gx; this.goalZ = gz; this.goalSeat = drop != null;
      this.path = findPath(this.pos.x, this.pos.z, gx, gz);
      this.waitT = this.replanT = this.holdT = 0;
      this.arriveRot = rot; this.arriveDrop = drop;
      this.status = 'walk'; this.anim = 'idle';
      this.walkRes = res; this.walkRej = rej;
      if (!this.path.length) this.arrive();
    });
  }
  // Hədəf nöqtə başqasınındırsa (oraya gedir və ya orada dayanıb, oturanın qabağıdır) yaxınlıqda boş yer seçilir: this.claim.
  spotTaken(x, z) {
    for (let i = 0; i < AGENTS.length; i++) {
      const o = AGENTS[i];
      if (o === this || !o.inScene || o.offsite || o.restProgress != null) continue;
      if (o.claim.on && Math.hypot(o.claim.x - x, o.claim.z - z) < 0.62) return true;
      if (!o.path.length && Math.hypot(o.pos.x - x, o.pos.z - z) < (o.sit > 0.5 ? 0.9 : 0.62)) return true;
    }
    return false;
  }
  reserveSpot(x, z) {
    let bx = x, bz = z;
    if (this.spotTaken(x, z) || !standable(x, z)) {
      let best = Infinity;
      for (let ring = 1; ring <= 4 && best === Infinity; ring++) {
        const r = 0.35 * ring;
        for (let k = 0; k < 12; k++) {
          const a = k / 12 * 2 * PI + ring * 0.26, cx = x + Math.sin(a) * r, cz = z + Math.cos(a) * r;
          if (!standable(cx, cz) || this.spotTaken(cx, cz)) continue;
          const score = Math.hypot(cx - this.pos.x, cz - this.pos.z) * 0.3 + r;
          if (score < best) { best = score; bx = cx; bz = cz; }
        }
      }
    }
    this.claim.x = bx; this.claim.z = bz;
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
    this.claim.x = this.pos.x; this.claim.z = this.pos.z; this.waitT = 0;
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
    this.claim.on = false; this.waitT = this.holdT = 0; this.laneX = this.laneZ = 0; this.restWait = 0; this.vx = this.vz = 0;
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
    // fasilə/görüş yeri adam oradan uzaqlaşanda boşalır (update): qalxıb gedənin yerinə o hələ oradaykən başqası gəlməsin
    if (this.poi) { this.releasePoi(); this.leavingPoi = this.poi; this.poi = null; }
    if (this.meetSeat) { if (this.leavingMeet && this.leavingMeet.busy === this) this.leavingMeet.busy = null; this.leavingMeet = this.meetSeat; this.meetSeat = null; }
    this.bubbleText = '';
  }
  releasePoi() { if (this.leavingPoi && this.leavingPoi.busy === this) this.leavingPoi.busy = null; this.leavingPoi = null; }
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
      this.setRestPath(path);
      const landing = path[0];
      this.offsite = false;
      if (!REDUCED.on) {
        // pilləkənin aşağı başı ortaqdır: kimsə enib ora çatmaq üzrədirsə və ya orada dayanıbsa kənarda gözləyir
        while (this.landingBusy(landing)) { this.status = 'walk'; await this.sleep(0.3); }
        await this.walkOnOffice(landing.x, landing.z, null, null, null, true);
        // artıq aşağı başdayıq: yalnız orada dayanan varsa gözləyir; enən gəlsə zolaqla yanından keçir
        while (this.landingBusy(landing, true)) await this.sleep(0.2);
      }
      this.pos.set(landing.x, landing.y, landing.z);
      this.restProgress = 0; this.claim.on = false;
    }
    await this.moveOnRestRoute(this.restPath.length - 1);
  }
  setRestPath(path) {
    this.restPath = path;
    const cum = this.restCum = new Float32Array(path.length);
    for (let i = 1; i < path.length; i++) cum[i] = cum[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y, path[i].z - path[i - 1].z);
  }
  // marşrut üzrə qət olunan məsafə (restProgress kəsr indeksdir)
  routeAt(progress) { const i = Math.floor(progress), c = this.restCum; return i >= c.length - 1 ? c[c.length - 1] : c[i] + (c[i + 1] - c[i]) * (progress - i); }
  entryBusy() {
    for (let i = 0; i < AGENTS.length; i++) {
      const o = AGENTS[i];
      if (o === this || !o.inScene || o.offsite || Math.abs(o.pos.y) > 0.3) continue;
      if (Math.hypot(o.pos.x - this.pos.x, o.pos.z - this.pos.z) < SEP) return true;
    }
    return false;
  }
  landingBusy(pt, standingOnly = false) {
    for (let i = 0; i < AGENTS.length; i++) {
      const o = AGENTS[i];
      if (o === this || !o.inScene || o.offsite) continue;
      const tr = o.restTravel;
      if (!standingOnly && tr && tr.goal === 0 && o.routeAt(o.restProgress) < 3.2) return true; // enir, aşağı başa yaxındır
      if (Math.abs(o.pos.y - pt.y) < 0.3 && Math.hypot(o.pos.x - pt.x, o.pos.z - pt.z) < MIN_SEP && (o.restProgress != null || !o.path.length)) return true;
    }
    return false;
  }
  async goOffsite() {
    if (!REDUCED.on) await this.walkOnOffice(ENTRY.x, ENTRY.z);
    this.pos.set(ENTRY.x, 0, ENTRY.z);
    this.sitAt = null; this.sit = this.sitTarget = 0;
    this.status = 'offsite'; this.anim = 'idle'; this.say('');
    this.offsite = true; this.claim.on = false;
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
      if (!REDUCED.on) await this.sleep(0.65 + rand(0, 2)); // səhər hamı eyni anda yox, bir-bir qalxır
      else this.sleepBlend = 0;
    }
    await this.moveOnRestRoute(0);
    this.restProgress = null; this.commonsSpot = null; this.laneX = this.laneZ = 0;
  }
  moveOnRestRoute(goal) {
    if (this.restProgress === goal) return Promise.resolve();
    if (REDUCED.on) {
      const p = this.restPath[goal];
      this.pos.set(p.x, p.y, p.z); this.restProgress = goal; this.laneX = this.laneZ = 0;
      return Promise.resolve();
    }
    this.status = 'walk'; this.anim = 'idle'; this.restWait = 0;
    return new Promise((res, rej) => { this.restTravel = { goal, res, rej, from: this.routeAt(this.restProgress) }; });
  }
  // Yuxarı mərtəbənin və pilləkənin sabit marşrutları. Qarşıdan gələn olanda hər kəs öz sağına (LANE) çəkilir; pilləkən
  // marşları 2 m enlidir, mərtəbədə yan zolaq walkableCommons ilə yoxlanır. Marşrutun uclarında zolaq sıfırdır (uc nöqtələr dəqiqdir).
  // Sərt hədd: addım heç kimi MIN_SEP-dən yaxına gətirmir; arxadakı qabaqdakını gözləyir.
  stepRestRoute(dt) {
    const travel = this.restTravel;
    if (!travel) return false;
    const P = this.pos, progress = this.restProgress, up = travel.goal > progress;
    const start = up ? Math.floor(progress) : Math.ceil(progress);
    const next = start + (up ? 1 : -1), target = this.restPath[next], from = this.restPath[start];
    const sx = target.x - from.x, sz = target.z - from.z, flat = Math.hypot(sx, sz), length = Math.hypot(sx, target.y - from.y, sz) || 1e-6;
    const ux = flat > 1e-4 ? sx / flat : Math.sin(this.rot), uz = flat > 1e-4 ? sz / flat : Math.cos(this.rot);
    if (flat > 0.005) this.targetRot = Math.atan2(ux, uz);
    // qarşıdan gələn (və ya yolda dayanan) var? marşrutun ucuna qədər qalan və başlanğıcdan keçilən məsafə
    const here = this.routeAt(progress), goalAt = this.restCum[travel.goal];
    const remain = Math.abs(goalAt - here), done = Math.abs(here - travel.from);
    let opp = false;
    for (let i = 0; i < AGENTS.length; i++) {
      const o = AGENTS[i];
      if (o === this || !o.inScene || o.offsite || Math.abs(o.pos.y - P.y) > 0.7) continue;
      const ox = o.pos.x - P.x, oz = o.pos.z - P.z;
      if (ox * ox + oz * oz > 9 || ox * ux + oz * uz < -0.2) continue;
      if (o.vx * ux + o.vz * uz < 0.2) { opp = true; break; }
    }
    const stairs = P.y > 0.01 && P.y < REST_FLOOR_Y - 0.01;
    // zolaq hədəfə yaxınlaşanda sıfıra enir (uc nöqtə dəqiqdir); başlanğıcda isə dəyişmə sürəti onsuz da hamar edir.
    // Qarşıdakı ilə üz-üzə ilişibsə (o hədəfinin lap yanındadır, zolağa çıxa bilmir) daha geniş çəkilir.
    const taper = clamp(remain / 0.9, 0, 1), rx = -uz, rz = ux, wide = this.oppWait > 0.3 ? 0.62 : LANE;
    let laneGoal = 0;
    if (opp && taper > 0) {
      const bx = P.x - this.laneX, bz = P.z - this.laneZ, ox = bx + rx * (wide + 0.22), oz = bz + rz * (wide + 0.22); // zolaqsız nöqtədən sağa
      if (stairs || (P.y > 1 ? walkableCommons(ox, oz) : standable(ox, oz))) laneGoal = wide * taper;
    }
    // zolaq dünya vektorudur və yavaş dəyişir: döngədə adam yana sıçramır, hamar keçir
    let lx = this.laneX + clamp(rx * laneGoal - this.laneX, -dt * 1.6, dt * 1.6), lz = this.laneZ + clamp(rz * laneGoal - this.laneZ, -dt * 1.6, dt * 1.6);
    const lm = Math.hypot(lx, lz), lcap = wide * taper;
    if (lm > lcap) { lx *= lcap / lm; lz *= lcap / lm; }
    this.speed = REST_WALK * clamp(1 - (Math.abs(wrapA(this.targetRot - this.rot)) - 0.45), 0.15, 1);
    const step = Math.min(Math.abs(next - progress), this.speed * dt / length);
    const fraction = Math.abs(progress - start) + step;
    const arrived = Math.abs(next - progress) === step;
    const nx = lerp(from.x, target.x, fraction) + lx, nz = lerp(from.z, target.z, fraction) + lz;
    const block = this.crowded(nx, nz, up, here);
    if (block) { // irəli olmur: yalnız yana (zolağa) keçməyi yoxla
      const f0 = Math.abs(progress - start), cx = lerp(from.x, target.x, f0) + lx, cz = lerp(from.z, target.z, f0) + lz;
      if (!this.crowded(cx, cz, up, here)) { this.laneX = lx; this.laneZ = lz; P.x = cx; P.z = cz; }
    }
    if (block) {
      this.speed = 0; this.restWait += dt;
      if (block.restTravel && (block.restTravel.goal > block.restProgress) !== up) this.oppWait += dt;
      // ikisi də bir-birini gözləyir (məs. iki yataqdan çıxanlar eyni nöqtədə birləşir): sırası sonra olan bir addım geri çəkilir
      // eyni istiqamətdə: marşrut üzrə arxada olan çəkilir; qarşı-qarşıya: sırası sonra olan
      const behind = block.leads(this, up, block.restTravel ? block.routeAt(block.restProgress) : 0);
      if (done > 0.05 && (behind ? this.restWait > 0.6 : this.restWait > 1.2 && block.restWait > 0.6 && this.prio > block.prio)) this.stepBack(dt, up);
      return false;
    }
    this.laneX = lx; this.laneZ = lz;
    this.restWait = 0;
    if (!opp) this.oppWait = 0;
    this.restProgress = arrived ? next : start + fraction * (up ? 1 : -1);
    P.set(nx, lerp(from.y, target.y, fraction), nz);
    this.walkPhase += step * length * STRIDE_K;
    if (this.restProgress === travel.goal) { this.restTravel = null; this.laneX = this.laneZ = 0; P.set(target.x, target.y, target.z); travel.res(); }
    return true;
  }
  // Qabaqdakı adamlara görə sürət həddi (this.cap) və yan çəkilmə (müsbət: sağa). Kadrda yeni obyekt yaranmır.
  steer(ux, uz, near = 9) {
    const P = this.pos;
    let cap = WALK, side = 0;
    this.yieldTo = null;
    const mvx = ux * Math.max(this.speed, 0.7), mvz = uz * Math.max(this.speed, 0.7);
    for (let i = 0; i < AGENTS.length; i++) {
      const o = AGENTS[i];
      if (o === this || !o.inScene || o.offsite || o.sleepBlend > 0.5 || Math.abs(o.pos.y - P.y) > 0.5) continue;
      const ox = o.pos.x - P.x, oz = o.pos.z - P.z, od2 = ox * ox + oz * oz;
      if (od2 > LOOK * LOOK) continue;
      const od = Math.sqrt(od2), fwd = ox * ux + oz * uz, lm = oz * ux - ox * uz; // lm > 0: o mənim sağımdadır
      const seated = o.sit > 0.5, ov = Math.hypot(o.vx, o.vz), moving = !seated && ov > 0.15;
      if (!moving) { // dayanıb (və ya oturub): yanından keçir, çox yaxınlaşmır
        if (fwd <= 0.05) continue;
        const clear = seated ? MIN_SEAT + 0.12 : SEP;
        if (Math.abs(lm) >= clear) continue;
        side += (lm >= 0 ? -1 : 1) * clamp(1.5 - fwd / LOOK, 0, 1) * 1.3;
        cap = Math.min(cap, WALK * clamp((fwd - (seated ? MIN_SEAT : MIN_SEP)) / 0.7, 0.15, 1));
        continue;
      }
      // yeriyir: ən yaxın keçmə anı
      const wx = o.vx - mvx, wz = o.vz - mvz, w2 = wx * wx + wz * wz;
      const t = w2 > 1e-6 ? -(ox * wx + oz * wz) / w2 : 0;
      if (t <= 0 || t > 1.8) continue;
      const cx = ox + wx * t, cz = oz + wz * t;
      if (cx * cx + cz * cz >= SEP * SEP) continue;
      const head = (o.vx * ux + o.vz * uz) / ov; // o mənim istiqamətimdə gedirmi
      if (head > 0.5) { // eyni istiqamətdə: qabaqdakını izləyir, arxadakı isə öz yolundadır
        if (fwd > 0) cap = Math.min(cap, Math.max(0, ov * head) + WALK * clamp((fwd - SEP) / 0.6, 0, 1));
        continue;
      }
      // qarşıdan və ya yandan: hər ikisi sağa çəkilir, sırası sonra olan yol verir (dayanıb gözləyir)
      side += clamp(1.2 - t / 1.8, 0, 1);
      if (this.prio > o.prio && near > 0.3) { cap = Math.min(cap, WALK * clamp((od - 1.0) / 0.8, 0, 1)); this.yieldTo = o; }
    }
    this.cap = cap;
    return side;
  }
  // (mx, mz) addımı: kimisə MIN_SEP-dən yaxına gətirən hissə kəsilir (yanından sürüşür); alınmırsa yerində qalır. Qət olunan məsafəni qaytarır.
  tryMove(mx, mz) {
    const P = this.pos;
    for (let pass = 0; pass < 3; pass++) {
      let ok = true;
      for (let i = 0; i < AGENTS.length; i++) {
        const o = AGENTS[i];
        if (o === this || !o.inScene || o.offsite || o.sleepBlend > 0.5 || Math.abs(o.pos.y - P.y) > 0.5) continue;
        const lim = o.sit > 0.5 ? MIN_SEAT : MIN_SEP;
        const ex = o.pos.x - P.x, ez = o.pos.z - P.z, d0 = Math.hypot(ex, ez);
        const d1 = Math.hypot(ex - mx, ez - mz);
        if (d1 >= lim || d1 >= d0 - 1e-5) continue;
        ok = false;
        if (d0 < 1e-5) { mx = mz = 0; break; }
        const tow = (mx * ex + mz * ez) / d0;
        if (tow > 0) { mx -= ex / d0 * tow; mz -= ez / d0 * tow; } else { mx = mz = 0; break; }
      }
      if (ok) { P.x += mx; P.z += mz; return Math.hypot(mx, mz); }
      if (!mx && !mz) return 0;
    }
    return 0;
  }
  // nöqtədə (və ya 0.45 m yaxınında) ayaq üstə duran başqası (yoxdursa null)
  pointTaken(x, z) {
    for (let i = 0; i < AGENTS.length; i++) {
      const o = AGENTS[i];
      if (o === this || !o.inScene || o.offsite || o.sit > 0.5 || Math.abs(o.pos.y - this.pos.y) > 0.5) continue;
      if (Math.hypot(o.pos.x - x, o.pos.z - z) < 0.45) return o;
    }
    return null;
  }
  // Yolda dayanıb başqasına mane olur: (x, z) nöqtəsindən (ux, uz) istiqamətinə perpendikulyar, kiçik addımla kənara çəkilir.
  makeRoom(by, x, z, ux, uz) {
    if (this.path.length || this.restProgress != null || this.sit > 0.05 || this.sitAt) return;
    const P = this.pos;
    let best = -1;
    for (const k of NUDGE) {
      const a = Math.atan2(ux, uz) + k, nx = P.x + Math.sin(a) * 0.6, nz = P.z + Math.cos(a) * 0.6;
      if (!standable(nx, nz) || segDist(nx, nz, by.pos.x, by.pos.z, x + ux * 1.2, z + uz * 1.2) < 0.55) continue;
      let clash = false;
      for (let i = 0; i < AGENTS.length && !clash; i++) { const o = AGENTS[i]; if (o !== this && o.inScene && !o.offsite && Math.abs(o.pos.y - P.y) < 0.5 && Math.hypot(o.pos.x - nx, o.pos.z - nz) < SEP) clash = true; }
      if (clash) continue;
      this.nudgeX = nx; this.nudgeZ = nz; this.nudgeT = 2; best = k; break;
    }
    return best >= -PI;
  }
  unstick() {
    const P = this.pos;
    this.replanT = 1.2;
    const gx = this.goalX, gz = this.goalZ, toGoal = Math.hypot(gx - P.x, gz - P.z);
    // hədəf (oturacaq deyil) başqasınındır: yanında boş yer, ya da artıq yaxındırsa elə burada dayanır
    // hədəf (oturacaq deyil) başqasınındır və ya izdihamda uzun müddət çatmaq olmur: yaxınlıqdadırsa elə burada dayanır
    if (!this.goalSeat && ((toGoal < 0.9 || (toGoal < 1.8 && this.waitT > 3)) && this.spotTaken(gx, gz) || (toGoal < 2.5 && this.waitT > 6))) { this.path.length = 0; this.speed = 0; this.arrive(); return; }
    // qabaqda ayaq üstə dayanan (yolu bitmiş) adam varsa ondan kənara çəkilməyi xahiş edir
    const tg = this.path[0], tx = tg.x - P.x, tz = tg.y - P.z, tl = Math.hypot(tx, tz) || 1;
    for (let i = 0; i < AGENTS.length; i++) {
      const o = AGENTS[i];
      if (o === this || !o.inScene || o.offsite || o.path.length || o.sit > 0.05 || Math.abs(o.pos.y - P.y) > 0.5) continue;
      const ox = o.pos.x - P.x, oz = o.pos.z - P.z, f = (ox * tx + oz * tz) / tl;
      if (f > 0 && f < 1.2 && Math.abs((oz * tx - ox * tz) / tl) < SEP) o.makeRoom(this, P.x, P.z, tx / tl, tz / tl);
    }
    if (!this.goalSeat && this.spotTaken(gx, gz)) {
      this.reserveSpot(gx, gz); this.goalX = this.claim.x; this.goalZ = this.claim.z; this.claim.on = true;
    }
    // yol verirəm, qarşıdakı da dayanıb (bir-birimizi kəsmişik): onun yolundan kənara çəkilib gözləyirəm
    const y = this.yieldTo;
    if (y && this.prio > y.prio && y.path.length && y.waitT > 0.5 && Math.hypot(y.pos.x - P.x, y.pos.z - P.z) < 1.6) {
      const e = this.evadeSpot(y);
      if (e) { this.evadePt = new THREE.Vector2(e.x, e.z); this.path.unshift(this.evadePt); this.holdT = 0; this.waitT = 0; return; }
    }
    // dayanmış adamları müvəqqəti maneə sayıb yolu yenidən qur
    _avoid.length = 0;
    for (let i = 0; i < AGENTS.length; i++) {
      const o = AGENTS[i];
      if (o === this || !o.inScene || o.offsite || Math.abs(o.pos.y - P.y) > 0.5) continue;
      if ((o.sit > 0.5 || Math.hypot(o.vx, o.vz) < 0.2) && Math.hypot(o.pos.x - P.x, o.pos.z - P.z) < 6) _avoid.push(o.pos);
    }
    const p = findPath(P.x, P.z, this.goalX, this.goalZ, _avoid);
    if (p.length && pathFound()) this.path = p;
    _avoid.length = 0;
  }
  // y-nin qarşıdakı yolundan ən azı 0.7 m kənarda, başqalarından da aralı yaxın nöqtə
  evadeSpot(y) {
    const P = this.pos, p0 = y.pos, p1 = y.path[0], p2 = y.path[1] || p1;
    let best = null, bs = Infinity;
    for (let ring = 1; ring <= 4; ring++) {
      const r = 0.35 * ring;
      for (let k = 0; k < 12; k++) {
        const a = k / 12 * 2 * PI, x = P.x + Math.sin(a) * r, z = P.z + Math.cos(a) * r;
        if (!standable(x, z) || !standable(x + Math.sin(a) * 0.2, z + Math.cos(a) * 0.2)) continue;
        if (segDist(x, z, p0.x, p0.z, p1.x, p1.y) < 0.75 || segDist(x, z, p1.x, p1.y, p2.x, p2.y) < 0.75) continue;
        let clash = false;
        for (let i = 0; i < AGENTS.length && !clash; i++) { const o = AGENTS[i]; if (o !== this && o !== y && o.inScene && !o.offsite && Math.abs(o.pos.y - P.y) < 0.5 && Math.hypot(o.pos.x - x, o.pos.z - z) < SEP) clash = true; }
        if (clash) continue;
        if (r < bs) { bs = r; best = { x, z }; }
      }
      if (best) return best;
    }
    return null;
  }
  // (x, z)-ə addım kimisə MIN_SEP-dən yaxına gətirirmi (və indikindən yaxına)? Marşrutda eyni istiqamətdə arxadan gələn sayılmır:
  // döngədə qabaqdakı arxadakına bir az yaxınlaşa bilər, yoxsa ikisi də bir-birini gözləyib ilişərdi (arxadakı onsuz da dayanır).
  crowded(x, z, up = null, at = 0) {
    const P = this.pos;
    for (let i = 0; i < AGENTS.length; i++) {
      const o = AGENTS[i];
      if (o === this || !o.inScene || o.offsite || o.sleepBlend > 0.5 || Math.abs(o.pos.y - P.y) > 0.5) continue;
      const lim = o.sit > 0.5 ? MIN_SEAT : MIN_SEP, d1 = Math.hypot(o.pos.x - x, o.pos.z - z);
      if (up != null && d1 >= 0.42 && this.leads(o, up, at)) continue;
      if (d1 < lim && d1 < Math.hypot(o.pos.x - P.x, o.pos.z - P.z) - 1e-4) return o;
    }
    return null;
  }
  // Eyni istiqamətdə gedən o-dan marşrut üzrə qabaqdayammı (enəndə: aşağı başa daha yaxın; qalxanda: daha çox qalxmış)? Bərabərdə sıra.
  // Qabaqdakı keçir (0.42 m-dən yaxına yox), arxadakı gözləyir və lazım olsa geri çəkilir: döngədə və qovşaqda ilişmə olmur.
  leads(o, up, at) {
    const tr = o.restTravel;
    if (!tr || (tr.goal > o.restProgress) !== up) return false;
    const lead = up ? at - o.routeAt(o.restProgress) : o.routeAt(o.restProgress) - at;
    return lead > 0.05 || (lead > -0.05 && this.prio < o.prio);
  }
  // marşrutda başladığı tərəfə yavaş bir addım (qarşıdakına yer açır); arxada kimsə varsa çəkilmir
  stepBack(dt, up) {
    const P = this.pos, progress = this.restProgress, travel = this.restTravel;
    const back = up ? Math.ceil(progress) - 1 : Math.floor(progress) + 1, cur = up ? back + 1 : back - 1;
    if (back < 0 || back >= this.restPath.length || cur < 0 || cur >= this.restPath.length) return;
    const a = this.restPath[cur], b = this.restPath[back];
    const length = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) || 1e-6;
    const f = Math.min(Math.abs(progress - cur) + 0.6 * dt / length, 1);
    const fromAt = travel.from, nextProg = cur + (back - cur) * f;
    if (Math.abs(this.routeAt(nextProg) - fromAt) > Math.abs(this.routeAt(progress) - fromAt)) return; // başlanğıcdan o yana yox
    const nx = lerp(a.x, b.x, f) + this.laneX, nz = lerp(a.z, b.z, f) + this.laneZ;
    if (this.crowded(nx, nz)) return;
    this.restProgress = nextProg;
    P.set(nx, lerp(a.y, b.y, f), nz);
    this.walkPhase -= 0.6 * dt * STRIDE_K;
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
    if (AGENTS.some(a => a !== this && a.commonsSpot === spot)) return; // oturacaq artıq başqasınındır
    this.commonsSpot = spot;
    await this.goUpstairs([...STAIR_ROUTE, ...spot.route]);
    // marşrut oturacağın dayanma nöqtəsində bitir (building.js: front): adam üzünü oturacağın istiqamətinə çevirib oturur
    this.sitAt = { x: spot.x, z: spot.z, dir: spot.rot, rot: spot.rot, f: spot.front, s: 0 };
    this.sitDrop = spot.height - 0.735; this.sitTarget = 1; this.targetRot = spot.rot;
    this.status = 'break'; this.anim = spot.anim;
    await this.sleep(rand(18, 36));
    await this.goHome();
  }
  async doBreak() {
    const opts = POIS.filter(p => !p.busy && poiOpen(p) && ['coffee', 'tea', 'coffee3', 'win1', 'kt2', 'sofa0', 'sofc0'].includes(p.id));
    if (!opts.length) return;
    const p = pick(opts); this.releasePoi(); p.busy = this; this.poi = p;
    await this.walkTo(p.x, p.z, p.rot, p.drop ?? null, p);
    this.status = 'break'; this.anim = p.anim === 'drink' ? 'drink' : 'idle';
    await this.sleep(rand(6, 12));
    this.leavingPoi = p; this.poi = null;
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
    const P = this.pos, px0 = P.x, pz0 = P.z;
    let walking = false;
    // tərk edilən fasilə yeri: adam oradan aralananda boşalır
    if (this.leavingPoi && (this.restProgress != null || Math.hypot(P.x - this.leavingPoi.x, P.z - this.leavingPoi.z) > 1.2)) this.releasePoi();
    if (this.leavingMeet && Math.hypot(P.x - this.leavingMeet.x, P.z - this.leavingMeet.z) > 1.2) { if (this.leavingMeet.busy === this) this.leavingMeet.busy = null; this.leavingMeet = null; }
    if (this.restTravel) walking = this.stepRestRoute(dt);
    else if (this.path.length) {
      const tg = this.path[0], dx = tg.x - P.x, dz = tg.y - P.z, d = Math.hypot(dx, dz);
      const want = d > 0.001 ? Math.atan2(dx, dz) : this.rot;
      if (this.sit > 0.15) {
        // Oturub. Öz fırlanan stulunda əvvəl stulla birlikdə çıxış tərəfinə (masadan uzağa) dönür, sonra qalxır; adi oturacaqdan
        // gəldiyi tərəfə (qabağa) qalxır. Qalxacağı yerdə kimsə dayanıbsa gözləyir. Söykənəcəyin içindən keçmir.
        const st = this.sitAt, ch = st && this.sitTarget === 1 && this.chairAt(st.x, st.z);
        const away = st ? wrapA(st.rot + PI) : want, exit = ch ? wrapA(away + clamp(wrapA(want - away), -1.2, 1.2)) : want;
        if (ch && this.sit > 0.9 && Math.abs(wrapA(exit - this.rot)) > 0.2) { this.targetRot = exit; this.swivelTo = null; }
        else if (st && this.sitTarget === 1) {
          const dir = ch ? this.rot : st.dir, f = ch ? STAND_SWIVEL : st.f, sd = ch ? 0 : st.s;
          const sx = st.x + Math.sin(dir) * f - Math.cos(dir) * sd, sz = st.z + Math.cos(dir) * f + Math.sin(dir) * sd;
          const occ = this.pointTaken(sx, sz);
          if (occ) { this.speed = 0; if ((this.waitT += dt) > 1) { this.waitT = 0; occ.makeRoom(this, sx, sz, Math.sin(dir), Math.cos(dir)); } }
          else { if (ch) { st.dir = dir; st.f = f; st.s = 0; } this.sitTarget = 0; this.swivelTo = null; this.waitT = 0; }
        }
      } else {
        if (this.sitAt) { this.sitAt = null; this.sitTarget = 0; this.swivelTo = null; }
        walking = true; this.targetRot = want;
        // sürət: kəskin döngədə yavaşıyır, arxaya dönəndə yerində dönür; son nöqtəyə yaxınlaşanda yumşaq dayanır
        const err = Math.abs(wrapA(want - this.rot)), last = this.path.length === 1;
        let v = WALK * clamp(1 - (err - 0.25) / 0.4, 0, 1); // üzü yola dönməmiş yerimir (yanakı/arxaya sürüşmə yoxdur)
        if (last) v = Math.min(v, 0.45 + d * 3.2);
        const ux = d > 0.001 ? dx / d : Math.sin(this.rot), uz = d > 0.001 ? dz / d : Math.cos(this.rot);
        const side = this.steer(ux, uz, last ? d : 9);
        if (this.holdT > 0) { this.holdT -= dt; this.cap = 0; }
        v = Math.min(v, this.cap);
        this.speed += clamp(v - this.speed, -dt * 9, dt * 5);
        if (this.speed < 0) this.speed = 0;
        const step = this.speed * dt;
        let moved = 0;
        if (d <= Math.max(step, 0.02) || (!last && d < 0.14)) {
          moved = last ? this.tryMove(dx, dz) : 0;
          if (!last || moved > d - 0.005) {
            // kənara çəkilmə nöqtəsinə çatdı: qarşıdakı keçənə qədər bir az gözləyir
            if (this.path.shift() === this.evadePt) { this.evadePt = null; this.holdT = 1.6; this.speed = 0; }
            if (!this.path.length) { this.speed = 0; this.arrive(); }
          }
        } else {
          // üzü hara baxırsa ora addımlayır (döngəni qövslə keçir); yalnız son 0.3 m-də düz hədəfə gedir ki, tam nöqtədə dayansın
          if (last && d < 0.3) moved = this.tryMove(ux * step, uz * step);
          else moved = this.tryMove(Math.sin(this.rot) * step, Math.cos(this.rot) * step);
          if (side) { // yan addım (sağa çəkilmə, dayanmış adamın yanından keçmə): bədən də getdiyi tərəfə dönür
            const sl = clamp(side, -1, 1) * 0.8 * dt, sg = sl < 0 ? -0.24 : 0.24, rx = -uz, rz = ux;
            if (standable(P.x + rx * (sl + sg), P.z + rz * (sl + sg))) {
              const lm = this.tryMove(rx * sl, rz * sl);
              if (lm > 0) { this.targetRot = Math.atan2(ux * (step + 0.004) + rx * sl, uz * (step + 0.004) + rz * sl); moved += lm; }
            }
          }
        }
        this.walkPhase += moved * STRIDE_K;
        // irəliləmə: növbəti nöqtəyə məsafə azalmırsa (yan addımlar sayılmır) gözləyir sayılır
        const tg2 = this.path[0], gain = tg2 === tg ? d - Math.hypot(tg.x - P.x, tg.y - P.z) : 1;
        // hədəfə 15 sm qalıb, amma yanındakı imkan vermir: elə burada dayanır
        if (last && this.path.length && d < 0.15 && this.waitT > 0.4 && !this.goalSeat) { this.path.length = 0; this.speed = 0; this.arrive(); }
        // ilişib qalıb: yolu ayaq üstə dayananları maneə sayaraq yenidən qurur; hədəf başqasının yeridirsə yanında boş yer seçir;
        // qarşıdakı ilə bir-birinin yolunu kəsiblərsə yol verən kənara çəkilir (evade)
        if (gain < WALK * 0.12 * dt && this.holdT <= 0) this.waitT += dt; else this.waitT = Math.max(0, this.waitT - dt * 2);
        if (this.replanT > 0) this.replanT -= dt;
        if (this.waitT > 0.9 && this.replanT <= 0 && this.path.length) this.unstick();
      }
    } else {
      this.speed = 0; this.waitT = 0;
      if (this.nudgeT > 0) { // başqasına yol vermək üçün kənara addım
        this.nudgeT -= dt;
        const nx = this.nudgeX - P.x, nz = this.nudgeZ - P.z, nd = Math.hypot(nx, nz);
        if (nd > 0.03 && this.restProgress == null && !this.sitAt) {
          const m = this.tryMove(nx / nd * Math.min(nd, 0.9 * dt), nz / nd * Math.min(nd, 0.9 * dt));
          if (m > 0) { this.speed = 0.9; this.walkPhase += m * STRIDE_K; walking = true; }
        } else this.nudgeT = 0;
        if (this.claim.on) { this.claim.x = P.x; this.claim.z = P.z; }
      }
      // ayaq üstə iki nəfər bir-birinə çox yaxın dayanıbsa (məs. teleportdan sonra) biri kiçik addımla kənara çəkilir
      if (this.restProgress == null && !this.sitAt && this.sit < 0.05) for (let i = 0; i < AGENTS.length; i++) {
        const o = AGENTS[i];
        if (o === this || !o.inScene || o.offsite || o.sit > 0.5 || o.path.length || o.prio < this.prio || o.restProgress != null) continue;
        const ox = P.x - o.pos.x, oz = P.z - o.pos.z, od2 = ox * ox + oz * oz;
        if (od2 >= MIN_SEP * MIN_SEP * 0.96) continue;
        const od = Math.sqrt(od2), ax = od > 0.01 ? ox / od : Math.sin(this.rot + 1.6), az = od > 0.01 ? oz / od : Math.cos(this.rot + 1.6), stp = 0.7 * dt;
        if (standable(P.x + ax * 0.3, P.z + az * 0.3)) { const m = this.tryMove(ax * stp, az * stp); if (m > 0) { this.speed = 0.7; this.walkPhase += m * STRIDE_K; walking = true; } }
        break;
      }
    }
    if (dt > 0) { this.vx = (P.x - px0) / dt; this.vz = (P.z - pz0) / dt; }
    // oturma: stulun qabağında arxasını stula çevirəndən sonra oturur (dönə-dönə oturmur); fırlanan stulda oturandan sonra masaya dönür
    // Öz fırlanan stuluna gələndə stul əvvəl ona tərəf fırlanır (söykənəcək arxada qalsın), sonra oturur.
    const st = this.sitAt;
    let chairReady = true;
    if (st && st.swivel && this.sitTarget === 1 && this.sit < 0.05) {
      const ch = this.chairAt(st.x, st.z), e = ch ? wrapA(st.dir - ch.rotation.y) : 0;
      if (Math.abs(e) > 0.04) { ch.rotation.y += clamp(e, -TURN_SEATED * dt, TURN_SEATED * dt); chairReady = false; }
    }
    if (chairReady && !(st && this.sitTarget > this.sit && this.sit < 0.05 && Math.abs(wrapA(this.targetRot - this.rot)) > 0.3))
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
    if (this.elThought) {
      const show = this.hired && this.inScene && this.atHome() && this.sit > 0.75;
      if (show !== this._thought) { this._thought = show; this.elThought.classList.toggle('on', show); }
    }
  }
}

// (cx, cz) ətrafında r məsafədə keçilən nöqtə: əvvəl ang istiqamətində, mebelin içinə düşürsə yana doğru axtarır
const SPOT_TRY = [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9, 2.6, -2.6, PI];
function freeSpot(cx, cz, ang, r) {
  for (const k of SPOT_TRY) { const x = cx + Math.sin(ang + k) * r, z = cz + Math.cos(ang + k) * r; if (standable(x, z)) return { x, z }; }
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

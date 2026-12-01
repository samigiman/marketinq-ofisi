// Personajlar: görünüş, gündəlik həyat (iş, fikir, həmkara sual, fasilə) və kadr yeniləməsi.
//
// UI qatı üçün: selectNext(dir = 1) – işdə olan növbəti (dir=1) və ya əvvəlki (dir=-1) personajı seçir və onu qaytarır.
// Klaviatura ilə gəzmək üçün çağırın (məs. "[" / "]" düymələri, ya da düymə). main.js bunu window.selectNextPerson kimi də açır.
import { THREE, scene, camera, M, REDUCED, canvasTex } from './kit.js';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { findPath } from './nav.js';
import { SEATS, POIS, setDesk, assignSeat, releaseSeat, poiOpen, setStage, stageFor, STAGE } from './office.js';
import { PI, rand, pick, lerp, clamp, wrapA, hash, esc, clockStr, hooks, fileLink, shuffle } from './util.js';
import { TEAM, DEPTS, PERSONAS, WORLD } from '../team.js';
import { az } from '../naming.js';
import { buildCute } from './cute.js';

export const STATUS = {
  work:     ['İşləyir', '#2f7d5b'],
  think:    ['Düşünür', '#a1791f'],
  walk:     ['Yolda', '#4a6fa5'],
  break:    ['Fasilədə', '#7d6b98'],
  chat:     ['Söhbətdə', '#3b8a96'],
  meeting:  ['Görüşdə', '#b2622f'],
  campaign: ['Kampaniyada', '#a33a2e'],
  assigned: ['Tapşırıqda', '#1f5f4a'],
  away:     ['Bizdə işləmir', '#9a9a95'],
};

const ASK = {
  cmo: ['büdcəni bu gün təsdiqləyək?', 'bu konsepsiyaya baxa bilərsən?'],
  marketer: ['brif hazırdır?', 'hədəf auditoriyanı dəqiqləşdirək'],
  brand: ['bu rəng brendbuka uyğundur?', 'loqonun yeri düzdür?'],
  pm: ['deadline-ı bir gün uzada bilərik?', 'tapşırığı lövhəyə yazdın?'],
  account: ['müştəri nə dedi?', 'rəy gəldi?'],
  artdir: ['konsepsiyaya bir baxarsan?', 'hansı variant güclüdür?'],
  designer: ['banneri bu gün bitirə bilərsən?', 'başlığı bir az böyüdək?'],
  junior: ['ölçüləri hazırladın?', 'story şablonu hazırdır?'],
  motion: ['animasiya 15 saniyəyə sığır?', 'loqo animasiyası necə gedir?'],
  video: ['çəkiliş sabahdır?', 'montajın ilk versiyası var?'],
  uiux: ['düyməni yuxarı qaldıraq?', 'prototip linkini atarsan?'],
  smm: ['bu postu nə vaxt paylaşırıq?', 'kontent planda yer var?'],
  smmcopy: ['caption-u qısaldaq?', 'hashtag-ları əlavə etdin?'],
  copy: ['sloqana bir variant da?', 'başlıq beş sözə sığsın'],
  strateg: ['bu trend bizə uyğundur?', 'rubrikanı təsdiqləyək'],
  community: ['şərhlərdə nə var?', 'mənfi rəy gəlib?'],
  pr: ['bloqer razılaşdı?', 'press-reliz hazırdır?'],
  target: ['CPM niyə artıb?', 'yeni auditoriyanı yoxladın?'],
  ppc: ['CPC-ni azalda bilərik?', 'açar sözləri genişləndirək?'],
  digital: ['funnel-də itki haradadır?', 'UTM-ləri yoxladın?'],
  seo: ['bu səhifə indekslənib?', 'meta başlığı yazdın?'],
  analyst: ['dünənki ROAS neçədir?', 'rəqəmləri hesabata salarsan?'],
  crm: ['email açılma faizi necədir?', 'seqmenti ayırdın?'],
  composer: ['jingle-ın demosu var?', 'musiqi bir az sürətli olsun'],
};
const REPLIES = ['Hə, indi baxıram', 'Bir saata hazırdır', 'Yaxşı fikirdir', 'Razıyam, edək', 'Artıq hazırdır', 'Bir az vaxt ver', 'Qeyd etdim', 'Sabaha qalsın?'];
const WORRIES = ['Növbəti mən olmayım…', 'Rəhbər məndən razıdır görəsən?', 'Bu gün diqqətimi toplaya bilmirəm', 'Başqa yerə CV göndərim?', 'Ofis əvvəlki kimi deyil'];
const THOUGHTS = ['Daha güclü ideya lazımdır', 'Insight axtarıram', 'Bunu necə sadələşdirim?', 'Auditoriya nə istəyir?', 'Başqa tərəfdən baxım'];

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
export const BACKLOG = shuffle(TEAM.flatMap(t => t.tasks.map(x => ({ text: x, dept: t.dept })))).slice(0, 6);
const hitMat = new THREE.MeshBasicMaterial({ visible: false });
const hitGeo = new THREE.CylinderGeometry(0.5, 0.5, 2.2, 8);
const boxCarry = new THREE.BoxGeometry(0.46, 0.3, 0.34);
// kameraya yaxın personajlar kölgə salır (həqiqi kölgə xəritəsi bahalıdır); uzaqdakılar yumşaq dairəvi kölgə ilə yerə oturur: bütün personajlar üçün 1 çəkiliş
const blobTex = canvasTex(64, 64, g => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(30,22,14,.42)'); r.addColorStop(0.6, 'rgba(30,22,14,.18)'); r.addColorStop(1, 'rgba(30,22,14,0)'); g.clearRect(0, 0, 64, 64); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
const blobs = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, toneMapped: false }), 40);
blobs.frustumCulled = false; blobs.renderOrder = 2; scene.add(blobs);
const _bm = new THREE.Matrix4(), _bp = new THREE.Vector3(), _bs = new THREE.Vector3(), _bq = new THREE.Quaternion();
export function updateBlobs() {
  AGENTS.forEach((a, i) => {
    const on = a.group.visible && !a.shadowOn;
    _bp.set(a.pos.x, 0.03, a.pos.z); _bs.setScalar(on ? 1.05 : 0.0001);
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
    this.pos = new THREE.Vector3(seat.x, 0, seat.z);
    this.rot = this.targetRot = seat.rot;
    this.sit = 1; this.sitTarget = 1; this.sitDrop = seat.drop;
    this.path = []; this.gen = 0; this.mode = 'free';
    this.anim = 'type'; this.t = Math.random() * 10; this.seed = Math.random() * 10; this.walkPhase = 0;
    this.status = 'work'; this.task = ''; this.bubbleText = ''; this.flashText = ''; this.flashT = 0;
    this.progTimer = null; this.history = []; this.poi = null; this.meetSeat = null;
    this.color = topColor(def.id);
    this.build(); this.buildLabel();
  }
  build() {
    const g = this.group = new THREE.Group(); scene.add(g);
    const parts = buildCute(this.def, this.def.look?.top || this.color); // geyim rəngi ayarlardan, yoxsa şöbənin rəngi
    g.add(parts.root);
    Object.assign(this, { legL: parts.legL, legR: parts.legR, kneeL: parts.kneeL, kneeR: parts.kneeR, armL: parts.armL, armR: parts.armR, head: parts.head, eyes: parts.eyes, mouth: parts.mouth });
    this.body = parts.root;
    this.shMeshes = []; parts.root.traverse(o => { if (o.isMesh) this.shMeshes.push(o); }); this.shadowOn = true;
    const hb = new THREE.Mesh(hitGeo, hitMat); hb.position.y = 0.9; hb.userData.agent = this; g.add(hb); hitboxes.push(hb);
    // işdən çıxanda əlində apardığı qutu
    this.boxMesh = new THREE.Mesh(boxCarry, M('#b8936b')); this.boxMesh.position.set(0, 0.92, 0.34); this.boxMesh.visible = false; this.boxMesh.castShadow = true; g.add(this.boxMesh);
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
  walkTo(x, z, rot = null, drop = null) {
    return new Promise((res, rej) => {
      this.path = findPath(this.pos.x, this.pos.z, x, z);
      this.arriveRot = rot; this.arriveDrop = drop; this.sitTarget = 0;
      this.status = 'walk'; this.anim = 'idle';
      this.walkRes = res; this.walkRej = rej;
      if (!this.path.length) this.arrive();
    });
  }
  arrive() {
    if (this.arriveRot != null) this.targetRot = this.arriveRot;
    if (this.arriveDrop != null) { this.sitDrop = this.arriveDrop; this.sitTarget = 1; }
    const r = this.walkRes; this.walkRes = this.walkRej = null; r && r();
  }
  interrupt() {
    this.gen++;
    for (const tm of [...timers]) if (tm.agent === this) { timers.delete(tm); tm.rej(CANCEL); }
    this.progTimer = null;
    if (this.walkRej) { const r = this.walkRej; this.walkRes = this.walkRej = null; this.path = []; r(CANCEL); }
    if (this.poi) { this.poi.busy = null; this.poi = null; }
    if (this.meetSeat) { this.meetSeat.busy = null; this.meetSeat = null; }
    this.bubbleText = '';
  }
  async run(script, mode = 'task') {
    this.interrupt(); const g = this.gen; this.mode = mode;
    try { await script(); } catch (e) { if (e !== CANCEL) console.error(e); return; }
    if (g === this.gen) this.startLife();
  }
  startLife() { this.run(() => this.routine(), 'free'); }
  atHome() { return Math.hypot(this.pos.x - this.seat.x, this.pos.z - this.seat.z) < 0.15; }
  goHome() { return this.walkTo(this.seat.x, this.seat.z, this.seat.rot, this.seat.drop); }
  say(t) { this.bubbleText = t; }
  flash(t, sec = 3) { this.flashText = t; this.flashT = sec; }
  completed(task, loud = false, file = null) {
    const tm = clockStr();
    this.history.unshift(file ? { s: `${tm} · ${task}`, file, title: `${this.def.name}: ${task}` } : `${tm} · ${task}`); if (this.history.length > 12) this.history.pop();
    DONE.unshift({ text: task, dept: this.def.dept, who: this.def.name }); if (DONE.length > 10) DONE.pop();
    if (file) hooks.log(this, `“${esc(task)}” hazırdır. ${fileLink(file, `${this.def.name}: ${task}`)}`);
    else if (loud || Math.random() < 0.3) hooks.log(this, `“${esc(task)}” işini bitirdi`);
  }

  /* --- gündəlik həyat --- */
  // əhval: 0..1 (serverdən); pis əhvalda az işləyir, çox fasilə verir və fikrə gedir
  get moodV() { return this.mood?.v ?? 0.7; }
  async routine() {
    if (!this.atHome()) await this.goHome();
    this.sitTarget = 1;
    while (true) {
      const r = Math.random(), low = this.moodV < 0.45, high = this.moodV > 0.8;
      const W = low ? 0.33 : high ? 0.56 : 0.5, T = W + (low ? 0.22 : 0.13), Co = T + (low ? 0.12 : 0.17);
      if (r < W) await this.doWork(low ? rand(8, 16) : undefined);
      else if (r < T) await this.doThink();
      else if (r < Co) await this.doCollab();
      else await this.doBreak();
    }
  }
  async doWork(dur) {
    const task = pick(this.def.tasks); this.task = task;
    this.status = 'work'; this.anim = 'type'; this.say(task);
    await this.sleep(dur ?? rand(12, 26), true);
    this.completed(task);
  }
  async doThink() {
    const low = this.moodV < 0.45;
    this.status = 'think'; this.anim = 'think'; this.say(low ? pick(WORRIES) : pick(THOUGHTS));
    await this.sleep(rand(4, 7));
  }
  async doCollab() {
    const others = AGENTS.filter(a => a !== this && a.mode === 'free' && a.atHome());
    if (!others.length) return this.doWork();
    const same = others.filter(a => a.def.dept === this.def.dept);
    const b = same.length && Math.random() < 0.55 ? pick(same) : pick(others);
    const sp = sideSpot(b);
    await this.walkTo(sp.x, sp.z, sp.rot);
    this.status = 'chat'; this.anim = 'talk';
    const q = pick(ASK[b.id] || ['bir dəqiqən var?']);
    this.say(`${b.def.name}, ${q}`);
    await this.sleep(2.6);
    if (b.mode === 'free') b.flash(pick(REPLIES), 3.4);
    if (Math.random() < 0.3) hooks.log(this, `${esc(b.def.name)}-dan soruşdu: “${esc(q)}”`);
    await this.sleep(3.4);
    await this.goHome();
  }
  async doBreak() {
    const opts = POIS.filter(p => !p.busy && poiOpen(p));
    if (!opts.length) return this.doThink();
    const p = pick(opts); p.busy = this; this.poi = p;
    await this.walkTo(p.x, p.z, p.rot, p.drop ?? null);
    this.status = p.status || 'break'; this.anim = p.anim || 'idle'; this.say(p.text);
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
    if (this.path.length) {
      if (this.sit > 0.15) this.sitTarget = 0;
      else {
        const tg = this.path[0], dx = tg.x - this.pos.x, dz = tg.y - this.pos.z, d = Math.hypot(dx, dz), step = 2.2 * dt;
        if (d > 0.001) this.targetRot = Math.atan2(dx, dz);
        if (d <= step) { this.pos.x = tg.x; this.pos.z = tg.y; this.path.shift(); if (!this.path.length) this.arrive(); }
        else { this.pos.x += dx / d * step; this.pos.z += dz / d * step; }
        this.walkPhase += dt * 9;
      }
    }
    this.sit += clamp(this.sitTarget - this.sit, -dt * 4, dt * 4);
    const s = this.sit, walking = this.path.length > 0 && s <= 0.15;
    const sw = walking ? Math.sin(this.walkPhase) * 0.5 : 0;
    const bob = walking ? Math.abs(Math.cos(this.walkPhase)) * 0.035 : 0;
    this.rot += wrapA(this.targetRot - this.rot) * Math.min(1, dt * 9);
    this.group.rotation.y = this.rot;
    // kimə baxır: Rəhbər (kamera, ui.js faceBoss) və ya söhbət yoldaşı (lookAt). Oturan adam stulda fırlanmır, yalnız başını çevirir.
    let lookYaw = null;
    const lk = this.faceBoss ? camera.position : this.lookAt;
    if (lk && !walking) {
      const tgt = Math.atan2(lk.x - this.pos.x, lk.z - this.pos.z);
      if (s > 0.5 || this.headOnly) lookYaw = clamp(wrapA(tgt - this.rot), -0.9, 0.9);
      else this.targetRot = this.rot + wrapA(tgt - this.rot) * 0.6;
    }
    // ayaqlar: oturanda bud irəli (oturacağın üstü), baldır dizdən aşağı; yeriyəndə arxaya gedən ayaq dizdən bükülür
    this.legL.rotation.x = lerp(sw, -1.5, s); this.legR.rotation.x = lerp(-sw, -1.5, s);
    this.kneeL.rotation.x = lerp(walking ? Math.max(0, sw) * 1.1 : 0, 1.5, s); this.kneeR.rotation.x = lerp(walking ? Math.max(0, -sw) * 1.1 : 0, 1.5, s);
    // yumru fiqurun ombası alçaqdır: oturacağa uyğunlaşdırırıq
    this.group.position.set(this.pos.x, (this.sitDrop + 0.22) * s + bob, this.pos.z);

    const calmMotion = REDUCED.on; // hərəkət azaldılıb: boş dayanarkən sinus yırğalanması yoxdur
    let aL = 0, aR = 0, zL = -0.05, zR = 0.05, hx = 0, hy = calmMotion ? 0 : Math.sin(this.t * 0.4 + this.seed) * 0.12, hz = 0;
    this.boxMesh.visible = !!this.carry;
    if (this.carry) { aL = aR = -1.35; zL = 0.32; zR = -0.32; }
    else if (walking) { aL = -sw * 0.8; aR = sw * 0.8; }
    else switch (this.anim) {
      case 'type': aL = -1.2 + Math.sin(this.t * 16) * 0.05; aR = -1.2 + Math.sin(this.t * 16 + 2) * 0.05; zL = 0.15; zR = -0.15; hx = 0.1; hy *= 0.3; break;
      case 'think': aR = -2.3; zR = -0.4; aL = -0.5; zL = 0.3; hz = 0.1; hx = -0.08; break;
      case 'talk': aL = -0.45 + Math.sin(this.t * 3) * 0.3; aR = -0.6 + Math.sin(this.t * 3.7 + 1) * 0.35; hy = Math.sin(this.t * 1.5) * 0.18; break;
      case 'present': aR = -1.7 + Math.sin(this.t * 1.8) * 0.3; zR = 0.25; aL = -0.3; break;
      case 'drink': aR = -2.1 + Math.sin(this.t * 0.8) * 0.12; zR = -0.3; break;
      case 'phone': aR = -1.5; zR = -0.4; aL = -1.3; zL = 0.35; hx = 0.28; hy = 0; break;
      default: aL = calmMotion ? 0 : Math.sin(this.t * 1.2) * 0.03; aR = -aL;
    }
    // əhval duruşu: pis əhvalda baş aşağı, çiyinlər düşük, bədən azca irəli; yaxşı əhvalda baş qalxıq
    const mv = this.moodV, slump = mv < 0.45 ? 1 : mv > 0.8 ? -0.5 : 0;
    if (slump && !walking) { hx += 0.14 * slump; aL += 0.1 * slump; aR += 0.1 * slump; }
    this.lean = (this.lean || 0) + ((slump > 0 && !walking ? 0.07 : 0) - (this.lean || 0)) * Math.min(1, dt * 4);
    this.body.rotation.x = this.lean;
    if (lookYaw != null) hy = lookYaw;
    if (this.waveT > 0) { this.waveT -= dt; aR = -2.8 + Math.sin(this.t * 12) * 0.2; zR = -0.3; }
    this.blinkT = (this.blinkT ?? rand(1, 4)) - dt;
    let ey = 1; if (this.blinkT < 0 && !calmMotion) { ey = 0.1; if (this.blinkT < -0.12) this.blinkT = rand(2.5, 6); }
    const kk = Math.min(1, dt * 22);
    for (const e of this.eyes) e.scale.y += (ey - e.scale.y) * kk;
    if (this.mouthT > 0) this.mouthT -= dt; // ofis söhbətində replika deyir (ui.js-in speaking bayrağına toxunmur)
    const talking = this.speaking || this.mouthT > 0 || (this.anim === 'talk' && !walking);
    this.mouth.scale.set(1, talking ? 1 + Math.abs(Math.sin(this.t * 12)) * 2.5 : 1, 1);
    this.mouth.rotation.z = this.moodV < 0.45 && !talking ? 0 : Math.PI; // pis əhvalda qaşqabaq
    const k = Math.min(1, dt * 10);
    this.armL.rotation.x += (aL - this.armL.rotation.x) * k; this.armR.rotation.x += (aR - this.armR.rotation.x) * k;
    this.armL.rotation.z += (zL - this.armL.rotation.z) * k; this.armR.rotation.z += (zR - this.armR.rotation.z) * k;
    this.head.rotation.x += (hx - this.head.rotation.x) * k; this.head.rotation.y += (hy - this.head.rotation.y) * k; this.head.rotation.z += (hz - this.head.rotation.z) * k;
    if (this.flashT > 0) this.flashT -= dt;
    this.updateLabel();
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
    const calm = this.flashT <= 0 && (this.status === 'work' || this.status === 'think') && this !== selectedAgent;
    if (calm !== this._calm) { this._calm = calm; this.el.classList.toggle('calm', calm); }
  }
}

export function sideSpot(b) {
  const s = b.seat, fx = Math.sin(s.rot), fz = Math.cos(s.rot), px = Math.cos(s.rot), pz = -Math.sin(s.rot);
  let best = null, bd = -1;
  for (const sg of [1, -1]) {
    const x = s.x + px * 0.95 * sg - fx * 0.1, z = s.z + pz * 0.95 * sg - fz * 0.1;
    const d = Math.min(...AGENTS.filter(a => a !== b).map(a => Math.hypot(a.seat.x - x, a.seat.z - z)));
    if (d > bd) { bd = d; best = { x, z }; }
  }
  best.rot = Math.atan2(s.x - best.x, s.z - best.z);
  return best;
}

for (const def of TEAM) AGENTS.push(new Agent(def, SEATS[def.id]));

/* ---------------- heyət: kim ofisdədir ---------------- */
export const ENTRY = { x: -14, z: 13.3 }; // giriş: kiçik otağın cənubunda
export const isHired = id => AGENTS.find(a => a.id === id)?.hired;
function show(a, on) {
  if (on) a.seat = assignSeat(a.id); else releaseSeat(a.id); // masa yeri: ilk boş yer
  a.group.visible = on; a.labelObj.visible = on; setDesk(a.id, on);
}
// ilk yükləmədə: animasiyasız
// ofisin mərhələsi işçi sayına görə; böyüyəndə hooks.onStage xəbər verir
function fitStage(count, animate) { const prev = STAGE.cur; if (setStage(stageFor(count), animate) && animate) hooks.onStage?.(STAGE.cur, prev); }
export function initStaff(ids) {
  fitStage(ids.length, false);
  for (const a of AGENTS) if (!ids.includes(a.id)) { a.hired = false; show(a, false); a.interrupt(); a.mode = 'away'; a.status = 'away'; a.task = ''; }
  for (const id of ids) { const a = byId(id); if (!a) continue; a.hired = true; show(a, true); a.pos.set(a.seat.x, 0, a.seat.z); a.rot = a.targetRot = a.seat.rot; }
}
// serverdən gələn siyahı ilə tutuşdur (animasiyasız)
export function syncStaff(ids) {
  fitStage(ids.length, false);
  for (const a of AGENTS) if (!ids.includes(a.id) && a.hired) { a.hired = false; a.interrupt(); show(a, false); a.mode = 'away'; a.status = 'away'; a.task = ''; }
  for (const id of ids) {
    const a = byId(id); if (!a || a.hired) continue;
    a.hired = true; show(a, true); a.pos.set(a.seat.x, 0, a.seat.z); a.rot = a.targetRot = a.seat.rot; a.sit = a.sitTarget = 1; a.startLife();
  }
}
// işə götürüldü: girişdən içəri girir və masasına keçir
// yaxınlar: münasibətlərində bir-birinin adı keçənlər, sonra eyni şöbə
const closeTo = a => AGENTS.filter(o => o !== a && o.hired && ((PERSONAS[o.id]?.ties || '').includes(a.def.name) || (PERSONAS[a.id]?.ties || '').includes(o.def.name)));
export function setMoods(m) { for (const a of AGENTS) if (m?.[a.id]) a.mood = m[a.id]; }

// işə götürüldü: girişdən içəri girir, masasına keçir, Elvin və bir-iki həmkarı qarşılayır
export function arrive(a, back = false) {
  if (a.hired) return;
  fitStage(AGENTS.filter(o => o.hired).length + 1, true);
  a.hired = true; a.pos.set(ENTRY.x, 0, ENTRY.z); a.sit = 0; a.sitTarget = 0; show(a, true);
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
    show(a, false); a.mode = 'away'; a.task = '';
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
   Hərəkət azaldılıbsa heç kim yerimir, yalnız balonlar. Eyni anda ən çox 2 söhbət. Aralarda kiçik yerli söhbətlər (SMALL) ofisi canlı saxlayır.
   Sınaq üçün: window.playTalk(ev). */
const TALKS = new Map(); // talkId → söhbət
const TALK_QUEUE = [];   // gözləyən server söhbətləri (ən çox 3)
const MAX_TALKS = 2;
const inTalk = a => [...TALKS.values()].some(t => t.who.includes(a));
const canWalk = a => a.hired && a.mode === 'free' && !a.speaking;
const lineSec = t => clamp(2.5 + String(t).length * 0.035, 2.5, 4.5);
export function playTalk(ev) {
  const A = byId(ev?.a), B = byId(ev?.b);
  const who = w => (w === 'A' ? ev.a : w === 'B' ? ev.b : w); // modelin A/B forması da qəbul olunur
  const lines = (Array.isArray(ev?.lines) ? ev.lines : []).map(l => l && { ...l, who: who(l.who) }).filter(l => l && typeof l.text === 'string' && l.text.trim() && (l.who === ev.a || l.who === ev.b)).slice(0, 6);
  if (!A || !B || A === B || !A.hired || !B.hired || !lines.length) return false;
  if (TALKS.size >= MAX_TALKS || inTalk(A) || inTalk(B)) {
    if (!ev.local && TALK_QUEUE.length < 3 && !TALK_QUEUE.some(q => q.talkId === ev.talkId)) TALK_QUEUE.push(ev);
    return false;
  }
  const T = { id: ev.talkId || 'loc' + Math.random().toString(36).slice(2, 8), who: [A, B], done: false };
  TALKS.set(T.id, T);
  runTalk(T, A, B, lines).catch(e => { if (e !== CANCEL) console.error(e); }).finally(() => {
    T.done = true; TALKS.delete(T.id);
    for (const x of T.who) { if (x.lookAt) x.lookAt = null; x.headOnly = false; }
    const nx = TALK_QUEUE.shift(); if (nx) setTimeout(() => playTalk(nx), 600);
  });
  return true;
}
async function runTalk(T, A, B, lines) {
  const free = [A, B].filter(canWalk), walk = !REDUCED.on;
  // kim yeriyir: söhbəti başlayan (a), o məşğuldursa b; ikisi də məşğuldursa heç kim
  const mover = walk ? (canWalk(A) ? A : canWalk(B) ? B : null) : null, host = mover === A ? B : A;
  let meetPoi = null, spot = null, hostSpot = null;
  if (mover) {
    const far = Math.hypot(A.pos.x - B.pos.x, A.pos.z - B.pos.z) > 12 && canWalk(host);
    if (far) { // uzaqdadırlar: ortada açıq ayaqüstü fasilə yeri (qəhvə, lövhə, pəncərə)
      const mx = (A.pos.x + B.pos.x) / 2, mz = (A.pos.z + B.pos.z) / 2;
      meetPoi = POIS.filter(p => p.drop == null && !p.busy && poiOpen(p)).sort((p, q) => Math.hypot(p.x - mx, p.z - mz) - Math.hypot(q.x - mx, q.z - mz))[0] || null;
    }
    if (meetPoi) {
      meetPoi.busy = mover;
      const mx = (A.pos.x + B.pos.x) / 2 - meetPoi.x, mz = (A.pos.z + B.pos.z) / 2 - meetPoi.z, d = Math.hypot(mx, mz) || 1;
      spot = { x: meetPoi.x, z: meetPoi.z }; hostSpot = { x: meetPoi.x + mx / d * 1.0, z: meetPoi.z + mz / d * 1.0 };
    } else if (host.atHome()) spot = sideSpot(host);
    else { const dx = mover.pos.x - host.pos.x, dz = mover.pos.z - host.pos.z, d = Math.hypot(dx, dz) || 1; spot = { x: host.pos.x + dx / d * 0.9, z: host.pos.z + dz / d * 0.9 }; }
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

// Kiçik yerli söhbətlər: adlar TEAM-dən (ayarlarda dəyişə bilər), növbə ilə A, B, A, B
const SMALL = [
  (a, b) => [`${b}, çay dəmləyirəm, sənə də süzüm?`, 'Süz, amma bu dəfə limonsuz.', 'Limon qurtarıb onsuz da. Mürəbbə var.', 'Onda lap yaxşı. İki dəqiqəyə gəlirəm.'],
  () => ['Mırmır yenə klaviaturamın üstündə yatıb.', 'Dünən də mənim stulumu tutmuşdu. Qovmağa da qıymırsan.', 'Deyəsən ofisin əsl sahibi odur.', 'Ən azından ondan heç kim hesabat istəmir.'],
  () => ['Cümə axşamına çatdıra bilərik, sənə necə gəlir?', 'Dizayn çərşənbəyə hazır olsa, çatdırarıq.', 'Onda sabah səhər bir də baxaq.', 'Yaxşı, təqvimə yazıram.'],
  (a, b) => [`${b}, həftəsonu nə edirsən?`, 'Bağa gedirik, ailəlikcə. Sən?', 'Uşaqları parka aparacam, çoxdan söz vermişəm.', 'Hava yaxşı olsa, gözəl keçər.'],
  () => ['Müştəri zəng etdi, loqonu bir az böyütmək istəyir.', 'Yenə? Keçən həftə kiçiltməyi xahiş edirdi axı.', 'Bilirəm. Hər iki variantı göndərək, özü seçsin.', 'Razıyam, axşama hazırlayaram.'],
  (a, b, c) => [`${az(c, 'loc')} yenə külək əsir, gördün?`, 'Səhər çətirim tərsinə çevrildi, gülməli mənzərə idi.', 'Bu şəhərdə çətir yox, yaxşı gödəkcə lazımdır.', 'Haqlısan. Sabahdan papaqla gələcəm.'],
  () => ['Qəhvə maşını yenə səs salır.', 'Su qabı boş olar. Səhər mən doldurmuşdum.', 'Onda dənələr qurtarıb. Sifariş verək?', 'Yazıram siyahıya.'],
  (a, b) => [`${b}, nahara nə vaxt çıxırıq?`, 'Birin yarısında. Küncdəki yerdə bu gün dolma var.', 'Onda mən də gəlirəm, yer saxla.'],
  (a, b, c, boss) => [`${boss} görüşü saat neçəyə qoydu?`, 'Üçə. Rəqəmləri hazırla, mütləq soruşacaq.', 'Hazırdır, bir də yoxlayıram.'],
  () => ['Dünən metroda maraqlı bir reklam gördüm.', 'Nə reklamı idi?', 'Sadə: bir cümlə, bir şəkil. Hamı baxırdı.', 'Bizə də belə sadəlik lazımdır. Sabah danışaq.'],
  () => [`${az('Mırmır', 'dat')} bu gün kim yem verdi?`, 'Mən verdim, amma yenə yalvarır.', 'Onda ikinci dəfə vermirik, kökəlir.', 'Get bunu ona özün de.'],
  (a, b) => ['Qulaqlığım evdə qalıb, bu gün fikrimi toplaya bilmirəm.', 'Məndə ehtiyat qulaqlıq var, götür.', `Sağ ol, ${b}. Səndən bir çay borcum oldu.`],
  () => ['Müştəri zəngi necə keçdi?', 'Yaxşı. Büdcəni azaltmadılar, sadəcə tarixi sürüşdürdülər.', 'Bu da bir xəbərdir. Planı yeniləyərsən?', 'Bu gün yeniləyib göndərirəm.'],
  () => ['Deadline sabahdır, yadındadır?', 'Yadımdadır. Mətn hazırdır, yalnız şəkil qalıb.', 'Şəkli günortaya qədər çatdıraram.', 'Onda axşam rahat nəfəs alarıq.'],
];
let smallT = 30 + Math.random() * 20, lastSmall = -1;
export function tickTalk(dt) {
  smallT -= dt; if (smallT > 0) return;
  smallT = 32 + Math.random() * 40;
  if (TALKS.size >= 1) return; // bir yer həmişə server söhbəti üçün boş qalır
  const pool = AGENTS.filter(a => canWalk(a) && a.atHome());
  if (pool.length < 2) return;
  const a = pick(pool);
  // yaxında oturanlardan biri (bəzən eyni şöbədən)
  const near = pool.filter(o => o !== a).sort((p, q) => Math.hypot(p.pos.x - a.pos.x, p.pos.z - a.pos.z) - Math.hypot(q.pos.x - a.pos.x, q.pos.z - a.pos.z)).slice(0, 4);
  const b = near.find(o => o.def.dept === a.def.dept && Math.random() < 0.5) || pick(near);
  let k; do k = Math.random() * SMALL.length | 0; while (k === lastSmall && SMALL.length > 1);
  lastSmall = k;
  const txt = SMALL[k](a.def.name, b.def.name, WORLD.profile?.city || 'Bakı', WORLD.boss);
  playTalk({ local: true, talkId: 'loc' + Date.now(), a: a.id, b: b.id, lines: txt.map((text, i) => ({ who: i % 2 ? b.id : a.id, text })) });
}

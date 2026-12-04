// Klaviatura ilə kamera. Ümumi görünüşdə W/A/S/D və oxlar kameranın hədəfini döşəmə boyunca sürüşdürür (kameranın baxdığı
// istiqamətə görə, yumşaq sürətlənmə ilə, binanın sərhədində dayanır), Q/E fırladır, Shift sürətləndirir. Yaxınlaşma +/− ui.js-dədir.
// Gəzinti rejimi (V) göz səviyyəsindədir: aşağı mərtəbədə personajların keçid xəritəsindən istifadə edir, Q/E başı döndərir.
// Pilləkənlə işçilər kimi yuxarı qalxmaq olar: marşlarda göz hündürlüyü pillələrlə qalxır, meydançanın yarısını keçəndə mərtəbə dəyişir.
// Düymələr e.code ilə tanınır: Azərbaycan və rus düzülüşündə də W/A/S/D yerində işləyir.
import { THREE, camera, controls, renderer } from './kit.js';
import { buildingView, REST_FLOOR_Y, STAIR_LANDINGS, STAIR_ROUTE, walkableCommons } from './building.js';
import { walkable } from './nav.js';

const canvas = renderer.domElement;
const keys = new Map();
const pad = new Map();
const CODES = {
  KeyW: 'forward', ArrowUp: 'forward', KeyS: 'back', ArrowDown: 'back',
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', KeyQ: 'turnLeft', KeyE: 'turnRight',
};
const KEYS = {
  w: 'forward', arrowup: 'forward', s: 'back', arrowdown: 'back',
  a: 'left', arrowleft: 'left', d: 'right', arrowright: 'right', q: 'turnLeft', e: 'turnRight',
};
const keyId = e => (CODES[e.code] ? e.code : String(e.key || '').toLowerCase());
const directionOf = e => CODES[e.code] || KEYS[String(e.key || '').toLowerCase()];
const look = new THREE.Vector3();
const EYE_LEVEL = 1.62;
const SPEED = 3.1;
const TURN = 1.7; // gəzintidə baş dönməsi (rad/san)
const ORBIT_TURN = 1.15; // ümumi görünüşdə Q/E fırlanması (rad/san)
let walking = false, yaw = 0, pitch = -0.07, drag = null, fast = false;
// ümumi görünüşdə kameranın sürəti (dünya vahidi/san) və fırlanma sürəti (rad/san)
const pan = { x: 0, z: 0, turn: 0 };
const changeEvent = { type: 'change' };
// Hədəfin döşəmə sərhədi [x0, x1, z0, z1]: aşağıda keçid xəritəsinin qutusu (nav.js), yuxarıda ikinci mərtəbənin döşəməsi.
const FLOOR_BOUNDS = { office: [-20, 20, -14, 14], rest: [-20.2, -3.8, -2.2, 14.2] };

export const isWalking = () => walking;
const usesCommons = () => buildingView() === 'rest';

// Pilləkən: iki marş və aralarında meydança. Ölçülər personajların marşrutundan (STAIR_ROUTE) götürülür, ona görə eyni pillələrlə gedirik.
// R[1]→R[2]: birinci marş (aşağıdan meydançaya), R[3]-R[4]: meydança, R[5]→R[6]: ikinci marş (meydançadan yuxarı mərtəbəyə).
const R = STAIR_ROUTE, HALF_WIDTH = 0.82, MIDDLE = R[2].y;
const UP_X = R[1].x, DOWN_X = R[5].x;
const lerp = (z, z0, z1, y0, y1) => y0 + (y1 - y0) * THREE.MathUtils.clamp((z - z0) / (z1 - z0), 0, 1);
// (x, z) nöqtəsində pilləkənin hündürlüyü; pilləkəndə deyilsə null. Uclarda döşəmə ilə üst-üstə düşən qısa zolaq var ki, keçid kəsilməsin.
export function stairHeight(x, z) {
  const bottom = R[0].z, top = R[7].z, landingFar = R[3].z + 0.5;
  if (Math.abs(x - UP_X) < HALF_WIDTH && z >= bottom && z <= R[2].z) return lerp(z, R[1].z, R[2].z, 0, MIDDLE);
  if (Math.abs(x - DOWN_X) < HALF_WIDTH && z >= top && z <= R[5].z) return lerp(z, R[5].z, R[6].z, MIDDLE, REST_FLOOR_Y);
  if (x > DOWN_X - HALF_WIDTH && x < UP_X + HALF_WIDTH && z >= Math.min(R[2].z, R[5].z) && z <= landingFar) return MIDDLE;
  return null;
}
let ground = 0; // ayağın altındakı hündürlük
const MAX_STEP = 0.55; // bir addımda qalxıb-enmək olan hündürlük (marşdan yan tərəfə tullanmaq olmur)
// Ayaq bu nöqtədə hansı hündürlükdə olar; durmaq olmursa null.
function groundAt(x, z) {
  const stair = stairHeight(x, z);
  if (stair !== null) return Math.abs(stair - ground) <= MAX_STEP ? stair : null;
  if (ground > MIDDLE) return ground > REST_FLOOR_Y - MAX_STEP && walkableCommons(x, z) ? REST_FLOOR_Y : null;
  return ground < MAX_STEP && walkable(x, z) ? 0 : null;
}
const canStand = (x, z) => groundAt(x, z) !== null;
let floorChange = null;
// ui.js mərtəbə düymələrini və personajların görünüşünü dəyişən funksiyanı verir (kamera tərpədilmir).
export const onWalkFloorChange = fn => { floorChange = fn; };
const held = direction => { for (const value of keys.values()) if (value === direction) return 1; return 0; };

function applyLook() {
  const flat = Math.cos(pitch);
  look.set(Math.sin(yaw) * flat, Math.sin(pitch), -Math.cos(yaw) * flat);
  controls.target.copy(camera.position).addScaledVector(look, 4);
  camera.lookAt(controls.target);
}

export function clearWalkInput() {
  keys.clear();
  for (const { button } of pad.values()) delete button.dataset.moving;
  pad.clear();
  drag = null;
  fast = false;
}

export function setWalking(on) {
  clearWalkInput();
  pan.x = pan.z = pan.turn = 0;
  walking = on;
  controls.enabled = !on;
  if (on) placeWalkCamera();
}

export function placeWalkCamera() {
  const landing = usesCommons() ? STAIR_LANDINGS.rest : STAIR_LANDINGS.office;
  const startZ = landing.z - 0.46;
  ground = landing.y;
  camera.position.set(landing.x, landing.y + EYE_LEVEL, canStand(landing.x, startZ) ? startZ : landing.z);
  yaw = 0;
  pitch = -0.07;
  applyLook();
}

function move(forward, sideways, dt) {
  const n = Math.hypot(forward, sideways);
  if (!n) return;
  const step = Math.min(dt, 0.07) * SPEED * (fast ? 1.8 : 1) / n;
  const nextX = camera.position.x + (Math.sin(yaw) * forward + Math.cos(yaw) * sideways) * step;
  const nextZ = camera.position.z + (-Math.cos(yaw) * forward + Math.sin(yaw) * sideways) * step;
  let y = groundAt(nextX, camera.position.z);
  if (y !== null) { camera.position.x = nextX; ground = y; }
  y = groundAt(camera.position.x, nextZ);
  if (y !== null) { camera.position.z = nextZ; ground = y; }
  camera.position.y = ground + EYE_LEVEL;
  // meydançanın ortasından keçəndə görünən mərtəbə dəyişir: yuxarıda ofis gizlənir, istirahət mərtəbəsi görünür
  const floor = ground > MIDDLE + 0.01 || (ground === MIDDLE && camera.position.x < (UP_X + DOWN_X) / 2) ? 'rest' : 'office';
  if (floor !== buildingView()) floorChange?.(floor);
  applyLook();
}

// Yazı sahəsi fokusdadırsa və ya dialoq açıqdırsa basılı düymələr buraxılır (kamera yazının altında qaçmasın).
function inputBlocked() {
  const el = document.activeElement;
  return (!!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable)) || !!document.querySelector('dialog[open]');
}

// Ümumi görünüş: hədəf və kamera eyni addımla sürüşür, Q/E kameranı hədəfin ətrafında fırladır.
function stepOrbit(dt) {
  if (keys.size && inputBlocked()) clearWalkInput();
  const forward = held('forward') - held('back'), side = held('right') - held('left'), turn = held('turnLeft') - held('turnRight');
  if (!keys.size && !pan.x && !pan.z && !pan.turn) return;
  dt = Math.min(dt, 0.07);
  const target = controls.target;
  let fx = target.x - camera.position.x, fz = target.z - camera.position.z;
  const flat = Math.hypot(fx, fz) || 1;
  fx /= flat; fz /= flat;
  const distance = camera.position.distanceTo(target);
  const speed = THREE.MathUtils.clamp(distance * 0.36, 2.5, 14) * (fast ? 2.5 : 1);
  const n = Math.hypot(forward, side) || 1;
  // sağ = irəli × yuxarı = (-fz, 0, fx)
  const wantX = (fx * forward - fz * side) / n * speed, wantZ = (fz * forward + fx * side) / n * speed;
  const blend = 1 - Math.exp(-dt * 7);
  pan.x += (wantX - pan.x) * blend;
  pan.z += (wantZ - pan.z) * blend;
  pan.turn += (turn * ORBIT_TURN * (fast ? 1.8 : 1) - pan.turn) * blend;
  if (!keys.size && Math.hypot(pan.x, pan.z) < 0.02 && Math.abs(pan.turn) < 0.003) { pan.x = pan.z = pan.turn = 0; return; }

  // sərhəd: OrbitControls-un öz hədəf radiusu (setBuildingView mərtəbəyə görə qoyur), o yoxdursa geniş qutu
  let nx = target.x + pan.x * dt, nz = target.z + pan.z * dt;
  const radius = controls.maxTargetRadius, center = controls.cursor;
  if (center && Number.isFinite(radius)) {
    const ox = nx - center.x, oz = nz - center.z, dy = target.y - center.y;
    const limit = Math.sqrt(Math.max(radius * radius - dy * dy, 0)), length = Math.hypot(ox, oz);
    if (length > limit) { nx = center.x + ox / length * limit; nz = center.z + oz / length * limit; }
  } else {
    nx = THREE.MathUtils.clamp(nx, -40, 40);
    nz = THREE.MathUtils.clamp(nz, -40, 40);
  }
  const floor = FLOOR_BOUNDS[buildingView()];
  if (floor) {
    // hədəf artıq kənardadırsa (məs. kamera keçidindən sonra) içəri çəkilir, amma bir kadrda sıçramır
    nx = THREE.MathUtils.clamp(nx, Math.min(floor[0], target.x), Math.max(floor[1], target.x));
    nz = THREE.MathUtils.clamp(nz, Math.min(floor[2], target.z), Math.max(floor[3], target.z));
  }
  const dx = nx - target.x, dz = nz - target.z;
  target.x = nx; target.z = nz;
  camera.position.x += dx; camera.position.z += dz;
  if (pan.turn) {
    const angle = pan.turn * dt, cos = Math.cos(angle), sin = Math.sin(angle);
    const ox = camera.position.x - target.x, oz = camera.position.z - target.z;
    camera.position.x = target.x + ox * cos + oz * sin;
    camera.position.z = target.z - ox * sin + oz * cos;
  }
  camera.lookAt(target);
  controls.dispatchEvent(changeEvent);
}

export function stepWalking(dt) {
  if (!walking) { stepOrbit(dt); return; }
  if (!keys.size && !pad.size) return;
  if (keys.size && inputBlocked()) { clearWalkInput(); return; }
  const active = new Set([...keys.values(), ...[...pad.values()].map(({ direction }) => direction)]);
  const turn = Number(active.has('turnLeft')) - Number(active.has('turnRight'));
  if (turn) { yaw -= turn * Math.min(dt, 0.07) * TURN * (fast ? 1.8 : 1); applyLook(); }
  move(Number(active.has('forward')) - Number(active.has('back')), Number(active.has('right')) - Number(active.has('left')), dt);
}

// ui.js çağırır (yazı sahəsi və dialoq artıq yoxlanıb). Ümumi görünüşdə də, gəzintidə də işləyir.
export function handleWalkKey(event) {
  const direction = directionOf(event);
  if (!direction) return false;
  if (!walking && !keys.size) controls.dispatchEvent({ type: 'start' }); // izləmə və kamera keçidi dayansın
  keys.set(keyId(event), direction);
  fast = event.shiftKey;
  event.preventDefault();
  return true;
}

export function bindWalkPad(container) {
  for (const button of container.querySelectorAll('[data-move]')) {
    const direction = button.dataset.move;
    const nudge = () => move(Number(direction === 'forward') - Number(direction === 'back'), Number(direction === 'right') - Number(direction === 'left'), 0.05);
    button.addEventListener('pointerdown', e => {
      if (!walking || e.button !== 0) return;
      e.preventDefault();
      button.setPointerCapture(e.pointerId);
      pad.set(e.pointerId, { direction, button });
      button.dataset.moving = '';
      nudge();
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(type, e => {
      pad.delete(e.pointerId);
      delete button.dataset.moving;
    });
    button.addEventListener('click', e => { if (!e.detail && walking) nudge(); });
  }
}

canvas.addEventListener('pointerdown', e => {
  if (!walking || drag || e.button !== 0) return;
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', e => {
  if (!drag || drag.id !== e.pointerId) return;
  yaw -= (e.clientX - drag.x) * 0.006;
  pitch = THREE.MathUtils.clamp(pitch - (e.clientY - drag.y) * 0.006, -1.03, 1.03);
  drag.x = e.clientX;
  drag.y = e.clientY;
  applyLook();
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(type, e => {
  if (drag?.id === e.pointerId) drag = null;
});
addEventListener('keydown', e => { if (e.key === 'Shift') fast = true; });
addEventListener('keyup', e => {
  keys.delete(keyId(e));
  if (e.key === 'Shift' || !e.shiftKey) fast = false;
});
addEventListener('blur', clearWalkInput);
document.addEventListener('visibilitychange', () => { if (document.hidden) clearWalkInput(); });

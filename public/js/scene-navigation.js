// Göz səviyyəsində gəzinti. Aşağı mərtəbədə personajların keçid xəritəsindən istifadə edir.
import { THREE, camera, controls, renderer } from './kit.js';
import { buildingView, STAIR_LANDINGS, walkableCommons } from './building.js';
import { walkable } from './nav.js';

const canvas = renderer.domElement;
const keys = new Map();
const pad = new Map();
const directions = {
  w: 'forward', arrowup: 'forward', s: 'back', arrowdown: 'back',
  a: 'left', arrowleft: 'left', d: 'right', arrowright: 'right',
};
const look = new THREE.Vector3();
const EYE_LEVEL = 1.62;
const SPEED = 3.1;
let walking = false, yaw = 0, pitch = -0.07, drag = null;

export const isWalking = () => walking;
const usesCommons = () => buildingView() === 'rest';
const canStand = (x, z) => usesCommons() ? walkableCommons(x, z) : walkable(x, z);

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
}

export function setWalking(on) {
  clearWalkInput();
  walking = on;
  controls.enabled = !on;
  if (on) placeWalkCamera();
}

export function placeWalkCamera() {
  const landing = usesCommons() ? STAIR_LANDINGS.rest : STAIR_LANDINGS.office;
  const startZ = landing.z - 0.46;
  camera.position.set(landing.x, landing.y + EYE_LEVEL, canStand(landing.x, startZ) ? startZ : landing.z);
  yaw = 0;
  pitch = -0.07;
  applyLook();
}

function move(forward, sideways, dt) {
  const n = Math.hypot(forward, sideways);
  if (!n) return;
  const step = Math.min(dt, 0.07) * SPEED / n;
  const nextX = camera.position.x + (Math.sin(yaw) * forward + Math.cos(yaw) * sideways) * step;
  const nextZ = camera.position.z + (-Math.cos(yaw) * forward + Math.sin(yaw) * sideways) * step;
  if (canStand(nextX, camera.position.z)) camera.position.x = nextX;
  if (canStand(camera.position.x, nextZ)) camera.position.z = nextZ;
  applyLook();
}

export function stepWalking(dt) {
  if (!walking || (!keys.size && !pad.size)) return;
  const active = new Set([...keys.values(), ...[...pad.values()].map(({ direction }) => direction)]);
  move(Number(active.has('forward')) - Number(active.has('back')), Number(active.has('right')) - Number(active.has('left')), dt);
}

export function handleWalkKey(event) {
  const key = event.key.toLowerCase(), direction = directions[key];
  if (!walking || !direction) return false;
  keys.set(key, direction);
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
addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
addEventListener('blur', clearWalkInput);
document.addEventListener('visibilitychange', () => { if (document.hidden) clearWalkInput(); });

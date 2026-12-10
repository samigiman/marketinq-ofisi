import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/* ============================================================
   KÖMƏKÇİLƏR
============================================================ */
export const PI = Math.PI;
export const rand = (a, b) => a + Math.random() * (b - a);
export const pick = a => a[Math.floor(Math.random() * a.length)];
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const wrapA = a => {
  while (a > PI) a -= 2 * PI;
  while (a < -PI) a += 2 * PI;
  return a;
};
export const shuffle = a => {
  a = [...a];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
export const hash = s => {
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return Math.abs(h);
};
export const esc = s => String(s).replace(/[&<>"]/g, c => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
}[c]));

/* ============================================================
   RENDERER / SƏHNƏ
============================================================ */
const app = document.getElementById('app');

export const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
if (app) app.appendChild(renderer.domElement);

export const labelRenderer = new CSS2DRenderer();
labelRenderer.setSize(innerWidth, innerHeight);
labelRenderer.domElement.className = 'labels';
if (app) app.appendChild(labelRenderer.domElement);

export const scene = new THREE.Scene();
scene.background = (() => {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 256;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#c9dcf5');
  gr.addColorStop(0.55, '#f3e6f4');
  gr.addColorStop(1, '#ffe9d6');
  g.fillStyle = gr;
  g.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();
scene.fog = new THREE.Fog('#f1e6f2', 85, 170);

export const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.5, 400);
camera.position.set(30, 34, 38);

export const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.maxPolarAngle = 1.38;
controls.minDistance = 6;
controls.maxDistance = 95;

scene.add(new THREE.HemisphereLight(0xfff6ee, 0xe6d6c8, 1.15));
export const sun = new THREE.DirectionalLight(0xfff1df, 1.75);
sun.position.set(16, 32, 18);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 26, bottom: -26, near: 1, far: 90 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
scene.add(sun);

/* ============================================================
   MATERİALLAR VƏ GEOMETRİYA KEŞİ
============================================================ */
const matCache = new Map();
export function M(color, o = {}) {
  const k = color + JSON.stringify(o);
  if (!matCache.has(k)) {
    matCache.set(k, new THREE.MeshStandardMaterial({
      color,
      roughness: o.r ?? 0.78,
      metalness: o.m ?? 0,
      transparent: o.o != null,
      opacity: o.o ?? 1,
      emissive: o.e || '#000000',
      emissiveIntensity: o.ei ?? 1,
      depthWrite: o.o == null || o.o > 0.6,
    }));
  }
  return matCache.get(k);
}

const geoCache = new Map();
export function RB(w, h, d, r = 0.03) {
  r = Math.min(r, Math.min(w, h, d) / 2 - 0.001);
  const k = `${w}|${h}|${d}|${r.toFixed(3)}`;
  if (!geoCache.has(k)) {
    geoCache.set(
      k,
      r > 0.006 ? new RoundedBoxGeometry(w, h, d, 2, r) : new THREE.BoxGeometry(w, h, d),
    );
  }
  return geoCache.get(k);
}

export function box(p, w, h, d, mat, x, y, z, r = 0.03, shadow = true) {
  const m = new THREE.Mesh(RB(w, h, d, r), typeof mat === 'string' ? M(mat) : mat);
  m.position.set(x, y, z);
  if (shadow) {
    m.castShadow = true;
    m.receiveShadow = true;
  }
  p.add(m);
  return m;
}

export function cyl(p, rt, rb, h, mat, x, y, z, seg = 18, shadow = true) {
  const m = new THREE.Mesh(
    new THREE.CylinderGeometry(rt, rb, h, seg),
    typeof mat === 'string' ? M(mat) : mat,
  );
  m.position.set(x, y, z);
  if (shadow) {
    m.castShadow = true;
    m.receiveShadow = true;
  }
  p.add(m);
  return m;
}

export function sph(p, r, mat, x, y, z, seg = 14) {
  const m = new THREE.Mesh(
    new THREE.SphereGeometry(r, seg, Math.max(8, (seg * 0.7) | 0)),
    typeof mat === 'string' ? M(mat) : mat,
  );
  m.position.set(x, y, z);
  m.castShadow = true;
  p.add(m);
  return m;
}

export function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.userData = { canvas: c, ctx: g };
  return t;
}

export function rrect(g, x, y, w, h, r) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

export function basicPlane(w, h, tex, transparent = false) {
  return new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: tex, transparent, toneMapped: false }),
  );
}

export function seeded(seed) {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/* ============================================================
   KAMERA VƏ GÖRÜNÜŞLƏR
============================================================ */
export const VIEWS = [
  { p: [30, 34, 38], t: [0, 0, 0] },
  { p: [0, 58, 10], t: [0, 0, 1] },
  { p: [-30, 28, 32], t: [-1, 0, 0] },
  { p: [0, 12, 30], t: [0, 1, 4] },
];

let viewIdx = 0;
let camAnim = null;
let follow = false;

export function setCamAnim(v) {
  camAnim = v;
}

export function getFollow() {
  return follow;
}

export function setFollow(v) {
  follow = Boolean(v);
}

function toVec3(v) {
  if (v && v.isVector3) return v;
  if (Array.isArray(v)) return new THREE.Vector3(v[0], v[1], v[2]);
  return new THREE.Vector3(v.x, v.y ?? 0, v.z);
}

export function tweenCam(toP, toT, dur = 1.1) {
  camAnim = {
    fp: camera.position.clone(),
    ft: controls.target.clone(),
    tp: toVec3(toP),
    tt: toVec3(toT),
    t: 0,
    dur,
  };
}

export function focusOn(targetPos, dist = 17) {
  const p = targetPos && targetPos.pos ? targetPos.pos : targetPos;
  const tt = new THREE.Vector3(p.x, p.y && !targetPos?.pos ? p.y : 1.2, p.z);
  const dir = camera.position.clone().sub(controls.target).normalize();
  if (dir.y < 0.42) {
    dir.y = 0.42;
    dir.normalize();
  }
  tweenCam(tt.clone().add(dir.multiplyScalar(dist)), tt);
}

export function cycleView() {
  viewIdx = (viewIdx + 1) % VIEWS.length;
  const v = VIEWS[viewIdx];
  follow = false;
  tweenCam(new THREE.Vector3(...v.p), new THREE.Vector3(...v.t));
  return viewIdx;
}

export function updateCamera(rdt, followTarget = null) {
  if (camAnim) {
    camAnim.t += rdt / camAnim.dur;
    const e = 1 - Math.pow(1 - Math.min(1, camAnim.t), 3);
    camera.position.lerpVectors(camAnim.fp, camAnim.tp, e);
    controls.target.lerpVectors(camAnim.ft, camAnim.tt, e);
    if (camAnim.t >= 1) camAnim = null;
  } else if (follow && followTarget) {
    const p = followTarget.pos ? followTarget.pos : followTarget;
    const want = new THREE.Vector3(p.x, 1, p.z);
    const d = want.sub(controls.target).multiplyScalar(Math.min(1, rdt * 3));
    controls.target.add(d);
    camera.position.add(d);
  }
}

controls.addEventListener('start', () => {
  follow = false;
  camAnim = null;
});

window.addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  labelRenderer.setSize(innerWidth, innerHeight);
});

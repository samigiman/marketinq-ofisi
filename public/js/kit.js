// Three.js əsasları: renderer, səhnə, kamera, işıq (gün/gecə), vahid toon material və geometriya köməkçiləri.
//
// UI qatı üçün qısa xülasə:
//   REDUCED            – prefers-reduced-motion aktivdir (canlı obyekt: REDUCED.on)
//   applyTime(min)     – Bakı vaxtına görə günəş, səma, işıq və lampalar
//   daylight           – { night: 0..1, lamps: 0..1, min } cari vəziyyət (yalnız oxumaq üçün)
//   M(color, opts)     – paylaşılan MeshToonMaterial keşi (opts: o opacity, e emissive, ei, map, side)
//   toonify(material)  – istənilən Standard materialı paylaşılan toon-a çevirir (Kenney modelləri üçün)
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { officeText as l } from './locale.js';

export { THREE };
const stage = document.getElementById('stage');
const size = () => { const r = stage.getBoundingClientRect(); return [Math.max(1, r.width), Math.max(1, r.height)]; };

/* hərəkət azaldılması: canlı dəyər (sistem ayarı dəyişəndə yenilənir) */
const rmq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
export const REDUCED = { on: !!rmq?.matches };
rmq?.addEventListener?.('change', e => { REDUCED.on = e.matches; controls.enableDamping = !e.matches; });
const narrowMq = window.matchMedia?.('(max-width: 700px)');
export const isNarrow = () => !!narrowMq?.matches;

export const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, isNarrow() ? 1.5 : 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// AgX: isti, yumşaq diorama. ACES-dən az kontrastlıdır, kölgələr boğulmur. MacBook Air M3 üçün əlavə keçid yoxdur.
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.domElement.setAttribute('role', 'application');
renderer.domElement.setAttribute('aria-label', l(
  'Ofisin 3D görünüşü. Oxlarla kameranı sürüşdürün. Gəzinti üçün V düyməsini basın.',
  '3D office view. Use the arrow keys to pan. Press V to walk around.',
));
renderer.domElement.tabIndex = 0;
stage.appendChild(renderer.domElement);

export const labelRenderer = new CSS2DRenderer();
labelRenderer.domElement.className = 'labels';
stage.appendChild(labelRenderer.domElement);

export const scene = new THREE.Scene();
export const office = new THREE.Group();
scene.add(office);
scene.background = new THREE.Color('#e6dfd2');
scene.fog = new THREE.Fog('#e6dfd2', 90, 180);

export const camera = new THREE.PerspectiveCamera(36, 1, 0.14, 400);
camera.position.set(-1, 14, 18); // başlanğıcda komandaya yaxın: ofis böyüdükcə uzaqlaşmaq olar
export const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(-12, 0, 5);
controls.enableDamping = !REDUCED.on;
controls.dampingFactor = 0.08;
controls.maxPolarAngle = 1.36;
controls.minDistance = 2.1;
controls.maxDistance = 95;
controls.zoomToCursor = true;
controls.screenSpacePanning = false;
// Ox düymələri və WASD scene-navigation.js-dədir (yumşaq sürüşmə, Q/E fırlatma): OrbitControls-un öz klaviaturası qoşulmur.

/* ---------------- işıq: günəş şimaldan (pəncərələr şimal divarındadır), 4 lampa, hemisfer ---------------- */
const hemi = new THREE.HemisphereLight('#fbf5ea', '#bfb2a0', 1.4);
scene.add(hemi);
export const sun = new THREE.DirectionalLight('#ffeedd', 2.2);
sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 28, bottom: -28, near: 1, far: 120 });
sun.shadow.bias = -0.00035;
sun.shadow.normalBias = 0.035;
sun.shadow.radius = 2;
scene.add(sun); scene.add(sun.target);
const fill = new THREE.DirectionalLight('#dfe6ee', 0.5); // kamera tərəfindən yumşaq dolğu, kölgəsiz
fill.position.set(22, 18, 26);
scene.add(fill);

let shadowRes = 0;
function setShadowRes() {
  const r = isNarrow() ? 1024 : 2048;
  if (r === shadowRes) return; shadowRes = r;
  sun.shadow.mapSize.set(r, r);
  if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } // ölçü yalnız xəritə yenidən yarananda dəyişir
}
setShadowRes();

export function resize() {
  const [w, h] = size();
  renderer.setPixelRatio(Math.min(devicePixelRatio, isNarrow() ? 1.5 : 2));
  renderer.setSize(w, h); labelRenderer.setSize(w, h);
  camera.aspect = w / h;
  const verticalFov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(19)) / camera.aspect));
  camera.fov = THREE.MathUtils.clamp(verticalFov, 36, 74);
  applyViewShift(w, h);
  setShadowRes();
}
// Telefonda vərəq səhnənin bir hissəsini örtəndə kadrın mərkəzi görünən sahəyə sürüşür: seçilmiş işçi (kameranın hədəfi)
// vərəqin arxasında qalmır. x, y: örtülən en/hündürlüyün yarısı (px); x mənfidirsə vərəq soldadır.
let shiftX = 0, shiftY = 0;
function applyViewShift(w, h) {
  if (shiftX || shiftY) camera.setViewOffset(w, h, THREE.MathUtils.clamp(shiftX, -w / 2, w / 2), Math.min(shiftY, h / 2), w, h);
  else camera.clearViewOffset();
  camera.updateProjectionMatrix();
}
export function setViewShift(x = 0, y = 0) {
  x = Math.round(x) || 0; y = Math.max(0, Math.round(y) || 0);
  if (x === shiftX && y === shiftY) return;
  shiftX = x; shiftY = y;
  const [w, h] = size();
  applyViewShift(w, h);
}
new ResizeObserver(resize).observe(stage);
resize();

// Tavan lampaları: həmişə 4 PointLight (sayı dəyişsə materiallar yenidən tərtib olunur), yalnız intensivlik dəyişir.
export const lampLights = Array.from({ length: 4 }, () => {
  const l = new THREE.PointLight('#ffd7a0', 0, 17, 1.7); l.position.set(0, 3.0, 0); scene.add(l); return l;
});
let anchors = [];
export const setLampAnchors = list => { anchors = list; };
// lampa zolaqları (MeshBasicMaterial) və parlayan Kenney lampa materialları
export const lampMat = new THREE.MeshBasicMaterial({ color: '#cfc8bb', toneMapped: false });
export const glowMats = []; // { mat, base: Color }

/* ---------------- gün/gecə ---------------- */
export const daylight = { night: 0, lamps: 0, min: 9 * 60 };
const col = s => new THREE.Color(s);
// t, günəş rəngi, günəş, hemisfer göy/yer, hemisfer, fon, dolğu, lampa, gecə, səma yuxarı/üfüq
const key = (t, sunC, sunI, hs, hg, hI, bg, fI, lamps, night, top, hor) =>
  ({ t: t * 60, sunC: col(sunC), sunI, hs: col(hs), hg: col(hg), hI, bg: col(bg), fI, lamps, night, top: col(top), hor: col(hor) });
const KEYS = [
  key(0, '#8fa3dc', 0.85, '#55679f', '#2a3250', 1.5, '#1d2639', 0.25, 1, 1, '#0b1226', '#27335a'),
  key(5.5, '#8fa3dc', 0.85, '#55679f', '#2a3250', 1.5, '#1d2639', 0.25, 1, 1, '#0b1226', '#27335a'),
  key(6.5, '#ffb48a', 1.2, '#e8bfae', '#74626a', 1.1, '#d6b7a6', 0.35, 0.5, 0.35, '#6d86b8', '#f3b88e'),
  key(8, '#ffe6bf', 1.85, '#fbf1df', '#c2b19b', 1.12, '#e8e1d4', 0.42, 0, 0, '#8db9e0', '#f1eadb'),
  key(12.5, '#fff1dc', 2.15, '#f8f1e4', '#c9b8a0', 1.18, '#efe6d8', 0.42, 0, 0, '#7eb6e4', '#f3eadc'),
  key(17, '#ffe2b0', 1.95, '#fbefdc', '#c4b199', 1.1, '#eadfcd', 0.4, 0, 0, '#86aedc', '#f4dfbf'),
  key(19, '#ffab62', 1.6, '#ffdcb4', '#8f7560', 0.95, '#e4bb94', 0.25, 0.3, 0.1, '#6f8fc6', '#ffb878'),
  key(20, '#9a8bd6', 1.0, '#8f94c8', '#4d4a5e', 1.0, '#5f5a7c', 0.25, 0.85, 0.55, '#2c3563', '#d9779a'),
  key(21.3, '#8fa3dc', 0.85, '#55679f', '#2a3250', 1.5, '#1d2639', 0.25, 1, 1, '#0b1226', '#27335a'),
  key(24, '#8fa3dc', 0.85, '#55679f', '#2a3250', 1.5, '#1d2639', 0.25, 1, 1, '#0b1226', '#27335a'),
];
const S = { sunC: new THREE.Color(), sunI: 0, hs: new THREE.Color(), hg: new THREE.Color(), hI: 0, bg: new THREE.Color(), fI: 0, lamps: 0, night: 0, top: new THREE.Color(), hor: new THREE.Color() };
const smooth = x => x * x * (3 - 2 * x);
function sample(m) {
  let i = 0; while (i < KEYS.length - 2 && m >= KEYS[i + 1].t) i++;
  const a = KEYS[i], b = KEYS[i + 1], u = smooth(Math.min(1, Math.max(0, (m - a.t) / (b.t - a.t))));
  S.sunC.copy(a.sunC).lerp(b.sunC, u); S.hs.copy(a.hs).lerp(b.hs, u); S.hg.copy(a.hg).lerp(b.hg, u); S.bg.copy(a.bg).lerp(b.bg, u);
  S.top.copy(a.top).lerp(b.top, u); S.hor.copy(a.hor).lerp(b.hor, u);
  for (const k of ['sunI', 'hI', 'fI', 'lamps', 'night']) S[k] = a[k] + (b[k] - a[k]) * u;
}
const _sd = new THREE.Vector3(), _moon = new THREE.Vector3(-0.35, 0.75, -0.55).normalize();
const D2R = Math.PI / 180;
function sunDirection(min, night) {
  const u = Math.min(1, Math.max(0, (min / 60 - 6) / 14));       // 06:00 doğuş, 20:00 batma
  const el = Math.max(14, 4 + Math.sin(u * Math.PI) * 58) * D2R;  // kölgə çərçivəsinə sığsın deyə aşağı həddi 14°
  const az = (70 - 140 * u) * D2R;                                 // şimal-şərqdən şimal-qərbə: həmişə şimal (-z) tərəfdən, pəncərələrdən
  _sd.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  return _sd.lerp(_moon, night).normalize();
}
let lastSky = -1;
export function applyTime(minRaw) {
  const min = ((minRaw % 1440) + 1440) % 1440;
  sample(min);
  daylight.night = S.night; daylight.lamps = S.lamps; daylight.min = min;
  const d = sunDirection(min, S.night);
  sun.position.copy(d).multiplyScalar(55); sun.color.copy(S.sunC); sun.intensity = S.sunI;
  hemi.color.copy(S.hs); hemi.groundColor.copy(S.hg); hemi.intensity = S.hI;
  fill.intensity = S.fI;
  scene.background.copy(S.bg); scene.fog.color.copy(S.bg);
  // lampalar: nəzarət olunan sayda işıq, yalnız intensivlik
  const L = S.lamps;
  lampLights.forEach((l, i) => { const a = anchors[i]; if (office.visible && a) { l.position.set(a[0], 3.0, a[1]); l.intensity = L * (a[2] ?? 1) * 36; } else l.intensity = 0; });
  lampMat.color.copy(_lampOff).lerp(_lampOn, L);
  for (const g of glowMats) { g.mat.emissive.copy(g.base); g.mat.emissiveIntensity = L * 1.1; }
  const q = Math.round(min / 3);
  if (q !== lastSky) { lastSky = q; drawSky(); }
}
const _lampOn = new THREE.Color('#fff2da'), _lampOff = new THREE.Color('#a8a298');
// İşığın tonu (ayarlar: look.light): günəş, hemisfer, dolğu və lampa rənglərini yüngülcə isti və ya soyuq tərəfə çəkir.
// Gün/gecə açarlarının özünü dəyişir, ona görə bütün sutka boyu eyni qalır. Bir dəfə, səhnə qurulanda çağırılır.
export function setLightTone(tone) {
  const to = { isti: '#ffac5c', soyuq: '#8fc0ff' }[tone]; if (!to) return;
  const c = new THREE.Color(to);
  for (const k of KEYS) { k.sunC.lerp(c, 0.2); k.hs.lerp(c, 0.12); k.hg.lerp(c, 0.08); }
  fill.color.lerp(c, 0.2); _lampOn.lerp(c, 0.14);
  for (const l of lampLights) l.color.lerp(c, 0.22);
  applyTime(daylight.min);
}

/* ---------------- pəncərədən görünən şəhər: bir paylaşılan tekstura, hər pəncərə öz hissəsini göstərir ---------------- */
export const SKY_X0 = -24, SKY_X1 = 24, SKY_Y0 = 0.6, SKY_Y1 = 4.0;
const SKY_W = 3072, SKY_H = 448, SX = SKY_W / (SKY_X1 - SKY_X0), SY = SKY_H / (SKY_Y1 - SKY_Y0);
const skyCanvas = document.createElement('canvas'); skyCanvas.width = SKY_W; skyCanvas.height = SKY_H;
const skyCtx = skyCanvas.getContext('2d');
export const skyTex = new THREE.CanvasTexture(skyCanvas); skyTex.colorSpace = THREE.SRGBColorSpace; skyTex.anisotropy = 4;
export const skyMat = new THREE.MeshBasicMaterial({ map: skyTex, toneMapped: false });
const rng = seed => { let s = seed; return () => (s = s * 16807 % 2147483647) / 2147483647; };
// bina silueti (bir dəfə hesablanır): [x, eni, hündürlüyü, qat]
const SKYLINE = (() => {
  const R = rng(77), out = [];
  for (const [layer, minW, maxW, minH, maxH] of [[0, 1.6, 3.2, 1.4, 3.2], [1, 1.2, 2.6, 0.9, 2.5], [2, 1.0, 2.2, 0.5, 1.7]]) {
    let x = SKY_X0 - R() * 2;
    while (x < SKY_X1) { const w = minW + R() * (maxW - minW), h = minH + R() * (maxH - minH); out.push({ x, w, h, layer, lit: R(), seed: R() }); x += w + R() * 0.25; }
  }
  return out;
})();
const mix = (a, b, t) => a.clone().lerp(b, t);
function drawSky() {
  const g = skyCtx, top = S.top, hor = S.hor, n = S.night;
  g.setTransform(1, 0, 0, 1, 0, 0);
  const grd = g.createLinearGradient(0, 0, 0, SKY_H); grd.addColorStop(0, '#' + top.getHexString()); grd.addColorStop(0.75, '#' + hor.getHexString()); grd.addColorStop(1, '#' + hor.getHexString());
  g.fillStyle = grd; g.fillRect(0, 0, SKY_W, SKY_H);
  g.setTransform(SX, 0, 0, SY, -SKY_X0 * SX, SKY_H); g.scale(1, -1); // dünya vahidləri: x (-24..24), y (0.6 üstü), y yuxarı
  if (n > 0.3) { // ulduzlar və ay
    const R = rng(5); g.fillStyle = `rgba(255,250,235,${(n - 0.3) * 0.9})`;
    for (let i = 0; i < 70; i++) g.fillRect(SKY_X0 + R() * 48, 1.4 + R() * 2.5, 0.04, 0.04);
    g.fillStyle = `rgba(245,240,220,${n})`; g.beginPath(); g.arc(-7.5, 3.1, 0.22, 0, 7); g.fill();
  }
  // batan/doğan günəşin ətrafı
  const glow = Math.max(0, 1 - Math.abs(n - 0.4) * 3) * 0.55;
  if (glow > 0.02) { const rg = g.createRadialGradient(-14, 0.7, 0, -14, 0.7, 7); rg.addColorStop(0, `rgba(255,180,110,${glow})`); rg.addColorStop(1, 'rgba(255,180,110,0)'); g.fillStyle = rg; g.fillRect(SKY_X0, 0, 48, 4); }
  const dayHaze = new THREE.Color('#9aa7b2'), nightDark = new THREE.Color('#0b101c');
  for (const b of SKYLINE) {
    const depth = 1 - b.layer / 2; // 0 yaxın, 1 uzaq
    const base = mix(dayHaze, nightDark, n * 0.88).lerp(hor, 0.18 + depth * 0.5 * (1 - n * 0.6)).multiplyScalar(0.62 + b.layer * 0.16);
    g.fillStyle = '#' + base.getHexString(); g.fillRect(b.x, 0, b.w, b.h);
    if (n > 0.25 && b.lit > 0.35) { // yanan pəncərələr
      const R = rng(Math.floor(b.seed * 1e6) + 3); g.fillStyle = `rgba(255,214,140,${Math.min(1, (n - 0.25) * 1.3) * (b.layer === 2 ? 0.55 : 0.85)})`;
      for (let yy = 0.25; yy < b.h - 0.15; yy += 0.3) for (let xx = 0.18; xx < b.w - 0.2; xx += 0.32) if (R() < 0.38) g.fillRect(b.x + xx, yy, 0.12, 0.14);
    }
  }
  skyTex.needsUpdate = true;
}
applyTime(daylight.min);

/* ---------------- materiallar: vahid yumşaq toon üslub ---------------- */
// Yumşaq illüstrasiya kölgəsi: sərt 3 pillə əvəzinə hamar eniş. PCFSoft kölgə belə görünür;
// ən tünd yer oxunaqlı qalır. Xətti süzgəc pillələri bir-birinə qatır. Hamı eyni xəritəni bölüşür.
export const toonGrad = (() => {
  const n = 24, data = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1), s = t * t * (3 - 2 * t);
    data[i] = Math.round(96 + s * 159);
  }
  const t = new THREE.DataTexture(data, n, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
})();
// Rəngi vertexlərə bişirilmiş birləşmiş mesh-lər üçün tək paylaşılan material (cute.js və office.js)
export const vcMat = new THREE.MeshToonMaterial({ color: '#ffffff', gradientMap: toonGrad, vertexColors: true });
const matCache = new Map();
export function M(color, o = {}) {
  const k = [color, o.o, o.e, o.ei, o.map?.uuid, o.side, o.name].join('|');
  let m = matCache.get(k);
  if (!m) {
    m = new THREE.MeshToonMaterial({
      color, gradientMap: toonGrad, map: o.map || null,
      transparent: o.o != null, opacity: o.o ?? 1, depthWrite: o.o == null || o.o > 0.6,
      emissive: o.e || '#000000', emissiveIntensity: o.ei ?? 1, side: o.side ?? THREE.FrontSide,
    });
    if (o.name) m.name = o.name;
    matCache.set(k, m);
  }
  return m;
}
// Standard/Phong materialı eyni xassələrlə paylaşılan toon-a çevirir (Kenney .glb üçün). Ad (name) saxlanır: K() onunla seçir.
const toonMap = new Map();
export function toonify(src) {
  if (!src) return src;
  if (src.isMeshToonMaterial) return src;
  let t = toonMap.get(src); if (t) return t;
  const key = [src.name, src.color?.getHexString(), src.map?.uuid, src.transparent, src.opacity, src.side, src.emissive?.getHexString(), src.vertexColors].join('|');
  t = toonMap.get(key);
  if (!t) {
    t = new THREE.MeshToonMaterial({
      color: src.color ? src.color.clone() : new THREE.Color('#ffffff'), map: src.map || null, gradientMap: toonGrad,
      vertexColors: !!src.vertexColors, transparent: src.transparent, opacity: src.opacity, side: src.side,
      alphaTest: src.alphaTest || 0, emissive: src.emissive ? src.emissive.clone() : new THREE.Color('#000000'), emissiveMap: src.emissiveMap || null,
    });
    t.name = src.name || ''; toonMap.set(key, t);
  }
  toonMap.set(src, t); return t;
}

/* ---------------- geometriya keşi ---------------- */
const geoCache = new Map();
const cached = (k, make) => { let g = geoCache.get(k); if (!g) { g = make(); geoCache.set(k, g); } return g; };
export const geo = cached;
export function RB(w, h, d, r = 0.02) {
  r = Math.min(r, Math.min(w, h, d) / 2 - 0.001);
  return cached(`rb|${w}|${h}|${d}|${r.toFixed(3)}`, () => r > 0.006 ? new RoundedBoxGeometry(w, h, d, 2, r) : new THREE.BoxGeometry(w, h, d));
}
export const boxGeo = (w, h, d) => cached(`bx|${w}|${h}|${d}`, () => new THREE.BoxGeometry(w, h, d));
export const cylGeo = (rt, rb, h, seg = 18) => cached(`cy|${rt}|${rb}|${h}|${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg));
export const sphGeo = (r, seg = 14, seg2 = Math.max(8, seg * 0.7 | 0)) => cached(`sp|${r}|${seg}|${seg2}`, () => new THREE.SphereGeometry(r, seg, seg2));
export function box(p, w, h, d, mat, x, y, z, r = 0.02, shadow = true) {
  const m = new THREE.Mesh(RB(w, h, d, r), typeof mat === 'string' ? M(mat) : mat);
  m.position.set(x, y, z);
  if (shadow) { m.castShadow = true; m.receiveShadow = true; }
  p.add(m); return m;
}
export function cyl(p, rt, rb, h, mat, x, y, z, seg = 18, shadow = true) {
  const m = new THREE.Mesh(cylGeo(rt, rb, h, seg), typeof mat === 'string' ? M(mat) : mat);
  m.position.set(x, y, z);
  if (shadow) { m.castShadow = true; m.receiveShadow = true; }
  p.add(m); return m;
}
export function sph(p, r, mat, x, y, z, seg = 14) {
  const m = new THREE.Mesh(sphGeo(r, seg), typeof mat === 'string' ? M(mat) : mat);
  m.position.set(x, y, z); m.castShadow = true; p.add(m); return m;
}
export function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  t.userData = { canvas: c, ctx: g }; return t;
}
export function basicPlane(w, h, tex, transparent = false) {
  return new THREE.Mesh(cached(`pl|${w}|${h}`, () => new THREE.PlaneGeometry(w, h)), new THREE.MeshBasicMaterial({ map: tex, transparent, toneMapped: false }));
}

// Kanvasda istifadə olunan şriftlər (CSS ilə eyni).
export const FONT = '"IBM Plex Sans", system-ui, sans-serif';
export const MONO = '"IBM Plex Mono", ui-monospace, Menlo, monospace';

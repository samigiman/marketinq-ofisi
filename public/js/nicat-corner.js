// Nicatın (SEO) guşəsi. Səviyyə 2: L-şəkilli masa, üç monitor, xəritəli mantar lövhə, rəf, xalça və əşyalar.
// Parçalar qrupdur: sonrakı səviyyə əlavə edib çıxara bilər (setNicatLevel). Həndəsə prosedurdur, ödənişli model yoxdur.
// Divar qərb tərəfdədir (x ≈ -20). İşçi şərqdə oturub qərbə baxır. Kameradan baxanda şimal sağdadır:
// rəf və siyirmələr orada, xəritə və lampa isə cənubda (solda) qalır. Mətbəx cənubda, kanban şimaldadır.
import { THREE, scene, canvasTex, basicPlane, FONT } from './kit.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const WALL = -19.96;
const ZC = 5.38;
const DEPTH = 0.70;
const LEN = 1.70;
const TOP = 0.74;
const DX = WALL + DEPTH / 2 + 0.02;
const FRONT = DX + DEPTH / 2;
export const NICAT_SEAT = { x: FRONT + 0.50, z: ZC, rot: -Math.PI / 2, drop: 0.46 - 0.735 };

const LEVELS = {
  1: ['desk', 'monitor-a', 'keyboard', 'chair', 'plant', 'rug'],
  2: ['desk', 'return', 'monitor-a', 'monitor-b', 'monitor-c', 'keyboard', 'mouse', 'lamp', 'mug', 'globe', 'duck', 'books', 'plant', 'cork', 'shelf', 'rug', 'chair'],
};

const mats = new Map();
function PBR(color, rough = 0.62, metal = 0, map = null, emissive = null, ei = 1) {
  const k = [color, rough, metal, map?.uuid || '', emissive || '', ei].join('|');
  let m = mats.get(k);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color, roughness: rough, metalness: metal, map,
      emissive: emissive || '#000000', emissiveIntensity: emissive ? ei : 0,
    });
    if (map) map.colorSpace = THREE.SRGBColorSpace;
    mats.set(k, m);
  }
  return m;
}
const woodTex = canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = '#c4925c'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 36) {
    const l = (y / 36) % 2 ? 0.08 : 0;
    g.fillStyle = `rgba(90,52,24,${0.08 + l})`; g.fillRect(0, y, w, 36);
    g.strokeStyle = 'rgba(255,236,210,.18)'; g.beginPath(); g.moveTo(0, y + 8); g.bezierCurveTo(w * 0.3, y + 4, w * 0.6, y + 16, w, y + 6); g.stroke();
    g.strokeStyle = 'rgba(70,40,18,.12)'; g.beginPath(); g.moveTo(0, y + 22); g.bezierCurveTo(w * 0.4, y + 28, w * 0.7, y + 18, w, y + 26); g.stroke();
  }
});
woodTex.wrapS = woodTex.wrapT = THREE.RepeatWrapping;
const rugTex = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#6e8f62'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 1800; i++) {
    const v = 90 + ((i * 17) % 70);
    g.fillStyle = `rgba(${v - 20},${v + 10},${v - 30},.35)`;
    g.fillRect((i * 47) % w, (i * 29) % h, 2, 3);
  }
  g.strokeStyle = 'rgba(255,248,230,.28)'; g.lineWidth = 10; g.strokeRect(14, 14, w - 28, h - 28);
});
const WOOD = PBR('#ffffff', 0.58, 0.02, woodTex);
const WOOD_D = PBR('#8a5a32', 0.7, 0.02);
const IRON = PBR('#2a2e32', 0.38, 0.55);
const BLACK = PBR('#1c2126', 0.45, 0.08);
const CLOTH = PBR('#20262c', 0.82, 0);
const CORK = PBR('#c6a36a', 0.9, 0);
const LEAF = PBR('#3e7a45', 0.72, 0);
const POT = PBR('#d7c3a4', 0.78, 0);
const YELLOW = PBR('#f2c84b', 0.42, 0);
const CERAMIC = PBR('#f4f1ea', 0.35, 0.02);
const RUG = PBR('#ffffff', 0.96, 0, rugTex);

const geo = new Map();
const G = (k, make) => { let g = geo.get(k); if (!g) { g = make(); geo.set(k, g); } return g; };
const boxG = (w, h, d) => G(`b${w}|${h}|${d}`, () => new THREE.BoxGeometry(w, h, d));
const rndG = (w, h, d, r = 0.02) => G(`r${w}|${h}|${d}|${r}`, () => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001)));
const cylG = (rt, rb, h, s = 16) => G(`c${rt}|${rb}|${h}|${s}`, () => new THREE.CylinderGeometry(rt, rb, h, s));
const sphG = (r, s = 16) => G(`s${r}|${s}`, () => new THREE.SphereGeometry(r, s, Math.max(8, s - 4)));

function put(parent, geometry, material, x, y, z, rot = null) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  if (rot) m.rotation.set(rot[0] || 0, rot[1] || 0, rot[2] || 0);
  m.castShadow = true; m.receiveShadow = true;
  parent.add(m); return m;
}

const pieces = new Map();
const root = new THREE.Group();
root.name = 'nicat-corner';
root.userData.dyn = true;
root.visible = false;

function piece(name) {
  const g = new THREE.Group(); g.name = 'nicat-' + name; root.add(g); pieces.set(name, g); return g;
}

/* ---------- ekranlar: tünd mavi sıralama və xətt qrafiki ---------- */
function chartHeader(g, w, title) {
  g.fillStyle = '#13233a'; g.fillRect(0, 0, w, 46);
  g.fillStyle = '#8eb4d4'; g.fillRect(16, 16, 10, 10);
  g.fillStyle = '#e8eef8'; g.font = `600 22px ${FONT}`; g.fillText(title, 36, 31);
  g.fillStyle = '#7d93ad'; g.font = `500 14px ${FONT}`; g.fillText('canlı', w - 70, 30);
}
function drawRank(g, w, h) {
  g.fillStyle = '#0e1b30'; g.fillRect(0, 0, w, h); chartHeader(g, w, 'Sıra');
  const rows = [['mebel mağaza', '4', '+2'], ['çatdırılma', '7', '+1'], ['klinika bakı', '11', '0'], ['yay endirimi', '6', '+3'], ['onlayn mağaza', '9', '-1']];
  rows.forEach((row, i) => {
    const y = 62 + i * 52;
    g.fillStyle = i % 2 ? '#12243c' : '#0f2036'; g.fillRect(14, y, w - 28, 46);
    g.fillStyle = '#d5e2f2'; g.font = `500 18px ${FONT}`; g.fillText(row[0], 28, y + 29);
    g.fillStyle = '#7ee0a8'; g.font = `700 20px ${FONT}`; g.textAlign = 'right'; g.fillText(row[1], w - 78, y + 30);
    g.fillStyle = row[2].startsWith('-') ? '#f0a0a0' : '#9ad7b0'; g.font = `600 14px ${FONT}`; g.fillText(row[2], w - 28, y + 29);
    g.textAlign = 'left';
  });
}
function drawLine(g, w, h) {
  g.fillStyle = '#0e1b30'; g.fillRect(0, 0, w, h); chartHeader(g, w, 'Görünürlük');
  const left = 36, right = w - 24, top = 70, bottom = h - 36;
  g.strokeStyle = 'rgba(150,180,210,.18)'; g.lineWidth = 1;
  for (let i = 0; i < 5; i++) { const y = top + (bottom - top) * i / 4; g.beginPath(); g.moveTo(left, y); g.lineTo(right, y); g.stroke(); }
  const pts = [0.72, 0.64, 0.58, 0.66, 0.5, 0.42, 0.46, 0.34, 0.28, 0.22, 0.18, 0.12];
  const xy = pts.map((p, i) => [left + (right - left) * i / (pts.length - 1), top + (bottom - top) * p]);
  g.beginPath(); xy.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.lineTo(right, bottom); g.lineTo(left, bottom); g.closePath();
  g.fillStyle = 'rgba(80,210,140,.18)'; g.fill();
  g.beginPath(); xy.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.strokeStyle = '#3ddc97'; g.lineWidth = 3; g.stroke();
}
function drawPages(g, w, h) {
  g.fillStyle = '#0e1b30'; g.fillRect(0, 0, w, h); chartHeader(g, w, 'Səhifələr');
  const rows = [['/', 0.92], ['/kataloq', 0.74], ['/blog', 0.61], ['/çatdırılma', 0.48], ['/klinika', 0.33]];
  rows.forEach((row, i) => {
    const y = 68 + i * 50;
    g.fillStyle = '#d5e2f2'; g.font = `500 16px ${FONT}`; g.fillText(row[0], 24, y + 14);
    g.fillStyle = '#17304c'; g.fillRect(24, y + 22, w - 90, 10);
    g.fillStyle = '#3ddc97'; g.fillRect(24, y + 22, (w - 90) * row[1], 10);
    g.fillStyle = '#9ad7b0'; g.font = `600 14px ${FONT}`; g.textAlign = 'right'; g.fillText(String(Math.round(row[1] * 100)), w - 22, y + 32); g.textAlign = 'left';
  });
}
const CHARTS = [
  ['monitor-a', drawRank],
  ['monitor-b', drawLine],
  ['monitor-c', drawPages],
];
const screens = CHARTS.map(([, draw]) => {
  const tex = canvasTex(640, 360, draw);
  return { tex, ctx: tex.userData.ctx, draw, w: 640, h: 360 };
});
function paintScreens(on) {
  for (const s of screens) {
    if (on) s.draw(s.ctx, s.w, s.h);
    else { s.ctx.fillStyle = '#070b12'; s.ctx.fillRect(0, 0, s.w, s.h); }
    s.tex.needsUpdate = true;
  }
}

function monitor(name, x, z, yaw, w, tex) {
  const g = piece(name); g.position.set(x, TOP, z); g.rotation.y = yaw;
  put(g, rndG(w, w * 0.62, 0.035, 0.012), BLACK, 0, 0.42, 0);
  const face = basicPlane(w - 0.045, w * 0.62 - 0.05, tex);
  face.position.set(0, 0.42, 0.02); g.add(face);
  put(g, boxG(0.045, 0.16, 0.04), IRON, 0, 0.16, -0.01);
  put(g, rndG(0.16, 0.018, 0.1, 0.006), IRON, 0, 0.07, 0);
  return face;
}

function buildDesk() {
  const g = piece('desk');
  put(g, rndG(DEPTH, 0.05, LEN, 0.012), WOOD, DX, TOP, ZC);
  // diz boşluğu ortada qalır; ayaqlar cənub ucdadır. Siyirmələr şimal qanadındadır (səviyyə 2).
  for (const x of [DX - DEPTH / 2 + 0.08, DX + DEPTH / 2 - 0.08]) {
    put(g, boxG(0.06, 0.68, 0.06), WOOD_D, x, 0.36, ZC + LEN / 2 - 0.08);
    put(g, boxG(0.06, 0.68, 0.06), WOOD_D, x, 0.36, ZC - LEN / 2 + 0.08);
  }
}
function buildReturn() {
  const g = piece('return');
  const z = ZC - LEN / 2 + 0.26;
  const x = FRONT + 0.2;
  put(g, rndG(0.46, 0.05, 0.5, 0.01), WOOD, x, TOP, z);
  put(g, rndG(0.42, 0.68, 0.46, 0.012), WOOD_D, x, 0.36, z);
  for (const y of [0.24, 0.42, 0.58]) put(g, boxG(0.16, 0.012, 0.012), IRON, x, y, z + 0.24);
}

function buildScreens() {
  const back = DX - 0.08;
  const faces = [
    monitor('monitor-a', back, ZC + 0.4, Math.PI / 2 + 0.2, 0.44, screens[0].tex),
    monitor('monitor-b', back - 0.02, ZC - 0.06, Math.PI / 2, 0.5, screens[1].tex),
    monitor('monitor-c', back + 0.02, ZC - 0.36, Math.PI / 2 - 0.08, 0.42, screens[2].tex),
  ];
  return faces;
}

function buildKeyboard() {
  const g = piece('keyboard');
  const tex = canvasTex(256, 96, (c, w, h) => {
    c.fillStyle = '#1a1e22'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#3a4148';
    for (let row = 0; row < 4; row++) for (let col = 0; col < 13; col++) c.fillRect(8 + col * 18, 8 + row * 20, 15, 14);
  });
  const keys = PBR('#ffffff', 0.5, 0.05, tex);
  put(g, rndG(0.16, 0.02, 0.44, 0.008), keys, DX + 0.14, TOP + 0.02, ZC - 0.05);
}
function buildMouse() {
  const g = piece('mouse');
  put(g, rndG(0.06, 0.02, 0.1, 0.012), BLACK, DX + 0.16, TOP + 0.02, ZC - 0.32);
}

function buildLamp() {
  const g = piece('lamp');
  const x = DX - 0.1, z = ZC + 0.5;
  put(g, cylG(0.07, 0.08, 0.02, 16), IRON, x, TOP + 0.02, z);
  put(g, cylG(0.012, 0.012, 0.28, 8), IRON, x, TOP + 0.17, z);
  const arm = put(g, cylG(0.01, 0.01, 0.22, 8), IRON, x + 0.08, TOP + 0.3, z);
  arm.rotation.z = Math.PI / 2.4;
  const shadeMat = new THREE.MeshStandardMaterial({ color: '#1a1c1e', roughness: 0.45, metalness: 0.25, emissive: '#ffb060', emissiveIntensity: 0.9, side: THREE.DoubleSide });
  const shade = put(g, G('shade', () => new THREE.CylinderGeometry(0.045, 0.09, 0.1, 16, 1, true)), shadeMat, x + 0.16, TOP + 0.34, z);
  shade.rotation.z = 0.5;
  put(g, sphG(0.03, 10), PBR('#ffd2a0', 0.4, 0, null, '#ffc27a', 1.4), x + 0.16, TOP + 0.3, z);
  const light = new THREE.PointLight('#ffb56a', 0, 3.1, 2);
  light.position.set(x + 0.16, TOP + 0.28, z);
  scene.add(light);
  return light;
}

function buildMug() {
  const g = piece('mug');
  put(g, cylG(0.04, 0.038, 0.07, 16), CERAMIC, DX + 0.2, TOP + 0.05, ZC + 0.02);
  const handle = put(g, G('handle', () => new THREE.TorusGeometry(0.022, 0.006, 8, 14, Math.PI)), CERAMIC, DX + 0.24, TOP + 0.05, ZC + 0.02);
  handle.rotation.y = Math.PI / 2;
  put(g, cylG(0.03, 0.03, 0.008, 12), PBR('#3a2418', 0.4, 0), DX + 0.2, TOP + 0.082, ZC + 0.02);
}
function buildGlobe() {
  const g = piece('globe');
  const x = FRONT - 0.12, z = ZC + 0.72;
  const tex = canvasTex(512, 256, (c, w, h) => {
    c.fillStyle = '#3d7ea8'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#7faf6a';
    const blob = (x0, y0, rx, ry) => { c.beginPath(); c.ellipse(x0, y0, rx, ry, 0, 0, 7); c.fill(); };
    blob(120, 90, 70, 48); blob(200, 120, 50, 36); blob(300, 80, 64, 40); blob(380, 140, 46, 30); blob(80, 170, 40, 22);
    c.strokeStyle = 'rgba(255,255,255,.25)'; c.lineWidth = 1;
    for (let i = 1; i < 4; i++) { c.beginPath(); c.moveTo(0, h * i / 4); c.lineTo(w, h * i / 4); c.stroke(); }
  });
  put(g, sphG(0.09, 24), PBR('#ffffff', 0.45, 0.05, tex), x, TOP + 0.2, z);
  put(g, cylG(0.012, 0.012, 0.08, 8), IRON, x, TOP + 0.08, z);
  put(g, cylG(0.05, 0.06, 0.02, 12), IRON, x, TOP + 0.03, z);
  const ring = put(g, G('meridian', () => new THREE.TorusGeometry(0.095, 0.005, 6, 24)), IRON, x, TOP + 0.2, z);
  ring.rotation.x = Math.PI / 2;
}
function buildDuck() {
  const g = piece('duck');
  const x = DX + 0.22, z = ZC + 0.55;
  const body = put(g, sphG(0.062, 14), YELLOW, x, TOP + 0.055, z);
  body.scale.set(1.2, 0.82, 1);
  put(g, sphG(0.034, 12), YELLOW, x + 0.035, TOP + 0.09, z);
  const beak = put(g, G('beak', () => new THREE.ConeGeometry(0.012, 0.04, 8)), PBR('#e8842a', 0.5, 0), x + 0.055, TOP + 0.07, z);
  beak.rotation.z = -Math.PI / 2;
  put(g, sphG(0.006, 8), BLACK, x + 0.038, TOP + 0.082, z + 0.012);
}
function buildBooks() {
  const g = piece('books');
  const cols = ['#2f6d4f', '#f4f0e6', '#8d4d32'];
  cols.forEach((c, i) => {
    const b = put(g, rndG(0.18, 0.035, 0.24, 0.004), PBR(c, 0.8, 0), DX + 0.02, TOP + 0.03 + i * 0.038, ZC + 0.68);
    b.rotation.y = (i - 1) * 0.08;
  });
}
function buildPlant(x, z, s, parent) {
  put(parent, cylG(0.09 * s, 0.07 * s, 0.12 * s, 12), POT, x, 0.06 * s, z);
  put(parent, cylG(0.095 * s, 0.095 * s, 0.02 * s, 12), PBR('#c9b394', 0.7, 0), x, 0.12 * s, z);
  put(parent, cylG(0.012 * s, 0.016 * s, 0.22 * s, 6), PBR('#5c4632', 0.7, 0), x, 0.22 * s, z);
  [[0.05, 0.28, 0], [-0.04, 0.24, 0.04], [0.02, 0.32, -0.04], [0, 0.36, 0.02]].forEach(([dx, y, dz], i) => {
    const leaf = put(parent, sphG(0.07 * s, 10), i % 2 ? PBR('#2f6a3c', 0.7, 0) : LEAF, x + dx * s, y * s, z + dz * s);
    leaf.scale.set(1, 0.7, 1);
  });
}
function buildFloorPlant() {
  const g = piece('plant');
  buildPlant(FRONT + 0.15, ZC + LEN / 2 + 0.22, 1, g);
}

const PINS = [
  { u: 0.28, v: 0.62, color: '#2a9d8f' },
  { u: 0.46, v: 0.4, color: '#e23d3d' },
  { u: 0.68, v: 0.5, color: '#e23d3d' },
  { u: 0.58, v: 0.74, color: '#e2b23a' },
];
function drawMap(g, w, h) {
  g.fillStyle = '#e6d3b0'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#8eb6cc';
  g.beginPath(); g.moveTo(0, h * 0.15); g.bezierCurveTo(w * 0.2, h * 0.05, w * 0.15, h * 0.45, 0, h * 0.5); g.fill();
  g.beginPath(); g.moveTo(w, h * 0.72); g.bezierCurveTo(w * 0.7, h * 0.6, w * 0.85, h * 0.95, w, h); g.lineTo(w, h * 0.72); g.fill();
  g.fillStyle = '#c9d5b4'; g.fillRect(w * 0.33, h * 0.22, w * 0.16, h * 0.12);
  g.strokeStyle = 'rgba(255,250,240,.7)'; g.lineWidth = 3;
  for (let i = 1; i < 8; i++) { g.beginPath(); g.moveTo(w * i / 8, 0); g.lineTo(w * i / 8, h); g.stroke(); g.beginPath(); g.moveTo(0, h * i / 7); g.lineTo(w, h * i / 7); g.stroke(); }
  g.strokeStyle = 'rgba(90,70,40,.18)'; g.lineWidth = 6;
  for (let i = 1; i < 8; i += 2) { g.beginPath(); g.moveTo(w * i / 8, 0); g.lineTo(w * i / 8, h); g.stroke(); }
  g.strokeStyle = '#d64545'; g.lineWidth = 5; g.lineJoin = 'round'; g.beginPath();
  PINS.forEach((p, i) => { const x = p.u * w, y = (1 - p.v) * h; if (i) g.lineTo(x, y); else g.moveTo(x, y); });
  g.stroke();
}
function buildCork() {
  const g = piece('cork');
  const W = 1.28, H = 0.86;
  g.position.set(WALL + 0.03, 1.7, ZC + 0.58);
  g.rotation.y = Math.PI / 2;
  put(g, rndG(W + 0.08, H + 0.08, 0.04, 0.01), WOOD_D, 0, 0, 0);
  put(g, boxG(W, H, 0.02), CORK, 0, 0, 0.02);
  const map = canvasTex(768, 520, drawMap);
  const plane = basicPlane(W - 0.08, H - 0.16, map);
  plane.position.set(0, 0.02, 0.035); g.add(plane);
  for (const p of PINS) {
    const head = put(g, sphG(0.018, 10), PBR(p.color, 0.4, 0.1), (p.u - 0.5) * (W - 0.08), (p.v - 0.5) * (H - 0.16) + 0.02, 0.05);
    head.scale.set(1, 1, 0.45);
  }
  const note = (x, y, ww, hh, color, text) => {
    const tex = canvasTex(256, 180, (c, w, h) => {
      c.fillStyle = color; c.fillRect(0, 0, w, h);
      c.fillStyle = '#3c3428'; c.font = `600 36px ${FONT}`; c.fillText(text, 24, 70);
      c.strokeStyle = '#5d8f6a'; c.lineWidth = 8; c.beginPath(); c.moveTo(30, 130); c.lineTo(70, 100); c.lineTo(120, 120); c.lineTo(200, 70); c.stroke();
    });
    const m = put(g, boxG(ww, hh, 0.008), PBR('#ffffff', 0.85, 0, tex), x, y, 0.05);
    m.rotation.z = x > 0 ? -0.04 : 0.06;
  };
  note(0.4, 0.22, 0.18, 0.16, '#f6de6b', 'keçid');
  note(0.42, -0.18, 0.2, 0.16, '#f7f4ee', 'meta');
}
function buildShelf() {
  const g = piece('shelf');
  const z = ZC - LEN / 2 - 0.52;
  const x = WALL + 0.18;
  g.position.set(x, 0, z);
  // açıq üz otağa (+x) baxır: arxa panel, iki yan, rəflər
  put(g, boxG(0.04, 1.18, 0.48), WOOD_D, -0.12, 0.62, 0);
  put(g, boxG(0.28, 1.18, 0.035), WOOD_D, 0.02, 0.62, -0.22);
  put(g, boxG(0.28, 1.18, 0.035), WOOD_D, 0.02, 0.62, 0.22);
  for (const y of [0.08, 0.42, 0.74, 1.06]) put(g, boxG(0.26, 0.028, 0.44), WOOD, 0.04, y, 0);
  const cols = ['#2f6d4f', '#34557a', '#f4f0e6', '#8d4d32', '#d8c39a', '#1f5f4a'];
  for (let row = 0; row < 3; row++) for (let i = 0; i < 4; i++) {
    put(g, boxG(0.045, 0.2, 0.1), PBR(cols[(row * 2 + i) % cols.length], 0.75, 0), 0.08, [0.54, 0.86, 1.16][row], -0.15 + i * 0.1);
  }
  const py = 1.14;
  put(g, cylG(0.04, 0.032, 0.05, 10), POT, 0.06, py, 0.1);
  put(g, sphG(0.04, 10), LEAF, 0.06, py + 0.055, 0.1);
  put(g, sphG(0.03, 8), PBR('#2f6a3c', 0.7, 0), 0.09, py + 0.07, 0.08);
}

function buildRug() {
  const g = piece('rug');
  const m = put(g, boxG(2.05, 0.015, 2.2), RUG, (WALL + NICAT_SEAT.x) / 2 + 0.15, 0.01, ZC);
  m.receiveShadow = true; m.castShadow = false;
}
function buildChair() {
  const g = new THREE.Group();
  g.name = 'nicat-chair';
  g.position.set(NICAT_SEAT.x, 0, NICAT_SEAT.z);
  g.rotation.y = NICAT_SEAT.rot;
  g.visible = false;
  put(g, rndG(0.48, 0.08, 0.46, 0.03), CLOTH, 0, 0.42, 0.02);
  put(g, rndG(0.46, 0.5, 0.07, 0.03), CLOTH, 0, 0.74, -0.2);
  put(g, cylG(0.035, 0.04, 0.28, 10), IRON, 0, 0.24, 0);
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2;
    const spoke = put(g, boxG(0.28, 0.025, 0.04), IRON, Math.sin(a) * 0.12, 0.08, Math.cos(a) * 0.12);
    spoke.rotation.y = -a;
    put(g, sphG(0.028, 8), BLACK, Math.sin(a) * 0.24, 0.04, Math.cos(a) * 0.24);
  }
  for (const s of [-1, 1]) put(g, rndG(0.06, 0.03, 0.22, 0.012), BLACK, s * 0.24, 0.5, 0.02);
  return g;
}

const screenFaces = [];
let lampLight = null;
export function mountNicatCorner(parent) {
  parent.add(root);
  buildDesk();
  buildReturn();
  screenFaces.push(...buildScreens());
  buildKeyboard();
  buildMouse();
  lampLight = buildLamp();
  buildMug();
  buildGlobe();
  buildDuck();
  buildBooks();
  buildFloorPlant();
  buildCork();
  buildShelf();
  buildRug();
  const chair = buildChair();
  parent.add(chair);
  setNicatLevel(2);
  paintScreens(false);
  const north = ZC - LEN / 2, south = ZC + LEN / 2;
  return {
    group: root,
    chair,
    screens: screenFaces,
    blocks: [
      [WALL, north - 0.02, FRONT + 0.02, south + 0.02],
      [FRONT, north, FRONT + 0.48, north + 0.52],
      [WALL, north - 0.78, WALL + 0.4, north - 0.26],
    ],
    on() { paintScreens(true); },
    off() { paintScreens(false); },
  };
}

export let nicatLevel = 2;
export function setNicatLevel(level) {
  const allow = new Set(LEVELS[level] || LEVELS[2]);
  nicatLevel = LEVELS[level] ? level : 2;
  for (const [name, obj] of pieces) obj.visible = allow.has(name);
  if (lampLight) lampLight.intensity = root.visible && pieces.get('lamp')?.visible ? 11 : 0;
}

export function updateNicatCorner() {
  if (!lampLight) return;
  lampLight.intensity = root.visible && pieces.get('lamp')?.visible ? 11 : 0;
}

// Yaxın kadr: çiyin üstündən monitorlara və divardakı xəritəyə. Məsafə OrbitControls minimumundan aşağı düşməsin deyə çağıran minDistance-i açır.
export function nicatFocusPose() {
  const s = NICAT_SEAT;
  const target = new THREE.Vector3(s.x - 0.52, 0.92, s.z - 0.04);
  const position = new THREE.Vector3(s.x + 0.92, 1.34, s.z + 0.9);
  return { position, target };
}

// Kampus: ofis binasının çölündə tikinti sahələri və işçilərin tikdiyi məkanlar («Öz dünyası», world.mjs).
// Binanın çölü görünüşünün (building.js → 'building-exterior' qrupu) içinə qoşulur: o görünüşdə görünür, ofisin özünə toxunmur.
// Ucuz çəkilir: torpaq, yollar, sahələr və ağaclar bir mesh-dir; hər hazır bina bir mesh-dir (bütün hissələr vertex rəngi ilə
// birləşir, vcMat). Tikinti zamanı müvəqqəti üç mesh (iskələ, divarlar, dam) olur, bitəndə yenə bir mesh-ə yığılır.
// Kölgə salmırlar: günəşin kölgə kamerası ±32-dir, kampus ondan kənardadır; bunun əvəzinə hər binanın altında tünd kontakt lövhə var.
import { THREE, scene, REDUCED, vcMat, RB } from './kit.js';
import './building.js'; // 'building-exterior' qrupu əvvəl yaranmalıdır
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { PLOTS, SIZES, PALETTES, typeOf, plotOf } from '../world-catalog.js';
import { officeText as l, officeLocale } from './locale.js';
import { seeded, hash } from './util.js';

const GY = -0.44; // sahələrin üst səthi (ofisin küçəsi -0.35, torpağı -0.445)
const FH = 3.0; // mərtəbə hündürlüyü
const RECESS = 1.5; // birinci mərtəbənin önü açıqdır (vitrin/veranda): mebel çöldən görünür
const C = {
  ground: '#aeb09b', path: '#ada8a0', curb: '#e2d5c2', pad: '#b8ad98', plinth: '#c2b8aa', contact: '#8f897e', pane: '#688088',
  metal: '#38403e', wood: '#b48a5e', woodDark: '#8a6748', leaf: '#5e765f', leaf2: '#6f8a62', leaf3: '#7f9a6b', trunk: '#7a5f48',
  stake: '#efe6d6', survey: '#d98b3a', water: '#8fb3bf', lamp: '#f3dfb0', screen: '#2c3433', paper: '#f1ebe0', lawn: '#8fa27f',
};

/* ---------------- birləşdirmə köməkçiləri (cute.js bake() üsulu) ---------------- */
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
const plainBox = new THREE.BoxGeometry(1, 1, 1);
const cylCache = new Map(), sphCache = new Map();
const cylG = (seg = 12) => { let g = cylCache.get(seg); if (!g) cylCache.set(seg, (g = new THREE.CylinderGeometry(1, 1, 1, seg))); return g; };
const coneG = new THREE.ConeGeometry(1, 1, 12);
const sphG = (seg = 10) => { let g = sphCache.get(seg); if (!g) sphCache.set(seg, (g = new THREE.SphereGeometry(1, seg, Math.max(6, seg * 0.7 | 0)))); return g; };
function put(list, g, color, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
  _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz));
  let q = g.clone().applyMatrix4(_m);
  if (q.index) q = q.toNonIndexed();
  for (const name of Object.keys(q.attributes)) if (name !== 'position' && name !== 'normal') q.deleteAttribute(name);
  _c.set(color);
  const n = q.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = _c.r; a[i * 3 + 1] = _c.g; a[i * 3 + 2] = _c.b; }
  q.setAttribute('color', new THREE.BufferAttribute(a, 3));
  list.push(q);
}
// Qutu: alt kənarı y-dədir (yuxarı böyüyür). Böyük kütlələr yumşaq künclü (RB), xırda detallar adi qutu.
const box = (list, w, h, d, color, x, y, z, round = 0, ry = 0) => put(list, round > 0 ? RB(w, h, d, round) : plainBox, color, x, y + h / 2, z, round > 0 ? 1 : w, round > 0 ? 1 : h, round > 0 ? 1 : d, 0, ry);
const cyl = (list, r, h, color, x, y, z, seg = 12) => put(list, cylG(seg), color, x, y + h / 2, z, r, h, r);
const ball = (list, r, color, x, y, z, sy = 1) => put(list, sphG(), color, x, y, z, r, r * sy, r);
function prism(list, w, d, h, color, y, slope = false) { // üçbucaq dam (və ya maili dolğu): eni boyunca uzanır
  const s = new THREE.Shape();
  if (slope) { s.moveTo(-d / 2, 0); s.lineTo(d / 2, 0); s.lineTo(-d / 2, h); } else { s.moveTo(-d / 2, 0); s.lineTo(d / 2, 0); s.lineTo(0, h); }
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false });
  g.translate(0, 0, -w / 2);
  put(list, g, color, 0, y, 0, 1, 1, 1, 0, Math.PI / 2, 0);
  g.dispose();
}
function merged(list) {
  if (!list.length) return null;
  const g = mergeGeometries(list, false);
  for (const q of list) q.dispose();
  list.length = 0;
  return g;
}
const mesh = g => { const m = new THREE.Mesh(g, vcMat); m.receiveShadow = true; m.castShadow = false; return m; };
const shade = (hex, k) => '#' + _c.set(hex).multiplyScalar(k).getHexString();
const mix = (a, b, t) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString();

/* ---------------- kampusun özü: torpaq, yollar, sahələr, ağaclar (bir mesh) ---------------- */
const root = new THREE.Group(); root.name = 'campus';
const exterior = scene.getObjectByName('building-exterior');
(exterior || scene).add(root);
const LANE_X = 37.5, NORTH_Z = -21, ROW_Z = 27.6, AVENUE_Z = 44.5;
function staticCampus() {
  const g = [];
  put(g, RB(132, 0.2, 86, 0.5), C.ground, 0, -0.58, 10); // böyük torpaq (ofisin küçəsinin altından keçir)
  const strip = (x0, x1, z0, z1) => { box(g, x1 - x0, 0.1, z1 - z0, C.path, (x0 + x1) / 2, -0.52, (z0 + z1) / 2, 0.04); };
  strip(-LANE_X - 1.5, -LANE_X + 1.5, NORTH_Z, AVENUE_Z + 1.5); strip(LANE_X - 1.5, LANE_X + 1.5, NORTH_Z, AVENUE_Z + 1.5); // yan zolaqlar
  strip(-LANE_X, LANE_X, ROW_Z - 1.4, ROW_Z + 1.4); // küçədən cənuba keçid
  strip(-56, 56, AVENUE_Z - 1.5, AVENUE_Z + 1.5); // xiyaban
  for (const x of [-56, 56]) box(g, 0.25, 0.08, 3, C.curb, x, -0.44, AVENUE_Z, 0.02);
  for (const p of PLOTS) {
    box(g, p.w, 0.06, p.d, C.pad, p.x, -0.5, p.z, 0.05);
    const fz = p.z + p.d / 2;
    if (Math.abs(p.x) > 40) strip(Math.min(p.x, Math.sign(p.x) * LANE_X), Math.max(p.x, Math.sign(p.x) * LANE_X), fz + 0.2, fz + 2.2);
    else strip(p.x - 1, p.x + 1, fz, AVENUE_Z - 1.4);
  }
  // ağaclar: yolların və sahələrin kənarında, toxumla (hər açılışda eyni yerdə)
  const rnd = seeded(7331), free = (x, z) => !PLOTS.some(p => Math.abs(x - p.x) < p.w / 2 + 1.6 && Math.abs(z - p.z) < p.d / 2 + 3)
    && Math.abs(Math.abs(x) - LANE_X) > 2.6 && Math.abs(z - AVENUE_Z) > 2.6 && Math.abs(z - ROW_Z) > 2.2 && !(Math.abs(x) < 33 && z > -25 && z < 26.5);
  let planted = 0;
  for (let i = 0; i < 400 && planted < 46; i++) {
    const x = (rnd() - 0.5) * 124, z = -28 + rnd() * 76;
    if (!free(x, z)) continue;
    const s = 0.75 + rnd() * 0.6, leaf = [C.leaf, C.leaf2, C.leaf3][planted % 3];
    cyl(g, 0.16 * s, 1.3 * s, C.trunk, x, -0.48, z, 7);
    ball(g, 1.05 * s, leaf, x, -0.48 + 1.9 * s, z, 0.92);
    if (planted % 2) ball(g, 0.7 * s, shade(leaf, 1.08), x + 0.45 * s, -0.48 + 2.5 * s, z - 0.2 * s, 0.9);
    planted++;
  }
  // xiyabanda fənərlər
  for (let x = -50; x <= 50; x += 12.5) { cyl(g, 0.07, 2.6, '#5b605c', x, -0.42, AVENUE_Z + 2, 6); ball(g, 0.26, C.lamp, x, 2.3, AVENUE_Z + 2); }
  root.add(mesh(merged(g)));
}
staticCampus();

/* ---------------- sahə nişanları: boş sahədə ağ payalar, ayrılmış sahədə narıncı lent və bayraq (bir mesh) ---------------- */
let markers = null;
function drawMarkers(reserved, taken) {
  if (markers) { root.remove(markers); markers.geometry.dispose(); markers = null; }
  const g = [];
  for (const p of PLOTS) {
    if (taken.has(p.id)) continue;
    const res = reserved.has(p.id), col = res ? C.survey : C.stake, hx = p.w / 2 - 0.3, hz = p.d / 2 - 0.3;
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(g, 0.14, res ? 0.9 : 0.6, 0.14, col, p.x + sx * hx, GY, p.z + sz * hz);
    if (res) {
      for (const sz of [-1, 1]) box(g, hx * 2, 0.05, 0.03, col, p.x, GY + 0.75, p.z + sz * hz);
      for (const sx of [-1, 1]) box(g, 0.03, 0.05, hz * 2, col, p.x + sx * hx, GY + 0.75, p.z);
      cyl(g, 0.04, 2.4, C.metal, p.x - hx + 0.6, GY, p.z + hz - 0.6, 6);
      box(g, 0.9, 0.55, 0.03, C.survey, p.x - hx + 1.06, GY + 1.75, p.z + hz - 0.6);
      // ölçü ştativi
      for (const a of [0, 2.1, 4.2]) put(g, plainBox, C.woodDark, p.x + 0.35 * Math.cos(a), GY + 0.6, p.z + 0.35 * Math.sin(a), 0.05, 1.25, 0.05, Math.sin(a) * 0.28, 0, -Math.cos(a) * 0.28);
      box(g, 0.32, 0.22, 0.22, C.metal, p.x, GY + 1.18, p.z);
    } else box(g, 0.9, 0.04, 0.04, C.stake, p.x, GY + 0.45, p.z + hz); // önündə bir lent
  }
  if (!g.length) return;
  markers = mesh(merged(g));
  root.add(markers);
}

/* ---------------- mebel dəstləri (birinci mərtəbənin açıq önündə və ya parkda) ---------------- */
// Hər funksiya (g, x, z, w, pal) – x,z yerin mərkəzi, w ayrılan en. y = döşəmə.
const FURN = {
  desks: (g, x, z, w, pal) => { for (const dx of [-w / 4, w / 4]) { box(g, 0.9, 0.06, 0.55, C.wood, x + dx, 0.74, z); for (const lx of [-0.4, 0.4]) box(g, 0.05, 0.74, 0.5, C.metal, x + dx + lx, 0, z); box(g, 0.48, 0.32, 0.04, C.screen, x + dx, 0.82, z - 0.12); box(g, 0.42, 0.45, 0.42, pal.accent, x + dx, 0, z + 0.5, 0.06); } },
  sofa: (g, x, z, w, pal) => { const sw = Math.min(1.9, w - 0.3); box(g, sw, 0.42, 0.8, pal.accent, x, 0, z, 0.08); box(g, sw, 0.5, 0.2, shade(pal.accent, 0.85), x, 0.38, z - 0.32, 0.06); for (const sx of [-1, 1]) box(g, 0.18, 0.6, 0.8, shade(pal.accent, 0.85), x + sx * (sw / 2 - 0.09), 0, z, 0.05); box(g, 0.6, 0.32, 0.4, C.wood, x, 0, z + 0.75, 0.03); },
  plants: (g, x, z, w) => { for (const dx of [-w / 4, w / 4]) { cyl(g, 0.22, 0.42, '#c9b8a0', x + dx, 0, z, 10); ball(g, 0.42, C.leaf2, x + dx, 0.85, z); ball(g, 0.28, C.leaf3, x + dx + 0.18, 1.12, z - 0.08); } },
  shelves: (g, x, z, w, pal) => { const sw = Math.min(1.8, w - 0.3); box(g, sw, 1.9, 0.4, C.woodDark, x, 0, z - 0.3); const books = [pal.accent, '#d9c7a6', C.pane, '#a8705c', '#e3d9c6']; for (let r = 0; r < 4; r++) for (let i = 0; i < 6; i++) box(g, sw / 7, 0.3, 0.3, books[(r + i) % 5], x - sw / 2 + sw / 12 + i * sw / 6.3, 0.12 + r * 0.45, z - 0.22); },
  mics: (g, x, z, w, pal) => { cyl(g, 0.45, 0.06, C.wood, x, 0.68, z, 16); cyl(g, 0.05, 0.68, C.metal, x, 0, z, 6); for (const dx of [-0.32, 0.32]) { cyl(g, 0.02, 0.4, C.metal, x + dx * 0.7, 0.74, z, 5); put(g, cylG(10), '#2b2f2e', x + dx * 0.7, 1.2, z, 0.06, 0.16, 0.06); box(g, 0.45, 0.45, 0.45, pal.accent, x + dx * 2.2, 0, z + 0.2, 0.08); } box(g, 1.2, 0.8, 0.06, '#5b5f5a', x, 0.9, z - 0.55); },
  counter: (g, x, z, w, pal) => { const cw = Math.min(2.6, w - 0.2); box(g, cw, 1.0, 0.6, pal.accent, x, 0, z - 0.2, 0.05); box(g, cw + 0.1, 0.06, 0.7, C.wood, x, 1.0, z - 0.2); box(g, 0.4, 0.45, 0.35, C.metal, x - cw / 3, 1.06, z - 0.3); for (const dx of [-0.6, 0, 0.6]) { cyl(g, 0.2, 0.06, C.woodDark, x + dx, 0.7, z + 0.45, 10); cyl(g, 0.04, 0.7, C.metal, x + dx, 0, z + 0.45, 5); } },
  cafe_tables: (g, x, z, w, pal) => { for (const dx of [-w / 4, w / 4]) { cyl(g, 0.38, 0.05, C.paper, x + dx, 0.72, z, 14); cyl(g, 0.05, 0.72, C.metal, x + dx, 0, z, 6); for (const sx of [-0.55, 0.55]) box(g, 0.36, 0.45, 0.36, pal.accent, x + dx + sx, 0, z, 0.06); } },
  easels: (g, x, z, w, pal) => { for (const [i, dx] of [-w / 4, w / 4].entries()) { put(g, plainBox, C.woodDark, x + dx, 0.8, z, 0.06, 1.7, 0.06, -0.12, 0, 0); put(g, plainBox, C.woodDark, x + dx, 0.75, z - 0.25, 0.05, 1.6, 0.05, 0.3, 0, 0); box(g, 0.8, 0.62, 0.05, i ? pal.accent : '#d9c7a6', x + dx, 0.95, z + 0.08); box(g, 0.6, 0.3, 0.06, C.paper, x + dx, 1.08, z + 0.11); } },
  screen: (g, x, z, w) => { const sw = Math.min(2.2, w - 0.3); box(g, sw, 1.25, 0.08, C.screen, x, 0.55, z - 0.4); box(g, sw * 0.8, 0.9, 0.02, '#4e6d75', x, 0.72, z - 0.35); box(g, 0.1, 0.6, 0.1, C.metal, x, 0, z - 0.4); box(g, 0.8, 0.04, 0.4, C.metal, x, 0, z - 0.4); },
  mats: (g, x, z, w, pal) => { for (const [i, dx] of [-w / 3, 0, w / 3].entries()) box(g, Math.min(0.7, w / 3.4), 0.04, 1.4, i % 2 ? pal.accent : C.pane, x + dx, 0, z); cyl(g, 0.28, 0.56, '#4f5b52', x + w / 2.6, 0, z + 0.5, 12); },
  racks: (g, x, z, w) => { const rw = Math.min(1.8, w - 0.3); for (const sx of [-1, 1]) box(g, 0.08, 1.2, 0.5, C.metal, x + sx * rw / 2, 0, z - 0.2); for (const y of [0.35, 0.8]) { box(g, rw, 0.05, 0.4, C.metal, x, y, z - 0.2); for (let i = 0; i < 4; i++) put(g, cylG(10), '#2b2f2e', x - rw / 2 + 0.3 + i * (rw - 0.6) / 3, y + 0.14, z - 0.2, 0.12, 0.3, 0.12, 0, 0, Math.PI / 2); } },
  crates: (g, x, z, w) => { const cols = [C.wood, C.woodDark, '#c9a46a']; let k = 0; for (const dx of [-0.5, 0.5]) for (let y = 0; y < (dx < 0 ? 2 : 1); y++) box(g, 0.85, 0.75, 0.85, cols[k++ % 3], x + dx * Math.min(1.2, w / 2.5), y * 0.76, z, 0.03); box(g, 1.1, 0.12, 1.0, C.woodDark, x + 0.1, 0, z + 0.9); },
  benches: (g, x, z, w) => { for (const dx of [-w / 4, w / 4]) { box(g, 1.3, 0.08, 0.42, C.wood, x + dx, 0.42, z); box(g, 1.3, 0.35, 0.06, C.wood, x + dx, 0.5, z - 0.2); for (const lx of [-0.55, 0.55]) box(g, 0.07, 0.42, 0.38, C.metal, x + dx + lx, 0, z); } },
  fountain: (g, x, z) => { cyl(g, 1.25, 0.4, C.plinth, x, 0, z, 20); cyl(g, 1.05, 0.06, C.water, x, 0.36, z, 20); cyl(g, 0.18, 1.0, C.plinth, x, 0.3, z, 10); cyl(g, 0.5, 0.12, C.plinth, x, 1.2, z, 14); ball(g, 0.3, C.water, x, 1.4, z, 0.6); },
  planters: (g, x, z, w) => { for (const dx of [-w / 4, w / 4]) { box(g, 1.2, 0.45, 0.6, C.plinth, x + dx, 0, z, 0.05); for (const bx of [-0.35, 0, 0.35]) ball(g, 0.3, [C.leaf, C.leaf2, '#c98b5a'][Math.abs(Math.round(bx * 3)) % 3], x + dx + bx, 0.62, z, 0.85); } },
  lamps: (g, x, z, w) => { for (const dx of [-w / 3, w / 3]) { cyl(g, 0.04, 1.6, C.metal, x + dx, 0, z, 6); put(g, coneG, '#d9c7a6', x + dx, 1.62, z, 0.26, 0.3, 0.26); ball(g, 0.1, C.lamp, x + dx, 1.5, z); } },
};
const furnish = (g, ids, x0, x1, z, pal, y = 0) => {
  const w = (x1 - x0) / ids.length, tmp = [];
  ids.forEach((id, i) => FURN[id]?.(tmp, x0 + w * (i + 0.5), z, w, pal));
  for (const q of tmp) g.push(q.translate(0, y, 0));
};

/* ---------------- bina: spesifikasiyadan üç hissə (divarlar+içi, dam, iskələ) ---------------- */
function windowsOn(g, face, W, D, y0, floors, pal, facade) {
  if (facade === 'glass') return;
  const span = face === 'x' ? D : W, n = Math.max(1, Math.floor(span / 2.3)), step = span / n;
  for (let f = 0; f < floors; f++) {
    for (let i = 0; i < n; i++) {
      const u = -span / 2 + step * (i + 0.5), y = y0 + f * FH + 0.95;
      if (face === 'x') for (const s of [-1, 1]) { box(g, 0.08, 1.35, 1.0, pal.trim, s * (W / 2 + 0.02), y - 0.06, u); box(g, 0.1, 1.15, 0.8, C.pane, s * (W / 2 + 0.03), y + 0.04, u); }
      else for (const s of face === 'z' ? [-1, 1] : [-1]) { box(g, 1.0, 1.35, 0.08, pal.trim, u, y - 0.06, s * (D / 2 + 0.02)); box(g, 0.8, 1.15, 0.1, C.pane, u, y + 0.04, s * (D / 2 + 0.03)); }
    }
  }
}
function facadeDetail(g, facade, W, D, y0, H, pal, wall) {
  if (facade === 'brick') for (let y = y0 + FH; y < y0 + H - 0.1; y += FH) box(g, W + 0.08, 0.14, D + 0.08, pal.trim, 0, y - 0.07, 0);
  if (facade === 'plaster') for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(g, 0.34, H, 0.34, pal.trim, sx * W / 2, y0, sz * D / 2, 0.04);
  if (facade === 'timber') {
    const slat = shade(wall, 0.82);
    // ön üzdə birinci mərtəbə açıq verandadır: lamellər yalnız yuxarı mərtəbələrdə
    for (let x = -W / 2 + 0.3; x < W / 2 - 0.2; x += 0.55) { box(g, 0.1, H, 0.06, slat, x, y0, -(D / 2 + 0.03)); if (H > FH) box(g, 0.1, H - FH, 0.06, slat, x, y0 + FH, D / 2 + 0.03); }
    for (let z = -D / 2 + 0.3; z < D / 2 - 0.2; z += 0.55) for (const s of [-1, 1]) box(g, 0.06, H, 0.1, slat, s * (W / 2 + 0.03), y0, z);
  }
  if (facade === 'glass') {
    for (let x = -W / 2; x <= W / 2 + 0.01; x += W / Math.round(W / 1.4)) { box(g, 0.1, H, 0.08, pal.trim, x, y0, -(D / 2 + 0.03)); if (H > FH) box(g, 0.1, H - FH, 0.08, pal.trim, x, y0 + FH, D / 2 + 0.03); }
    for (let z = -D / 2; z <= D / 2 + 0.01; z += D / Math.round(D / 1.4)) for (const s of [-1, 1]) box(g, 0.08, H, 0.1, pal.trim, s * (W / 2 + 0.03), y0, z);
    for (let y = y0; y <= y0 + H + 0.01; y += FH) box(g, W + 0.1, 0.12, D + 0.1, pal.trim, 0, y - 0.06, 0);
  }
  if (facade === 'concrete') {
    const seam = shade(wall, 0.86);
    for (let y = y0 + 1.5; y < y0 + H - 0.2; y += 1.5) box(g, W + 0.04, 0.05, D + 0.04, seam, 0, y, 0);
    for (let x = -W / 2 + 2.2; x < W / 2 - 0.5; x += 2.2) for (const s of [-1, 1]) box(g, 0.05, H, 0.04, seam, x, y0, s * (D / 2 + 0.01));
  }
}
function roofParts(g, roof, W, D, top, pal) {
  if (roof === 'none') return;
  if (roof === 'gable') {
    box(g, W + 0.3, 0.16, D + 0.3, pal.trim, 0, top - 0.02, 0, 0.03);
    prism(g, W + 0.6, D + 0.9, Math.min(2.6, D * 0.32), pal.roof, top + 0.12);
    box(g, 0.5, 1.0, 0.5, shade(pal.wall, 0.9), W / 3, top + 0.6, -D / 6);
    return;
  }
  if (roof === 'shed') {
    const rise = Math.min(1.8, D * 0.2);
    prism(g, W, D, rise, mix(pal.wall, pal.trim, 0.25), top, true);
    put(g, plainBox, pal.roof, 0, top + rise / 2 + 0.12, 0, W + 0.5, 0.22, Math.hypot(D, rise) + 0.6, -Math.atan2(rise, D), 0, 0);
    return;
  }
  box(g, W + 0.34, 0.2, D + 0.34, pal.trim, 0, top - 0.02, 0, 0.04);
  box(g, W + 0.1, 0.18, D + 0.1, pal.roof, 0, top + 0.16, 0, 0.05);
  if (roof === 'flat') { box(g, 1.4, 0.7, 1.0, '#8a8f8b', -W / 4, top + 0.3, -D / 6, 0.05); box(g, 0.5, 0.5, 0.5, '#8a8f8b', W / 4, top + 0.3, 0); }
  if (roof === 'green') {
    box(g, W - 0.3, 0.16, D - 0.3, '#6f8a5e', 0, top + 0.32, 0, 0.05);
    const rnd = seeded(hash(`${W}${D}${top}`));
    for (let i = 0; i < Math.round(W * D / 5); i++) ball(g, 0.25 + rnd() * 0.3, [C.leaf, C.leaf2, C.leaf3][i % 3], (rnd() - 0.5) * (W - 1.2), top + 0.55, (rnd() - 0.5) * (D - 1.2), 0.8);
  }
  if (roof === 'terrace') {
    for (let x = -W / 2 + 0.1; x <= W / 2; x += 0.9) for (const s of [-1, 1]) box(g, 0.05, 0.9, 0.05, pal.trim, x, top + 0.34, s * (D / 2 - 0.05));
    for (const s of [-1, 1]) { box(g, W, 0.06, 0.08, pal.trim, 0, top + 1.22, s * (D / 2 - 0.05)); box(g, 0.08, 0.06, D, pal.trim, s * (W / 2 - 0.05), top + 1.22, 0); }
    cyl(g, 0.05, 2.1, C.metal, W / 5, top + 0.34, 0, 6); put(g, coneG, pal.accent, W / 5, top + 2.6, 0, 1.5, 0.55, 1.5);
    cyl(g, 0.5, 0.06, C.paper, W / 5, top + 1.05, 0, 14);
    for (const sx of [-1, 1]) box(g, 0.9, 0.5, 0.45, C.plinth, sx * (W / 2 - 0.8), top + 0.34, -D / 2 + 0.6, 0.04), ball(g, 0.35, C.leaf2, sx * (W / 2 - 0.8), top + 1.0, -D / 2 + 0.6);
  }
}
function scaffoldParts(g, W, D, H) {
  const pole = '#9aa3a1', plank = '#c9a46a';
  const xs = [], zs = [];
  for (let x = -W / 2 - 0.5; x <= W / 2 + 0.6; x += (W + 1) / Math.max(2, Math.round(W / 2.6))) xs.push(x);
  for (let z = -D / 2 - 0.5; z <= D / 2 + 0.6; z += (D + 1) / Math.max(2, Math.round(D / 2.6))) zs.push(z);
  for (const x of xs) for (const z of [-D / 2 - 0.5, D / 2 + 0.5]) box(g, 0.08, H + 1.2, 0.08, pole, x, 0, z);
  for (const z of zs) for (const x of [-W / 2 - 0.5, W / 2 + 0.5]) box(g, 0.08, H + 1.2, 0.08, pole, x, 0, z);
  for (let y = 1.4; y < H + 1.2; y += 1.5) {
    for (const s of [-1, 1]) { box(g, W + 1.1, 0.06, 0.5, plank, 0, y, s * (D / 2 + 0.5)); box(g, 0.5, 0.06, D + 1.1, plank, s * (W / 2 + 0.5), y, 0); }
    if (y + 1.5 < H + 1.2) for (const s of [-1, 1]) box(g, W + 1.1, 0.05, 0.05, '#d9a441', 0, y + 0.9, s * (D / 2 + 0.75));
  }
}
function parkParts(g, spec, W, D, pal) {
  box(g, W + 0.6, 0.14, D + 0.6, C.plinth, 0, 0, 0, 0.1);
  box(g, W, 0.08, D, C.lawn, 0, 0.12, 0, 0.1);
  box(g, 1.6, 0.04, D, C.path, 0, 0.2, 0, 0.03); box(g, W, 0.04, 1.4, C.path, 0, 0.2, 0, 0.03);
  const rnd = seeded(hash(spec.name + spec.plot));
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const x = sx * W / 3.2, z = sz * D / 3.4, s = 0.8 + rnd() * 0.5;
    cyl(g, 0.15 * s, 1.4 * s, C.trunk, x, 0.2, z, 7); ball(g, 1.0 * s, [C.leaf, C.leaf2, C.leaf3][Math.floor(rnd() * 3)], x, 0.2 + 2 * s, z, 0.9);
  }
  const ids = spec.interior, half = Math.ceil(ids.length / 2);
  furnish(g, ids.slice(0, half), -W / 2 + 0.8, -1.0, D / 5, pal, 0.2);
  if (ids.length > half) furnish(g, ids.slice(half), 1.0, W / 2 - 0.8, D / 5, pal, 0.2);
}
// Bütün hissələr: body (plinta, divarlar, fasad, içəri), roof, scaffold. Bina önü +z (kameraya) baxır.
export function buildingParts(spec) {
  const size = SIZES[spec.size] || SIZES.M, W = size.w, D = size.d, floors = spec.floors || 1, pal = PALETTES[spec.palette] || PALETTES.krem;
  const body = [], roof = [], scaffold = [];
  box(body, W + 1.8, 0.04, D + 1.8, C.contact, 0, 0, 0, 0.3); // kontakt «kölgə»
  if (spec.type === 'park') { parkParts(body, spec, W, D, pal); return { body, roof, scaffold, height: 3.4, W, D }; }
  const wall = spec.facade === 'glass' ? mix(C.pane, pal.wall, 0.25) : spec.facade === 'concrete' ? mix(pal.wall, '#b9b6ae', 0.6) : pal.wall;
  const base = 0.3, H = floors * FH;
  box(body, W + 0.9, base, D + 0.9, C.plinth, 0, 0.02, 0, 0.08);
  box(body, W + 0.2, 0.05, D + 0.2, mix(pal.trim, C.plinth, 0.5), 0, base, 0, 0.02);
  // birinci mərtəbə: arxa hissə bağlı, önü RECESS dərinliyində açıq veranda
  box(body, W, FH, D - RECESS, wall, 0, base, -RECESS / 2, 0.06);
  for (const sx of [-1, 1]) box(body, 0.45, FH, RECESS, wall, sx * (W / 2 - 0.225), base, D / 2 - RECESS / 2, 0.04);
  box(body, 1.1, 2.2, 0.08, C.metal, W / 2 - 1.4, base, D / 2 - RECESS + 0.02); // qapı
  box(body, 1.4, 0.12, 0.6, pal.accent, W / 2 - 1.4, base + 2.35, D / 2 - RECESS + 0.32);
  for (let x = -W / 2 + 1.1; x < W / 2 - 2.4; x += 1.6) { box(body, 1.25, 1.6, 0.06, pal.trim, x, base + 0.8, D / 2 - RECESS + 0.02); box(body, 1.05, 1.4, 0.08, C.pane, x, base + 0.9, D / 2 - RECESS + 0.03); }
  box(body, W - 0.9, 0.06, RECESS - 0.1, mix(C.wood, pal.trim, 0.4), 0, base, D / 2 - RECESS / 2); // veranda döşəməsi
  furnish(body, spec.interior, -W / 2 + 0.6, W / 2 - (spec.interior.length > 2 ? 0.6 : 2.2), D / 2 - RECESS / 2 + 0.05, pal, base + 0.06);
  for (const x of [-W / 6, W / 6]) box(body, 0.12, FH - 0.2, 0.12, pal.trim, x, base, D / 2 - 0.08);
  // yuxarı mərtəbələr: veranda üstünə çıxıntı ilə
  if (floors > 1) box(body, W, H - FH, D, wall, 0, base + FH, 0, 0.06);
  box(body, W + 0.12, 0.2, D + 0.12, pal.trim, 0, base + FH - 0.1, 0, 0.03); // mərtəbə xətti / veranda tavanı
  windowsOn(body, 'z', W, D, base + FH, floors - 1, pal, spec.facade);
  windowsOn(body, 'back', W, D, base, 1, pal, spec.facade);
  windowsOn(body, 'x', W, D, base, floors, pal, spec.facade);
  facadeDetail(body, spec.facade, W, D, base, H, pal, wall);
  // ad lövhəsi (yazı CSS2D-dədir, lövhə özü bina ilə birlikdə)
  const signW = Math.min(W * 0.55, 4.6), signX = -W / 2 + signW / 2 + 0.7; // veranda üstündən asılan lövhə
  box(body, signW, 0.55, 0.1, C.metal, signX, base + FH - 0.78, D / 2 + 0.02, 0.03);
  box(body, signW - 0.2, 0.07, 0.11, pal.accent, signX, base + FH - 0.7, D / 2 + 0.03);
  for (const sx of [-1, 1]) { cyl(body, 0.3, 0.5, '#c9b8a0', sx * (W / 2 + 0.25), 0.3, D / 2 + 0.25, 10); ball(body, 0.42, C.leaf2, sx * (W / 2 + 0.25), 1.1, D / 2 + 0.25); }
  roofParts(roof, spec.roof, W, D, base + H, pal);
  scaffoldParts(scaffold, W, D, base + H);
  const roofH = spec.roof === 'gable' ? Math.min(2.6, D * 0.32) : spec.roof === 'terrace' ? 2.9 : spec.roof === 'shed' ? 1.9 : 0.8;
  return { body, roof, scaffold, height: base + H + roofH, W, D };
}

/* ---------------- vəziyyət: server siyahısından səhnəyə ---------------- */
const sites = new Map(); // id → { item, group, label, phase, parts, anim }
const listeners = new Set();
export const onCampusPick = fn => listeners.add(fn);
let state = { items: [], plots: PLOTS };
const typeName = t => l(typeOf(t)?.az || t, typeOf(t)?.en || t);

function labelFor(site) {
  const el = document.createElement('button');
  el.type = 'button'; el.className = 'campus-sign';
  el.addEventListener('pointerdown', e => e.stopPropagation());
  el.addEventListener('pointerup', e => e.stopPropagation());
  el.addEventListener('click', e => { e.stopPropagation(); for (const fn of listeners) fn(site.item.id, el); });
  const obj = new CSS2DObject(el);
  return obj;
}
function paintLabel(site, names) {
  const { item } = site, el = site.label.element, who = names?.[item.agentId] || '';
  const name = item.spec?.name || typeName(item.type);
  const status = item.status === 'researching' ? l(`araşdırılır${who ? ` · ${who}` : ''}`, `research${who ? ` · ${who}` : ''}`)
    : item.status === 'building' ? l('tikilir', 'under construction') : '';
  el.innerHTML = '';
  const b = document.createElement('b'); b.textContent = name; el.append(b);
  if (status) { const s = document.createElement('span'); s.textContent = status; el.append(s); }
  el.classList.toggle('busy', !!status);
  el.setAttribute('aria-label', l(`${name}: məlumat`, `${name}: details`) + (status ? ` (${status})` : ''));
}
function disposeGroup(group) {
  group.traverse(o => { if (o.isMesh) o.geometry.dispose(); });
  group.parent?.remove(group);
}
function makeSite(item) {
  const p = plotOf(item.plot); if (!p) return null;
  const group = new THREE.Group(); group.position.set(p.x, GY, p.z); group.name = `campus-${item.id}`;
  root.add(group);
  const site = { item, group, phase: null, parts: null, anim: null };
  site.label = labelFor(site); group.add(site.label);
  site.label.position.set(0, 3.2, 0);
  sites.set(item.id, site);
  return site;
}
function finish(site) {
  const { group } = site;
  for (const child of [...group.children]) if (child.isMesh) { group.remove(child); child.geometry.dispose(); }
  const parts = buildingParts(site.item.spec);
  const one = mesh(merged([...parts.body, ...parts.roof]));
  for (const q of parts.scaffold) q.dispose();
  group.add(one);
  group.scale.set(1, 1, 1);
  site.label.position.set(0, parts.height + 0.9, 0);
  site.anim = null; site.phase = 'built';
}
function startConstruction(site, elapsed, total) {
  const { group } = site;
  for (const child of [...group.children]) if (child.isMesh) { group.remove(child); child.geometry.dispose(); }
  const parts = buildingParts(site.item.spec);
  const body = mesh(merged(parts.body)), roof = parts.roof.length ? mesh(merged(parts.roof)) : null, scaffold = parts.scaffold.length ? mesh(merged(parts.scaffold)) : null;
  group.add(body); if (roof) group.add(roof); if (scaffold) group.add(scaffold);
  site.label.position.set(0, parts.height + 0.9, 0);
  site.anim = { body, roof, scaffold, t: Math.max(0, elapsed), total: Math.max(0.5, total) };
  site.phase = 'building';
  stepConstruction(site, 0);
}
const ease = t => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
function stepConstruction(site, dt) {
  const a = site.anim; if (!a) return;
  a.t += dt;
  const k = a.t / a.total;
  if (a.scaffold) { a.scaffold.visible = k < 0.97; a.scaffold.scale.y = Math.max(0.02, ease(k / 0.18)); }
  a.body.scale.y = Math.max(0.02, ease((k - 0.15) / 0.55));
  a.body.visible = k > 0.15;
  if (a.roof) { a.roof.visible = k > 0.68; a.roof.position.y = (1 - ease((k - 0.68) / 0.24)) * 7; }
  if (k >= 1) finish(site);
}
// Sökmə: bina yerə çökür (hərəkət azaldılıbsa dərhal yox olur).
function demolish(site) {
  sites.delete(site.item.id);
  site.label.element.remove();
  if (REDUCED.on) { disposeGroup(site.group); return; }
  site.group.remove(site.label);
  dying.push({ group: site.group, t: 0 });
}
const dying = [];

export function syncCampus(next, { names } = {}) {
  state = next;
  const live = new Map((next.items || []).filter(x => ['researching', 'building', 'built'].includes(x.status) && x.plot).map(x => [x.id, x]));
  for (const [id, site] of sites) if (!live.has(id) || live.get(id).plot !== site.item.plot) demolish(site);
  for (const item of live.values()) {
    const site = sites.get(item.id) || makeSite(item); if (!site) continue;
    site.item = item;
    if (item.status === 'researching') { site.phase = 'researching'; site.label.position.set(0, 3.0, 0); }
    if (item.status === 'building' && site.phase !== 'building' && site.phase !== 'built') {
      const total = (item.buildMs || 6000) / 1000;
      if (REDUCED.on) finish(site);
      else startConstruction(site, Math.min(total, Math.max(0, (Date.now() - (item.buildingAt || Date.now())) / 1000)), total);
    }
    if (item.status === 'built' && site.phase !== 'built') {
      if (site.phase === 'building' && site.anim && !REDUCED.on) site.anim.total = Math.min(site.anim.total, site.anim.t + 0.6); // server bitirdi: animasiyanı tez tamamla
      else finish(site);
    }
    paintLabel(site, names);
  }
  const reserved = new Set([...live.values()].filter(x => x.status === 'researching').map(x => x.plot));
  const taken = new Set([...live.values()].filter(x => x.status !== 'researching').map(x => x.plot));
  drawMarkers(reserved, taken);
}

export function updateCampus(dt) {
  const on = !!exterior?.visible;
  for (const site of sites.values()) {
    site.label.visible = on;
    if (site.anim) stepConstruction(site, document.hidden ? site.anim.total : dt);
  }
  for (let i = dying.length - 1; i >= 0; i--) {
    const d = dying[i]; d.t += dt;
    d.group.scale.y = Math.max(0.01, 1 - ease(d.t / 0.7)); d.group.position.y = GY - d.t * 0.4;
    if (d.t >= 0.7) { disposeGroup(d.group); dying.splice(i, 1); }
  }
}
// Kamera üçün: sahənin mərkəzi və ona baxış nöqtəsi (ön-yan, bir az yuxarıdan).
export function plotView(plotId, portrait = false) {
  const p = plotOf(plotId); if (!p) return null;
  const r = Math.max(p.w, p.d) * (portrait ? 2.6 : 1.6) + 8;
  return { t: [p.x, 2.2, p.z], p: [p.x + r * 0.55, r * 0.62 + 2, p.z + r * 0.95] };
}
export const campusOverview = (portrait = false) => (portrait
  ? { t: [2, 0, 24], p: [6, 64, 84] }
  : { t: [0, 0, 11], p: [17, 86, 100] });
export const campusSite = id => sites.get(id) || null;
export const campusLocale = officeLocale;
// Sazlama və ölçü üçün (draw call sayı, test): window.__campus
window.__campus = { sites, root, state: () => state };

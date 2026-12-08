// Ofis: aşağı yaradıcılıq studiyası. Honlanmış beton, palıd zonaları və bütöv şüşə fasad.
// Mərkəzdə dörd uzun ortaq masa (şöbələr), qərbdə Elvinin otağı, telefon kabinələri və dəyirmi görüş otağı,
// şərqdə səs studiyası, mətbəx adası və launj, cənub divarında lövhə, ekran və kitab rəfi.
// Koordinatlar naviqasiya ilə bağlıdır: oturacaq və fasilə yerləri buradan gəlir. Otaq: x -20..20, z -14..14.
import { THREE, office, M, box, cyl, sph, canvasTex, basicPlane, FONT, geo, vcMat, lampMat, setLampAnchors, REDUCED, toonGrad, glowMats, setLightTone } from './kit.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { block, unblock, addCost, clearSoft, softBlock } from './nav.js';
import { PI, pick, seeded, hash } from './util.js';
import { TEAM, WORLD } from '../team.js';
import { az, decorFor } from '../naming.js';
import {
  ashSurface, cafeChair, concreteSurface, CONCRETE_REPEAT_METRES, espressoMachine, haloPendant, kitchenette,
  linenSurface, loungeChair, loungeTable, oakFloorSurface, pedestalTable, planter, refrigerator,
  roundedFootprint, standingLight, studioBench, studioSofa, studioStorage, studioWindowWall, taskChair,
} from './studio-interior.js';
const cmoName = () => TEAM.find(t => t.id === 'cmo')?.name || 'Elvin'; // ad ayarlardan gələ bilər
import { K, kenneyReady, footprint } from './kenney.js';
import { mountNicatCorner, updateNicatCorner, NICAT_SEAT } from './nicat-corner.js';
await kenneyReady; // mebel modelləri (Kenney Furniture Kit) hazır olmalıdır
// Kenney modellərinin "üzü" bizim oxlarla uyğun gəlsin deyə düzəliş (radian).
// Oturacaqlar (chairDesk, chairCushion, loungeChair) modeldə +z-yə baxır (söykənəcək -z tərəfdə), personaj da rot=0-da +z-yə baxır:
// düzəliş 0-dır, stulun rot-u oturanın baxdığı istiqamətdir. Divan (loungeSofa) çağıranda rot=0 "divara söykənib, -z-yə baxır" deməkdir.
const FIX = { chairDesk: 0, chairCushion: 0, loungeSofa: PI, loungeChair: 0, desk: PI, bookcaseOpen: PI, kitchenCabinet: PI, kitchenFridge: PI, kitchenCoffeeMachine: PI, stoolBar: 0, tableCoffee: 0 };
// model qoy + keçilməz sahə
function KB(name, x, z, rot = 0, o = {}) { const m = K(P, name, x, z, rot + (FIX[name] || 0), o); if (o.block !== false) B(...footprint(name, x, z, rot, o.s || 1), o.pad ?? 0.08); return m; }

export const ROOM = { x0: -20, x1: 20, z0: -14, z1: 14 };
export const STAIR_ENTRY_X = -14;
// Oturma hündürlüyü (agents.js: ombanın y-i = 0.6 + drop + 0.22, bud radiusu 0.085): drop = oturacağın üstü - 0.735, bud oturacağa dəyir.
// Oturan nöqtə (omba) Kenney stulunun/divanının mərkəzidir: söykənəcəyin daxili üzü mərkəzdən ~0.2 m arxadadır, dizlər ön kənara çıxır.
const SIT = { chair: 0.46 - 0.735, lounge: 0.45 - 0.735, cushion: 0.47 - 0.735, booth: 0.42 - 0.735 };
// İş stulu masanın mərkəz xəttindən (station qrupu) bu qədər arxadadır: oturanın əli masanın ön kənarındakı klaviaturaya çatır
// (qol 0.43 m-dir; 1.0 olanda əllər masaya 0.25 m çatmırdı və havada "yazırdı"), dizlər masanın altına girir.
const SEAT_BACK = 0.74;

// Qurulan əşyanın hansı qrupa (mərhələyə) düşdüyü və keçilməz sahələrin reyestri: mərhələ dəyişəndə naviqasiya yenidən qurulur.
let P = office, BUILD_STAGE = 1;
const BLOCKS = []; // { r: [x0,z0,x1,z1,pad], stage, vis? }
const B = (x0, z0, x1, z1, pad = 0.2, vis = null) => { BLOCKS.push({ r: [x0, z0, x1, z1, pad], stage: BUILD_STAGE, vis }); block(x0, z0, x1, z1, pad); };

/* ---------------- palitra ---------------- */
export const C = {
  oak: '#c19a72', oakDark: '#92704f', walnut: '#5b4232', iron: '#2b2d2f', steel: '#3a3d40',
  plaster: '#efe9df', felt: '#6f7c74', feltDark: '#4a5750', terracotta: '#b4643f', concrete: '#bdb4a6',
  leaf: '#4f6b48', leaf2: '#647f56', fabric: '#4b5157', sage: '#8fa39a', linen: '#dcd3c3', ink: '#2d2f2c', blue: '#36546b',
  green: '#1f5f4a', greenSoft: '#2f6e5a', sand: '#d8c9b2', chair: '#3a5c52',
};
// Tək üslub: isti neytral + tünd yaşıl vurğu. Hər şey paylaşılan toon materialdır (kit.js: M).

/* ---------------- ayarlardan görünüş (WORLD.look, naming.js applySetup) ----------------
   accent: tünd yaşıl vurğunu (#1f5f4a) əvəz edir; wall: isti | ag | kerpic | beton | yasil | goy | tund; floor: travertin | palid | qoz | beton | kafel | ag-taxta | tund-taxta; logo: true.
   furniture: masa çaları; chairs: iş stullarının rəngi; plants: az | orta | cox; art: afisa | sade | yox; light: isti | neytral | soyuq; decor: bayram bəzəyi (decorFor).
   Modul yüklənəndə bir dəfə oxunur (boot.js əvvəlcədən tətbiq edir). */
export const LOOK = WORLD.look || {};
const tint = (c, t, to) => '#' + new THREE.Color(c).lerp(new THREE.Color(to), t).getHexString();
const lum = c => { const k = new THREE.Color(c); return 0.2126 * k.r + 0.7152 * k.g + 0.0722 * k.b; }; // xətti parlaqlıq
export const ACCENT = /^#[0-9a-f]{6}$/i.test(LOOK.accent || '') ? LOOK.accent.toLowerCase() : null;
// ağ yazılı fon üçün kifayət qədər tünd vurğu (açıq rəng seçilsə afişada yazı oxunsun)
export const accentDeep = c => { let d = c, t = 0; while (lum(d) > 0.1 && t < 0.9) { t += 0.1; d = tint(c, t, '#000000'); } return d; };
// tünd fon (ekran) üçün açıq vurğu
export const accentBright = c => { let d = c, t = 0; while (lum(d) < 0.16 && t < 0.9) { t += 0.1; d = tint(c, t, '#ffffff'); } return d; };
if (ACCENT) Object.assign(C, { green: ACCENT, greenSoft: tint(ACCENT, 0.18, '#d8d2c4'), chair: tint(ACCENT, 0.4, '#3a3d40') });
const POSTER_ACCENT = ACCENT ? accentDeep(ACCENT) : C.green;
const WALL = ['ag', 'kerpic', 'beton', 'yasil', 'goy', 'tund'].includes(LOOK.wall) ? LOOK.wall : null; // isti = standart suvaq
const PAINT = { yasil: '#a3b8a3', goy: '#a2b3c3', tund: '#474a4f' }; // boyalı divarlar: adaçayı yaşılı, tozlu mavi, tünd kömür
if (WALL) C.plaster = { ag: '#f7f6f2', kerpic: '#a35f46', beton: '#b6b4af', ...PAINT }[WALL];
const WALL_DARK = WALL === 'kerpic' || WALL === 'tund'; // tünd divarda yazı açıq rəngdə olur
// iş stullarının rəngi (seçilməyibsə: tünd yaşıl və ya vurğudan alınan ton)
const CHAIR_COL = { yasil: '#3a5c52', boz: '#73777a', goy: '#3f5d7c', qirmizi: '#9c4138', bej: '#c9b594', qara: '#26282a' }[LOOK.chairs];
if (CHAIR_COL) C.chair = CHAIR_COL;
const PLANTS = ['az', 'cox'].includes(LOOK.plants) ? LOOK.plants : null; // orta = standart
const ART = ['sade', 'yox'].includes(LOOK.art) ? LOOK.art : null; // afisa = standart
const DECOR = decorFor(LOOK);
setLightTone(LOOK.light);
const BG = (...a) => geo('B' + a.join('|'), () => new THREE.BoxGeometry(...a));
const CG = (...a) => geo('C' + a.join('|'), () => new THREE.CylinderGeometry(...a));
const SG = (...a) => geo('S' + a.join('|'), () => new THREE.SphereGeometry(...a));
const CN = (...a) => geo('N' + a.join('|'), () => new THREE.ConeGeometry(...a));
const TG = (...a) => geo('T' + a.join('|'), () => new THREE.TorusGeometry(...a));
// uv-ni miqyaslayıb təkrarlanan səth: hər divar/döşəmə eyni materialı bölüşür (tekstura klonlanmır)
const tiled = (g, ru, rv) => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * ru, uv.getY(i) * rv); uv.needsUpdate = true; return g; };
const leafM = M(C.leaf, { r: 0.9 });

/* ---------------- teksturlar ---------------- */
const woodTex = canvasTex(1024, 1024, (g, w, h) => {
  g.fillStyle = '#9a7650'; g.fillRect(0, 0, w, h);
  const R = seeded(31), ph = 64;
  for (let y = 0; y < h; y += ph) {
    let x = -R() * 300;
    while (x < w) {
      const pw = 240 + R() * 300, l = R();
      g.fillStyle = `hsl(${27 + l * 6},${36 + l * 8}%,${42 + l * 10}%)`; g.fillRect(x + 1.5, y + 1.5, pw - 3, ph - 3);
      g.strokeStyle = 'rgba(90,60,30,.07)'; g.lineWidth = 1.2;
      for (let k = 0; k < 7; k++) { const yy = y + 5 + R() * (ph - 10); g.beginPath(); g.moveTo(x, yy); g.bezierCurveTo(x + pw * .3, yy + (R() - .5) * 6, x + pw * .7, yy + (R() - .5) * 6, x + pw, yy); g.stroke(); }
      x += pw;
    }
  }
});
woodTex.wrapS = woodTex.wrapT = THREE.RepeatWrapping;
const concreteTex = canvasTex(1024, 1024, (g, w, h) => {
  g.fillStyle = '#c4bbad'; g.fillRect(0, 0, w, h);
  const R = seeded(21);
  for (let i = 0; i < 2600; i++) { const r = 8 + R() * 60; g.fillStyle = `rgba(${R() < 0.5 ? '90,85,78' : '235,230,220'},${0.02 + R() * 0.04})`; g.beginPath(); g.arc(R() * w, R() * h, r, 0, 7); g.fill(); }
  g.strokeStyle = 'rgba(90,80,68,.18)'; g.lineWidth = 2; // kəsik xətləri (plitələr)
  for (let x = 0; x <= w; x += 256) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
  for (let y = 0; y <= h; y += 256) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
});
concreteTex.wrapS = concreteTex.wrapT = THREE.RepeatWrapping;

const plasterTex = canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = '#efe9df'; g.fillRect(0, 0, w, h);
  const R = seeded(8);
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(120,110,95,${R() * 0.028})`; g.beginPath(); g.arc(R() * w, R() * h, 4 + R() * 30, 0, 7); g.fill(); }
});
plasterTex.wrapS = plasterTex.wrapT = THREE.RepeatWrapping;
// Divar örtüyü: tekstura 4 m × 4 m sahəni örtür (wall() uv-ni 4 m-ə görə təkrarlayır)
const WALL_TEX = {
  ag: () => canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#f7f6f2'; g.fillRect(0, 0, w, h);
    const R = seeded(9);
    for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(150,145,135,${R() * 0.018})`; g.beginPath(); g.arc(R() * w, R() * h, 4 + R() * 30, 0, 7); g.fill(); }
  }),
  // açıq kərpic: 16 kərpic (0.25 m) eninə, 40 sıra (0.1 m), yarım kərpic sürüşmə ilə hörgü
  kerpic: () => canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = '#cbbda9'; g.fillRect(0, 0, w, h);
    const R = seeded(17), bw = w / 16, bh = h / 40, m = 3;
    for (let r = 0; r < 40; r++) for (let c = -1; c < 16; c++) {
      const x = c * bw + (r % 2 ? bw / 2 : 0), y = r * bh, l = R();
      g.fillStyle = `hsl(${11 + l * 9},${40 + R() * 14}%,${33 + l * 11}%)`; g.fillRect(x + m / 2, y + m / 2, bw - m, bh - m);
      g.fillStyle = `rgba(40,20,10,${R() * 0.12})`; g.fillRect(x + m / 2, y + bh - m / 2 - 3, bw - m, 3);
      if (R() < 0.3) { g.fillStyle = 'rgba(255,230,210,.08)'; g.fillRect(x + m, y + m, bw * (0.3 + R() * 0.5), bh * 0.4); }
    }
  }),
  // beton: qəlib panelləri (1 m × 0.5 m), bərkitmə dəlikləri, yumşaq ləkələr
  beton: () => canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = '#b8b6b1'; g.fillRect(0, 0, w, h);
    const R = seeded(23);
    for (let i = 0; i < 2200; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '80,80,78' : '235,235,230'},${0.02 + R() * 0.04})`; g.beginPath(); g.arc(R() * w, R() * h, 6 + R() * 50, 0, 7); g.fill(); }
    g.strokeStyle = 'rgba(70,70,66,.22)'; g.lineWidth = 2;
    for (let x = 0; x <= w; x += 256) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    for (let y = 0; y <= h; y += 128) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    g.fillStyle = 'rgba(60,60,58,.45)';
    for (let x = 64; x < w; x += 128) for (let y = 64; y < h; y += 128) { g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); }
  }),
};
// boyalı divar: düz rəng, çox yüngül ləkələr (suvaqdakı kimi)
for (const [k, base] of Object.entries(PAINT)) WALL_TEX[k] = () => canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  const R = seeded(13), dark = k === 'tund';
  for (let i = 0; i < 800; i++) { g.fillStyle = `rgba(${dark ? '200,205,210' : '70,75,70'},${R() * (dark ? 0.012 : 0.024)})`; g.beginPath(); g.arc(R() * w, R() * h, 4 + R() * 30, 0, 7); g.fill(); }
});
const wallTex = WALL ? WALL_TEX[WALL]() : plasterTex;
wallTex.wrapS = wallTex.wrapT = THREE.RepeatWrapping;
// Döşəmə örtüyü (yalnız əsas döşəmə, floorRect): tekstura 8 m × 8 m
const FLOOR_TEX = {
  qoz: () => canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = '#3c2a1f'; g.fillRect(0, 0, w, h);
    const R = seeded(37), ph = 64;
    for (let y = 0; y < h; y += ph) {
      let x = -R() * 300;
      while (x < w) {
        const pw = 240 + R() * 300, l = R();
        g.fillStyle = `hsl(${20 + l * 7},${32 + l * 8}%,${22 + l * 9}%)`; g.fillRect(x + 1.5, y + 1.5, pw - 3, ph - 3);
        g.strokeStyle = 'rgba(20,10,5,.12)'; g.lineWidth = 1.2;
        for (let k = 0; k < 7; k++) { const yy = y + 5 + R() * (ph - 10); g.beginPath(); g.moveTo(x, yy); g.bezierCurveTo(x + pw * .3, yy + (R() - .5) * 6, x + pw * .7, yy + (R() - .5) * 6, x + pw, yy); g.stroke(); }
        x += pw;
      }
    }
  }),
  // cilalanmış beton: hamar, 2 m-lik kəsik xətləri
  beton: () => canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = '#aeaca6'; g.fillRect(0, 0, w, h);
    const R = seeded(29);
    for (let i = 0; i < 1600; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '90,88,84' : '240,238,232'},${0.015 + R() * 0.03})`; g.beginPath(); g.arc(R() * w, R() * h, 20 + R() * 90, 0, 7); g.fill(); }
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(70,68,64,${R() * 0.25})`; g.fillRect(R() * w, R() * h, 2, 2); }
    g.strokeStyle = 'rgba(60,58,54,.25)'; g.lineWidth = 2;
    for (let x = 0; x <= w; x += 256) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    for (let y = 0; y <= h; y += 256) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  }),
  // iri açıq plitə: 1 m × 1 m
  kafel: () => canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = '#c8c2b6'; g.fillRect(0, 0, w, h);
    const R = seeded(41), s = 128;
    for (let y = 0; y < h; y += s) for (let x = 0; x < w; x += s) {
      const l = R(); g.fillStyle = `hsl(${38 + l * 6},${12 + l * 6}%,${86 + l * 4}%)`; g.fillRect(x + 2, y + 2, s - 4, s - 4);
      for (let i = 0; i < 6; i++) { g.fillStyle = `rgba(150,140,125,${R() * 0.06})`; g.beginPath(); g.arc(x + R() * s, y + R() * s, 6 + R() * 22, 0, 7); g.fill(); }
    }
  }),
};
// taxta döşəmənin açıq (ağardılmış) və tünd variantı: eyni taxta düzümü, başqa ton
const planks = (seed, bg, hue, sat, l0, l1, grain) => () => canvasTex(1024, 1024, (g, w, h) => {
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  const R = seeded(seed), ph = 64;
  for (let y = 0; y < h; y += ph) {
    let x = -R() * 300;
    while (x < w) {
      const pw = 240 + R() * 300, l = R();
      g.fillStyle = `hsl(${hue + l * 5},${sat + l * 5}%,${l0 + l * (l1 - l0)}%)`; g.fillRect(x + 1.5, y + 1.5, pw - 3, ph - 3);
      g.strokeStyle = grain; g.lineWidth = 1.2;
      for (let k = 0; k < 7; k++) { const yy = y + 5 + R() * (ph - 10); g.beginPath(); g.moveTo(x, yy); g.bezierCurveTo(x + pw * .3, yy + (R() - .5) * 6, x + pw * .7, yy + (R() - .5) * 6, x + pw, yy); g.stroke(); }
      x += pw;
    }
  }
});
FLOOR_TEX['ag-taxta'] = planks(43, '#b9ae9c', 36, 14, 76, 85, 'rgba(120,105,85,.08)');
FLOOR_TEX['tund-taxta'] = planks(47, '#211912', 24, 22, 19, 28, 'rgba(0,0,0,.16)');
FLOOR_TEX.palid = () => woodTex;
const floorTex = Object.hasOwn(FLOOR_TEX, LOOK.floor) ? FLOOR_TEX[LOOK.floor]() : null;
if (floorTex) floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;

const tileTex = canvasTex(256, 256, (g, w, h) => {
  const s = 64; for (let y = 0; y < h; y += s) for (let x = 0; x < w; x += s) { g.fillStyle = ((x + y) / s) % 2 ? '#e7dfcf' : '#a9b8ad'; g.fillRect(x, y, s, s); }
  g.strokeStyle = 'rgba(80,70,55,.25)'; g.lineWidth = 2; for (let i = 0; i <= w; i += 64) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); }
});
tileTex.wrapS = tileTex.wrapT = THREE.RepeatWrapping;
// xalça: açıq boz küt, rənglə vurulur (görüş otağı yaşıl, studiya tünd)
const carpetTex = canvasTex(256, 256, (g, w, h) => {
  const R = seeded(12); g.fillStyle = '#d4d4d0'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 2400; i++) { const v = 170 + R() * 80 | 0; g.fillStyle = `rgba(${v},${v},${v - 6},.55)`; g.fillRect(R() * w, R() * h, 2, 2); }
});
carpetTex.wrapS = carpetTex.wrapT = THREE.RepeatWrapping;
const MAP = (t, c = '#ffffff') => M(c, { map: t });

/* ---------------- statik mebelin birləşdirilməsi ---------------- */
// Eyni material və kölgə bayraqları olan statik səthləri birləşdirir.
// userData.dyn olan qruplar (görünürlüyü dəyişən: masa, boş yer, şəxsi əşyalar) və şəffaf/əsas (Basic) mesh-lər toxunulmaz qalır.
function mergeStatic(root) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), m4 = new THREE.Matrix4();
  const buckets = new Map();
  const walk = o => {
    for (const c of o.children) {
      if (c.userData.dyn) continue;
      const mt = c.material;
      if (c.isMesh && (mt?.isMeshToonMaterial || mt?.userData?.studioSurface) && !mt.transparent && !c.userData.noMerge) {
        const a = c.geometry.attributes;
        if (a.position && a.normal && a.uv) {
          // dümdüz rəngli materiallar tək vertex-rəngli mesh-ə bişirilir; tekstura və parlayan (lampa) materiallar öz mesh-ində qalır
          const vc = mt.isMeshToonMaterial && !mt.map && !mt.userData.glow && mt.emissive.getHex() === 0;
          const k = (vc ? 'vc' : mt.uuid) + (c.castShadow ? 1 : 0) + (c.receiveShadow ? 1 : 0);
          let b = buckets.get(k); if (!b) buckets.set(k, b = { mat: vc ? vcMat : mt, cast: c.castShadow, recv: c.receiveShadow, gs: [], src: [] });
          let g = c.geometry.clone().applyMatrix4(m4.multiplyMatrices(inv, c.matrixWorld));
          if (g.index) g = g.toNonIndexed();
          for (const n of Object.keys(g.attributes)) if (n !== 'position' && n !== 'normal' && n !== 'uv' && !(n === 'color' && mt === vcMat)) g.deleteAttribute(n);
          if (vc && mt !== vcMat) { const n = g.attributes.position.count, col = new Float32Array(n * 3); for (let i = 0; i < n; i++) { col[i * 3] = mt.color.r; col[i * 3 + 1] = mt.color.g; col[i * 3 + 2] = mt.color.b; } g.setAttribute('color', new THREE.BufferAttribute(col, 3)); }
          b.gs.push(g); b.src.push(c);
        }
      }
      walk(c);
    }
  };
  walk(root);
  for (const b of buckets.values()) {
    const merged = mergeGeometries(b.gs, false); if (!merged) continue;
    const mesh = new THREE.Mesh(merged, b.mat); mesh.castShadow = b.cast; mesh.receiveShadow = b.recv; root.add(mesh);
    for (const c of b.src) c.parent.remove(c);
  }
}
/* ---------------- monitorlar ---------------- */
// Hər personajın monitoru öz kanvasıdır: monitors.js oraya iş vəziyyətini çəkir.
export const SCREENS = {};
export const screenMeshes = [];
function appScreen(type, R) {
  return (g, w, h) => {
    const dark = type === 'dash' || type === 'video' || type === 'daw';
    g.fillStyle = dark ? '#1f2320' : '#f3f1ec'; g.fillRect(0, 0, w, h);
    g.fillStyle = dark ? '#2c312d' : '#e3dfd6'; g.fillRect(0, 0, w, 18);
    if (type === 'design') {
      g.fillStyle = '#e3dfd6'; g.fillRect(0, 18, 34, h); g.fillStyle = '#fff'; g.fillRect(52, 32, w - 104, h - 52);
      g.fillStyle = C.terracotta; g.fillRect(72, 52, 110, 70); g.fillStyle = C.ink; g.fillRect(72, 136, 160, 10);
    } else if (type === 'text' || type === 'social') {
      g.fillStyle = '#fff'; g.fillRect(48, 28, w - 96, h - 36); g.fillStyle = C.ink; g.fillRect(70, 44, 150, 10);
      for (let i = 0; i < 10; i++) { g.fillStyle = '#c9c3b6'; g.fillRect(70, 66 + i * 14, 120 + R() * 140, 5); }
    } else if (type === 'dash') {
      for (let i = 0; i < 3; i++) { g.fillStyle = '#2c312d'; g.fillRect(14 + i * 120, 30, 108, 46); g.fillStyle = ['#8fc7a6', '#d9c08f', '#c7d1d8'][i]; g.fillRect(24 + i * 120, 56, 50, 8); }
      for (let i = 0; i < 18; i++) { const bh = 20 + R() * 80; g.fillStyle = '#5f7f6c'; g.fillRect(28 + i * 18, h - 20 - bh, 10, bh); }
    } else {
      for (let t = 0; t < 6; t++) { g.strokeStyle = ['#8fc7a6', '#d9c08f', '#c7d1d8'][t % 3]; g.lineWidth = 1.4; g.beginPath(); for (let x = 50; x < w - 10; x += 3) g.lineTo(x, 34 + t * 34 + Math.sin(x * (0.15 + t * 0.04)) * (5 + R() * 6)); g.stroke(); }
    }
  };
}
function monitor(p, x, y, z, rotY, w, screen) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rotY; p.add(g);
  box(g, 0.04, 0.32, 0.04, C.iron, 0, 0.16, 0.04, 0.01);
  box(g, 0.24, 0.012, 0.18, C.iron, 0, 0.006, 0.04, 0.004);
  box(g, w, 0.52, 0.025, '#141514', 0, 0.56, 0, 0.008);
  const s = basicPlane(w - 0.04, 0.48, screen.tex); s.position.set(0, 0.56, -0.014); s.rotation.y = PI; g.add(s);
  return s;
}
// Oturacaq mebeli personajların yolunda maneədir (nav.js soft qatı): yanından keçirlər, içindən yox. Masa stulları
// adamla birlikdə yerini dəyişir, ona görə rebuildNav onları hər dəfə olduğu yerdən çəkir.
const SEAT_FURNITURE = []; // { obj, stage, hx, hz }
const seatFurniture = (obj, hx = 0.3, hz = hx) => { SEAT_FURNITURE.push({ obj, stage: BUILD_STAGE, hx, hz }); return obj; };
function chair(x, z, rot, color = C.chair) { const c = taskChair(P, x, z, rot, color); mergeStatic(c); return seatFurniture(c, 0.4); }
export function plant(x, z, s = 1, tall = false) {
  const m = planter(P, x, z, s, tall);
  B(x - 0.3 * s, z - 0.3 * s, x + 0.3 * s, z + 0.3 * s, 0.1);
  return m;
}
// Mərhələnin döşəmə bitkiləri. Ayarlarda plants: az → yalnız ilk ikisi (hündür olanlar), cox → əlavə yerlər də (keçidləri və oturacaqları tutmayan boş künclər).
function plants(base, extra) {
  const list = PLANTS === 'az' ? base.slice(0, 2) : PLANTS === 'cox' ? [...base, ...extra] : base;
  list.forEach(([x, z, sc, tall]) => plant(x, z, sc, !!tall));
}
function rug(x, z, w, d, color) {
  const m = new THREE.Mesh(BG(w, 0.015, d), M(color));
  m.position.set(x, 0.008, z); m.receiveShadow = true; P.add(m); return m;
}
let patchY = 0.006;
function floorPatch(x, z, w, d, surface, rep, parent = P, tint = '#ffffff', radius = 0) {
  let geometry;
  if (radius) {
    geometry = new THREE.ShapeGeometry(roundedFootprint(w, d, radius), 14);
    const uv = geometry.attributes.uv, pos = geometry.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getX(i) + w / 2) / rep, (pos.getY(i) + d / 2) / rep);
  } else {
    geometry = tiled(new THREE.PlaneGeometry(w, d), w / rep, d / rep);
  }
  const m = new THREE.Mesh(geometry, surface.isMaterial ? surface : MAP(surface, tint));
  m.rotation.x = -PI / 2; m.position.set(x, patchY, z); m.receiveShadow = true; parent.add(m);
  patchY = patchY >= 0.02 ? 0.006 : patchY + 0.0015; // üst-üstə düşən sahələr üçün z-mübarizəsini önləyir
}
function wallText(text, x, y, z, rotY, w, size = 64, color = '#34312b', parent = P) {
  let tw = 0;
  const tex = canvasTex(1024, 180, (g, W, H) => { g.clearRect(0, 0, W, H); g.textAlign = 'center'; g.fillStyle = color; g.font = `600 ${size}px ${FONT}`; g.letterSpacing = '10px'; g.fillText(text, W / 2, H / 2 + size / 3); tw = g.measureText(text).width; });
  const m = basicPlane(w, w * 180 / 1024, tex, true); m.position.set(x, y, z); m.rotation.y = rotY; parent.add(m);
  m.userData.textW = Math.min(1024, tw) / 1024 * w; // yazının dünyadakı eni (loqonu yanına düzmək üçün)
  return m;
}

/* İş yeri ortaq masada: monitor, klaviatura, kiçik əşyalar, stul. facing=+1 → işçi +z istiqamətinə baxır. */
// Hər masanın şəxsi əşyaları: yalnız sahibi işləyəndə görünür (boş masa təmizdir, monitor sönülüdür).
export const DESKS = {}; // id → { items: Group, draw: () => void }
const NOTE = ['#f3d36b', '#f2a7a0', '#a9d3b0', '#a8c6e8'];
function clutter(g, def, R, seatZ = -SEAT_BACK) {
  const it = new THREE.Group(); it.userData.dyn = true; g.add(it);
  const p = (geo, col, x, y, z, ry = 0) => { const m = new THREE.Mesh(geo, M(col)); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = true; it.add(m); return m; };
  // monitorun kənarında stikerlər
  for (let i = 0; i < 1 + (R() * 3 | 0); i++) p(BG(0.07, 0.07, 0.004), NOTE[i % 4], -0.36 + i * 0.08, 1.06 - (i % 2) * 0.09, 0.2, 0);
  // kağız yığını və dəftər
  for (let i = 0; i < 3 + (R() * 5 | 0); i++) p(BG(0.21, 0.004, 0.29), i % 3 ? '#f7f4ee' : '#ece6d8', 0.5, 0.778 + i * 0.005, -0.18, (R() - 0.5) * 0.2);
  p(BG(0.15, 0.015, 0.21), ['#36546b', '#7a3e33', '#3f5a4a', '#2f3640'][hash(def.id) % 4], -0.42, 0.785, -0.22, 0.3);
  p(CG(0.006, 0.006, 0.14, 6), '#c9b48a', -0.38, 0.795, -0.2, 0).rotation.z = Math.PI / 2;
  // çərçivəli şəkil (ailə, pişik, dəniz)
  if (R() < 0.6) { const f = p(BG(0.13, 0.17, 0.015), '#3a2d22', 0.62, 0.86, 0.2, -0.4); f.rotation.x = -0.15; p(BG(0.1, 0.13, 0.004), ['#9cb8c9', '#d9b48a', '#a9c49b'][R() * 3 | 0], 0.615, 0.862, 0.19, -0.4).rotation.x = -0.15; }
  // masa lampası
  if (R() < 0.35) { p(CG(0.06, 0.07, 0.02, 14), C.iron, -0.72, 0.78, 0.2); p(CG(0.008, 0.008, 0.36, 6), C.iron, -0.72, 0.96, 0.2); p(CN(0.08, 0.1, 14, 1, true), C.iron, -0.66, 1.14, 0.2).rotation.z = 0.9; }
  // qəlyanaltı, su şüşəsi
  if (R() < 0.4) p(CG(0.03, 0.03, 0.2, 10), '#bcd6dc', 0.32, 0.87, 0.05);
  if (R() < 0.3) { p(CG(0.07, 0.05, 0.04, 14), '#efece6', -0.5, 0.79, 0.05); for (let i = 0; i < 4; i++) p(SG(0.02, 8, 6), i % 2 ? '#c8742f' : '#8b9a3e', -0.5 + (i - 1.5) * 0.02, 0.815, 0.05); }
  // stulun arxasında pencək, yerdə çanta
  if (R() < 0.55) { const jc = ['#5a4a3a', '#2f3a44', '#7a3e33', '#4a5a4a'][R() * 4 | 0]; const j = p(BG(0.5, 0.42, 0.06), jc, 0, 0.82, seatZ - 0.27); j.rotation.x = 0.12; }
  if (R() < 0.5) p(BG(0.32, 0.26, 0.14), ['#6b4a30', '#2a2c2e', '#8a7a62'][R() * 3 | 0], 0.64, 0.13, seatZ + 0.12, 0.3); // stulun yanında: qalxanda ayaq altına düşmür
  // şəxsi əşya: personajın xarakterinə görə
  const extra = { junior: () => p(SG(0.05, 10, 8), '#f2a7a0', 0.7, 0.83, -0.05), composer: () => p(BG(0.2, 0.03, 0.1), '#2a2a2a', 0.6, 0.79, -0.05),
    copy: () => { for (let i = 0; i < 3; i++) p(BG(0.16, 0.04, 0.23), ['#7a3e33', '#36546b', '#c9b48a'][i], -0.68, 0.8 + i * 0.042, 0.02, i * 0.2); },
    analyst: () => p(BG(0.1, 0.014, 0.07), '#1d1d1d', 0.25, 0.779, -0.28), artdir: () => { for (let i = 0; i < 5; i++) p(CG(0.006, 0.006, 0.15, 6), ['#b4643f', '#36546b', '#e2b23a', '#3f5a4a', '#2a2a2a'][i], -0.6 + i * 0.02, 0.86, -0.02); } };
  extra[def.id]?.();
  if (R() < 0.3) { const hp = new THREE.Mesh(TG(0.1, 0.014, 6, 16, Math.PI), M('#2a2a2a')); hp.position.set(0.3, 0.8, -0.22); hp.rotation.x = -0.2; hp.castShadow = true; it.add(hp); } // qulaqlıq
  mergeStatic(it);
  return it;
}
function station(x, dz, facing, def) {
  const g = new THREE.Group(); g.position.set(x, 0, dz); g.rotation.y = facing > 0 ? 0 : PI; office.add(g);
  const R = seeded(hash(def.id));
  const tex = canvasTex(384, 240, appScreen(def.screen, R));
  const scr = SCREENS[def.id] = { tex, ctx: tex.userData.ctx, type: def.screen, w: 384, h: 240 };
  const dual = def.prop === 'dual';
  const work = new THREE.Group(); g.add(work); // monitor, klaviatura: yalnız işçi olanda
  const m1 = monitor(work, dual ? -0.38 : 0, 0.77, 0.22, dual ? 0.12 : 0, 0.82, scr); m1.userData.agentId = def.id; screenMeshes.push(m1);
  if (dual) {
    const type = def.screen === 'dash' ? 'text' : 'dash';
    const extraTex = canvasTex(384, 240, appScreen(type, R));
    scr.secondary = { tex: extraTex, ctx: extraTex.userData.ctx, type, w: 384, h: 240 };
    const m2 = monitor(work, 0.44, 0.77, 0.18, -0.26, 0.74, scr.secondary);
    m2.userData.agentId = def.id; screenMeshes.push(m2);
  }
  box(work, 0.46, 0.018, 0.15, '#2b2d2f', 0, 0.778, -0.3, 0.004); // klaviatura və siçan masanın ön kənarında: əl çatan yerdə
  box(work, 0.06, 0.02, 0.1, '#2b2d2f', 0.34, 0.778, -0.3, 0.008);
  cyl(g, 0.042, 0.038, 0.1, pick([C.terracotta, '#f1ede6', C.sage, C.blue]), -0.68, 0.82, -0.08, 12);
  if (def.prop === 'tablet') box(g, 0.36, 0.014, 0.26, '#1f2120', 0.6, 0.776, -0.1, 0.01);
  if (def.prop === 'books') for (let i = 0; i < 4; i++) box(g, 0.26, 0.05, 0.19, ['#7a3e33', '#36546b', '#c9b48a', '#2f3640'][i], -0.68, 0.795 + i * 0.054, 0.22, 0.005).rotation.y = (i - 1.5) * 0.1;
  if (def.prop === 'phone') box(g, 0.07, 0.01, 0.14, '#111', 0.58, 0.775, -0.08, 0.004);
  if (def.prop === 'ring') { const ring = new THREE.Mesh(TG(0.17, 0.018, 8, 28), new THREE.MeshBasicMaterial({ color: '#fff8e8', toneMapped: false })); ring.position.set(0.72, 1.18, 0.12); g.add(ring); cyl(g, 0.01, 0.01, 0.42, C.iron, 0.72, 0.97, 0.12, 6); }
  if (def.prop === 'camera') box(g, 0.22, 0.14, 0.13, '#1b1b1b', 0.66, 0.84, 0.12, 0.02);
  if (R() < 0.3) { cyl(g, 0.065, 0.055, 0.1, C.terracotta, 0.72, 0.82, 0.25, 10); sph(g, 0.09, leafM, 0.72, 0.93, 0.25, 8); }
  registerDesk(def, clutter(g, def, seeded(hash(def.id) + 7)), scr, R);
  mergeStatic(g);
  const seat = { x, z: dz - facing * SEAT_BACK, rot: facing > 0 ? 0 : PI, drop: SIT.chair };
  const ch = chair(seat.x, seat.z, seat.rot);
  Object.assign(DESKS[def.id], { work, chair: ch, g });
  return seat;
}

function registerDesk(def, items, scr, R) {
  const screens = [scr, scr.secondary].filter(Boolean);
  const on = () => {
    for (const screen of screens) {
      appScreen(screen.type, seeded(hash(def.id)))(screen.ctx, screen.w, screen.h);
      screen.tex.needsUpdate = true;
    }
  };
  const off = () => {
    for (const screen of screens) {
      screen.ctx.fillStyle = '#0f1110'; screen.ctx.fillRect(0, 0, screen.w, screen.h);
      screen.tex.needsUpdate = true;
    }
  };
  DESKS[def.id] = { items, on, off, scr };
}
// masanı aktiv/boş et: əşyalar və monitor
export function setDesk(id, active) {
  const d = DESKS[id]; if (!d) return;
  d.items.visible = active; active ? d.on() : d.off(); d.scr.active = active;
  d.scr.revision = (d.scr.revision || 0) + 1;
  if (d.work && d.chair.visible !== active) { d.g.visible = active; d.chair.visible = active; rebuildNav(); }
  else if (d.work) d.g.visible = active;
}


/* =====================================================================
   BİNA: üç mərhələ. Ofis komanda ilə böyüyür (bax docs/plans).
     1-ci mərhələ (≤7 nəfər):  x -20..-4,  z -2..14   — kiçik otaq
     2-ci mərhələ (≤13 nəfər): x -20..8,   z -14..14  — divar sökülür, yan otaqlar
     3-cü mərhələ (24-ə qədər): x -20..20, z -14..14  — bütün mərtəbə
   Kamera cənub-şərqdən baxır: cənub və şərq tərəfi açıq (alçaq kəsik divar), şimal və qərb tam divar.
===================================================================== */
export const STAGE = { cur: 1, targets: { 1: [-12, 0, 6], 2: [-6, 0, 0], 3: [0, 0, 0] }, dist: { 1: 22, 2: 32, 3: 46 } };
const S1 = new THREE.Group(), S2 = new THREE.Group(), S3 = new THREE.Group(), PART1 = new THREE.Group(), PART2 = new THREE.Group();
office.add(S1, S2, S3, PART1, PART2);
const STAGE_G = { 1: S1, 2: S2, 3: S3 };
const at = (g, n) => { P = g; BUILD_STAGE = n; };
const glass = M('#dfe8ea', { o: 0.16 });
const wallH = 4.2;
const cutawayWalls = [];
function cutawayWall(axis, outside) {
  const wall = new THREE.Group();
  wall.name = axis === 'x' ? 'west-wall' : 'north-wall';
  wall.userData.dyn = true;
  P.add(wall);
  cutawayWalls.push({ wall, axis, outside });
  return wall;
}
export function updateWallCutaway(position) {
  for (const { wall, axis, outside } of cutawayWalls) wall.visible = position[axis] >= outside;
}
function wall(x, z, w, d, h = wallH) {
  const m = new THREE.Mesh(tiled(new THREE.BoxGeometry(w, h, d), Math.max(w, d) / 4, h / 4), MAP(wallTex));
  m.position.set(x, h / 2, z); m.receiveShadow = true; P.add(m);
  if (h > 1) box(P, w + 0.02, 0.12, d + 0.02, C.iron, x, 0.06, z, 0, false);
}
function floorRect(x0, z0, x1, z1) {
  const w = x1 - x0, d = z1 - z0;
  const repeat = floorTex ? 8 : CONCRETE_REPEAT_METRES;
  const geometry = tiled(new THREE.PlaneGeometry(w, d), w / repeat, d / repeat);
  const uv = geometry.attributes.uv;
  // Keep the concrete's joints aligned when adjacent floor sections open.
  if (!floorTex) {
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + (x0 + 20) / repeat, uv.getY(i) - (z1 + 14) / repeat);
  }
  const m = new THREE.Mesh(geometry, floorTex ? MAP(floorTex) : concreteSurface);
  m.rotation.x = -PI / 2; m.position.set((x0 + x1) / 2, 0.001, (z0 + z1) / 2); m.receiveShadow = true; P.add(m);
  box(P, w + 0.2, 0.4, d + 0.2, '#cfc6b8', (x0 + x1) / 2, -0.21, (z0 + z1) / 2, 0.02, false).receiveShadow = true;
}
function steelGlass(x0, z0, x1, z1, h = 3.0, mat = glass) {
  const len = Math.hypot(x1 - x0, z1 - z0), ang = Math.atan2(z1 - z0, x1 - x0);
  const g = new THREE.Group(); g.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2); g.rotation.y = -ang; P.add(g);
  const p = new THREE.Mesh(BG(len, h, 0.04), mat); p.position.y = h / 2; g.add(p);
  box(g, len, 0.05, 0.07, C.iron, 0, h, 0, 0); box(g, len, 0.05, 0.07, C.iron, 0, 0.025, 0, 0); box(g, len, 0.03, 0.07, C.iron, 0, h * 0.7, 0, 0);
  for (let i = 0; i <= Math.ceil(len / 1.0); i++) box(g, 0.03, h, 0.07, C.iron, -len / 2 + Math.min(len, i * 1.0), h / 2, 0, 0);
  B(Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1), 0.22);
}
// sakit çərçivəli şəkil (art: sade): yazısız, palitradan yumşaq formalar, ağ haşiyə
const CALM = [['#e6dfd1', '#8fa39a', '#c9a98a'], ['#dfe3dc', '#b4643f', '#d8c9b2'], ['#ece6da', '#36546b', '#a9b8ad'], ['#e2ddd0', '#6f7c74', '#d9b48a']];
function calmArt(seed) {
  const art = seed % 4, [bg, a, b] = CALM[(seed >> 2) % 4], R = seeded(seed + 5);
  return canvasTex(400, 560, (g, W, H) => {
    g.fillStyle = '#f6f3ec'; g.fillRect(0, 0, W, H); g.fillStyle = bg; g.fillRect(34, 34, W - 68, H - 68);
    g.save(); g.beginPath(); g.rect(34, 34, W - 68, H - 68); g.clip();
    if (art === 0) { g.fillStyle = a; g.beginPath(); g.arc(W * 0.5, H * 0.4, 96, 0, 7); g.fill(); g.fillStyle = b; g.fillRect(34, H * 0.66, W - 68, H * 0.34); }
    else if (art === 1) { for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? b : a; g.globalAlpha = 0.9 - i * 0.12; g.beginPath(); g.arc(W * 0.5, H * 0.72, 170 - i * 40, PI, 0); g.fill(); } g.globalAlpha = 1; }
    else if (art === 2) { g.fillStyle = b; g.fillRect(W * 0.2, H * 0.18, W * 0.42, H * 0.46); g.globalAlpha = 0.85; g.fillStyle = a; g.fillRect(W * 0.42, H * 0.4, W * 0.36, H * 0.4); g.globalAlpha = 1; }
    else { g.lineWidth = 12; g.lineCap = 'round'; for (let i = 0; i < 4; i++) { g.strokeStyle = i % 2 ? b : a; g.beginPath(); const ph = R() * 3; for (let x = 20; x < W; x += 6) g.lineTo(x, H * (0.3 + i * 0.13) + Math.sin(x * 0.022 + ph) * 22); g.stroke(); } }
    g.restore();
  });
}
function poster(x, y, z, rotY, w, h, bg, title, sub, accent) {
  if (ART === 'yox') return;
  const art = hash(title) % 4, R = seeded(hash(title) + 5);
  const tex = ART === 'sade' ? calmArt(hash(title)) : canvasTex(400, 560, (g, W, H) => {
    g.fillStyle = bg; g.fillRect(0, 0, W, H); g.fillStyle = accent;
    if (art === 0) { g.beginPath(); g.arc(W * 0.68, H * 0.36, 120, 0, 7); g.fill(); }
    else if (art === 1) { for (let i = 0; i < 5; i++) g.fillRect(36 + i * 70, H * (0.5 - 0.1 * (i % 3)) - R() * 60, 46, H * 0.3); }
    else if (art === 2) { g.beginPath(); g.moveTo(W * 0.15, H * 0.5); g.lineTo(W * 0.5, H * 0.08); g.lineTo(W * 0.85, H * 0.5); g.closePath(); g.fill(); g.globalAlpha = .45; g.fillRect(W * 0.3, H * 0.3, W * 0.5, W * 0.5); g.globalAlpha = 1; }
    else { g.lineWidth = 14; g.strokeStyle = accent; g.beginPath(); for (let x = 20; x < W; x += 6) g.lineTo(x, H * 0.36 + Math.sin(x * 0.03 + R() * 3) * 60); g.stroke(); }
    g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(36, H * 0.62, W - 150, 10);
    g.fillStyle = '#fff'; g.font = `600 46px ${FONT}`; g.fillText(title, 36, H * 0.78); g.font = `400 24px ${FONT}`; g.fillText(sub, 36, H * 0.86);
  });
  box(P, rotY ? 0.03 : w + 0.06, h + 0.06, rotY ? w + 0.06 : 0.03, ART === 'sade' ? [C.oak, '#2a2420'][hash(title) % 2] : ['#2a2420', C.oakDark, '#e9e2d4', POSTER_ACCENT][hash(title) % 4], x, y, z, 0, false);
  const m = basicPlane(w, h, tex); m.position.set(x + (rotY ? 0.02 : 0), y, z + (rotY ? 0 : 0.02)); m.rotation.y = rotY; P.add(m);
}
function sofa(x, z, rot, w = 4.0, color = C.sand) {
  studioSofa(P, x, z, rot, w, color);
}
function armchair(x, z, rot, color = C.greenSoft) {
  loungeChair(P, x, z, rot, color);
  B(x - 0.46, z - 0.46, x + 0.46, z + 0.46, 0.07);
}
function shelf(x, z, rotY, w, seed, h = 2.0) {
  studioStorage(P, x, z, rotY, w, h, seed);
}

/* ---------------- bayram bəzəyi (ayarlar: look.decor → decorFor) ----------------
   Hamısı 1-ci mərhələnin otağındadır (hər ölçüdə görünür) və statikdir: mergeStatic(S1) düz rəngli hissələri ümumi mesh-ə,
   parlayan lampaları (gecə yanır, kit.js glowMats) bir ayrı mesh-ə yığır. Yerdə duran əşyalar keçilməz sahə kimi qeyd olunur. */
const KT = { x: -16.6, z: 9.0, y: 0.76 }; // mətbəxdəki dəyirmi masa və üstünün hündürlüyü
function decorate() {
  if (!DECOR) return;
  const R = seeded(hash(DECOR) + 3);
  const glow = new THREE.MeshToonMaterial({ color: '#ffdc98', gradientMap: toonGrad, emissive: '#ffcf7a', emissiveIntensity: 0 });
  glow.userData.glow = true; glowMats.push({ mat: glow, base: new THREE.Color('#ffcf7a') });
  const put = (g, col, x, y, z, cast = true) => { const m = new THREE.Mesh(g, col === glow ? glow : M(col)); m.position.set(x, y, z); if (cast && col !== glow) m.castShadow = true; P.add(m); return m; };
  const UP = new THREE.Vector3(0, 1, 0), va = new THREE.Vector3(), vb = new THREE.Vector3();
  // iki nöqtə arasında nazik ip/məftil
  const cord = (a, b, col = '#3a3d40', r = 0.006) => {
    va.set(...a); vb.set(...b); const len = va.distanceTo(vb);
    const m = put(CG(r, r, 1, 5), col, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, false);
    m.scale.y = len; m.quaternion.setFromUnitVectors(UP, vb.sub(va).normalize()); return m;
  };
  // qərb divarı boyu sallanan ip: hər addımda each(z, y, i) çağırılır
  const swag = (y, dip, step, each) => {
    const X = -19.93, z0 = -1.75, z1 = 13.75, spans = 6, sl = (z1 - z0) / spans; let prev = null, i = 0;
    for (let k = 0; k <= spans; k++) put(BG(0.05, 0.03, 0.03), C.iron, X - 0.03, y, z0 + k * sl, false);
    for (let z = z0; z <= z1 + 1e-6; z += step) {
      const u = ((z - z0) / sl) % 1, yy = y - dip * 4 * u * (1 - u), p = [X, yy, z];
      if (prev) cord(prev, p); prev = p; each(X, yy, z, i++);
    }
  };
  const flame = (x, y, z) => { put(SG(0.014, 6, 5), glow, x, y, z).scale.y = 1.7; };

  if (DECOR === 'yeni-il') {
    // yolka: dibçək, gövdə, dörd qat, ulduz, kürələr, kiçik lampalar, hədiyyə qutuları
    const X = -5.0, Z = 7.2;
    put(CG(0.3, 0.24, 0.3, 14), '#8a5a3c', X, 0.15, Z); put(CG(0.065, 0.075, 0.5, 8), C.walnut, X, 0.5, Z);
    const tiers = [[0.86, 1.0, 0.62], [0.68, 0.9, 1.14], [0.5, 0.8, 1.64], [0.32, 0.62, 2.1]]; // radius, hündürlük, alt y
    const BAUBLE = ['#b8402f', '#e2b23a', '#f1ede6', '#36546b', '#c9762f'];
    tiers.forEach(([r, h, y0], t) => {
      put(CN(r, h, 14), t % 2 ? '#3a6f4f' : '#2f5d43', X, y0 + h / 2, Z);
      const n = 8 - t * 2 + 1;
      for (let i = 0; i < n; i++) { // kürələr konusun səthində, aşağı kənara yaxın
        const a = i / n * PI * 2 + t * 0.7 + R() * 0.3, f = 0.08 + R() * 0.38, rr = r * (1 - f) + 0.02;
        put(SG(0.058, 10, 8), BAUBLE[(i + t) % BAUBLE.length], X + Math.sin(a) * rr, y0 + f * h, Z + Math.cos(a) * rr);
      }
      for (let i = 0; i < n + 1; i++) { const a = (i + 0.5) / (n + 1) * PI * 2 + t, f = 0.3 + R() * 0.4, rr = r * (1 - f) + 0.015; put(SG(0.03, 6, 5), glow, X + Math.sin(a) * rr, y0 + f * h, Z + Math.cos(a) * rr); }
    });
    const star = geo('star', () => {
      const sh = new THREE.Shape();
      for (let i = 0; i < 10; i++) { const a = i / 10 * PI * 2, r = i % 2 ? 0.07 : 0.17; sh[i ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r); }
      return new THREE.ExtrudeGeometry(sh, { depth: 0.04, bevelEnabled: false }).translate(0, 0, -0.02);
    });
    put(star, glow, X, 2.83, Z).rotation.y = PI / 4;
    [[0.62, 0.42, 0.34, 0.26, '#b8402f', '#f1ede6', 0.3], [-0.5, 0.62, 0.3, 0.2, C.green, '#e2b23a', -0.4], [0.08, 0.8, 0.26, 0.3, '#36546b', '#f1ede6', 0.9], [-0.68, -0.1, 0.24, 0.18, '#e2b23a', '#b8402f', 0.2], [0.72, -0.2, 0.2, 0.16, '#f1ede6', C.green, -0.2]]
      .forEach(([dx, dz, w, h, col, rib, ry]) => {
        const g = new THREE.Group(); g.position.set(X + dx, 0, Z + dz); g.rotation.y = ry; P.add(g);
        box(g, w, h, w, col, 0, h / 2, 0, 0.012); box(g, w + 0.006, h + 0.006, 0.05, rib, 0, h / 2, 0, 0, false); box(g, 0.05, h + 0.006, w + 0.006, rib, 0, h / 2, 0, 0, false);
        sph(g, 0.04, rib, 0, h + 0.03, 0, 8);
      });
    B(X - 0.9, Z - 0.9, X + 0.9, Z + 0.9, 0.1);
    // divar boyu isti lampa sapı
    swag(4.04, 0.24, 0.31, (x, y, z) => put(SG(0.05, 8, 6), glow, x, y - 0.05, z));
    // masada naringi qabı
    put(CG(0.15, 0.09, 0.07, 16), '#efece6', KT.x, KT.y + 0.035, KT.z);
    [[0, 0], [0.07, 0.03], [-0.06, 0.05], [0.01, -0.07], [0.0, 0.01]].forEach(([dx, dz], i) => put(SG(0.045, 10, 8), '#e8892b', KT.x + dx, KT.y + (i === 4 ? 0.14 : 0.085), KT.z + dz));
  }

  if (DECOR === 'novruz') {
    // səməni: boşqab, göy buğda, qırmızı lent
    const sx = KT.x, sz = KT.z - 0.2, y = KT.y;
    put(CG(0.17, 0.15, 0.02, 20), '#f1ede6', sx, y + 0.01, sz); put(CG(0.125, 0.13, 0.13, 18), '#6a9c46', sx, y + 0.085, sz);
    for (let i = 0; i < 22; i++) { const a = R() * PI * 2, r = Math.sqrt(R()) * 0.105; const t = put(CN(0.03, 0.13, 5), i % 2 ? '#7fb356' : '#6a9c46', sx + Math.sin(a) * r, y + 0.19, sz + Math.cos(a) * r, false); t.scale.y = 0.8 + R() * 0.5; t.rotation.set((R() - 0.5) * 0.3, 0, (R() - 0.5) * 0.3); }
    put(CG(0.134, 0.134, 0.036, 18), '#c2352b', sx, y + 0.09, sz, false);
    { const bx = sx + 0.1, bz = sz + 0.1; for (const s of [-1, 1]) { const b = put(SG(0.035, 8, 6), '#c2352b', bx + s * 0.03, y + 0.092, bz - s * 0.03, false); b.scale.set(1, 0.75, 0.5); b.rotation.y = PI / 4; } put(SG(0.016, 6, 5), '#a02a22', bx + 0.005, y + 0.092, bz + 0.005, false); }
    // xonça: mis sini, boyalı yumurtalar, paxlava, şəkərbura, şamlar
    const tx = KT.x, tz = KT.z + 0.24;
    put(CG(0.21, 0.19, 0.016, 22), '#b8863a', tx, y + 0.008, tz); const rim = put(TG(0.205, 0.012, 6, 24), '#c99a4a', tx, y + 0.018, tz, false); rim.rotation.x = PI / 2;
    ['#c2352b', '#e2b23a', '#3f7d5a', '#36546b'].forEach((c, i) => { const a = i / 4 * PI * 2 + 0.5; put(SG(0.033, 10, 8), c, tx + Math.sin(a) * 0.06, y + 0.055, tz + Math.cos(a) * 0.06).scale.y = 1.3; });
    for (let i = 0; i < 5; i++) { const a = i / 8 * PI * 2 + 2.2, m = put(BG(0.055, 0.028, 0.055), '#c88a3a', tx + Math.sin(a) * 0.145, y + 0.03, tz + Math.cos(a) * 0.145, false); m.rotation.y = a + PI / 4; put(SG(0.009, 5, 4), '#6b4a30', m.position.x, y + 0.046, m.position.z, false); }
    for (let i = 0; i < 3; i++) { const a = i / 8 * PI * 2 + 0.1, m = put(SG(0.036, 8, 6), '#ecd9b0', tx + Math.sin(a) * 0.145, y + 0.02, tz + Math.cos(a) * 0.145, false); m.scale.set(1.25, 0.6, 0.8); m.rotation.y = a; }
    [[-0.15, -0.02], [0.15, -0.02], [0, 0.0]].forEach(([dx, dz], i) => { const h = i === 2 ? 0.15 : 0.11; put(CG(0.012, 0.012, h, 8), ['#c2352b', '#3f7d5a', '#f7f1e3'][i], tx + dx, y + 0.016 + h / 2, tz + dz); flame(tx + dx, y + 0.016 + h + 0.02, tz + dz); });
    // yaz gülləri: dibçəkdə zanbaq/lalə və sünbül
    const flowers = (x, y0, z, s, cols, block) => {
      const g = new THREE.Group(); g.position.set(x, y0, z); g.scale.setScalar(s); P.add(g);
      cyl(g, 0.1, 0.075, 0.13, C.terracotta, 0, 0.065, 0, 12); cyl(g, 0.105, 0.105, 0.02, '#9c5535', 0, 0.13, 0, 12, false);
      const n = cols.length;
      cols.forEach((c, i) => {
        const a = i / n * PI * 2 + 0.4, r = n > 4 && i % 2 ? 0.03 : 0.07, h = 0.2 + ((i * 7) % 3) * 0.035, fx = Math.sin(a) * r, fz = Math.cos(a) * r;
        cyl(g, 0.006, 0.006, h, '#4f7a3c', fx, 0.13 + h / 2, fz, 5, false);
        const lf = new THREE.Mesh(CN(0.028, 0.18, 4), M('#5f8f45')); lf.position.set(fx * 1.9, 0.2, fz * 1.9); lf.rotation.set(Math.cos(a) * 0.35, 0, -Math.sin(a) * 0.35); g.add(lf);
        if (i % 3 === 2) for (let k = 0; k < 4; k++) sph(g, 0.022 - k * 0.003, c, fx, 0.13 + h - 0.05 + k * 0.028, fz, 6); // sünbül
        else { const f = sph(g, 0.034, c, fx, 0.13 + h + 0.02, fz, 8); f.scale.set(1, 1.35, 1); } // lalə
      });
      if (block) B(x - 0.12 * s, z - 0.12 * s, x + 0.12 * s, z + 0.12 * s, 0.1);
    };
    const FL = ['#d9483b', '#e2b23a', '#8a6bb0', '#e58aa0', '#f1ede6', '#d9483b', '#e2b23a'];
    flowers(-5.0, 0, 7.2, 2.6, FL, true); flowers(-13.5, 0, -1.45, 2.2, [FL[3], FL[1], FL[2], FL[0], FL[4]], true);
    flowers(-19.5, 0.88, 8.4, 1.1, [FL[1], FL[0], FL[2], FL[1]]); flowers(-7.7, 0.46, 11.6, 1.0, [FL[3], FL[0], FL[2]]);
  }

  if (DECOR === 'ad-gunu') {
    const PARTY = [C.green, '#e2b23a', C.terracotta, '#f1ede6', C.blue, C.greenSoft];
    // şarlar: yerdəki yükə bağlı dəstə
    const X = -15.0, Z = 6.9;
    box(P, 0.2, 0.14, 0.2, '#e2b23a', X, 0.07, Z, 0.03); put(SG(0.03, 6, 5), '#f1ede6', X, 0.16, Z, false);
    [[0, 2.28, 0], [0.3, 2.0, 0.14], [-0.28, 1.95, 0.1], [0.1, 1.86, -0.3], [-0.14, 2.14, -0.2], [0.2, 1.68, 0.34], [-0.26, 1.62, -0.06]].forEach(([dx, y, dz], i) => {
      const c = PARTY[i % PARTY.length];
      put(SG(0.2, 14, 10), c, X + dx, y, Z + dz).scale.set(1, 1.2, 1); put(CN(0.03, 0.05, 6), c, X + dx, y - 0.255, Z + dz, false);
      cord([X, 0.15, Z], [X + dx, y - 0.27, Z + dz], '#e9e2d4', 0.004);
    });
    B(X - 0.4, Z - 0.4, X + 0.4, Z + 0.4, 0.1);
    // divar boyu kağız bayraqcıqlar
    swag(4.06, 0.16, 0.3, (x, y, z, i) => { const f = put(CN(0.12, 0.2, 3), PARTY[i % PARTY.length], x + 0.004, y - 0.1, z, false); f.rotation.x = PI; f.scale.x = 0.06; });
    // masada tort: iki qat, krem, şamlar
    const y = KT.y;
    put(CG(0.2, 0.18, 0.016, 22), '#f1ede6', KT.x, y + 0.008, KT.z);
    put(CG(0.15, 0.15, 0.1, 22), '#f3e6d0', KT.x, y + 0.066, KT.z); put(CG(0.156, 0.156, 0.022, 22), '#e8a3a0', KT.x, y + 0.122, KT.z, false);
    put(CG(0.095, 0.095, 0.08, 20), '#f3e6d0', KT.x, y + 0.17, KT.z); put(CG(0.1, 0.1, 0.02, 20), '#e8a3a0', KT.x, y + 0.215, KT.z, false);
    for (let i = 0; i < 8; i++) { const a = i / 8 * PI * 2; put(SG(0.016, 6, 5), '#b8402f', KT.x + Math.sin(a) * 0.125, y + 0.14, KT.z + Math.cos(a) * 0.125, false); }
    for (let i = 0; i < 5; i++) { const a = i / 5 * PI * 2, cx = KT.x + Math.sin(a) * 0.055, cz = KT.z + Math.cos(a) * 0.055; put(CG(0.007, 0.007, 0.07, 6), PARTY[i % 5], cx, y + 0.26, cz, false); flame(cx, y + 0.31, cz); }
  }
}

/* ---------------- uzun ortaq masalar ---------------- */
export const SEATS = {};
const defOf = id => TEAM.find(t => t.id === id);
const TABLES = [], SLOTS = [];
const DESK_TINT = { tebii: '#eadbc7', tund: '#876451', ag: '#f4efe7', qara: '#4a4845' }[LOOK.furniture] || '#ebdac2';
function table(cx, z, n, stage) {
  const L = n * 1.5 + 0.1;
  const tg = new THREE.Group(); tg.visible = false; tg.userData.dyn = true; P.add(tg);
  floorPatch(cx, z, L + 2.36, 4.44, linenSurface('#b2b8ad'), 0.82, tg);
  studioBench(tg, cx, z, L, DESK_TINT);
  const T = { tg, stage, rect: [cx - L / 2, z - 1.08, cx + L / 2, z + 1.08], slots: [] };
  BLOCKS.push({ r: [...T.rect, 0.12], stage, vis: () => T.tg.visible });
  for (let i = 0; i < n * 2; i++) {
    const side = i % 2 ? -1 : 1, k = i >> 1, x = cx + (k - (n - 1) / 2) * 1.5;
    const spare = new THREE.Group(); spare.position.set(x, 0, z - side * 0.48); spare.rotation.y = side > 0 ? 0 : PI; spare.userData.dyn = true; tg.add(spare);
    const RS = seeded(TABLES.length * 17 + i + 3), kind = RS() * 6 | 0;
    const sp = (geo, col, px, py, pz, ry = 0) => { const m = new THREE.Mesh(geo, M(col)); m.position.set(px, py, pz); m.rotation.y = ry; m.castShadow = true; spare.add(m); return m; };
    if (kind === 0) { sp(BG(0.34, 0.02, 0.24), '#b9bcc0', 0, 0.785, 0, 0.3); sp(CG(0.04, 0.035, 0.09, 10), '#f1ede6', 0.3, 0.82, 0.1); }
    if (kind === 1) { cyl(spare, 0.12, 0.1, 0.2, C.terracotta, 0, 0.87, 0.05, 12); sph(spare, 0.17, leafM, 0, 1.05, 0.05, 10).scale.set(1, 0.8, 1); }
    if (kind === 2) for (let j = 0; j < 4; j++) sp(BG(0.22, 0.012, 0.3), ['#e2b23a', '#36546b', '#f1ede6', '#7a3e33'][j], (j - 1.5) * 0.06, 0.785 + j * 0.013, 0, j * 0.25);
    if (kind === 3) sp(BG(0.4, 0.26, 0.3), '#b8936b', 0, 0.9, 0.05, 0.1);
    if (kind === 4) { for (let j = 0; j < 2; j++) sp(BG(0.24, 0.04, 0.17), [C.green, '#e9e2d4'][j], -0.1, 0.8 + j * 0.042, 0.05, j * 0.3); cyl(spare, 0.045, 0.04, 0.08, C.sand, 0.22, 0.82, 0.1, 10); sph(spare, 0.06, leafM, 0.22, 0.9, 0.1, 8); }
    if (kind === 5) { sp(CG(0.06, 0.07, 0.02, 14), C.iron, -0.3, 0.78, 0.1); sp(CG(0.008, 0.008, 0.3, 6), C.iron, -0.3, 0.92, 0.1); sp(CN(0.08, 0.1, 14, 1, true), C.green, -0.27, 1.07, 0.1).rotation.z = 0.9; sp(BG(0.3, 0.012, 0.22), '#e9e2d4', 0.12, 0.78, 0.0, 0.2); }
    const slot = { table: T, x, dz: z - side * 0.48, side, spare, who: null };
    T.slots.push(slot); SLOTS.push(slot);
    mergeStatic(spare);
  }
  mergeStatic(tg);
  TABLES.push(T);
}

/* ---------------- fasilə yerləri (hər birinin mərhələsi var) ---------------- */
export const POIS = [];
const poi = o => POIS.push({ stage: BUILD_STAGE, ...o });
export const poiOpen = p => p.stage <= STAGE.cur;

/* =============== 1-ci mərhələ: kiçik otaq =============== */
at(S1, 1);
floorRect(-20, -2, -4, 14);
floorPatch(-16.73, 9.77, 6.55, 5.12, oakFloorSurface, 2.42, P, undefined, 0.52);
floorPatch(-7.98, 11.68, 6.0, 4.62, oakFloorSurface, 2.42, P, undefined, 0.84);
// qərb divarı (cənub hissəsi) və cənubda alçaq kəsik divar
wall(-17.55, 14.15, 5.2, 0.3, 0.25);
wall(-8.45, 14.15, 9.2, 0.3, 0.25);
const west1 = cutawayWall('x', -20.3);
P = west1;
wall(-20.15, 6, 0.3, 16.3);
{
  const rail = ashSurface('#d6b894');
  box(P, 0.056, 0.11, 6.68, rail, -19.953, 3.18, 1.25, 0.022, false);
  box(P, 0.077, 0.046, 5.92, lampMat, -19.916, 3.101, 1.25, 0.007, false);
  for (const z of [-1.55, 4.03]) box(P, 0.084, 2.87, 0.38, '#a27562', -19.954, 1.618, z, 0.018, false);
}
// qərb divarında: lövhə, ad, ekran, təqvim, saat, afişa
export const kanbanTex = canvasTex(1024, 446, () => {});
{
  const k = basicPlane(4.4, 1.92, kanbanTex); k.position.set(-19.823, 1.85, 0.94); k.rotation.y = PI / 2; P.add(k);
  box(P, 0.064, 2.13, 4.62, ashSurface('#dabfa2'), -19.861, 1.85, 0.94, 0.019, false);
  box(P, 0.245, 0.079, 4.68, ashSurface(), -19.841, 0.735, 0.94, 0.026, false);
}
const SIGN = { z: 3.2, w: 4.6, size: 72, mesh: wallText(WORLD.company.toUpperCase(), -19.97, 3.55, 3.2, PI / 2, 4.6, 72, WALL_DARK ? '#f4ede2' : undefined) }; // kərpicdə və tünd divarda açıq yazı
export const dashTex = canvasTex(1024, 444, () => {});
{ const d = basicPlane(3.4, 1.48, dashTex); d.position.set(-19.95, 1.95, 12.2); d.rotation.y = PI / 2; P.add(d); box(P, 0.08, 1.6, 3.55, '#141514', -20.0, 1.95, 12.2, 0.01, false); }
// Şirkət loqosu (ayarlarda yüklənibsə): divarda adın solunda (en ≤ 2.2 m, nisbət saxlanır) və ekranın yuxarı küncündə ağ kartda.
// Yalnız look.logo olanda soruşulur; tapılmasa (404) səssizcə adsız qalır.
if (LOOK.logo) {
  const g = P, img = new Image();
  img.onload = () => {
    const ar = img.naturalWidth / Math.max(1, img.naturalHeight); if (!(ar > 0)) return;
    let h = 0.72, w = h * ar; if (w > 2.2) { w = 2.2; h = w / ar; }
    const tex = new THREE.Texture(img); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.needsUpdate = true;
    const lm = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false }));
    // ad + boşluq + loqo birlikdə köhnə yerin mərkəzində; baxan üçün sol tərəf +z-dir (divar x=-20, üz +x-ə)
    const tw = SIGN.mesh.userData.textW || SIGN.w, gap = 0.3, total = w + gap + tw, left = SIGN.z + total / 2;
    lm.position.set(-19.965, 3.55, left - w / 2); lm.rotation.y = PI / 2; g.add(lm);
    SIGN.mesh.position.z = left - w - gap - tw / 2;
    // ekranın küncü: tünd fonda görünsün deyə ağ kart
    const cw = 256, ch = Math.round(Math.max(64, Math.min(160, cw / ar)));
    const card = canvasTex(cw, ch, (c, W, H) => {
      c.fillStyle = '#f7f5f0'; c.beginPath(); c.roundRect(0, 0, W, H, 18); c.fill();
      const iw = W - 32, ih = H - 24, k = Math.min(iw / img.naturalWidth, ih / img.naturalHeight), dw = img.naturalWidth * k, dh = img.naturalHeight * k;
      c.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
    });
    const kh = 0.26, kw = kh * cw / ch, cm = basicPlane(kw, kh, card, true);
    cm.position.set(-19.9, 1.95 + 0.74 - 0.06 - kh / 2, 12.2 - 1.7 + 0.08 + kw / 2); cm.rotation.y = PI / 2; g.add(cm);
  };
  img.onerror = () => {};
  img.src = '/api/setup/logo?v=' + Date.now();
}
poster(-19.97, 2.45, 8.15, PI / 2, 0.8, 1.12, POSTER_ACCENT, 'Çatdırılma', 'restoranlar · 2020', '#e2b23a');
{
  const cal = canvasTex(300, 400, (g, W, H) => { g.fillStyle = '#fbfaf7'; g.fillRect(0, 0, W, H); g.fillStyle = '#7a3e33'; g.fillRect(0, 0, W, 70); g.fillStyle = '#fff'; g.font = `600 34px ${FONT}`; g.fillText('Noyabr', 24, 48);
    g.fillStyle = '#5d635f'; g.font = `400 22px ${FONT}`; for (let i = 0; i < 30; i++) g.fillText(String(i + 1), 18 + (i % 7) * 40, 110 + Math.floor(i / 7) * 52);
    g.strokeStyle = '#b42318'; g.lineWidth = 3; g.beginPath(); g.arc(228, 258, 20, 0, 7); g.stroke(); });
  const cm = basicPlane(0.5, 0.66, cal); cm.position.set(-19.96, 1.9, 3.28); cm.rotation.y = PI / 2; P.add(cm);
}
P = S1;
// Qəhvə barı və oturacaqlar eyni keçidlərə xidmət edir.
haloPendant(P, -16.6, 9.0, 2.73, 0.70);
kitchenette(P, west1, -19.56, 8.80);
espressoMachine(P, -19.55, 7.6);
refrigerator(P, -19.55, 11.1);
B(-20, 7.1, -19.05, 11.6, 0.05);
pedestalTable(P, -16.6, 9.0, 0.69);
B(-17.28, 8.40, -15.92, 9.60, 0.05);
seatFurniture(cafeChair(P, -17.50, 9.0, PI / 2, '#77887d'), 0.32);
seatFurniture(cafeChair(P, -15.70, 9.0, -PI / 2, '#77887d'), 0.32);
poi({ id: 'coffee', x: -18.9, z: 7.8, rot: -PI / 2, text: 'Qəhvə hazırlayır', anim: 'drink', status: 'break' });
poi({ id: 'tea', x: -18.9, z: 9.5, rot: -PI / 2, text: 'Çay dəmləyir', anim: 'drink', status: 'break' });
poi({ id: 'kt1', x: -17.5, z: 9.0, rot: PI / 2, drop: SIT.cushion, front: 0.16, side: 0.58, text: 'Çay üstündə söhbət', anim: 'talk', status: 'break' });
poi({ id: 'kt2', x: -15.7, z: 9.0, rot: -PI / 2, drop: SIT.cushion, front: 0.16, side: 0.58, text: 'Qısa fasilə', anim: 'drink', status: 'break' });
// Elvinin şüşə otağı (1-ci mərhələnin şimal-şərq küncü)
floorPatch(-6.75, 0.75, 5.15, 5.1, carpetTex, 1.6, P, '#a6a797');
steelGlass(-9.5, -2, -9.5, 2.0, 3.36); steelGlass(-9.5, 3.5, -5.6, 3.5, 3.36);
{
  const doorway = new THREE.Group(); doorway.position.set(-9.5, 0, 3.5); P.add(doorway);
  box(doorway, 1.38, 0.064, 0.069, C.iron, 0, 3.36, -0.72, 0.012, false).rotation.y = PI / 2;
  box(doorway, 1.14, 3.03, 0.038, glass, 0.58, 1.535, 0, 0, false);
  for (const x of [0.014, 1.16]) box(doorway, 0.048, 3.13, 0.058, C.iron, x, 1.58, 0, 0.005, false);
  for (const y of [0.045, 3.11]) box(doorway, 1.18, 0.054, 0.058, C.iron, 0.58, y, 0, 0.005, false);
  box(doorway, 0.065, 0.235, 0.043, '#aa8c5d', 1.02, 1.16, 0.052, 0.01, false);
}
{
  const g = new THREE.Group(); g.position.set(-6.75, 0, 0.6); P.add(g);
  box(g, 2.2, 0.086, 1.0, ashSurface(DESK_TINT), 0, 0.732, 0, 0.042);
  const finish = ashSurface('#b88c67');
  box(g, 0.37, 0.69, 0.76, finish, -0.86, 0.352, 0.026, 0.052);
  for (const y of [0.217, 0.426, 0.602]) box(g, 0.307, 0.019, 0.024, C.iron, -0.86, y, -0.356, 0.006);
  box(g, 0.13, 0.69, 0.79, finish, 0.93, 0.349, 0.0, 0.062).rotation.z = 0.10;
  box(g, 1.66, 0.21, 0.081, linenSurface('#879285'), 0.03, 0.569, 0.376, 0.028);
  const tex = canvasTex(384, 240, appScreen('dash', seeded(1)));
  const scr = SCREENS.cmo = { tex, ctx: tex.userData.ctx, type: 'dash', w: 384, h: 240 };
  const m = monitor(g, 0, 0.775, 0.25, 0, 0.9, scr); m.userData.agentId = 'cmo'; screenMeshes.push(m);
  registerDesk(defOf('cmo'), clutter(g, defOf('cmo'), seeded(5), -0.8), scr);
  // stul masanın kənarından 0.3 m aralıdır (əvvəl 0.55 idi: əllər masaya çatmırdı)
  SEATS.cmo = { x: -6.75, z: -0.2, rot: 0, drop: SIT.chair }; DESKS.cmo.chair = chair(-6.75, -0.2, 0, '#2b2c2a'); addCost(-6.75, -0.2, 0.5, 5);
  B(-7.9, 0.1, -5.6, 1.1, 0.12);
  chair(-7.4, 2.2, PI, '#6b5a48'); chair(-6.1, 2.2, PI, '#6b5a48');
  shelf(-8.9, 1.8, PI / 2, 2.4, 7, 1.8); B(-9.3, 0.6, -8.7, 3.0, 0.05);
  poi({ id: 'cmo1', x: -7.4, z: 2.2, rot: PI, drop: SIT.chair, text: `${az(cmoName(), 'com')} müzakirə`, anim: 'talk', status: 'chat' });
  poi({ id: 'cmo2', x: -6.1, z: 2.2, rot: PI, drop: SIT.chair, text: `${az(cmoName(), 'dat')} iş göstərir`, anim: 'talk', status: 'chat' });
}
// birinci masa
table(-14.5, 3.2, 3, 1);
// ağ lövhə
{
  const wb = new THREE.Group(); wb.position.set(-11, 0, 7.6); wb.rotation.y = -0.3; P.add(wb);
  const tex = canvasTex(600, 400, (g, W, H) => {
    g.fillStyle = '#fbfbf8'; g.fillRect(0, 0, W, H); g.lineWidth = 4; g.lineCap = 'round';
    g.fillStyle = '#36546b'; g.font = `500 30px ${FONT}`; g.fillText('Novruz: ideyalar', 30, 50);
    g.strokeStyle = '#b4643f'; g.beginPath(); g.arc(150, 200, 70, 0, 7); g.stroke(); g.beginPath(); g.moveTo(220, 200); g.lineTo(330, 160); g.stroke();
    g.fillStyle = '#2b2d2f'; g.font = `400 24px ${FONT}`; ['səməni → yenilənmə', 'tonqal gecəsi?', 'şəkərbura qutusu'].forEach((t, i) => g.fillText('— ' + t, 340, 150 + i * 40));
  });
  box(wb, 1.9, 1.3, 0.04, '#dcd8cf', 0, 1.45, 0, 0.01);
  const sc = basicPlane(1.82, 1.22, tex); sc.position.set(0, 1.45, 0.025); wb.add(sc);
  for (const sx of [-0.85, 0.85]) { box(wb, 0.04, 1.4, 0.04, C.iron, sx, 0.7, 0, 0); box(wb, 0.05, 0.04, 0.5, C.iron, sx, 0.05, 0, 0); }
  B(-12, 7.2, -10, 8.0, 0.1);
  poi({ id: 'wb', x: -11.3, z: 8.6, rot: PI - 0.3, text: 'Ağ lövhəyə ideya yazır', anim: 'present', status: 'think' });
}
// Launjun mebeli görüş oturacaqlarının əvvəlki koordinatlarını saxlayır.
floorPatch(-7.8, 11.58, 4.77, 3.71, linenSurface('#d3c3ad'), 0.82);
sofa(-8.2, 13.1, 0, 3.6, '#b87759'); B(-10.1, 12.78, -6.3, 13.7, 0.05);
loungeTable(P, -8.2, 11.5); B(-9.01, 10.98, -7.39, 12.02, 0.07);
haloPendant(P, -8.2, 11.5, 2.65, 0.91);
armchair(-5.2, 11.2, -PI / 2, '#d8c5ae');
const SOFA_SEAT = 13.1 - 0.06; // divan z=13.1-də, üzü şimala: omba yastığın ön kənarından 0.2 m içəridə (studioSofa)
const SOFA1 = [[-9.25, SOFA_SEAT], [-8.2, SOFA_SEAT], [-7.15, SOFA_SEAT]], ARM1 = [-5.2, 11.2];
SOFA1.forEach(([x, z], i) => poi({ id: 'sofa' + i, x, z, rot: PI, drop: SIT.lounge, front: 0.42, text: ['Divanda fikirləşir', 'Telefonda trendlərə baxır', 'Podkast dinləyir'][i], anim: 'phone', status: 'break' }));
poi({ id: 'arm1', x: ARM1[0], z: ARM1[1], rot: -PI / 2, drop: SIT.lounge, front: 0.58, text: 'Jurnal vərəqləyir', anim: 'phone', status: 'break' });
// döşəmə lampası
standingLight(P, -4.8, 13.3); B(-5.02, 13.08, -4.58, 13.52, 0.05);
// pişik yatağı
export const CAT_BED = { x: -11.6, z: 12.9 };
{
  const bed = new THREE.Mesh(TG(0.28, 0.1, 10, 24), M('#a5583a', { r: 1 })); bed.rotation.x = -PI / 2; bed.position.set(CAT_BED.x, 0.08, CAT_BED.z); bed.castShadow = true; P.add(bed);
  const pad = new THREE.Mesh(CG(0.26, 0.26, 0.04, 20), M('#e9dcc6', { r: 1 })); pad.position.set(CAT_BED.x, 0.03, CAT_BED.z); P.add(pad);
  seatFurniture(pad, 0.38); // personajlar pişik yatağının üstündən keçmir (soft qat; pişiyin öz yolu hədəfə yenə çatır)
  cyl(P, 0.09, 0.08, 0.05, '#36546b', CAT_BED.x + 0.6, 0.025, CAT_BED.z - 0.1, 14);
}
// Girişin döşəkçəsi və qozdan hazırlanmış aşağı kandar.
{
  const mat = new THREE.Mesh(BG(2.2, 0.03, 1.1), M('#6b5a48')); mat.position.set(-14, 0.015, 13.3); mat.receiveShadow = true; P.add(mat);
  box(P, 2.26, 0.031, 0.19, '#887048', -14, 0.013, 13.95, 0.012, false);
  KB('coatRackStanding', -16.4, 13.4, 0); K(P, 'trashcan', -17.3, 13.5, 0, { s: 0.7 });
  B(-17.5, 13.1, -16.1, 13.8, 0.05);
}
// printer
box(P, 0.9, 0.85, 0.65, '#dedad2', -12, 0.425, -1.4, 0.03); box(P, 0.6, 0.04, 0.4, '#2a2b2a', -12, 0.87, -1.4, 0.005); B(-12.45, -1.73, -11.55, -1.07, 0.12);
poi({ id: 'printer', x: -12, z: -0.6, rot: PI, text: 'Maketləri çap edir', anim: 'idle', status: 'work' });
poi({ id: 'board1', x: -18.8, z: 0.2, rot: -PI / 2, text: 'Lövhədə tapşırıqlara baxır', anim: 'think', status: 'think' });
poi({ id: 'board2', x: -18.8, z: 1.8, rot: -PI / 2, text: 'Lövhəyə qeyd yapışdırır', anim: 'present', status: 'think' });
poi({ id: 'screen1', x: -18.7, z: 12.0, rot: -PI / 2, text: 'Ekrandakı rəqəmlərə baxır', anim: 'think', status: 'think' });
plants([[-19.2, -1.2, 1, true], [-4.8, 10.0, 0.9, true], [-10.3, -1.3, 0.8], [-16.2, 6.9, 0.8], [-12.6, 13.3, 0.7]],
  [[-15.3, -1.45, 1, true], [-17.8, -1.45, 0.8], [-10.05, 0.3, 0.9, true], [-19.3, 6.4, 0.8], [-9.3, 7.5, 0.9, true], [-5.7, 13.5, 0.8], [-19.4, 13.5, 0.8]]);
decorate();

/* 1-ci mərhələnin müvəqqəti arakəsmələri: şimal divarı (z=-2) və şərqdə alçaq divar (x=-4) */
at(PART1, 1);
wall(-4.0, 6, 0.3, 16.3, 0.25);
P = cutawayWall('z', -2.3);
studioWindowWall(P, -20.15, -3.85, -2.15, 8, MAP(wallTex));
{
  // Low storage meets the glazing without interrupting the walk through the CMO room.
  const casework = box(P, 4.52, 0.43, 0.44, ashSurface(), -15.65, 0.266, -1.73, 0.033);
  casework.name = 'studio-window-console';
  box(P, 4.48, 0.055, 0.48, ashSurface('#dcc3a5'), -15.65, 0.50, -1.73, 0.019);
  for (let i = 0; i < 5; i++) {
    const x = -17.45 + i * 0.9;
    box(P, 0.85, 0.375, 0.037, i % 2 ? '#819082' : '#a27a61', x, 0.266, -1.498, 0.010);
    box(P, 0.18, 0.018, 0.025, '#685444', x, 0.361, -1.471, 0.005, false);
  }
  B(-17.92, -1.95, -13.38, -1.47, 0.035, () => PART1.visible);
}
{ const clk = canvasTex(256, 256, (g) => { g.fillStyle = '#f7f4ee'; g.beginPath(); g.arc(128, 128, 120, 0, 7); g.fill(); g.strokeStyle = '#2b2d2f'; g.lineWidth = 10; g.stroke(); for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; g.fillStyle = '#2b2d2f'; g.fillRect(128 + Math.sin(a) * 96 - 3, 128 - Math.cos(a) * 96 - 3, 6, 6); } });
  const c = basicPlane(0.57, 0.57, clk, true); c.position.set(-19.37, 3.15, -1.90); P.add(c); }

/* =============== 2-ci mərhələ: divar sökülür, yan otaqlar =============== */
at(S2, 2);
floorRect(-20, -14, 8, -2); floorRect(-4, -2, 8, 14);
wall(2, 14.15, 12.3, 0.3, 0.25);
const west2 = cutawayWall('x', -20.3);
P = west2;
wall(-20.15, -8, 0.3, 12.3);
P = S2;
P = cutawayWall('z', -14.35);
studioWindowWall(P, -20.15, 8.0, -14.15, 15, MAP(wallTex));
P = S2;
// sökülən divarın yerində çuqun sütunlar
for (const [x, z] of [[-4, -2], [-4, 6], [-12, -2]]) { cyl(P, 0.16, 0.18, wallH, C.iron, x, wallH / 2, z, 16); cyl(P, 0.26, 0.26, 0.12, C.iron, x, wallH - 0.06, z, 16); B(x - 0.2, z - 0.2, x + 0.2, z + 0.2, 0.1); }
// Elvinin otağına şimal və şərq şüşəsi
steelGlass(-9.5, -2, -4, -2); steelGlass(-4, -2, -4, 3.5);
// dəyirmi görüş otağı (şimal-qərb)
export const slideTex = canvasTex(640, 360, (g, w, h) => {
  g.fillStyle = '#f4f2ed'; g.fillRect(0, 0, w, h); g.fillStyle = C.ink; g.font = `600 40px ${FONT}`; g.fillText('Bu həftə', 40, 76);
  g.font = `400 24px ${FONT}`; g.fillStyle = '#4c4a44';
  ['Klinika: yeni xidmət kampaniyası', 'Mebel mağazası: yay endirimi', 'Restoranlar: çatdırılma menyusu', 'Tətbiq: oktyabr hesabatı'].forEach((t, i) => g.fillText('— ' + t, 44, 140 + i * 46));
});
const MEET2 = [];
{
  floorPatch(-16.5, -10.5, 7, 7, carpetTex, 2, P, '#4f7d6c');
  haloPendant(P, -16.5, -10.5, 2.58, 1.02);
  steelGlass(-20, -7, -15, -7); steelGlass(-13, -14, -13, -9);
  rug(-16.5, -10.5, 4.4, 4.4, '#c9bfae');
  pedestalTable(P, -16.5, -10.5, 1.20, 0.78); B(-17.7, -11.7, -15.3, -9.3, 0.1);
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * PI * 2 + 0.2, x = -16.5 + Math.sin(a) * 1.8, z = -10.5 + Math.cos(a) * 1.8;
    const rot = Math.atan2(-16.5 - x, -10.5 - z);
    // dəyirmi masa ilə stulların arası dardır: stula yanından (front/side) yaxınlaşılır, masa ilə stulun arasından yox
    MEET2.push({ x, z, rot, drop: SIT.chair, front: 0.14, side: 0.6 }); chair(x, z, rot, '#6b5a48'); addCost(x, z, 0.45, 5);
  }
  const tv = basicPlane(3.0, 1.7, slideTex); tv.position.set(-19.97, 1.8, -10.5); tv.rotation.y = PI / 2; west2.add(tv);
  box(west2, 0.06, 1.8, 3.1, '#141514', -19.99, 1.8, -10.5, 0.01, false);
}
// telefon kabinələri (x=7 boyunca, qapısı qərbə baxır)
for (const [i, z] of [[0, -12.4], [1, -9.6]]) {
  const g = new THREE.Group(); g.position.set(6.9, 0, z); g.rotation.y = PI; P.add(g);
  box(g, 1.9, 2.4, 0.08, C.feltDark, 0, 1.2, -1.2, 0.01); box(g, 1.9, 2.4, 0.08, C.feltDark, 0, 1.2, 1.2, 0.01); box(g, 1.9, 0.08, 2.48, C.feltDark, 0, 2.4, 0, 0.01);
  box(g, 0.5, 0.4, 0.9, C.felt, -0.55, 0.22, 0, 0.04);
  const dg = new THREE.Mesh(BG(0.04, 2.3, 2.3), glass); dg.position.set(0.95, 1.15, 0); g.add(dg);
  B(5.95, z - 1.25, 7.85, z - 1.15, 0.05); B(5.95, z + 1.15, 7.85, z + 1.25, 0.05);
  // oturacaq qutusu x 7.2..7.7 (üstü 0.42): omba arxada, üz qapıya (qərbə)
  { const seatBox = new THREE.Object3D(); seatBox.position.set(7.45, 0, z); P.add(seatBox); seatFurniture(seatBox, 0.25, 0.45); }
  poi({ id: 'booth' + i, x: 7.47, z, rot: -PI / 2, drop: SIT.booth, text: 'Kabinədə telefonla danışır', anim: 'phone', status: 'chat' });
}
// ikinci masa və rəflər
table(2, 3.2, 3, 2);
shelf(-8.5, -13.6, 0, 3.6, 41); B(-10.3, -13.85, -6.7, -13.35, 0.05);
shelf(-1.5, -13.6, 0, 3.6, 43); B(-3.3, -13.85, 0.3, -13.35, 0.05);
poi({ id: 'books', x: -8.5, z: -12.7, rot: PI, text: 'Rəfdən kitab götürür', anim: 'idle', status: 'break' });
poi({ id: 'win1', x: -3.5, z: -12.6, rot: PI, text: 'Pəncərədən baxır', anim: 'drink', status: 'break' });
// ikinci divan küncü
floorPatch(2.0, 11.95, 5.97, 4.1, oakFloorSurface, 2.42, P, undefined, 0.74);
sofa(2.0, 13.1, 0, 3.6, C.greenSoft); B(0.1, 12.78, 3.9, 13.7, 0.05);
[[0.95, SOFA_SEAT], [2.0, SOFA_SEAT], [3.05, SOFA_SEAT]].forEach(([x, z], i) => poi({ id: 'sofb' + i, x, z, rot: PI, drop: SIT.lounge, front: 0.42, text: ['Kofe ilə dincəlir', 'Qeydlərinə baxır', 'Telefonda danışır'][i], anim: i === 2 ? 'phone' : 'drink', status: 'break' }));
P = west2;
poster(-19.97, 2.0, -4.4, PI / 2, 0.8, 1.12, '#33423e', 'Tətbiq 2.0', 'mobil tətbiq · 2025', '#8fc7a6');
P = S2;
plants([[-11.2, -13.3, 1, true], [7.2, 6.5, 1, true], [-5, -6, 0.9], [-1.5, -6.5, 0.8], [6.8, -3.8, 0.8]],
  [[-19.3, -6.2, 1, true], [7.3, 0.6, 0.9, true], [7.3, 11, 0.8], [2.6, -13.3, 0.9, true]]);

// 2-ci mərhələnin müvəqqəti şərq divarı (x=8, alçaq)
at(PART2, 2);
wall(8.0, 0, 0.3, 28.3, 0.25);

/* =============== 3-cü mərhələ: bütün mərtəbə =============== */
at(S3, 3);
floorRect(8, -14, 20, 14);
wall(14, 14.15, 12.3, 0.3, 0.25); wall(20.15, 0, 0.3, 28.6, 0.25);
P = cutawayWall('z', -14.35);
studioWindowWall(P, 8.0, 20.30, -14.15, 6, MAP(wallTex));
P = S3;
for (const [x, z] of [[8, -6], [8, 6]]) { cyl(P, 0.16, 0.18, wallH, C.iron, x, wallH / 2, z, 16); B(x - 0.2, z - 0.2, x + 0.2, z + 0.2, 0.1); }
// səs studiyası (şimal-şərq)
{
  const dark = M('#2f3a40', { o: 0.5, r: 0.1 });
  floorPatch(16.5, -10.75, 7, 6.5, carpetTex, 2, P, '#3b4a52');
  steelGlass(13, -14, 13, -7.5, 3.0, dark); steelGlass(14.4, -7.5, 20, -7.5, 3.0, dark);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) box(P, 0.9, 0.6, 0.06, (i + j) % 2 ? C.felt : C.feltDark, 15 + i * 1.15, 1.0 + j * 0.7, -13.95, 0.02, false);
  const g = new THREE.Group(); g.position.set(16.5, 0, -11.2); P.add(g);
  box(g, 2.8, 0.05, 1.0, C.walnut, 0, 0.75, 0, 0.01); for (const sx of [-1, 1]) box(g, 0.06, 0.73, 0.9, C.iron, sx * 1.3, 0.365, 0, 0);
  const kb = new THREE.Group(); kb.position.set(0, 0.78, 0.1); g.add(kb); box(kb, 1.3, 0.05, 0.3, '#1b1b1b', 0, 0, 0, 0.01);
  for (let i = 0; i < 24; i++) box(kb, 0.048, 0.02, 0.19, '#efece6', -0.6 + i * 0.052, 0.03, 0.04, 0, false);
  for (const sx of [-1.1, 1.1]) K(g, 'speakerSmall', sx, -0.3, 0, { y: 0.78 }); K(P, 'speaker', 19.2, -13.2, 0); K(P, 'speaker', 13.8, -13.2, 0);
  box(g, 0.9, 0.5, 0.03, '#161716', 0, 1.33, -0.35, 0.01);
  B(15.1, -11.7, 17.9, -10.7, 0.12);
  const gt = new THREE.Group(); gt.position.set(19, 0, -9); gt.rotation.set(0, -0.6, 0.15); P.add(gt);
  const gb = new THREE.Mesh(SG(0.26, 16, 12), M('#8a5a34')); gb.scale.set(1, 1.25, 0.35); gb.position.y = 0.42; gt.add(gb);
  const neck = new THREE.Mesh(BG(0.06, 0.85, 0.04), M('#3b2416')); neck.position.y = 1.05; gt.add(neck); B(18.7, -9.3, 19.3, -8.7, 0.05);
  chair(16.5, -10.0, PI, '#252625');
  poi({ id: 'studio', x: 16.5, z: -10.0, rot: PI, drop: SIT.chair, text: 'Studiyada jingle dinləyir', anim: 'idle', status: 'work' });
}
// iki masa
table(12.5, -3.0, 3, 3);
table(12.5, 3.4, 3, 3);
// mətbəx: şərq kənarında
kitchenette(P, P, 19.56, -3.45, PI, -1.19);
espressoMachine(P, 19.55, -4.6, PI);
refrigerator(P, 19.5, 0.2, PI);
B(19.2, -5.7, 20, 0.7, 0.1);
poi({ id: 'coffee3', x: 18.8, z: -4.6, rot: PI / 2, text: 'Qəhvə hazırlayır', anim: 'drink', status: 'break' });
poi({ id: 'fridge', x: 18.7, z: 0.2, rot: PI / 2, text: 'Soyuducuya baxır', anim: 'idle', status: 'break' });
floorPatch(18.6, -2.4, 2.8, 7.4, tileTex, 2.2);
// böyük launj (cənub-şərq) və stolüstü tennis
{
  haloPendant(P, 16.5, 10.8, 2.65, 0.91);
  floorPatch(16.5, 10.5, 7, 7, oakFloorSurface, 2.42, P, undefined, 0.81);
  rug(16.5, 10.5, 5, 4, '#6d8f80');
  sofa(16.5, 13.1, 0, 4.4, '#d3b896'); B(14.2, 12.78, 18.8, 13.7, 0.05);
  loungeTable(P, 16.5, 10.8); B(15.69, 10.28, 17.31, 11.32, 0.07);
  standingLight(P, 19.2, 12.8); B(19.0, 12.6, 19.4, 13.0, 0.05);
  K(P, 'televisionModern', 16.5, 8.1, PI, { y: 0 });
  studioStorage(P, 16.5, 8.1, PI, 2.36, 0.63, 52); B(15.32, 7.84, 17.68, 8.36, 0.07);
  armchair(13.6, 10.4, PI / 2); armchair(19.3, 10.4, -PI / 2);
  [[15.35, SOFA_SEAT], [16.5, SOFA_SEAT], [17.65, SOFA_SEAT]].forEach(([x, z], i) => poi({ id: 'sofc' + i, x, z, rot: PI, drop: SIT.lounge, front: 0.42, text: ['Divanda yarı uzanıb', 'Telefonda trendlərə baxır', 'Kitab oxuyur'][i], anim: 'phone', status: 'break' }));
  poi({ id: 'arm3', x: 13.6, z: 10.4, rot: PI / 2, drop: SIT.lounge, front: 0.58, text: 'Eskiz dəftərinə çəkir', anim: 'think', status: 'break' });
  shelf(19.8, 7.5, -PI / 2, 2.6, 51); B(19.4, 6.2, 20, 8.8, 0.05);
  // stolüstü tennis
  const pg = new THREE.Group(); pg.position.set(11.2, 0, 10.2); P.add(pg);
  box(pg, 2.6, 0.05, 1.45, '#2f5d4c', 0, 0.76, 0, 0.01); box(pg, 0.02, 0.15, 1.5, '#efece6', 0, 0.85, 0, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(pg, 0.05, 0.74, 0.05, C.iron, sx * 1.1, 0.37, sz * 0.6, 0);
  B(9.9, 9.45, 12.5, 10.95, 0.1);
  poi({ id: 'pong1', x: 9.5, z: 10.2, rot: PI / 2, text: 'Stolüstü tennis oynayır', anim: 'talk', status: 'break' });
  poi({ id: 'pong2', x: 12.9, z: 10.2, rot: -PI / 2, text: 'Stolüstü tennis oynayır', anim: 'talk', status: 'break' });
}
poster(19.97, 2.0, 4.0, -PI / 2, 0.8, 1.12, '#36546b', 'Yeni il', 'onlayn mağaza · 2025', '#f2c9a0');
plants([[8.8, -13.3, 1, true], [8.8, 13.2, 1, true], [19.2, 5.2, 0.9], [10, -6.5, 0.8]],
  [[13.3, 13.4, 0.8], [8.6, -5.2, 0.9, true], [19.3, 2.2, 0.9, true]]);

/* ---------------- mərhələ qruplarını birləşdir (masa/boş yer/şəxsi əşya qrupları dyn olduğu üçün toxunulmaz) ---------------- */
for (const { wall } of cutawayWalls) mergeStatic(wall);
for (const g of [S1, S2, S3, PART1, PART2]) mergeStatic(g);

/* ---------------- hər personajın iş yeri: bir dəfə qurulur, oturanda yerinə köçür ---------------- */
P = office; BUILD_STAGE = 1;
for (const t of TEAM) if (t.id !== 'cmo' && t.id !== 'seo') { SEATS[t.id] = station(SLOTS[0].x, SLOTS[0].dz, 1, t); DESKS[t.id].g.visible = false; DESKS[t.id].chair.visible = false; }
{
  // Nicatın guşəsi ortaq masaya köçmür: divara bağlıdır, işə götürüləndə görünür.
  const corner = mountNicatCorner(office);
  SEATS.seo = { x: NICAT_SEAT.x, z: NICAT_SEAT.z, rot: NICAT_SEAT.rot, drop: NICAT_SEAT.drop };
  for (const face of corner.screens) { face.userData.agentId = 'seo'; screenMeshes.push(face); }
  DESKS.seo = {
    items: corner.group, work: corner.group, chair: corner.chair, g: corner.group,
    on: corner.on, off: corner.off, scr: { active: false, revision: 0 },
  };
  corner.group.visible = false; corner.chair.visible = false;
  seatFurniture(corner.chair, 0.42);
  addCost(SEATS.seo.x, SEATS.seo.z, 0.5, 5);
  for (const r of corner.blocks) B(...r, 0.06, () => corner.group.visible);
}

/* ---------------- mərhələ: göstər, gizlət, naviqasiyanı yenidən qur ---------------- */
const VOID = { 1: [[-3.8, -14, 20, 14], [-20, -14, -3.8, -2.2]], 2: [[8.2, -14, 20, 14]], 3: [] };
function rebuildNav() {
  unblock(-20, -14, 20, 14, 0.5);
  for (const b of BLOCKS) if (b.stage <= STAGE.cur && (!b.vis || b.vis())) block(...b.r);
  for (const r of VOID[STAGE.cur]) block(...r, 0);
  clearSoft();
  for (const f of SEAT_FURNITURE) {
    if (f.stage > STAGE.cur || !f.obj.visible) continue;
    const { x, z } = f.obj.position;
    softBlock(x - f.hx, z - f.hz, x + f.hx, z + f.hz, 0.03);
  }
}
const anims = [];
function grow(g, on) {
  if (REDUCED.on) { g.visible = on; g.scale.y = 1; return; } // hərəkət azaldılıb: bina dərhal son vəziyyətə keçir
  g.visible = true; anims.push({ g, t: 0, from: on ? 0.02 : 1, to: on ? 1 : 0.02, hide: !on });
}
// Mərhələyə görə lampa nöqtələri: həmişə ≤4 PointLight (kit.js), intensivlik gecə artır
const LAMPS = {
  1: [[-14.5, 3.2, 0.65], [-8.2, 11.4, 0.6], [-17.6, 9.0, 0.55], [-6.75, 0.9, 0.47]],
  2: [[-14.5, 3.2, 0.76], [2, 3.2, 0.85], [-16.5, -10.5, 0.8], [-8.2, 11.4, 0.7]],
  3: [[-14.5, 3.2, 0.76], [2, 3.2, 0.85], [12.5, 0.2, 0.92], [16.5, 10.6, 0.85]],
};
setLampAnchors(LAMPS[1]);
export function updateOffice(dt) {
  updateNicatCorner();
  for (let i = anims.length - 1; i >= 0; i--) {
    const a = anims[i]; a.t = Math.min(1, a.t + dt / 1.4);
    const e = 1 - Math.pow(1 - a.t, 3); a.g.scale.y = a.from + (a.to - a.from) * e;
    if (a.t >= 1) { if (a.hide) a.g.visible = false; a.g.scale.y = 1; anims.splice(i, 1); }
  }
}
export const stageFor = n => (n <= 7 ? 1 : n <= 13 ? 2 : 3); // n = işçi sayı (Elvin daxil)
export function setStage(n, animate = true) {
  if (n === STAGE.cur && S1.visible) return false;
  const prev = STAGE.cur; STAGE.cur = n;
  for (const k of [2, 3]) { const on = k <= n; if (on !== (STAGE_G[k].visible && STAGE_G[k].scale.y > 0.5)) animate ? grow(STAGE_G[k], on) : (STAGE_G[k].visible = on); }
  const p1 = n === 1, p2 = n === 2;
  if (p1 !== PART1.visible) animate ? grow(PART1, p1) : (PART1.visible = p1);
  if (p2 !== PART2.visible) animate ? grow(PART2, p2) : (PART2.visible = p2);
  // mərhələdən kənar masada oturanlar içəridəki boş yerə köçür
  for (const sl of SLOTS) if (sl.who && sl.table.stage > n) { const who = sl.who; sl.who = null; assignSeat(who); }
  refreshTables(); rebuildNav(); setLampAnchors(LAMPS[n] || LAMPS[3]);
  return prev !== n;
}
S1.visible = true; S2.visible = false; S3.visible = false; PART1.visible = true; PART2.visible = false;

function refreshTables() {
  for (const T of TABLES) {
    const used = T.stage <= STAGE.cur && T.slots.some(s => s.who);
    if (used !== T.tg.visible) T.tg.visible = used;
    for (const s of T.slots) s.spare.visible = !s.who;
  }
}
// İşə götürüləndə: açıq mərhələdəki ilk boş yer. Oturacaq nöqtəsini qaytarır.
export function assignSeat(id) {
  // Nicatın yeri divardakı guşədir, ortaq masanın boş yerinə düşmür.
  if (id === 'seo') return SEATS.seo;
  if (!DESKS[id]?.g) return SEATS[id];
  let slot = SLOTS.find(s => s.who === id) || SLOTS.find(s => !s.who && s.table.stage <= STAGE.cur) || SLOTS.find(s => !s.who);
  if (!slot) return SEATS[id];
  slot.who = id;
  const d = DESKS[id], rot = slot.side > 0 ? 0 : PI;
  d.g.position.set(slot.x, 0, slot.dz); d.g.rotation.y = rot;
  const seat = SEATS[id]; Object.assign(seat, { x: slot.x, z: slot.dz - slot.side * SEAT_BACK, rot });
  d.chair.position.set(seat.x, 0, seat.z); d.chair.rotation.y = rot + FIX.chairDesk;
  addCost(seat.x, seat.z, 0.5, 5);
  refreshTables(); rebuildNav();
  return seat;
}
export const tableState = () => TABLES.map(T => T.tg.visible);
export function releaseSeat(id) {
  const slot = SLOTS.find(s => s.who === id); if (slot) slot.who = null;
  refreshTables(); rebuildNav();
}
// oturacağa necə yaxınlaşılır (front/side), çağıran bilməyəndə (scenarios.js görüş yerləri): görüş otağının stulları
export function seatApproach(x, z) {
  const near = s => s.drop != null && Math.abs(s.x - x) < 0.01 && Math.abs(s.z - z) < 0.01;
  return MEET2.find(near) || POIS.find(near) || null;
}
// görüş yerləri: kiçik ofisdə divan küncü, böyüyəndə dəyirmi görüş otağı
export function meetingSpots() {
  if (STAGE.cur >= 2) return { seats: MEET2, present: { x: -19.1, z: -10.5, rot: PI / 2 } };
  return { seats: [...SOFA1.map(([x, z]) => [x, z, PI]), [...ARM1, -PI / 2], [-10.6, 10.6, PI / 2], [-10.6, 11.8, PI / 2]].map(([x, z, rot], i) => ({ x, z, rot, drop: i < 4 ? SIT.lounge : null })), present: { x: -8.2, z: 10.0, rot: 0 } };
}
rebuildNav(); setLampAnchors(LAMPS[STAGE.cur]);

// Kenney Furniture Kit (CC0, kenney.nl): hazır 3D mebel. Hər model yüklənir, mərkəzə gətirilir (alt səthi y=0)
// və bizim dünyanın ölçüsünə böyüdülür (Kenney-də masa 0.38, bizdə 0.75 → ~1.95 dəfə).
import { THREE, toonify, glowMats } from './kit.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const KS = 1.95;
const NAMES = ['desk', 'deskCorner', 'chairDesk', 'chair', 'chairCushion', 'chairModernCushion', 'chairRounded', 'computerKeyboard', 'computerMouse', 'computerScreen', 'laptop',
  'loungeSofa', 'loungeSofaLong', 'loungeSofaCorner', 'loungeChair', 'loungeChairRelax', 'loungeDesignSofa', 'loungeSofaOttoman', 'tableCoffee', 'tableCoffeeGlass', 'tableRound', 'table', 'tableCross',
  'pottedPlant', 'plantSmall1', 'plantSmall2', 'plantSmall3', 'bookcaseOpen', 'bookcaseOpenLow', 'bookcaseClosedWide', 'books',
  'kitchenCabinet', 'kitchenCabinetDrawer', 'kitchenCabinetUpper', 'kitchenSink', 'kitchenFridge', 'kitchenFridgeLarge', 'kitchenCoffeeMachine', 'kitchenMicrowave', 'kitchenBar', 'kitchenBarEnd', 'kitchenBlender', 'toaster',
  'stoolBar', 'stoolBarSquare', 'rugRectangle', 'rugRound', 'rugRounded', 'rugSquare', 'rugDoormat', 'lampRoundFloor', 'lampSquareFloor', 'lampRoundTable', 'lampSquareCeiling', 'lampWall',
  'coatRackStanding', 'cardboardBoxClosed', 'cardboardBoxOpen', 'trashcan', 'televisionModern', 'speaker', 'speakerSmall', 'sideTable', 'sideTableDrawers', 'radio',
  'pillow', 'pillowBlue', 'pillowLong', 'ceilingFan', 'bench', 'benchCushion', 'cabinetTelevision', 'bear'];
const SRC = {}; // ad → { scene, size: Vector3 } (mərkəzlənmiş, KS ilə böyüdülmüş)
const loader = new GLTFLoader();

// Vahid palitra: Kenney-nin əsas rəngləri isti neytrallara və tünd yaşıl vurğuya (#1f5f4a) çəkilir. Ad → rəng.
const PAL = { wood: '#c79d74', metal: '#b8bdbc', metalMedium: '#5d6a66', metalDark: '#3f4846', carpet: '#9a8672' };
const remap = src => {
  if (src.isMeshToonMaterial) return src;
  const m = src.clone(); const p = PAL[m.name]; if (p) m.color.set(p);
  return toonify(m);
};
let glowDone = false;
function convert(o) {
  const conv = m => {
    const t = remap(m);
    if (m.name === 'lamp' && !glowDone) { glowDone = true; t.userData.glow = true; glowMats.push({ mat: t, base: new THREE.Color('#ffd98a') }); }
    return t;
  };
  o.material = Array.isArray(o.material) ? o.material.map(conv) : conv(o.material);
}

// Yükləmə irəliləyişi: #loading üzərində --load (0..1) və aria-valuenow; uğursuz fayl ümumi yüklənməni dayandırmır.
export const kenneyProgress = { done: 0, total: NAMES.length, failed: 0, cb: null };
function progress() {
  const f = kenneyProgress.done / kenneyProgress.total, el = document.getElementById('loading');
  if (el) { el.style.setProperty('--load', f.toFixed(3)); el.setAttribute('role', 'progressbar'); el.setAttribute('aria-valuemin', '0'); el.setAttribute('aria-valuemax', '100'); el.setAttribute('aria-valuenow', String(Math.round(f * 100))); }
  kenneyProgress.cb?.(f);
}

const loadAll = Promise.all(NAMES.map(n => new Promise(res => {
  const fin = () => { kenneyProgress.done++; progress(); res(); };
  loader.load(`models/kenney/${n}.glb`, g => {
    try {
      const s = g.scene; s.scale.multiplyScalar(KS); s.updateMatrixWorld(true);
      const b = new THREE.Box3().setFromObject(s), c = b.getCenter(new THREE.Vector3());
      const wrap = new THREE.Group(); s.position.sub(new THREE.Vector3(c.x, b.min.y, c.z)); wrap.add(s);
      s.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; convert(o); } });
      SRC[n] = { scene: wrap, size: b.getSize(new THREE.Vector3()) };
    } catch (e) { console.warn('Kenney modeli işlənmədi:', n, e); kenneyProgress.failed++; }
    fin();
  }, undefined, () => { console.warn('Kenney modeli yüklənmədi:', n); kenneyProgress.failed++; fin(); });
}))).then(() => true);
// şəbəkə asılsa da ilk kadr gecikməsin: 20 s-dən sonra gələnlərlə davam edirik
let loaded = false; loadAll.then(() => { loaded = true; });
export const kenneyReady = Promise.race([loadAll, new Promise(res => setTimeout(() => { if (!loaded) console.warn('Kenney modelləri gec gəldi, davam edirik'); res(true); }, 20000))]);

// Model nüsxəsi: parent-ə əlavə olunur. o.color: əsas materialı rəngləmək (məs. divan parçası), o.s: əlavə miqyas.
// Model yoxdursa boş Group qaytarılır (çağıranlar .visible/.position yazır, tətbiq çökməsin).
const tinted = new Map();
const tint = (mat, color) => { const k = mat.uuid + color; let t = tinted.get(k); if (!t) { t = mat.clone(); t.color = new THREE.Color(color); tinted.set(k, t); } return t; };
export function K(parent, name, x, z, rot = 0, o = {}) {
  const src = SRC[name];
  const m = src ? src.scene.clone(true) : new THREE.Group();
  if (src && o.color) m.traverse(c => { if (c.isMesh && (!o.only || o.only.test(c.material.name || ''))) c.material = tint(c.material, o.color); });
  m.position.set(x, o.y || 0, z); m.rotation.y = rot; if (o.s) m.scale.setScalar(o.s);
  parent.add(m);
  return m;
}
// fırlanmadan sonra modelin yerdə tutduğu sahə: [x0, z0, x1, z1]
export function footprint(name, x, z, rot = 0, s = 1) {
  const sz = SRC[name]?.size; if (!sz) return [x, z, x, z];
  const c = Math.abs(Math.cos(rot)), sn = Math.abs(Math.sin(rot));
  const w = (sz.x * c + sz.z * sn) * s / 2, d = (sz.x * sn + sz.z * c) * s / 2;
  return [x - w, z - d, x + w, z + d];
}
export const sizeOf = name => SRC[name]?.size;

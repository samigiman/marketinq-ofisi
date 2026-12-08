// Ofis personajları: ortaq animasiya skeleti, müxtəlif siluet, saç və qatlı geyimlər.
// Qaytarılan hissələr agents.js-in animasiyası ilə uyğundur: legL/legR (omba), kneeL/kneeR (diz), armL/armR (çiyin) və
// elbowL/elbowR (dirsək) fırlanır, head başın altından, eyes göz qırpanda (scale.y), mouth danışanda (scale.y) və əhvalda (rotation.z) dəyişir.
// Performans: ayaqlar və qollar on iki sümüklü bir SkinnedMesh-dir (1 çəkiliş), baş və gövdənin çılpaq mesh-ləri bir vertex-rəngli
// mesh-ə birləşdirilir (personaj başına ~9 çəkiliş çağırışı), ilkin geometriyalar keşlənir.
// Müxtəliflik: rola görə bədən nisbətləri, 4 üz üslubu, aksesuarlar və hər rola bir "imza" əşya. Hündürlük (hipY) hamıda eynidir:
// agents.js oturma ofsetini sabit götürür.
import { THREE, M, geo, vcMat } from './kit.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { hash } from './util.js';

export const FEMALE = new Set(['marketer', 'brand', 'artdir', 'junior', 'uiux', 'smm', 'smmcopy', 'strateg', 'pr', 'crm']);
export const SKIRT = new Set(['brand', 'junior', 'pr', 'crm', 'strateg']);
export const BEARD = new Set(['cmo', 'composer', 'account', 'video']);
const SHORT_SLEEVES = new Set(['smm', 'video', 'community', 'motion']);
const PANTS = ['#2f3640', '#3b3a36', '#34495e', '#4a4136', '#283040', '#5b4a3a'];
const SHOES = ['#2a2523', '#5a4434', '#e9e4da', '#1f2124'];
const IRIS = ['#584030', '#45362a', '#596051', '#46575c'];
const WARDROBE = [
  { kind: 'blazer', base: '#2e3c3d', lining: '#eee4d0' },
  { kind: 'cardigan', base: '#615740', lining: '#eee4d7' },
  { kind: 'shirt', base: '#d8c5a9', lining: '#e9dcc6' },
  { kind: 'vest', base: '#746451', lining: '#ebdfc9' },
];
const ACC = ['#1f5f4a', '#c9824b', '#e2b23a', '#36546b', '#7a3e33', '#8fa39a'];
export const LEG_RIG = { hip: 0.6, thigh: 0.28, shin: 0.26, sole: 0.06 };

// rola görə nisbətlər: sh = çiyin/gövdə eni, bl = qarın, hd = baş ölçüsü
const BUILD = {
  cmo: { sh: 1.12, hd: 0.98 }, marketer: { sh: 1.0 }, brand: { sh: 0.92 }, pm: { sh: 1.05 }, account: { sh: 1.08, bl: 0.5 },
  artdir: { sh: 0.95, hd: 1.03 }, designer: { sh: 0.95 }, junior: { sh: 0.88, hd: 1.12 }, motion: { sh: 0.96 }, video: { sh: 1.12, bl: 0.3 },
  uiux: { sh: 0.94 }, smm: { sh: 1.0 }, smmcopy: { sh: 0.92 }, copy: { sh: 0.98 }, strateg: { sh: 0.9 }, community: { sh: 1.08 },
  pr: { sh: 0.94, hd: 1.04 }, target: { sh: 1.0 }, ppc: { sh: 1.02 }, digital: { sh: 1.04 }, seo: { sh: 0.96 }, analyst: { sh: 1.0, bl: 0.25 },
  crm: { sh: 0.93 }, composer: { sh: 1.06, bl: 0.45 },
};
// 4 üz üslubu: göz (en, hündürlük, parıltı sayı), qaş əyilməsi, ağız (radius, qövs)
const FACES = [
  { eye: [1, 1, 1], brow: 0.05, mouth: [0.028, Math.PI] },                    // yumru: mehriban
  { eye: [1.15, 1.2, 2], brow: -0.2, mouth: [0.036, Math.PI] },               // parlaq: iri gözlər, geniş gülüş
  { eye: [1.0, 0.62, 1], brow: 0.0, mouth: [0.02, Math.PI * 0.85], low: 0.015 }, // sakit: yarımqapalı göz
  { eye: [0.8, 0.85, 1], brow: 0.32, mouth: [0.03, Math.PI * 0.62], smirk: true }, // iti: dar göz, yarımgülüş
];

// 3 pilləli cizgi kölgəsi paylaşılır (kit.js). cat.js və başqaları bundan istifadə edir.
export const toon = (color, o = {}) => M(color, o);
const VC = vcMat;

const mk = (cls, ...a) => geo(cls.name + a.join('|'), () => new cls(...a));
const sphere = (r, w = 20, h = 14) => mk(THREE.SphereGeometry, r, w, h);
const capsule = (r, len) => mk(THREE.CapsuleGeometry, r, len, 6, 14);
const BoxG = (w, h, d) => mk(THREE.BoxGeometry, w, h, d);
const CylG = (a, b, h, s = 16) => mk(THREE.CylinderGeometry, a, b, h, s);
const TorG = (r, t, a = Math.PI * 2, rs = 8, ts = 20) => mk(THREE.TorusGeometry, r, t, rs, ts, a);

const add = (p, g, mat, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => {
  const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; p.add(m); return m;
};

// Qrupdakı çılpaq mesh-ləri bir vertex-rəngli mesh-ə birləşdirir. userData.keep olanlar ayrıca qalır (ağız, animasiyalı hissələr).
function bake(group) {
  const parts = [], rm = [];
  for (const m of group.children) {
    if (!m.isMesh || m.userData.keep) continue;
    m.updateMatrix();
    let g = m.geometry.clone().applyMatrix4(m.matrix);
    if (g.index) g = g.toNonIndexed();
    g.deleteAttribute('uv');
    const n = g.attributes.position.count, c = new Float32Array(n * 3), k = m.userData.col || m.material.color;
    for (let i = 0; i < n; i++) { c[i * 3] = k.r; c[i * 3 + 1] = k.g; c[i * 3 + 2] = k.b; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    parts.push(g); rm.push(m);
  }
  if (!parts.length) return;
  rm.forEach(m => group.remove(m));
  const mesh = new THREE.Mesh(mergeGeometries(parts, false), VC); mesh.castShadow = true; group.add(mesh);
}

export function buildCute(def, top) {
  // Cins: ayarlarda seçilibsə (def.gender: 'f' | 'm') o, yoxsa rola görə standart görünüş.
  // Cins standartın əksinə dəyişibsə saqqal, ətək və uzun saç ona uyğunlaşır (kişidə uzun saç/topuz → qısa).
  const id = def.id, h = hash(id), fem = def.gender ? def.gender === 'f' : FEMALE.has(id);
  const L = !fem && (def.look.style === 'long' || def.look.style === 'bun') ? { ...def.look, style: 'short' } : def.look;
  const beard = BEARD.has(id) && !fem, skirt = SKIRT.has(id) && fem;
  const B = BUILD[id] || {}, sh = B.sh ?? 1, bl = B.bl ?? 0, hd = B.hd ?? 1;
  const F = FACES[hash(id + 'face') % FACES.length];
  const root = new THREE.Group();
  const short = SHORT_SLEEVES.has(id);
  const wardrobe = id === 'seo'
    ? { kind: 'shirt', base: '#3dcc74', lining: '#f4f7f2' }
    : (L.acc === 'tie' ? WARDROBE[0] : WARDROBE[hash(id + 'wardrobe') % WARDROBE.length]);
  const { kind, base, lining } = wardrobe;
  const clothColor = new THREE.Color(id === 'seo' ? '#3dcc74' : top).lerp(new THREE.Color(base), id === 'seo' ? 0 : 0.25);
  const skin = toon(L.skin), hair = toon(L.hair), shirt = toon(clothColor);
  const contrast = toon(lining), seam = toon(clothColor.clone().multiplyScalar(0.72));
  const pants = toon(L.pants || PANTS[h % PANTS.length]), shoe = toon(SHOES[h % SHOES.length]);
  const acc1 = toon(ACC[h % ACC.length]), dark = toon('#2a2826');
  const hipY = LEG_RIG.hip, KNEE = LEG_RIG.thigh, SHIN = LEG_RIG.shin, ELBOW = 0.2, FOREARM = 0.23;
  const torso = new THREE.Group(), upper = new THREE.Group();
  torso.position.y = hipY; upper.position.y = -hipY; root.add(torso); torso.add(upper);

  // Omba, diz və ayaq biləyi. Çiyin, dirsək və bilək. Bütün ətraflar bir SkinnedMesh-də qalır.
  // Oturanda bud oturacaq üstündə irəli uzanır, baldır dizdən aşağı sallanır. Qol dirsəkdən bükülür: klaviatura, telefon, fincan
  // üçün əl bədənin qabağına gəlir (düz çubuq qol yox). Hissələr sümüyə sərt bağlıdır (hər vertex bir sümük).
  const bones = [], limbParts = [];
  const part = (bone, g, mat, x, y, z, s = [1, 1, 1], rx = 0) => limbParts.push({ g, col: mat.color, bone, m: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, 0)), new THREE.Vector3(...s)) });
  const leg = x => {
    const hip = new THREE.Bone(); hip.position.set(x, hipY, 0); root.add(hip);
    const knee = new THREE.Bone(); knee.position.set(0, -KNEE, 0); hip.add(knee);
    const foot = new THREE.Bone(); foot.position.y = -SHIN; knee.add(foot);
    const bi = bones.length; bones.push(hip, knee, foot);
    part(bi, capsule(0.085, 0.2), pants, x, hipY - 0.15, 0);
    part(bi + 1, capsule(0.08, 0.15), pants, x, hipY - 0.37, 0);
    part(bi + 2, sphere(0.1, 12, 8), shoe, x, hipY - KNEE - SHIN + 0.01, 0.041, [0.84, 0.52, 1.34]);
    part(bi + 2, sphere(0.1, 12, 8), toon('#2d2924'), x, 0.025, 0.045, [0.87, 0.22, 1.37]);
    return [hip, knee, foot];
  };
  const [legL, kneeL, footL] = leg(0.1), [legR, kneeR, footR] = leg(-0.1);
  // qollar: çiyindən asılır, dirsək çiyindən ELBOW qədər aşağıdadır
  const SH = hipY + 0.52, AX = 0.245 * sh;
  const sleeve = kind === 'vest' && !short ? contrast : shirt;
  const arm = x => {
    const sho = new THREE.Bone(); sho.position.set(x, SH, 0); upper.add(sho);
    const el = new THREE.Bone(); el.position.set(0, -ELBOW, 0); sho.add(el);
    const hand = new THREE.Bone(); hand.position.y = -FOREARM; el.add(hand);
    const bi = bones.length; bones.push(sho, el, hand);
    if (short) { part(bi, capsule(0.068, 0.12), shirt, x, SH - 0.1, 0); part(bi + 1, capsule(0.058, 0.14), skin, x, SH - 0.27, 0); }
    else {
      part(bi, capsule(0.066, 0.13), sleeve, x, SH - 0.1, 0);
      part(bi + 1, capsule(0.064, 0.13), sleeve, x, SH - 0.3, 0);
      part(bi + 1, CylG(0.06, 0.055, 0.038, 10), contrast, x, SH - 0.39, 0);
    }
    part(bi + 2, sphere(0.066, 12, 10), skin, x, SH - ELBOW - FOREARM, 0.01, [0.7, 1.05, 0.65]);
    return [sho, el, hand, bi + 1];
  };
  const [armL, elbowL, handL, foreL] = arm(AX), [armR, elbowR, handR, foreR] = arm(-AX);
  // biləkdə saat/qolbaq (sx: 1 sol, -1 sağ): dirsək sümüyü ilə hərəkət edir
  const wrist = (sx, g, mat) => part(sx > 0 ? foreL : foreR, g, mat, sx * AX, SH - 0.37, 0, [1, 1, 1], Math.PI / 2);

  // Gövdə və geyim detallarının hamısı eyni sümüyə bağlıdır.
  add(upper, capsule(0.205, 0.25), shirt, 0, hipY + 0.31, 0, sh, 1, 0.82);
  if (bl) add(upper, sphere(0.19), shirt, 0, hipY + 0.2, 0.047, 1 + bl * 0.12, 0.95, 0.78 + bl * 0.23);
  if (skirt) add(root, CylG(0.21, 0.285, 0.32, 20), pants, 0, hipY - 0.01, 0);
  else add(root, capsule(0.19, 0.04), pants, 0, hipY + 0.02, 0, 1.03 * sh, 1, 0.86);
  const closure = kind === 'blazer' || kind === 'cardigan';
  const detail = closure ? contrast : seam;
  add(upper, TorG(0.082, 0.015), closure || kind === 'vest' ? contrast : seam, 0, hipY + 0.61, 0.02).rotation.x = Math.PI / 2;
  for (const sx of [-1, 1]) {
    const collar = add(upper, BoxG(kind === 'blazer' ? 0.047 : 0.026, closure ? 0.2 : 0.085, 0.012),
      detail, sx * 0.057, hipY + (closure ? 0.488 : 0.563), closure ? 0.159 : 0.116);
    collar.rotation.z = sx * (closure ? -0.39 : -0.63);
  }
  add(upper, BoxG(0.012, 0.22, 0.01), seam, 0, hipY + 0.29, 0.169);
  for (let i = 0; i < 3; i++) add(upper, sphere(0.009, 8, 6), detail, 0, hipY + 0.22 + i * 0.066, 0.179);
  if (L.acc === 'tie') add(upper, BoxG(0.027, 0.18, 0.016), toon('#803f36'), 0, hipY + 0.45, 0.174);
  if (kind === 'shirt') add(upper, BoxG(0.086, 0.065, 0.011), seam, -0.092, hipY + 0.42, 0.151);

  // baş
  const head = new THREE.Group(); head.position.set(0, hipY + 0.66, 0); head.scale.set(0.82 * hd, 0.9 * hd, 0.84 * hd); upper.add(head);
  add(head, CylG(0.06, 0.07, 0.1, 12), skin, 0, 0.02, 0);
  const C = 0.27; // başın mərkəzi
  add(head, sphere(0.26), skin, 0, C, 0, 1, 0.99, 0.95);
  for (const sx of [-1, 1]) add(head, sphere(0.05), skin, sx * 0.25, C - 0.01, 0, 0.5, 1, 0.8); // qulaqlar
  add(head, sphere(0.034), toon(new THREE.Color(L.skin).multiplyScalar(0.94)), 0, C - 0.044, 0.24, 0.63, 1.1, 0.76);
  // gözlər: qara, parlaq nöqtə ilə (blink üçün ayrı qrup)
  const eyes = [], cheekCol = new THREE.Color(L.skin).lerp(new THREE.Color('#c37871'), 0.18);
  const [ew, eh, hl] = F.eye;
  for (const sx of [-1, 1]) {
    const e = new THREE.Group(); e.position.set(sx * 0.085, C + 0.02 - (F.low || 0), 0.222); head.add(e);
    add(e, sphere(0.04, 12, 8), toon('#eee2d3'), 0, 0, 0, ew, 0.63 * eh, 0.46);
    add(e, sphere(0.025, 12, 8), toon(IRIS[hash(id + 'eyes') % IRIS.length]), 0.006, 0, 0.016, 0.72, eh, 0.4);
    add(e, sphere(0.013, 10, 8), dark, 0.006, 0, 0.024, 0.82, 1, 0.4);
    add(e, sphere(0.007, 8, 6), toon('#fff3de'), 0.013, 0.012 * eh, 0.029);
    if (hl > 1) add(e, sphere(0.007), toon('#ffffff'), -0.012, -0.012, 0.02);
    bake(e); eyes.push(e);
    add(head, capsule(0.011, 0.05), hair, sx * 0.088, C + 0.105 - (F.low ? 0.02 : 0), 0.228).rotation.z = Math.PI / 2 + sx * F.brow; // qaş
    const ck = add(head, sphere(0.034), toon('#e8a3a0'), sx * 0.15, C - 0.06, 0.205, 1, 0.7, 0.4); ck.userData.col = cheekCol;
    if (fem && h % 3 !== 0) add(head, capsule(0.005, 0.025), dark, sx * 0.118, C + 0.052, 0.236).rotation.z = Math.PI / 2 - sx * 0.7; // kirpik
  }
  if (h % 6 === 0) for (const [fx, fy] of [[-0.14, -0.025], [-0.115, -0.045], [0.115, -0.045], [0.14, -0.025], [-0.09, -0.05], [0.09, -0.05]]) add(head, sphere(0.007), toon('#8a5a3a'), fx, C + fy, 0.232); // sommuqlar
  const [mr, ma] = F.mouth;
  const mouth = new THREE.Mesh(geo(`mouth${mr}|${ma}|${F.smirk}`, () => { const g = new THREE.TorusGeometry(mr, 0.008, 6, 12, ma); if (!F.smirk) g.rotateZ((Math.PI - ma) / 2); return g; }), toon('#7a3e3a'));
  mouth.position.set(0, C - 0.1, beard ? 0.255 : 0.236); mouth.rotation.z = Math.PI; mouth.userData.keep = true; head.add(mouth);

  // saç
  const cap = (r = 0.275, tilt = -0.32) => { const m = add(head, mk(THREE.SphereGeometry, r, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.52), hair, 0, C, -0.005); m.rotation.x = tilt; return m; };
  const style = L.style;
  if (style === 'cap') {
    const hat = toon('#3f4a44');
    add(head, mk(THREE.SphereGeometry, 0.28, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.42), hat, 0, C + 0.01, 0).rotation.x = -0.15;
    add(head, mk(THREE.CylinderGeometry, 0.17, 0.17, 0.02, 20, 1, false, -Math.PI / 2, Math.PI), hat, 0, C + 0.1, 0.17).rotation.x = 0.1;
  } else {
    cap();
    if (style === 'short') {
      const swept = add(head, sphere(0.125), hair, 0.035, C + 0.198, 0.137, 1.54, 0.45, 0.82);
      swept.rotation.z = h % 2 ? 0.24 : -0.19;
      add(head, capsule(0.035, 0.125), hair, -0.108, C + 0.214, 0.155, 1, 1, 0.6).rotation.z = -0.92;
    }
    if (style === 'long') {
      add(head, capsule(0.2, 0.22), hair, 0, C - 0.1, -0.11, 1.25, 1, 0.6);
      for (const sx of [-1, 1]) add(head, capsule(0.06, 0.24), hair, sx * 0.22, C - 0.07, 0.05);
      add(head, sphere(0.14), hair, -0.04, C + 0.19, 0.12, 1.5, 0.45, 0.7);
    }
    if (style === 'bun') { add(head, sphere(0.11), hair, 0, C + 0.27, -0.1); add(head, sphere(0.12), hair, 0, C + 0.19, 0.13, 1.6, 0.4, 0.7); }
    if (style === 'curly') for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; add(head, sphere(0.075), hair, Math.sin(a) * 0.2, C + 0.17 + Math.cos(a * 2) * 0.03, Math.cos(a) * 0.18 - 0.03); }
    if (fem && style === 'short') add(head, capsule(0.18, 0.08), hair, 0, C - 0.05, -0.12, 1.3, 1, 0.6); // qısa qadın saçı: arxadan bob
  }
  if (beard) add(head, sphere(0.17), hair, 0, C - 0.13, 0.1, 1.15, 0.62, 0.72);
  else if (!fem && h % 5 === 0) add(head, capsule(0.012, 0.07), hair, 0, C - 0.07, 0.245).rotation.z = Math.PI / 2; // bığ

  // üz/baş aksesuarları
  if (L.acc === 'glasses') {
    const fr = dark, square = h % 2 === 0;
    for (const sx of [-1, 1]) {
      if (square) { add(head, BoxG(0.1, 0.007, 0.008), fr, sx * 0.085, C + 0.066, 0.245); add(head, BoxG(0.1, 0.007, 0.008), fr, sx * 0.085, C - 0.026, 0.245); add(head, BoxG(0.007, 0.092, 0.008), fr, sx * 0.135, C + 0.02, 0.245); add(head, BoxG(0.007, 0.092, 0.008), fr, sx * 0.035, C + 0.02, 0.245); }
      else add(head, TorG(0.048, 0.008, Math.PI * 2, 6), fr, sx * 0.085, C + 0.02, 0.245);
    }
    add(head, BoxG(0.06, 0.01, 0.01), fr, 0, C + 0.03, 0.25);
  }
  if (L.acc === 'headphones') {
    const band = add(head, TorG(0.28, 0.022, Math.PI, 8, 24), toon('#2a2a2a'), 0, C + 0.01, 0);
    for (const sx of [-1, 1]) add(head, CylG(0.075, 0.075, 0.05), toon('#2a2a2a'), sx * 0.27, C, 0).rotation.z = Math.PI / 2;
    band.castShadow = false;
  }
  if (L.acc === 'beret') add(head, sphere(0.2), toon('#5a2e2a'), 0.04, C + 0.25, -0.02, 1.25, 0.35, 1.2).rotation.z = -0.25;
  if (fem && h % 3 === 0) for (const sx of [-1, 1]) add(head, sphere(0.018), toon('#e2b23a'), sx * 0.262, C - 0.07, 0.01); // sırğa

  // imza əşya: hər rola bir (bədənə taxılan: tipləmə/hərəkət zamanı havada qalmasın)
  const chest = (g, mat, x, y, z, sx, sy, sz) => add(upper, g, mat, x, hipY + y, z, sx, sy, sz);
  const SIG = {
    cmo: () => { chest(BoxG(0.05, 0.05, 0.015), toon('#f1ede6'), 0.1, 0.46, 0.172); for (const sx of [-1, 1]) chest(BoxG(0.03, 0.2, 0.012), toon('#1a1c20'), sx * 0.075, 0.46, 0.178).rotation.z = -sx * 0.35; },
    marketer: () => { chest(TorG(0.11, 0.008, Math.PI * 2, 6), acc1, 0, 0.5, 0.05).rotation.x = Math.PI / 2 - 0.5; chest(BoxG(0.08, 0.11, 0.01), toon('#1f5f4a'), 0, 0.36, 0.178); },
    brand: () => { for (let i = 0; i < 3; i++) chest(sphere(0.016), toon(['#c9824b', '#1f5f4a', '#e2b23a'][i]), -0.11 + i * 0.03, 0.46, 0.185); },
    pm: () => { chest(BoxG(0.1, 0.04, 0.012), toon('#f3d36b'), -0.09, 0.44, 0.178); add(head, CylG(0.006, 0.006, 0.12, 6), toon('#c9b48a'), 0.2, C + 0.07, 0.04).rotation.z = 0.3; },
    account: () => wrist(1, TorG(0.055, 0.012, Math.PI * 2, 6), toon('#d9b24a')),
    artdir: () => { chest(TorG(0.115, 0.04, Math.PI * 2, 8), toon('#b4643f'), 0, 0.56, 0.02).rotation.x = Math.PI / 2 - 0.15; chest(BoxG(0.07, 0.3, 0.025), toon('#b4643f'), 0.09, 0.44, 0.172); },
    designer: () => { add(head, CylG(0.006, 0.006, 0.12, 6), toon('#e2b23a'), -0.2, C + 0.07, 0.04).rotation.z = -0.3; chest(CylG(0.005, 0.005, 0.1, 6), toon('#1d1d1d'), -0.1, 0.46, 0.18); },
    junior: () => { chest(BoxG(0.32, 0.38, 0.13), toon('#e8a3a0'), 0, 0.36, -0.2); chest(BoxG(0.2, 0.14, 0.04), toon('#c97f7c'), 0, 0.26, -0.28); },
    motion: () => { chest(TorG(0.12, 0.018, Math.PI * 2, 8), toon('#2a2a2a'), 0, 0.53, 0.01).rotation.x = Math.PI / 2 - 0.4; for (const sx of [-1, 1]) chest(CylG(0.04, 0.04, 0.03), toon('#2a2a2a'), sx * 0.1, 0.4, 0.17).rotation.x = Math.PI / 2; },
    video: () => { chest(BoxG(0.2, 0.12, 0.09), toon('#1b1b1b'), 0, 0.32, 0.2); chest(CylG(0.04, 0.05, 0.06), toon('#2d2f33'), 0, 0.32, 0.27).rotation.x = Math.PI / 2; chest(BoxG(0.02, 0.2, 0.012), toon('#1b1b1b'), 0, 0.5, 0.18); },
    uiux: () => { const s = chest(BoxG(0.03, 0.5, 0.015), acc1, 0, 0.36, 0.0, 1, 1, 12); s.rotation.z = 0.7; chest(BoxG(0.17, 0.13, 0.07), acc1, 0.2, 0.08, -0.14); },
    smm: () => { for (const sx of [-1, 1]) add(head, sphere(0.02), toon('#f1ede6'), sx * 0.263, C - 0.03, 0.02); },
    smmcopy: () => { chest(TorG(0.115, 0.03, Math.PI * 2, 8), toon('#c9bfae'), 0, 0.56, 0.02).rotation.x = Math.PI / 2 - 0.1; },
    copy: () => { add(head, CylG(0.006, 0.006, 0.12, 6), toon('#c9b48a'), 0.2, C + 0.06, 0.04).rotation.z = 0.3; chest(BoxG(0.11, 0.13, 0.025), toon('#7a3e33'), 0.1, 0.04, -0.17); },
    strateg: () => { chest(sphere(0.018), acc1, 0.103, 0.43, 0.164); },
    community: () => { const bm = add(head, capsule(0.006, 0.12), dark, 0.235, C - 0.05, 0.14); bm.rotation.x = Math.PI / 2; bm.rotation.z = 0.5; add(head, sphere(0.014), dark, 0.18, C - 0.1, 0.2); },
    pr: () => { for (const sx of [-1, 1]) add(head, BoxG(0.09, 0.03, 0.01), toon('#1a1a1a'), sx * 0.07, C + 0.2, 0.2).rotation.x = -0.5; },
    target: () => { chest(TorG(0.035, 0.007, Math.PI * 2, 6, 14), toon('#b4643f'), -0.1, 0.45, 0.18); chest(BoxG(0.08, 0.006, 0.006), toon('#b4643f'), -0.1, 0.45, 0.18); chest(BoxG(0.006, 0.08, 0.006), toon('#b4643f'), -0.1, 0.45, 0.18); },
    ppc: () => { wrist(-1, TorG(0.055, 0.014, Math.PI * 2, 6), toon('#c0392b')); for (let i = 0; i < 4; i++) chest(sphere(0.013), toon(['#4285f4', '#ea4335', '#fbbc05', '#34a853'][i]), -0.12 + (i % 2) * 0.03, 0.44 + (i >> 1) * 0.03, 0.185); },
    digital: () => { wrist(1, TorG(0.052, 0.012, Math.PI * 2, 6), toon('#36546b')); chest(TorG(0.1, 0.007, Math.PI * 2, 6), toon('#e2b23a'), 0, 0.52, 0.02).rotation.x = Math.PI / 2 - 0.4; },
    seo: () => { chest(TorG(0.032, 0.008, Math.PI * 2, 6, 14), toon('#c9bfae'), 0.1, 0.45, 0.18); chest(BoxG(0.008, 0.045, 0.008), toon('#c9bfae'), 0.12, 0.415, 0.18).rotation.z = 0.7; },
    analyst: () => { chest(CylG(0.005, 0.005, 0.09, 6), dark, 0.1, 0.46, 0.17); },
    crm: () => { chest(BoxG(0.09, 0.06, 0.01), toon('#f1ede6'), 0.1, 0.44, 0.18); chest(BoxG(0.05, 0.005, 0.005), toon('#c9824b'), 0.1, 0.45, 0.186); },
    composer: () => { chest(sphere(0.02), toon('#e2b23a'), 0, 0.46, 0.178); chest(BoxG(0.006, 0.05, 0.006), toon('#e2b23a'), 0.016, 0.49, 0.178); },
  };
  SIG[id]?.();

  // ətraflar: bütün hissələr bir dərili mesh-ə yığılır
  {
    const gs = limbParts.map(({ g, col, bone, m }) => {
      let q = g.clone().applyMatrix4(m); if (q.index) q = q.toNonIndexed();
      q.deleteAttribute('uv');
      const n = q.attributes.position.count, c = new Float32Array(n * 3), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) { c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; si[i * 4] = bone; sw[i * 4] = 1; }
      q.setAttribute('color', new THREE.BufferAttribute(c, 3));
      q.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); q.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
      return q;
    });
    const limbs = new THREE.SkinnedMesh(mergeGeometries(gs, false), VC);
    limbs.castShadow = true; limbs.frustumCulled = false; limbs.userData.keep = true; root.add(limbs);
    root.updateMatrixWorld(true); limbs.bind(new THREE.Skeleton(bones));
  }
  // hərəkət edən hissələr: yalnız bir dəfə birləşdirilir
  for (const g of [root, upper, head]) bake(g);
  return { root, torso, legL, legR, kneeL, kneeR, footL, footR, armL, armR, elbowL, elbowR, handL, handR, head, eyes, mouth };
}

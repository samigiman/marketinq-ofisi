import * as THREE from 'three';
import { DEPTS, TEAM } from '../team.js';
import {
  PI,
  pick,
  rand,
  clamp,
  shuffle,
  hash,
  M,
  box,
  cyl,
  sph,
  canvasTex,
  rrect,
  basicPlane,
  seeded,
  scene,
} from './scene.js';

/* ============================================================
   KOMANDA MƏLUMATLARI
============================================================ */
export const STATUS = {
  work:     ['İşləyir', '#22c55e'],
  think:    ['Düşünür', '#eab308'],
  walk:     ['Yolda', '#3b82f6'],
  break:    ['Fasilədə', '#a855f7'],
  chat:     ['Söhbətdə', '#06b6d4'],
  meeting:  ['Görüşdə', '#f97316'],
  campaign: ['Kampaniyada', '#ef4444'],
  assigned: ['Tapşırıqda', '#ec4899'],
};

export const ASK = {
  cmo: ['büdcəni təsdiqləyək?', 'bu konsepsiyaya baxa bilərsən?'],
  marketer: ['yeni brif hazırdır?', 'hədəf auditoriyanı dəqiqləşdirək'],
  brand: ['bu rəng brendbuka uyğundur?', 'loqonun yeri düzdür?'],
  pm: ['deadline-ı 1 gün uzada bilərik?', 'tapşırığı lövhəyə əlavə etdin?'],
  account: ['müştəri nə dedi?', 'feedback gəldi?'],
  artdir: ['konsepsiyaya bir baxarsan?', 'hansı variant daha güclüdür?'],
  designer: ['banneri bu gün bitirə bilərsən?', 'başlığı bir az böyüdək?'],
  junior: ['ölçüləri hazırladın?', 'story şablonu hazırdır?'],
  motion: ['animasiya 15 saniyəyə sığır?', 'loqo animasiyası necə gedir?'],
  video: ['çəkiliş sabahdır?', 'montajın ilk versiyası var?'],
  uiux: ['CTA düyməsini yuxarı qaldıraq?', 'prototip linkini atarsan?'],
  smm: ['bu postu nə vaxt paylaşırıq?', 'kontent planda yer var?'],
  smmcopy: ['caption-u qısaldaq?', 'hashtag-ları əlavə etdin?'],
  copy: ['sloqana bir variant da?', 'başlıq 5 sözə sığsın'],
  strateg: ['bu trend bizə uyğundur?', 'rubrikanı təsdiqləyək'],
  community: ['şərhlərdə nə var?', 'neqativ rəy gəlib?'],
  pr: ['bloqer razılaşdı?', 'press-reliz hazırdır?'],
  target: ['CPM niyə artıb?', 'yeni auditoriyanı yoxladın?'],
  ppc: ['CPC-ni azalda bilərik?', 'açar sözləri genişləndirək?'],
  digital: ['funnel-də itki haradadır?', 'UTM-ləri yoxladın?'],
  seo: ['bu səhifə indekslənib?', 'meta başlığı yazdın?'],
  analyst: ['dünənki ROAS neçədir?', 'rəqəmləri hesabata salarsan?'],
  crm: ['email açılma faizi necədir?', 'seqmenti ayırdın?'],
  composer: ['jingle-ın demosu var?', 'musiqi daha enerjili olsun 🎶'],
};

export const REPLIES = [
  'Əlbəttə 👍',
  'Bir saata hazırdır',
  'Yaxşı fikirdir!',
  'Razıyam, edək 🙌',
  'İndi baxıram 👀',
  'Artıq hazırdır ✅',
  'Bir az vaxt ver 🙏',
  'Super, qeyd etdim 📝',
];

export const THOUGHTS = [
  'Hmm… daha güclü ideya lazımdır',
  'Insight axtarıram…',
  'Bunu necə sadələşdirim?',
  'Auditoriya nə istəyir?',
  'Başqa bucaqdan baxım…',
];

export const PRESENT_LINES = [
  '📅 Gündəlik: Q1 hədəfləri',
  '📈 Hədəf: +35% lead',
  '💡 Yeni kampaniya konsepsiyası',
  '💸 Büdcə: 40% Meta, 30% Google',
  '⏰ Deadline: cümə günü',
  '🙋 Fikirlər?',
];

export const COMMENTS = [
  'Razıyam!',
  'Reels formatı əlavə edək',
  'TikTok-u da sınayaq',
  'Dizaynı mən götürürəm',
  'Jingle yazaram 🎶',
  'Rəqəmləri izləyəcəm 📊',
  'Bloqerlərlə danışaram',
  'Landing-i yeniləyək',
];

/* ============================================================
   NAVİQASİYA ŞƏBƏKƏSİ (A*)
============================================================ */
const GX0 = -22;
const GZ0 = -16;
const CS = 0.5;
const GW = 88;
const GH = 64;
const blocked = new Uint8Array(GW * GH);
const cost = new Float32Array(GW * GH).fill(1);
const cellOf = (x, z) => [Math.floor((x - GX0) / CS), Math.floor((z - GZ0) / CS)];
const free = (c, r) => c >= 0 && r >= 0 && c < GW && r < GH && !blocked[r * GW + c];

function block(x0, z0, x1, z1, pad = 0.2) {
  const [c0, r0] = cellOf(Math.min(x0, x1) - pad, Math.min(z0, z1) - pad);
  const [c1, r1] = cellOf(Math.max(x0, x1) + pad, Math.max(z0, z1) + pad);
  for (let r = Math.max(0, r0); r <= Math.min(GH - 1, r1); r++) {
    for (let c = Math.max(0, c0); c <= Math.min(GW - 1, c1); c++) {
      blocked[r * GW + c] = 1;
    }
  }
}

function addCost(x, z, rad, v) {
  for (let r = 0; r < GH; r++) {
    for (let c = 0; c < GW; c++) {
      const cx = GX0 + (c + 0.5) * CS;
      const cz = GZ0 + (r + 0.5) * CS;
      if (Math.hypot(cx - x, cz - z) < rad) cost[r * GW + c] = Math.max(cost[r * GW + c], v);
    }
  }
}

function nearestFree(c, r) {
  c = clamp(c, 0, GW - 1);
  r = clamp(r, 0, GH - 1);
  if (free(c, r)) return [c, r];
  for (let rad = 1; rad < 16; rad++) {
    let best = null;
    let bd = 1e9;
    for (let dy = -rad; dy <= rad; dy++) {
      for (let dx = -rad; dx <= rad; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== rad) continue;
        if (free(c + dx, r + dy)) {
          const d = dx * dx + dy * dy;
          if (d < bd) {
            bd = d;
            best = [c + dx, r + dy];
          }
        }
      }
    }
    if (best) return best;
  }
  return [c, r];
}

class Heap {
  constructor() {
    this.a = [];
    this.f = [];
  }
  get size() {
    return this.a.length;
  }
  push(i, f) {
    const a = this.a;
    const F = this.f;
    a.push(i);
    F.push(f);
    let n = a.length - 1;
    while (n > 0) {
      const p = (n - 1) >> 1;
      if (F[p] <= F[n]) break;
      [a[p], a[n]] = [a[n], a[p]];
      [F[p], F[n]] = [F[n], F[p]];
      n = p;
    }
  }
  pop() {
    const a = this.a;
    const F = this.f;
    const top = a[0];
    const la = a.pop();
    const lf = F.pop();
    if (a.length) {
      a[0] = la;
      F[0] = lf;
      let n = 0;
      for (;;) {
        const l = 2 * n + 1;
        const r = l + 1;
        let m = n;
        if (l < a.length && F[l] < F[m]) m = l;
        if (r < a.length && F[r] < F[m]) m = r;
        if (m === n) break;
        [a[m], a[n]] = [a[n], a[m]];
        [F[m], F[n]] = [F[n], F[m]];
        n = m;
      }
    }
    return top;
  }
}

const DIRS = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, 1.414],
  [1, -1, 1.414],
  [-1, 1, 1.414],
  [-1, -1, 1.414],
];
const gS = new Float32Array(GW * GH);
const came = new Int32Array(GW * GH);
const closed = new Uint8Array(GW * GH);

export function findPath(sx, sz, tx, tz) {
  const [sc, sr] = nearestFree(...cellOf(sx, sz));
  const [tc, tr] = nearestFree(...cellOf(tx, tz));
  const s = sr * GW + sc;
  const t = tr * GW + tc;
  gS.fill(Infinity);
  came.fill(-1);
  closed.fill(0);
  const h = (c, r) => {
    const dx = Math.abs(c - tc);
    const dy = Math.abs(r - tr);
    return dx + dy - 0.586 * Math.min(dx, dy);
  };
  const heap = new Heap();
  gS[s] = 0;
  heap.push(s, h(sc, sr));
  let found = false;
  while (heap.size) {
    const cur = heap.pop();
    if (closed[cur]) continue;
    closed[cur] = 1;
    if (cur === t) {
      found = true;
      break;
    }
    const cc = cur % GW;
    const cr = (cur / GW) | 0;
    for (const [dx, dy, w] of DIRS) {
      const nc = cc + dx;
      const nr = cr + dy;
      if (!free(nc, nr)) continue;
      if (dx && dy && (!free(cc + dx, cr) || !free(cc, cr + dy))) continue;
      const n = nr * GW + nc;
      if (closed[n]) continue;
      const ng = gS[cur] + w * cost[n];
      if (ng < gS[n]) {
        gS[n] = ng;
        came[n] = cur;
        heap.push(n, ng + h(nc, nr));
      }
    }
  }
  const pts = [];
  if (found) {
    const cells = [];
    let c = t;
    while (c !== -1) {
      cells.push(c);
      c = came[c];
    }
    cells.reverse();
    for (const ci of cells) {
      pts.push({ x: GX0 + ((ci % GW) + 0.5) * CS, z: GZ0 + (((ci / GW) | 0) + 0.5) * CS });
    }
  }
  const start = { x: sx, z: sz };
  const goal = { x: tx, z: tz };
  const all = [...pts, goal];
  const los = (a, b) => {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const d = Math.hypot(dx, dz);
    const n = Math.ceil(d / 0.2);
    for (let i = 1; i < n; i++) {
      const x = a.x + (dx * i) / n;
      const z = a.z + (dz * i) / n;
      const near =
        Math.hypot(x - start.x, z - start.z) < 0.75 ||
        Math.hypot(x - goal.x, z - goal.z) < 0.75;
      if (near) continue;
      const [c, r] = cellOf(x, z);
      if (c < 0 || r < 0 || c >= GW || r >= GH) return false;
      const idx = r * GW + c;
      if (blocked[idx] || cost[idx] > 1.5) return false;
    }
    return true;
  };
  const out = [];
  let anchor = start;
  let k = 0;
  while (k < all.length) {
    let j = all.length - 1;
    while (j > k && !los(anchor, all[j])) j--;
    out.push(all[j]);
    anchor = all[j];
    k = j + 1;
  }
  return out.map(p => new THREE.Vector2(p.x, p.z));
}

/* ============================================================
   TEKSTURLAR
============================================================ */
const floorTex = canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = '#b8946a';
  g.fillRect(0, 0, w, h);
  const R = seeded(7);
  const ph = 64;
  for (let y = 0; y < h; y += ph) {
    let x = -R() * 220;
    while (x < w) {
      const pw = 170 + R() * 160;
      const l = R() * 10;
      g.fillStyle = `hsl(33,40%,${70 + l * 0.6}%)`;
      g.fillRect(x + 1, y + 1, pw - 2, ph - 2);
      g.strokeStyle = 'rgba(120,80,40,.07)';
      for (let k = 0; k < 5; k++) {
        const yy = y + 6 + R() * (ph - 12);
        g.beginPath();
        g.moveTo(x, yy);
        g.bezierCurveTo(
          x + pw * 0.3,
          yy + (R() - 0.5) * 8,
          x + pw * 0.6,
          yy + (R() - 0.5) * 8,
          x + pw,
          yy,
        );
        g.stroke();
      }
      x += pw;
    }
  }
});
floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
floorTex.repeat.set(6, 4.4);

const tileTex = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#cfd6dc';
  g.fillRect(0, 0, w, h);
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      g.fillStyle = (x + y) % 2 ? '#f4f6f8' : '#e9edf1';
      g.fillRect(x * 64 + 1, y * 64 + 1, 62, 62);
    }
  }
});
tileTex.wrapS = tileTex.wrapT = THREE.RepeatWrapping;
tileTex.repeat.set(4, 4);

const SCREENS = {};
function makeScreen(type) {
  return canvasTex(256, 160, (g, w, h) => {
    const R = seeded(hash(type) + 3);
    if (type === 'design') {
      g.fillStyle = '#2b2d35';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#3a3d48';
      g.fillRect(0, 0, 22, h);
      g.fillRect(w - 50, 0, 50, h);
      for (let i = 0; i < 8; i++) {
        g.fillStyle = '#5a5f70';
        rrect(g, 5, 8 + i * 17, 12, 12, 3);
        g.fill();
      }
      g.fillStyle = '#fff';
      g.fillRect(34, 14, 160, 132);
      const cols = ['#ee6c4d', '#8e6cf0', '#14a38b', '#f2c14e', '#3d6fb6'];
      g.fillStyle = cols[0];
      g.beginPath();
      g.arc(90, 70, 34, 0, 7);
      g.fill();
      g.fillStyle = cols[1];
      rrect(g, 110, 40, 66, 50, 8);
      g.fill();
      g.fillStyle = '#222';
      g.fillRect(48, 112, 110, 9);
      g.fillStyle = '#999';
      g.fillRect(48, 126, 80, 6);
      for (let i = 0; i < 6; i++) {
        g.fillStyle = cols[i % 5];
        g.fillRect(w - 42, 10 + i * 22, 34, 14);
      }
    } else if (type === 'text') {
      g.fillStyle = '#f7f8fb';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#3d6fb6';
      g.fillRect(0, 0, w, 16);
      g.fillStyle = '#fff';
      g.fillRect(40, 24, 176, 136);
      g.fillStyle = '#222';
      g.fillRect(56, 36, 110, 9);
      for (let i = 0; i < 9; i++) {
        g.fillStyle = '#b9c0cc';
        g.fillRect(56, 56 + i * 11, 80 + R() * 64, 5);
      }
    } else if (type === 'dash') {
      g.fillStyle = '#121a2b';
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 3; i++) {
        g.fillStyle = '#1e2a42';
        rrect(g, 8 + i * 82, 8, 76, 34, 6);
        g.fill();
        g.fillStyle = ['#22c55e', '#60a5fa', '#f59e0b'][i];
        g.fillRect(16 + i * 82, 26, 40, 8);
      }
      g.fillStyle = '#1e2a42';
      rrect(g, 8, 50, 240, 102, 6);
      g.fill();
      for (let i = 0; i < 14; i++) {
        const bh = 20 + R() * 66;
        g.fillStyle = '#3b82f6';
        g.fillRect(18 + i * 16, 144 - bh, 10, bh);
      }
      g.strokeStyle = '#22c55e';
      g.lineWidth = 2.5;
      g.beginPath();
      for (let i = 0; i < 14; i++) g.lineTo(23 + i * 16, 110 - i * 3 - R() * 20);
      g.stroke();
    } else if (type === 'social') {
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#e8e3ff';
      g.fillRect(0, 0, w, 20);
      const cols = ['#f9a8d4', '#fdba74', '#a5b4fc', '#86efac', '#fcd34d', '#c4b5fd', '#67e8f9', '#fca5a5', '#bef264'];
      for (let i = 0; i < 9; i++) {
        g.fillStyle = cols[i];
        g.fillRect(62 + (i % 3) * 45, 28 + Math.floor(i / 3) * 44, 42, 41);
      }
      g.fillStyle = '#8e6cf0';
      g.beginPath();
      g.arc(30, 44, 16, 0, 7);
      g.fill();
    } else if (type === 'video') {
      g.fillStyle = '#1b1c22';
      g.fillRect(0, 0, w, h);
      const gr = g.createLinearGradient(40, 8, 210, 90);
      gr.addColorStop(0, '#ff8a5b');
      gr.addColorStop(1, '#6a5acd');
      g.fillStyle = gr;
      g.fillRect(48, 8, 160, 86);
      for (let t = 0; t < 4; t++) {
        for (let i = 0; i < 6; i++) {
          g.fillStyle = ['#60a5fa', '#f472b6', '#34d399', '#fbbf24'][t];
          g.fillRect(8 + i * 41 + R() * 6, 102 + t * 14, 30 + R() * 8, 10);
        }
      }
      g.fillStyle = '#ef4444';
      g.fillRect(120, 98, 2, 60);
    } else if (type === 'daw') {
      g.fillStyle = '#16181f';
      g.fillRect(0, 0, w, h);
      const cols = ['#f59e0b', '#22d3ee', '#a78bfa', '#4ade80', '#f472b6', '#60a5fa'];
      for (let t = 0; t < 6; t++) {
        g.fillStyle = '#232634';
        g.fillRect(0, 6 + t * 25, 40, 21);
        g.strokeStyle = cols[t];
        g.lineWidth = 1.2;
        g.beginPath();
        for (let x = 46; x < w - 4; x += 2) {
          g.lineTo(x, 16 + t * 25 + Math.sin(x * (0.2 + t * 0.05)) * (4 + R() * 6));
        }
        g.stroke();
      }
      g.fillStyle = '#fff';
      g.fillRect(150, 0, 1.5, h);
    } else {
      g.fillStyle = '#f7f8fb';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#3d6fb6';
      g.fillRect(0, 0, w, 16);
      g.fillStyle = '#fff';
      g.fillRect(40, 24, 176, 136);
      g.fillStyle = '#222';
      g.fillRect(56, 36, 110, 9);
      for (let i = 0; i < 9; i++) {
        g.fillStyle = '#b9c0cc';
        g.fillRect(56, 56 + i * 11, 80 + R() * 64, 5);
      }
    }
  });
}

function screenTex(type) {
  const key = type || 'text';
  return SCREENS[key] || (SCREENS[key] = makeScreen(key));
}

/* ============================================================
   MEBEL
============================================================ */
export const office = new THREE.Group();
scene.add(office);

function monitor(p, x, y, z, type, rotY = 0, w = 0.92) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  p.add(g);
  box(g, 0.08, 0.32, 0.06, '#2a2e38', 0, 0.16, 0.04, 0.02);
  box(g, 0.32, 0.02, 0.22, '#2a2e38', 0, 0.01, 0.04, 0.01);
  box(g, w, 0.56, 0.045, '#1c1f27', 0, 0.56, 0, 0.02);
  const s = basicPlane(w - 0.06, 0.5, screenTex(type));
  s.position.set(0, 0.56, -0.024);
  s.rotation.y = PI;
  g.add(s);
  return g;
}

function chair(x, z, rot, color = '#3a4152') {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rot;
  office.add(g);
  box(g, 0.56, 0.09, 0.56, color, 0, 0.47, 0, 0.04);
  box(g, 0.54, 0.62, 0.08, color, 0, 0.86, -0.3, 0.04);
  cyl(g, 0.035, 0.035, 0.4, '#8a93a3', 0, 0.24, 0, 10);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * PI * 2;
    const leg = box(g, 0.05, 0.04, 0.32, '#5b6270', Math.sin(a) * 0.15, 0.05, Math.cos(a) * 0.15, 0);
    leg.rotation.y = a;
  }
  return g;
}

function plant(x, z, s = 1, pot = '#e9e4dc') {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.scale.setScalar(s);
  office.add(g);
  cyl(g, 0.3, 0.24, 0.55, pot, 0, 0.275, 0);
  const leaf = M('#4f9a5b');
  const leaf2 = M('#3f8350');
  for (let i = 0; i < 7; i++) {
    const m = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.9, 6), i % 2 ? leaf : leaf2);
    const a = (i / 7) * PI * 2;
    m.position.set(Math.sin(a) * 0.14, 0.95, Math.cos(a) * 0.14);
    m.rotation.set(Math.cos(a) * 0.45, 0, -Math.sin(a) * 0.45);
    m.castShadow = true;
    g.add(m);
  }
  sph(g, 0.24, leaf, 0, 1.05, 0, 10);
  block(x - 0.3 * s, z - 0.3 * s, x + 0.3 * s, z + 0.3 * s, 0.1);
}

function rug(x, z, w, d, color, y = 0.012) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.02, d), M(color, { r: 0.95 }));
  m.position.set(x, y, z);
  m.receiveShadow = true;
  office.add(m);
  return m;
}

function floorLabel(text, x, z, color, w = 5, rot = 0) {
  const tex = canvasTex(640, 110, (g, W, H) => {
    g.clearRect(0, 0, W, H);
    g.font = '800 58px -apple-system,Segoe UI,Inter,Arial,sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = color;
    g.globalAlpha = 0.85;
    g.fillText(text, W / 2, H / 2 + 4);
  });
  const m = basicPlane(w, (w * 110) / 640, tex, true);
  m.material.depthWrite = false;
  m.rotation.x = -PI / 2;
  m.rotation.z = rot;
  m.position.set(x, 0.03, z);
  office.add(m);
}

/* İş masası. facing=+1 -> işçi +z istiqamətinə baxır. Oturacaq nöqtəsini qaytarır. */
function desk(x, dz, facing, def, o = {}) {
  const g = new THREE.Group();
  g.position.set(x, 0, dz);
  g.rotation.y = facing > 0 ? 0 : PI;
  office.add(g);
  const W = o.w || 2.0;
  const D = o.d || 1.0;
  box(g, W, 0.06, D, o.top || '#f6f1e8', 0, 0.75, 0, 0.02);
  box(g, 0.05, 0.72, D * 0.86, '#a9b1bc', -W / 2 + 0.1, 0.36, 0, 0);
  box(g, 0.05, 0.72, D * 0.86, '#a9b1bc', W / 2 - 0.1, 0.36, 0, 0);
  const prop = def?.prop;
  const screen = def?.screen || 'text';
  if (prop === 'dual') {
    monitor(g, -0.42, 0.78, 0.24, screen, 0.12, 0.82);
    monitor(g, 0.44, 0.78, 0.2, screen === 'dash' ? 'text' : 'dash', -0.28, 0.82);
  } else {
    monitor(g, 0, 0.78, 0.26, screen);
  }
  box(g, 0.56, 0.025, 0.17, '#e6eaef', 0, 0.79, -0.18, 0.01);
  box(g, 0.07, 0.03, 0.11, '#e6eaef', 0.42, 0.79, -0.17, 0.015);
  cyl(
    g,
    0.05,
    0.045,
    0.11,
    pick(['#ee6c4d', '#3d6fb6', '#f2c14e', '#ffffff', '#14a38b']),
    -0.72,
    0.835,
    -0.12,
    12,
  );
  if (prop === 'tablet') {
    box(g, 0.42, 0.018, 0.3, '#22252d', 0.62, 0.79, -0.12, 0.01);
    box(g, 0.012, 0.012, 0.22, '#ddd', 0.62, 0.81, -0.12, 0).rotation.y = 0.6;
  }
  if (prop === 'books') {
    for (let i = 0; i < 4; i++) {
      box(
        g,
        0.3,
        0.06,
        0.22,
        ['#ee6c4d', '#3d6fb6', '#f2c14e', '#14a38b'][i],
        -0.72,
        0.81 + i * 0.065,
        0.24,
        0.01,
      ).rotation.y = (i - 1.5) * 0.12;
    }
  }
  if (prop === 'phone') box(g, 0.08, 0.012, 0.16, '#111', 0.62, 0.785, -0.1, 0.005);
  if (prop === 'ring') {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.2, 0.025, 8, 28),
      new THREE.MeshBasicMaterial({ color: '#fffbe8', toneMapped: false }),
    );
    ring.position.set(0.78, 1.25, 0.15);
    g.add(ring);
    cyl(g, 0.012, 0.012, 0.5, '#333', 0.78, 1.0, 0.15, 6);
  }
  if (prop === 'camera') {
    const cg = new THREE.Group();
    cg.position.set(-1.3, 0, -0.6);
    g.add(cg);
    for (let i = 0; i < 3; i++) {
      const l = cyl(
        cg,
        0.015,
        0.015,
        1.25,
        '#333',
        Math.sin(i * 2.1) * 0.18,
        0.6,
        Math.cos(i * 2.1) * 0.18,
        6,
      );
      l.rotation.set(Math.cos(i * 2.1) * -0.28, 0, Math.sin(i * 2.1) * 0.28);
    }
    box(cg, 0.26, 0.18, 0.16, '#1b1b1f', 0, 1.27, 0, 0.03);
    cyl(cg, 0.06, 0.06, 0.14, '#111', 0, 1.27, 0.14, 12).rotation.x = PI / 2;
  }
  if (o.plant !== false && Math.random() < 0.35) {
    cyl(g, 0.07, 0.06, 0.12, '#e9e4dc', 0.8, 0.84, 0.3, 10);
    sph(g, 0.1, '#4f9a5b', 0.8, 0.96, 0.3, 8);
  }
  const seat = { x, z: dz - facing * 1.05, rot: facing > 0 ? 0 : PI, drop: -0.25 };
  chair(seat.x, seat.z, seat.rot, o.chair || '#3a4152');
  addCost(seat.x, seat.z, 0.5, 5);
  return seat;
}

/* ============================================================
   OFİSİN QURULMASI
============================================================ */
export const ROOM = { x0: -22, x1: 22, z0: -16, z1: 16 };

// postament + döşəmə
box(office, 45.2, 0.4, 33.2, '#c7cfd9', 0, -0.21, 0, 0.15, false).receiveShadow = true;
const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(44, 32),
  new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.8 }),
);
floor.rotation.x = -PI / 2;
floor.receiveShadow = true;
office.add(floor);

// divarlar
const wallMat = M('#fbf3e8', { r: 0.95 });
const wallH = 3.4;
[
  [0, -16.15, 44.6, 0.3],
  [-22.15, 0, 0.3, 32.6],
  [22.15, 0, 0.3, 32.6],
].forEach(([x, z, w, d]) => {
  const m = box(office, w, wallH, d, wallMat, x, wallH / 2, z, 0.02, false);
  m.receiveShadow = true;
  box(office, w + 0.02, 0.12, d + 0.02, '#d9d2c7', x, 0.06, z, 0, false);
});

// pəncərələr
const skyMat = new THREE.MeshBasicMaterial({ color: '#cfe8ff', toneMapped: false });
function windowOn(side, z) {
  const x = side * 21.98;
  const g = new THREE.Group();
  g.position.set(x, 1.85, z);
  g.rotation.y = side > 0 ? -PI / 2 : PI / 2;
  office.add(g);
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.8), skyMat);
  g.add(pane);
  box(g, 3.8, 0.1, 0.06, '#ffffff', 0, 0.92, 0.02, 0);
  box(g, 3.8, 0.1, 0.06, '#ffffff', 0, -0.92, 0.02, 0);
  box(g, 0.08, 1.9, 0.06, '#ffffff', 0, 0, 0.02, 0);
  box(g, 0.08, 1.9, 0.06, '#ffffff', -1.86, 0, 0.02, 0);
  box(g, 0.08, 1.9, 0.06, '#ffffff', 1.86, 0, 0.02, 0);
}
[-4.5, 1.5].forEach(z => {
  windowOn(-1, z);
  windowOn(1, z);
});
windowOn(-1, 6.2);

/* ---- komanda masa qrupları (podlar) ---- */
const PODS = [
  { cx: -7, cz: -4, n: 3, dept: 'creative', ids: ['artdir', 'designer', 'junior', 'motion', 'video', 'uiux'] },
  { cx: 7, cz: -4, n: 3, dept: 'content', ids: ['smm', 'smmcopy', 'copy', 'strateg', 'community', 'pr'] },
  { cx: 7, cz: 5, n: 3, dept: 'perf', ids: ['target', 'ppc', 'digital', 'seo', 'analyst', 'crm'] },
  { cx: -7, cz: 5, n: 2, dept: 'lead', ids: ['marketer', 'brand', 'pm', 'account'] },
];

export const SEATS = {};
const defOf = id => TEAM.find(t => t.id === id);

for (const pod of PODS) {
  const col = new THREE.Color(DEPTS[pod.dept].color).lerp(new THREE.Color('#ffffff'), 0.78);
  const half = (pod.n * 2.2) / 2;
  rug(pod.cx, pod.cz, half * 2 + 1.6, 5.0, '#' + col.getHexString());
  box(office, half * 2 - 0.1, 0.42, 0.05, DEPTS[pod.dept].color, pod.cx, 0.99, pod.cz, 0.01);
  pod.ids.forEach((id, i) => {
    const side = i < pod.n ? 1 : -1;
    const k = i % pod.n;
    const x = pod.cx + (k - (pod.n - 1) / 2) * 2.2;
    const def = defOf(id);
    if (def) SEATS[id] = desk(x, pod.cz - side * 0.52, side, def);
  });
  block(pod.cx - half, pod.cz - 1.04, pod.cx + half, pod.cz + 1.04, 0.15);
  // asma lampa
  const lampMat = new THREE.MeshBasicMaterial({ color: '#fff6dc', toneMapped: false });
  for (let k = -1; k <= 1; k += 2) {
    const lx = pod.cx + k * half * 0.5;
    cyl(office, 0.008, 0.008, 1.4, '#444', lx, 4.6, pod.cz, 4, false);
    cyl(office, 0.18, 0.42, 0.32, '#2d3240', lx, 3.8, pod.cz, 20, false);
    const d = new THREE.Mesh(new THREE.CircleGeometry(0.4, 20), lampMat);
    d.rotation.x = PI / 2;
    d.position.set(lx, 3.63, pod.cz);
    office.add(d);
  }
  const lz = pod.cz < 0 ? pod.cz - 2.95 : pod.cz + 2.95;
  floorLabel(DEPTS[pod.dept].short, pod.cx, lz, DEPTS[pod.dept].color, 4.2);
}

/* ---- CMO ofisi (şüşə) ---- */
const glass = new THREE.MeshPhysicalMaterial({
  color: '#cfe6ff',
  transparent: true,
  opacity: 0.22,
  roughness: 0.05,
  metalness: 0,
  depthWrite: false,
});

function glassWall(x0, z0, x1, z1, frame = '#7b8796', h = 2.6) {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  const ang = Math.atan2(z1 - z0, x1 - x0);
  const g = new THREE.Group();
  g.position.set(cx, 0, cz);
  g.rotation.y = -ang;
  office.add(g);
  const p = new THREE.Mesh(new THREE.BoxGeometry(len, h, 0.05), glass);
  p.position.y = h / 2;
  g.add(p);
  box(g, len, 0.07, 0.09, frame, 0, h, 0, 0);
  box(g, len, 0.07, 0.09, frame, 0, 0.035, 0, 0);
  for (let i = 0; i <= Math.floor(len / 2.2); i++) {
    box(g, 0.06, h, 0.09, frame, -len / 2 + Math.min(len, i * 2.2), h / 2, 0, 0);
  }
  block(Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1), 0.22);
}

rug(-18, -12.5, 7.6, 6.6, '#e7ecf5');
glassWall(-22, -9, -16, -9);
glassWall(-14, -16, -14, -9);
floorLabel('CMO', -18, -9.8, DEPTS.lead.color, 2.4);
if (defOf('cmo')) {
  SEATS.cmo = desk(-18, -13.1, 1, defOf('cmo'), {
    w: 2.6,
    d: 1.2,
    top: '#6b4f3a',
    chair: '#232838',
    plant: false,
  });
}
block(-19.3, -13.7, -16.7, -12.5, 0.15);
chair(-18.8, -11.65, PI, '#7b8796');
chair(-17.2, -11.65, PI, '#7b8796');
addCost(-18.8, -11.65, 0.45, 5);
addCost(-17.2, -11.65, 0.45, 5);

// kitab rəfi
{
  const g = new THREE.Group();
  g.position.set(-21.7, 0, -13);
  office.add(g);
  box(g, 0.45, 2.3, 2.6, '#8b6a4f', 0, 1.15, 0, 0.02);
  for (let s = 0; s < 4; s++) {
    for (let i = 0; i < 9; i++) {
      if (Math.random() < 0.2) continue;
      box(
        g,
        0.3,
        0.32 + Math.random() * 0.1,
        0.12 + Math.random() * 0.06,
        pick(['#ee6c4d', '#3d6fb6', '#f2c14e', '#14a38b', '#8e6cf0', '#ddd']),
        0.06,
        0.35 + s * 0.55,
        -1.1 + i * 0.26,
        0.01,
      );
    }
  }
  block(-22, -14.3, -21.45, -11.7, 0.1);
}
plant(-21, -10, 1.1);

/* ---- Səs studiyası ---- */
const studioGlass = new THREE.MeshPhysicalMaterial({
  color: '#334155',
  transparent: true,
  opacity: 0.35,
  roughness: 0.1,
  depthWrite: false,
});
{
  rug(18, -12.5, 7.6, 6.6, '#3a3550');
  const sw = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const ang = Math.atan2(z1 - z0, x1 - x0);
    const g = new THREE.Group();
    g.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2);
    g.rotation.y = -ang;
    office.add(g);
    const p = new THREE.Mesh(new THREE.BoxGeometry(len, 2.6, 0.06), studioGlass);
    p.position.y = 1.3;
    g.add(p);
    box(g, len, 0.08, 0.12, '#1f2430', 0, 2.6, 0, 0);
    box(g, len, 0.5, 0.12, '#1f2430', 0, 0.25, 0, 0);
    block(Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1), 0.22);
  };
  sw(14, -16, 14, -9);
  sw(15.8, -9, 22, -9);
  // akustik panellər
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 3; j++) {
      box(
        office,
        0.9,
        0.55,
        0.08,
        (i + j) % 2 ? '#3b3f58' : '#e8a33d',
        15.2 + i * 1.15,
        0.9 + j * 0.65,
        -15.95,
        0.03,
        false,
      );
    }
  }
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 3; j++) {
      box(
        office,
        0.08,
        0.55,
        0.9,
        (i + j) % 2 ? '#3b3f58' : '#575c7a',
        21.95,
        0.9 + j * 0.65,
        -15 + i * 1.15,
        0.03,
        false,
      );
    }
  }
  if (defOf('composer')) {
    SEATS.composer = desk(18.5, -13.4, -1, defOf('composer'), {
      w: 3.0,
      d: 1.1,
      top: '#2a2d3a',
      chair: '#1f2430',
      plant: false,
    });
  }
  block(17, -13.95, 20, -12.85, 0.15);
  // MIDI klaviatura
  const kb = new THREE.Group();
  kb.position.set(18.5, 0.79, -13.05);
  office.add(kb);
  box(kb, 1.3, 0.05, 0.32, '#1b1b22', 0, 0, 0, 0.01);
  for (let i = 0; i < 24; i++) {
    box(kb, 0.048, 0.02, 0.2, '#f5f5f5', -0.6 + i * 0.052, 0.03, 0.04, 0, false);
  }
  for (let i = 0; i < 24; i++) {
    if ([1, 3, 6, 8, 10].includes(i % 12)) {
      box(kb, 0.03, 0.03, 0.12, '#111', -0.574 + i * 0.052, 0.05, 0.0, 0, false);
    }
  }
  // dinamiklər
  for (const sx of [17.2, 19.8]) {
    box(office, 0.34, 0.52, 0.34, '#1f2430', sx, 1.04, -13.7, 0.04);
    cyl(office, 0.1, 0.1, 0.02, '#e8a33d', sx, 0.98, -13.52, 16).rotation.x = PI / 2;
  }
  // mikrofon
  const mic = new THREE.Group();
  mic.position.set(15.6, 0, -14.8);
  office.add(mic);
  cyl(mic, 0.25, 0.25, 0.03, '#222', 0, 0.02, 0, 16);
  cyl(mic, 0.015, 0.015, 1.6, '#333', 0, 0.8, 0, 6);
  sph(mic, 0.08, '#888', 0, 1.65, 0, 10);
  block(15.3, -15.1, 15.9, -14.5, 0.1);
  // gitara
  const gt = new THREE.Group();
  gt.position.set(21.2, 0, -10.2);
  gt.rotation.set(0, -0.8, 0.15);
  office.add(gt);
  const body = sph(gt, 0.28, '#b5651d', 0, 0.45, 0, 16);
  body.scale.set(1, 1.25, 0.35);
  box(gt, 0.07, 0.9, 0.04, '#3b2416', 0, 1.15, 0, 0);
  block(20.9, -10.5, 21.5, -9.9, 0.1);
  floorLabel('SƏS STUDİYASI', 18, -9.9, '#e8a33d', 3.6);
}

/* ---- Arxa divar: Kanban + Dashboard + neon ---- */
const kanbanTex = canvasTex(1024, 446, () => {});
const kanban = basicPlane(4.8, 2.1, kanbanTex);
kanban.position.set(-7, 1.7, -15.98);
office.add(kanban);
box(office, 5.0, 2.3, 0.06, '#c9cfd8', -7, 1.7, -16.01, 0.03, false);
box(office, 4.6, 0.06, 0.18, '#c9cfd8', -7, 0.62, -15.9, 0.02, false);

const dashTex = canvasTex(1024, 444, () => {});
const dash = basicPlane(6, 2.6, dashTex);
dash.position.set(4, 1.85, -15.94);
office.add(dash);
box(office, 6.25, 2.85, 0.1, '#14161c', 4, 1.85, -16.0, 0.04, false);

const neonTex = canvasTex(800, 160, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  g.font = '900 84px -apple-system,Segoe UI,Inter,Arial,sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.shadowColor = '#ff7a59';
  g.shadowBlur = 24;
  g.fillStyle = '#ffd7c9';
  g.fillText('MARKETİNQ HQ', w / 2, h / 2);
});
const neon = basicPlane(4.6, 0.92, neonTex, true);
neon.position.set(-1.5, 2.5, -15.97);
office.add(neon);

const tagTex = canvasTex(800, 90, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  g.font = '600 40px -apple-system,Segoe UI,Arial';
  g.textAlign = 'center';
  g.fillStyle = '#7b8496';
  g.fillText('ideya → kreativ → nəticə', w / 2, 55);
});
const tg = basicPlane(3.6, 0.4, tagTex, true);
tg.position.set(-1.5, 1.85, -15.97);
office.add(tg);

/* ---- Printer & su ---- */
{
  box(office, 0.9, 0.85, 0.65, '#e6e9ee', -13, 0.425, -1, 0.05);
  box(office, 0.6, 0.05, 0.4, '#2a2e38', -13, 0.87, -1, 0.01);
  block(-13.45, -1.33, -12.55, -0.67, 0.12);
  cyl(office, 0.25, 0.25, 0.95, '#f1f4f8', 13, 0.475, -1, 16);
  cyl(office, 0.2, 0.17, 0.5, '#9fd3ff', 13, 1.2, -1, 16).material = M('#9fd3ff', { o: 0.7 });
  block(12.7, -1.3, 13.3, -0.7, 0.12);
}

/* ---- Görüş otağı ---- */
export const MEET_SEATS = [];
{
  rug(-17, 11.5, 9, 7.6, '#e8e1f3');
  const tbl = new THREE.Group();
  tbl.position.set(-16.5, 0, 11.5);
  office.add(tbl);
  box(tbl, 6, 0.08, 2, '#f8f5ef', 0, 0.75, 0, 0.04);
  box(tbl, 0.14, 0.72, 1.4, '#9aa3ad', -2.3, 0.36, 0, 0.02);
  box(tbl, 0.14, 0.72, 1.4, '#9aa3ad', 2.3, 0.36, 0, 0.02);
  for (const lx of [-1.6, 0, 1.6]) {
    box(tbl, 0.32, 0.02, 0.22, '#e2e8f0', lx, 0.8, -0.55, 0.01);
    box(tbl, 0.32, 0.02, 0.22, '#e2e8f0', lx, 0.8, 0.55, 0.01);
  }
  block(-19.5, 10.5, -13.5, 12.5, 0.15);
  for (const x of [-18.5, -16.5, -14.5]) {
    MEET_SEATS.push({ x, z: 9.85, rot: 0, drop: -0.25 });
    chair(x, 9.85, 0, '#8e6cf0');
    addCost(x, 9.85, 0.45, 5);
    MEET_SEATS.push({ x, z: 13.15, rot: PI, drop: -0.25 });
    chair(x, 13.15, PI, '#8e6cf0');
    addCost(x, 13.15, 0.45, 5);
  }
  const slide = canvasTex(640, 360, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, h);
    gr.addColorStop(0, '#1e1b4b');
    gr.addColorStop(1, '#4c1d95');
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff';
    g.font = '800 44px -apple-system,Segoe UI,Arial';
    g.fillText('Q1 PLAN', 40, 80);
    g.font = '500 24px -apple-system,Segoe UI,Arial';
    g.fillStyle = '#ddd6fe';
    ['• +35% lead hədəfi', '• Yeni brend kampaniyası', '• TikTok + Reels fokus', '• ROAS ≥ 4.0'].forEach((t, i) =>
      g.fillText(t, 44, 140 + i * 44),
    );
    g.fillStyle = '#f472b6';
    g.beginPath();
    g.arc(520, 230, 70, 0, 7);
    g.fill();
  });
  const tv = basicPlane(3.4, 1.9, slide);
  tv.position.set(-21.96, 1.75, 11.5);
  tv.rotation.y = PI / 2;
  office.add(tv);
  box(office, 0.08, 2.05, 3.55, '#14161c', -21.99, 1.75, 11.5, 0.02, false);
  floorLabel('GÖRÜŞ OTAĞI', -17, 15.6, '#8e6cf0', 3.8);
}
export const PRESENT = { x: -20.4, z: 11.5, rot: PI / 2 };

/* ---- Launj ---- */
export const POIS = [];
{
  rug(5, 13.3, 7.4, 4.8, '#f3e7da');
  const sofa = new THREE.Group();
  sofa.position.set(5, 0, 14.9);
  office.add(sofa);
  const sc = '#5b7db1';
  box(sofa, 5.2, 0.42, 1.2, sc, 0, 0.21, -0.1, 0.12);
  box(sofa, 5.2, 0.9, 0.35, sc, 0, 0.45, 0.5, 0.12);
  box(sofa, 0.35, 0.68, 1.3, sc, -2.6, 0.34, 0, 0.12);
  box(sofa, 0.35, 0.68, 1.3, sc, 2.6, 0.34, 0, 0.12);
  for (const cx of [-1.6, 0, 1.6]) box(sofa, 1.5, 0.14, 1.0, '#6f90c4', cx, 0.48, -0.15, 0.07);
  box(sofa, 0.45, 0.45, 0.15, '#f2c14e', -1.9, 0.75, 0.25, 0.06).rotation.z = 0.2;
  block(2.4, 15.05, 7.6, 15.6, 0.1);
  block(2.2, 14.2, 2.6, 15.6, 0.05);
  block(7.4, 14.2, 7.8, 15.6, 0.05);
  box(office, 2.0, 0.08, 0.9, '#8b6a4f', 5, 0.42, 12.6, 0.03);
  cyl(office, 0.04, 0.04, 0.4, '#555', 4.2, 0.2, 12.6, 6);
  cyl(office, 0.04, 0.04, 0.4, '#555', 5.8, 0.2, 12.6, 6);
  box(office, 0.35, 0.03, 0.25, '#ee6c4d', 4.7, 0.47, 12.5, 0.01);
  cyl(office, 0.06, 0.05, 0.1, '#fff', 5.4, 0.51, 12.7, 10);
  block(4, 12.15, 6, 13.05, 0.12);
  const ac = new THREE.Group();
  ac.position.set(5, 0, 11.2);
  office.add(ac);
  box(ac, 1.1, 0.42, 0.9, '#ee6c4d', 0, 0.21, 0, 0.12);
  box(ac, 1.1, 0.7, 0.25, '#ee6c4d', 0, 0.5, -0.4, 0.1);
  block(4.45, 10.6, 5.55, 10.9, 0.05);
  [
    [3.6, 14.35],
    [5, 14.35],
    [6.4, 14.35],
  ].forEach(([x, z], i) =>
    POIS.push({
      id: 'sofa' + i,
      x,
      z,
      rot: PI,
      drop: -0.32,
      text: pick(['🛋️ İlham axtarır', '📱 Trendlərə baxır', '🎧 Podkast dinləyir']),
      anim: 'phone',
      status: 'break',
    }),
  );
  POIS.push({
    id: 'armchair',
    x: 5,
    z: 11.25,
    rot: 0,
    drop: -0.32,
    text: '📖 Marketinq jurnalı oxuyur',
    anim: 'phone',
    status: 'break',
  });
  floorLabel('LAUNJ', 5, 10.3, '#b07a4a', 2.4);
}

/* ---- Mətbəx ---- */
{
  const fl = new THREE.Mesh(
    new THREE.PlaneGeometry(8.6, 8.4),
    new THREE.MeshStandardMaterial({ map: tileTex, roughness: 0.6 }),
  );
  fl.rotation.x = -PI / 2;
  fl.position.set(17.7, 0.011, 11.8);
  fl.receiveShadow = true;
  office.add(fl);
  box(office, 1.1, 0.95, 6.6, '#ffffff', 21.45, 0.475, 11.3, 0.02);
  box(office, 1.15, 0.05, 6.65, '#30343f', 21.45, 0.975, 11.3, 0.01);
  box(office, 0.6, 0.8, 6.6, '#f1ede6', 21.7, 2.4, 11.3, 0.02, false);
  // kofe maşını
  box(office, 0.5, 0.6, 0.45, '#2a2e38', 21.5, 1.3, 9.5, 0.05);
  box(office, 0.3, 0.05, 0.2, '#888', 21.3, 1.04, 9.5, 0);
  cyl(office, 0.05, 0.04, 0.09, '#fff', 21.2, 1.05, 9.35, 10);
  cyl(office, 0.05, 0.04, 0.09, '#ee6c4d', 21.2, 1.05, 9.65, 10);
  // mikrodalğa
  box(office, 0.55, 0.35, 0.7, '#d1d5db', 21.45, 1.18, 11.6, 0.03);
  // meyvə qabı
  cyl(office, 0.25, 0.15, 0.1, '#e9e4dc', 21.4, 1.05, 13.4, 16);
  sph(office, 0.08, '#f97316', 21.35, 1.13, 13.35, 8);
  sph(office, 0.08, '#84cc16', 21.48, 1.13, 13.45, 8);
  block(20.9, 8.0, 22, 14.6, 0.12);
  // soyuducu
  box(office, 1.0, 2.1, 0.9, '#e5e7eb', 21.4, 1.05, 15.3, 0.05);
  box(office, 0.04, 0.5, 0.06, '#9ca3af', 20.88, 1.3, 15.0, 0);
  block(20.9, 14.85, 22, 15.75, 0.1);
  // hündür masa
  cyl(office, 0.6, 0.6, 0.05, '#f8f5ef', 16.5, 1.05, 11, 24);
  cyl(office, 0.05, 0.05, 1.05, '#555', 16.5, 0.52, 11, 8);
  cyl(office, 0.3, 0.3, 0.03, '#555', 16.5, 0.02, 11, 16);
  for (const sx of [15.4, 17.6]) {
    cyl(office, 0.2, 0.2, 0.05, '#ee6c4d', sx, 0.78, 11, 14);
    cyl(office, 0.03, 0.03, 0.76, '#555', sx, 0.38, 11, 6);
  }
  block(16.0, 10.5, 17.0, 11.5, 0.05);
  // su sərinləşdirici
  cyl(office, 0.22, 0.22, 0.9, '#f1f4f8', 16.5, 0.45, 15.5, 14);
  cyl(office, 0.18, 0.18, 0.45, '#9fd3ff', 16.5, 1.12, 15.5, 14).material = M('#9fd3ff', { o: 0.7 });
  block(16.2, 15.2, 16.8, 15.8, 0.1);
  POIS.push({ id: 'coffee1', x: 20.15, z: 9.5, rot: PI / 2, text: '☕ Kofe hazırlayır', anim: 'drink', status: 'break' });
  POIS.push({ id: 'coffee2', x: 20.15, z: 11.6, rot: PI / 2, text: '🥐 Qəlyanaltı', anim: 'drink', status: 'break' });
  POIS.push({ id: 'fruit', x: 20.15, z: 13.4, rot: PI / 2, text: '🍎 Meyvə götürür', anim: 'idle', status: 'break' });
  POIS.push({ id: 'ht1', x: 15.4, z: 11.0, rot: PI / 2, text: '☕ Qısa fasilə', anim: 'drink', status: 'break' });
  POIS.push({ id: 'ht2', x: 17.6, z: 11.0, rot: -PI / 2, text: '💬 Kofe üstündə söhbət', anim: 'talk', status: 'break' });
  POIS.push({ id: 'water', x: 16.5, z: 14.7, rot: 0, text: '💧 Su içir', anim: 'drink', status: 'break' });
  floorLabel('MƏTBƏX', 17.5, 7.9, '#64748b', 2.8);
}

POIS.push({ id: 'printer', x: -13, z: -0.15, rot: PI, text: '🖨️ Maketləri çap edir', anim: 'idle', status: 'work' });
POIS.push({ id: 'water2', x: 13, z: -0.15, rot: PI, text: '💧 Su içir', anim: 'drink', status: 'break' });
POIS.push({ id: 'board1', x: -8.2, z: -14.2, rot: PI, text: '🗂️ Lövhədə tapşırıqlara baxır', anim: 'think', status: 'think' });
POIS.push({ id: 'board2', x: -5.8, z: -14.2, rot: PI, text: '📌 Stiker əlavə edir', anim: 'present', status: 'think' });
POIS.push({ id: 'screen1', x: 2.8, z: -13.6, rot: PI, text: '📊 Dashboard-u izləyir', anim: 'think', status: 'think' });
POIS.push({ id: 'screen2', x: 5.2, z: -13.6, rot: PI, text: '📈 Rəqəmləri müzakirə edir', anim: 'talk', status: 'chat' });
POIS.push({ id: 'cmo1', x: -18.8, z: -11.65, rot: PI, drop: -0.25, text: '🗣️ CMO ilə müzakirə', anim: 'talk', status: 'chat' });
POIS.push({ id: 'cmo2', x: -17.2, z: -11.65, rot: PI, drop: -0.25, text: '📑 Təqdimat göstərir', anim: 'talk', status: 'chat' });
POIS.push({
  id: 'studio',
  x: 16.6,
  z: -11.2,
  rot: Math.atan2(18.5 - 16.6, -12.35 + 11.2),
  text: '🎧 Jingle demosunu dinləyir',
  anim: 'idle',
  status: 'chat',
});

// bitkilər
[
  [-21, -7.8],
  [-12.6, -8],
  [12.6, -8],
  [21, -7.8],
  [-21, 7.5],
  [-11.8, 15.2],
  [1.3, 15.2],
  [8.8, 15.2],
  [12.6, 15.2],
  [-3.4, -15.2],
  [10, -15.2],
  [-0.2, 9.5],
].forEach(([x, z], i) => plant(x, z, 0.85 + (i % 3) * 0.15));

/* ============================================================
   AVTOMATİK OTURACAQ (25+ İŞÇİ ÜÇÜN EHTİYAT MASA)
============================================================ */
let overflowIdx = 0;

export function ensureSeatFor(def, idx = 0) {
  if (!def) return null;
  if (SEATS[def.id]) return SEATS[def.id];

  const slot = overflowIdx++;
  let x;
  let z;
  let facing;

  if (slot < 4) {
    // Görüş otağı ilə Launj arasında açıq zona (z = 11.5)
    x = -9 + slot * 2.4;
    z = 11.5;
    facing = 1;
  } else if (slot < 8) {
    // İkinci sıra (z = 14.1)
    x = -9 + (slot - 4) * 2.4;
    z = 14.1;
    facing = -1;
  } else {
    // Mərkəzi dəhliz boyunca əlavə masalar
    const rem = slot - 8;
    const col = rem % 2;
    const row = Math.floor(rem / 2);
    x = -1.4 + col * 2.8;
    z = -5.5 + row * 2.6;
    facing = 1;
  }

  const deptColor = DEPTS[def.dept]?.color || '#64748b';
  const seat = desk(x, z, facing, def, { chair: deptColor });
  block(x - 1.0, z - 0.52, x + 1.0, z + 0.52, 0.15);
  SEATS[def.id] = seat;
  return seat;
}

// Komandadakı bütün üzvlər üçün oturacaqların mövcudluğunu təmin et
TEAM.forEach((def, idx) => ensureSeatFor(def, idx));

/* ============================================================
   KANBAN VƏ DASHBOARD (3D DİVAR LÖVHƏLƏRİ)
============================================================ */
export const DONE = [];
export const BACKLOG = shuffle(TEAM.flatMap(t => t.tasks.map(x => ({ text: x, dept: t.dept })))).slice(0, 6);

export function addDoneItem(item) {
  if (!item) return;
  DONE.unshift(item);
  if (DONE.length > 10) DONE.pop();
}

export const KPI = {
  source: 'demo',
  reach: 1.24e6,
  ctr: 2.6,
  roas: 3.8,
  leads: 1280,
  hist: Array.from({ length: 16 }, () => rand(35, 70)),
};

function fmt(n) {
  return n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : Math.round(n) + '';
}

export function setKpiData(kpi) {
  if (!kpi || typeof kpi !== 'object') return;
  KPI.source = kpi.source || 'demo';
  if (kpi.reach != null) KPI.reach = Number(kpi.reach) || 0;
  if (kpi.ctr != null) KPI.ctr = Number(kpi.ctr) || 0;
  if (kpi.roas != null) KPI.roas = Number(kpi.roas) || 0;
  if (kpi.leads != null) KPI.leads = Number(kpi.leads) || 0;
  if (Array.isArray(kpi.hist) && kpi.hist.length) {
    KPI.hist = kpi.hist.slice(-16).map(v => Number(v) || 0);
  }
  drawDash();
}

export function drawDash() {
  const g = dashTex.userData.ctx;
  const w = 1024;
  const h = 444;
  const gr = g.createLinearGradient(0, 0, w, h);
  gr.addColorStop(0, '#0f172a');
  gr.addColorStop(1, '#1e1b4b');
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);

  g.fillStyle = '#e2e8f0';
  g.font = '800 30px -apple-system,Segoe UI,Arial';
  g.fillText('📊 KAMPANİYA PANELİ', 30, 50);

  const isDemo = KPI.source === 'demo';
  const badgeText = isDemo ? 'DEMO' : 'REAL DATA';
  const badgeW = isDemo ? 112 : 164;
  const badgeX = w - badgeW - 30;
  g.fillStyle = isDemo ? 'rgba(245,158,11,0.18)' : 'rgba(34,197,94,0.18)';
  rrect(g, badgeX, 22, badgeW, 34, 17);
  g.fill();
  g.fillStyle = isDemo ? '#f59e0b' : '#22c55e';
  g.beginPath();
  g.arc(badgeX + 20, 39, 6, 0, 7);
  g.fill();
  g.font = '700 18px -apple-system,Segoe UI,Arial';
  g.fillStyle = isDemo ? '#fbbf24' : '#4ade80';
  g.fillText(badgeText, badgeX + 34, 46);

  const tiles = [
    ['Əhatə', fmt(KPI.reach), '#60a5fa'],
    ['CTR', Number(KPI.ctr).toFixed(2) + '%', '#f472b6'],
    ['ROAS', Number(KPI.roas).toFixed(1) + '×', '#22c55e'],
    ['Lead', fmt(KPI.leads), '#fbbf24'],
  ];
  tiles.forEach(([l, v, c], i) => {
    const x = 30 + i * 245;
    g.fillStyle = 'rgba(255,255,255,.06)';
    rrect(g, x, 72, 228, 108, 14);
    g.fill();
    g.fillStyle = '#94a3b8';
    g.font = '600 20px -apple-system,Segoe UI,Arial';
    g.fillText(l, x + 18, 104);
    g.fillStyle = c;
    g.font = '800 44px -apple-system,Segoe UI,Arial';
    g.fillText(v, x + 18, 158);
  });

  g.fillStyle = 'rgba(255,255,255,.06)';
  rrect(g, 30, 198, 964, 222, 14);
  g.fill();

  const H = KPI.hist.length ? KPI.hist : [0];
  const bw = 964 / H.length;
  const maxVal = Math.max(...H, 1);
  const scale = maxVal > 78 ? 185 / maxVal : 2.4;

  H.forEach((v, i) => {
    const bh = Math.max(4, v * scale);
    const gg = g.createLinearGradient(0, 410 - bh, 0, 410);
    gg.addColorStop(0, '#818cf8');
    gg.addColorStop(1, '#3b82f6');
    g.fillStyle = gg;
    rrect(g, 30 + i * bw + 14, 410 - bh, Math.max(6, bw - 28), bh, 6);
    g.fill();
  });

  g.strokeStyle = '#22c55e';
  g.lineWidth = 4;
  g.beginPath();
  H.forEach((v, i) => g.lineTo(30 + i * bw + bw / 2, 400 - v * scale - 14));
  g.stroke();

  dashTex.needsUpdate = true;
}

export function tickKPI(boost = 0) {
  if (KPI.source !== 'demo') return;
  KPI.reach *= 1 + rand(0.0005, 0.004) + boost * 0.12;
  KPI.ctr = clamp(KPI.ctr + rand(-0.04, 0.05) + boost * 0.4, 1.2, 6.5);
  KPI.roas = clamp(KPI.roas + rand(-0.05, 0.06) + boost * 0.6, 2, 9);
  KPI.leads += rand(0, 6) + boost * 260;
  KPI.hist.shift();
  KPI.hist.push(clamp(KPI.hist[KPI.hist.length - 1] + rand(-8, 10) + boost * 25, 15, 78));
  drawDash();
}

function note(g, x, y, w, text, dept) {
  const color = DEPTS[dept]?.color || '#64748b';
  g.fillStyle = new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.72).getStyle();
  g.save();
  g.shadowColor = 'rgba(0,0,0,.12)';
  g.shadowBlur = 6;
  g.shadowOffsetY = 2;
  rrect(g, x, y, w, 40, 6);
  g.fill();
  g.restore();
  g.fillStyle = color;
  g.fillRect(x, y + 8, 5, 24);
  g.fillStyle = '#1f2937';
  g.font = '600 19px -apple-system,Segoe UI,Arial';
  let t = text;
  while (g.measureText(t).width > w - 26 && t.length > 3) t = t.slice(0, -2);
  if (t !== text) t = t.trimEnd() + '…';
  g.fillText(t, x + 14, y + 27);
}

let kanbanTasks = null;
let lastKanban = '';
let lastKanbanAgents = [];

function normalizeKanbanTask(t) {
  const agentId = t.agentId || t.assignee || '';
  const member = TEAM.find(m => m.id === agentId);
  const dept = t.dept && DEPTS[t.dept] ? t.dept : (member?.dept || 'lead');
  const who = t.who || member?.name || '';
  const rawTitle = String(t.title || t.text || t.name || '').trim();
  const text = who && rawTitle && !rawTitle.startsWith(who + ':') ? `${who}: ${rawTitle}` : rawTitle;
  return { text, dept, status: String(t.status || 'plan').toLowerCase() };
}

function dedupeByText(items) {
  const seen = new Set();
  const out = [];
  for (const it of items) {
    if (!it.text || seen.has(it.text)) continue;
    seen.add(it.text);
    out.push(it);
  }
  return out;
}

export function setKanbanData(tasks) {
  kanbanTasks = Array.isArray(tasks) ? tasks : null;
  lastKanban = '';
  drawKanban(true, lastKanbanAgents);
}

export function drawKanban(force = false, AGENTS = lastKanbanAgents) {
  if (Array.isArray(AGENTS)) lastKanbanAgents = AGENTS;
  const activeAgents = Array.isArray(AGENTS) ? AGENTS : lastKanbanAgents;

  const liveDoing = activeAgents
    .filter(a => ['work', 'campaign', 'assigned'].includes(a.status) && a.task)
    .map(a => ({ text: `${a.def.name}: ${a.task}`, dept: a.def.dept }));

  const serverNorm = kanbanTasks ? kanbanTasks.map(normalizeKanbanTask) : null;

  const planItems = serverNorm
    ? serverNorm.filter(t => t.status === 'plan' || t.status === 'todo' || t.status === 'backlog')
    : BACKLOG;

  const serverInProg = serverNorm
    ? serverNorm.filter(t => t.status === 'in_progress' || t.status === 'doing' || t.status === 'active')
    : [];

  const serverReview = serverNorm
    ? serverNorm
        .filter(t => t.status === 'review')
        .map(t => ({ ...t, text: `👁️ ${t.text}` }))
    : [];

  const doingItems = dedupeByText([...serverReview, ...serverInProg, ...liveDoing]);

  const serverDone = serverNorm
    ? serverNorm.filter(t => t.status === 'done' || t.status === 'completed')
    : [];
  const localDone = DONE.map(d => ({ text: `${d.who}: ${d.text}`, dept: d.dept }));
  const doneItems = dedupeByText([...serverDone, ...localDone]);

  const key =
    planItems.map(d => d.text).join('|') +
    '::' +
    doingItems.map(d => d.text).join('|') +
    '::' +
    doneItems.map(d => d.text).join('|');
  if (!force && key === lastKanban) return;
  lastKanban = key;

  const g = kanbanTex.userData.ctx;
  const w = 1024;
  const h = 446;
  g.fillStyle = '#fbfbf8';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#111827';
  g.font = '800 26px -apple-system,Segoe UI,Arial';
  g.fillText('📌 TAPŞIRIQ LÖVHƏSİ', 24, 40);

  const cols = [
    ['PLAN', planItems, '#64748b'],
    ['İCRADA', doingItems, '#f97316'],
    ['HAZIR ✓', doneItems, '#16a34a'],
  ];
  cols.forEach(([title, items, c], i) => {
    const x = 20 + i * 334;
    g.fillStyle = '#f0f2f5';
    rrect(g, x, 56, 318, 376, 10);
    g.fill();
    g.fillStyle = c;
    g.font = '800 20px -apple-system,Segoe UI,Arial';
    g.fillText(`${title}  ${items.length}`, x + 14, 84);
    items.slice(0, 7).forEach((it, j) => note(g, x + 10, 98 + j * 47, 298, it.text, it.dept));
  });
  kanbanTex.needsUpdate = true;
}

// Lower-floor finishes and furniture, in the same metres as the simulation.
import { THREE, M, box, cyl, sph, canvasTex, lampMat, skyMat, SKY_X0, SKY_X1 } from './kit.js';
import { seeded } from './util.js';

const iron = '#303535', brass = '#a88a59';
const ashGrain = canvasTex(512, 256, (g, w, h) => {
  const random = seeded(74);
  g.fillStyle = '#e4c9a5';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 320; i++) {
    const y = random() * h, curve = (random() - 0.5) * 31;
    g.strokeStyle = i % 2 ? '#7b4e381f' : '#fff3d94d';
    g.lineWidth = 0.4 + random() * 1.6;
    g.beginPath();
    g.moveTo(-8, y);
    g.bezierCurveTo(w * 0.33, y + curve, w * 0.63, y + curve * -0.55, w + 8, y - 1);
    g.stroke();
  }
});
const weave = canvasTex(128, 128, (g, w, h) => {
  g.fillStyle = '#e0dbcf';
  g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 4) {
    g.fillStyle = y % 8 ? '#bdb7aa' : '#f2ede2';
    g.fillRect(0, y, w, 1);
  }
  g.fillStyle = '#c5bfb343';
  for (let x = 0; x < w; x += 3) g.fillRect(x, 0, 1, h);
});
weave.wrapS = weave.wrapT = THREE.RepeatWrapping;

function concreteTexture() {
  const texture = canvasTex(512, 512, (g, w, h) => {
    const random = seeded(154);
    g.fillStyle = '#c8c2b8';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 310; i++) {
      const x = random() * w, y = random() * h, r = 10 + random() * 54;
      const tint = i % 3 ? '86,78,68' : '255,247,233';
      const patch = g.createRadialGradient(x, y, 0, x, y, r);
      patch.addColorStop(0, `rgba(${tint},0.038)`);
      patch.addColorStop(1, `rgba(${tint},0)`);
      g.fillStyle = patch;
      g.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    for (let i = 0; i < 16300; i++) {
      g.fillStyle = i % 2 ? '#63594b26' : '#efece53a';
      const r = 0.35 + random() * 1.47;
      g.fillRect(random() * w, random() * h, r, r * 0.78);
    }
    g.fillStyle = '#746b6153';
    g.fillRect(0, 0, 1, h);
    g.fillRect(0, 0, w, 1);
  });
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

const oakBoards = canvasTex(512, 512, (g, w, h) => {
  const rng = seeded(182), board = h / 8;
  for (let row = 0; row < 8; row++) {
    const y = row * board, seam = Math.round(w * (row % 3 + 1) / 4);
    for (const [x, end] of [[0, seam], [seam, w]]) {
      g.fillStyle = `hsl(${34 + rng() * 4} 38% ${64 + rng() * 7}%)`;
      g.fillRect(x, y, end - x, board);
      g.save();
      g.beginPath();
      g.rect(x, y, end - x, board);
      g.clip();
      g.globalAlpha = 0.40;
      g.drawImage(ashGrain.image, x, y, end - x, board);
      g.restore();
    }
    g.fillStyle = '#59473955';
    g.fillRect(0, y, w, 0.9);
    g.fillRect(seam, y, 0.9, board);
  }
});
oakBoards.wrapS = oakBoards.wrapT = THREE.RepeatWrapping;
oakBoards.anisotropy = 4;

function finish(color, roughness, map) {
  const material = new THREE.MeshStandardMaterial({ color, roughness, map });
  material.userData.studioSurface = true;
  return material;
}

export const CONCRETE_REPEAT_METRES = 3.2;
export const concreteSurface = finish('#ffffff', 0.81, concreteTexture());
export const oakFloorSurface = finish('#ffffff', 0.80, oakBoards);
const ashPalette = new Map();
export function ashSurface(color = '#e4d4bc') {
  if (!ashPalette.has(color)) ashPalette.set(color, finish(color, 0.66, ashGrain));
  return ashPalette.get(color);
}

const textureLoader = new THREE.TextureLoader();

function surfaceFamily(name, fallback, { normal, roughness }) {
  const palette = new Map();
  let pending, maps;

  function apply(material) {
    Object.assign(material, maps, { roughness: 1 });
    material.needsUpdate = true;
  }

  function load() {
    const files = ['color', 'normal', 'roughness'].map(channel =>
      textureLoader.loadAsync(new URL(`../materials/studio/${name}-${channel}.webp`, import.meta.url).href));
    return Promise.allSettled(files).then(loaded => {
      if (loaded.some(result => result.status === 'rejected')) {
        for (const result of loaded) if (result.status === 'fulfilled') result.value.dispose();
        return;
      }
      const [map, normalMap, roughnessMap] = loaded.map(result => {
        const texture = result.value;
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.anisotropy = 4;
        return texture;
      });
      map.colorSpace = THREE.SRGBColorSpace;
      maps = { map, normalMap, roughnessMap };
      for (const material of palette.values()) apply(material);
    });
  }

  return (color = '#ffffff') => {
    if (palette.has(color)) return palette.get(color);
    const material = new THREE.MeshStandardMaterial({ color, map: fallback, roughness, normalScale: new THREE.Vector2(normal, normal) });
    material.name = name;
    material.userData.studioSurface = true;
    palette.set(color, material);
    if (maps) apply(material);
    else pending ??= load();
    return material;
  };
}

export const linenSurface = surfaceFamily('linen', weave, { normal: 0.40, roughness: 0.98 });

export function studioWindowWall(parent, x0, x1, z, bays, material) {
  const frame = new THREE.Group();
  const width = x1 - x0, center = (x0 + x1) / 2;
  frame.position.set(center, 0, z);
  parent.add(frame);
  const bottom = 0.84, top = 3.63, middle = (bottom + top) / 2, edge = 0.31;
  const opening = new THREE.PlaneGeometry(width - edge * 2, top - bottom);
  const vertices = opening.attributes.position, uv = opening.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setX(i, (center + vertices.getX(i) - SKY_X0) / (SKY_X1 - SKY_X0));
  }
  const window = new THREE.Mesh(opening, skyMat);
  window.name = 'studio-ribbon-glazing';
  window.position.set(0, middle, -0.105);
  frame.add(window);
  box(frame, width, 0.84, 0.32, material, 0, 0.42, 0, 0.009);
  box(frame, width, 0.57, 0.34, material, 0, 3.915, 0, 0.009);
  const trimWidth = width - edge * 2;
  const sill = ashSurface('#ead8bd');
  for (const direction of [-1, 1]) {
    box(frame, edge, top - bottom, 0.32, material, direction * (width - edge) / 2, middle, 0, 0.009);
    box(frame, trimWidth, 0.055, 0.095, iron, 0, middle + direction * (top - bottom) / 2, -0.036, 0.004);
    box(frame, trimWidth + 0.13, 0.045, 0.42, sill, 0, middle + direction * (top - bottom) / 2 + 0.039, 0.046, 0.007);
  }
  for (let i = 0; i <= bays; i++) {
    box(frame, i === 0 || i === bays ? 0.073 : 0.046, top - bottom, 0.11, iron, (i / bays - 0.5) * trimWidth, middle, -0.045, 0.004);
  }
}

export function planter(parent, x, z, size, tall) {
  const plant = new THREE.Group();
  plant.position.set(x, 0, z);
  plant.scale.setScalar(size);
  parent.add(plant);
  const height = tall ? 0.51 : 0.28, radius = tall ? 0.29 : 0.19;
  cyl(plant, radius, radius * 0.71, height, '#a6977d', 0, height / 2, 0, 18);
  cyl(plant, radius * 1.05, radius * 1.05, 0.045, '#b5a58a', 0, height - 0.018, 0, 20);
  cyl(plant, radius * 0.93, radius * 0.93, 0.021, '#55493b', 0, height + 0.004, 0, 18);
  const stem = tall ? 1.35 : 0.42;
  cyl(plant, 0.020, 0.034, stem, '#66533b', 0, height + stem * 0.5, 0, 9);
  const rng = seeded(Math.round(x * 136 + z * 223));
  for (let i = 0; i < (tall ? 15 : 9); i++) {
    const angle = i * 2.39996, level = (tall ? 0.42 : 0.21) + rng() * stem * 0.67;
    const offset = (tall ? 0.17 : 0.1) + rng() * (tall ? 0.24 : 0.135);
    const leaf = sph(plant, 1, ['#4d6946', '#587451', '#647d50'][i % 3], Math.cos(angle) * offset, height + level, Math.sin(angle) * offset, 10);
    leaf.scale.set(tall ? 0.084 : 0.056, (tall ? 0.185 : 0.11) + rng() * 0.065, 0.026);
    leaf.rotation.set(0.38, -angle, 0.92 + rng() * 0.7);
  }
  return plant;
}

function localGroup(parent, x, z, angle = 0) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = angle;
  parent.add(g);
  return g;
}

export function roundedFootprint(width, depth, radius) {
  const x = width / 2, z = depth / 2, r = Math.min(radius, x, z);
  const outline = new THREE.Shape();
  outline.moveTo(-x + r, -z);
  outline.lineTo(x - r, -z);
  outline.quadraticCurveTo(x, -z, x, -z + r);
  outline.lineTo(x, z - r);
  outline.quadraticCurveTo(x, z, x - r, z);
  outline.lineTo(-x + r, z);
  outline.quadraticCurveTo(-x, z, -x, z - r);
  outline.lineTo(-x, -z + r);
  outline.quadraticCurveTo(-x, -z, -x + r, -z);
  return outline;
}

function roundedSlab(parent, width, depth, radius, height, material, x, y, z) {
  const edge = Math.min(0.028, height * 0.28);
  const geometry = new THREE.ExtrudeGeometry(roundedFootprint(width - 2 * edge, depth - 2 * edge, radius), {
    depth: height - 2 * edge, bevelEnabled: true, bevelThickness: edge, bevelSize: edge, bevelSegments: 3, curveSegments: 9,
  });
  const pos = geometry.attributes.position, uv = geometry.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, pos.getX(i) / width + 0.5, (pos.getY(i) + pos.getZ(i)) / depth + 0.5);
  }
  geometry.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.position.set(x, y - height / 2 + edge, z);
  parent.add(mesh);
}

function upholsteredBack(parent, w, endZ, bow, thickness, y, height, material) {
  const half = w / 2, back = new THREE.Shape();
  back.moveTo(-half, -endZ);
  back.bezierCurveTo(-half * 0.82, -endZ - bow, half * 0.82, -endZ - bow, half, -endZ);
  back.lineTo(half - 0.03, -endZ + thickness);
  back.bezierCurveTo(half * 0.75, -endZ - bow + thickness, -half * 0.75, -endZ - bow + thickness, -half + 0.03, -endZ + thickness);
  back.closePath();
  const bevel = Math.min(thickness * 0.31, 0.075);
  const geometry = new THREE.ExtrudeGeometry(back, { depth: height - 2 * bevel, bevelThickness: bevel, bevelSize: bevel, bevelEnabled: true, bevelSegments: 3, curveSegments: 16, steps: 1 });
  geometry.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = y + bevel;
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
}

function leg(parent, x, z, height, material, thickness = 0.028) {
  const support = cyl(parent, thickness * 1.28, thickness * 0.81, height, material, x, height / 2, z, 10);
  support.rotation.x = Math.sign(z) * 0.13;
  support.rotation.z = Math.sign(x) * 0.12;
}

// Qaytarılan qrupun rotation.y-i oturanın baxdığı istiqamətdir (agents.js fırlanan stulu adamla birlikdə bu bucağa çevirir).
// Model söykənəcəyi yerli +z tərəfdə qurulub, ona görə hissələr içəridə PI dönmüş qrupdadır.
export function taskChair(parent, x, z, angle, color) {
  const outer = localGroup(parent, x, z, angle);
  const g = localGroup(outer, 0, 0, Math.PI);
  const upholstery = linenSurface(color);
  box(g, 0.61, 0.105, 0.55, ashSurface(), 0, 0.361, 0.012, 0.047);
  box(g, 0.55, 0.091, 0.51, upholstery, 0, 0.414, 0.012, 0.043);
  upholsteredBack(g, 0.60, 0.13, 0.24, 0.079, 0.492, 0.47, upholstery);
  for (const side of [-1, 1]) {
    box(g, 0.038, 0.221, 0.083, iron, side * 0.254, 0.478, 0.19, 0.012).rotation.z = -side * 0.13;
    box(g, 0.076, 0.036, 0.224, ashSurface(), side * 0.275, 0.583, 0.092, 0.016);
  }
  cyl(g, 0.035, 0.044, 0.3, iron, 0, 0.21, 0, 12);
  for (let i = 0; i < 5; i++) {
    const theta = i * Math.PI * 2 / 5, dx = Math.cos(theta), dz = Math.sin(theta);
    const spoke = box(g, 0.30, 0.042, 0.046, iron, dx * 0.148, 0.099, dz * 0.148, 0.011);
    spoke.rotation.y = -theta;
    cyl(g, 0.036, 0.036, 0.050, iron, dx * 0.28, 0.043, dz * 0.28, 10).rotation.set(0, -theta, Math.PI / 2);
  }
  return outer;
}

export function studioBench(parent, x, z, length, color) {
  const ash = ashSurface(color);
  for (const side of [-1, 1]) {
    roundedSlab(parent, length, 0.99, 0.28, 0.081, ash, x, 0.730, z + side * 0.556);
    box(parent, length - 0.40, 0.09, 0.055, ash, x, 0.652, z + side * 0.62, 0.015);
  }
  box(parent, length - 0.21, 0.025, 0.18, iron, x, 0.723, z, 0.010);
  const privacy = linenSurface('#89958d');
  for (let n = 0; n < Math.round(length / 1.5); n++) {
    box(parent, 1.24, 0.28, 0.043, privacy, x - length / 2 + 0.80 + 1.5 * n, 0.892, z, 0.020);
  }
  for (const side of [-1, 1]) {
    const end = x + side * (length / 2 - 0.21);
    roundedSlab(parent, 0.31, 1.70, 0.14, 0.667, ashSurface('#c6ab8f'), end - side * 0.09, 0.341, z);
  }
  for (const side of [-1, 1]) {
    const lightZ = z + side * 0.37, y = 3.16;
    box(parent, length - 0.63, 0.064, 0.10, '#ccb9a2', x, y, lightZ, 0.031, false);
    box(parent, length - 0.68, 0.013, 0.063, lampMat, x, y - 0.038, lightZ, 0.006, false);
    for (const end of [-1, 1]) cyl(parent, 0.005, 0.005, 1.01, iron, x + end * (length / 2 - 0.55), y + 0.54, lightZ, 6, false);
  }
}

// Oturacaq yastığının ön kənarı yerli z = -0.26-dadır: oturanın ombası -0.06-da olanda (office.js SOFA_SEAT) dizləri kənara
// çatır, baldırları yastığın içinə girmir, kürəyi söykənəcəyə yaxındır (əvvəl yastıq 1.13 m dərin idi, ayaqlar içində qalırdı).
export function studioSofa(parent, x, z, angle, width, color) {
  const couch = localGroup(parent, x, z, angle), upholstery = linenSurface(color);
  roundedSlab(couch, width - 0.35, 0.68, 0.30, 0.145, ashSurface('#88674f'), 0, 0.125, 0.11);
  roundedSlab(couch, width - 0.04, 0.76, 0.32, 0.30, upholstery, 0, 0.298, 0.12);
  upholsteredBack(couch, width - 0.22, 0.075, 0.62, 0.26, 0.305, 0.645, upholstery);
  for (const side of [-1, 1]) {
    const pillow = box(couch, 0.42, 0.35, 0.152, linenSurface(side < 0 ? '#7a8979' : '#be8e73'), side * width * 0.32, 0.598, 0.163, 0.075);
    pillow.rotation.set(0.22, -side * 0.17, side * 0.14);
  }
}

export function loungeChair(parent, x, z, angle, color) {
  const chair = localGroup(parent, x, z, angle + Math.PI);
  const upholstery = linenSurface(color), ash = ashSurface();
  for (const side of [-1, 1]) for (const front of [-1, 1]) leg(chair, side * 0.34, front * 0.30, 0.29, ash);
  box(chair, 0.86, 0.094, 0.80, ash, 0, 0.298, 0.025, 0.040);
  box(chair, 0.80, 0.140, 0.755, upholstery, 0, 0.375, 0, 0.066);
  upholsteredBack(chair, 0.86, 0.11, 0.39, 0.118, 0.414, 0.44, upholstery);
}

export function cafeChair(parent, x, z, angle, color) {
  const chair = localGroup(parent, x, z, angle + Math.PI);
  const ash = ashSurface('#dfc6a7');
  for (const side of [-1, 1]) {
    for (const front of [-1, 1]) leg(chair, side * 0.20, front * 0.20, 0.413, ash, 0.024);
    box(chair, 0.043, 0.49, 0.052, ash, side * 0.22, 0.595, 0.235, 0.018).rotation.x = 0.13;
  }
  box(chair, 0.55, 0.069, 0.49, linenSurface(color), 0, 0.435, 0, 0.033);
  upholsteredBack(chair, 0.51, 0.19, 0.16, 0.058, 0.655, 0.197, ash);
  return chair;
}

export function pedestalTable(parent, x, z, size, y = 0.76) {
  const table = localGroup(parent, x, z), ash = ashSurface();
  cyl(table, size, size - 0.038, 0.050, ash, 0, y - 0.029, 0, 40).scale.z = 0.87;
  cyl(table, size * 0.27, size * 0.44, y - 0.070, '#ae7257', 0, (y - 0.070) / 2 + 0.025, 0, 24);
  return table;
}

export function haloPendant(parent, x, z, y, radius) {
  const g = localGroup(parent, x, z);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.033, 10, 48), M('#ad8365'));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = y;
  g.add(ring);
  const glow = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.017, 8, 48), lampMat);
  glow.rotation.x = -Math.PI / 2;
  glow.position.y = y - 0.031;
  g.add(glow);
  const drop = 4.20 - y;
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3;
    cyl(g, 0.004, 0.004, drop, iron, Math.cos(a) * radius, y + drop / 2, Math.sin(a) * radius, 6, false);
  }
}

export function standingLight(parent, x, z) {
  const g = localGroup(parent, x, z);
  cyl(g, 0.21, 0.21, 0.03, iron, 0, 0.015, 0, 28);
  cyl(g, 0.018, 0.023, 1.48, brass, 0, 0.75, 0, 12);
  cyl(g, 0.163, 0.194, 0.24, lampMat, 0, 1.54, 0, 20, false);
  const trim = ashSurface();
  for (const y of [1.428, 1.664]) cyl(g, 0.209, 0.212, 0.034, trim, 0, y, 0, 28);
}

export function loungeTable(parent, x, z) {
  const table = new THREE.Group();
  table.position.set(x, 0, z);
  parent.add(table);
  cyl(table, 0.56, 0.54, 0.387, '#604938', -0.24, 0.201, 0, 40).scale.z = 0.89;
  cyl(table, 0.559, 0.556, 0.036, ashSurface('#a5886f'), -0.24, 0.401, 0, 40).scale.z = 0.89;
  cyl(table, 0.286, 0.277, 0.31, '#866346', 0.49, 0.160, -0.084, 28);
  cyl(table, 0.289, 0.286, 0.027, '#b4956c', 0.49, 0.329, -0.084, 28);
  box(table, 0.28, 0.027, 0.20, '#576958', -0.39, 0.428, -0.19, 0.009).rotation.y = 0.23;
  box(table, 0.25, 0.021, 0.19, '#d4b598', -0.40, 0.451, -0.18, 0.008).rotation.y = 0.4;
  cyl(table, 0.10, 0.066, 0.14, '#ac7658', -0.12, 0.484, 0.13, 14);
  sph(table, 0.067, '#6b7a59', -0.12, 0.586, 0.13, 10).scale.y = 0.85;
}

export function kitchenette(parent, wall, x, z, angle = 0, sinkOffset = 1.19) {
  const counter = localGroup(parent, x, z, angle);
  const backdrop = localGroup(wall, x, z, angle);
  kitchenRun(counter, backdrop, sinkOffset);
}

function kitchenRun(parent, wall, sinkOffset) {
  const trim = ashSurface('#e8d4b8');
  box(parent, 0.66, 0.112, 3.33, iron, -0.026, 0.055, 0, 0.021);
  box(parent, 0.76, 0.704, 3.38, trim, 0, 0.462, 0, 0.023);
  box(parent, 0.882, 0.065, 3.55, '#e7d8c9', 0.033, 0.864, 0, 0.025);
  for (const z of [-1.26, -0.42, 0.42, 1.26]) {
    box(parent, 0.046, 0.646, 0.806, '#a36e57', 0.396, 0.461, z, 0.019);
    box(parent, 0.017, 0.023, 0.51, '#6a4838', 0.425, 0.747, z, 0.006);
  }
  box(wall, 0.036, 0.811, 3.48, '#ac9783', -0.448, 1.31, 0, 0.009, false);
  for (let i = 0; i < 18; i++) for (let row = 0; row < 3; row++) {
    const colors = ['#d3b59b', '#d7b9a1', '#dbbfa2', '#cfb297'];
    box(wall, 0.024, 0.247, 0.182, colors[(i + 3 * row) % colors.length], -0.422, 1.041 + row * 0.267, -1.636 + i * 0.192, 0.005, false);
  }
  box(wall, 0.42, 0.08, 3.53, trim, -0.245, 1.76, 0, 0.018);
  box(wall, 0.055, 0.016, 3.33, lampMat, -0.117, 1.715, 0, 0.006, false);
  for (const z of [-1.35, 1.35]) {
    box(wall, 0.37, 0.586, 0.56, trim, -0.24, 2.104, z, 0.018);
    box(wall, 0.034, 0.348, 0.349, '#a47b63', -0.040, 2.104, z, 0.028);
  }
  for (const [z, size] of [[-0.71, 0.16], [-0.56, 0.15], [-0.39, 0.13], [0.44, 0.19], [0.69, 0.23], [0.91, 0.15]]) {
    cyl(wall, size * 0.39, size * 0.32, size, '#e5dac3', -0.17, 1.80 + size / 2, z, 14);
  }
  box(parent, 0.45, 0.014, 0.58, '#515b54', 0.067, 0.903, sinkOffset, 0.005);
  cyl(parent, 0.025, 0.025, 0.33, brass, -0.16, 1.05, sinkOffset + 0.05, 10);
  box(parent, 0.207, 0.039, 0.039, brass, -0.075, 1.205, sinkOffset + 0.05, 0.012);
}

export function refrigerator(parent, x, z, angle = 0) {
  const fridge = localGroup(parent, x, z, angle);
  box(fridge, 0.71, 1.72, 0.68, '#b9a595', -0.034, 0.877, 0, 0.051);
  for (const [y, height] of [[0.364, 0.64], [1.208, 1.02]]) {
    box(fridge, 0.074, height, 0.655, '#d2beaa', 0.352, y, 0, 0.034);
    box(fridge, 0.028, 0.22, 0.023, '#5b544a', 0.402, y + height * 0.13, 0.211, 0.009);
  }
}

export function espressoMachine(parent, x, z, angle = 0) {
  const machine = localGroup(parent, x, z, angle);
  box(machine, 0.45, 0.084, 0.51, '#504c47', 0, 0.936, 0, 0.033);
  box(machine, 0.23, 0.293, 0.469, '#72645a', -0.105, 1.105, 0, 0.032);
  box(machine, 0.402, 0.119, 0.50, '#d2c1ad', -0.007, 1.257, 0, 0.041);
  for (const dz of [-0.104, 0.104]) {
    cyl(machine, 0.042, 0.037, 0.038, '#3d3a35', 0.09, 1.185, dz, 16);
    cyl(machine, 0.043, 0.025, 0.062, '#efe2cf', 0.078, 0.99, dz, 14);
    box(machine, 0.017, 0.019, 0.025, lampMat, 0.202, 1.266, dz, 0.004, false);
  }
}

export function studioStorage(parent, x, z, angle, width, height, seed) {
  const g = localGroup(parent, x, z, angle), ash = ashSurface(), tint = ashSurface('#bc9a75');
  const count = Math.max(2, Math.round(width / 0.73)), step = width / count;
  const random = seeded(seed), base = Math.min(height * 0.54, 0.64);
  box(g, width - 0.13, 0.097, 0.37, iron, 0, 0.052, 0, 0.014);
  box(g, width, base - 0.1, 0.43, tint, 0, (base + 0.10) / 2, 0, 0.02);
  for (let i = 0; i < count; i++) {
    const dx = (i + 0.5) * step - width / 2;
    box(g, step - 0.023, base - 0.15, 0.035, i % 2 ? ash : '#7a8577', dx, (base + 0.096) / 2, 0.235, 0.012);
    box(g, Math.min(0.17, step * 0.31), 0.018, 0.026, iron, dx, base - 0.106, 0.262, 0.006);
  }
  const levels = height < 1.2 ? 1 : 2;
  const gap = (height - base) / levels;
  box(g, width, 0.044, 0.45, ash, 0, base, 0, 0.017);
  box(g, width, height - base, 0.023, '#b9ac98', 0, (height + base) / 2, -0.21, 0.008);
  const bookColors = ['#445b58', '#a77b63', '#d1aa78', '#ebe2ce', '#7f7478'];
  for (let i = 0; i <= count; i++) box(g, 0.037, height - base, 0.42, ash, i * step - width / 2, (height + base) / 2, 0, 0.012);
  for (let row = 0; row < levels; row++) {
    const y = base + row * gap;
    box(g, width, 0.045, 0.45, ash, 0, y + gap, 0, 0.017);
    for (let col = 0; col < count; col++) {
      const dx = (col + 0.5) * step - width / 2;
      for (let book = 0; book < 3; book++) {
        const h = Math.min(gap - 0.10, 0.18 + random() * 0.16);
        box(g, 0.033 + random() * 0.032, h, 0.165, bookColors[(col + book + row) % bookColors.length], dx - 0.17 + 0.065 * book, y + 0.023 + h / 2, 0.072, 0.004);
      }
      if ((row + col) % 2 === 0) cyl(g, 0.056, 0.046, 0.124, '#bd9073', dx + 0.15, y + 0.086, 0.071, 14);
    }
  }
}

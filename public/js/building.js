// Eyni binanın üç görünüşü. Alt ofisin sxemi office.js-dədir; üst mərtəbəyə pilləkən cənub girişindən qalxır.
import { THREE, camera, controls, scene, office, box, cyl, sph, boxGeo, basicPlane, canvasTex, FONT, glowMats, skyMat, SKY_X0, SKY_X1 } from './kit.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { STAGE, STAIR_ENTRY_X } from './office.js';
import { WORLD } from '../team.js';
import { officeText as l } from './locale.js';
import { seeded } from './util.js';

export const REST_FLOOR_Y = 4.45;
const OFFICE_Z = 13.3, FIRST_Z = 14.35, TURN_Z = 18.07, LANDING_Z = 18.57;
const REST_X = -16.3, REST_Z = 13.35, REST_MIDDLE = REST_FLOOR_Y / 2;
const xyz = (x, y, z) => Object.freeze({ x, y, z });
export const STAIR_LANDINGS = Object.freeze({ office: xyz(STAIR_ENTRY_X, 0, OFFICE_Z), rest: xyz(REST_X, REST_FLOOR_Y, REST_Z) });
// Pilləkən xətti pillələrin ortasından keçir (yarım pillə əvvəl qalxmağa başlayır): ayaq pilləyə girmir, havada da qalmır.
const HALF_TREAD = (TURN_Z - FIRST_Z) / 13 / 2;
export const STAIR_ROUTE = Object.freeze([
  STAIR_LANDINGS.office, xyz(STAIR_ENTRY_X, 0, FIRST_Z - HALF_TREAD), xyz(STAIR_ENTRY_X, REST_MIDDLE, TURN_Z - HALF_TREAD),
  xyz(STAIR_ENTRY_X, REST_MIDDLE, LANDING_Z), xyz(REST_X, REST_MIDDLE, LANDING_Z),
  xyz(REST_X, REST_MIDDLE, TURN_Z + HALF_TREAD), xyz(REST_X, REST_FLOOR_Y, FIRST_Z + HALF_TREAD), STAIR_LANDINGS.rest,
]);

const AISLE_X = -12, AISLE_Z = 12.54, HALL_Z = 3.07, ROOM_FRONT = 2.17;
const MATTRESS = 0.58, BED_WIDTH = 1.45, BED_LENGTH = 2.21, NAP_Z = -0.33;
const QUIET_ROOMS = [-17.32, -12, -6.68];
const upper = (x, z) => xyz(x, REST_FLOOR_Y, z);
const upperEntry = [upper(REST_X, AISLE_Z), upper(AISLE_X, AISLE_Z)];
export const REST_BEDS = Object.freeze(QUIET_ROOMS.flatMap(roomX => [-1.18, 1.18].map(offset => {
  const x = roomX + offset, z = NAP_Z;
  const approach = upper(x, z + 1.53);
  const route = Object.freeze([
    ...upperEntry, upper(AISLE_X, HALL_Z), upper(roomX, HALL_Z),
    upper(roomX, 1.52), upper(x, 1.52),
  ]);
  return Object.freeze({ x, y: REST_FLOOR_Y + MATTRESS, z, rot: 0, approach, route });
})));
export const restBed = index => REST_BEDS[index];
// Yuxarı mərtəbənin oturacaqları. front: marşrutun bitdiyi dayanma nöqtəsinin oturacaqdan rot istiqamətində məsafəsi
// (mənfi: arxada). Söykənəcəksiz stula arxadan, kresloya qabaqdan yaxınlaşılır; heç biri mebelin içindən keçmir.
const kitchenStool = Object.freeze({ x: -15.78, z: 5.94, rot: -Math.PI / 2, height: 0.705, anim: 'drink', front: -0.42 });
const loungeChair = Object.freeze({ x: -10.12, z: 9.52, rot: Math.atan2(1.99, 1.31), height: 0.40, anim: 'idle', front: 0.62 });
const standAt = spot => upper(spot.x + Math.sin(spot.rot) * spot.front, spot.z + Math.cos(spot.rot) * spot.front);
export const COMMONS_SPOTS = Object.freeze([
  Object.freeze({ ...kitchenStool, route: Object.freeze([
    ...upperEntry, upper(AISLE_X, 8.36), upper(-14.90, 8.36), upper(-14.90, kitchenStool.z), standAt(kitchenStool),
  ]) }),
  Object.freeze({ ...loungeChair, route: Object.freeze([
    ...upperEntry, upper(AISLE_X, 10.75), upper(-10.75, 10.75), upper(-10.2, 10.45), standAt(loungeChair),
  ]) }),
]);

const exterior = new THREE.Group(), rest = new THREE.Group(), stairs = new THREE.Group();
exterior.name = 'building-exterior'; rest.name = 'rest-floor'; stairs.name = 'building-stairwell'; office.name = 'office-floor';
scene.add(exterior, rest, stairs);
rest.position.y = REST_FLOOR_Y;
const COLORS = {
  brick: '#94695a', brickShade: '#816258', edge: '#e2d5c2', metal: '#38403e', skin: '#c2b8aa',
  floor: '#b79977', pane: '#688088', path: '#ada8a0', roof: '#4b4c49', green: '#5e765f', quilt: '#738980',
};

function sign(parent, words, x, y, z, w, h, background = COLORS.metal) {
  const texture = canvasTex(768, 180, (g, W, H) => {
    g.fillStyle = background;
    g.fillRect(0, 0, W, H);
    g.strokeStyle = '#c6a983';
    g.lineWidth = 3;
    g.strokeRect(9, 9, W - 18, H - 18);
    g.fillStyle = '#f5eadb';
    g.font = `600 57px ${FONT}`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(words, W / 2, H / 2, W - 74);
  });
  const mesh = basicPlane(w, h, texture);
  mesh.position.set(x, y, z);
  parent.add(mesh);
}

const hit = [];
function target(parent, view, x, y, z, width, height, depth) {
  const material = new THREE.MeshBasicMaterial({ visible: false });
  const mesh = new THREE.Mesh(boxGeo(width, height, depth), material);
  mesh.position.set(x, y, z);
  mesh.userData.floorView = view;
  parent.add(mesh);
  hit.push(mesh);
}

const glazing = new THREE.MeshStandardMaterial({ color: COLORS.pane, roughness: 0.55, emissive: '#d0aa6b', emissiveIntensity: 0 });
glowMats.push({ mat: glazing, base: new THREE.Color('#c69a64') });
function windowBay(parent, x, y, z, width) {
  box(parent, width + 0.22, 2.92, 0.15, COLORS.edge, x, y, z, 0.045);
  box(parent, width, 2.68, 0.12, COLORS.metal, x, y, z + 0.09, 0.04);
  box(parent, width - 0.14, 2.52, 0.08, glazing, x, y, z + 0.17, 0, false);
  for (const dx of [-width / 6, width / 6]) box(parent, 0.045, 2.54, 0.04, COLORS.metal, x + dx, y, z + 0.23, 0, false);
  box(parent, width, 0.045, 0.04, COLORS.metal, x, y + 0.27, z + 0.23, 0, false);
  box(parent, width + 0.42, 0.15, 0.3, COLORS.edge, x, y - 1.46, z + 0.1);
}

function landscape(x, z, size) {
  const trunk = '#6d5740';
  cyl(exterior, 0.08 * size, 0.13 * size, 2.15 * size, trunk, x, 1.06 * size, z, 10);
  for (const [dx, dy, dz, s] of [[0, 2.5, 0, 1.1], [-0.47, 2.06, 0.21, 0.75], [0.45, 2.18, -0.33, 0.77]]) {
    const foliage = sph(exterior, size * s, COLORS.green, x + dx * size, dy * size, z + dz * size, 10);
    foliage.scale.set(1, 1.25, 0.97);
  }
}

// Küçə: daş giriş, sənaye pəncərələri, iki mərtəbəli qərb qanadı və geridə qalan aşağı iş sahəsi.
box(exterior, 64, 0.25, 49, '#a7a79a', 0, -0.57, 1, 0.55, false).receiveShadow = true;
box(exterior, 50, 0.14, 9.0, COLORS.path, 0, -0.42, 19, 0.22, false).receiveShadow = true;
box(exterior, 49, 0.045, 0.34, COLORS.edge, 0, -0.33, 22.2, 0.02);
box(exterior, 42.45, 0.7, 29.3, COLORS.skin, 0, -0.35, 0, 0.09);
box(exterior, 40.6, 4.3, 28.6, COLORS.brick, 0, 2.15, 0, 0.06);
box(exterior, 41.1, 0.19, 28.95, COLORS.edge, 0, 4.28, 0, 0.04);
box(exterior, 41.0, 0.26, 28.9, COLORS.roof, 0, 4.47, 0, 0.09);
for (const x of [2.6, 9.2, 15.8]) {
  box(exterior, 3.2, 0.24, 4.5, '#6d716e', x, 4.72, -1.6, 0.05);
  box(exterior, 2.94, 0.09, 4.22, '#52616a', x, 4.88, -1.6, 0.06, false);
  box(exterior, 0.1, 0.074, 4.36, COLORS.metal, x, 4.92, -1.6, 0.013);
}
box(exterior, 16.58, 4.15, 16.55, COLORS.brickShade, -12, 6.49, 6, 0.08);
box(exterior, 17.18, 0.20, 17.15, COLORS.edge, -12, 8.57, 6, 0.05);
box(exterior, 17.02, 0.36, 16.98, COLORS.roof, -12, 8.8, 6, 0.10);
box(exterior, 4.95, 5.68, 5.42, COLORS.brickShade, -15.15, 2.84, 16.62, 0.08);
box(exterior, 5.18, 0.24, 5.78, COLORS.roof, -15.15, 5.70, 16.68, 0.08);
windowBay(exterior, -15.15, 3.00, 19.36, 3.5);

for (const x of [-18.25, -11.15, -1.15, 4.55, 10.1, 15.65]) windowBay(exterior, x, 2.38, 14.32, 3.46);
for (const x of [-18.0, -14.0, -10.0, -6.0]) windowBay(exterior, x, 6.58, 14.35, 3.02);
for (const [x, high, zs] of [[20.34, 2.34, [-10.7, -5.35, 0, 5.35, 10.7]], [-3.67, 6.57, [0.4, 4.5, 8.6, 12.0]]]) {
  const side = new THREE.Group();
  side.rotation.y = Math.PI / 2;
  side.position.x = x;
  exterior.add(side);
  for (const z of zs) windowBay(side, -z, high, 0, high < 4 ? 3.36 : 2.86);
}
for (const x of [-19.92, -3.72, 20.0]) box(exterior, 0.29, 4.07, 0.31, COLORS.edge, x, 2.19, 14.35, 0.06);
box(exterior, 3.38, 3.14, 0.22, COLORS.edge, -5.7, 1.56, 14.36, 0.06);
box(exterior, 3.06, 2.85, 0.17, COLORS.metal, -5.7, 1.46, 14.50, 0.045);
for (const x of [-6.42, -4.98]) {
  box(exterior, 1.27, 2.50, 0.07, glazing, x, 1.47, 14.61, 0.03, false);
  box(exterior, 0.25, 0.07, 0.085, COLORS.edge, x + (x < -5.7 ? 0.28 : -0.28), 1.22, 14.68, 0.02);
}
box(exterior, 4.10, 0.19, 1.35, COLORS.roof, -5.7, 3.22, 14.98, 0.04);
box(exterior, 4.34, 0.16, 2.22, COLORS.skin, -5.7, -0.11, 15.37, 0.1);
box(exterior, 5.02, 0.11, 1.22, COLORS.path, -5.7, -0.26, 17.02, 0.06);
sign(exterior, WORLD.company, -5.7, 3.75, 14.52, 4.1, 0.7);
target(exterior, 'office', -5.7, 1.50, 14.71, 3.55, 3.28, 0.28);
target(exterior, 'rest', -11.77, 6.55, 14.60, 15.6, 3.22, 0.3);
for (const [x, z, size] of [[-23, 15.5, 1.15], [22.8, 14.0, 1.32], [17.9, 23.3, 0.92], [-23, -10, 1.08]]) landscape(x, z, size);
for (const x of [-22.4, 12.5]) {
  box(exterior, 5.7, 0.48, 1.55, COLORS.skin, x, -0.12, 16.75, 0.15);
  box(exterior, 5.38, 0.05, 1.3, '#756652', x, 0.15, 16.75, 0.12);
  for (let i = -2; i <= 2; i++) sph(exterior, 0.46, COLORS.green, x + i * 0.95, 0.52, 16.76, 10).scale.set(1, 0.9 + (i % 2) * 0.12, 0.95);
}

// Eyni pilləkən həm ofis, həm istirahət görünüşündən görünür.
function bar(x, z1, y1, z2, y2) {
  const length = Math.hypot(z2 - z1, y2 - y1);
  const rail = box(stairs, 0.078, 0.07, length, COLORS.metal, x, (y1 + y2) / 2, (z1 + z2) / 2, 0.018);
  rail.rotation.x = -Math.atan2(y2 - y1, z2 - z1);
}

function flight(x, startZ, startY, endZ, endY) {
  const treads = 13, dz = (endZ - startZ) / treads, dy = (endY - startY) / treads;
  for (let i = 0; i < treads; i++) {
    const top = startY + dy * (i + 1);
    box(stairs, 2.06, 0.17, Math.abs(dz) + 0.053, COLORS.floor, x, top - 0.085, startZ + dz * (i + 0.5), 0.018);
    box(stairs, 2.06, 0.026, 0.044, COLORS.edge, x, top - 0.009, startZ + dz * i, 0.008);
  }
  for (const side of [-1, 1]) {
    const px = x + side * 1.05;
    bar(px, startZ, startY + 0.89, endZ, endY + 0.89);
    bar(px, startZ, startY - 0.11, endZ, endY - 0.11);
    for (let i = 0; i <= treads; i += 2) box(stairs, 0.06, 0.89, 0.06, COLORS.metal, px, startY + dy * i + 0.445, startZ + dz * i, 0.005);
  }
}

box(stairs, 4.98, 0.28, 5.44, COLORS.skin, -15.15, -0.15, 16.72, 0.075);
box(stairs, 4.57, 0.18, 1.31, COLORS.floor, -15.15, REST_MIDDLE - 0.09, TURN_Z + 0.63, 0.035);
box(stairs, 4.55, 0.08, 0.07, COLORS.metal, -15.15, REST_MIDDLE + 0.90, TURN_Z + 1.23, 0.02);
for (const x of [-17.39, -16.29, -15.15, -14.05, -12.9]) box(stairs, 0.07, 0.91, 0.07, COLORS.metal, x, REST_MIDDLE + 0.455, TURN_Z + 1.23, 0.01);
box(stairs, 2.12, 0.15, 0.64, COLORS.floor, REST_X, REST_FLOOR_Y - 0.075, FIRST_Z - 0.27, 0.025);
box(stairs, 2.15, 0.055, 1.18, COLORS.floor, STAIR_ENTRY_X, -0.028, FIRST_Z - 0.51, 0.03);
flight(STAIR_ENTRY_X, FIRST_Z, 0, TURN_Z, REST_MIDDLE);
flight(REST_X, TURN_Z, REST_MIDDLE, FIRST_Z, REST_FLOOR_Y);
const stairUp = new THREE.Group(), stairDown = new THREE.Group();
stairs.add(stairUp, stairDown);
sign(stairUp, l('İstirahət mərtəbəsi ↑', 'Rest floor ↑'), -14, 2.05, 13.91, 1.98, 0.46);
sign(stairDown, l('Ofis ↓', 'Office ↓'), REST_X, REST_FLOOR_Y + 1.38, 13.90, 1.98, 0.46);
target(stairUp, 'rest', STAIR_ENTRY_X, 1.17, 14.85, 2.14, 2.38, 2.13);
target(stairDown, 'office', REST_X, REST_FLOOR_Y + 1.02, 14.42, 2.14, 2.09, 1.66);

const northRest = new THREE.Group(), westRest = new THREE.Group();
northRest.name = 'rest-north-wall'; westRest.name = 'rest-west-wall';
rest.add(northRest, westRest);
const finish = {
  olive: '#414a3a', oliveLight: '#5b644d', slate: '#4c555b', slateDark: '#303a3e',
  oak: '#9c7754', paleAsh: '#bba17d', smokedAsh: '#5d4938', brass: '#a78655',
  stone: '#c7beab', linen: '#e5dcce', flax: '#c3ae93',
};
const lighting = new THREE.MeshStandardMaterial({ color: '#ffce91', emissive: '#f5aa59', emissiveIntensity: 1.05, roughness: 0.8 });
const matte = (color, map = null) => new THREE.MeshStandardMaterial({ color, map, roughness: 0.94 });

function ashTexture() {
  return canvasTex(768, 768, (g, w, h) => {
    const random = seeded(71), narrow = 23;
    for (let x = 0; x < w; x += narrow) {
      const tint = 55 + Math.round(random() * 12);
      g.fillStyle = 'hsl(33 27% ' + tint + '%)';
      g.fillRect(x, 0, narrow, h);
      g.fillStyle = '#47352550'; g.fillRect(x, 0, 1, h);
      for (let y = random() * 220; y < h; y += 224) g.fillRect(x, y, narrow, 1);
      for (let i = 0; i < 10; i++) {
        g.fillStyle = i % 2 ? '#79533316' : '#e9d3b721';
        g.fillRect(x + 1 + random() * 20, random() * h, random() * 1.8, 54 + random() * 350);
      }
    }
  });
}
const weave = canvasTex(192, 192, (g, w, h) => {
  const random = seeded(166);
  g.fillStyle = '#d8d3c9'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 3) {
    g.fillStyle = random() > 0.4 ? '#9e988930' : '#ffffff69';
    g.fillRect(0, y, w, 1);
  }
  for (let x = 0; x < w; x += 4) {
    g.fillStyle = '#756b621f'; g.fillRect(x, x % 3, 2, h);
  }
});
const fabric = new THREE.MeshStandardMaterial({ color: '#ffffff', map: weave, roughness: 1 });
const timber = matte('#ffffff', ashTexture());

function rug(x, z, width, depth, color) {
  box(rest, width, 0.016, depth, matte(color, weave), x, 0.013, z, 0.025, false).receiveShadow = true;
  for (const side of [-1, 1]) {
    box(rest, 0.025, 0.009, depth - 0.09, finish.flax, x + side * (width / 2 - 0.05), 0.023, z, 0, false);
  }
}
box(rest, 16.34, 0.32, 16.3, finish.stone, -12, -0.16, 6, 0.05, false).receiveShadow = true;
const floor = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), timber);
floor.rotation.x = -Math.PI / 2; floor.position.set(-12, 0.003, 6); floor.receiveShadow = true;
rest.add(floor);
box(northRest, 16.05, 0.77, 0.25, finish.olive, -12, 0.385, -2.06, 0.02);
box(northRest, 16.05, 0.42, 0.25, finish.olive, -12, 2.49, -2.06, 0.02);
box(northRest, 16.05, 0.085, 0.36, finish.paleAsh, -12, 0.785, -2.04, 0.03);
for (const x of [-19.89, -16, -12, -8, -4.10]) {
  box(northRest, 0.28, 1.57, 0.25, finish.olive, x, 1.53, -2.06, 0.03);
}
for (const x of [-18, -14, -10, -6]) {
  const width = 3.77, height = 1.54;
  const geometry = new THREE.PlaneGeometry(width, height);
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, (x + (uv.getX(i) - 0.5) * width - SKY_X0) / (SKY_X1 - SKY_X0));
  const nightWindow = new THREE.Mesh(geometry, skyMat);
  nightWindow.position.set(x, 1.53, -2.09); northRest.add(nightWindow);
  box(northRest, 0.045, height, 0.12, finish.slateDark, x, 1.53, -1.99, 0, false);
  box(northRest, width, 0.042, 0.12, finish.slateDark, x, 1.90, -1.99, 0, false);
  box(northRest, width + 0.07, 0.052, 0.11, finish.smokedAsh, x, 2.26, -1.93, 0.005, false);
  for (const edge of [-1, 1]) {
    const curtainX = x + edge * 1.69;
    box(northRest, 0.30, 1.54, 0.10, finish.flax, curtainX, 1.48, -1.89, 0.028);
    for (const fold of [-0.095, 0.004, 0.10]) box(northRest, 0.051, 1.52, 0.064, finish.linen, curtainX + fold, 1.48, -1.82, 0.019, false);
  }
}
box(westRest, 0.24, 2.70, 16.10, finish.slateDark, -20.09, 1.35, 6, 0.028);
box(westRest, 0.075, 0.75, 15.96, finish.olive, -19.94, 0.375, 6, 0.027);
for (const z of [0.48, 4.12, 7.77]) {
  box(westRest, 0.056, 1.51, 2.95, finish.olive, -19.944, 1.62, z, 0.036);
  box(westRest, 0.082, 0.06, 3.02, finish.paleAsh, -19.93, 0.86, z, 0.025);
  for (const dz of [-1.42, 1.42]) box(westRest, 0.073, 1.57, 0.078, finish.paleAsh, -19.91, 1.62, z + dz, 0.018);
}
for (let i = 0; i < 27; i++) {
  box(westRest, 0.11, 2.53, 0.036, i % 3 === 0 ? finish.paleAsh : finish.oak, -19.93, 1.29, 9.86 + i * 0.15, 0.008, false);
}
box(westRest, 0.36, 0.048, 1.55, finish.smokedAsh, -19.83, 2.17, 12.59, 0.012);
sign(westRest, l('Komanda otağı', 'Staff commons'), -19.82, 1.73, 12.60, 2.35, 0.43, finish.slateDark);
westRest.children.at(-1).rotation.y = Math.PI / 2;
box(rest, 0.12, 0.27, 16.05, finish.slateDark, -4.04, 0.135, 6, 0.025);
box(rest, 2.52, 0.27, 0.12, finish.slateDark, -18.75, 0.135, 14.02, 0.025);
box(rest, 11.15, 0.27, 0.12, finish.slateDark, -9.56, 0.135, 14.02, 0.025);
rug(AISLE_X, 7.82, 1.38, 9.28, '#7d866f');
rug(-18.65, 13.10, 2.26, 1.46, '#9c8a75');

const quilts = ['#718477', '#708286', '#87938a'];
const matrix = new THREE.Matrix4(), position = new THREE.Vector3(), unit = new THREE.Vector3(1, 1, 1), rotation = new THREE.Quaternion();
function bedPart(w, h, d, offsetY, offsetZ, shade, { bevel = 0, fabricSurface = false } = {}) {
  const geometry = bevel ? new RoundedBoxGeometry(w, h, d, 1, bevel) : boxGeo(w, h, d);
  const part = new THREE.InstancedMesh(geometry, fabricSurface ? fabric : matte('#ffffff'), REST_BEDS.length);
  for (const [i, { x, z }] of REST_BEDS.entries()) {
    matrix.compose(position.set(x, offsetY, z + offsetZ), rotation, unit);
    part.setMatrixAt(i, matrix);
    part.setColorAt(i, new THREE.Color(typeof shade === 'function' ? shade(i) : shade));
  }
  part.castShadow = true; part.receiveShadow = true; rest.add(part);
}
bedPart(BED_WIDTH + 0.03, 0.34, BED_LENGTH + 0.055, 0.215, 0, finish.oak, { bevel: 0.05 });
bedPart(BED_WIDTH, 0.20, BED_LENGTH, MATTRESS - 0.10, 0, finish.linen, { bevel: 0.058, fabricSurface: true });
bedPart(BED_WIDTH + 0.1, 0.64, 0.13, 0.53, -BED_LENGTH / 2, finish.paleAsh, { bevel: 0.05 });
bedPart(BED_WIDTH - 0.13, 0.45, 0.09, 0.58, -BED_LENGTH / 2 + 0.076, finish.slate, { bevel: 0.035, fabricSurface: true });
bedPart(BED_WIDTH - 0.05, 0.066, 1.24, MATTRESS + 0.032, 0.50, i => quilts[Math.floor(i / 2)], { bevel: 0.03, fabricSurface: true });
bedPart(0.95, 0.13, 0.40, MATTRESS + 0.059, -0.77, '#f2e8d9', { bevel: 0.058, fabricSurface: true });

const alcoves = new THREE.Group();
alcoves.name = 'quiet-rooms';
rest.add(alcoves);
const privacyGlass = new THREE.MeshStandardMaterial({
  color: '#84958f', transparent: true, opacity: 0.31, roughness: 0.48, depthWrite: false,
});
for (const boundary of [-14.66, -9.34]) {
  box(alcoves, 0.17, 1.95, 4.22, '#a4aa96', boundary, 0.975, 0.10, 0.03);
  box(alcoves, 0.22, 0.065, 4.25, finish.paleAsh, boundary, 1.98, 0.1, 0.027);
}
for (const [index, x] of QUIET_ROOMS.entries()) {
  const room = new THREE.Group();
  room.name = 'quiet-room-' + (index + 1);
  room.position.x = x;
  alcoves.add(room);
  rug(x, 0.16, 4.91, 3.47, index % 2 ? '#7a897e' : '#918976');
  box(room, 4.54, 1.08, 0.11, finish.olive, 0, 0.56, -1.52, 0.025);
  box(room, 4.61, 0.044, 0.19, finish.oak, 0, 1.125, -1.52, 0.025);
  box(room, 4.18, 0.025, 0.034, lighting, 0, 1.091, -1.45, 0.01, false);
  for (const side of [-1, 1]) {
    box(room, 1.88, 1.04, 0.12, finish.olive, side * 1.71, 0.52, ROOM_FRONT, 0.023);
    box(room, 1.84, 0.69, 0.054, privacyGlass, side * 1.71, 1.395, ROOM_FRONT, 0.009, false);
    box(room, 1.90, 0.054, 0.15, finish.paleAsh, side * 1.71, 1.761, ROOM_FRONT, 0.02);
    box(room, 0.09, 1.79, 0.15, finish.paleAsh, side * 0.77, 0.895, ROOM_FRONT, 0.024);
  }
  box(room, 0.82, 0.38, 0.68, finish.smokedAsh, 0, 0.255, -0.88, 0.04);
  box(room, 0.88, 0.056, 0.71, finish.paleAsh, 0, 0.48, -0.88, 0.035);
  cyl(room, 0.09, 0.12, 0.043, finish.brass, 0, 0.528, -0.97, 14, false);
  cyl(room, 0.017, 0.022, 0.35, finish.brass, 0, 0.692, -0.97, 12, false);
  cyl(room, 0.129, 0.183, 0.20, lighting, 0, 0.91, -0.97, 18, false);
  const bedside = new THREE.PointLight('#f3c691', 2.7, 3.6, 1.65);
  bedside.position.set(0, 0.93, -0.83);
  room.add(bedside);
}

const commons = new THREE.Group();
commons.name = 'staff-commons';
rest.add(commons);
const kitchen = new THREE.Group(), dining = new THREE.Group(), lounge = new THREE.Group();
kitchen.name = 'commons-kitchen'; dining.name = 'commons-dining'; lounge.name = 'commons-lounge';
commons.add(kitchen, dining, lounge);
const marble = matte('#d8cdba'), cabinet = matte('#56664f'), darkMetal = matte('#303633'), warmLinen = matte('#b4a48c', weave);
const oliveLinen = matte('#68765f', weave), clay = matte('#b77754', weave);
const brass = finish.brass;

function commonPendant(parent, x, y, z, radius, color, intensity) {
  cyl(parent, 0.014, 0.014, 2.92 - y, brass, x, (2.92 + y) / 2, z, 10, false);
  cyl(parent, radius * 0.43, radius, 0.19, color, x, y, z, 24, false);
  cyl(parent, radius * 0.91, radius * 0.91, 0.024, lighting, x, y - 0.092, z, 24, false);
  const lamp = new THREE.PointLight('#ffe0b5', intensity, 6.7, 1.5);
  lamp.position.set(x, y - 0.20, z); parent.add(lamp);
}

// Mətbəx: açıq rəflər, soyuducu, ocaq, su xətti və üç yerli ada.
box(kitchen, 6.04, 0.014, 6.16, '#a9a89a', -17, 0.01, 6.10, 0.043, false).receiveShadow = true;
for (const x of [-19, -18, -17, -16, -15]) box(kitchen, 0.016, 0.003, 6.04, '#8c8f80', x, 0.019, 6.10, 0, false);
for (const z of [4.1, 5.1, 6.1, 7.1, 8.1]) box(kitchen, 5.92, 0.003, 0.016, '#8c8f80', -17, 0.019, z, 0, false);
box(kitchen, 0.81, 0.78, 5.57, cabinet, -19.57, 0.45, 6.03, 0.035);
box(kitchen, 0.70, 0.12, 5.54, finish.smokedAsh, -19.57, 0.075, 6.03, 0.014);
for (const z of [3.69, 4.49, 5.29, 6.09, 6.89, 7.69, 8.49]) {
  box(kitchen, 0.046, 0.69, 0.763, '#65705b', -19.146, 0.48, z, 0.023);
  box(kitchen, 0.043, 0.027, 0.26, brass, -19.107, 0.71, z, 0.011);
}
box(kitchen, 0.90, 0.083, 1.35, marble, -19.54, 0.88, 3.92, 0.039);
box(kitchen, 0.90, 0.083, 3.57, marble, -19.54, 0.88, 6.96, 0.037);
for (const x of [-19.89, -19.19]) box(kitchen, 0.20, 0.083, 0.64, marble, x, 0.88, 4.92, 0.029);
box(kitchen, 0.53, 0.044, 0.60, darkMetal, -19.54, 0.816, 4.92, 0.052);
cyl(kitchen, 0.025, 0.025, 0.303, brass, -19.84, 1.044, 4.92, 12);
box(kitchen, 0.26, 0.041, 0.053, brass, -19.730, 1.19, 4.92, 0.021);
box(kitchen, 0.49, 0.029, 0.77, darkMetal, -19.50, 0.93, 7.18, 0.07);
for (const x of [-19.61, -19.39]) for (const z of [6.99, 7.37]) cyl(kitchen, 0.077, 0.077, 0.009, '#696b64', x, 0.947, z, 18, false);
box(kitchen, 0.82, 1.97, 1.01, '#777e70', -19.54, 1.01, 9.24, 0.056);
box(kitchen, 0.056, 1.89, 0.96, '#9da395', -19.098, 1.01, 9.24, 0.037);
box(kitchen, 0.056, 0.49, 0.046, finish.smokedAsh, -19.047, 1.28, 8.88, 0.013);
box(westRest, 0.065, 0.80, 5.66, finish.stone, -19.87, 1.30, 6.05, 0.023, false);
for (const y of [1.69, 2.17]) {
  box(westRest, 0.36, 0.061, 5.56, finish.oak, -19.73, y, 6.05, 0.022);
  box(westRest, 0.045, 0.022, 5.45, lighting, -19.68, y - 0.042, 6.05, 0.008, false);
}
for (const [z, y, r] of [[3.54, 1.83, 0.084], [3.78, 1.83, 0.084], [4.06, 1.84, 0.094], [5.6, 2.31, 0.12], [5.9, 2.29, 0.095], [7.65, 2.34, 0.102], [7.97, 2.31, 0.13]]) {
  cyl(westRest, r, r * 0.79, r * 1.7, z < 5 ? '#e1d5be' : '#aa805e', -19.64, y, z, 14, false);
}
const islandX = -16.85, islandZ = 5.95;
box(kitchen, 1.23, 0.82, 3.47, finish.oak, islandX, 0.45, islandZ, 0.094);
box(kitchen, 1.43, 0.082, 3.73, marble, islandX + 0.042, 0.89, islandZ, 0.046);
for (let i = 0; i < 20; i++) box(kitchen, 0.05, 0.62, 0.052, i % 2 ? '#a4835d' : '#b2916d', islandX + 0.633, 0.446, 4.35 + i * 0.166, 0.019, false);
for (const z of [4.79, 5.94, 7.09]) {
  cyl(kitchen, 0.30, 0.30, 0.11, oliveLinen, -15.78, 0.65, z, 20);
  cyl(kitchen, 0.035, 0.048, 0.52, darkMetal, -15.78, 0.315, z, 12);
  cyl(kitchen, 0.195, 0.19, 0.045, brass, -15.78, 0.29, z, 18);
  cyl(kitchen, 0.224, 0.24, 0.045, darkMetal, -15.78, 0.033, z, 18);
}
cyl(kitchen, 0.22, 0.13, 0.13, '#a8664b', -16.58, 0.985, 7.01, 22);
for (const [dx, dz, color] of [[0.08, 0.04, '#c0994e'], [-0.09, 0.016, '#8c9457'], [0.01, -0.11, '#c39250']]) {
  sph(kitchen, 0.082, color, -16.58 + dx, 1.077, 7.01 + dz, 12);
}
commonPendant(kitchen, islandX, 2.42, 5.07, 0.29, '#c5a882', 8.3);
commonPendant(kitchen, islandX, 2.42, 6.82, 0.29, '#c5a882', 8.3);

// Altı nəfərlik yemək masası mətbəxin qarşısında açıq qalır.
rug(-8.05, 5.26, 5.58, 3.86, '#a3977f');
const diningTop = cyl(dining, 1, 1, 0.083, finish.paleAsh, -8.05, 0.756, 5.27, 48);
diningTop.scale.set(1.73, 1, 0.73);
for (const x of [-8.72, -7.38]) cyl(dining, 0.164, 0.21, 0.70, finish.smokedAsh, x, 0.355, 5.27, 22, true);
for (const side of [-1, 1]) {
  for (const x of [-9.14, -8.05, -6.96]) {
    const z = 5.27 + 1.08 * side;
    box(dining, 0.59, 0.125, 0.60, warmLinen, x, 0.46, z, 0.058);
    box(dining, 0.58, 0.39, 0.105, warmLinen, x, 0.68, z + 0.28 * side, 0.048).rotation.x = 0.17 * side;
    for (const dx of [-0.21, 0.21]) for (const dz of [-0.19, 0.19]) cyl(dining, 0.032, 0.028, 0.43, finish.smokedAsh, x + dx, 0.22, z + dz, 8);
    cyl(dining, 0.144, 0.13, 0.029, '#dcd3bd', x, 0.827, 5.27 + side * 0.39, 20, false);
  }
}
for (const [x, r] of [[-8.29, 0.093], [-8.02, 0.080], [-7.82, 0.061]]) cyl(dining, r, r * 0.74, 0.16, '#a17b64', x, 0.88, 5.28, 16);
commonPendant(dining, -8.05, 2.52, 5.27, 0.53, '#a38867', 11.6);

function curvedSeat(outer, inner, height, detail) {
  const start = -2.67, end = -0.47, outline = new THREE.Shape();
  outline.moveTo(Math.cos(start) * outer, Math.sin(start) * outer);
  outline.absarc(0, 0, outer, start, end, false);
  outline.lineTo(Math.cos(end) * inner, Math.sin(end) * inner);
  outline.absarc(0, 0, inner, end, start, true);
  outline.closePath();
  return new THREE.ExtrudeGeometry(outline, { depth: height, bevelEnabled: true, bevelSegments: 2, bevelSize: detail, bevelThickness: detail, curveSegments: 32 }).rotateX(-Math.PI / 2);
}
function arcUpholstery(outer, inner, h, y, material, z = 10.48, angle = 0) {
  const mesh = new THREE.Mesh(curvedSeat(outer, inner, h, Math.min(h / 3, 0.078)), material);
  mesh.position.set(-8.13, y, z);
  mesh.rotation.y = angle; mesh.castShadow = mesh.receiveShadow = true;
  lounge.add(mesh);
}
rug(-8.10, 10.70, 5.66, 4.78, '#a99881');
arcUpholstery(2.52, 1.53, 0.22, 0.095, matte(finish.smokedAsh));
arcUpholstery(2.56, 1.47, 0.23, 0.304, oliveLinen);
arcUpholstery(2.58, 2.20, 0.47, 0.48, oliveLinen);
arcUpholstery(1.51, 0.79, 0.19, 0.08, matte(finish.smokedAsh), 9.43, Math.PI);
arcUpholstery(1.53, 0.74, 0.20, 0.25, warmLinen, 9.43, Math.PI);
arcUpholstery(1.55, 1.21, 0.42, 0.40, warmLinen, 9.43, Math.PI);
for (const [x, z, color, angle] of [
  [-9.44, 12.22, finish.flax, -0.56], [-8.91, 12.65, '#a28c67', -0.34], [-7.12, 12.58, finish.linen, 0.45],
]) {
  const pillow = box(lounge, 0.39, 0.35, 0.15, matte(color, weave), x, 0.74, z, 0.071);
  pillow.rotation.x = 0.19; pillow.rotation.y = angle;
}
const coffee = cyl(lounge, 0.83, 0.82, 0.067, marble, -8.11, 0.43, 10.83, 36);
coffee.scale.z = 0.68;
cyl(lounge, 0.24, 0.28, 0.38, finish.smokedAsh, -8.11, 0.20, 10.83, 22);
box(lounge, 0.34, 0.046, 0.25, finish.slate, -8.33, 0.487, 10.8, 0.018).rotation.y = -0.24;
box(lounge, 0.30, 0.038, 0.23, finish.flax, -8.34, 0.525, 10.77, 0.01).rotation.y = -0.41;
cyl(lounge, 0.075, 0.056, 0.102, '#b57555', -7.71, 0.506, 10.81, 18);
for (const [x, z, angle] of [[loungeChair.x, loungeChair.z, loungeChair.rot], [-6.08, 9.53, Math.atan2(-2.03, 1.30)]]) {
  const chair = new THREE.Group();
  chair.position.set(x, 0, z); chair.rotation.y = angle + Math.PI; lounge.add(chair);
  box(chair, 0.79, 0.33, 0.83, clay, 0, 0.235, 0, 0.115);
  box(chair, 0.81, 0.62, 0.23, clay, 0, 0.58, 0.345, 0.108).rotation.x = 0.18;
  for (const side of [-1, 1]) box(chair, 0.15, 0.28, 0.68, clay, side * 0.36, 0.49, 0.02, 0.064);
}
commonPendant(lounge, -8.11, 2.46, 10.83, 0.46, '#d0c09b', 8.9);
box(lounge, 0.57, 0.32, 2.63, finish.smokedAsh, -4.35, 0.205, 7.93, 0.045);
for (const y of [0.12, 0.57, 1.03, 1.49, 1.93]) {
  box(lounge, 0.62, 0.068, 2.70, finish.paleAsh, -4.39, y, 7.93, 0.027);
  if (y > 0.2 && y < 1.9) box(lounge, 0.029, 0.019, 2.49, lighting, -4.65, y - 0.047, 7.93, 0.007, false);
}
for (const z of [6.59, 7.94, 9.27]) box(lounge, 0.59, 1.87, 0.078, finish.oak, -4.40, 1.035, z, 0.021);
const books = ['#a58968', '#d0bba2', '#887760', '#8c9b84', '#b29b80'];
for (const [shelfIndex, y] of [0.12, 0.57, 1.03, 1.49].entries()) {
  for (let i = 0; i < 6; i++) {
    const height = 0.20 + (i * 0.67 + shelfIndex) % 1 * 0.13;
    const z = 6.80 + i * 0.085 + (shelfIndex % 2) * 1.35;
    box(lounge, 0.18, height, 0.069, books[(i + shelfIndex) % books.length], -4.58, y + 0.038 + height / 2, z, 0.009, false);
  }
}
function floorPlanter(parent, x, z, height) {
  cyl(parent, 0.31, 0.23, 0.46, '#a68f77', x, 0.23, z, 22);
  cyl(parent, 0.276, 0.276, 0.033, finish.smokedAsh, x, 0.447, z, 22, false);
  cyl(parent, 0.028, 0.040, height - 0.43, finish.smokedAsh, x, (height + 0.43) / 2, z, 12);
  for (let i = 0; i < 11; i++) {
    const theta = i * 2.4, reach = 0.15 + 0.068 * (i % 4);
    const branch = sph(parent, 0.17, i % 3 ? '#5e795c' : '#70845f', x + Math.cos(theta) * reach, height - i * 0.04, z + Math.sin(theta) * reach, 10);
    branch.scale.set(1.2, 0.54, 0.7);
    branch.rotation.set(-0.21, theta, 0.27);
  }
}
floorPlanter(commons, -19.17, 10.83, 1.77);
floorPlanter(lounge, -4.70, 11.50, 1.34);

// Pilləkəndən gələndə solda oturacaq, yan masa və göyərti; keçid xətləri açıq qalır.
const sofa = new THREE.Group();
sofa.name = 'rest-landing-lounge'; sofa.position.set(-18.69, 0, 13.52); rest.add(sofa);
box(sofa, 1.95, 0.20, 0.70, finish.smokedAsh, 0, 0.20, 0, 0.07);
box(sofa, 1.81, 0.23, 0.66, matte('#526757', weave), 0, 0.39, -0.019, 0.118);
box(sofa, 1.86, 0.61, 0.24, matte('#526757', weave), 0, 0.60, 0.315, 0.098);
for (const dx of [-0.89, 0.89]) box(sofa, 0.15, 0.38, 0.66, matte('#526757', weave), dx, 0.46, 0, 0.056);
for (const dx of [-0.54, 0.49]) {
  const pillow = box(sofa, 0.34, 0.37, 0.15, matte(dx < 0 ? '#a89b84' : '#8c9e93', weave), dx, 0.64, 0.176, 0.068, false);
  pillow.rotation.z = dx < 0 ? 0.16 : -0.21;
}
cyl(rest, 0.30, 0.30, 0.06, finish.paleAsh, -19.47, 0.44, 12.57, 20);
cyl(rest, 0.055, 0.16, 0.40, finish.slateDark, -19.47, 0.20, 12.57, 14);
box(rest, 0.19, 0.041, 0.146, finish.olive, -19.49, 0.495, 12.61, 0.008);
box(rest, 0.17, 0.025, 0.137, finish.linen, -19.48, 0.474, 12.60, 0.008);
cyl(rest, 0.061, 0.043, 0.09, finish.stone, -19.36, 0.511, 12.46, 12, false);
const loungePlant = new THREE.Group(), plantFallback = new THREE.Group();
loungePlant.name = 'rest-landing-plant';
loungePlant.position.set(-17.53, 0, 13.63);
loungePlant.add(plantFallback);
rest.add(loungePlant);
cyl(plantFallback, 0.22, 0.15, 0.42, finish.stone, 0, 0.21, 0, 14);
cyl(plantFallback, 0.197, 0.197, 0.028, finish.smokedAsh, 0, 0.40, 0, 14);
for (const [dx, dy, dz, ry] of [[0, 0.86, 0, 0.05], [0.17, 0.75, -0.032, -0.73], [-0.13, 0.69, 0.098, 0.64], [0.03, 0.80, 0.122, -0.28]]) {
  const leaf = sph(plantFallback, 0.20, finish.oliveLight, dx, dy, dz, 12);
  leaf.scale.set(0.74, 1.42, 0.50);
  leaf.rotation.z = ry;
}
let plantRequested = false;
function loadLoungePlant() {
  if (plantRequested) return;
  plantRequested = true;
  const url = new URL('../models/studio/potted-plant-02.glb', import.meta.url);
  // Rico Cilliers, Potted Plant 02, Poly Haven (CC0).
  new GLTFLoader().loadAsync(url.href).then(({ scene: model }) => {
    const bounds = new THREE.Box3().setFromObject(model);
    const size = bounds.getSize(new THREE.Vector3());
    if (!(size.y > 0 && Math.max(size.x, size.z) > 0)) return;
    const scale = Math.min(1.04 / size.y, 0.70 / Math.max(size.x, size.z));
    const bottom = bounds.getCenter(new THREE.Vector3());
    bottom.y = bounds.min.y;
    model.scale.multiplyScalar(scale);
    model.position.multiplyScalar(scale).addScaledVector(bottom, -scale);
    model.name = 'poly-haven-potted-plant-02';
    model.traverse(node => { if (node.isMesh) node.castShadow = node.receiveShadow = true; });
    loungePlant.add(model);
    plantFallback.visible = false;
  }).catch(() => {});
}
for (const z of [3.60, 8.00, 11.90]) {
  const lamp = new THREE.PointLight('#f1c58f', 4.6, 7.2, 1.7);
  lamp.position.set(AISLE_X, 2.32, z); rest.add(lamp);
  box(rest, 1.05, 0.075, 0.14, finish.brass, AISLE_X, 2.78, z, 0.034, false);
  box(rest, 0.98, 0.038, 0.11, lighting, AISLE_X, 2.727, z, 0.016, false);
}
const loungeLamp = new THREE.PointLight('#ffcc8e', 3.5, 3.4, 1.7);
loungeLamp.position.set(-19.62, 1.57, 12.43); rest.add(loungeLamp);
cyl(rest, 0.027, 0.027, 1.39, finish.brass, -19.73, 0.70, 12.23, 12, false);
cyl(rest, 0.16, 0.22, 0.25, lighting, -19.73, 1.48, 12.23, 16, false);

const stairBounds = [[-17.65, -12.63], [-0.30, 5.37], [13.8, 19.45]];
const cameraPresets = {
  building: {
    p: [40, 30, 59], t: [0, 2.55, 3],
    bounds: [
      [[-20.9, 20.9], [-0.5, 4.95], [-14.6, 17.8]],
      [[-20.65, -3.38], [4.45, 9.1], [-2.7, 14.72]],
      [[-17.75, -12.55], [0, 5.85], [13.9, 19.77]],
    ],
  },
  rest: {
    p: [0, 23.3, 25.2], t: [-12.2, REST_FLOOR_Y + 0.02, 7.70],
    bounds: [
      [[-20.3, -3.78], [4.13, 5.75], [-2.04, 14.13]],
      [[-20.22, -19.9], [4.45, 7.15], [-2.25, 14.13]],
      [[-20.22, -3.78], [4.45, 7.15], [-2.25, -1.85]],
      [[-12.58, -11.42], [7.05, 7.40], [3.35, 12.15]],
      [[-17.2, -16.45], [6.65, 7.4], [4.75, 7.15]],
      [[-8.67, -7.49], [6.68, 7.4], [4.66, 11.39]],
      stairBounds,
    ],
  },
};
const officeFootprints = {
  1: [[-20.35, -3.8], [-2.25, 14.35]],
  2: [[-20.35, 8.18], [-14.35, 14.35]],
  3: [[-20.35, 20.18], [-14.35, 14.35]],
};
// Masa və divanların altından keçmədən ümumi sahələrdə və sakit otaqlarda gəzmək.
const commonsObstacles = [
  [-19.9, -18.78, 3.22, 9.38], [-17.71, -15.38, 3.92, 7.98],
  [-10.03, -6.07, 3.84, 6.70], [-10.54, -5.50, 8.00, 13.18],
  [-14.91, -14.42, -1.8, 2.45], [-9.58, -9.10, -1.8, 2.45],
  ...REST_BEDS.map(bed => [bed.x - 0.87, bed.x + 0.87, bed.z - 1.18, bed.z + 1.25]),
];
export function walkableCommons(x, z) {
  if (x < -19.74 || x > -4.32 || z < -1.85 || z > 13.85) return false;
  if (Math.abs(z - ROOM_FRONT) < 0.24 && !QUIET_ROOMS.some(roomX => Math.abs(x - roomX) < 0.52)) return false;
  return !commonsObstacles.some(([left, right, back, front]) => x > left && x < right && z > back && z < front);
}
const PORTRAIT_DIR = [0.14, 1.45, 0.78];
let view = 'office';
export const buildingView = () => view;
export function buildingCamera(next = view) {
  const stage = STAGE.cur, stageTarget = STAGE.targets[stage], stageRadius = STAGE.dist[stage];
  const [roomX, roomZ] = officeFootprints[stage];
  const preset = cameraPresets[next] || {
    t: stageTarget,
    p: [stageTarget[0] + stageRadius * 0.5, stageRadius * 0.62, stageTarget[2] + stageRadius * 0.62],
    bounds: [
      [roomX, [-0.4, 3.05], roomZ],
      [[-20.35, -19.82], [0, 4.45], roomZ],
      [roomX, [0, 4.45], [roomZ[0], roomZ[0] + 0.37]],
      stairBounds,
    ],
  };
  const target = new THREE.Vector3(...preset.t);
  const direction = new THREE.Vector3(...preset.p).sub(target);
  let distance = direction.length();
  direction.normalize();
  // Şaquli (telefon) kadr: ofisə diaqonal yox, önündən və bir az yuxarıdan baxılır, hədəf ofisin ortasına keçir.
  // Diaqonal baxışda kvadrat otaq enli romb olur və dar ekranda kiçik görünür; önündən baxanda eni ~30% azalır.
  const portrait = camera.aspect < 0.9;
  if (portrait) {
    const box = new THREE.Box3();
    for (const [xs, ys, zs] of preset.bounds) for (const x of xs) for (const y of ys) for (const z of zs) box.expandByPoint(new THREE.Vector3(x, y, z));
    box.getCenter(target);
    target.y = preset.t[1];
    direction.set(PORTRAIT_DIR[0], PORTRAIT_DIR[1], PORTRAIT_DIR[2]).normalize();
    distance = 1;
  }
  const right = new THREE.Vector3().crossVectors(camera.up, direction).normalize();
  const up = new THREE.Vector3().crossVectors(direction, right);
  const halfHeight = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * (portrait ? 0.98 : 0.91);
  const halfWidth = halfHeight * camera.aspect;
  const point = new THREE.Vector3();
  for (const [xs, ys, zs] of preset.bounds) {
    for (const x of xs) for (const y of ys) for (const z of zs) {
      point.set(x, y, z).sub(target);
      const depth = point.dot(direction);
      distance = Math.max(distance, depth + Math.abs(point.dot(right)) / halfWidth, depth + Math.abs(point.dot(up)) / halfHeight);
    }
  }
  return { t: target.toArray(), p: direction.multiplyScalar(distance).add(target).toArray() };
}
export function setBuildingView(next) {
  if (next === 'building' || next === 'office' || next === 'rest') view = next;
  controls.maxDistance = view === 'building' ? 155 : 115;
  controls.maxTargetRadius = view === 'building' ? 63 : view === 'rest' ? 23 : STAGE.dist[STAGE.cur] + 6;
  controls.cursor.set(...(cameraPresets[view]?.t || STAGE.targets[STAGE.cur]));
  office.visible = view === 'office';
  exterior.visible = view === 'building';
  rest.visible = view === 'rest';
  if (rest.visible) loadLoungePlant();
  stairs.visible = view !== 'building';
  stairUp.visible = view === 'office';
  stairDown.visible = view === 'rest';
  return buildingCamera();
}
export function buildingHitboxes() {
  return hit.filter(mesh => mesh.parent.visible && (mesh.parent === exterior || stairs.visible));
}

export function updateBuildingCutaway(position) {
  northRest.visible = position.z >= -2.22;
  westRest.visible = position.x >= -20.22;
}

setBuildingView('office');

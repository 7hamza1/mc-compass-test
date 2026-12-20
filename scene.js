// MC Compass 3-slot: 3D model of the real case + board (shared with the desktop simulator).
// Original: 3D simulator on the real case (MCompass.3mf) and real PCB placement (PCB_PCB1.pdf).
// Case coordinates (mm): x right, y up the face, z out of the face. PCB top = z 0.75.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { GEO } from './geo.js?v=2612201302';
import { BOM, lineTotal } from './bom.js?v=2612201302';

const $ = (s) => document.querySelector(s);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------------------------------------------------------------- renderer
const stage = $('#stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.domElement.setAttribute('aria-label', '3D compass: drag to turn it');
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.localClippingEnabled = true;
stage.append(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0e0f12);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.4;
const key = new THREE.DirectionalLight(0xffffff, 1.6);
key.position.set(-120, 160, 60);
scene.add(key, new THREE.HemisphereLight(0xbcc6ff, 0x141414, 0.5));

const camera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 1, 3000);
camera.position.set(70, 190, 170);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.minDistance = 60;
controls.maxDistance = 600;
controls.target.set(0, 0, 0);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.8, 0.5, 1.15);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// soft floor shadow
{
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  gr.addColorStop(0, 'rgba(0,0,0,.55)');
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(190, 170), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = -6;
  scene.add(m);
}

// ---------------------------------------------------------------- helpers
const yaw = new THREE.Group(); // simulated heading
const dev = new THREE.Group(); // case coordinates
dev.rotation.x = -Math.PI / 2;
yaw.add(dev);
scene.add(yaw);

function b64(s, T) {
  const bin = atob(s);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new T(u.buffer);
}
function loadMesh(m) {
  const q = b64(m.v, Int16Array), t = b64(m.t, Uint16Array);
  const pos = new Float32Array(q.length);
  for (let i = 0; i < q.length; i++) pos[i] = q[i] / 100;
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(t, 1));
  g = g.toNonIndexed();
  g.computeVertexNormals();
  return g;
}
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0, ...o });
function box(w, h, d, mat) { return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); }
function at(mesh, x, y, z) { mesh.position.set(x, y, z); return mesh; }
const pcbX = (x) => x - 47; // PCB pdf -> case
const pcbY = (y) => 21 - y;

// parts: id -> {group, ex (explode z), bom}
const parts = new Map();
const pickables = [];
function part(id, ex = 0, exX = 0) {
  const g = new THREE.Group();
  g.userData = { id, ex, exX };
  dev.add(g);
  parts.set(id, { group: g, bom: BOM.find((b) => b.id === id) });
  return g;
}
function add(id, mesh) {
  mesh.userData.id = id;
  parts.get(id).group.add(mesh);
  pickables.push(mesh);
  return mesh;
}

// ---------------------------------------------------------------- materials
const M = {
  case: std(0x1b1b1d, { roughness: 0.78 }), // filament #161616 from your 3MF
  pcb: std(0x0f4a2a, { roughness: 0.45 }), // v3: green, cheapest
  edge: std(0x2a2a22, { roughness: 0.8 }),
  ic: std(0x16171a, { roughness: 0.4 }),
  shield: std(0xc9ccd2, { metalness: 0.9, roughness: 0.3 }),
  metal: std(0xb8bcc4, { metalness: 0.95, roughness: 0.25 }),
  ledBody: std(0xe8c8c0, { roughness: 0.3 }), // clear red-lens 0603
  capTan: std(0xc9944a, { roughness: 0.55 }),
  capBig: std(0xd8a24c, { roughness: 0.5 }),
  res: std(0x101010, { roughness: 0.5 }),
  gpsPcb: std(0x173a8a, { roughness: 0.5 }),
  ceramic: std(0xc3b79a, { roughness: 0.7 }),
  pouch: std(0xa7adb6, { metalness: 0.6, roughness: 0.42 }),
  white: std(0xf0f0f0, { roughness: 0.5 }),
  slider: std(0x1f1f1f, { roughness: 0.6 }),
};

// ---------------------------------------------------------------- case (your 3MF)
part('front', 26);
const frontMesh = add('front', new THREE.Mesh(loadMesh(GEO.front), M.case.clone()));
part('back', -38);
add('back', at(new THREE.Mesh(loadMesh(GEO.back), M.case.clone()), 0, 0, -2.5));

// ---------------------------------------------------------------- panel (Panel_2 pdf)
part('panel', 46);
{
  const sh = new THREE.Shape(GEO.panelPoly.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: false });
  const c = document.createElement('canvas');
  c.width = 14 * 32;
  c.height = 12 * 32;
  const x2 = c.getContext('2d');
  x2.fillStyle = 'rgba(4,4,6,0.95)'; // clear window: dark smoked
  x2.fillRect(0, 0, c.width, c.height);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  GEO.panel.forEach(([col, row]) => {
    // shades are not in the file: lighter towards the bottom, like the photo
    const base = 120 + row * 9 + (rnd() * 40 - 20);
    const v = Math.max(80, Math.min(235, base));
    x2.fillStyle = `rgb(${v},${v},${v + 2})`;
    x2.fillRect(col * 32, row * 32, 32, 32);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.repeat.set(1 / 98, 1 / 84);
  tex.offset.set(49 / 98, 42 / 84);
  tex.flipY = true;
  const top = new THREE.MeshPhysicalMaterial({ map: tex, transparent: true, roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.3 });
  const side = new THREE.MeshPhysicalMaterial({ color: 0x222226, transparent: true, opacity: 0.6, roughness: 0.1 });
  add('panel', at(new THREE.Mesh(g, [top, side]), 0, 0, 4.25));
}

// ---------------------------------------------------------------- PCB (outline from your PCB pdf)
part('pcb', 0);
{
  const segs = GEO.outline;
  // rebuild a closed loop from segments
  const pts = [];
  const key = (p) => p.map((v) => v.toFixed(1)).join(',');
  const rem = segs.slice(0, segs.length);
  const uniq = [];
  const seen = new Set();
  rem.forEach((s) => { const k = key(s[0]) + '>' + key(s[s.length - 1]); const kr = key(s[s.length - 1]) + '>' + key(s[0]); if (!seen.has(k) && !seen.has(kr)) { seen.add(k); uniq.push(s); } });
  let cur = uniq.shift();
  pts.push(...cur);
  while (uniq.length) {
    const end = key(pts[pts.length - 1]);
    const i = uniq.findIndex((s) => key(s[0]) === end || key(s[s.length - 1]) === end);
    if (i < 0) break;
    let s = uniq.splice(i, 1)[0];
    if (key(s[0]) !== end) s = s.slice().reverse();
    if (s.length === 4) { // cubic corner
      const c = new THREE.CubicBezierCurve(...s.map(([x, y]) => new THREE.Vector2(x, y)));
      c.getPoints(6).slice(1).forEach((p) => pts.push([p.x, p.y]));
    } else pts.push(...s.slice(1));
  }
  const shape = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(pcbX(x), pcbY(y))));
  const g = new THREE.ExtrudeGeometry(shape, { depth: 1.0, bevelEnabled: false });
  add('pcb', at(new THREE.Mesh(g, [M.pcb, M.edge]), 0, 0, -0.25));
}
const ZT = 0.75; // PCB top

// LEDs: v3 = 41 red 0603 LEDs (TM1640 driven) at the old pixel centres; light cells above them
const ledEmit = Array.from({ length: 5 }, () => Array(10).fill(null));
const glow = Array.from({ length: 5 }, () => Array(10).fill(null));
part('leds', 10);
{
  const emG = new THREE.PlaneGeometry(1.0, 0.6);
  const glG = new THREE.PlaneGeometry(6.2, 6.2);
  for (let r = 0; r < 5; r++) for (let c = 0; c < 10; c++) {
    if (!GEO.mask[r][c]) continue;
    const x = -31.5 + 7 * c, y = 17.5 - 7 * r;
    add('leds', at(box(1.6, 0.8, 0.55, M.ledBody), x, y, ZT + 0.275));
    const em = new THREE.MeshBasicMaterial({ color: 0x222222 });
    add('leds', at(new THREE.Mesh(emG, em), x, y, ZT + 0.56));
    ledEmit[r][c] = em;
    const gm = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const gq = at(new THREE.Mesh(glG, gm), x, y, 4.15);
    gq.raycast = () => {};
    parts.get('panel').group.add(gq); // light leaves through the panel
    gq.position.z = 5.28;
    glow[r][c] = gm;
  }
}

// SMD parts at their PCB pad positions
const smd = Object.fromEntries(GEO.smd.map((s) => [s.ref, s]));
const P = (ref) => { const s = smd[ref]; return [pcbX(s.cx), pcbY(s.cy), s.w, s.h]; };
part('mcu', 12);
{
  const [x, y] = P('U9'); // 13.2 x 16.6 x 2.4 module, antenna end overhangs the board bottom edge
  add('mcu', at(box(13.2, 16.6, 0.8, std(0x101418)), x, y, ZT + 0.4));
  add('mcu', at(box(12.4, 11.4, 1.6, M.shield), x, y + 2.2, ZT + 1.6));
}
part('mag', 10);
add('mag', at(box(3, 3, 0.9, M.ic), ...P('U12').slice(0, 2), ZT + 0.45));
part('chg', 10);
add('chg', at(box(2.9, 1.6, 1.1, M.ic), ...P('U66').slice(0, 2), ZT + 0.55)).rotation.z = Math.PI / 2;
part('ldo', 10);
add('ldo', at(box(2.9, 1.6, 1.1, M.ic), ...P('U8').slice(0, 2), ZT + 0.55));
part('fet', 10);
['U5', 'U6'].forEach((r) => add('fet', at(box(2.9, 1.3, 1.0, M.ic), ...P(r).slice(0, 2), ZT + 0.5)));
part('usb', 10);
{
  const [x, y] = P('U2'); // mid-mount: sits in the board edge, half below
  const s = add('usb', at(new THREE.Mesh(new THREE.BoxGeometry(7.35, 8.94, 3.26), M.metal), x - 0.6, y, 0.25));
  add('usb', at(box(0.2, 6.6, 1.6, std(0x050505)), x - 4.3, y, 0.25));
  s.userData.round = true;
}
part('pwr', 10);
{
  const [x, y] = P('SW2');
  add('pwr', at(box(2.6, 6.7, 1.4, M.metal), -41.2, y, ZT + 0.7));
  add('pwr', at(box(1.5, 1.3, 1.0, M.white), -43.2, y, ZT + 0.7));
}
part('btn', 10);
{
  const [x, y] = P('SW1');
  add('btn', at(box(3.0, 3.6, 1.6, M.ic), -41, y, ZT + 0.8));
  add('btn', at(box(0.8, 1.4, 0.9, M.white), -42.9, y, ZT + 0.8));
}
part('pass', 10);
Object.values(smd).forEach((s) => {
  const r = s.ref;
  const x = pcbX(s.cx), y = pcbY(s.cy), along = s.w > s.h;
  const L = Math.max(s.w, s.h), W = Math.min(s.w, s.h);
  let mesh = null;
  if (r === 'C3' || r === 'C4') mesh = box(3.2, 1.6, 1.4, M.capBig);
  else if (r === 'D1') mesh = box(2.7, 1.6, 1.1, M.ic);
  else if (r === 'U4') mesh = box(1.6, 0.8, 0.6, std(0xff3b30, { emissive: 0x400000 }));
  else if (r === 'H5' || r === 'U65') return; // v3: no GPS header, one FET fewer
  else if (r === 'H5_unused') {
    const g = new THREE.Group();
    g.add(at(box(2.5, 12.7, 2.5, std(0x111111)), 0, 0, 1.25 + ZT));
    for (let i = 0; i < 5; i++) g.add(at(box(6, 0.64, 0.64, M.metal), 3.5, -5.08 + i * 2.54, ZT + 1.25));
    g.position.set(x - 2.5, y, 0);
    g.children.forEach((c) => (c.userData.id = 'pass'));
    parts.get('pass').group.add(g);
    g.children.forEach((c) => pickables.push(c));
    return;
  } else if (/^[RC]/.test(r)) {
    const isC = r[0] === 'C';
    const big = L > 2.6;
    mesh = box(big ? 1.6 : 1.0, big ? 0.8 : 0.5, isC ? (big ? 0.8 : 0.5) : 0.35, isC ? M.capTan : M.res);
    if (!along) mesh.rotation.z = Math.PI / 2;
  }
  if (mesh) { mesh.position.set(x, y, ZT + mesh.geometry.parameters.depth / 2); add('pass', mesh); }
});

// 3-slot edit: MSK13C02 on the right board edge (y = +10 case), cap through the new right-wall slot
const SLOT_Y = 10, SLOT_STEP = 1.5;
part('slot', 10);
add('slot', at(box(2.8, 9.6, 1.4, M.metal), 40.6, SLOT_Y, ZT + 0.7));
const slotLever = add('slot', at(box(1.4, 1.2, 1.0, std(0x111111)), 42.7, SLOT_Y, ZT + 0.7));

// v3 (board NOT drawn yet, spots are guesses): GPS module soldered where the old header was,
// 18x18 ceramic antenna in the free bottom-right corner, TM1640 driver where the top-right pixel used to be
part('gps', 10);
add('gps', at(box(10.1, 9.7, 2.2, M.shield), 7, -21.5, ZT + 1.1));
part('ant', 14);
add('ant', at(box(18, 18, 4, M.ceramic), 22.5, -20.5, ZT + 2));
add('ant', at(box(13, 13, 0.06, std(0xd9d9d9, { metalness: 0.9, roughness: 0.3 })), 22.5, -20.5, ZT + 4.03));
part('drv', 10);
{
  const d = add('drv', at(box(10.2, 5.3, 1.8, M.ic), 33.5, 17, ZT + 0.9));
  for (let i = 0; i < 14; i++) for (const sY of [-1, 1]) add('drv', at(box(0.3, 1.2, 0.2, M.metal), 33.5 - 4.225 + i * 0.65, 17 + sY * 3.2, ZT + 0.1));
  void d;
}

// battery: 300 mAh LiPo in the back pocket (size guessed, 2.1 mm like the old pouch)
part('bat', -22);
add('bat', at(box(36, 32, 2.1, M.pouch), 0, 4, -2.6));
add('bat', at(box(6, 4, 1.2, std(0x1a1a1a)), 15, -12.5, -2.0));

// v3: snap-fit case, no screws

// caps: your PowerButton + CalibrateButton meshes, and a matching slot cap
part('caps', 26);
const pwrCap = add('caps', at(new THREE.Mesh(loadMesh(GEO.pwr), M.case), -45.9, 7, 1.0));
const calCap = add('caps', at(new THREE.Mesh(loadMesh(GEO.cal), M.case), -46, 0, 0.45));
const slotCap = add('caps', at(box(6.9, 3.6, 2.0, M.case), 46.5, SLOT_Y, 2.2));
const ridge = std(0x2a2a2c);
for (let i = -1; i <= 1; i++) slotCap.add(at(box(0.5, 3.6, 0.3, ridge), 2.0 + i * 0.9, 0, 1.0));
pwrCap.userData.ctl = 'power';
calCap.userData.ctl = 'save';
slotCap.userData.ctl = 'slot';


export { THREE, scene, camera, controls, renderer, composer, bloom, yaw, dev, parts, pickables, ledEmit, glow, frontMesh,
  pwrCap, calCap, slotCap, slotLever, SLOT_Y, SLOT_STEP, M, std, box, at, BOM, lineTotal, reduced };

// MC Compass phone test bench.
// The compass logic is NOT re-written here: firmware.mjs is Firmware/src (main.cpp, slots.cpp, display.cpp,
// gnss.cpp, magnetometer.cpp) compiled unchanged to WebAssembly. This file only wires the phone's sensors
// and touch controls to its pins, and draws its 41 LEDs on the 3D model as v3 red on/off LEDs.
import Firmware from './firmware.mjs?v=2612201302';
import { createDevice, memStore } from './device.js?v=2612201302';
import {
  THREE, scene, camera, controls, renderer, composer, bloom, parts, pickables, ledEmit, glow, frontMesh,
  pwrCap, calCap, slotCap, slotLever, SLOT_Y, SLOT_STEP, BOM, reduced,
} from './scene.js?v=2612201302';

const $ = (s) => document.querySelector(s);
const COLORS = ['#ff3b2b', '#3a78ff', '#2fe066'];
const KAABA = { lat: 21.422487, lon: 39.826206 };
// v2 board: 41 LEDs, the top-right pixel (row 0, col 9) is gone. Same map as display.cpp (BOARD_V2).
const LED_MAP = [[-1, -1, 8, 9, 18, 19, 28, 29, 37, -1], [-1, 1, 7, 10, 17, 20, 27, 30, 36, 38], [0, 2, 6, 11, 16, 21, 26, 31, 35, 39], [-1, 3, 5, 12, 15, 22, 25, 32, 34, 40], [-1, -1, 4, 13, 14, 23, 24, 33, -1, -1]];
const rad = (d) => (d * Math.PI) / 180;
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const keep = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

// ------------------------------------------------------------ geo maths (only for the test read-outs)
function bearing(a, b) {
  const p1 = rad(a.lat), p2 = rad(b.lat), dl = rad(b.lon - a.lon);
  return ((Math.atan2(Math.sin(dl) * Math.cos(p2), Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl)) * 180) / Math.PI + 360) % 360;
}
function dist(a, b) {
  const dp = rad(b.lat - a.lat), dl = rad(b.lon - a.lon);
  const h = Math.sin(dp / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dl / 2) ** 2;
  return 12742000 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}
function move(p, brg, m) {
  const d = m / 6371000, b = rad(brg), la = rad(p.lat), lo = rad(p.lon);
  const la2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(b));
  const lo2 = lo + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(la2));
  return { lat: (la2 * 180) / Math.PI, lon: (((lo2 * 180) / Math.PI + 540) % 360) - 180 };
}
const fmt = (d) => (d < 1000 ? `${Math.floor(d)} m` : d < 100000 ? `${(d / 1000).toFixed(1)} km` : `${Math.floor(d / 1000)} km`);

// ------------------------------------------------------------ the device
const dev = createDevice(Firmware, { store: memStore('mc3.nvs'), onState: () => renderPlaces(), onWifi: (n) => onWifi(n) });

// ------------------------------------------------------------ sensors
// Inside a Claude link the page runs in a frame that refuses location and motion: start on fake sensors there.
const framed = (() => { try { return window.top !== window; } catch { return true; } })();
const sens = {
  gpsMode: framed ? 'fake' : load('mc3.gpsMode', 'real'), hdgMode: framed ? 'fake' : load('mc3.hdgMode', 'real'), sig: load('mc3.sig', 'good'),
  real: null, realAt: 0, gpsErr: '', realHdg: null, realHdgAt: 0,
  fake: load('mc3.fakePos', { lat: 51.50073, lon: -0.12463 }), fakeHdg: 0,
};
let smoothHdg = null;
function here() {
  if (sens.gpsMode === 'real') return sens.real && performance.now() - sens.realAt < 60000 ? sens.real : null; // iPhones send fewer updates when you stand still
  if (sens.sig === 'none') return null;
  return { ...sens.fake, acc: sens.sig === 'good' ? 4 : 40 };
}
function heading() {
  if (sens.hdgMode === 'real' && sens.realHdg !== null) return sens.realHdg;
  return sens.fakeHdg;
}
function startGps() {
  if (!('geolocation' in navigator)) { sens.gpsErr = 'No GPS here'; return; }
  navigator.geolocation.watchPosition(
    (p) => { sens.real = { lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy }; sens.realAt = performance.now(); sens.gpsErr = ''; },
    (e) => {
      sens.gpsErr = e.code === 1 ? 'Location blocked' : 'No GPS';
      if (e.code === 1 && sens.gpsMode === 'real' && !sens.real) { sens.gpsMode = 'fake'; syncSim(); } // blocked here: test with fake GPS
    },
    { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
  );
}
function onOrient(e) {
  let h = null;
  if (typeof e.webkitCompassHeading === 'number' && !Number.isNaN(e.webkitCompassHeading)) h = e.webkitCompassHeading;
  else if (e.absolute && typeof e.alpha === 'number') h = (360 - e.alpha) % 360;
  if (h === null) return;
  const so = (screen.orientation && screen.orientation.angle) || 0; // keep "top edge" = top of the screen
  h = (h + so + 360) % 360;
  // light smoothing, like a real sensor read at 60 Hz
  if (smoothHdg === null) smoothHdg = h;
  let d = h - smoothHdg; if (d > 180) d -= 360; if (d < -180) d += 360;
  smoothHdg = (smoothHdg + d * 0.35 + 360) % 360;
  sens.realHdg = smoothHdg; sens.realHdgAt = performance.now();
}
async function startCompass() {
  try {
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      const r = await DeviceOrientationEvent.requestPermission();
      if (r !== 'granted') return false;
    }
  } catch { return false; }
  addEventListener('deviceorientationabsolute', onOrient);
  addEventListener('deviceorientation', onOrient);
  return true;
}

// feed the firmware 30× a second
setInterval(() => {
  dev.gps = here();
  dev.heading = heading();
}, 33);

// ------------------------------------------------------------ haptics (iOS 18 switch tick, vibrate elsewhere)
const tick = (() => {
  const l = document.createElement('label');
  l.style.cssText = 'position:fixed;left:-99px;opacity:0';
  l.setAttribute('aria-hidden', 'true');
  const i = document.createElement('input');
  i.type = 'checkbox'; i.setAttribute('switch', ''); i.tabIndex = -1;
  l.append(i); document.body.append(l);
  return () => { try { if (navigator.vibrate) navigator.vibrate(8); else l.click(); } catch {} };
})();

// ------------------------------------------------------------ controls: power, SAVE, slot switch
const pwr = $('#pwr'), save = $('#save'), slotEl = $('#slot'), knob = slotEl.querySelector('.knob');
async function setPower(on) {
  tick();
  pwr.setAttribute('aria-checked', on);
  save.disabled = !on;
  pwrCap.position.y = on ? 7 : 7 - 1.2;
  await dev.power(on);
  hint();
}
pwr.addEventListener('click', () => setPower(!dev.on));

let pressedAt = 0;
function pressSave(down) {
  if (down === dev.button) return;
  dev.button = down;
  save.classList.toggle('down', down);
  calCap.position.x = down ? -45.4 : -46;
  if (down) { pressedAt = performance.now(); dev.tap(); tick(); }
  hint();
}
save.addEventListener('pointerdown', (e) => { e.preventDefault(); save.setPointerCapture(e.pointerId); pressSave(true); });
save.addEventListener('pointerup', () => pressSave(false));
save.addEventListener('pointercancel', () => pressSave(false));
save.addEventListener('contextmenu', (e) => e.preventDefault());
save.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); pressSave(true); } });
save.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') pressSave(false); });

const STOPS = [22, 66, 110];
function setSlot(i, fromUser = true) {
  i = Math.max(0, Math.min(2, i));
  if (i !== dev.slot && fromUser) tick();
  dev.slot = i;
  knob.style.left = STOPS[i] + 'px';
  knob.querySelector('b').textContent = i + 1;
  knob.style.setProperty('--k', COLORS[i]);
  slotEl.setAttribute('aria-valuenow', i + 1);
  slotCap.position.y = SLOT_Y + (i - 1) * SLOT_STEP;
  slotLever.position.y = SLOT_Y + (i - 1) * SLOT_STEP;
  keep('mc3.slot', i);
  renderPlaces();
  hint();
}
{
  let drag = null;
  const xOf = (e) => e.clientX - slotEl.getBoundingClientRect().left;
  slotEl.addEventListener('pointerdown', (e) => { slotEl.setPointerCapture(e.pointerId); drag = { x0: xOf(e), moved: false }; slotEl.classList.add('drag'); });
  slotEl.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const x = Math.max(STOPS[0], Math.min(STOPS[2], xOf(e)));
    if (Math.abs(xOf(e) - drag.x0) > 4) drag.moved = true;
    knob.style.left = x + 'px';
    // a real slide switch snaps over its detents: change position as soon as you cross halfway
    const i = x < 44 ? 0 : x < 88 ? 1 : 2;
    if (i !== dev.slot) { setSlot(i); knob.style.left = x + 'px'; }
  });
  const end = (e) => {
    if (!drag) return;
    slotEl.classList.remove('drag');
    if (!drag.moved) { const x = xOf(e); setSlot(x < 44 ? 0 : x < 88 ? 1 : 2); }
    else setSlot(dev.slot, false);
    drag = null;
  };
  slotEl.addEventListener('pointerup', end);
  slotEl.addEventListener('pointercancel', end);
  slotEl.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') setSlot(dev.slot - 1);
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') setSlot(dev.slot + 1);
  });
}

// short guidance line under the controls (what the device is doing, in plain words)
const hintEl = $('#hint');
function hint() {
  let h;
  const p = dev.places()[dev.slot];
  if (!dev.on) h = 'Switch <b>Power</b> on';
  else if (dev.asleep) h = 'Battery empty: it switched itself off. Charge, then switch Power off and on';
  else if (dev.button) h = 'Keep holding to save…';
  else if (dev.wifi) h = 'Compass Wi-Fi is on. Add a place on the <b>phone</b>. Tap SAVE once to finish';
  else if (!p.used) h = `Place ${dev.slot + 1} is empty. <b>Hold SAVE 3 s</b> to save here`;
  else h = '<b>Tap</b> distance · <b>Hold 3 s</b> replace · <b>Places</b> for more';
  hintEl.innerHTML = h;
}

// ------------------------------------------------------------ fake sensors row
const sim = $('#sim'), rose = $('#rose');
function syncSim() {
  sim.classList.toggle('on', sens.gpsMode === 'fake' || sens.hdgMode === 'fake' || (sens.hdgMode === 'real' && sens.realHdg === null));
  $('#dial').style.display = sens.hdgMode === 'fake' || sens.realHdg === null ? '' : 'none';
  $('#step').style.display = $('#jump').style.display = sens.gpsMode === 'fake' ? '' : 'none';
  document.querySelectorAll('#gps-mode button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.m === sens.gpsMode));
  document.querySelectorAll('#hdg-mode button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.m === sens.hdgMode));
  document.querySelectorAll('#bat button').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.v === dev.batteryMv));
  document.querySelectorAll('#gps-sig button').forEach((b) => { b.setAttribute('aria-pressed', b.dataset.s === sens.sig); b.disabled = sens.gpsMode !== 'fake'; b.style.opacity = sens.gpsMode === 'fake' ? 1 : 0.4; });
  keep('mc3.gpsMode', sens.gpsMode); keep('mc3.hdgMode', sens.hdgMode); keep('mc3.sig', sens.sig);
}
document.querySelectorAll('#gps-mode button').forEach((b) => b.addEventListener('click', () => {
  if (b.dataset.m === 'fake' && sens.real) sens.fake = { lat: sens.real.lat, lon: sens.real.lon }; // start faking from where you are
  sens.gpsMode = b.dataset.m; syncSim();
}));
document.querySelectorAll('#hdg-mode button').forEach((b) => b.addEventListener('click', () => { sens.hdgMode = b.dataset.m; if (b.dataset.m === 'real') startCompass(); syncSim(); }));
document.querySelectorAll('#gps-sig button').forEach((b) => b.addEventListener('click', () => { sens.sig = b.dataset.s; syncSim(); }));
// battery level as the firmware's battery-sense pin sees it (low = needle blinks, empty = it switches itself off)
document.querySelectorAll('#bat button').forEach((b) => b.addEventListener('click', () => { dev.batteryMv = +b.dataset.v; syncSim(); }));
const walk = (m) => { tick(); sens.fake = move(sens.fake, heading(), m); keep('mc3.fakePos', sens.fake); };
$('#step').addEventListener('click', () => walk(10));
$('#jump').addEventListener('click', () => walk(1000));
{
  const dial = $('#dial');
  let g = null;
  const ang = (e) => { const r = dial.getBoundingClientRect(); return (Math.atan2(e.clientX - (r.left + r.width / 2), -(e.clientY - (r.top + r.height / 2))) * 180) / Math.PI; };
  dial.addEventListener('pointerdown', (e) => { dial.setPointerCapture(e.pointerId); g = { a: ang(e), h: sens.fakeHdg }; });
  dial.addEventListener('pointermove', (e) => { if (g) sens.fakeHdg = (g.h - (ang(e) - g.a) + 720) % 360; });
  dial.addEventListener('pointerup', () => (g = null));
  dial.addEventListener('pointercancel', () => (g = null));
  dial.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') sens.fakeHdg = (sens.fakeHdg + 350) % 360; if (e.key === 'ArrowRight') sens.fakeHdg = (sens.fakeHdg + 10) % 360; });
}

// ------------------------------------------------------------ Wi-Fi setup: a simulated phone joined to the compass
const phFrame = $('#ph-frame');
let lastPage = '';
function onWifi(name) {
  $('#wifi-btn').hidden = !name;
  $('#ph-net').textContent = name ? 'Wi-Fi: ' + name : 'Wi-Fi off';
  $('#ph-off').hidden = !!name;
  phFrame.hidden = !name;
  if (name) { tick(); loadPage('/'); openSheet('wifisheet', true); }
  else { lastPage = ''; $('#wifisheet').classList.remove('on'); }  // Wi-Fi went off: back to the compass
  hint();
}
async function loadPage(path, args) {
  const r = await dev.request(path, args);
  if (!r) return;
  lastPage = r.body;
  // a place was saved: step the phone aside so the compass's confirm flash is visible (Wi-Fi chip brings it back)
  if (r.body.includes("class='m ok'")) setTimeout(() => $('#wifisheet').classList.remove('on'), 350);
  const d = phFrame.contentDocument;
  d.open(); d.write(r.body); d.close();
  // the page is plain HTML with a form: send its submit to the compass like a phone browser would
  d.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target, a = {};
    new FormData(f).forEach((v, k) => (a[k] = v));
    loadPage(new URL(f.getAttribute('action') || '/', 'http://192.168.4.1').pathname, a);
  });
}
$('#wifi-btn').addEventListener('click', () => { if (dev.wifi && !lastPage) loadPage('/'); openSheet('wifisheet'); });
document.querySelectorAll('[data-ex]').forEach((b) => b.addEventListener('click', () => {
  const ta = phFrame.contentDocument?.querySelector('textarea');
  if (ta) { ta.value = b.dataset.ex; ta.focus(); }
}));

// ------------------------------------------------------------ sheets
function openSheet(id, keep = false) {
  document.querySelectorAll('.sheet').forEach((s) => s.classList.toggle('on', s.id === id && (keep || !s.classList.contains('on'))));
  renderPlaces();
}
$('#places-btn').addEventListener('click', () => openSheet('places'));
$('#gps-chip').addEventListener('click', () => openSheet('sensors'));
$('#hdg-chip').addEventListener('click', () => openSheet('sensors'));
document.querySelectorAll('.sheet .x').forEach((b) => b.addEventListener('click', () => b.parentElement.classList.remove('on')));
let wipeArmed = 0;
$('#wipe').addEventListener('click', async (e) => {
  const b = e.currentTarget;
  if (performance.now() - wipeArmed > 3000) { wipeArmed = performance.now(); b.textContent = 'Tap again'; setTimeout(() => (b.textContent = 'Wipe'), 3000); return; }
  b.textContent = 'Wipe';
  dev.nvs.wipe();
  const on = dev.on;
  await dev.power(false);
  if (on) await dev.power(true);
  renderPlaces();
});

function renderPlaces() {
  const list = $('#plist');
  if (!list) return;
  const me = here();
  list.innerHTML = '';
  dev.places().forEach((p, i) => {
    const row = document.createElement('div');
    row.className = 'place' + (p.used ? '' : ' empty') + (i === dev.slot ? ' sel' : '');
    row.style.setProperty('--k', COLORS[i]);
    const n = document.createElement('div');
    n.className = 'pn'; n.textContent = i + 1; n.style.background = COLORS[i];
    const mid = document.createElement('div');
    const t = document.createElement('div');
    const s = document.createElement('small');
    const d = document.createElement('div');
    d.className = 'd';
    if (p.used) {
      t.textContent = `Place ${i + 1}`;
      s.textContent = `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}`;
      if (me) { const m = dist(me, p); d.textContent = m < 15 ? 'Here' : fmt(m); }
      else d.textContent = '—';
    } else { t.textContent = `Place ${i + 1}`; s.textContent = 'Empty'; }
    mid.append(t, s);
    row.append(n, mid, d);
    list.append(row);
  });
  hint();
}

// ------------------------------------------------------------ status chips
function status() {
  const g = here();
  const gd = $('#gps-dot'), gt = $('#gps-txt'), hd = $('#hdg-dot'), ht = $('#hdg-txt');
  if (sens.gpsMode === 'fake') { gd.className = 'dot fake'; gt.textContent = g ? `Fake ±${g.acc} m` : 'Fake: no signal'; }
  else if (g) { gd.className = 'dot ' + (g.acc <= 10 ? 'ok' : 'warn'); gt.textContent = `GPS ±${Math.round(g.acc)} m`; }
  else { gd.className = 'dot bad'; gt.textContent = sens.gpsErr || 'Finding GPS…'; }
  const h = Math.round(heading()) % 360;
  if (sens.hdgMode === 'real' && sens.realHdg !== null) { hd.className = 'dot ok'; ht.textContent = `${h}°`; }
  else { hd.className = 'dot fake'; ht.textContent = `Fake ${h}°`; }
  if (sens.gpsMode === 'fake') $('#simtxt').textContent = `${sens.fake.lat.toFixed(4)}, ${sens.fake.lon.toFixed(4)}`;
  else $('#simtxt').textContent = 'Drag the dial to turn';
}

// ------------------------------------------------------------ 3D: views, floor compass, LEDs, tapping parts
// materials per part, so one part can be highlighted / the case faded
parts.forEach(({ group }) => group.traverse((o) => {
  if (!o.isMesh) return;
  if (Array.isArray(o.material)) o.material = o.material.map((m) => m.clone());
  else if (o.material.blending !== THREE.AdditiveBlending) o.material = o.material.clone();
}));
const caseMats = [frontMesh.material, parts.get('back').group.children[0].material];
caseMats.forEach((m) => (m.transparent = true));
const panelMats = parts.get('panel').group.children[0].material;

let view = 'hold', ex = 0, exT = 0, xr = 0, xrT = 0, fitD = 300;
const camGoal = { t: 1, fp: new THREE.Vector3(), ft: new THREE.Vector3(), pos: new THREE.Vector3(), tgt: new THREE.Vector3() };
function viewPose(v) {
  const d = fitD;
  if (v === 'hold') return [[0, d * 0.985, d * 0.17], [0, 0, 0]];
  if (v === 'free') return [[d * 0.42, d * 0.72, d * 0.62], [0, 0, 0]];
  if (v === 'open') return [[d * 0.55, d * 0.42, d * 0.7], [0, 2, 0]];
  return [[d * 0.2, d * 0.9, d * 0.5], [0, 0, 0]];
}
function setView(v, instant = false) {
  view = v;
  exT = v === 'open' ? 1 : 0;
  xrT = v === 'xray' ? 1 : 0;
  document.querySelectorAll('#views button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === v));
  const [p, t] = viewPose(v);
  camGoal.fp.copy(camera.position); camGoal.ft.copy(controls.target);
  camGoal.pos.set(...p); camGoal.tgt.set(...t);
  camGoal.t = instant || reduced ? 1 : 0;
  if (camGoal.t === 1) { camera.position.copy(camGoal.pos); controls.target.copy(camGoal.tgt); }
  if (v === 'hold' || v === 'free') select(null);
}
document.querySelectorAll('#views button').forEach((b) => b.addEventListener('click', () => setView(b.dataset.v)));

// floor ring: shows where north is and (test aid) the true direction of each saved place
const ringCv = document.createElement('canvas');
ringCv.width = ringCv.height = 512;
const ringTex = new THREE.CanvasTexture(ringCv);
ringTex.colorSpace = THREE.SRGBColorSpace;
const ring = new THREE.Mesh(new THREE.PlaneGeometry(170, 170), new THREE.MeshBasicMaterial({ map: ringTex, transparent: true, depthWrite: false }));
ring.rotation.x = -Math.PI / 2;
const ringG = new THREE.Group();
ringG.position.y = -5.8;
ringG.add(ring);
scene.add(ringG);
function drawRing() {
  const g = ringCv.getContext('2d'), c = 256;
  g.clearRect(0, 0, 512, 512);
  g.save(); g.translate(c, c);
  g.strokeStyle = 'rgba(255,255,255,.10)'; g.lineWidth = 2;
  g.beginPath(); g.arc(0, 0, 238, 0, Math.PI * 2); g.stroke();
  for (let a = 0; a < 360; a += 15) {
    g.save(); g.rotate(rad(a));
    g.strokeStyle = a % 90 ? 'rgba(255,255,255,.12)' : 'rgba(255,255,255,.3)';
    g.beginPath(); g.moveTo(0, -238); g.lineTo(0, a % 90 ? -228 : -220); g.stroke();
    g.restore();
  }
  g.font = '600 26px -apple-system,system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  [['N', 0, '#ff5a4a'], ['E', 90, 'rgba(255,255,255,.4)'], ['S', 180, 'rgba(255,255,255,.4)'], ['W', 270, 'rgba(255,255,255,.4)']].forEach(([t, a, col]) => {
    g.fillStyle = col; g.fillText(t, Math.sin(rad(a)) * 200, -Math.cos(rad(a)) * 200);
  });
  const me = here();
  if (me && dist(me, KAABA) > 50) {  // test aid: true direction of the Kaaba, to check Qibla mode
    const b = rad(bearing(me, KAABA));
    g.save(); g.translate(Math.sin(b) * 238, -Math.cos(b) * 238); g.rotate(b);
    g.fillStyle = '#ffb000'; g.fillRect(-8, -8, 16, 16); g.restore();
  }
  if (me) dev.places().forEach((p, i) => {
    if (!p.used || dist(me, p) < 15) return;
    const b = rad(bearing(me, p));
    g.fillStyle = COLORS[i];
    g.beginPath(); g.arc(Math.sin(b) * 238, -Math.cos(b) * 238, 9, 0, Math.PI * 2); g.fill();
  });
  g.restore();
  ringTex.needsUpdate = true;
}
setInterval(() => { drawRing(); status(); }, 500);

// LEDs: chain index -> (row, col) on the board, straight from the firmware's LED_MAP
const ledRC = [];
glow.flat().forEach((g) => { if (g) { g.blending = THREE.NormalBlending; g.needsUpdate = true; } });
parts.get("panel").group.children.forEach((o, i) => { if (i > 0) o.renderOrder = 10; }); // light cells draw over the panel print
LED_MAP.forEach((row, r) => row.forEach((i, c) => { if (i >= 0) ledRC[i] = [r, c]; }));
const col = new THREE.Color();
function pushLeds() {
  const L = dev.leds, k = dev.brightness / 48;
  for (let i = 0; i < ledRC.length; i++) {
    const [r, c] = ledRC[i];
    const em = ledEmit[r][c], gl = glow[r][c];
    if (!em) continue;
    const R = L[i * 3], G = L[i * 3 + 1], B = L[i * 3 + 2];
    if (R | G | B) {
      // v3: plain red LEDs on a TM1640. Each LED is only on or off (one brightness for all),
      // so every colour and every dim pixel the firmware draws comes out as the same full red.
      em.color.setRGB(1, 0.06, 0.03, THREE.SRGBColorSpace).multiplyScalar(4 * k);
      gl.color.setRGB(1, 0.07, 0.03, THREE.SRGBColorSpace).multiplyScalar(1.15);
      gl.opacity = Math.min(1, 0.18 + 0.85 * Math.sqrt(k)) * (sel && sel !== 'leds' ? 0.15 : 1);
    } else { em.color.setHex(0x1c1c1c); gl.opacity = 0; }
  }
}

// tapping: SAVE / slot / power caps work on the model too; in Open and X-ray, tap a part for its name
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(), card = $('#card');
let sel = null, down = null;
function hit(e) {
  const r = renderer.domElement.getBoundingClientRect();
  ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ptr, camera);
  const vis = pickables.filter((o) => !(xr > 0.5 && ['front', 'back', 'panel'].includes(o.userData.id)));
  return ray.intersectObjects(vis, false)[0] || null;
}
const clean = (s) => s.replace(/\s*\(.*?\)\s*/g, ' ').trim();
function select(id) {
  sel = id;
  parts.forEach(({ group }, pid) => group.traverse((o) => {
    if (!o.isMesh || o.material.blending === THREE.AdditiveBlending) return;
    (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { if (m.emissive) m.emissive.setHex(id && pid === id ? 0x334466 : 0x000000); });
  }));
  if (!id) { card.classList.remove('on'); return; }
  const b = BOM.find((x) => x.id === id);
  if (!b) { card.classList.remove('on'); return; }
  card.querySelector('b').textContent = clean(b.name);
  card.querySelector('span').textContent = `${b.ref}${b.qty > 1 ? ' · ' + b.qty + ' pcs' : ''}${b.lcsc && b.lcsc !== '-' ? ' · LCSC ' + b.lcsc : ''}`;
  card.classList.add('on');
}
renderer.domElement.addEventListener('pointerdown', (e) => {
  down = { x: e.clientX, y: e.clientY };
  const h = hit(e);
  const ctl = h?.object.userData.ctl;
  if (ctl && ex < 0.3) {
    controls.enabled = false;
    down.ctl = ctl;
    if (ctl === 'save' && dev.on) pressSave(true);
    if (ctl === 'slot') setSlot((dev.slot + 1) % 3);
    if (ctl === 'power') setPower(!dev.on);
  }
});
addEventListener('pointerup', (e) => {
  if (!down) return;
  if (down.ctl) { if (down.ctl === 'save') pressSave(false); controls.enabled = true; down = null; return; }
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6;
  down = null;
  if (moved || e.target !== renderer.domElement || view === 'hold' || view === 'free') return;
  const h = hit(e);
  select(h ? h.object.userData.id : null);
});

// fit the device above the control deck, on any screen
function fit() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h);
  composer.setSize(w, h);
  bloom.resolution.set(w / 2, h / 2);
  camera.aspect = w / h;
  const deck = $('#deck').getBoundingClientRect().height + 20, top = 100;
  const visH = h - deck - top;
  camera.setViewOffset(w, h, 0, (deck - top) / 2, w, h);
  const vf = rad(camera.fov / 2), hf = Math.atan(Math.tan(vf) * camera.aspect);
  const needW = 120, needH = 112 * (h / Math.max(200, visH));
  fitD = Math.max(needW / 2 / Math.tan(hf), needH / 2 / Math.tan(vf));
  camera.updateProjectionMatrix();
  controls.maxDistance = fitD * 2.2;
  controls.minDistance = 40;
}
addEventListener('resize', () => { fit(); setView(view, true); });
new ResizeObserver(() => fit()).observe($('#deck'));

// ------------------------------------------------------------ frame loop
const ease = (t) => 1 - (1 - t) ** 3;
let last = performance.now();
let paused = false; // tests only: stop drawing so a software-rendered browser keeps up
function frame(now) {
  if (paused) { requestAnimationFrame(frame); return; }
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const k = reduced ? 1 : 1 - Math.exp(-dt * 7);
  ex += (exT - ex) * k;
  xr += (xrT - xr) * k;
  parts.forEach(({ group }) => { group.position.z = group.userData.ex * ex; });
  caseMats.forEach((m) => { m.opacity = 1 - 0.85 * xr; m.depthWrite = xr < 0.5; });
  panelMats[0].opacity = 1 - 0.8 * xr;
  panelMats[1].opacity = 0.6 * (1 - 0.8 * xr);
  if (camGoal.t < 1) {
    camGoal.t = Math.min(1, camGoal.t + dt / 0.6);
    const e = ease(camGoal.t);
    camera.position.lerpVectors(camGoal.fp, camGoal.pos, e);
    controls.target.lerpVectors(camGoal.ft, camGoal.tgt, e);
  }
  ringG.rotation.y = rad(heading());
  ring.material.opacity = 1 - ex - 0.7 * xr;
  rose.setAttribute('transform', `rotate(${-sens.fakeHdg} 22 22)`);
  pushLeds();
  controls.update();
  composer.render();
  requestAnimationFrame(frame);
}

// ------------------------------------------------------------ start
const startEl = $('#start'), go = $('#go');
setSlot(load('mc3.slot', 0), false);
fit();
setView('hold', true);
syncSim();
drawRing();
renderPlaces();
requestAnimationFrame(frame);
$('#load').textContent = '';
go.addEventListener('click', async () => {
  tick();
  startEl.classList.add('gone');
  if (sens.hdgMode === 'real') await startCompass();
  if (sens.gpsMode === 'real') startGps();
  await setPower(true);
  setTimeout(syncSim, 2500); // no compass events by then = this phone/browser has no compass: show the dial
});
setInterval(syncSim, 3000);
window.__t = { dev, sens, setView, setSlot, pressSave, setPower, pause: (v) => (paused = v) };

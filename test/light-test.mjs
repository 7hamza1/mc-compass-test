// No-Wi-Fi branch: a phone screen flashes a place at the compass's light sensor.
// Runs the real firmware (WebAssembly) with a virtual clock; the "screen" uses the same encoder as send.html.
import Firmware from '../firmware.mjs';
import { createDevice, memStore } from '../device.js';
import { frameBits, LIGHT_BIT_MS } from '../lightlink.js';
let t = 0;
const clock = { now: () => t, sleep: (ms) => new Promise((r) => { t += Math.max(1, ms); setImmediate(r); }) };
const dev = createDevice(Firmware, { clock, store: memStore() });
const wait = (ms) => new Promise((r) => { const end = t + ms; const f = () => (t >= end ? r() : setImmediate(f)); f(); });
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const lit = () => dev.leds.some((v) => v > 0);

// phone screen: 60 fps, 40 ms display lag; white = 300, black = 8
let sending = null;
const screen = () => {
  if (!sending) return 120;  // compass lying in a lit room
  const ft = Math.floor((t - sending.t0) / 16.67) * 16.67 - 40;
  if (ft < 0) return 8;
  return sending.bits[Math.floor(ft / LIGHT_BIT_MS) % sending.bits.length] ? 300 : 8;
};
Object.defineProperty(dev, 'light', { get: screen, set: () => {} });

dev.gps = { lat: 24.7136, lon: 46.6753, acc: 5 }; dev.heading = 0;
await dev.power(true); await wait(2000);
ok(!dev.places()[1].used, 'place 2 empty at start');
await wait(30000);
ok(!dev.places().some((p) => p.used), '30 s of room light: nothing saved');

const send = async (slot, lat, lon, maxMs) => {
  sending = { t0: t, bits: frameBits(slot, lat, lon) };
  const start = t; let dark = false;
  while (t - start < maxMs) {
    await wait(100);
    if (t - start > 3000 && !lit()) dark = true;
    const p = dev.places()[slot];
    if (p.used && Math.abs(p.lat - lat) < 1.1e-5 && Math.abs(p.lon - lon) < 1.1e-5) { const s = (t - start) / 1000; await wait(1200); sending = null; return { s, dark }; }
  }
  sending = null; return null;
};
let r = await send(1, 21.4224779, 39.8262118, 30000);
ok(r, `Kaaba -> place 2 in ${r && r.s.toFixed(1)} s`);
ok(r && r.dark, 'pixels go dark while receiving');
r = await send(2, -33.8568, 151.2153, 30000);
ok(r, `Sydney -> place 3 in ${r && r.s.toFixed(1)} s`);
r = await send(0, 40.758, -73.9855, 30000);
ok(r, `New York -> place 1 in ${r && r.s.toFixed(1)} s`);
await wait(3000);
ok(lit(), 'compass display back after sending stops');
// slot switch still on 1: needle mode works (pixels lit, place 1 used)
ok(dev.places()[0].used && dev.places()[1].used && dev.places()[2].used, 'all 3 places stored in flash');
process.exit();

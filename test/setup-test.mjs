// Wi-Fi setup page: link parsing, and that a place written into memory (e.g. the Kaaba) is what the real
// firmware points to after restart. Run: node test/setup-test.mjs
import assert from 'node:assert/strict';
import Firmware from '../firmware.mjs';
import { createDevice, memStore } from '../device.js';
import { parsePlace, writePlace, isKaaba, KAABA } from '../setup.js';

const near = (r, lat, lon) => { assert.ok(!r.error, r.error); assert.ok(Math.abs(r.lat - lat) < 1e-4 && Math.abs(r.lon - lon) < 1e-4, JSON.stringify(r)); };
near(parsePlace('21.4225, 39.8262'), 21.4225, 39.8262);
near(parsePlace('21.4225 39.8262'), 21.4225, 39.8262);
near(parsePlace('-33.8568,151.2153'), -33.8568, 151.2153);
near(parsePlace('https://www.google.com/maps/@21.4224779,39.8251832,17z?entry=ttu'), 21.4224779, 39.8251832);
near(parsePlace('https://www.google.com/maps/place/Kaaba/@21.4224779,39.8251832,17z/data=!3m1!4b1!4m6!3m5!1s0x15c21b4ced818775:0x98ab2469cf70c9ce!8m2!3d21.4224779!4d39.8262068'), 21.4224779, 39.8262068);
near(parsePlace('https://maps.google.com/?q=24.7136,46.6753'), 24.7136, 46.6753);
near(parsePlace('https://www.google.com/maps/search/?api=1&query=40.7128%2C-74.0060'), 40.7128, -74.006);
near(parsePlace(`21°25'20.9"N 39°49'34.3"E`), 21.422472, 39.826194);
near(parsePlace(`33°51'24.5"S 151°12'55.1"E`), -33.856806, 151.215306);
assert.match(parsePlace('https://maps.app.goo.gl/abc123').error, /internet/);
assert.match(parsePlace('https://www.google.com/maps/place/Kaaba').error, /No location/);
assert.ok(parsePlace('hello').error);
assert.ok(parsePlace('95, 10').error);
assert.ok(parsePlace('').error);
assert.ok(isKaaba({ ...KAABA, used: true }) && !isKaaba({ lat: 24.7, lon: 46.6 }));
console.log('parse: ok');

// ---- run the firmware: Qibla from New York must follow the great circle (~58°), not the map line (~98°)
const MAP = [[-1,-1,8,9,18,19,28,29,37,38],[-1,1,7,10,17,20,27,30,36,39],[0,2,6,11,16,21,26,31,35,40],[-1,3,5,12,15,22,25,32,34,41],[-1,-1,4,13,14,23,24,33,-1,-1]];
let t = 0;
const clock = { now: () => t, sleep: (ms) => new Promise((r) => { t += Math.max(1, ms); setImmediate(r); }) };
const dev = createDevice(Firmware, { clock, store: memStore() });
const wait = (ms) => new Promise((r) => { const end = t + ms; const f = () => (t >= end ? r() : setImmediate(f)); f(); });
const screen = () => MAP.map((row) => row.map((i) => (i < 0 ? ' ' : Math.max(...dev.leds.subarray(i * 3, i * 3 + 3)) ? '#' : '.')).join('')).join('\n');

dev.gps = { lat: 40.7128, lon: -74.006, acc: 5 };
dev.heading = 0;
await dev.power(true); await wait(1500);
// The 42-LED needle can't draw every angle: it flips between two patterns exactly where the place is
// straight ahead. Find that flip for a place due north, then for the Kaaba; the difference is the
// bearing the firmware uses.
async function flip(from, to) {
  dev.heading = (from + 360) % 360; await wait(3000);
  const first = screen();
  for (let h = from + 0.5; h <= to; h += 0.5) { dev.heading = (h + 360) % 360; await wait(1500); if (screen() !== first) return h; }
  throw new Error('no flip between ' + from + ' and ' + to);
}
await writePlace(dev, 0, { lat: 45, lon: -74.006 });
const north = await flip(-8, 8);
await writePlace(dev, 0, KAABA);
const r = Math.PI / 180, a = { lat: 40.7128 * r, lon: -74.006 * r }, b = { lat: KAABA.lat * r, lon: KAABA.lon * r };
const gc = (Math.atan2(Math.sin(b.lon - a.lon) * Math.cos(b.lat), Math.cos(a.lat) * Math.sin(b.lat) - Math.sin(a.lat) * Math.cos(b.lat) * Math.cos(b.lon - a.lon)) / r + 360) % 360;
const qibla = (await flip(gc - 10, gc + 10)) - north;
console.log(`Qibla from New York: firmware ${qibla.toFixed(1)}°, great circle ${gc.toFixed(1)}° (map line would be ~98°)`);
assert.ok(Math.abs(qibla - gc) <= 1.5, 'needle follows the great circle to Makkah');
assert.ok(isKaaba(dev.places()[0]));
console.log('qibla via firmware: ok');
process.exit(0);

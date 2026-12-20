// Qibla mode and Wi-Fi setup, run on the real firmware (WebAssembly) with a virtual clock.
import Firmware from '../firmware.mjs';
import { createDevice, memStore } from '../device.js';
const MAP = [[-1,-1,8,9,18,19,28,29,37,-1],[-1,1,7,10,17,20,27,30,36,38],[0,2,6,11,16,21,26,31,35,39],[-1,3,5,12,15,22,25,32,34,40],[-1,-1,4,13,14,23,24,33,-1,-1]];
let t = 0;
const clock = { now: () => t, sleep: (ms) => new Promise((r) => { t += Math.max(1, ms); setImmediate(r); }) };
const dev = createDevice(Firmware, { clock, store: memStore() });
const wait = (ms) => new Promise((r) => { const end = t + ms; const f = () => (t >= end ? r() : setImmediate(f)); f(); });
const screen = () => MAP.map((row) => row.map((i) => { if (i < 0) return ' '; const r = dev.leds[i*3], g = dev.leds[i*3+1], b = dev.leds[i*3+2]; const m = Math.max(r,g,b); if (!m) return '.'; const ch = r===m&&g>m*0.5&&b<m*0.3?'Y':r===m&&g<m/2?'R':b===m&&r<m/2?'B':g===m&&r<m/2?'G':'W'; return m < 60 ? ch.toLowerCase() : ch; }).join('')).join('\n');
const show = (l) => console.log('--- ' + l + '\n' + screen());
const press = async (ms) => { dev.button = true; await wait(ms); dev.button = false; };
const click = async (n) => { for (let i = 0; i < n; i++) { await press(120); await wait(150); } };
const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);

dev.gps = { lat: 24.7136, lon: 46.6753, acc: 5 }; dev.heading = 0;
await dev.power(true); await wait(2000);
await click(2); await wait(500); show('2 clicks: kaaba banner');
await wait(2500); show('Qibla from Riyadh, facing north: needle should point left-down (~245 deg)');
dev.heading = 245; await wait(2500); show('facing 245: needle straight up');
dev.gps = null; await wait(7000); show('GPS lost indoors: still points (uses last position)');
await dev.power(false); await dev.power(true); await wait(1500); await click(2); await wait(3000);
show('after reboot, no GPS, Qibla: still points from remembered position');
dev.gps = { lat: 24.7136, lon: 46.6753, acc: 5 };
dev.slot = 1; await wait(1500); show('slot switch leaves Qibla: slot 2 banner/empty');
await click(4); await wait(600);
ok(dev.wifi && dev.wifi.startsWith('MC-Compass-'), '4 clicks opens Wi-Fi ' + dev.wifi);
show('Wi-Fi mode screen');
let r = await dev.request('/hotspot-detect.html'); await wait(100);
ok(r && r.body.includes('<form'), 'captive page served (' + (r && r.body.length) + ' bytes)');
const tries = [
  ['3', 'https://www.google.com/maps/place/Masjid/@21.4224779,39.8251832,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d21.4224779!4d39.8262118', 21.4224779, 39.8262118],
  ['1', '24.774265, 46.738586', 24.774265, 46.738586],
  ['2', 'https://maps.google.com/?q=40.7580,-73.9855', 40.758, -73.9855],
  ['2', 'https://maps.apple.com/?ll=51.5007,-0.1246&q=Big%20Ben', 51.5007, -0.1246],
];
for (const [slot, loc, la, lo] of tries) {
  const p = dev.request('/save', { slot, loc }); await wait(1600); r = await p;
  const pl = dev.places()[+slot - 1];
  ok(r.body.includes('Saved to place ' + slot) && Math.abs(pl.lat - la) < 1e-6 && Math.abs(pl.lon - lo) < 1e-6, `save "${loc.slice(0, 40)}" -> place ${slot} ${pl.lat},${pl.lon}`);
}
let p = dev.request('/save', { slot: '1', loc: 'https://maps.app.goo.gl/AbC123xyz' }); await wait(200); r = await p;
ok(r.body.includes('Short links need the internet'), 'short link explained');
p = dev.request('/save', { slot: '1', loc: 'hello' }); await wait(200); r = await p;
ok(r.body.includes('Could not read'), 'junk rejected');
ok(dev.places()[0].lat === 24.774265, 'junk did not overwrite place 1');
await click(1); await wait(1000);
ok(dev.wifi === null, 'one click turns Wi-Fi off');
show('back to compass');
await click(4); await wait(300); ok(!!dev.wifi, 'Wi-Fi on again'); await wait(5 * 60 * 1000 + 2000); ok(dev.wifi === null, 'Wi-Fi turns itself off after 5 min idle');
process.exit(0);

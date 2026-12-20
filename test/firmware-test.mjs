import Firmware from '../firmware.mjs';
import { createDevice, memStore } from '../device.js';
const MAP = [[-1,-1,8,9,18,19,28,29,37,38],[-1,1,7,10,17,20,27,30,36,39],[0,2,6,11,16,21,26,31,35,40],[-1,3,5,12,15,22,25,32,34,41],[-1,-1,4,13,14,23,24,33,-1,-1]];
let t = 0;
const clock = { now: () => t, sleep: (ms) => new Promise((r) => { t += Math.max(1, ms); setImmediate(r); }) };
const store = memStore();
const dev = createDevice(Firmware, { clock, store });
const wait = (ms) => new Promise((r) => { const end = t + ms; const f = () => (t >= end ? r() : setImmediate(f)); f(); });
function screen() {
  return MAP.map((row) => row.map((i) => { if (i < 0) return ' '; const r = dev.leds[i*3], g = dev.leds[i*3+1], b = dev.leds[i*3+2]; const m = Math.max(r,g,b); if (!m) return '.'; const ch = r===m&&g<m/2?'R':b===m&&r<m/2?'B':g===m&&r<m/2?'G':'W'; return m < 60 ? ch.toLowerCase() : ch; }).join('')).join('\n');
}
const show = (label) => console.log('--- ' + label + ' @' + (t/1000).toFixed(2) + 's\n' + screen());
const press = async (ms) => { dev.button = true; await wait(ms); dev.button = false; };
const click = async (n) => { for (let i = 0; i < n; i++) { await press(120); await wait(150); } };

dev.gps = { lat: 24.7136, lon: 46.6753, acc: 5 };
dev.heading = 0;
await dev.power(true);
await wait(400); show('boot banner slot1');
await wait(1500); show('empty slot breathing');
dev.button = true; await wait(1700); show('holding 1.7s'); await wait(1400); show('held 3.1s'); dev.button = false;
await wait(700); show('after save');
await wait(2000); show('arrived (standing on it)');
console.log('places', JSON.stringify(dev.places()));
dev.gps = { lat: 24.7136 + 0.003, lon: 46.6753, acc: 5 }; // walk 333 m north
await wait(2500); show('333m north of slot1, facing north -> needle should point down (south)');
dev.heading = 180; await wait(2500); show('facing south -> needle up');
await click(1); await wait(600); show('click -> scroll distance');
await wait(4000);
dev.slot = 1; await wait(200); show('switch to slot 2 banner');
await wait(1200); show('slot2 empty');
// save with bad GPS -> waits
dev.gps = { lat: 24.72, lon: 46.68, acc: 40 };
await press(3200); await wait(500); show('save with weak GPS: spinner');
dev.gps = { lat: 24.72, lon: 46.68, acc: 6 }; await wait(1500); show('fix becomes good -> saved');
console.log('places', JSON.stringify(dev.places()));
// release early cancels
dev.slot = 2; await wait(1500);
dev.button = true; await wait(1800); dev.button = false; await wait(300); show('released at 1.8s: cancelled');
console.log('places', JSON.stringify(dev.places()));
// overwrite slot 1
dev.slot = 0; await wait(1500);
dev.gps = { lat: 24.80, lon: 46.70, acc: 5 }; await press(3100); await wait(2500);
console.log('after overwrite', JSON.stringify(dev.places()));
// power cycle keeps places
await dev.power(false); await dev.power(true); await wait(2000);
console.log('after reboot', JSON.stringify(dev.places()));
// erase all: 8 clicks
await click(8); await wait(800); show('erase countdown');
await wait(3500); show('erased tick');
console.log('after erase', JSON.stringify(dev.places()));
// ---- fixes ----
dev.slot = 0; await wait(1500);
dev.gps = { lat: 24.7, lon: 46.7, acc: 5 }; await press(3100); await wait(2500);
dev.slot = 1; await wait(1500);
dev.gps = { lat: 24.75, lon: 46.7, acc: 5 }; await press(3100); await wait(2500);
console.log('two saved', JSON.stringify(dev.places().map((p) => p.used)));
await click(1); await wait(200); show('(slot2 used) tap -> distance');
await wait(5000);
dev.slot = 2; await wait(1500);
await click(1); await wait(100); show('fix3: tap on empty slot3 -> banner, no 0');
await wait(1500);
dev.button = true; await wait(1500); dev.button = false; await wait(100); show('fix2: released early -> grey cross');
await wait(1000);
dev.gps = { lat: 10, lon: 10, acc: 5 }; dev.button = true; await wait(1500); dev.slot = 1; await wait(2500); dev.button = false; await wait(2000);
console.log('fix4: switch moved mid-hold, slot1 still', JSON.stringify(dev.places()[1]));
await click(3); await wait(800); show('fix1: 3 taps -> countdown on slot 2');
await wait(3600); show('cleared tick');
console.log('fix1 after clear', JSON.stringify(dev.places().map((p) => p.used)));
dev.slot = 0; await wait(1500); await click(3); await wait(1200); dev.button = true; await wait(150); dev.button = false; await wait(800);
console.log('fix1 cancel keeps slot1', JSON.stringify(dev.places().map((p) => p.used)));
dev.batteryMv = 3400; await wait(6000); show('low battery (needle blinks)');
process.exit(0);

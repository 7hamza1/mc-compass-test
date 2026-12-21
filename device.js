// Runs the real compass firmware (compiled to WebAssembly) against simulated hardware.
// v2 board pins: 9 = SAVE button, 3/7/8/10 = the 4 contacts of the slot switch, 0 = GPS power, 2 = LED power,
// 1 = battery sense. Everything else is the firmware's own code.
export function createDevice(Firmware, opts = {}) {
  const clock = opts.clock || { now: () => performance.now(), sleep: (ms) => new Promise((r) => setTimeout(r, ms)) };
  const store = opts.store || memStore();
  const dev = {
    on: false, asleep: false, gen: 0, bootAt: 0,
    button: false, slot: 0,            // slot switch position 0/1/2
    heading: 0,                        // degrees, where the device's top edge points
    gps: null,                         // {lat, lon, acc} or null = no satellites
    gpsPowered: true,
    leds: new Uint8Array(42 * 3), brightness: 48,
    batteryMv: 3950,                   // what the battery-sense divider sees
    light: 120,                        // what the BH1750 light sensor reads (room light)
    wifi: null,                        // network name while the compass's Wi-Fi is on
    onWifi: opts.onWifi || (() => {}), onPage: opts.onPage || (() => {}),
    onLeds: opts.onLeds || (() => {}), onState: opts.onState || (() => {}),
    nvs: store,
  };
  const SW = [3, 7, 8, 10]; // slot switch contacts; position p joins contact p and p+1
  let modes = {}, outs = {};
  let httpQ = [], httpCur = null;
  let uart = [], lastNmea = -1e9, mod = null, tapReads = 3, tapSeen = false;
  dev.tap = () => { tapSeen = true; tapReads = 0; }; // press that may have ended before the firmware looked

  function gga(f) {
    const t = new Date(), hh = (n) => String(n).padStart(2, '0');
    const time = hh(t.getUTCHours()) + hh(t.getUTCMinutes()) + hh(t.getUTCSeconds()) + '.00';
    const dm = (v, w) => { const a = Math.abs(v), d = Math.floor(a); return String(d).padStart(w, '0') + ((a - d) * 60).toFixed(5).padStart(8, '0'); };
    let body;
    if (f) {
      const hdop = Math.max(0.6, f.acc / 4), sats = Math.max(3, Math.min(14, Math.round(14 - f.acc / 2)));
      body = `GNGGA,${time},${dm(f.lat, 2)},${f.lat < 0 ? 'S' : 'N'},${dm(f.lon, 3)},${f.lon < 0 ? 'W' : 'E'},1,${String(sats).padStart(2, '0')},${hdop.toFixed(1)},10.0,M,0.0,M,,`;
    } else body = `GNGGA,${time},,,,,0,00,99.9,,M,,M,,`;
    let x = 0;
    for (const c of body) x ^= c.charCodeAt(0);
    return '$' + body + '*' + x.toString(16).toUpperCase().padStart(2, '0') + '\r\n';
  }
  function pumpGps() {
    const t = clock.now();
    if (dev.gpsPowered && t - lastNmea >= 1000) { lastNmea = t; for (const c of gga(dev.gps)) uart.push(c.charCodeAt(0)); }
  }

  function makeHal(gen) {
    const alive = () => gen === dev.gen && dev.on;
    const never = new Promise(() => {});
    return {
      now: () => clock.now() - dev.bootAt,
      sleep: (ms) => { if (!alive()) return never; pumpGps(); return clock.sleep(ms).then(() => (alive() ? undefined : never)); },
      pin: (p) => {
        if (p === 9) {
          // a quick tap can be shorter than one browser timer tick: make sure the firmware sees every press
          if (dev.button) { tapReads = 0; tapSeen = true; return 0; }
          if (tapSeen && tapReads < 1) { tapReads++; return 0; }
          tapSeen = false;
          return 1;
        }
        if (modes[p] === 1) return outs[p] ?? 0;
        const k = SW.indexOf(p);
        if (k >= 0) {  // a contact joined to one that the firmware drives LOW reads LOW
          const partner = k === dev.slot ? k + 1 : k === dev.slot + 1 ? dev.slot : -1;
          if (partner >= 0 && modes[SW[partner]] === 1 && outs[SW[partner]] === 0) return 0;
        }
        return 1;
      },
      pinMode: (p, m) => { modes[p] = m; },
      pinWrite: (p, v) => {
        outs[p] = v;
        if (p === 0) dev.gpsPowered = v === 0;
        if (p === 2 && v === 0) { dev.leds.fill(0); dev.onLeds(dev.leds); }
      },
      vbat: () => dev.batteryMv,
      wifi: (on, name) => { if (!alive()) return; dev.wifi = on ? name : null; if (!on) httpQ = []; dev.onWifi(dev.wifi); },
      httpNext: () => { httpCur = httpQ.shift() || null; return httpCur ? httpCur.path : null; },
      httpArg: (k) => (httpCur && k in httpCur.args ? String(httpCur.args[k]) : null),
      httpSend: (code, type, body) => { if (httpCur) { const r = httpCur; httpCur = null; r.resolve({ code, type, body }); } },
      uartAvail: () => { pumpGps(); return uart.length ? 1 : 0; },
      uartRead: () => (uart.length ? uart.shift() : -1),
      heading: () => dev.heading,
      light: () => Math.round(dev.light),
      leds: (px, br) => { if (!alive() || outs[2] === 0) return; dev.leds.fill(0); dev.leds.set(px); dev.brightness = br; dev.onLeds(dev.leds); },
      nvsGet: (ns, k, d) => { const v = store.get(ns, k); return v === undefined ? d : v; },
      nvsPut: (ns, k, v) => { store.put(ns, k, v); dev.onState(); },
      nvsClear: (ns) => { store.clear(ns); dev.onState(); },
      deepSleep: () => { dev.asleep = true; dev.leds.fill(0); dev.onLeds(dev.leds); dev.onState(); return never; },
    };
  }

  dev.power = async (on) => {
    if (on === dev.on) return;
    dev.gen++;
    dev.on = on;
    dev.asleep = false;
    uart = []; modes = {}; outs = {}; httpQ = []; if (dev.wifi) { dev.wifi = null; dev.onWifi(null); }
    if (!on) { dev.leds.fill(0); dev.onLeds(dev.leds); dev.onState(); return; }
    dev.bootAt = clock.now() - 300; // the ESP32 takes ~0.3 s to boot
    lastNmea = -1e9;
    dev.gpsPowered = true;
    mod = await Firmware({ hal: makeHal(dev.gen), print: () => {}, printErr: () => {} });
    dev.onState();
  };
  // the simulated phone asks the compass's web server for a page
  dev.request = (path, args = {}) => new Promise((resolve) => { if (!dev.wifi) return resolve(null); httpQ.push({ path, args, resolve }); });
  // read the three places exactly as the firmware stored them in "flash"
  dev.places = () => [0, 1, 2].map((i) => ({ used: !!store.get('slots', 'u' + i), lat: store.get('slots', 'a' + i) ?? 0, lon: store.get('slots', 'o' + i) ?? 0 }));
  return dev;
}

export function memStore(persistKey) {
  let data = {};
  const load = () => { try { data = JSON.parse(localStorage.getItem(persistKey)) || {}; } catch { data = {}; } };
  const save = () => { try { localStorage.setItem(persistKey, JSON.stringify(data)); } catch {} };
  if (persistKey) load();
  return {
    get: (ns, k) => data[ns]?.[k],
    put: (ns, k, v) => { (data[ns] ||= {})[k] = v; if (persistKey) save(); },
    clear: (ns) => { delete data[ns]; if (persistKey) save(); },
    wipe: () => { data = {}; if (persistKey) save(); },
  };
}

// Wi-Fi setup page logic: turn a pasted Google Maps link or typed coordinates into a place, and write it into
// the compass memory using the same keys the firmware uses (slots/u0, a0, o0 ...). The firmware reads its
// places at power-on, so the device is restarted after a save, as the board does when it leaves setup mode.

export const KAABA = { lat: 21.422487, lon: 39.826206 };

const ok = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lat === 0 && lon === 0);
const pair = (a, b) => (ok(+a, +b) ? { lat: +a, lon: +b } : null);
const NUM = '(-?\\d{1,3}(?:\\.\\d+)?)';

// Returns {lat, lon} or {error: 'plain words'}.
export function parsePlace(text) {
  let s = String(text || '').trim();
  if (!s) return { error: 'Paste a Google Maps link or type coordinates.' };
  try { s = decodeURIComponent(s.replace(/\+/g, ' ')); } catch {}
  if (/^(https?:\/\/)?(maps\.app\.goo\.gl|goo\.gl\/maps)\//i.test(s))
    return { error: 'Short links need the internet, and the compass has none. Open the link in Maps, then copy the long address from the browser, or the coordinates.' };
  let m;
  // place pins carry the exact spot: ...!3d21.4225!4d39.8262
  if ((m = s.match(new RegExp('!3d' + NUM + '!4d' + NUM)))) return pair(m[1], m[2]) || bad();
  // ?q=21.4,39.8  &ll=  &query=  &destination=  &center=
  if ((m = s.match(new RegExp('[?&](?:q|ll|query|destination|daddr|center|sll)=(?:loc:)?' + NUM + '\\s*,\\s*' + NUM)))) return pair(m[1], m[2]) || bad();
  // map view: /@21.4225,39.8262,17z
  if ((m = s.match(new RegExp('@' + NUM + ',' + NUM)))) return pair(m[1], m[2]) || bad();
  // degrees minutes seconds: 21°25'20.9"N 39°49'34.3"E
  const dms = [...s.matchAll(/(\d{1,3})°\s*(?:(\d{1,2})['′]\s*)?(?:(\d{1,2}(?:\.\d+)?)["″]\s*)?([NSEW])/gi)];
  if (dms.length >= 2) {
    const v = dms.slice(0, 2).map((d) => ({ x: (+d[1] + (+d[2] || 0) / 60 + (+d[3] || 0) / 3600) * (/[SW]/i.test(d[4]) ? -1 : 1), ns: /[NS]/i.test(d[4]) }));
    const lat = v.find((d) => d.ns), lon = v.find((d) => !d.ns);
    return (lat && lon && pair(lat.x, lon.x)) || bad();
  }
  // plain "21.4225, 39.8262" (what Maps copies when you long-press a spot)
  if ((m = s.match(new RegExp('^' + NUM + '\\s*[,\\s]\\s*' + NUM + '$')))) return pair(m[1], m[2]) || bad();
  if (/^https?:\/\//i.test(s)) return { error: 'No location found in this link. In Maps, drop a pin on the place, then share or copy that link.' };
  return bad();
}
function bad() { return { error: 'Could not read that. Try a Google Maps link, or coordinates like 21.4225, 39.8262.' }; }

export const isKaaba = (p) => p && p.used !== false && Math.abs(p.lat - KAABA.lat) < 0.002 && Math.abs(p.lon - KAABA.lon) < 0.002;

// Write a place into slot i (0..2) the way the firmware stores it, then restart so it loads it.
export async function writePlace(dev, i, p) {
  dev.nvs.put('slots', 'a' + i, p.lat);
  dev.nvs.put('slots', 'o' + i, p.lon);
  dev.nvs.put('slots', 'u' + i, 1);
  if (dev.on) { await dev.power(false); await dev.power(true); }
}

// Screen-flash sender for the no-Wi-Fi compass. Must match Firmware/src/lightdecode.cpp exactly.
// One frame = 16 sync bits (0xAAE4) + 64 payload bits, LIGHT_BIT_MS each, white = 1, black = 0.
export const LIGHT_BIT_MS = 100;
const WHITEN = [0x5a, 0x3c, 0x96, 0xe1, 0x2d, 0xb4, 0x69, 0xc3];

export function crc8(d) {
  let c = 0;
  for (const b of d) { c ^= b; for (let k = 0; k < 8; k++) c = c & 0x80 ? ((c << 1) ^ 0x07) & 0xff : (c << 1) & 0xff; }
  return c;
}

// slot 0..2. Returns the 80 bits of one frame.
export function frameBits(slot, lat, lon) {
  const la = BigInt(Math.round((lat + 90) * 1e5)), lo = BigInt(Math.round((lon + 180) * 1e5));
  const v = (BigInt(slot & 3) << 51n) | ((la & 0x1ffffffn) << 26n) | (lo & 0x3ffffffn);
  const d = [];
  for (let i = 0; i < 7; i++) d.push(Number((v >> BigInt(8 * (6 - i))) & 0xffn));
  d.push(crc8(d));
  const bits = [];
  for (let i = 15; i >= 0; i--) bits.push((0xaae4 >> i) & 1);
  d.forEach((b, i) => { b ^= WHITEN[i]; for (let k = 7; k >= 0; k--) bits.push((b >> k) & 1); });
  return bits;
}

const valid = (la, lo) => isFinite(la) && isFinite(lo) && la >= -90 && la <= 90 && lo >= -180 && lo <= 180 && !(Math.abs(la) < 1e-6 && Math.abs(lo) < 1e-6);
function pairAfter(s, key) {
  const i = s.indexOf(key);
  if (i < 0) return null;
  const m = s.slice(i + key.length).match(/^\s*(-?\d+(?:\.\d+)?)[,\s+]+(-?\d+(?:\.\d+)?)/);
  return m && valid(+m[1], +m[2]) ? [+m[1], +m[2]] : null;
}
// Reads "24.7136, 46.6753", Google Maps and Apple Maps links. Returns [lat, lon], or a reason string.
export function parseLocation(text) {
  const s = decodeURIComponent((text || '').trim().replace(/\+/g, ' ')).trim();
  const a = s.match(/!3d(-?\d+(?:\.\d+)?)/), b = s.match(/!4d(-?\d+(?:\.\d+)?)/);
  if (a && b && valid(+a[1], +b[1])) return [+a[1], +b[1]];
  for (const k of ['query=', 'destination=', '?q=', '&q=', 'll=', '@']) { const p = pairAfter(s, k); if (p) return p; }
  if (/goo\.gl|maps\.app/.test(s)) return 'short';
  if (/http/.test(s)) return 'bad';
  const m = s.match(/^(-?\d+(?:\.\d+)?)[\s,;]+(-?\d+(?:\.\d+)?)$/);
  return m && valid(+m[1], +m[2]) ? [+m[1], +m[2]] : 'bad';
}

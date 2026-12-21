#include "lightdecode.h"
#include <math.h>

namespace lightdecode {

static const uint8_t WHITEN[8] = {0x5A, 0x3C, 0x96, 0xE1, 0x2D, 0xB4, 0x69, 0xC3};
static const uint16_t SYNC = 0xAAE4;
static const uint32_t SIGNAL_GONE_MS = 2500;

uint8_t crc8(const uint8_t *d, int n) {
  uint8_t c = 0;
  for (int i = 0; i < n; i++) {
    c ^= d[i];
    for (int k = 0; k < 8; k++) c = (c & 0x80) ? (uint8_t)((c << 1) ^ 0x07) : (uint8_t)(c << 1);
  }
  return c;
}

void pack(int slot, double lat, double lon, uint8_t out[8]) {
  uint64_t la = (uint64_t)llround((lat + 90.0) * 1e5), lo = (uint64_t)llround((lon + 180.0) * 1e5);
  uint64_t v = ((uint64_t)(slot & 3) << 51) | ((la & 0x1FFFFFF) << 26) | (lo & 0x3FFFFFF);  // version 0 on top
  for (int i = 0; i < 7; i++) out[i] = (uint8_t)(v >> (8 * (6 - i)));
  out[7] = crc8(out, 7);
  for (int i = 0; i < 8; i++) out[i] ^= WHITEN[i];
}

bool unpack(const uint8_t in[8], Place &p) {
  uint8_t d[8];
  for (int i = 0; i < 8; i++) d[i] = in[i] ^ WHITEN[i];
  if (crc8(d, 7) != d[7]) return false;
  uint64_t v = 0;
  for (int i = 0; i < 7; i++) v = (v << 8) | d[i];
  if ((v >> 53) != 0) return false;  // unknown version
  int slot = (int)((v >> 51) & 3);
  double lat = (double)((v >> 26) & 0x1FFFFFF) / 1e5 - 90.0;
  double lon = (double)(v & 0x3FFFFFF) / 1e5 - 180.0;
  if (slot > 2 || lat > 90 || lon > 180) return false;
  p.slot = slot; p.lat = lat; p.lon = lon;
  return true;
}

void Decoder::reset() {
  hpos = hcount = 0;
  started = false; level = false;
  score = 0; shift = 0; collecting = -1; nbits = 0;
}

bool Decoder::pushBit(int b) {
  shift = (shift << 1) | (uint32_t)b;
  if (collecting < 0) {
    if ((shift & 0xFFFF) == SYNC) { collecting = 64; nbits = 0; for (auto &x : buf) x = 0; }
    return false;
  }
  buf[nbits >> 3] |= (uint8_t)(b << (7 - (nbits & 7)));
  nbits++;
  if (--collecting > 0) return false;
  collecting = -1;
  return unpack(buf, got);
}

bool Decoder::feed(uint32_t t, uint16_t v) {
  hist[hpos] = v; histT[hpos] = t;
  hpos = (hpos + 1) % WIN;
  if (hcount < WIN) hcount++;
  uint16_t lo = 0xFFFF, hi = 0;
  for (int i = 0; i < hcount; i++) {
    if (t - histT[i] > 3000) continue;  // only the last 3 s
    if (hist[i] < lo) lo = hist[i];
    if (hist[i] > hi) hi = hist[i];
  }
  uint16_t swing = hi - lo;
  // Too little difference between bright and dark: nobody is flashing at us.
  if (swing < 6 || swing < hi / 4) {
    if (started && t - lastEdge > SIGNAL_GONE_MS) { started = false; score = 0; collecting = -1; }
    return false;
  }
  bool now = level ? (v > lo + swing * 2 / 5) : (v > lo + swing * 3 / 5);  // hysteresis
  bool done = false;
  if (now != level) {
    uint32_t edge = t - 4;  // a reading averages the last ~8 ms: the change happened about half of that ago
    if (started) {
      while ((int32_t)(edge - nextCenter) >= 0) { done |= pushBit(level); nextCenter += LIGHT_BIT_MS; }
      uint32_t dt = edge - lastEdge;
      uint32_t k = (dt + LIGHT_BIT_MS / 2) / LIGHT_BIT_MS;
      int32_t err = (int32_t)dt - (int32_t)(k * LIGHT_BIT_MS);
      if (k >= 1 && k <= 10 && err > -LIGHT_BIT_MS * 3 / 10 && err < LIGHT_BIT_MS * 3 / 10) { if (score < 100) score++; }
      else score = 0;  // odd timing: not a phone (the CRC still guards the frame)
    }
    started = true;
    level = now;
    lastEdge = edge;
    nextCenter = edge + LIGHT_BIT_MS / 2;
  }
  if (started) {
    if (t - lastEdge > SIGNAL_GONE_MS) { started = false; score = 0; collecting = -1; return done; }
    while ((int32_t)(t - nextCenter) >= 0) { done |= pushBit(level); nextCenter += LIGHT_BIT_MS; }
  }
  return done;
}

}  // namespace lightdecode

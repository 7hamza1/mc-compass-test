#pragma once
// Screen-flash receiver: turns light-sensor readings into a saved place.
// Pure C++ (no Arduino calls) so it can be tested on a PC.
//
// The phone page flashes its screen white (1) / black (0), one bit every LIGHT_BIT_MS.
// One frame = 80 bits = 8 s, repeated until the compass shows a tick:
//   16 bits  sync      0xAA 0xE4
//   64 bits  payload   7 data bytes + CRC-8 (poly 0x07), all 8 bytes XORed with WHITEN[]
// Data bytes (56 bits, MSB first): 3 bits version (0) | 2 bits slot (0..2) |
//   25 bits latitude  round((lat + 90) * 1e5) | 26 bits longitude round((lon + 180) * 1e5)
// 1e-5 degree is about 1 m. The phone page (send.html) must use the same numbers.
#include <stdint.h>

#define LIGHT_BIT_MS 100

namespace lightdecode {

struct Place {
  int slot;  // 0..2
  double lat, lon;
};

uint8_t crc8(const uint8_t *d, int n);
// Pack / unpack the 8 payload bytes (already whitened). unpack() checks CRC and ranges.
void pack(int slot, double lat, double lon, uint8_t out[8]);
bool unpack(const uint8_t in[8], Place &p);

class Decoder {
 public:
  // Feed one light reading (any unit, bigger = brighter) taken at time t (ms).
  // Returns true when a full, valid frame has just arrived: read it with place().
  bool feed(uint32_t t, uint16_t level);
  // true while a phone seems to be flashing at the compass (rhythmic on/off seen recently)
  bool busy(uint32_t now) const { return score >= 4 && now - lastEdge < 1500; }
  const Place &place() const { return got; }
  void reset();

 private:
  static const int WIN = 400;     // ~3 s of readings (one every ~8 ms) for the bright/dark levels
  uint16_t hist[WIN] = {0};
  uint32_t histT[WIN] = {0};
  int hpos = 0, hcount = 0;
  bool level = false, started = false;
  uint32_t lastEdge = 0, nextCenter = 0;
  int score = 0;
  uint32_t shift = 0;
  int collecting = -1;            // payload bits still to come, -1 = hunting for sync
  uint8_t buf[8] = {0};
  int nbits = 0;
  Place got{0, 0, 0};
  bool pushBit(int b);
};

}  // namespace lightdecode

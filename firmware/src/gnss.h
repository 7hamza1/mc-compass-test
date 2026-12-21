#pragma once
#include <Arduino.h>

namespace gnss {
struct Fix {
  bool valid = false;     // GGA fix quality > 0
  double lat = 0, lon = 0;
  float hdop = 99.0f;
  uint8_t sats = 0;
  uint32_t atMs = 0;      // millis() when received
};
void begin();
void power(bool on);
void poll();              // call often; parses NMEA GGA sentences
const Fix &fix();
bool good();              // valid, fresh (<3 s), HDOP and satellite thresholds met
}  // namespace gnss

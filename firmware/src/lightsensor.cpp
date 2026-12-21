// BH1750FVI driver written from the ROHM datasheet (no third-party code).
#include "lightsensor.h"
#include <Wire.h>

static const uint8_t ADDR = 0x23;
static bool present = false;

static bool cmd(uint8_t c) {
  Wire.beginTransmission(ADDR);
  Wire.write(c);
  return Wire.endTransmission() == 0;
}

bool lightsensor::begin() {
  present = cmd(0x01);           // power on
  if (!present) return false;
  // Smallest measurement time (MTreg = 31): a new low-resolution reading about every 7-11 ms.
  // Sensitivity drops to ~45 % of normal, plenty for a phone screen held against the window.
  cmd(0x40 | (31 >> 5));         // MTreg high bits
  cmd(0x60 | (31 & 0x1F));       // MTreg low bits
  cmd(0x13);                     // continuous low-resolution mode
  return true;
}

bool lightsensor::read(uint16_t &level) {
  if (!present) return false;
  if (Wire.requestFrom(ADDR, (uint8_t)2) != 2) return false;
  uint8_t hi = Wire.read(), lo = Wire.read();
  level = (uint16_t)(hi << 8 | lo);
  return true;
}

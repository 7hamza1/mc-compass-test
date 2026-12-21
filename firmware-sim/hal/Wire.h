// I2C stand-in with a simulated BH1750 light sensor (0x23) and magnetometer: MMC5603NJ at 0x30 (v2 board) or QMC5883P at 0x2C (original board). Field direction comes from the phone's compass.
#pragma once
#include <Arduino.h>
class TwoWire {
 public:
  bool begin(int sda, int scl, uint32_t freq);
  void beginTransmission(uint8_t a);
  size_t write(uint8_t b);
  uint8_t endTransmission(bool stop = true);
  uint8_t requestFrom(uint8_t a, uint8_t n);
  int read();
};
extern TwoWire Wire;

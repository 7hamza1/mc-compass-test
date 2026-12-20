// Browser stand-in for the Arduino core, so the real firmware files compile to WebAssembly.
#pragma once
#include <stdint.h>
#include <stddef.h>
#include <math.h>
#include <string.h>
#include <stdlib.h>
#include <stdio.h>
#include <algorithm>
#include <string>

#define LOW 0
#define HIGH 1
#define INPUT 0
#define OUTPUT 1
#define INPUT_PULLUP 2
#define SERIAL_8N1 0
#ifndef DEG_TO_RAD
#define DEG_TO_RAD 0.017453292519943295769236907684886
#define RAD_TO_DEG 57.295779513082320876798154814105
#endif
#define constrain(amt, low, high) ((amt) < (low) ? (low) : ((amt) > (high) ? (high) : (amt)))
using std::min;
using std::max;

uint32_t millis();
void delay(uint32_t ms);
inline void delayMicroseconds(uint32_t) {}
void pinMode(uint8_t pin, uint8_t mode);
int digitalRead(uint8_t pin);
void digitalWrite(uint8_t pin, uint8_t v);
void analogReadResolution(int);
uint32_t analogReadMilliVolts(uint8_t pin);

class HardwareSerial {
 public:
  void begin(unsigned long, int = 0, int = -1, int = -1) {}
  int available();
  int read();
};
extern HardwareSerial Serial1;

// Minimal Arduino String: only what the firmware uses.
class String {
  std::string v;
 public:
  String() {}
  String(const char *s) : v(s ? s : "") {}
  String(const std::string &s) : v(s) {}
  const char *c_str() const { return v.c_str(); }
  unsigned length() const { return (unsigned)v.size(); }
  long toInt() const { return atol(v.c_str()); }
};

class EspClass {
 public:
  uint64_t getEfuseMac() { return 0x1A2B3C4D5E6FULL << 8; }
};
extern EspClass ESP;

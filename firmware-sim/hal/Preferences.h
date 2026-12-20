// NVS stand-in: keys live in the browser (localStorage), so saved places survive power-off and reload.
#pragma once
#include <Arduino.h>
class Preferences {
  char ns[16] = {0};
  bool ro = true;
  double get(const char *k, double d);
  void put(const char *k, double v);
 public:
  bool begin(const char *name, bool readOnly = false) { strncpy(ns, name, 15); ro = readOnly; return true; }
  void end() {}
  bool clear();
  bool getBool(const char *k, bool d = false) { return get(k, d ? 1 : 0) != 0; }
  uint8_t getUChar(const char *k, uint8_t d = 0) { return (uint8_t)get(k, d); }
  size_t putUChar(const char *k, uint8_t v) { put(k, v); return 1; }
  int32_t getInt(const char *k, int32_t d = 0) { return (int32_t)get(k, d); }
  double getDouble(const char *k, double d = 0) { return get(k, d); }
  float getFloat(const char *k, float d = 0) { return (float)get(k, d); }
  size_t putBool(const char *k, bool v) { put(k, v ? 1 : 0); return 1; }
  size_t putInt(const char *k, int32_t v) { put(k, v); return 4; }
  size_t putDouble(const char *k, double v) { put(k, v); return 8; }
  size_t putFloat(const char *k, float v) { put(k, v); return 4; }
};

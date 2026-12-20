// Wi-Fi stand-in: the "network" is the simulated phone screen in the test app.
#pragma once
#include <Arduino.h>
#define WIFI_OFF 0
#define WIFI_STA 1
#define WIFI_AP 2
class IPAddress {
 public:
  uint8_t b[4];
  IPAddress(uint8_t a = 0, uint8_t c = 0, uint8_t d = 0, uint8_t e = 0) : b{a, c, d, e} {}
};
class WiFiClass {
 public:
  bool mode(int m);
  bool softAP(const char *ssid, const char *pass = nullptr);
  IPAddress softAPIP() { return IPAddress(192, 168, 4, 1); }
  bool softAPdisconnect(bool off = false);
};
extern WiFiClass WiFi;

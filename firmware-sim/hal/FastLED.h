// FastLED stand-in: same CRGB maths, show() hands the 42 pixels to the page.
#pragma once
#include <Arduino.h>
struct CRGB {
  uint8_t r = 0, g = 0, b = 0;
  CRGB() {}
  CRGB(uint8_t R, uint8_t G, uint8_t B) : r(R), g(G), b(B) {}
  CRGB(uint32_t c) : r((c >> 16) & 0xFF), g((c >> 8) & 0xFF), b(c & 0xFF) {}
  static uint8_t sv(uint8_t i, uint8_t s) { return (uint8_t)((((int)i * (int)s) >> 8) + ((i && s) ? 1 : 0)); }
  CRGB &nscale8_video(uint8_t s) { r = sv(r, s); g = sv(g, s); b = sv(b, s); return *this; }
  CRGB &operator|=(const CRGB &o) { r = r > o.r ? r : o.r; g = g > o.g ? g : o.g; b = b > o.b ? b : o.b; return *this; }
};
enum { WS2812B };
enum { GRB };
void hal_leds_show(const CRGB *leds, int n, uint8_t brightness);
class CFastLED {
  CRGB *L = nullptr; int N = 0; uint8_t br = 255;
 public:
  template <int CHIP, int PIN, int ORDER> void addLeds(CRGB *l, int n) { L = l; N = n; }
  void setBrightness(uint8_t b) { br = b; }
  void clear(bool write = false) { for (int i = 0; i < N; i++) L[i] = CRGB(); if (write) show(); }
  void show() { hal_leds_show(L, N, br); }
};
extern CFastLED FastLED;
inline void fill_solid(CRGB *l, int n, const CRGB &c) { for (int i = 0; i < n; i++) l[i] = c; }

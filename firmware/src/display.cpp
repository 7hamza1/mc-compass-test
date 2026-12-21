// Pixel display for the lens-shaped matrix (5 rows x 10 columns; 41 LEDs on v2, 42 on the original board).
// The LED index map matches the original mcompass PCB (MIT, (c) 2024 Goo) so the
// same firmware drives the original board. The needle is drawn procedurally:
// no game sprite frames are used.
#include "display.h"
#include <FastLED.h>
#include "config.h"

static CRGB leds[NUM_LEDS];

#if BOARD_V2
// v2 board: 41 pixels, the top-right one (row 0, col 9) is not fitted.
static const int8_t LED_MAP[5][10] = {
    {-1, -1, 8, 9, 18, 19, 28, 29, 37, -1},
    {-1, 1, 7, 10, 17, 20, 27, 30, 36, 38},
    {0, 2, 6, 11, 16, 21, 26, 31, 35, 39},
    {-1, 3, 5, 12, 15, 22, 25, 32, 34, 40},
    {-1, -1, 4, 13, 14, 23, 24, 33, -1, -1}};
#else
static const int8_t LED_MAP[5][10] = {
    {-1, -1, 8, 9, 18, 19, 28, 29, 37, 38},
    {-1, 1, 7, 10, 17, 20, 27, 30, 36, 39},
    {0, 2, 6, 11, 16, 21, 26, 31, 35, 40},
    {-1, 3, 5, 12, 15, 22, 25, 32, 34, 41},
    {-1, -1, 4, 13, 14, 23, 24, 33, -1, -1}};
#endif

// 3x5 glyphs: 0-9, then k, m, '.', ' '
static const uint8_t GLYPHS[][5] = {
    {0b111, 0b101, 0b101, 0b101, 0b111}, {0b110, 0b010, 0b010, 0b010, 0b111},
    {0b111, 0b001, 0b111, 0b100, 0b111}, {0b111, 0b001, 0b011, 0b001, 0b111},
    {0b101, 0b101, 0b111, 0b001, 0b001}, {0b111, 0b100, 0b111, 0b001, 0b111},
    {0b111, 0b100, 0b111, 0b101, 0b111}, {0b111, 0b001, 0b001, 0b001, 0b001},
    {0b111, 0b101, 0b111, 0b101, 0b111}, {0b111, 0b101, 0b111, 0b001, 0b111},
    {0b100, 0b101, 0b110, 0b101, 0b101},  // k
    {0b000, 0b101, 0b111, 0b101, 0b101},  // m
    {0b000, 0b000, 0b000, 0b000, 0b010},  // .
    {0b000, 0b000, 0b000, 0b000, 0b000},  // space
};

static int glyphIndex(char c) {
  if (c >= '0' && c <= '9') return c - '0';
  if (c == 'k') return 10;
  if (c == 'm') return 11;
  if (c == '.') return 12;
  return 13;
}

void display::pixel(int row, int col, uint32_t color) {
  if (row < 0 || row > 4 || col < 0 || col > 9) return;
  int i = LED_MAP[row][col];
  if (i >= 0) leds[i] = CRGB(color);
}

static void addPixel(int row, int col, CRGB c) {
  if (row < 0 || row > 4 || col < 0 || col > 9) return;
  int i = LED_MAP[row][col];
  if (i >= 0) leds[i] |= c;  // keep the brighter channel
}

void display::begin(uint8_t brightness) {
  FastLED.addLeds<WS2812B, PIN_LED_DATA, GRB>(leds, NUM_LEDS);
  FastLED.setBrightness(brightness);
  FastLED.clear(true);
}
void display::clear() { FastLED.clear(); }
void display::show() { FastLED.show(); }
void display::fill(uint32_t color) { fill_solid(leds, NUM_LEDS, CRGB(color)); }

// Geometry: matrix centre and half-extents, in pixel units. The matrix is wider
// than tall, so the needle is drawn on an ellipse that fills the lens.
static const float CX = 4.5f, CY = 2.0f, RAD_X = 4.6f, RAD_Y = 2.4f;

void display::needle(float angleDeg, uint32_t headColor, uint8_t level) {
  clear();
  float a = angleDeg * DEG_TO_RAD;
  float sx = sinf(a), sy = -cosf(a);
  CRGB head = CRGB(headColor);
  head.nscale8_video(level);
  CRGB tail = CRGB(0x5A5A64);
  tail.nscale8_video(level);
  // walk from centre to tip (head) and centre to tail, light the nearest pixels
  for (int s = -10; s <= 18; s++) {
    float t = s / 18.0f;  // -0.55 .. 1.0
    float x = CX + sx * RAD_X * t;
    float y = CY + sy * RAD_Y * t;
    int col = (int)lroundf(x - 0.0f);
    int row = (int)lroundf(y);
    CRGB c = (t >= 0) ? head : tail;
    if (t > 0.75f) {
      // brighter tip
      c = head;
    } else if (t >= 0) {
      c.nscale8_video(200);
    }
    addPixel(row, col, c);
  }
  // pivot pixel(s)
  addPixel(2, 4, CRGB(0x30, 0x30, 0x30));
  addPixel(2, 5, CRGB(0x30, 0x30, 0x30));
  show();
}

void display::searching(uint32_t color, uint32_t nowMs) {
  float angle = fmodf(nowMs / 8.0f, 360.0f);
  needle(angle, color, 70);
}

void display::arrived(uint32_t color, uint32_t nowMs) {
  clear();
  uint8_t b = 80 + (uint8_t)(120 * (0.5f + 0.5f * sinf(nowMs / 180.0f)));
  CRGB c = CRGB(color);
  c.nscale8_video(b);
  for (int r = 0; r < 5; r++)
    for (int col = 0; col < 10; col++) {
      float dx = (col - CX) / RAD_X, dy = (r - CY) / RAD_Y;
      float d = sqrtf(dx * dx + dy * dy);
      if (d > 0.55f && d < 1.05f) addPixel(r, col, c);
    }
  addPixel(2, 4, c);
  addPixel(2, 5, c);
  show();
}

static void drawGlyph(int g, int x0, uint32_t color) {
  for (int r = 0; r < 5; r++)
    for (int c = 0; c < 3; c++)
      if ((GLYPHS[g][r] >> (2 - c)) & 1) display::pixel(r, x0 + c, color);
}

void display::digit(int d, uint32_t color) {
  clear();
  drawGlyph(glyphIndex('0' + (d % 10)), 4, color);
  show();
}

void display::progress(float p, uint32_t color) {
  clear();
  p = constrain(p, 0.0f, 1.0f);
  int cols = (int)ceilf(p * 10.0f);
  for (int c = 0; c < cols; c++)
    for (int r = 0; r < 5; r++) pixel(r, c, color);
  show();
}

void display::scroll(const char *text, uint32_t color, uint16_t stepMs) {
  int len = strlen(text);
  int width = len * 4;
  for (int x = 10; x > -width; x--) {
    clear();
    for (int i = 0; i < len; i++) drawGlyph(glyphIndex(text[i]), x + i * 4, color);
    show();
    delay(stepMs);
  }
}

void display::cross(uint32_t color) {
  clear();
  for (int i = 0; i < 5; i++) {
    pixel(i, 2 + i, color);
    pixel(4 - i, 2 + i, color);
  }
  show();
}

void display::tick(uint32_t color) {
  clear();
  pixel(2, 2, color);
  pixel(3, 3, color);
  pixel(4, 4, color);
  pixel(3, 5, color);
  pixel(2, 6, color);
  pixel(1, 7, color);
  pixel(0, 8, color);
  show();
}

void display::kaaba(uint32_t color) {
  clear();
  CRGB dim = CRGB(color);
  dim.nscale8_video(90);
  for (int r = 1; r <= 4; r++)
    for (int col = 3; col <= 6; col++) addPixel(r, col, r == 2 ? CRGB(color) : dim);  // gold band near the top
  show();
}


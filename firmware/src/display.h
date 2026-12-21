#pragma once
#include <Arduino.h>

namespace display {
void begin(uint8_t brightness);
void clear();
void show();
void fill(uint32_t color);
// Draw the two-tone needle. angleDeg: 0 = towards the top edge of the device, clockwise.
void needle(float angleDeg, uint32_t headColor, uint8_t level = 255);
// Slow rotating dim needle used while there is no target / no fix.
void searching(uint32_t color, uint32_t nowMs);
// Pulsing ring used when you are standing at the saved spot.
void arrived(uint32_t color, uint32_t nowMs);
// Big centred digit, e.g. slot number.
void digit(int d, uint32_t color);
// Left-to-right progress bar, 0..1.
void progress(float p, uint32_t color);
// Scroll text once (blocking). Supports 0-9, a-z, '.', ' '.
void scroll(const char *text, uint32_t color, uint16_t stepMs = 90);
void cross(uint32_t color);
// Small square, like the Kaaba: shown when Qibla mode starts.
void kaaba(uint32_t color);
void tick(uint32_t color);
void pixel(int row, int col, uint32_t color);
}  // namespace display

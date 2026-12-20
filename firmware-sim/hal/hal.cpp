// Glue between the unmodified firmware and the web page.
#include <Arduino.h>
#include <FastLED.h>
#include <Preferences.h>
#include <Wire.h>
#include <esp_sleep.h>
#include <emscripten.h>

HardwareSerial Serial1;
TwoWire Wire;
CFastLED FastLED;

EM_JS(double, js_now, (), { return Module.hal.now(); });
EM_ASYNC_JS(void, js_sleep, (int ms), { await Module.hal.sleep(ms); });
EM_JS(int, js_pin, (int p), { return Module.hal.pin(p); });
EM_JS(void, js_pin_mode, (int p, int m), { Module.hal.pinMode(p, m); });
EM_JS(int, js_vbat, (), { return Module.hal.vbat(); });
EM_JS(void, js_pin_write, (int p, int v), { Module.hal.pinWrite(p, v); });
EM_JS(int, js_uart_avail, (), { return Module.hal.uartAvail(); });
EM_JS(int, js_uart_read, (), { return Module.hal.uartRead(); });
EM_JS(double, js_heading, (), { return Module.hal.heading(); });
EM_JS(void, js_leds, (const uint8_t *p, int n, int br), { Module.hal.leds(HEAPU8.subarray(p, p + n * 3), br); });
EM_JS(double, js_nvs_get, (const char *ns, const char *k, double d), { return Module.hal.nvsGet(UTF8ToString(ns), UTF8ToString(k), d); });
EM_JS(void, js_nvs_put, (const char *ns, const char *k, double v), { Module.hal.nvsPut(UTF8ToString(ns), UTF8ToString(k), v); });
EM_JS(void, js_nvs_clear, (const char *ns), { Module.hal.nvsClear(UTF8ToString(ns)); });
EM_ASYNC_JS(void, js_deep_sleep, (), { await Module.hal.deepSleep(); });

// The firmware busy-waits in a few places (erase countdown). A real ESP32 keeps reading the pins
// meanwhile; here we must hand control back to the page now and then so the button can change.
static int spins = 0;
static void yieldIfSpinning() { if (++spins > 64) { spins = 0; js_sleep(1); } }
uint32_t millis() { yieldIfSpinning(); return (uint32_t)js_now(); }
void delay(uint32_t ms) { spins = 0; js_sleep((int)ms); }
void pinMode(uint8_t p, uint8_t m) { js_pin_mode(p, m); }
int digitalRead(uint8_t p) { return js_pin(p); }
void digitalWrite(uint8_t p, uint8_t v) { js_pin_write(p, v); }
void analogReadResolution(int) {}
uint32_t analogReadMilliVolts(uint8_t) { return (uint32_t)js_vbat() / 2; }  // behind the 1M/1M divider
int HardwareSerial::available() { return js_uart_avail(); }
int HardwareSerial::read() { return js_uart_read(); }

void hal_leds_show(const CRGB *leds, int n, uint8_t br) { js_leds((const uint8_t *)leds, n, br); }
static_assert(sizeof(CRGB) == 3, "CRGB must be 3 bytes");

double Preferences::get(const char *k, double d) { return js_nvs_get(ns, k, d); }
void Preferences::put(const char *k, double v) { if (!ro) js_nvs_put(ns, k, v); }
bool Preferences::clear() { if (!ro) js_nvs_clear(ns); return true; }

void esp_deep_sleep_start() { js_deep_sleep(); }

// ---- simulated magnetometers. Field direction comes from the phone's compass. ----
static uint8_t i2cAddr = 0, regPtr = 0, nWritten = 0, rx[16], rxLen = 0, rxPos = 0;
static bool mmcDone = false;
bool TwoWire::begin(int, int, uint32_t) { return true; }
void TwoWire::beginTransmission(uint8_t a) { i2cAddr = a; nWritten = 0; }
size_t TwoWire::write(uint8_t b) {
  if (nWritten++ == 0) regPtr = b;
  else if (i2cAddr == 0x30 && regPtr == 0x1B && (b & 0x01)) mmcDone = true;  // Take_meas_M
  return 1;
}
uint8_t TwoWire::endTransmission(bool) { return (i2cAddr == 0x2C || i2cAddr == 0x30) ? 0 : 2; }
uint8_t TwoWire::requestFrom(uint8_t a, uint8_t n) {
  if ((a != 0x2C && a != 0x30) || n > 16) return 0;
  double h = js_heading() * DEG_TO_RAD;  // heading = direction the device's top edge points
  uint8_t regs[64] = {0};
  if (a == 0x2C) {  // QMC5883P, +/-8 G: 3750 LSB/G, field ~0.4 G
    int16_t x = (int16_t)lround(1500 * cos(h)), y = (int16_t)lround(1500 * sin(h)), z = 400;
    regs[0x00] = 0x80;
    regs[0x01] = x & 0xFF; regs[0x02] = (x >> 8) & 0xFF;
    regs[0x03] = y & 0xFF; regs[0x04] = (y >> 8) & 0xFF;
    regs[0x05] = z & 0xFF; regs[0x06] = (z >> 8) & 0xFF;
    regs[0x09] = 1;
  } else {  // MMC5603NJ: 20-bit unsigned, 524288 = 0 G, 16384 counts/G
    uint32_t x = (uint32_t)lround(524288 + 6554 * cos(h)), y = (uint32_t)lround(524288 + 6554 * sin(h)), z = 524288 + 1600;
    regs[0x00] = x >> 12; regs[0x01] = (x >> 4) & 0xFF; regs[0x06] = (x & 0xF) << 4;
    regs[0x02] = y >> 12; regs[0x03] = (y >> 4) & 0xFF; regs[0x07] = (y & 0xF) << 4;
    regs[0x04] = z >> 12; regs[0x05] = (z >> 4) & 0xFF; regs[0x08] = (z & 0xF) << 4;
    regs[0x18] = mmcDone ? 0x40 : 0x00;
    regs[0x39] = 0x10;
  }
  for (uint8_t i = 0; i < n; i++) rx[i] = regs[(regPtr + i) & 63];
  rxLen = n; rxPos = 0;
  return n;
}
int TwoWire::read() { return rxPos < rxLen ? rx[rxPos++] : -1; }

// ---- run the sketch: setup() once, loop() forever, yielding to the browser between passes ----
void setup();
void loop();
int main() {
  setup();
  for (;;) { loop(); spins = 0; js_sleep(0); }
}

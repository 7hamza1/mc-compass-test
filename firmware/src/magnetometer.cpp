// 3-axis magnetometer drivers, written from the vendor datasheets (no third-party code).
//   v2 board:       MEMSIC MMC5603NJ (I2C 0x30), datasheet Rev. B.
//   original board: QST QMC5883P (I2C 0x2C). Values marked VERIFY: check on the first board.
// Both return field in milligauss so calibration works the same way.
#include "magnetometer.h"
#include <Preferences.h>
#include <Wire.h>
#include "config.h"

static float offX = 0, offY = 0, sclX = 1, sclY = 1;

#if MAG_MMC5603
static const uint8_t ADDR = 0x30;
static const uint8_t REG_XOUT0 = 0x00;   // X0 X1 Y0 Y1 Z0 Z1 X2 Y2 Z2 (20-bit, unsigned)
static const uint8_t REG_STATUS1 = 0x18; // bit6 Meas_m_done
static const uint8_t REG_CTRL0 = 0x1B;   // bit0 Take_meas_M, bit3 Do_Set, bit4 Do_Reset, bit5 Auto_SR_en
static const uint8_t REG_CTRL1 = 0x1C;   // bit7 Sw_reset, bits1:0 bandwidth
static const uint8_t REG_PRODUCT_ID = 0x39;  // reads 0x10
#else
static const uint8_t ADDR = 0x2C;
static const uint8_t REG_CHIPID = 0x00;   // reads 0x80
static const uint8_t REG_XOUT_L = 0x01;   // X L/H, Y L/H, Z L/H
static const uint8_t REG_CTRL1 = 0x0A;
static const uint8_t REG_CTRL2 = 0x0B;
static const uint8_t REG_AXIS_SIGN = 0x29;
#endif

static void w8(uint8_t reg, uint8_t v) {
  Wire.beginTransmission(ADDR);
  Wire.write(reg);
  Wire.write(v);
  Wire.endTransmission();
}

static bool rN(uint8_t reg, uint8_t *buf, uint8_t n) {
  Wire.beginTransmission(ADDR);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom(ADDR, n) != n) return false;
  for (uint8_t i = 0; i < n; i++) buf[i] = Wire.read();
  return true;
}

static void loadCal() {
  Preferences p;
  p.begin("cal", true);
  offX = p.getFloat("ox", 0);
  offY = p.getFloat("oy", 0);
  sclX = p.getFloat("sx", 1);
  sclY = p.getFloat("sy", 1);
  p.end();
}

bool mag::begin() {
  Wire.begin(PIN_I2C_SDA, PIN_I2C_SCL, 400000);
  uint8_t id = 0;
#if MAG_MMC5603
  w8(REG_CTRL1, 0x80);  // software reset (re-reads OTP, needs 20 ms)
  delay(25);
  if (!rN(REG_PRODUCT_ID, &id, 1) || id != 0x10) return false;
  w8(REG_CTRL1, 0x00);  // bandwidth 00 = 6.6 ms per measurement, lowest noise
  w8(REG_CTRL0, 0x08);  // one SET pulse to clear any magnetisation of the sensor
  delay(1);
#else
  if (!rN(REG_CHIPID, &id, 1)) return false;
  w8(REG_AXIS_SIGN, 0x06);  // VERIFY: datasheet init example (axis sign)
  w8(REG_CTRL2, 0x08);      // VERIFY: set/reset on, +/-8 G range
  w8(REG_CTRL1, 0xCD);      // VERIFY: normal mode, ODR 200 Hz, OSR
#endif
  loadCal();
  return true;
}

bool mag::read(float &x, float &y, float &z) {
#if MAG_MMC5603
  w8(REG_CTRL0, 0x21);  // Take_meas_M with automatic SET/RESET (removes sensor offset drift)
  uint32_t t0 = millis();
  uint8_t st = 0;
  do {
    delay(2);
    if (!rN(REG_STATUS1, &st, 1)) return false;
  } while (!(st & 0x40) && millis() - t0 < 20);
  if (!(st & 0x40)) return false;
  uint8_t b[9];
  if (!rN(REG_XOUT0, b, 9)) return false;
  int32_t rx = ((uint32_t)b[0] << 12) | ((uint32_t)b[1] << 4) | (b[6] >> 4);
  int32_t ry = ((uint32_t)b[2] << 12) | ((uint32_t)b[3] << 4) | (b[7] >> 4);
  int32_t rz = ((uint32_t)b[4] << 12) | ((uint32_t)b[5] << 4) | (b[8] >> 4);
  // 20-bit: zero field = 524288 counts, 16384 counts per gauss
  x = (rx - 524288) * (1000.0f / 16384.0f);
  y = (ry - 524288) * (1000.0f / 16384.0f);
  z = (rz - 524288) * (1000.0f / 16384.0f);
#else
  uint8_t b[6];
  if (!rN(REG_XOUT_L, b, 6)) return false;
  // +/-8 G range: 3750 LSB per gauss (VERIFY)
  x = (int16_t)(b[0] | (b[1] << 8)) * (1000.0f / 3750.0f);
  y = (int16_t)(b[2] | (b[3] << 8)) * (1000.0f / 3750.0f);
  z = (int16_t)(b[4] | (b[5] << 8)) * (1000.0f / 3750.0f);
#endif
  return true;
}

float mag::heading() {
  float x, y, z;
  if (!read(x, y, z)) return NAN;
  x = (x - offX) * sclX;
  y = (y - offY) * sclY;
#if MAG_INVERT_X
  x = -x;
#endif
#if MAG_INVERT_Y
  y = -y;
#endif
  float h = atan2f(y, x) * RAD_TO_DEG + MAG_HEADING_OFFSET_DEG + MAG_DECLINATION_DEG;
  h = fmodf(h, 360.0f);
  if (h < 0) h += 360.0f;
  return h;
}

// Hard/soft-iron calibration: user turns the compass through every direction.
void mag::calibrate(uint32_t durationMs, void (*onProgress)(float)) {
  float minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9, x, y, z;
  uint32_t t0 = millis();
  while (millis() - t0 < durationMs) {
    if (read(x, y, z)) {
      minX = min(minX, x); maxX = max(maxX, x);
      minY = min(minY, y); maxY = max(maxY, y);
    }
    if (onProgress) onProgress((millis() - t0) / (float)durationMs);
    delay(20);
  }
  if (maxX - minX < 150 || maxY - minY < 150) return;  // < 0.15 G swing = not rotated enough, keep old values
  offX = (maxX + minX) / 2;
  offY = (maxY + minY) / 2;
  float rx = (maxX - minX) / 2, ry = (maxY - minY) / 2, avg = (rx + ry) / 2;
  sclX = avg / rx;
  sclY = avg / ry;
  Preferences p;
  p.begin("cal", false);
  p.putFloat("ox", offX); p.putFloat("oy", offY);
  p.putFloat("sx", sclX); p.putFloat("sy", sclY);
  p.end();
}

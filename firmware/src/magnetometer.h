#pragma once
#include <Arduino.h>

namespace mag {
bool begin();                 // false if the magnetometer does not answer on I2C
bool read(float &x, float &y, float &z);  // milligauss
float heading();              // 0..360, 0 = device top edge points to magnetic north (+declination)
void calibrate(uint32_t durationMs, void (*onProgress)(float));
}  // namespace mag

#pragma once
#include <Arduino.h>
// ROHM BH1750FVI light sensor on the same I2C wires as the compass chip (address 0x23, ADDR pin to GND).
// Used only to receive places from the phone page that flashes its screen (no Wi-Fi, no Bluetooth).
namespace lightsensor {
bool begin();                 // call after Wire.begin(); false = no sensor fitted
bool read(uint16_t &level);   // latest reading (raw counts, bigger = brighter)
}

# 3-slot compass firmware — NO-WI-FI branch (`no-wifi-light`)

This branch has **no radio at all**. Places are sent from a phone by flashing its screen at a
BH1750 light sensor (LCSC C78960) on the compass's I2C wires (address 0x23, ADDR pin to GND).
The `main` branch keeps the Wi-Fi setup version.

**Hardware change needed:** the v2 board as drawn has no light sensor. Add U5 BH1750FVI-TR
(WSOF-6) on SDA/SCL with a 100 nF cap, ADDR and DVI wiring per the ROHM datasheet, facing up
under a clear spot of the front panel. Without it the firmware still runs; sending just does nothing.

### Light link (must match `lightlink.js` in the phone app)
- 1 bit per 100 ms, white = 1, black = 0. Frame = 16 sync bits `0xAAE4` + 64 payload bits = 8 s, repeated.
- Payload: 3 bits version 0, 2 bits slot, 25 bits `round((lat+90)*1e5)`, 26 bits `round((lon+180)*1e5)`,
  then CRC-8 (poly 0x07); all 8 bytes XORed with a fixed whitening pattern. About 1 m precision.
- Decoder (`src/lightdecode.cpp`): adaptive bright/dark threshold over 3 s, re-times on every edge,
  only accepts a frame with a good CRC. Pixels switch off while a phone is flashing so they don't
  shine into the sensor. PC test: 900 simulated sends at 30/60/120 Hz screens, 0 wrong places.


Radio-free fork of [chaosgoo/mcompass](https://github.com/chaosgoo/mcompass) (MIT). Everything the
original did over Bluetooth, a cloud web server or a WeChat mini-program is gone, and on this branch Wi-Fi too. What is left:
GPS + magnetometer + 41 pixels (42 on the original board) + 3 saved places.

**Status:** see the branch notes above for what was checked.
**It has not run on hardware yet.** On your first board check the compass axes and heading offset in
`src/config.h`, and the slot order (`SLOT_REVERSED`).

## How the user operates it

| Action | Result |
|---|---|
| Slide switch to 1 / 2 / 3 | Big slot number flashes, then the needle (red / blue / green) points to that place |
| Hold SAVE 3 s | A bar fills up. When full, the spot you stand on is stored in the selected slot, overwriting the old one. No GPS fix yet? A white spinner waits up to 90 s and saves the moment the fix is precise (HDOP ≤ 2.5, ≥ 5 satellites). Release early = cancelled |
| Click SAVE | Scrolls the distance: `350m`, `12.4km`. Empty slot: its number flashes |
| Release SAVE before the bar is full | Short grey ✕: cancelled, nothing saved. Moving the slot switch mid-hold also cancels |
| Click 2× | Qibla mode on/off: gold needle points to the Kaaba. Works indoors (uses the last GPS position). Moving the switch leaves it |
| Phone send page | Paste a Google Maps link or coordinates, pick 1/2/3, tap Send, lay the compass face-down on the screen. Green tick + place number when it arrived (about 8-16 s) |
| Click 3× | Clear only the selected place (3-2-1 countdown in its colour, click to cancel) |
| Click 5× | Compass calibration: turn the device in every direction for 15 s |
| Click 8× | Erase all 3 places (3-2-1 countdown, click to cancel) |
| Empty slot | Its number breathes softly |
| Within 15 m of the place | Pulsing ring = you've arrived |
| Low battery | Needle blinks. Empty: shows ✕ and sleeps |

Original-board build (`USE_SLOT_SWITCH=0`, no slider): click = next slot, double-click = distance.

## Files

| File | Job |
|---|---|
| `src/config.h` | Pin map, timings, colours, declination, sensor axis fixes |
| `src/main.cpp` | Button + slot state machine, needle physics, save flow |
| `src/display.cpp` | Lens-shaped pixel matrix (41 on v2, 42 on original): needle drawn from maths (no game sprites) |
| `src/gnss.cpp` | Tiny NMEA GGA parser (own code) |
| `src/magnetometer.cpp` | MMC5603NJ driver (v2 board) and QMC5883P driver (original board) + calibration (own code, from datasheets) |
| `src/slots.cpp` | 3 places in ESP32 flash (NVS) |
| `src/lightsensor.cpp` | BH1750 driver (own code, from the datasheet) |
| `src/lightdecode.cpp` | Screen-flash decoder (pure C++, tested on a PC) |
| `prebuilt/*.bin` | Merged images, flash at 0x0 |

## Flash a prebuilt image

```
pip install esptool
esptool.py --chip esp32c3 --port <your-port> write_flash 0x0 prebuilt/compass3-v2-board.bin
```
For factory lines, the same image goes through USB-C with a pogo-pin jig, or from a browser
with ESP Web Tools.

## Build yourself

PlatformIO: `pio run -e compass3` (board with SW3) or `pio run -e compass3_original_pcb`.
Arduino IDE: install "esp32 by Espressif" 2.0.x and FastLED, open `src/` as a sketch
(add an empty `.ino`), board "ESP32C3 Dev Module", USB CDC On Boot: Enabled.

## Pin map (v2 board, `Board-v2/compass-v2.kicad_pcb`)

| GPIO | Use |
|---|---|
| 0 | GPS power switch Q4 (GPS_EN, low = GPS on) |
| 1 | Battery voltage (1M/1M divider), low-battery warning |
| 2 | LED power switch Q2/Q3 (high = LEDs on; also a boot pin, has 10k pull-up) |
| 3, 7, 8, 10 | Slot switch SW3 (MSK13C02). Firmware drives each pin low in turn to find which two pins the switch joins, so the switch's internal wiring does not matter. It learns the order the first time it sees all 3 positions |
| 4 / 5 | I2C SDA / SCL to MMC5603NJ magnetometer (U4) and BH1750 light sensor (new U5) |
| 6 | LED data (41 × XL-1615RGBC-WS2812B; top-right pixel not fitted, the needle never reaches it) |
| 9 | SAVE button SW1 (also BOOT: hold while plugging USB to force download mode) |
| 18 / 19 | USB D- / D+ |
| 20 / 21 | UART to the plug-in GPS board on J2 |

Original mcompass PCB build (`compass3_original_pcb`): QMC5883P, no slot switch, no battery sense.

Prebuilt: `prebuilt/compass3-nowifi-v2-board.bin` (flash at 0x0). Built 21 Dec 2026 with Arduino core 2.0.17: 339 KB app (the Wi-Fi build was 833 KB), compiles with no errors. Not run on hardware yet.

## Licences

New code: MIT, keep `LICENSE-mcompass-MIT.txt` (LED index map and needle physics come from mcompass).
FastLED: MIT. The original firmware also linked QMC5883LCompass (GPL-3.0) and the esphome
AsyncTCP/ESPAsyncWebServer (LGPL-3.0); none of them are in this build, so you can ship it
closed-source.

# MC Compass phone test bench

Open the page on a phone, tap **Turn on**, allow location and motion. The 3D compass then runs the
real compass firmware: your phone's GPS feeds its GPS input, your phone's compass feeds its
magnetometer, and its 41 LEDs light up on the model (v3: plain red LEDs, on or off).

- **SAVE**: tap = distance, hold 3 s = save here, 2 taps = Qibla, 3 taps = clear this place, 4 taps = Wi-Fi setup (the app shows a phone joined to it), 5 taps = calibrate, 8 taps = erase all
- **1 2 3 slider**: pick a place
- **Hold / 3D / Open / X-ray**: turn the model, take it apart, tap a part for its name
- **Sensor chips** (top left): switch to fake GPS / fake compass to test without walking

## How it works
`firmware.mjs` is the firmware's own C++ (`main.cpp`, `slots.cpp`, `display.cpp`, `gnss.cpp`,
`magnetometer.cpp`) compiled unchanged to WebAssembly. `firmware-sim/hal/` stands in for the
hardware: pins, a GPS that sends real NMEA sentences, a simulated QMC5883P on I2C, LED output, and
flash memory kept in the browser. Rebuild with `firmware-sim/build.sh`.
`test/firmware-test.mjs` runs the save, overwrite, cancel, reboot and erase flows in Node; `test/features-test.mjs` runs Qibla mode and the Wi-Fi setup page.

## Credits
Case and panel shapes: MCompass model by sindoutriqua (CC BY-NC-SA). Firmware based on
chaosgoo/mcompass (MIT). three.js (MIT) in `vendor/`.

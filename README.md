# MC Compass phone test bench — NO-WI-FI branch

This branch tests the radio-free compass: places come from a phone screen flashing at a light
sensor. **Send** (top bar) opens the real send page (`send.html`); while it flashes, the simulated
light sensor reads it and the firmware saves the place. `send.html` is also the page real users
open on their phone. Firmware source for this branch is in `firmware/`.


Open the page on a phone, tap **Turn on**, allow location and motion. The 3D compass then runs the
real compass firmware: your phone's GPS feeds its GPS input, your phone's compass feeds its
magnetometer, and its 42 LEDs light up on the model.

- **SAVE**: tap = distance, hold 3 s = save here, 2 taps = Qibla, 3 taps = clear this place, 5 taps = calibrate, 8 taps = erase all
- **1 2 3 slider**: pick a place
- **Hold / 3D / Open / X-ray**: turn the model, take it apart, tap a part for its name
- **Sensor chips** (top left): switch to fake GPS / fake compass to test without walking

## How it works
`firmware.mjs` is the firmware's own C++ (`main.cpp`, `slots.cpp`, `display.cpp`, `gnss.cpp`,
`magnetometer.cpp`) compiled unchanged to WebAssembly. `firmware-sim/hal/` stands in for the
hardware: pins, a GPS that sends real NMEA sentences, a simulated QMC5883P on I2C, LED output, and
flash memory kept in the browser. Rebuild with `firmware-sim/build.sh` (uses `firmware/src`).
`test/firmware-test.mjs` runs the save, overwrite, cancel, reboot and erase flows in Node; `test/features-test.mjs` runs Qibla mode; `test/light-test.mjs` sends three places by simulated screen flash through the real firmware.

## Credits
Case and panel shapes: MCompass model by sindoutriqua (CC BY-NC-SA). Firmware based on
chaosgoo/mcompass (MIT). three.js (MIT) in `vendor/`.

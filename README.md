# MC Compass phone test bench

Open the page on a phone, tap **Turn on**, allow location and motion. The 3D compass then runs the
real compass firmware: your phone's GPS feeds its GPS input, your phone's compass feeds its
magnetometer, and its 42 LEDs light up on the model.

- **SAVE**: tap = distance, hold 3 s = save here, 5 taps = calibrate, 8 taps = erase all
- **1 2 3 slider**: pick a place
- **Hold / 3D / Open / X-ray**: turn the model, take it apart, tap a part for its name
- **Places → Wi-Fi setup**: the page the compass shows on your phone. Paste a Google Maps link or
  coordinates (or tap **Qibla (Kaaba)**), pick place 1, 2 or 3, Save. The compass restarts and points there.
- **Sensor chips** (top left): switch to fake GPS / fake compass to test without walking

## How it works
`firmware.mjs` is the firmware's own C++ (`main.cpp`, `slots.cpp`, `display.cpp`, `gnss.cpp`,
`magnetometer.cpp`) compiled unchanged to WebAssembly. `firmware-sim/hal/` stands in for the
hardware: pins, a GPS that sends real NMEA sentences, a simulated QMC5883P on I2C, LED output, and
flash memory kept in the browser. Rebuild with `firmware-sim/build.sh`.
`setup.js` is the Wi-Fi setup page logic: it reads Maps links (`@lat,lon`, `!3d…!4d…`, `?q=`, `query=`),
plain or degrees-minutes-seconds coordinates, and writes the place into the firmware's own memory keys.
Short `maps.app.goo.gl` links are refused with a hint, because the compass has no internet to open them.
`test/setup-test.mjs` checks the link reading and that the firmware follows the great circle to the Kaaba
(58.5° from New York, not the 98° map line).

**Not in this build yet:** the 2-tap Qibla mode and the 4-tap setup trigger live in the new firmware
source, which is not in this repo. Until `firmware.mjs` is rebuilt from it, the test bench opens setup from
the Places sheet, and Qibla works as a saved place at the Kaaba.

`test/firmware-test.mjs` runs the save, overwrite, cancel, reboot and erase flows in Node.

## Credits
Case and panel shapes: MCompass model by sindoutriqua (CC BY-NC-SA). Firmware based on
chaosgoo/mcompass (MIT). three.js (MIT) in `vendor/`.

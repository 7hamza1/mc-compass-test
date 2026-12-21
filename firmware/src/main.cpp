// 3-slot compass firmware
// A stripped-down, radio-free fork of chaosgoo/mcompass (MIT, (c) 2024 Goo).
//
// What the user can do:
//   * Slide the 3-position switch (1 / 2 / 3) to pick which saved place the needle points to.
//     Each slot has its own needle colour (red / blue / green, printed beside the switch).
//   * HOLD the SAVE button for 3 s: a bar fills up; when full, the place you are standing
//     is stored in the selected slot (overwrites the old one). If the GPS does not yet have
//     a precise fix, the compass keeps waiting (up to 90 s) and saves as soon as it does.
//   * Click SAVE once: shows the distance to the selected place (e.g. "350m", "12.4km").
//   * Click 2x: Qibla mode on/off. The needle turns gold and points to the Kaaba in Makkah.
//     Works indoors too: it uses the last place the GPS saw. Moving the slot switch leaves it.
//   * Click 3x: clear the selected place only (3-2-1 countdown in its colour, click to cancel).
//   * Send a place from a phone: open the MC Compass send page, paste a Google Maps link or
//     coordinates, pick 1/2/3, tap Send and lay the compass face-down on the screen. The screen
//     flashes; the light sensor reads it (about 8-16 s), then a green tick and the place number.
//   * Click 5x: magnetometer calibration (turn the compass in every direction for 15 s).
//   * Click 8x: erase all three places (3-2-1 countdown, click to cancel).
// No radio at all: Wi-Fi and Bluetooth are never switched on. USB-C is for charging and factory flashing.
#include <Arduino.h>
#include <Preferences.h>
#include <esp_sleep.h>
#include "config.h"
#include "display.h"
#include "gnss.h"
#include "magnetometer.h"
#include "slots.h"
#include "lightdecode.h"
#include "lightsensor.h"

static int slot = 0;
static uint32_t bannerUntil = 0;

// Qibla mode: the needle points to the Kaaba instead of a saved place
static const double KAABA_LAT = 21.422487, KAABA_LON = 39.826206;
static const uint32_t QIBLA_COLOR = 0xFFB000;
static bool qibla = false;
static double lastLat = NAN, lastLon = NAN;  // last precise GPS position, also kept in flash
static lightdecode::Decoder light;
static bool lightOk = false, lightIgnore = false;  // ignore repeats of a place we already took

// ---------- helpers ----------
static double toRad(double d) { return d * DEG_TO_RAD; }

static double bearingDeg(double la1, double lo1, double la2, double lo2) {
  double p1 = toRad(la1), p2 = toRad(la2), dl = toRad(lo2 - lo1);
  double y = sin(dl) * cos(p2);
  double x = cos(p1) * sin(p2) - sin(p1) * cos(p2) * cos(dl);
  double b = atan2(y, x) * RAD_TO_DEG;
  return fmod(b + 360.0, 360.0);
}

static double distanceM(double la1, double lo1, double la2, double lo2) {
  double dp = toRad(la2 - la1), dl = toRad(lo2 - lo1);
  double a = sin(dp / 2) * sin(dp / 2) + cos(toRad(la1)) * cos(toRad(la2)) * sin(dl / 2) * sin(dl / 2);
  return 6371000.0 * 2 * atan2(sqrt(a), sqrt(1 - a));
}

#if USE_SLOT_SWITCH
#include <Preferences.h>
// Learned mapping "pin-pair sum -> slot", filled as the user slides through the positions.
static int8_t learned[6] = {-1, -1, -1, -1, -1, -1};
static uint8_t seenMask = 0;  // bit per pair-sum seen

static int scanPairSum() {
  // Drive one contact LOW at a time and see which other contact follows it.
  int found = -1;
  for (int i = 0; i < 4 && found < 0; i++) {
    for (int k = 0; k < 4; k++) pinMode(SLOT_PINS[k], INPUT_PULLUP);
    pinMode(SLOT_PINS[i], OUTPUT);
    digitalWrite(SLOT_PINS[i], LOW);
    delayMicroseconds(30);
    for (int j = i + 1; j < 4; j++)
      if (digitalRead(SLOT_PINS[j]) == LOW) { found = i + j; break; }
  }
  for (int k = 0; k < 4; k++) pinMode(SLOT_PINS[k], INPUT_PULLUP);
  return found;  // -1 = between positions
}

static void learnPairSum(int sum) {
  if (seenMask & (1 << sum)) return;
  seenMask |= 1 << sum;
  int n = 0, order[6];
  for (int s = 0; s < 6; s++) if (seenMask & (1 << s)) order[n++] = s;
  if (n != 3) return;  // only trust a mapping once exactly 3 positions have been seen
  for (int s = 0; s < 6; s++) learned[s] = -1;
  for (int r = 0; r < 3; r++) learned[order[r]] = r;
  Preferences p; p.begin("sw", false); p.putUChar("seen", seenMask); p.end();
}

static int readSlotSwitch() {
  static int last = 0, candidate = -1, stable = 0;
  int sum = scanPairSum();
  if (sum < 0) return last;  // mid-travel: keep the previous slot
  learnPairSum(sum);
  int s = learned[sum] >= 0 ? learned[sum] : SLOT_BY_PAIRSUM[sum];
  if (s < 0) return last;
#if SLOT_REVERSED
  s = NUM_SLOTS - 1 - s;
#endif
  if (s == candidate) { if (++stable >= 3) last = s; }  // 3 equal reads in a row
  else { candidate = s; stable = 1; }
  return last;
}

static void slotSwitchBegin() {
  Preferences p; p.begin("sw", true); uint8_t m = p.getUChar("seen", 0); p.end();
  for (int s = 0; s < 6; s++) if (m & (1 << s)) learnPairSum(s);
}
#else
static int readSlotSwitch() { return slots::lastSelected(); }
static void slotSwitchBegin() {}
#endif

static uint32_t slotColor() { return SLOT_COLORS[slot]; }

static void showBanner() {
  bannerUntil = millis() + 900;
  display::digit(slot + 1, slotColor());
}

#ifdef PIN_VBAT_ADC
static uint16_t batteryMv() {  // 1M/1M divider + 100 nF: average a few reads
  uint32_t a = 0;
  for (int i = 0; i < 8; i++) a += analogReadMilliVolts(PIN_VBAT_ADC);
  return (uint16_t)(a / 8 * 2);
}
#else
static uint16_t batteryMv() { return 0; }  // no sense divider: battery features off
#endif

// ---------- needle physics (spring-damper, carried over from mcompass) ----------
static float needleAngle = 0, needleVel = 0;
static float stepNeedle(float target, float dt) {
  float diff = target - needleAngle;
  while (diff > 180) diff -= 360;
  while (diff < -180) diff += 360;
  float acc = 60.0f * diff - 6.0f * needleVel;
  needleVel += acc * dt;
  needleAngle = fmodf(needleAngle + needleVel * dt + 360.0f, 360.0f);
  return needleAngle;
}

// ---------- actions ----------
static void showDistance() {
  const auto &s = slots::get(slot);
  const auto &f = gnss::fix();
  char buf[16];
  if (!s.used) { showBanner(); return; }  // empty: flash the slot number, nothing to measure
  if (!f.valid) { display::cross(0x806000); delay(600); return; }
  double d = distanceM(f.lat, f.lon, s.lat, s.lon);
  if (d < 1000) snprintf(buf, sizeof buf, "%dm", (int)d);
  else if (d < 100000) snprintf(buf, sizeof buf, "%.1fkm", d / 1000.0);
  else snprintf(buf, sizeof buf, "%dkm", (int)(d / 1000.0));
  display::scroll(buf, slotColor());
}

static void loadLastFix() {
  Preferences p;
  p.begin("pos", true);
  if (p.getBool("ok", false)) { lastLat = p.getDouble("la", 0); lastLon = p.getDouble("lo", 0); }
  p.end();
}

// Remember where we were, for Qibla indoors. Only writes flash after moving more than 1 km.
static void rememberFix() {
  if (!gnss::good()) return;
  const auto &f = gnss::fix();
  bool far = isnan(lastLat) || distanceM(f.lat, f.lon, lastLat, lastLon) > 1000;
  if (!far) return;
  lastLat = f.lat; lastLon = f.lon;
  Preferences p;
  p.begin("pos", false);
  p.putBool("ok", true); p.putDouble("la", lastLat); p.putDouble("lo", lastLon);
  p.end();
}

static void toggleQibla() {
  qibla = !qibla;
  if (qibla) { display::kaaba(QIBLA_COLOR); bannerUntil = millis() + 900; }
  else showBanner();
}

static void doCalibrate() {
  for (int i = 3; i > 0; i--) { display::digit(i, 0x00FF60); delay(700); }
  mag::calibrate(15000, [](float p) { display::progress(p, 0x00FF60); });
  display::tick(0x00FF60);
  delay(800);
}

static bool buttonDown() { return digitalRead(PIN_BUTTON) == LOW; }

static void doClearSlot() {
  if (!slots::get(slot).used) { showBanner(); return; }
  for (int i = 3; i > 0; i--) {
    display::digit(i, slotColor());
    uint32_t t = millis();
    while (millis() - t < 1000) if (buttonDown()) { display::cross(0x606060); delay(600); return; }
  }
  slots::clear(slot);
  display::tick(slotColor());
  delay(800);
}

static void doEraseAll() {
  for (int i = 3; i > 0; i--) {
    display::digit(i, 0xFF2020);
    uint32_t t = millis();
    while (millis() - t < 1000) if (buttonDown()) { display::cross(0x606060); delay(600); return; }
  }
  slots::eraseAll();
  display::tick(0xFF2020);
  delay(800);
}

// ---------- save flow ----------
static bool savePending = false;
static uint32_t saveRequestedAt = 0;

static void finishSave() {
  const auto &f = gnss::fix();
  slots::save(slot, f.lat, f.lon);
  savePending = false;
  display::tick(0x20FF40);
  delay(600);
  for (int i = 0; i < 3; i++) {
    display::digit(slot + 1, slotColor()); delay(220);
    display::clear(); display::show(); delay(140);
  }
}

// ---------- button state machine ----------
static uint32_t pressStart = 0, lastRelease = 0;
static bool wasDown = false, holdConsumed = false;
static int clicks = 0;

static void handleClicks(int n) {
  if (savePending) { savePending = false; display::cross(0x606060); delay(500); return; }
#if USE_SLOT_SWITCH
  if (n == 1) { if (qibla) toggleQibla(); else showDistance(); }
  if (n == 2) toggleQibla();
#else
  if (n == 1) { qibla = false; slot = (slot + 1) % NUM_SLOTS; slots::setLastSelected(slot); showBanner(); }
  if (n == 2) showDistance();
  if (n == 6) toggleQibla();  // button-only board: 2 clicks is already "distance"
#endif
  if (n == 3) doClearSlot();
  if (n == 5) doCalibrate();
  if (n == 8) doEraseAll();
}

static void serviceButton(uint32_t now) {
  bool down = buttonDown();
  if (down && !wasDown) { pressStart = now; holdConsumed = false; }
  if (down) {
    uint32_t held = now - pressStart;
    if (!holdConsumed && held > HOLD_ARM_MS) {
      float p = (held - HOLD_ARM_MS) / (float)(HOLD_TO_SAVE_MS - HOLD_ARM_MS);
      display::progress(p, slotColor());
      if (held >= HOLD_TO_SAVE_MS) {
        holdConsumed = true;
        savePending = true;
        qibla = false;
        saveRequestedAt = now;
        clicks = 0;
      }
    }
  }
  if (!down && wasDown) {
    uint32_t held = now - pressStart;
    if (held < HOLD_ARM_MS) { clicks++; lastRelease = now; }
    // released between arm and full = cancelled, nothing saved: say so with a short grey cross
    else if (!holdConsumed) { display::cross(0x606060); delay(400); }
  }
  if (!down && clicks > 0 && now - lastRelease > MULTI_CLICK_GAP_MS) {
    int n = clicks; clicks = 0;
    handleClicks(n);
  }
  wasDown = down;
}

// ---------- main ----------
void setup() {
  // Bluetooth and Wi-Fi are never initialised.
  pinMode(PIN_BUTTON, INPUT_PULLUP);
#ifdef PIN_LED_EN
  pinMode(PIN_LED_EN, OUTPUT);
  digitalWrite(PIN_LED_EN, HIGH);  // pixel supply on
  delay(2);
#endif
  slotSwitchBegin();
  analogReadResolution(12);

  display::begin(BRIGHTNESS);
  slots::begin();
  loadLastFix();
  gnss::begin();
  if (!mag::begin()) {
    while (true) { display::scroll("100", 0xFF0000); }  // sensor error code
  }
  lightOk = lightsensor::begin();  // shares the compass chip's I2C wires
  for (int i = 0; i < 4; i++) slot = readSlotSwitch();
  showBanner();
}

void loop() {
  static uint32_t lastFrame = 0, lastBatt = 0;
  static uint16_t vbat = 4000;
  uint32_t now = millis();
  gnss::poll();

  // Phone screen flashing at the light sensor? Read it every ~5 ms, whatever else is on screen.
  static uint32_t lastLight = 0;
  if (lightOk && now - lastLight >= 5) {
    lastLight = now;
    uint16_t lv;
    if (lightsensor::read(lv) && light.feed(now, lv) && !lightIgnore) {
      const auto &p = light.place();
      slots::save(p.slot, p.lat, p.lon);
      lightIgnore = true;  // the phone keeps repeating; take it once
      qibla = false; savePending = false;
      display::tick(0x20FF40); delay(500);
      for (int i = 0; i < 3; i++) {
        display::digit(p.slot + 1, SLOT_COLORS[p.slot]); delay(220);
        display::clear(); display::show(); delay(140);
      }
      bannerUntil = 0;
    }
    if (!light.busy(now)) lightIgnore = false;
  }

  static uint32_t lastScan = 0;
  int s = slot;
  if (now - lastScan >= 20) { lastScan = now; s = readSlotSwitch(); }
  if (s != slot) {
    slot = s;
    savePending = false;
    qibla = false;
    if (wasDown) holdConsumed = true;  // switch moved mid-hold: cancel, never save into the new slot
    showBanner();
  }

  serviceButton(now);
  if (wasDown && now - pressStart > HOLD_ARM_MS && !holdConsumed) return;  // progress bar on screen

  if (now - lastBatt > 5000) {
    lastBatt = now;
    vbat = batteryMv();
    if (vbat > 1000 && vbat < VBAT_EMPTY_MV) {
      display::cross(0x400000); delay(1500); display::clear(); display::show();
      gnss::power(false);
#ifdef PIN_LED_EN
      digitalWrite(PIN_LED_DATA, LOW);
      digitalWrite(PIN_LED_EN, LOW);   // cut the pixels' idle current
#endif
      esp_deep_sleep_start();  // user turns power off/on after charging
    }
  }

  if (now - lastFrame < 16) return;  // ~60 fps
  float dt = (now - lastFrame) / 1000.0f;
  if (dt > 0.1f) dt = 0.1f;
  lastFrame = now;

  rememberFix();
  if (now < bannerUntil) return;

  if (lightOk && light.busy(now) && !lightIgnore) {  // receiving: pixels off so they don't shine into the sensor
    display::clear(); display::show();
    return;
  }

  if (savePending) {
    if (gnss::good()) { finishSave(); return; }
    if (now - saveRequestedAt > SAVE_WAIT_FIX_MS) { savePending = false; display::cross(0xFF2020); delay(1200); return; }
    display::searching(0xFFFFFF, now);  // white spinner = waiting for satellites
    return;
  }

  const auto &target = slots::get(slot);
  const auto &f = gnss::fix();
  bool lowBlink = vbat > 1000 && vbat < VBAT_LOW_MV && (now / 500) % 4 == 0;  // <1 V = no sense divider fitted

  if (qibla) {
    double la = f.valid ? f.lat : lastLat, lo = f.valid ? f.lon : lastLon;
    if (isnan(la)) { display::searching(QIBLA_COLOR, now); return; }  // never had a fix yet
    if (distanceM(la, lo, KAABA_LAT, KAABA_LON) < 50) { display::arrived(QIBLA_COLOR, now); return; }
    float h = mag::heading();
    if (isnan(h)) return;
    float rel = fmodf((float)bearingDeg(la, lo, KAABA_LAT, KAABA_LON) - h + 360.0f, 360.0f);
    display::needle(stepNeedle(rel, dt), QIBLA_COLOR, lowBlink ? 60 : 255);
    return;
  }

  if (!target.used) {
    // empty slot: dim, slowly breathing slot number. Hold SAVE to store this place.
    float k = (40 + 40 * (0.5f + 0.5f * sinf(now / 400.0f))) / 255.0f;
    uint32_t c = slotColor();
    uint32_t dim = ((uint32_t)(((c >> 16) & 0xFF) * k) << 16) | ((uint32_t)(((c >> 8) & 0xFF) * k) << 8) |
                   (uint32_t)((c & 0xFF) * k);
    display::digit(slot + 1, dim);
    return;
  }
  if (!f.valid) { display::searching(slotColor(), now); return; }

  double dist = distanceM(f.lat, f.lon, target.lat, target.lon);
  if (dist < ARRIVED_RADIUS_M) { display::arrived(slotColor(), now); return; }

  float heading = mag::heading();
  if (isnan(heading)) return;
  float rel = fmodf((float)bearingDeg(f.lat, f.lon, target.lat, target.lon) - heading + 360.0f, 360.0f);
  float shown = stepNeedle(rel, dt);
  display::needle(shown, slotColor(), lowBlink ? 60 : 255);
}

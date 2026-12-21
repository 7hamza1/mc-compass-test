// Three saved locations kept in ESP32 NVS (flash with wear levelling).
#include "slots.h"
#include <Preferences.h>
#include "config.h"

static slots::Slot s[NUM_SLOTS];
static int last = 0;

void slots::begin() {
  Preferences p;
  p.begin("slots", true);
  for (int i = 0; i < NUM_SLOTS; i++) {
    char k[6];
    snprintf(k, sizeof k, "u%d", i); s[i].used = p.getBool(k, false);
    snprintf(k, sizeof k, "a%d", i); s[i].lat = p.getDouble(k, 0);
    snprintf(k, sizeof k, "o%d", i); s[i].lon = p.getDouble(k, 0);
  }
  last = p.getInt("last", 0);
  p.end();
}

const slots::Slot &slots::get(int i) { return s[constrain(i, 0, NUM_SLOTS - 1)]; }

void slots::save(int i, double lat, double lon) {
  i = constrain(i, 0, NUM_SLOTS - 1);
  s[i].used = true;
  s[i].lat = lat;
  s[i].lon = lon;
  Preferences p;
  p.begin("slots", false);
  char k[6];
  snprintf(k, sizeof k, "u%d", i); p.putBool(k, true);
  snprintf(k, sizeof k, "a%d", i); p.putDouble(k, lat);
  snprintf(k, sizeof k, "o%d", i); p.putDouble(k, lon);
  p.end();
}

void slots::clear(int i) {
  i = constrain(i, 0, NUM_SLOTS - 1);
  s[i] = Slot();
  Preferences p;
  p.begin("slots", false);
  char k[6];
  snprintf(k, sizeof k, "u%d", i); p.putBool(k, false);
  p.end();
}

void slots::eraseAll() {
  Preferences p;
  p.begin("slots", false);
  p.clear();
  p.end();
  for (auto &x : s) x = Slot();
  last = 0;
}

int slots::lastSelected() { return last; }
void slots::setLastSelected(int i) {
  last = i;
  Preferences p;
  p.begin("slots", false);
  p.putInt("last", i);
  p.end();
}

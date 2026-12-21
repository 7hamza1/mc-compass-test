#pragma once
#include <Arduino.h>

namespace slots {
struct Slot {
  bool used = false;
  double lat = 0, lon = 0;
};
void begin();
const Slot &get(int i);
void save(int i, double lat, double lon);   // overwrites whatever was there
void clear(int i);                          // empty one slot
void eraseAll();
int lastSelected();                         // button-only mode remembers the slot
void setLastSelected(int i);
}  // namespace slots

// Minimal NMEA GGA parser for the ATGM336H (GPS+BDS) or any NMEA receiver.
// Written from the NMEA 0183 sentence format; no third-party code.
#include "gnss.h"
#include "config.h"

static gnss::Fix g;
static char line[100];
static uint8_t pos = 0;

static double nmeaToDeg(const char *v, const char *hemi) {
  if (!*v) return 0;
  double raw = atof(v);
  int deg = (int)(raw / 100);
  double d = deg + (raw - deg * 100) / 60.0;
  if (*hemi == 'S' || *hemi == 'W') d = -d;
  return d;
}

static bool checksumOk(const char *s) {
  // s starts with '$'
  uint8_t sum = 0;
  const char *p = s + 1;
  while (*p && *p != '*') sum ^= (uint8_t)*p++;
  if (*p != '*') return false;
  return strtol(p + 1, nullptr, 16) == sum;
}

static void parseGGA(char *s) {
  // $xxGGA,time,lat,N,lon,E,quality,sats,hdop,alt,M,...
  char *f[15] = {0};
  int n = 0;
  for (char *p = s; *p && n < 15; p++) {
    if (*p == ',' || *p == '*') {
      *p = 0;
      f[n++] = p + 1;
    }
  }
  if (n < 9) return;
  int quality = atoi(f[5]);
  g.sats = (uint8_t)atoi(f[6]);
  g.hdop = *f[7] ? atof(f[7]) : 99.0f;
  if (quality > 0 && *f[1] && *f[3]) {
    g.lat = nmeaToDeg(f[1], f[2]);
    g.lon = nmeaToDeg(f[3], f[4]);
    g.valid = true;
    g.atMs = millis();
  } else {
    g.valid = false;
  }
}

void gnss::begin() {
  pinMode(PIN_GPS_EN, OUTPUT);
  power(true);
  Serial1.begin(9600, SERIAL_8N1, PIN_GPS_RX, PIN_GPS_TX);
}

void gnss::power(bool on) { digitalWrite(PIN_GPS_EN, on ? LOW : HIGH); }

void gnss::poll() {
  while (Serial1.available()) {
    char c = Serial1.read();
    if (c == '$') pos = 0;
    if (c == '\r' || c == '\n') {
      line[pos] = 0;
      if (pos > 6 && line[0] == '$' && strncmp(line + 3, "GGA", 3) == 0 && checksumOk(line))
        parseGGA(line);
      pos = 0;
      continue;
    }
    if (pos < sizeof(line) - 1) line[pos++] = c;
  }
  if (g.valid && millis() - g.atMs > 5000) g.valid = false;  // stale
}

const gnss::Fix &gnss::fix() { return g; }

bool gnss::good() {
  return g.valid && millis() - g.atMs < 3000 && g.hdop <= GOOD_FIX_MAX_HDOP &&
         g.sats >= GOOD_FIX_MIN_SATS;
}

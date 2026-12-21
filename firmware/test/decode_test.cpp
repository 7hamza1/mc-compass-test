// Build and run: g++ -O2 -std=c++17 -I../src ../src/lightdecode.cpp decode_test.cpp -o dt && ./dt
// PC test: a simulated phone screen flashes frames, a simulated BH1750 reads it.
#include "lightdecode.h"
#include <cstdio>
#include <cmath>
#include <random>
#include <vector>
using namespace lightdecode;
static std::vector<int> frameBits(int slot, double la, double lo) {
  uint8_t p[8]; pack(slot, la, lo, p);
  std::vector<int> b;
  for (int i = 15; i >= 0; i--) b.push_back((0xAAE4 >> i) & 1);
  for (int i = 0; i < 64; i++) b.push_back((p[i / 8] >> (7 - i % 8)) & 1);
  return b;
}
struct Run { bool ok; double secs; bool right; };
static Run trial(std::mt19937 &rng, double fps, int slot, double la, double lo, double noise, double bright, double dark, double startOffMs) {
  auto bits = frameBits(slot, la, lo);
  std::uniform_real_distribution<double> U(0, 1);
  std::normal_distribution<double> N(0, 1);
  double frame = 1000.0 / fps, latency = 20 + 30 * U(rng);
  // what the screen shows at time t (ms since sending started): bit chosen at each display frame
  auto screen = [&](double t) {
    if (t < 0) return 0.0;
    double ft = floor(t / frame) * frame - latency; if (ft < 0) return 0.0;
    double jitter = (U(rng) < 0.05) ? frame : 0;  // a dropped frame now and then
    long bi = (long)((ft - jitter) / LIGHT_BIT_MS); if (bi < 0) return 0.0;
    return bits[bi % bits.size()] ? bright : dark;
  };
  Decoder d;
  double t = 1000 + startOffMs;   // compass time; phone started at t=1000
  double integ = 7 + 4 * U(rng);
  while (t < 1000 + startOffMs + 40000) {
    double sum = 0; int n = 8;
    for (int i = 0; i < n; i++) sum += screen(t - 1000 - integ * i / n);
    double v = sum / n + 3 + noise * N(rng);  // +3 = light leaking around the case
    if (v < 0) v = 0;
    if (d.feed((uint32_t)t, (uint16_t)v)) {
      auto p = d.place();
      bool right = p.slot == slot && fabs(p.lat - la) < 1.1e-5 && fabs(p.lon - lo) < 1.1e-5;
      return {true, (t - 1000 - startOffMs) / 1000, right};
    }
    t += 4 + 8 * U(rng);  // the main loop reads the sensor every 4-12 ms
  }
  return {false, 0, false};
}
int main() {
  std::mt19937 rng(7);
  std::uniform_real_distribution<double> U(0, 1);
  int fails = 0, wrong = 0, total = 0; double worst = 0, sumT = 0;
  for (double fps : {30.0, 60.0, 120.0}) for (int i = 0; i < 300; i++) {
    double la = -90 + 180 * U(rng), lo = -180 + 360 * U(rng);
    int slot = (int)(3 * U(rng)) % 3;
    double bright = 30 + 300 * U(rng), dark = bright * 0.05, noise = bright * 0.06;
    auto r = trial(rng, fps, slot, la, lo, noise, bright, dark, 8000 * U(rng));
    total++;
    if (!r.ok) { fails++; printf("FAIL fps %.0f bright %.0f slot %d\n", fps, bright, slot); } else { if (!r.right) wrong++; worst = fmax(worst, r.secs); sumT += r.secs; }
  }
  printf("trials %d  failed %d  WRONG %d  avg %.1f s  worst %.1f s\n", total, fails, wrong, sumT / (total - fails), worst);
  // no phone: room light with mains flicker and someone walking past must never produce a place
  Decoder d; int falsePos = 0;
  for (uint32_t t = 0; t < 600000; t += 8) {
    double v = 200 + 40 * sin(t * 2 * M_PI / 10.0) + ((t / 3000) % 2 ? 80 : 0) + 5 * ((rng() % 100) / 100.0);
    if (d.feed(t, (uint16_t)v)) falsePos++;
  }
  printf("false places from room light (10 min): %d\n", falsePos);
  return (fails > total / 50 || wrong || falsePos) ? 1 : 0;
}

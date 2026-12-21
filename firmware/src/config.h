#pragma once
// ----------------------------------------------------------------------------
// 3-slot compass: hardware + behaviour configuration
// BOARD_V2 = 1: the new 3-slot board (KiCad files in Board-v2/). Default.
// BOARD_V2 = 0: the original mcompass PCB (button only, QMC5883P), for early tests.
// ----------------------------------------------------------------------------
#ifndef BOARD_V2
#define BOARD_V2 1
#endif

// --- pins common to both boards (ESP32-C3-MINI-1) ---
#define PIN_LED_DATA     6       // WS2812-type pixel chain (41 on v2, 42 on the original board; 100 R in series on v2)
#define PIN_BUTTON       9       // SAVE button to GND (also BOOT strap, pulled up)
#define PIN_GPS_EN       0       // P-FET gate: LOW = GPS powered
#define PIN_GPS_RX       20      // MCU RX  <- GPS TX   (GPS header pin 3)
#define PIN_GPS_TX       21      // MCU TX  -> GPS RX   (GPS header pin 4)
#define PIN_I2C_SDA      4
#define PIN_I2C_SCL      5
#define LIGHT_SENSOR_I2C 0x23   // BH1750FVI (LCSC C78960) on the same I2C wires: receives places from the phone screen

#if BOARD_V2
#define USE_SLOT_SWITCH  1
#define MAG_MMC5603      1       // MEMSIC MMC5603NJ (LCSC C404328)
#define PIN_LED_EN       2       // HIGH = pixel supply on (Q2/Q3). Also a boot strap: pulled up.
#define PIN_VBAT_ADC     1       // battery through 1M/1M divider
// 3-position slide switch SW3: all 4 contacts go to GPIOs and the firmware finds which two
// are joined, so it works whatever the switch's internal contact layout is.
static const uint8_t SLOT_PINS[4] = {3, 7, 8, 10};   // SW3 pins 1..4 (IO8 has a 4.7k pull-up)
// Which joined pair means which slot. Index = sum of the two pin indexes (0..3 each).
// Default assumes the slider bridges neighbouring contacts (1-2, 2-3, 3-4), the usual design.
// If the first board shows another layout, the firmware learns it once all 3 positions have
// been used (stored in flash), so this table only matters for the very first slides.
static const int8_t SLOT_BY_PAIRSUM[6] = {-1, 0, 0, 1, 2, 2};
#define SLOT_REVERSED    0       // set 1 if position "1" on the case reads as slot 3
#else
#define USE_SLOT_SWITCH  0
#define MAG_MMC5603      0       // original board: QMC5883P
#endif

// --- display ---
#if BOARD_V2
#define NUM_LEDS         41      // v2: top-right pixel (row 0, col 9) removed, the needle never reaches it
#else
#define NUM_LEDS         42
#endif
#define BRIGHTNESS       48      // 0-255. Pixels are the largest current draw.

// --- behaviour ---
#define NUM_SLOTS            3
#define HOLD_TO_SAVE_MS      3000   // hold SAVE this long to store the current spot
#define HOLD_ARM_MS          500    // after this the save progress bar starts
#define SAVE_WAIT_FIX_MS     90000  // keep waiting this long for a good fix after a hold
#define MULTI_CLICK_GAP_MS   400
#define GOOD_FIX_MAX_HDOP    2.5f   // only save positions at least this precise
#define GOOD_FIX_MIN_SATS    5
#define ARRIVED_RADIUS_M     15.0f  // inside this radius the needle pulses = you're here

// Magnetic declination (degrees, east positive). GPS bearings are TRUE north and the
// sensor reads MAGNETIC north. Set per sales region, or replace with a WMM model.
#define MAG_DECLINATION_DEG  0.0f
// Sensor-to-case alignment. Set on the bench once per PCB revision.
#define MAG_HEADING_OFFSET_DEG 0.0f
#define MAG_INVERT_X 0
#define MAG_INVERT_Y 0

// Slot needle colours: slot 1 red, slot 2 blue, slot 3 green
static const uint32_t SLOT_COLORS[NUM_SLOTS] = {0xFF2A1A, 0x2A6BFF, 0x22E05A};

#define VBAT_LOW_MV      3450
#define VBAT_EMPTY_MV    3300

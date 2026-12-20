// v3 Wi-Fi cost-down parts list (names and LCSC numbers only) for the part cards.
// The v3 board is not drawn yet: part spots in the 3D model are guesses.
export const BOM = [
 { "id": "mcu", "ref": "U9", "name": "ESP32-C3-MINI-1-N4 (Wi-Fi brain, kept)", "lcsc": "C2838502", "qty": 1 },
 { "id": "drv", "ref": "U10 (new, spot guessed)", "name": "TM1640 LED driver, runs the 41 red LEDs from 2 pins", "lcsc": "C20622205", "qty": 1 },
 { "id": "gps", "ref": "U11 (spot guessed)", "name": "ATGM336H-5NR32 GPS, soldered on the board", "lcsc": "C49233943", "qty": 1 },
 { "id": "ant", "ref": "ANT1 (spot guessed)", "name": "18×18 ceramic GPS antenna. Clashes with today's case: 4 mm tall, only 2.5 mm room", "lcsc": "C784395", "qty": 1 },
 { "id": "mag", "ref": "U12", "name": "MMC5603NJ compass sensor", "lcsc": "C404328", "qty": 1 },
 { "id": "leds", "ref": "LED×41", "name": "Red 0603 LED (was colour pixels)", "lcsc": "C2286", "qty": 41 },
 { "id": "chg", "ref": "U66", "name": "TP4054 battery charger", "lcsc": "C5342385", "qty": 1 },
 { "id": "ldo", "ref": "U8", "name": "ME6211C33 3.3 V regulator", "lcsc": "C82942", "qty": 1 },
 { "id": "fet", "ref": "Q1 Q2", "name": "AO3401A power switch", "lcsc": "C15127", "qty": 2 },
 { "id": "usb", "ref": "U2", "name": "USB-C 16-pin", "lcsc": "C2765186", "qty": 1 },
 { "id": "slot", "ref": "SW3", "name": "MSK13C02 3-position slide", "lcsc": "C2681569", "qty": 1 },
 { "id": "pwr", "ref": "SW2", "name": "MSK12C02 power slide (optional)", "lcsc": "C2681570", "qty": 1 },
 { "id": "btn", "ref": "SW1", "name": "TS35CA side button (save)", "lcsc": "C412366", "qty": 1 },
 { "id": "pass", "ref": "R C D", "name": "Passives, B5819W diode, charge LED", "lcsc": "basic parts", "qty": 1 },
 { "id": "pcb", "ref": "PCB", "name": "PCB 89×49 mm, 2-layer, green", "lcsc": "-", "qty": 1 },
 { "id": "bat", "ref": "BAT", "name": "LiPo 300 mAh with protection (size guessed)", "lcsc": "-", "qty": 1 },
 { "id": "front", "ref": "Front", "name": "Moulded front with light grid, snap-fit", "lcsc": "-", "qty": 1 },
 { "id": "back", "ref": "Back", "name": "Moulded back, snap-fit (no screws)", "lcsc": "-", "qty": 1 },
 { "id": "caps", "ref": "Knobs", "name": "Power, save and slot caps", "lcsc": "-", "qty": 1 },
 { "id": "panel", "ref": "Front film", "name": "Printed PET diffuser film", "lcsc": "-", "qty": 1 },
 { "id": "smt", "ref": "PCBA", "name": "Factory assembly", "lcsc": "-", "qty": 1, "virtual": true }
];
export const lineTotal = () => 0;

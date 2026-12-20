// Parts list (names and LCSC numbers only) for the part cards.
// Colour pixels + plug-in GPS board (v2), cheaper battery/case/film (cost-down).
export const BOM = [
 { "id": "mcu", "ref": "U9", "name": "ESP32-C3-MINI-1-N4 (Wi-Fi brain, kept)", "lcsc": "C2838502", "qty": 1 },
 { "id": "gps", "ref": "H5", "name": "ATGM336H-5N71 GPS module board (plug-in)", "lcsc": "C2940946 (bare module)", "qty": 1 },
 { "id": "mag", "ref": "U12", "name": "MMC5603NJ compass sensor", "lcsc": "C404328", "qty": 1 },
 { "id": "leds", "ref": "LED×41", "name": "XL-1615RGBC-WS2812B colour LED", "lcsc": "C5349954", "qty": 41 },
 { "id": "chg", "ref": "U66", "name": "TP4054 battery charger", "lcsc": "C5342385", "qty": 1 },
 { "id": "ldo", "ref": "U8", "name": "ME6211C33 3.3 V regulator", "lcsc": "C82942", "qty": 1 },
 { "id": "fet", "ref": "Q1 Q2", "name": "AO3401A power switch", "lcsc": "C15127", "qty": 2 },
 { "id": "usb", "ref": "U2", "name": "USB-C 16-pin", "lcsc": "C2765186", "qty": 1 },
 { "id": "slot", "ref": "SW3", "name": "MSK13C02 3-position slide", "lcsc": "C2681569", "qty": 1 },
 { "id": "pwr", "ref": "SW2", "name": "MSK12C02 power slide (optional)", "lcsc": "C2681570", "qty": 1 },
 { "id": "btn", "ref": "SW1", "name": "TS35CA side button (save)", "lcsc": "C412366", "qty": 1 },
 { "id": "pass", "ref": "R C D H5", "name": "Passives, diode, charge LED, GPS header", "lcsc": "basic parts", "qty": 1 },
 { "id": "pcb", "ref": "PCB", "name": "PCB 89×49 mm, 2-layer, green", "lcsc": "-", "qty": 1 },
 { "id": "bat", "ref": "BAT", "name": "LiPo 300 mAh with protection (size guessed)", "lcsc": "-", "qty": 1 },
 { "id": "front", "ref": "Front", "name": "Moulded front with light grid, snap-fit", "lcsc": "-", "qty": 1 },
 { "id": "back", "ref": "Back", "name": "Moulded back, snap-fit (no screws)", "lcsc": "-", "qty": 1 },
 { "id": "caps", "ref": "Knobs", "name": "Power, save and slot caps", "lcsc": "-", "qty": 1 },
 { "id": "panel", "ref": "Front film", "name": "Printed PET diffuser film", "lcsc": "-", "qty": 1 },
 { "id": "smt", "ref": "PCBA", "name": "Factory assembly", "lcsc": "-", "qty": 1, "virtual": true }
];
export const lineTotal = () => 0;

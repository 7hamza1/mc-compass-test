#!/bin/bash
# Rebuild ../firmware.mjs from the compass firmware sources (Firmware/src), unchanged, plus this browser HAL.
# Needs Emscripten (emsdk). Usage: ./build.sh   (or FW=/path/to/Firmware/src ./build.sh)
set -e
cd "$(dirname "$0")"
: "${FW:=$(pwd)/../firmware/src}"
em++ -O2 -std=c++17 -Ihal -I"$FW" hal/hal.cpp "$FW"/main.cpp "$FW"/display.cpp "$FW"/gnss.cpp "$FW"/magnetometer.cpp "$FW"/slots.cpp "$FW"/lightdecode.cpp "$FW"/lightsensor.cpp \
  -sASYNCIFY -sMODULARIZE=1 -sEXPORT_ES6=1 -sEXPORT_NAME=Firmware -sSINGLE_FILE=1 -sENVIRONMENT=web,node -sSTACK_SIZE=65536 -sDEFAULT_LIBRARY_FUNCS_TO_INCLUDE='$stringToNewUTF8' \
  -o ../firmware.mjs
echo "built ../firmware.mjs"

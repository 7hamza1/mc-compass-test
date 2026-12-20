#!/bin/bash
# Phones cache the page's files for ~10 minutes. Run this before each push so they fetch the new ones.
cd "$(dirname "$0")"
V=$(date +%y%m%d%H%M)
sed -i -E "s/\?v=[0-9]+/?v=$V/g" index.html app.js scene.js
echo "version $V"

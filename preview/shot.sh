#!/bin/sh
# Render preview/index.html headlessly: prints "nodes=.. crossings=.." and writes preview/<name>.png
# usage: preview/shot.sh name "query" (query e.g. "fold=3" or "focus=Z-Image Turbo")
cd "$(dirname "$0")"
C="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
URL="file://$PWD/index.html?$2"
"$C" --headless=new --disable-gpu --allow-file-access-from-files --window-size=1600,1100 --virtual-time-budget=3000 --dump-dom "$URL" 2>/dev/null | grep -o "<title>[^<]*</title>"
"$C" --headless=new --disable-gpu --hide-scrollbars --allow-file-access-from-files --force-device-scale-factor=1 --window-size=1600,1100 --virtual-time-budget=3000 --screenshot="$PWD/$1.png" "$URL" 2>/dev/null

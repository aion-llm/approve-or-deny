#!/bin/sh
# Rebuilds media/preview.gif from the deterministic demo (?demo=1&t=N freezes the demo at N seconds).
# Needs headless Chrome and ffmpeg. Usage: sh tools/preview.sh
# Set CHROME to the browser binary if it is not found automatically.
set -e
cd "$(dirname "$0")/.."
if [ -z "$CHROME" ]; then
  for c in "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" google-chrome chromium chromium-browser; do
    if command -v "$c" >/dev/null 2>&1 || [ -x "$c" ]; then CHROME="$c"; break; fi
  done
fi
[ -n "$CHROME" ] || { echo "no Chrome found: set CHROME=/path/to/chrome" >&2; exit 1; }
command -v ffmpeg >/dev/null || { echo "ffmpeg is required" >&2; exit 1; }
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
n=0
for t in 1 3 5 7 9 11 13 15 17 19 21 23 25; do
  n=$((n + 1))
  f="$tmp/f$(printf %02d "$n").png"
  # headless Chrome sometimes exits non-zero after writing the file, so judge by the file
  for try in 1 2 3; do
    "$CHROME" --headless=new --disable-gpu --hide-scrollbars --window-size=760,760 \
      --screenshot="$f" "file://$PWD/index.html?demo=1&t=$t" >/dev/null 2>&1 || true
    [ -s "$f" ] && break
  done
  [ -s "$f" ] || { echo "no screenshot for t=$t" >&2; exit 1; }
done
ffmpeg -loglevel error -y -framerate 2 -i "$tmp/f%02d.png" \
  -vf "scale=560:-1:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse" media/preview.gif
ls -l media/preview.gif

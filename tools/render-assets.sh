#!/usr/bin/env bash
# Regenerate the raster assets from the vector sources in art/.
# Requires rsvg-convert and python3 with Pillow.
set -euo pipefail
cd "$(dirname "$0")/.."

mkdir -p assets

rsvg_icon() { # size, output
  rsvg-convert -w "$1" -h "$1" art/icon.svg -o "assets/$2"
}

rsvg_icon 80  icon.png
rsvg_icon 115 mediumLargeIcon.png
rsvg_icon 130 largeIcon.png
rsvg_icon 192 extraLargeIcon.png
rsvg_icon 512 icon-512.png

rsvg-convert -w 33 -h 23 art/play.svg -o assets/playIcon.png
rsvg-convert -w 1920 -h 1080 art/splash.svg -o assets/splashBackground-v1.png
rsvg-convert -w 1920 -h 1080 art/splash.svg -o assets/imageForRecents.png

cp art/icon.svg assets/icon.svg

# bgImage: darker version of the scene so the YouTube UI stays readable on top.
python3 - <<'EOF'
from PIL import Image, ImageEnhance
im = Image.open('assets/splashBackground-v1.png').convert('RGB')
im = ImageEnhance.Brightness(im).enhance(0.45)
im.save('assets/bgImage.png', optimize=True)
EOF

echo "assets regenerated"

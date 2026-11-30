#!/bin/sh
# Renders the PNG icons from the SVGs. Needs rsvg-convert (brew install librsvg).
cd "$(dirname "$0")"
for s in 16 32 48 128; do rsvg-convert -w $s -h $s icon.svg -o icon$s.png; done
# Toolbar icons: dark glyph for light themes, light glyph for dark themes.
for s in 16 32; do
  rsvg-convert -w $s -h $s glyph.svg -o toolbar-light$s.png
  sed 's/color="#474747"/color="#c7c7c7"/' glyph.svg | rsvg-convert -w $s -h $s -o toolbar-dark$s.png
done

#!/bin/bash
# Small, silent copies of the Christmas page's hero clips, so the hero starts
# moving straight away instead of first downloading the full videos (which
# stay as they are for the band player, with sound).
#
#   bash scripts/make-hero-clips.sh <name> [<name> ...]
#
# <name> is a video in public/videos/christmas/ without ".mp4" (the same
# names as HERO_CLIPS in src/pages/christmas.astro). Each copy is 12 seconds,
# 360 px wide, no sound, about 1 MB, written to public/videos/christmas/hero/.
set -euo pipefail
cd "$(dirname "$0")/.."
DIR=public/videos/christmas
mkdir -p "$DIR/hero"
for base in "$@"; do
  src="$DIR/$base.mp4"
  [[ -f "$src" ]] || { echo "missing: $src"; continue; }
  ffmpeg -nostdin -v error -y -ss 2 -t 12 -i "$src" -an \
    -vf "scale=360:-2,fps=24" -c:v libx264 -preset slow -crf 28 -pix_fmt yuv420p \
    -movflags +faststart "$DIR/hero/$base.mp4"
  echo "hero clip: $base.mp4 ($(du -h "$DIR/hero/$base.mp4" | cut -f1))"
done

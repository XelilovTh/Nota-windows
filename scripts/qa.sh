#!/bin/bash
# UI smoke test: builds, launches the app with an isolated profile seeded from the real store,
# runs steps from $1 (JSON [{js, wait, shot}]) and writes screenshots + log.txt to $TEMP/qa/out.
# Example: scripts/qa.sh '[{"wait":3000,"shot":"home.png"}]'
cd "$(dirname "$0")/.."
OUT="$TEMP/qa/out"
# KEEP=1 reuses the previous run's profile (to test persistence across restarts)
if [ -z "$KEEP" ]; then rm -rf "$OUT"; mkdir -p "$OUT/profile"; cp "$APPDATA/nota-windows/store.json" "$OUT/profile/" 2>/dev/null; else rm -f "$OUT"/*.png "$OUT/log.txt"; fi
npx electron-vite build 2>&1 | grep -iE "error" | head -3
NOTA_SMOKE="$(cygpath -w "$OUT")" NOTA_STEPS="$1" timeout 90 npx electron . >/dev/null 2>&1
ls "$OUT" | grep -v profile; cat "$OUT/log.txt" 2>/dev/null

#!/usr/bin/env bash
# Reguli de cod verificate la fiecare rulare (test/run.sh) și pe GitHub (.github/workflows/teste.yml).
cd "$(dirname "$0")/.." || exit 1
# banii se calculează cu numeric.js (Big), nu cu parseFloat: 47.50 × 4.0100 dădea 190.47 în loc de 190.48
if grep -rn 'parseFloat(' js --exclude-dir=vendor; then echo 'parseFloat( în js/: folosește parseStrict / parseStrictOr din js/numeric.js'; exit 1; fi
# js/vendor/ comprimat (gzip) sub 256 KB; azi ≈ 186 KB. Peste: scoatem ceva sau ridicăm pragul conștient
total=0; for f in js/vendor/*.js js/vendor/*.mjs; do total=$((total + $(gzip -9c "$f" | wc -c))); done
echo "js/vendor gzip: $((total / 1024)) KB (prag 256 KB)"
[ "$total" -le $((256 * 1024)) ] || { echo 'js/vendor/ depășește 256 KB gzip'; exit 1; }

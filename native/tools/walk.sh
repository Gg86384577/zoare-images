#!/bin/bash
# 安卓的畫面自己點一遍：登入、買東西、付款、我的、我的商城…（android/look/src/Walk.kt、WalkMall.kt）。不用手機、不用模擬器。
# 用法：tools/walk.sh [哪幾趟，正規表示式]　前面加 LIVE=1 是開著動畫走。要先 npm run build && node tools/kotlin.mjs
set -u
export LC_ALL=C.UTF-8 LANG=C.UTF-8
NATIVE="$(cd "$(dirname "$0")/.." && pwd)"; OUT="${OUT:-${TMPDIR:-/tmp}/walk}"; mkdir -p "$OUT"
cd "$NATIVE/android/look" || exit 1
[ -n "${SKIP:-}" ] || gradle ready --console=plain -q || exit 1
java ${LIVE:+-Dlive=1} -Dnative="$NATIVE" @build/walk.txt "$OUT" "${1:-}"; R=$?
# 在雲端沒走完：把停在哪個畫面印在紀錄裡（跟 droid.sh 一樣的寫法）
if [ $R != 0 ] && [ -n "${CI:-}" ] && command -v cwebp >/dev/null; then
  for f in "$OUT"/✗*.png; do [ -f "$f" ] && cwebp -quiet -resize 420 0 -q 70 "$f" -o "$OUT/x.webp" && { echo "@@shot $(basename "$f" .png)"; base64 -w 3000 "$OUT/x.webp"; echo "@@end"; }; done
fi
exit $R

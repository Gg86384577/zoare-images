#!/bin/bash
# 安卓的畫面自己點一遍：登入、買東西、付款、我的、我的商城…（android/look/src/Walk.kt、WalkMall.kt），再真的連上一台伺服器走一趟（WalkLive.kt）。不用手機、不用模擬器。
# 用法：tools/walk.sh [哪幾趟，正規表示式]　tools/walk.sh 連線 只走連上伺服器的那一趟。前面加 LIVE=1 是開著動畫走、N=3 是示範的那些分三組同時走。要先 npm run build && node tools/kotlin.mjs
set -u
export LC_ALL=C.UTF-8 LANG=C.UTF-8
NATIVE="$(cd "$(dirname "$0")/.." && pwd)"; OUT="${OUT:-${TMPDIR:-/tmp}/walk}"; WANT="${1:-}"; R=0; mkdir -p "$OUT"
cd "$NATIVE/android/look" || exit 1
[ -n "${SKIP:-}" ] || gradle ready --console=plain -q || exit 1
if [ "$WANT" != 連線 ]; then
  P=""; for i in $(seq "${N:-1}"); do java ${LIVE:+-Dlive=1} -Dpart="$i/${N:-1}" -Dnative="$NATIVE" @build/walk.txt "$OUT" "$WANT" > "$OUT/log-$i.txt" 2>&1 & P="$P $!"; done
  for p in $P; do wait "$p" || R=1; done; for i in $(seq "${N:-1}"); do cat "$OUT/log-$i.txt"; done
fi
if [ -z "$WANT" ] || [ "$WANT" = 連線 ]; then          # 一趟接一趟的，要整套走
  C="$OUT/cert"; PORT="${PORT:-8443}"; "$NATIVE/tools/cert.sh" "$C" || { echo "連線：憑證做不出來"; exit 1; }
  node "$NATIVE/tools/live.mjs" "$PORT" "$C/site.pem" "$C/site.key" > "$OUT/server.txt" 2>&1 & WEB=$!
  for i in $(seq 40); do grep -q '^開好了' "$OUT/server.txt" && break; kill -0 $WEB 2>/dev/null || break; sleep 1; done
  if grep -q '^開好了' "$OUT/server.txt"; then java ${LIVE:+-Dlive=1} -Dnative="$NATIVE" -Dsite="https://127.0.0.1:$PORT" -Dca="$C/ca.pem" @build/walk.txt "$OUT" || R=1; else echo "連線：伺服器開不起來"; R=1; fi
  grep -v '^開好了\|^聽在\|^聽不到' "$OUT/server.txt" | cut -c1-300 | head -20; kill $WEB 2>/dev/null
fi
# 在雲端沒走完：把停在哪個畫面印在紀錄裡（跟 droid.sh 一樣的寫法）
if [ $R != 0 ] && [ -n "${CI:-}" ] && command -v cwebp >/dev/null; then
  for f in "$OUT"/✗*.png; do [ -f "$f" ] && cwebp -quiet -resize 420 0 -q 70 "$f" -o "$OUT/x.webp" && { echo "@@shot $(basename "$f" .png)"; base64 -w 3000 "$OUT/x.webp"; echo "@@end"; }; done
fi
exit $R

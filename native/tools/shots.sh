#!/bin/bash
# 在 Mac 上編好兩個 app、打開模擬器、一頁一頁拍下來（每頁一路往下拍）。
#   tools/shots.sh [要拍哪些]     → 照片在 ios/build/shots/*.png；在 GitHub 上跑的時候也會印在紀錄裡（縮小過的）
# 要拍的頁：商城寫在 tools/shots.txt、QBI bot 寫在 tools/shots-desk.txt（名字都是 q- 開頭）。一行：名字 | 打開 app 帶的參數 | 往下拍幾個畫面。
# 最後那一格寫 x5＝不往下捲，同一個畫面連拍五張（看會動的東西；配 -slow 6 放慢）。
# 給字的話只拍名字裡有那個字的。不管拍哪些，兩個 app 都會編。
set -uo pipefail
cd "$(dirname "$0")/.."
SIM="${SIM:-iPhone 17 Pro}" ONLY="${1:-}"
OUT=ios/build/shots; mkdir -p "$OUT"
xcodebuild -version; uname -m; xcrun simctl list runtimes | tail -n +2; xcrun simctl list devices available | grep -E "iPhone" | head -20
# 每一種 Mac 主機裝的東西不太一樣：沒有這一支 iPhone 就用第一支有的；沒有縮照片的工具就裝一個
xcrun simctl list devices available | grep -qF "    $SIM (" || SIM="$(xcrun simctl list devices available | sed -nE 's/^ +(iPhone.*) \([0-9A-F-]{36}\).*/\1/p' | head -1)"
[ -n "$SIM" ] || { echo "這台 Mac 沒有 iPhone 模擬器"; exit 1; }
[ -z "${GITHUB_ACTIONS:-}" ] || command -v cwebp >/dev/null || brew install --quiet webp >/dev/null 2>&1
echo "用這一支拍：${SIM}"
( xcrun simctl boot "$SIM" 2>/dev/null; xcrun simctl bootstatus "$SIM" -b >/dev/null; xcrun simctl status_bar "$SIM" override --time 9:41 --batteryState charged --batteryLevel 100 --cellularBars 4 --wifiBars 3 ) &
BOOT=$!
BROKE=0
for scheme in ZOARE QBI; do
  xcodebuild -project ios/Zoare.xcodeproj -scheme "$scheme" -configuration Debug -sdk iphonesimulator -destination "platform=iOS Simulator,name=$SIM" \
    -derivedDataPath ios/build/dd CODE_SIGNING_ALLOWED=NO COMPILER_INDEX_STORE_ENABLE=NO build > "ios/build/$scheme.txt" 2>&1
  CODE=$?
  grep -E "(error|warning): " "ios/build/$scheme.txt" | grep -v "appintentsmetadataprocessor" | sort -u | head -120
  if [ $CODE != 0 ]; then echo "${scheme} 編不過（${CODE}）"; tail -25 "ios/build/$scheme.txt"; BROKE=$CODE; else echo "${scheme} 編好了 $(date +%T)"; fi
done
wait $BOOT
echo "模擬器開好了 $(date +%T)"
BAD=0 SLOW=0
# 打開 app，等它自己說「開好了」（最多等 25 秒；舊款的 Mac 沒有顯示卡，等 60 秒）再拍：開得快就快點拍，開得慢也不會拍到還沒好的畫面
[ "$(uname -m)" = arm64 ] && LONG=50 || LONG=120
start() {
  xcrun simctl spawn "$SIM" notifyutil -1 tw.zoare.ready >/dev/null 2>&1 </dev/null &
  local ear=$! t
  sleep 0.5
  eval "xcrun simctl launch --terminate-running-process '$SIM' $APP -fresh $1" >/dev/null </dev/null || { kill $ear 2>/dev/null; return 1; }
  for ((t = 0; t < LONG; t++)); do kill -0 $ear 2>/dev/null || return 0; sleep 0.5; done
  kill $ear 2>/dev/null; return 2
}
snap() { xcrun simctl io "$SIM" screenshot --type=png "$OUT/$1.png" >/dev/null 2>&1; }
# 一個 app 的每一頁。$1＝編好的檔案、$2＝app 的代號、$3＝要拍的清單
shoot() {
  APP=$2
  grep -vE '^ *(#|$)' "$3" | cut -d'|' -f1 | tr -d ' ' | grep -qE "${ONLY:-.}" || return 0          # 這個 app 沒有要拍的
  xcrun simctl install "$SIM" "ios/build/dd/Build/Products/Debug-iphonesimulator/$1.app" || { BAD=1; return 0; }
  start ""; sleep 2          # 剛開好的模擬器第一次打開特別慢，先開一次當暖身，不拍
  while IFS='|' read -r name args more; do
    name=$(echo $name) more=$(echo $more); [ -z "$name" ] || [ "${name:0:1}" = "#" ] && continue
    [ -n "$ONLY" ] && ! [[ "$name" =~ $ONLY ]] && continue
    start "$args"
    case $? in 1) echo "打不開：${name}"; BAD=1; continue ;; 2) echo "$((LONG / 2)) 秒還沒開好：${name}"; SLOW=$((SLOW + 1)) ;; esac
    sleep "${WAIT:-2.2}"
    snap "$name"
    for ((i = 2; i <= ${more#x} + 0; i++)); do
      [ "${more:0:1}" = x ] || xcrun simctl spawn "$SIM" notifyutil -p tw.zoare.shoot </dev/null
      sleep "${STEP:-1.2}"; snap "$name-$i"
    done
    RUN="$(xcrun simctl spawn "$SIM" launchctl list 2>/dev/null </dev/null)"          # 先整份收下來再找（接 grep -q 會把前面那支打斷，誤判成當掉）
    [[ "$RUN" == *"$APP"* ]] || { echo "當掉了：${name}"; BAD=1; }
  done < "$3"
}
[ -d ios/build/dd/Build/Products/Debug-iphonesimulator/ZOARE.app ] && shoot ZOARE tw.zoare.mall tools/shots.txt
[ -d ios/build/dd/Build/Products/Debug-iphonesimulator/QBI.app ] && shoot QBI tw.zoare.qbibot tools/shots-desk.txt
echo "拍完了 $(date +%T)，沒開好的有 ${SLOW} 頁"
[ $SLOW -gt 2 ] && BAD=1
LOG=ios/build/app.log; xcrun simctl spawn "$SIM" log show --style compact --last 25m --predicate 'subsystem BEGINSWITH "tw.zoare"' > "$LOG" 2>/dev/null
echo "規則說有問題的："; grep -E " (E|F) " "$LOG" | sed -E 's/^.*(E|F) +[^ ]+ +//' | cut -c1-300 | sort | uniq -c | sort -rn | head -30
echo "打開花多久（毫秒，中間那次／最慢那次）："
for w in 規則載好 資料好了 進來了 可以拍了; do grep "\] ${w} " "$LOG" | awk '{ print $NF }' | sort -n | awk -v w="$w" '{ a[NR] = $1 } END { if (NR) print "  " w, a[int((NR + 1) / 2)] "／" a[NR], "（" NR " 次）" }'; done
if [ -n "${GITHUB_ACTIONS:-}" ]; then
  for f in "$OUT"/*.png; do
    [ -f "$f" ] || continue
    n=$(basename "$f" .png)
    sips --resampleWidth "${WIDE:-603}" "$f" --out "$OUT/$n.small.png" >/dev/null 2>&1; cwebp -quiet -q "${Q:-74}" "$OUT/$n.small.png" -o "$OUT/$n.webp"; rm -f "$OUT/$n.small.png"
    echo "@@shot $n"; base64 -i "$OUT/$n.webp" | fold -w 3000; echo; echo "@@end"
  done
fi
[ $BROKE != 0 ] && exit "$BROKE"
exit $BAD

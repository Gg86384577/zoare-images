#!/bin/bash
# 在 Mac 上編好 app、打開模擬器、一頁一頁拍下來（每頁一路往下拍）。
#   tools/shots.sh [要拍哪些]     → 照片在 ios/build/shots/*.png；在 GitHub 上跑的時候也會印在紀錄裡（縮小過的）
# 要拍的頁寫在 tools/shots.txt：名字 | 打開 app 帶的參數 | 往下拍幾個畫面。給字的話只拍名字裡有那個字的。
set -uo pipefail
cd "$(dirname "$0")/.."
SIM="${SIM:-iPhone 17 Pro}" ONLY="${1:-}" APP=tw.zoare.mall
OUT=ios/build/shots; mkdir -p "$OUT"
xcodebuild -version; uname -m; xcrun simctl list runtimes | tail -n +2; xcrun simctl list devices available | grep -E "iPhone" | head -20
( xcrun simctl boot "$SIM" 2>/dev/null; xcrun simctl bootstatus "$SIM" -b >/dev/null; xcrun simctl status_bar "$SIM" override --time 9:41 --batteryState charged --batteryLevel 100 --cellularBars 4 --wifiBars 3 ) &
BOOT=$!
xcodebuild -project ios/Zoare.xcodeproj -scheme ZOARE -configuration Debug -sdk iphonesimulator -destination "platform=iOS Simulator,name=$SIM" \
  -derivedDataPath ios/build/dd CODE_SIGNING_ALLOWED=NO COMPILER_INDEX_STORE_ENABLE=NO build > ios/build/log.txt 2>&1
CODE=$?
grep -E "(error|warning): " ios/build/log.txt | grep -v "appintentsmetadataprocessor" | sort -u | head -120
if [ $CODE != 0 ]; then echo "編不過（${CODE}）"; tail -25 ios/build/log.txt; exit "${CODE}"; fi
echo "編好了 $(date +%T)"
wait $BOOT
echo "模擬器開好了 $(date +%T)"
xcrun simctl install "$SIM" ios/build/dd/Build/Products/Debug-iphonesimulator/ZOARE.app || exit 1
xcrun simctl launch "$SIM" $APP -fresh >/dev/null 2>&1 </dev/null; sleep 6          # 剛開好的模擬器第一次打開特別慢，先開一次當暖身，不拍
BAD=0
snap() { xcrun simctl io "$SIM" screenshot --type=png "$OUT/$1.png" >/dev/null 2>&1; }
while IFS='|' read -r name args more; do
  name=$(echo $name) more=$(echo $more); [ -z "$name" ] || [ "${name:0:1}" = "#" ] && continue
  [ -n "$ONLY" ] && ! [[ "$name" =~ $ONLY ]] && continue
  eval "xcrun simctl launch --terminate-running-process '$SIM' $APP -fresh $args" >/dev/null </dev/null || { echo "打不開：${name}"; BAD=1; continue; }
  sleep "${WAIT:-3.5}"
  snap "$name"
  for ((i = 2; i <= ${more:-1}; i++)); do
    xcrun simctl spawn "$SIM" notifyutil -p tw.zoare.shoot </dev/null; sleep "${STEP:-0.9}"; snap "$name-$i"
  done
  RUN="$(xcrun simctl spawn "$SIM" launchctl list 2>/dev/null </dev/null)"          # 先整份收下來再找（接 grep -q 會把前面那支打斷，誤判成當掉）
  [[ "$RUN" == *"$APP"* ]] || { echo "當掉了：${name}"; BAD=1; }
done < tools/shots.txt
echo "拍完了 $(date +%T)"
xcrun simctl spawn "$SIM" log show --style compact --last 15m --predicate "subsystem == \"$APP\"" 2>/dev/null | grep -E " (E|F) " | cut -c1-300 | sort | uniq -c | head -30
if [ -n "${GITHUB_ACTIONS:-}" ]; then
  for f in "$OUT"/*.png; do
    n=$(basename "$f" .png)
    sips --resampleWidth "${WIDE:-603}" "$f" --out "$OUT/$n.small.png" >/dev/null 2>&1; cwebp -quiet -q "${Q:-74}" "$OUT/$n.small.png" -o "$OUT/$n.webp"; rm -f "$OUT/$n.small.png"
    echo "@@shot $n"; base64 -i "$OUT/$n.webp" | fold -w 3000; echo; echo "@@end"
  done
fi
exit $BAD

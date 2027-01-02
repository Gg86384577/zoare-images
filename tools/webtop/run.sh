#!/bin/bash
# 在 Mac 上：把網頁當成「加入主畫面」的圖示放進模擬器，一個一個打開拍照，看 iPhone 自己在最上面糊的那一層還在不在。
# tools/webtop/run.sh "a b c"     照片印在紀錄裡（只印上面那一段）
set -uo pipefail
cd "$(dirname "$0")"
# 剛開機的模擬手機，第一個打開的常常載不完：把不重要的排第一個
WAYS="${1:-a b c d e f}"; OUT="$PWD/out"; mkdir -p "$OUT"
xcodebuild -version; xcrun simctl list runtimes | tail -n +2
xcrun simctl list devices available | grep -E "^--|iPhone" | head -20
SIM="$(xcrun simctl list devices available | sed -nE 's/^ +iPhone 1[78] Pro \(([0-9A-F-]{36})\).*/\1/p' | tail -1)"; [ -n "$SIM" ] || SIM="$(xcrun simctl list devices available | sed -nE 's/^ +iPhone.* \(([0-9A-F-]{36})\).*/\1/p' | tail -1)"
echo "用 $SIM"; xcrun simctl list devices available | grep -B30 "$SIM" | grep "^--" | tail -1
# 裝工具偶爾會連不上：試三次
need() { for i in 1 2 3; do command -v "$1" >/dev/null && return; brew install --quiet "$2" 2>&1 | tail -3; sleep 10; done; command -v "$1" >/dev/null; }
node serve.mjs 8790 > "$OUT/say.txt" 2>&1 &
( need xcodegen xcodegen; need cwebp webp; xcodegen generate --quiet && xcodebuild build-for-testing -project Top.xcodeproj -scheme Top -sdk iphonesimulator -destination "platform=iOS Simulator,id=$SIM" -derivedDataPath dd > "$OUT/build.txt" 2>&1; echo "編好 $?"; grep "error:" "$OUT/build.txt" | head ) &
GEN=$!
CLIPS="$HOME/Library/Developer/CoreSimulator/Devices/$SIM/data/Library/WebClips"; mkdir -p "$CLIPS"
NAMES=""
for w in $WAYS; do case "$w" in l*) PAGES=index;; *) PAGES='index desk';; esac; for p in $PAGES; do
  n="$w$p"; NAMES="$NAMES $n"; d="$CLIPS/$(uuidgen).webclip"; mkdir -p "$d"; cp ../../app/media/icon-desk-192.png "$d/icon.png"
  cat > "$d/Info.plist" <<PL
<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict><key>FullScreen</key><true/><key>IconIsPrecomposed</key><true/><key>Orientations</key><integer>0</integer><key>Title</key><string>T-$n</string><key>URL</key><string>http://localhost:8790/$w/$p.html</string><key>WebClipStatusBarStyle</key><string>UIWebClipStatusBarStyleDefault</string></dict></plist>
PL
done; done
xcrun simctl boot "$SIM"; xcrun simctl bootstatus "$SIM" -b | tail -1; wait $GEN
[ -d Top.xcodeproj ] || { echo "專案沒有做出來，這一趟沒有拍"; exit 1; }
TEST_RUNNER_SHOTS="$OUT" TEST_RUNNER_WAYS="$NAMES" SHOTS="$OUT" xcodebuild test-without-building -project Top.xcodeproj -scheme Top -destination "platform=iOS Simulator,id=$SIM" -derivedDataPath dd 2>&1 | grep -E "拍好|桌面上沒有|error:|Executed|FAILED" | cut -c1-600
cat "$OUT/say.txt"
for f in "$OUT"/*.png; do
  n="$(basename "$f" .png)"
  case "$n" in
    l*|no-*) cwebp -quiet -q 60 -resize 400 0 "$f" -o "$OUT/$n.webp";;      # 整個畫面
    *) cwebp -quiet -q 82 -crop 0 0 1206 900 -resize 804 0 "$f" -o "$OUT/$n.webp";;
  esac
  echo "@@shot $n"; base64 -i "$OUT/$n.webp" | fold -w 3000; echo; echo "@@end"
done

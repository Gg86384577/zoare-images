#!/bin/bash
# 把商城打包、簽名、送到 App Store Connect（TestFlight 和上架用同一包）。要在 Mac 上跑，要 Xcode 26 以上。
#   tools/ship.sh          只打包、把會被退件的地方先對一次（不用 Apple 帳號）
#   tools/ship.sh upload   打包完簽名、送上去（要 ASC，見 tools/store.mjs）
# 發行憑證放在 Apple 那邊（Xcode 的雲端簽名），這裡不用存憑證、也不用先登記手機。
set -uo pipefail
cd "$(dirname "$0")/.."
SITE="$(node -p 'require("./store/zoare/app.json").site')" N="${BUILD:-${GITHUB_RUN_NUMBER:-1}}" OUT=ios/build/ship; ARC="$OUT/ZOARE.xcarchive" APP="$OUT/ZOARE.xcarchive/Products/Applications/ZOARE.app"
stop() { echo "停在這裡：$1"; exit 1; }
mkdir -p "$OUT"; [ -d ios/Packs/shop ] || node tools/build.mjs || stop "規則打包不起來"
echo "打包：第 $N 包，連到 $SITE"
xcodebuild archive -project ios/Zoare.xcodeproj -scheme ZOARE -configuration Release -destination "generic/platform=iOS" -archivePath "$ARC" -derivedDataPath "$OUT/dd" \
  COMPILER_INDEX_STORE_ENABLE=NO CODE_SIGNING_ALLOWED=NO ZO_LIVE="$SITE" CURRENT_PROJECT_VERSION="$N" > "$OUT/archive.txt" 2>&1 || { grep -E "error: " "$OUT/archive.txt" | sort -u | head -20; tail -15 "$OUT/archive.txt"; stop "編不過"; }

# 先對一次：連的是正式網站、不賣方案、app 和小工具的版本一樣、圖示和隱私申報都在
is() { local got; got="$(plutil -extract "$2" raw -o - "$1/Info.plist" 2>/dev/null)"; [ "$got" = "$3" ] || stop "$(basename "$1") 的 $2 是「${got}」，應該是「$3」"; }
is "$APP" ZOLive "$SITE"; is "$APP" ZOPlans NO; is "$APP" CFBundleVersion "$N"; is "$APP" ITSAppUsesNonExemptEncryption false
V="$(plutil -extract CFBundleShortVersionString raw -o - "$APP/Info.plist")"
for w in "$APP"/PlugIns/*.appex; do is "$w" CFBundleVersion "$N"; is "$w" CFBundleShortVersionString "$V"; done
for f in Assets.car PrivacyInfo.xcprivacy shop; do [ -e "$APP/$f" ] || stop "app 裡少了 $f"; done
[ -n "$(plutil -extract CFBundleIcons.CFBundlePrimaryIcon.CFBundleIconName raw -o - "$APP/Info.plist" 2>/dev/null)" ] || stop "沒有 app 圖示"
echo "打包好了：${V}（第 $N 包），$(du -sm "$APP" | cut -f1) MB，小工具 $(ls "$APP/PlugIns" | tr '\n' ' ')，$(plutil -extract DTSDKName raw -o - "$APP/Info.plist")"

# 沒簽名的那一包不會記得要哪些權限（Apple 登入、共用資料夾），先附上去，Apple 簽名的時候照著開
for w in "$APP"/PlugIns/*.appex; do codesign -f -s - --generate-entitlement-der --entitlements ios/Config/ZoareWidgets.entitlements "$w" 2>/dev/null || stop "小工具的權限附不上去"; done
codesign -f -s - --generate-entitlement-der --entitlements ios/Config/Zoare.entitlements "$APP" 2>/dev/null || stop "app 的權限附不上去"
for k in com.apple.developer.applesignin group.tw.zoare.mall; do codesign -d --entitlements - --xml "$APP" 2>/dev/null | grep -q "$k" || stop "app 少了 $k"; done
codesign --verify --deep "$APP" || stop "附完權限的 app 壞了"; echo "權限附好了"
[ "${1:-}" = upload ] || exit 0

K="$(mktemp -d)"; trap 'rm -rf "$K"' EXIT
node tools/store.mjs key "$K" || exit 1
{ read -r ID; read -r ISSUER; read -r TEAM; } < "$K/who"; [ -n "${GITHUB_ACTIONS:-}" ] && printf '::add-mask::%s\n' "$ID" "$ISSUER" "$TEAM"
cat > "$K/export.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>method</key><string>app-store-connect</string><key>destination</key><string>upload</string><key>signingStyle</key><string>automatic</string><key>teamID</key><string>$TEAM</string>
<key>uploadSymbols</key><true/><key>manageAppVersionAndBuildNumber</key><false/>
</dict></plist>
PLIST
echo "簽名、上傳…"
xcodebuild -exportArchive -archivePath "$ARC" -exportOptionsPlist "$K/export.plist" -exportPath "$OUT/out" -allowProvisioningUpdates -authenticationKeyPath "$K/key.p8" -authenticationKeyID "$ID" -authenticationKeyIssuerID "$ISSUER" > "$OUT/export.txt" 2>&1
code=$?; grep -E "error|warning|Upload|SUCCEEDED|FAILED" "$OUT/export.txt" | sed -E 's/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+/（信箱）/g' | sort -u | cut -c1-400 | head -40
[ $code = 0 ] || stop "Apple 沒有收（${code}）"; echo "送上去了：第 $N 包。Apple 處理好會寄信"

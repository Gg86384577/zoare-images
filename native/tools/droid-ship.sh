#!/bin/bash
# 安卓正式版：打包、簽名 → 對一次 → 在模擬器上打開看看 → 放到 GitHub 的 Releases（標籤 android），客人從 /app/android 下載。
#   tools/droid-ship.sh 試編     不會放出去。沒有給鑰匙就臨時做一把，做完就丟
#   tools/droid-ship.sh 放上去   要簽名的鑰匙（環境變數 ANDROID_KEY＝tools/droid-key.sh 做的那個檔案的內容），只有 main 可以
# 客人手機裡的 app 只認同一把鑰匙，換了一把，更新就裝不上去。鑰匙的指紋（可以公開）記在 android/cert.txt，對不上就停，不會放出去。
set -uo pipefail; cd "$(dirname "$0")/.."
stop() { echo "停在這裡：$1"; exit 1; }
DO="${1:-}"; case "$DO" in 試編|放上去) ;; *) stop "android/run.txt 的步驟看不懂：$DO" ;; esac
V="$(sed -n 's/^版本 *//p' android/run.txt | head -1)"; echo "$V" | grep -qE '^[0-9]{1,2}(\.[0-9]{1,2}){1,2}$' || stop "android/run.txt 的版本看不懂：$V"
IFS=. read -r A B C <<< "$V"; N=$((10#$A * 10000 + 10#$B * 100 + 10#${C:-0})); SITE="$(node -p 'require("./store/zoare/app.json").site')" AT="https://github.com/${GITHUB_REPOSITORY:-}/releases/download/android"
if [ "$DO" = 放上去 ]; then
  [ "${GITHUB_REF:-}" = refs/heads/main ] || stop "只有 main 可以放出去"
  [ -s android/cert.txt ] || stop "還沒有 android/cert.txt（鑰匙的指紋）"
  OLD="$(curl -sL "$AT/android.json" | node -e 'let s="";process.stdin.on("data",(x)=>s+=x).on("end",()=>{try{console.log(JSON.parse(s).code|0)}catch{console.log(0)}})')"; [ "$N" -gt "$OLD" ] || stop "版本 $V 沒有比放在上面的新（$N、$OLD），改大一點再放"
fi

umask 077; K="$(mktemp -d)"; trap 'rm -rf "$K"' EXIT
if [ -n "${ANDROID_KEY:-}" ]; then printf '%s\n' "$ANDROID_KEY" | tr -d '\r' > "$K/key.pem"
elif [ "$DO" = 試編 ]; then echo "沒有給鑰匙：臨時做一把來試"; openssl req -x509 -newkey rsa:2048 -sha256 -nodes -days 30 -subj "/CN=try" -keyout "$K/a" -out "$K/b" 2>/dev/null; cat "$K/a" "$K/b" > "$K/key.pem"
else stop "沒有簽名的鑰匙（ANDROID_KEY）"; fi
openssl pkcs12 -export -in "$K/key.pem" -name zoare -passout pass:zoare-android -out "$K/key.p12" 2>/dev/null || stop "鑰匙讀不出來，要整個檔案的內容，從第一行到最後一行"
MINE="$(openssl x509 -in "$K/key.pem" -noout -fingerprint -sha256 2>/dev/null | sed 's/.*=//; s/://g' | tr A-F a-f)"

echo "打包：版本 ${V}（$N），連到 $SITE"
( umask 022; cd android && ZO_KEY_FILE="$K/key.p12" ZO_KEY_PASS=zoare-android ZO_KEY_NAME=zoare ZO_LIVE="$SITE" ZO_BUILD="$N" ZO_VERSION="$V" gradle :app:assembleRelease --console=plain -q ) > "$K/build.log" 2>&1 || { grep -E '^e: |What went wrong|error:' "$K/build.log" | head -20 | cut -c1-300; tail -25 "$K/build.log" | cut -c1-300; stop "編不過"; }
APK="$(ls android/app/build/outputs/apk/release/*.apk | head -1)"; T="$(ls -d "${ANDROID_HOME:?要有安卓的工具}"/build-tools/3* | sort -V | tail -1)"

# 對一次：版本、鑰匙、連的店、只要上網這一個權限，不能帶著測試用的東西
GOT="$("$T/apksigner" verify --print-certs "$APK" | sed -n 's/.*certificate SHA-256 digest: *//p' | head -1)"; [ -n "$GOT" ] && [ "$GOT" = "$MINE" ] || stop "簽名跟鑰匙對不起來（$GOT）"
[ "$DO" = 試編 ] || [ "$GOT" = "$(tr -d ' \r\n' < android/cert.txt)" ] || stop "這把鑰匙不是 android/cert.txt 記的那一把，客人會更新不了"
INFO="$("$T/aapt2" dump badging "$APK" 2>/dev/null)"; has() { grep -q "$1" <<< "$INFO" || stop "$2"; }
has "package: name='tw.zoare.mall' versionCode='$N' versionName='$V'" "名字或版本不對：$(head -1 <<< "$INFO")"; has "dkVersion:'26'" "最低的安卓版本不對"; grep -q 'application-debuggable' <<< "$INFO" && stop "這是測試用的"
MORE="$("$T/aapt2" dump permissions "$APK" | grep -oE "name='[^']+'" | grep -vE "'(android.permission.INTERNET|tw.zoare.mall.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION)'" | sort -u | tr '\n' ' ')"; [ -z "$MORE" ] || stop "多要了權限：$MORE"
INFO="$("$T/aapt2" dump xmltree --file AndroidManifest.xml "$APK")"; has 'tw.zoare.mall.MainActivity' "讀不到 app 的設定"; grep -qE 'zoare.LOOK|networkSecurityConfig' <<< "$INFO" && stop "帶著測試用的東西"
LIBS="$(unzip -l "$APK" | grep -oE 'lib/[^/]+' | sort -u | tr '\n' ' ')"; [ "$LIBS" = "lib/arm64-v8a lib/armeabi-v7a " ] || stop "手機的種類不對：$LIBS"
[ "$(unzip -p "$APK" 'classes*.dex' | grep -ac "${SITE#https://}")" -gt 0 ] || stop "裡面沒有店的網址"
"$T/zipalign" -c -P 16 4 "$APK" >/dev/null || stop "檔案沒有對齊，新的手機會裝不起來"
echo "打包好了：版本 $V，$(du -h "$APK" | cut -f1)，鑰匙 ${GOT:0:12}…"

tools/droid.sh 檔案 "$APK" || stop "在模擬器上打不開"
[ "$DO" = 放上去 ] || { echo "試過了，沒有放出去"; exit 0; }

SUM="$(sha256sum < "$APK" | cut -d' ' -f1)"; cp "$APK" "$K/zoare-$V.apk"; printf '{"code":%d,"name":"%s","size":%d,"sha256":"%s","at":"%s"}\n' "$N" "$V" "$(stat -c %s "$APK")" "$SUM" "$(TZ=Asia/Taipei date +%F)" > "$K/android.json"
gh release view android >/dev/null 2>&1 || gh release create android --target main --latest=false --title "ZOARÉ 安卓版" --notes "安裝檔。下載和安裝的步驟：$SITE/app/android" || stop "建不了 Releases"
# 先放安裝檔、再改「最新是哪一版」：中間有人來下載，拿到的還是上一版
gh release upload android "$K/zoare-$V.apk" --clobber && gh release upload android "$K/android.json" --clobber || stop "放不上去"
[ "$(curl -sSfL --retry 6 --retry-all-errors "$AT/zoare-$V.apk" | sha256sum | cut -d' ' -f1)" = "$SUM" ] || stop "放上去的檔案，從外面拿回來不一樣"
echo "放好了：$SITE/app/android"

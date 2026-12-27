#!/bin/bash
# 安卓 app：打包 → 開模擬器。用法：
#   tools/droid.sh [要拍哪幾頁，正規表示式，對 tools/shots.txt 的名字]   測試版、示範資料：一頁一頁打開拍照、按幾下看看
#   tools/droid.sh 連線                                               縮過的那一版，連上 tools/live.mjs 真的走一趟（tools/droid-trip.mjs）
#   tools/droid.sh 檔案 <安裝檔>                                      要交給客人的那個檔案：裝得起來、打得開、連得到店（tools/droid-ship.sh 用的）
# 照片直接印在紀錄裡（@@shot 名字 … @@end，中間是 base64 的 webp），因為外面拿不到這裡存的檔案。
set -u
cd "$(dirname "$0")/.." || exit 1
WANT="${1:-^(login|home-jp|home-women|browse|product|wproduct|cart|me|wish)$}"; KIND=Debug; [ "$WANT" = 連線 ] && { KIND=Trial; export ZO_LIVE=https://127.0.0.1:8443; }
FILE=""; [ "$WANT" = 檔案 ] && FILE="${2:?哪一個安裝檔}"
SDK="${ANDROID_HOME:?要有安卓的工具}"; PATH="$SDK/cmdline-tools/latest/bin:$SDK/platform-tools:$SDK/emulator:$PATH"
IMAGE="system-images;android-${API:-36};google_apis;x86_64"; APP=tw.zoare.mall.test; OUT=${RUNNER_TEMP:-/tmp}/droid; mkdir -p "$OUT"
say() { echo "── $(date -u +%H:%M:%S) $*"; }
# 跟手機說的每一句都有時間上限：模擬器死掉的時候，adb 會一直等下去（曾經整整空等 37 分鐘，直到整個工作被停掉）
adb() { timeout "${MOST:-60}" adb "$@"; }
OVER="$OUT/over-$$"; bye() { touch "$OVER"; adb emu kill >/dev/null 2>&1; }          # 自己關的先留個記號，才不會當成它死掉
# 看著模擬器：它自己不見了，馬上說、把它最後說的話印出來、停下來
guard() {
  while kill -0 "$1" 2>/dev/null; do sleep 2; done; [ -f "$OVER" ] && return
  say "✗ 模擬器自己關掉了"; tail -n 60 "$OUT/emu.log" | cut -c1-300; free -m | head -2; sudo dmesg 2>/dev/null | grep -iE "qemu|emulator|oom|segfault|killed" | tail -n 12 | cut -c1-260
  kill -TERM $$; pkill -TERM -f droid-trip.mjs; pkill -TERM -f tools/live.mjs; pkill -TERM -x adb
}

if [ -n "$FILE" ]; then APK="$FILE"; APP=tw.zoare.mall; else
say "打包"
( cd android && gradle ":app:assemble$KIND" --console=plain -q ) > "$OUT/build.log" 2>&1; R=$?
grep -E '^(e|w): |FAILURE|What went wrong|error:' "$OUT/build.log" | sed "s#file://$PWD/##" | cut -c1-300 | head -40
[ $R = 0 ] || { tail -40 "$OUT/build.log" | cut -c1-400; say "編不過"; exit 1; }
APK=$(ls "android/app/build/outputs/apk/${KIND,}"/*.apk | head -1); say "編好了：$(du -h "$APK" | cut -f1)"
fi

say "準備模擬器"
command -v cwebp >/dev/null || sudo apt-get install -y -qq webp >/dev/null 2>&1
echo 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"' | sudo tee /etc/udev/rules.d/99-kvm4all.rules >/dev/null; sudo udevadm control --reload-rules; sudo udevadm trigger --name-match=kvm
# 只裝這台電腦已經同意過條款的；要另外同意的就停下來，不替人按同意
sdkmanager emulator "$IMAGE" </dev/null > "$OUT/sdk.log" 2>&1 || { tail -15 "$OUT/sdk.log"; say "模擬器裝不起來"; exit 1; }
export ANDROID_AVD_HOME="$HOME/.android/avd"; mkdir -p "$ANDROID_AVD_HOME"          # 沒寫的話，做的人放在 ~/.config 底下，開的人去 ~/.android 找，就找不到
echo no | avdmanager -s create avd -f -n zo -k "$IMAGE" -d "${PHONE:-pixel_7}" > "$OUT/avd.log" 2>&1 || { cat "$OUT/avd.log"; exit 1; }
emulator -avd zo -no-window -gpu swiftshader -no-snapshot -noaudio -no-boot-anim -camera-back none -camera-front none -memory 4096 -cores 4 > "$OUT/emu.log" 2>&1 & EMU=$!
guard $EMU &
for i in $(seq 120); do [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && break; kill -0 $EMU 2>/dev/null || break; sleep 3; done
[ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] || { tail -20 "$OUT/emu.log"; say "模擬器開不起來"; exit 1; }
# 換成繁體中文：客人看到的系統畫面（相簿、分享、安裝）就是這樣
adb root >/dev/null; MOST=180 adb wait-for-device; adb shell 'setprop persist.sys.locale zh-TW; stop; setprop sys.boot_completed 0; sleep 3; start'
for i in $(seq 90); do [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && break; sleep 2; done; MOST=180 adb shell 'while ! pm path android >/dev/null 2>&1; do sleep 1; done'
say "$(grep -m1 -iE 'emulator version|Android emulator version' "$OUT/emu.log" | cut -c1-120)"
say "模擬器開好了：安卓 $(adb shell getprop ro.build.version.release | tr -d '\r')，$(adb shell wm size | tr -d '\r')，$(adb shell wm density | tr -d '\r')，$(adb shell getprop persist.sys.locale | tr -d '\r')，跑得動 $(adb shell getprop ro.product.cpu.abilist | tr -d '\r')"
shot() {          # 拍一張，縮小，印出來
  adb exec-out screencap -p > "$OUT/$1.png" && cwebp -quiet -resize "${WIDE:-540}" 0 -q "${Q:-76}" "$OUT/$1.png" -o "$OUT/$1.webp" && { echo "@@shot $1"; base64 -w 3000 "$OUT/$1.webp"; echo "@@end"; }
}
crash() { adb logcat -d -b crash 2>/dev/null | cut -c1-260 | head -45; adb logcat -d -s zoare:E 2>/dev/null | cut -c1-400 | tail -8; }
if [ -n "$FILE" ]; then
  MOST=180 adb install -r "$APK" | tail -1; adb logcat -b crash -c; adb shell am start -W -n $APP/tw.zoare.mall.MainActivity | grep -E 'TotalTime|Error' | tr -d '\r'
  R=1; for i in $(seq 40); do T="$(adb shell 'rm -f /sdcard/u.xml; uiautomator dump /sdcard/u.xml >/dev/null 2>&1; cat /sdcard/u.xml 2>/dev/null')"; case "$T" in *連不上*) break ;; *'使用 LINE 登入'*) R=0; break ;; esac; sleep 2; done
  sleep 3; shot ship-login; crash | grep -A12 "$APP" | head -30; [ $R = 0 ] && say "打得開，看得到登入頁" || say "打不開，或是連不到店：$(grep -oE 'text="[^"]+"' <<< "$T" | head -12 | tr '\n' ' ')"
  bye; exit $R
fi
if [ "$WANT" = 連線 ]; then
  C="$OUT/cert"; tools/cert.sh "$C" || { say "憑證做不出來"; exit 1; }
  APK="$APK" node tools/live.mjs 8443 "$C/site.pem" "$C/site.key" > "$OUT/server.txt" 2>&1 & WEB=$!
  for i in $(seq 40); do grep -q '^開好了' "$OUT/server.txt" && break; sleep 1; done; grep -q '^開好了' "$OUT/server.txt" || { cat "$OUT/server.txt"; say "伺服器開不起來"; exit 1; }
  # 把那張憑證放進手機「使用者自己加的」裡面；瀏覽器第一次打開的歡迎畫面先關掉
  D=/data/misc/user/0/cacerts-added; adb shell mkdir -p $D; adb push "$C/ca.pem" "$D/$(openssl x509 -subject_hash_old -noout -in "$C/ca.pem").0" >/dev/null; adb shell "chown -R system:system $D; chmod 755 $D; chmod 644 $D/*; restorecon -R $D"
  adb shell 'echo "_ --disable-fre --no-first-run --no-default-browser-check" > /data/local/tmp/chrome-command-line; chmod 644 /data/local/tmp/chrome-command-line'; adb shell am set-debug-app --persistent com.android.chrome
  adb reverse tcp:8443 tcp:8443 >/dev/null
  say "走一趟（安卓 $(adb shell getprop ro.build.version.release | tr -d '\r')，瀏覽器 $(adb shell dumpsys package com.android.chrome | grep -m1 versionName | tr -d ' \r')）"
  node tools/droid-trip.mjs tw.zoare.mall.test "$ZO_LIVE" "$OUT" "$C/ca.pem" "$APK"; R=$?
  grep -v '^開好了\|^聽在\|^聽不到' "$OUT/server.txt" | head -20; kill $WEB; bye; exit $R
fi
MOST=180 adb install -r -g "$APK" | tail -1
set_() { adb shell settings put "$@"; }
set_ global sysui_demo_allowed 1; D="adb shell am broadcast -a com.android.systemui.demo -e command"
$D enter >/dev/null; $D clock -e hhmm 0941 >/dev/null; $D battery -e level 100 -e plugged false >/dev/null; $D notifications -e visible false >/dev/null
for k in window_animation_scale transition_animation_scale animator_duration_scale; do set_ global $k 0; done

ready() { for i in $(seq 90); do adb logcat -d -s zoare:I 2>/dev/null | grep -q '拍照好了' && return 0; adb logcat -d -b crash 2>/dev/null | grep -q "$APP" && return 1; sleep 0.5; done; return 1; }
BAD=0
open_() {         # 名字 參數：從頭打開 app，直接到那一頁
  adb shell pm clear $APP >/dev/null; adb logcat -c; adb logcat -b crash -c
  adb shell am start -W -n $APP/tw.zoare.mall.MainActivity --es zo "$(printf %s "$2" | base64 -w0)" | grep -E 'TotalTime|Error' | tr -d '\r' | tr '\n' ' '
  if ready; then echo "$1 打開了"; else BAD=$((BAD+1)); echo "✗ $1 沒開好"; crash; fi
}
say "一頁一頁拍"
H=$(adb shell wm size | grep -oE '[0-9]+x[0-9]+' | tail -1); W=${H%x*}; H=${H#*x}
while IFS= read -r line; do
  case "$line" in ''|\#*) continue ;; esac
  n=$(echo "${line%%|*}" | xargs); more=$(echo "${line##*|}" | xargs); args="${line#*|}"; args="${args%|*}"
  echo "$n" | grep -qE "$WANT" || continue
  open_ "$n" "$args" </dev/null; shot "$n" </dev/null
  for i in $(seq 2 "${more:-1}"); do adb shell input swipe $((W/2)) $((H*72/100)) $((W/2)) $((H*20/100)) 700 </dev/null; sleep 1.2; shot "$n-$i" </dev/null; done
done < tools/shots.txt

say "手機自己的東西"
on() { adb shell dumpsys activity activities 2>/dev/null | grep -m1 -E 'topResumedActivity|mResumedActivity' | grep -oE '[a-zA-Z0-9_.]+/[a-zA-Z0-9_.]+' | tail -1; }
# 現在畫面上唸得到的字、在哪裡（app 的測試版自己報，見 src/debug 的 Probe）：每一行「字|左 上 右 下」
N=0; ui() { N=$((N+1)); local k="u$N-$RANDOM"; adb shell am broadcast -a tw.zoare.LOOK --es n "$k" >/dev/null 2>&1; for i in 1 2 3 4 5 6 7 8; do adb logcat -d -s zoare-ui:I 2>/dev/null | grep -q "$k|完" && break; sleep 0.4; done; adb logcat -d -s zoare-ui:I 2>/dev/null | grep "$k|" | sed "s/^.*$k|//" | tr -d '\r'; }
at() { ui | grep -E "^($1)" | tail -1 | sed 's/^.*|//'; }
tap() { local b; b=($(at "$1")); [ ${#b[@]} = 4 ] || { echo "✗ 找不到「$1」"; BAD=$((BAD+1)); return 1; }; adb shell input tap $(((b[0]+b[2])/2)) $(((b[1]+b[3])/2)); sleep "${2:-1.5}"; }
sees() { for i in 1 2 3 4 5 6; do ui | grep -qE "$1" && { echo "✓ $2"; return 0; }; sleep 0.8; done; echo "✗ $2（看不到「$1」）"; BAD=$((BAD+1)); return 1; }
for k in window_animation_scale transition_animation_scale animator_duration_scale; do set_ global $k 1; done
open_ 返回 "-signed -screen product -params '{\"id\":\"p046\"}'"
tap 分享 1; sees '.*示範版的連結還不能打開' "示範資料按分享，會說還不能打開（真的分享在「連線」那一趟）"
adb shell input keyevent BACK; sleep 1.2; sees '找商品、IP' "按返回，回到上一頁（首頁）"; adb shell input keyevent BACK; sleep 1.2
case "$(on)" in $APP*) echo "✗ 首頁再按返回，應該離開 app"; BAD=$((BAD+1)) ;; *) echo "✓ 首頁再按返回，離開 app" ;; esac
adb shell am start -W -n $APP/tw.zoare.mall.MainActivity | grep -E 'LaunchState|TotalTime' | tr -d '\r' | tr '\n' ' '; sleep 1.5; sees '找商品、IP' "再打開，還在剛剛的地方"
adb shell am force-stop $APP; adb shell am start -W -n $APP/tw.zoare.mall.MainActivity | grep -E 'LaunchState|TotalTime' | tr -d '\r' | tr '\n' ' '; sleep 5; sees '找商品、IP' "整個關掉再打開，還是登入著"
adb shell am start -W -a android.intent.action.VIEW -d 'zoare://open?at=order' >/dev/null; sleep 2.5; sees '訂單' "點連結，到訂單那一頁"; shot sys-link
open_ 許願 "-signed -screen wish"
for i in 1 2 3 4 5; do b=($(at 選照片)); [ ${#b[@]} = 4 ] && [ "${b[3]}" -lt $((H*78/100)) ] && break; adb shell input swipe $((W/2)) $((H*70/100)) $((W/2)) $((H*35/100)) 500; sleep 1; done
tap 選照片 3 && { case "$(on)" in *hotopicker*|*PhotoPicker*|*documentsui*|*photopicker*) echo "✓ 選照片會打開系統的相簿" ;; *) echo "✗ 相簿沒有打開：$(on)"; BAD=$((BAD+1)) ;; esac; shot sys-photo; }
crash | grep -A12 "$APP" | head -30
adb shell dumpsys meminfo $APP 2>/dev/null | grep -E 'TOTAL PSS|TOTAL:|Native Heap|Graphics' | tr -d '\r' | head -4
say "拍完了，沒開好的：$BAD"
bye
[ $BAD = 0 ]

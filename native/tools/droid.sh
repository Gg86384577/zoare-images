#!/bin/bash
# 安卓 app：打包（測試版）→ 開模擬器 → 一頁一頁打開拍照、按幾下看看。用法：tools/droid.sh [要拍哪幾頁，正規表示式，對 tools/shots.txt 的名字]
# 照片直接印在紀錄裡（@@shot 名字 … @@end，中間是 base64 的 webp），因為外面拿不到這裡存的檔案。
set -u
cd "$(dirname "$0")/.." || exit 1
WANT="${1:-^(login|home-jp|home-women|browse|product|wproduct|cart|me|wish)$}"
SDK="${ANDROID_HOME:?要有安卓的工具}"; PATH="$SDK/cmdline-tools/latest/bin:$SDK/platform-tools:$SDK/emulator:$PATH"
IMAGE="system-images;android-${API:-36};google_apis;x86_64"; APP=tw.zoare.mall.test; OUT=${RUNNER_TEMP:-/tmp}/droid; mkdir -p "$OUT"
say() { echo "── $(date -u +%H:%M:%S) $*"; }

say "打包"
( cd android && gradle :app:assembleDebug --console=plain -q ) > "$OUT/build.log" 2>&1; R=$?
grep -E '^(e|w): |FAILURE|What went wrong|error:' "$OUT/build.log" | sed "s#file://$PWD/##" | cut -c1-300 | head -40
[ $R = 0 ] || { tail -40 "$OUT/build.log" | cut -c1-400; say "編不過"; exit 1; }
APK=$(ls android/app/build/outputs/apk/debug/*.apk | head -1); say "編好了：$(du -h "$APK" | cut -f1)"

say "準備模擬器"
command -v cwebp >/dev/null || sudo apt-get install -y -qq webp >/dev/null 2>&1
echo 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"' | sudo tee /etc/udev/rules.d/99-kvm4all.rules >/dev/null; sudo udevadm control --reload-rules; sudo udevadm trigger --name-match=kvm
# 只裝這台電腦已經同意過條款的；要另外同意的就停下來，不替人按同意
sdkmanager emulator "$IMAGE" </dev/null > "$OUT/sdk.log" 2>&1 || { tail -15 "$OUT/sdk.log"; say "模擬器裝不起來"; exit 1; }
export ANDROID_AVD_HOME="$HOME/.android/avd"; mkdir -p "$ANDROID_AVD_HOME"          # 沒寫的話，做的人放在 ~/.config 底下，開的人去 ~/.android 找，就找不到
echo no | avdmanager -s create avd -f -n zo -k "$IMAGE" -d "${PHONE:-pixel_7}" > "$OUT/avd.log" 2>&1 || { cat "$OUT/avd.log"; exit 1; }
emulator -avd zo -no-window -gpu swiftshader -no-snapshot -noaudio -no-boot-anim -camera-back none -camera-front none -memory 4096 -cores 4 > "$OUT/emu.log" 2>&1 & EMU=$!
for i in $(seq 120); do [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && break; kill -0 $EMU 2>/dev/null || break; sleep 3; done
[ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] || { tail -20 "$OUT/emu.log"; say "模擬器開不起來"; exit 1; }
say "模擬器開好了：安卓 $(adb shell getprop ro.build.version.release | tr -d '\r')，$(adb shell wm size | tr -d '\r')，$(adb shell wm density | tr -d '\r')"
adb install -r -g "$APK" | tail -1
set_() { adb shell settings put "$@"; }
set_ global sysui_demo_allowed 1; D="adb shell am broadcast -a com.android.systemui.demo -e command"
$D enter >/dev/null; $D clock -e hhmm 0941 >/dev/null; $D battery -e level 100 -e plugged false >/dev/null; $D notifications -e visible false >/dev/null
for k in window_animation_scale transition_animation_scale animator_duration_scale; do set_ global $k 0; done

shot() {          # 拍一張，縮小，印出來
  adb exec-out screencap -p > "$OUT/$1.png" && cwebp -quiet -resize "${WIDE:-540}" 0 -q "${Q:-76}" "$OUT/$1.png" -o "$OUT/$1.webp" && { echo "@@shot $1"; base64 -w 3000 "$OUT/$1.webp"; echo "@@end"; }
}
ready() { for i in $(seq 90); do adb logcat -d -s zoare:I 2>/dev/null | grep -q '拍照好了' && return 0; adb logcat -d -b crash 2>/dev/null | grep -q "$APP" && return 1; sleep 0.5; done; return 1; }
BAD=0
crash() { adb logcat -d -b crash 2>/dev/null | cut -c1-260 | head -45; adb logcat -d -s zoare:E 2>/dev/null | cut -c1-400 | tail -8; }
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
sees() { if ui | grep -qE "$1"; then echo "✓ $2"; else echo "✗ $2（看不到「$1」）"; BAD=$((BAD+1)); return 1; fi; }
for k in window_animation_scale transition_animation_scale animator_duration_scale; do set_ global $k 1; done
open_ 返回 "-signed -screen product -params '{\"id\":\"p046\"}'"
tap 分享 2.5; case "$(on)" in *ChooserActivity*|*intentresolver*|*ResolverActivity*) echo "✓ 分享會跳出系統的分享" ;; *) echo "✗ 分享沒有跳出來：$(on)"; BAD=$((BAD+1)) ;; esac; shot sys-share
adb shell input keyevent BACK; sleep 1.2; adb shell input keyevent BACK; sleep 1.2; sees '最快結單|湊單進度' "按返回，回到上一頁（首頁）"; adb shell input keyevent BACK; sleep 1.2
case "$(on)" in $APP*) echo "✗ 首頁再按返回，應該離開 app"; BAD=$((BAD+1)) ;; *) echo "✓ 首頁再按返回，離開 app" ;; esac
adb shell am start -W -n $APP/tw.zoare.mall.MainActivity | grep -E 'LaunchState|TotalTime' | tr -d '\r' | tr '\n' ' '; sleep 1.5; sees '最快結單|湊單進度' "再打開，還在剛剛的地方"
adb shell am force-stop $APP; adb shell am start -W -n $APP/tw.zoare.mall.MainActivity | grep -E 'LaunchState|TotalTime' | tr -d '\r' | tr '\n' ' '; sleep 5; sees '最快結單|湊單進度' "整個關掉再打開，還是登入著"
adb shell am start -W -a android.intent.action.VIEW -d 'zoare://open?at=order' >/dev/null; sleep 2.5; sees '訂單' "點連結，到訂單那一頁"; shot sys-link
open_ 許願 "-signed -screen wish"
for i in 1 2 3; do [ -n "$(at 選照片)" ] && break; adb shell input swipe $((W/2)) $((H*70/100)) $((W/2)) $((H*35/100)) 500; sleep 1; done
tap 選照片 3 && { case "$(on)" in *hotopicker*|*PhotoPicker*|*documentsui*|*photopicker*) echo "✓ 選照片會打開系統的相簿" ;; *) echo "✗ 相簿沒有打開：$(on)"; BAD=$((BAD+1)) ;; esac; shot sys-photo; }
crash | grep -A12 "$APP" | head -30
adb shell dumpsys meminfo $APP 2>/dev/null | grep -E 'TOTAL PSS|TOTAL:|Native Heap|Graphics' | tr -d '\r' | head -4
say "拍完了，沒開好的：$BAD"
adb emu kill >/dev/null 2>&1
[ $BAD = 0 ]

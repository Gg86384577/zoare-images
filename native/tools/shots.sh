#!/bin/bash
# 在 Mac 上編好兩個 app、打開模擬器、一頁一頁拍下來（每頁一路往下拍）。
#   tools/shots.sh [要拍哪些]     → 照片在 ios/build/shots/*.png；在 GitHub 上跑的時候也會印在紀錄裡（縮小過的）
# 要拍的頁：商城寫在 tools/shots.txt、QBI bot 寫在 tools/shots-desk.txt（名字都是 q- 開頭）。一行：名字 | 打開 app 帶的參數 | 往下拍幾個畫面。
# 最後那一格寫 x5＝不往下捲，同一個畫面連拍五張（看會動的東西；配 -slow 6 放慢）。
# 給字的話只拍名字裡有那個字的（「全部」＝每一頁）。不管拍哪些，兩個 app 都會編。
# 字裡有「桌面」：最後再把兩個 app 的小工具真的放到模擬器的桌面上、真的按一下，再看嘿 Siri 的句子登記好了沒（ios/QBITests），照片是 q-home-、home-、q-siri- 開頭。
# 字裡有「連線」：在這台 Mac 上開一個跟線上一樣的伺服器（tools/live.mjs，兩萬多件商品），讓模擬 iPhone 真的登入、下單、刪除帳號（ios/QBITests/LiveRun.swift），照片是 live- 開頭。
# 字裡有「正式版」：最後再編一次真的 iPhone 用的正式版（不簽名、不能裝），看編不編得過、多大。
# as- 開頭的是 App Store 要放的，照片用原本的大小印出來（再用 tools/cards.mjs 放進手機框）。
# 前面加 PART=畫面：只拍照、放小工具、編正式版；PART=連線：只真的連線走一趟。雲端分兩台 Mac 同時做，才不會一台做不完碰到時間上限。
set -uo pipefail
cd "$(dirname "$0")/.."
NAME="${SIM:-iPhone 17 Pro}" ONLY="${1:-}" PART="${PART:-}"
# 全部拍完要一個多小時，雲端的 Mac 會碰到時間上限。所以在 GitHub 上沒說要拍哪些，就只拍 App Store 那幾頁、真的連線走一趟；要全部拍就寫「全部」
[ -z "$ONLY" ] && [ -n "${GITHUB_ACTIONS:-}" ] && ONLY='^as-|連線'
[ "$ONLY" = "全部" ] && ONLY=""
OUT=ios/build/shots; mkdir -p "$OUT"
xcodebuild -version; uname -m; xcrun simctl list runtimes | tail -n +2; xcrun simctl list devices available | grep -E "iPhone" | head -20
# 每一種 Mac 主機裝的東西不太一樣：沒有這一支 iPhone 就用別支；沒有縮照片的工具就裝一個。
# 同一個名字常常有好幾支（iOS 26.2、26.4、26.5 各一支）：開著的優先，不然用最新系統的那一支。之後一律認編號：認名字的話，開機之前的設定會寫到另外一支，開好還要再重開一次
pick() { xcrun simctl list devices available | sed -nE 's/^ +(iPhone.*) \(([0-9A-F-]{36})\) \(([A-Za-z ]+)\).*/\3|\2|\1/p' | awk -F'|' -v want="$1" 'want == "" || $3 == want { if ($1 == "Booted" && !on) on = $2; last = $2 } END { print (on ? on : last) }'; }
SIM="$(pick "$NAME")"; [ -n "$SIM" ] || SIM="$(pick "")"
[ -n "$SIM" ] || { echo "這台 Mac 沒有 iPhone 模擬器"; exit 1; }
[ -z "${GITHUB_ACTIONS:-}" ] || command -v cwebp >/dev/null || brew install --quiet webp >/dev/null 2>&1
echo "用這一支拍：$(xcrun simctl list devices available | awk -v id="$SIM" '/^-- /{ os = $2 " " $3 } index($0, id) { sub(/ *\(.*/, ""); sub(/^ +/, ""); print $0 "，" os }')"
# 雲端的 Mac 自己也有幾支很忙的（找東西用的索引、看紀錄的），先停掉。自己的 Mac 不動它
if [ -n "${GITHUB_ACTIONS:-}" ]; then
  echo "這台 Mac：$(sysctl -n hw.ncpu) 顆核心、$(($(sysctl -n hw.memsize) / 1073741824)) GB 記憶體"
  sudo -n mdutil -a -i off >/dev/null 2>&1 && echo "找東西用的索引停掉了"
  sudo -n launchctl unload -w /System/Library/LaunchDaemons/com.apple.diagnosticd.plist 2>&1 | head -2 | cut -c1-160
fi
# 等模擬器開好，最多等這麼多秒。開不起來、或等太久，就說清楚並停下來，不要一直等到整個工作被取消（曾經空等了 30 幾分鐘）
BOOTWAIT="${BOOTWAIT:-900}"
bootwait() {
  local dev="$1" pid t=0
  xcrun simctl bootstatus "$dev" -b >/dev/null &
  pid=$!
  while kill -0 "$pid" 2>/dev/null; do
    if [ "$t" -ge "$BOOTWAIT" ]; then
      kill "$pid" 2>/dev/null; sleep 2; kill -9 "$pid" 2>/dev/null; wait "$pid" 2>/dev/null
      echo "模擬器等了 ${BOOTWAIT} 秒還沒開好：${dev} $(date +%T)"
      xcrun simctl list devices | grep -F "$dev" | head -3
      return 1
    fi
    sleep 1; t=$((t + 1))
  done
  wait "$pid"
}
# 手機一開始就是繁體中文，跟客人的一樣：第一次開機之前先寫進去，就不用為了換語言再重開一次。已經開著的（自己的 Mac）不動它
TW=""
early() {
  local home dir
  xcrun simctl list devices available | grep -F "$SIM" | grep -q "(Shutdown)" || return 0
  home="$HOME/Library/Developer/CoreSimulator/Devices/$SIM/data/Library/Preferences"; mkdir -p "$home"
  defaults write "$home/.GlobalPreferences.plist" AppleLanguages -array zh-Hant-TW; defaults write "$home/.GlobalPreferences.plist" AppleLocale -string zh_TW
  defaults write "$home/com.apple.keyboard.preferences.plist" DidShowContinuousPathIntroduction -bool true          # 鍵盤第一次出來的教學不要跳
  # 連線走一趟：用不到的背景程式先寫進「不要開」的名單（tools/quiet.txt），模擬器開機的時候會看
  [ "$PART" = 連線 ] && [ -n "${GITHUB_ACTIONS:-}" ] || return 0
  dir="/private/var/tmp/com.apple.CoreSimulator.SimDevice.$SIM"; mkdir -p "$dir"; chmod 700 "$dir"
  {
    echo '<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict>'
    quiet | sed 's|.*|<key>com.apple.&</key><true/>|'
    echo '</dict></plist>'
  } > "$dir/disabled.plist"
  plutil -lint "$dir/disabled.plist" >/dev/null || { echo "不要開的名單寫壞了"; mv "$dir/disabled.plist" "$dir/disabled.bad"; }
}
quiet() { grep -vE '^ *(#|$)' tools/quiet.txt | tr -s ' ' '\n' | grep .; }
early
( xcrun simctl boot "$SIM" 2>/dev/null; bootwait "$SIM" || exit 1; xcrun simctl status_bar "$SIM" override --time 9:41 --batteryState charged --batteryLevel 100 --cellularBars 4 --wifiBars 3 ) &
BOOT=$!
BROKE=0 SITE=""          # SITE＝商城要連的伺服器；空的就是示範版
[ "$PART" = 連線 ] && SITE=https://127.0.0.1:8443          # 只走連線那一趟：一次就編成會連線的，不用再編第二次
# 小工具跟 app 共用一個資料夾，要簽過名才拿得到：模擬器用「本機自己簽」就好，不用開發者帳號。這台 Mac 簽不起來就不簽（其他畫面照樣拍得到）
SIGN=(CODE_SIGN_IDENTITY=- CODE_SIGNING_REQUIRED=NO)
build() { xcodebuild -project ios/Zoare.xcodeproj -scheme "$1" -configuration Debug -sdk iphonesimulator -destination "platform=iOS Simulator,id=$SIM" -derivedDataPath ios/build/dd COMPILER_INDEX_STORE_ENABLE=NO ZO_LIVE="$SITE" "${SIGN[@]}" build > "ios/build/$1.txt" 2>&1; }
for scheme in ZOARE QBI; do
  build "$scheme"; CODE=$?
  if [ $CODE != 0 ] && grep -qiE "development team|provisioning profile|signing certificate|requires signing|require signing|CodeSign failed|Command CodeSign" "ios/build/$scheme.txt"; then
    echo "這台 Mac 簽不起來，改成不簽："; grep -iE "error: |CodeSign failed" "ios/build/$scheme.txt" | sort -u | head -5
    SIGN=(CODE_SIGNING_ALLOWED=NO); build "$scheme"; CODE=$?
  fi
  grep -E "(error|warning): " "ios/build/$scheme.txt" | grep -v "appintentsmetadataprocessor" | sort -u | head -120
  if [ $CODE != 0 ]; then echo "${scheme} 編不過（${CODE}）"; tail -25 "ios/build/$scheme.txt"; BROKE=$CODE; else echo "${scheme} 編好了 $(date +%T)"; fi
done
# 「嘿 Siri」的句子是編譯的時候從程式裡抽出來的：沒抽到一樣編得過，只是手機上叫不動。所以印出來看
heard() {
  local f=ios/build/dd/Build/Products/Debug-iphonesimulator/QBI.app/Metadata.appintents/extract.actionsdata
  grep -E "appintentsmetadataprocessor.*(error|warning)" ios/build/QBI.txt | grep -v "extraction skipped" | sort -u | head -8 | cut -c1-300
  [ -f "$f" ] || { echo "嘿 Siri：一句都沒有抽到"; return; }
  node -e 'const d = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")), all = d.autoShortcuts || [];
    console.log(`嘿 Siri：登記了 ${all.length} 種，動作 ${Object.keys(d.actions || {}).length} 個`);
    for (const x of all) console.log(`  ${x.actionIdentifier}：${(x.phraseTemplates || []).map((p) => p.key || JSON.stringify(p)).join("｜")}`);
    if (!all.length) console.log(Object.keys(d).join("｜"));' "$f" | cut -c1-400
}
[ -f ios/build/QBI.txt ] && heard
wait $BOOT || { echo "模擬器沒有開好，不再往下做"; exit 1; }
echo "模擬器開好了 $(date +%T)"
xcrun simctl spawn "$SIM" defaults read -g AppleLanguages 2>/dev/null </dev/null | grep -q "zh-Hant" && { TW=1; echo "手機是繁體中文"; }
BAD=0 SLOW=0
# 打開 app，等它自己說「開好了」（最多等 25 秒；舊款的 Mac 沒有顯示卡，等 60 秒）再拍：開得快就快點拍，開得慢也不會拍到還沒好的畫面
[ "$(uname -m)" = arm64 ] && LONG=50 || LONG=120
TW_ARGS="-AppleLanguages '(zh-Hant-TW)' -AppleLocale zh_TW"          # 這一次打開用繁體中文、台灣：輸入框、系統的視窗跟客人手機上的一樣
start() {
  xcrun simctl spawn "$SIM" notifyutil -1 tw.zoare.ready >/dev/null 2>&1 </dev/null &
  local ear=$! t
  sleep 0.5
  eval "xcrun simctl launch --terminate-running-process '$SIM' $APP $TW_ARGS -fresh $1" >/dev/null </dev/null || { kill $ear 2>/dev/null; return 1; }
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
    sleep "${WAIT:-2.2}"; [ "$LONG" -le 60 ] || sleep 3          # 舊的 Mac：開門的紙套抽開、下面那排滑到這一格都比較慢，太早拍只拍到紙套
    [[ "$args" != *-buy* ]] || sleep $((LONG / 12))          # 跳出來的面板還要自己走幾步（填好、送出、縮到剛好的高度）：新的 Mac 再等 4 秒、舊的 10 秒
    snap "$name"
    for ((i = 2; i <= ${more#x} + 0; i++)); do
      [ "${more:0:1}" = x ] || xcrun simctl spawn "$SIM" notifyutil -p tw.zoare.shoot </dev/null
      sleep "${STEP:-1.2}"; snap "$name-$i"
    done
    RUN="$(xcrun simctl spawn "$SIM" launchctl list 2>/dev/null </dev/null)"          # 先整份收下來再找（接 grep -q 會把前面那支打斷，誤判成當掉）
    [[ "$RUN" == *"$APP"* ]] || { echo "當掉了：${name}"; BAD=1; }
  done < "$3"
}
# 把還沒印過的照片印在紀錄裡（縮小過的；只有在 GitHub 上）。拍完馬上印：後面還有很久的事要做，碰到時間上限被停掉，前面拍的才不會白拍。$1＝最新的幾張先不要印（可能還在寫）
show() {
  [ -n "${GITHUB_ACTIONS:-}" ] || return 0
  local f n w q
  while IFS= read -r f; do
    n=$(basename "$f" .png); [ -s "$OUT/$n.webp" ] && continue
    case "$n" in as-*) w=1206 q=90 ;; *) w=603 q=74 ;; esac
    sips --resampleWidth "${WIDE:-$w}" "$f" --out "$OUT/$n.small.png" >/dev/null 2>&1; cwebp -quiet -q "${Q:-$q}" "$OUT/$n.small.png" -o "$OUT/$n.webp" || continue; mv "$OUT/$n.small.png" "$OUT/last.small"
    echo "@@shot $n"; base64 -i "$OUT/$n.webp" | fold -w 3000; echo; echo "@@end"
  done < <(ls -t "$OUT"/*.png 2>/dev/null | grep -v '\.small\.png$' | tail -n "+$((${1:-0} + 1))" | sort)
}
if [ "$PART" != 連線 ]; then
  [ -d ios/build/dd/Build/Products/Debug-iphonesimulator/ZOARE.app ] && shoot ZOARE tw.zoare.mall tools/shots.txt
  [ -d ios/build/dd/Build/Products/Debug-iphonesimulator/QBI.app ] && shoot QBI tw.zoare.qbibot tools/shots-desk.txt
  echo "拍完了 $(date +%T)，沒開好的有 ${SLOW} 頁"
  show
fi
[ $SLOW -gt 2 ] && BAD=1
# 開機之前沒寫進去的，再補一次（要重開）
taiwan() {
  [ -z "$TW" ] || return 0; TW=1
  xcrun simctl spawn "$SIM" defaults write -g AppleLanguages -array zh-Hant-TW </dev/null; xcrun simctl spawn "$SIM" defaults write -g AppleLocale -string zh_TW </dev/null
  # 鍵盤第一次出來的教學不要跳
  xcrun simctl spawn "$SIM" defaults write com.apple.keyboard.preferences DidShowContinuousPathIntroduction -bool true </dev/null
  xcrun simctl shutdown "$SIM"; xcrun simctl boot "$SIM"; bootwait "$SIM" || { echo "換成中文之後，模擬器沒有開好"; BAD=1; }
  xcrun simctl status_bar "$SIM" override --time 9:41 --batteryState charged --batteryLevel 100 --cellularBars 4 --wifiBars 3
}
# 出錯的時候 Xcode 會自己蒐集一大包診斷，要好幾分鐘，這裡用不到（我們自己有拍照、有紀錄）。舊的 Xcode 沒有這個選項就不加
LEAN=(); xcodebuild -help 2>&1 | grep -q -- "-collect-test-diagnostics" && LEAN=(-collect-test-diagnostics never)
# 測試程式先編好，開始走的時候這台 Mac 就只剩模擬器和 app 在忙
READY=""
ready() {
  [ -z "$READY" ] || return 0
  xcodebuild build-for-testing -project ios/Zoare.xcodeproj -scheme QBI -configuration Debug -sdk iphonesimulator -destination "platform=iOS Simulator,id=$SIM" -derivedDataPath ios/build/dd COMPILER_INDEX_STORE_ENABLE=NO "${SIGN[@]}" > ios/build/tests.txt 2>&1 \
    || { echo "測試程式編不過"; grep -E "error: " ios/build/tests.txt | sort -u | head -20 | cut -c1-300; BAD=1; return 1; }
  READY=1; echo "測試程式編好了 $(date +%T)"
}
# 跑 ios/QBITests 裡的一支。$1＝哪一支、$2＝裡面有幾個、$3＝最多等幾個 6 秒。做完之後 xcodebuild 有時候自己不會收掉：再等半分鐘就幫它收
trial() {
  local out="ios/build/$1.txt" job t over=0 now
  ready || { : > "$out"; return 1; }
  TEST_RUNNER_SHOTS="$PWD/$OUT" TEST_RUNNER_SITE="$SITE" TEST_RUNNER_CODE="${CODE:-}" xcodebuild test-without-building -project ios/Zoare.xcodeproj -scheme QBI -only-testing:"QBITests/$1" -configuration Debug -sdk iphonesimulator \
    -destination "platform=iOS Simulator,id=$SIM" -derivedDataPath ios/build/dd -parallel-testing-enabled NO ${LEAN[@]+"${LEAN[@]}"} > "$out" 2>&1 &
  job=$!; MOST=0
  for ((t = 0; t < $3 && over < 6; t++)); do
    kill -0 $job 2>/dev/null || break; sleep 6; show 1; grep -q "Executed $2 test" "$out" && over=$((over + 1))
    now=$(ps -axo rss=,command= | awk '/ZOARE\.app\/ZOARE/ && !/awk/ && !n { n = $1 } END { print n }'); [ "${now:-0}" -gt $MOST ] && MOST=$now
    # 這台 Mac 自己在忙什麼：一件事很慢的時候，才分得出是 app 慢還是電腦慢
    echo "$(date +%T) 排隊 $(sysctl -n vm.loadavg | awk '{ print $2 }')、借硬碟當記憶體 $(sysctl -n vm.swapusage | awk '{ print $6 }')：$(ps -Aceo pcpu=,comm= -r | awk 'NR <= 5 && $1 > 8 { p = $1; $1 = ""; printf "%s %d%%、", substr($0, 2), p }')" >> "ios/build/$1-busy.txt"
  done
  kill $job 2>/dev/null && { [ $over -gt 0 ] && echo "都做完了，xcodebuild 沒有自己收掉，幫它收" || echo "花太久，先停：$1"; }
}
# 那一支真的跑完 $2 項、一項都沒錯才算過。走到一半停了，測試程式會自己重開、多印一行「跑了 0 項、0 個失敗」，那個不算
passed() { grep -qE "Executed $2 tests?, with 0 failures" "$1" && ! grep -qE "[*][*] TEST FAILED|: error: -\[" "$1"; }
# 剛開好機的模擬器，裡面幾百個小程式同時醒過來，雲端的 Mac 會忙到連畫面都卡住（有一次排隊的有 668 個，走到登入就停了）。等它靜下來再走，量出來的時間才是 app 自己的
calm() {
  local t now=0 most=$(($(sysctl -n hw.ncpu) * 8))
  for ((t = 0; t < 36; t++)); do now=$(sysctl -n vm.loadavg | awk '{ print int($2) }'); [ "$now" -le $most ] && break; sleep 10; done
  echo "連線：等這台 Mac 靜下來，$((t * 10)) 秒，排隊 ${now} 個（${most} 個以下就開始）"
}
# 開機之前寫的那份「不要開」的名單有沒有用上。沒用上的話，開好了再一次一批關掉
hush() {
  local off root f some; off=$(offs)
  if [ "$off" -lt 100 ]; then
    root="$(node -e 'const { execFileSync: x } = require("child_process"), j = (a) => JSON.parse(x("xcrun", ["simctl", "list", a, "-j"], { maxBuffer: 1e8 }));
      const at = Object.entries(j("devices").devices).find(([, d]) => d.some((y) => y.udid === process.argv[1]))?.[0]; console.log(j("runtimes").runtimes.find((r) => r.identifier === at)?.runtimeRoot || "");' "$SIM")"
    echo "連線：開機前的名單只用上 ${off} 個，開好了再關：${root}"
    for f in LaunchDaemons LaunchAgents; do
      quiet | while IFS= read -r some; do [ -f "$root/System/Library/$f/com.apple.$some.plist" ] && echo "$root/System/Library/$f/com.apple.$some.plist"; done | tr '\n' '\0' | xargs -0 -n 60 xcrun simctl spawn "$SIM" launchctl unload -w 2>&1 | head -3 | cut -c1-200
    done
    off=$(offs)
  fi
  echo "連線：用不到的背景程式關了 ${off} 個，還在跑的 $(xcrun simctl spawn "$SIM" launchctl list 2>/dev/null </dev/null | awk '$1 ~ /^[0-9]+$/' | wc -l | tr -d ' ') 個 $(date +%T)"
}
offs() { xcrun simctl spawn "$SIM" launchctl print-disabled system 2>/dev/null </dev/null | grep -cE '=> (disabled|true)'; }
# 小工具真的放到桌面上。桌面的樣子每一版 iPhone 都不同，找不到按鈕不算整份失敗，但會寫出來
home() {
  taiwan
  local built=ios/build/dd/Build/Products/Debug-iphonesimulator; [ -d "$built/ZOARE.app" ] && xcrun simctl install "$SIM" "$built/ZOARE.app"
  xcrun simctl privacy "$SIM" grant microphone tw.zoare.qbibot
  trial HomeScreen 3 150
  grep -E "桌面：|error: |\*\* TEST|with [0-9]+ failure" ios/build/HomeScreen.txt | cut -c1-260 | head -160
  grep -q "，沒有跳出來" ios/build/HomeScreen.txt && { echo "小工具按了，app 沒有跳出來"; BAD=1; }
  local id d
  for id in tw.zoare.qbibot tw.zoare.mall; do
    echo "小工具和 app 共用的資料夾：${id}"; d="$(xcrun simctl get_app_container "$SIM" "$id" groups 2>/dev/null | awk '{ print $NF }' | head -1)"; [ -d "$d/glance" ] && ls -la "$d/glance" | head -20
  done
  xcrun simctl spawn "$SIM" log show --style compact --last 12m --predicate 'process == "QBIWidgets" OR process == "ZoareWidgets" OR (process == "chronod" AND eventMessage CONTAINS "tw.zoare" AND messageType >= 16)' 2>/dev/null | tail -30 | cut -c1-300
}
[ "$PART" != 連線 ] && [[ "桌面" =~ ${ONLY:-^$} ]] && [ -d ios/build/dd/Build/Products/Debug-iphonesimulator/QBI.app ] && home
# 「去看看」走的那一條路，app 自己來回 40 次（Shared/Shoot.swift 的 turns）；關掉動畫的手機再 40 次。到了幾次、分頁列有沒有把人送回去，在最後「換分頁」那一段
turns() {
  local ear t still
  APP=tw.zoare.mall; xcrun simctl install "$SIM" ios/build/dd/Build/Products/Debug-iphonesimulator/ZOARE.app || { BAD=1; return 0; }
  start ""; sleep 2
  for still in false true; do
    xcrun simctl spawn "$SIM" defaults write com.apple.Accessibility ReduceMotionEnabled -bool $still </dev/null
    xcrun simctl spawn "$SIM" notifyutil -1 tw.zoare.turned >/dev/null 2>&1 </dev/null & ear=$!
    start "-signed -turns 40"
    for ((t = 0; t < 420; t++)); do kill -0 $ear 2>/dev/null || break; sleep 1; done
    kill $ear 2>/dev/null && { echo "來回：七分鐘還沒走完"; BAD=1; }
    # 從購物車去結帳的那一下，連拍十張：返回鍵的後面不能閃一塊方的
    start "-signed -do '[[\"cartAdd\",{\"id\":\"p031\",\"qty\":21}]]' -screen cart -then '[\"checkout\",{\"line\":\"jp\"}]'"; sleep 2
    for t in 1 2 3 4 5 6 7 8 9 10; do snap "turn-$still-$t"; done
  done
  xcrun simctl spawn "$SIM" defaults write com.apple.Accessibility ReduceMotionEnabled -bool false </dev/null
}
[ "$PART" != 連線 ] && [[ "來回" =~ ${ONLY:-^$} ]] && turns
# 真的連上伺服器走一趟。app 只肯連加密的網址，所以自己做一張憑證，只裝進模擬器；app 本身什麼都不用改
live() {
  local d=ios/build/live built=ios/build/dd/Build/Products/Debug-iphonesimulator web t small
  tools/cert.sh "$d" || { echo "連線：憑證做不出來"; BAD=1; return; }
  node tools/live.mjs 8443 "$d/site.pem" "$d/site.key" > "$d/server.txt" 2>&1 & web=$!
  for ((t = 0; t < 40; t++)); do grep -q "開好了" "$d/server.txt" && break; sleep 1; done
  CODE="$(sed -n 's/^開好了 //p' "$d/server.txt" | head -1)"; [ -n "$CODE" ] || { echo "連線：伺服器開不起來"; cat "$d/server.txt"; BAD=1; kill $web 2>/dev/null; return; }
  # 網址用 127.0.0.1，不用 localhost：localhost 可能先解成 IPv6 的 ::1，舊款 Intel 的模擬器走這一條會連不到（登入頁就不會出現「App Review 登入」）。憑證兩種都寫了
  SITE=https://127.0.0.1:8443
  for u in https://127.0.0.1:8443 https://localhost:8443 "https://[::1]:8443"; do printf '連線：這台 Mac 連 %s → ' "$u"; curl -s -o /dev/null --max-time 10 --cacert "$d/ca.pem" -w '%{http_code}\n' "$u/__log" || echo "連不到"; done
  [ "$PART" = 連線 ] || build ZOARE || { echo "連線：編不過"; tail -25 ios/build/ZOARE.txt; BAD=1; kill $web; SITE=""; return; }
  [ -d "$built/ZOARE.app" ] || { echo "連線：沒有編好的 app"; BAD=1; kill $web; return; }
  taiwan
  xcrun simctl keychain "$SIM" add-root-cert "$d/ca.pem"; xcrun simctl spawn "$SIM" defaults write com.apple.Accessibility ReduceMotionEnabled -bool true </dev/null
  xcrun simctl uninstall "$SIM" tw.zoare.mall 2>/dev/null; xcrun simctl install "$SIM" "$built/ZOARE.app"
  hush; ready; calm
  t=240; [ "$(uname -m)" = x86_64 ] && t=420          # 舊款 Intel 的 Mac 慢一倍：走完要半個多小時
  trial LiveRun 1 "$t"
  grep -E "連線：|\*\* TEST|with [0-9]+ failure" ios/build/LiveRun.txt | grep -v "連線：畫面上 " | cut -c1-300 | head -400
  echo "沒照預期的時候，畫面上有："; grep -E "連線：(✗|畫面上 )" ios/build/LiveRun.txt | cut -c1-200 | head -300
  passed ios/build/LiveRun.txt 1 || { echo "連線：這一趟沒有走完"; BAD=1; why; }
  echo "商城最多用掉 $((MOST / 1024)) MB 記憶體"
  echo "這台 Mac 那時候在忙的（每 6 秒看一次）："; sed 's/、$//; s/^/  /' ios/build/LiveRun-busy.txt 2>/dev/null | cut -c1-170 | head -110
  echo "伺服器這邊看到的："; curl -s --max-time 20 --cacert "$d/ca.pem" "$SITE/__log"; grep -v "開好了" "$d/server.txt" | head -20 | cut -c1-300
  WEB=$web SITE=""
}
# 沒走完的時候：測試工具自己說了什麼；第一次沒照預期的那一分鐘，模擬手機裡管手指、管畫面的那幾支說了什麼
why() {
  local at s; echo "測試工具自己說的："; grep -E "error: " ios/build/LiveRun.txt | grep -v " : failed - " | sed -E 's/^.*error: //' | cut -c1-260 | uniq -c | head -30
  at=$(grep -m1 "連線：✗" ios/build/LiveRun.txt | grep -oE "[0-9]{2}:[0-9]{2}:[0-9]{2}" | tail -1); [ -n "$at" ] || return 0
  s=$(date -j -f "%Y-%m-%d %H:%M:%S" "$(date +%F) $at" +%s 2>/dev/null) || return 0
  echo "第一次沒照預期（${at}）前一分半，模擬手機自己的紀錄："
  xcrun simctl spawn "$SIM" log show --style compact --start "$(date -j -r $((s - 90)) '+%F %T')" --end "$(date -j -r $((s + 5)) '+%F %T')" --predicate '(process == "backboardd" OR process == "testmanagerd" OR process == "SpringBoard") AND (messageType >= 16 OR eventMessage CONTAINS[c] "touch" OR eventMessage CONTAINS[c] "digitizer" OR eventMessage CONTAINS[c] "synthesi" OR eventMessage CONTAINS[c] "watchdog")' 2>/dev/null </dev/null | cut -c1-240 | tail -90
}
WEB=""
# 最小支的 iPhone：登入頁的三顆按鈕、下面的小字放得下嗎。放最後做，先把大的那支關掉：雲端的 Mac 同時開兩支會忙不過來
tiny() {
  local d=ios/build/live small; xcrun simctl shutdown "$SIM" 2>/dev/null; BOOTWAIT=420
  small="$(xcrun simctl create zoare-small "iPhone SE (3rd generation)" 2>/dev/null)" || { echo "連線：這台 Mac 沒有最小支的 iPhone，跳過那一張"; return; }
  if xcrun simctl boot "$small" && bootwait "$small"; then
    xcrun simctl keychain "$small" add-root-cert "$d/ca.pem"; xcrun simctl install "$small" ios/build/dd/Build/Products/Debug-iphonesimulator/ZOARE.app
    xcrun simctl launch "$small" tw.zoare.mall -AppleLanguages "(zh-Hant-TW)" -AppleLocale zh_TW -fresh >/dev/null; sleep 14; xcrun simctl io "$small" screenshot --type=png "$OUT/live-small-login.png" >/dev/null 2>&1
  else echo "連線：最小支的模擬器開不起來，跳過那一張"; fi
  xcrun simctl delete "$small"
}
[ "$PART" != 畫面 ] && [[ "連線" =~ ${ONLY:-^$} ]] && live
# 真的 iPhone 用的正式版：跟上面拍照用的不一樣（最佳化、另一種晶片、拍照用的那幾段都拿掉），所以要另外編一次才知道過不過
real() {
  local scheme app code
  for scheme in ZOARE QBI; do
    xcodebuild -project ios/Zoare.xcodeproj -scheme "$scheme" -configuration Release -sdk iphoneos -destination "generic/platform=iOS" -derivedDataPath ios/build/rel \
      COMPILER_INDEX_STORE_ENABLE=NO CODE_SIGNING_ALLOWED=NO build > "ios/build/$scheme-real.txt" 2>&1; code=$?
    grep -E "(error|warning): " "ios/build/$scheme-real.txt" | grep -v "appintentsmetadataprocessor" | sort -u | head -60
    [ $code = 0 ] || { echo "正式版：${scheme} 編不過（${code}）"; tail -25 "ios/build/$scheme-real.txt"; BROKE=$code; continue; }
    app="ios/build/rel/Build/Products/Release-iphoneos/$scheme.app"
    echo "正式版：${scheme} 編好了 $(date +%T)，$(du -sm "$app" | cut -f1) MB；裡面的小工具：$(ls "$app/PlugIns" 2>/dev/null | tr '\n' ' ')"; du -sm "$app"/* | sort -rn | head -6
  done
}
[ "$PART" != 連線 ] && [[ "正式版" =~ ${ONLY:-^$} ]] && real
echo "全部做完 $(date +%T)"
LOG=ios/build/app.log; xcrun simctl spawn "$SIM" log show --style compact --last 45m --predicate 'subsystem BEGINSWITH "tw.zoare"' > "$LOG" 2>/dev/null
echo "規則說有問題的："; grep -E " (E|F) " "$LOG" | sed -E 's/^.*(E|F) +[^ ]+ +//' | cut -c1-300 | sort | uniq -c | sort -rn | head -30
echo "打開花多久（毫秒，中間那次／最慢那次）："
for w in 規則載好 資料好了 進來了 可以拍了; do grep "\] ${w} " "$LOG" | awk '{ print $NF }' | sort -n | awk -v w="$w" '{ a[NR] = $1 } END { if (NR) print "  " w, a[int((NR + 1) / 2)] "／" a[NR], "（" NR " 次）" }'; done
grep -q "卡在：" "$LOG" && { echo "按了沒反應的時候，app 說："; grep "卡在：" "$LOG" | sed -E 's/^[^ ]+ ([0-9:]+)[^ ]* .*卡在：/  \1  /' | cut -c1-260 | head -160; }
moves() { grep "換頁：" "$LOG" | sed -E 's/^[^ ]+ ([0-9:.]+) .*換頁：/  \1  /; s/ [0-9]+MB [0-9]+$//' | cut -c1-110; }
if [ "$PART" != 連線 ] && [[ "來回" =~ ${ONLY:-^$} ]]; then
  moves | grep -E "自己來回|沒有到購物車" | head -90
  [ "$(moves | grep -c "自己來回 40 次，到了 40 次")" = 2 ] || { echo "來回：不是每一次都到得了購物車"; BAD=1; }
  echo "分頁列把人送回去 $(moves | grep -c "再叫它去一次") 次："; moves | grep -B4 -A1 "再叫它去一次" | head -150
fi
[ "$PART" = 連線 ] && { echo "換分頁、跳出來的提示（照時間）："; moves | tail -330; }
grep -q "手指：" "$LOG" && { echo "app 收到的手指，一共 $(grep -c "手指：按下" "$LOG") 次，最後幾次："; grep "手指：" "$LOG" | tail -40 | sed -E 's/^[^ ]+ ([0-9:.]+) .*手指：/\1 /; s/ [0-9]+MB [0-9]+$//' | cut -c1-60 | tr '\n' '|'; echo; }
echo "比較慢的（一件一件，照時間）："
grep "慢：" "$LOG" | sed -E 's/^[^ ]+ ([0-9:.]+) .*慢：/  \1  /' | cut -c1-160 | head -150
echo "每一頁問了大腦幾次："; grep -o "問了：[a-zA-Z]*" "$LOG" | sort | uniq -c | sort -rn | head -40 | awk '{ printf "%s %s　", $2, $1 } END { print "" }'
[ -n "$WEB" ] && { tiny; kill "$WEB" 2>/dev/null; echo "最小支的看完了 $(date +%T)"; }
show
[ $BROKE != 0 ] && exit "$BROKE"
exit $BAD

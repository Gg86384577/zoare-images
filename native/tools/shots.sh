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
SIM="${SIM:-iPhone 17 Pro}" ONLY="${1:-}" PART="${PART:-}"
# 全部拍完要一個多小時，雲端的 Mac 會碰到時間上限。所以在 GitHub 上沒說要拍哪些，就只拍 App Store 那幾頁、真的連線走一趟；要全部拍就寫「全部」
[ -z "$ONLY" ] && [ -n "${GITHUB_ACTIONS:-}" ] && ONLY='^as-|連線'
[ "$ONLY" = "全部" ] && ONLY=""
OUT=ios/build/shots; mkdir -p "$OUT"
xcodebuild -version; uname -m; xcrun simctl list runtimes | tail -n +2; xcrun simctl list devices available | grep -E "iPhone" | head -20
# 每一種 Mac 主機裝的東西不太一樣：沒有這一支 iPhone 就用第一支有的；沒有縮照片的工具就裝一個
xcrun simctl list devices available | grep -qF "    $SIM (" || SIM="$(xcrun simctl list devices available | sed -nE 's/^ +(iPhone.*) \([0-9A-F-]{36}\).*/\1/p' | head -1)"
[ -n "$SIM" ] || { echo "這台 Mac 沒有 iPhone 模擬器"; exit 1; }
[ -z "${GITHUB_ACTIONS:-}" ] || command -v cwebp >/dev/null || brew install --quiet webp >/dev/null 2>&1
echo "用這一支拍：${SIM}"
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
  local id home; id="$(xcrun simctl list devices available | grep -F "    $SIM (" | head -1 | grep -oE "[0-9A-F-]{36}")"; [ -n "$id" ] || return 0
  xcrun simctl list devices available | grep -F "$id" | grep -q "(Shutdown)" || return 0
  home="$HOME/Library/Developer/CoreSimulator/Devices/$id/data/Library/Preferences"; mkdir -p "$home"
  defaults write "$home/.GlobalPreferences.plist" AppleLanguages -array zh-Hant-TW; defaults write "$home/.GlobalPreferences.plist" AppleLocale -string zh_TW
  defaults write "$home/com.apple.keyboard.preferences.plist" DidShowContinuousPathIntroduction -bool true          # 鍵盤第一次出來的教學不要跳
}
early
( xcrun simctl boot "$SIM" 2>/dev/null; bootwait "$SIM" || exit 1; xcrun simctl status_bar "$SIM" override --time 9:41 --batteryState charged --batteryLevel 100 --cellularBars 4 --wifiBars 3 ) &
BOOT=$!
BROKE=0 SITE=""          # SITE＝商城要連的伺服器；空的就是示範版
[ "$PART" = 連線 ] && SITE=https://127.0.0.1:8443          # 只走連線那一趟：一次就編成會連線的，不用再編第二次
# 小工具跟 app 共用一個資料夾，要簽過名才拿得到：模擬器用「本機自己簽」就好，不用開發者帳號。這台 Mac 簽不起來就不簽（其他畫面照樣拍得到）
SIGN=(CODE_SIGN_IDENTITY=- CODE_SIGNING_REQUIRED=NO)
build() { xcodebuild -project ios/Zoare.xcodeproj -scheme "$1" -configuration Debug -sdk iphonesimulator -destination "platform=iOS Simulator,name=$SIM" -derivedDataPath ios/build/dd COMPILER_INDEX_STORE_ENABLE=NO ZO_LIVE="$SITE" "${SIGN[@]}" build > "ios/build/$1.txt" 2>&1; }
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
# 跑 ios/QBITests 裡的一支。$1＝哪一支、$2＝裡面有幾個、$3＝最多等幾個 6 秒。做完之後 xcodebuild 有時候自己不會收掉：再等半分鐘就幫它收
trial() {
  local out="ios/build/$1.txt" job t over=0 bad=0 peek=0
  TEST_RUNNER_SHOTS="$PWD/$OUT" TEST_RUNNER_SITE="$SITE" TEST_RUNNER_CODE="${CODE:-}" xcodebuild test -project ios/Zoare.xcodeproj -scheme QBI -only-testing:"QBITests/$1" -configuration Debug -sdk iphonesimulator \
    -destination "platform=iOS Simulator,name=$SIM" -derivedDataPath ios/build/dd -parallel-testing-enabled NO ${LEAN[@]+"${LEAN[@]}"} COMPILER_INDEX_STORE_ENABLE=NO "${SIGN[@]}" > "$out" 2>&1 &
  job=$!; MOST=0
  for ((t = 0; t < $3 && over < 6; t++)); do
    kill -0 $job 2>/dev/null || break; sleep 6; show 1; grep -q "Executed $2 test" "$out" && over=$((over + 1))
    local now; now=$(ps -axo rss=,command= | awk '/ZOARE\.app\/ZOARE/ && !/awk/ && !n { n = $1 } END { print n }'); [ "${now:-0}" -gt $MOST ] && MOST=$now
    # 這台 Mac 自己在忙什麼：一件事很慢的時候，才分得出是 app 慢還是電腦慢
    echo "$(date +%T) 排隊 $(sysctl -n vm.loadavg | awk '{ print $2 }')：$(ps -Aceo pcpu=,comm= -r | awk 'NR <= 5 && $1 > 8 { p = $1; $1 = ""; printf "%s %d%%、", substr($0, 2), p }')" >> "ios/build/$1-busy.txt"
    # 剛剛有一步沒照預期：看 app 那一秒在忙什麼（最多看三次）
    now=$(grep -c "✗" "$out"); [ "${now:-0}" -gt $bad ] && [ $peek -lt 3 ] && { bad=$now peek=$((peek + 1)); sample "$(pgrep -x ZOARE | head -1)" 1 5 -mayDie -file "ios/build/peek-$peek.txt" >/dev/null 2>&1; }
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
  calm
  trial LiveRun 1 240
  grep -E "連線：|\*\* TEST|with [0-9]+ failure" ios/build/LiveRun.txt | grep -v "連線：畫面上 " | cut -c1-300 | head -400
  echo "沒照預期的時候，畫面上有："; grep -E "連線：(✗|畫面上 )" ios/build/LiveRun.txt | cut -c1-200 | head -300
  passed ios/build/LiveRun.txt 1 || { echo "連線：這一趟沒有走完"; BAD=1; }
  for t in 1 2 3; do [ -f "ios/build/peek-$t.txt" ] && { echo "第 $t 次沒照預期的時候，app 的畫面那條線在做："; awk '/com.apple.main-thread/ { on = 1 } on && n < 40 { print; n++ }' "ios/build/peek-$t.txt" | sed -E 's/  \(in [^)]*\).*$//' | cut -c1-170; }; done
  echo "商城最多用掉 $((MOST / 1024)) MB 記憶體"
  echo "這台 Mac 那時候在忙的（每 6 秒看一次）："; sed 's/、$//; s/^/  /' ios/build/LiveRun-busy.txt 2>/dev/null | cut -c1-170 | head -110
  echo "伺服器這邊看到的："; curl -s --max-time 20 --cacert "$d/ca.pem" "$SITE/__log"; grep -v "開好了" "$d/server.txt" | head -20 | cut -c1-300
  WEB=$web SITE=""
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
echo "比較慢的（一件一件，照時間）："
grep "慢：" "$LOG" | sed -E 's/^[^ ]+ ([0-9:.]+) .*慢：/  \1  /' | cut -c1-160 | head -150
echo "每一頁問了大腦幾次："; grep -o "問了：[a-zA-Z]*" "$LOG" | sort | uniq -c | sort -rn | head -40 | awk '{ printf "%s %s　", $2, $1 } END { print "" }'
[ -n "$WEB" ] && { tiny; kill "$WEB" 2>/dev/null; echo "最小支的看完了 $(date +%T)"; }
show
[ $BROKE != 0 ] && exit "$BROKE"
exit $BAD

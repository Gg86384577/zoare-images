#!/bin/bash
# 做安卓版簽名用的鑰匙，只做一次，在老闆自己的電腦上做（Mac 本來就有 openssl，不用裝東西）：
#   tools/droid-key.sh <放在哪個資料夾>
# 鑰匙不進 git、不傳給別人。整個檔案的內容貼到 GitHub 的 Settings → Secrets and variables → Actions，名字 ANDROID_KEY。
# 鑰匙丟了，客人就不能更新，只能移除重裝：這個檔案要另外留一份。印出來的指紋可以公開，記到 native/android/cert.txt。
set -eu; d="${1:?放在哪個資料夾}"; f="$d/安卓簽名鑰匙.pem"; umask 077
[ ! -e "$f" ] || { echo "已經有一把了，不重做：$f"; openssl x509 -in "$f" -noout -fingerprint -sha256 | sed 's/.*=//; s/://g' | tr A-F a-f; exit 0; }
mkdir -p "$d"; t="$(mktemp -d)"
openssl req -x509 -newkey rsa:4096 -sha256 -nodes -days 14600 -subj "/CN=ZOARE" -keyout "$t/k" -out "$t/c" 2>/dev/null
cat "$t/k" "$t/c" > "$f"; rm "$t/k" "$t/c"; rmdir "$t"
openssl x509 -in "$f" -noout -fingerprint -sha256 | sed 's/.*=//; s/://g' | tr A-F a-f

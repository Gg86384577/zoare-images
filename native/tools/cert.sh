#!/bin/bash
# 自己做一張給 localhost 用的憑證（ca.pem＝要裝進模擬器、叫它相信的；site.pem、site.key＝伺服器用的）。只在這一次用，不進 git。
# 用法：tools/cert.sh <放哪裡>
d="${1:?放哪裡}"; mkdir -p "$d" || exit 1
printf '[req]\ndistinguished_name=n\nprompt=no\n[n]\nCN=ZOARE test\n[ca]\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign\nsubjectKeyIdentifier=hash\n[site]\nbasicConstraints=CA:FALSE\nsubjectAltName=DNS:localhost,IP:127.0.0.1,IP:::1\nextendedKeyUsage=serverAuth\n' > "$d/c.cnf"
openssl req -x509 -newkey rsa:2048 -nodes -sha256 -days 30 -config "$d/c.cnf" -extensions ca -keyout "$d/ca.key" -out "$d/ca.pem" 2>/dev/null &&
  openssl req -newkey rsa:2048 -nodes -sha256 -config "$d/c.cnf" -subj "/CN=localhost" -keyout "$d/site.key" -out "$d/site.csr" 2>/dev/null &&
  openssl x509 -req -sha256 -days 30 -in "$d/site.csr" -CA "$d/ca.pem" -CAkey "$d/ca.key" -set_serial 2 -extfile "$d/c.cnf" -extensions site -out "$d/site.pem" 2>/dev/null

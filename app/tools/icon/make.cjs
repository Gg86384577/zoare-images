// 把 icon.html 出成兩個 app 的圖示。App Store 要 1024×1024、不透明、不要自己加圓角（系統會裁）。
// 用法：node app/tools/icon/make.cjs    （需要 playwright 和 python3 的 Pillow）
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const path = require("path");
const out = path.join(__dirname, "..", "..", "media");
(async () => {
  const b = await chromium.launch();
  const pg = await b.newPage({ viewport: { width: 5120, height: 1024 }, deviceScaleFactor: 1 });
  await pg.goto("file://" + path.join(__dirname, "icon.html"));
  await pg.evaluate(() => document.fonts.ready);
  await pg.waitForTimeout(400);
  for (const id of ["shop", "desk", "shop-mask", "desk-mask", "store"]) await pg.locator("#" + id).screenshot({ path: path.join(out, `icon-${id}-1024.png`) });
  await b.close();
  // 去掉透明色版（App Store 不收有 alpha 的圖示），再出小尺寸
  execFileSync("python3", ["-I", "-c", `
from PIL import Image
import os, sys
d = sys.argv[1]
for k in ("shop", "desk"):
    im = Image.open(f"{d}/icon-{k}-1024.png").convert("RGB")
    im.save(f"{d}/icon-{k}-1024.png", optimize=True)
    for n in (512, 192, 180):
        im.resize((n, n), Image.LANCZOS).save(f"{d}/icon-{k}-{n}.png", optimize=True)
for k, sizes in (("shop-mask", (512,)), ("desk-mask", (512,)), ("store", (512, 192, 180))):
    im = Image.open(f"{d}/icon-{k}-1024.png").convert("RGB")
    for n in sizes:
        im.resize((n, n), Image.LANCZOS).save(f"{d}/icon-{k}-{n}.png", optimize=True)
    os.remove(f"{d}/icon-{k}-1024.png")      # 這幾種只有網頁用，不用留大張的
`, out]);
  console.log("出好了：icon-shop-*.png（客人的商城）、icon-desk-*.png（老闆的 QBI bot）、*-mask-512.png（安卓裁成圓形用）、icon-store-*.png（VIP 自己的店，加到主畫面用）");
})();

// 把 icon.html 出成兩個 app 的圖示。App Store 要 1024×1024、不透明、不要自己加圓角（系統會裁）。
// 用法：node app/tools/icon/make.cjs    （需要 playwright 和 python3 的 Pillow）
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const path = require("path");
const out = path.join(__dirname, "..", "..", "media");
(async () => {
  const b = await chromium.launch();
  const pg = await b.newPage({ viewport: { width: 2048, height: 1024 }, deviceScaleFactor: 1 });
  await pg.goto("file://" + path.join(__dirname, "icon.html"));
  await pg.evaluate(() => document.fonts.ready);
  await pg.waitForTimeout(400);
  for (const id of ["shop", "desk"]) await pg.locator("#" + id).screenshot({ path: path.join(out, `icon-${id}-1024.png`) });
  await b.close();
  // 去掉透明色版（App Store 不收有 alpha 的圖示），再出小尺寸
  execFileSync("python3", ["-I", "-c", `
from PIL import Image
import sys
d = sys.argv[1]
for k in ("shop", "desk"):
    im = Image.open(f"{d}/icon-{k}-1024.png").convert("RGB")
    im.save(f"{d}/icon-{k}-1024.png", optimize=True)
    for n in (512, 192, 180):
        im.resize((n, n), Image.LANCZOS).save(f"{d}/icon-{k}-{n}.png", optimize=True)
`, out]);
  console.log("出好了：icon-shop-*.png（客人的商城）、icon-desk-*.png（老闆的 QBI bot）");
})();

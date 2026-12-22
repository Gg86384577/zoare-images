// 把 icon.html 出成 app 圖示。App Store 要 1024×1024、不透明、不要自己加圓角（系統會裁）。
// 用法：node app/tools/icon/make.cjs    （需要 playwright 和 python3 的 Pillow）
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const path = require("path");
const out = path.join(__dirname, "..", "..", "media");
(async () => {
  const b = await chromium.launch();
  const pg = await b.newPage({ viewport: { width: 2048, height: 1024 }, deviceScaleFactor: 1 });
  await pg.goto("file://" + path.join(__dirname, "icon.html"));
  await pg.waitForTimeout(400);
  await pg.locator("#a").screenshot({ path: path.join(out, "icon-1024.png") });
  await pg.locator("#b").screenshot({ path: path.join(out, "icon-light-1024.png") });
  await b.close();
  // 去掉透明色版（App Store 不收有 alpha 的圖示），再出小尺寸
  execFileSync("python3", ["-I", "-c", `
from PIL import Image
import sys
d = sys.argv[1]
for name in ("icon-1024.png", "icon-light-1024.png"):
    Image.open(d + "/" + name).convert("RGB").save(d + "/" + name, optimize=True)
im = Image.open(d + "/icon-1024.png")
im.resize((512, 512), Image.LANCZOS).save(d + "/icon-512.png", optimize=True)
im.resize((180, 180), Image.LANCZOS).save(d + "/icon-180.png", optimize=True)
`, out]);
  console.log("出好了：media/icon-1024.png、icon-light-1024.png、icon-512.png、icon-180.png");
})();

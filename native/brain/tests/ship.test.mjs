// 上架的時候 Apple 會先用機器檢查的那幾樣：少一樣就退件。這裡先對一次，不用等送出去才知道。
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const IOS = fileURLToPath(new URL("../../ios/", import.meta.url)), read = (p) => readFileSync(IOS + p, "utf8");
/** 一個 app（或一組小工具）由哪幾個資料夾編成，跟專案檔一樣 */
const APPS = {
  ZOARE: { from: ["Zoare", "Shared", "Common", "ZoareGlance"], plist: "Config/Zoare-Info.plist", say: "Zoare/PrivacyInfo.xcprivacy" },
  QBI: { from: ["QBI", "Shared", "Common", "QBIGlance"], plist: "Config/QBI-Info.plist", say: "QBI/PrivacyInfo.xcprivacy" },
  ZoareWidgets: { from: ["ZoareWidgets", "ZoareGlance", "Common"], plist: "Config/ZoareWidgets-Info.plist", say: "ZoareWidgets/PrivacyInfo.xcprivacy" },
  QBIWidgets: { from: ["QBIWidgets", "QBIGlance", "Common"], plist: "Config/QBIWidgets-Info.plist", say: "QBIWidgets/PrivacyInfo.xcprivacy" },
};
const files = (dir) => readdirSync(IOS + dir, { withFileTypes: true }).flatMap((x) => (x.isDirectory() ? files(`${dir}/${x.name}`) : x.name.endsWith(".swift") ? [`${dir}/${x.name}`] : []));
/** 上架的版本裡真的有的那幾行：只有測試版才編的拿掉，註解也拿掉 */
function shipped(src) {
  const out = [], stack = [];
  for (const line of src.split("\n")) {
    const t = line.trim();
    if (t.startsWith("#if ")) stack.push(t === "#if DEBUG" ? false : t === "#if !DEBUG" ? true : null);
    else if (t === "#else") { const k = stack.pop(); stack.push(k === null ? null : !k); }
    else if (t.startsWith("#elseif")) { stack.pop(); stack.push(null); }
    else if (t === "#endif") stack.pop();
    else if (!stack.includes(false) && !t.startsWith("//")) out.push(line);
  }
  return out.join("\n");
}
const code = (app) => APPS[app].from.flatMap(files).map((f) => shipped(read(f))).join("\n");

// https://developer.apple.com/documentation/bundleresources/describing-use-of-required-reason-api
const NEEDS_REASON = {
  UserDefaults: /\b(?:NS)?UserDefaults\b|@AppStorage\b/,
  SystemBootTime: /\bsystemUptime\b|\bmach_absolute_time\b/,
  FileTimestamp: /\b(?:creationDate|modificationDate|contentModificationDate|fileModificationDate|creationDateKey|contentModificationDateKey|getattrlist|fstat|lstat|stat)\b\s*[:(,\])]/,
  DiskSpace: /\bvolume(?:Available|Total)Capacity\w*|\bsystem(?:Free)?Size\b|\bstatv?fs\b/,
  ActiveKeyboards: /\bactiveInputModes\b/,
};
test("Apple 規定要申報用途的功能：上架的版本用到哪一種，隱私申報裡就要有哪一種", () => {
  for (const app of Object.keys(APPS)) {
    const src = code(app), say = existsSync(IOS + APPS[app].say) ? read(APPS[app].say) : "";
    for (const [kind, used] of Object.entries(NEEDS_REASON)) if (used.test(src)) assert.ok(say.includes(`<string>NSPrivacyAccessedAPICategory${kind}</string>`), `${app} 用到 ${kind}（${src.match(used)[0]}），隱私申報裡沒有寫`);
  }
});

test("要問過使用者的功能：每一種都寫好為什麼要用", () => {
  const ASKS = { NSMicrophoneUsageDescription: /\bAVAudioEngine\b|\bAVAudioRecorder\b/, NSSpeechRecognitionUsageDescription: /\bSFSpeechRecognizer\b/, NSCameraUsageDescription: /\bAVCaptureDevice\b|\bUIImagePickerController\b/, NSPhotoLibraryUsageDescription: /\bPHPhotoLibrary\b|\bPHAsset\b/, NSPhotoLibraryAddUsageDescription: /\bUIImageWriteToSavedPhotosAlbum\b/, NSFaceIDUsageDescription: /\bLAContext\b/, NSLocationWhenInUseUsageDescription: /\bCLLocationManager\b/, NSContactsUsageDescription: /\bCNContactStore\b/, NSUserTrackingUsageDescription: /\bATTrackingManager\b/ };
  let seen = 0;
  for (const app of Object.keys(APPS)) {
    const src = code(app), plist = read(APPS[app].plist);
    for (const [key, used] of Object.entries(ASKS)) if (used.test(src)) { seen++; assert.match(plist, new RegExp(`<key>${key}</key>\\s*<string>[^<]{8,}</string>`), `${app} 用到 ${key} 說的東西，沒有寫為什麼`); }
    if (/\bBGAppRefreshTaskRequest\b/.test(src)) { assert.match(plist, /<key>BGTaskSchedulerPermittedIdentifiers<\/key>/, app); assert.match(plist, /<key>UIBackgroundModes<\/key>\s*<array>\s*<string>fetch<\/string>/, app); }
  }
  assert.ok(seen >= 2, "QBI bot 至少有麥克風和語音辨識");
});

test("收了什麼資料：隱私申報跟隱私權政策寫的一樣", async () => {
  const { legalHtml } = await import("../../../app-legal.js"), page = legalHtml("app");
  const told = (p) => [...read(p).matchAll(/<key>NSPrivacyCollectedDataType<\/key>\s*<string>NSPrivacyCollectedDataType(\w+)<\/string>/g)].map((m) => m[1]).sort();
  // 隱私權政策裡的哪幾個字 → Apple 叫它什麼
  const MALL = [["顯示名稱", "UserID"], ["收件人", "Name"], ["手機", "PhoneNumber"], ["取貨門市", "PhysicalAddress"], ["匯款後五碼", "PaymentInfo"], ["買了什麼", "PurchaseHistory"], ["附的照片", "PhotosorVideos"], ["許願", "OtherUserContent"], ["LINE ID", "OtherUserContactInfo"]];      // LINE ID＝VIP 放在自己商城上給客人找他的
  for (const [word, kind] of MALL) { assert.ok(page.includes(word), `隱私權政策沒有寫「${word}」`); assert.ok(told(APPS.ZOARE.say).includes(kind), `商城的隱私申報少了 ${kind}（${word}）`); }
  assert.deepEqual(told(APPS.ZOARE.say), MALL.map((m) => m[1]).sort(), "多寫了、少寫了");
  assert.deepEqual(told(APPS.QBI.say), ["OtherUserContent", "UserID"]);
  for (const app of ["ZOARE", "QBI"]) {
    assert.match(read(APPS[app].say), /<key>NSPrivacyTracking<\/key>\s*<false\/>/, "沒有追蹤");
    assert.ok(!/<key>NSPrivacyCollectedDataTypeTracking<\/key>\s*<true\/>/.test(read(APPS[app].say)));
  }
});

// Xcode 把一個 app 的程式放在同一個籃子裡編，檔名（不管在哪個資料夾、大小寫）撞到就編不過
test("一個 app 裡的程式檔，檔名不能一樣", () => {
  for (const app of Object.keys(APPS)) {
    const seen = new Map();
    for (const f of APPS[app].from.flatMap(files)) {
      const name = f.split("/").pop().toLowerCase();
      assert.ok(!seen.has(name), `${app}：${seen.get(name)} 和 ${f} 同名`);
      seen.set(name, f);
    }
    assert.ok(seen.size > 3, `${app} 一個程式檔都沒找到`);
  }
  // 上面那張表（APPS）跟專案檔寫的要一樣，不然檢查的不是真的在編的那幾個資料夾
  const proj = read("Zoare.xcodeproj/project.pbxproj");
  for (const [app, { from }] of Object.entries(APPS)) {
    const groups = [...proj.matchAll(/fileSystemSynchronizedGroups = \(([^)]*)\);\s*name = (\w+);/g)].find((m) => m[2] === app);
    assert.deepEqual([...groups[1].matchAll(/\/\* (\w+) \*\//g)].map((m) => m[1]).sort(), [...from].sort(), app);
  }
});

test("版本號：app 跟它的小工具要一樣；圖示 1024、不透明；加密那一題先答好", () => {
  const pbx = read("Zoare.xcodeproj/project.pbxproj"), all = (k) => new Set([...pbx.matchAll(new RegExp(`${k} = ([^;]+);`, "g"))].map((m) => m[1]));
  assert.equal(all("MARKETING_VERSION").size, 1, "版本"); assert.equal(all("CURRENT_PROJECT_VERSION").size, 1, "第幾次編的");
  for (const app of ["Zoare", "QBI"]) {
    const png = readFileSync(`${IOS}${app}/Assets.xcassets/AppIcon.appiconset/icon.png`);
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20), png[25]], [1024, 1024, 2], `${app} 的圖示（25 是顏色種類，2＝沒有透明）`);
    assert.match(read(`Config/${app}-Info.plist`), /<key>ITSAppUsesNonExemptEncryption<\/key>\s*<false\/>/);
  }
});

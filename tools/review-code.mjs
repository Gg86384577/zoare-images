// 做一組新的「審查用代碼」（App Store 審查的人在 iPhone 登入頁按「用代碼登入」用的，見 app-review.js）。
//   node tools/review-code.mjs          印出代碼（只給 Apple，不要貼到別的地方）和要放進 wrangler.jsonc 的那一串
//   node tools/review-code.mjs 代碼      只算那一串：看手上的代碼跟現在設定的是不是同一組
import { randomInt } from "node:crypto";
import { reviewHash } from "../app-review.js";

const ABC = "23456789ABCDEFGHJKMNPQRSTVWXYZ";      // 沒有 0、O、1、I、L、U：抄的時候不會看錯
const fresh = () => Array.from({ length: 4 }, () => Array.from({ length: 5 }, () => ABC[randomInt(ABC.length)]).join("")).join("-");
const given = process.argv[2], code = given || fresh();
if (!given) console.log("代碼　　　" + code);
console.log("APP_REVIEW　" + (await reviewHash(code)));

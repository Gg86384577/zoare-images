// 測試共用：把示範商品載進來（不經過網路）、固定一個「現在」
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { loadCatalog } from "../js/data/catalog.js";

export const ROOT = fileURLToPath(new URL("..", import.meta.url));
export const RAW = JSON.parse(readFileSync(ROOT + "data/catalog.json", "utf8"));
export const NOW = new Date(2026, 11, 22, 14, 0, 0).getTime();   // 2026/12/22（二）14:00，當地時間
// 程式裡沒有指定時間的地方看的是 Date.now()：讓它也從這個「現在」往前走。不然過了示範商品的結單時間，測試就會自己壞掉
const real = Date.now.bind(Date), began = real();
Date.now = () => NOW + (real() - began);
export const HOUR = 3600e3;
export const DAY = 24 * HOUR;
export const PICKUP = { name: "測試", phone: "0900000000", store: "7-11 示範門市" };

/** 每個測試檔開頭呼叫一次 */
export const ready = () => loadCatalog(RAW, NOW);

/** 給客人看的東西不能出現的字（指 ZOARÉ 自己的成本與貨源） */
export const FORBIDDEN = /日幣|日圓|人民幣|匯率|進價|成本|利潤|品番|JAN|JPY|KRW|CNY|RMB|¥|￥|₩|円|元起批/;
/** 簡體字抽查（常見、而且繁體不會這樣寫的字） */
export const SIMPLIFIED = /[这们个为来时说对会后开关发与东车长门问间见观现视觉让认识语请读货质购费边过还进运选递邮钱银锁镜闪队难顶项顺须预领颜额风饰饱马验鱼鸟麦黄点龄龙]/;

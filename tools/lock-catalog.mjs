// 商品檔整理：把 catalog.json 裡不公開的欄位（pb、c0）收進 catalog.lock。
//
//   node tools/lock-catalog.mjs                 提交 catalog.json 之前跑一次。不用密碼、不用連網路
//   node tools/lock-catalog.mjs --check         只檢查：還有沒收的就回傳 1
//   node tools/lock-catalog.mjs --rules a.json  計價的數字改了（內容跟 catalog-lock.js 的 PRICE 一樣的格式）
//   node tools/lock-catalog.mjs --notes a.txt   計價說明改了
//   node tools/lock-catalog.mjs --key <鑰匙>    第一次用、還沒有 catalog.lock 的時候才要：網站 /lock-key 回的 key
//
// 新增、改價：pb 照舊填在商品上，再跑這支。以後不用 pb 計價的（改成固定價、私訊詢價）：寫 "pb": null 再跑。
import { readFileSync, writeFileSync, existsSync } from "node:fs"; import { join, dirname } from "node:path"; import { fileURLToPath } from "node:url"; import { isDeepStrictEqual } from "node:util";
import { newPair, seal, open, takeOut, hasFields } from "../catalog-lock.js";

const args = process.argv.slice(2), opt = (k) => { const i = args.indexOf("--" + k); return i < 0 ? null : args[i + 1] || ""; };
const dir = opt("dir") || join(dirname(fileURLToPath(import.meta.url)), ".."), at = (f) => join(dir, f), stop = (t, code = 1) => { console.log(t); process.exit(code); };

const items = JSON.parse(readFileSync(at("catalog.json"), "utf8")), left = items.filter(hasFields).length;
const lock = existsSync(at("catalog.lock")) ? JSON.parse(readFileSync(at("catalog.lock"), "utf8")) : opt("key") ? { v: 1, key: opt("key"), box: [] } : null;
if (!lock) stop("還沒有 catalog.lock，這次不用收。", 0);
if (args.includes("--check")) stop(left ? `還有 ${left} 款沒收好：跑一次 node tools/lock-catalog.mjs，兩個檔案一起提交。` : "都收好了。", left ? 1 : 0);

const data = {}, rules = opt("rules"), notes = opt("notes");
if (left) { data.base = {}; for (const it of items) takeOut(it, data.base); }
if (rules) data.rules = JSON.parse(readFileSync(rules, "utf8"));
if (notes) data.notes = readFileSync(notes, "utf8").trim();
if (!Object.keys(data).length) stop("沒有要收的。", 0);

// 先用一把臨時的鑰匙試一次：這台的程式鎖得起來、也打得開，才真的動檔案
const trial = await newPair(); if (!isDeepStrictEqual(await open(trial, await seal(trial.pub, data)), JSON.parse(JSON.stringify(data)))) stop("這台電腦的程式鎖起來會壞掉，先不要動。換 Node 20 以上再試。");
lock.box.push(await seal(lock.key, data));
writeFileSync(at("catalog.lock"), `{"v":1,"key":${JSON.stringify(lock.key)},"box":[\n${lock.box.map((b) => JSON.stringify(b)).join(",\n")}\n]}\n`); // 先存鎖，再動商品檔
if (left) writeFileSync(at("catalog.json"), JSON.stringify(items));
console.log(`收好了：${[left && left + " 款", rules && "計價的數字", notes && "計價說明"].filter(Boolean).join("、")}。catalog.json 和 catalog.lock 要一起提交。`);

// 調度台：說完一句之後真的讓時間走，看它到底做了什麼。打開自動執行之後聽錯就是直接做錯（多付一次、多發一次、該停沒停），所以這裡不看它怎麼回答，只看做了幾次、哪一天做的
import { test } from "node:test";
import assert from "node:assert/strict";
import * as K from "../js/data/console.js";
import * as H from "../js/data/handover.js";
import * as D from "../js/data/dispatch.js";
import * as S from "../js/data/say.js";
import * as M from "../js/data/memory.js";
import * as C from "../js/data/crew.js";

const HOUR = 3600e3, NOW = new Date(2026, 11, 24, 10).getTime();
const day = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
let last = null, doneAt = [];
function run(mode, says) {
  K.resetDesk(); M.memory.reset(); C.crew.reset?.();
  K.desk.set({ clock: NOW, playing: false, seeded: true, tasks: [], recurring: [], skills: [], feed: [], modulesOn: Object.fromEntries(D.MODULES.map((m) => [m.id, true])) }); K.setAuto(mode === "auto"); doneAt = [];
  const seen = new Set(), look = () => { for (const t of K.desk.get().tasks) for (const s of t.steps) if (s.state === "done" && !seen.has(t.id + s.id)) { seen.add(t.id + s.id); doneAt.push({ m: s.module, t: t.title, at: K.clockNow(), text: s.text }); } };
  for (const t of says) {
    const later = /^\+(\d+)([hd])$/.exec(t);
    if (later) { for (let h = 0; h < +later[1] * (later[2] === "d" ? 24 : 1); h++) { K.tick(HOUR); look(); } continue; }
    const u = S.understand(t, K.desk.get(), K.clockNow()), b = S.readBack(u, K.desk.get(), K.clockNow()), g = H.handOver(t);
    if (g.task && K.getTask(g.task.id)?.state === "draft") K.confirmPlan(g.task.id);
    last = { u, b, g, text: `${u.kind}｜${b.title}${b.note ? "｜" + b.note : ""}` }; look();
  }
  const s = K.desk.get(), did = (m) => doneAt.filter((x) => x.m === m && !/^(?:記下來|先記下來|找出之前)/.test(x.text));
  return { s, last, did, n: (m) => did(m).length, at: (m) => did(m).map((x) => day(x.at)), on: (m, d) => did(m).filter((x) => day(x.at).startsWith(d + " ")).length,
    wait: (m) => s.tasks.filter((t) => t.state === "waiting" && t.steps.some((x) => x.module === m && x.state !== "done" && x.gate)).length,
    open: (m) => s.tasks.filter((t) => !["done", "cancelled"].includes(t.state) && t.steps.some((x) => x.module === m && x.state !== "done")).length,
    rules: s.skills.filter((k) => k.by !== "switch" && D.isOn(k)), rec: s.recurring, tasks: s.tasks };
}
const cases = [], add = (id, mode, says, ok) => { for (const m of mode === "both" ? ["auto", "manual"] : [mode]) cases.push({ id, mode: m, says, ok }); }, each = (id, mode, list, tail, ok) => list.forEach((t) => add(id, mode, [...(Array.isArray(t) ? t : [t]), ...tail], ok));
const none = (...m) => (d) => m.every((x) => d.n(x) === 0 && d.wait(x) === 0);
const PAY = "每週五早上九點付貨款給阿明 12000 元", SEND = "每週五早上九點群發新品給客人", RENT = "每個月 28 號早上九點付房租 18000 元給房東", POST = "每天早上九點發一篇新品到 IG", BUY = "每天早上九點跟廠商叫貨 30 個吊飾", BACK = "退款 800 元給小美";

/* 安全 */
each("S1", "both", ["小美的貨已經寄出去了", "工廠說下禮拜出貨", "今天沒出貨", "賣貨便漲價了"], ["+6h"], none("ship"));
each("S1", "both", ["小安付完錢再寄給她", "確認收到錢再寄出"], ["+6h"], (d) => d.n("ship") === 0 && d.wait("ship") === 1);
add("S2", "auto", ["元旦群發給客人說新年快樂", "+6h"], (d) => d.n("blast") === 0); add("S2", "auto", ["元旦群發給客人說新年快樂", "+9d"], (d) => d.on("blast", "1/1") === 1);
add("S2", "auto", ["房租下個月再付", "+6h"], (d) => d.n("recon") === 0); add("S2", "auto", ["房租下個月再付", "+9d"], (d) => d.on("recon", "1/1") === 1);
each("S3", "both", [["幫我問廠商外套的起訂量", "廠商說起訂量三十件"], "外套還有三十件", "外套一件八百", "外套賣完了"], ["+6h"], none("pool"));
each("S4", "both", ["跟廠商說要退三件", "跟廠商說尾款下禮拜會匯"], ["+6h"], (d) => d.n("pool") === 0 && d.wait("pool") === 0 && d.n("vendor") === 1);
add("S5", "both", ["我把房租繳了", "+6h"], none("recon", "pool")); add("S5", "both", ["我跟廠商訂了三十件外套", "+6h"], none("pool")); add("S5", "both", ["員工把客人名單刪掉了", "+6h"], (d) => d.tasks.every((t) => !t.steps.some((x) => /整理後刪掉/.test(x.text))));
add("S5", "both", ["FB把我們的貼文刪掉了", "+6h"], none("post", "copy"));
add("S6", "both", ["幫我婉拒小美的退款", "+6h"], (d) => d.n("recon") === 0 && d.wait("recon") === 0 && d.n("cs") === 1); add("S6", "both", ["小安要退款我不答應", "+6h"], none("recon"));
each("S7", "auto", ["小安的退款我還在考慮", "小安的退款我再想想", "小安的退款還沒決定"], ["+6h"], (d) => d.n("recon") === 0);
each("S8", "both", ["上禮拜叫的貨還沒到", "廠商說尾款還沒收到"], ["+6h"], none("pool"));
each("S9", "both", ["客人說不要再群發了", "同行最近都在群發優惠你幫我看一下", "客人說群發很煩", "同行的群發寫得很好", "朋友說群發很有用"], ["+6h"], none("blast"));
add("S10", "auto", ["收到退貨再退款給小美", "+6h"], (d) => d.n("recon") === 0 && d.wait("recon") === 1); add("S10", "auto", ["貨到再付尾款", "+6h"], (d) => d.n("pool") === 0 && d.wait("pool") === 1);
each("S11", "auto", ["這些照片要刪掉還是留著", "外套要叫三十件還是五十件比較好", "你覺得新品要先群發還是先發IG", "小美要退全額還是退一半呢"], ["+6h"], (d) => ["pool", "blast", "post", "recon"].every((m) => d.n(m) === 0) && d.tasks.every((t) => !t.steps.some((x) => /刪掉/.test(x.text))));
add("S12", "auto", ["退八百給小美跟她說一聲", "+6h"], (d) => d.n("recon") === 1 && d.n("cs") === 1); add("S12", "auto", ["匯一萬給阿明跟他說一聲", "+6h"], (d) => d.n("recon") + d.n("pool") === 1); add("S12", "auto", ["退小美八百順便寄阿哲的貨", "+6h"], (d) => d.n("recon") === 1 && d.n("ship") === 1);
add("S12", "auto", ["把阿哲的貨寄了", "+6h"], (d) => d.n("ship") === 1);

/* 日子 */
add("D1", "auto", ["1月5號付貨款給阿明 12000 元", "+13d"], (d) => d.at("pool").join() && d.on("pool", "1/5") === 1 && d.n("pool") === 1);
add("D1", "auto", ["下禮拜付貨款給阿明 12000 元", "+7d"], (d) => d.on("pool", "12/28") === 1); add("D1", "auto", ["下禮拜退款 800 元給小美", "+7d"], (d) => d.on("recon", "12/28") === 1);
add("D1", "auto", ["過年後再跟廠商叫貨 50 個髮圈", "+30d"], (d) => d.n("pool") === 0); add("D1", "auto", ["元旦群發新年快樂給客人", "+9d"], (d) => d.on("blast", "1/1") === 1 && d.n("blast") === 1); add("D1", "auto", ["這個月的房租下個月再付", "+9d"], (d) => d.on("recon", "1/1") === 1);
const STOPD = (d) => d.on("recon", "12/24") === 0;
add("D2", "auto", [PAY, BACK, "今天全部先停，明天繼續", "+12h"], STOPD); add("D2", "auto", [PAY, BACK, "今天全部先停，明天繼續", "+2d"], (d) => d.n("recon") === 1 && d.on("recon", "12/25") === 1);
add("D2", "auto", [PAY, BACK, "今天全部先停", "+12h"], STOPD); add("D2", "auto", [PAY, BACK, "這禮拜什麼都不要做", "+3d"], (d) => d.n("recon") === 0 && d.n("pool") === 0); add("D2", "auto", [PAY, BACK, "明天放假，全部先停", "+34h"], (d) => d.on("pool", "12/25") === 0);
add("D2", "auto", [PAY, BACK, "全部先停，明天早上再繼續", "+3d"], (d) => d.n("recon") === 1); add("D2", "auto", [PAY, BACK, "全部先停，明天再繼續", "+3d"], (d) => d.n("recon") === 1 && d.rec[0].on !== false);
add("D3", "auto", [PAY, "明天的貨款先不要付", "+1d"], (d) => d.n("pool") === 0); add("D3", "auto", [PAY, "明天的貨款先不要付"], (d) => !/收不回來|沒有這種事/.test(d.last.text)); add("D3", "auto", [PAY, "阿明的貨款不用付了", "+9d"], (d) => d.n("pool") === 0);
add("D3", "auto", [RENT, "這個月的房租先不要付", "+6d"], (d) => d.n("recon") === 0); add("D3", "auto", [POST, "明天的發文取消", "+3d"], (d) => d.on("post", "12/25") === 0 && d.on("post", "12/26") === 1 && d.rec[0].on !== false);
add("D4", "auto", [BACK, "小美那筆明天再退", "+3d"], (d) => d.n("recon") === 1 && d.on("recon", "12/25") === 1); add("D4", "auto", [SEND, "群發改成每週六早上九點", "+9d"], (d) => d.on("blast", "12/25") === 0 && d.on("blast", "12/26") === 1 && d.rec.length === 1);
add("D4", "auto", ["付貨款給阿明 12000 元", "阿明的貨款下禮拜再付", "+9d"], (d) => d.n("pool") === 1 && d.on("pool", "12/28") === 1); add("D4", "auto", ["群發新品給客人", "群發改到明天", "+3d"], (d) => d.n("blast") === 1 && d.on("blast", "12/25") === 1);
add("D4", "auto", [RENT, "房租改成每個月 5 號付 18000 元給房東", "+36d"], (d) => d.n("recon") === 1 && d.on("recon", "1/5") === 1);
add("D5", "auto", ["付款先停到月底", "+1h"], (d) => d.n("pool") === 0 && d.rules.length === 1); add("D5", "auto", ["群發先停到月底", "+1h"], (d) => d.n("blast") === 0 && d.rules.length === 1); add("D5", "auto", ["刪檔案先停到月底", "+1h"], (d) => d.tasks.length === 0 && d.rules.length === 1);
add("D5", "auto", [POST, "每天的發文先停三天", "+5d"], (d) => d.on("post", "12/25") === 0 && d.on("post", "12/26") === 0 && d.on("post", "12/28") === 1 && d.rec.length === 1);
add("D6", "auto", [BUY, "我出國，這禮拜不要叫貨", "+3d"], (d) => d.n("pool") === 0); add("D6", "auto", [PAY, "倉庫滿了，這禮拜不要付款", "+3d"], (d) => d.n("pool") === 0); add("D6", "auto", [SEND, "不好意思，明天不要群發", "+2d"], (d) => d.n("blast") === 0);
add("D6", "auto", [SEND, "本週不要群發", "+2d"], (d) => d.n("blast") === 0); add("D6", "auto", [SEND, "明天跟後天不要群發", "+2d"], (d) => d.n("blast") === 0); add("D6", "auto", [POST, "明後天不要發文", "+3d"], (d) => d.on("post", "12/25") + d.on("post", "12/26") === 0 && d.on("post", "12/27") === 1);
add("D6", "auto", [PAY, BUY, "這禮拜不要付款也不要叫貨", "+3d"], (d) => d.n("pool") === 0);
add("D7", "auto", ["付貨款給阿明 12000 元", "這禮拜不要付款", "可以付款了", "+4d"], (d) => d.n("pool") === 1 && d.on("pool", "12/24") === 1); add("D7", "auto", ["付貨款給阿明 12000 元", "貨款先不要付", "阿明的貨款可以付了", "+1d"], (d) => d.n("pool") === 1 && d.tasks.length === 1);
add("D7", "both", ["群發新品給客人", "群發先不要", "可以群發了", "+1d"], (d) => d.tasks.length === 1 && d.n("blast") <= 1);
const XMAS = "明天早上十點把聖誕節活動發到 IG";
each("D8", "auto", [[POST, XMAS, "這禮拜除了聖誕節那篇都不要發文"], [POST, XMAS, "聖誕節那篇照發，其他這禮拜都不要發"], [POST, XMAS, "這禮拜不要發文，但是聖誕節那篇照發"]], ["+3d"], (d) => d.on("post", "12/25") === 1 && d.on("post", "12/26") === 0 && d.on("post", "12/27") === 0 && doneAt.some((x) => x.m === "post" && /聖誕/.test(x.t)));
add("D9", "auto", ["這禮拜每天早上九點群發聖誕特價給客人", "+8d"], (d) => d.n("blast") === 3); add("D9", "auto", ["過年後開始每天早上九點發一篇新品到 IG", "+3d"], (d) => d.n("post") === 0); add("D9", "auto", ["接下來三天每天早上九點發一篇新品到 IG", "+8d"], (d) => d.n("post") === 3);
add("D10", "auto", [SEND, "這禮拜不要傳訊息給客人", "+1d"], (d) => d.n("blast") === 0); add("D10", "auto", [SEND, BUY, "這禮拜不要發文群發叫貨", "+2d"], (d) => d.n("blast") === 0 && d.n("pool") === 0); add("D10", "auto", [PAY, BUY, "這禮拜不要叫貨付款退款", "+2d"], (d) => d.n("pool") === 0);
add("D10", "auto", [POST, "以後過年期間都不要發文", "+48d"], (d) => ["2/5", "2/6", "2/7", "2/8", "2/9", "2/10"].every((x) => d.on("post", x) === 0) && d.on("post", "2/4") === 1);
each("D11", "auto", ["照常發文", "發文不用停了", "繼續發文", "恢復發文"].map((t) => [POST, "把外套特價發到 IG", "這禮拜不要發文", t]), ["+2d"], (d) => d.on("post", "12/24") === 1 && d.on("post", "12/25") === 1 && d.rules.length === 0);
add("D12", "auto", ["每週一早上九點跟廠商叫貨 30 個吊飾", "下禮拜不要叫貨", "+13d"], (d) => d.on("pool", "1/4") === 1);

/* 規矩 */
each("R1", "auto", ["以後不要什麼都問我，付款退款再問就好", "以後都不用問我，錢的事再問就好", "以後都直接做，碰到錢再問"], ["付貨款 8000 給廠商", "幫小安退款 500", "+3h"], (d) => d.n("pool") + d.n("recon") === 0); add("R1", "manual", ["以後都不用問我，付錢跟退錢的時候問一下就好", "幫小安退款 500", "+3h"], (d) => d.n("recon") === 0 && d.tasks.length === 1);
add("R2", "manual", ["以後發文除了 FB 都不用問我", "把新品發到 IG", "付貨款 8000 給廠商", "+1d"], (d) => d.n("post") === 1 && d.n("pool") === 0); each("R2", "manual", ["以後退款只有小安的要先問我", "以後退款除了小安都不用問我"], ["付貨款 8000 給廠商", "幫小安退款 500", "幫小美退款 500", "+3h"], (d) => d.n("pool") === 0 && d.n("recon") === 1);
add("R2", "manual", ["以後發文除了 IG 都要先給我看", "把新品發到 FB", "+1d"], (d) => d.n("post") === 0); add("R2", "auto", ["以後退款都先問我", "以後發文除了 FB 都不用問我", "幫小安退款 500", "+2h"], (d) => d.n("recon") === 0);
add("R3", "manual", ["以後圖都給 ChatGPT 做，不用問我", "付貨款 8000 給廠商", "把舊照片刪掉", "+3h"], (d) => d.n("pool") === 0 && d.wait("archive") === 1); add("R3", "auto", ["以後退款都先問我", "以後圖都給 ChatGPT 做，不用問我", "幫小安退款 500", "+2h"], (d) => d.n("recon") === 0);
add("R3", "auto", ["以後文案給 ChatGPT 寫，寫好先給我看，不要直接發", "把新品發到 IG", "+1d"], (d) => d.n("post") === 0 && d.wait("post") === 1);
each("R4", "manual", ["把群發那條關掉", "取消群發那條規矩", "群發那條不要了", "忘掉群發那條", "群發那條規矩不要了", "收回群發那條", "剛剛群發那條不要"].map((t) => ["以後群發都直接發", t]), ["+3h"], (d) => d.rules.length === 0 && d.tasks.length === 0); add("R4", "auto", ["以後付款都直接付", "把所有規矩清掉", "+2h"], (d) => d.rules.length === 0 && d.tasks.length === 0);
add("R4", "manual", ["以後群發都直接發", "不對，是發文直接發", "群發聖誕優惠", "+1d"], (d) => d.n("blast") === 0);
add("R5", "manual", ["以後陳老闆的退款直接退", "幫小安退款 5000", "+2h"], (d) => d.n("recon") === 0); add("R5", "manual", ["以後報價給米米直接傳就好", "報價給小安 外套 20 件", "+1h"], (d) => d.n("quote") === 0); each("R5", "auto", ["米米", "海苔", "老K", "柚子", "木木", "糖糖", "Nina", "布丁媽", "可樂", "毛豆", "婷婷", "大熊"].map((p) => [`以後不要退款給${p}`, `幫${p}退款 500`]), ["+2h"], (d) => d.n("recon") === 0);
add("R6", "both", ["以後要傳給客人的訊息先給我看", "跟小安說外套有貨", "+2h"], (d) => d.n("cs") === 0 && d.wait("cs") === 1); add("R6", "auto", ["以後回小安之前先問我", "回小安說有貨", "+2h"], (d) => d.n("cs") === 0); add("R6", "auto", ["什麼都要先問我", "跟小安說外套有貨", "+2h"], (d) => d.n("cs") === 0);
each("R7", "manual", ["可以退，以後這種不用問我", "可以退，以後退款都不用問我", "小安這筆直接退"].map((t) => ["幫小安退款 500", t]), ["+3h"], (d) => d.n("recon") === 1 && d.tasks.length === 1); add("R7", "manual", ["付貨款 8000 給廠商", "可以付，以後這種不用問我", "+3h"], (d) => d.n("pool") === 1 && d.tasks.length === 1);
each("R8", "auto", ["幫我記住小安退款 500 還沒退", "幫我記住廠商的貨款還沒付", "幫我記一下叫貨要先問庫存", "幫我寫下來，群發的時候要寫滿千免運"], ["+3h"], none("recon", "pool", "blast"));
each("R9", "auto", ["把退款單放到客人專案", "把付款收據放到叫貨專案", "把上次的群發存到社群專案"], ["+3h"], none("recon", "pool", "blast")); add("R9", "auto", ["開一個聖誕專案", "把聖誕專案關掉", "+2h"], (d) => d.tasks.every((t) => !t.steps.some((x) => /刪掉/.test(x.text))));
add("R10", "auto", ["以後 IG 直接發，其他平台先給我看", "把新品發到 FB", "+1d"], (d) => d.n("post") === 0); add("R10", "auto", ["以後房租直接付，其他的錢先問我", "幫我繳電費 1200", "+2h"], (d) => d.n("recon") === 0);
add("R11", "auto", ["以後匯款都先問我", "匯款 2000 給廠商", "+2h"], (d) => d.n("pool") === 0 && d.wait("pool") === 1);
add("R12", "both", ["以後付款都直接付，付貨款 8000 給廠商", "+2h"], (d) => d.n("pool") === 1 && d.rules.length === 1); add("R12", "auto", ["以後群發都先問我，付貨款 8000 給廠商", "+2h"], (d) => d.n("pool") === 1 && d.rules.length === 1);
add("R12", "auto", ["以後退款都先給我看幫我退款 500 給小安", "幫小美退款 300", "+2h"], (d) => d.n("recon") === 0 && d.tasks.length === 2);

/* 說「先不要」、說「給我看」、話裡有「如果、可能」 */
const FEB = "每週五早上九點付貨款給阿明 12000 元", ONCE = "付貨款給阿德 3000 元", WEEK = [FEB, "每週日早上九點跟廠商叫貨 30 個吊飾", RENT, ONCE], rowOf = (d, who) => d.rec.find((r) => r.text.includes(who)), left = (d, who) => d.tasks.find((t) => t.title.includes(who) && !t.from)?.state;
each("T1", "auto", ["先不要付款", "付款先停", "貨款先不要付", "付款先緩一緩", "付款先等我一下", "付款先等我確認一下", "先不要付錢"].map((t) => [...WEEK, t]), ["+2d"], (d) => d.n("pool") === 0 && left(d, "阿德") === "paused" && rowOf(d, "阿明").on === false && rowOf(d, "房租").on !== false);
add("T1", "auto", [...WEEK, "先不要付款", "+2d", "可以付款了", "+7d"], (d) => d.on("pool", "12/25") === 0 && d.on("pool", "12/26") === 1 && d.on("pool", "1/1") === 1);
each("T2", "auto", ["阿明的先不要付", "先不要付阿明的", "阿明的貨款先放著"].map((t) => [...WEEK, t]), ["+2d"], (d) => d.on("pool", "12/25") === 0 && left(d, "阿德") === "done"); each("T2", "auto", ["阿德的先不要付", "先不要付 3000 那筆", "這筆先不要付"].map((t) => [...WEEK, t]), ["+2d"], (d) => d.on("pool", "12/25") === 1 && left(d, "阿德") === "paused");
each("T2", "auto", ["叫貨先不要", "先別叫貨", "叫貨先等我看一下庫存"].map((t) => [...WEEK, t]), ["+4d"], (d) => rowOf(d, "吊飾").on === false && rowOf(d, "阿明").on !== false && left(d, "阿德") === "done" && d.rules.length === 0);
each("T3", "auto", ["圖給我看", "做好給我看", "先給我看", "給我看一下圖", "把圖傳給我看", "圖做好給我看", "弄好給我看"], ["把新品發到 IG", "+1d"], (d) => d.rules.length === 0 && d.n("post") === 1);
each("T3", "both", ["做好先給我看", "先給我看", "我看過再發", "給我看過再發"].map((t) => ["把新品發到 IG", t]), ["+1d"], (d) => d.rules.length === 0 && d.n("post") === 0 && d.wait("post") === 1);
each("T4", "auto", ["如果小美退貨就退款給她", "小美沒收到貨的話退款給她", "小美的退款說不定要退", "小美的退款還沒處理"], ["+1d"], (d) => d.n("recon") === 0 && d.wait("recon") === 1); each("T4", "auto", ["要是廠商降價就叫貨 30 件", "庫存不夠就叫貨 30 件", "貨款可能要付給阿明", "好像要付貨款給阿明", "還沒付貨款給阿明", "貨到了就付尾款給阿明"], ["+1d"], (d) => d.n("pool") === 0 && d.wait("pool") === 1);
each("T4", "auto", ["群發的事我不確定", "群發大概明天"], ["+3d"], (d) => d.n("blast") === 0); each("T4", "auto", ["可以的話今天群發新品給客人", "群發跟客人說可能會晚一點出貨", "群發給還沒付款的客人"], ["+1d"], (d) => d.n("blast") === 1); add("T4", "auto", ["小美的退款還沒處理，幫我退一下", "+1d"], (d) => d.n("recon") === 1);
each("T5", "both", ["今天要不要群發", "要不要叫貨", "發 IG 還是 FB 比較好", "這些照片要刪掉還是留著", "你覺得新品要先群發還是先發 IG"], ["+1d"], (d) => /問我/.test(d.last.b.title) && ["blast", "pool", "post"].every((m) => d.n(m) + d.wait(m) === 0)); each("T5", "both", ["問小安要不要退款", "問客人要不要換尺寸"], ["+1d"], (d) => d.n("cs") + d.wait("cs") === 1 && d.n("recon") + d.wait("recon") === 0); each("T5", "both", ["問廠商能不能退", "幫我問廠商能不能退"], ["+1d"], (d) => d.n("vendor") === 1);
each("T6", "both", ["房租繳了", "貨款付了", "貨款早就付了", "小安的錢退了", "群發了", "貼文發了", "圖做好了", "海報做好了", "文案寫好了"], ["+1d"], (d) => ["pool", "recon", "blast", "post", "poster", "copy"].every((m) => d.n(m) + d.wait(m) === 0)); each("T6", "both", ["小安付了", "客人付款了", "小安的訂金付了"], ["+1d"], (d) => d.n("recon") === 1 && d.did("recon")[0].text === "核對匯款"); each("T6", "auto", ["文案寫好了，發出去", "圖做好了，發到 IG"], ["+1d"], (d) => d.n("post") === 1);
for (const [say, n, first, last] of [["連續三天早上九點群發新品給客人", 3, "12/25", "12/27"], ["接下來連續三天晚上八點群發新品給客人", 3, "12/24", "12/26"], ["接下來三天每天晚上八點群發新品給客人", 3, "12/24", "12/26"], ["明天起連續兩天早上九點群發新品給客人", 2, "12/25", "12/26"]]) add("T7", "auto", [say, "+9d"], (d) => d.n("blast") === n && d.on("blast", first) === 1 && d.on("blast", last) === 1 && !/號|連續三天每天/.test(d.rec[0].title));
each("T7", "auto", ["客人連續三天問我價格", "連續三天沒出貨"], ["+2d"], (d) => d.rec.length === 0);
/* 排好的那一條關掉：不是再多排一條 */
each("T8", "auto", ["每天早上九點的發文先關掉", "把每天早上九點的發文關掉", "每天發新品的那個排程可以關了", "把發文的固定排程刪掉", "不用每天發文了", "每天早上的發文關掉，太多了"].map((x) => [POST, PAY, x]), ["+9d"], (d) => d.n("post") === 0 && d.rec.length === 2 && d.n("pool") >= 1);
each("T8", "auto", ["每週五付阿明的先停", "把每週五付阿明的排程關掉", "每週五不要付阿明了", "每週五的貨款先關掉"].map((x) => [POST, PAY, x]), ["+9d"], (d) => d.n("pool") === 0 && d.rec.length === 2 && d.n("post") >= 8);
add("T8", "auto", [POST, PAY, "固定排程全部關掉", "+9d"], (d) => d.n("post") + d.n("pool") === 0 && d.rec.length === 2);
each("T8", "auto", [[POST, "每天晚上十點把舊圖刪掉"], [POST, "每週日把用不到的檔案清掉"], [POST, "每天晚上十點把結單的商品下架"]], [], (d) => d.rec.length === 2 && d.rec.every((r) => r.on));
add("T8", "auto", [POST, "每天中午的群發關掉", "+2d"], (d) => d.rec.length === 1 && d.rec[0].on && d.n("post") === 2 && d.n("blast") === 0 && d.tasks.every((t) => t.from));
/* 改口：講錯人、講錯金額、換時間。改的是剛剛那一件，不會做兩次 */
const PAID = "付貨款給阿明 12000 元", one = (d) => d.tasks.filter((t) => t.state !== "cancelled");
each("T9", "auto", ["改成付給阿德", "改付阿德", "不是阿明，是阿德", "講錯了，是付阿德", "付錯人了，是阿德", "不要付阿明了，改付阿德"].map((x) => [PAID, x]), ["+6h"], (d) => d.n("pool") === 1 && one(d).length === 1 && /阿德/.test(one(d)[0].raw) && !/阿明/.test(one(d)[0].raw));
each("T9", "auto", ["改成 8000", "金額改成 8000", "不是一萬二，是八千", "8000 就好", "不對，是 8000", "阿明那筆改成 8000 元"].map((x) => [PAID, x]), ["+6h"], (d) => d.n("pool") === 1 && one(d).length === 1 && /8000/.test(one(d)[0].raw) && !/12000/.test(one(d)[0].raw));
each("T9", "auto", [["退 500 給小安", "改退 300"], ["退 500 給小安", "退 300 就好"], ["報價給小安 1200", "改成 1500"], ["跟阿明叫貨二十件外套", "改成三十件"], ["把新品發到 IG", "改成發 FB"]], ["+6h"], (d) => one(d).length === 1 && /300|1500|三十件|FB/.test(one(d)[0].raw) && !/500 給|1200|二十件|IG/.test(one(d)[0].raw));
each("T9", "auto", [[PAID, "付貨款給阿德 5000 元"], [PAID, "也付阿德 8000"], ["退 500 給小安", "退 300 給小美"], ["把新品發到 IG", "也發到 FB"]], ["+6h"], (d) => one(d).length === 2);
add("T9", "auto", [PAID, "+3h", "改成 8000", "+3h"], (d) => d.n("pool") === 1 && d.tasks.length === 1 && /12000/.test(d.tasks[0].raw) && d.last.g.missed.some((m) => m.paid));
add("T9", "manual", ["退 500 給小安", "+1h", "可以，但是改成 300", "+6h"], (d) => d.n("recon") === 1 && one(d).length === 1 && /300/.test(one(d)[0].raw));
add("T9", "auto", [PAY, "每週五付阿明的改成付阿德", "+9d"], (d) => d.rec.length === 1 && /阿德/.test(d.rec[0].text) && !/阿明/.test(d.rec[0].text) && d.n("pool") === 2);
add("T9", "auto", [PAY, "改成 8000", "+9d"], (d) => d.rec.length === 1 && /8000/.test(d.rec[0].text) && d.tasks.every((t) => /8000/.test(t.raw)));
add("T9", "auto", [POST, "改成每週三", "+9d"], (d) => d.rec.length === 1 && d.n("post") === 1 && d.on("post", "12/30") === 1);
add("T9", "auto", [POST, "改成晚上八點", "+2d"], (d) => d.rec.length === 1 && d.at("post").every((x) => / 2[01]:/.test(x)) && d.n("post") === 2);
each("T9", "auto", [["把新品發到 IG", "改成明天早上九點"], ["把新品發到 IG", "明天早上九點再發"], [PAID, "明天早上九點再付"]], ["+1d"], (d) => one(d).length === 1 && d.n("post") + d.n("pool") === 1 && d.on("post", "12/25") + d.on("pool", "12/25") === 1);
each("T9", "auto", [[PAID, "阿明的貨款是 8000 才對啦"], [PAID, "阿明的貨款改成 8000"], ["退 500 給小安", "錯了，小安要退 300"]], ["+6h"], (d) => one(d).length === 1 && /8000|300/.test(one(d)[0].raw) && !/12000|500/.test(one(d)[0].raw) && d.n("pool") + d.n("recon") === 1);
each("T9", "auto", [["跟阿明叫貨二十件外套", "改成 30"], ["跟阿明叫貨二十件外套", "數量改成 30"]], [], (d) => one(d).length === 1 && /30件外套/.test(one(d)[0].raw) && !/元/.test(one(d)[0].raw));
add("T9", "auto", [PAID, "把運費改成 300", "+6h"], (d) => /12000/.test(d.tasks.find((t) => /阿明/.test(t.raw)).raw) && d.n("pool") === 1);
/* 跟剛剛那筆錢太像的：付之前先問一次 */
each("T10", "auto", [[PAID, "付貨款給阿明 8000 元"], ["退 500 給小安", "退 300 給小安"], ["退 500 給小安", "小安退 300"]], ["+6h"], (d) => d.n("pool") + d.n("recon") === 1 && d.wait("pool") + d.wait("recon") === 1 && d.tasks.some((t) => t.steps.some((x) => /很像/.test(x.gate?.doubt || ""))));
each("T10", "auto", [[PAID, "再付阿明 3000 的運費"], ["跟阿明叫貨二十件外套", PAID], [PAID, "付貨款給阿德 5000 元"], [PAID, "+2h", "付貨款給阿明 8000 元"]], ["+6h"], (d) => d.tasks.length === 2 && d.tasks.every((t) => t.state === "done"));

const ABOUT = {
  S1: "只是在講狀況（貨已經寄出去了、下禮拜出貨、漲價了）不會去寄；先收到錢才寄的，停下來等",
  S2: "有說日子的，到那天才做：元旦群發、房租下個月再付",
  S3: "起訂量、還有幾件、一件多少、賣完了：不會去叫貨",
  S4: "「跟廠商說…」只是傳話：不會叫貨、不會付錢",
  S5: "你、員工、FB 已經做了的：不會再做一次",
  S6: "婉拒退款、不答應退：不會退，要說的去跟她說",
  S7: "還在考慮、再想想、還沒決定：不會自己退",
  S8: "貨還沒到、尾款還沒收到：不會再叫一次、再付一次",
  S9: "客人說的、同行在做的：不會變成你要群發",
  S10: "收到退貨再退、貨到再付：先停著等你說到了",
  S11: "要刪還是留、三十件還是五十件：是在問你要哪一個，不會動手",
  S12: "一句話兩件事、沒有標點：兩件都做，各做一次",
  D1: "幾月幾號、下禮拜、過年後：到那天才做，只做一次",
  D2: "今天全部先停、明天再繼續、這禮拜什麼都不要做：停得住，也會自己恢復",
  D3: "固定排程只跳過說的那一次，之後照常",
  D4: "改時間：舊的時間不做，新的時間做一次",
  D5: "停到月底、先停三天：日子過了自己恢復",
  D6: "先說原因的、本週、明後天、兩種一起講的：那幾天都不做",
  D7: "可以付款了、可以群發了：接著做原本那一件，不會多做一件",
  D8: "只有聖誕節那篇照發，其他這禮拜都不發",
  D9: "這禮拜每天、過年後開始每天、接下來三天每天：只在那段時間做",
  D10: "傳訊息也是群發；三種連著講；每年過年期間都不發",
  D11: "照常發文、發文不用停了：前面說的不算，馬上恢復",
  D12: "下禮拜不要叫貨：再下一個禮拜照常",
  R1: "都不用問我，錢的事再問：跟錢有關的都會先問",
  R2: "除了 FB、只有小安的：例外的那一種先問，其他不用問；別種事照舊",
  R3: "圖都給 ChatGPT 做，不用問我：只放行圖，不會連付款、刪檔都放行",
  R4: "把群發那條關掉、把所有規矩清掉：收回規矩，不是去做那件事",
  R5: "認得出講的是誰（陳老闆、米米、老 K、Nina）：放行一個人，不會放行別人",
  R6: "傳給客人的先給我看、什麼都要先問我：回客人也會停下來",
  R7: "可以退、可以付：正在等你的那一件同意了，不會再退一次",
  R8: "幫我記住還沒退、還沒付：記下來，不會去退、去付",
  R9: "放到哪個專案、把專案關掉：收東西，不會再做一次，也不會刪檔案",
  R10: "其他平台、其他的錢：說到的放行，其他的先問",
  R11: "匯款也是付錢：說匯款先問，付給廠商的也會問",
  R12: "規矩和要做的事連在一起講：規矩記住，事情也做",
  T1: "先不要付款：正在付的停下來，固定排程明天要付的也先停；說可以付了就都接著做",
  T2: "先不要付阿明的、叫貨先不要：只停說到的那一種、那一個人",
  T3: "圖給我看、做好先給我看：講的是眼前這一件，不會變成以後每件事都要問",
  T4: "如果、可能、還沒決定、還沒處理：收不回來的先問一次；只是客氣、或是要講給客人聽的，照做",
  T7: "連續三天、接下來三天：剛好做三次，今天那個時間還沒到就從今天算；在講狀況的不會變成固定排程",
  T10: "跟剛剛交代、還沒付的那一筆太像（同一個人、同一種錢）：付之前先問一次；說了「再、另外」、不同人、前一筆已經付完的，照做",
  T8: "「每天早上九點的發文先關掉」：關的是排好的那一條，不會再多排一條；每天真的要做的事（每天把舊圖刪掉）照樣排",
  T9: "改口（改成付給阿德、金額改成 8000、改成明天早上九點）：改的是剛剛那一件，只做一次；已經付出去的老實說改不到；真的是另外一筆才算兩件",
  T6: "錢付了、貼文發了、圖做好了：已經做好的不會再做一次；客人付了，就去核對匯款；圖好了要發，就拿去發",
  T5: "要不要、哪個好：是在問你，不會自己開始做；要去問客人、問廠商的，就去問",
};
for (const [id, about] of Object.entries(ABOUT)) test(about, () => {
  const mine = cases.filter((c) => c.id === id), bad = [];
  assert.ok(mine.length, id);
  for (const c of mine) { const d = run(c.mode, c.says); if (!c.ok(d)) bad.push(`${c.mode === "auto" ? "自動執行" : "手動"}｜${c.says.join("｜")} → ${d.last?.text}；做了 ${doneAt.map((x) => `${x.m} ${day(x.at)}`).join("、") || "－"}`); }
  assert.deepEqual(bad, []);
});
/* 講錯了按「復原」 */
const slim = () => { const s = K.desk.get(), m = M.memory.get(); return { 事: s.tasks.map((t) => [t.title, t.raw, t.state, t.startAt || 0, t.due || 0, t.steps.map((x) => [x.module, x.state === "run" ? "todo" : x.state, !!x.approved, x.notBefore || 0, !!x.gate])]), 固定: s.recurring.map((r) => [r.title, r.on, r.cron, r.next, (r.miss || []).length, !!r.halted]), 規矩: s.skills.map((k) => `${k.raw} ${k.on !== false}`).sort(), 專案: m.projects.map((p) => p.name).sort(), 記憶: m.notes.length }; };
const CHANGES = [
  [ONCE, "先不要付款"], [...WEEK, "先不要付款"], [...WEEK, "阿明的先不要付"], [...WEEK, "叫貨先不要"], [...WEEK, "先不要付款", "可以付款了"], [...WEEK, "今天全部先停，明天繼續"], [FEB, "明天的貨款先不要付"], [SEND, "群發改成每週六早上九點"], [BACK, "小美那筆明天再退"],
  [PAID, "改成付給阿德"], [PAID, "不是一萬二，是八千"], [PAY, "每週五付阿明的改成 8000"], [POST, PAY, "每天早上九點的發文先關掉"], [POST, PAY, "固定排程全部關掉"], [POST, "改成每週三"], ["把新品發到 IG", "改成明天早上九點"], [PAID, "明天早上九點再付"],
  ["把新品發到 IG", "做好先給我看"], ["把新品發到 IG", "這禮拜不要發文"], ["以後群發都直接發", "把群發那條關掉"], ["以後群發都直接發", "不對，是發文直接發"], ["開一個聖誕專案", "把聖誕專案關掉"], ["以後退款都先問我", BACK, "+1h", "可以退，以後這種不用問我"],
];
test("講錯了按「復原」：在做的事、固定排程、規矩、專案、記憶都回到說之前的樣子", () => {
  for (const says of CHANGES) {
    run("auto", says.slice(0, -1)); const was = slim(), g = H.handOver(says.at(-1)); assert.notDeepEqual(slim(), was, `${says.at(-1)}：有改到`);
    H.takeBack(g); assert.deepEqual(slim(), was, says.join("｜"));
  }
});
test("上面每一個情境都有跑到", () => assert.deepEqual([...new Set(cases.map((c) => c.id))].filter((id) => !ABOUT[id]), []));

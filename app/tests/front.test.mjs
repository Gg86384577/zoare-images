// 首頁要放什麼（js/data/front.js）：封面、角色、快結單、大拍賣、熱賣、女裝、代購、湊單。商品每週換，規則要自己站得住
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { ready, RAW, NOW, DAY, ROOT, PICKUP, FORBIDDEN, SIMPLIFIED } from "./helpers.mjs";
import { listItems, getItem, loadCatalog } from "../js/data/catalog.js";
import { CUTS } from "../js/data/cuts.js";
import { EDGES } from "../js/data/edges.js";
import * as S from "../js/data/session.js";
import * as F from "../js/data/front.js";
import { clothDots } from "../js/data/cloth.js";

await ready();
beforeEach(async () => { await ready(); S.resetSession(); });

const strings = (x, out = []) => { if (typeof x === "string") out.push(x); else if (Array.isArray(x)) x.forEach((y) => strings(y, out)); return out; };
/** 改過的示範資料：fn 收到每一個商品，回傳 null 就是沒有這個商品 */
const shopWith = (fn, more = {}) => loadCatalog({ ...JSON.parse(JSON.stringify(RAW)), items: JSON.parse(JSON.stringify(RAW.items)).map(fn).filter(Boolean), ...more }, NOW);

test("封面：這週新品裡挑五個，都有去背照、不重複、不是沒標價的；女裝挑直的，代購先放已含代買的", () => {
  const ip = F.ipFront(NOW), w = F.womenFront(), d = F.daigouFront(NOW);
  assert.deepEqual(ip.goods.map((it) => it.id), ["p097", "p098", "p099", "p028", "p076"], "大家認得的 IP 先，裡面新的先");
  assert.equal(ip.news.week, true);
  assert.equal(ip.news.n, listItems({ line: "jp" }).filter((it) => !it.clr && NOW - it.added <= 7 * DAY).length);
  assert.equal(w.goods.length, 4);
  assert.ok(new Set(w.goods.map((it) => it.type)).size >= 3, "不要四件都是褲子");
  for (const it of w.goods) assert.ok(CUTS[it.id] && CUTS[it.id][0] / CUTS[it.id][1] < 0.72, `${it.id} 要是直的`);
  assert.ok(d.goods.length && d.goods.every((it) => it.dg.mode !== "self" && it.dg.openAt <= NOW || !it.dg.openAt));
  for (const list of [ip.goods, w.goods, d.goods]) { assert.equal(new Set(list.map((it) => it.id)).size, list.length); for (const it of list) assert.ok(!it.quote && it.img); }
});

test("封面的字：說明、尺寸、一長串介紹拿掉，下面那一行會寫；前面的「三麗鷗」後面已經有角色就不寫", () => {
  assert.equal(F.coverName(getItem("p097")), "貓咪套裝美樂蒂玩偶");
  assert.equal(F.coverName({ name: "OFKIM 韓國戒指兩件組｜單結戒指 Single Knot Ring＋交織戒指" }), "OFKIM 韓國戒指兩件組");
  assert.equal(F.coverName({ name: "甲｜乙丙丁戊己" }), "甲｜乙丙丁戊己", "前面太短就整個留著");
  assert.equal(F.coverName({ name: "花丸小幽靈 毛絨玩偶多用途夾 花丸小幽靈" }), "花丸小幽靈 毛絨玩偶多用途夾", "頭尾一樣的只寫一次");
  assert.equal(F.coverName({ name: "美樂蒂酷洛米甜夢小羊 毛絨玩偶鏡子 甜 夢小羊", series: "美樂蒂" }), "甜夢小羊 毛絨玩偶鏡子", "最後寫的是哪一款：換到最前面，只寫一次");
  assert.equal(F.coverName({ name: "花小兔 立體泡泡貼紙 第 2 彈" }), "花小兔 立體泡泡貼紙 第 2 彈", "第幾彈不是重複的");
  assert.equal(F.coverName({ name: "甜夢小羊 毛絨鏡子 美 樂蒂", series: "美樂蒂" }), "甜夢小羊 毛絨鏡子 美樂蒂", "字中間多的空格接回去");
  assert.equal(F.plainName({ name: "漂浮鑰匙扣 炸豬排（星星款 ） 粉 色" }), "漂浮鑰匙扣 炸豬排（星星款） 粉色");
  assert.equal(F.plainName({ name: "收納盒 附 化妝包 S 色", series: "Hello Kitty" }), "收納盒 附 化妝包 S 色", "本來就分開寫的不要動");
  assert.match(F.coverSpec(getItem("p097"), NOW), /^韓國現貨・約 13 ?cm・1 個起$/);
  assert.equal(F.coverSpec({ line: "women", colors: ["藍", "黑"], sizes: ["S", "M", "L", "XL"] }), "藍、黑・S–XL");
  assert.equal(F.coverSpec({ line: "women", colors: ["白身深藍袖", "淺藍身深藍袖"], sizes: ["F"] }), "2 色・單一尺寸");
  for (const line of ["jp", "women", "daigou"]) for (const it of listItems({ line })) {
    const name = F.coverName(it), spec = F.coverSpec(it, NOW);
    assert.ok(name && !/\d\s*cm|正版|undefined|null/.test(name), `${it.id} ${name}`);
    assert.ok(spec && !/undefined|null|NaN|・・|・$/.test(spec), `${it.id} ${spec}`);
  }
});

test("自動去背要做哪些：封面會用到的一定在裡面，一段一段有上限；沒照片、沒標價、結單的不做", async () => {
  const wants = F.weekWants(NOW), of = (u) => wants.filter((w) => w.use === u), ids = (list) => list.flatMap((w) => w.items.map((it) => it.id));
  assert.deepEqual(ids(of("封面")).slice(0, 5), F.ipFront(NOW).goods.map((it) => it.id), "封面會用到的先做：大家認得的 IP、最新的");
  assert.ok(ids(of("封面")).includes("p100"), "沒人認得的也排得進去，只是在後面");
  assert.ok(of("封面")[0].one && of("封面")[0].need >= 5 && of("封面")[0].fit.length === 2);
  assert.equal(of("角色").length, F.ipFront(NOW).faces.length);
  for (const f of F.ipFront(NOW).faces) assert.ok(of("角色").some((w) => w.name === f.name), f.name);
  for (const it of F.ipFront(NOW).goods) assert.ok(ids(of("封面")).includes(it.id), it.id);
  for (const it of [...F.ipFront(NOW).hot, ...F.ipFront(NOW).closing, ...F.ipFront(NOW).clear, ...F.womenFront().goods, ...F.daigouFront(NOW).goods]) assert.ok(ids(wants).includes(it.id), it.id);
  const all = wants.flatMap((w) => w.items);
  assert.ok(new Set(all.map((it) => it.id)).size <= 250, "一次不要做太多張");
  for (const it of all) assert.ok(it.img && !it.quote, it.id);
  // 沒照片（店裡先放字標）的、結單的不在裡面；整區都沒有商品也不會出錯
  await shopWith((it) => (it.id === "p097" ? { ...it, img: "media/logo-cat.png" } : it.line === "women" ? null : it.id === "d03" ? { ...it, dg: { ...it.dg, closeIn: -5 } } : it));
  const less = ids(F.weekWants(NOW));
  assert.ok(!less.includes("p097") && !less.includes("d03") && !less.some((id) => id.startsWith("w")));
  await shopWith(() => null);
  assert.deepEqual(F.weekWants(NOW), []);
  await ready();
});

test("封面不挑去背沒過的、太寬的；自動去背照要做的時候說可以放大的才放大", async () => {
  const raw = (id) => RAW.items.find((it) => it.id === id), base = { ...raw("p028"), added: undefined };
  // 四個沒有內建去背照的新商品：一個可以放大、一個不行、一個太寬、一個還沒做
  const made = (id, more) => ({ ...base, id, name: `測試 ${id}`, img: `media/p/${base.id}.jpg`, addedAgo: 0, ...more });
  await loadCatalog({ ...JSON.parse(JSON.stringify(RAW)), items: [made("x1", { series: "甲", cut: [400, 600, "", "x1.webp", true] }), made("x2", { series: "乙", cut: [400, 600, "", "x2.webp", false] }), made("x3", { series: "丙", cut: [900, 300, "", "x3.webp", true] }), made("x4", { series: "丁" }), made("x5", { series: "戊", uncut: true })] }, NOW);
  assert.deepEqual(F.ipFront(NOW).goods.map((it) => it.id), ["x1", "x4", "x2"], "能放大的去背照最前面；還沒做的放原本的照片；不夠三個才用小的");
  // 全部都沒過（整批照片上都有字）：還是要有封面
  await loadCatalog({ ...JSON.parse(JSON.stringify(RAW)), items: ["y1", "y2", "y3", "y4"].map((id, i) => made(id, { series: `角色${i}`, uncut: true })) }, NOW);
  assert.equal(F.ipFront(NOW).goods.length, 3);
  await ready();
});

test("找角色：八個，一個角色一格，點進去真的找得到；一整類的（三麗鷗、日本雜貨）不算角色", () => {
  const { faces } = F.ipFront(NOW);
  assert.equal(faces.length, 8);
  assert.equal(new Set(faces.map((f) => f.name)).size, 8);
  for (const f of faces) { assert.ok(!/^三麗鷗$|雜貨|^其他$/.test(f.name), f.name); assert.ok(listItems({ line: "jp", q: f.name }).some((it) => it.id === f.item.id), f.name); }
  const per = {};
  for (const f of faces) per[f.item.cat] = (per[f.item.cat] || 0) + 1;
  assert.ok(Math.max(...Object.values(per)) <= 4, "同一家的最多一半");
});

test("快結單、大拍賣、熱賣：照順序、還買得到、一段最多幾個", () => {
  const ip = F.ipFront(NOW);
  assert.equal(ip.closing.length, 4);
  assert.deepEqual(ip.closing.map((it) => it.deadline), ip.closing.map((it) => it.deadline).sort((a, b) => a - b));
  for (const it of ip.closing) assert.ok(it.deadline > NOW);
  assert.equal(ip.clear.length, 4);
  for (const it of ip.clear) { assert.ok(it.clr && S.leftNow(it) !== 0); const wide = [...F.faceName(it)].reduce((n, c) => n + (/[\x20-\x7e]/.test(c) ? 0.55 : 1), 0); assert.ok(wide <= 7, `${F.faceName(it)} 一格放不下`); }
  assert.equal(new Set(ip.clear.map((it) => F.faceName(it))).size, 4, "四個寫的名字要不一樣");
  assert.equal(ip.hot.length, 5);
});

test("女裝：第一頁是全部（有標價的、封面上沒有的），再來照款式分；點了看全部真的有那幾件", () => {
  const w = F.womenFront(), [all, ...kinds] = w.tabs;
  assert.equal(all.name, "全部");
  assert.equal(all.n, w.total);
  assert.ok(all.items.length >= 4 && all.items.length <= 6 && all.items.every((it) => !it.quote && !w.goods.includes(it)));
  assert.ok(kinds.length >= 3 && w.tabs.length <= 6);
  for (const t of kinds) {
    const list = listItems({ line: "women", q: t.q });
    assert.equal(list.length, t.n, `${t.name}寫幾款，點進去就要有幾款`);
    assert.ok(t.items.length >= 2 && t.items.every((it) => list.some((x) => x.id === it.id)), t.name);
  }
  for (const t of w.tabs) assert.ok(t.items.length % 2 === 0, `${t.name}：兩欄排得滿`);
  assert.equal(w.quotes, listItems({ line: "women" }).filter((it) => it.quote).length);
});

test("代購：快收的先收的在前、每一張卡都說得出這是什麼錢；還沒開放的不會放在能買的那一段", () => {
  const d = F.daigouFront(NOW), ends = d.closing.map((it) => it.dg.closeAt);
  assert.deepEqual(ends, [...ends].sort((a, b) => a - b));
  assert.equal(d.open + d.soon.length + d.closed.length, d.total);
  for (const it of [...d.closing, ...d.always]) assert.ok(!(it.dg.openAt > NOW));
  for (const it of listItems({ line: "daigou" })) assert.deepEqual(F.dgWhat(it), it.dg.mode === "self" ? ["代購費", "商品款自己在官網付"] : ["含代買", "國際運費到貨再秤"]);
});

test("沒有的那一段是空的，不會出錯：沒新品、沒快結單、沒拍賣、沒熱賣、整區沒有商品", async () => {
  await shopWith((it) => (it.clr ? null : { ...it, addedAgo: 60, closeIn: undefined, hot: undefined }));
  const ip = F.ipFront(NOW);
  assert.deepEqual([ip.closing, ip.clear], [[], []]);
  assert.equal(ip.news.n, 0); assert.equal(ip.news.week, false);
  assert.ok(ip.goods.length >= 3, "沒有新品也要有封面");
  await shopWith((it) => (it.line === "jp" ? it : null));
  assert.deepEqual([F.womenFront().goods, F.womenFront().tabs, F.womenFront().total], [[], [{ name: "全部", q: "", n: 0, items: [] }], 0]);
  const d = F.daigouFront(NOW);
  assert.deepEqual([d.total, d.open, d.goods, d.closing, d.always, d.soon, d.closed], [0, 0, [], [], [], [], []]);
  await shopWith(() => null);
  const none = F.ipFront(NOW);
  assert.deepEqual([none.total, none.goods, none.faces, none.hot, none.clear, none.closing], [0, [], [], [], [], []]);
  assert.equal(F.orderSay(), null);
});

test("還沒有照片的商品（店裡先放字標）不當封面、不當角色的圖", async () => {
  const no = new Set(["p097", "p098", "w01", "d01"]);
  await shopWith((it) => (no.has(it.id) ? { ...it, img: "media/logo-cat.png" } : it));
  const ip = F.ipFront(NOW), all = [...ip.goods, ...ip.faces.map((f) => f.item), ...F.womenFront().goods, ...F.womenFront().tabs.flatMap((t) => t.items), ...F.daigouFront(NOW).goods];
  assert.deepEqual(all.filter((it) => no.has(it.id)).map((it) => it.id), []);
});

test("湊單進度：你付了款的那一組最前面；別人的從快湊滿的排起，湊不到一成的不放", () => {
  const list = F.poolsFront(3);
  assert.equal(list.length, 3);
  assert.ok(list.every((p) => !p.mine && p.pct >= 10 && p.pct < 100));
  assert.deepEqual(list.map((p) => p.pct), list.map((p) => p.pct).sort((a, b) => b - a));
  assert.equal(list[0].note, "湊滿約 NT$30,000 就叫貨");
  const it = listItems({ line: "jp" }).find((x) => !x.clr && x.pool && S.poolNow(x.pool).pct < 60);
  S.cartAdd(it.id, 21);
  const o = S.placeOrder({ line: "jp", pickup: PICKUP }, NOW);
  assert.deepEqual(F.orderSay(), { title: "你有 1 張訂單待付款", text: "付款了才會開始湊單、叫貨", need: true });
  S.reportPayment(o.id, "12345", NOW); S.confirmPaid(o.id, NOW);
  const mine = F.poolsFront(3)[0];
  assert.equal(mine.id, it.pool); assert.equal(mine.mine, true);
  assert.ok(["有你付款的單", "湊滿了，準備向日本叫貨"].includes(mine.note));
});

test("寫給客人看的字：沒有成本、廠商、簡體字", () => {
  const ip = F.ipFront(NOW), all = [];
  for (const line of ["jp", "women", "daigou"]) for (const it of listItems({ line })) all.push(F.coverName(it), F.listName(it), F.coverSpec(it, NOW), F.faceName(it), F.unitShort(it));
  all.push(...ip.faces.map((f) => f.name), ...F.poolsFront(3).flatMap((p) => strings(Object.values(p))));
  for (const s of all) { assert.doesNotMatch(s, FORBIDDEN); assert.doesNotMatch(s, SIMPLIFIED); }
});

test("去背照：每一張檔案都在、都有描邊；首頁用到的小貓、紙的圖也都在", () => {
  for (const id of Object.keys(CUTS)) { assert.ok(existsSync(`${ROOT}media/cut/${id}.webp`), id); assert.ok(EDGES[id], `${id} 沒有描邊`); }
  const src = ["home.js", "home-cover.js", "home-parts.js", "cards.js", "browse.js"].map((f) => readFileSync(`${ROOT}js/shop/${f}`, "utf8")).join("\n");
  for (const n of ["big-ip", "big-women", "big-dg"]) { assert.ok(src.includes(`"${n}"`), n); for (const k of ["in", "up"]) assert.ok(existsSync(`${ROOT}media/paper/${n}-${k}.webp`), `${n}-${k}`); }
  for (const z of ["ip", "women", "dg"]) assert.ok(existsSync(`${ROOT}media/cats/wish-${z}.webp`));
});

test("列表上的短品名：是誰的寫最前面、長長的說明拿掉；兩行看得出是哪一款", () => {
  const n = (name, series, more = {}) => F.listName({ line: "jp", name, series, type: "吊飾・鑰匙圈", ...more });
  assert.equal(n("三麗鷗 毛茸茸絨毛娃娃（出門毛茸茸風） 布丁狗", "布丁狗"), "布丁狗 毛茸茸絨毛娃娃");
  assert.equal(n("三麗鷗 4連鑰匙圈 雙子星", "雙子星"), "雙子星 4連鑰匙圈");
  assert.ok(n("史努比 皇冠系列 S 號玩偶", "史努比").startsWith("史努比"));
  assert.equal(n("冬季磨毛加絨弧形闊腿褲", "", { line: "women", type: "褲裝" }), "磨毛加絨弧形闊腿褲", "整排都寫冬季，看不出差在哪");
  for (const line of ["jp", "women", "daigou"]) for (const it of listItems({ line })) {
    const s = F.listName(it);
    assert.ok(s && [...s].length <= [...it.name].length, it.name);
    if (line === "jp" && it.series && it.name.includes(it.series)) assert.ok(s.includes(it.series), `${it.name} → ${s}：角色不見了`);
  }
});

test("封面先放大家認得的 IP（店裡款數佔 1% 以上的）；一樣有名的，照片大張的先", async () => {
  // 三款沒人認得的新品排最前面，封面的第一個還是認得的
  await shopWith((it) => (["p097", "p098", "p099"].includes(it.id) ? { ...it, series: `新牌子${it.id}`, addedAgo: 0 } : it));
  const ip = F.ipFront(NOW), count = new Map();
  for (const it of listItems({ line: "jp", fold: true })) count.set(it.series, (count.get(it.series) || 0) + 1);
  assert.ok(count.get(ip.goods[0].series) >= listItems({ line: "jp", fold: true }).length / 100);
  assert.ok(!ip.goods[0].series.startsWith("新牌子"));
});

test("女裝的顏色：寫得出來的畫成色點，最多四顆；再多就寫還有幾色", () => {
  assert.deepEqual(clothDots([]), { dots: [], more: 0 });
  const two = clothDots(["黑", "白"]);
  assert.equal(two.dots.length, 2); assert.equal(two.more, 0);
  const six = clothDots(["黑", "白", "灰", "咖啡", "卡其", "藍"]);
  assert.equal(six.dots.length, 3); assert.equal(six.more, 3);
  for (const it of listItems({ line: "women" })) { const c = clothDots(it.colors); assert.ok(c.dots.length <= 4); assert.equal(c.dots.length + c.more, new Set(it.colors).size, `${it.name}：${it.colors}`); }
});

// ZOARÉ app — 朗讀檢查（給用「旁白」聽畫面的人）
// 每個畫面打開一次（調度台連「要點了才會出現」的方案卡、面板也開），用 axe-core 找：沒有名字的按鈕、沒有標籤的輸入框、
// 唸出來的名字跟畫面上的字對不起來（例如商品卡只唸品名、漏掉價格）、可以點的東西包在圖裡。
//
// 用法（先把 app 用任何靜態伺服器跑在 8787；要先裝 axe-core：npm i axe-core）：
//   node app/tools/a11y.cjs                 入口頁和三個區塊全部掃
//   node app/tools/a11y.cjs --all=shop      只掃客人版（seller＝我的商城、console＝調度台、launcher＝入口頁）
//   其他：--port=8787
// 對比不在這裡量（玻璃和漸層它算不準），對比用 tools/audit.cjs 從截圖量。
const { chromium } = require("playwright");
const fs = require("fs");
const { ROUTES, APP_OF } = require("./audit.cjs");

const opt = Object.fromEntries(process.argv.slice(2).map((a) => { const m = /^--([^=]+)(?:=(.*))?$/s.exec(a); return m ? [m[1], m[2] ?? true] : [a, true]; }));
const PORT = opt.port || 8787;

let AXE;
try { AXE = fs.readFileSync(require.resolve("axe-core/axe.min.js", { paths: [process.cwd(), __dirname] }), "utf8"); }
catch { console.error("找不到 axe-core。先在這個資料夾（或上層）跑：npm i axe-core"); process.exit(2); }

// 這幾條是「整個網站」的規則，單頁 app 的一個畫面不適用；對比另外量
const OFF = { "color-contrast": { enabled: false }, region: { enabled: false }, "landmark-one-main": { enabled: false }, "page-has-heading-one": { enabled: false } };

// 要點了才會出現的畫面：打開之後再做幾個動作，也掃一次。keep＝接著上一個畫面做，不重開
const TOP = "#device .stack > .screen:last-child ";
const MORE = {
  shop: [
    { name: "browse-挑大小", tab: "browse", js: "S.setLine('jp')", act: [["click", TOP + ".bw-size"]] },
    { name: "browse-挑尺寸", tab: "browse", js: "S.setLine('women')", act: [["click", TOP + ".bw-size"]] },
  ],
  seller: [
    { name: "listing-自己量", route: "listing", params: "({ id: M.seller.get().listings.find((l) => !M.itemOf(l.itemId).own && !Z.sizeOf(M.itemOf(l.itemId)) && !Z.chartOf(M.itemOf(l.itemId)) && !M.itemOf(l.itemId).sizes?.length).id })", act: [["click", TOP + ".sl-lsize .btn"]] },
    { name: "storefront-商品", route: "storefront", act: [["click", TOP + ".store-card"]] },
    { name: "ownitem-衣服尺寸表", route: "ownitem", act: [["fill", TOP + "#own-sizes", "S、M"], ["click", TOP + ".sl-own-spec .seg button >> nth=1"], ["click", TOP + ".sl-own-spec .chips .chip >> nth=0"], ["click", TOP + ".sl-own-spec .chips .chip >> nth=2"]] },
  ],
  console: [
    { name: "give-分配方案", tab: "give", act: [["fill", TOP + "#cc-say", "把這週新品寫文案、做宣傳圖，發到 FB 和 IG"], ["click", TOP + ".cc-send"], ["wait", 2400]] },
    { name: "give-調整", keep: true, act: [["click", TOP + ".cc-plan .btn-ghost"]] },
    { name: "give-交出去之後", tab: "give", act: [["click", TOP + ".cc-plan .btn-dark"], ["wait", 3200], ["js", "window.__zoare.nav.tab('give')"], ["wait", 1200]] },
    { name: "give-存成技能", tab: "give", act: [["fill", TOP + "#cc-say", "以後新品都先給我看過再發"], ["click", TOP + ".cc-send"], ["wait", 1600]] },
    { name: "schedule-一件事", tab: "schedule", act: [["click", TOP + ".cc-qchip"]] },
    { name: "schedule-時間軸", tab: "schedule", act: [["click", TOP + ".cc-segbar button >> nth=1"], ["wait", 500]] },
    { name: "schedule-固定排程", tab: "schedule", act: [["click", TOP + ".cc-segbar button >> nth=2"]] },
    { name: "inbox-退回", route: "inbox", act: [["click", TOP + ".ap-acts .btn-ghost"]] },
    { name: "inbox-全部同意", route: "inbox", act: [["click", TOP + ".cta-bar .btn"]] },
    { name: "modules-技能", tab: "bots", route: "modules", params: "({ tab: 'skills' })", act: [] },
    { name: "modules-改技能", keep: true, act: [["click", TOP + ".cc-sk-main"]] },
    { name: "module-換人", route: "module", params: "({ id: 'copy' })", act: [["click", TOP + ".mo-who .btn"]] },
  ],
};

(async () => {
  const groups = opt.all && opt.all !== true ? [opt.all] : ["launcher", "shop", "seller", "console"];
  const b = await chromium.launch();
  const found = new Map();   // 同一種問題＋同一個元素只列一次
  let screens = 0;
  for (const group of groups) {
    if (!ROUTES[group]) { console.error("沒有這一組：" + group); process.exit(2); }
    const app = APP_OF[group];
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: "zh-TW", timezoneId: "Asia/Taipei", hasTouch: true, isMobile: true });
    const pg = await ctx.newPage();
    await pg.goto(`http://localhost:${PORT}/index.html${app === "launcher" ? "" : "#" + app}`, { waitUntil: "load" });
    await pg.waitForTimeout(1500);
    await pg.evaluate(AXE);
    for (const step of [...ROUTES[group], ...(MORE[group] || [])]) {
      const name = `${group}/${step.name || step.route || step.tab}`;
      if (!step.keep) for (let i = 0; i < 3 && (await pg.locator(".sheet").count()); i++) { await pg.keyboard.press("Escape"); await pg.waitForTimeout(450); }   // 上一個打開的面板先關掉
      if (!step.keep && !step.launcher) await pg.evaluate(async ({ step, app }) => {
        const [C, S, M, K, Z] = await Promise.all([import("/js/data/catalog.js"), import("/js/data/session.js"), import("/js/data/seller.js"), import("/js/data/console.js"), import("/js/data/size.js")]);
        const run = (code) => new Function("C", "S", "M", "K", "Z", `return (async () => { ${code} })()`)(C, S, M, K, Z);
        const { nav, openApp } = window.__zoare;
        if (nav.appId !== app) await openApp(app);
        K.setPlaying(false); S.stopDemo();
        if (step.js) await run(step.js);
        const params = step.params ? await run(`return ${step.params}`) : {};
        const tab = step.tab || (app === "console" ? "overview" : "home");
        await nav.tab(tab);
        if (nav.depth > 1) await nav.tab(tab);
        if (step.route) await nav.push(step.route, params); else await nav.refresh();
      }, { step, app });
      await pg.waitForTimeout(step.keep ? 200 : 1300);
      for (const [what, a, b2] of step.act || []) {
        if (what === "wait") await pg.waitForTimeout(a);
        else if (what === "fill") await pg.locator(a).fill(b2);
        else if (what === "js") await pg.evaluate(a);
        else { await pg.locator(a).first().click(); await pg.waitForTimeout(750); }
      }
      const vs = await pg.evaluate(async (rules) => {
        const r = await axe.run(document.querySelector("#device"), { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"] }, rules });
        return r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.map((n) => ({ html: n.html.replace(/\s+/g, " ").slice(0, 150), why: (n.failureSummary || "").split("\n").slice(1, 3).join("｜").slice(0, 180) })) }));
      }, OFF);
      screens++;
      for (const v of vs) for (const n of v.nodes) {
        const k = `${v.id} :: ${n.html.slice(0, 110)}`;
        if (!found.has(k)) found.set(k, { ...v, ...n, screens: new Set() });
        found.get(k).screens.add(name);
      }
    }
    await ctx.close();
  }
  await b.close();

  const byId = {};
  for (const r of [...found.values()].sort((x, y) => x.id.localeCompare(y.id))) (byId[r.id] ||= []).push(r);
  for (const [id, list] of Object.entries(byId)) {
    console.log(`✗ ${id}（${list[0].impact}）${list[0].help}：${list.length} 種元素`);
    for (const r of list) console.log(`  [${[...r.screens].slice(0, 3).join("、")}${r.screens.size > 3 ? "…" : ""}] ${r.html}\n      ${r.why}`);
  }
  console.log(found.size ? `\n掃了 ${screens} 個畫面，共 ${found.size} 個地方要看` : `掃了 ${screens} 個畫面，全部通過`);
  process.exit(found.size ? 1 : 0);
})().catch((e) => { console.error("掃描失敗：" + e.message); process.exit(1); });

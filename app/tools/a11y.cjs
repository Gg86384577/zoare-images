// ZOARÉ app — 朗讀檢查（給用「旁白」聽畫面的人）
// 每個畫面打開一次，用 axe-core 找：沒有名字的按鈕、沒有標籤的輸入框、
// 唸出來的名字跟畫面上的字對不起來（例如商品卡只唸品名、漏掉價格）、可以點的東西包在圖裡。
//
// 用法（先把 app 用任何靜態伺服器跑在 8787；要先裝 axe-core：npm i axe-core）：
//   node app/tools/a11y.cjs                 三個區塊全部掃
//   node app/tools/a11y.cjs --all=shop      只掃客人版（seller＝我的商城、console＝調度台）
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

(async () => {
  const groups = opt.all && opt.all !== true ? [opt.all] : ["shop", "seller", "console"];
  const b = await chromium.launch();
  const found = new Map();   // 同一種問題＋同一個元素只列一次
  let screens = 0;
  for (const group of groups) {
    if (!ROUTES[group]) { console.error("沒有這一組：" + group); process.exit(2); }
    const app = APP_OF[group];
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: "zh-TW", timezoneId: "Asia/Taipei", hasTouch: true, isMobile: true });
    const pg = await ctx.newPage();
    await pg.goto(`http://localhost:${PORT}/index.html#${app}`, { waitUntil: "load" });
    await pg.waitForTimeout(1500);
    await pg.evaluate(AXE);
    for (const step of ROUTES[group]) {
      const name = `${group}/${step.name || step.route || step.tab}`;
      await pg.evaluate(async ({ step, app }) => {
        const [C, S, M, K] = await Promise.all([import("/js/data/catalog.js"), import("/js/data/session.js"), import("/js/data/seller.js"), import("/js/data/console.js")]);
        const run = (code) => new Function("C", "S", "M", "K", `return (async () => { ${code} })()`)(C, S, M, K);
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
      await pg.waitForTimeout(1300);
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

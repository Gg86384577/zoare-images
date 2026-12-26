// ZOARÉ app — 朗讀檢查（給用「旁白」聽畫面的人）
// 每個畫面打開一次（調度台連「要點了才會出現」的方案卡、面板也開），用 axe-core 找：沒有名字的按鈕、沒有標籤的輸入框、
// 唸出來的名字跟畫面上的字對不起來（例如商品卡只唸品名、漏掉價格）、可以點的東西包在圖裡。
// 面板都會打開，所以順便看打字時面板會不會被推走（跟 audit.cjs 同一支）。
//
// 用法（先把 app 用任何靜態伺服器跑在 8787；要先裝 axe-core：npm i axe-core）：
//   node app/tools/a11y.cjs                 四個區塊全部掃
//   node app/tools/a11y.cjs --all=shop      只掃客人版（seller＝我的商城、console＝調度台、office＝調度台裡的後台）
//   其他：--port=8787；--part=2/3（分成三份只跑第二份，同時開三個比較快。前後有關係的 seller 不要拆）
// 對比不在這裡量（玻璃和漸層它算不準），對比用 tools/audit.cjs 從截圖量。
const { chromium } = require("playwright");
const fs = require("fs");
const { ROUTES, APP_OF, PAGE_OF, pushed } = require("./audit.cjs");

const opt = Object.fromEntries(process.argv.slice(2).map((a) => { const m = /^--([^=]+)(?:=(.*))?$/s.exec(a); return m ? [m[1], m[2] ?? true] : [a, true]; }));
const PORT = opt.port || 8787;

let AXE;
try { AXE = fs.readFileSync(require.resolve("axe-core/axe.min.js", { paths: [process.cwd(), __dirname] }), "utf8"); }
catch { console.error("找不到 axe-core。先在這個資料夾（或上層）跑：npm i axe-core"); process.exit(2); }

// 這幾條是「整個網站」的規則，單頁 app 的一個畫面不適用；對比另外量
const OFF = { "color-contrast": { enabled: false }, region: { enabled: false }, "landmark-one-main": { enabled: false }, "page-has-heading-one": { enabled: false } };

// 要點了才會出現的畫面：打開之後再做幾個動作，也掃一次。keep＝接著上一個畫面做，不重開；next＝重開，但要用到上一個留下來的東西
const TOP = "#device .stack > .screen:last-child ";
const one = (stage, plat) => `({ id: O.rowsOf(O.office.get().data).find((r) => r.stage === '${stage}'${plat ? ` && r.o.plat === '${plat}'` : ""}).o.id })`;   // 後台裡走到這一步的一張單
const say = (text) => [["fill", TOP + "#cc-say", text], ["click", TOP + ".cc-send"], ["wait", 1700]];                                    // 在「交代」打一句話送出去
const hear = (text, from) => [["js", `import("/js/console/voice.js").then((v) => { v.openVoice({ text: ${JSON.stringify(text)}, from: "${from}" }); })`], ["wait", 2600]];   // 用講的
const MORE = {
  shop: [
    { name: "browse-挑大小", tab: "browse", js: "S.setLine('jp')", act: [["click", TOP + ".bw-size"]] },
    { name: "browse-挑尺寸", tab: "browse", js: "S.setLine('women')", act: [["click", TOP + ".bw-size"]] },
  ],
  seller: [
    { name: "listing-自己量", route: "listing", params: "({ id: M.seller.get().listings.find((l) => !M.itemOf(l.itemId).own && !Z.sizeOf(M.itemOf(l.itemId)) && !Z.chartOf(M.itemOf(l.itemId)) && !M.itemOf(l.itemId).sizes?.length).id })", act: [["click", TOP + ".sl-lsize .btn"]] },
    { name: "storefront-商品", route: "storefront", act: [["click", TOP + ".store-card"]] },
    { name: "mall-到期看客人的單", tab: "mall", js: "S.setTier('gen')", act: [["click", TOP + ".sl-lock .btn-soft"]] },
    { name: "mall-續了", tab: "mall", js: "S.setTier('vip')" },
    { name: "ownitem-衣服尺寸表", route: "ownitem", act: [["fill", TOP + "#own-sizes", "S、M"], ["click", TOP + ".sl-own-spec .seg button >> nth=1"], ["click", TOP + ".sl-own-spec .chips .chip >> nth=0"], ["click", TOP + ".sl-own-spec .chips .chip >> nth=2"]] },
  ],
  console: [
    { name: "give-分配方案", tab: "give", js: "K.setSettings({ go: false })", act: [["fill", TOP + "#cc-say", "把這週新品寫文案、做宣傳圖，發到 FB 和 IG"], ["click", TOP + ".cc-send"], ["wait", 2400]] },
    { name: "give-調整", keep: true, act: [["click", TOP + ".cc-plan .btn-ghost"]] },
    { name: "give-交出去之後", tab: "give", next: true, act: [["click", TOP + ".cc-plan .btn-dark"], ["wait", 3200], ["js", "window.__zoare.nav.tab('give')"], ["wait", 1200]] },
    { name: "give-存成技能", tab: "give", js: "K.setSettings({ go: true })", act: say("以後新品都先給我看過再發") },
    { name: "give-聽不出給誰", tab: "give", act: say("把那個弄一弄") },
    { name: "give-問現在怎樣", tab: "give", act: say("現在做到哪了") },
    { name: "give-規矩講不清楚", tab: "give", act: say("以後都這樣") },
    { name: "give-停下來", tab: "give", act: say("先不要發文") },
    { name: "voice-存好了", tab: "give", act: hear("以後報價都直接傳", "siri") },
    { name: "voice-問現在怎樣", tab: "give", act: hear("現在做到哪了", "siri") },
    { name: "voice-講不清楚", tab: "give", act: hear("以後都這樣", "siri") },
    { name: "voice-別人傳來的", tab: "give", act: hear("把新品發到 IG", "link") },
    { name: "schedule-一件事", tab: "schedule", act: [["click", TOP + ".cc-qchip"]] },
    { name: "schedule-時間軸", tab: "schedule", act: [["click", TOP + ".cc-segbar button >> nth=1"], ["wait", 500]] },
    { name: "schedule-固定排程", tab: "schedule", act: [["click", TOP + ".cc-segbar button >> nth=2"]] },
    { name: "inbox-退回", route: "inbox", act: [["click", TOP + ".ap-acts .btn-ghost"]] },
    { name: "inbox-全部同意", route: "inbox", act: [["click", TOP + ".cta-bar .btn"]] },
    { name: "modules-技能", tab: "bots", route: "modules", params: "({ tab: 'skills' })", act: [] },
    { name: "modules-改技能", keep: true, act: [["click", TOP + ".cc-sk-main"]] },
    { name: "projects-搬進來", route: "projects", act: [["click", TOP + ".gv-acts .btn-primary"]] },
    { name: "projects-帶過去", route: "projects", act: [["click", TOP + ".gv-acts .btn-soft"]] },
    { name: "projects-開一個", route: "projects", act: [["click", TOP + ".pj-dir.is-add"]] },
    { name: "project-改一件", route: "project", params: "({ id: 'copy' })", act: [["click", TOP + ".pj-note .cc-sk-main"]] },
    { name: "cset-自動執行", route: "cset", act: [["click", TOP + ".cs-rule"], ["wait", 500]] },
    { name: "cset-重設好了", route: "cset", act: [["click", TOP + ".btn:has-text('重設示範資料')"], ["wait", 500]] },
    { name: "module-換人", route: "module", params: "({ id: 'copy' })", act: [["click", TOP + ".mo-who .btn"]] },
  ],
  office: [
    { name: "order-收到了", route: "order", params: one("check"), act: [["click", TOP + ".cta-bar .btn-primary"]] },
    { name: "order-寄出", route: "order", params: one("ship"), act: [["click", TOP + ".cta-bar .btn-primary"]] },
    { name: "order-填運費", route: "order", params: one("coming", "daigou"), act: [["click", TOP + ".cta-bar .btn-primary"]] },
    { name: "pool-叫好了", route: "pool", params: "({ m: O.office.get().data.pools.list.find((p) => p.ready).m })", act: [["click", TOP + ".cta-bar .btn-primary"]] },
    { name: "people-一位客人", route: "people", act: [["click", TOP + ".list-row"]] },
  ],
};

(async () => {
  const groups = opt.all && opt.all !== true ? [opt.all] : ["shop", "seller", "console", "office"];
  const b = await chromium.launch();
  const found = new Map();   // 同一種問題＋同一個元素只列一次
  const [nth, parts] = String(opt.part || "1/1").split("/").map(Number), broken = [];
  let screens = 0;
  for (const group of groups) {
    if (!ROUTES[group]) { console.error("沒有這一組：" + group); process.exit(2); }
    const app = APP_OF[group];
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: "zh-TW", timezoneId: "Asia/Taipei", hasTouch: true, isMobile: true });
    const pg = await ctx.newPage();
    pg.setDefaultTimeout(8000);
    await pg.goto(`http://localhost:${PORT}/${PAGE_OF[app]}`, { waitUntil: "load" });
    await pg.waitForTimeout(1500);
    await pg.evaluate(AXE);
    const all = [...ROUTES[group], ...(MORE[group] || [])];
    const runs = [];                                        // 要接著上一個做的（keep、next），分成幾份跑的時候不能跟上一個拆開
    for (const s of all) if ((s.keep || s.next) && runs.length) runs[runs.length - 1].push(s); else runs.push([s]);
    for (const step of runs.filter((_, i) => Math.floor((i * parts) / runs.length) === nth - 1).flat()) {
      const name = `${group}/${step.name || step.route || step.tab}`;
      try {
      if (!step.keep) for (let i = 0; i < 3 && (await pg.locator(".sheet").count()); i++) { await pg.keyboard.press("Escape"); await pg.waitForTimeout(450); }   // 上一個打開的面板先關掉
      if (!step.keep) await pg.evaluate(async ({ step, app }) => {
        const [C, S, M, K, Z] = await Promise.all([import("/js/data/catalog.js"), import("/js/data/session.js"), import("/js/data/seller.js"), import("/js/data/console.js"), import("/js/data/size.js")]);
        const O = app === "console" ? await import("/js/data/office.js") : null;
        if (O && !O.office.get().data) await O.refresh();
        const run = (code) => new Function("C", "S", "M", "K", "Z", "O", `return (async () => { ${code} })()`)(C, S, M, K, Z, O);
        const { nav } = window.__zoare;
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
      for (const m of await pg.evaluate(pushed)) broken.push(`${name}：框會跑掉，${m}`);
      } catch (e) { broken.push(`${name}：${String(e.message || e).split("\n").slice(0, 3).join(" ")}`); }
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
  for (const x of broken) console.log(`✗ ${/框會跑掉/.test(x) ? "" : "打不開 "}${x}`);
  const bad = found.size + broken.length;
  console.log(bad ? `\n掃了 ${screens} 個畫面，共 ${bad} 個地方要看` : `掃了 ${screens} 個畫面，全部通過`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error("掃描失敗：" + e.message); process.exit(1); });

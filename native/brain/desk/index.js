// QBI bot｜自動化平台的大腦：每一頁要顯示什麼（views）、每個按鈕做什麼（acts）、打開時做什麼（boot）。
import "./../env.js";
import { host } from "../host.js";
import { LIVE } from "../../../app/js/config.js";
import { nav } from "../../../app/js/core/app.js";
import { desk, inbox } from "../../../app/js/data/console.js";
import { crew } from "../../../app/js/data/crew.js";
import { memory } from "../../../app/js/data/memory.js";
import { office, todoCount } from "../../../app/js/data/office.js";
import { bookOf } from "../../../app/js/data/palette.js";
import { choicesOf, colorOf, prefs, setColor } from "../../../app/js/data/prefs.js";
import { usage } from "../../../app/js/data/usage.js";
import { link as linked } from "../../../app/js/data/work.js";
import openUp from "../../../app/js/console/boot.js";
import { picture } from "../shop/card.js";
import { doneList, overview, overviewActs } from "./overview.js";
import { again, back, needActs, needs } from "./needs.js";
import { tree } from "./tree.js";
import { levels, moves, step, task, taskActs } from "./task.js";
import { adjust, give, giveActs, picks, skill } from "./give.js";
import { ear, hear, hearOther, mic, voiceActs } from "./voice.js";
import { ai, aiEdit, bot, botActs, botEdit, bots, chief, duties, looks, wearing } from "./bots.js";
import { every, job, quad, repeat, schedule, scheduleActs } from "./schedule.js";
import { link, linkActs } from "./link.js";
import { siri, siriActs } from "./siri.js";
import { cset, settingActs } from "./settings.js";
import { module, moduleActs, modules, movers } from "./modules.js";
import { bring, bringSee, carry, memoryActs, mind, noteEdit, project, projectEdit, projects } from "./memory.js";
import { usageActs, usagePage, useLook, useNow, useTeam } from "./usage.js";
import { officeActs, officeAsk, officeFee, officeHome, officeKey, officeNow, order, orders, payset, people, person, pool, pools, sales, ship, wishes } from "./office.js";
import { glance, glanceSync } from "./glance.js";
import { tint } from "../tint.js";
import { chat } from "../../../app/js/console/chat.js";
import { voice } from "../../../app/js/console/heard.js";

/** 這個 app 選的顏色 */
function theme() {
  const id = colorOf("console");
  return { id, choices: choicesOf(), v: bookOf(id, "console") };
}
/** 分頁上的數字：總覽＝幾件等你、後台＝客人的訂單有幾件等你 */
const tabs = () => ({ overview: inbox().length, office: todoCount(office.get().data) });

/** 沒有登入這一關：後台還沒連上，總覽會請他先連 */
async function boot() {
  await openUp();
  return { login: false, why: "", offline: "", say: "", go: null, old: null, join: false };
}

host({
  views: { theme, tabs, picture, glance, overview, doneList, needs, back, again, tree, task, step, levels, moves, give, adjust, picks, skill, mic, ear, hear, hearOther, bots, bot, ai, botEdit, aiEdit, duties, looks, wearing, chief, tint, schedule, job, quad, repeat, every, link, siri, cset, modules, module, movers, projects, project, mind, noteEdit, projectEdit, bring, bringSee, carry, usage: usagePage, useTeam, useLook, useNow, office: officeHome, orders, order, pools, pool, ship, people, person, wishes, sales, payset, officeAsk, officeNow, officeFee, officeKey },
  acts: { ...overviewActs, ...needActs, ...taskActs, ...giveActs, ...voiceActs, ...botActs, ...scheduleActs, ...linkActs, ...siriActs, ...settingActs, ...moduleActs, ...memoryActs, ...usageActs, ...officeActs, glanceSync, color: ({ id }) => { setColor("console", id); } },
  stores: [prefs, crew, memory, usage, office, chat, voice, linked],
  boot,
});

// 時間每秒都在走：事情有變馬上重畫；只是時間過去（幾分鐘前、做到幾成）示範版一秒一次、正式版十五秒一次就好
let rev = -1, last = 0;
const EVERY = LIVE ? 15000 : 1000;
desk.subscribe((s) => {
  if (s.rev === rev && Date.now() - last < EVERY) return;
  rev = s.rev; last = Date.now();
  globalThis.ZO_CHANGED();
});
export { nav };

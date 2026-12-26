// ZOARÉ 調度台 — 講到一半改了主意
//
// 「群發給所有客人，算了不要」「匯三萬給廠商，不對，是兩萬」「把新品發到 IG，算了不要，改發 FB」：一口氣說的話，後面改了主意的，算數的是後面。
// 開著自動執行，聽錯就直接做了。所以先把整句換成他最後的意思，再往下交給調度員。打字（handover.js）和用講的（say.js）都走這裡。
//   mindOf(整句) → { text 最後的意思（可能是空的）, took 不做了的那幾句 [{ text, said 他怎麼說的, nvm 是要做的事（job）還是規矩（rule）, to 換成了什麼 }], doubt 前面還有別的事、怕連那件也不要了：收不回來的先問一次 }
// 只換真的聽得懂的。聽得出在改主意、可是不知道要改成怎樣的，句子原封不動，由 halt.js 的 unsettled 去問他。

import { DESK_DEED, DUES, WHEN_ALL, FX_COUNT, whenLead, placesIn, namesIn, namesPerson, isWho, sumsOf, offKinds, fixItems, fixOf, retextOf, switchOf, detectSkill, matchModules, stepsFor, readSay, doesOne } from "./dispatch.js";
import { toNumber } from "./asking.js";
import { asideOf } from "./aside.js";
import { turnOf, counted } from "./halt.js";
import { takeDuty } from "./crew.js";
import { takeDaily } from "./dailysay.js";
import { forgets } from "./unclear.js";
import { takeProjects, takeNotes } from "./memory.js";

const HINT = /算了|不要|不用|不必|別|取消|作罷|沒說|沒事|停|不對|錯|更正|口誤|不是|不算|等等|等一?下|慢著|且慢|想想|想一|考慮|後悔|反悔|主意|再說|改|換|就好|好了|才對|才是|應該|太[多少貴大小]|免了|撤|收回|不[^，,]{1,4}了|免了|cancel|nvm|never|hold|wait/i;
const CUTS = /([，,。；;！!？?\n…～~]+)/, HARD = /[。；;！!？?\n]/;
const LINK = "然後|接著|順便|並且|而且|另外|再來|最後|還有(?![沒多幾\\d])", LINKED = new RegExp(`^(?:${LINK})`), LINK_IN = /然後|接著|順便|並且|另外|最後/;

const stepsOf = (t) => stepsFor(matchModules(t), t);

const hardOf = (t) => stepsOf(t).flatMap((x) => (x.gate?.hard ? x.gate.parts?.filter((p) => p.hard).map((p) => p.kind) || [x.gate.kind || x.module] : []));

/* ---------- 這半句是什麼 ---------- */
// 只講到是哪一件（小美的退款、那批外套、群發）：後面接「不要了」是在叫停那一件，不是把剛剛說的收回
const TOPIC = new RegExp(`^(?:.{1,12}[那這]一?[條個件筆篇張批單份](?:的)?(?:規矩|規則|技能|排程|事情?)?|(?:${DESK_DEED}|${DUES}|訂單)(?:的事)?|[^，,付匯退發寄叫訂刪買傳做寫畫查看問找整對回跟通提算補排拍更開打關把將幫請麻]{1,10}(?:的|那|這)(?:一?[個件筆篇張批單])?(?:的)?(?:${DESK_DEED}|${DUES}|訂單|包裹|貨|單|東西|事情?)?)$`, "i");
const LOOKS = /^(?:幫我|請|麻煩|先|再|去|你)*(?:(?:查|看|找|確認|檢查)[^，,]*(?:訂單|單|包裹|預約|排程|活動)|打(?:電話)?給|聯絡|通知|告訴|回覆?|跟[^，,]{1,6}(?:說|講))/, IF = /如果|要是(?!的)|萬一|假如|的話$/;
const WHO = "(?:(?:所有|全部|每個|那個|這個|那位|我們)?的?(?:客人|顧客|會員|買家|廠商|供應商|工廠|大家|對方|人家|老闆|店長|同事|員工|小編|vip)們?|[他她它]們?)(?:那邊|那裡)?";
const TELLS = "(?:跟|和|向|對|回覆?|告訴|通知|轉告|提醒|問|私訊|傳訊息給)(?:一下)?";
/** 「跟小美說」「回小美」「阿明說」：話還沒講完，後面那句是要講的內容（或別人說的），不是他改主意 */
function halfTold(t) {
  const left = namesIn(t).reduce((x, w) => x.replace(w, "〇"), t);
  return new RegExp(`^(?:幫我|請|麻煩|先|再|順便|然後|你)*${TELLS}(?:〇|${WHO})(?:那邊)?(?:說|講|回覆?)?(?:一聲|一下)?$`, "i").test(left) || new RegExp(`^(?:剛剛?|剛才|今天|早上)*(?:〇|${WHO})[^，,]{0,3}?(?:說|講|問|回|表示|覺得)$`, "i").test(left);
}
/** 要他們做的內容只講到東西（跟廠商說那批外套）：後面的「不要了」是要講的話 */
const TOLD_THING = new RegExp(`^(?:幫我|請|麻煩|先|再|順便|然後|你)*${TELLS}${WHO}(?:說|講)[^，,\\d]{1,10}$`, "i"), HAS_DEED = /[叫訂買付匯退發寄補追進下]|\d|[一二兩三四五六七八九十百]+[件個箱]/;
const SELF = /^(?:啊|那|就|還是|先|因為|所以|反正)*(?:我們?|老闆|小編|店長|會計|別人|他|她|[小阿][\u4e00-\u9fff])(?:會|要|想|再|都|就|來|去|在|先|等一下|晚點|明天)*(?:自己|親自|來(?:弄|做|處理)?|處理|弄|搞定)/;      // 我自己來、小安會處理：是原因，不是一件事

/** 這半句交代了什麼：job 要做的事｜rule 規矩｜free 放行的規矩、打開自動執行｜set 換人、每天做的事、專案、叫我記住的｜空的＝沒有 */
function actOf(t, linked = false) {
  const on = switchOf(t);
  if (on !== null) return on ? "free" : "";                // 「關掉自動執行」不收回：關著比較安全
  if (turnOf(t)) return "";
  const { notes } = takeNotes(t, {});
  if (notes.length || takeDuty(t).moves.length || takeDaily(t).turns.length || takeProjects(t).names.length) return notes.length ? "note" : "set";
  const k = detectSkill(t);
  if (k) return k.effect === "auto" ? "free" : "rule";
  if ((TOPIC.test(t) && !linked) || asideOf(t) || SELF.test(t) || /(?:規則|規矩|技能)$/.test(t)) return "";      // 「然後群發」是一件事，光講「群發」是在說哪一件
  return readSay(t).some((x) => x.mood === "do" || x.mood === "desk") ? "job" : "";
}

/* ---------- 拆成一小句一小句 ---------- */
// 沒有標點、連著講的：「群發給所有客人算了不要」「叫三十件外套啊不要不要」「幫我發文還是不要好了」
const INNER = [
  /算了(?=(?:[吧啦喔啊那就我你妳]|還是|也|都|全部)*(?:不要|不用|不必|別(?![的人家])|不[做發寄退叫訂買付匯刪弄]|免|取消|當我沒說|先|改|直接|乾脆|自己|來|幫我|只|明天|下次|晚點|改天))/,
  /(?:不對|不是|等等|等一下|等下|[啊欸喔哎唉])+(?:我看|我想|[那都就先]|還是)*(?:不要|別(?![的人家])|不用|不必|取消|算了)/,
  /還是(?:先)?(?:不要|別|不用|算)(?:好?了|吧|啦)+$/, /(?:先不要|先不用|先別)(?:好?了|吧|啦)+$/, /(?:不要了|不用了|不做了|當我沒說|取消好了|取消吧)[啦喔吧]*(?:謝謝)?$/,
];
const SLIP = /[喔啊欸]*(?:不對(?!的)|不是(?=[啦喔]|我(?:是|的?意思是))|(?:說|講|打|弄|搞|寫)錯了?|更正|口誤)(?=.)/;
const NOT_CUT = /(?:以後|就|都|也|再|是|要|問|嗎|尺寸|金額|數量|顏色|價[錢格]|款式|號碼|地址|名字|東西|商品|帳|有|哪裡|的|會|怎麼|什麼)$/;
const JUST_THING = new RegExp(`^(?!.*(?:${DESK_DEED}|${DUES}|海巡|對帳|盤點|點貨|備份|歸檔|上架|下架|[叫訂買付匯退發寄補追進下做寫畫拍剪刪查找問回報記轉傳貼]))[\\u4e00-\\u9fffA-Za-z]{1,4}$`, "i");      // 「盤子不用了」：盤子是東西，不是一件事
function cutTurn(t, act) {
  if (forgets(t)) return [t];                              // 「上一條規矩不要了」：是在收回規矩
  for (const re of INNER) {
    const m = re.exec(t), head = m && m.index > 1 ? t.slice(0, m.index).trim() : "";
    if (head && !NOT_CUT.test(head) && !IF.test(head) && !JUST_THING.test(head) && act(head) && !halfTold(head) && !TOLD_THING.test(head)) return [head, t.slice(m.index).trim()];
  }
  const m = SLIP.exec(t), head = m && m.index > 1 ? t.slice(0, m.index).trim() : "", got = head && !NOT_CUT.test(head) && act(head) ? fixText(head, t.slice(m.index + m[0].length).replace(/^[了，,\s]+/, "")) : null;
  return got && (got.how === "fix" || !CHECKS.test(head)) ? [head, t.slice(m.index).trim()] : [t];
}
const CHECKS = /[查看找驗算]|核對|對帳|對一下|確認|比對|盤點|點貨|點收/;
function cutLink(t, act) {
  const m = LINK_IN.exec(t), head = m && m.index > 1 ? t.slice(0, m.index).trim() : "";
  return head && act(head) && t.length - m.index > 3 ? [head, ...cutLink(t.slice(m.index).trim(), () => false)] : [t];
}
function clausesOf(text, act) {
  const bits = text.split(CUTS), out = [];
  for (let i = 0; i < bits.length; i += 2) {
    const t = bits[i].trim(), sep = bits[i + 1] || "";
    if (!t) { if (out.length) out[out.length - 1].sep += sep; continue; }
    const parts = cutLink(t, act).flatMap((x) => cutTurn(x, act));
    parts.forEach((x, n) => out.push({ t: x, sep: n < parts.length - 1 ? "，" : sep }));
  }
  return out;
}

/* ---------- 換一個：不對，是兩萬｜改發 FB｜發給小安就好 ---------- */
const GROUP = "(?:所有|全部|每一?個|全體|整個)?的?(?:客人|會員|顧客|買家|熟客|老客人|新客人|批發客|vip|大家)們?", MASS = new RegExp(`(?:(群發|推播|廣播)(?:給|到)?(?:${GROUP})?|(發給?|傳給?|寄給?|通知|告訴|跟|私訊|提醒)(?:給)?(${GROUP}))`, "i");
const LEAN = /^(?:[啊欸喔哦嗯呃啦那就先只]|還是|是(?!不)|應該(?:是|要)?|要(?!不)|我(?:是|的?意思是)(?:說|要)?|改(?:成|為|到|用)?|換(?:成|為|到)?|(?:正確的?|其實)是?)+/;
const DAYW = "今天|今晚|明天|明早|明晚|大?後天|每[天日晚早]|(?:每|這|下+)?個?(?:週|周|禮拜|星期)[日天一二三四五六末]|\\d{1,2}[/月]\\d{1,2}[日號]?", PARTW = "凌晨|清晨|早上|上午|中午|下午|傍晚|晚上|半夜", CLOCKW = "(?:\\d{1,2}|[一二兩三四五六七八九十]{1,3})\\s*點(?:半|整|(?:\\d{1,2}|[一二三四五六七八九十]{1,3})分?)?|\\d{1,2}[:：]\\d{2}";
const VERBS = new RegExp(`${DESK_DEED}|下單|上架|整理|[發寄送退叫訂買付匯轉繳刪傳貼做寫畫出進補拿給到把將去再先就都也好掉完了的吧啦喔款貨文]|po|出去|過去|回去|就好`, "gi");
/** 時間換一個：明天早上九點 → 後天早上九點｜每天早上九點 → 十點。只換他說到的那幾樣 */
function fixTime(b, x) {
  const head = new RegExp(`^${WHEN_ALL}`).exec(x) || new RegExp(`^(?:(?:${DAYW}|${PARTW}|${CLOCKW})\\s*)+`).exec(x), rest = head ? x.slice(head[0].length).trim() : "";
  if (!head) return null;
  const part = (w) => new RegExp(w).exec(head[0])?.[0], day = part(DAYW), when = part(PARTW), clock = part(CLOCKW), swap = (t, w, y) => (new RegExp(w).test(t) ? t.replace(new RegExp(w), y) : null);
  let t = b, at = new RegExp(`(?:(?:${DAYW}|${PARTW}|${CLOCKW})\\s*)+$`).test(b);
  if (!new RegExp(`${DAYW}|${PARTW}|${CLOCKW}`).test(b) || !(day || when || clock)) return null;
  const old = /(\d{1,2}|[一二兩三四五六七八九十]{1,3})\s*(?:點|[:：])/.exec(b), fits = { 早上: [5, 11], 上午: [5, 11], 清晨: [4, 7], 中午: [11, 13], 下午: [1, 6], 傍晚: [4, 7], 晚上: [5, 12], 半夜: [0, 5], 凌晨: [0, 6] }[when];
  if (when && !clock && old && fits) { const h = toNumber(old[1]) % 24; if (h < fits[0] || h > fits[1]) return null; }      // 「早上九點」改成「下午」：下午幾點不知道
  if (day) t = swap(t, DAYW, day) ?? `${day}${t}`;
  if (when) t = swap(t, PARTW, when) ?? (new RegExp(CLOCKW).test(t) ? t.replace(new RegExp(CLOCKW), `${when}$&`) : t.replace(new RegExp(DAYW), `$&${when}`));
  if (clock) t = swap(t, CLOCKW, clock) ?? (new RegExp(PARTW).test(t) ? t.replace(new RegExp(PARTW), `$&${clock}`) : t.replace(new RegExp(DAYW), `$&${clock}`));
  if (!rest || !rest.replace(VERBS, "").trim()) return at && rest ? `${t}${rest}` : t;      // 「明天早上九點，不對，十點發文」：後面接著把話說完
  return at ? `${t}${rest}` : null;
}
const BUYS = /叫|訂(?![金位])|買|下單|進貨|補貨|採購|批貨|追加/, PAYS = /付|匯|轉帳|轉(?=[\d一二兩三四五六七八九十])|繳|刷卡|訂金|定金|貨款|尾款|錢/;
/** 他改口時說的動作（匯、退、叫）跟這件事是不是同一種。叫貨、付錢在調度員眼裡都是要先問的錢，這裡要分開 */
function sameDeed(b, does) {
  if (!does || /^給/.test(does)) return true;
  if (/^[付匯轉繳]/.test(does)) return PAYS.test(b) && !(BUYS.test(b) && !/付|匯|轉|繳/.test(b));
  const kinds = offKinds(`不要${does}`);
  return !kinds.length || stepsOf(b).some((x) => doesOne(x, kinds)) || b.includes(does);
}
/** 「小安那邊改二十件」「外套是五十件」：他點名的那個，這半句裡要真的有 */
const HEAD_FILL = new RegExp(`${DESK_DEED}|金額|數量|件數|價[錢格]|剛剛|剛才|那邊|這邊|[那這筆件個張篇單則份給我把是付匯轉退繳發貼傳寄叫訂報]`, "gi");
const headFits = (b, head) => String(head || "").replace(HEAD_FILL, " ").split(/[的，,\s]+/).filter(Boolean).every((w) => b.includes(w));
const TAIL = /(?:就好了?|好了|才對|才是|就可以了?|就行了?|就夠了?|而已|吧|啦|喔)+$/;
const NUMW = "(?:\\d[\\d,.]*|[零〇一二兩三四五六七八九十百千萬]+)\\s*(?:萬|千|百|[kK](?![a-z]))?", UNITW = "元|塊錢?|圓|件|個|箱|盒|套|組|包|雙|條|張|支|隻|份|款|筆|則|篇|瓶|罐|頂|本|袋|顆|台|枚|打|公斤|人|位|次|天|小時|分鐘|折|%|％";
const AMOUNT = new RegExp(`(${NUMW})\\s*(?:(${UNITW})|(?![點月日號週年\\d零〇一二兩三四五六七八九十百千萬]))`, "g"), unitOf = (m) => (/元|塊|圓/.test(m[2] || "") ? "" : m[2] || "");
const GOODS = /^(?:[紅橙黃綠藍紫黑白灰粉金銀棕咖米]色?的?)?(?:外套|褲子?|長褲|短褲|牛仔褲|裙子?|長裙|短裙|洋裝|上衣|襯衫|t恤|毛衣|帽t|大衣|背心|套裝|鞋子?|襪子?|帽子?|包包|袋子|吊飾|娃娃|玩偶|貼紙|杯子|馬克杯|鑰匙圈|扭蛋|盒玩)$/i;
/** 把這半句照他改口的換好 → { text, how: fix 只換掉講錯的那個字｜swap 換成另一件事 }；對不出要換哪裡就是 null。loose＝他沒說「不對」，只說「改成…」「…就好」：只換聽得清楚的 */
function fixText(b, x0, { loose = false } = {}) {
  const x = x0.replace(/[。.!！～~\s]+$/, ""), y = x.replace(LEAN, "").replace(TAIL, "").trim(), fixed = (text) => (text && text !== b ? { text, how: "fix" } : null);
  if (!y) return null;
  // 「是小安不是小美」「不是小美是小安」
  const swap = /^(?:是|要|應該是)(.{1,10}?)[，,\s]*不是(.{1,10})$/.exec(x) || /^不是(?<was>.{1,10}?)[，,\s]*(?:是|應該是|要)(?<to>.{1,10})$/.exec(y), [was, to] = swap ? (swap.groups ? [swap.groups.was, swap.groups.to] : [swap[2], swap[1]]) : [];
  if (was && to && b.includes(was) && !b.includes(to)) return fixed(b.replace(was, to));
  // 「群發給所有客人，不對，發給小安就好」：不是每一個人，只給她
  const mass = MASS.exec(b), one = fixItems(y.replace(/^(?:通知|告訴|跟|私訊|提醒)/, "給").replace(/(?:說|講)$/, "")), group = new RegExp(`^(?:只)?(?:群發|發|傳|寄|通知|告訴|跟|給)*\\s*(${GROUP})$`, "i").exec(y);
  if (mass && one?.who && isWho(one.who) && Object.keys(one).length === 1 && !/^[付匯轉繳退叫訂買]/.test(y)) return fixed(b.replace(mass[0], `${mass[1] ? "發給" : mass[2]}${one.who}`));
  if (mass && group && !/大家|^(?:所有|全部)的?客人$/.test(group[1])) return fixed(b.replace(mass[0], `${mass[1] || mass[2]}${/^[發傳寄]$|群發|推播|廣播/.test(mass[1] || mass[2]) ? "給" : ""}${/^[a-z]/i.test(group[1]) ? ` ${group[1]} ` : group[1]}`).replace(/\s+$/, ""));
  // 「付房租兩萬，付水電三千，不對，水電是四千」：點名是哪一個，只看有講到它的那一句
  const named = loose ? null : /^([^，,是要改我你他她它這那]{1,6}?)(?:的|那邊|那筆|那件)*(?:應該(?:是|要)|改成|改為|是|要|改)(.+)$/.exec(y);
  if (named && !VERB_LEAD.test(named[1])) return headFits(b, named[1]) && b.includes(named[1].replace(/的$/, "")) ? fixText(b, named[2]) : null;
  // 「外套改成褲子」「九點改十點」：講到的那個換掉，要是同一種東西
  const pair = /^([^，,]{2,8}?)(?:要)?(?:改成|換成|改為|改|換)(?![掉一到])([^，,]{2,10})$/.exec(y), at = pair && b.split(pair[1]).length === 2 && !b.includes(pair[2]) ? pair : null;
  if (at && GOODS.test(at[2]) && readSay(b).flatMap((k) => k.words).some((w) => w.t === at[1] && (w.r === "goods" || GOODS.test(w.t)))) return fixed(b.replace(at[1], at[2]));
  if (at && new RegExp(`^(?:${WHEN_ALL})$`).test(at[1])) { const t = fixTime(b, at[2]); if (t && t !== b) return fixed(t); }
  const f = fixOf(loose ? x.replace(/^(?:[啊欸喔那]|應該(?:是|要)?)+/, "") : `不對，${/^(?:是|應該|改|換)/.test(x) ? x : y}`) || (loose ? null : fixOf(`不對，${y}`));
  // 「改商城網站」「改標題」：是要去改那個東西，不是換一個人｜「金額改成 8000」「退款改成 800」：這件事沒有金額、不是退款，改的不是它
  if (f?.to?.who && loose && /^[啊欸那就]*[改換](?![成為給到發寄匯付退叫訂])/.test(x) && !namesPerson(f.to.who)) return null;
  if (f?.to?.sum && /金額|價|錢|款/.test(f.noun || "") && !sumsOf(b).length && !/[付匯轉繳退報賠]|款|錢|價|預算/.test(b)) return null;
  const about = f?.head ? new RegExp(`${DESK_DEED}|${DUES}`, "i").exec(f.head) : null;
  if (about && refusedBy(b, about[0]) !== "whole") return null;
  if (f && !(f.to?.count && f.to?.sum) && (!f.to?.who || isWho(f.to.who)) && sameDeed(b, f.does) && headFits(b, f.head)) {
    if (f.to?.who && !namesIn(b).length) {
      const to = /(給|匯給|付給|退給|發給|傳給|寄給|跟|向)((?:那個|這個)?(?:廠商|客人|對方|工廠|供應商))/.exec(b);
      if (to) return fixed(retextOf(b.replace(to[0], `${to[1]}〇〇`), { ...f, to: { ...f.to, who: undefined } })?.replace("〇〇", f.to.who) || (Object.keys(f.to).length === 1 ? b.replace(to[0], `${to[1]}${f.to.who}`) : null));
      if (loose || !/[退付匯轉繳寄傳報賠給跟向]|通知|告訴|提醒/.test(b)) return null;      // 「發文，不對，是小安」：這件事本來就不是對誰做的
    }
    if (f.to?.sum && !sumsOf(b).length && !FX_COUNT.test(b) && !/[付匯轉繳退報賠]|款|錢|價|預算/.test(b)) return null;      // 「群發給客人，不對，兩萬」：這件事沒有金額
    const t = retextOf(b, f);
    if (t) return fixed(t);
  }
  // 「回小安說後天到，改成說明天到」：要講的話換掉
  const says = /^(?:改成?|換成?|是)*(?:說|講)(.{2,})$/.exec(y), told = says ? /^(.{1,14}?(?:說|講))(.+)$/.exec(b) : null;
  if (told) return fixed(`${told[1]}${says[1]}`);
  // 「叫三十件外套，不對，是褲子」「…，改成褲子」「…，改叫褲子」：只換東西
  const thing = BUYS.test(b) ? y.replace(/^(?:改|換)?[叫訂買拿進批](?=\D)/, "") : y, goods = GOODS.test(thing) && (!loose || /^[啊欸那就]*[改換]/.test(x)) ? readSay(b).flatMap((k) => k.words).filter((w) => w.r === "goods" || GOODS.test(w.t)) : [];
  if (goods.length === 1 && b.includes(goods[0].t)) return fixed(b.replace(goods[0].t, thing));
  // 「做一張週年慶的圖，改成聖誕節的」：只換主題
  const topic = /^([^，,的]{2,8})的$/.exec(y), ofs = topic && !namesPerson(topic[1]) ? [...b.matchAll(/([^，,的\d零〇一二兩三四五六七八九十百千張篇支則個把做畫寫拍剪發到]{2,8})的(?=圖|海報|文案|貼文|影片|限動|照片|活動|公告|訊息|商品|款)/g)] : [];
  if (ofs.length === 1) return fixed(b.replace(ofs[0][1], topic[1]));
  if (loose) return null;
  if (FIRST.test(x)) return null;      // 「不對，先查一下餘額」：先做這個，原本那件還要不要不知道
  const when = fixTime(b, y);
  if (when && when !== b) return fixed(when);
  // 「叫三十件，不對，五十件外套」「把三款新品發到 IG，不對，是五款」「做一張圖，不對，做兩張」：同一個單位的數字換掉；講錯的字剛出口就改的，後面接著說完
  const verb = /^(?:幫我|去)?([叫訂買進拿批]|[匯付轉繳]|[做畫]|[寫擬]|[發貼傳]|[查找]|[寄送]|[拍印剪修報退])(?=[\d一二兩三四五六七八九十])/.exec(y), kin = verb && ["叫訂買進拿批", "匯付轉繳", "做畫", "寫擬", "發貼傳", "查找", "寄送"].find((k) => k.includes(verb[1])), z = verb && [...(kin || verb[1])].some((k) => b.includes(k)) ? y.slice(verb[0].length) : y;
  const [m] = z.matchAll(AMOUNT), all = m && !m.index ? [...b.matchAll(AMOUNT)].filter((k) => unitOf(k) === unitOf(m)) : [];
  if (all.length === 1) {
    const at = all[0].index, post = b.slice(at + all[0][0].length).trim(), rest = z.slice(m[0].length).trim(), both = (/^[給到]/.test(post) && /^[給到]/.test(rest)) || (GOODS.test(post) && GOODS.test(rest));
    if (!rest || !post || post === rest || both) return fixed(`${b.slice(0, at)}${m[0].trim()}${rest || post}`);
  }
  // 「把 A 款發到 IG，不對，是 B 款」
  const code = /^[A-Z\d]{1,6}(?=\s*[款號區]$)/i.exec(y), codes = code ? [...b.matchAll(/(^|[^A-Z\d])([A-Z\d]{1,6})(?=\s*[款號區])/gi)] : [];
  if (codes.length === 1) return fixed(b.replace(codes[0][0], `${codes[0][1]}${code[0]}`));
  const other = dated(b, namesIn(y).length > 1 ? null : swapDeed(b, y));
  return other && other !== b ? { text: other, how: "swap" } : null;
}
const AI = /claude|chat\s*gpt|gpt|grok(?:\s*bot)?|gemini|muse/i;
/** 換人、開專案、叫我記住的：「以後文案給 Claude 寫，不對，給 ChatGPT 寫」「開一個聖誕專案，不對，是春節專案」「記住小美是 VIP，不對，是小安」 */
function fixNote(b, x) {
  const y = x.replace(/[。.!！～~\s]+$/, "").replace(LEAN, "").replace(TAIL, "").trim(), mine = AI.exec(b)?.[0], his = AI.exec(y)?.[0], names = takeProjects(b).names, it = fixItems(y), who = namesIn(b);
  if (mine && his && mine !== his && !y.replace(his, "").replace(/以後|都|改|[給叫讓請用由寫做畫發回來的\s]/g, "")) return b.replace(mine, his);
  if (names.length === 1 && /.專案$/.test(y) && b.includes(names[0])) return b.replace(names[0], y.replace(/專案$/, ""));
  if (it?.who && Object.keys(it).length === 1 && isWho(it.who) && who.length === 1) return b.replace(who[0], it.who);
  const got = !it?.who && takeNotes(b, {}).notes.length ? fixText(b, x) : null;
  return got?.how === "fix" ? got.text : null;
}
const VERB_LEAD = /^(?:幫我|去)*[叫訂買匯付轉繳退發貼傳寄做寫畫查找報通刪]/;
const FIRST = /^(?:[啊欸喔那就]|是|應該)*(?:先|再|順便|另外|還要|也(?:要|幫))(?!不|別)/;
const DEEDS = `${DESK_DEED}|上架|下架|刪掉|備份|歸檔|換貨|退貨|退掉|預購|海巡|對帳|點貨|盤點`, JUST_DEED = new RegExp(`^(?:幫我|去|要)?(${DEEDS})$`, "i"), BA = /(?:把|將)[^，,]{1,14}?(?=發|寄|送|退|傳|貼|刪|群發|備份|下單|下架|上架|做|整理|歸檔|拿|放|改|出|換|預購)/;
const ON_IT = /^((?:幫我|請|麻煩|去|先)*)(?:刪掉|刪除|刪|備份|歸檔|整理|上架|下架)(?=.{2,})/;      // 動作後面直接接東西的：刪掉舊檔案
/** 「幫我群發，不是，我是說發文」：換成另一種事。說得出東西的整件換掉；只說了做什麼的，把原本的東西接過來。接不過來的（叫三十件外套，不對，退貨）不猜 */
/** 「明天早上九點發文，不對，發 FB」：換掉的是做什麼，時間照原本的 */
const dated = (b, y) => { const lead = y ? whenLead(b) : ""; return lead && !new RegExp(`${WHEN_ALL}|現在|馬上|立刻|待會|等[一會]`).test(y) ? `${lead}${y.replace(/^幫我/, "")}` : y; };
function swapDeed(b, y) {
  const just = JUST_DEED.exec(y), ba = /^(?:把|將)/.test(y) ? null : BA.exec(b);
  if (just) {
    const words = [...b.matchAll(new RegExp(DEEDS, "gi"))], on = ON_IT.exec(b);
    if (ba) return `${ba[0]}${just[1]}`;
    if (on && ON_IT.test(`${just[1]}〇〇`)) return `${on[1]}${just[1]}${b.slice(on[0].length)}`;
    return words.length === 1 ? b.replace(words[0][0], just[1]) : null;
  }
  if (actOf(y) !== "job") return null;
  if (/^(?:幫我|去)*[付匯轉退]/.test(y) && !sumsOf(y).length && !new RegExp(DUES).test(y)) return null;      // 「講錯了，是付阿德」：付多少沒說
  const thing = y.replace(AMOUNT, "").replace(VERBS, "").replace(/幫我|備份|歸檔|存檔|草稿|成/g, "").trim().length > 1;      // 「付兩萬」：付給誰沒說
  return thing ? y : ba ? `${ba[0]}${y}` : stepsOf(y).some((x) => x.gate) ? null : y;
}

/* ---------- 不要什麼：先不要寄｜不要發到 IG｜FB 先不要 ---------- */
const FULL = "(?:出去|出來|過去|回去|上去|上網|給(?:他|她|他們|對方)|掉|了|啦|喔|好了|啊|吧|的|到|在|給|再|先|去|把|跟|和|也|都|就)";
/** 他不要的，是不是這半句說的那件事：whole 整件不做｜part 只有發出去那一步不要（寫一篇貼文，不要發）｜空的＝講的是別的、是在說怎麼做（不要寄丟、不要發太晚） */
function refusedBy(b, what) {
  const kinds = offKinds(`不要${what}`), steps = stepsOf(b), hit = steps.filter((s) => doesOne(s, kinds));
  if (!kinds.length || !hit.length) return "";
  if (PAYS.test(what) && !BUYS.test(what) && BUYS.test(b) && !/付|匯|轉帳|繳/.test(b)) return "";      // 「叫三十件外套，先不要付款」：貨照叫，錢先不付
  if (BUYS.test(what) && !PAYS.test(what) && PAYS.test(b) && !BUYS.test(b)) return "";                  // 「匯三萬給廠商，先不要叫貨」：反過來也是
  const said = [...namesIn(what).filter((w) => b.includes(w)), ...placesIn(what).filter((p) => placesIn(b).includes(p)).flatMap((p) => [p, ...(what.match(/\big\b|instagram|\bfb\b|臉書|facebook|粉專|threads|脆|蝦皮/gi) || [])])];
  let left = said.reduce((t, w) => t.split(w).join(" "), what);
  for (let n = Math.min(8, left.length); n > 1; n--) for (let i = 0; i + n <= left.length; i++) { const w = left.slice(i, i + n); if (!/\s/.test(w) && b.includes(w)) left = left.replace(w, " "); }      // 他原本說過的字
  if (left.replace(VERBS, " ").replace(new RegExp(FULL, "g"), " ").trim()) return "";
  return hit.length < steps.length && steps.some((s) => ["copy", "poster"].includes(s.module)) ? "part" : MAKES.test(b) && GO_OUT.test(b) && hit.every((s) => s.module === "post") ? "cut" : "whole";
}
const MAKES = /(?:做|畫|設計|拍|剪|寫|擬|編|修)(?:好|出)?[^，,]{0,12}?(?:圖|影片|文案?|貼文|限動|海報|稿)/, GO_OUT = /(?:然後|並且?|再|來)*(?:幫我)?(?:群發|上傳|發|貼|傳|po)(?:到|上|在|給)[^，,]*$/i;
const LIST = "(?:\\s*(?:、|和|跟|與|及|還有|以及)\\s*)", ONE_OFF = /^(.{1,8}?)(?:那邊|那裡|的部分)?(?:先|就|都|也|還是|那邊)*(?:不要|不用|不必|別|取消|算了|免了|跳過|不發|不傳)(?:發|傳|貼|寄|通知|給|說|po|叫貨?|訂|買|下單|上架|做|拿|進)*(?:了|好了|吧|啦|喔)*$/i;
/** 「發到 IG 跟 FB，FB 先不要」「通知小美和小安，小安先不要」：從那一串拿掉一個。whole＝就只有那一個 */
function dropOne(b, t) {
  const m = ONE_OFF.exec(t), head = m?.[1].trim() || "", places = placesIn(head), names = namesIn(head).filter((w) => head.replace(/[的\s]/g, "") === w), all = places.length ? placesIn(b) : namesIn(b);
  // 「叫三十件外套跟二十件褲子，褲子不要了」：少叫一樣，另一樣照叫
  if (m && !places.length && !names.length && /^[\u4e00-\u9fffA-Za-z]{1,6}$/.test(head) && b.split(head).length === 2 && !TOLD_THING.test(b) && !HAS_DEED.test(head) && !/[沒有不他她你我它這那都全可]|[今明後]天/.test(head)) {
    const one = `(?:${NUMW}\\s*(?:${UNITW})?\\s*)?[^，,、和跟與及把將叫訂買\\d]{0,3}?${head}`, text = b.replace(new RegExp(`${LIST}${one}(?=${LIST}|[，,]|$|下單|上架|叫|訂|都|也)|${one}${LIST}`), "");
    return text !== b && text.length > 1 ? { text } : null;
  }
  if (!m || !(places.length || names.length) || head.replace(/IG|FB|instagram|facebook|threads|臉書|粉專|粉絲團|脆|蝦皮|[、和跟與及\s]/gi, "").length > (names[0]?.length || 0)) return null;
  const gone = places.length ? places : names, stay = all.filter((w) => !gone.includes(w));
  if (!gone.every((w) => all.includes(w))) return null;
  if (!stay.length) return /退/.test(b) && names.length && /不[要用]了?$/.test(t) ? null : { whole: true };      // 「退八百給小美，小美不要了」：是為什麼要退
  if (places.length) { const text = retextOf(b, { was: head, to: { places: stay.map((id) => ({ id, word: id })) } }); return text ? { text } : null; }
  const text = b.replace(new RegExp(`${LIST}${names[0]}|${names[0]}${LIST}`), "");
  return text !== b ? { text } : null;
}

/**
 * 點名說不要的，就是這半句說的那件事：叫三十件外套，「外套不要了」｜退八百給小美，「退款算了」「小美那筆算了」｜「那篇算了」。
 * 「退八百給小美，小美不要了」是為什麼要退；「叫外套跟褲子，褲子不要了」只少一樣：都不算
 */
const NAMED_OFF = /^([^，,]{1,12}?)(?:的話|的事|那邊)?(?:就|都|先|也|還是)*(算了|免了|不要了?|不用了?|取消)(?:好了|了|吧|啦|喔)*$/, ONE_WORD = /[那這](?:一)?[件筆篇個則張份批單](?:事情?)?$/;
const UNITS = [[/筆$/, /[退付匯繳轉]|款|錢/], [/[篇則]$/, /發|貼|文|po/i], [/張$/, /圖|海報|照片/]];
function callsOffOne(b, t) {
  const m = NAMED_OFF.exec(t);
  if (!m || ERASES.test(b.replace(/退[^貨]/g, "")) || TOLD_THING.test(b) || new RegExp(LIST).test(b)) return false;
  const one = ONE_WORD.exec(m[1]), left = (one ? m[1].slice(0, one.index) : m[1]).replace(/的$/, "").trim(), unit = one && UNITS.find(([re]) => re.test(one[0]));
  if (unit && !unit[1].test(b)) return false;
  if (!left) return !!one;
  if (new RegExp(`^(?:${DESK_DEED}|${DUES})$`, "i").test(left)) return refusedBy(b, left) === "whole";
  const deed = new RegExp(`(?:的)?(?:${DESK_DEED}|${DUES})$`, "i").exec(left), who = (deed ? left.slice(0, deed.index) : left).trim();
  return !!who && b.includes(who) && (!deed || refusedBy(b, deed[0].replace(/^的/, "")) === "whole") && (!!one || !!deed || /的$/.test(m[1]) || !namesIn(who).length);
}

/* ---------- 整句 ---------- */
// 「算了不要」後面接的，是把剛剛那件換一個說法（改發 FB、發給小安就好、還是二十件），還是另外一件事（退八百給小美）
const REDO = /^(?:[啊欸喔哦嗯那就只先]|還是)*(?:改|換)|(?:就好|就可以|就行|就夠)[了啦吧喔]*$/, ASKS = /問(?:過)?我|先問|要問|給我(?:看|確認)|讓我(?:看|確認)|我(?:看|確認|同意)過|不用問|直接/;
/** 只講了人、數字、平台，沒有別的 */
const justItem = (t) => { const x = String(t).replace(LEAN, "").replace(TAIL, "").trim(), it = x && !/^[付匯轉退繳發貼傳寄叫訂報]/.test(x) ? fixItems(x) : null; return !!it && (!it.who || isWho(it.who)); };
const JUST_TIME = new RegExp(`^(?:(?:${WHEN_ALL}|${DAYW}|${PARTW}|${CLOCKW})\\s*)+$`);
function redoes(b, t) {
  if (REDO.test(t) || justItem(t) || JUST_TIME.test(t.replace(LEAN, "").replace(TAIL, "").trim())) return true;
  const f = fixOf(`不對，${t.replace(LEAN, "").replace(TAIL, "")}`);
  return !!f?.does && !!f.to && !/^給/.test(f.does) && offKinds(`不要${f.does}`).length > 0 && sameDeed(b, f.does) && (!f.to.who || isWho(f.to.who));
}
/** 一口氣說的話 → 他最後的意思。asJob＝他按了「這是要交代的事」：原封不動，聽不準的由 unsettled 先問 */
export function mindOf(text, { asJob = false } = {}) {
  const raw = String(text || ""), same = { text: raw, took: [], doubt: "" };
  if (asJob || raw.length < 4 || !HINT.test(raw)) return same;
  // 「…」裡面是要講的話，不是他在改主意：先收起來，最後放回去
  const quotes = [], safe = raw.replace(/「[^」]*」?|『[^』]*』?|“[^”]*”?/g, (m) => String.fromCharCode(0xe000 + quotes.push(m) - 1)), back = (t) => t.replace(/[\ue000-\uefff]/g, (c) => quotes[c.charCodeAt(0) - 0xe000] ?? c);
  const known = new Map(), act = (t, linked) => { const k = `${linked ? "然後" : ""}${t}`; if (!known.has(k)) known.set(k, actOf(back(t), linked)); return known.get(k); };
  const rest = clausesOf(safe, act), out = [], took = [];
  let i = 0, doubt = "", unsure = "", changed = false;
  const bare = (t) => t.replace(LINKED, "").trim() || t, put = (n, t) => { out[n] = { ...out[n], t, act: act(bare(t), LINKED.test(t)) }; changed = true; };
  const add = (c) => out.push({ ...c, act: act(bare(c.t), LINKED.test(c.t)) }), last = (ok = (x) => x.act) => { for (let i = out.length - 1; i >= 0; i--) if (ok(out[i])) return i; return -1; };
  const chain = (at) => { let i = at; while (i > 0 && !LINKED.test(out[i].t) && !HARD.test(out[i - 1].sep)) i--; return i; };      // 同一口氣的從哪裡開始
  const say = (xs) => xs.map((x, i) => `${x.t}${i < xs.length - 1 ? (HARD.test(x.sep) ? "，" : x.sep || "，") : ""}`).join("").replace(LINKED, "").replace(/^[，,\s]+/, "");
  /** 從第 from 句開始不做了 */
  const drop = (from, said, { fear = false } = {}) => {
    const cut = out.splice(from), at = cut.findIndex((x) => x.act), gone = say(cut.slice(Math.max(0, at)));
    if (gone) took.push({ text: gone, said, nvm: cut.some((x) => x.act === "job") ? "job" : "rule" });
    if (fear && out.some((x) => x.act === "job" && stepsOf(x.t).some((s) => s.gate))) doubt = `你後面說了「${said}」，怕連這件也不要`;
    changed = true;
  };
  /**
   * 「不對，是兩萬」：換得了的只有一句才換；兩句都可能（匯三萬給廠商，退八百給小美，不對，是兩萬）就不猜，去問他。換成另一件事的，換掉的是剛剛那一句。規矩留給 asking.js 去聽。
   * x 是第 from 句講的；換好了就把 i 移到用掉的最後一句
   */
  const fix = (x, said, from, opts = {}) => {
    const hits = [];
    for (let n = out.length - 1; n >= 0; n--) {
      if (["rule", "free", "note", "set"].includes(out[n].act)) break;
      const lead = LINKED.exec(out[n].t)?.[0] || "", b = out[n].t.slice(lead.length), got = fixText(b, x, opts);
      if (got) hits.push({ n, lead, b, job: out[n].act === "job", ...got });
    }
    const small = hits.filter((h) => h.how === "fix"), mine = small.some((h) => h.job) ? small.filter((h) => h.job) : small, near = last((k) => k.act === "job");
    if (mine.length > 1) { unsure = `你說「${x}」，聽不出是改哪一件`; return false; }
    const h = mine[0] || (opts.small ? null : hits.find((k) => k.how === "swap" && k.n === near));
    if (!h) return false;
    if (h.how === "swap") {
      const was = stepsOf(h.b);
      if (h.job && !stepsOf(h.text).some((k) => was.some((y) => y.module === k.module))) took.push({ text: h.b, said, nvm: "job", to: h.text });      // 換成另一種事了：原本那件說清楚不做
      if (out.some((k, n) => n !== h.n && gated(k))) doubt = `你後面說了「${said}」，怕連這件也不要`;
    }
    put(h.n, h.lead + h.text); i = from;
    for (let n = out.length - 1; n > h.n && !out[n].act && TOO.test(out[n].t); n--) out.pop();      // 「三十件太多，二十件就好」
    // 「不對，是兩萬，給小美」：後面還接著改
    for (let more = rest[i + 1]; h.how === "fix" && more && !HARD.test(rest[i].sep) && !turnOf(more.t) && justItem(more.t); more = rest[i + 1]) {
      const b = out[h.n].t.slice(h.lead.length), got = fixText(b, more.t);
      if (got?.how !== "fix") { if (gated(out[h.n])) doubt = `你說「${more.t}」，聽不出要改哪裡`; break; }
      put(h.n, h.lead + got.text); i++;
    }
    return true;
  };
  const gated = (k) => k.act === "job" && stepsOf(k.t).some((x) => x.gate);
  /** 「通知小美和小安，不對，是小芳」：說了不對，可是對不出要換哪裡。「不對，先查成本」是另外一種（原本那件還要不要做），unsettled 會問 */
  const lost = (kind, x) => { if (kind === "job" && x && !FIRST.test(x)) unsure ||= `你說「不對，${x.replace(/^(?:不對|錯了|不是|說錯了?|講錯了?)[，,\s]*/, "")}」，聽不出要改哪裡`; };
  /** 「不是三萬，是兩萬」「不是小美，是小安」：第 j 句和下一句合起來才是在改口 */
  const pair = (j) => {
    const a = rest[j], b = rest[j + 1], f = a && b && /^不是.{1,10}/.test(a.t) && /^(?:是|應該|要|改)/.test(b.t) ? fixOf(`${a.t}，${b.t}`) : null;
    const hits = f ? out.map((x, n) => ({ n, text: x.act === "job" ? retextOf(x.t, f) : null })).filter((h) => h.text) : [];
    if (hits.length > 1) unsure = `你說「${a.t}，${b.t}」，聽不出是改哪一件`;
    if (hits.length !== 1) return false;
    put(hits[0].n, hits[0].text); i = j + 1;
    return true;
  };
  for (; i < rest.length; i++) {
    const c = rest[i], next = rest[i + 1], base = last(), t = counted(out[out.length - 1]?.t, c.t) ? null : turnOf(c.t);
    // 「退款那條規矩，不要了」：是收回那條規矩，兩句是同一句
    const prev = out[out.length - 1];
    if (t?.bare && (t.off || t.no) && prev && forgets(`${prev.t}${c.t}`)) { prev.t += c.t; prev.act = ""; prev.sep = c.sep; changed = true; continue; }
    // 「訂十個杯子和五個盤子，盤子，不用了」：少訂一樣
    const host = t?.bare && (t.off || t.no) && prev?.t.length <= 6 ? last((x) => x !== prev && x.act === "job" && x.t.includes(prev.t)) : -1, less = host >= 0 ? dropOne(out[host].t, `${prev.t}${c.t}`) : null;
    if (less?.text) { out.pop(); put(host, less.text); continue; }
    // 「明天早上九點，不對，十點發文」：時間剛出口就改，後面才說要做什麼
    if (t?.oops && base < 0 && out.length) {
      const n = out.length - 1, said = t.bare ? next?.t : t.rest, when = said && new RegExp(`^(?:${WHEN_ALL})$`).test(out[n].t.trim()) ? fixTime(out[n].t, said.replace(LEAN, "")) : null;
      if (when && when !== out[n].t) { out[n] = { ...out[n], sep: rest[t.bare ? i + 1 : i].sep }; put(n, when); if (t.bare) i++; continue; }
    }
    if (!t || base < 0) {
      // 沒說「不對」，直接講要改成什麼：「改成五十件」「兩萬就好」「不是小美，是小安」｜「FB 先不要」：從那一串拿掉
      if (base >= 0 && pair(i)) continue;
      const loose = /改|換|就(?:好|可以|行|夠)|才[對是]/.test(c.t), firm = !loose && FIRM.test(c.t);
      if (base >= 0 && out[base].act === "job" && (loose || firm) && !/rule|free|note|set/.test(act(c.t)) && fix(c.t, c.t, i, loose ? { loose } : { small: true })) continue;
      // 「叫三十件外套，叫五十件褲子就好」：外套還要不要，沒說
      if (base >= 0 && loose && /就(?:好|可以|行|夠)/.test(c.t) && !LINKED.test(c.t) && VERB_LEAD.test(c.t) && act(c.t) === "job" && hardOf(out[base].t).some((k) => hardOf(c.t).includes(k))) unsure ||= `你說「${c.t}」，聽不出前面那件還要不要`;
      const one = base >= 0 && out[base].act === "job" ? dropOne(out[base].t, c.t) : null;
      if (one?.text) { put(base, one.text); continue; }
      if (one?.whole) { drop(base, c.t); continue; }
      const off = last((x) => x.act === "job" && callsOffOne(bare(x.t), c.t));
      if (off >= 0) { const end = out.findIndex((x, n) => n > off && x.act), tail = end < 0 ? [] : out.splice(end); drop(off, c.t); out.push(...tail); continue; }
      add(c); continue;
    }
    const before = out[out.length - 1], kind = out[base].act;
    if (IF.test(before.t) && !act(before.t.replace(IF, ""))) { add(c); continue; }      // 「小美如果不要，算了」
    if (halfTold(before.t)) { add(c); continue; }                                       // 「跟小美說，不用退了」
    // 「等等，先不要寄」「不對，不要刪」：連起來聽
    if (t.bare && next && !HARD.test(c.sep)) {
      const n = turnOf(next.t);
      if (n && !n.rest) { rest[i + 1] = { ...next, t: `${c.t}${next.t}` }; continue; }      // 「算了，不要」「等等，先不要寄」：是同一句話
    }
    if (t.no && t.what) {
      if (["rule", "note"].includes(kind)) { add(c); continue; }                        // 「記住…，不要…」是要記的內容
      const at = last((x) => x.act === "job" && refusedBy(bare(x.t), t.what)), how = at >= 0 ? refusedBy(bare(out[at].t), t.what) : "";
      if (how === "whole") { const end = out.findIndex((x, n) => n > at && x.act), tail = end < 0 ? [] : out.splice(end); drop(at, c.t); out.push(...tail); }
      else if (how === "cut") { const tail = GO_OUT.exec(out[at].t)[0]; took.push({ text: tail, said: c.t, nvm: "job" }); put(at, out[at].t.slice(0, -tail.length)); }
      else if (at < 0 && kind === "job" && dropOne(out[base].t, `${t.what}不要`)?.text) put(base, dropOne(out[base].t, `${t.what}不要`).text);
      else if (t.off && kind === "job") drop(chain(base), c.t, { fear: true });      // 「算了，不要這樣」
      else add(c);
      continue;
    }
    if (t.off && t.what) { add(c); continue; }                                          // 「取消發文」：叫停正在做的
    if ((t.oops || t.off) && ["note", "set"].includes(kind)) {      // 「記住小美是 VIP，不對，是小安」「以後海巡交給 Muse，算了還是給 Grok 好了」
      const said = t.bare ? next?.t : t.rest, got = said && base === out.length - 1 ? fixNote(out[base].t, said) : null;
      if (got && got !== out[base].t) { put(base, got); if (t.bare) i++; continue; }
      if (t.oops) { add(c); continue; }
    }
    if (t.bare && (t.off || t.no)) {
      if (kind === "note" && !/算了|沒說|不用記|沒事/.test(c.t)) { add(c); continue; }
      if (kind === "rule" && t.soft) { add(c); continue; }
      if (["rule", "free"].includes(kind) && next && ASKS.test(next.t) && !matchModules(next.t).length) { add(c); continue; }      // 「以後群發都直接發，算了，還是先問我」：規矩改成什麼，asking.js 會聽
      if (["rule", "free", "set"].includes(kind) && next && AFTER_ALL.test(next.t)) { drop(base, c.t); i++; continue; }            // 「以後不要發 FB，算了，還是發好了」：那條規矩不算了，不是現在要發
      if (TOLD_THING.test(before.t) && !HAS_DEED.test(before.t.replace(/^[^說講]*[說講]/, "")) && !/算了/.test(c.t)) { before.t += c.t; before.sep = c.sep; changed = true; continue; }      // 「跟廠商說那批外套，不要了」：整句都是要講的
      if (/^[^算不沒]*(?:取消|撤|收回|停)/.test(c.t) && LOOKS.test(before.t)) { add(c); continue; }      // 「看一下小美的訂單，取消」：是去取消那張單
      if (/^(?:不要|不用)了?[啦喔]*$/.test(c.t) && ERASES.test(before.t)) { add(c); continue; }           // 「把舊檔案刪掉，不要了」：是為什麼要刪
      // 「算了不要，還是發好了」：又要了｜「算了不要，改發 FB」「算了，先發給小安就好」：換一個。後面接的是另一件事（退八百給小美），就是兩回事
      if (next && kind === "job" && AFTER_ALL.test(next.t) && refusedBy(bare(out[base].t), next.t.replace(AFTER_ALL, "$1"))) { doubt = "你改了兩次主意"; changed = true; i++; continue; }
      if (next && kind === "job" && redoes(bare(out[base].t), next.t) && fix(next.t, c.t, i + 1)) continue;
      const first = t.all ? out.findIndex((x) => x.act) : t.soft ? base : Math.min(base, chain(base));
      drop(first, c.t, { fear: true });
      while (rest[i + 1] && !HARD.test(rest[i].sep) && !act(bare(rest[i + 1].t), LINKED.test(rest[i + 1].t)) && !turnOf(rest[i + 1].t) && !(TO_DO.test(rest[i + 1].t) && !WHY.test(rest[i + 1].t))) i++;      // 「算了，太貴了」：後面是原因
      if (!out.length && rest[i + 1]) rest[i + 1].t = bare(rest[i + 1].t);
      continue;
    }
    if (t.wait && t.bare) { if (next && kind === "job" && (/改|換|就好|好了/.test(next.t) || FIRM.test(next.t)) && fix(next.t, c.t, i + 1)) continue; if (switchOf(out[base].t) === true) { drop(base, c.t); continue; } add(c); continue; }
    if (t.wait && t.rest && !t.off && !t.oops) { if (kind === "job" && /^(?:改|換)|就好|好了/.test(t.rest) && fix(t.rest, c.t, i)) continue; add(c); continue; }      // 「等一下幫我發文」：是等一下要做的事
    if (t.oops && t.bare) { if (next && kind === "job" && (pair(i + 1) || fix(next.t, c.t, i + 1))) continue; if (next) lost(kind, next.t); add(c); continue; }
    const head = c.t.slice(0, c.t.length - t.rest.length).trim() || c.t;
    if (t.off && ["rule", "free", "set"].includes(kind) && AFTER_ALL.test(t.rest) && !ASKS.test(t.rest)) { drop(base, head); continue; }
    if (kind === "job" && (!t.off || t.oops || redoes(bare(out[base].t), t.rest)) && fix(t.rest, head, i)) continue;
    if (t.off && kind !== "rule" && kind !== "free") {      // 「算了我自己來」「算了幫我查一下訂單」
      drop(t.soft ? base : chain(base), head, { fear: true });
      if (act(t.rest)) add({ ...c, t: t.rest });
      continue;
    }
    if (t.oops) lost(kind, t.rest);
    add(c);
  }
  if (!changed && !unsure) return same;
  const left = say2(out);
  return { text: changed ? back(left) : raw, took: took.map((x) => ({ ...x, text: back(x.text), said: back(x.said), ...(x.to ? { to: back(x.to) } : {}) })), doubt: out.some((x) => x.act === "job") ? back(doubt || unsure) : "" };
}
// 「還是退九百好了」「五十件好了」「是小安不是小美」「應該是九百」：沒說不對，也是在改｜「三十件太多」：是為什麼要改
const FIRM = /^(?:[啊欸喔那我覺得就]|想想)*還是.|[^做弄寫畫拍剪修排算備準太]好了[啦喔吧]*$|^(?:是|要|應該是).{1,10}不是.{1,10}$|^應該(?:是|要)/, TOO = /^.{0,8}太(?:多|少|貴|大|小|晚|早|趕|花)了?$|不夠$|用不(?:到|了|完)/;
/**
 * 事情已經交代出去了，才又補一句：「等等，改成九百」「外套不要了」「還是發 FB 好了」。was＝剛剛那一件的原句，接在一起聽
 * → { text 那一件改成什麼 }｜{ off 不要了, soft 只說先不要 }；聽不出是在改那一件、後面還有別的事，就是 null（照平常的走）
 */
export function lateMind(text, was) {
  const t = String(text || "").trim().replace(/[\s。.!！～~]+$/, ""), b = String(was || "").trim(), n = (x) => x.split(CUTS).length;
  // 只說「全部先停」「取消」「不要發文」的，照平常的叫停走；這裡只管點名這一件的（外套不要了、先別退）
  if (b && t.length <= 12 && !CUTS.test(t) && !CUTS.test(b) && !LINK_IN.test(b) && (callsOffOne(b, t) || (/^(?:還是|那|欸|啊)*(?:先)?(?:別|不要|不用)(?:再)?[退付匯發貼傳寄叫訂買做](?:了|啦|喔|好了|吧)*$/.test(t) && mindOf(`${b}，${t}`).text === ""))) return { off: true, soft: /先/.test(t) };
  if (!b || t.length < 2 || t.length > 40 || !HINT.test(t)) return null;
  const both = `${b}，${t}`, m = mindOf(both);
  if (m.doubt || m.text === both) return null;
  if (!m.text) return null;
  // 「叫三十件外套，順便退八百給小美」「退款算了」：只少那一樣，剩下的照做
  const less = m.took.length && m.text.split(CUTS).every((x, i) => i % 2 || b.includes(x.trim()));
  return (m.took.some((x) => !x.to) && !less) || n(m.text) > n(b) ? null : { text: m.text };
}
const TO_DO = /^(?:幫我|請|麻煩|先|再|那|就|改|直接|還是|另外|順便|然後)*(?:叫|訂|買|發|寄|退|匯|付|轉|繳|刪|傳|貼|做|寫|畫|拍|查|看|找|問|回|通知|群發|整理|備份|報價|對帳|提醒|跟|告訴|聯絡|打給|給)/, WHY = /太|已經|還有|不(?:好|行|夠|划算|需要|急)|[^就]夠了|過了$/;
const ERASES = /刪|退|下架|丟|撤|清掉|清空|移除|拿掉/, AFTER_ALL = /^(?:[啊欸喔不]|那|就|還是)*還是(.{1,6}?)(?:好了|吧|啦|了)*$/;
/** 接回一句話：最後那個標點只留問號 */
const say2 = (xs) => xs.map((x, i) => `${x.t}${i < xs.length - 1 ? x.sep || "，" : /[？?]/.test(x.sep) ? x.sep : ""}`).join("").replace(/^[，,\s]+/, "");

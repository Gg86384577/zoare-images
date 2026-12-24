// ZOARÉ 調度台 — 讀懂「哪些事要先問我、哪些直接做」
//
// 一句話常常講兩邊：「發文不用問我，群發要先問我」「除了花錢的，其他直接做」「三千以下的貨款直接付」。
// 這裡只看字，把它切成一段一段；有哪些功能、哪些事收不回來，是 dispatch.js 的事。
//   askParts(text)      → [{ effect: "ask" 先問｜"auto" 直接做, all: 是不是全部, what: 在講哪些事, did: 直接「做什麼」, tone: 他用的字, odd: 是別段的例外 }]
//   limitIn(text)       → 「三千元以下」「超過 50 件」：{ op: "max"｜"min", n, eq: 含不含那個數字, unit: "元"｜"件"｜"人", text }
//   sumIn(text, unit)   → 這件事多少錢、幾件、幾個人；看不出來就是 null
//   plainWords(text)    → 拿掉沒有意思的字之後，剩下的條件（「熟客的退款」→ 熟客）
// 分不出來的一律往「先問」靠：多問一次沒關係，做錯了收不回來。

/* ------------------------------------------------------------------ 「不要直接…」 */

// 「特別、分別、個別、區別」的別，「避免、以免、難免」的免，不是叫人不要做：比對之前先把那個字遮掉（長度不變）
// 「請客人自己處理」「客人都同意了」：在說別人，不是叫調度員自己來
// 「要不要經過我、用不用問我」：是在問，裡面的「不要、不用」不是叫人不要
export const veil = (text) => String(text || "").replace(/([要會能是用該行好對准])不\1|可不可以|需不需要/g, (m) => "〇".repeat(m.length)).replace(/([特分個區])別|([避以難])免/g, "$1$2〇")
  .replace(/((?:客人|顧客|買家|會員|客戶|廠商|供應商|對方|大家|[他她]|[小阿][\u4e00-\u9fff])們?(?:都|也|要|會|得|是|就|先|再|想|可以|必須|應該|需要|一定|一律|全部|通通)*)(自己|都同意|全部同意|決定)/g, (m, who, x) => who + "〇".repeat(x.length));
// 「客人問我價格」「小安跟我說尺寸不對」：是別人來問我，不是要調度員先問我
const TOLD = /((?:客人|顧客|買家|會員|客戶|廠商|供應商|對方|大家|有人|[他她]|[小阿][\u4e00-\u9fff])(?:們|那邊)?(?:如果|要是|有|再|又|來|私訊|一直|在|剛剛?|昨天|今天|會)*(?:問|找|跟|告訴|通知|催|傳給|密|敲))(?:我們?|老闆)/g;
// 「不要一直問我」「不用每次都要本人確認」：跟「不用問我」一樣（比對前要先遮過，見 veil）
export const NO_ASKING = /(?:不用|不要|不必|不需要?|無須|別|免)(?:再|先|又|都|每次|每件|一直|老是|總是|什麼)*(?:來|要|跟|找|等|給|讓|經過)*(?:(?:我|本人|老闆)+(?:再|先)*(?:來|去)?(?:問|確認|同意|點頭|批准|審核|過目|按)|問(?:我|本人|老闆))/;
// 「不用問我、不必給我看、不用等我、不要拖」：是說不必停下來，跟這件事要不要做無關，先拿掉再看
const SKIP = "(?:不用|不要|不必|不需要?|不須|無須|免|別)(?:再|先|又|都|每次|一直|老是|什麼|跑?來)*";
export const FREE_HAND = new RegExp(`${SKIP}(?:(?:跟|找|給|讓|等|經過|通知|告訴|麻煩|煩|吵|問|請示|報備)我們?(?:再|先)?(?:問|說|講|確認|同意|看過?|過目|檢查|批准|點頭|回覆?|審核)*過?|我們?(?:再|先)?(?:同意|確認|看過?|過目|檢查|批准|點頭|審核)過?|(?:問|確認|請示|報備|審核)過?(?=[了啦喔，,。；;\\s]|$|直接|就))[了啦喔]?`, "g");
export const FREE_ALL = new RegExp(`${FREE_HAND.source}|${NO_ASKING.source}|${SKIP}(?:等[^，,。；;]*?(?=直接)|(?:拖|客氣|擔心|猶豫|想太多)[了啦喔]?)`, "g");
/* 「不要直接傳」是先問我。不背句型，看結構：有「直接、自己決定、自動、擅自」的那半句，拿掉「不用問我」這種話之後，
   前面還有叫人不要的字（不要、別、禁止、取消、不希望…），或後面說不行、會生氣的，就是不要自己做。
   「不到 5 件的直接報價」「不要的圖直接刪」的「不」是在講哪一種，不算 */
const SELF = "(?:直接|自己(?:去|來|就)?(?:決定|作主|做主|處理|搞定|判斷|發|付|匯|轉|回|退|刪|下單|叫貨?|訂|買|傳|寄|報|執行|跑)|自作主張|自動|擅自|隨便|亂(?=[發傳寄付退刪下叫訂買匯])|逕自|私自)";
const NOT_ALLOW = "(?:不(?:要|用|必|需|能|可|准|許|得|該|應|允許|希望|想|同意|接受|行)|別|勿|禁止|嚴禁|停止|停掉|暫停|取消|避〇|拒絕|少(?:再|給我|這樣)?(?=直接|自己|自動|擅自|隨便))";
const HELD = new RegExp(`${NOT_ALLOW}(?![^把客廠人他她你]{0,2}的)[^]*${SELF}|(?:不(?:再|會|是|就)?|沒有?(?:經過|問過?|給)?我[^]*)\\s*${SELF}`
  + `|${SELF}[^]*?(?:不行|不可以|不好(?!意思)|不准|不妥|會(?:生氣|不高興|抓狂|出事|被罵)|危險|(?:取消|停止|停掉|關掉|暫停|停用|先?不要|先?不用)[了啦喔]*$)`);
// 「不要不問我就直接發」「不能沒給我看就發」：兩個「不」，意思是一定要先問
const NOT_TO = "(?:不要|不用|不必|不需要|不能|不可以|不可|不准|不行|不得|不該|不應該|不應|禁止|避〇|別|不(?=\\s*直接))";
const NEG_SKIP = new RegExp(`${NOT_TO}(?:再)?(?:不|沒有?|還沒)\\s*(?:先|經過)?(?:問|給我|讓我|跟我|經過我|等我|我同意|我確認)`);
/** 這句話是在說「不要直接做（送出去）」。「不用我自己按」是不用他動手，不算 */
export const negatedDirect = (text) => { const t = veil(text).trim().replace(/((?:我們?|老闆|本人|人工))自己/g, "$1〇〇"); return NEG_SKIP.test(t) || t.split(/[，,。；;！!？?\n]/).some((c) => HELD.test(c.replace(FREE_ALL, ""))); };

const HEAD = "(^|[，,。；;])\\s*((?:以後|往後|今後|從現在起|從今天起)?)\\s*", REST = "[，,]?\\s*(?:其他|其餘|其它|剩下)?的?(?:事情?|東西|工作)?[，,]?\\s*", ALL_GO = "都|全部|全都|通通|一律|(?:你|給你|交給你)自己";
/** 講得比較繞的，先順成直的：錢的事先問我 →「錢的事」要先問我（不是「事先」）｜付款以外都直接做、不是付款的都直接做 → 除了付款，其他都直接做
      我對群發沒意見 → 群發不用問我｜原檔那個我改變主意了，以後直接傳 → 以後原檔直接傳｜剛剛說群發那個取消，還是要問我 → 群發還是要問我 */
/*    可不可以不要問我 → 不要問我｜以後要不要群發都先問我 → 以後群發都先問我｜退款不用問我可以嗎 → 退款不用問我（客氣話） */
export const mend = (text) => String(text || "")
  .replace(/付其他的錢/g, "雜支")
  .replace(/(?:可不可以|能不能|可以|能)((?:以後|都|就|再|先)*(?:不用|不要|別|不必)(?:再|都|每次|一直|什麼)*(?:問|經過|等|給|讓|跟|通知|吵|煩)(?:我|老闆|本人)[^，,。；;！!？?\n]*?)(?:嗎|呢)?[?？]*(?=\s*(?:$|[，,。；;！!\n]))/g, "$1")
  .replace(/(^|以後|往後|[，,。；;])\s*(?:要不要|能不能|可不可以|是不是|該不該)(?!都|先|就|再|經過|問|直接|自己|自動|不用|不要|給我|讓我|幫)(?=[^，,。；;嗎?？]{1,10}?(?:都|就|要|再|先)+(?:你|問|給|讓|跟|經過|等|自己|交給|由))/g, "$1")
  .replace(/[，,\s]*(?:可以|好|行|對|ok)(?:嗎|吧|不好|不行)[?？\s]*(?=$|[。；;！!\n])/gi, (m, at, all) => (/問我|經過我|直接|自動|同意|點頭|給我看|讓我看/.test(all.slice(0, at)) ? "" : m))
  .replace(/的事先(?=問|跟我|向我|給我|讓我|等我|經過我|告訴我|通知我)/g, "的事要先")
  .replace(/的事先(?=不要|別)/g, "的事")
  .replace(new RegExp(`${HEAD}(?!除了|除)([^，,。；;]{2,16}?)(?:以外|之外)的?${REST}(?=${ALL_GO}|可以|就|直接|自動)`, "g"), "$1$2除了$3，其他")
  .replace(new RegExp(`${HEAD}(?!除了|除)([^，,。；;]{2,16}?)(?:除外|不算|例外)${REST}(?=${ALL_GO})`, "g"), "$1$2除了$3，其他")
  .replace(new RegExp(`${HEAD}(?:(?:只要|如果|凡是)?(?:不是|非)|扣掉|撇開|扣除)([^，,。；;]{2,12}?(?:的事情?)?)(?!事)(?:的話|的)?${REST}(?=${ALL_GO}|就?直接|就?自動)`, "g"), "$1$2除了$3，其他")
  .replace(/我們?對([^，,。；;]{1,8}?)(?:都|也)?(?:沒意見|沒差|無所謂)/g, "$1不用問我")
  .replace(/^(?:我|老闆)?(?:剛剛|剛才|昨天|上次|之前|早上)(?:我)?(?:說|講|交代)(?:的|過)?(?=[^，,。]{2,}(?:取消|收回|作廢|改)[^，,。]{0,2}[，,])/, "")
  .replace(/^([^，,。；;]{2,12}?)(?:(?:那個|那條|那件|的事)?我(?:改變主意|想清楚|後悔)|(?:那個|那條|那件)(?:取消|收回|作廢))了?[，,]\s*(以後|往後)?(?=[^，,。]*(?:問我|先|直接|自動|不用|給我看|要我))/, "$2$1");

/* ------------------------------------------------------------------ 口氣：先問我，還是直接做 */

const ME = "(?:我們?|本人|老闆(?!娘))";
// 要他做的：看、同意、點頭…。「通知、提醒」不在這裡：不用通知我＝別吵我，不是「不用問我」
const NOD = "(?:問|說|講|確認|同意|認可|看|過目|檢查|批准|核准|允許|許可|答應|點頭|審核?|按|點(?!數)|報備|請示|商量|討論|決定|作主|做主|知道|挑|核對|把關|拍板|回覆|簽|放行|開口|發話)";
const ONCE = "(?:過了?|一下|一聲|一次|一眼|看看)*";
/** 要他本人點頭的說法：問我、給我看過、等我同意、經過我、我確認 */
const BY_ME = `(?:(?:問|請示|詢問|請教|徵詢|徵求)(?:過|一下|一聲)?${ME}(?!們?(?:的?客人|的?廠商))${ONCE}|(?:跟|向|找|給|讓|等到?|經過?|透過|得到|獲得|取得|徵得|由|請|叫|要|拿給|傳給|交給|留給|需要|麻煩)${ME}(?:先|再|來|去|自己|親自|本人|這邊|一個一個|一一)*${NOD}${ONCE}|${ME}(?:要|先|再|來|親自|自己|本人|都|有)*(?:確認|同意|點頭|批准|核准|看過|過目|審核?|把關|按過?|決定|說好|說可以|說ok|答應|允許|拍板)${ONCE}|(?:經過|通過|透過)${ME}(?!們?的)(?:這關|這邊)?|(?:停下來|停住|先停|都要?|要|先)等${ME}(?=$|再|才|來|回|，)|(?:先|都|要)+(?:提醒|通知|告知)${ME})`;
/** 跟他說一聲：要有「先、之前」才算先問 */
const TELL = `(?:(?:跟|向)${ME}(?:說|講|報備|報告|提)|(?:告訴|通知|知會|告知|叫|找|回報|報告|line|call|敲|密|私訊|打電話給|打給)${ME}|讓${ME}知道|報備|知會)(?:一下|一聲|過)*`;
/** 光說「問」，沒說問誰：後面接的不能是別人、別的詞（問客人、問題、訂單確認） */
const BARE = "(?:問|確認|請示|審核|過問)(?!客|顧|買家|會員|廠商|供應商|工廠|對方|大家|小|阿|題|卷|候|訂|單|庫|價|貨|尺|數|地|有|能|可|要|什|哪|誰|幾|多|[他她])(?:過|一下|一聲)*";
// 「不用、不要、別…」後面可以夾的字：不用每次都來問我
const EACH = "(?:再|先|又|都|還|每次|每一次|每件事?|每一件事?|每一?筆|每一?張|一直|老是|老|總是|一天到晚|什麼事?都?|事事|樣樣|凡事|特別|特地|另外|[跳彈冒蹦]出來|跑?來|去|一個一個|一一|動不動就?|常常|這樣|需要|有|要|得|經過)*";
const NEVER = "(?:不用|不要|不必|不需要?|不須要?|無須|無需|毋須|毋需|不再|沒必要|沒有必要|不想要?|不希望|免(?!費|運|稅|洗|治|得)|別|甭|省得|少(?=問|來|叫|煩)|停止|懶得)";
const HAND = "(?:按|付|匯|發|處理|做|決定|下單?|叫貨?|轉|退|刪|弄|回|寄|傳|看|挑|買|訂)";
/** 不用問我、不必經過我、別再叫我按了、不用跟我報備 */
const NO_NEED = `(?:${NEVER}${EACH}(?:${BY_ME}|(?:跟|向)${ME}(?:說|講|報備|提)(?:一聲|一下)?|告訴${ME}|讓${ME}知道|(?:等|經過|透過|找|煩|吵|管|理會?|顧慮)${ME}(?!們?的)(?:有沒有[^，]{0,4})?|報備|知會${ME}?|被(?:問|打擾|煩|吵)|停(?:下來|住)?(?:等${ME})?(?=$|了|，|直接)|(?:叫|要|讓|等)?${ME}(?:自己|親自|親手|動手|手動)(?:再|來|去)*${HAND}|${BARE})|跳過(?:${ME}|確認|同意|審核)(?:這關|這步)?)(?:了|啦|喔|啊)*`;
/** 不問我也可以、不經過我就直接 */
const UNASKED_OK = `(?:不(?:先)?(?:問|經過|等|給|讓)${ME}${NOD}?${ONCE}(?=就|也|直接|都|$)|(?:當作?|視為|算)(?:作|是)?${ME}(?:已經|都)*(?:答應|同意|點頭|准)了?|一路(?:做|跑)到(?:底|完)|${ME}(?:對[^，]{1,6})?(?:沒意見|沒差|都好|隨便|無所謂))`;
const DONT = "(?:不要|不能|不可以?|不准|不許|不得|不行|不應該?|禁止|嚴禁|請勿|切勿|勿|千萬別|別|避〇)";
const UNASKED = "(?:不|沒有?|未|還沒有?|尚未)(?:先|經過|得到|事先)*";
const STOP_IT = `(?:之前|以前|前|的話|的情況下?|時|就|都|一律|絕對|千萬|，)*(?:${DONT}|不(?=付|發|做|下|退|刪|傳|寄|匯))`;
/** 兩個「不」＝一定要問：不要不問我就發、沒問過我不准付款、我沒同意之前不要做 */
const MUST = `(?:${DONT}(?:再|在)?${UNASKED}(?:${BY_ME}|${BARE})(?:之前|以前|的情況下?|前|就)*|${UNASKED}(?:${BY_ME}|${ME}(?:的)?${NOD})${STOP_IT}|${ME}(?:還)?沒有?(?:說|點頭|同意|確認|看過?)(?:好|可以|ok)?${STOP_IT})`;
/** 做完再跟我說就好 */
const AFTERWARDS = `(?:(?:做|發|付|傳|寄|下|退|刪|弄|處理|買|訂|匯|叫|回)(?:文|款|單|貨|掉)?完了?(?:以後|之後)?(?:再|才)(?:${TELL}|給${ME}看)(?:就好|就行|就可以)?|先做了?再(?:說|講|報告?)(?:就好|就行)?)`;
/** 我自己來、我來付、手動 */
const MYSELF = `(?:${ME}(?:要|會|想)?(?:自己|親自|親手)(?:來)?(?:按|付|匯|發|處理|做|決定|下單?|叫貨?|轉|退|刪|弄|回|寄|傳|看|挑|買|訂)*|${ME}來(?:按|付|匯|發|處理|做|決定|下單?|叫貨?|轉|退|刪|弄|回|寄|傳|看|挑|買|訂)|由${ME}(?:來)?(?:按|付|匯|發|處理|做|決定|下單?|叫貨?)?|留給${ME}|手動|人工)`;
const FIRST = "(?:先|事先|事前|提前|一定要|務必|必須|得|都要|還是要|要|才)";
/** 先問我、給我看過、等我同意才… */
const NEED_ME = `(?:先|要|得|必須|需要|一定要?|務必|都|還是|記得|請|才|再|應該|最好|事先|事前|提前|麻煩|直接)*${BY_ME}|${FIRST}(?:來|要|先)*${TELL}|(?:之前|以前|前)(?:都|要|請|得|記得|麻煩|先|再|也)*${TELL}|(?:一定要?|還是要?|都要|都得|才要|才需要|要先|得先|必須先|才|先|要|得|都|需要|必須)${BARE}|(?:先|要|都|得|一律)*(?:擋下來?|攔下來?|卡住)(?:等我|再說)?`;
/** 直接、自動、你決定、交給你 */
const ALONE = "(?:直接(?![^，]{0,8}(?:給|告訴|通知|讓)(?:我|老闆|本人)(?!們?的)|跟|找|問|給我|傳給我|拿給我|交給我|告訴我|通知我|回報|打給我|line我|私訊我)|全自動化?|自動化|自動(?!回覆功能)|自己(?:去|來|就)?(?:決定|處理|作主|做主|搞定|判斷|看著辦|跑|執行|解決|發|付|匯|回|退|刪|下單|叫貨|訂|買|傳|寄|報(?![備告])|負責|完成|想辦法)|看著辦|自作主張|擅自|(?:隨便|亂)(?=[發傳寄付退刪下叫訂買匯])|隨便你|隨你(?!說)|(?:由|讓|聽|照)?(?:你|妳)們?(?:自己)?(?:全權|來)?(?:決定|作主|做主|處理就好|負責就好|說了算|看著辦|的意思|的就好)|全權|放手(?:去)?做|儘管(?:去)?|先斬後奏|(?:都|全部|通通)?交給(?:你|妳|bot|ai|調度員|機器人)們?(?:全權)?(?:去)?(?:處理|決定|做|辦|負責)?)";
const WILL = "(?:要|想|該)(發|傳|刪|退|付|叫|訂|買|回|做|報)(?:文|款|單|貨|價)?就(?:直接)?(?:發|傳|刪|退|付|叫|訂|買|回|做|報)";
const AGREE = `(?:(?:都|全部|一律|通通|統統|全都|全|整個|${ME})(?:都|幫我|替我|算我|直接)*(?:同意|可以|ok|沒問題|放行|批准|核准|准|答應|授權|照做)|授權(?:給?你|給?妳)?|放行|可以(?=直接|自己|自動))`;
/** 我看過了、我同意了：已經點頭了 */
const SEEN = `${ME}(?:已經|都|剛剛?)*(?:看|確認|同意|答應|點頭|授權|准許?|核准|批准|檢查|審核?|說)(?:過|好)?(?:可以|ok)?了(?!才|再|之後|以後|後|就|，?才|，?再|嗎)`;
const FLIP = "(?:除外|(?:是)?例外|不算(?!數)|不在此限|不包括|不包含|不含|不在內|不適用|照舊|照常|照原本的?|(?:跟|和)?(?:以前|原本|之前|原來)一樣|維持(?:原樣|現狀|不變))";

const TONES = [["auto", SEEN], ["ask", MUST], ["auto", AFTERWARDS], ["auto", NO_NEED], ["auto", UNASKED_OK], ["ask", MYSELF], ["ask", NEED_ME], ["alone", ALONE], ["auto", WILL], ["auto", AGREE], ["flip", FLIP]].map(([tone, re]) => [tone, new RegExp(re, "gi")]);
// 直接「做什麼」：後面那個動作跟著它，不是下一段的開頭
const DEED = /^(?:就|去|來|幫我|替我|可以|再|先)*(?:發文|貼文|po文|付款|付錢|匯款|匯錢|轉帳|刷卡|下單|下訂|叫貨|訂貨|進貨|補貨|採購|退款|退費|退錢|刪除|處理|執行|上架|下架|出貨|寄出|回覆|報價|通知|群發|po|[發貼傳寄回送報付匯轉繳刷結下叫訂買進補追退賠刪清丟做辦弄跑給])(?:掉|出去|過去|(?:給)?(?:客人|廠商|對方|他們?|她們?)|就好|就行|就可以|即可|完|好|了|啦)*/i;
// 直接、自動後面接的是別的動作（直接加到名單裡、自動把名單列給我、直接收下來）：在講怎麼做，不是在講要不要問
const OTHERWISE = /^(?:就|去|來|幫我|替我|再|先|都)*(?:把[^，]{0,12}?)?(?:加|套|用|改|標|放|寫|存|收(?!款)|列|更新|整理|算|抓|拿|抄|附|接|排|分類|貼上|寫上|換|記|歸|轉成|變|統計|計算|同步|備份|提醒|顯示|跳|開(?!始|放))/;
const DONE_THEN = /(?:後|完了?|好了?|了)(?:請|記得|也|要|再|就|都)*$/, JUST_TELL = /^(?!.*(?:先|問|看|確認|同意|點頭|批准|決定)).*(?:說|講|告訴|通知|回報|報告|報備|知道|line|叫)/i;
const MUST_RE = new RegExp(`^${MUST}$`, "i");
const TIME_AFTER = /^[^，]{0,4}?(?:之前|以前|前(?!面))/;

// 「傳給小美，我同意，直接傳」：自己一句的「我同意」是已經點頭；「我同意才／再／就…」是要等他點頭
const GAVE = new RegExp(`^${ME}(?:已經|都|也|完全|全部)*(?:同意|答應|准許?|批准|核准|授權)(?:了|啦|喔)*$`);
const SELF_DEED = /自己(?:去|來|就|再)*(發|付|匯|退|刪|下單|叫貨|回|寄|傳|訂|買|報)$/;
const takes = (tone) => tone.effect === "auto" && /直接|自動|可以|自己|先斬後奏|儘管/.test(tone.text);
/** 這一段裡的口氣，照出現的先後：{ at, end, effect, text } */
function tonesOf(t) {
  const out = [];
  for (let from = 0; from < t.length;) {
    let best = null;
    for (const [tone, re] of TONES) {
      re.lastIndex = from;
      const m = re.exec(t);
      if (m && m[0] && (!best || m.index < best.at)) best = { at: m.index, end: m.index + m[0].length, tone, text: m[0] };
    }
    if (!best) break;
    from = best.end;
    if (best.tone === "ask" && GAVE.test(best.text) && /(?:^|[，,。；;!！\s])$/.test(t.slice(0, best.at)) && /^[\s!！]*$/.test(t.slice(best.end))) best.tone = "auto";
    if (best.tone === "auto" && /[不沒別]$/.test(t.slice(0, best.at)) && /^(?:可以|同意|准|授權|放行)/.test(best.text)) { from = best.at + 2; continue; }      // 「不可以直接發」：看後面的「直接」
    if (best.tone === "ask" && DONE_THEN.test(t.slice(0, best.at)) && JUST_TELL.test(best.text)) continue;      // 「發完跟我說一聲」：做完再說，不是要先問
    if (best.tone !== "ask" && best.tone !== "flip" && TIME_AFTER.test(t.slice(best.end))) continue;      // 「直接發之前先問我」：前面那個是在講時間
    const other = best.tone === "alone" && /^(?:直接|自動|全自動)/.test(best.text) && OTHERWISE.exec(t.slice(best.end));
    if (other && !/(?:^|[^已要待未沒])(?:付|退|刪|發|傳|寄|匯|下單|叫貨)(?:掉|出去|款|給|就好|$)/.test(t.slice(best.end + other[0].length))) continue;
    const from0 = out.length ? out[out.length - 1].end : 0, held = best.tone === "alone" && negatedDirect(t.slice(from0));
    if (held) { const no = new RegExp(`${NOT_ALLOW}(?:再|你|妳|給我|這樣|隨便|都|就)*$`).exec(t.slice(from0, best.at)); if (no) best.at = from0 + no.index; }
    const by = SELF_DEED.exec(best.text);                  // 「不要自己下單」「不用我自己付款」：講的是下單、付款，不是全部
    if (by) { const n = /^(?:文|款|費|錢|貨|單|檔案?|圖|給?客人|給?廠商)/.exec(t.slice(best.end))?.[0] || ""; best.did = by[1] + n; best.end += n.length; from = best.end; }
    if (best.tone === "auto" && /就(?:直接)?.$/.test(best.text) && new RegExp(`^${WILL}$`).test(best.text)) best.did = best.text.slice(-1);
    out.push({ ...best, effect: best.tone === "alone" ? (held ? "ask" : "auto") : best.tone });
  }
  return out;
}

/* ------------------------------------------------------------------ 沒有意思的字 */

const STANDS = "以後|往後|今後|從?現在起|從?今天起|從?現在開始|從?今天開始|即日起|之後|每次|只要是?|凡是|永遠|一律|一概|固定";
const EVERY_WORD = "全部|全都|通通|統統|所有|一切|什麼|任何|每一?[件項樣個筆張次]|整個|大小|事情|事|工作|任務|東西|步驟|項目|動作|交代|交待|吩咐|完全";
const SMALL_WORD = "一[次遍]|照(?:我|你|妳)?(?:說|講|交代|吩咐)的?|就?對了|不管|無論|不論|多少錢?|金額|要多少|不要|不能|不可以|不准|別|你們?|妳們?|bot|ai們?|機器人|調度[台員]|系統|我們?|本人|老闆|都|就|也|還是|還|要|會|可以|能|得|該|應該|必須|一定|務必|請|麻煩|拜託|幫忙?|替|把|將|跟|向|和|與|及|或者?|對|給|用|在|去|來|做|弄|處理|執行|辦|搞定|好了?|完了?|了|的|地|吧|啦|囉|喔|哦|啊|呢|嗎|嘛|耶|唷|這些|這種|這類|這樣|這個|那些|那種|那類|那樣|之類|等等|等|類|有關|相關|關於|牽涉到?|涉及|算是?|是|有|如果|要是|假如|的話|的時候|時候|時|只|才|再|先|後|之前|前|同樣|直接|自動|自己|現在|開始|起|另外|其他|其餘|其它|剩下|別的|部分|方面|那邊|這邊|那塊|這塊|全|個|件|種|項|些|想要?|需要|被|讓|由|叫|反正|總之|基本上|原則上|通常|不用|不必|問|確認|同意|記住|記得|然後|以外|之外|外|直到|為止|沒問題|放心";
const FILLER = new RegExp(`${STANDS}|${EVERY_WORD}|${SMALL_WORD}|[\\s，,、。.!！；;：:～~「」『』·]`, "gi");
/** 拿掉沒有意思的字之後剩下的 */
export const plainWords = (text) => veil(text).replace(/〇{3,}/g, " ").replace(FILLER, " ").replace(/\s+/g, " ").trim();
/** 是不是在講「全部」：拿掉沒有意思的字，什麼都不剩 */
const isAll = (what) => !plainWords(what);

/* ------------------------------------------------------------------ 一段一段 */

const LINK = /不但|不只是?|其他人|(但是|但|不過(?!問)|可是|然而|除了|除非|扣掉|撇開|只有|唯有|唯獨|其他的?|其餘的?|其它的?|剩下的?|至於)/g;
// 「付款，我同意，才付」：中間的逗號拿掉，才看得出是要等他點頭
const NOD_THEN = new RegExp(`(${ME}(?:先|也|都|自己|親自|本人)*(?:同意|答應|准許?|批准|核准|授權|點頭|確認|看過|說好|說可以)(?:過|了)*)[，,\\s]+(?=才|再|就|之後|以後才|後|然後|的話)`, "g");
const LEAD = /^(?:呃|嗯+|欸|啊|喔|那個|這個(?=付|發|退|刪|群)|就是|其實|想想|改成|但是|但|不過|可是|然而|而且|而|並且|然後|還有|另外|至於|那麼?|嗯|欸|對了|請?記住|請?記得|我說|我的意思是|也就是說?|就是說?|不然|否則|反正)+/;
const chunksOf = (text) => String(text || "").replace(NOD_THEN, "$1").replace(/^[^]*(?:不對(?!帳)|我是說|更正|[說講]錯了?|算了)[，,。\s]*(?=\S)/, "").replace(/(\d)[,，](?=\d{3}(?!\d))/g, "$1").replace(/(\d)\.(?=\d)/g, "$1·")      // 12,000、1.5 先收好
  .replace(/([\u3400-\u9fff])[ \t\u3000]+(?=[\u3400-\u9fff])/g, "$1，")                                                 // 中文字中間的空格當逗號；英文、數字旁邊的不是
  .replace(LINK, (m, cut, at) => (cut && at ? "，" + m : m)).split(/[，,。.；;！!？?\n、：:（）()「」『』]+/).map((x) => x.trim()).filter(Boolean);

const EXCEPT = /^(?:除了|除非|扣掉|撇開|排除)/, ONLY = /^(?:就)?(?:只有|唯有|唯獨|僅有?|只(?=[^要是能想會]))/;
const OTHERS = /^(?:其他|其餘|其它|剩下|別的)/;
// 「除了付款以外都不用問我」：到「以外、都、其他」為止是例外，後面是其他的事
const BEYOND = /^(.*?)(?:(?:以外|之外|外)(?:的)?|(?=其他|其餘|其它|剩下|都|全部|全都|通通|統統|一律|所有|什麼都|每件))(.*)$/;
// 遇到問題的時候：「有問題再問我」是平常不用問，「有問題先問我」是卡住怎麼辦
const TROUBLE = /有(?:什麼|任何)?(?:問題|狀況|疑問|事)|(?:不|沒辦法|無法)(?:太)?(?:確定|清楚|知道|懂|會|能)|搞不定|卡住|出錯|沒把握|拿不定|真的不行|做不[到了下]/;
const REFER = /^(沒有?超過|沒到|不到|未滿|低於|少於|不超過|以下|以內|之內|超過|以上|高於|多於|達到|滿)(?:這個(?:數字|金額|數))?(?:的話|的時候|的|就|都|時|也)*$/;
// 沒說哪些事，但聽得出是在講全部：第一段說「以後、都」就算；接在別段後面的，要說「全部、什麼」才算（「發文直接發，都不用問我」只是發文）
const GENERAL = new RegExp(`${STANDS}|全部|全都|通通|統統|所有|一切|什麼|任何|每一?[件項樣個]|整個|完全|都|其他|其餘|剩下|自動執行|自動化`), EVERYTHING = /全部|全都|通通|統統|所有|一切|什麼|任何|每一?[件項樣]|完全|其他|其餘|剩下|自動執行|自動化/;
const opp = (e) => (e === "ask" ? "auto" : "ask");
const solid = (x) => !!plainWords(x);

/* 反問和抱怨，照意思讀回正常的話：
     刪檔不是跟你說要先問我嗎 → 刪檔要先問我｜發文不是叫你直接發嗎 → 發文直接發｜怎麼沒問我就退款了 → 退款要先問我
     發文都直接發你怎麼還在問 → 發文都直接發｜報價問那麼多次幹嘛 → 報價不用問我｜沒有什麼事是需要問我的 → 都不用問我
   「誰說、我沒說、我有說…嗎、難道…嗎」後面那句，意思剛好相反 */
const TOLD_YOU = /^(.*?)不是(?:跟你|叫你|有|早就?|已經|就)*(?:說|講|交代|叫你)?(?:過|好|你|了)*(.+?)(?:了)?嗎$/, OLD = /我(?:上次|之前|昨天|剛剛|早上|早就|已經|有)*(?:就)?(?:跟你)?(?:說|講)?(?:過)?$/;
const NEVER_SAID = /^(.*?)(?:誰|哪有人?|沒有?人|我(?:又|可|都|根本|從來|並)*(?:沒有?|哪有))(?:跟你)?(?:說|講|叫你|准你?|答應)過?(.+?)(?:的|了|啊|喔)*$/, DID_I = /^(.*?)我(?:有|哪有)(?:跟你)?(?:說|講)過?(.+?)嗎$/, REALLY = /^(.*?)難道(?:說)?連?(.+?)嗎$/;
const NO_ASK_DONE = /^(.*?)(?:怎麼|為什麼|幹嘛|幹麼|誰(?:准|叫)你?)(?:都|又|就)*(?:沒有?|不)(?:先)?(?:問|經過|跟|給|讓)我[^，]*?就(.+?)(?:了|啊|呢|喔)*$/;
const WHY_ASK = /(?:你|妳)?(?:怎麼|為什麼|幹嘛|幹麼)(?:還|一直|又|老是|都)*(?:在)?(?:一直)?(?:問|來問|跑來問)(?:我)?(?:啊|呢|了)*$/, MANY = /(?:一直|老是)?問(?:我)?(?:那麼|這麼)多(?:次|遍)?(?:幹嘛|幹麼|做什麼|要幹嘛)?$/, NOTHING_TO = /沒有?(?:什麼|任何|一件)(?:事情?|東西)?(?:是)?(?:都|還)*(?:需要|要|得|用)(?:來)?(?:先)?(?:問|經過)我?的?/;
const turn = (parts) => parts.map(({ pre, post, ...p }) => ({ ...p, effect: opp(p.effect), tone: "" }));
/** 一小句反問、抱怨讀成正常的話；不是反問的回傳 null。without：整句只有抱怨，沒有講哪一種事 */
function plainly(c) {
  let m;
  if (NOTHING_TO.test(c)) return { text: c.replace(NOTHING_TO, "都不用問我") };
  if ((m = NEVER_SAID.exec(c)) || (m = DID_I.exec(c)) || (m = REALLY.exec(c))) return { text: `${m[1]}${m[2]}`, flip: true };
  if ((m = TOLD_YOU.exec(c))) return { text: `${m[1].replace(OLD, "")}${m[2]}` };
  if ((m = NO_ASK_DONE.exec(c))) return { text: `${m[1]}${m[2]}要先問我` };
  if (WHY_ASK.test(c) || MANY.test(c)) { const rest = c.replace(WHY_ASK, "").replace(MANY, "").replace(/^我(?:都)?(?:說|講)(?:過)?/, ""); return { text: !solid(rest) ? "" : partsOf(rest).length ? rest : `${rest}不用問我`, fuss: true }; }
  return null;
}
function scoldOf(plain) {
  const cs = plain.split(/[，,。.！!？?；;\n]+/).map((x) => x.trim()).filter(Boolean), read = cs.map(plainly);
  if (!read.some(Boolean)) return null;
  const out = [], rest = [];
  for (const [i, r] of read.entries()) {
    if (!r) rest.push(cs[i]);
    else if (r.flip) { const got = partsOf(r.text); if (got.length) out.push(...turn(got)); else rest.push(r.text); } else if (r.text) rest.push(r.text);
  }
  const more = rest.length ? partsOf(rest.join("，")) : [];
  // 「難道連發文都要我點頭嗎，直接發啦」：後面那句沒說是什麼事，講的就是前面那件
  const all = [...out, ...(out.length ? more.filter((p) => !p.all && solid(p.what)) : more)];
  if (!all.length && read.some((r) => r?.fuss)) all.push({ effect: "auto", what: "", did: "", tone: "不用問我", all: true });      // 「怎麼一直問我」
  return all.length ? all.map((p) => ({ ...p, scold: true })) : null;
}
/**
 * 把一句話切成一段一段。沒有在講「要不要問」的回傳空的。
 * 「只有、除了、其他、才問我」都攤開來講明白：「只有發文可以直接做」→ 全部先問、發文直接做。
 */
export function askParts(text) {
  const plain = veil(mend(text)).replace(TOLD, "$1〇").replace(/\s*(line|call|ok)\s*(?=我|本人|老闆|了)/gi, "$1")
    // 「不要每次群發都等我」「不用每刪一個檔案就來問我」：說的是群發、刪檔案不用問我
    .replace(EACH_TIME, (m, what) => `${what}不用問我`);
  const no = REFUSED.exec(plain), got = no ? turn(partsOf(plain.slice(0, no.index))).filter((p) => p.effect === "ask") : null;
  return got?.length ? got.map((p) => ({ ...p, scold: true })) : scoldOf(plain) || partsOf(plain);
}
const REFUSED = /[，,。；;]\s*(?:但是?|可是|不過)?\s*我(?:說|覺得|認為)?\s*(?:不行|不可以|不准|不同意|不答應|不要|不好)[^，,。]{0,3}$/;
const EACH_TIME = new RegExp(`${NEVER}(?:再)?每(?:次|一次)?((?!都|就)[^，,。；;]{1,9}?)(?:都|就)(?:要|得|跑?來|先|再)*(?:${BY_ME}|等${ME}(?!們?的))`, "g");
// 「我這個月都在韓國沒空回」：說他自己怎麼了，不是在講哪一種事。有說「的時候、的話」的是條件，要留著
const MY_DAY = /^(?:因為|最近|這(?:陣子|幾天|個月|週|禮拜)|今天|明天|反正|這樣)*我(?!們?的|要|想|覺得|同意)[^，]*$/, WHENEVER = /的時候|時$|期間|的話|如果|要是/;
function partsOf(text) {
  const said = [];
  let held = [], mark = "";                                // 還沒遇到口氣的字：先留著，接到下一段
  const add = (p) => { said.push(p); held = []; mark = ""; };
  for (const chunk of chunksOf(text)) {
    let t = chunk.replace(LEAD, "");
    if (!t) continue;
    if (EXCEPT.test(t)) { mark = "except"; t = t.replace(EXCEPT, ""); } else if (ONLY.test(t)) { mark = "only"; t = t.replace(ONLY, ""); }
    const tones = tonesOf(t);
    if (!tones.length) {
      const last = said[said.length - 1], end = t.length < 14 && !/^(?:把|請|幫|標|附|用)/.test(t) && /(?:(?:就|也|還是|都|才)(不|能|行|得)|(?:就|也|還是|都|才)?(不行|不可以|不能|不准|不要|不同意|可以|ok|要|不用|不必|免))了?$/i.exec(t);
      // 「…，群發不行」「…，叫貨要」「只有發文可以」：省略了後半句，照前面那句補完
      if (end && (last || mark === "only") && (solid(t.slice(0, end.index)) || OTHERS.test(t))) {
        const w = (end[1] || end[2]).toLowerCase(), yes = /^(?:可以|能|行|ok|不用|不必|免)$/.test(w);
        if (!last || last.effect !== (yes ? "auto" : "ask") || mark) { add({ mark, effect: yes ? "auto" : "ask", what: [...held, t.slice(0, end.index)].join("、"), did: "", tone: w }); continue; }
      }
      if (last && !held.length && !mark && /^(?:再|才|就|直到)/.test(t)) { last.tail = `${last.tail || ""}${t}`; continue; }      // 「先問我，再付款」
      if (!mark && MY_DAY.test(t) && !WHENEVER.test(t)) continue;
      held.push(t);
      continue;
    }
    let at = 0, cur = null;
    for (const tone of tones) {
      const before = t.slice(at, tone.at);
      if (cur && !solid(before)) {                         // 中間沒有別的事：「不用問我直接發」是同一個意思，「先問我再直接發」還是先問
        at = tone.end;
        if (tone.did && cur.effect === "ask") cur.what = [cur.what, tone.did].filter(Boolean).join("、"); else if (tone.did && tone.effect === "auto") cur.did += tone.did;
        if (tone.effect === cur.effect) { cur.tone += tone.text; const d = takes(tone) && DEED.exec(t.slice(at)); if (d) { cur.did += d[0]; at += d[0].length; } }
        continue;
      }
      cur = { mark, effect: tone.effect, what: [...held, before, tone.effect === "ask" && tone.did].filter(Boolean).join("、"), did: (tone.effect !== "ask" && tone.did) || "", tone: tone.text, lead: solid([...held, before].join("")) || (tone.effect === "ask" && MUST_RE.test(tone.text)), pre: [...held, before].filter(Boolean).join("、"), post: "", near: before };
      add(cur);
      at = tone.end;
      const d = takes(tone) && DEED.exec(t.slice(at));
      if (d) { cur.did = d[0]; at += d[0].length; }
    }
    cur.tail = t.slice(at);
  }
  if (!said.length) return [];
  if (held.length) add({ mark: mark || "more", effect: "", what: held.join("、"), did: "", tone: "" });      // 講到一半：「…，除了付款」

  // 每一段在講哪些事；是不是全部
  let lim = null;                                          // 最近一次說的上限、下限：{ limit, what }
  for (const p of said) {
    if (p.tail && solid(p.tail)) { p.what = [p.what, p.tail.replace(/^(?:再|才|就)+/, "")].filter(Boolean).join(" "); p.post = p.tail; }
    // 「超過五千要問我，不到的直接付」：「不到的」是照前面那個數字
    const again = REFER.exec(p.what.replace(/^(?:以後|往後|今後|如果|要是|其他|、)+/, ""));
    if (again && lim) { const max = !/^(?:超過|以上|高於|多於|達到|滿)/.test(again[1]); p.what = lim.what.replace(lim.limit.text, limitWords(max === (lim.limit.op === "max") ? lim.limit : flipLimit(lim.limit))); }
    const limit = limitIn(p.what);
    if (limit && limit.n != null) lim = { limit, what: p.what };
    p.others = OTHERS.test(p.what);
    p.whole = isAll(p.what) && (!p.did || isAll(p.did));
    // 「超過三千才問我」「有問題再問我就好」「只要付款問我就好」：其他的時候都不用問
    if (p.effect === "auto" && !p.mark && /才(?:可以|能)?$/.test(p.what)) { p.mark = "only"; p.what = p.what.replace(/才(?:可以|能)?$/, ""); }
    if (p.effect === "ask" && !p.mark && (/才(?:需要|要|來|去|再)*(?:問|找|跟|給|讓|叫|通知|告訴|經過|等|確認)/.test(p.tone) || (/再/.test(p.tone) && TROUBLE.test(p.what))
      || (/就(?:好|行|可以|夠)/.test(p.tail || "") && /再|只/.test(p.tone + p.what)))) p.mark = "only";
  }
  // 「發文直接發，不用問我」「不用問我，發文直接發」：沒說是哪些事的那段，講的是旁邊那一件，不是全部。兩段說的相反（先給我看，沒問題就直接發）就是要先問
  for (let i = 0; i < said.length; i++) {
    const p = said[i], near = said[i - 1] || said[i + 1];
    if (!near || p.mark || p.effect === "flip" || !p.effect || solid(p.what) || (i ? EVERYTHING : GENERAL).test(p.what + p.tone + p.did) || (isAll(near.what) && !near.did)) continue;
    if (near.effect === "flip") { near.effect = p.effect; near.tone = p.tone; near.did = near.did || p.did; }
    else if (near.effect !== p.effect) near.effect = "ask";
    else if (!near.did) near.did = p.did;
    said.splice(i--, 1);
  }
  const out = [];
  let tone = "", mood = "", lead = true, ends = null;
  const put = (effect, what, did = "", more = {}) => out.push({ lead, effect, what: what.replace(/^[、\s]+|[、\s]+$/g, ""), did, tone: more.odd || more.all || effect !== mood ? "" : tone, ...(ends && effect === mood && !more.odd && !more.all ? ends : null), ...more });
  const wide = (p) => (p.whole || p.others) && p.effect && p.effect !== "flip" && !p.mark;
  for (const [i, p] of said.entries()) {
    tone = p.tone; mood = p.effect; ends = p.mark || p.pre == null ? null : { pre: p.pre, post: p.post || "", near: p.near }; lead = p.lead !== false || /^(?:再|才)/.test(p.tail || "");
    const other = said.find((q) => q !== p && wide(q)), prev = said.slice(0, i).reverse().find((q) => q.effect && q.effect !== "flip"), next = said.slice(i + 1).find((q) => q.effect && q.effect !== "flip");
    const base = (other || prev || next)?.effect;
    if (p.effect === "flip" || !p.effect) {                // 付款除外｜…，除了付款｜…，只有付款
      if (p.mark === "more" && !p.effect) continue;        // 只是多說一句，沒有說要不要問
      if (base || p.effect === "flip") put(base ? opp(base) : "ask", p.what, "", { odd: true });
      continue;
    }
    if (p.effect === "ask" && TROUBLE.test(p.what) && !p.whole && !solid(p.what.replace(TROUBLE, ""))) {      // 卡住怎麼辦，不是哪一種事
      if (p.mark === "only" && !other) put("auto", "", "", { all: true });
      continue;
    }
    if (p.mark === "except") {
      const m = BEYOND.exec(p.what), x = m ? m[1] : p.what, rest = m ? m[2] : "";
      if (!solid(x)) { put(p.effect, p.what, p.did, { all: p.whole }); continue; }
      if (other && other.effect !== p.effect && !m) { put(p.effect, x, p.did, { odd: true }); continue; }      // 「除了付款要先問我，其他都直接做」
      if (/也|還(?!是)/.test(rest) && !m) { put(p.effect, p.what, p.did); continue; }
      put(opp(p.effect), x, "", { odd: true });
      put(p.effect, rest, p.did, { all: isAll(rest) && (!p.did || isAll(p.did)) });
      continue;
    }
    if (p.mark === "only") {
      put(p.effect, p.what, p.did, { odd: !!other });
      if (other || p.whole || said.some((x) => x !== p && x.effect === opp(p.effect) && !x.mark)) continue;      // 「叫貨不用問，退款才要問」：只講這兩種
      const limit = limitIn(p.what), rest = limit && p.what.replace(limit.text, "");
      // 「超過三千才問我」：三千以下的付款不用問。沒有說刪檔、群發也可以
      if (limit) { if (limit.n != null) put(opp(p.effect), `${limitWords(flipLimit(limit))}${solid(rest) ? rest : limit.unit === "元" || !limit.unit ? "的付款" : "的"}`, p.did); } else put(opp(p.effect), "", "", { all: true });
      continue;
    }
    put(p.effect, p.what, p.did, { all: p.whole, tone });
  }
  // 「全部」只留一個（後說的算），放最前面；其他的照說的先後
  const all = out.filter((p) => p.all).pop();
  return [...(all ? [all] : []), ...out.filter((p) => !p.all)];
}

/* ------------------------------------------------------------------ 數字：多少錢、幾件、幾個人 */

const DIGIT = { 零: 0, 〇: 0, 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }, TIMES = { 十: 10, 百: 100, 千: 1e3, k: 1e3, 萬: 1e4 };
/** 「三千五」「1.5 萬」「兩萬二」「12,000」→ 數字 */
export function toNumber(word) {
  const s = String(word).toLowerCase().replace(/[,，\s]/g, "").replace(/·/g, ".");
  let total = 0, part = 0, num = null, unit = 1, zero = false;
  for (const m of s.matchAll(/\d+(?:\.\d+)?|[^\d.]/g)) {
    const w = m[0];
    if (/^\d/.test(w)) { num = Number(w); continue; }
    if (w in DIGIT) { num = DIGIT[w]; zero = w === "零" || w === "〇"; continue; }
    if (!(w in TIMES)) return NaN;
    unit = TIMES[w];
    if (unit === 1e4) { total += (part + (num ?? (part ? 0 : 1))) * 1e4; part = 0; } else part += (num ?? 1) * unit;
    num = null; zero = false;
  }
  if (num != null && unit >= 100 && num < 10 && !zero) num *= unit / 10;      // 三千五＝3500、兩萬二＝22000
  return total + part + (num || 0);
}
const N = "(?:\\d[\\d,]*(?:[.·]\\d+)?|[一二兩三四五六七八九十百千萬])(?:\\s*[零〇一二兩三四五六七八九十百千萬]|[kK](?![a-z]))*";
const COIN = "元|塊錢|塊|圓|台幣", THINGS = "件|個(?!月|小時|鐘頭|禮拜|星期|人|客|會員)|組|箱|份|雙|條|支|包(?!裹)|盒|打(?!折)|張|隻|套|頂|瓶|袋|款", HEADS = "人|位|個人|個客人|個會員";
const NOT_SUM = "(?!\\s*(?:天|日|點|分|小時|鐘頭|週|周|個月|月|號|年|歲|%|樓|次|折|成|秒|代|色|[-/:：]\\s*\\d))";
const UNIT = `(?:\\s*(?:${HEADS}|${COIN}|${THINGS}))?`;
const NT = "(?:NT\\$?|\\$|新?台幣)?\\s*";
const unitOf = (text) => { const u = text.replace(new RegExp(`^.*?${N}`, "i"), "").trim(); return new RegExp(`^(?:${HEADS})`).test(u) ? "人" : new RegExp(`^(?:${COIN})`).test(u) || /NT|\$|台幣/i.test(text) ? "元" : new RegExp(`^(?:${THINGS})`).test(u) ? "件" : ""; };
const LIMITS = [
  ["max", new RegExp(`(?:不到|未滿|不滿|低於|少於|小於|不超過|沒有?超過|不大於|不高於|最多|至多)\\s*(${NT}${N}${NOT_SUM}${UNIT})(?:以下|以內|之內|內)?`, "i")],
  ["max", new RegExp(`(${NT}${N}${NOT_SUM}${UNIT})\\s*(?:以下|以內|之內|內(?!搭|容|衣|褲)|之下)`, "i")],
  ["min", new RegExp(`(?:超過|高於|大於|多於|超出|破|滿|達到?|至少|不低於|不少於)\\s*(${NT}${N}${NOT_SUM}${UNIT})(?:以上)?`, "i")],
  ["min", new RegExp(`(${NT}${N}${NOT_SUM}${UNIT})\\s*(?:以上|起跳|起(?!來|司)|之上)`, "i")],
];
/** 一段話裡的上限、下限。只說「大筆、大單、小額」，沒說多少的：n 是 null */
export function limitIn(text) {
  const t = String(text || "").replace(/(\d)[,，](?=\d{3}(?!\d))/g, "$1");
  for (const [op, re] of LIMITS) {
    const m = re.exec(t), n = m ? toNumber(m[1].replace(new RegExp(NT, "i"), "").match(new RegExp(N, "i"))[0]) : NaN;
    if (n > 0) return { op, n, unit: unitOf(m[1]), text: m[0], eq: op === "max" ? !/^(?:不到|未滿|不滿|低於|少於|小於)/.test(m[0]) || /以下|以內/.test(m[0]) : /以上|起|滿|達|至少|不低於|不少於|之上/.test(m[0]) };
  }
  const big = /大(?:筆|額|單|金額|量|宗)(?:的)?|金額(?:比較|太|很)?(?:大|高)(?:的)?|(?:太|很|比較)貴的?|高(?:單)?價的?/.exec(t), small = /小(?:筆|額|單|金額|錢)(?:的)?|金額(?:比較|很)?(?:小|低)(?:的)?|(?:便宜|零星)的?/.exec(t), over = /超過(?:的話|的)?$|超過(?:的話|的)?(?=[要先就才都再])/.exec(t);
  return big || small || over ? { op: small ? "max" : "min", n: null, unit: "", text: (big || small || over)[0], same: !!over && !big && !small } : null;
}
const words4 = (x, n) => (x.op === "max" ? (x.eq ? `${n}以下` : `不到${n}`) : x.eq ? `${n}以上` : `超過${n}`);
/** 「三千元以下」→「3000元以下」（給程式再讀一次用的）；flipLimit：反過來，超過三千元 */
const limitWords = (x) => (x.n == null ? x.text : words4(x, `${x.n}${x.unit || "元"}`));
const flipLimit = (x) => ({ ...x, op: x.op === "max" ? "min" : "max", eq: !x.eq });
/** 畫面上怎麼寫：3,000 元以下 */
export const limitText = (x) => (x.n == null ? x.text.replace(/的$/, "") : words4(x, ` ${x.n.toLocaleString("en-US")} ${x.unit || "元"}`).trim());

const FOREIGN = /日幣|日圓|日元|円|韓元|韓幣|韓圜|人民幣|rmb|美金|美元|usd|jpy|krw|歐元|¥|￥|€|₩/i;
const EACH_ONE = new RegExp(`(?:每|各)(?:一|[件個組箱份雙條支包盒打張隻套頂瓶袋款期月次人位]|\\s*${NT}\\d)|單價|一(?:${THINGS})\\s*${NT}\\d|\\/\\s*(?:${THINGS})`, "i");
const PAYABLE = /房租|租金|運費|水電費?|電費|水費|電話費|網路費|薪水|薪資|工資|獎金|廣告費|保險|月租|年費|月費|稅|倉租|手續費|貨款|尾款|訂金|定金|頭款|餘款|包材|車資|卡費/g;
/** 這件事總共多少（元、件、人）。講不清楚的（外幣、一個多少錢、有一筆沒說多少）回傳 null */
export function sumIn(text, unit = "元") {
  const t = String(text || "").replace(/(\d)[,，](?=\d{3}(?!\d))/g, "$1").replace(/[a-z]+[-_]?\d[\w-]*/gi, (m) => (/^nt/i.test(m) ? m : " "));      // A20231、X12：是編號
  const found = [...t.matchAll(new RegExp(`${NT}${N}${NOT_SUM}${UNIT}`, "gi"))].map((m) => ({ unit: unitOf(m[0]), n: toNumber(m[0].replace(new RegExp(NT, "gi"), "").match(new RegExp(N, "i"))[0]), text: m[0] })).filter((x) => x.n > 0);
  if (unit !== "元") { const got = found.filter((x) => x.unit === unit); return got.length ? got.reduce((n, x) => n + x.n, 0) : null; }
  if (FOREIGN.test(t)) return null;
  // 「一個、二月」的一、二不是錢：沒有單位的中文小數字不算
  const money = found.filter((x) => x.unit === "元" || (!x.unit && (x.n >= 10 || /\d/.test(x.text)))), things = found.some((x) => x.unit === "件" && x.n > 1);
  if (!money.length || EACH_ONE.test(t)) return null;
  if (things && !/總共|一共|共|合計|總額|總價|加起來|全部/.test(t)) return null;
  if (new Set(t.match(PAYABLE) || []).size > money.length) return null;
  return money.reduce((n, x) => n + x.n, 0);
}
/** 這件事符不符合這個上限、下限：true 符合｜false 不符合｜null 看不出來 */
export function within(limit, text) {
  if (limit.n == null) return String(text).includes(limit.text.replace(/的$/, "")) ? true : (limit.op === "min" ? /小(?:單|筆|額)/ : /大(?:單|筆|額)/).test(text) ? false : null;
  const n = sumIn(text, limit.unit || "元");
  return n == null ? null : limit.op === "max" ? n < limit.n || (limit.eq && n === limit.n) : n > limit.n || (limit.eq && n === limit.n);
}

/**
 * 這半句是順便在問我（「昨天的貼文在哪」「文案好了沒」）：跟在規矩、要記的事後面說的，要拆開來，不是規矩的一部分。
 * before＝前面那半句：「出貨前先看，款項到了沒」是在講要看什麼，不算。別人問的、要怎麼回答的也不算。
 */
export const asksMe = (text, before = "") => /(?:[在放]哪[裡兒邊]?|哪裡|(?:好|完|做|寫|發|寄|到)了?(?:沒有?|嗎)|到哪了?|幾點了?|怎麼樣了?)[啊呢\s?？]*$/.test(text) && [...String(text)].length <= 18
  && !/[問說講回]|告訴|如果|要是|的話|以後|每次/.test(text) && !/(?:看|確認|檢查|問|查|對|注意|看看|知道)\s*$/.test(before);

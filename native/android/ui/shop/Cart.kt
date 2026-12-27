package tw.zoare.mall

import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject
import tw.zoare.mall.brain.*

/** 購物車：離下單還差多少 → 訂購單（照湊單組分）→ 合計。批發、代購、女裝各是一張單，一次看一張 */
@Composable fun CartView() {
    val shell = LocalShell.current; var line by remember { mutableStateOf("") }                       // 要看哪一張單；空的就讓大腦決定
    val parcel = shell.parcel["cart"]; LaunchedEffect(parcel) { if (parcel != null) { shell.parcel.remove("cart"); line = parcel.str("line") ?: "" } }
    Load<CartPage>("cart", argsOf("line" to line)) { m -> val c = m.full; if (c != null) CartBody(c, m.unseen) { line = it } else EmptyCart(m) }
}
@Composable private fun HowTo() { val shell = LocalShell.current; RoundIcon("help", "怎麼買") { shell.go("help") } }
/** 空的：兩條出路，下面放大家最近在買的 */
@Composable private fun EmptyCart(m: CartPage) { val shell = LocalShell.current
    Paged("購物車", m.pg, m.empty?.title, root = true, start = { Logo(84.dp, Modifier.padding(start = 8.dp)) }, end = { HowTo() }, top = {
        T(m.empty?.text ?: "", tWord.medium.loose(1.55), mod = Modifier.padding(top = 10.dp)); m.unseen?.let { Unseen(it) }
        H(20, Modifier.padding(top = 18.dp)) { Btn("去逛逛", Kind.INK, tall = true) { shell.toTab("browse") }; UnderLink("看我的訂單") { shell.go("orders") } }
    }) { m.hot?.takeIf { it.isNotEmpty() }?.let { V(16) { Head("大家最近在買", "點進去看一次要買幾個"); WareGrid(it, "cart") } } }
}
/** 有幾樣商品還沒載入：說清楚東西還在 */
@Composable private fun Unseen(text: String) = NoteBox(text, "alert", Paper.copy(alpha = 0.7f), Modifier.padding(top = 14.dp))
/** 圖示＋一句話的一塊底色 */
@Composable fun NoteBox(text: String, icon: String? = null, fill: Color = Shelf, mod: Modifier = Modifier, bold: Boolean = true) = Row(mod.fillMaxWidth().round(fill, 10).padding(horizontal = 14.dp, vertical = 12.dp), Arrangement.spacedBy(9.dp)) { if (icon != null) Ico(icon, 18, mod = Modifier.padding(top = 1.dp)); T(text, (if (bold) tNote.semi else tNote.medium).loose(1.5), mod = Modifier.weight(1f)) }

@Composable private fun CartBody(c: Cart, unseen: String?, zone: (String) -> Unit) {
    val shell = LocalShell.current; val page = rememberPage(); val scope = rememberCoroutineScope(); var panel by remember { mutableStateOf("") }; val go = buzz()
    Paged("購物車", c.line, root = true, state = page, start = { Logo(84.dp, Modifier.padding(start = 8.dp)) }, end = { HowTo() }, float = true, dock = {
        // 還沒到門檻：這一顆就是「再挑幾件」，帶他去挑；到了才是「去結帳」
        FloatBar({
            if (c.ok) T("合計・不含運費", tTiny.semi, Ink2, max = 1) else H(5) { Dot("alert", 14, StampRed); T(c.why ?: "", tTiny.bold, StampRed, max = 1, shrink = 0.75f) }
            Roll(c.total, fat(25), text = nt(c.total))
        }) { Btn(c.hero.more ?: "去結帳", Kind.INK, Modifier.widthIn(min = if (slimmer) 140.dp else 158.dp), tall = true, tail = "arrow-r") {
            if (c.ok) shell.go("checkout", argsOf("line" to c.line)) else if (c.hero.moreId != null) shell.go("wproduct", argsOf("id" to c.hero.moreId)) else if (c.hero.more != null) shell.toTab("browse", argsOf("line" to c.line, "cat" to c.hero.moreCat))
            else { go(HapticFeedbackType.Reject); shell.say(c.why ?: "這張單還不能送出", "alert"); scope.launch { page.jump(c.spot ?: "hero") } }
        } }
    }, top = {
        T(c.sub, tName.medium, Ink3, Modifier.padding(top = 2.dp)); unseen?.let { Unseen(it) }
        if (c.lines.size > 1) Seg(c.lines.map { SegOne(it.id, it.name, n = it.n) }, c.line, Paper.copy(alpha = 0.55f), Modifier.padding(top = 16.dp), zone)
        HeroBox(c.hero, Modifier.padding(top = 10.dp).spot("hero")) { panel = "rules" }
    }) {
        Part("訂購單", c.count, gap = 16.dp) { Column(Modifier.fillMaxWidth()) { for (g in c.groups) key(g.id) { GroupBox(g) }; Sums(c) { panel = "ship" } } }
        c.up?.let { UpTicket(it) }
    }
    when (panel) { "rules" -> RulesSheet(c.rules) { panel = "" }; "ship" -> ShipSheet(c.help) { panel = "" } }
}
@Composable private fun Sums(c: Cart, ship: () -> Unit) = Column(Modifier.fillMaxWidth().spot("s1")) {
    Hair(mod = Modifier.padding(bottom = 8.dp)); for (m in c.money) KV(m.getOrElse(0) { "" }, m.getOrElse(1) { "" })
    H(5, Modifier.fillMaxWidth().press(run = ship).heightIn(min = 44.dp)) { T("運費", tName, Ink2); Ico("help", 16, Ink2); Spacer(Modifier.weight(1f)); T("出貨時才算", tName.bold, under = true) }
    T(c.ship, tNote.medium.loose(1.5), Ink2, Modifier.padding(top = 2.dp, bottom = 14.dp)); Hair(mod = Modifier.padding(bottom = 16.dp)); TotalRow(c.total, note = "不含運費")
    if (c.perks.isNotEmpty()) V(4, Modifier.padding(top = 12.dp)) { for (x in c.perks) T(x, tNote.medium.loose(1.5), Ink2) }
}

/** 門檻：現在幾件、還差幾件；夠了就在旁邊蓋「可以下單」 */
@Composable private fun HeroBox(h: Cart.Hero, mod: Modifier, help: () -> Unit) = Column(mod.fillMaxWidth()) {
    H(8, Modifier.fillMaxWidth()) {
        T(h.tag, tTiny.semi, if (h.vip) Paper else Ink, Modifier.background(if (h.vip) Ink else Paper.copy(alpha = 0.7f), CircleShape).padding(horizontal = 9.dp, vertical = 4.dp), max = 1)
        T(h.early ?: "", tTiny, mod = Modifier.weight(1f), max = 2); UnderLink("怎麼算", style = tNote.semi, run = help)
    }
    if (h.free) T(h.head, ming(23), mod = Modifier.padding(top = 2.dp))
    else {
        H(12, Modifier.fillMaxWidth().padding(top = 4.dp).semantics(mergeDescendants = true) {}) {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Roll(h.have, fat(if (h.money) 46 else 58).loose(0.92), mod = Modifier.alignByBaseline())
                T(h.of, tName.semi, Ink3, Modifier.alignByBaseline(), max = 1)
            }
            if (h.stamp) { Spacer(Modifier.weight(1f)); Stamp("可以下單", 21, turn = -5f, mod = Modifier.padding(end = 4.dp)) } else T(h.head, ming(23), mod = Modifier.weight(1f), align = TextAlign.End)
        }
        if (h.cells) Cells(h.have, h.need) else Bar(h.pct.toInt(), 10.dp, back = Paper.copy(alpha = 0.7f), mod = Modifier.padding(top = 10.dp))
    }
    T(h.sub, tNote.medium.loose(1.5), Ink3, Modifier.padding(top = 14.dp))
}
/** 放在顏色上面的白色按鈕 */
@Composable fun WhiteBtn(text: String, mod: Modifier = Modifier, icon: String? = null, run: () -> Unit) = Btn(text, mod = mod, icon = icon, back = Paper, run = run)
/** 一件一格：第幾格就是第幾件，新加的一格一格彈出來 */
@Composable private fun Cells(have: Int, need: Int) = Row(Modifier.fillMaxWidth().padding(top = 10.dp).clearAndSetSemantics { contentDescription = "已經 $have 件，滿 $need 件就能下單" }, Arrangement.spacedBy(3.dp)) {
    val still = LocalStill.current
    for (i in 0 until maxOf(1, need)) {
        val k by animateFloatAsState(if (i < have) 1f else 0f, if (still) snap() else spring(0.62f, 300f, 0.001f), label = "cell")
        Box(Modifier.weight(1f).height(12.dp).round(Paper.copy(alpha = 0.7f), 4)) { Box(Modifier.fillMaxSize().graphicsLayer { scaleX = 0.2f + 0.8f * k; scaleY = scaleX; alpha = k.coerceIn(0f, 1f) }.round(Ink, 4)) }
    }
}

/** 一組：湊單組寫湊到幾 %，其他的寫一句說明；下面是這一組的每一樣。只剩一樣的時候拿掉，整組一起收走。間隔都算在自己裡面，收掉之後下面的才不會再跳一下 */
@Composable private fun GroupBox(g: Cart.Group) { var here by remember(g.lines.map { it.key }) { mutableStateOf(true) }; Slip(here) { Column(Modifier.fillMaxWidth().padding(bottom = 12.dp).spot(g.id)) {
    val shell = LocalShell.current; val all: ((Boolean) -> Unit)? = if (g.lines.size == 1) { on -> here = on } else null
    Panel0(Modifier.semantics(mergeDescendants = true) {}, pad = 15.dp, gap = 8.dp, round = Round.tile) {
        Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(12.dp)) { T(g.title, ming(17), mod = Modifier.weight(1f).alignByBaseline()); g.num?.let { T(it, fat(22), mod = Modifier.alignByBaseline(), max = 1) } }
        g.pct?.let { Bar(it, color = if (g.full) shell.theme["alt"].vivid else Ink, back = Shelf2) }; T(g.text, tNote.medium.loose(1.5), Ink2)
    }
    g.lines.forEachIndexed { i, l -> key(l.key) { l.plan?.let { PlanRow(it, i > 0, all) }; l.good?.let { GoodRow(it, i > 0, all) } } }
} } }
/** 拿掉的時候往左滑出去，下面的補上來；整個收好了才真的拿掉 */
@Composable private fun Slip(here: Boolean, content: @Composable () -> Unit) = AnimatedVisibility(here, exit = if (LocalStill.current) ExitTransition.None else slideOutHorizontally(tween(220)) { -it } + fadeOut(tween(200)) + shrinkVertically(tween(240, 80))) { content() }
@Composable private fun Drop(name: String, args: Args, mod: Modifier = Modifier, set: (Boolean) -> Unit) { val shell = LocalShell.current; val still = LocalStill.current; Box(mod.size(44.dp).press(say = "拿掉") { set(false); shell.scope.launch { if (!still) delay(330); if (shell.act("cartDrop", args) == null) set(true) } }.semantics { contentDescription = "拿掉 ${bare(name)}" }, Alignment.CenterEnd) { Ico("trash", 20, Ink2) } }
@Serializable private class Count(val n: Int)
/** 一樣商品：照片、名字、規則、加減數量、小計 */
@Composable private fun GoodRow(g: Cart.Good, line: Boolean, all: ((Boolean) -> Unit)?) {
    val shell = LocalShell.current; val turn = remember { intArrayOf(0) }; val spot = "cart/${g.id}/${g.variant}"; val one = if (g.route == "wproduct") "件" else "個"; val key = argsOf("id" to g.id, "small" to g.small, "variant" to g.variant, "mode" to g.mode)
    var want by remember { mutableStateOf<Int?>(null) }; val n = want ?: g.qty; var here by remember { mutableStateOf(true) }                    // want：連按好幾下的時候先照手指的數字，不等大腦回來
    fun step(d: Int) {
        val next = n + d * g.u; want = next; val mine = ++turn[0]
        shell.scope.launch { val out = shell.ask<Count>("cartSet", key + argsOf("n" to next)); if (mine != turn[0]) return@launch; want = out?.n; delay(450); if (mine == turn[0]) want = null }
    }
    Slip(here) { Column(Modifier.fillMaxWidth()) { if (line) Hair(); V(10, Modifier.fillMaxWidth().padding(vertical = 16.dp)) {
        Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(14.dp)) {
            Tile(g.shot, 84.dp, 7.dp, mod = Modifier.width(84.dp).press(say = "看 ${bare(g.name)}") { shell.go(g.route, argsOf("id" to g.id), spot) }.zoomFrom(spot))
            Box(Modifier.weight(1f)) {
                Column(Modifier.fillMaxWidth()) {
                    T(g.name, tName.semi, mod = Modifier.padding(end = 40.dp), max = 2); T(g.meta, tNote.medium, Ink2, Modifier.padding(top = 3.dp), max = 2); g.end?.let { Countdown(it, "結單倒數 ", tNote.semi) }
                    H(8, Modifier.fillMaxWidth().padding(top = 10.dp)) { Counter(n, one, n > g.u && (g.minus || want != null), g.plus, 44.dp, if (g.u > 1) "組" else one, of = bare(g.name), change = { step(it) }); Spacer(Modifier.weight(1f)); Sum(g.sub) }
                }
                Drop(g.name, key + argsOf("qty" to g.qty), Modifier.align(Alignment.TopEnd).offset(y = (-12).dp)) { if (all != null) all(it) else here = it }
            }
        }
        g.trouble?.let { NoteBox(it, "alert", shell.theme["lemon"].soft) }
    } } }
}
/** 會員方案、素材包：沒有數量 */
@Composable private fun PlanRow(p: Cart.Plan, line: Boolean, all: ((Boolean) -> Unit)?) { var here by remember { mutableStateOf(true) }; Slip(here) { Column(Modifier.fillMaxWidth()) { if (line) Hair(); Row(Modifier.fillMaxWidth().padding(vertical = 16.dp), Arrangement.spacedBy(14.dp)) {
    Box(Modifier.size(60.dp).round(if (p.vip) Ink else LocalShell.current.theme["lemon"].soft), Alignment.Center) { T(p.mono, ming(27), if (p.vip) Paper else Ink, max = 1) }
    V(4, Modifier.weight(1f)) { T(p.name, tName.bold); T(p.text, tNote.medium, Ink2, max = 3); Row(Modifier.padding(top = 3.dp), Arrangement.spacedBy(2.dp)) { T(nt(p.n), fat(22), mod = Modifier.alignByBaseline()); T(p.per, tNote.medium, mod = Modifier.alignByBaseline()) } }
    Drop(p.name, argsOf("plan" to p.id), Modifier.offset(y = (-12).dp)) { if (all != null) all(it) else here = it }
} } } }
/** 升級 VIP 這一車可以少付多少 */
@Composable private fun UpTicket(up: Cart.Up) { val shell = LocalShell.current
    Ticket(shell.theme["lemon"].soft, mod = Modifier.spot("s2").press { shell.go("member") }.semantics(mergeDescendants = true) {}, stub = 86.dp, side = { V(6, align = Alignment.CenterHorizontally) { T(up.go, tName.bold, align = TextAlign.Center); Ico("arrow-r", 17, bold = true) } }) { V(6) { T(up.title, ming(17)); Price(up.save, 36); T(up.text, tNote.medium.loose(1.5), Ink3) } }
}
/** 前面一個小點的一句 */
@Composable fun DotLine(text: String, style: androidx.compose.ui.text.TextStyle = tWord, size: Number = 5) = Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(9.dp)) { Box(Modifier.padding(top = 8.dp).size(size.toFloat().dp).background(Ink, CircleShape)); T(text, style, mod = Modifier.weight(1f)) }
@Composable private fun RulesSheet(r: Cart.Rules, close: () -> Unit) = Sheet("要買多少才能下單？", close) {
    val shell = LocalShell.current; val shut = LocalClose.current
    Column { for (t in r.tiers) { H(12, Modifier.fillMaxWidth().padding(vertical = 15.dp).semantics(mergeDescendants = true) {}) {
        Box(Modifier.width(96.dp)) { if (t.unit == "NT$") Price(t.n, 28) else Row(horizontalArrangement = Arrangement.spacedBy(3.dp)) { T("${t.n}", fat(28), mod = Modifier.alignByBaseline()); T(t.unit, tName.semi, mod = Modifier.alignByBaseline()) } }
        V(3, Modifier.weight(1f)) { T(t.name, ming(17)); T(t.rule, tNote.medium, Ink2) }
        V(5, align = Alignment.End) { if (t.on) T("你現在", tTiny.semi, mod = Modifier.background(shell.theme["lemon"].soft, RoundedCornerShape(Round.badge)).padding(horizontal = 7.dp, vertical = 3.dp), max = 1); if (t.fee.isNotEmpty()) T(t.fee, tNote.semi, max = 1) }
    }; Hair() } }
    V(9) { r.notes.forEachIndexed { i, n -> Row(horizontalArrangement = Arrangement.spacedBy(9.dp)) { Num(i + 1, 22); T(n, tNote.medium.loose(1.5), mod = Modifier.weight(1f).padding(top = 1.dp)) } } }
    r.go?.let { Btn(it, wide = true) { shut(); shell.go("member") } }
}
@Composable fun ShipSheet(h: Cart.ShipHelp, close: () -> Unit) = Sheet("運費怎麼算？", close) {
    @Composable fun row(title: String, text: String, n: Int?) = Column(Modifier.semantics(mergeDescendants = true) {}) { H(12, Modifier.fillMaxWidth().padding(vertical = 12.dp)) { V(3, Modifier.weight(1f)) { T(title, ming(17)); T(text, tNote.medium.loose(1.5), Ink2) }; if (n != null) Price(n, 28) }; Hair() }
    T(rich("運費不在這張單的金額裡，**出貨時才算**，因為要等到貨秤重才知道重量。"), tWord)
    Column { row("國內：7-11 賣貨便", h.domText, h.dom); row("國際：從國外寄到台灣", h.intlText, null) }
    T("國際運費舉例", tName.bold)
    Row(Modifier.fillMaxWidth().round(Shelf, 10).padding(18.dp), Arrangement.SpaceBetween) { for (x in h.eg) V(6, Modifier.semantics(mergeDescendants = true) {}) { T("${x.kg} 公斤", tNote.semi); Price(x.n, 26) } }
    T(h.foot, tNote, Ink2)
}

// ---------- 結帳 ----------
/** 結帳：這張單的合計 → 取貨門市 → 付款方式 → 注意事項（代購）→ 折抵 → 到貨時間 → 送出 */
@Composable fun CheckoutView(line: String, why: String?) = Load<CheckoutPage>("checkout", argsOf("line" to line)) { m -> val f = m.form; if (f != null) CheckoutBody(f, why) else Blocked(m.blocked ?: emptyList()) }
/** 還不能結帳：說清楚差什麼 */
@Composable private fun Blocked(list: List<String>) { val shell = LocalShell.current
    Paged("結帳", "lemon", "這張單還不能送出", top = { V(8, Modifier.padding(top = 12.dp)) { for (x in list) T(x, tBody) }; Btn("回購物車調整", Kind.INK, Modifier.padding(top = 20.dp)) { shell.toTab("cart") } }) {}
}
@Serializable private class Tidy(val value: String, val why: String? = null)
@Serializable private class Sent(val route: String? = null, val params: JsonObject? = null, val say: String? = null, val icon: String? = null, val reload: String? = null)
@Composable private fun CheckoutBody(f: Checkout, why: String?) {
    val shell = LocalShell.current; val page = rememberPage(); val scope = rememberCoroutineScope(); val keys = LocalFocusManager.current; val go = buzz()
    val vals = remember { mutableStateMapOf<String, String>().also { m -> for (x in f.fields) m[x.id] = x.value } }; val bad = remember { mutableStateMapOf<String, String>() }; val good = remember { mutableStateListOf<String>().also { l -> l += f.fields.filter { it.bad == null }.map { it.id } } }
    var way by remember { mutableStateOf("bank") }; var useCredit by remember { mutableStateOf(true) }; var note by remember { mutableStateOf("") }; var agreed by remember { mutableStateOf(false) }; var missed by remember { mutableStateOf(false) }          // missed：沒打勾就按送出，把那一塊框起來
    var open by remember { mutableStateOf(false) }; var busy by remember { mutableStateOf(false) }; var trouble by remember { mutableStateOf(why) }
    val cut = if (useCredit && f.credit?.id != null) f.credit.amt else 0; val total = f.total - cut
    /** 離開那一格：排整齊，對不對說一聲。回傳對不對 */
    suspend fun tidy(id: String, loud: Boolean = false): Boolean {
        val t = shell.ask<Tidy>("tidyField", argsOf("id" to id, "value" to (vals[id] ?: ""))) ?: return false
        if (t.why == null) { vals[id] = t.value; bad.remove(id); if (id !in good) good += id } else { good -= id; if (loud || !vals[id].isNullOrEmpty()) bad[id] = t.why }
        return t.why == null
    }
    var held by remember { mutableStateOf(false) }          // 按下去了，還在檢查欄位：很快連按兩下，只算一下
    fun send() {
        if (busy || held) return
        held = true
        keys.clearFocus()
        shell.scope.launch { try {
            val wrong = f.fields.filter { !tidy(it.id, true) }
            fun stop(text: String, spot: String) { go(HapticFeedbackType.Reject); shell.say(text, "alert"); scope.launch { page.jump(spot) } }
            if (wrong.isNotEmpty()) { stop("還有 ${wrong.size} 個欄位要補", wrong[0].id); return@launch }
            if (f.notes != null && !agreed) { missed = true; stop("看過注意事項之後打個勾", "notes"); return@launch }
            busy = true; trouble = null
            val (r, no) = shell.attempt<Sent>("sendOrder", argsOf("line" to f.line, "pay" to way, "credit" to if (cut > 0) f.credit?.id else null, "note" to note, "name" to (vals["name"] ?: ""), "phone" to (vals["phone"] ?: ""), "store" to (vals["store"] ?: "")))
            busy = false
            if (r?.route != null) { r.say?.let { shell.say(it, r.icon ?: "check") }; shell.swap(Route(r.route, r.params.plain())); return@launch }
            go(HapticFeedbackType.Reject)
            if (r?.reload != null) { shell.swap(Route("checkout", argsOf("line" to f.line, "why" to r.reload))); return@launch }
            trouble = no ?: "訂單沒有送出去，請再按一次。"; scope.launch { delay(60); page.jump("trouble") }
        } finally { held = false } }
    }
    Paged("結帳", f.line, state = page, float = true, dock = {
        FloatBar({ T("合計・不含運費", tTiny.semi, Ink2, max = 1); Roll(total, fat(25), text = nt(total)) }) { Btn(if (busy) "送出中…" else "送出訂單", Kind.INK, Modifier.widthIn(min = if (slimmer) 140.dp else 158.dp), tall = true, busy = busy, run = { send() }) }
    }, top = {
        StepBars(2, mod = Modifier.padding(top = 14.dp))
        trouble?.let { V(10, Modifier.padding(top = 14.dp).fillMaxWidth().spot("trouble").round(shell.theme["lemon"].soft, 10).padding(15.dp)) { Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { Ico("alert", 18, mod = Modifier.padding(top = 1.dp)); T(it, tWord.semi) }; Btn("回購物車調整", Kind.GHOST) { shell.toTab("cart") } } }
        Bill(f, cut, total, open) { open = !open }
    }) {
        Part(if (f.ships) "取貨門市" else "聯絡資料", if (f.ships) "7-11 賣貨便" else "不用寄送", mod = Modifier.spot("s1")) { V(18, Modifier.fillMaxWidth()) { for (x in f.fields) key(x.id) {
            FieldBox(x.label, x.place, vals[x.id] ?: "", { vals[x.id] = it; bad.remove(x.id) }, x.hint, bad[x.id], x.id in good, x.max, keys = if (x.id == "phone") KeyboardType.Phone else KeyboardType.Text, auto = if (x.id == "phone") ContentType.PhoneNumber else if (x.id == "name") ContentType.PersonFullName else null, mod = Modifier.spot(x.id), left = { scope.launch { tidy(x.id) } })
        } } }
        Part("付款方式") { Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), Arrangement.spacedBy(10.dp)) { for (w in f.ways) Choice(w.name, w.text, way == w.id, Modifier.weight(1f).fillMaxHeight()) { way = w.id } } }
        f.notes?.let { n -> Part("下單前先看", sub = n.many, mod = Modifier.spot("notes")) {
            for (r in n.list) Panel0(pad = 18.dp) { T(r.name, ming(17), mod = Modifier.padding(bottom = 8.dp)); r.rules.forEachIndexed { i, t -> Hair(Hair2.copy(alpha = 0.7f)); T(t, tName.loose(1.55), mod = Modifier.padding(top = 9.dp, bottom = if (i == r.rules.lastIndex) 0.dp else 9.dp)) } }
            Agree("我看過了，同意以上注意事項", agreed, missed) { agreed = it }
        } }
        f.credit?.let { c -> Part("折抵", mod = Modifier.spot("s2")) {
            if (c.id != null) V(10) { Choice(c.title ?: "", c.text, useCredit) { useCredit = true }; Choice("這次先不用", null, !useCredit) { useCredit = false } } else T(c.text, tWord)
            f.coupon?.let { k -> H(12, Modifier.fillMaxWidth()) { Coupon(k.dom, "國內", Modifier.weight(1f)); Coupon(k.intl, "國際", Modifier.weight(1f)) }; T(k.text, tNote, Ink2) }
        } }
        Part("到貨時間", mod = Modifier.spot("s3")) {
            Column(Modifier.fillMaxWidth()) { f.`when`.forEachIndexed { i, w -> if (i > 0) Hair(); Row(Modifier.fillMaxWidth().padding(top = if (i == 0) 0.dp else 14.dp, bottom = if (i == f.`when`.lastIndex) 0.dp else 14.dp).semantics(mergeDescendants = true) {}, Arrangement.spacedBy(14.dp)) {
                Row(Modifier.width(80.dp), Arrangement.spacedBy(3.dp)) { if (w.n != null) { T(w.n, fat(28), mod = Modifier.alignByBaseline(), max = 1); T("週", ming(14), mod = Modifier.alignByBaseline()) } else T(w.word ?: "", ming(17), max = 2) }
                V(4, Modifier.weight(1f)) { T(w.title, tName.bold); T(w.text, tNote.medium.loose(1.5), Ink2); w.pools?.let { ps -> Flow(14.dp, 4.dp, Modifier.padding(top = 3.dp)) { for (p in ps) T("${p.name}　${p.pct}%", tNote.bold) } } }
            } } }
            T(f.whenNote, tNote.medium.loose(1.5), Ink2)
            FieldBox("備註（選填）", "有想先說的事可以寫在這裡", note, { note = it }, max = 80, lines = 2, mod = Modifier.padding(top = 10.dp)); T(f.last, tNote, Ink2)
        }
    }
}
/** 上面那張單：小圖、合計；下面一條可以打開看每一樣 */
@Composable private fun Bill(f: Checkout, cut: Int, total: Int, open: Boolean, flip: () -> Unit) = Column(Modifier.fillMaxWidth().padding(top = 18.dp)) {
    @Composable fun row(k: String, v: String) = Row(Modifier.fillMaxWidth().padding(vertical = 7.dp).semantics(mergeDescendants = true) {}) { T(k, tName, Ink3, Modifier.weight(1f)); T(v, tName.bold) }
    Row(Modifier.fillMaxWidth().padding(bottom = 14.dp), Arrangement.spacedBy(10.dp), Alignment.Bottom) { MiniRow(f.thumbs, 52.dp, 3, Paper.copy(alpha = 0.55f)); V(4, Modifier.weight(1f).semantics(mergeDescendants = true) {}, Alignment.End) { T("合計・不含運費", tNote.medium, Ink3, max = 1); Price(total, 30) } }
    val turn by animateFloatAsState(if (open) 180f else 0f, glide(), label = "open"); Hair(Ink.copy(alpha = 0.14f))
    H(8, Modifier.fillMaxWidth().press(run = flip).heightIn(min = 50.dp).semantics { stateDescription = if (open) "已展開" else "已收合" }) { T(f.head, tName.semi, mod = Modifier.weight(1f)); T(if (open) "收起來" else "看每一樣", tNote.medium, Ink3); Ico("chev-d", 14, mod = Modifier.rotate(turn), bold = true) }
    AnimatedVisibility(open, enter = expandVertically(glide()) + fadeIn(), exit = shrinkVertically(glide()) + fadeOut()) { V(14, Modifier.fillMaxWidth().padding(top = 4.dp, bottom = 14.dp)) { for (l in f.lines) key(l.key) { H(12, Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}) { MiniTile(l.thumb, 44.dp, Paper.copy(alpha = 0.55f)); V(1, Modifier.weight(1f)) { T(l.name, tName.medium, max = 1); T(l.text, tNote.medium, Ink3, max = 2) }; T(nt(l.n), fat(20), max = 1) } } } }
    for (m in f.money) row(m.getOrElse(0) { "" }, m.getOrElse(1) { "" })
    AnimatedVisibility(cut > 0) { row("購物金折抵", "−${nt(cut)}") }; if (f.ships) row("運費", "出貨時才算")
}
@Composable private fun Coupon(n: Int, name: String, mod: Modifier) = Ticket(stub = 74.dp, pad = 16.dp, mod = mod.clearAndSetSemantics { contentDescription = "${name}運費券 $n 張" }, side = { T("$name\n運費券", tTiny.semi, align = TextAlign.Center) }) { T("$n", fat(27), if (n == 0) Ink2 else Ink) }
/** 打勾同意。沒打勾就按下一步：那一格變成黃的、框紅 */
@Composable fun Agree(text: String, on: Boolean, miss: Boolean = false, set: (Boolean) -> Unit) { Tick(on); val lit = LocalShell.current.theme["lemon"].vivid
    H(12, Modifier.fillMaxWidth().press(role = Role.Checkbox) { set(!on) }.heightIn(min = 52.dp).semantics { toggleableState = if (on) androidx.compose.ui.state.ToggleableState.On else androidx.compose.ui.state.ToggleableState.Off }) {
        Box(Modifier.size(28.dp).then(if (on) Modifier.round(Ink, 9) else Modifier.round(if (miss) lit else Paper, 9).border(if (miss) 2.dp else 1.5.dp, if (miss) StampRed else Ink, RoundedCornerShape(9.dp))), Alignment.Center) { if (on) Ico("check", 18, Paper, bold = true) }; T(text, tName.semi, mod = Modifier.weight(1f))
    }
}

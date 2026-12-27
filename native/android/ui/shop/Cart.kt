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
    Paged("購物車", "sky", m.empty?.title, root = true, start = { Logo(84.dp, Modifier.padding(start = 8.dp)) }, end = { HowTo() }, top = {
        T(m.empty?.text ?: "", tWord, mod = Modifier.padding(top = 10.dp)); m.unseen?.let { Unseen(it) }
        H(10, Modifier.padding(top = 20.dp)) { Btn("去逛逛", Kind.INK) { shell.toTab("browse") }; Btn("看我的訂單", Kind.GHOST) { shell.go("orders") } }
    }) { m.hot?.takeIf { it.isNotEmpty() }?.let { V(16) { Head("大家最近在買", "點進去看一次要買幾個"); CardGrid(it, "cart") } } }
}
/** 有幾樣商品還沒載入：說清楚東西還在 */
@Composable private fun Unseen(text: String) = NoteBox(text, "alert", Paper.copy(alpha = 0.7f), Modifier.padding(top = 14.dp))
/** 圖示＋一句話的一塊底色 */
@Composable fun NoteBox(text: String, icon: String? = null, fill: Color = Shelf, mod: Modifier = Modifier, bold: Boolean = true) = Row(mod.fillMaxWidth().round(fill, 14).padding(13.dp), Arrangement.spacedBy(9.dp)) { if (icon != null) Ico(icon, 18, mod = Modifier.padding(top = 1.dp)); T(text, if (bold) tNote.semi else tNote, mod = Modifier.weight(1f)) }

@Composable private fun CartBody(c: Cart, unseen: String?, zone: (String) -> Unit) {
    val shell = LocalShell.current; val page = rememberPage(); val scope = rememberCoroutineScope(); var panel by remember { mutableStateOf("") }; val go = buzz()
    Paged("購物車", "sky", root = true, state = page, start = { Logo(84.dp, Modifier.padding(start = 8.dp)) }, end = { HowTo() }, float = true, dock = {
        H(12, Modifier.fillMaxWidth().padding(horizontal = 14.dp).glass(RoundedCornerShape(23.dp), 0.7f, 14.dp).padding(start = 18.dp, end = 7.dp, top = 7.dp, bottom = 7.dp)) {
            V(1, Modifier.weight(1f).semantics(mergeDescendants = true) {}) {
                if (c.ok) T("合計・不含運費", tTiny.semi, Ink2, max = 1) else H(5) { Dot("alert", 14, StampRed); T(c.why ?: "", tTiny.bold, StampRed, max = 1, shrink = 0.75f) }
                Roll(c.total, fat(25), text = nt(c.total))
            }
            // 還沒到門檻：這一顆就是「再挑幾件」，帶他去挑；到了才是「去結帳」
            Btn(c.hero.more ?: "去結帳", Kind.INK, tall = true) {
                if (c.ok) shell.go("checkout", argsOf("line" to c.line)) else if (c.hero.moreId != null) shell.go("wproduct", argsOf("id" to c.hero.moreId)) else if (c.hero.more != null) shell.toTab("browse", argsOf("line" to c.line, "cat" to c.hero.moreCat))
                else { go(HapticFeedbackType.Reject); shell.say(c.why ?: "這張單還不能送出", "alert"); scope.launch { page.jump(c.spot ?: "hero") } }
            }
        }
    }, top = {
        T(c.sub, tWord.medium, mod = Modifier.padding(top = 4.dp)); unseen?.let { Unseen(it) }
        if (c.lines.size > 1) Seg(c.lines.map { SegOne(it.id, it.name, n = it.n) }, c.line, Paper.copy(alpha = 0.5f), Modifier.padding(top = 16.dp), zone)
        HeroBox(c.hero, Modifier.padding(top = 14.dp).spot("hero")) { panel = "rules" }
    }) {
        Part("訂購單", c.count) { Column(Modifier.fillMaxWidth()) { for (g in c.groups) key(g.id) { GroupBox(g) }; Sums(c) { panel = "ship" } } }
        c.up?.let { UpTicket(it) }
    }
    when (panel) { "rules" -> RulesSheet(c.rules) { panel = "" }; "ship" -> ShipSheet(c.help) { panel = "" } }
}
@Composable private fun Sums(c: Cart, ship: () -> Unit) = Column(Modifier.fillMaxWidth().spot("s1")) {
    Hair(mod = Modifier.padding(bottom = 8.dp)); for (m in c.money) KV(m.getOrElse(0) { "" }, m.getOrElse(1) { "" })
    H(5, Modifier.fillMaxWidth().press(run = ship).heightIn(min = 44.dp)) { T("運費", tWord, Ink2); Ico("help", 16, Ink2); Spacer(Modifier.weight(1f)); T("出貨時才算", tWord.bold, under = true) }
    T(c.ship, tNote, Ink2, Modifier.padding(bottom = 14.dp)); Hair(mod = Modifier.padding(bottom = 16.dp)); TotalRow(c.total, note = "不含運費")
    for (x in c.perks) T(x, tNote, Ink2, Modifier.padding(top = 6.dp))
}

/** 門檻：現在幾件、還差幾件；夠了就蓋「可以下單」 */
@Composable private fun HeroBox(h: Cart.Hero, mod: Modifier, help: () -> Unit) = Column(mod.fillMaxWidth()) {
    val shell = LocalShell.current
    H(8, Modifier.fillMaxWidth()) {
        T(h.tag, tTiny.bold, mod = Modifier.background(if (h.vip) shell.theme["lemon"].vivid else Paper.copy(alpha = 0.72f), CircleShape).padding(horizontal = 10.dp, vertical = 6.dp), max = 1)
        T(h.early ?: "", tTiny, mod = Modifier.weight(1f), max = 2); UnderLink("怎麼算", run = help)
    }
    if (h.free) T(h.head, ming(27), mod = Modifier.padding(top = 6.dp))
    else {
        Row(Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}, Arrangement.spacedBy(5.dp)) {
            if (h.money) Price(h.have, 54, mod = Modifier.alignByBaseline()) else Roll(h.have, fat(70), mod = Modifier.alignByBaseline())
            T(h.of, tBody.semi, mod = Modifier.weight(1f).alignByBaseline(), max = 1, shrink = 0.7f)
            if (h.stamp) Stamp("可以下單", 22, turn = -5f, mod = Modifier.align(Alignment.CenterVertically).padding(end = 4.dp))
        }
        if (h.cells) Cells(h.have, h.need) else Bar(h.pct.toInt(), 11.dp, back = Paper.copy(alpha = 0.7f), mod = Modifier.padding(top = 8.dp))
        if (!h.stamp) T(h.head, ming(22), mod = Modifier.padding(top = 14.dp))
    }
    T(h.sub, tWord, mod = Modifier.padding(top = if (h.stamp) 12.dp else 5.dp))
}
/** 放在顏色上面的白色按鈕 */
@Composable fun WhiteBtn(text: String, mod: Modifier = Modifier, icon: String? = null, run: () -> Unit) = Btn(text, mod = mod, icon = icon, back = Paper, run = run)
/** 一件一格：第幾格就是第幾件，新加的一格一格彈出來 */
@Composable private fun Cells(have: Int, need: Int) = Row(Modifier.fillMaxWidth().padding(top = 4.dp).clearAndSetSemantics { contentDescription = "已經 $have 件，滿 $need 件就能下單" }, Arrangement.spacedBy(3.dp)) {
    val still = LocalStill.current
    for (i in 0 until maxOf(1, need)) {
        val k by animateFloatAsState(if (i < have) 1f else 0f, if (still) snap() else spring(0.62f, 300f, 0.001f), label = "cell")
        Box(Modifier.weight(1f).height(13.dp).round(Paper.copy(alpha = 0.7f), 3.5)) { Box(Modifier.fillMaxSize().graphicsLayer { scaleX = 0.2f + 0.8f * k; scaleY = scaleX; alpha = k.coerceIn(0f, 1f) }.round(Ink, 3.5)) }
    }
}

/** 一組：湊單組寫湊到幾 %，其他的寫一句說明；下面是這一組的每一樣。只剩一樣的時候拿掉，整組一起收走。間隔都算在自己裡面，收掉之後下面的才不會再跳一下 */
@Composable private fun GroupBox(g: Cart.Group) { var here by remember(g.lines.map { it.key }) { mutableStateOf(true) }; Slip(here) { Column(Modifier.fillMaxWidth().padding(bottom = 34.dp).spot(g.id)) {
    val shell = LocalShell.current; val all: ((Boolean) -> Unit)? = if (g.lines.size == 1) { on -> here = on } else null
    Panel0(Modifier.semantics(mergeDescendants = true) {}, gap = 9.dp) {
        Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(8.dp)) { T(g.title, ming(18), mod = Modifier.weight(1f).alignByBaseline()); g.num?.let { T(it, fat(23), mod = Modifier.alignByBaseline(), max = 1) } }
        g.pct?.let { Bar(it, color = if (g.full) shell.theme["alt"].vivid else Ink, back = Shelf2) }; T(g.text, tNote, Ink2)
    }
    for (l in g.lines) key(l.key) { l.plan?.let { PlanRow(it, all) }; l.good?.let { GoodRow(it, all) } }
} } }
/** 拿掉的時候往左滑出去，下面的補上來；整個收好了才真的拿掉 */
@Composable private fun Slip(here: Boolean, content: @Composable () -> Unit) = AnimatedVisibility(here, exit = if (LocalStill.current) ExitTransition.None else slideOutHorizontally(tween(220)) { -it } + fadeOut(tween(200)) + shrinkVertically(tween(240, 80))) { content() }
@Composable private fun Drop(name: String, args: Args, set: (Boolean) -> Unit) { val shell = LocalShell.current; val still = LocalStill.current; Box(Modifier.size(44.dp).press(say = "拿掉") { set(false); shell.scope.launch { if (!still) delay(330); if (shell.act("cartDrop", args) == null) set(true) } }.semantics { contentDescription = "拿掉 $name" }, Alignment.TopEnd) { Ico("trash", 18) } }
@Serializable private class Count(val n: Int)
/** 一樣商品：照片、名字、規則、加減數量、小計 */
@Composable private fun GoodRow(g: Cart.Good, all: ((Boolean) -> Unit)?) {
    val shell = LocalShell.current; val turn = remember { intArrayOf(0) }; val spot = "cart/${g.id}/${g.variant}"; val key = argsOf("id" to g.id, "small" to g.small, "variant" to g.variant, "mode" to g.mode)
    var want by remember { mutableStateOf<Int?>(null) }; val n = want ?: g.qty; var here by remember { mutableStateOf(true) }                    // want：連按好幾下的時候先照手指的數字，不等大腦回來
    fun step(d: Int) {
        val next = n + d * g.u; want = next; val mine = ++turn[0]
        shell.scope.launch { val out = shell.ask<Count>("cartSet", key + argsOf("n" to next)); if (mine != turn[0]) return@launch; want = out?.n; delay(450); if (mine == turn[0]) want = null }
    }
    Slip(here) { V(10, Modifier.fillMaxWidth().padding(top = 18.dp)) {
        Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(14.dp)) {
            Tile(g.shot, 84.dp, 7.dp, mod = Modifier.width(84.dp).press(say = "看 ${g.name}") { shell.go(g.route, argsOf("id" to g.id), spot) }.zoomFrom(spot))
            V(3, Modifier.weight(1f)) {
                Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(4.dp)) { T(g.name, tWord.bold, mod = Modifier.weight(1f), max = 2); Drop(g.name, key + argsOf("qty" to g.qty)) { if (all != null) all(it) else here = it } }
                T(g.meta, tNote, Ink2, max = 2); g.end?.let { Countdown(it, "結單倒數 ", tNote.semi) }
                H(8, Modifier.fillMaxWidth().padding(top = 7.dp)) { Counter(n, "個", n > g.u && (g.minus || want != null), g.plus, 44.dp, of = g.name, change = { step(it) }); Spacer(Modifier.weight(1f)); Price(g.sub, 25) }
            }
        }
        g.trouble?.let { NoteBox(it, "alert", shell.theme["lemon"].soft) }
    } }
}
/** 會員方案、素材包：沒有數量 */
@Composable private fun PlanRow(p: Cart.Plan, all: ((Boolean) -> Unit)?) { var here by remember { mutableStateOf(true) }; Slip(here) { Row(Modifier.fillMaxWidth().padding(top = 18.dp), Arrangement.spacedBy(14.dp)) {
    Box(Modifier.size(84.dp).round(if (p.vip) LocalShell.current.theme["lemon"].soft else Shelf), Alignment.Center) { T(p.mono, ming(28), max = 1) }
    V(4, Modifier.weight(1f)) { T(p.name, tWord.bold); T(p.text, tNote, Ink2, max = 3); Row(Modifier.padding(top = 3.dp), Arrangement.spacedBy(2.dp)) { T(nt(p.n), fat(23), mod = Modifier.alignByBaseline()); T(p.per, tNote, mod = Modifier.alignByBaseline()) } }
    Drop(p.name, argsOf("plan" to p.id)) { if (all != null) all(it) else here = it }
} } }
/** 升級 VIP 這一車可以少付多少 */
@Composable private fun UpTicket(up: Cart.Up) { val shell = LocalShell.current
    Ticket(shell.theme["lemon"].soft, mod = Modifier.spot("s2").press { shell.go("member") }.semantics(mergeDescendants = true) {}, side = { V(6, align = Alignment.CenterHorizontally) { T(up.go, tWord.bold, align = TextAlign.Center); Ico("arrow-r", 17, bold = true) } }) { V(4) { T(up.title, ming(18)); Price(up.save, 40); T(up.text, tNote) } }
}
/** 前面一個小點的一句 */
@Composable fun DotLine(text: String, style: androidx.compose.ui.text.TextStyle = tWord, size: Number = 5) = Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(9.dp)) { Box(Modifier.padding(top = 8.dp).size(size.toFloat().dp).background(Ink, CircleShape)); T(text, style, mod = Modifier.weight(1f)) }
@Composable private fun RulesSheet(r: Cart.Rules, close: () -> Unit) = Sheet("要買多少才能下單？", close) {
    val shell = LocalShell.current; val shut = LocalClose.current
    V(10) { for (t in r.tiers) H(12, Modifier.fillMaxWidth().round(if (t.on) shell.theme["lemon"].soft else Shelf).padding(15.dp).semantics(mergeDescendants = true) {}) {
        V(3, Modifier.weight(1f)) { H(7) { T(t.name, ming(18)); if (t.on) T("你現在", tTiny.bold, mod = Modifier.background(Paper, CircleShape).padding(horizontal = 7.dp, vertical = 3.dp), max = 1) }; T(t.rule, tNote, Ink2); if (t.fee.isNotEmpty()) T(t.fee, tNote.semi) }
        if (t.unit == "NT$") Price(t.n, 28) else Row(horizontalArrangement = Arrangement.spacedBy(2.dp)) { T("${t.n}", fat(32), mod = Modifier.alignByBaseline()); T(t.unit, tNote.semi, mod = Modifier.alignByBaseline()) }
    } }
    V(9) { for (n in r.notes) DotLine(n) }
    r.go?.let { Btn(it, wide = true) { shut(); shell.go("member") } }
}
@Composable fun ShipSheet(h: Cart.ShipHelp, close: () -> Unit) = Sheet("運費怎麼算？", close) {
    @Composable fun row(title: String, text: String, n: Int?) = Column(Modifier.semantics(mergeDescendants = true) {}) { H(12, Modifier.fillMaxWidth().padding(vertical = 12.dp)) { V(3, Modifier.weight(1f)) { T(title, ming(17)); T(text, tNote, Ink2) }; if (n != null) Price(n, 28) }; Hair() }
    T(rich("運費不在這張單的金額裡，**出貨時才算**，因為要等到貨秤重才知道重量。"), tWord)
    Column { row("國內：7-11 賣貨便", h.domText, h.dom); row("國際：從國外寄到台灣", h.intlText, null) }
    T("國際運費舉例", tWord.bold)
    H(8, Modifier.fillMaxWidth()) { for (x in h.eg) V(3, Modifier.weight(1f).round(Shelf, 14).padding(vertical = 13.dp).semantics(mergeDescendants = true) {}, Alignment.CenterHorizontally) { T("${x.kg} 公斤", tTiny.semi); Price(x.n, 23) } }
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
    fun send() {
        if (busy) return
        keys.clearFocus()
        shell.scope.launch {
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
        }
    }
    Paged("結帳", "sky", state = page, dock = {
        H(14, Modifier.fillMaxWidth().padding(horizontal = Side).padding(top = 12.dp, bottom = 8.dp)) {
            V(1, Modifier.semantics(mergeDescendants = true) {}) { T("合計・不含運費", tTiny.semi, Ink2, max = 1); Roll(total, fat(25), text = nt(total)) }
            Btn(if (busy) "送出中…" else "送出訂單", Kind.INK, Modifier.weight(1f), tall = true, wide = true, busy = busy, run = { send() })
        }
    }, top = {
        StepBars(2, mod = Modifier.padding(top = 16.dp))
        trouble?.let { V(10, Modifier.padding(top = 16.dp).fillMaxWidth().spot("trouble").round(shell.theme["lemon"].soft).padding(15.dp)) { Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { Ico("alert", 18, mod = Modifier.padding(top = 1.dp)); T(it, tWord.semi) }; Btn("回購物車調整", Kind.GHOST) { shell.toTab("cart") } } }
        Bill(f, cut, total, open) { open = !open }
    }) {
        Part(if (f.ships) "取貨門市" else "聯絡資料", if (f.ships) "7-11 賣貨便" else "不用寄送", mod = Modifier.spot("s1")) { V(18, Modifier.fillMaxWidth()) { for (x in f.fields) key(x.id) {
            FieldBox(x.label, x.place, vals[x.id] ?: "", { vals[x.id] = it; bad.remove(x.id) }, x.hint, bad[x.id], x.id in good, x.max, keys = if (x.id == "phone") KeyboardType.Phone else KeyboardType.Text, auto = if (x.id == "phone") ContentType.PhoneNumber else if (x.id == "name") ContentType.PersonFullName else null, mod = Modifier.spot(x.id), left = { scope.launch { tidy(x.id) } })
        } } }
        Part("付款方式") { Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), Arrangement.spacedBy(10.dp)) { for (w in f.ways) Choice(w.name, w.text, way == w.id, Modifier.weight(1f).fillMaxHeight()) { way = w.id } } }
        f.notes?.let { n -> Part("下單前先看", sub = n.many, mod = Modifier.spot("notes")) {
            for (r in n.list) Panel0(gap = 8.dp) { T(r.name, ming(17)); for (t in r.rules) DotLine(t, size = 4) }
            Agree("我看過了，同意以上注意事項", agreed, missed) { agreed = it }
        } }
        f.credit?.let { c -> Part("折抵", mod = Modifier.spot("s2")) {
            if (c.id != null) V(10) { Choice(c.title ?: "", c.text, useCredit) { useCredit = true }; Choice("這次先不用", null, !useCredit) { useCredit = false } } else T(c.text, tWord)
            f.coupon?.let { k -> H(12, Modifier.fillMaxWidth()) { Coupon(k.dom, "國內", Modifier.weight(1f)); Coupon(k.intl, "國際", Modifier.weight(1f)) }; T(k.text, tNote, Ink2) }
        } }
        Part("到貨時間", mod = Modifier.spot("s3")) {
            for (w in f.`when`) Row(Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}, Arrangement.spacedBy(14.dp)) {
                Row(Modifier.width(82.dp), Arrangement.spacedBy(3.dp)) { if (w.n != null) { T(w.n, fat(28), mod = Modifier.alignByBaseline(), max = 1); T("週", ming(14), mod = Modifier.alignByBaseline()) } else T(w.word ?: "", ming(19), max = 2) }
                V(4, Modifier.weight(1f)) { T(w.title, tWord.bold); T(w.text, tNote, Ink2); w.pools?.let { ps -> Flow(14.dp, 4.dp, Modifier.padding(top = 3.dp)) { for (p in ps) T("${p.name}　${p.pct}%", tNote.bold) } } }
            }
            T(f.whenNote, tNote, Ink2)
            FieldBox("備註（選填）", "有想先說的事可以寫在這裡", note, { note = it }, max = 80, lines = 2, mod = Modifier.padding(top = 10.dp)); T(f.last, tNote, Ink2)
        }
    }
}
/** 上面那張單：小圖、合計，打開看每一樣 */
@Composable private fun Bill(f: Checkout, cut: Int, total: Int, open: Boolean, flip: () -> Unit) = Column(Modifier.fillMaxWidth().padding(top = 18.dp)) {
    @Composable fun row(k: String, v: String) = Row(Modifier.fillMaxWidth().padding(vertical = 5.dp).semantics(mergeDescendants = true) {}) { T(k, tWord, mod = Modifier.weight(1f)); T(v, tWord.bold) }
    Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(8.dp), Alignment.Bottom) { MiniRow(f.thumbs, 52.dp, 3, Paper); V(2, Modifier.weight(1f).semantics(mergeDescendants = true) {}, Alignment.End) { T("合計・不含運費", tNote, max = 1); Price(total, 38) } }
    val turn by animateFloatAsState(if (open) 180f else 0f, glide(), label = "open")
    H(6, Modifier.fillMaxWidth().press(run = flip).heightIn(min = 48.dp).semantics { stateDescription = if (open) "已展開" else "已收合" }) { T(f.head, tWord.bold, mod = Modifier.weight(1f)); T(if (open) "收起來" else "看每一樣", tNote); Ico("chev-d", 14, mod = Modifier.rotate(turn), bold = true) }
    AnimatedVisibility(open, enter = expandVertically(glide()) + fadeIn(), exit = shrinkVertically(glide()) + fadeOut()) { V(10, Modifier.fillMaxWidth().padding(bottom = 12.dp)) { for (l in f.lines) key(l.key) { H(11, Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}) { MiniTile(l.thumb, 44.dp, Paper); V(1, Modifier.weight(1f)) { T(l.name, tWord.semi, max = 1); T(l.text, tTiny, max = 2) }; T(nt(l.n), fat(17), max = 1) } } } }
    Hair(Ink.copy(alpha = 0.14f), Modifier.padding(bottom = 4.dp)); for (m in f.money) row(m.getOrElse(0) { "" }, m.getOrElse(1) { "" })
    AnimatedVisibility(cut > 0) { row("購物金折抵", "−${nt(cut)}") }; if (f.ships) row("運費", "出貨時才算")
}
@Composable private fun Coupon(n: Int, name: String, mod: Modifier) = Ticket(stub = 74.dp, pad = 14.dp, mod = mod.clearAndSetSemantics { contentDescription = "${name}運費券 $n 張" }, side = { T("$name\n運費券", tTiny.semi, align = TextAlign.Center) }) { T("$n", fat(29), if (n == 0) Ink2 else Ink) }
/** 打勾同意。沒打勾就按下一步：外面多一圈紅色 */
@Composable fun Agree(text: String, on: Boolean, miss: Boolean = false, set: (Boolean) -> Unit) { Tick(on)
    H(12, Modifier.fillMaxWidth().press(role = Role.Checkbox) { set(!on) }.heightIn(min = 54.dp).border(if (miss || on) 2.dp else 1.dp, if (miss && !on) StampRed else if (on) Ink else Hair2, RoundedCornerShape(14.dp)).padding(14.dp).semantics { toggleableState = if (on) androidx.compose.ui.state.ToggleableState.On else androidx.compose.ui.state.ToggleableState.Off }) {
        Box(Modifier.size(25.dp).then(if (on) Modifier.round(Ink, 7) else Modifier.border(2.dp, Ink, RoundedCornerShape(7.dp))), Alignment.Center) { if (on) Ico("check", 17, Paper, bold = true) }; T(text, tWord.bold, mod = Modifier.weight(1f))
    }
}

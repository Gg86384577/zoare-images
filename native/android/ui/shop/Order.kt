package tw.zoare.mall

import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.*
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import tw.zoare.mall.brain.*

// ---------- 一張訂單 ----------
/** 一張訂單：現在走到哪 → 要付款／要選寄法／要補運費 → 每一組的進度 → 買了什麼 → 進度紀錄 → 取貨、問我們、取消 */
@Composable fun OrderView(id: String) = Load<Maybe<Order>>("order", argsOf("id" to id)) { m -> val o = m.it; if (o != null) OrderBody(o) else NoOrder(m.gone ?: "") }
@Serializable private class Why(val why: String? = null)
@Composable private fun OrderBody(o: Order) {
    val shell = LocalShell.current; var line by remember { mutableStateOf<Ask?>(null) }; var fee by remember { mutableStateOf(false) }; var sure by remember { mutableStateOf(false) }
    Framed("訂單進度", o.pg, top = {
        H(10, Modifier.fillMaxWidth()) { T(o.line, tNote, mod = Modifier.weight(1f), max = 1); OrderNo(o.id) }
        T(bare(o.head.joinToString("")), ming(30), mod = Modifier.padding(top = 4.dp).headline()); o.eta?.let { T(it, ming(20), mod = Modifier.padding(top = 12.dp)) }; T(o.next, tBody, Ink3, Modifier.padding(top = 12.dp))
        o.seal?.let { H(12, Modifier.fillMaxWidth().padding(top = 16.dp)) { MiniRow(o.thumbs, 52.dp, 3, if (o.off) Shelf else Paper.copy(alpha = 0.55f), Modifier.weight(1f), LocalRoom.current - 190.dp); Stamp(it, 23, side = 12, low = 6, rim = 3f) } }
        o.steps?.let { Stations(it, Modifier.padding(top = 22.dp)) }
        // 已寄出：取貨單，右邊那一截是複製
        o.track?.let { t -> Ticket(Paper, mod = Modifier.padding(top = 22.dp).press(say = "複製寄件單號") { shell.copy(t.no, "已複製寄件單號") }.semantics(mergeDescendants = true) {}, stub = 84.dp, pad = PaddingValues(16.dp), side = { V(3, align = Alignment.CenterHorizontally) { Ico("copy", 24); T("複製", ming(17)) } }) { V(6) { T("到 7-11 取貨", ming(17)); T("7-11 賣貨便寄件單號", tNote); T(narrow(t.no), slim(21).loose(1.286), max = 1); T(t.text, tNote) } } }
    }) {
        o.pay?.let { PayBox(o.id, it) }; o.ask?.let { WaysPart(o.id, it) }; o.fee?.let { FeeBox(it, { line = Ask("問運費", "我們秤好重量會回你金額和怎麼付。", it.ask ?: "", o.zone) }) { fee = true } }
        val parts = o.parts; val soon = o.soon
        if (parts != null) Part(parts.title, sub = parts.sub) { V(12) { for (g in parts.groups) key(g.id) { BatchCard(g) } } }
        else if (soon != null) Panel0(Modifier.semantics(mergeDescendants = true) {}, pad = 18.dp, gap = 6.dp) { T(soon.tag, tNote, Ink2); if (soon.date) T(soon.`when`, fat(34), mod = Modifier.slot(34f)) else T(soon.`when`, ming(23)); T(soon.why, tNote, Ink2) }
        Bought(o)
        Part("進度紀錄", mod = Modifier.spot("s2")) {
            Column { o.log.forEachIndexed { i, s -> TrailRow(s.label, s.note, s.at, s.state, i == o.log.lastIndex, "sky") } }
            Column(Modifier.padding(top = 5.dp)) {
                o.pickup?.let { IconRow("store", it.title, it.text) }
                IconRow("chat", "有問題？用 LINE 問我們", o.help, LineGreen) { line = Ask("問這張訂單", "訂單編號已經幫你寫好，想問什麼接著打就好。", "訂單 ${o.id}，", o.zone) }; Hair()
            }
            if (o.cancel != null) Box(Modifier.fillMaxWidth().press { shell.scope.launch { val w = shell.ask<Why>("cancelWhy", argsOf("id" to o.id)) ?: return@launch; if (w.why != null) shell.say(w.why, "alert") else sure = true } }.heightIn(min = 44.dp), Alignment.Center) { Thin("取消這張訂單", tBody.semi, color = StampRed) }
        }
    }
    line?.let { LineSheet(it) { line = null } }; if (fee) FeeSheet(o.id) { fee = false }
    Asks(if (sure) o.cancel else null, true, { sure = false }) { shell.scope.launch { shell.ask<SaidText>("cancel", argsOf("id" to o.id))?.let { shell.say(it.text, "x") } } }
}
@Composable private fun WaysPart(id: String, a: Order.Ship) = Part("先到的要先寄嗎？") {
    val shell = LocalShell.current; var busy by remember { mutableStateOf("") }; Tick(a.at); T(a.text, tBody)
    Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), Arrangement.spacedBy(8.dp)) { for (w in a.ways) { val on = a.at == w.id
        Box(Modifier.weight(1f).fillMaxHeight().press(role = Role.RadioButton) { if (busy.isEmpty() && !on) { busy = w.id; shell.scope.launch { shell.ask<SaidText>("ship", argsOf("id" to id, "how" to w.id))?.let { shell.say(it.text) }; busy = "" } } }.round(Paper, 6).border(if (on) 2.dp else 1.dp, if (on) Ink else Hair2, RoundedCornerShape(Round.tile)).padding(horizontal = 14.dp, vertical = 15.dp).semantics(mergeDescendants = true) { selected = on }) {
            V(9, Modifier.fillMaxWidth()) { T(w.name, ming(20), mod = Modifier.padding(end = 24.dp)); Price(w.n, 28); T(w.text, tNote, Ink2) }
            Box(Modifier.align(Alignment.TopEnd).offset(2.dp, (-3).dp)) { if (busy == w.id) Spin(18) else if (on) Dot("check", 18) }
        }
    } }
}
@Composable private fun FeeBox(f: Order.Fee, ask: () -> Unit, pay: () -> Unit) { val shell = LocalShell.current
    Panel0(fill = shell.theme["lemon"].soft, pad = 18.dp, gap = 12.dp) {
        T(f.title, ming(20)); f.total?.let { Price(it, 38) }; f.text?.let { T(it, tBody) }; val act = f.act
        if (act != null && f.go != null) Btn(f.go, if (f.main) Kind.INK else if (act == "line") Kind.LINE else Kind.GHOST, icon = if (act == "line") "chat" else null, tall = f.main, wide = f.main || act == "line") { when (act) { "pay", "see" -> shell.go("order", argsOf("id" to (f.id ?: ""))); "line" -> ask(); else -> pay() } }
    }
}
@Composable private fun Bought(o: Order) = Part("買了什麼", "${o.lines.size} 樣", mod = Modifier.spot("s1")) {
    val shell = LocalShell.current
    Column(Modifier.fillMaxWidth()) {
        o.lines.forEachIndexed { i, l -> key(l.key) {
            H(14, Modifier.fillMaxWidth().then(if (l.id != null && l.route != null) Modifier.press(say = "看這個商品") { shell.go(l.route, argsOf("id" to l.id)) } else Modifier).padding(top = if (i == 0) 0.dp else 12.dp, bottom = 12.dp).semantics(mergeDescendants = true) {}) { MiniTile(l.thumb, 64.dp, round = Round.tile); V(4, Modifier.weight(1f)) { T(l.name, tName.semi.loose(1.45), max = 2); for (x in l.text) T(x, tNote, Ink2) }; T(nt(l.n), fat(20), mod = Modifier.digits(20), max = 1) }; Hair()
        } }
    }
    Column(Modifier.fillMaxWidth()) { for (m in o.money) KV(m.getOrElse(0) { "" }, m.getOrElse(1) { "" }) }
    Column(Modifier.fillMaxWidth()) { Hair(mod = Modifier.padding(bottom = 18.dp)); TotalRow(o.total, note = o.noShip) }
    o.due?.let { NoteBox(it, "truck", bold = false) }
}
/** 找不到這張訂單 */
@Composable fun NoOrder(text: String) { val shell = LocalShell.current; Paged("訂單進度", "cover", "找不到\n這張訂單", size = 30, top = { T(text, tBody, mod = Modifier.padding(top = 16.dp)); Btn("看全部訂單", Kind.INK, Modifier.padding(top = 16.dp, bottom = 6.dp), tall = true) { shell.swap(Route("orders")) } }) {} }

/** 付運費：照 LINE 通知的金額填 → 選怎麼付 → 打勾 → 開一張運費單 */
@Composable private fun FeeSheet(id: String, close: () -> Unit) {
    var m by remember { mutableStateOf<Maybe<FeeForm>?>(null) }; val shell = LocalShell.current
    LaunchedEffect(id) { m = try { shell.brain.view<Maybe<FeeForm>>("fee", argsOf("id" to id)) } catch (e: BrainFault) { Maybe(e.text, null) } }
    val f = m?.it; val gone = m?.gone; if (f != null) FeeBody(id, f, close) else if (gone != null) Sheet("付運費", close) { T(gone, tBody) }
}
@Serializable private class NewOrder(val id: String? = null, val reload: String? = null)
@Composable private fun FeeBody(id: String, f: FeeForm, close: () -> Unit) {
    val shell = LocalShell.current; var amount by remember { mutableStateOf(f.amount) }; var agreed by remember { mutableStateOf(false) }; var missed by remember { mutableStateOf(false) }; var why by remember { mutableStateOf<String?>(null) }; var busy by remember { mutableStateOf(false) }
    fun send(shut: () -> Unit) {
        if (busy) return
        if (!agreed) { missed = true; return }
        busy = true
        shell.scope.launch { val (r, no) = shell.attempt<NewOrder>("sendFee", argsOf("id" to id, "amount" to amount)); busy = false; if (r?.id != null) { shut(); shell.go("order", argsOf("id" to r.id)) } else { if (r?.reload != null) { agreed = false; missed = true }; why = r?.reload ?: no } }
    }
    Sheet("付運費", close, stay = busy || amount != f.amount, locked = busy, foot = { val shut = LocalClose.current; Btn(f.go, Kind.INK, Modifier.weight(1f), tall = true, wide = true, busy = busy) { send(shut) } }) {
        f.note?.let { T(it, tBody) }
        FieldBox("運費金額", "", amount, { amount = it.filter { c -> c in '0'..'9' }.take(5); why = null }, f.hint, why, max = 5, keys = KeyboardType.Number, unit = "元")
        PayWay("LINE Pay", null)
        Column(Modifier.fillMaxWidth()) { f.rules.forEachIndexed { i, t -> if (i > 0) Hair(Ink.copy(alpha = 0.12f)); T(t, tName.loose(1.55), mod = Modifier.padding(top = if (i == 0) 0.dp else 9.dp, bottom = 9.dp)) }; Agree(f.agree, agreed, missed) { agreed = it } }
    }
}

// ---------- 訂單查詢 ----------
/** 訂單查詢：等你處理的排最上面 */
@Composable fun OrdersView(notice: String, left: Boolean, first: String) { var status by remember { mutableStateOf(first) }; Load<Orders>("orders", argsOf("status" to status)) { m -> OrdersBody(m, notice, left) { status = it } } }
@Composable private fun OrdersBody(m: Orders, notice: String, left: Boolean, pick: (String) -> Unit) { val shell = LocalShell.current
    Framed("訂單查詢", "alt", bar = { Sorts(m, pick) }, top = {
        T("訂單查詢", ming(34), mod = Modifier.headline()); T(m.title, ming(17), mod = Modifier.padding(top = 14.dp)); T(m.sub, tNote, Ink3, Modifier.padding(top = 2.dp))
    }) { V(14, Modifier.fillMaxWidth()) {
        if (notice.isNotEmpty()) Row(Modifier.fillMaxWidth().round(shell.theme["lemon"].soft, 10).padding(horizontal = 14.dp, vertical = 12.dp), Arrangement.spacedBy(9.dp)) { Ico("alert", 19); V(6, Modifier.weight(1f)) { T(notice, tTiny.loose(1.55)); if (left) Btn("回購物車再送一次", Kind.GHOST, wide = true) { shell.toTab("cart") } } }
        m.empty?.let { e -> V(16, Modifier.padding(top = 22.dp, bottom = 24.dp)) { T(e.title, ming(23)); T(e.text, tBody, Ink2); if (m.at == "all") Btn("去逛逛", Kind.INK, tall = true) { shell.toTab("browse") } else Btn("看全部訂單", Kind.GHOST) { pick("all") } } }
        for (o in m.list) key(o.id) { OrderCard(o) }
    } }
}
/** 全部｜待付款｜處理中｜已完成：剛好排滿一排，往下滑會黏在最上面。每一顆照自己的字多寬，剩下的大家平分 */
@Composable private fun Sorts(m: Orders, pick: (String) -> Unit) { Tick(m.at); Layout({ for (f in m.filters) key(f.id) { val on = f.id == m.at; val fill by animateColorAs(if (on) Ink else Shelf)
    Box(Modifier.heightIn(min = 44.dp).press(role = Role.Tab) { pick(f.id) }.clearAndSetSemantics { contentDescription = "${f.name}，${f.n} 張"; selected = on; role = Role.Tab; onClick { pick(f.id); true } }, Alignment.Center) {
        Row(Modifier.fillMaxWidth().height(34.dp).background(fill, CircleShape).padding(horizontal = 8.dp), Arrangement.spacedBy(5.dp, Alignment.CenterHorizontally), Alignment.CenterVertically) { val ink = if (on) Paper else Ink; T(f.name, if (on) tName.bold else tName.semi, ink, max = 1); T("${f.n}", slim(14), ink, max = 1) }
    } } }, Modifier.fillMaxWidth()) { ms, c ->
        val g = 6.dp.roundToPx(); val own = ms.map { it.maxIntrinsicWidth(c.maxHeight) }; val each = (c.maxWidth - own.sum() - g * (ms.size - 1)) / maxOf(1, ms.size)
        val ps = ms.mapIndexed { i, x -> val w = maxOf(40.dp.roundToPx(), own[i] + each); x.measure(c.copy(minWidth = w, maxWidth = w, minHeight = 0)) }
        layout(c.maxWidth, ps.maxOfOrNull { it.height } ?: 0) { var x = 0; for (q in ps) { q.place(x, 0); x += q.width + g } }
    }
}
@Composable private fun OrderCard(o: Orders.One) { val shell = LocalShell.current; val open = { shell.go("order", argsOf("id" to o.id)) }
    V(14, Modifier.fillMaxWidth().round(Paper, 10).border(1.dp, Hair, RoundedCornerShape(Round.field)).padding(start = 18.dp, end = 18.dp, top = 18.dp, bottom = 16.dp)) {
        V(16, Modifier.fillMaxWidth().press(say = "看這張訂單", run = open).semantics(mergeDescendants = true) {}) {
            H(8, Modifier.fillMaxWidth()) { val off = o.pg == "paper"; Box(Modifier.heightIn(min = 28.dp).background(if (off) Shelf else shell.theme[o.pg].soft, CircleShape).padding(horizontal = 11.dp), Alignment.Center) { T(o.label, tNote.bold.loose(1.55), if (off) Ink2 else Ink, max = 1) }; T(o.say, tNote, Ink2, Modifier.weight(1f), max = 1, align = TextAlign.End, shrink = 0.8f) }
            H(10, Modifier.fillMaxWidth()) { MiniRow(o.thumbs, 56.dp, 3, mod = Modifier.weight(1f), room = LocalRoom.current - 192.dp); Price(o.total, 28) }
            o.mini?.let { MiniSteps(it.states, it.text) }
        }
        H(14, Modifier.fillMaxWidth()) {
            Column(Modifier.weight(1f)) { if (o.track != null) { T("寄件單號", tNote, Ink2); SelectionContainer { T(o.track, slim(13).loose(1.45), Ink2) } } else { o.eta?.let { T(it, ming(14), mod = Modifier.padding(bottom = 2.dp)) }; T(o.text, tNote, Ink2) } }
            if (o.track != null) Btn("複製寄件單號", Kind.GHOST, small = true) { shell.copy(o.track, "已複製寄件單號") } else Btn(o.act, if (o.first) Kind.INK else Kind.GHOST, small = true, run = open)
        }
    }
}

// ---------- 下單完成、付款 ----------
/** 下單完成：收到了 → 怎麼付款 → 回報後五碼。對到帳之後這一頁自己往前走 */
@Composable fun PaidView(id: String, notice: String) = Load<Maybe<Paid>>("paid", argsOf("id" to id)) { m -> val p = m.it; if (p != null) PaidBody(p, notice) else NoOrder(m.gone ?: "") }
@Composable private fun PaidBody(p: Paid, notice: String) { val shell = LocalShell.current; Tick(p.at, HapticFeedbackType.Confirm)
    Paged("下單完成", p.pg, p.title, size = 38, start = { RoundIcon("x", "關閉，回購物車", Modifier.offset(x = (-8).dp)) { shell.back() } }, top = {
        T(p.text, tBody, mod = Modifier.padding(top = 16.dp)); if (notice.isNotEmpty()) NoteBox(notice, "alert", shell.theme["lemon"].soft, Modifier.padding(top = 16.dp), bold = false)
        StepBars(p.step, mod = Modifier.padding(top = 16.dp))
        Ticket(Paper, 104.dp, PaddingValues(start = 18.dp, top = 18.dp, end = 12.dp, bottom = 12.dp), mod = Modifier.padding(top = 18.dp), side = { key(p.seal) { Stamp(p.seal, 19, StampRed, -8f, side = 7, top = 2, low = 4) } }) { Column {
            MiniRow(p.thumbs, 46.dp, 3, room = LocalRoom.current - 190.dp); T(p.stub, tNote, Ink2, Modifier.padding(top = 6.dp))
            V(4, Modifier.padding(top = 12.dp).semantics(mergeDescendants = true) {}) { T(p.label, tNote); Box(Modifier.height(29.dp), Alignment.BottomStart) { Price(p.total, 38) } }; OrderNo(p.id, Hair2, Modifier.padding(top = 4.dp))
        } }
    }) { V(36, Modifier.fillMaxWidth().animateContentSize(glide())) {
        p.pay?.let { PayBox(p.id, it, Modifier.spot("s1")) }
        p.after?.let { a -> if (a.say != null) NoteBox(a.say, bold = false) else Part(a.title ?: "", sub = a.sub, gap = 12.dp) { for (g in a.groups) key(g.id) { BatchCard(g) }; a.note?.let { T(it, tNote, Ink2) } } }
        H(8, Modifier.fillMaxWidth()) { Btn("看訂單", Kind.GHOST, Modifier.weight(1f), wide = true) { shell.swap(Route("order", argsOf("id" to p.id))) }; Btn("繼續逛", Kind.GHOST, Modifier.weight(1f), wide = true) { shell.back(); shell.toTab("browse") } }
    } }
}

/** 怎麼付款、填後五碼回報；回報過了是「核對中」，對到帳是一句話 */
@Composable fun PayBox(id: String, pay: Pay, mod: Modifier = Modifier) = Box(mod.fillMaxWidth()) { when (pay.state) {
    "check" -> Checking(id, pay)
    "paid" -> NoteBox("已確認收款 ${nt(pay.total)}${pay.five?.let { "（後五碼 $it）" } ?: ""}。", "check", bold = false)
    else -> Asking(id, pay)
} }
@Composable private fun Checking(id: String, pay: Pay) = V(16, Modifier.fillMaxWidth()) {
    var line by remember { mutableStateOf<Ask?>(null) }; val still = LocalStill.current
    @Composable fun pair(k: String, v: String) = V(7, Modifier.semantics(mergeDescendants = true) {}) { T(k, tNote, Ink2); T(v, fat(26), mod = Modifier.digits(26)) }
    Title(pay.title ?: "", mod = Modifier.semantics { liveRegion = LiveRegionMode.Polite }); val x = if (still) null else rememberInfiniteTransition("check").animateFloat(0f, 1f, infiniteRepeatable(tween(1100, easing = FastOutSlowInEasing), RepeatMode.Reverse), label = "check")
    Box(Modifier.fillMaxWidth().height(8.dp).drawBehind { val r = CornerRadius(size.height / 2); drawRoundRect(Track, cornerRadius = r); drawRoundRect(Ink, Offset(size.width * 0.6f * (x?.value ?: 0.5f), 0f), Size(size.width * 0.4f, size.height), r) }.semantics { contentDescription = "核對中" })
    H(40) { pay.five?.let { pair("後五碼", it) }; pair("金額", nt(pay.total)) }; pay.text?.let { T(it, tNote, Ink2) }
    if (pay.line) Btn("打開 LINE 傳截圖", Kind.LINE, icon = "chat", wide = true) { line = Ask("用 LINE 傳截圖", "把付款截圖傳給我們，對帳會快一點。", "訂單 $id，付款截圖：", "") }
    line?.let { LineSheet(it) { line = null } }
}
@Composable private fun Asking(id: String, pay: Pay) = V(16, Modifier.fillMaxWidth()) {
    val shell = LocalShell.current; var five by remember { mutableStateOf("") }; var why by remember { mutableStateOf<String?>(null) }; var busy by remember { mutableStateOf(false) }; Drafting(five.isNotEmpty())
    H(8, Modifier.fillMaxWidth()) { Title(pay.title ?: "", mod = Modifier.weight(1f)); if (!pay.live) Tag("示範資料") }
    // 要付多少：數字最大，旁邊可以複製
    V(8, Modifier.fillMaxWidth().round(Shelf, 10).padding(18.dp)) { T("要付的金額", tNote, Ink2); H(8, Modifier.fillMaxWidth()) { Box(Modifier.weight(1f).padding(top = 7.dp)) { Price(pay.total, 38) }; CopyButton("金額", pay.total.toString()) } }
    if (pay.rows.isNotEmpty()) Column(Modifier.fillMaxWidth()) { for (r in pay.rows) { Bank(r); Hair() } }
    pay.text?.let { NoteBox(it, bold = false) }; Dashes(color = Hair2, mod = Modifier.padding(vertical = 4.dp))
    V(6, Modifier.fillMaxWidth()) { T(pay.label ?: "", tName.bold, mod = Modifier.clearAndSetSemantics {}); FiveBox(five, why != null) { five = it; why = null }; val w = why; if (w != null) BadLine(w) else pay.hint?.let { T(it, tNote, Ink2) } }
    Btn(pay.go ?: "回報付款", Kind.INK, tall = true, wide = true, busy = busy) { busy = true; shell.scope.launch { val (r, no) = shell.attempt<SaidText>("pay", argsOf("id" to id, "five" to five)); busy = false; if (r == null) why = no } }          // 做好了不跳提示：這一塊自己會變成「正在核對你的付款」，跳出來反而蓋住下面的「看訂單」
}
/** 付款資料的一行：付款連結是一顆按鈕；以前選轉帳的單，帳號最大、可以複製 */
@Composable private fun Bank(r: Pay.Row) { val shell = LocalShell.current; @Composable fun name(mod: Modifier = Modifier) = T(r.k, tName.loose(1.55), Ink2, mod)
    if (r.href != null) V(6, Modifier.fillMaxWidth().padding(top = 8.dp, bottom = 15.dp)) { if (r.k.isNotEmpty()) name(); Btn("打開付款頁", Kind.GHOST, wide = true) { shell.kit.open(r.href) } }
    else if (r.copy != null) Column(Modifier.fillMaxWidth().padding(top = 4.dp, bottom = 13.dp)) { name(); H(8, Modifier.fillMaxWidth()) { SelectionContainer(Modifier.weight(1f)) { T(r.v, slim(21), max = 1) }; CopyButton(r.k, r.copy) } }
    else Row(Modifier.fillMaxWidth().padding(vertical = 10.15.dp), Arrangement.spacedBy(12.dp)) { if (r.k.isNotEmpty()) name(Modifier.widthIn(min = 52.dp).alignByBaseline()); T(r.v, tName.semi.loose(1.55), mod = Modifier.weight(1f).alignByBaseline()) }
}
@Composable fun CopyButton(name: String, text: String, back: Color = Paper) { val shell = LocalShell.current; val go = buzz()
    Box(Modifier.press { go(HapticFeedbackType.Confirm); shell.copy(text, "已複製$name") }.sizeIn(minWidth = 60.dp, minHeight = 44.dp).background(back, CircleShape).border(1.dp, Hair2, CircleShape).padding(horizontal = 14.dp).semantics { contentDescription = "複製$name" }, Alignment.Center) { T("複製", tNote.bold.loose(1.2), max = 1) }
}
/** 訂單編號：點一下複製。line＝字下面那條細線（放在有顏色的紙上要深一點） */
@Composable fun OrderNo(id: String, line: Color = DarkLine, mod: Modifier = Modifier) { val shell = LocalShell.current; H(6, mod.press { shell.copy(id, "已複製訂單編號") }.heightIn(min = 44.dp).semantics { contentDescription = "複製訂單編號 $id" }) { Thin(id, slim(13).loose(1.6), line); Ico("copy", 19, line = 1.8f) } }

/** 一張訂單裡的一組走到哪：湊單組看幾 %，其他看什麼時候寄（女裝的單，這一句也是粗的） */
@Composable fun BatchCard(g: Batch) = Panel0(pad = 16.dp, gap = 11.dp) {
    val shell = LocalShell.current
    H(12, Modifier.fillMaxWidth()) { T(g.title, ming(17), mod = Modifier.weight(1f), max = 2); if (g.num) T(g.tag, fat(22), mod = Modifier.digits(22), max = 1) else Box(Modifier.heightIn(min = 22.dp).round(Paper, 5).padding(horizontal = 7.dp), Alignment.Center) { T(g.tag, tTiny.semi.loose(1.2), max = 1) } }
    if (g.bar) Bar(g.pct, least = 4)
    Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(12.dp)) {
        Column(Modifier.weight(1f)) {
            g.eta?.let { CompositionLocalProvider(LocalLight provides false) { T(it, ming(14), mod = Modifier.padding(bottom = 2.dp)) } }; T(g.text, tNote.loose(1.6), Ink2); g.count?.let { T(it, tNote.loose(1.6), Ink2) }
            g.trk?.let { t -> H(6, Modifier.height(34.dp).wrapContentHeight(Alignment.Top, unbounded = true).press { shell.copy(t, "已複製寄件單號") }.heightIn(min = 44.dp).semantics { contentDescription = "複製寄件單號 $t" }) { T("寄件單號", tTiny.semi); Thin(t, slim(12), Ink); Ico("copy", 14) } }
        }
        if (g.thumbs.isNotEmpty()) MiniRow(g.thumbs, 44.dp, 2, Paper, room = 144.dp)
    }
}

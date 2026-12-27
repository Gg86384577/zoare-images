package tw.zoare.mall

import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.*
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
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
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.input.KeyboardType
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
        H(10, Modifier.fillMaxWidth()) { T(o.line, tNote.medium, mod = Modifier.weight(1f), max = 1); OrderNo(o.id) }
        T(o.head.joinToString(""), ming(30), mod = Modifier.headline()); o.eta?.let { T(it, ming(20), mod = Modifier.padding(top = 10.dp)) }; T(o.next, tWord.medium.loose(1.55), Ink3, Modifier.padding(top = 10.dp))
        o.seal?.let { H(12, Modifier.fillMaxWidth().padding(top = 14.dp, end = 6.dp)) { MiniRow(o.thumbs, 52.dp, 3, if (o.off) Shelf else Paper.copy(alpha = 0.55f), Modifier.weight(1f)); Stamp(it, 23) } }
        o.steps?.let { Stations(it, Modifier.padding(top = 20.dp)) }
        // 已寄出：取貨單，右邊那一截是複製
        o.track?.let { t -> Ticket(Paper, mod = Modifier.padding(top = 20.dp).press(say = "複製寄件單號") { shell.copy(t.no, "已複製寄件單號") }.semantics(mergeDescendants = true) {}, stub = 84.dp, pad = PaddingValues(16.dp), side = { V(7, align = Alignment.CenterHorizontally) { Ico("copy", 20); T("複製", tName.bold) } }) { V(4) { T("到 7-11 取貨", ming(17)); T("7-11 賣貨便寄件單號", tNote.medium, Ink2); T(t.no, slim(21)); T(t.text, tNote.medium, Ink2) } } }
    }) {
        o.pay?.let { PayBox(o.id, it) }; o.ask?.let { WaysPart(o.id, it) }; o.fee?.let { FeeBox(it, { line = Ask("問運費", "我們秤好重量會回你金額和怎麼付。", it.ask ?: "", o.zone) }) { fee = true } }
        val parts = o.parts; val soon = o.soon
        if (parts != null) Part(parts.title, sub = parts.sub) { V(12) { for (g in parts.groups) key(g.id) { BatchCard(g) } } }
        else if (soon != null) Panel0(Modifier.semantics(mergeDescendants = true) {}, pad = 18.dp, gap = 6.dp) { T(soon.tag, tNote.medium, Ink2); T(soon.`when`, if (soon.date) fat(34) else ming(23)); T(soon.why, tNote.medium, Ink2) }
        Bought(o)
        Part("進度紀錄", mod = Modifier.spot("s2")) {
            Column { o.log.forEachIndexed { i, s -> TrailRow(s.label, s.note, s.at, s.state, i == o.log.lastIndex, "sky") } }
            Column(Modifier.padding(top = 14.dp)) {
                o.pickup?.let { IconRow("store", it.title, it.text) }
                IconRow("chat", "有問題？用 LINE 問我們", o.help, LineGreen) { line = Ask("問這張訂單", "訂單編號已經幫你寫好，想問什麼接著打就好。", "訂單 ${o.id}，", o.zone) }; Hair()
            }
            if (o.cancel != null) Box(Modifier.fillMaxWidth().press { shell.scope.launch { val w = shell.ask<Why>("cancelWhy", argsOf("id" to o.id)) ?: return@launch; if (w.why != null) shell.say(w.why, "alert") else sure = true } }.heightIn(min = 48.dp), Alignment.Center) { T("取消這張訂單", tWord.bold, StampRed, under = true) }
        }
    }
    line?.let { LineSheet(it) { line = null } }; if (fee) FeeSheet(o.id) { fee = false }
    Asks(if (sure) o.cancel else null, true, { sure = false }) { shell.scope.launch { shell.ask<SaidText>("cancel", argsOf("id" to o.id))?.let { shell.say(it.text, "x") } } }
}
@Composable private fun WaysPart(id: String, a: Order.Ship) = Part("先到的要先寄嗎？", sub = a.text) {
    val shell = LocalShell.current; var busy by remember { mutableStateOf("") }; Tick(a.at)
    Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), Arrangement.spacedBy(10.dp)) { for (w in a.ways) { val on = a.at == w.id
        Box(Modifier.weight(1f).fillMaxHeight().press(role = Role.RadioButton) { if (busy.isEmpty() && !on) { busy = w.id; shell.scope.launch { shell.ask<SaidText>("ship", argsOf("id" to id, "how" to w.id))?.let { shell.say(it.text) }; busy = "" } } }.border(if (on) 2.dp else 1.dp, if (on) Ink else Hair2, RoundedCornerShape(Round.tile)).padding(15.dp).semantics(mergeDescendants = true) { selected = on }) {
            V(5, Modifier.fillMaxWidth()) { T(w.name, ming(18), mod = Modifier.padding(end = 24.dp)); Price(w.n, 28); T(w.text, tNote, Ink2) }
            Box(Modifier.align(Alignment.TopEnd)) { if (busy == w.id) Spin(20) else if (on) Dot("check", 21) }
        }
    } }
}
@Composable private fun FeeBox(f: Order.Fee, ask: () -> Unit, pay: () -> Unit) { val shell = LocalShell.current
    Panel0(fill = shell.theme["lemon"].soft, pad = 18.dp, gap = 8.dp) {
        T(f.title, ming(20)); f.total?.let { Price(it, 38) }; f.text?.let { T(it, tWord) }; val act = f.act
        if (act != null && f.go != null) Btn(f.go, if (f.main) Kind.INK else if (act == "line") Kind.LINE else Kind.GHOST, Modifier.padding(top = 6.dp), tall = f.main, wide = f.main || act == "line") { when (act) { "pay", "see" -> shell.go("order", argsOf("id" to (f.id ?: ""))); "line" -> ask(); else -> pay() } }
    }
}
@Composable private fun Bought(o: Order) = Part("買了什麼", "${o.lines.size} 樣", mod = Modifier.spot("s1")) {
    val shell = LocalShell.current
    Column {
        for (l in o.lines) key(l.key) {
            H(14, Modifier.fillMaxWidth().then(if (l.id != null && l.route != null) Modifier.press(say = "看這個商品") { shell.go(l.route, argsOf("id" to l.id)) } else Modifier).padding(vertical = 12.dp).semantics(mergeDescendants = true) {}) { MiniTile(l.thumb, 64.dp); V(1, Modifier.weight(1f)) { T(l.name, tName.semi, max = 2); for (x in l.text) T(x, tNote.medium, Ink2) }; T(nt(l.n), fat(20), max = 1) }; Hair()
        }
        Column(Modifier.padding(vertical = 10.dp)) { for (m in o.money) KV(m.getOrElse(0) { "" }, m.getOrElse(1) { "" }) }; Hair(mod = Modifier.padding(bottom = 16.dp)); TotalRow(o.total, note = o.noShip)
        o.due?.let { NoteBox(it, "truck", mod = Modifier.padding(top = 14.dp), bold = false) }
    }
}
/** 找不到這張訂單 */
@Composable fun NoOrder(text: String) { val shell = LocalShell.current; Paged("訂單進度", "cover", "找不到\n這張訂單", top = { T(text, tWord.medium.loose(1.55), mod = Modifier.padding(top = 10.dp)); Btn("看全部訂單", Kind.INK, Modifier.padding(top = 20.dp)) { shell.swap(Route("orders")) } }) {} }

/** 付運費：照 LINE 通知的金額填 → 選怎麼付 → 打勾 → 開一張運費單 */
@Composable private fun FeeSheet(id: String, close: () -> Unit) {
    var m by remember { mutableStateOf<Maybe<FeeForm>?>(null) }; val shell = LocalShell.current
    LaunchedEffect(id) { m = try { shell.brain.view<Maybe<FeeForm>>("fee", argsOf("id" to id)) } catch (e: BrainFault) { Maybe(e.text, null) } }
    val f = m?.it; val gone = m?.gone; if (f != null) FeeBody(id, f, close) else if (gone != null) Sheet("付運費", close) { T(gone, tBody) }
}
@Serializable private class NewOrder(val id: String? = null, val reload: String? = null)
@Composable private fun FeeBody(id: String, f: FeeForm, close: () -> Unit) {
    val shell = LocalShell.current; var amount by remember { mutableStateOf(f.amount) }; var way by remember { mutableStateOf("bank") }; var agreed by remember { mutableStateOf(false) }; var missed by remember { mutableStateOf(false) }; var why by remember { mutableStateOf<String?>(null) }; var busy by remember { mutableStateOf(false) }
    Sheet("付運費", close, stay = busy || amount != f.amount, locked = busy) {
        val shut = LocalClose.current
        f.note?.let { NoteBox(it, bold = false) }
        FieldBox("運費金額（元）", "例如 460", amount, { amount = it.filter { c -> c in '0'..'9' }.take(5); why = null }, f.hint, why, max = 5, keys = KeyboardType.Number)
        Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), Arrangement.spacedBy(10.dp)) { Choice("銀行轉帳", null, way == "bank", Modifier.weight(1f).fillMaxHeight()) { way = "bank" }; Choice("LINE Pay", null, way == "linepay", Modifier.weight(1f).fillMaxHeight()) { way = "linepay" } }
        V(8) { for (t in f.rules) DotLine(t, tNote, 4) }; Agree(f.agree, agreed, missed) { agreed = it }
        Btn(f.go, Kind.INK, tall = true, wide = true, busy = busy) {
            if (busy) return@Btn
            if (!agreed) { missed = true; return@Btn }
            busy = true
            shell.scope.launch { val (r, no) = shell.attempt<NewOrder>("sendFee", argsOf("id" to id, "amount" to amount, "pay" to way)); busy = false; if (r?.id != null) { shut(); shell.go("order", argsOf("id" to r.id)) } else { if (r?.reload != null) { agreed = false; missed = true }; why = r?.reload ?: no } }
        }
    }
}

// ---------- 訂單查詢 ----------
/** 訂單查詢：等你處理的排最上面 */
@Composable fun OrdersView(notice: String, left: Boolean, first: String) { var status by remember { mutableStateOf(first) }; Load<Orders>("orders", argsOf("status" to status)) { m -> OrdersBody(m, notice, left) { status = it } } }
@Composable private fun OrdersBody(m: Orders, notice: String, left: Boolean, pick: (String) -> Unit) { val shell = LocalShell.current
    Paged("訂單查詢", "alt", gap = 14.dp, top = { T(m.title, ming(17), mod = Modifier.padding(top = 12.dp)); T(m.sub, tNote.medium, Ink3, Modifier.padding(top = 2.dp)) }) { V(14, Modifier.fillMaxWidth()) {
        H(8, Modifier.bleed().horizontalScroll(rememberScrollState()).padding(horizontal = Side)) { for (f in m.filters) Chip("${f.name} ${f.n}", f.id == m.at) { pick(f.id) } }
        if (notice.isNotEmpty()) Panel0(fill = shell.theme["lemon"].soft, gap = 10.dp) { Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { Ico("alert", 18, mod = Modifier.padding(top = 1.dp)); T(notice, tWord.semi) }; if (left) Btn("回購物車再送一次", Kind.GHOST) { shell.toTab("cart") } }
        m.empty?.let { e -> V(8, Modifier.padding(vertical = 24.dp)) { T(e.title, ming(23)); T(e.text, tBody, Ink2); if (m.at == "all") Btn("去逛逛", Kind.INK, Modifier.padding(top = 10.dp)) { shell.toTab("browse") } else Btn("看全部訂單", Kind.GHOST, Modifier.padding(top = 10.dp)) { pick("all") } } }
        for (o in m.list) key(o.id) { OrderCard(o) }
    } }
}
@Composable private fun OrderCard(o: Orders.One) { val shell = LocalShell.current; val open = { shell.go("order", argsOf("id" to o.id)) }
    V(14, Modifier.fillMaxWidth().round(Paper, 10).border(1.dp, Hair, RoundedCornerShape(Round.field)).padding(start = 18.dp, end = 18.dp, top = 18.dp, bottom = 16.dp)) {
        V(16, Modifier.fillMaxWidth().press(say = "看這張訂單", run = open).semantics(mergeDescendants = true) {}) {
            H(8, Modifier.fillMaxWidth()) { val off = o.pg == "paper"; T(o.label, tNote.bold, if (off) Ink2 else Ink, Modifier.background(if (off) Shelf else shell.theme[o.pg].soft, CircleShape).padding(horizontal = 11.dp, vertical = 5.dp), max = 1); Spacer(Modifier.weight(1f)); T(o.say, tNote.medium, Ink2, max = 1, shrink = 0.8f) }
            H(10, Modifier.fillMaxWidth()) { MiniRow(o.thumbs, 52.dp, 3, mod = Modifier.weight(1f)); Price(o.total, 26) }
            o.mini?.let { MiniSteps(it.states, it.text) }
        }
        H(14, Modifier.fillMaxWidth()) {
            V(2, Modifier.weight(1f)) { if (o.track != null) { T("寄件單號", tNote.medium, Ink2); SelectionContainer { T(o.track, slim(17)) } } else { o.eta?.let { T(it, ming(15)) }; T(o.text, tNote.medium.loose(1.5), Ink2) } }
            if (o.track != null) Btn("複製單號", Kind.GHOST) { shell.copy(o.track, "已複製寄件單號") } else Btn(o.act, if (o.first) Kind.INK else Kind.GHOST, run = open)
        }
    }
}

// ---------- 下單完成、付款 ----------
/** 下單完成：收到了 → 怎麼付款 → 回報後五碼。對到帳之後這一頁自己往前走 */
@Composable fun PaidView(id: String, notice: String) = Load<Maybe<Paid>>("paid", argsOf("id" to id)) { m -> val p = m.it; if (p != null) PaidBody(p, notice) else NoOrder(m.gone ?: "") }
@Composable private fun PaidBody(p: Paid, notice: String) { val shell = LocalShell.current; Tick(p.at, HapticFeedbackType.Confirm)
    Paged("下單完成", p.pg, p.title, start = { RoundIcon("x", "關閉，回購物車") { shell.back() } }, top = {
        T(p.text, tWord.medium.loose(1.55), Ink3, Modifier.padding(top = 8.dp)); if (notice.isNotEmpty()) NoteBox(notice, "alert", shell.theme["lemon"].soft, Modifier.padding(top = 12.dp))
        StepBars(p.step, mod = Modifier.padding(top = 20.dp))
        Ticket(Paper, 104.dp, mod = Modifier.padding(top = 18.dp), side = { key(p.seal) { Stamp(p.seal, 19, StampRed, -8f) } }) { V(8) { MiniRow(p.thumbs, 46.dp, 3); T(p.stub, tNote.medium, Ink2); V(1, Modifier.padding(top = 4.dp).semantics(mergeDescendants = true) {}) { T(p.label, tNote.medium); Price(p.total, 38) }; OrderNo(p.id) } }
    }) { V(44, Modifier.fillMaxWidth().animateContentSize(glide())) {
        p.pay?.let { PayBox(p.id, it, Modifier.spot("s1")) }
        p.after?.let { a -> if (a.say != null) Done(a.say) else Part(a.title ?: "", sub = a.sub) { for (g in a.groups) key(g.id) { BatchCard(g) }; a.note?.let { T(it, tNote, Ink2) } } }
        H(10, Modifier.fillMaxWidth()) { Btn("看訂單", Kind.GHOST, Modifier.weight(1f), wide = true) { shell.swap(Route("order", argsOf("id" to p.id))) }; Btn("繼續逛", Kind.GHOST, Modifier.weight(1f), wide = true) { shell.back(); shell.toTab("browse") } }
    } }
}
/** 綠色的一句：做好了 */
@Composable private fun Done(text: String) = H(9, Modifier.fillMaxWidth().round(LocalShell.current.theme["alt"].soft, 10).padding(15.dp)) { Dot("check", 19); T(text, tWord.semi, mod = Modifier.weight(1f)) }

/** 怎麼付款、填後五碼回報；回報過了是「核對中」，對到帳是一句話 */
@Composable fun PayBox(id: String, pay: Pay, mod: Modifier = Modifier) = Box(mod.fillMaxWidth()) { when (pay.state) {
    "check" -> Checking(id, pay)
    "paid" -> Done("已確認收款 ${nt(pay.total)}${pay.five?.let { "（後五碼 $it）" } ?: ""}。")
    else -> Asking(id, pay)
} }
@Composable private fun Checking(id: String, pay: Pay) = V(14, Modifier.fillMaxWidth()) {
    var line by remember { mutableStateOf<Ask?>(null) }; val still = LocalStill.current
    @Composable fun pair(k: String, v: String) = V(2, Modifier.semantics(mergeDescendants = true) {}) { T(k, tNote, Ink2); T(v, fat(25)) }
    Title(pay.title ?: "", mod = Modifier.semantics { liveRegion = LiveRegionMode.Polite }); val x = if (still) null else rememberInfiniteTransition("check").animateFloat(0f, 1f, infiniteRepeatable(tween(1100, easing = FastOutSlowInEasing), RepeatMode.Reverse), label = "check")
    Box(Modifier.fillMaxWidth().height(9.dp).drawBehind { val r = CornerRadius(size.height / 2); drawRoundRect(Track, cornerRadius = r); drawRoundRect(Ink, Offset(size.width * 0.68f * (x?.value ?: 0.5f), 0f), Size(size.width * 0.32f, size.height), r) }.semantics { contentDescription = "核對中" })
    H(34) { pay.five?.let { pair("後五碼", it) }; pair("金額", nt(pay.total)) }; pay.text?.let { T(it, tNote, Ink2) }
    if (pay.line) Btn("打開 LINE 傳截圖", Kind.LINE, icon = "chat", wide = true) { line = Ask("用 LINE 傳截圖", "把匯款截圖傳給我們，對帳會快一點。", "訂單 $id，匯款截圖：", "") }
    line?.let { LineSheet(it) { line = null } }
}
@Composable private fun Asking(id: String, pay: Pay) = V(16, Modifier.fillMaxWidth()) {
    val shell = LocalShell.current; var five by remember { mutableStateOf("") }; var why by remember { mutableStateOf<String?>(null) }; var busy by remember { mutableStateOf(false) }; Drafting(five.isNotEmpty())
    H(8, Modifier.fillMaxWidth()) { Title(pay.title ?: "", mod = Modifier.weight(1f)); if (!pay.live) T("示範資料", tTiny.bold, mod = Modifier.background(shell.theme["lemon"].soft, RoundedCornerShape(Round.badge)).padding(horizontal = 9.dp, vertical = 5.dp), max = 1) }
    H(8, Modifier.fillMaxWidth().round(Shelf, 10).padding(18.dp)) { V(4, Modifier.weight(1f).semantics(mergeDescendants = true) {}) { T("要付的金額", tNote.medium, Ink2); Price(pay.total, 30) }; CopyButton("金額", pay.total.toString()) }
    if (pay.rows.isNotEmpty()) Column { for (r in pay.rows) { Bank(r); Hair() } }
    pay.text?.let { NoteBox(it, bold = false) }; Dashes(mod = Modifier.padding(vertical = 6.dp))
    V(9, Modifier.fillMaxWidth()) { T(pay.label ?: "", tName.bold, mod = Modifier.clearAndSetSemantics {}); FiveBox(five, why != null) { five = it; why = null }; val w = why; if (w != null) BadLine(w) else pay.hint?.let { T(it, tNote, Ink2) } }
    Btn(pay.go ?: "回報匯款", Kind.INK, tall = true, wide = true, busy = busy) { busy = true; shell.scope.launch { val (r, no) = shell.attempt<SaidText>("pay", argsOf("id" to id, "five" to five)); busy = false; if (r == null) why = no } }          // 做好了不跳提示：這一塊自己會變成「正在核對你的付款」，跳出來反而蓋住下面的「看訂單」
}
@Composable private fun Bank(r: Pay.Row) { val shell = LocalShell.current
    if (r.href != null) V(8, Modifier.fillMaxWidth().padding(vertical = 11.dp)) { if (r.k.isNotEmpty()) T(r.k, tNote, Ink2); Btn("打開付款頁", Kind.GHOST, wide = true) { shell.kit.open(r.href) } }
    else if (r.copy != null) H(8, Modifier.fillMaxWidth().padding(vertical = 11.dp)) { V(3, Modifier.weight(1f)) { T(r.k, tName, Ink2); SelectionContainer { T(r.v, slim(21)) } }; CopyButton(r.k, r.copy) }
    else Row(Modifier.fillMaxWidth().padding(vertical = 11.dp), Arrangement.spacedBy(14.dp)) { if (r.k.isNotEmpty()) T(r.k, tName, Ink2, Modifier.width(52.dp).alignByBaseline()); T(r.v, tName.semi, mod = Modifier.weight(1f).alignByBaseline()) }
}
@Composable fun CopyButton(name: String, text: String, back: Color = Paper) { val shell = LocalShell.current; val go = buzz()
    Box(Modifier.press { go(HapticFeedbackType.Confirm); shell.copy(text, "已複製$name") }.heightIn(min = 44.dp).background(back, CircleShape).border(1.dp, Hair2, CircleShape).padding(horizontal = 18.dp).semantics { contentDescription = "複製$name" }, Alignment.Center) { T("複製", tNote.bold, max = 1) }
}
/** 訂單編號：點一下複製 */
@Composable fun OrderNo(id: String) { val shell = LocalShell.current; H(7, Modifier.press { shell.copy(id, "已複製訂單編號") }.heightIn(min = 44.dp).semantics { contentDescription = "複製訂單編號 $id" }) { T(id, slim(14), under = true, max = 1); Ico("copy", 15) } }

/** 一張訂單裡的一組走到哪：湊單組看幾 %，其他看什麼時候寄 */
@Composable fun BatchCard(g: Batch) = Panel0(gap = 11.dp) {
    val shell = LocalShell.current
    H(8, Modifier.fillMaxWidth()) { T(g.title, ming(17), mod = Modifier.weight(1f), max = 2); if (g.num) T(g.tag, fat(22), max = 1) else T(g.tag, tTiny.semi, mod = Modifier.round(Paper, 5).padding(horizontal = 8.dp, vertical = 4.dp), max = 1) }
    if (g.bar) Bar(maxOf(4, g.pct), back = Shelf2)
    Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(12.dp)) {
        V(3, Modifier.weight(1f)) {
            g.eta?.let { T(it, ming(15)) }; T(g.text, tNote.medium.loose(1.55), Ink2); g.count?.let { T(it, tNote.medium, Ink2) }
            g.trk?.let { t -> H(5, Modifier.press { shell.copy(t, "已複製寄件單號") }.heightIn(min = 44.dp).semantics { contentDescription = "複製寄件單號 $t" }) { T("寄件單號", tNote); T(t, slim(14)); Ico("copy", 14) } }
        }
        if (g.thumbs.isNotEmpty()) MiniRow(g.thumbs, 44.dp, 2, Paper)
    }
}

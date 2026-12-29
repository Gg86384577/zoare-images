package tw.zoare.mall

import androidx.compose.animation.*
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.abs
import kotlin.math.min
import tw.zoare.mall.brain.*

/** 整理喊單：留言貼上來 → 自動整理成一筆一筆 → 記下來 → 每款喊幾件、每位客人收多少 → 不夠的加進購物車 */
@Composable fun PlusView(by: String = "") {
    val shell = LocalShell.current; val scope = rememberCoroutineScope(); val keys = LocalFocusManager.current; val page = rememberPage(); val focus = remember { FocusRequester() }
    var side by remember { mutableStateOf(if (by == "buyer") "buyer" else "item") }; var text by remember { mutableStateOf("") }; var read by remember { mutableStateOf("") }          // read＝上一次整理的是哪一段留言
    var bad by remember { mutableStateOf<String?>(null) }; var shook by remember { mutableIntStateOf(0) }; var ways by remember { mutableStateOf<Map<String, String>>(emptyMap()) }          // ways＝每位客人選了哪種取貨方式
    var open by remember { mutableStateOf<Set<String>?>(null) }; var fix by remember { mutableStateOf<Plus.Said?>(null) }; var ask by remember { mutableStateOf<Pair<String, Sure>?>(null) }
    LaunchedEffect(Unit) { shell.act("plusOpen") }
    Load<Plus>("plusone", argsOf("ways" to ways)) { m -> val fill = m.fill; val last = remember { arrayOfNulls<Plus.Draft>(1) }; if (m.draft != null) last[0] = m.draft
        Framed("整理喊單", "pink", state = page, float = true, dock = if (fill == null) null else ({ FillBar(fill) }), top = {
            T("整理喊單", ming(34), mod = Modifier.headline()); T("留言貼上來，自動整理好", tName.loose(1.6), Ink3, Modifier.padding(top = 6.dp)); Rail(min(m.steps.size, m.step + 1), m.steps, mod = Modifier.padding(top = 14.dp))
        }) {
            if (m.can) { val clean = text.isBlank(); val strong = if (clean) m.draft == null && fill == null else m.draft == null || text != read
                V(12, Modifier.spot("text").tuck(10.dp, 0.dp).padding(bottom = 16.dp)) {
                    V(10) { Title("客人的留言"); FieldBox("客人的留言", "例：小安 +2 美樂蒂吊飾", text, { v -> text = v; bad = null }, m.hint, bad, max = 6000, lines = 4, quiet = true, focus = focus, mod = Modifier.shake(times = shook), low = 137.dp, roomy = true) }
                    H(8) {
                        if (m.demo) Btn("貼上示範留言", Kind.GHOST, Modifier.weight(1f), wide = true) { scope.launch { shell.ask<Words0>("plusSample")?.let { s -> text = s.text; shell.say("示範留言貼好了，按「自動整單」") } } }
                        Btn("自動整單", if (strong) Kind.INK else Kind.GHOST, Modifier.weight(1f), wide = true, tail = "arrow-r") { if (text.isBlank()) { bad = m.empty; shook++ } else { keys.clearFocus(); read = text; scope.launch { shell.act("plusRead", argsOf("text" to text)); delay(250); page.jump("draft") } } }
                    }
                }
            } else Part("先上架商品，才能整單", mod = Modifier.tuck(10.dp, 0.dp).padding(bottom = 16.dp)) { T("整單是拿你上架的商品去對留言裡的品名。現在沒有在賣的商品。", tName, Ink2); Btn("去上架商品", Kind.INK, tail = "arrow-r") { shell.go("library") } }
            m.lost?.let { l -> LostPart(l) }
            m.wait?.let { w -> NoteBox(w, "refresh", bold = false) }
            AnimatedVisibility(m.draft != null, Modifier.spot("draft"), fadeIn() + slideInVertically(glide()) { 48 } + expandVertically(glide()), fadeOut() + shrinkVertically(glide())) { last[0]?.let { d -> DraftPart(d, { r -> fix = r }) { scope.launch { shell.ask<Words0>("plusKeep")?.let { k -> text = ""; read = ""; shell.say(k.text); delay(300); page.jump("roll") } } } } }
            V(16, Modifier.spot("roll")) {
                H(12, Modifier.fillMaxWidth().heightIn(min = 32.dp)) { Title("這團的喊單", mod = Modifier.weight(1f)); m.state?.let { s -> StateMark(s, m.short) } }
                m.closed?.let { c -> Panel0(Modifier.semantics(mergeDescendants = true) {}, pad = 18.dp) { H(12) { V(4, Modifier.weight(1f)) { T("上一團結束了", ming(17)); T(c, tNote, Ink2) }; Stamp("完成", 15, turn = -5f, side = 7, top = 1, rim = 1.5f, low = 3) } } }
                if (m.none) Panel0(pad = 18.dp, gap = 8.dp) { T("還沒有記下的喊單", ming(17)); T("貼上留言、按「自動整單」，這裡就會算好每款喊了幾件、貨夠不夠、每個客人要收多少。", tNote, Ink2); if (m.can) Btn("去貼留言", mod = Modifier.padding(top = 8.dp), back = Paper) { scope.launch { page.jump("text"); focus.requestFocus() } } }
                m.sum?.let { s -> Facts(s); s.note?.let { n -> T(n, tNote, Ink2) } }
                if (m.items.isNotEmpty()) Column {
                    if (m.buyers.isNotEmpty()) { Seg(listOf(SegOne("item", "照商品（${m.items.size} 款）"), SegOne("buyer", "照客人（${m.buyers.size} 位）")), side) { x -> side = x }; Gap(12) }
                    if (side == "item" || m.buyers.isEmpty()) m.items.forEachIndexed { i, r -> key(r.item) { if (i > 0) Hair(); GoodsRow(r) } } else {
                        val now = open ?: m.buyers.take(1).map { it.who }.toSet()
                        for (b in m.buyers) key(b.who) { val on = b.who in now; BuyerCard(b, m.pickups, on, { open = if (on) now - b.who else now + b.who }) { w -> ways = ways + (b.who to w) } }
                        if (m.pickups.isEmpty()) T("還沒打開任何取貨方式，所以先不算運費。到「商城設定」可以打開。", tNote, Ink2, Modifier.padding(top = 12.dp))
                    }
                }
                val f = m.finish; val c = m.clear; if (f != null || c != null) H(8, Modifier.tuck(4.dp, 0.dp)) {
                    if (f != null) Btn("這團結束", Kind.GHOST, Modifier.weight(1f), wide = true) { ask = "plusFinish" to f }
                    if (c != null) Box(Modifier.press { ask = "plusClear" to c }.heightIn(min = 44.dp).padding(horizontal = 6.dp), Alignment.Center) { Thin("清掉重來", tBody.semi, Hair2, color = StampRed) }
                }
            }
        }
        fix?.let { r -> FixSheet(r, m.picks) { fix = null } }
    }
    Asks(ask?.second, danger = true, close = { ask = null }) { ask?.first?.let { a -> shell.run(a) } }
}
@kotlinx.serialization.Serializable private data class Words0(val text: String)

/** 貨夠不夠：標題右邊的小標籤 */
@Composable private fun StateMark(text: String, short: Boolean) = Row(Modifier.heightIn(min = 32.dp).background(if (short) LocalShell.current.theme["lemon"].soft else Shelf, CircleShape).padding(horizontal = 13.dp), Arrangement.spacedBy(5.dp), Alignment.CenterVertically) { if (!short) Ico("check", 14); T(text, tNote.bold.even.loose(1.55), max = 1) }

/** 整理好的一筆一筆 */
@Composable private fun DraftPart(d: Plus.Draft, fix: (Plus.Said) -> Unit, keep: () -> Unit) = Part(d.title, sub = d.sub) {
    Column { d.rows.forEachIndexed { i, r -> key(r.id) { if (i > 0 && r.state != "unknown" && d.rows[i - 1].state != "unknown") Hair(); SaidRow(r) { fix(r) } } } }; if (d.bad.isNotEmpty()) T(d.bad, tNote, Ink2)
    if (d.can > 0) { Btn("記下這 ${d.can} 筆", Kind.INK, tall = true, wide = true, run = keep); T("同一批留言記一次就好，重複貼會重複算。", tNote, Ink2) }
}
/** 一筆一列。看不懂的放在淡黃一格裡，他要取消的劃掉 */
@Composable private fun SaidRow(r: Plus.Said, fix: () -> Unit) { val shell = LocalShell.current; val odd = r.state == "unknown"; val off = r.state == "cancel"
    H(8, (if (odd) Modifier.fillMaxWidth().padding(vertical = 4.dp).round(shell.theme["lemon"].soft).padding(start = 16.dp, end = 12.dp, top = 14.dp, bottom = 14.dp) else Modifier.fillMaxWidth().heightIn(min = 62.dp).padding(vertical = 9.dp))) {
        V(4, Modifier.weight(1f)) {
            H(6) { T(r.who, tName.bold, mod = Modifier.weight(1f, false), max = 1, strike = off); if (off) Badge(Mark("end", r.mark)) else if (odd) T(r.mark, tNote.bold, max = 1) }
            T(r.what, tNote, max = 2, strike = off); if (r.more.isNotEmpty()) T(r.more, tNote)
            if (r.fix) Btn("選商品", Kind.GHOST, Modifier.padding(top = 3.dp), "search", run = fix)
        }
        if (r.state == "ok") T("+${r.qty}", fat(24), mod = Modifier.digits(24), max = 1)
        Drop0("不算 ${r.who} 這一筆", if (odd) 0.dp else 11.dp) { shell.run("plusSkip", argsOf("row" to r.id)) }
    }
}
/** 打叉：拿掉這一筆。圖示貼著右邊，按得到的那一格比較大 */
@Composable private fun Drop0(say: String, out: Dp = 11.dp, run: () -> Unit) = Box(Modifier.poke(out).size(44.dp).press(run = run).semantics { contentDescription = say }, Alignment.Center) { Ico("x", 22, line = 2f) }

/** 三個數字：件喊單、營業額、預估利潤 */
@Composable private fun Facts(s: Plus.Sum) = Row(Modifier.fillMaxWidth().round(Shelf, 10).padding(start = 4.dp, end = 4.dp, top = 18.dp, bottom = 15.dp), verticalAlignment = Alignment.CenterVertically) {
    @Composable fun one(n: Int, k: String, money: Boolean) = Column(Modifier.weight(1f).padding(horizontal = 3.dp).clearAndSetSemantics { contentDescription = "$k ${if (n < 0) "負 " else ""}${if (money) "NT$" else ""}${comma(abs(n))}" }, Arrangement.spacedBy(10.dp), Alignment.CenterHorizontally) {
        if (money) H(2) { if (n < 0) T("−", tBody.bold, mod = Modifier.slot(15f), max = 1); Price(abs(n), if (abs(n) > 99999) 20 else 26, 11, keep = true) } else Roll(n, fat(26), mod = Modifier.slot(19.8f)); T(k, tTiny.loose(1.3), Ink2, max = 1)
    }
    @Composable fun line() = Box(Modifier.size(1.dp, 45.dp).background(Hair2))
    one(s.pieces, "件喊單", false); line(); one(s.total, "營業額", true); line(); one(s.profit, "預估利潤", true)
}
/** 一款商品：喊了幾件、手上夠不夠 */
@Composable private fun GoodsRow(r: Plus.Goods) { val shell = LocalShell.current
    Row(Modifier.fillMaxWidth().padding(vertical = 18.dp), Arrangement.spacedBy(16.dp)) {
        Thumb(r.shot)
        V(6, Modifier.weight(1f)) {
            T(r.name, tName, max = 2); r.picks?.let { p -> T(p, tNote) }
            H(10, Modifier.fillMaxWidth().heightIn(min = 30.dp).semantics(mergeDescendants = true) {}) {
                if (r.qty > 0) { TallyMark(r.qty, 20.dp, most = 5); Spacer(Modifier.weight(1f)); Row(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.Bottom) { Roll(r.qty, fat(26), mod = Modifier.slot(20.3f)); T("件", tNote.loose(1.1), max = 1) } } else T("上一團欠的", tName.bold)
            }
            r.pct?.let { p -> Bar(p, 6.dp) }
            H(8) { T(r.need, tNote.bold.even, if (r.hot) StampRed else Ink, Modifier.weight(1f)); r.have?.let { h -> T(h, tNote.even, Ink2, max = 1) } }
            r.more?.let { t -> T(t, tNote, Ink2) }
            r.go?.let { g -> Btn("顏色款式要自己選，去商品頁叫貨", Kind.GHOST, Modifier.padding(top = 7.dp).heightIn(min = 48.dp), tail = "chev-r", small = true, edge = 14.dp) { shell.go(g, argsOf("id" to r.item)) } }
        }
    }
}
/** 一位客人一列，右邊是要收多少；點開看他要什麼、怎麼聯絡、取貨方式，複製給他的訊息 */
@Composable private fun BuyerCard(b: Plus.Buyer, pickups: List<Plus.Pickup>, on: Boolean, flip: () -> Unit, way: (String) -> Unit) { val shell = LocalShell.current
    Column(Modifier.fillMaxWidth()) {
        H(14, Modifier.fillMaxWidth().press(run = flip).padding(vertical = 16.dp).semantics(mergeDescendants = true) { stateDescription = if (on) "打開了" else "收起來" }) {
            V(4, Modifier.weight(1f)) { H(6) { T(b.who, ming(17), mod = Modifier.weight(1f, false), max = 1); if (b.link) Badge(Mark("end", "連結下單")) }; T(b.wants, tNote, Ink2, max = 2) }
            V(8, align = Alignment.End) { Price(b.sum, 24); T(b.fee, tNote.even, Ink2, max = 1) }; PlusSign(on, Modifier.padding(end = 3.dp))
        }
        AnimatedVisibility(on, enter = expandVertically(glide()) + fadeIn(), exit = shrinkVertically(glide()) + fadeOut()) { V(12, Modifier.padding(bottom = 16.dp)) {
            T(b.text, tNote.even)
            if (b.ways.isNotEmpty() || b.notes.isNotEmpty()) Panel0(pad = 12.dp, gap = 8.dp) { for (w in b.ways) WayRow(w); for (n in b.notes) T(buildAnnotatedString { withStyle(SpanStyle(Ink2)) { append("備註：") }; append(n) }, tNote) }
            Column { Hair(); for (l in b.lines) key(l.id) { H(6, Modifier.fillMaxWidth()) { T(l.name, tName.bold, mod = Modifier.weight(1f), max = 1); T("× ${l.qty}", tName.bold.even, max = 1); Drop0("拿掉 ${b.who} 的 ${l.name}") { shell.run("plusDrop", argsOf("id" to l.id)) } }; Hair() } }
            if (pickups.size > 1) Flow(6.dp, 0.dp, Modifier.tuck(5.dp)) { for (p in pickups) Chip(p.name, p.id == b.how, tiny = p.fee) { way(p.id) } }
            Btn("複製給他的訊息", Kind.GHOST, icon = "copy", wide = true) { shell.copy(b.said, "給 ${b.who} 的訊息複製好了") }
        } }
        Hair()
    }
}
/** 商品已經下架的單：請直接聯絡客人 */
@Composable private fun LostPart(l: Plus.Lost) { val shell = LocalShell.current
    Part(l.title, sub = "客人從連結下的單，請直接聯絡他") {
        l.cut?.let { c -> NoteBox(c, "alert", bold = false) }
        Column { l.rows.forEachIndexed { i, o -> key(o.id) { if (i > 0) Hair(); H(8, Modifier.fillMaxWidth().heightIn(min = 57.dp).padding(vertical = 11.dp)) {
            V(4, Modifier.weight(1f)) { T(o.title, tName.bold); SelectionContainer { T(o.text, tNote, Ink2) } }
            Btn("複製", icon = "copy", say = "複製 ${o.who} 的聯絡方式") { shell.copy(o.contact, "聯絡方式複製好了") }
            Box(Modifier.size(44.dp).press { shell.run("plusDone", argsOf("id" to o.id)) }.semantics { contentDescription = "${o.who} 這張處理好了，收起來" }, Alignment.Center) { Ico("check", 22) }
        } } } }
    }
}
/** 浮在下面的那一條：不夠的一次加進購物車 */
@Composable private fun FillBar(f: Plus.Fill) { val shell = LocalShell.current; val scope = rememberCoroutineScope()
    FloatBar({ T("只補不夠的", tNote, max = 1); T(f.text, tNote.bold.even, max = 1, shrink = 0.8f) }) {
        Btn(if (f.inCart) "去購物車結帳" else "加進購物車", Kind.INK, Modifier.widthIn(min = 158.dp), if (f.inCart) null else "bag", tall = true, tail = if (f.inCart) "chev-r" else null) { if (f.inCart) shell.toTab("cart") else scope.launch { shell.ask<Filled>("plusFill")?.let { r -> shell.toTab("cart"); shell.say(r.text, if (r.warn) "alert" else "bag") } } }
    }
}
/** 看不懂的那一筆：他要的是哪一款 */
@Composable private fun FixSheet(r: Plus.Said, picks: List<Plus.Pick>, close: () -> Unit) { val shell = LocalShell.current
    Sheet("${r.who}要的是哪一款", close) { val shut = LocalClose.current
        r.key?.let { k -> T("他寫的是「$k」。", tNote, Ink3) }
        Column { picks.forEachIndexed { i, p -> key(p.id) { if (i > 0) Hair(Ink.copy(alpha = 0.12f)); H(12, Modifier.fillMaxWidth().press { shell.run("plusFix", argsOf("row" to r.id, "listing" to p.id)); shut() }.padding(vertical = 11.dp).semantics(mergeDescendants = true) {}) { Thumb(p.shot, 44.dp, Ink.copy(alpha = 0.055f)); V(0, Modifier.weight(1f)) { T(p.name, tName.bold, max = 1); T(p.price, tNote.even, Ink3) }; Ico("chev-r", 18, Ink3) } } } }
    }
}

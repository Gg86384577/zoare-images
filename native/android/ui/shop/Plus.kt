package tw.zoare.mall

import androidx.compose.animation.*
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.LastBaseline
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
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
        Framed("整理喊單", "pink", dock = if (fill == null) null else ({ FillDock(fill) }), state = page, top = {
            T("整理喊單", ming(34).loose(1.2), mod = Modifier.headline()); T("留言貼上來，自動整理好", tWord, Ink2, Modifier.padding(top = 4.dp)); StepBars(min(m.steps.size, m.step + 1), m.steps, mod = Modifier.padding(top = 22.dp))
        }) {
            if (m.can) { val clean = text.isBlank(); val strong = if (clean) m.draft == null && fill == null else m.draft == null || text != read
                V(14, Modifier.spot("text")) {
                    FieldBox("客人的留言", "例：小安 +2 美樂蒂吊飾", text, { v -> text = v; bad = null }, m.hint, bad, max = 6000, lines = 4, focus = focus, mod = Modifier.shake(times = shook))
                    H(10) {
                        if (m.demo) Btn("貼上示範留言", Kind.GHOST, Modifier.weight(1f), wide = true) { scope.launch { shell.ask<Words0>("plusSample")?.let { s -> text = s.text; shell.say("示範留言貼好了，按「自動整單」") } } }
                        Btn("自動整單", if (strong) Kind.INK else Kind.SOFT, Modifier.weight(1f), "list", wide = true) { if (text.isBlank()) { bad = m.empty; shook++ } else { keys.clearFocus(); read = text; scope.launch { shell.act("plusRead", argsOf("text" to text)); delay(250); page.jump("draft") } } }
                    }
                }
            } else Part("先上架商品，才能整單") { T("整單是拿你上架的商品去對留言裡的品名。現在沒有在賣的商品。", tWord, Ink2); Btn("去上架商品", Kind.INK, tail = "arrow-r") { shell.go("library") } }
            m.lost?.let { l -> LostPart(l) }
            m.wait?.let { w -> H(7) { Ico("refresh", 15, Ink2, bold = true); T(w, tNote, Ink2) } }
            AnimatedVisibility(m.draft != null, Modifier.spot("draft"), fadeIn() + slideInVertically(glide()) { 48 } + expandVertically(glide()), fadeOut() + shrinkVertically(glide())) { last[0]?.let { d -> DraftPart(d, { r -> fix = r }) { scope.launch { shell.ask<Words0>("plusKeep")?.let { k -> text = ""; read = ""; shell.say(k.text); delay(300); page.jump("roll") } } } } }
            V(18, Modifier.spot("roll")) {
                Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(10.dp)) { T("這團的喊單", ming(23), mod = Modifier.weight(1f).alignByBaseline().semantics { heading() }); m.state?.let { s -> Row(Modifier.alignBy(LastBaseline), Arrangement.spacedBy(5.dp), Alignment.CenterVertically) { if (!m.short) Ico("check", 13, bold = true); T(s, tNote.bold, if (m.short) StampRed else Ink) } } }
                m.closed?.let { c -> H(14, Modifier.fillMaxWidth().round(Shelf, 16).padding(16.dp).semantics(mergeDescendants = true) {}) { V(4, Modifier.weight(1f)) { T("上一團結束了", ming(18)); T(c, tNote, Ink2) }; Stamp("完成", 20) } }
                if (m.none) Panel0(gap = 8.dp) { T("還沒有記下的喊單", ming(18)); T("貼上留言、按「自動整單」，這裡就會算好每款喊了幾件、貨夠不夠、每個客人要收多少。", tNote, Ink2); if (m.can) Btn("去貼留言", mod = Modifier.padding(top = 6.dp), back = Paper) { scope.launch { page.jump("text"); focus.requestFocus() } } }
                m.sum?.let { s -> Facts(s); s.note?.let { n -> T(n, tNote, Ink2) } }
                if (m.items.isNotEmpty()) {
                    if (m.buyers.isNotEmpty()) Seg(listOf(SegOne("item", "照商品（${m.items.size} 款）"), SegOne("buyer", "照客人（${m.buyers.size} 位）")), side) { x -> side = x }
                    if (side == "item" || m.buyers.isEmpty()) Column { m.items.forEachIndexed { i, r -> key(r.item) { if (i > 0) Hair(); GoodsRow(r) } } } else V(10) {
                        val now = open ?: m.buyers.take(1).map { it.who }.toSet()
                        for (b in m.buyers) key(b.who) { val on = b.who in now; BuyerCard(b, m.pickups, on, { open = if (on) now - b.who else now + b.who }) { w -> ways = ways + (b.who to w) } }
                        if (m.pickups.isEmpty()) T("還沒打開任何取貨方式，所以先不算運費。到「商城設定」可以打開。", tNote, Ink2)
                    }
                }
                val f = m.finish; val c = m.clear; if (f != null || c != null) H(10, Modifier.padding(top = 8.dp)) {
                    if (f != null) Btn("這團結束", Kind.GHOST, Modifier.weight(1f), wide = true) { ask = "plusFinish" to f }
                    if (c != null) Box(Modifier.widthIn(min = 110.dp).heightIn(min = 48.dp).press { ask = "plusClear" to c }, Alignment.Center) { T("清掉重來", tWord.bold, StampRed) }
                }
            }
        }
        fix?.let { r -> FixSheet(r, m.picks) { fix = null } }
    }
    Asks(ask?.second, danger = true, close = { ask = null }) { ask?.first?.let { a -> shell.run(a) } }
}
@kotlinx.serialization.Serializable private data class Words0(val text: String)

/** 整理好的一筆一筆 */
@Composable private fun DraftPart(d: Plus.Draft, fix: (Plus.Said) -> Unit, keep: () -> Unit) = Part(d.title, sub = d.sub) {
    V(8) { for (r in d.rows) key(r.id) { SaidRow(r) { fix(r) } } }; if (d.bad.isNotEmpty()) T(d.bad, tNote, Ink2)
    if (d.can > 0) { Btn("記下這 ${d.can} 筆", Kind.INK, tall = true, wide = true, run = keep); T("同一批留言記一次就好，重複貼會重複算。", tNote, Ink2) }
}
@Composable private fun SaidRow(r: Plus.Said, fix: () -> Unit) { val shell = LocalShell.current; val odd = r.state == "unknown"; val off = r.state == "cancel"
    Row(Modifier.fillMaxWidth().round(if (odd) shell.theme["lemon"].soft else Shelf, 16).padding(start = 16.dp, end = 4.dp), Arrangement.spacedBy(10.dp)) {
        V(4, Modifier.weight(1f).padding(vertical = 13.dp)) {
            H(8) { T(r.who, tWord.bold, mod = Modifier.weight(1f, false), max = 1); if (off) Badge(Mark("end", r.mark)) else if (odd) T(r.mark, tNote.bold, max = 1) }
            T(r.what, tNote, if (odd) Ink else Ink2, max = 2, strike = off); if (r.more.isNotEmpty()) T(r.more, tNote)
            if (r.fix) Btn("選商品", mod = Modifier.padding(top = 6.dp), icon = "search", back = Paper, run = fix)
        }
        if (r.state == "ok") T("+${r.qty}", fat(24), mod = Modifier.padding(top = 11.dp))
        Box(Modifier.size(44.dp, 46.dp).press { shell.run("plusSkip", argsOf("row" to r.id)) }.semantics { contentDescription = "不算 ${r.who} 這一筆" }, Alignment.Center) { Ico("x", 15, if (odd) Ink else Ink2, bold = true) }
    }
}

/** 三個數字：件喊單、營業額、預估利潤 */
@Composable private fun Facts(s: Plus.Sum) = Row(Modifier.fillMaxWidth().round(Shelf, 20).padding(vertical = 16.dp), verticalAlignment = Alignment.CenterVertically) {
    @Composable fun one(n: Int, k: String, unit: String) = Column(Modifier.weight(1f).padding(horizontal = 6.dp).clearAndSetSemantics { contentDescription = "$k ${if (n < 0) "負 " else ""}${if (unit.isEmpty()) "" else "NT$"}${comma(abs(n))}" }, Arrangement.spacedBy(3.dp), Alignment.CenterHorizontally) {
        Row(horizontalArrangement = Arrangement.spacedBy(2.dp)) { if (unit.isNotEmpty()) T(unit, tTiny.bold.sized(10.sp), mod = Modifier.alignByBaseline(), max = 1); Roll(n, fat(if (abs(n) > 99999) 21 else 27), mod = Modifier.alignByBaseline()) }; T(k, tTiny, Ink2, align = TextAlign.Center, max = 1)
    }
    @Composable fun line() = Box(Modifier.size(1.dp, 38.dp).background(Hair2))
    one(s.pieces, "件喊單", ""); line(); one(s.total, "營業額", "NT$"); line(); one(s.profit, "預估利潤", "NT$")
}
/** 一款商品：喊了幾件、手上夠不夠 */
@Composable private fun GoodsRow(r: Plus.Goods) { val shell = LocalShell.current
    Row(Modifier.fillMaxWidth().padding(vertical = 16.dp), Arrangement.spacedBy(14.dp)) {
        Thumb(r.shot, 76.dp)
        V(6, Modifier.weight(1f)) {
            T(r.name, tWord.bold, max = 2); r.picks?.let { p -> T(p, tNote, Ink2) }
            if (r.qty > 0) H(8, Modifier.semantics(mergeDescendants = true) {}) { TallyMark(r.qty, 24.dp, most = 5); Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) { Roll(r.qty, fat(26), mod = Modifier.alignByBaseline()); T("件", tNote, mod = Modifier.alignByBaseline()) } } else T("上一團欠的", tWord.bold)
            r.pct?.let { p -> Bar(p, 6.dp) }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) { T(r.need, tNote.bold.even, if (r.hot) StampRed else Ink, Modifier.weight(1f).alignByBaseline()); r.have?.let { h -> T(h, tNote.even, Ink2, Modifier.alignByBaseline()) } }
            r.more?.let { t -> T(t, tNote, Ink2) }
            r.go?.let { g -> Box(Modifier.press { shell.go(g, argsOf("id" to r.item)) }.heightIn(min = 44.dp), Alignment.CenterStart) { GoText("顏色款式要自己選，去商品頁叫貨") } }
        }
    }
}
/** 一位客人：點開看他要什麼、怎麼聯絡、取貨方式，複製給他的訊息 */
@Composable private fun BuyerCard(b: Plus.Buyer, pickups: List<Plus.Pickup>, on: Boolean, flip: () -> Unit, way: (String) -> Unit) { val shell = LocalShell.current; val turn by animateFloatAsState(if (on) 180f else 0f, glide(), label = "buyer")
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(Shelf)) {
        Row(Modifier.fillMaxWidth().press(run = flip).padding(16.dp).semantics(mergeDescendants = true) { stateDescription = if (on) "打開了" else "收起來" }, Arrangement.spacedBy(12.dp)) {
            V(4, Modifier.weight(1f)) { H(8) { T(b.who, ming(18), mod = Modifier.weight(1f, false), max = 1); if (b.link) Badge(Mark("end", "連結下單")) }; T(b.wants, tNote, Ink2, max = if (on) 1 else 2) }
            V(3, align = Alignment.End) { Price(b.sum, 24); T(b.fee, tTiny, Ink2) }
            Box(Modifier.padding(top = 8.dp).graphicsLayer { rotationZ = turn }) { Ico("chev-d", 14, Ink2, bold = true) }
        }
        AnimatedVisibility(on, enter = expandVertically(glide()) + fadeIn(), exit = shrinkVertically(glide()) + fadeOut()) { V(14, Modifier.padding(start = 16.dp, end = 16.dp, bottom = 16.dp)) {
            Hair(Hair2); T(b.text, tNote.bold.even); for (w in b.ways) WayRow(w); for (n in b.notes) T("備註：$n", tNote, Ink2)
            Column { for (l in b.lines) key(l.id) { H(8, Modifier.fillMaxWidth()) {
                T(l.name, tWord, mod = Modifier.weight(1f), max = 1); T("× ${l.qty}", tWord.bold.even, max = 1)
                Box(Modifier.size(44.dp).press { shell.run("plusDrop", argsOf("id" to l.id)) }.semantics { contentDescription = "拿掉 ${b.who} 的 ${l.name}" }, Alignment.Center) { Ico("x", 14, Ink2, bold = true) }
            } } }
            if (pickups.size > 1) Flow { for (p in pickups) Chip(if (p.fee.isEmpty()) p.name else "${p.name} ${p.fee}", p.id == b.how, back = Paper) { way(p.id) } }
            Btn("複製給他的訊息", icon = "copy", wide = true, back = Paper) { shell.copy(b.said, "給 ${b.who} 的訊息複製好了") }
        } }
    }
}
/** 商品已經下架的單：請直接聯絡客人 */
@Composable private fun LostPart(l: Plus.Lost) { val shell = LocalShell.current
    Part(l.title, sub = "客人從連結下的單，請直接聯絡他") {
        l.cut?.let { c -> H(7) { Dot("alert", 15); T(c, tNote, mod = Modifier.weight(1f)) } }
        Column { for (o in l.rows) key(o.id) { Hair(); H(8, Modifier.fillMaxWidth().padding(vertical = 12.dp)) {
            V(3, Modifier.weight(1f)) { T(o.title, tWord.bold); SelectionContainer { T(o.text, tNote, Ink2) } }
            Btn("複製", say = "複製 ${o.who} 的聯絡方式") { shell.copy(o.contact, "聯絡方式複製好了") }
            Box(Modifier.size(44.dp).press { shell.run("plusDone", argsOf("id" to o.id)) }.semantics { contentDescription = "${o.who} 這張處理好了，收起來" }, Alignment.Center) { Ico("check", 18, bold = true) }
        } } }
    }
}
@Composable private fun FillDock(f: Plus.Fill) { val shell = LocalShell.current; val scope = rememberCoroutineScope()
    H(14, Modifier.fillMaxWidth().then(DOCK)) {
        V(2, Modifier.semantics(mergeDescendants = true) {}) { T("只補不夠的", tTiny, Ink2, max = 1); T(f.text, tNote.bold, max = 1) }
        Btn(if (f.inCart) "去購物車結帳" else "加進購物車", Kind.INK, Modifier.weight(1f), if (f.inCart) "arrow-r" else "bag", tall = true, wide = true) { if (f.inCart) shell.toTab("cart") else scope.launch { shell.ask<Filled>("plusFill")?.let { r -> shell.toTab("cart"); shell.say(r.text, if (r.warn) "alert" else "bag") } } }
    }
}
/** 看不懂的那一筆：他要的是哪一款 */
@Composable private fun FixSheet(r: Plus.Said, picks: List<Plus.Pick>, close: () -> Unit) { val shell = LocalShell.current
    Sheet("${r.who}要的是哪一款", close) { val shut = LocalClose.current
        r.key?.let { k -> T("他寫的是「$k」。", tNote, Ink2) }
        Column { picks.forEachIndexed { i, p -> key(p.id) { if (i > 0) Hair(); H(14, Modifier.fillMaxWidth().press { shell.run("plusFix", argsOf("row" to r.id, "listing" to p.id)); shut() }.padding(vertical = 9.dp).semantics(mergeDescendants = true) {}) { Thumb(p.shot, 56.dp); V(2, Modifier.weight(1f)) { T(p.name, tWord.bold, max = 1); T(p.price, tNote, Ink2) }; Ico("chev-r", 14, Ink2, bold = true) } } } }
    }
}

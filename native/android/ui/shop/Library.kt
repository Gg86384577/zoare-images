package tw.zoare.mall

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import tw.zoare.mall.brain.*

/** 商品庫：叫過的貨點一下上架；等付款確認的；還沒叫貨的先看賣了能賺多少。另一區放自己的商品 */
@Composable fun LibraryView(from: String) {
    val shell = LocalShell.current; var zone by remember { mutableStateOf(from) }; var plat by remember { mutableStateOf("") }; var panel by remember { mutableStateOf<Pair<String, String>?>(null) }
    Opens { val at = it.substringBefore(":"); if (at == "sources" || at == "how") panel = at to it.substringAfter(":", "") }
    Load<Library>("library", argsOf("zone" to zone, "platform" to plat)) { m ->
        Tick(m.count, HapticFeedbackType.Confirm)
        Framed("商品庫", "pink", under = 8.dp, bar = { Seg(segs(m.zones), m.zone, mod = Modifier.padding(top = 4.dp)) { zone = it } }, end = { OnSale(m.count) }, top = {
            T("商品庫", ming(34), mod = Modifier.headline()); T(m.rule, tNote, Ink3, Modifier.padding(top = 6.dp))
        }) {
            if (m.own != null || m.goods != null || m.rows.isNotEmpty()) V(26) {
                m.own?.let { w -> val none = m.rows.isEmpty(); Panel0(pad = 18.dp, gap = 12.dp) { V(if (none) 6 else 4) { Title(w.title, 20); T(w.text, if (none) tBody else tNote, Ink2) }; Btn("加一個商品", Kind.INK, icon = "plus", tall = true, wide = true) { shell.go("ownitem") } } }
                m.goods?.let { g -> Panel0(fill = shell.theme["lemon"].soft, pad = 18.dp, gap = 12.dp) { V(4) { Title(g.title, 20); T(g.text, tNote, Ink3) }; if (g.todo > 1) Btn("全部上架（${g.todo} 款）", Kind.INK, tall = true, wide = true) { shell.run("libAll") } } }
                if (m.rows.isNotEmpty() && m.zone != "own") V(10) {
                    H(8, Modifier.fillMaxWidth().tuck(12.dp)) { T(if (m.plats.isEmpty()) "售價照公式算" else "看哪裡的售價", tName.bold, mod = Modifier.weight(1f)); MoreTo("換公式") { panel = "sources" to "" } }
                    if (m.plats.isNotEmpty()) ChipLane { for (p in m.plats) Chip(p.name, p.id == m.platform, tiny = p.fee) { plat = p.id } }
                }
                if (m.rows.isNotEmpty()) Column(Modifier.tuck(14.dp, 0.dp)) { m.rows.forEachIndexed { i, r -> key(r.id) { if (i > 0) Hair(); HaveRow(r, m.platform) { panel = "how" to r.id } } } }
            }
            m.guide?.let { SellGuide(it) }
            m.wait?.let { w -> Part("等付款確認", sub = w.text) { Column { w.rows.forEachIndexed { i, r -> key(r.item) { if (i > 0) Hair(); H(14, Modifier.fillMaxWidth().press { shell.go("order", argsOf("id" to r.order)) }.padding(vertical = 11.dp).semantics(mergeDescendants = true) {}) { Thumb(r.shot, 60.dp); V(4, Modifier.weight(1f)) { T(r.name, tName.bold, max = 1); T(r.text, tNote, Ink2) }; H(0) { T("看訂單", tNote.bold, max = 1); Ico("chev-r", 14) } } } } } } }
            if (m.zone != "own") LockedPart(m.platform)
        }
    }
    panel?.let { (at, id) -> val end = { panel = null }; when (at) {
        "how" -> HowSheet(id, plat, { panel = "pick" to it }, end)
        "pick" -> PickSheet(source = id, close = end)
        else -> SourcesSheet({ panel = "pick" to it }, end)
    } }
}
/** 右上角「在賣 N 款」：上架時數字會跳，點了回我的商城 */
@Composable private fun OnSale(n: Int) { val shell = LocalShell.current; val go = { shell.toTab("mall") }
    H(4, Modifier.height(44.dp).press(run = go).padding(horizontal = 12.dp).clearAndSetSemantics { contentDescription = "在賣 $n 款，回我的商城"; role = Role.Button; onClick { go(); true } }) { T("在賣", tNote.semi, max = 1); Roll(n, tName.bold.sized(16.sp).even); T("款", tNote.semi, max = 1) }
}
/** 一排可以左右捲的小選項，捲到螢幕邊 */
@Composable fun ChipLane(content: @Composable () -> Unit) = Row(Modifier.fillMaxWidth().tuck(5.dp).bleed().horizontalScroll(rememberScrollState()).padding(horizontal = Side), Arrangement.spacedBy(6.dp)) { content() }

/** 叫過的一款：進貨價 → 售價、賺多少，右邊上架 */
@Composable private fun HaveRow(r: Library.Row, platform: String, how: () -> Unit) { val shell = LocalShell.current; val side = if (slimmer) 84.dp else 96.dp
    Row(Modifier.fillMaxWidth().padding(top = 20.dp, bottom = 16.dp), Arrangement.spacedBy(if (slimmer) 12.dp else 16.dp)) {
        Tile(r.shot, side, side * 0.11f, mod = Modifier.size(side).clearAndSetSemantics {})
        V(6, Modifier.weight(1f)) {
            H(8, Modifier.fillMaxWidth()) {
                Badge(r.tag); T(buildAnnotatedString { r.had?.let { append("$it・") }; withStyle(SpanStyle(color = if (r.warn) StampRed else Ink2, fontWeight = FontWeight.Bold)) { append(r.left) } }, tTiny.semi, Ink2, Modifier.weight(1f), max = 1, shrink = 0.85f)
                if (r.own) Box(Modifier.tuck(11.dp).sizeIn(minWidth = 44.dp, minHeight = 44.dp).press(say = "改「${r.name}」") { shell.go("ownitem", argsOf("id" to r.id)) }.semantics { contentDescription = "改「${r.name}」" }, Alignment.CenterEnd) { Thin("改", tName.semi.loose(1.6), mod = Modifier.clearAndSetSemantics {}) }
            }
            T(r.name, tName, max = 2)
            H(if (slimmer) 5 else 8, Modifier.heightIn(min = 44.dp).press(run = how).clearAndSetSemantics { contentDescription = "進貨價 ${r.cost}，售價 ${nt(r.price)}，看售價怎麼算的"; role = Role.Button; onClick { how(); true } }) { T(buildAnnotatedString { append("進貨價 "); withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append(r.cost) } }, tNote, Ink2, Modifier.weight(1f, false), max = 1, shrink = 0.8f); Ico("arrow-r", 14, Ink2); Price(r.price, 28, 11) }
            H(8, Modifier.fillMaxWidth()) { Box(Modifier.weight(1f)) { GainChip(r.gain) }; ListBtn(r) { shell.run("libToggle", argsOf("id" to r.id, "platform" to platform)) } }
        }
    }
}
/** 上架｜已上架：點一下上架，再點一次先不賣 */
@Composable private fun ListBtn(r: Library.Row, run: () -> Unit) { val go = buzz(); val word = if (r.on) "已上架" else "上架"; val fill by animateColorAs(if (r.on) Shelf.copy(alpha = 0f) else Shelf); val ink = if (r.on) Ink2 else Ink
    Row(Modifier.press(deep = 0.965f) { go(HapticFeedbackType.ContextClick); run() }.widthIn(min = 92.dp).heightIn(min = 44.dp).background(fill, CircleShape).then(if (r.on) Modifier.border(1.dp, Hair2, CircleShape) else Modifier).padding(horizontal = 14.dp).semantics { selected = r.on; contentDescription = "$word：${r.name}" }, Arrangement.spacedBy(4.dp, Alignment.CenterHorizontally), Alignment.CenterVertically) {
        Ico(if (r.on) "check" else "plus", 19, ink, line = 1.8f); T(word, tName.bold, ink, max = 1)
    }
}

/** 還沒叫貨的：可以找、照貨源和分類看，點了去叫貨 */
@Composable private fun LockedPart(plat: String) {
    val shell = LocalShell.current; val focus = remember { FocusRequester() }; var source by remember { mutableStateOf("all") }; var cat by remember { mutableStateOf("") }; var typed by remember { mutableStateOf("") }; var q by remember { mutableStateOf("") }; var more by remember { mutableIntStateOf(8) }
    LaunchedEffect(typed) { val now = typed.trim(); if (now != q) { delay(180); q = now; more = 8 } }
    Load<Locked>("locked", argsOf("platform" to plat, "source" to source, "cat" to cat, "q" to q, "more" to more)) { m ->
        Part("還沒叫貨", "${comma(m.n)} 款", "先叫貨才能上架。下面照你的公式，算好可以賣多少。", gap = 14.dp) {
            SearchField(typed, { typed = it }, "找商品、IP", focus)
            ChipLane { for (x in m.sources) Chip("${x.name} ${comma(x.n)}", x.id == m.source) { source = x.id; cat = ""; more = 8 } }
            if (m.cats.isNotEmpty()) ChipLane { for (x in listOf(Pick("", "全部分類", m.total)) + m.cats) Chip("${x.name} ${comma(x.n)}", x.id == m.cat) { cat = x.id; more = 8 } }
            if (m.rows.isEmpty()) V(8, Modifier.fillMaxWidth().padding(top = 30.dp, bottom = 24.dp)) { Title("找不到商品", 20); T("換個字，或換一個貨源、分類看看。", tNote, Ink2); Btn("看全部", Kind.GHOST, Modifier.padding(top = 4.dp)) { source = "all"; cat = ""; typed = ""; more = 8 } }
            val two = with(LocalDensity.current) { 39.2.sp.toDp() }          // 名字一律留兩行高，兩邊的價格才會排在同一條線上
            Even(2, 14.dp, 28.dp, mod = Modifier.padding(top = 6.dp)) { for (r in m.rows) key(r.id) { V(12) {
                val go = { shell.go(r.route, argsOf("id" to r.item), "k-${r.item}") }
                Column(Modifier.fillMaxWidth().press(run = go).semantics(mergeDescendants = true) {}) {
                    Tile(r.shot, pad = 18.dp, mod = Modifier.fillMaxWidth().zoomFrom("k-${r.item}"))
                    T(r.name, tName, mod = Modifier.padding(top = 12.dp).heightIn(min = two), max = 2); Spacer(Modifier.height(4.dp)); r.cost?.let { T(it, tTiny.semi, Ink2) }; r.price?.let { T(it, tBody.bold.loose(1.5)) }; r.note?.let { T(it, tTiny.semi, Ink2) }
                }
                Btn(r.go, wide = true, say = "${r.go}：${r.name}", run = go)
            } } }
            if (m.more > 0) Btn("再看 ${m.more} 款", Kind.GHOST, wide = true) { more += 16 }
        }
    }
}

/** 售價照哪個公式算：每種貨源套哪一個 */
@Composable private fun SourcesSheet(pick: (String) -> Unit, close: () -> Unit) = Load<Sources>("sources") { m -> Sheet("售價照哪個公式算", close) {
    val shell = LocalShell.current; val shut = LocalClose.current; val line = Ink.copy(alpha = 0.12f)
    T("每種貨源可以套不同的公式。平台的手續費會另外補上。點一種就能換。", tNote)
    Column { Hair(line); for (r in m.rows) { H(12, Modifier.fillMaxWidth().press { pick(r.id) }.heightIn(min = 57.dp).padding(vertical = 11.dp).semantics(mergeDescendants = true) {}) { V(0, Modifier.weight(1f)) { T(r.name, ming(17)); T(r.text, tNote) }; Ico("chev-r", 18, Ink2) }; Hair(line) } }
    Box(Modifier.fillMaxWidth(), Alignment.Center) { IconLink("calc", "管理我的公式") { shut(); shell.go("formulas") } }
} }

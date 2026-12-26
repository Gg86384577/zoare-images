package tw.zoare.mall

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import tw.zoare.mall.brain.*

/** 商品庫：叫過的貨點一下上架；等付款確認的；還沒叫貨的先看賣了能賺多少。另一區放自己的商品 */
@Composable fun LibraryView(from: String) {
    val shell = LocalShell.current; var zone by remember { mutableStateOf(from) }; var plat by remember { mutableStateOf("") }; var panel by remember { mutableStateOf<Pair<String, String>?>(null) }
    Opens { val at = it.substringBefore(":"); if (at == "sources" || at == "how") panel = at to it.substringAfter(":", "") }
    Load<Library>("library", argsOf("zone" to zone, "platform" to plat)) { m ->
        Tick(m.count, androidx.compose.ui.hapticfeedback.HapticFeedbackType.Confirm)
        Framed("商品庫", "pink", bar = { Seg(segs(m.zones), m.zone) { zone = it } }, end = { GlassPill("在賣 ${m.count} 款，回我的商城", { shell.toTab("mall") }) { T("在賣 ", tWord.bold); Roll(m.count, tWord.bold); T(" 款", tWord.bold) } }, top = {
            T("商品庫", ming(35).loose(1.2), mod = Modifier.headline()); T(m.rule, tNote, Ink2, Modifier.padding(top = 6.dp))
        }) {
            m.own?.let { w -> Panel0(pad = 18.dp, gap = 14.dp) { V(5) { T(w.title, ming(23)); T(w.text, tNote, Ink2) }; Btn("加一個商品", Kind.INK, icon = "plus", tall = true, wide = true) { shell.go("ownitem") } } }
            m.goods?.let { g -> Panel0(fill = shell.theme["lemon"].soft, pad = 18.dp, gap = 14.dp) { V(3) { T(g.title, ming(23)); T(g.text, tNote, Ink2) }; if (g.todo > 1) Btn("全部上架（${g.todo} 款）", Kind.INK, tall = true, wide = true) { shell.run("libAll") } } }
            if (m.rows.isNotEmpty()) V(4) {
                V(8) {
                    H(8, Modifier.fillMaxWidth()) { T(if (m.plats.isEmpty()) "售價照公式算" else "看哪裡的售價", tWord.bold, mod = Modifier.weight(1f)); Box(Modifier.heightIn(min = 44.dp).press { panel = "sources" to "" }, Alignment.Center) { GoText("換公式") } }
                    if (m.plats.isNotEmpty()) ChipLane { for (p in m.plats) Chip(if (p.fee.isEmpty()) p.name else "${p.name} ${p.fee}", p.id == m.platform) { plat = p.id } }
                }
                Column { m.rows.forEachIndexed { i, r -> key(r.id) { if (i > 0) Hair(); HaveRow(r, m.platform) { panel = "how" to r.id } } } }
            }
            m.guide?.let { SellGuide(it) }
            m.wait?.let { w -> Part("等付款確認", sub = w.text) { Column { w.rows.forEachIndexed { i, r -> key(r.item) { if (i > 0) Hair(); H(14, Modifier.fillMaxWidth().press { shell.go("order", argsOf("id" to r.order)) }.padding(vertical = 12.dp).semantics(mergeDescendants = true) {}) { Thumb(r.shot, 60.dp); V(3, Modifier.weight(1f)) { T(r.name, tWord, max = 1); T(r.text, tTiny, Ink2) }; GoText("看訂單") } } } } } }
            if (m.zone != "own") LockedPart(m.platform)
        }
    }
    panel?.let { (at, id) -> val end = { panel = null }; when (at) {
        "how" -> HowSheet(id, plat, { panel = "pick" to it }, end)
        "pick" -> PickSheet(source = id, close = end)
        else -> SourcesSheet({ panel = "pick" to it }, end)
    } }
}
/** 右上角一顆玻璃膠囊（字的按鈕） */
@Composable fun GlassPill(say: String, run: () -> Unit, words: @Composable RowScope.() -> Unit) = Row(Modifier.height(44.dp).press(run = run).glass(CircleShape).padding(horizontal = 15.dp).clearAndSetSemantics { contentDescription = say; role = Role.Button; onClick { run(); true } }, verticalAlignment = Alignment.CenterVertically, content = words)
/** 一排可以左右捲的小選項，捲到螢幕邊 */
@Composable fun ChipLane(content: @Composable () -> Unit) = Row(Modifier.fillMaxWidth().bleed().horizontalScroll(rememberScrollState()).padding(horizontal = Side), Arrangement.spacedBy(8.dp)) { content() }

/** 叫過的一款：進貨價 → 售價、賺多少，右邊上架 */
@Composable private fun HaveRow(r: Library.Row, platform: String, how: () -> Unit) { val shell = LocalShell.current
    Row(Modifier.fillMaxWidth().padding(vertical = 16.dp), Arrangement.spacedBy(14.dp)) {
        Tile(r.shot, 88.dp, 8.dp, 18.dp, mod = Modifier.size(88.dp).clearAndSetSemantics {})
        V(7, Modifier.weight(1f)) {
            H(8, Modifier.fillMaxWidth()) {
                Badge(r.tag); T(buildAnnotatedString { r.had?.let { append("$it・") }; withStyle(SpanStyle(color = if (r.warn) StampRed else Ink2, fontWeight = FontWeight.Bold)) { append(r.left) } }, tTiny, Ink2, Modifier.weight(1f), max = 1, shrink = 0.85f)
                if (r.own) Box(Modifier.sizeIn(minWidth = 44.dp, minHeight = 32.dp).press(say = "改「${r.name}」") { shell.go("ownitem", argsOf("id" to r.id)) }.semantics { contentDescription = "改「${r.name}」" }, Alignment.Center) { T("改", tWord.bold, under = true, mod = Modifier.clearAndSetSemantics {}) }
            }
            T(r.name, tWord.medium, max = 2)
            H(7, Modifier.heightIn(min = 40.dp).press(run = how).clearAndSetSemantics { contentDescription = "進貨價 ${r.cost}，售價 ${nt(r.price)}，看售價怎麼算的"; role = Role.Button; onClick { how(); true } }) { T(buildAnnotatedString { append("進貨價 "); withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append(r.cost) } }, tNote, Ink2, Modifier.weight(1f, false), max = 1, shrink = 0.8f); Ico("arrow-r", 11, Ink2, bold = true); Price(r.price, 28) }
            H(6, Modifier.fillMaxWidth()) { Box(Modifier.weight(1f)) { GainChip(r.gain) }; Btn(if (r.on) "已上架" else "上架", if (r.on) Kind.GHOST else Kind.SOFT, Modifier.semantics { selected = r.on }, if (r.on) "check" else "plus", say = "${if (r.on) "已上架" else "上架"}：${r.name}") { shell.run("libToggle", argsOf("id" to r.id, "platform" to platform)) } }
        }
    }
}

/** 還沒叫貨的：可以找、照貨源和分類看，點了去叫貨 */
@Composable private fun LockedPart(plat: String) {
    val shell = LocalShell.current; val focus = remember { FocusRequester() }; var source by remember { mutableStateOf("all") }; var cat by remember { mutableStateOf("") }; var typed by remember { mutableStateOf("") }; var q by remember { mutableStateOf("") }; var more by remember { mutableIntStateOf(8) }
    LaunchedEffect(typed) { val now = typed.trim(); if (now != q) { delay(180); q = now; more = 8 } }
    Load<Locked>("locked", argsOf("platform" to plat, "source" to source, "cat" to cat, "q" to q, "more" to more)) { m ->
        Part("還沒叫貨", "${comma(m.n)} 款", "先叫貨才能上架。下面照你的公式，算好可以賣多少。") {
            SearchField(typed, { typed = it }, "找商品、角色", focus)
            ChipLane { for (x in m.sources) Chip("${x.name} ${comma(x.n)}", x.id == m.source) { source = x.id; cat = ""; more = 8 } }
            if (m.cats.isNotEmpty()) ChipLane { for (x in listOf(Pick("", "全部分類", m.total)) + m.cats) Chip("${x.name} ${comma(x.n)}", x.id == m.cat) { cat = x.id; more = 8 } }
            if (m.rows.isEmpty()) V(10, Modifier.fillMaxWidth().padding(vertical = 24.dp), Alignment.CenterHorizontally) { T("找不到商品", ming(18)); T("換個字，或換一個貨源、分類看看。", tNote, Ink2); Btn("看全部", Kind.GHOST) { source = "all"; cat = ""; typed = ""; more = 8 } }
            Even(2, 14.dp, 28.dp) { for (r in m.rows) key(r.id) { V(10) {
                val go = { shell.go(r.route, argsOf("id" to r.item), "k-${r.item}") }
                V(5, Modifier.fillMaxWidth().press(run = go).semantics(mergeDescendants = true) {}) {
                    Tile(r.shot, round = 20.dp, mod = Modifier.fillMaxWidth().zoomFrom("k-${r.item}")); Gap(0)
                    T(r.name, tWord, max = 2); r.cost?.let { T(it, tTiny, Ink2) }; r.price?.let { T(it, tWord.bold) }; r.note?.let { T(it, tTiny, Ink2) }
                }
                Btn(r.go, wide = true, say = "${r.go}：${r.name}", run = go)
            } } }
            if (m.more > 0) Btn("再看 ${m.more} 款", Kind.GHOST, wide = true) { more += 16 }
        }
    }
}

/** 售價照哪個公式算：每種貨源套哪一個 */
@Composable private fun SourcesSheet(pick: (String) -> Unit, close: () -> Unit) = Load<Sources>("sources") { m -> Sheet("售價照哪個公式算", close) {
    val shell = LocalShell.current; val shut = LocalClose.current
    T("每種貨源可以套不同的公式。平台的手續費會另外補上。點一種就能換。", tNote, Ink2)
    Column { m.rows.forEachIndexed { i, r -> if (i > 0) Hair(); H(10, Modifier.fillMaxWidth().press { pick(r.id) }.padding(vertical = 13.dp).semantics(mergeDescendants = true) {}) { V(3, Modifier.weight(1f)) { T(r.name, tBody.bold); T(r.text, tNote, Ink2) }; Ico("chev-r", 13, Ink2, bold = true) } } }
    Btn("管理我的公式", icon = "calc", wide = true) { shut(); shell.go("formulas") }
} }

package tw.zoare.mall

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Outline
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.shadow.Shadow
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

// 客人看到的店面。五種樣子（小誌、雜誌封面、特賣傳單、選物店、黑板菜單）共用同一份資料、同一組段落，
// 門面各自排（StoreHead.kt），顏色和字從 Skin 查，商品卡在 StoreCard.kt。全部平塗：不用漸層、光暈。
//   StoreFace  真的店面，照手機的寬度排，能按。商品多也不會卡：滑到哪裡才畫到哪裡
//   MiniStore  縮小的店面：照 390 寬排，整個縮小，看到的比例跟客人一模一樣；at＝捲到哪一段

/** 整家店拆成一段一段：每一段的代號、怎麼畫。at＝每一段從第幾個開始 */
private class Bit(val key: String, val draw: @Composable () -> Unit)
private class Rack(val s: Store, val sk: Skin, wide: Dp, val taps: ShopTaps?, val tiny: Boolean) {
    val cute = s.id == "cute"; val mag = s.id == "mag"; val market = s.id == "market"; val menu = s.id == "menu"; val mini = s.id == "mini"
    val W = if (cute) wide - 20.dp else wide; val inner = W - sk.pad * 2; val side = Modifier.padding(horizontal = sk.pad)
    val bits = ArrayList<Bit>(); val at = HashMap<String, Int>()
    private val space = if (mag) 34.dp else if (mini) 32.dp else 26.dp
    private fun add(key: String, draw: @Composable () -> Unit) { bits += Bit(key, draw) }
    init { add("head") { StoreHead(s, sk, W, taps, tiny) }; for (p in s.parts) part(p); if (s.foot.isNotEmpty()) add("foot") { Foot(this) } }

    fun gap(id: String): Dp = when (s.id) { "market" -> 14.dp; "mag" -> if (s.peek) 26.dp else 52.dp; "cute" -> if (id == "pick") 26.dp else 40.dp; "mini" -> if (id == "notice") 20.dp else 40.dp; else -> 40.dp }
    private fun part(p: Store.Part) {
        at[p.id] = bits.size; add("gap/${p.id}") { Spacer(Modifier.height(gap(p.id))) }
        val text = p.text ?: ""
        when (p.id) {
            "notice" -> add("notice") { Notice(this, glue(text)) }
            "pick" -> { if (!cute) add("title/pick") { Heading(this, p) }; rail(p.groups?.firstOrNull()?.cards ?: emptyList()) }
            "cats" -> add("cats") { Cats(this, p) }
            "all" -> {
                if (!s.peek) add("title/all") { Heading(this, p) }
                if (p.search) add("search") { Search(this) }
                p.none?.let { none -> add("none") { T(none, sk.word(15), sk.ink, side.padding(vertical = 24.dp)) } }
                p.groups?.forEachIndexed { i, g -> val name = g.name; if (name != null) add("group/$i") { T(name, cut("kai", 25), sk.chalk, side.padding(top = if (i == 0) 0.dp else 48.dp, bottom = 20.dp).semantics { heading() }) }; grid(i, g.cards) }
            }
            "how" -> { add("title/how") { Heading(this, p) }; p.steps?.forEachIndexed { i, t -> add("step/$i") { Step(this, i + 1, t) } } }
            "about" -> { add("title/about") { Heading(this, p) }; add("about") { About(this, text) } }
            "line" -> { add("title/line") { Heading(this, p) }; add("line") { Contact(this, text) } }
        }
    }
    // 整家店是一長串：同一個商品會出現兩次（主打、全部商品），代號前面加上在哪一段，手機才不會認成同一個
    @Composable private fun Card(g: Goods, kind: Lay, w: Dp, i: Int, wide: Boolean = false, even: Boolean = false, mod: Modifier = Modifier) = StoreCard(g, kind, s.word, sk, w, i, wide, even, tiny, taps, mod)
    private fun grid(n: Int, cards: List<Goods>) = when (s.layout) {
        "list" -> cards.forEachIndexed { i, g -> add("all/$n/${g.id}") { Card(g, Lay.LIST, inner, i, mod = side.width(inner)) } }
        "one" -> cards.forEachIndexed { i, g -> add("all/$n/${g.id}") { if (market) Card(g, Lay.ONE, inner - 2.5.dp, i, mod = side.cell(sk, i == 0, true)) else Card(g, Lay.ONE, inner, i, mod = side.padding(bottom = if (i < cards.size - 1) space else 0.dp)) } }
        else -> two("all/$n", cards, Lay.TWO)
    }
    private fun two(at: String, cards: List<Goods>, kind: Lay, from: Int = 0) {
        val across = if (market) 0.dp else if (mag || mini || kind == Lay.BIG) 14.dp else 12.dp; val w = (inner - across - if (market) 2.5.dp else 0.dp) / 2; val drop = if (mag && kind == Lay.TWO) 44.dp else 0.dp
        val rows = cards.drop(from).chunked(2)
        rows.forEachIndexed { r, two -> add("$at/${two[0].id}") {
            Row(side.padding(bottom = if (r == rows.size - 1) drop else if (market) 0.dp else space).height(IntrinsicSize.Min), Arrangement.spacedBy(across)) {
                two.forEachIndexed { j, g -> Card(g, kind, w, from + r * 2 + j, even = true, mod = if (market) Modifier.cell(sk, r == 0 && from == 0, j == 0).fillMaxHeight() else Modifier.fillMaxHeight().offset(y = if (j == 1) drop else 0.dp)) }
            }
        } }
    }
    /** 主打：小誌、雜誌排在封面底下一排；特賣傳單一款一格；選物店單數的第一款放一整排；黑板兩欄 */
    private fun rail(cards: List<Goods>) {
        if (market) cards.forEachIndexed { i, g -> add("pick/${g.id}") { Card(g, Lay.BIG, inner - 2.5.dp, i, mod = side.cell(sk, i == 0, true)) } }
        else if (mini || menu) {
            val alone = if (mini) cards.size % 2 == 1 else cards.size == 1; val one = cards.firstOrNull()
            if (alone && one != null) add("pick/one/${one.id}") { Card(one, Lay.BIG, inner, 0, wide = true, mod = side.padding(bottom = if (cards.size > 1) space else 0.dp)) }
            two("pick", cards, Lay.BIG, if (alone) 1 else 0)
        } else if (cards.isNotEmpty()) add("pick") { val w = (inner - 12.dp * (cards.size - 1)) / cards.size; Row(side.height(IntrinsicSize.Min), Arrangement.spacedBy(12.dp)) { cards.forEachIndexed { i, g -> key(g.id) { Card(g, Lay.SIDE, w, i, even = true, mod = Modifier.fillMaxHeight()) } } } }
    }
}

@Composable fun StoreFace(s: Store, wide: Dp = 390.dp, taps: ShopTaps? = null, tiny: Boolean = false, state: LazyListState = rememberLazyListState(), top: Dp = 0.dp, foot: Dp = 0.dp, lead: (@Composable () -> Unit)? = null, mod: Modifier = Modifier) {
    val sk = remember(s.ink, s.id, s.sign) { Skin(s) }; val rack = remember(s, wide, taps, tiny) { Rack(s, sk, wide, taps, tiny) }
    Face(rack, state, top, foot, mod, lead)
}
/** lead＝店面上面還有一條給賣家看的：那時候店面上緣是圓角，那一條的底色透出來 */
@Composable private fun Face(r: Rack, state: LazyListState, top: Dp, foot: Dp, mod: Modifier, lead: (@Composable () -> Unit)? = null) { val den = LocalDensity.current; CompositionLocalProvider(LocalDensity provides Density(den.density, 1f), LocalTint provides r.sk.ink) {
    val bg = if (r.cute) Paper else r.sk.bg
    // 店面是疊在灰框上的一張紙：上緣有一點影子（畫在紙的下面）
    fun edge() = state.layoutInfo.let { i -> val l = i.visibleItemsInfo.firstOrNull { it.key == "lead" }; if (l == null) null else l.offset + l.size - i.viewportStartOffset }
    if (lead != null) Box(Modifier.offset { IntOffset(0, edge() ?: -9999) }.fillMaxWidth().height(120.dp).dropShadow(RoundedCornerShape(LIP), Shadow(29.dp, Ink.copy(alpha = 0.45f), spread = (-24).dp, offset = DpOffset(0.dp, (-14).dp))))
    LazyColumn(if (lead == null) mod.background(bg) else mod.drawBehind { val y = edge()?.toFloat() ?: -LIP.toPx(); drawRoundRect(bg, Offset(0f, y), Size(size.width, size.height * 2), CornerRadius(LIP.toPx())) }, state, PaddingValues(top = top, bottom = foot), userScrollEnabled = r.taps != null) {
        if (lead != null) item("lead") { CompositionLocalProvider(LocalDensity provides den, LocalTint provides Ink) { lead() } }
        items(r.bits, { it.key }) { b -> Box(if (lead != null && b.key == "head") Modifier.clip(Lip) else Modifier) {
            // 小誌是一張貼在白紙上的色紙，左邊兩根釘書針
            if (r.cute) Box(Modifier.fillMaxWidth().then(if (b.key == "head") Modifier.padding(top = 10.dp) else Modifier)) { Box(Modifier.fillMaxWidth().padding(horizontal = 10.dp).background(r.sk.c)) { b.draw() }; if (b.key == "head") for (y in listOf(226, 580)) Staple(Modifier.offset(3.dp, y.dp)) } else b.draw()
        } }
    }
} }
private val LIP = 26.dp
/** 只有上面兩個角是圓的，下面不切（有的門面會往下凸出去一點） */
private object Lip : Shape { override fun createOutline(size: Size, layoutDirection: LayoutDirection, density: Density) = Outline.Rounded(RoundRect(Rect(0f, 0f, size.width, size.height * 2), CornerRadius(with(density) { LIP.toPx() }))) }
@Composable private fun Staple(mod: Modifier) = Row(mod.size(3.dp, 26.dp)) { for (c in listOf("#74777a", "#eceeef", "#85888b")) Box(Modifier.weight(1f).fillMaxHeight().background(hex(c))) }

/** 縮小的店面。high＝看得到多高；at＝捲到哪一段（top 是最上面） */
@Composable fun MiniStore(s: Store, k: Float, high: Dp, at: String = "top", mod: Modifier = Modifier) {
    val den = LocalDensity.current; val still = LocalStill.current; val sk = remember(s.ink, s.id, s.sign) { Skin(s) }; val rack = remember(s, sk) { Rack(s, sk, 390.dp, null, k < 0.5f) }
    val small = Density(den.density * k, 1f); val to = rack.at[at]?.let { it to with(small) { (rack.gap(at) - 16.dp).coerceAtLeast(0.dp).roundToPx() } } ?: (0 to 0)
    Box(mod.size(390.dp * k, high).clipToBounds().clearAndSetSemantics {}) {
        val state = rememberLazyListState(to.first, to.second); val was = remember { arrayOf(at) }
        LaunchedEffect(to) { if (still || was[0] == at) state.scrollToItem(to.first, to.second) else state.animateScrollToItem(to.first, to.second); was[0] = at }
        CompositionLocalProvider(LocalDensity provides small) { Face(rack, state, 0.dp, 0.dp, Modifier.requiredWidth(390.dp).fillMaxHeight()) }
    }
}

/** 特賣傳單的格子：右邊和下面各一條粗線；最上面一排多一條上線、最左邊一格多一條左線 */
private fun Modifier.cell(sk: Skin, first: Boolean, edge: Boolean) = padding(start = if (edge) 2.5.dp else 0.dp).drawWithContent {
    drawContent(); val t = 2.5.dp.toPx(); val left = if (edge) -t else 0f
    drawRect(sk.line, Offset(size.width - t, 0f), Size(t, size.height)); drawRect(sk.line, Offset(0f, size.height - t), Size(size.width, t))
    if (edge) drawRect(sk.line, Offset(-t, 0f), Size(t, size.height)); if (first) drawRect(sk.line, Offset(left, 0f), Size(size.width - left, t))
}

// ---------- 標題、公告、分類、搜尋、怎麼買、關於我們、聯絡、頁尾 ----------
@Composable private fun Heading(r: Rack, p: Store.Part) = with(r) {
    val note = p.note ?: ""; val font = cutOf(s.sign, sk.title); val say = Modifier.semantics(mergeDescendants = true) { heading() }
    if (market) Row(say.fillMaxWidth().padding(bottom = 12.dp).height(44.dp).background(Ink).padding(horizontal = 12.dp), Arrangement.SpaceBetween, Alignment.CenterVertically) { T(p.title, font.copy(letterSpacing = 0.4.sp), Paper, max = 1); T(note, plain(14), sk.pop, max = 1) }
    else if (menu) H(14, say.then(side).fillMaxWidth().padding(bottom = 16.dp)) { Box(Modifier.weight(1f).height(1.5.dp).background(sk.chalk)); T(p.title, font, sk.chalk, Modifier.row(39.dp)); if (note.isNotEmpty()) T(note, plain(14), sk.ink); Box(Modifier.weight(1f).height(1.5.dp).background(sk.chalk)) }
    else V(10, say.then(side).fillMaxWidth().padding(bottom = 16.dp)) {
        if (mag) Box(Modifier.fillMaxWidth().height(4.dp).background(Ink))
        Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween, Alignment.CenterVertically) { T(p.title, font.copy(letterSpacing = (if (s.sign in listOf("ming", "hei", "retro") && !mini) sk.title * -0.02 else 0.0).sp), if (mag) Ink else sk.big, Modifier.row((sk.title * 1.15).dp), max = 1); T(note, plain(13, if (mini) FontWeight.Medium else FontWeight.Bold), sk.ink, max = 1) }
    }
}
@Composable private fun Notice(r: Rack, t: String) = with(r) {
    val all = Modifier.fillMaxWidth()
    if (mag) T("「$t」", cut("ming", 25, 2), sk.ink, side.offset((-8).dp))
    else if (menu) T(t, cut("kai", 19), sk.ink, side.then(all), align = TextAlign.Center)
    else if (mini) T(t, plain(14, FontWeight.Medium, 3.1), sk.ink, side.then(all).round(sk.slip, 18).padding(horizontal = 14.dp, vertical = 12.dp), align = TextAlign.Center)
    else if (market) T(t, plain(16, FontWeight.ExtraBold, 5), Ink, side.then(all).background(sk.pop).border(3.dp, Ink).padding(horizontal = 14.dp, vertical = 12.dp))
    else T(t, sk.word(16, more = 6), Ink, Modifier.padding(horizontal = sk.pad - 4.dp).then(all).rotate(0.7f).background(Paper).padding(horizontal = 14.dp, vertical = 12.dp))
}
@Composable private fun Cats(r: Rack, p: Store.Part) = with(r) {
    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState(), enabled = taps != null).padding(horizontal = sk.pad, vertical = 4.dp), Arrangement.spacedBy(if (mag) 20.dp else 8.dp)) { (listOf("") + (p.cats ?: emptyList())).forEachIndexed { i, c -> StoreCat(c.ifEmpty { "全部" }, c == (p.cat ?: ""), sk, i, taps = taps) { taps?.cat(c) } } }
}
@Composable private fun Search(r: Rack) = with(r) {
    val how = plain(16, FontWeight.Medium); val keys = LocalFocusManager.current
    val box = side.fillMaxWidth().padding(bottom = 22.dp).height(48.dp).let { when (s.id) { "mag" -> it.lineBottom(Ink); "mini" -> it.background(sk.slip, CircleShape); "market" -> it.background(Paper).border(2.dp, Ink); "menu" -> it.border(1.5.dp, sk.line); else -> it.background(Paper) } }.padding(horizontal = if (mag) 0.dp else if (mini) 18.dp else 14.dp)
    H(10, box) {
        Ico("search", 20, sk.slipInk); val find = taps?.find
        if (find == null) T("找商品", how, sk.slipInk.copy(alpha = 0.75f)) else BasicTextField(find.value, { find.value = it.take(40) }, Modifier.weight(1f).semantics { contentDescription = "找商品" }, textStyle = how.copy(color = sk.slipInk), singleLine = true, cursorBrush = SolidColor(sk.slipInk), keyboardOptions = KeyboardOptions(autoCorrectEnabled = false, imeAction = ImeAction.Search), keyboardActions = KeyboardActions(onSearch = { keys.clearFocus() })) { inner -> Box { if (find.value.isEmpty()) T("找商品", how, sk.slipInk.copy(alpha = 0.75f)); inner() } }
    }
}
@Composable private fun Step(r: Rack, n: Int, t: String) = with(r) {
    Column(side.fillMaxWidth().semantics(mergeDescendants = true) {}) {
        if (!(mini && n == 1)) Rule(sk, if (mini) 1.dp else if (market) 2.dp else 1.5.dp, if (mag) Ink else null)
        H(if (mini) 14 else 10, Modifier.padding(vertical = 12.dp)) {
            if (mini) Box(Modifier.size(32.dp).background(sk.pale, CircleShape), Alignment.Center) { T("$n", cutOf("slim", 15), sk.ink) }
            else if (market) Box(Modifier.size(36.dp).background(Ink), Alignment.Center) { T("$n", cutOf("tall", 25), Paper) }
            else Box(Modifier.size(46.dp), Alignment.CenterStart) { T("$n", cutOf(if (mag) "fat" else s.sign, 46), if (mag) Ink else sk.big, Modifier.row(46.dp)) }
            T(t, sk.word(if (menu) 17 else if (mini) 14 else 15, if (market) FontWeight.Bold else FontWeight.Medium, if (cute || menu) 3 else if (mini) 3.1 else 3.3), sk.ink, Modifier.weight(1f))
        }
    }
}
@Composable private fun About(r: Rack, t: String) = with(r) {
    if (mag) Row(side.fillMaxWidth(), Arrangement.spacedBy(14.dp)) {          // 第一個字放大，像雜誌內文的開頭
        Row(Modifier.weight(1f).clearAndSetSemantics { contentDescription = t }, Arrangement.spacedBy(8.dp)) { val first = t.take(if (t.isNotEmpty() && t[0].isHighSurrogate()) 2 else 1); T(first, cutOf("ming", 62), sk.c2W, Modifier.row(57.dp)); T(t.drop(first.length), plain(16, FontWeight.Medium, 10), sk.ink, Modifier.weight(1f)) }
        StoreLogo(s.mark, 76.dp)
    } else Row(side.fillMaxWidth().then(if (cute) Modifier.rotate(-0.6f).background(Paper).padding(horizontal = 14.dp, vertical = 16.dp) else Modifier), Arrangement.spacedBy(14.dp)) { StoreLogo(s.mark, if (mini) 64.dp else 56.dp); T(t, sk.word(if (menu) 17 else if (mini) 14 else 15, more = if (cute || menu) 4 else if (mini) 5.9 else 6.3), if (cute) Ink else sk.ink, Modifier.weight(1f)) }
}
@Composable private fun Contact(r: Rack, id: String) = with(r) {
    val ink = if (market) sk.cInk else sk.slipInk
    val box = side.fillMaxWidth().rotate(if (cute) 0.5f else 0f).let { if (mini) it.round(sk.slip, 20) else if (market) it.background(sk.c).border(3.dp, Ink) else if (menu) it.border(1.5.dp, sk.line) else if (mag) it.lineTop(Ink).lineBottom(Ink) else it.background(Paper) }
    H(12, box.padding(vertical = if (mini) 16.dp else 14.dp).padding(start = if (mag) 0.dp else if (mini) 18.dp else 16.dp, end = if (mag) 0.dp else 14.dp)) {
        V(2, Modifier.weight(1f)) { T("LINE ID", plain(12), ink); val word = @Composable { T(id, cutOf("slim", if (mini) 21 else 25), ink, max = 2) }; if (taps == null) word() else SelectionContainer { word() } }
        val over = if (menu) sk.board else Paper
        H(6, Modifier.tap(taps) { copyLine() }.heightIn(min = 44.dp).background(if (menu) sk.chalk else Ink, if (mini) RoundedCornerShape(14.dp) else RectangleShape).padding(horizontal = 16.dp).semantics { contentDescription = "複製 LINE ID：$id" }) { Ico("copy", 17, over, line = 1.8f); T("複製", plain(if (mini) 14 else 15, if (mini) FontWeight.Bold else FontWeight.ExtraBold), over, Modifier.clearAndSetSemantics {}, max = 1) }
    }
}
@Composable private fun Foot(r: Rack) = with(r) {
    val ink = if (mini) sk.ink2 else sk.ink; val how = plain(12, FontWeight.Medium, 2.6)
    V(4, side.fillMaxWidth().padding(top = 48.dp, bottom = 30.dp), if (mini) Alignment.CenterHorizontally else Alignment.Start) {
        for (t in s.foot) T(t, how, ink, align = if (mini) TextAlign.Center else TextAlign.Start)
        H(6, Modifier.tap(taps) { report() }.heightIn(min = 44.dp).semantics { contentDescription = "檢舉這家店：${s.name}" }) { Ico("flag", 15, ink, line = 1.8f); T("檢舉這家店", plain(12, if (mini) FontWeight.Medium else FontWeight.Bold), ink, Modifier.clearAndSetSemantics {}, under = true) }
    }
}

/** 分類的一顆。panel＝在店裡打開的面板裡（款式、取貨方式） */
@Composable fun StoreCat(text: String, on: Boolean, sk: Skin, i: Int = 0, panel: Boolean = false, taps: ShopTaps? = null, run: () -> Unit) {
    val hit = (if (taps == null && !panel) Modifier else Modifier.press(role = if (panel) Role.RadioButton else Role.Tab, run = run)).semantics { selected = on }.heightIn(min = 44.dp).widthIn(min = if (sk.id == "mag" && !panel) 44.dp else 52.dp); if (panel) Tick(on)
    @Composable fun one(style: androidx.compose.ui.text.TextStyle, ink: Color, mod: Modifier, pad: Dp = 15.dp) = Box(mod.padding(horizontal = pad), Alignment.Center) { T(text, style, ink, max = 1) }
    if (panel && sk.id != "mini") { val ink = if (on) sk.sheet else sk.ink; val box = (if (sk.id == "cute" && i % 2 == 1) hit.rotate(1f) else hit).background(if (on) sk.ink else Color.Transparent).border(1.5.dp, sk.ink)
        return if (sk.id == "mag") one(sk.pick(), ink, if (on) box.lineBottom(sk.c2W, 4.dp) else box, 8.dp) else one(sk.pick(), ink, box)
    }
    when (sk.id) {
        "mag" -> one(cut("ming", 19), Ink, if (on) hit.lineBottom(sk.c2W, 4.dp) else hit, 2.dp)
        "mini" -> one(plain(14, if (on) FontWeight.Bold else FontWeight.Medium), if (on) Paper else Ink, hit.background(if (on) Ink else sk.slip, CircleShape), 17.dp)
        "menu" -> one(cut("kai", 17), if (on) sk.board else sk.ink, hit.background(if (on) sk.chalk else Color.Transparent).border(1.5.dp, if (on) Color.Transparent else sk.line))
        "market" -> one(plain(15, FontWeight.ExtraBold), if (on) Paper else Ink, hit.background(if (on) Ink else Paper).border(2.dp, Ink))
        else -> one(sk.word(15), if (on) Paper else Ink, hit.rotate(if (i % 2 == 0) -1.2f else 1f).background(if (on) Ink else Paper))
    }
}

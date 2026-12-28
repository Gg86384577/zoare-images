package tw.zoare.mall

import androidx.compose.animation.core.*
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.scrollable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.*
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInParent
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import kotlin.math.roundToInt
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import tw.zoare.mall.brain.*

// 逛逛（老闆 12/27 看過的樣子，跟網頁版 app/js/shop/browse.js 同一頁）：
// 上面一張這一區顏色的紙：搜尋和篩選（玻璃的，往下滑收起來、往上滑一點就回來）→ 三區的字 → 現在在看什麼、幾款、怎麼排 → 分類（往下滑，名字黏在最上面）
// 下面一張白紙：加了哪些條件 → 這一區的規則一句話 → 兩個一排的商品 → 最後小貓：找不到就許願

/** 逛逛的條件：打的字三區共用，其他的每一區各記各的。切到別的分頁再回來還在 */
@Immutable data class Want(val q: String = "", val by: Map<String, Map<String, String>> = emptyMap()) {
    val args: Args get() = argsOf("q" to q, "by" to by)
    fun of(line: String, key: String) = by[line]?.get(key) ?: ""
    fun put(line: String, key: String, id: String) = copy(by = by + (line to ((by[line] ?: emptyMap()) + (key to id)).filterValues { it.isNotEmpty() }))
    /** 再按一次就是不要這個條件 */
    fun toggle(line: String, key: String, id: String) = put(line, key, if (of(line, key) == id) "" else id)
    /** 條件全部拿掉，怎麼排留著 */
    fun bare(line: String) = copy(by = by + (line to (by[line] ?: emptyMap()).filterKeys { it == "sort" }))
}
@Serializable private class Start(val line: String, val q: String, val want: Map<String, String>)

@Composable fun BrowseView() {
    val shell = LocalShell.current; val scope = rememberCoroutineScope(); val focus = remember { FocusRequester() }
    var want by remember { mutableStateOf(Want()) }; var typed by remember { mutableStateOf("") }; var more by remember(want) { mutableIntStateOf(1) }          // 往下滑到底就多拿一段
    // 打字打到一半不用一直找：停 0.15 秒再找
    LaunchedEffect(typed) { val q = typed.trim(); if (q != want.q) { delay(150); want = want.copy(q = q) } }
    // 別頁帶條件來：先換到找得到東西的那一區，那一區換成帶來的條件
    val parcel = shell.parcel["browse"]
    LaunchedEffect(parcel) {
        val p = parcel ?: return@LaunchedEffect; shell.parcel.remove("browse")
        scope.launch {
            if (p.yes("focus")) { delay(350); focus.requestFocus(); return@launch }
            val s = try { shell.brain.view<Start>("browseStart", p) } catch (_: BrainFault) { return@launch }
            shell.act("line", argsOf("line" to s.line)); want = Want(s.q, want.by + (s.line to s.want.filterValues { it.isNotEmpty() })); typed = s.q
        }
    }
    Load<Browse>("browse", want.args + ("n" to more * 48)) { m -> BrowseBody(m, want, { want = it }, typed, { typed = it }, focus) { if (m.count > m.items.size) more = maxOf(more, m.items.size / 48 + 1) } }
}

/** 最上面那一排：往下滑一點點（24）收起來，畫面都給商品；往上滑一點點（12）就回來 */
class Shy {
    var hid by mutableStateOf(false); private var y = 0f; private var edge = 0f
    fun move(by: Float, top: Boolean, keep: Boolean, px: Float) {
        y = if (top) 0f else maxOf(0f, y + by); edge = if (hid) maxOf(edge, y) else minOf(edge, y)
        if (if (hid) y < 30 * px || y < edge - 12 * px else !keep && y > 54 * px && y > edge + 24 * px) { hid = !hid; edge = y }
    }
    fun show() { hid = false; edge = y }
}
private const val CATS = 1                                                 // 清單裡的第幾塊是分類那一排（第 0 塊是標題那張紙）
/** 一塊紙：up＝往上長到螢幕外面（往下拉不會露出白邊），end＝紙到這裡為止，下面有一點點影子 */
fun Modifier.sheet(color: Color, up: Boolean, end: Boolean) = drawBehind {
    val far = 900.dp.toPx(); if (up) drawRect(color, Offset(0f, -far), Size(size.width, size.height + far + 1)) else drawRect(color)
    if (end) { val s = 14.dp.toPx(); drawRect(Brush.verticalGradient(listOf(0.15f, 0.07f, 0.025f, 0f).map { hex("#46180e").copy(alpha = it) }, size.height, size.height + s), Offset(0f, size.height), Size(size.width, s)) }
}

@Composable private fun BrowseBody(m: Browse, want: Want, set: (Want) -> Unit, typed: String, type: (String) -> Unit, focus: FocusRequester, reach: () -> Unit) {
    val shell = LocalShell.current; val edge = LocalEdges.current; val den = LocalDensity.current; val still = LocalStill.current; val keys = LocalFocusManager.current; val scope = rememberCoroutineScope(); val list = rememberLazyListState(); val back = rememberBehind()
    val page = m.lines.firstOrNull { it.id == m.line }?.pg ?: "cover"; val sheen = shell.theme[m.line]; val women = m.line == "women"; val paper by animateColorAs(sheen.soft); val rows = remember(m.items) { m.items.chunked(2) }; Wears(page)
    var zone by remember(m.line) { mutableStateOf(m.line) }; var open by remember { mutableStateOf("") }; var writing by remember { mutableStateOf(false) }          // zone：手指按到哪一區（大腦還沒回，底線先過去）；open：開著哪一張面板
    val now by rememberUpdatedState(m); val pics = if (m.shelf.pics) 84.dp else 0.dp; val drop by animateDpAsState(pics, tween(200), label = "pics")
    // ---- 上面那一排收、放；分類的名字停在哪裡
    val shy = remember { Shy() }; val up by animateFloatAsState(if (shy.hid) 0f else 1f, if (still) snap() else tween(300, easing = CubicBezierEasing(0.22f, 1f, 0.36f, 1f)), label = "shy")
    val stick = { with(den) { (edge.top + 56.dp * up - drop).toPx() } }                        // 那一排黏住的時候，頂端在哪裡（有圖的：圖收到上面去，只剩名字）
    val seat = { list.layoutInfo.visibleItemsInfo.firstOrNull { it.index == CATS }?.offset?.toFloat() ?: if (list.firstVisibleItemIndex > CATS) -1e6f else 1e6f }
    val stuck by remember(edge, den, pics) { derivedStateOf { seat() <= stick() && (list.firstVisibleItemIndex > 0 || list.firstVisibleItemScrollOffset > 0) } }; val gone by remember { derivedStateOf { list.firstVisibleItemIndex > 0 || list.firstVisibleItemScrollOffset > with(den) { 30.dp.toPx() } } }
    val typing by rememberUpdatedState(writing)
    val watch = remember(den) { object : NestedScrollConnection {
        override fun onPreScroll(available: Offset, source: NestedScrollSource): Offset { if (source == NestedScrollSource.UserInput && typing) keys.clearFocus(); return Offset.Zero }
        override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource): Offset { shy.move(-consumed.y, list.firstVisibleItemIndex == 0 && list.firstVisibleItemScrollOffset == 0, typing, den.density); return Offset.Zero }
    } }
    /** 換了條件：已經滑下去的，回到商品的第一排 */
    fun toTop() = scope.launch { if (seat() < stick()) list.scrollToItem(CATS, -stick().roundToInt()) }
    fun put(w: Want) { set(w); toTop() }
    Rises { shy.show(); if (still) list.scrollToItem(0) else list.animateScrollToItem(0) }
    /** 換一區：字從旁邊推進來，紙換一種顏色 */
    fun line(id: String) { keys.clearFocus(); if (id == m.line) return; zone = id; shy.show(); scope.launch { list.scrollToItem(0) }; shell.run("line", argsOf("line" to id)) }
    val slide = remember { Animatable(0f) }; val was = remember { arrayOf(m.line) }
    LaunchedEffect(m.line) { if (was[0] != m.line) { val ids = m.lines.map { it.id }; val side = if (ids.indexOf(m.line) > ids.indexOf(was[0])) 1f else -1f; was[0] = m.line; if (!still) { slide.snapTo(side); slide.animateTo(0f, tween(360, easing = CubicBezierEasing(0.22f, 1f, 0.36f, 1f))) } } }
    val slid = Modifier.graphicsLayer { translationX = slide.value * 44.dp.toPx(); alpha = 1f - kotlin.math.abs(slide.value) }
    // ---- 分類：批發有圖，女裝、代購只有字。太多的放前十三個，其他的從「全部分類」挑；挑到的排到「全部」後面
    val at = want.of(m.line, m.shelf.key); val few = m.shelf.pics && m.shelf.list.size > 14
    val shown = remember(m.shelf, at) { val a = if (few) m.shelf.list.take(13) else m.shelf.list; val x = m.shelf.list.firstOrNull { it.id == at }; if (x == null || a.any { it.id == at }) a else a.take(1) + x + a.drop(1) }
    fun cat(id: String) = put(want.toggle(m.line, m.shelf.key, id))

    CompositionLocalProvider(LocalSheen provides sheen, LocalLight provides women) {
        Box(Modifier.fillMaxSize().background(Cream).nestedScroll(watch)) {
            LazyColumn(Modifier.fillMaxSize().behind(back).background(Cream), list) {
                item("lid") { CompositionLocalProvider(LocalTint provides sheen.text) { Column(Modifier.fillMaxWidth().sheet(paper, true, false).padding(top = edge.top + 60.dp)) { Zones(m.lines, zone) { line(it) }; HeadLine(m, want, slid) { open = "sort" } } } }
                item("cats") { Box(Modifier.fillMaxWidth().height(drop + 46.dp).sheet(paper, false, true)) }
                if (m.chosen.isNotEmpty()) item("chosen") { Chosen(m.chosen, slid, { put(want.put(m.line, it, "")) }) { put(want.bare(m.line)) } }
                m.note?.let { n -> item("note") { NoteLine0(n, slid) } }
                m.empty?.let { e -> item("empty") { EmptyBox(e, slid, { if (e.loose > 0) put(want.bare(m.line)) else { type(""); put(want.bare(m.line).copy(q = "")) } }, { line(it) }) { type(it); toTop() } } }
                items(rows, { "two/${it[0].id}" }, { m.line }) { two ->
                    if (two === rows.getOrNull(rows.size - 6) || two === rows.last()) LaunchedEffect(m.items.size) { reach() }
                    Box(slid.padding(bottom = if (women) 32.dp else 34.dp)) { WareRow(two, "browse") }
                }
                if (m.count > 12 && m.items.size >= m.count) item("end") { T("到底了，共 ${comma(m.count)} 款", tNote.loose(1.54), Soft, Modifier.fillMaxWidth().padding(top = 4.dp, bottom = 18.dp), align = TextAlign.Center) }
                item("fin") { Kitten(m.wish, sheen, Modifier.padding(top = if (rows.isEmpty()) 60.dp else 30.dp)) { shell.go("wish", argsOf("zone" to m.line) + if (want.q.isEmpty()) emptyMap() else argsOf("q" to want.q)) } }
            }
            CompositionLocalProvider(LocalBehind provides back) {
                // 分頁列下面一片霧；滑到最後的小貓就不用了
                val fin by remember { derivedStateOf { val v = list.layoutInfo; v.visibleItemsInfo.any { it.key == "fin" && it.offset < v.viewportEndOffset - with(den) { 96.dp.toPx() } } } }; val mist by animateFloatAsState(if (fin) 0f else 1f, tween(180), label = "mist")
                Haze(maxOf(edge.bottom, 10.dp) + 14.dp, Modifier.align(Alignment.BottomCenter).graphicsLayer { alpha = mist })
                val far by animateFloatAsState(if (gone && !stuck) 1f else 0f, tween(200), label = "scrim"); val ice by animateFloatAsState(if (stuck) 1f else 0f, tween(180), label = "ice")
                Box(Modifier.fillMaxWidth().height(edge.top + 40.dp).graphicsLayer { alpha = far }.background(Brush.verticalGradient(0f to paper, 0.6f to paper, 1f to paper.copy(alpha = 0f))))
                Box(Modifier.fillMaxWidth().layout { c, k -> val h = maxOf(0f, stick() + (drop + 46.dp).toPx()).roundToInt(); val p = c.measure(k.copy(minHeight = h, maxHeight = h)); layout(p.width, h) { p.place(0, 0) } }.graphicsLayer { alpha = ice }) { Box(Modifier.matchParentSize().glass(RectangleShape, 0.86f, 0.dp, Cream)); Box(Modifier.align(Alignment.BottomCenter).fillMaxWidth().height(0.7.dp).background(hex("#241712").copy(alpha = 0.16f))) }
                Box(Modifier.fillMaxWidth().offset { IntOffset(0, maxOf(seat(), stick()).coerceAtMost(1e5f).roundToInt()) }.scrollable(list, Orientation.Vertical, reverseDirection = true)) {
                    CompositionLocalProvider(LocalTint provides if (stuck) hex("#241712") else sheen.text) {
                        CatRow(m, shown, at, if (few) m.shelf.list.size - 13 else 0, slid, { if (drop.value <= 0f) 1f else ((seat() - stick()) / with(den) { 60.dp.toPx() }).coerceIn(0f, 1f) }, { cat(it) }) { open = "shelf" }
                    }
                }
                FindBar(typed, { type(it) }, m.find, m.chosen.size, focus, Modifier.offset { IntOffset(0, if (up == 0f) -4000 else ((edge.top + 6.dp).toPx() - (1 - up) * 14.dp.toPx()).roundToInt()) }.graphicsLayer { alpha = up }, { writing = it; if (it) shy.show() }) { keys.clearFocus(); open = "sift" }
            }
        }
        when (open) {
            "sort" -> Sheet("要怎麼排", { open = "" }) { val close = LocalClose.current; V(8) { for (s in m.sorts) OptionRow(s.name, s.note, s.id == m.sort) { put(want.put(m.line, "sort", s.id)); close() } } }
            "sift" -> SiftSheet(now, want, { put(it) }) { open = "" }
            "shelf" -> Sheet("全部分類", { open = "" }) { val close = LocalClose.current; AllCats(m.shelf.list, at) { close(); put(want.put(m.line, m.shelf.key, it)) } }
        }
    }
}

/** IP批發｜女裝批發｜各國代購：紙上的三個字，選到的下面有一條線 */
@Composable fun Zones(lines: List<LineTab>, at: String, mod: Modifier = Modifier, pick: (String) -> Unit) = Row(mod.fillMaxWidth().height(44.dp).padding(horizontal = 8.dp), Arrangement.spacedBy(if (slimmer) 0.dp else 6.dp, Alignment.CenterHorizontally)) {
    Tick(at)
    for (l in lines) { val on = l.id == at; val k by animateFloatAsState(if (on) 1f else 0f, glide(), label = "zone"); val ink = LocalTint.current
        Box(Modifier.fillMaxHeight().press(role = Role.Tab) { pick(l.id) }.semantics { selected = on }.drawBehind { val w = 26.dp.toPx() * k; if (k > 0.02f) drawRoundRect(ink, Offset((size.width - w) / 2, size.height - 8.dp.toPx()), Size(w, 3.dp.toPx()), androidx.compose.ui.geometry.CornerRadius(1.5.dp.toPx())) }.padding(horizontal = 12.dp), Alignment.Center) { T(l.name, tWord.sized(15.5.sp).bold, ink.copy(alpha = 0.74f + 0.26f * k), max = 1) } }
}
/** 現在在看什麼、幾款；右邊怎麼排 */
@Composable private fun HeadLine(m: Browse, want: Want, mod: Modifier, sort: () -> Unit) = Row(Modifier.fillMaxWidth().padding(top = 12.dp).padding(horizontal = if (slimmer) 16.dp else Side).heightIn(min = 58.dp), Arrangement.spacedBy(14.dp), Alignment.Bottom) {
    Column(mod.weight(1f)) {
        Title(m.title, 27, max = 2)
        Row(Modifier.padding(top = 1.dp).clearAndSetSemantics { contentDescription = "找到 ${m.count} 款" + (m.within?.let { "，$it" } ?: ""); liveRegion = LiveRegionMode.Polite }) { val s = tNote.sized(14.sp).medium; Roll(m.count, s.semi.even); T(" 款" + (m.within?.let { "・$it" } ?: ""), s, max = 1) }
    }
    if (m.sorts.isNotEmpty()) { val name = m.sorts.firstOrNull { it.id == want.of(m.line, "sort").ifEmpty { m.sort } }?.name ?: ""
        Box(Modifier.heightIn(min = 44.dp).widthIn(min = 44.dp).press(run = sort).semantics { contentDescription = "怎麼排：$name" }, Alignment.BottomEnd) { H(3) { T(name, tWord.sized(14.5.sp).semi, mod = Modifier.clearAndSetSemantics {}, max = 1); Ico("chev-d", 15, bold = true) } } }
}

/** 分類那一排：選到的那一個自己捲到中間 */
@Composable private fun CatRow(m: Browse, list: List<Browse.Shelf.One>, at: String, extra: Int, mod: Modifier, seen: () -> Float, pick: (String) -> Unit, all: () -> Unit) {
    val s = rememberScrollState(); val spots = remember(m.line) { HashMap<String, Pair<Float, Int>>() }; var view by remember { mutableIntStateOf(0) }; val still = LocalStill.current; val women = m.line == "women"; Tick("${m.line}/$at")
    LaunchedEffect(at, m.line, view) { val (x, w) = spots[at] ?: return@LaunchedEffect; val to = (x - (view - w) / 2f).roundToInt().coerceAtLeast(0); if (still) s.scrollTo(to) else s.animateScrollTo(to, glide()) }
    Row(mod.fillMaxWidth().onGloballyPositioned { view = it.size.width }.horizontalScroll(s).padding(horizontal = if (slimmer) 8.dp else 12.dp)) {
        for (c in list) key(c.id) { CatOne(c.name, c.id == at, m.shelf.pics, women, Modifier.onGloballyPositioned { spots[c.id] = it.positionInParent().x to it.size.width }, { pick(c.id) }) { val shot = c.shot; if (shot != null) Pic(shot, 66.dp, low = true, mod = Modifier.fillMaxSize().graphicsLayer { alpha = seen() }) else Round0(seen) { Ico("grid", 22) } } }
        if (extra > 0) CatOne("全部分類", false, true, false, Modifier, all) { Round0(seen) { T("＋$extra", play(19), max = 1) } }
    }
}
@Composable private fun BoxScope.Round0(seen: () -> Float, inside: @Composable () -> Unit) = Box(Modifier.align(Alignment.Center).size(54.dp).graphicsLayer { alpha = seen() }.background(LocalSheen.current?.tint ?: Shelf, CircleShape), Alignment.Center) { inside() }
@Composable private fun CatOne(name: String, on: Boolean, pics: Boolean, women: Boolean, mod: Modifier, run: () -> Unit, pic: @Composable BoxScope.() -> Unit) {
    val k by animateFloatAsState(if (on) 1f else 0f, tween(280, easing = CubicBezierEasing(0.22f, 1f, 0.36f, 1f)), label = "cat"); val ink = LocalTint.current
    Column(mod.then(if (pics) Modifier.width(if (slimmer) 74.dp else 80.dp) else Modifier.widthIn(min = 44.dp)).press(role = Role.Tab, deep = 0.96f, run = run).semantics(mergeDescendants = true) { selected = on }.drawBehind {
        val y = size.height - (if (women) 8.5.dp else 9.dp).toPx(); val full = if (women) size.width - 20.dp.toPx() else 24.dp.toPx(); if (k > 0.02f) drawRect(ink, Offset((size.width - full * k) / 2, y), Size(full * k, (if (women) 1.5.dp else 2.dp).toPx()))
    }.padding(horizontal = if (pics) 3.dp else 10.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        if (pics) Box(Modifier.padding(top = 16.dp, bottom = 2.dp).size(66.dp), content = pic)
        Box(Modifier.height(46.dp), Alignment.Center) { T(name, if (women) cutOf(if (on) "song" else "thin", 16).copy(letterSpacing = 0.05.em) else tNote.sized(14.sp).let { if (on) it.bold else it.medium }, max = 1) }
    }
}
/** 全部的分類，一次看完：圖、名字、幾款 */
@Composable private fun AllCats(list: List<Browse.Shelf.One>, at: String, pick: (String) -> Unit) = Even(if (slimmer) 3 else 4, 10.dp, 20.dp) { for (c in list) V(0, Modifier.press(deep = 0.96f) { pick(c.id) }.semantics(mergeDescendants = true) { selected = c.id == at }, Alignment.CenterHorizontally) {
    Box(Modifier.fillMaxWidth().aspectRatio(1f).background(Shelf, RoundedCornerShape(Round.tile)).then(if (c.id == at) Modifier.border(2.dp, hex("#241712"), RoundedCornerShape(Round.tile)) else Modifier), Alignment.Center) { val shot = c.shot; if (shot != null) Pic(shot, 84.dp, mod = Modifier.fillMaxSize().padding(if (shot.cut) 7.dp else 0.dp)) else Ico("grid", 26) }
    T(c.name, tNote.semi, mod = Modifier.padding(top = 7.dp), max = 2, align = TextAlign.Center); T("${comma(c.n)} 款", tTiny.even, Ink2, Modifier.padding(top = 1.dp), max = 1)
} }

/** 搜尋：一片玻璃，跟首頁那一條同一個位置；右邊是篩選。打字的時候外框變清楚 */
@Composable private fun FindBar(text: String, set: (String) -> Unit, place: String, n: Int, focus: FocusRequester, mod: Modifier, writing: (Boolean) -> Unit, sift: () -> Unit) {
    val keys = LocalFocusManager.current; var here by remember { mutableStateOf(false) }; val edge by animateFloatAsState(if (here) 1f else 0f, tween(160), label = "edge"); val black = hex("#241712"); val round = RoundedCornerShape(23.dp)
    H(8, mod.fillMaxWidth().padding(horizontal = 12.dp).height(46.dp).glass(round, 0.78f, 6.dp, hex("#fffcf8")).border(1.5.dp, black.copy(alpha = edge), round).padding(start = 15.dp, end = 5.dp)) {
        Ico("search", 18, black, bold = true)
        BasicTextField(text, { set(it.take(60)) }, Modifier.weight(1f).focusRequester(focus).onFocusChanged { if (here != it.isFocused) { here = it.isFocused; writing(here) } }.semantics { contentDescription = "搜尋商品" }, textStyle = tType.sized(16.sp).medium.copy(color = black), singleLine = true, cursorBrush = SolidColor(black),
            keyboardOptions = KeyboardOptions(KeyboardCapitalization.None, false, KeyboardType.Text, ImeAction.Search), keyboardActions = KeyboardActions(onSearch = { keys.clearFocus() }), decorationBox = { inner -> Box(Modifier.height(44.dp), Alignment.CenterStart) { if (text.isEmpty()) T(place, tType.sized(16.sp).medium, hex("#5d5650"), Modifier.clearAndSetSemantics {}, max = 1); inner() } })
        if (text.isNotEmpty()) Box(Modifier.size(38.dp, 44.dp).press(deep = 0.9f) { set(""); focus.requestFocus() }.semantics { contentDescription = "清除搜尋" }, Alignment.Center) { Ico("x", 17, hex("#5d5650"), bold = true) }
        val fill by animateColorAs(if (n > 0) black else black.copy(alpha = 0f))
        Box(Modifier.height(44.dp).press(run = sift).semantics { contentDescription = if (n > 0) "篩選，已經選了 $n 個" else "篩選" }, Alignment.Center) { CompositionLocalProvider(LocalTint provides if (n > 0) hex("#fffaf4") else black) { H(5, Modifier.height(36.dp).background(fill, CircleShape).padding(start = 11.dp, end = 13.dp).clearAndSetSemantics {}) { Ico("sliders", 17); T(if (n > 0) "篩選 $n" else "篩選", tNote.sized(14.sp).semi, max = 1) } } }
    }
}

/** 加了哪些條件：按一下就拿掉 */
@Composable private fun Chosen(list: List<Browse.Pick>, mod: Modifier, drop: (String) -> Unit, all: () -> Unit) = Flow(8.dp, 0.dp, mod.fillMaxWidth().padding(horizontal = Side).padding(top = 14.dp)) {
    for (x in list) key(x.key) { Box(Modifier.heightIn(min = 44.dp).press { drop(x.key) }.semantics { contentDescription = "不要只看「${x.name}」" }, Alignment.Center) { H(5, Modifier.heightIn(min = 36.dp).background(hex("#241712"), CircleShape).padding(start = 14.dp, end = 11.dp).clearAndSetSemantics {}) { T(x.name, tNote.sized(14.sp).semi, hex("#fffaf4"), Modifier.weight(1f, false), max = 1); Ico("x", 13, hex("#fffaf4"), bold = true) } } }
    if (list.size > 1) UnderLink("全部拿掉", run = all)
}
/** 這一區的規則，一句話 */
@Composable private fun NoteLine0(n: Browse.Note, mod: Modifier) { val shell = LocalShell.current; val go = n.go
    H(9, mod.fillMaxWidth().then(if (go != null) Modifier.press { shell.go(go) } else Modifier).padding(horizontal = if (slimmer) 16.dp else Side).heightIn(min = 56.dp).padding(top = 15.dp, bottom = 13.dp)) {
        n.tier?.let { Badge(Mark(if (it.id == "vip") "pre" else "now", it.name)) }
        T(buildAnnotatedString { withStyle(SpanStyle(fontWeight = FontWeight.Bold, color = hex("#241712"))) { append(n.lead) }; append(n.text) }, tNote.sized(13.5.sp).medium.loose(1.55), Soft, Modifier.weight(1f))
        if (go != null) Ico("chev-r", 14, Soft, bold = true)
    }
}
/** 找不到：說為什麼，給出路（拿掉條件、別區有、大家常找的） */
@Composable private fun EmptyBox(e: Browse.Empty, mod: Modifier, go: () -> Unit, line: (String) -> Unit, type: (String) -> Unit) = Column(mod.fillMaxWidth().padding(horizontal = if (slimmer) 16.dp else Side).padding(top = 34.dp, bottom = 26.dp)) {
    Title(e.title, 30); T(e.text, tWord.loose(1.53), Soft, Modifier.padding(top = 8.dp, bottom = 20.dp))
    Flow(12.dp, 12.dp) { Btn(e.go, Kind.INK, run = go); for (o in e.others) Btn(o.text, Kind.GHOST) { line(o.id) } }
    if (e.ideas.isNotEmpty()) { Hair(Fine, Modifier.padding(top = 32.dp, bottom = 22.dp)); T("大家常找", tWord.bold, mod = Modifier.padding(bottom = 8.dp).semantics { heading() }); Flow(8.dp, 0.dp) { for (s in e.ideas) Chip(s) { type(s) } } }
}

/** 篩選：全部的條件放在一起，選了馬上算出還有幾款；再按一次就拿掉。後面的商品跟著換，關掉就看得到 */
@Composable private fun SiftSheet(m: Browse, want: Want, set: (Want) -> Unit, close: () -> Unit) {
    val shell = LocalShell.current; var s by remember { mutableStateOf<Sift?>(null) }; LaunchedEffect(want) { try { s = shell.brain.view<Sift>("sifting", want.args + ("line" to m.line)) } catch (_: BrainFault) {} }
    Sheet("篩選", close, foot = { val end = LocalClose.current; val x = s; Btn("全部拿掉", Kind.GHOST, tall = true, on = x?.any == true) { set(want.bare(m.line)) }; Btn(if (x == null) "看商品" else if (x.count > 0) "看 ${comma(x.count)} 款" else "沒有這樣的商品", Kind.INK, Modifier.weight(1f), tall = true, wide = true) { end() } }) {
        val x = s; if (x == null) Box(Modifier.fillMaxWidth().height(260.dp), Alignment.Center) { Spin(26, Ink2) }
        else V(24, Modifier.padding(top = 2.dp, bottom = 8.dp)) { for (g in x.groups) Column(Modifier.fillMaxWidth()) {
            T(g.title, tWord.bold, mod = Modifier.padding(bottom = 5.dp).semantics { heading() })
            Flow(8.dp, 0.dp) { for (o in g.opts) SiftChip(o, want.of(m.line, g.key) == o.id) { set(want.toggle(m.line, g.key, o.id)) } }
            g.note?.let { T(it, tNote.loose(1.54), Ink2, Modifier.padding(top = 6.dp)) }
        } }
    }
}
@Composable private fun SiftChip(o: Sift.Opt, on: Boolean, run: () -> Unit) { val can = o.n > 0 || on; val fill by animateColorAs(if (on) Ink else Shelf); val ink = if (on) Paper else Ink
    Box(Modifier.heightIn(min = 44.dp).press(can, role = Role.Checkbox, run = run).semantics(mergeDescendants = true) { selected = on }.alpha(if (can) 1f else 0.45f), Alignment.Center) { H(7, Modifier.heightIn(min = 38.dp).background(fill, CircleShape).padding(horizontal = 14.dp)) { o.dot?.let { ClothDot(it, 14.dp, if (on) Modifier.border(1.5.dp, Paper.copy(alpha = 0.85f), CircleShape) else Modifier) }; T(o.name, tWord.semi, ink, max = 1); T(comma(o.n), tTiny.medium.even, ink.copy(alpha = 0.76f), max = 1) } }
}

/** 最後一塊：這一區的小貓，找不到就許願。小貓會慢慢呼吸 */
@Composable fun Kitten(w: Browse.Wish, sheen: Sheen, mod: Modifier = Modifier, on: (() -> Float)? = null, go: () -> Unit) {
    val edge = LocalEdges.current; val still = LocalStill.current; val seen = LocalSeen.current; val small = slimmer; val side = if (small) 258.dp else 292.dp; val pics = LocalPics.current
    val breath = if (still || !seen) null else rememberInfiniteTransition("breath").animateFloat(0f, 1f, infiniteRepeatable(tween(2000, easing = EaseInOutSine), RepeatMode.Reverse), label = "breath")          // 坐在那裡輕輕呼吸：看得到的時候才動
    val im = produceState(pics.ready(w.src, 720), w.src) { value = pics.ready(w.src, 720) ?: pics.load(w.src, 720) }.value
    CompositionLocalProvider(LocalTint provides sheen.text) { Box(mod.fillMaxWidth().height((if (small) 360.dp else 392.dp) + edge.bottom).background(sheen.soft).then(if (on == null) Modifier else Modifier.drawBehind { val s = 12.dp.toPx(); drawRect(Brush.verticalGradient(listOf(0.15f, 0.07f, 0.02f, 0f).map { hex("#46180e").copy(alpha = it) }, 0f, s), size = Size(size.width, s)) })) {
        if (im != null) androidx.compose.foundation.Image(im, null, Modifier.offset(if (small) (-34).dp else (-36).dp, 4.dp).size(side).then(if (on == null) Modifier else Modifier.graphicsLayer { val p = moved(on(), 0, 640, DROP); if (p < 0.66f) { val q = p / 0.66f; alpha = q; translationY = (120 - 127 * q) * density; scaleX = 0.92f + 0.092f * q } else { val q = (p - 0.66f) / 0.34f; translationY = -7 * (1 - q) * density; scaleX = 1.012f - 0.012f * q }; scaleY = scaleX }).graphicsLayer { val t = breath?.value ?: 0f; translationY = -0.6.dp.toPx() * t; scaleX = 1 + 0.012f * t; scaleY = scaleX; transformOrigin = TransformOrigin(0.56f, 0.8f) }, filterQuality = FilterQuality.High)
        Column((if (on == null) Modifier else Modifier.rising(on, 180)).padding(start = if (small) 184.dp else 206.dp, end = 14.dp, top = if (small) 54.dp else 62.dp)) {
            T(w.title, cutOf("song", if (small) 24 else 26).copy(lineHeight = if (small) 33.sp else 34.sp, letterSpacing = 0.5.sp), mod = Modifier.semantics { heading() }); T(w.text, tNote.sized(14.sp).loose(1.5), mod = Modifier.padding(top = 9.dp, bottom = 17.dp))
            Box(Modifier.heightIn(min = 46.dp).press(run = go).background(hex("#fffdfa"), CircleShape).border(0.7.dp, hex("#46180e").copy(alpha = 0.12f), CircleShape).padding(horizontal = 24.dp), Alignment.Center) { T(w.go, tWord.bold, hex("#241712"), max = 1) }
        }
    } }
}
/** 搜尋框：一顆膠囊，打了字右邊就有一個叉叉（商品庫用的） */
@Composable fun SearchField(text: String, set: (String) -> Unit, place: String, focus: FocusRequester, mod: Modifier = Modifier) {
    val keys = LocalFocusManager.current
    BasicTextField(text, { set(it.take(60)) }, mod.fillMaxWidth().focusRequester(focus).semantics { contentDescription = place }, textStyle = tType.copy(color = Ink), singleLine = true, cursorBrush = SolidColor(Ink),
        keyboardOptions = KeyboardOptions(KeyboardCapitalization.None, false, KeyboardType.Text, ImeAction.Search), keyboardActions = KeyboardActions(onSearch = { keys.clearFocus() }), decorationBox = { inner ->
            H(9, Modifier.height(46.dp).background(Shelf, CircleShape).padding(start = 15.dp, end = if (text.isEmpty()) 15.dp else 4.dp)) {
                Ico("search", 20)
                Box(Modifier.weight(1f), Alignment.CenterStart) { if (text.isEmpty()) T(place, tType, Ink2, max = 1); inner() }
                if (text.isNotEmpty()) Box(Modifier.size(44.dp).press { set(""); focus.requestFocus() }.semantics { contentDescription = "清除搜尋" }, Alignment.Center) { Box(Modifier.size(19.dp).background(Waiting, CircleShape), Alignment.Center) { Ico("x", 12, Paper, bold = true) } }
            }
        })
}

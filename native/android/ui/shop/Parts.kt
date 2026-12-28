package tw.zoare.mall

import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.*
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChanged
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import tw.zoare.mall.brain.*
import kotlin.math.abs
import kotlin.math.hypot

// 三種商品頁（批發、代購、女裝）共用的部分。批發、代購的尺寸照 app/css/shop.css 的 pd-（老闆 12/27 點頭的樣子）

/** 小字：多大、一行多高 */
fun fine(size: Number, tall: Number) = tNote.medium.sized(size.toFloat().sp).copy(lineHeight = tall.toFloat().sp)

/** 商品大圖：去背的商品直接放在這一區的紙上，一點都不裁；原本的照片是一張有白邊的印刷品。可以左右滑，下面有頁點，點一下放大看。look＝要換到第幾張（點款式的小圖） */
@Composable fun Gallery(shots: List<Shot>, tall: Dp, look: MutableState<Int?>? = null) {
    val at = rememberPagerState { shots.size }; val page = LocalPage.current; var big by remember { mutableStateOf(false) }; val scope = rememberCoroutineScope(); val still = LocalStill.current
    look?.value?.let { i -> LaunchedEffect(i) { scope.launch { page?.scroll?.animateScrollTo(0, glide()) }; if (still) at.scrollToPage(i) else at.animateScrollToPage(i); look.value = null } }
    Tick(at.settledPage)
    Box(Modifier.fillMaxWidth().height(tall).semantics { contentDescription = "商品照片，共 ${shots.size} 張"; role = Role.Image }) {
        HorizontalPager(at, Modifier.fillMaxSize().clickable(remember { MutableInteractionSource() }, null, onClickLabel = "放大看") { big = true }, key = { it }) { i ->
            val s = shots[i]; val far = { abs((at.currentPage - i) + at.currentPageOffsetFraction).coerceAtMost(1f) }; val low = if (shots.size > 1 || s.cut) 36.dp else 24.dp
            Box(Modifier.fillMaxSize().padding(horizontal = if (s.cut) 32.dp else 28.dp).padding(top = 4.dp, bottom = low).graphicsLayer { val d = far(); scaleX = 1 - d * 0.1f; scaleY = scaleX; alpha = 1 - d * 0.4f }) {
                if (s.cut) Pic(s, 420.dp, mod = Modifier.fillMaxSize(), miss = Miss.PAGE) else Pic(s, 420.dp, shadow = false, mod = Modifier.fillMaxSize().round(Paper).padding(8.dp), miss = Miss.PAGE)
            }
        }
        if (shots.size > 1) Row(Modifier.align(Alignment.BottomCenter).padding(bottom = 15.dp).clearAndSetSemantics {}, Arrangement.spacedBy(6.dp)) {
            for (i in 0 until minOf(shots.size, 12)) { val on = i == at.currentPage; val w by animateDpAsState(if (on) 18.dp else 6.dp, slap(), label = "dot"); Box(Modifier.size(w, 6.dp).background(Ink.copy(alpha = if (on) 1f else 0.32f), CircleShape)) }
        }
    }
    if (big) Loupe(shots, at.currentPage) { big = false }
}

/** 放大看：兩指放大（放開就彈回去）、往下滑關掉 */
@Composable fun Loupe(shots: List<Shot>, first: Int, close: () -> Unit) = Lifted({ close(); true }) {
    val at = rememberPagerState(first) { shots.size }; val edge = LocalEdges.current; val scope = rememberCoroutineScope(); val seen = remember { Animatable(0f) }; val zoom = remember { Animatable(1f) }; val pull = remember { Animatable(0f) }; var tall by remember { mutableFloatStateOf(1f) }; val still = LocalStill.current
    LaunchedEffect(Unit) { seen.animateTo(1f, if (still) snap() else tween(200)) }
    Box(Modifier.fillMaxSize().onSizeChanged { tall = maxOf(1f, it.height.toFloat()) }.graphicsLayer { alpha = seen.value * (1 - pull.value / tall); translationY = pull.value }.background(Paper).semantics { paneTitle = "放大看照片" }
        .pointerInput(Unit) { awaitEachGesture {
            // 兩根手指：放大；只有一根的交給左右滑、往下關
            awaitFirstDown(false); var from = 0f
            while (true) {
                val e = awaitPointerEvent(androidx.compose.ui.input.pointer.PointerEventPass.Initial); val on = e.changes.filter { it.pressed }; if (on.isEmpty()) break
                if (on.size >= 2) { val far = hypot(on[0].position.x - on[1].position.x, on[0].position.y - on[1].position.y); if (from == 0f) from = far; val to = (far / maxOf(1f, from)).coerceIn(1f, 4f); scope.launch { zoom.snapTo(to) }; e.changes.forEach { if (it.positionChanged()) it.consume() } }
            }
            if (from > 0f) scope.launch { zoom.animateTo(1f, slap()) }
        } }
        .draggable(rememberDraggableState { d -> scope.launch { pull.snapTo(maxOf(0f, pull.value + d)) } }, Orientation.Vertical, onDragStopped = { v -> if (pull.value > tall * 0.14f || v > 1800) close() else scope.launch { pull.animateTo(0f, slap()) } })) {
        HorizontalPager(at, Modifier.fillMaxSize(), key = { it }) { i -> Pic(shots[i], 900.dp, shadow = false, miss = Miss.PAGE, mod = Modifier.fillMaxSize().padding(12.dp).graphicsLayer { val z = if (i == at.currentPage) zoom.value else 1f; scaleX = z; scaleY = z }) }
        if (shots.size > 1) T("${at.currentPage + 1}／${shots.size}", tNote.semi, Ink2, Modifier.align(Alignment.BottomCenter).padding(bottom = edge.bottom + 24.dp))
        RoundIcon("x", "關閉", Modifier.align(Alignment.TopEnd).padding(top = edge.top + 8.dp, end = 16.dp), 46.dp) { close() }
    }
}

/** 批發、代購的商品頁同一個架子：這一區的紙上放大圖 → 倒數、品名、價格、規格 → 一段一段 → 浮在最下面的購買單。line＝哪一區（紙的顏色）、over＝蓋在大圖上面的（已結單的章） */
@Composable fun ProductPage(id: String, name: String, nice: String, big: Int, series: String, by: List<String>, line: String, shots: List<Shot>, fav: Boolean, share: Share?, left: String? = null, look: MutableState<Int?>? = null, state: Page0? = null, until: Double? = null, word: String = "結單", over: (@Composable () -> Unit)? = null, foot: @Composable () -> Unit, first: @Composable ColumnScope.() -> Unit, rest: @Composable ColumnScope.() -> Unit) = BoxWithConstraints(Modifier.fillMaxSize()) {
    val edge = LocalEdges.current; val tall = ((maxHeight - edge.top - edge.bottom + 44.dp) * 0.42f).coerceIn(272.dp, 360.dp)
    Framed(name, line, state = state, flush = true, gap = 0.dp, float = true, dock = foot, end = { ProductTools(id, fav, share) }, top = { Box(contentAlignment = Alignment.Center) { Gallery(shots, tall, look); over?.invoke() } }) {
        if (until != null) FlipClock(until, 19, word, Shelf, Modifier.padding(bottom = 14.dp))
        TitleBlock(name, nice, big, series, by, line, left); first()
        rest()
    }
}
/** 一段：標題（一句小字、右邊「看全部」）下面隔 16 是內容，每一段中間隔 40 */
@Composable fun Sect0(title: String, sub: String? = null, more: String? = null, spot: String = "", go: (() -> Unit)? = null, content: @Composable ColumnScope.() -> Unit) = Column(Modifier.fillMaxWidth().then(if (spot.isEmpty()) Modifier else Modifier.spot(spot)).padding(top = 40.dp), Arrangement.spacedBy(16.dp)) { Head(title, sub, more, go = go); content() }

/** 價格最大可以放多大（字高）：跟網頁版 core/print.js 的 fitYen 同一個算法。room＝有多寬可以放 */
fun fitYen(n: Int, room: Float, most: Float = 60f): Float {
    val wide = mapOf('0' to 0.664f, '1' to 0.425f, '2' to 0.552f, '3' to 0.573f, '4' to 0.603f, '5' to 0.54f, '6' to 0.616f, '7' to 0.51f, '8' to 0.611f, '9' to 0.616f, ',' to 0.262f)
    val s = comma(n); val em = s.fold(0f) { a, c -> a + (wide[c] ?: 0.62f) - 0.012f }; val long = s.fold(0f) { a, c -> a + if (c == ',') 0.45f else 1f }; val k = if (long > 3.6f) maxOf(0.56f, 3.9f / long) else 1f
    return maxOf(28f, minOf(most, room / (em * k))) * k
}
/** 商品頁的價格：左邊大大的數字（NT$ 貼在左上角），右邊一小塊講 VIP 或這是什麼錢；放不下就換到下一行 */
@Composable fun PriceBox(n: Int, tag: String, most: Float = 60f, note: (@Composable () -> Unit)? = null) = BoxWithConstraints(Modifier.fillMaxWidth().padding(top = 20.dp)) {
    val fit = fitYen(n, (minOf(maxWidth.value, 440f) - 60 - if (note != null) 140 else 0) / LocalDensity.current.fontScale, most)
    FlowRow(Modifier.fillMaxWidth(), Arrangement.SpaceBetween, Arrangement.spacedBy(12.dp)) {
        Row(Modifier.align(Alignment.CenterVertically).semantics(mergeDescendants = true) {}, Arrangement.spacedBy(5.dp), Alignment.Bottom) { Yen(n, fit, 15, false); T(tag, fine(14, 14), Ink2, Modifier.slot(14f), max = 1) }
        if (note != null) Box(Modifier.align(Alignment.CenterVertically)) { note() }
    }
}
/** 價格右邊的小框：VIP 價、代購先付什麼。裡面的 NT$ 數字用窄的那一種 */
@Composable fun SideNote(title: String, text: String, back: Color, go: (() -> Unit)? = null) = Box((if (go != null) Modifier.press(run = go) else Modifier).round(back, 10).padding(start = 14.dp, end = if (go != null) 30.dp else 14.dp, top = 9.dp, bottom = 9.dp).semantics(mergeDescendants = true) {}) {
    Column(verticalArrangement = Arrangement.spacedBy(1.dp)) {
        val i = title.indexOf("NT$"); T(buildAnnotatedString { append(if (i < 0) title else title.take(i)); if (i >= 0) withStyle(SpanStyle(fontFamily = Fonts["slim"])) { append(title.drop(i)) } }, fine(14, 20.3).bold, Ink, max = 1)
        T(text, fine(12, 17.4), Ink, max = 1)
    }
    if (go != null) Ico("chev-r", 14, Ink, Modifier.align(Alignment.CenterEnd).offset(x = 21.dp))
}
/** 下面有一條細線的字（系列、看會員方案）：點了會去別的地方 */
@Composable fun Thread1(s: String, style: TextStyle, mod: Modifier = Modifier, say: String? = null, run: () -> Unit) = Box(mod.press(say = say, run = run).heightIn(min = 44.dp).widthIn(min = 44.dp), Alignment.CenterStart) { T(s, style, Ink, Modifier.drawBehind { val h = 1.dp.toPx(); drawRect(Hair2, Offset(0f, size.height - h), Size(size.width, h)) }.padding(bottom = 1.dp), max = 1) }

/** 大標、系列、其他幾個字 */
@Composable fun ColumnScope.TitleBlock(name: String, nice: String, big: Int, series: String, by: List<String>, line: String, left: String? = null) {
    val shell = LocalShell.current; val s = fine(14, 22.4)
    T(nice, cutOf("song", big).copy(lineHeight = (big * 1.32).sp, letterSpacing = 0.01.em), Ink, Modifier.headline().clearAndSetSemantics { contentDescription = name; heading() })
    // 系列按得到的範圍高 44，位子只佔一行字
    if (series.isNotEmpty() || by.isNotEmpty() || left != null) FlowRow(Modifier.fillMaxWidth().padding(top = 4.dp), Arrangement.spacedBy(12.dp)) {
        if (series.isNotEmpty()) Thread1(series, s.semi, Modifier.slot(22.4f), "看這個系列的其他商品") { shell.toTab("browse", argsOf("q" to series, "line" to line)) }
        for (b in by) T(b, s, Ink2, max = 1); if (left != null) T(left, s, Ink2, max = 1)
    }
}

/** 規格表：左邊這一列叫什麼，右邊粗的開頭接著寫；沒有尺寸的可以用 LINE 問 */
@Composable fun SpecTable(rows: List<Row>, mod: Modifier = Modifier, ask: (() -> Unit)? = null) = Column(mod.fillMaxWidth()) {
    for (r in rows) SpecRow(r.k) {
        val s = fine(13, 19.5); val v = r.v ?: ""
        if (r.ask) FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) { T(v, s, Ink); if (ask != null) Thread1("用 LINE 問", s.semi, Modifier.slot(19.5f), run = ask) }
        else T(buildAnnotatedString { r.b?.let { withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append(it) } }; append(v) }, s, Ink)
    }
    Hair()
}

/** 浮在最下面的購買單，一片圓圓的玻璃：上面一行說明和小計，下面加減數量和唯一的主要按鈕。bare＝還沒選，只剩一顆寫著「先選…」的按鈕，上面的內容才不會被擋到 */
@Composable fun BuyBar(note: String, sum: Int?, label: String, ok: Boolean, lead: String = "小計", bare: Boolean = false, add: () -> Unit, left: (@Composable RowScope.() -> Unit)? = null) = Column(Modifier.fillMaxWidth().padding(horizontal = 14.dp).glass(RoundedCornerShape(33.dp)).padding(8.dp)) {
    val go = buzz(); val s = fine(13, 15.6).bold; val still = LocalStill.current
    AnimatedVisibility(!bare, enter = if (still) fadeIn(tween(1)) else expandVertically(glide()) + fadeIn(tween(200)), exit = if (still) fadeOut(tween(1)) else shrinkVertically(tween(200)) + fadeOut(tween(120))) {
        Row(Modifier.fillMaxWidth().padding(start = 14.dp, end = 14.dp, top = 7.dp, bottom = 9.dp), Arrangement.spacedBy(12.dp)) {
            T(note, s, mod = Modifier.weight(1f).alignByBaseline().slot(15.6f), max = 1, shrink = 0.8f)
            Row(Modifier.alignByBaseline().semantics(mergeDescendants = true) {}, Arrangement.spacedBy(7.dp)) { T(lead, s, mod = Modifier.alignByBaseline().slot(15.6f), max = 1); if (sum != null) Roll(sum, fat(24).copy(lineHeight = 21.6.sp), mod = Modifier.alignByBaseline().slot(21.6f), text = nt(sum)) else T("還沒公布", s, mod = Modifier.alignByBaseline().slot(15.6f), max = 1) }
        }
    }
    H(10, Modifier.fillMaxWidth()) { left?.invoke(this); Btn(label, Kind.INK, Modifier.weight(1f), tall = true, wide = true, on = ok) { go(HapticFeedbackType.Confirm); add() } }
}

/** 右上角的購物車，上面有幾樣 */
@Composable fun CartTool() {
    val shell = LocalShell.current; val n = (shell.badges["cart"] ?: 0).coerceAtLeast(0)
    Box {
        RoundIcon("bag", "購物車，$n 樣") { shell.toTab("cart") }
        if (n > 0) T("$n", slim(11), Paper, Modifier.align(Alignment.TopEnd).offset((-2).dp, 3.dp).background(StampRed, CircleShape).padding(horizontal = 5.dp, vertical = 1.dp).clearAndSetSemantics {}, max = 1)
    }
}
/** 右上角：購物車、分享、收藏 */
@Composable fun RowScope.ProductTools(id: String, fav: Boolean, share: Share?) {
    val shell = LocalShell.current; Tick(fav, HapticFeedbackType.ToggleOn); CartTool()
    if (share != null) RoundIcon("share", "分享") { if (share.real) shell.kit.share("${share.name}\n${share.url}") else shell.say("示範版的連結還不能打開。正式版會直接分享這個商品", "eye") }
    RoundIcon("heart", if (fav) "取消收藏" else "收藏", fill = fav) { shell.run("fav", argsOf("id" to id)) }
}

/** 用 LINE 問：話先幫他寫好（可以改），按一下就打開 LINE */
@Composable fun LineSheet(ask: Ask, close: () -> Unit) {
    val shell = LocalShell.current; var text by remember(ask) { mutableStateOf(ask.message) }
    Sheet(ask.title, close, stay = text.isNotEmpty() && text != ask.message) {
        T(ask.lead, tBody)
        FieldBox("幫你寫好的話（可以改）", "", text, { text = it }, max = 500, lines = 3)
        Btn("打開 LINE", Kind.LINE, icon = "chat", tall = true, wide = true) { shell.scope.launch {
            val o = try { shell.brain.view<LineOut>("line", argsOf("zone" to ask.zone, "text" to text)) } catch (_: BrainFault) { return@launch }
            if (o.url != null) shell.kit.open(o.url) else shell.copy(text, "已複製。示範版不會打開 LINE")
        } }
    }
}
@Serializable private class LineOut(val url: String? = null, val id: String)

/** 找不到商品（下架了、連結錯了） */
@Composable fun Gone(text: String) { val shell = LocalShell.current; Paged("找不到商品", "cover", top = {}) { Trouble("找不到這個商品。$text", "search", "去逛逛其他商品") { shell.toTab("browse", argsOf("cat" to "")) } } }

/** 一組湊單進度：代號、大大的百分比、進度條 */
@Composable fun PoolBox(p: Pool) = Panel0(Modifier.semantics(mergeDescendants = true) {}, pad = 18.dp, gap = 6.dp) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Bottom) { T(p.label, ming(17).loose(1.4), mod = Modifier.weight(1f), max = 1); Roll(p.pct, fat(34).copy(lineHeight = 27.2.sp), mod = Modifier.slot(27.2f), text = "${p.pct}%") }
    Bar(p.pct, 10.dp, least = 4)
    H(8, Modifier.fillMaxWidth()) { T(p.text, fine(13, 18.85), Ink2, Modifier.weight(1f), max = 1, shrink = 0.75f); T("湊滿${p.target}", fine(13, 18.85), Ink2, max = 1) }
}

/** 橫的四步：圖示、一句話、一句小字，中間一條淡淡的線 */
@Composable fun IconSteps(steps: List<Proxy.Step>) = Row(Modifier.fillMaxWidth()) {
    steps.forEachIndexed { i, s ->
        Column(Modifier.weight(1f).drawBehind { if (i > 0) { val y = 14.dp.toPx(); val r = 18.dp.toPx(); drawLine(Ink.copy(alpha = 0.25f), Offset(-size.width / 2 + r, y), Offset(size.width / 2 - r, y), 2.dp.toPx(), StrokeCap.Round) } }.semantics(mergeDescendants = true) {}, Arrangement.spacedBy(3.dp), Alignment.CenterHorizontally) {
            Box(Modifier.padding(bottom = 5.dp).size(28.dp).background(Shelf, CircleShape), Alignment.Center) { Ico(s.icon, 15) }
            T(s.label, fine(12, 16.8).bold, max = 1, align = TextAlign.Center, shrink = 0.75f); T(s.note, fine(12, 16.8).semi, Ink2, max = 1, align = TextAlign.Center, shrink = 0.75f)
        }
    }
}
/** 1、2、3：一顆小小的圓 */
@Composable fun No(n: Int, back: Color = Shelf, mod: Modifier = Modifier) = Box(mod.size(20.dp).background(back, CircleShape).clearAndSetSemantics {}, Alignment.Center) { T("$n", slim(12), Ink, max = 1) }

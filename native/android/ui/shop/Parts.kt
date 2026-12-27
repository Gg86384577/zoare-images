package tw.zoare.mall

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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChanged
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import tw.zoare.mall.brain.*
import kotlin.math.abs
import kotlin.math.hypot

// 三種商品頁（批發、代購、女裝）共用的部分

/** 商品大圖：可以左右滑，下面有頁點。點一下放大看。look＝要換到第幾張（點款式的小圖） */
@Composable fun Gallery(shots: List<Shot>, tall: Dp = 350.dp, look: MutableState<Int?>? = null) {
    val at = rememberPagerState { shots.size }; val page = LocalPage.current; var big by remember { mutableStateOf(false) }; val scope = rememberCoroutineScope(); val still = LocalStill.current
    look?.value?.let { i -> LaunchedEffect(i) { scope.launch { page?.scroll?.animateScrollTo(0, glide()) }; if (still) at.scrollToPage(i) else at.animateScrollToPage(i); look.value = null } }
    Tick(at.settledPage)
    Box(Modifier.fillMaxWidth().height(tall).semantics { contentDescription = "商品照片，共 ${shots.size} 張"; role = Role.Image }) {
        HorizontalPager(at, Modifier.fillMaxSize().clickable(remember { MutableInteractionSource() }, null, onClickLabel = "放大看") { big = true }, key = { it }) { i ->
            val s = shots[i]; val far = { ((at.currentPage - i) + at.currentPageOffsetFraction).coerceIn(-1f, 1f) }
            Pic(s, 420.dp, mod = Modifier.fillMaxSize().graphicsLayer { val d = abs(far()); scaleX = 1 - d * 0.18f; scaleY = scaleX; alpha = 1 - d * 0.4f }
                .then(if (s.cut) Modifier.padding(horizontal = 30.dp).padding(top = 10.dp, bottom = 30.dp) else Modifier.padding(horizontal = 24.dp).padding(bottom = 30.dp).clip(RoundedCornerShape(Round.tile))))
        }
        if (shots.size > 1) Row(Modifier.align(Alignment.BottomCenter).padding(bottom = 14.dp).clearAndSetSemantics {}, Arrangement.spacedBy(6.dp)) {
            for (i in 0 until minOf(shots.size, 12)) { val on = i == at.currentPage; val w by animateDpAsState(if (on) 18.dp else 7.dp, slap(), label = "dot"); Box(Modifier.size(w, 7.dp).background(Ink.copy(alpha = if (on) 1f else 0.22f), CircleShape)) }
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
        HorizontalPager(at, Modifier.fillMaxSize(), key = { it }) { i -> Pic(shots[i], 900.dp, shadow = false, mod = Modifier.fillMaxSize().padding(12.dp).graphicsLayer { val z = if (i == at.currentPage) zoom.value else 1f; scaleX = z; scaleY = z }) }
        if (shots.size > 1) T("${at.currentPage + 1}／${shots.size}", tNote.semi, Ink2, Modifier.align(Alignment.BottomCenter).padding(bottom = edge.bottom + 24.dp))
        RoundIcon("x", "關閉", Modifier.align(Alignment.TopEnd).padding(top = edge.top + 8.dp, end = 16.dp), 46.dp) { close() }
    }
}

/** 三種商品頁同一個架子：大圖 → 品名、價格、規格 → 一段一段 → 貼在最下面的購買單 */
@Composable fun ProductPage(id: String, title: String, series: String, by: List<String>, line: String, shots: List<Shot>, page: String, fav: Boolean, share: Share?, left: String? = null, tall: Dp = 350.dp, look: MutableState<Int?>? = null, top: (@Composable () -> Unit)? = null, foot: @Composable () -> Unit, first: @Composable ColumnScope.() -> Unit, rest: @Composable ColumnScope.() -> Unit) =
    Framed(title, page, flush = true, gap = 0.dp, dock = foot, end = { ProductTools(id, fav, share) }, top = { Gallery(shots, tall, look) }) {
        V(14) { top?.invoke(); TitleBlock(title, series, by, line, left) }
        V(14, Modifier.fillMaxWidth().padding(top = 14.dp), content = first)
        V(46, Modifier.fillMaxWidth().padding(top = 46.dp), content = rest)
    }

/** 黃色小框：VIP 價、代購先付什麼 */
@Composable fun SideNote(title: String, text: String, go: (() -> Unit)? = null) = H(8, Modifier.then(if (go != null) Modifier.press(run = go) else Modifier).round(LocalShell.current.theme["lemon"].soft).padding(horizontal = 13.dp, vertical = 10.dp).semantics(mergeDescendants = true) {}) {
    V(2) { T(title, tWord.bold, max = 1); T(text, tTiny, max = 1) }
    if (go != null) Ico("chev-r", 11, bold = true)
}

/** 大標、系列、其他幾個字 */
@Composable fun TitleBlock(title: String, series: String, by: List<String>, line: String, left: String? = null) {
    val shell = LocalShell.current
    V(8) {
        T(title, ming(28).loose(1.32), mod = Modifier.headline())
        Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
            if (series.isNotEmpty()) Box(Modifier.weight(1f, false).press(say = "看這個系列的其他商品") { shell.toTab("browse", argsOf("q" to series, "line" to line)) }.heightIn(min = 32.dp), Alignment.CenterStart) { T(series, tWord.semi, max = 1, under = true) }
            for (b in by) T(b, tWord, Ink2, max = 1)
            if (left != null) T(left, tWord.bold, StampRed, max = 1)
        }
    }
}

/** 規格表：交期、建議售價、尺寸…；沒有尺寸的可以用 LINE 問 */
@Composable fun SpecTable(rows: List<Row>, mod: Modifier = Modifier, ask: (() -> Unit)? = null) = Column(mod) {
    for (r in rows) SpecRow(r.k) {
        if (r.ask) H(8, Modifier.fillMaxWidth()) { T(r.v ?: "", tWord, Ink2, Modifier.weight(1f)); if (ask != null) Box(Modifier.press(run = ask).heightIn(min = 32.dp), Alignment.Center) { T("用 LINE 問", tWord.bold, under = true) } }
        else V(3) { r.b?.let { T(it, tWord.bold) }; r.v?.let { T(it, tWord, if (r.b == null) Ink else Ink2) } }
    }
    Hair()
}

/** 貼在最下面的購買單：左邊說明、右邊小計；加減數量和唯一的主要按鈕 */
@Composable fun BuyBar(note: String, sum: Int?, label: String, ok: Boolean, lead: String = "小計", add: () -> Unit, left: (@Composable RowScope.() -> Unit)? = null) = V(8, Modifier.fillMaxWidth().padding(horizontal = Side).padding(top = 12.dp, bottom = 10.dp)) {
    val go = buzz()
    H(12, Modifier.fillMaxWidth()) {
        T(note, tNote.semi, mod = Modifier.weight(1f), max = 1, shrink = 0.8f)
        if (sum != null) H(8, Modifier.semantics(mergeDescendants = true) {}) { T(lead, tNote.semi); Roll(sum, fat(24), text = nt(sum)) }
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
@Composable fun PoolBox(p: Pool) = Panel0(Modifier.semantics(mergeDescendants = true) {}, gap = 8.dp) {
    Row(Modifier.fillMaxWidth()) { T(p.label, ming(18), mod = Modifier.weight(1f).alignByBaseline()); Roll(p.pct, fat(34), mod = Modifier.alignByBaseline(), text = "${p.pct}%") }
    Bar(p.pct, 10.dp, back = Paper)
    H(8, Modifier.fillMaxWidth()) { T(p.text, tTiny, Ink2, Modifier.weight(1f), max = 1, shrink = 0.75f); T("湊滿${p.target}", tTiny, Ink2, max = 1) }
}

/** 橫的四步：圖示、一句話、一句小字 */
@Composable fun IconSteps(steps: List<Proxy.Step>) = Row(Modifier.fillMaxWidth()) {
    @Composable fun line(on: Boolean, mod: Modifier) = Box(mod.height(1.5.dp).background(if (on) Hair2 else androidx.compose.ui.graphics.Color.Transparent))
    steps.forEachIndexed { i, s ->
        Column(Modifier.weight(1f).semantics(mergeDescendants = true) {}, Arrangement.spacedBy(7.dp), Alignment.CenterHorizontally) {
            H(4, Modifier.fillMaxWidth()) { line(i > 0, Modifier.weight(1f)); Box(Modifier.size(36.dp).background(Shelf, CircleShape), Alignment.Center) { Ico(s.icon, 17) }; line(i < steps.lastIndex, Modifier.weight(1f)) }
            T(s.label, tNote.bold, max = 1, align = TextAlign.Center, shrink = 0.75f); T(s.note, tTiny, Ink2, max = 1, align = TextAlign.Center, shrink = 0.75f)
        }
    }
}

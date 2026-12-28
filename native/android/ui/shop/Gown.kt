package tw.zoare.mall

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.*
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import tw.zoare.mall.brain.*

// 女裝商品頁（老闆 12/27「女裝內頁可以」的那個樣子，跟網頁版 app/js/shop/wproduct.js 同一頁）：
// 整張照片 → 品名、價格、VIP 價 → 選顏色和尺寸（一張表，按一下加 1 件）→ 尺寸表 → 規格 → 其他款式。最下面浮著一條：多少錢、加入

/** 選了哪幾種、各幾件都放在手機上：按了馬上看得到，不用等大腦回 */
@Composable fun LookView(id: String) = BoxWithConstraints(Modifier.fillMaxSize()) {
    val picks = remember(id) { mutableStateMapOf<String, Int>() }; val wide = (maxWidth - Side * 2).value.toInt(); val edge = LocalEdges.current; val full = maxWidth * 4f / 3f; val photo = if (maxWidth / maxHeight > 10f / 21f) minOf(full, maxOf(300.dp, maxHeight - 250.dp - edge.top - edge.bottom)) else full
    Load<Maybe<Look>>("wproduct", argsOf("id" to id, "picks" to picks.toSortedMap().map { (k, n) -> mapOf("key" to k, "n" to n) }, "w" to wide)) { m -> val l = m.it; if (l == null) Gone(m.gone ?: "") else LookBody(l, picks, photo) }
}
/** 一段：細細的明體標題，下面一句小字 */
@Composable private fun Sect(title: String, sub: String? = null, top: Dp = 38.dp, mod: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) = Column(mod.fillMaxWidth().padding(top = top)) {
    T(title, cutOf("thin", 20).copy(letterSpacing = 0.04.em, lineHeight = 28.sp), hex("#1d1512"), Modifier.semantics { heading() }); if (sub != null) T(sub, tNote.sized(14.sp).loose(1.5), Soft, Modifier.padding(top = 2.dp).semantics { liveRegion = LiveRegionMode.Polite }); content()
}
@Composable private fun LookBody(m: Look, picks: MutableMap<String, Int>, photo: Dp) {
    val shell = LocalShell.current; val page = rememberPage(); var ask by remember { mutableStateOf<Ask?>(null) }; val flash = remember { Animatable(0f) }; val scope = rememberCoroutineScope(); val zone = shell.theme["women"]
    fun set(key: String, n: Int) { if (n <= 0) picks.remove(key) else picks[key] = minOf(n, 999) }
    var busy by remember { mutableStateOf(false) }          // 正在放進購物車：很快連按兩下，只放一次
    fun press() {
        m.quoteAsk?.let { ask = it; return }
        if (busy) return
        val list = m.plan.rows.flatMap { r -> r.key?.let { listOf(it) } ?: r.cells.map { it.key } }.mapNotNull { k -> picks[k]?.let { k to it } }; val n = list.sumOf { it.second }
        // 還沒選好：帶他去選的地方，閃一下
        if (!m.bar.ok || n != m.n) { scope.launch { launch { page.lead("pick") }; flash.snapTo(0f); flash.animateTo(1f, tween(300, 120)); flash.animateTo(0f, tween(620, 200)) }; return }
        busy = true
        shell.scope.launch {
            for ((k, q) in list) { if (shell.act("cartAdd", argsOf("id" to m.id, "qty" to q, "variant" to k)) == null) { busy = false; return@launch }; picks.remove(k) }          // 放進去的就拿掉：中間有一種放不進去，再按也不會重複
            shell.flight = m.shots.firstOrNull(); shell.say("已加入 $n 件", "cart", "去看看") { shell.toTab("cart", argsOf("line" to "women")) }; delay(500); busy = false
        }
    }
    Framed(m.title, "women", state = page, flush = true, gap = 0.dp, float = true, end = { ProductTools(m.id, m.fav, m.share) }, top = { Photos(m.shots, photo) },
        dock = { FloatBar({ T(m.bar.note, tTiny.medium.loose(1.42), Soft, max = 1); val s = m.bar.sum; if (s != null) Sum(s) else T(m.bar.word ?: "", cutOf("thin", 17).copy(lineHeight = 25.sp), max = 1) }) { BarBtn(m.bar.label, if (m.quoteAsk != null) Kind.LINE else Kind.INK, if (m.quoteAsk != null) "chat" else null) { press() } } }) {
        // 品名、價格、什麼時候到
        T(m.nice, cutOf("thin", 24).copy(letterSpacing = 0.025.em, lineHeight = 34.sp), hex("#1d1512"), Modifier.headline().clearAndSetSemantics { contentDescription = m.title; heading() })
        if (m.by.isNotEmpty()) T(m.by.joinToString("・"), tNote.sized(14.sp).loose(1.57), Soft, Modifier.padding(top = 4.dp))
        PriceLine(m)
        T(m.say, tNote.sized(14.sp).loose(1.57), Soft, Modifier.padding(top = 5.dp)); m.quote?.let { T(it, tNote.sized(14.sp).loose(1.57), Soft, Modifier.padding(top = 4.dp)) }
        Sect(m.plan.title, m.plan.say, mod = Modifier.spot("pick")) {
            Box(Modifier.padding(top = 14.dp).drawBehind { val e = 8.dp.toPx(); if (flash.value > 0f) drawRoundRect(zone.tint, Offset(-e, 0f), Size(size.width + e * 2, size.height), CornerRadius(6.dp.toPx()), alpha = flash.value) }) { if (m.plan.kind == "table") PickTable(m.plan, picks, zone) { k, n -> set(k, n) } else PickRows(m.plan, picks) { k, n -> set(k, n) } }
        }
        m.chart?.let { c -> Sect("尺寸表", "衣服平放量的，單位公分") { Gap(16); ChartOf(c) } }
        LightSpec(m.rows, Modifier.padding(top = 34.dp)) { ask = m.ask }
        if (m.more.isNotEmpty()) { Sect("其他款式", top = 44.dp) { Box(Modifier.padding(top = 16.dp).bleed(if (slimmer) 0.dp else 6.dp)) { WareGrid(m.more, "more") } }; EveryRow("瀏覽全部 ${m.all} 款", Modifier.padding(top = 32.dp)) { shell.toTab("browse", argsOf("line" to "women", "cat" to "")) } }
    }
    ask?.let { LineSheet(it) { ask = null } }
}
/** 捲到這一段，標題剛好在最上面那一條的下面 */
suspend fun Page0.lead(id: String) { spots[id]?.let { scroll.animateScrollTo((it - over).toInt().coerceAtLeast(0), glide()) } }

/** 價格一行：NT$ 小小的、數字細細大大的；右邊 VIP 價（點了看會員方案） */
@Composable private fun PriceLine(m: Look) { val shell = LocalShell.current; val n = m.price; val v = m.vip
    val digits = cutOf("play", 35).copy(letterSpacing = (-0.01).em); val note = tWord.sized(15.5.sp).semi.even.loose(1.42)
    FlowRow(Modifier.fillMaxWidth().padding(top = 9.dp), Arrangement.SpaceBetween) {
        if (n == null) T("私訊報價", cutOf("thin", 24).copy(letterSpacing = 0.04.em, lineHeight = 42.sp), Bark)
        else Row(Modifier.clearAndSetSemantics { contentDescription = nt(n) }) { T("NT$", tNote.sized(14.sp).medium, hex("#1d1512"), Modifier.alignByBaseline().padding(end = 4.dp), max = 1); T(comma(n), digits, hex("#1d1512"), Modifier.alignByBaseline(), max = 1) }
        if (v != null) Row(Modifier.alignByBaseline().then(if (v.go) Modifier.press { shell.go("member") } else Modifier).heightIn(min = 44.dp).semantics(mergeDescendants = true) {}, Arrangement.spacedBy(2.dp), Alignment.CenterVertically) { T(v.title, note, Bark, max = 1); v.text?.let { T(it, tNote.medium, Soft, Modifier.padding(start = 6.dp), max = 1) }; if (v.go) Ico("chev-r", 14, Bark, bold = true) }
    }
}
/** 整張照片，一點都不裁；好幾張可以左右滑，頁點放在照片外面。點一下放大看 */
@Composable private fun Photos(shots: List<Shot>, tall: Dp) {
    val at = rememberPagerState { shots.size }; var big by remember { mutableStateOf(false) }; Tick(at.settledPage)
    Column(Modifier.fillMaxWidth().semantics { contentDescription = "商品照片，共 ${shots.size} 張"; role = Role.Image }) {
        HorizontalPager(at, Modifier.fillMaxWidth().height(tall).clickable(remember { MutableInteractionSource() }, null, onClickLabel = "放大看") { big = true }, key = { it }) { i -> Pic(shots[i], 430.dp, shadow = false, mod = Modifier.fillMaxSize(), miss = Miss.PAGE) }
        if (shots.size > 1) Row(Modifier.align(Alignment.CenterHorizontally).padding(vertical = 13.dp).clearAndSetSemantics {}, Arrangement.spacedBy(6.dp)) { for (i in 0 until minOf(shots.size, 12)) { val on = i == at.currentPage; val w by animateDpAsState(if (on) 18.dp else 6.dp, slap(), label = "dot"); Box(Modifier.size(w, 6.dp).background(LocalTint.current.copy(alpha = if (on) 0.9f else 0.28f), CircleShape)) } }
    }
    if (big) Loupe(shots, at.currentPage) { big = false }
}

// ---------- 選顏色和尺寸 ----------
/** 一張表：直的是顏色、橫的是尺寸，按一下加 1 件；選到的是一顆這一區顏色的圓。要減，下面那幾列調 */
@Composable private fun PickTable(p: Look.Plan, picks: Map<String, Int>, zone: Sheen, set: (String, Int) -> Unit) = BoxWithConstraints(Modifier.fillMaxWidth()) {
    val col = minOf(62.dp, (maxWidth - 92.dp) / p.cols.size.coerceAtLeast(1))
    Column(Modifier.fillMaxWidth()) {
        Row(Modifier.fillMaxWidth().height(34.dp).clearAndSetSemantics {}) { Spacer(Modifier.weight(1f)); for (c in p.cols) T(c, cutOf("thin", 15).copy(letterSpacing = 0.03.em), Soft, Modifier.width(col), max = 1, align = TextAlign.Center) }
        for (r in p.rows) { Thin0(); Row(Modifier.fillMaxWidth().height(58.dp), verticalAlignment = Alignment.CenterVertically) {
            Row(Modifier.weight(1f).padding(end = 6.dp).clearAndSetSemantics {}, Arrangement.spacedBy(9.dp), Alignment.CenterVertically) { r.dot?.let { ClothDot(it, 15.dp) }; T(r.name, tNote.sized(14.5.sp).medium.loose(1.31), max = 3) }
            for (c in r.cells) key(c.key) { Cell(picks[c.key] ?: 0, "${r.name}・${c.size}", zone, Modifier.width(col)) { set(c.key, (picks[c.key] ?: 0) + 1) } }
        } }
        Thin0()
        // 選了哪幾種：多一種就多一列
        Column(Modifier.fillMaxWidth().padding(top = 6.dp)) { for (r in p.rows) for (c in r.cells) key(c.key) { val n = picks[c.key] ?: 0; val was = remember { intArrayOf(1) }; if (n > 0) was[0] = n
            AnimatedVisibility(n > 0, enter = expandVertically(glide()) + fadeIn(), exit = shrinkVertically(tween(180)) + fadeOut(tween(120))) { PickLine(r.dot, r.name, c.size, "${r.name}・${c.size}", if (n > 0) n else was[0], 1, 62.dp) { set(c.key, it) } }
        } }
    }
}
@Composable private fun Cell(n: Int, say: String, zone: Sheen, mod: Modifier, add: () -> Unit) {
    val fill by animateColorAs(if (n > 0) zone.deep else zone.deep.copy(alpha = 0f)); val pop = remember { Animatable(1f) }; val was = remember { intArrayOf(n) }; val still = LocalStill.current; Tick(n)
    LaunchedEffect(n) { val more = n > was[0]; was[0] = n; if (more && !still) { pop.snapTo(1.16f); pop.animateTo(1f, slap()) } }
    Box(mod.height(58.dp).holds(true) { add() }.press(deep = 0.88f) { add() }.semantics { contentDescription = if (n > 0) "$say，已選 $n 件，再加 1 件" else "$say，加 1 件" }, Alignment.Center) {
        Box(Modifier.size(40.dp).graphicsLayer { scaleX = pop.value; scaleY = pop.value }.background(fill, CircleShape).clearAndSetSemantics {}, Alignment.Center) { if (n > 0) T("$n", cutOf("play", if (n > 99) 15 else 19), Color.White, max = 1) else Thread0(Modifier.size(17.dp), Dusk) }
    }
}
/** 細細的加號 */
@Composable private fun Thread0(mod: Modifier, color: Color) = Canvas(mod) { val w = 1.15.dp.toPx(); val a = size.width * 0.2f; val b = size.width - a; val c = size.width / 2; drawLine(color, Offset(a, c), Offset(b, c), w, androidx.compose.ui.graphics.StrokeCap.Round); drawLine(color, Offset(c, a), Offset(c, b), w, androidx.compose.ui.graphics.StrokeCap.Round) }
@Composable private fun Thin0(mod: Modifier = Modifier) = Box(mod.fillMaxWidth().height(0.7.dp).background(Fine))
/** 一種：顏色、尺寸、加減。least＝最少到幾件（表下面的那幾列減到 0 就收起來） */
@Composable private fun PickLine(dot: String?, name: String, side: String?, say: String, n: Int, least: Int, tall: Dp, set: (Int) -> Unit) = Row(Modifier.fillMaxWidth().heightIn(min = tall), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) {
    dot?.let { ClothDot(it, 15.dp) }
    T(buildAnnotatedString { append(name); if (!side.isNullOrEmpty()) withStyle(SpanStyle(fontSize = 14.sp, color = Soft)) { append("\u2002$side") } }, tWord.medium.loose(1.4), mod = Modifier.weight(1f), max = 3)
    Counter(n, "件", n >= least, n < 999, 44.dp, "件", Cup, of = say) { d -> set(n + d) }
}
/** 只有一種尺寸、一個顏色的：一列一種，直接加減 */
@Composable private fun PickRows(p: Look.Plan, picks: Map<String, Int>, set: (String, Int) -> Unit) = Column(Modifier.fillMaxWidth()) { for (r in p.rows) { val k = r.key ?: continue; Thin0(); key(k) { PickLine(r.dot, r.name, r.note, k, picks[k] ?: 0, 1, 66.dp) { set(k, it) } } }; Thin0() }

// ---------- 尺寸表、規格 ----------
@Composable private fun Letter(t: String, side: Int) = Box(Modifier.size(side.dp).background(LocalSheen.current?.deep ?: Ink, CircleShape), Alignment.Center) { T(t, slim(side * 0.6), Paper, max = 1) }
/** 尺寸表：衣服畫在方格紙上（量哪裡有字母）→ 每個尺寸的數字 → 怎麼量 */
@Composable private fun ColumnScope.ChartOf(c: Look.Chart) {
    c.draw?.let { Garment(it); Gap(12) }
    Row(Modifier.fillMaxWidth().padding(vertical = 11.dp), Arrangement.spacedBy(8.dp), Alignment.CenterVertically) { T("尺寸", tNote.medium, Soft, Modifier.width(74.dp)); for (k in c.cols) Row(Modifier.weight(1f), Arrangement.spacedBy(5.dp, Alignment.End), Alignment.CenterVertically) { if (k.letter.isNotEmpty()) Letter(k.letter, 18); T(k.k, tNote.medium, mod = Modifier.weight(1f, false), max = 1, shrink = 0.7f) } }
    for (r in c.rows) { Thin0(); Row(Modifier.fillMaxWidth().padding(vertical = 11.dp).clearAndSetSemantics { contentDescription = "${r.size}：" + c.cols.zip(r.v).joinToString("、") { (a, b) -> "${a.k} $b" } }, Arrangement.spacedBy(8.dp), Alignment.CenterVertically) { T(r.size, tWord.medium, mod = Modifier.width(74.dp), max = 1, shrink = 0.7f); for (v in r.v) T(v, cutOf("play", 18), mod = Modifier.weight(1f), max = 1, shrink = 0.7f, align = TextAlign.End) } }
    Thin0(); Gap(14)
    V(9) { for (h in c.how) H(9, Modifier.semantics(mergeDescendants = true) {}) { Letter(h.letter, 20); T(h.k, tNote.semi, mod = Modifier.width(52.dp)); T(h.text, tNote, Soft, Modifier.weight(1f)) } }
    T(buildAnnotatedString { c.foot.forEachIndexed { i, x -> if (i == 1) withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append(x) } else append(x) } }, tNote, Soft, Modifier.padding(top = 14.dp))
}
/** 規格：細線、字小一點；沒有尺寸的可以用 LINE 問 */
@Composable fun LightSpec(rows: List<Row>, mod: Modifier = Modifier, ask: (() -> Unit)? = null) = Column(mod) { val s = tNote.sized(14.sp).loose(1.5)
    for (r in rows) Column(Modifier.semantics(mergeDescendants = true) {}) { Thin0(); Row(Modifier.fillMaxWidth().padding(vertical = 14.dp), Arrangement.spacedBy(14.dp)) { T(r.k, s, Soft, Modifier.width(66.dp).alignByBaseline())
        if (r.ask) Row(Modifier.weight(1f).alignByBaseline(), Arrangement.spacedBy(14.dp)) { T(r.v ?: "", s, mod = Modifier.weight(1f, false).alignByBaseline()); if (ask != null) T("用 LINE 問", s.bold, mod = Modifier.alignByBaseline().press(run = ask), under = true) }
        else T(buildAnnotatedString { r.b?.let { b -> withStyle(SpanStyle(fontWeight = FontWeight.SemiBold)) { append(b) } }; append(r.v ?: "") }, s, mod = Modifier.weight(1f).alignByBaseline())
    } }
    Thin0()
}
/** 「瀏覽全部 77 款 →」：上下各一條細線，中間一句話、右邊一支細箭頭 */
@Composable fun EveryRow(text: String, mod: Modifier = Modifier, run: () -> Unit) = Column(mod.fillMaxWidth()) { val line = hex("#8c8074")
    Box(Modifier.fillMaxWidth().height(1.dp).background(line))
    Row(Modifier.fillMaxWidth().press(run = run).heightIn(min = 56.dp), Arrangement.SpaceBetween, Alignment.CenterVertically) { T(text, cutOf("thin", 16).copy(letterSpacing = 0.06.em), hex("#241712"), max = 1); Canvas(Modifier.size(22.dp, 9.dp)) { val w = 1.1.dp.toPx(); val y = size.height / 2; val c = hex("#241712"); drawLine(c, Offset(0f, y), Offset(size.width, y), w); drawLine(c, Offset(size.width - y, 0f), Offset(size.width, y), w); drawLine(c, Offset(size.width - y, size.height), Offset(size.width, y), w) } }
    Box(Modifier.fillMaxWidth().height(1.dp).background(line))
}

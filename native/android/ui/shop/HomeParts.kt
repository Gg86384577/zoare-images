package tw.zoare.mall

import androidx.compose.animation.core.*
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.layout.*
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.*
import androidx.compose.ui.util.lerp
import kotlin.math.roundToInt
import tw.zoare.mall.brain.*

// 首頁封面下面那張白紙：安靜一點，字是平的，靠留白分段。滑到哪裡，那一段才輕輕浮上來（每一區只在第一次看的時候演一次）。
// 尺寸照 app/css/home.css，動態照 app/js/shop/home-move.js。

/** 一塊內容：清單認得它的名字、怎麼畫 */
class HomePart(val key: String, val draw: @Composable () -> Unit)
/** 女裝現在看哪一種；turns＝換過幾次（換了之後那幾件要再浮上來一次） */
data class Kinds(val at: Int = 0, val turns: Int = 0)

// ---------- 往下滑的動態 ----------
val OUT = CubicBezierEasing(0.22f, 1f, 0.36f, 1f)
/** 放下來的速度 */
val DROP = CubicBezierEasing(0.3f, 0.7f, 0.3f, 1f)
/** 從第 at 毫秒開始、走 ms 毫秒的一段，現在走到幾成 */
fun moved(t: Float, at: Int, ms: Int, ease: Easing) = ease.transform(((t - at) / ms).coerceIn(0f, 1f))
/** on＝這一區第一次看；line＝一塊的上緣到螢幕的這裡就算滑到了；done＝演過的 */
@Stable class Show(val on: Boolean, val line: Float, val done: HashSet<String>)
val LocalShow = compositionLocalOf<Show?> { null }
private const val OVER = 9999f
/** 一塊滑到了才出現。裡面拿到的 t() 是從出現開始過了幾毫秒；已經演過、手機設了減少動態的，一開始就是放好的樣子 */
@Composable fun Arrive(key: String, mod: Modifier = Modifier, again: Boolean = false, content: @Composable (() -> Float) -> Unit) {
    val show = LocalShow.current; val still = LocalStill.current; val play = remember { show != null && (show.on || again && !still) && key !in show.done }; val t = remember { Animatable(if (play) 0f else OVER) }; var seen by remember { mutableStateOf(!play) }
    LaunchedEffect(seen) { if (seen && t.value < OVER) { show?.done?.add(key); t.animateTo(1500f, tween(1500, easing = LinearEasing)); t.snapTo(OVER) } }
    Box(mod.then(if (play) Modifier.onGloballyPositioned { if (!seen && show != null && it.positionInRoot().y < show.line) seen = true } else Modifier)) { content { t.value } }
}
/** 輕輕浮上來 */
fun Modifier.rising(t: () -> Float, at: Int = 0, y: Int = 14, ms: Int = 420) = graphicsLayer { val p = moved(t(), at, ms, OUT); alpha = p; translationY = (1 - p) * y * density }
/** 從上面放到紙上，壓一下 */
fun Modifier.dropping(t: () -> Float, at: Int = 0) = graphicsLayer {
    val p = moved(t(), at, 440, DROP); if (p < 0.64f) { val q = p / 0.64f; alpha = q; translationY = lerp(-16f, 1.5f, q) * density; scaleX = lerp(1.06f, 0.992f, q) } else { val q = (p - 0.64f) / 0.36f; alpha = 1f; translationY = lerp(1.5f, 0f, q) * density; scaleX = lerp(0.992f, 1f, q) }; scaleY = scaleX
}

// ---------- 小零件 ----------
/** 小一點的手機，兩邊少留一點 */
private val rim: Dp @Composable @ReadOnlyComposable get() = if (slimmer) 16.dp else 20.dp
private fun small(size: Number, tall: Number) = tNote.medium.sized(size.toFloat().sp).copy(lineHeight = tall.toFloat().sp)
@Composable @ReadOnlyComposable private fun song(size: Number, tall: Number) = cutOf("song", size).copy(lineHeight = tall.toFloat().sp)
/** 細細的一條線 */
@Composable private fun Rule(mod: Modifier = Modifier, color: Color = Fine) = Box(mod.fillMaxWidth().height(0.7.dp).background(color))
/** 價格：小小的 NT$ 貼在數字的左上角（網頁版的 .pr）。旁邊的字要對齊 NT$ 的底線，所以對外說的底線是 NT$ 那一條。light＝女裝的細數字 */
@Composable fun Yen(n: Int, size: Number, nt: Number = 12, light: Boolean = LocalLight.current, color: Color = Color.Unspecified, mod: Modifier = Modifier, gap: Dp = 3.dp) {
    val s = size.toFloat(); val k = nt.toFloat(); val between = gap; val px = with(LocalDensity.current) { 1.sp.toPx() }
    Layout({ T("NT$", slim(k), color, max = 1); T(comma(n), cutOf(if (light) "play" else "fat", s).copy(letterSpacing = if (light) (-0.5).sp else (-0.012).em), color, max = 1) }, mod.clearAndSetSemantics { contentDescription = nt(n) }) { (a, b), _ ->
        val p = a.measure(Constraints()); val q = b.measure(Constraints()); val low = 0.834f * k * px; val base = (if (light) 0.7955f else 0.7635f) * s * px; val gap = between.roundToPx()
        layout(p.width + gap + q.width, (0.76f * s * px).roundToInt(), mapOf(FirstBaseline to low.roundToInt())) { p.place(0, (low - p[FirstBaseline]).roundToInt()); q.place(p.width + gap, (base - q[FirstBaseline]).roundToInt()) }
    }
}
/** 下面有一條線的字：點了會去別的地方 */
@Composable fun Lined(s: String, style: TextStyle, mod: Modifier = Modifier, thick: Dp = 1.dp, color: Color = LocalTint.current) = T(s, style, color, mod.drawBehind { val h = thick.toPx(); drawRect(color, Offset(0f, size.height - h), Size(size.width, h)) }.padding(bottom = thick), max = 1)
/** 一段右邊的「看全部」 */
@Composable private fun More(text: String, say: String, mod: Modifier = Modifier, run: () -> Unit) = Box(mod.height(44.dp).widthIn(min = 44.dp).press(run = run).clearAndSetSemantics { contentDescription = say; role = Role.Button; onClick { run(); true } }, Alignment.CenterEnd) { Lined(text, small(14, 21).semi) }
/** 一段的標題：大標、一句說明、右邊「看全部」 */
@Composable private fun Strip(title: String, sub: String? = null, more: String? = null, go: () -> Unit = {}) = Row(Modifier.fillMaxWidth().padding(start = rim, end = rim, top = 56.dp, bottom = 18.dp), Arrangement.spacedBy(12.dp), Alignment.Bottom) {
    Column(Modifier.weight(1f)) { T(title, song(26, 34).copy(letterSpacing = 0.5.sp), mod = Modifier.semantics { heading() }); if (sub != null) T(sub, small(13.5, 20), Soft, Modifier.padding(top = 3.dp)) }
    if (more != null) More(more, "$title，$more", Modifier.offset(y = 11.dp), go)
}
/** 不是主要動作的按鈕：一顆白白的膠囊 */
@Composable private fun Ghost(text: String, mod: Modifier = Modifier, back: Color = hex("#fffdfa"), lift: Boolean = true, run: () -> Unit) { val dark = hex("#2d1e14").copy(alpha = 0.3f)
    Box(mod.press(run = run).then(if (lift) Modifier.shadow(7.dp, CircleShape, ambientColor = dark, spotColor = dark) else Modifier).heightIn(min = 46.dp).background(back, CircleShape).padding(horizontal = 24.dp), Alignment.Center) { T(text, tWord.bold, hex("#241712"), max = 1) }
}
/** 一行字，點了進去看：公告、還有幾款沒標價 */
@Composable private fun OneLine(text: String, lead: String? = null, run: () -> Unit) = Column(Modifier.padding(horizontal = 20.dp)) { Row(Modifier.fillMaxWidth().press(run = run).heightIn(min = 56.dp), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) { if (lead != null) T(lead, tWord.semi); T(text, tWord.medium, mod = Modifier.weight(1f), max = 1); Ico("chev-r", 17) }; Rule() }
/** 價格在上、VIP 價在下（排行用） */
@Composable private fun Stacked(c: Cost, size: Int, gap: Dp, end: Boolean = false) = Column(horizontalAlignment = if (end) Alignment.End else Alignment.Start, verticalArrangement = Arrangement.spacedBy(gap)) { val n = c.n; if (n == null) T(c.words ?: "", song(17, 24), max = 1) else Yen(n, size); c.vip?.let { T("VIP ${nt(it)}", small(12.5, 18).medium.even, Bark, max = 1) } }

// ---------- 每一區要放哪些 ----------
/** 封面下面一塊一塊的。pick＝女裝換一種款式；jump＝捲到哪一塊 */
fun homeParts(m: Home, kinds: Kinds, pick: (Int) -> Unit, jump: (String, List<String>) -> Unit): List<HomePart> {
    val out = ArrayList<HomePart>(); fun add(key: String, draw: @Composable () -> Unit) { out += HomePart(key, draw) }
    if (m.news.isNotEmpty()) add("news") { News0(m.news) }
    if (m.missing || !m.ready) { add("none") { val shell = LocalShell.current; Trouble(if (m.ready) "這一區現在還沒有商品，先看看別區。" else "商品還沒準備好，等一下再打開看看。", "inbox") { shell.run("reload") } }; return out }
    /** 兩個一排的商品 */
    fun rows(key: String, list: List<Card>, foot: Dp = 0.dp, again: Boolean = false, y: Int = 18, late: Int = 70, ms: Int = 420) = list.chunked(2).forEachIndexed { r, two -> add("$key/$r") { Arrive("$key/$r", Modifier.padding(top = if (r > 0 && foot == 0.dp) 32.dp else 0.dp, bottom = foot), again) { t -> WareRow(two, "home-$key") { i -> Modifier.rising(t, if (again) (r * 2 + i) * 35 else i * late, y, ms) } } } }
    fun block(key: String, draw: @Composable (() -> Float) -> Unit) = add(key) { Arrive(key) { draw(it) } }
    m.jp?.let { w ->
        if (w.order != null || w.pools.isNotEmpty()) block("mine") { MineBlock(w, it) }
        if (w.faces.isNotEmpty()) { add("faces/top") { val go = LocalBrowse(); Strip("找 IP", more = "全部 ${comma(w.total)} 款") { go(argsOf("cat" to "")) } }; block("faces") { FacesBlock(w.faces, it) } }
        if (w.closing.isNotEmpty()) { add("closing/top") { val go = LocalBrowse(); Strip("快結單", "時間到就收單，這一批就買不到了", "看全部") { go(argsOf("sort" to "closing")) } }; rows("closing", w.closing) }
        w.sale?.let { s -> block("sale") { SaleBlock(s, it) } }
        if (w.hot.isNotEmpty()) { add("hot/top") { val go = LocalBrowse(); Strip("熱賣排行", "大家最近買最多", "看全部") { go(argsOf("sort" to "hot")) } }; w.hot.forEachIndexed { i, h -> block("hot/$i") { if (i == 0) FirstRow(h, it) else RankRow(h, i + 1, it) } } }
        w.vip?.let { v -> block("vip") { VipCard(v, it) } }
        add("steps/top") { val shell = LocalShell.current; Strip("第一次來？", more = "看圖解") { shell.go("help") } }; block("steps") { StepsBlock(w.steps, it) }
    }
    m.women?.let { w ->
        block("facts") { FactsBlock(w.facts, it) }
        w.tabs.getOrNull(kinds.at)?.let { k ->
            if (w.tabs.size > 1) add("kinds") { KindTabs(w.tabs, kinds.at, pick) }
            val turned = kinds.turns > 0; rows("dress${kinds.turns}", k.items, 32.dp, turned, if (turned) 10 else 22, 80, if (turned) 300 else 420)
            add("every") { val go = LocalBrowse(); EveryRow(k.all, Modifier.padding(horizontal = 20.dp).padding(top = 6.dp)) { go(argsOf("look" to k.q)) } }
        }
        w.quotes?.let { q -> add("quotes") { val go = LocalBrowse(); OneLine(q) { go(argsOf("cat" to "w-more")) } } }
    }
    m.daigou?.let { d ->
        if (d.empty) add("empty") { val shell = LocalShell.current; Column(Modifier.fillMaxWidth().padding(horizontal = 30.dp).padding(top = 46.dp), Arrangement.spacedBy(8.dp), Alignment.CenterHorizontally) { T("現在沒有開放的代購", song(20, 28), align = TextAlign.Center); T("新的代購會先放在這裡，也可以先逛批發。", small(13.5, 21), Soft, align = TextAlign.Center); Ghost("去逛批發", Modifier.padding(top = 12.dp)) { shell.run("line", argsOf("line" to "jp")); shell.toTab("browse", argsOf("cat" to "", "line" to "jp")) } } }
        if (d.hint) add("hint") { HintBlock { jump("ways", out.map { it.key }) } }
        if (d.closing.isNotEmpty()) { add("closing/top") { val go = LocalBrowse(); Strip("快收單", "時間到就收單，收單前都可以改", "看全部") { go(argsOf("sort" to "closing")) } }; rows("closing", d.closing) }
        if (d.soon.isNotEmpty()) { add("soon/top") { Strip("即將開放", "時間到才能下單，可以先看") }; rows("soon", d.soon) }
        if (d.always.isNotEmpty()) { add("always/top") { val go = LocalBrowse(); Strip("隨時可以買", more = "看全部") { go(argsOf("cat" to "")) } }; rows("always", d.always) }
        add("ways/top") { Strip("兩種買法", "每個商品會寫清楚是哪一種") }; block("ways") { WaysBlock(d, it) }
        if (d.closed.isNotEmpty()) { add("closed/top") { Strip("已結束", "這一批收單了") }; add("closed") { ClosedBlock(d.closed) } }
    }
    return out
}
/** 去逛逛，帶著要看什麼 */
@Composable private fun LocalBrowse(): (Args) -> Unit { val shell = LocalShell.current; return { shell.toTab("browse", it) } }
/** 老闆在後台發的公告：一行，點開看全部 */
@Composable private fun News0(list: List<Home.News>) { var open by remember { mutableStateOf(false) }
    OneLine(list[0].t.lineSequence().first(), "公告") { open = true }
    if (open) Sheet("公告", { open = false }) { Column { list.forEachIndexed { i, n -> if (i > 0) Hair(); V(4, Modifier.padding(vertical = 14.dp)) { if (n.d.isNotEmpty()) T(n.d, tNote.even, Ink2); T(n.t, tWord.loose(1.6)) } } } }
}

// ---------- IP批發 ----------
/** 你的訂單現在怎樣、有進度的湊單組 */
@Composable private fun MineBlock(w: Home.Wholesale, t: () -> Float) = Column(Modifier.padding(horizontal = rim)) { val shell = LocalShell.current
    w.order?.let { o -> Column(Modifier.rising(t, 0, 10)) { Row(Modifier.fillMaxWidth().press { shell.go("orders") }.padding(top = 28.dp, bottom = 26.dp), Arrangement.spacedBy(14.dp), Alignment.CenterVertically) { Column(Modifier.weight(1f)) { T(o.title, song(22, 30)); T(o.text, small(14, 21), Soft, Modifier.padding(top = 4.dp)) }; Ico("chev-r", 17) }; Rule() } }
    if (w.pools.isNotEmpty()) { T("湊單進度", song(20, 28), mod = Modifier.padding(top = 26.dp, bottom = 6.dp).semantics { heading() }); w.pools.forEachIndexed { i, p -> key(p.id) { CrowdRow(p, t, i * 90) } } }
}
/** 高度算到字的底線下面 under 為止（花體數字上下的空不算） */
private fun Modifier.sits(under: Dp) = layout { m, c -> val p = m.measure(c.copy(minHeight = 0, maxHeight = Constraints.Infinity)); val h = p[LastBaseline] + under.roundToPx(); layout(p.width, h) { p.place(0, 0) } }
private val FILL = CubicBezierEasing(0.3f, 0f, 0.15f, 1f)
@Composable private fun CrowdRow(p: Home.Crowd, t: () -> Float, at: Int) { val shell = LocalShell.current; val ink = LocalSheen.current?.deep ?: Ink; val wide by animateFloatAsState(maxOf(3, p.pct) / 100f, tween(600, easing = OUT), label = "pool")
    val n by remember(p.pct) { derivedStateOf { (p.pct * moved(t(), 0, 760 + at, OUT)).roundToInt() } }; val there by remember { derivedStateOf { t() >= 760 + at } }
    Column(Modifier.fillMaxWidth().press { shell.go("pools") }.clearAndSetSemantics { contentDescription = "${p.label} ${p.pct}%，${p.note}，看湊單進度"; role = Role.Button; onClick { shell.go("pools"); true } }.heightIn(min = 58.dp).padding(vertical = 10.dp), Arrangement.spacedBy(8.dp)) {
        Row(Modifier.fillMaxWidth().height(with(LocalDensity.current) { 26.sp.toDp() }), Arrangement.spacedBy(8.dp), Alignment.Bottom) {
            Row(Modifier.weight(1f), Arrangement.spacedBy(8.dp)) { T(p.label, small(14, 20).semi, mod = Modifier.alignByBaseline(), max = 1); T(p.note, small(13, 20), Soft, Modifier.alignByBaseline(), max = 1) }
            Row(Modifier.sits(3.dp)) { val s = cutOf("fat", 26); if (there) Roll(p.pct, s, ink, Modifier.alignByBaseline()) else T("$n", s, ink, Modifier.alignByBaseline(), max = 1); T("%", cutOf("fat", 14), ink, Modifier.alignByBaseline().padding(start = 1.dp), max = 1) }
        }
        Canvas(Modifier.fillMaxWidth().height(6.dp)) { val r = CornerRadius(size.height / 2); drawRoundRect(Track, cornerRadius = r); val k = moved(t(), at, 760, FILL); if (k > 0f) drawRoundRect(ink, size = Size(maxOf(size.height, size.width * wide * k), size.height), cornerRadius = r) }
    }
}
/** 找 IP：商品直接站在紙上，下面寫是誰 */
@Composable private fun FacesBlock(list: List<Home.Face>, t: () -> Float) { val go = LocalBrowse(); val small = slimmer
    Even(4, if (small) 2.dp else 6.dp, if (small) 24.dp else 26.dp, mod = Modifier.padding(horizontal = if (small) 8.dp else 16.dp).padding(top = 2.dp)) { list.forEachIndexed { i, f -> Column(Modifier.press { go(argsOf("q" to f.name)) }, Arrangement.spacedBy(9.dp), Alignment.CenterHorizontally) {
        Pic(f.shot, 86.dp, low = true, mod = Modifier.dropping(t, i * 45).size(if (small) 72.dp else 78.dp, if (small) 80.dp else 86.dp).padding(top = if (f.shot.cut) 0.dp else 8.dp)); T(f.name, small(14, 20).semi, mod = Modifier.rising(t, 90 + i * 45, 8), max = 1, align = TextAlign.Center)
    } } }
}
/** 跳樓大拍賣：一張暗紅的紙，由上往下展開。價格都一樣就只寫一次 */
@Composable private fun SaleBlock(s: Home.Sale, t: () -> Float) { val shell = LocalShell.current; val cream = hex("#fff8ee"); val unroll = CubicBezierEasing(0.5f, 0f, 0.15f, 1f)
    CompositionLocalProvider(LocalTint provides cream) { Column(Modifier.padding(top = 60.dp).fillMaxWidth().drawWithContent { val k = moved(t(), 0, 620, unroll); if (k >= 1f) drawContent() else clipRect(bottom = size.height * k) { this@drawWithContent.drawContent() } }.background(hex("#ac382c")).padding(start = rim, end = rim, top = 36.dp, bottom = 30.dp)) {
        T("跳樓大拍賣", song(36, 44).copy(letterSpacing = 1.sp), mod = Modifier.rising(t, 200, 16).semantics { heading() }); T(s.text, small(14, 21), hex("#ffe9dc"), Modifier.rising(t, 260, 16).padding(top = 5.dp))
        Row(Modifier.bleed(4.dp).padding(top = 22.dp), Arrangement.spacedBy(8.dp), Alignment.Bottom) { s.goods.forEachIndexed { i, g -> Column(Modifier.weight(1f).press { shell.go(g.route, argsOf("id" to g.id), "sale/${g.id}") }.clearAndSetSemantics { contentDescription = g.say; role = Role.Button; onClick { shell.go(g.route, argsOf("id" to g.id), "sale/${g.id}"); true } }, horizontalAlignment = Alignment.CenterHorizontally) {
            Box(Modifier.dropping(t, 280 + i * 65).fillMaxWidth().zoomFrom("sale/${g.id}")) { if (g.shot.cut) Pic(g.shot, 112.dp, low = true, deep = 0.34f, mod = Modifier.fillMaxWidth().aspectRatio(80f / 112).padding(horizontal = 2.dp)) else Pic(g.shot, 90.dp, mod = Modifier.fillMaxWidth().aspectRatio(1f).clip(RoundedCornerShape(4.dp)).background(hex("#fffdfa"))) }
            T(g.name, small(13, 19).medium, mod = Modifier.rising(t, 400 + i * 65, 8).padding(top = 11.dp), max = 1, align = TextAlign.Center); if (s.one == null) Yen(g.price, 19, 11, mod = Modifier.padding(top = 4.dp))
        } } }
        val go = LocalBrowse(); Row(Modifier.rising(t, 560, 10).padding(top = 20.dp).fillMaxWidth(), Arrangement.SpaceBetween, Alignment.CenterVertically) { Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { s.one?.let { n -> T("每件", small(14, 20).medium, mod = Modifier.alignByBaseline()); Yen(n, 27, 13, mod = Modifier.alignByBaseline()) } }; Ghost("進去挑", back = cream, lift = false) { go(argsOf("clr" to true)) } }
    } }
}
/** 排行的商品圖：一格淡淡的底 */
@Composable private fun RankPic(h: Home.Rank, side: Dp, mod: Modifier = Modifier) = Box(mod.size(side).clip(RoundedCornerShape(4.dp)).background(Shelf).zoomFrom("hot/${h.id}")) { Pic(h.shot, side, wash = Shelf, mod = Modifier.fillMaxSize().padding(if (h.shot.cut) side * 0.09f else 0.dp)) }
@Composable private fun Modifier.toGood(h: Home.Rank): Modifier { val shell = LocalShell.current; return press { shell.go(h.route, argsOf("id" to h.id), "hot/${h.id}") } }
/** 熱賣第一名：放大一點 */
@Composable private fun FirstRow(h: Home.Rank, t: () -> Float) { val small = slimmer; val ink = LocalSheen.current?.deep ?: Ink
    Row(Modifier.padding(horizontal = rim).fillMaxWidth().toGood(h).padding(bottom = 20.dp).height(IntrinsicSize.Min), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.width(if (small) 38.dp else 42.dp).fillMaxHeight().rising(t, 0, 26).semantics { contentDescription = "第 1 名" }, Alignment.BottomStart) { Digit("1", if (small) 60 else 68, ink) }
        RankPic(h, if (small) 122.dp else 140.dp, Modifier.rising(t, 80, 18))
        Column(Modifier.weight(1f).rising(t, 160, 12).padding(start = if (small) 14.dp else 16.dp)) { T(h.nice, small(15, 22).semi, max = 3); T(h.from, small(13, 19).medium, Soft, Modifier.padding(top = 4.dp, bottom = 12.dp)); Stacked(h.price, 26, 3.dp) }
    }
}
/** 大大的一個數字：高度就是數字本身，不留上下的空 */
@Composable private fun Digit(s: String, size: Int, color: Color, mod: Modifier = Modifier) { val px = with(LocalDensity.current) { size.sp.toPx() }
    Layout({ T(s, cutOf("fat", size), color, max = 1) }, mod.clearAndSetSemantics {}) { (a), _ -> val p = a.measure(Constraints()); val h = (0.711f * px).roundToInt(); layout(p.width, h) { p.place(0, h - p[FirstBaseline]) } }
}
/** 第二名以後：一列一個 */
@Composable private fun RankRow(h: Home.Rank, n: Int, t: () -> Float) { val small = slimmer
    Column(Modifier.padding(horizontal = rim).rising(t, 0, 16)) { Rule(); Row(Modifier.fillMaxWidth().toGood(h).heightIn(min = 92.dp), Arrangement.spacedBy(if (small) 8.dp else 10.dp), Alignment.CenterVertically) {
        Box(Modifier.width(if (small) 28.dp else 32.dp).semantics { contentDescription = "第 $n 名" }) { Digit("$n", if (small) 27 else 30, LocalSheen.current?.deep ?: Ink) }
        RankPic(h, if (small) 62.dp else 72.dp); Column(Modifier.weight(1f)) { T(h.nice, small(14, 20).semi, max = 2); T(h.from, small(13, 19).medium, Soft, Modifier.padding(top = 1.dp), max = 2) }; Stacked(h.price, 20, 2.dp, true)
    } }
}
/** VIP：一張深色的小卡 */
@Composable private fun VipCard(v: Home.Vip, t: () -> Float) { val shell = LocalShell.current; val cream = hex("#fff8ee")
    CompositionLocalProvider(LocalTint provides cream) { Column(Modifier.padding(horizontal = rim).padding(top = 36.dp).fillMaxWidth().rising(t, 0, 26).background(hex("#2b231f"), RoundedCornerShape(8.dp)).padding(start = 20.dp, end = 20.dp, top = 20.dp, bottom = 9.dp)) {
        Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(18.dp), Alignment.CenterVertically) { T("VIP", cutOf("fat", 40).copy(lineHeight = 44.sp), mod = Modifier.rising(t, 140, 10).clearAndSetSemantics {}, max = 1); Column(Modifier.weight(1f).rising(t, 210, 10)) { T(v.title, song(18, 26), mod = Modifier.semantics { heading() }); T(v.text, small(13.5, 20), hex("#d8cabf"), Modifier.padding(top = 3.dp)) } }
        More(v.go, v.go, Modifier.align(Alignment.End).rising(t, 280, 10).padding(top = 2.dp)) { shell.go("member") }
    } }
}
/** 第一次來：三步 */
@Composable private fun StepsBlock(list: List<Home.Step>, t: () -> Float) = Row(Modifier.padding(horizontal = rim).fillMaxWidth(), Arrangement.spacedBy(if (slimmer) 10.dp else 16.dp)) { list.forEachIndexed { i, s -> Column(Modifier.weight(1f).rising(t, i * 90).semantics(mergeDescendants = true) {}) { T("${i + 1}", cutOf("fat", 30).copy(lineHeight = 34.sp), LocalSheen.current?.deep ?: Ink, Modifier.padding(bottom = 8.dp)); T(s.title, small(15.5, 22).semi, max = 1); T(s.text, small(13, 20), Soft, Modifier.padding(top = 3.dp)) } } }

// ---------- 女裝批發 ----------
/** 一次幾件、多久到、有幾款 */
@Composable private fun FactsBlock(list: List<Home.Women.Fact>, t: () -> Float) { val small = slimmer; val dark = hex("#1d1512")
    Row(Modifier.fillMaxWidth().padding(start = if (small) 16.dp else 22.dp, end = if (small) 16.dp else 22.dp, top = if (small) 36.dp else 40.dp, bottom = if (small) 22.dp else 24.dp), Arrangement.spacedBy(if (small) 12.dp else 18.dp)) { list.forEachIndexed { i, f -> Column(Modifier.weight(listOf(1.06f, 0.94f, 0.9f).getOrElse(i) { 1f }).rising(t, i * 80, 12).semantics(mergeDescendants = true) {}) {
        Row { T(f.n, cutOf("play", if (small) 29 else 32).copy(lineHeight = 36.sp, letterSpacing = (-0.5).sp), dark, Modifier.alignByBaseline(), max = 1); T(f.unit, cutOf("thin", 13), dark, Modifier.alignByBaseline().padding(start = 4.dp), max = 1) }; T(f.text, small(13, 20).medium, hex("#625950"), Modifier.padding(top = 5.dp))
    } } }
}
/** 看哪一種款式：一排字，選到的下面有一條線 */
@Composable private fun KindTabs(list: List<Home.Women.Kind>, at: Int, pick: (Int) -> Unit) { val small = slimmer; Tick(at)
    Row(Modifier.horizontalScroll(rememberScrollState()).padding(start = if (small) 6.dp else 12.dp, end = if (small) 6.dp else 12.dp, bottom = 12.dp), Arrangement.spacedBy(if (small) 2.dp else 5.dp)) { list.forEachIndexed { i, k -> val on = i == at; val w by animateFloatAsState(if (on) 1f else 0f, tween(280, easing = OUT), label = "kind"); val ink = LocalSheen.current?.deep ?: Ink
        Box(Modifier.height(44.dp).widthIn(min = 44.dp).press(role = Role.Tab) { pick(i) }.semantics { selected = on }.drawBehind { val a = 10.dp.toPx(); val full = size.width - a * 2; val h = 1.5.dp.toPx(); if (w > 0f) drawRect(ink, Offset(a + full * (1 - w) / 2, size.height - 5.dp.toPx() - h), Size(full * w, h)) }.padding(horizontal = 10.dp), Alignment.Center) { T(k.name, cutOf(if (on) "song" else "thin", 16).copy(letterSpacing = 0.8.sp), if (on) hex("#1d1512") else hex("#6b5f55"), max = 1) }
    } }
}

// ---------- 各國代購 ----------
/** 兩種價格各是什麼意思 */
@Composable private fun HintBlock(go: () -> Unit) = Column(Modifier.padding(horizontal = rim)) {
    Row(Modifier.fillMaxWidth().padding(top = 20.dp, bottom = 18.dp), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) { val s = small(13.5, 23)
        Column(Modifier.weight(1f)) { for ((a, b, c) in listOf(Triple("代購費", "商品自己在官網買", FeeBlue), Triple("含代買", "商品我們幫你買好", hex("#241e1a")))) Row(Modifier.semantics(mergeDescendants = true) {}, Arrangement.spacedBy(10.dp)) { T(a, s.semi, c, max = 1); T(b, s, Soft, max = 1, shrink = 0.85f) } }
        More("費用怎麼算", "費用怎麼算", run = go)
    }
    Rule()
}
/** 兩種買法、費用怎麼算 */
@Composable private fun WaysBlock(d: Home.Proxy, t: () -> Float) { var own by remember { mutableStateOf("buy") }; val line = hex("#141e28").copy(alpha = 0.16f)
    Column(Modifier.padding(horizontal = rim).fillMaxWidth().rising(t, 0, 24).background(LocalSheen.current?.tint ?: Shelf, RoundedCornerShape(6.dp)).padding(start = 4.dp, end = 4.dp, top = 22.dp, bottom = 20.dp)) {
        Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min)) { d.ways.forEachIndexed { i, w -> if (i > 0) Box(Modifier.width(0.7.dp).fillMaxHeight().background(line)); Column(Modifier.weight(1f).padding(horizontal = 14.dp)) { T(w.title, song(19, 27), mod = Modifier.padding(bottom = 6.dp).semantics { heading() }); for (x in w.lines) T(x, small(14, 21), mod = Modifier.padding(top = 5.dp)) } } }
        Column(Modifier.padding(horizontal = 14.dp).padding(top = 20.dp)) {
            Rule(color = line); T("費用怎麼算", song(19, 27), mod = Modifier.padding(top = 18.dp, bottom = 6.dp).semantics { heading() }); Seg(listOf(SegOne("buy", "幫我買"), SegOne("own", "我自己買")), own) { own = it }
            Row(Modifier.padding(vertical = 14.dp).fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) { (if (own == "own") d.fee.own else d.fee.buy).forEachIndexed { i, x -> if (i > 0) T("＋", small(15, 20).bold, mod = Modifier.padding(horizontal = 5.dp).clearAndSetSemantics {}); Column(Modifier.weight(1f).background(hex("#fffdfa"), RoundedCornerShape(4.dp)).semantics(mergeDescendants = true) {}.padding(horizontal = 2.dp, vertical = 9.dp), horizontalAlignment = Alignment.CenterHorizontally) { T(x[0], small(15.5, 22).bold, hex("#241712"), max = 1, shrink = 0.8f); T(x[1], small(13, 18), Soft, max = 1, shrink = 0.8f) } } }
            T(d.fee.note, small(13, 20))
        }
    }
}
/** 收單了的：淡淡的，還是可以點進去看 */
@Composable private fun ClosedBlock(list: List<Home.Proxy.Gone>) { val shell = LocalShell.current
    Even(3, 12.dp, 20.dp, mod = Modifier.padding(horizontal = rim)) { for (g in list) Column(Modifier.press { shell.go(g.route, argsOf("id" to g.id), "gone/${g.id}") }, Arrangement.spacedBy(8.dp)) { Box(Modifier.alpha(0.6f).fillMaxWidth().aspectRatio(1f).clip(RoundedCornerShape(4.dp)).background(Shelf).zoomFrom("gone/${g.id}")) { Pic(g.shot, 108.dp, gray = true, wash = Shelf, mod = Modifier.fillMaxSize().padding(if (g.shot.cut) 10.dp else 0.dp)) }; T(g.nice, small(13, 19).medium, Soft, max = 2) } }
}

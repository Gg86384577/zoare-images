package tw.zoare.mall

import androidx.compose.animation.core.*
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.Measurable
import androidx.compose.ui.layout.layoutId
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.*
import androidx.compose.ui.util.lerp
import kotlin.math.abs
import kotlin.math.roundToInt
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.Serializable
import tw.zoare.mall.brain.*

// 首頁（老闆 12/27 看過的樣子，跟網頁版 app/js/shop/home.js、home-cover.js 同一頁）：
// 最上面一張這一區顏色的紙：鏤空的大字、這週的商品站在字的前面、下面一排小圖是其他的 → 一張安靜的白紙（HomeParts.kt）→ 最後露出底下那張有顏色的紙，小貓坐在上面。
// 尺寸照 app/css/home.css；放哪些商品、寫什麼字由大腦給（brain/shop/home.js）。

/** 加進購物車之後大腦回的：這款共幾個、要說的那句話 */
@Serializable class Added(val total: Int, val text: String)

@Composable fun HomeView() {
    var beat by remember { mutableIntStateOf(0) }                           // 到了下一個開放、結單的時間：再問一次
    Load<Home>("home", if (beat == 0) emptyMap() else argsOf("beat" to beat)) { m -> HomeBody(m) { beat++ } }
}

/** 翻到的一張：哪一區、捲到哪、上面那一排收起來了沒。fresh＝這一區第一次看（往下滑的動態只演一次） */
@Stable private class Leaf(val n: Int, val line: String, val fresh: Boolean) {
    val list = LazyListState(); val shy = Shy(); val done = HashSet<String>()
    /** 最上面那張紙多高 */
    var lid by mutableIntStateOf(0)
    /** 捲下去多少；已經看不到最上面那張紙的時候是很大的數字 */
    val y: Int get() = if (list.firstVisibleItemIndex == 0) list.firstVisibleItemScrollOffset else 1 shl 24
}
private val PUSH = CubicBezierEasing(0.3f, 0.1f, 0.16f, 1f)

@Composable private fun HomeBody(m: Home, again: () -> Unit) = BoxWithConstraints(Modifier.fillMaxSize()) {
    val shell = LocalShell.current; val still = LocalStill.current; val back = rememberBehind(); val high = maxHeight; val seen = remember { hashSetOf(m.line) }; val spots = remember { HashMap<String, Int>() }
    var leaf by remember { mutableStateOf(Leaf(0, m.line, true)) }; var past by remember { mutableStateOf<Leaf?>(null) }          // past＝剛剛那一區，正被推走
    val kept = remember { HashMap<String, Home>() }; kept[m.line] = m
    // 換一區：新的那張紙從旁邊推進來，蓋在舊的上面
    val slide = remember { Animatable(1f) }; var side by remember { mutableFloatStateOf(1f) }
    LaunchedEffect(m.line) {
        if (leaf.line == m.line) return@LaunchedEffect
        val ids = m.lines.map { it.id }; side = if (ids.indexOf(m.line) > ids.indexOf(leaf.line)) 1f else -1f; val was = leaf; if (!still) slide.snapTo(0f)
        past = if (still) null else was; leaf = Leaf(was.n + 1, m.line, seen.add(m.line)); if (!still) { slide.animateTo(1f, tween(440, easing = PUSH)); past = null }
    }
    Wears(m.lines.firstOrNull { it.id == m.line }?.pg ?: "cover"); Rises { leaf.shy.show(); if (still) leaf.list.scrollToItem(0) else leaf.list.animateScrollToItem(0) }
    Box(Modifier.fillMaxSize().background(Cream)) {
        Box(Modifier.fillMaxSize().behind(back)) {
            for (l in listOfNotNull(past, leaf)) key(l.n) {
                Box(Modifier.fillMaxSize().graphicsLayer { val t = slide.value; if (l === past) translationX = -side * 0.2f * size.width * t else { translationX = side * 1.04f * size.width * (1 - t); shadowElevation = if (t < 1f) 20.dp.toPx() else 0f } }) { HomePage(kept.getValue(l.line), l, high, l === leaf, spots, again) }
            }
        }
        CompositionLocalProvider(LocalBehind provides back) { Above(m, leaf) { id -> if (id != m.line) shell.run("line", argsOf("line" to id)) } }
    }
}

/** 浮在上面的：logo 和搜尋（一片玻璃）、三區的字。往下滑收起來，畫面都給商品；往上滑一點點就回來 */
@Composable private fun BoxScope.Above(m: Home, leaf: Leaf, pick: (String) -> Unit) {
    val shell = LocalShell.current; val edge = LocalEdges.current; val den = LocalDensity.current; val still = LocalStill.current; val sheen = shell.theme[m.line]; val black = hex("#241712"); val milk = hex("#fffcf8")
    var zone by remember(m.line) { mutableStateOf(m.line) }; val up by animateFloatAsState(if (leaf.shy.hid) 0f else 1f, if (still) snap() else tween(300, easing = OUT), label = "shy")
    val far by remember(leaf, den) { derivedStateOf { leaf.y > with(den) { 30.dp.toPx() } } }; val low by remember(leaf, den, edge) { derivedStateOf { leaf.y > leaf.lid - with(den) { (edge.top + 76.dp).toPx() } } }          // far＝捲開了，low＝已經不在封面上
    val a by animateFloatAsState(if (far) 1f else 0f, tween(220), label = "far"); val wash by animateColorAs(if (low) Cream else sheen.soft)
    // 分頁列下面一片霧：封面還沒捲完是封面的顏色，過了就是底下的白；滑到最後的小貓就不用了
    val deep by remember(leaf, den) { derivedStateOf { val v = leaf.list.layoutInfo; leaf.lid - leaf.y > v.viewportSize.height - with(den) { 8.dp.toPx() } } }; val fin by remember(leaf, den) { derivedStateOf { val v = leaf.list.layoutInfo; v.visibleItemsInfo.any { it.key == "fin" && it.offset < v.viewportEndOffset - with(den) { 96.dp.toPx() } } } }
    val mist by animateFloatAsState(if (fin) 0f else 1f, tween(180), label = "mist"); val fog by animateColorAs(if (deep) sheen.soft else Cream)
    Haze(maxOf(edge.bottom, 10.dp) + 14.dp, Modifier.align(Alignment.BottomCenter).graphicsLayer { alpha = mist }, fog)
    val fade = if (leaf.shy.hid) 14.dp else 34.dp; val cap by animateDpAsState(edge.top + if (leaf.shy.hid) 14.dp else 40.dp, tween(220), label = "cap")
    Box(Modifier.fillMaxWidth().height(cap).graphicsLayer { alpha = a }.background(Brush.verticalGradient(0f to wash, 1 - fade / cap to wash, 1f to wash.copy(alpha = 0f))))
    val hide = Modifier.offset { IntOffset(0, if (up == 0f) -4000 else (-(1 - up) * 14.dp.toPx()).roundToInt()) }.graphicsLayer { alpha = up }
    H(0, hide.padding(top = edge.top + 6.dp).fillMaxWidth().padding(horizontal = 12.dp).height(46.dp).glass(RoundedCornerShape(23.dp), 0.78f, 6.dp, milk).padding(start = 15.dp, end = 6.dp)) {
        Logo(90.dp); Box(Modifier.padding(start = 13.dp).size(1.dp, 44.dp).background(hex("#171412").copy(alpha = 0.13f)))
        H(8, Modifier.weight(1f).height(44.dp).press { shell.toTab("browse", argsOf("focus" to true)) }.padding(start = 13.dp)) { Ico("search", 18, black, bold = true); T(m.find, tWord.sized(14.5.sp).medium, hex("#46403b"), max = 1) }
    }
    Box(hide.padding(top = edge.top + 60.dp).fillMaxWidth(), Alignment.Center) {
        Box(Modifier.padding(horizontal = 12.dp).widthIn(max = 330.dp).fillMaxWidth().height(42.dp).graphicsLayer { alpha = a }.glass(CircleShape, 0.78f, 6.dp, milk))
        CompositionLocalProvider(LocalTint provides if (far) black else sheen.text) { Zones(m.lines, zone) { zone = it; leaf.shy.show(); pick(it) } }
    }
}

/** 一區 */
@Composable private fun HomePage(m: Home, leaf: Leaf, high: Dp, live: Boolean, spots: HashMap<String, Int>, again: () -> Unit) {
    val shell = LocalShell.current; val den = LocalDensity.current; val still = LocalStill.current; val scope = rememberCoroutineScope(); val women = m.line == "women"; val sheen = shell.theme[m.line]; val list = leaf.list
    val watch = remember(leaf, den) { object : NestedScrollConnection { override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource): Offset { leaf.shy.move(-consumed.y, leaf.y == 0, false, den.density); return Offset.Zero } } }
    val next = remember(m) { val now = System.currentTimeMillis(); (m.cover.goods.map { it.end } + ((m.jp?.closing ?: emptyList()) + (m.daigou?.let { it.closing + it.soon } ?: emptyList())).map { it.time?.at }).filterNotNull().filter { it > now }.minOrNull() }
    if (live && next != null) LaunchedEffect(next) { delay((next - System.currentTimeMillis()).toLong().coerceAtLeast(0) + 500); again() }
    val show = remember(leaf, high) { Show(leaf.fresh && !still, with(den) { high.toPx() } * 0.91f, leaf.done) }; var kinds by remember { mutableStateOf(Kinds()) }
    val parts = homeParts(m, kinds, { if (it != kinds.at) kinds = Kinds(it, kinds.turns + 1) }) { key, all -> scope.launch { val i = all.indexOf(key) + 1; if (still) list.scrollToItem(i, -300) else list.animateScrollToItem(i, -with(den) { 170.dp.roundToPx() }) } }
    CompositionLocalProvider(LocalSheen provides sheen, LocalLight provides women, LocalShow provides show, LocalTint provides hex("#241712")) {
        Box(Modifier.fillMaxSize().background(sheen.soft).nestedScroll(watch)) { Refresh({ shell.act("reload") }) {
            LazyColumn(Modifier.fillMaxSize().background(Cream).drawBehind { if (women) warm(list, sheen.soft) }, list) {
                item("lid") { CompositionLocalProvider(LocalTint provides sheen.text) { Lid(m.cover, m.line, sheen, high, spots, if (leaf.n == 0) 340 else 120) { leaf.lid = it } } }
                items(parts, { it.key }) { it.draw() }
                item("fin") { Arrive("fin", Modifier.padding(top = 56.dp)) { on -> Kitten(m.wish, sheen, on = on) { shell.go("wish", argsOf("zone" to m.line)) } } }
            }
        } }
    }
}
/** 女裝那張白紙：從封面的顏色慢慢變淡，中間沒有一條線 */
private fun androidx.compose.ui.graphics.drawscope.DrawScope.warm(list: LazyListState, paper: Color) {
    val y = list.layoutInfo.visibleItemsInfo.firstOrNull { it.index == 1 }?.offset?.toFloat() ?: if (list.firstVisibleItemIndex > 1) -1e5f else return
    drawRect(Brush.verticalGradient(0f to paper, 0.17f to hex("#f8f5f0"), 0.576f to hex("#f8f5f0"), 1f to hex("#fcfaf7"), startY = y, endY = y + 330.dp.toPx()), Offset(0f, y), Size(size.width, maxOf(0f, size.height - y)))
}

// ---------- 封面 ----------
/** 封面上現在是哪一個。turn＝換的時候走到第幾毫秒，open＝進場走到第幾毫秒，land＝主角放下來（要等圖好了），drag＝手指拖到哪 */
@Stable private class Stage0(start: Int, done: Boolean) {
    var i by mutableIntStateOf(start); var was by mutableIntStateOf(-1); var dir = 1f; var from = 0f
    val turn = Animatable(900f); val open = Animatable(if (done) 2000f else 0f); val land = Animatable(if (done) 1f else 0f); val drag = Animatable(0f)
}
private val FLEE = CubicBezierEasing(0.4f, 0f, 0.9f, 0.6f)
/** 放下來的三個姿勢：在哪裡開始 → 壓一下（到 rest 這裡）→ 放好 */
private fun GraphicsLayerScope.put(p: Float, x: Float, y: Float, big: Float, turn: Float, rest: Float, dip: Float, flat: Float, lean: Float) {
    if (p < rest) { val q = p / rest; translationX = lerp(x, 0f, q); translationY = lerp(y, dip, q); scaleX = lerp(big, flat, q); rotationZ = lerp(turn, lean, q); alpha = q } else { val q = (p - rest) / (1 - rest); translationX = 0f; translationY = lerp(dip, 0f, q); scaleX = lerp(flat, 1f, q); rotationZ = lerp(lean, 0f, q); alpha = 1f }
    scaleY = scaleX
}

/** 最上面那張紙。wait＝等多久才進場（剛打開：等紙套抽開；剛登入：等貓櫃退下去）；tall＝量好多高告訴外面 */
@Composable private fun Lid(c: Home.Cover, line: String, sheen: Sheen, high: Dp, spots: HashMap<String, Int>, wait: Int, tall: (Int) -> Unit) {
    val shell = LocalShell.current; val edge = LocalEdges.current; val still = LocalStill.current; val pics = LocalPics.current; val den = LocalDensity.current; val scope = rememberCoroutineScope(); val go = buzz(); val women = line == "women"; val goods = c.goods; val n = goods.size
    val px = pics.fit(with(den) { (LocalRoom.current * if (women) 1.2f else 0.95f).roundToPx() }); val s = remember { Stage0((spots[line] ?: 0).coerceIn(0, maxOf(0, n - 1)), still) }; val i = s.i.coerceIn(0, maxOf(0, n - 1)); var busy by remember { mutableStateOf(false) }
    // 進場：字從左邊剪開，商品放下來，名字和小圖跟著出現
    LaunchedEffect(Unit) {
        if (still) return@LaunchedEffect; val first = goods.getOrNull(i)
        launch { delay(wait.toLong()); s.open.animateTo(2000f, tween(2000, easing = LinearEasing)) }
        launch { val t0 = System.nanoTime(); if (first != null) withTimeoutOrNull(1500) { pics.load(first.shot.src, px) }; delay((wait + 220 - (System.nanoTime() - t0) / 1_000_000).coerceAtLeast(0)); s.land.animateTo(1f, tween(560, easing = DROP)) }
        delay(wait + 1200L); for (g in goods) pics.load(g.shot.src, px)                       // 其他幾張先拿好，換的時候不用等
    }
    /** 換一個上來：舊的往旁邊滑走，新的從上面放下來 */
    fun turn(to: Int, dir: Float, from: Float = 0f) { val k = (to + n) % n; if (n < 2 || k == s.i) return; go(HapticFeedbackType.SegmentTick); spots[line] = k
        scope.launch {
            withTimeoutOrNull(900) { pics.load(goods[k].shot.src, px) }; s.dir = dir; s.from = from; s.was = if (still) -1 else s.i; s.i = k; s.drag.snapTo(0f); if (still) return@launch
            s.land.snapTo(1f); s.open.snapTo(2000f); s.turn.snapTo(0f); s.turn.animateTo(600f, tween(600, easing = LinearEasing)); s.was = -1; s.turn.snapTo(900f)
        } }
    fun open(g: Home.Star) = shell.go(g.route, argsOf("id" to g.id), "cover/${g.id}")
    fun add(g: Home.Star) {
        if (busy) return; if (g.end != null && g.end <= System.currentTimeMillis()) { shell.say("這一批剛剛結單了", "alert"); return }; busy = true
        shell.scope.launch { try { val r = shell.ask<Added>("cartAdd", argsOf("id" to g.id, "qty" to g.unit)); if (r != null) { go(HapticFeedbackType.Confirm); shell.flight = g.shot; shell.say(r.text, "cart", "去看看") { shell.toTab("cart") } }; delay(300) } finally { busy = false } }
    }
    val pull = Modifier.pointerInput(n, line) { if (n > 1) detectHorizontalDragGestures(
        onDragEnd = { val dx = s.drag.value; if (abs(dx) > 46.dp.toPx()) turn(s.i + if (dx < 0) 1 else -1, if (dx < 0) 1f else -1f, dx * 0.8f) else scope.launch { s.drag.animateTo(0f, tween(320, easing = OUT)) } },
        onDragCancel = { scope.launch { s.drag.animateTo(0f, tween(320, easing = OUT)) } }) { ch, by -> ch.consume(); scope.launch { s.drag.snapTo(s.drag.value + by) } } }
    // 封面剛好放滿一個畫面：小圖那一排在分頁列上面露出來，剩下的高度都給商品；不夠大就再往字上疊一點
    val bar = with(den) { (high - maxOf(edge.bottom, 10.dp) - 66.dp).toPx() }; val safe = with(den) { edge.top.roundToPx() }
    Layout({
        CoverWord(c.word, sheen.deep, c.say, Modifier.layoutId("word").drawWithContent { val p = moved(s.open.value, 0, 560, CubicBezierEasing(0.5f, 0f, 0.2f, 1f)); if (p >= 1f) drawContent() else clipRect(right = size.width * p) { this@drawWithContent.drawContent() } })
        if (n == 0) T(c.blank, tWord.sized(14.5.sp).loose(1.45), mod = Modifier.layoutId("blank").padding(top = 30.dp, bottom = 20.dp))
        for (k in listOf(s.was, i)) { val g = goods.getOrNull(k) ?: continue
            key(g.id) { Box(Modifier.layoutId("star:$k").graphicsLayer {
                val t = s.turn.value; val d = density
                if (k == s.was) { val p = moved(t, 0, 300, FLEE); translationX = lerp(s.from, -s.dir * 300 * d, p); rotationZ = lerp(s.from / d * 0.02f, -s.dir * 9, p); alpha = 1 - p }
                else if (t < 600f) put(moved(t, 110, 480, DROP), s.dir * 60 * d, -26 * d, 1.12f, s.dir * 5, 0.66f, 2 * d, 0.99f, -0.4f)
                else if (s.land.value < 1f) put(s.land.value, 0f, -40 * d, 1.16f, -5f, 0.62f, 3 * d, 0.986f, 0.6f)
                else { translationX = s.drag.value * 0.8f; rotationZ = s.drag.value / d * 0.018f }
            }.press(k != s.was, deep = 0.985f) { open(g) }.semantics { contentDescription = "${g.name}，${nt(g.price)}，看商品" }) { StarPic(g, women, Modifier.zoomFrom("cover/${g.id}")) } }
        }
        goods.forEachIndexed { k, g -> key(g.id) { Box(Modifier.layoutId("talk:$k").then(if (k == i) Modifier.graphicsLayer {
            val t = s.turn.value; val p = if (t < 600f) moved(t, 160, 320, OUT) else moved(s.open.value, 420, 380, OUT); alpha = p * (1 - abs(s.drag.value) / density / 110).coerceIn(0f, 1f); translationY = (1 - p) * (if (t < 600f) 8 else 14) * density
        } else Modifier.clearAndSetSemantics {})) { Talk(g, women, k == i) { if (g.unit > 0) add(g) else open(g) } } } }
        if (n > 0) Picks(c, i, s, Modifier.layoutId("picks"), { turn(it, if (it > s.i) 1f else -1f) }) { shell.toTab("browse", c.go.plain()) }
    }, Modifier.fillMaxWidth().then(pull).sheet(sheen.soft, true, !women)) { all, c0 ->
        fun of(id: String) = all.filter { (it.layoutId as? String)?.substringBefore(':') == id }
        fun at(m: Measurable) = (m.layoutId as String).substringAfter(':').toInt()
        val w = c0.maxWidth; val side = 20.dp.roundToPx()
        val wide = w - side * 2 + 5.dp.roundToPx(); val word = of("word")[0].measure(Constraints.fixed(wide, (wide * 180f / 355).roundToInt())); val top = safe + 112.dp.roundToPx(); val under = top + word.height; val x0 = side - 2.5.dp.roundToPx()
        if (n == 0) { val t = of("blank")[0].measure(Constraints(maxWidth = w - side * 2)); val h = under + t.height + 14.dp.roundToPx(); tall(h); return@Layout layout(w, h) { word.place(x0, top); t.place(side, under) } }
        val talks = of("talk").associate { at(it) to it.measure(if (women) Constraints(maxWidth = 126.dp.roundToPx()) else Constraints.fixedWidth(w - side * 2)) }; val talk = talks.values.maxOf { it.height }; val picks = of("picks")[0].measure(Constraints.fixedWidth(w))
        val lap = (if (women) 150 else 84).dp.roundToPx(); val said = if (women) 0 else 8.dp.roundToPx() + talk; val end = 14.dp.roundToPx()
        val left = bar - (under - lap + said + picks.height + end) + 16.dp.toPx(); val more = if (women) 0f else (w * 0.73f - left).coerceIn(0f, 18.dp.toPx()); val room = left + more
        val least = maxOf(150.dp.toPx(), minOf(240.dp.toPx(), w * 0.62f, room + picks.height - 8.dp.toPx())); val up = lap + more.roundToInt()
        val stage = (if (women) maxOf(minOf(400.dp.toPx(), w * 1.1f), minOf(w * 1.27f, room)) else maxOf(least, minOf(w * 0.88f, room))).roundToInt(); val y = under - up
        val stars = of("star").map { m -> val k = at(m); val lead = if (women) (if (goods[k].w != null) 92 else 136).dp.roundToPx() else -8.dp.roundToPx(); val from = side + lead; val spare = if (women) 0 else talk - (talks[k]?.height ?: talk); from to m.measure(Constraints.fixed(w - side + 8.dp.roundToPx() - from, stage + spare)) }
        val foot = y + stage + said; val h = foot + picks.height + end; tall(h)
        layout(w, h) { word.place(x0, top); for ((x, p) in stars) p.place(x, y); talks[i]?.let { p -> p.place(side, if (women) y + stage - p.height else foot - p.height) }; picks.place(0, foot) }
    }
}
/** 紙上鏤空的字：洞的形狀塗上這一區的顏色，上面再蓋一層洞口的影子。客人換了顏色，字也跟著換 */
@Composable private fun CoverWord(name: String, ink: Color, say: String, mod: Modifier) {
    val pics = LocalPics.current; @Composable fun im(src: String) = produceState(pics.ready(src, 1080), src) { if (value == null) value = pics.load(src, 1080) }.value
    val hole = im("media/paper/big-$name-in.webp"); val rim = im("media/paper/big-$name-up.webp")
    Canvas(mod.semantics { heading(); contentDescription = say }) { val all = IntSize(size.width.roundToInt(), size.height.roundToInt()); if (hole != null) drawImage(hole, dstSize = all, colorFilter = ColorFilter.tint(ink), filterQuality = FilterQuality.High); if (rim != null) drawImage(rim, dstSize = all, alpha = 0.72f, filterQuality = FilterQuality.High) }
}
/** 主角：去背的直接站在紙上（最大放到不會糊為止）；沒去背的是一張印好的照片，留一圈白邊 */
@Composable private fun StarPic(g: Home.Star, women: Boolean, mod: Modifier) = BoxWithConstraints(Modifier.fillMaxSize(), Alignment.Center) {
    val big = LocalRoom.current * if (women) 1.2f else 0.95f
    if (g.w != null && g.h != null) Pic(g.shot, big, deep = 0.24f, mod = mod.sizeIn(maxWidth = g.w.dp, maxHeight = g.h.dp).fillMaxSize())
    else { val r = g.shot.ratio; val wide = if (women) minOf(maxWidth, (maxHeight - 90.dp) * r) else minOf(maxWidth * 0.82f, (maxHeight - 34.dp) * r); val shape = RoundedCornerShape(3.dp); val dark = hex("#341e13").copy(alpha = 0.4f)
        Box(mod.offset(y = if (women) 35.dp else 13.dp).width(wide).aspectRatio(r).shadow(9.dp, shape, ambientColor = dark, spotColor = dark).background(Paper, shape).padding(7.dp)) { Pic(g.shot, big, mod = Modifier.fillMaxSize()) } }
}
/** 主角旁邊的字：名字、一行規格、價格、按鈕。女裝的字站在左下角 */
@Composable private fun Talk(g: Home.Star, women: Boolean, on: Boolean, run: () -> Unit) {
    if (women) Column { T(g.title, thin(22).copy(lineHeight = 31.sp, letterSpacing = 0.8.sp), max = 3); T(g.spec, tNote.sized(13.5.sp).medium.copy(lineHeight = 19.sp), mod = Modifier.padding(top = 2.dp)); Yen(g.price, 38, 14, true, mod = Modifier.padding(top = 10.dp, bottom = 15.dp)); Btn(g.label, Kind.INK, tall = true, on = on, edge = if (women) 24.dp else 26.dp, run = run) }
    else Column(Modifier.fillMaxWidth()) { T(g.title, cutOf("ming", 25).copy(lineHeight = 33.sp, letterSpacing = 0.3.sp), max = 2); T(g.spec, tNote.sized(14.5.sp).medium.copy(lineHeight = 21.sp), mod = Modifier.padding(top = 2.dp)); Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween, Alignment.Bottom) { Yen(g.price, 46, 14, mod = Modifier.padding(top = 18.dp, bottom = 7.dp)); Btn(g.label, Kind.INK, tall = true, on = on, edge = if (women) 24.dp else 26.dp, run = run) } }
}
/** 封面上其他的：點了就換上來；右邊「新品 8 款　看全部」 */
@Composable private fun Picks(c: Home.Cover, at: Int, s: Stage0, mod: Modifier, pick: (Int) -> Unit, all: () -> Unit) = Row(mod.fillMaxWidth().padding(start = 20.dp, end = 20.dp, top = 14.dp, bottom = 12.dp), Arrangement.spacedBy(6.dp)) {
    val ink = LocalTint.current; fun come(k: Int) = Modifier.graphicsLayer { val p = moved(s.open.value, 480 + k * 55, 340, OUT); alpha = p; translationY = -14.dp.toPx() * (1 - p); scaleX = 1.1f - 0.1f * p; scaleY = scaleX }
    if (c.goods.size > 1) c.goods.forEachIndexed { k, g -> val on by animateFloatAsState(if (k == at) 1f else 0f, tween(180), label = "pick")
        Box(come(k).weight(1f).height(69.dp).press(deep = 0.94f) { pick(k) }.semantics { contentDescription = bare(g.title); selected = k == at }.drawBehind { val w = 22.dp.toPx(); val h = 3.dp.toPx(); if (on > 0f) drawRoundRect(ink.copy(alpha = on), Offset((size.width - w) / 2, size.height - h), Size(w, h), CornerRadius(h / 2)) }.padding(start = 2.dp, end = 2.dp, bottom = 11.dp)) { Pic(g.shot, 60.dp, deep = 0.2f, mod = Modifier.fillMaxSize()) }
    } else Spacer(Modifier.weight(1f))
    Column(come(c.goods.size).height(60.dp).press(run = all).semantics(mergeDescendants = true) {}.padding(start = 6.dp), Arrangement.Center, Alignment.End) { T(c.news, tNote.copy(lineHeight = 18.sp), max = 1, align = TextAlign.End); Lined("看全部", tWord.bold.copy(lineHeight = 20.sp), thick = 1.5.dp) }
}

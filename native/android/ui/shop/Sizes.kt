package tw.zoare.mall

import androidx.compose.animation.core.*
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.drawscope.Fill
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import tw.zoare.mall.brain.*
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.round

/** 尺寸規格：方格紙比大小 → 寬深高的大數字 → 規格表。尺寸照 app/css/sizes.css */
@Composable fun SizePart(s: SizeBlock) = V(18, Modifier.fillMaxWidth()) {
    s.board?.let { SizeBoard(it) }
    if (s.nums.isNotEmpty()) SizeNums(s)
    if (s.rows.isNotEmpty()) Column(Modifier.padding(top = 2.dp)) { for (r in s.rows) SpecRow(r.k) { T(r.v, fine(13, 19.5), Ink) }; Hair() }
    T(s.foot, fine(13, 18.85), Ink2)
}
/** 「寬 8 × 深 5 × 高 12 公分」排成一排大數字；字多就小一點 */
@OptIn(ExperimentalLayoutApi::class) @Composable private fun SizeNums(s: SizeBlock) {
    val long = s.nums.sumOf { it.v.length } + (s.nums.size - 1) * 1.4; val big = if (long <= 10) 32 else if (long <= 13) 29 else 25
    FlowRow(Modifier.clearAndSetSemantics { contentDescription = s.text }, Arrangement.spacedBy(10.dp), Arrangement.spacedBy(6.dp)) {
        s.nums.forEachIndexed { i, n ->
            if (i > 0) T("×", slim(13).copy(lineHeight = 13.sp), Ink2, Modifier.align(Alignment.Bottom).padding(bottom = (big * 0.2f).dp).slot(13f), max = 1)
            V(8, Modifier.align(Alignment.Bottom)) { T(n.k, fine(13, 13), Ink2, Modifier.slot(13f), max = 1); T(n.v, fat(big).copy(lineHeight = (big * 0.8f).sp), mod = Modifier.slot(big * 0.8f), max = 1) }
        }
        T("公分", fine(13, 13), Ink2, Modifier.align(Alignment.Bottom).padding(bottom = 2.dp).slot(13f), max = 1)
    }
}

/** 算好每一樣東西放哪裡（單位都是 dp）：一格剛好是幾公分、線在哪。跟 iPhone 版、網頁版同一個算法 */
class SizePlan(b: SizeBlock.Board, ref: SizeBlock.Ref, width: Float) {
    val scale: Float; val cell: Float; val major: Float; val ow: Float; val oh: Float; val rw: Float; val rh: Float; val height: Float; val base: Float; val x0: Float; val rx: Float
    init {
        val w = b.w.toFloat(); val h = b.h.toFloat(); val w2 = ref.w.toFloat(); val h2 = ref.h.toFloat()
        val rough = min(min((width - 32 - 14 - 26) / (w + w2), 232 / max(h, h2)), 38f)
        cell = if (rough >= 7) 1f else if (rough >= 1.6f) 5f else 10f
        scale = max(1f, floor(rough * cell)) / cell
        height = round(max(max(h * scale, h2 * scale), 96f) + 28 + 46); base = height - 46
        ow = w * scale; oh = h * scale; rw = w2 * scale; rh = h2 * scale; major = if (cell == 1f) 5f else if (cell == 5f) 10f else 50f
        x0 = round(32 + max(0f, (width - 32 - 14 - ow - 26 - rw) / 2)); rx = x0 + ow + 26
    }
}

private val SLAP = CubicBezierEasing(0.2f, 1.5f, 0.35f, 1f)
/** 從滑到看得見（露出三成）開始過了幾毫秒；手機設了減少動態的，一開始就是畫好的樣子。第二個放在要看有沒有露出來的那一塊上 */
@Composable private fun sinceSeen(ms: Int): Pair<Animatable<Float, AnimationVector1D>, Modifier> {
    val still = LocalStill.current; val t = remember { Animatable(if (still) ms.toFloat() else 0f) }; var seen by remember { mutableStateOf(still) }
    LaunchedEffect(seen) { if (seen && t.value < ms) t.animateTo(ms.toFloat(), tween(ms, easing = LinearEasing)) }
    return t to (if (seen) Modifier else Modifier.onGloballyPositioned { if (it.size.height > 0 && it.boundsInRoot().height >= it.size.height * 0.3f) seen = true })
}
/** 方格紙：商品照真的大小放上去，旁邊放十元硬幣／卡片／手機／A4 紙比大小，可以換。滑到的時候商品放下來、尺寸線一筆畫過去 */
/** sk＝在店裡打開的面板裡：下面「比大小」那排穿這家店的樣子 */
@Composable fun SizeBoard(b: SizeBlock.Board, sk: Skin? = null) {
    var at by remember(b) { mutableStateOf(b.at) }; val ref = b.refs.firstOrNull { it.id == at } ?: b.refs[0]; val still = LocalStill.current; val pen = rememberTextMeasurer(); val word = slim(13); val coin = fat(20)
    val (t, watch) = sinceSeen(1400); val fresh = remember { Animatable(1f) }; val was = remember { arrayOf(at) }
    LaunchedEffect(at) { if (was[0] != at) { was[0] = at; if (!still) { fresh.snapTo(0f); fresh.animateTo(1f, tween(300, easing = LinearEasing)) } } }; Tick(at)
    V(if (sk != null) 7 else 12, Modifier.fillMaxWidth()) {
        BoxWithConstraints(Modifier.fillMaxWidth().then(watch).clip(RoundedCornerShape(Round.tile)).background(Paper).border(1.dp, Hair, RoundedCornerShape(Round.tile))) {
            val want = remember(b, ref, maxWidth) { SizePlan(b, ref, maxWidth.value + if (sk != null) 4 else 0) }
            // 換一樣來比：大小、位置慢慢變過去，不是跳過去
            val how = if (still) snap<Float>() else tween<Float>(420, easing = OUT)
            val x0 by animateFloatAsState(want.x0, how, label = "x0"); val ow by animateFloatAsState(want.ow, how, label = "ow"); val oh by animateFloatAsState(want.oh, how, label = "oh"); val base by animateFloatAsState(want.base, how, label = "base"); val tall by animateFloatAsState(want.height, how, label = "tall")
            Box(Modifier.fillMaxWidth().height(tall.dp).clearAndSetSemantics { contentDescription = "比大小：旁邊是${ref.name}，${ref.note}。方格 1 格是 ${want.cell.toInt()} 公分。" }) {
                Canvas(Modifier.matchParentSize()) { squares(want.cell * want.scale, want.major * want.scale, x0, base) }
                T(narrow("1 格＝${want.cell.toInt()} 公分"), slim(12).copy(lineHeight = 15.6.sp, letterSpacing = 0.02.em), mod = Modifier.padding(10.dp).background(if (sk != null) Ink.copy(alpha = 0.055f) else Shelf, RoundedCornerShape(10.dp)).padding(horizontal = 9.dp, vertical = 3.dp).slot(15.6f), max = 1)
                Canvas(Modifier.matchParentSize()) {
                    fun p(x: Float, y: Float) = Offset(x.dp.toPx(), y.dp.toPx())
                    val y = p(0f, base).y
                    drawLine(Ink, Offset(8.dp.toPx(), y), Offset(size.width - 8.dp.toPx(), y), 1.5.dp.toPx())
                    // 尺寸線：量過的那一邊才畫
                    b.hText?.let { ruler(p(x0 - 13, base - oh), p(x0 - 13, base), moved(t.value, 300, 640, OUT)); figure(pen.measure(it, word), p(x0 - 13, base - oh / 2), moved(t.value, 700, 220, LinearEasing), true) }
                    b.wText?.let { ruler(p(x0, base + 13), p(x0 + ow, base + 13), moved(t.value, 440, 640, OUT)); figure(pen.measure(it, word), p(x0 + ow / 2, base + 13), moved(t.value, 840, 220, LinearEasing), false) }
                }
                Canvas(Modifier.matchParentSize().graphicsLayer { alpha = moved(t.value, 220, 300, LinearEasing) * fresh.value }) { other(want, ref, base, pen, word, coin) }
                Box(Modifier.offset(x0.dp, (base - oh).dp).size(ow.coerceAtLeast(0f).dp, oh.coerceAtLeast(0f).dp).graphicsLayer { val p = moved(t.value, 0, 480, SLAP); alpha = moved(t.value, 0, 180, LinearEasing); translationY = (p - 1) * 20.dp.toPx(); rotationZ = (p - 1) * 5f }
                    .then(if (b.boxed) Modifier.background(Paper).drawBehind { val d = 0.25.dp.toPx(); drawRect(Ink, Offset(d, d), Size(size.width - d * 2, size.height - d * 2), style = Stroke(1.5.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(4.5.dp.toPx(), 3.dp.toPx())))) }.then(if (b.bare) Modifier else Modifier.padding((ow.coerceAtLeast(0f) * 0.08f).dp, (oh.coerceAtLeast(0f) * 0.08f).dp)) else Modifier)) { if (b.bare) Canvas(Modifier.matchParentSize()) { slants() } else Pic(b.shot, 260.dp, shadow = !b.boxed, mod = Modifier.fillMaxSize()) }
            }
        }
        if (sk != null) H(8, Modifier.fillMaxWidth().horizontalScroll(rememberScrollState())) { T("比大小", plain(14), sk.ink, Modifier.padding(end = 4.dp).clearAndSetSemantics {}, max = 1); b.refs.forEachIndexed { i, r -> StoreCat(r.name, r.id == ref.id, sk, i + 1, panel = true) { at = r.id } } }
        else H(6, Modifier.fillMaxWidth().horizontalScroll(rememberScrollState())) { T("比大小", fine(12, 14.4).bold, mod = Modifier.padding(end = 4.dp).clearAndSetSemantics {}, max = 1); for (r in b.refs) Chip(r.name, r.id == ref.id) { at = r.id } }
    }
}

/** 還沒放照片的：框裡面畫淡淡的斜線 */
private fun DrawScope.slants() { val step = 8.5.dp.toPx() * 1.4142f; val w = 1.5.dp.toPx(); clipRect(1.dp.toPx(), 1.dp.toPx(), size.width - 1.dp.toPx(), size.height - 1.dp.toPx()) { var x = 0f; while (x < size.width + size.height) { drawLine(Ink.copy(alpha = 0.1f), Offset(x, 0f), Offset(x - size.height, size.height), w); x += step } } }
private fun DrawScope.squares(small: Float, big: Float, x0: Float, base: Float) {
    val line = Color(0xFF96B2C4); val w = 1.dp.toPx()
    for ((step, k) in listOf(small to 0.2f, big to 0.42f)) if (step > 2) {
        val s = step.dp.toPx()
        var x = x0.dp.toPx() % s; while (x < size.width) { drawLine(line, Offset(x, 0f), Offset(x, size.height), w, alpha = k); x += s }
        var y = base.dp.toPx() % s; while (y < size.height) { drawLine(line, Offset(0f, y), Offset(size.width, y), w, alpha = k); y += s }
    }
}
/** 尺寸線：短槓、長線、短槓，一筆畫到 p 成 */
private fun DrawScope.ruler(a: Offset, b: Offset, p: Float) {
    val long = (b - a).getDistance(); if (p <= 0f || long <= 0f) return
    val side = ((b - a) / long).let { Offset(it.y, it.x) } * 4.5.dp.toPx(); var left = p * (long + 18.dp.toPx())
    for ((s, e) in listOf(a - side to a + side, a to b, b - side to b + side)) { if (left <= 0f) return; val l = (e - s).getDistance(); drawLine(Ink, s, s + (e - s) * min(1f, left / l), 1.25.dp.toPx()); left -= l }
}
/** 線上的數字：黑字外面一圈白的，壓在線上也看得清楚。turn＝沿著直的線寫 */
private fun DrawScope.figure(w: TextLayoutResult, at: Offset, k: Float, turn: Boolean) = rotate(if (turn) -90f else 0f, at) {
    val p = Offset(at.x - w.size.width / 2f, at.y + 4.dp.toPx() - w.firstBaseline)
    drawText(w, Paper, p, k, drawStyle = Stroke(5.dp.toPx(), join = StrokeJoin.Round)); drawText(w, Ink, p, k, drawStyle = Fill)
}
private fun box(x: Number, y: Number, w: Number, h: Number, r: Number): String { val a = r.toDouble(); val i = w.toDouble() - 2 * a; val j = h.toDouble() - 2 * a; val o = "a$a $a 0 0 1"; return "M${x.toDouble() + a} ${y}h${i}$o $a ${a}v${j}$o ${-a} ${a}h${-i}$o ${-a} ${-a}v${-j}$o $a ${-a}z" }
private fun ring(x: Number, y: Number, r: Number) = "M${x.toDouble() - r.toDouble()} ${y}a$r $r 0 1 0 ${r.toDouble() * 2} 0a$r $r 0 1 0 ${r.toDouble() * -2} 0z"
/** 比大小的東西（單位：公分）：外框、細線、塗黑的，跟 app/js/core/sizes.js 的 REFS 同一組 */
private val THINGS = mapOf(
    "coin" to Triple(ring(1.3, 1.3, 1.3), ring(1.3, 1.3, 1.05), ""),
    "card" to Triple(box(0, 0, 8.56, 5.4, 0.36), box(0.9, 1.5, 1.25, 0.95, 0.16) + "M.9 3.55h1.5M2.8 3.55h1.5M4.7 3.55h1.5M6.6 3.55h1.1M.9 4.4h2.6", ""),
    "phone" to Triple(box(0, 0, 7.2, 14.8, 1.05), box(0.36, 0.36, 6.48, 14.08, 0.75) + "M2.5 13.75h2.2", box(2.7, 0.8, 1.8, 0.46, 0.23)),
    "a4" to Triple("M0 0h17l4 4v25.7H0z", "M17 0v4h4M3 8h13M3 11h15M3 14h15M3 17h10", ""),
    "body" to Triple(ring(23, 12, 11) + "M10 28h26q8 0 8 9v44q0 4-4 4t-4-4V46h-2v108q0 6-5.5 6t-5.5-6V96h-2v58q0 6-5.5 6T10 154V46H8v35q0 4-4 4t-4-4V37q0-9 10-9z", "", ""),
)
/** 旁邊比大小的東西：黑線白底，像說明書上的線條圖；下面寫它叫什麼、多大 */
private fun DrawScope.other(g: SizePlan, ref: SizeBlock.Ref, base: Float, pen: TextMeasurer, word: TextStyle, coin: TextStyle) {
    val (main, thin, dark) = THINGS[ref.id] ?: THINGS.getValue("phone"); val k = g.scale.dp.toPx(); val x = g.rx.dp.toPx(); val y = (base - g.rh).dp.toPx()
    fun real(d: String) = Path().apply { addPath(pathOf(d)); transform(Matrix().apply { translate(x, y); scale(k, k) }) }
    fun pencil(w: Float) = Stroke(w.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
    real(main).let { drawPath(it, Paper); drawPath(it, Ink, style = pencil(1.5f)) }
    if (thin.isNotEmpty()) drawPath(real(thin), Ink, style = pencil(1f)); if (dark.isNotEmpty()) drawPath(real(dark), Ink)
    if (ref.id == "coin") { val t = pen.measure("10", coin.copy(fontSize = round(1.15f * g.scale).dp.toSp())); drawText(t, Ink, Offset(x + 1.3f * k - t.size.width / 2f, y + 1.72f * k - t.firstBaseline)) }
    val right = min(size.width - 6.dp.toPx(), x + g.rw.dp.toPx())
    for ((s, down) in listOf(ref.name to 18, ref.note to 34)) { val t = pen.measure(narrow(s), word); val p = Offset(right - t.size.width, (base + down).dp.toPx() - t.firstBaseline); drawText(t, Paper, p, drawStyle = Stroke(5.dp.toPx(), join = StrokeJoin.Round)); drawText(t, Ink, p, drawStyle = Fill) }
}

/** 衣服放在米色的方格紙上，一筆一筆畫出來，量的地方有字母（跟尺寸表的欄位同一個字母） */
@Composable fun Garment(d: Look.Draw) {
    val still = LocalStill.current; val drawn = remember { Animatable(if (still) 1f else 0f) }; val pen = rememberTextMeasurer(); val den = LocalDensity.current; val seal = LocalSheen.current?.deep ?: Ink
    LaunchedEffect(Unit) { drawn.animateTo(1f, tween(1100, 250, FastOutSlowInEasing)) }
    val shape = remember(d.d, d.s, d.x, d.y, den) { Path().apply { addPath(pathOf(d.d)); val k = den.density; transform(Matrix().apply { translate(d.x.toFloat() * k, d.y.toFloat() * k); scale(d.s.toFloat() * k, d.s.toFloat() * k) }) } }
    Box(Modifier.fillMaxWidth().background(Color(0xFFFBF8F3)).clearAndSetSemantics {}, Alignment.TopCenter) {
        Canvas(Modifier.size(d.w.dp, d.h.dp)) {
            fun p(x: Double, y: Double) = Offset(x.toFloat().dp.toPx(), y.toFloat().dp.toPx())
            val t = drawn.value; val step = d.cell.toFloat().dp.toPx(); val grid = Color(0xFFC4B09C); val hair = 1.dp.toPx()
            if (d.cell > 4) for ((s, k) in listOf(step to 0.2f, step * 5 to 0.42f)) {
                var x = d.ox.toFloat().dp.toPx() % s; while (x < size.width) { drawLine(grid, Offset(x, 0f), Offset(x, size.height), hair, alpha = k); x += s }
                var y = d.y.toFloat().dp.toPx() % s; while (y < size.height) { drawLine(grid, Offset(0f, y), Offset(size.width, y), hair, alpha = k); y += s }
            }
            drawPath(shape, Paper, alpha = t, style = Fill)
            drawPath(if (t >= 1f) shape else Path().also { out -> trimmed(shape, t, out) }, Ink, style = Stroke(1.4.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
            for (m in d.marks) {
                val a = p(m.x1, m.y1); val b = p(m.x2, m.y2); drawLine(Ink, a, a + (b - a) * t, 1.25.dp.toPx())
                val c = p(m.cx, m.cy); drawCircle(seal, 9.5.dp.toPx(), c, t); val w = pen.measure(m.letter, slim(12)); drawText(w, Paper, Offset(c.x - w.size.width / 2f, c.y - w.size.height / 2f), t)
            }
        }
        T(narrow(d.scale), slim(12), mod = Modifier.align(Alignment.TopEnd).padding(10.dp).background(Shelf, RoundedCornerShape(10.dp)).padding(horizontal = 9.dp, vertical = 3.dp).slot(15.6f), max = 1)
    }
}
/** 一條線畫到幾成（好幾段的，一段接一段） */
private fun trimmed(all: Path, t: Float, out: Path) {
    val m = PathMeasure(); val pieces = ArrayList<Path>(); val it = all.iterator(); var now: Path? = null
    while (it.hasNext()) { val s = it.next(); val p = s.points; when (s.type) {
        PathSegment.Type.Move -> { now = Path().also { n -> n.moveTo(p[0], p[1]); pieces += n } }
        PathSegment.Type.Line -> now?.lineTo(p[2], p[3]); PathSegment.Type.Quadratic -> now?.quadraticTo(p[2], p[3], p[4], p[5]); PathSegment.Type.Cubic -> now?.cubicTo(p[2], p[3], p[4], p[5], p[6], p[7]); PathSegment.Type.Close -> now?.close(); else -> {}
    } }
    val long = pieces.map { m.setPath(it, false); m.length }; var left = long.sum() * t
    for ((i, p) in pieces.withIndex()) { if (left <= 0) break; m.setPath(p, false); m.getSegment(0f, min(left, long[i]), out, true); left -= long[i] }
}

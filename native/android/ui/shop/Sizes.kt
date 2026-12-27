package tw.zoare.mall

import androidx.compose.animation.core.*
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Fill
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.LastBaseline
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import tw.zoare.mall.brain.*
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.round

/** 尺寸規格：方格紙比大小 → 寬深高的大數字 → 規格表 */
@Composable fun SizePart(s: SizeBlock) = V(14, Modifier.fillMaxWidth()) {
    s.board?.let { SizeBoard(it) }
    if (s.nums.isNotEmpty()) Row(Modifier.clearAndSetSemantics { contentDescription = s.text }, Arrangement.spacedBy(10.dp)) {
        s.nums.forEachIndexed { i, n -> if (i > 0) T("×", tNote, Ink2, Modifier.alignByBaseline()); Column(Modifier.alignBy(LastBaseline)) { T(n.k, tTiny, Ink2); T(n.v, fat(32), max = 1) } }
        T("公分", tNote, Ink2, Modifier.alignByBaseline())
    }
    if (s.rows.isNotEmpty()) Column { for (r in s.rows) SpecRow(r.k) { T(r.v, tWord) } }
    T(s.foot, tNote, Ink2)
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

/** 方格紙：商品照真的大小放上去，旁邊放十元硬幣／卡片／手機／A4 紙比大小，可以換 */
@Composable fun SizeBoard(b: SizeBlock.Board) {
    var at by remember(b) { mutableStateOf(b.at) }; val ref = b.refs.firstOrNull { it.id == at } ?: b.refs[0]; val still = LocalStill.current; val drawn = remember { Animatable(if (still) 1f else 0f) }; val pen = rememberTextMeasurer()
    LaunchedEffect(Unit) { drawn.animateTo(1f, tween(900, 250, FastOutSlowInEasing)) }; Tick(at)
    V(12, Modifier.fillMaxWidth()) {
        BoxWithConstraints(Modifier.fillMaxWidth().clip(RoundedCornerShape(Round.tile)).background(Paper).border(1.dp, Hair, RoundedCornerShape(Round.tile))) {
            val want = remember(b, ref, maxWidth) { SizePlan(b, ref, maxWidth.value) }
            // 換一樣來比：大小、位置慢慢變過去，不是跳過去
            val how = if (still) snap<Float>() else glide<Float>()
            val x0 by animateFloatAsState(want.x0, how, label = "x0"); val ow by animateFloatAsState(want.ow, how, label = "ow"); val oh by animateFloatAsState(want.oh, how, label = "oh"); val base by animateFloatAsState(want.base, how, label = "base"); val tall by animateFloatAsState(want.height, how, label = "tall")
            Box(Modifier.fillMaxWidth().height(tall.dp).clearAndSetSemantics { contentDescription = "比大小：旁邊是${ref.name}，${ref.note}。方格 1 格是 ${want.cell.toInt()} 公分。" }) {
                Canvas(Modifier.matchParentSize()) { squares(want.cell * want.scale, want.major * want.scale, x0, base); other(want, ref, base, pen) }
                Box(Modifier.offset(x0.dp, (base - oh).dp).size(ow.dp, oh.dp).graphicsLayer { val k = 0.6f + 0.4f * drawn.value; scaleX = k; scaleY = k; transformOrigin = TransformOrigin(0.5f, 1f); alpha = min(1f, drawn.value * 2) }
                    .then(if (b.boxed) Modifier.drawBehind { drawRect(Ink, style = Stroke(1.2.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(4.dp.toPx(), 4.dp.toPx())))) } else Modifier)) { Pic(b.shot, 260.dp, mod = Modifier.fillMaxSize()) }
                // 尺寸線：兩頭有短槓。量過的那一邊才畫
                Canvas(Modifier.matchParentSize()) {
                    fun p(x: Float, y: Float) = Offset(x.dp.toPx(), y.dp.toPx())
                    val w = 1.4.dp.toPx(); val t = drawn.value
                    if (b.hText != null) { val x = x0 - 13; val top = base - oh; drawLine(StampRed, p(x - 4, top), p(x + 4, top), w, StrokeCap.Round, alpha = t); drawLine(StampRed, p(x - 4, base), p(x + 4, base), w, StrokeCap.Round, alpha = t); drawLine(StampRed, p(x, base), p(x, base - oh * t), w, StrokeCap.Round) }
                    if (b.wText != null) { val y = base + 13; for (x in listOf(x0, x0 + ow)) drawLine(StampRed, p(x, y - 4), p(x, y + 4), w, StrokeCap.Round, alpha = t); drawLine(StampRed, p(x0, y), p(x0 + ow * t, y), w, StrokeCap.Round) }
                }
                b.hText?.let { Middle((x0 - 13).dp, (base - oh / 2).dp, -90f) { T(it, slim(12), StampRed, Modifier.background(Paper).padding(horizontal = 3.dp), max = 1) } }
                b.wText?.let { Middle((x0 + ow / 2).dp, (base + 13).dp) { T(it, slim(12), StampRed, Modifier.background(Paper).padding(horizontal = 3.dp), max = 1) } }
                T("1 格＝${want.cell.toInt()} 公分", slim(12), mod = Modifier.padding(8.dp).background(Paper, CircleShape).padding(horizontal = 7.dp, vertical = 4.dp), max = 1)
            }
        }
        H(8, Modifier.fillMaxWidth().horizontalScroll(rememberScrollState())) { T("比大小", tTiny.semi, mod = Modifier.clearAndSetSemantics {}); for (r in b.refs) Chip(r.name, r.id == ref.id) { at = r.id } }
    }
}
/** 中心放在這一點（尺寸線上的字）；turn＝轉幾度 */
@Composable private fun Middle(x: Dp, y: Dp, turn: Float = 0f, content: @Composable () -> Unit) = Box(Modifier.layout { m, _ -> val p = m.measure(Constraints()); layout(0, 0) { p.place((x.toPx() - p.width / 2f).toInt(), (y.toPx() - p.height / 2f).toInt()) } }.graphicsLayer { rotationZ = turn }) { content() }

private fun DrawScope.squares(small: Float, big: Float, x0: Float, base: Float) {
    for ((step, color) in listOf(small to hex("#dfe9ee"), big to hex("#c3d6de"))) if (step > 2) {
        val s = step.dp.toPx(); val w = 0.7.dp.toPx()
        var x = x0.dp.toPx() % s; while (x < size.width) { drawLine(color, Offset(x, 0f), Offset(x, size.height), w); x += s }
        var y = base.dp.toPx() % s; while (y < size.height) { drawLine(color, Offset(0f, y), Offset(size.width, y), w); y += s }
    }
    val y = base.dp.toPx(); drawLine(Ink, Offset(8.dp.toPx(), y), Offset(size.width - 8.dp.toPx(), y), 1.4.dp.toPx())
}
/** 旁邊比大小的東西：只畫線 */
private fun DrawScope.other(g: SizePlan, ref: SizeBlock.Ref, base: Float, pen: TextMeasurer) {
    val s = g.scale.dp.toPx(); val left = g.rx.dp.toPx(); val foot = base.dp.toPx(); val box = Rect(left, foot - g.rh.dp.toPx(), left + g.rw.dp.toPx(), foot); val main = Path(); val thin = Path()
    fun at(x: Number, y: Number) = Offset(box.left + x.toFloat() * s, box.top + y.toFloat() * s)
    fun Path.round(x: Number, y: Number, w: Number, h: Number, r: Number) { val a = at(x, y); addRoundRect(RoundRect(Rect(a, Size(w.toFloat() * s, h.toFloat() * s)), CornerRadius(r.toFloat() * s))) }
    fun Path.line(x1: Number, y1: Number, x2: Number, y2: Number) { val a = at(x1, y1); val b = at(x2, y2); moveTo(a.x, a.y); lineTo(b.x, b.y) }
    val w = box.width / s; val h = box.height / s; var word: Offset? = null; var hole: Rect? = null
    when (ref.id) {
        "coin" -> { main.addOval(box); thin.addOval(box.deflate(0.25f * s)); word = box.center }
        "card" -> { main.round(0, 0, w, h, 0.36); thin.round(0.9, 1.5, 1.25, 0.95, 0.16); for (x in listOf(0.9, 2.8, 4.7, 6.6)) thin.line(x, 3.55, x + 1.3, 3.55) }
        "phone" -> { main.round(0, 0, w, h, 1.05); thin.round(0.36, 0.36, w - 0.72, h - 0.72, 0.75); hole = Rect(at(2.7, 0.8), Size(1.8f * s, 0.46f * s)) }
        "a4" -> { listOf(at(0, 0), at(17, 0), at(21, 4), at(21, 29.7), at(0, 29.7)).forEachIndexed { i, p -> if (i == 0) main.moveTo(p.x, p.y) else main.lineTo(p.x, p.y) }; main.close(); thin.line(17, 0, 17, 4); thin.lineTo(at(21, 4).x, at(21, 4).y); for ((y, x) in listOf(8 to 16, 11 to 18, 14 to 18, 17 to 13)) thin.line(3, y, x, y) }
        else -> { main.addOval(Rect(at(12, 1), Size(22 * s, 22 * s))); main.round(8, 28, 30, 70, 9); for (x in listOf(11, 24)) main.round(x, 96, 11, 64, 5) }
    }
    drawPath(main, Paper.copy(alpha = 0.75f), style = Fill); drawPath(main, Ink, style = Stroke(1.4.dp.toPx())); drawPath(thin, Ink.copy(alpha = 0.45f), style = Stroke(1.dp.toPx()))
    hole?.let { drawRoundRect(Ink, it.topLeft, it.size, CornerRadius(it.height / 2)) }
    word?.let { val t = pen.measure("10", tTiny.bold.sized(max(8f, 1.1f * g.scale).sp)); drawText(t, Ink, Offset(it.x - t.size.width / 2f, it.y - t.size.height / 2f)) }
    val right = min(size.width - 8.dp.toPx(), max((g.rx + g.rw).dp.toPx(), 90.dp.toPx())); val a = pen.measure(ref.name, tTiny.semi); val b = pen.measure(ref.note, tTiny.sized(11.sp))
    drawText(a, Ink, Offset(right - a.size.width, foot + 14.dp.toPx() - a.size.height / 2f)); drawText(b, Ink2, Offset(right - b.size.width, foot + 30.dp.toPx() - b.size.height / 2f))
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
        T(d.scale, slim(12), mod = Modifier.align(Alignment.TopEnd).padding(10.dp).background(Shelf, RoundedCornerShape(10.dp)).padding(horizontal = 9.dp, vertical = 3.dp), max = 1)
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

package tw.zoare.mall

import androidx.compose.animation.core.*
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.*
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

// 店面的零件：招牌、封面圖案、剪下來貼上去的商品照、描邊的字、正字記號、手寫的 +1。長相跟 iPhone 版（Mall/StoreParts.swift）同一套。
// 尺寸都是 390 寬的店面上的大小；縮圖是整家店縮小了排，不另外排

/** 每個字型本來的行高（字型檔裡寫的）。店面上一段一段的字照這個排，跟 iPhone 上一樣鬆 */
private val ROWS = mapOf("ming" to 1.437, "hei" to 1.18, "kai" to 1.317, "retro" to 1.18, "round" to 1.12, "fat" to 1.349, "slim" to 1.088, "tall" to 1.088)
/** 店面上的字。more＝行跟行之間再多幾點 */
fun cut(id: String, size: Number, more: Number = 0) = cutOf(id, size).loose((ROWS[id] ?: 1.2) + more.toDouble() / size.toDouble())
/** 小標、交期、頁尾：一律清楚的黑體 */
fun plain(size: Number, weight: FontWeight = FontWeight.Bold, more: Number = 0) = tWord.sized(size.toFloat().sp).copy(fontWeight = weight).loose(1.38 + more.toDouble() / size.toDouble())

/** 這家店穿的那一套：顏色和字。五種樣子哪裡不一樣，大部分從這裡查 */
@Immutable class Skin(s: Store) {
    val id = s.id; val sign = s.sign
    private val cute = id == "cute"; private val menu = id == "menu"; private val mini = id == "mini"; private val market = id == "market"
    val c = hex(s.ink.c); val cInk = hex(s.ink.cInk); val c2 = hex(s.ink.c2); val c2Ink = hex(s.ink.c2Ink); val c2W = hex(s.ink.c2W); val cT = hex(s.ink.cT)
    val pale = hex(s.ink.pale); val board = hex(s.ink.board); val pop = hex(s.ink.pop); val chalk = hex(s.ink.chalk)
    val bg = if (menu) board else Paper
    val ink = if (cute) cInk else if (menu) CREAM else Ink
    val ink2 = if (cute) cInk else if (menu) hex("#e2ded3") else Ink3
    val big = if (cute) c2 else if (menu) chalk else if (mini) Ink else c2W
    val line = if (cute) cInk else if (menu) CREAM.copy(alpha = 0.55f) else if (market) Ink else Ink.copy(alpha = if (mini) 0.14f else 0.5f)
    val slip = if (mini) MIST else if (menu) Color.Transparent else Paper
    val slipInk = if (menu) CREAM else Ink
    val fill = if (menu) chalk else Ink
    val fillInk = if (menu) board else Paper
    val pad = if (cute) 13.dp else if (mini) 20.dp else if (market) 12.dp else 16.dp
    val title = if (cute) 40 else if (id == "mag") 42 else if (market) 23 else if (mini) 22 else 34
    /** 從店裡打開的面板的底色 */
    val sheet = if (cute) c else bg
    fun of(vararg ids: String) = id in ids
    /** 內文：小誌是圓手寫，黑板是楷書，其他用手機本來的字 */
    fun word(size: Number, weight: FontWeight = FontWeight.Medium, more: Number = 0): TextStyle = if (cute) cut("round", size, more) else if (menu) cut("kai", size, more) else plain(size, weight, more)
    /** 面板裡的選項：款式、取貨方式 */
    fun pick() = when (id) { "mag" -> cut("ming", 19); "menu" -> cut("kai", 17); "market" -> plain(15, FontWeight.ExtraBold); else -> word(15, FontWeight.Bold) }
    companion object { val CREAM = hex("#f7f3e9"); val MIST = hex("#f4f4f3"); val OFF = hex("#dcd8cf"); val OFFINK = hex("#4a4540") }
}

/** 一行字排成固定的高度（這些字型本來的行高比設計的大很多，照原本的排會散開）；放不下也不縮、不換行 */
fun Modifier.row(height: Dp) = layout { m, _ -> val p = m.measure(Constraints()); val h = height.roundToPx(); layout(p.width, h) { p.place(0, (h - p.height) / 2) } }
/** 換一種顏色看：沒貨的變灰、白底的照片跟灰底融在一起 */
private fun Modifier.through(filter: ColorFilter, alpha: Float = 1f) = drawWithContent { drawIntoCanvas { c -> c.saveLayer(Rect(Offset.Zero, size), Paint().apply { colorFilter = filter; this.alpha = alpha }); drawContent(); c.restore() } }
/** 關掉的、還沒選到的：灰灰淡淡的。gray＝多灰（1 是全灰） */
fun Modifier.faint(on: Boolean, alpha: Float = 0.7f, gray: Float = 1f) = if (on) through(ColorFilter.colorMatrix(ColorMatrix().apply { setToSaturation(1 - gray) }), alpha) else this
/** 沒貨、休息中的商品 */
fun Modifier.faded(on: Boolean) = faint(on, 0.55f)
/** 貼在紙上的東西旁邊那一圈軟軟的影子（方的、圓的） */
fun Modifier.lifted(shape: Shape = RectangleShape, dark: Float = 0.4f) = drawWithCache {
    val o = shape.createOutline(size, layoutDirection, this); val w = 1.dp.toPx()
    onDrawBehind { translate(0f, w) { for ((k, a) in SOFT) drawOutline(o, Ink.copy(alpha = a * dark), style = Stroke(w * k, join = StrokeJoin.Round)) } }
}
private val SOFT = listOf(5f to 0.12f, 3.4f to 0.18f, 1.8f to 0.3f)

/** 描邊的字：底下墊一層往外胖一圈的同樣的字。wide＝往外描多寬 */
@Composable fun Edged(text: String, style: TextStyle, ink: Color, edge: Color?, wide: Dp = 3.5.dp, mod: Modifier = Modifier) = Box(mod) {
    val fat = with(LocalDensity.current) { wide.toPx() * 2 }
    if (edge != null) BasicText(text, Modifier.clearAndSetSemantics {}, style.copy(color = edge, drawStyle = Stroke(fat, join = StrokeJoin.Round, cap = StrokeCap.Round)))
    BasicText(text, style = style.copy(color = ink))
}

/** 店名：一行一行，字大到剛好貼滿。一進店由左到右印上去 */
@Composable fun SignName(s: Store, sk: Skin, tall: Float = 1f, track: Double? = null, color: Color? = null, edge: Color? = null, wide: Dp = 3.5.dp, align: Alignment.Horizontal = Alignment.Start, live: Boolean = false, mod: Modifier = Modifier) {
    val gap = track ?: if (s.sign == "ming" || s.sign == "hei") -0.02 else if (s.sign == "retro") -0.035 else 0.0; val fs = s.fs.toFloat(); val still = LocalStill.current || !live
    Column(mod.clearAndSetSemantics { contentDescription = s.name; heading() }, horizontalAlignment = align) {
        s.rows.forEachIndexed { i, r ->
            val print = remember(i, r) { Animatable(if (still) 1f else 0f) }; if (!still) LaunchedEffect(i, r) { print.animateTo(1f, tween(550, i * 110 + 90, CubicBezierEasing(0.62f, 0.02f, 0.2f, 1f))) }
            Edged(r, cutOf(s.sign, fs).copy(letterSpacing = (fs * gap).sp), color ?: sk.big, edge, wide, Modifier.drawWithContent {
                if (print.value >= 1f) drawContent() else { val out = fs.dp.toPx() * 0.4f; clipRect(-out, -out, -out + (size.width + out * 2) * print.value, size.height + out) { this@drawWithContent.drawContent() } }
            }.row((fs * tall).dp))
        }
    }
}

/** 招牌的外框：圓形、圓角、拱門自己畫，花朵、星芒、票券用大腦給的路徑（邊角磨圓一點） */
@Composable private fun Modifier.rimmed(mark: Mono): Modifier {
    val rim = mark.rim; if (rim == null || rim.box.size != 4 || rim.box[2] <= 0 || rim.box[3] <= 0) return clip(when (mark.shape) { "soft" -> RoundedCornerShape(24); "arch" -> RoundedCornerShape(topStartPercent = 50, topEndPercent = 50); else -> CircleShape })
    val path = remember(rim.d) { pathOf(rim.d) }
    return drawWithContent {
        val all = Rect(Offset.Zero, size); val (x, y, w, h) = rim.box.map { it.toFloat() }
        drawIntoCanvas { c ->
            c.saveLayer(all, Paint()); drawContent(); c.saveLayer(all, Paint().apply { blendMode = BlendMode.DstIn })
            withTransform({ scale(size.width / w, size.height / h, Offset.Zero); translate(-x, -y) }) { drawPath(path, Color.Black); if (rim.round > 0) drawPath(path, Color.Black, style = Stroke(rim.round.toFloat(), join = StrokeJoin.Round)) }
            c.restore(); c.restore()
        }
    }
}
@Composable fun StoreLogo(mark: Mono, side: Dp = 72.dp, mod: Modifier = Modifier) = Box(mod.size(side).rimmed(mark).clearAndSetSemantics {}, Alignment.Center) {
    val p = mark.photo
    if (p != null) Pic(Shot(p, false, 1.0, "pink"), side, shadow = false, fill = true, mod = Modifier.fillMaxSize())
    else { Box(Modifier.fillMaxSize().background(hex(mark.fill))); BasicText(mark.text, Modifier.row(side), cutOf(mark.sign, side.value * if (mark.text.length > 1) 0.36f else 0.58f).copy(color = hex(mark.ink))) }
}

/** 大腦畫的圖案照著描：畫布 w×h，放大到填滿、置中 */
@Composable fun ArtView(art: List<ArtPen>, w: Float, h: Float, mod: Modifier = Modifier) = Canvas(mod.clipToBounds().clearAndSetSemantics {}) {
    val k = max(size.width / w, size.height / h); withTransform({ translate((size.width - w * k) / 2, (size.height - h * k) / 2); scale(k, k, Offset.Zero) }) { for (p in art) pen(p) }
}
/** 特賣傳單的放射線：從底下中間往上散開，6 度一條 */
@Composable fun Rays(color: Color, mod: Modifier) = Canvas(mod.clipToBounds()) {
    val c = Offset(size.width / 2, size.height * 1.18f); val far = size.width + size.height * 2; val p = Path()
    for (i in 0 until 30) { val a = i * PI / 15 - PI / 2; val b = a + PI / 30; p.moveTo(c.x, c.y); for (t in listOf(a, b)) p.lineTo(c.x + cos(t).toFloat() * far, c.y + sin(t).toFloat() * far); p.close() }
    drawPath(p, color)
}
/** 封面：自己的照片，或用他選的顏色印的圖案 */
@Composable fun StoreCover(s: Store, sk: Skin, mod: Modifier = Modifier) = Box(mod.clipToBounds().clearAndSetSemantics {}) {
    val p = s.cover.photo; val all = Modifier.fillMaxSize()
    if (p != null) Pic(Shot(p, false, 1.5, "pink"), 390.dp, shadow = false, fill = true, mod = all) else if (s.id == "market" && s.cover.id == "block") Rays(sk.cT, all) else ArtView(s.cover.art, 400f, 240f, all)
}

/** 手剪的白邊：路徑的畫布跟照片同一個比例，放在同一個位置；旁邊一圈軟軟的影子 */
@Composable fun CutEdge(edge: Goods.Edge, mod: Modifier = Modifier) { val path = remember(edge.d) { pathOf(edge.d) }; Canvas(mod) {
    val w = max(1f, edge.w.toFloat()); val h = max(1f, edge.h.toFloat()); val k = min(size.width / w, size.height / h); val u = 1.dp.toPx() / k
    withTransform({ translate((size.width - w * k) / 2, (size.height - h * k) / 2); scale(k, k, Offset.Zero) }) { translate(0f, u) { for ((x, a) in SOFT) drawPath(path, Ink.copy(alpha = a * 0.4f), style = Stroke(u * x, join = StrokeJoin.Round)) }; drawPath(path, Paper) }
} }

private val TALLY = listOf("M6 8C15 7 26 7 35 6", "M21 7C20.5 16 21 25 20.5 34", "M21 20C25 20 29 19.5 33 19", "M10 18C10.5 24 10 29 10 34", "M3 35C14 34 28 34.5 38 33")
/** 「正」字記數：喊一個畫一筆，五筆一個字 */
@Composable fun TallyMark(n: Int, side: Dp = 20.dp, color: Color = Ink, most: Int = 3) = Row(Modifier.clearAndSetSemantics {}, Arrangement.spacedBy(3.dp)) {
    for (i in 0 until min(most, (n + 4) / 5)) Canvas(Modifier.size(side)) { scale(size.width / 41, size.height / 41, Offset.Zero) { TALLY.forEachIndexed { j, d -> drawPath(pathOf(d), color.copy(alpha = color.alpha * if (i * 5 + j < n) 1f else 0.18f), style = Stroke(4f, cap = StrokeCap.Round)) } } }
}
private val PLUS = listOf("M4 24.5C10 24 17 23.4 23 23", "M13.5 13.5L14 34", "M35 14.5C39 13 42 9.5 43.5 6L43 40")
/** 手寫的 +1 */
@Composable fun PlusOne(wide: Dp = 34.dp, color: Color = Ink) = Canvas(Modifier.size(wide, wide * 46 / 56).clearAndSetSemantics {}) { scale(size.width / 56, size.width / 56, Offset.Zero) { for (d in PLUS) drawPath(pathOf(d), color, style = Stroke(5f, cap = StrokeCap.Round, join = StrokeJoin.Round)) } }
/** 雜誌封面右下角的條碼 */
@Composable fun BarCode(code: Store.Code) = Column(Modifier.background(Paper).padding(start = 7.dp, top = 6.dp, end = 7.dp, bottom = 3.dp).clearAndSetSemantics {}, horizontalAlignment = Alignment.CenterHorizontally) {
    Canvas(Modifier.size(94.dp, 30.dp)) { for (b in code.bars) if (b.size == 2) drawRect(Ink, Offset(b[0].toFloat().dp.toPx(), 0f), Size(b[1].toFloat().dp.toPx(), size.height)) }
    BasicText(code.text, Modifier.row(16.dp), cutOf("slim", 12).copy(color = Ink))
}
/** 店面的價格：NT$ 小小的在左上角，數字又高又瘦（fat＝選物店用雜誌數字） */
@Composable fun StorePrice(n: Int, size: Number, fat: Boolean = false, ink: Color = Ink, edge: Color? = null, wide: Dp = 3.5.dp, mod: Modifier = Modifier) {
    val s = size.toFloat(); val sign = max(12f, s * 0.19f)
    Row(mod.clearAndSetSemantics { contentDescription = nt(n) }, Arrangement.spacedBy((sign * 0.16f).dp), Alignment.Top) {
        Edged("NT$", cutOf(if (fat) "slim" else "tall", sign), ink, edge, wide * 0.7f, Modifier.row(sign.dp))
        Edged(comma(n), cutOf(if (fat) "fat" else "tall", s).copy(letterSpacing = (if (fat) 0f else s * -0.01f).sp), ink, edge, wide, Modifier.row((s * if (fat) 1f else 0.84f).dp))
    }
}
/** 圓點排成的一條線（黑板菜單：品名 …… 價錢） */
@Composable fun Dotted(color: Color, mod: Modifier = Modifier) = Canvas(mod.height(2.dp).clearAndSetSemantics {}) { val w = 2.dp.toPx(); drawLine(color, Offset(w / 2, w / 2), Offset(size.width, w / 2), w, StrokeCap.Round, PathEffect.dashPathEffect(floatArrayOf(0.1f, 5.dp.toPx()))) }
/** 一條線：小誌是虛線，其他是實線 */
@Composable fun Rule(sk: Skin, thick: Dp = 1.5.dp, color: Color? = null, mod: Modifier = Modifier) = Canvas(mod.fillMaxWidth().height(thick)) {
    val ink = color ?: sk.line; if (sk.id == "cute") drawLine(ink, Offset(0f, size.height / 2), Offset(size.width, size.height / 2), size.height, pathEffect = PathEffect.dashPathEffect(floatArrayOf(5.dp.toPx(), 4.dp.toPx()))) else drawRect(ink)
}
/** 上面或下面畫一條線（不佔位置） */
fun Modifier.lineTop(color: Color, thick: Dp = 1.5.dp) = drawWithContent { drawContent(); drawRect(color, size = Size(size.width, thick.toPx())) }
fun Modifier.lineBottom(color: Color, thick: Dp = 1.5.dp) = drawWithContent { drawContent(); val t = thick.toPx(); drawRect(color, Offset(0f, size.height - t), Size(size.width, t)) }

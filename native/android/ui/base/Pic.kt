package tw.zoare.mall

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.CanvasDrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.layout
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.offset
import java.util.Base64
import kotlin.math.exp
import kotlin.math.roundToInt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import tw.zoare.mall.brain.json

val Shot.ratio: Float get() = if (r > 0.05 && r < 20) r.toFloat() else 1f

/** 圖片：app 裡帶的、網路上的、客人自己拍的（data:，太大的只給代號 pic:）、大腦畫的（art:）都從這裡拿。縮到剛好要用的大小才放進記憶體，用過的留著 */
class Pics(private val kit: Kit, private val own: suspend (String) -> String?) {
    private val most = 96L shl 20; private var used = 0L
    private val kept = object : LinkedHashMap<String, ImageBitmap>(64, 0.75f, true) {}
    @Synchronized fun ready(src: String, px: Int): ImageBitmap? = kept["$px|$src"]
    @Synchronized private fun keep(k: String, im: ImageBitmap) {
        kept.put(k, im)?.let { used -= size(it) }; used += size(im)
        val all = kept.entries.iterator(); while (used > most && all.hasNext()) { val e = all.next(); if (e.key == k) break; used -= size(e.value); all.remove() }
    }
    private fun size(im: ImageBitmap) = im.width * 4L * im.height
    /** 手機記憶體不夠了：畫面上正在用的還在，其他的放掉 */
    @Synchronized fun drop() { kept.clear(); used = 0 }
    /** 要畫這麼大，會用哪一個大小的圖（先拿好、之後畫的時候才是同一張） */
    fun fit(want: Int) = SIZES.firstOrNull { it >= want } ?: 1600
    /** 還有幾張正在拿（測試版拍照的時候等到 0 才拍） */
    val busy = java.util.concurrent.atomic.AtomicInteger()
    suspend fun load(src: String, px: Int): ImageBitmap? {
        ready(src, px)?.let { return it }
        if (src.isEmpty()) return null
        busy.incrementAndGet()
        val im = try { withContext(Dispatchers.IO) {
            val from = if (src.startsWith("pic:")) own(src).orEmpty() else src          // 代號：跟大腦拿真的那一張
            if (from.startsWith("art:")) draw(from, px) else bytes(from, from != src)?.let { try { kit.picture(it, px) } catch (_: Exception) { null } }
        } } finally { busy.decrementAndGet() }
        if (im != null) keep("$px|$src", im)
        return im
    }
    /** 去了背的商品在地上的影子：先縮得很小、暈開一次放著，畫的時候放大就是軟軟的影子（每一格都現算的話，便宜的手機會卡） */
    fun shade(src: String, im: ImageBitmap): ImageBitmap = ready("shade|$src", 0) ?: run {
        val k = 56f / maxOf(im.width, im.height); val w = maxOf(1, (im.width * k).toInt()); val h = maxOf(1, (im.height * k).toInt()); val all = IntOffset.Zero
        val tiny = ImageBitmap(w, h); Canvas(tiny).drawImageRect(im, all, IntSize(im.width, im.height), all, IntSize(w, h), Paint().apply { filterQuality = FilterQuality.High; colorFilter = ColorFilter.tint(Ink) })
        val out = ImageBitmap(w + EDGE * 2, h + EDGE * 2); val c = Canvas(out); val at = -2..2; val sum = at.sumOf { x -> at.sumOf { y -> bell(x, y) } }
        for (x in at) for (y in at) c.drawImage(tiny, Offset(EDGE + x * 1.3f, EDGE + y * 1.3f), Paint().apply { alpha = (bell(x, y) / sum).toFloat(); blendMode = BlendMode.Plus; filterQuality = FilterQuality.Low })
        keep("0|shade|$src", out); out
    }
    private fun bell(x: Int, y: Int) = exp(-(x * x + y * y) / 2.6)
    /** quiet＝客人附給老闆看的照片：網址裡有鑰匙，拿過就算了，不留在手機裡 */
    private suspend fun bytes(src: String, quiet: Boolean): ByteArray? = when {
        src.isEmpty() || src.startsWith("pic:") -> null
        src.startsWith("data:") -> try { Base64.getDecoder().decode(src.substringAfter(',')) } catch (_: IllegalArgumentException) { null }
        src.startsWith("https://") -> kit.web(src, quiet)
        src.startsWith("http") -> null
        else -> kit.asset(src)
    }
    /** 大腦畫的小圖（沒有照片的商品）：一筆一筆照著畫 */
    private fun draw(src: String, px: Int): ImageBitmap? {
        val a = try { json.decodeFromString<ArtSheet>(src.drop(4)) } catch (_: Exception) { return null }
        if (a.w <= 0 || a.h <= 0) return null
        val k = px / maxOf(a.w, a.h).toFloat(); val im = ImageBitmap(maxOf(1, (a.w * k).toInt()), maxOf(1, (a.h * k).toInt()))
        CanvasDrawScope().draw(Density(1f), LayoutDirection.Ltr, Canvas(im), Size(im.width.toFloat(), im.height.toFloat())) { scale(k, k, Offset.Zero) { for (p in a.list) pen(p) } }
        return im
    }
}
/** 大腦畫的一筆 */
fun androidx.compose.ui.graphics.drawscope.DrawScope.pen(p: ArtPen) {
    val line = pathOf(p.d); val o = (p.o ?: 1.0).toFloat()
    p.f?.let { drawPath(line, hex(it), o) }
    p.s?.let { drawPath(line, hex(it), o, Stroke((p.w ?: 1.0).toFloat(), cap = if (p.r == true) StrokeCap.Round else StrokeCap.Butt, join = if (p.r == true) StrokeJoin.Round else StrokeJoin.Miter)) }
}
val LocalPics = staticCompositionLocalOf<Pics> { error("沒有 Pics") }

/** 沒有照片、讀不到照片的時候放什麼。CARD：店裡的標誌，直接放在格子的底色上｜SHEET：標誌放在一張白紙上｜PAGE：寫「圖片準備中」（商品頁的大圖） */
enum class Miss { CARD, SHEET, PAGE }
/** 標誌四邊留多少（網頁版的 .is-miss）：格子寬度的 14% */
private fun Modifier.logoRim() = layout { m, c ->
    val e = (c.maxWidth * 0.14f).roundToInt(); val p = m.measure(c.offset(-e * 2, -e * 2)); layout(p.width + e * 2, p.height + e * 2) { p.place(e, e) }
}

/** 一張商品照。去了背的直接壓在底色上、有一點影子；沒去背的整張放，不切掉任何一邊。
 *  size：大概會畫多大（只決定要縮到多少，不決定排版）；fill＝沒去背的照片填滿格子（會切到邊）；low＝貼著格子的下緣站著；deep＝影子多深；gray＝黑白的（已經收單的）；
 *  wash＝放在格子裡、沒去背的照片：乘上格子的底色，白底就融進格子，看不到一塊白；curve＝照片自己的圓角；miss＝沒有照片的時候放什麼 */
@Composable fun Pic(shot: Shot, size: Dp = 200.dp, shadow: Boolean = true, fill: Boolean = false, low: Boolean = false, deep: Float = 0.17f, gray: Boolean = false, wash: Color? = null, mod: Modifier = Modifier, curve: Dp = 0.dp, miss: Miss = if (wash == null) Miss.SHEET else Miss.CARD) {
    val pics = LocalPics.current; val px = pics.fit(with(LocalDensity.current) { size.roundToPx() })
    var im by remember(shot.src, px) { mutableStateOf(pics.ready(shot.src, px)) }; var gone by remember(shot.src) { mutableStateOf(false) }; var failed by remember(shot.src) { mutableStateOf(false) }; val seen = remember(shot.src, px) { Animatable(if (im == null) 0f else 1f) }
    LaunchedEffect(shot.src, px) { if (im == null) {
        var got = pics.load(shot.src, px); val lost = got == null; if (lost && miss != Miss.PAGE) got = pics.load(shot.spare ?: LOGO, px)          // 讀不到：換備用的那一張
        gone = lost; im = got; failed = got == null; seen.animateTo(1f, tween(180))
    } }
    Box(mod.clearAndSetSemantics {}, if (low) Alignment.BottomCenter else Alignment.Center) {
        val one = im
        if (one != null && (shot.src == LOGO || gone && shot.spare == null)) Image(one, null, Modifier.fillMaxSize().then(if (miss == Miss.CARD) Modifier else Modifier.background(Paper)).logoRim().alpha(seen.value), contentScale = ContentScale.Fit, filterQuality = FilterQuality.Medium)
        else if (one != null) {
            val how = if (fill && !shot.cut) ContentScale.Crop else ContentScale.Fit
            val shade = if (shadow && shot.cut) remember(one) { pics.shade(shot.src, one) } else null
            Image(one, null, Modifier.fillMaxSize().then(if (shade == null) Modifier else Modifier.drawBehind {
                // 影子跟著照片真的畫到的地方（照片是整張放進格子，兩邊可能有空）
                val k = minOf(this.size.width / one.width, this.size.height / one.height); val w = one.width * k; val h = one.height * k; val e = maxOf(w, h) / 56f * EDGE
                drawImage(shade, IntOffset.Zero, IntSize(shade.width, shade.height), IntOffset(((this.size.width - w) / 2 - e + maxOf(w, h) * 0.012f).toInt(), ((this.size.height - h) / (if (low) 1 else 2) - e + maxOf(w, h) * 0.035f).toInt()), IntSize((w + e * 2).toInt(), (h + e * 2).toInt()), deep * seen.value, filterQuality = FilterQuality.Low)
            }).then(if (curve > 0.dp) Modifier.curved(one, curve) else Modifier).alpha(seen.value), alignment = if (low) Alignment.BottomCenter else Alignment.Center, contentScale = how, filterQuality = FilterQuality.Medium, colorFilter = remember(gray, wash, shot.cut) { tone(gray, wash?.takeIf { !shot.cut }) })
        } else if (failed) Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) { Ico("image", 22, Ink2); T("圖片準備中", tTiny, Ink2, max = 1) }
    }
}
private const val EDGE = 6
/** 圓角照著照片真的畫到的地方剪（照片整張放進格子，兩邊可能有空） */
private fun Modifier.curved(one: ImageBitmap, curve: Dp) = drawWithContent {
    val k = minOf(size.width / one.width, size.height / one.height); val w = one.width * k; val h = one.height * k; val r = curve.toPx(); val x = (size.width - w) / 2; val y = (size.height - h) / 2
    clipPath(Path().apply { addRoundRect(RoundRect(x, y, x + w, y + h, r, r)) }) { this@drawWithContent.drawContent() }
}
private fun tone(gray: Boolean, wash: Color?) = when {
    gray -> ColorFilter.colorMatrix(ColorMatrix().apply { setToSaturation(0f); if (wash != null) timesAssign(ColorMatrix().apply { setToScale(wash.red, wash.green, wash.blue, 1f) }) })
    wash != null -> ColorFilter.tint(wash, BlendMode.Multiply)
    else -> null
}
private val SIZES = listOf(160, 320, 480, 720, 1080, 1600)

/** 點進去的時候，照片從這裡長大成下一頁 */
@Composable fun Modifier.zoomFrom(id: String?): Modifier { val shell = LocalShell.current; return if (id == null) this else onGloballyPositioned { shell.spots[id] = it.boundsInRoot() } }

/** 商品格子：淡灰底、圓角，商品整個放進去。tall＝女裝：直的格子，照片放滿 */
@Composable fun Tile(shot: Shot, side: Dp = 170.dp, pad: Dp = 14.dp, round: Dp = Round.tile, fill: Color = Shelf, tall: Boolean = false, mod: Modifier = Modifier) =
    Box(mod.aspectRatio(if (tall) 0.74f else 1f).clip(RoundedCornerShape(round)).background(fill)) { Pic(shot, if (tall) side * 1.4f else side, fill = tall, wash = fill, mod = Modifier.fillMaxSize().padding(if (shot.cut) pad else 0.dp), miss = Miss.SHEET) }

/** 訂單、購物車裡的一樣：有照片放照片；會員方案、運費沒有照片，用一個字 */
@Composable fun MiniTile(mini: Mini, side: Dp = 56.dp, fill: Color = Shelf, round: Dp = Round.badge) = Box(Modifier.size(side).clip(RoundedCornerShape(round)).background(fill).clearAndSetSemantics {}, Alignment.Center) {
    if (mini.shot != null) Pic(mini.shot, side, shadow = false, wash = fill, mod = Modifier.fillMaxSize().padding(if (mini.shot.cut) side * 0.1f else 0.dp), miss = Miss.SHEET) else T(mini.word ?: "", ming(side.value * 0.42f), max = 1)
}
/** 一排小圖：最多 most 張，後面還有的一律寫 +N（跟一張一樣大）。room＝總共多寬，放不下就一起縮小；rest＝後面還有幾張（沒寫照給的張數算）。跟網頁版 js/shop/order.js 的 PhotoStack 同一個算法 */
@Composable fun MiniRow(minis: List<Mini>, side: Dp = 56.dp, most: Int = 4, fill: Color = Shelf, mod: Modifier = Modifier, room: Dp = Dp.Infinity, rest: Int? = null) {
    val more = rest ?: (minis.size - most).coerceAtLeast(0); val n = minOf(minis.size, most) + if (more > 0) 1 else 0
    val tall = if (n > 1 && room != Dp.Infinity) minOf(side.value, kotlin.math.floor((room.value - 6 * (n - 1)) / n)).dp else side
    H(6, mod) {
        for (m in minis.take(most)) MiniTile(m, tall, fill)
        if (more > 0) Box(Modifier.size(tall).background(fill, RoundedCornerShape(Round.badge)), Alignment.Center) { T("+$more", slim(tall.value * 0.3f)) }
    }
}
/** 商品站在進度條上：一樣高、底部對齊，排到放不下為止；右邊是湊到幾 %。大小跟網頁版 js/shop/pools.js 的 Standing 同一個算法。
 *  room＝商品那邊有多寬、tall＝商品最高多高、high＝整排多高、size＝百分比多大、bar＝進度條多粗、bare＝不寫幾 % */
@Composable fun Standing(shots: List<Shot>, pct: Int, room: Dp = 210.dp, tall: Dp = 54.dp, high: Dp = tall, size: Number = 30, bar: Dp = 8.dp, back: Color = Track, mod: Modifier = Modifier, bare: Boolean = false) = Column(mod.clearAndSetSemantics { }) {
    H(0, Modifier.fillMaxWidth().height(high), Alignment.Bottom) {
        var used = 0f
        for (s in shots) {
            val k = if (s.cut) s.r.toFloat() else 0.8f; val h = kotlin.math.round(minOf(tall.value, tall.value * 0.84f / k)); val w = kotlin.math.round(h * k); if (used + w > room.value && used > 0f) continue
            used += w + 8; Box(Modifier.padding(end = 8.dp).size(w.dp, h.dp)) { Pic(s, 74.dp, s.cut, low = true, mod = Modifier.fillMaxSize().then(if (s.cut) Modifier else Modifier.clip(RoundedCornerShape(8.dp)))) }
        }
        Spacer(Modifier.weight(1f))
        if (!bare) Row(Modifier.padding(bottom = 9.dp)) { Roll(pct, fat(size), mod = Modifier.alignByBaseline().digits(size)); T("%", fat(size.toFloat() * 0.62f), mod = Modifier.alignByBaseline().padding(start = 1.dp).digits(size.toFloat() * 0.62f)) }
    }
    Bar(pct, bar, back = back, least = 2)
}

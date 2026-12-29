package tw.zoare.mall

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.animation.core.withInfiniteAnimationFrameMillis
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.*
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import kotlin.math.roundToInt
import kotlin.random.Random
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

// 登入頁後面那一櫃貓。每一格睡著一隻，花色都不一樣，呼吸的時候一起一伏；點一隻、手指滑過去：抬頭看你，過一下又睡著。
// 沒人動的時候，偶爾有一隻自己醒來；按了登入：整櫃一起抬頭。位置、時間跟網頁版、iPhone 版一樣（app/js/shop/cats.js、CatWall.swift）。
// 登入頁不放商品照片：商品每週都在換，這一頁不用跟著換（老闆 12/26）。手機設定關掉動畫的人：不會自己動，點了一樣會抬頭。

/** 櫃子那張圖（410×1020）：第一格在 (16, 186)，一格 126，一排三格。前四排有「抬頭」的圖，再下面被登入那一塊蓋住；最後一排只露一點點，不用動 */
private object CatGrid { const val W = 410f; const val H = 1020f; const val X = 16f; const val Y = 186f; const val CELL = 126f; const val COLS = 3; const val ROWS = 6; const val UP = 4 }
private const val WALL = "media/cats/box.webp"; private const val MIST = "media/cats/box-soft.webp"

/** 櫃子在畫面上怎麼擺：寬的時候照寬、高的時候照高，永遠鋪滿。k＝圖上的 1 是幾個像素；x、y＝櫃子上的一個位置在畫面的哪裡 */
@Immutable class CatSpot(private val wide: Float, high: Float) {
    val k = maxOf(wide / 390, high / 985)
    fun x(x: Float) = wide / 2 + (x - 205) * k
    fun y(y: Float) = (y - 30) * k
}

/** 一隻：睡著的那張（邊邊淡掉，會呼吸），抬頭的疊在上面 */
@Stable private class OneCat(val n: Int) {
    var nap by mutableStateOf<ImageBitmap?>(null); var look by mutableStateOf<ImageBitmap?>(null); val up = Animatable(0f); var awake = false; var later: Job? = null
    val x = CatGrid.X + CatGrid.CELL * (n % CatGrid.COLS); val y = CatGrid.Y + CatGrid.CELL * (n / CatGrid.COLS)
}
/** 整櫃：誰醒著、誰要再睡 */
@Stable private class CatBox(private val scope: CoroutineScope) {
    val cats = List(CatGrid.ROWS * CatGrid.COLS, ::OneCat); var ready by mutableStateOf(false); private var last: OneCat? = null; private var pet: OneCat? = null; private var wave = false
    private fun show(c: OneCat, up: Boolean) { if (c.awake == up) return; c.awake = up; scope.launch { c.up.animateTo(if (up) 1f else 0f, tween(if (up) 160 else 420)) } }
    /** 叫醒一隻：抬頭看你，過一下又睡著 */
    fun wake(c: OneCat, ms: Long) { if (c.look == null || wave) return; c.later?.cancel(); show(c, true); c.later = scope.launch { delay(ms); show(c, false) } }
    /** 按了登入：整櫃一起抬頭，從按鈕那邊往上傳。沒去成就再睡 */
    fun all(on: Boolean, still: Boolean) { if (on == wave) return; wave = on; cats.reversed().forEachIndexed { i, c -> c.later?.cancel(); if (on) c.later = scope.launch { if (!still) delay(i * 26L); show(c, true) } else show(c, false) } }
    /** 沒人動的時候，偶爾一隻自己醒來（只挑看得到的，不連續同一隻） */
    fun dream(seen: (OneCat) -> Boolean) { val c = cats.filter { it.look != null && !it.awake && it !== last && seen(it) }.randomOrNull() ?: return; last = c; wake(c, Random.nextLong(1500, 2400)) }
    /** 手指碰到、滑到的那一隻。回傳 true＝真的叫醒了一隻 */
    fun stroke(p: Offset, spot: CatSpot, ms: Long): Boolean {
        val x = ((p.x - spot.x(CatGrid.X)) / (CatGrid.CELL * spot.k)); val y = ((p.y - spot.y(CatGrid.Y)) / (CatGrid.CELL * spot.k)); if (x < 0 || y < 0 || x >= CatGrid.COLS || y >= CatGrid.ROWS) return false
        val c = cats[y.toInt() * CatGrid.COLS + x.toInt()]; if (c === pet || wave) return false; pet = c; wake(c, ms); return c.look != null
    }
    fun leave() { pet = null }
}

/** 那一櫃貓，鋪滿整個畫面。top＝登入那一塊的上緣（自己醒來的只挑在它上面的）；fresh＝剛打開 app，紙套抽開之後中間那隻先醒 */
@Composable fun CatWall(spot: CatSpot, top: () -> Float, wave: Boolean, fresh: Boolean) {
    val pics = LocalPics.current; val still = LocalStill.current; val scope = rememberCoroutineScope(); val box = remember { CatBox(scope) }; val feel = buzz()
    val px = if (spot.k * CatGrid.H > 2100) 3060 else 2040; val board = produceState(pics.ready(WALL, px), px) { value = pics.load(WALL, px) }.value
    // 櫃子先出來，抬頭的那幾張後面慢慢拿
    LaunchedEffect(board) {
        if (board == null) return@LaunchedEffect
        val naps = withContext(Dispatchers.Default) { box.cats.map { napOf(board, it) } }; box.cats.forEachIndexed { i, c -> c.nap = naps[i] }
        for (c in box.cats.take(CatGrid.UP * CatGrid.COLS)) c.look = pics.load("media/cats/up-${c.n / CatGrid.COLS}${c.n % CatGrid.COLS}.webp", 402)?.let { withContext(Dispatchers.Default) { lookOf(it) } }
        box.ready = true
    }
    LaunchedEffect(wave) { box.all(wave, still) }
    LaunchedEffect(box.ready, still) {
        if (!box.ready || still) return@LaunchedEffect
        if (fresh) { delay(700); box.wake(box.cats[4], 1900) }
        while (true) { delay(Random.nextLong(2000, 3900)); box.dream { spot.y(it.y + CatGrid.CELL / 2) < top() } }
    }
    Spacer(Modifier.fillMaxSize().clearAndSetSemantics {}.pointerInput(spot) {
        awaitEachGesture {
            val d = awaitFirstDown(requireUnconsumed = false); fun touch(p: Offset, ms: Long) { if (p.y < top() && box.stroke(p, spot, ms)) feel(HapticFeedbackType.SegmentTick) }
            touch(d.position, 2300); while (true) { val c = awaitPointerEvent().changes.firstOrNull { it.id == d.id } ?: break; if (!c.pressed) break; touch(c.position, 1900) }; box.leave()
        }
    }.drawBehind { if (board != null) translate(spot.x(0f), spot.y(0f)) { print(board, CatGrid.W * spot.k) } })
    // 呼吸很慢，一秒畫三十次就夠順，手機比較不會熱。畫在自己的一層：動的時候不用連整個櫃子一起重畫
    var now by remember { mutableLongStateOf(0L) }; if (!still) LaunchedEffect(Unit) { while (true) withInfiniteAnimationFrameMillis { if (it - now >= 30) now = it } }
    Spacer(Modifier.fillMaxSize().graphicsLayer {}.drawBehind {
        val t = now
        for (c in box.cats) {
            val b = if (still) 0f else breath(c.n, t); val up = c.up.value; val y = spot.y(c.y); if ((b == 0f && up == 0f) || y > size.height) continue
            withTransform({ translate(spot.x(c.x), y); scale(spot.k, spot.k, Offset.Zero); clipRect(0f, 0f, CatGrid.CELL, CatGrid.CELL) }) {
                val nap = c.nap; if (nap != null && b > 0f) withTransform({ translate(0f, -0.4f * b); scale(1 + 0.022f * b, 1 + 0.022f * b, Offset(CatGrid.CELL / 2, CatGrid.CELL / 2)) }) { print(nap, CatGrid.CELL) }
                val look = c.look; if (look != null && up > 0f) translate(-3f, -4f) { print(look, 134f, up) }
            }
        }
    })
}
/** 吸氣到哪了（0～1）：慢慢鼓起來、停一下、慢慢消。每一隻快慢不一樣、起點也不一樣 */
private fun breath(n: Int, now: Long): Float {
    val long = 3600 + (n * 7) % 5 * 340; val p = ((now + (n * 1370) % 4000) % long) / long.toFloat(); val t = if (p < 0.42f) p / 0.42f else if (p < 0.58f) 1f else (1 - p) / 0.42f
    return t * t * (3 - 2 * t)
}
/** 照寬度印一張圖 */
private fun DrawScope.print(im: ImageBitmap, wide: Float, alpha: Float = 1f, blend: BlendMode = BlendMode.SrcOver) = scale(wide / im.width, wide / im.width, Offset.Zero) { drawImage(im, alpha = alpha, blendMode = blend) }

/** 從整張圖切出一格，邊邊淡掉：放大一點點的時候看不出接縫 */
private fun napOf(whole: ImageBitmap, c: OneCat): ImageBitmap {
    val s = whole.width / CatGrid.W; val side = (CatGrid.CELL * s).roundToInt(); val half = side / 2f
    return faded(whole, IntOffset((c.x * s).roundToInt(), (c.y * s).roundToInt()), side, Brush.radialGradient(0f to Color.Black, 0.74f to Color.Black, 0.97f to Color.Transparent, center = Offset(half, half), radius = half))
}
/** 抬頭的那張：左右兩邊淡掉，跟櫃子接起來 */
private fun lookOf(im: ImageBitmap) = faded(im, IntOffset.Zero, im.width, Brush.horizontalGradient(2f / 134 to Color.Transparent, 9f / 134 to Color.Black, 125f / 134 to Color.Black, 132f / 134 to Color.Transparent, startX = 0f, endX = im.width.toFloat()))
private fun faded(im: ImageBitmap, from: IntOffset, side: Int, mask: Brush): ImageBitmap {
    val out = ImageBitmap(side, side); val c = Canvas(out); val all = Size(side.toFloat(), side.toFloat()); val cut = IntSize(side, side)
    c.drawImageRect(im, from, cut, IntOffset.Zero, cut, Paint()); c.drawRect(Rect(Offset.Zero, all), Paint().apply { mask.applyTo(all, this, 1f); blendMode = BlendMode.DstIn }); return out
}

/** 櫃子上面的標誌：像印在木板上，木紋會透出來 */
@Composable fun CatSign(spot: CatSpot) {
    val pics = LocalPics.current; val im = produceState(pics.ready(LOGO, 720)) { if (value == null) value = pics.load(LOGO, 720) }.value; val w = 172 * spot.k
    with(LocalDensity.current) { Spacer(Modifier.offset { IntOffset(spot.x(119f).roundToInt(), spot.y(88f).roundToInt()) }.size(w.toDp(), (w * 123 / 357).toDp()).semantics { heading(); contentDescription = "ZOARÉ 日本 IP 商品批發" }.drawBehind { if (im != null) print(im, size.width, blend = BlendMode.Multiply) }) }
}

/** 登入那一塊的玻璃：後面的櫃子先暈開好一張，對準同一個位置鋪進來，再蓋一層奶白。不用每一格現算，便宜的手機也順，舊的安卓也看得到玻璃。at＝這一塊在畫面的哪裡 */
fun Modifier.catGlass(shape: Shape, spot: CatSpot, at: () -> Offset): Modifier = composed {
    val pics = LocalPics.current; val mist = produceState(pics.ready(MIST, 510)) { if (value == null) value = pics.load(MIST, 510) }.value; val edge = hex("#462c14").copy(alpha = 0.3f); val milk = hex("#fffcf8")
    shadow(14.dp, shape, ambientColor = edge, spotColor = edge).drawBehind {
        val line = Path().apply { addOutline(shape.createOutline(size, layoutDirection, this@drawBehind)) }
        clipPath(line) {
            drawRect(hex("#e9dcc8")); if (mist != null) translate(spot.x(0f) - at().x, spot.y(0f) - at().y) { print(mist, CatGrid.W * spot.k) }
            drawRect(Brush.verticalGradient(listOf(milk.copy(alpha = 0.72f), milk.copy(alpha = 0.6f))))
        }
        // 上緣亮、下緣淡淡一條：看得出是一片玻璃
        drawPath(line, Brush.verticalGradient(listOf(Color.White.copy(alpha = 0.95f), Color.White.copy(alpha = 0.3f), Color.White.copy(alpha = 0.5f))), style = Stroke(1.2.dp.toPx()))
    }
}

/** 打開 app 的那一下，外面那一層紙套：上面有一點影子，往下抽開的時候看得出是蓋在外面的 */
fun Modifier.sleeve(): Modifier = composed {
    val pics = LocalPics.current; val paper = produceState(pics.ready(SLEEVE, 1920)) { if (value == null) value = pics.load(SLEEVE, 1920) }.value; val logo = produceState(pics.ready(LOGO, 720)) { if (value == null) value = pics.load(LOGO, 720) }.value
    drawBehind {
        val h = 14.dp.toPx(); val dark = hex("#462c14"); drawRect(Brush.verticalGradient(listOf(dark.copy(alpha = 0f), dark.copy(alpha = 0.34f)), -h, 0f), Offset(0f, -h), Size(size.width, h))
        drawRect(LAUNCH); if (paper != null) { val w = maxOf(size.width, size.height * paper.width / paper.height); clipRect { translate((size.width - w) / 2, 0f) { print(paper, w) } } }
        if (logo != null) { val w = LAUNCH_LOGO.toPx(); translate((size.width - w) / 2, (size.height - w * logo.height / logo.width) / 2) { print(logo, w, blend = BlendMode.Multiply) } }
    }
}
private const val SLEEVE = "media/cats/sleeve.webp"
/** 跟系統的開機畫面（values/colors.xml、drawable/launch_logo）同一個顏色、標誌一樣大、在同一個地方，接得起來 */
private val LAUNCH = hex("#e5d8c5"); private val LAUNCH_LOGO = 176.dp
/** 第一個畫面要用的：app 一打開就先拿，畫出來的時候已經在手上，標誌不會閃一下 */
suspend fun Pics.early() { load(LOGO, 720); load(SLEEVE, 1920) }

package tw.zoare.mall

import androidx.compose.animation.*
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.changedToUp
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.*
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import kotlin.math.roundToInt
import tw.zoare.mall.brain.BrainFault
import tw.zoare.mall.brain.argsOf

/** 一格顏色：a、b 一樣就是一整塊，不一樣就斜斜地各印一半 */
@Immutable class Cell(val id: String, val name: String, val a: String, val b: String, val ink: String)
fun cells(list: List<Theme.Choice>) = list.map { Cell(it.id, it.name, it.bg, it.bg, it.ink) }
@Serializable @Immutable private data class Tint(val name: String, val bg: String, val ink: String, val feels: List<Feel>) { @Serializable @Immutable data class Feel(val id: String, val name: String, val track: List<String>) }
/** 「c:210:vivid」＝自己調的（色相、感覺），跟 app/js/data/palette.js 的 customColor 一樣 */
private fun own(id: String): Pair<Int, String>? { val p = id.split(":"); val h = p.getOrNull(1)?.toIntOrNull(); return if (p.size == 3 && p[0] == "c" && h != null) h to p[2] else null }
/** 一直滑的時候不要每一格都換：隔一小段才換一次，放手的那一下一定算 */
private class Pace(val scope: CoroutineScope) {
    private var at = 0L; private var next: Job? = null
    fun send(end: Boolean, run: () -> Unit) { next?.cancel(); val now = System.currentTimeMillis(); if (end || now - at > 120) { at = now; run() } else next = scope.launch { delay(120); at = System.currentTimeMillis(); run() } }
}

/** 選顏色：一排現成的，最後一格自己調（左右拉顏色、選感覺） */
@Composable fun ColorPick(list: List<Cell>, at: String, mode: String = "light", pick: (String) -> Unit) {
    val shell = LocalShell.current; val scope = rememberCoroutineScope(); val pace = remember { Pace(scope) }; var tint by remember { mutableStateOf<Tint?>(null) }; var hue by remember { mutableIntStateOf(265) }; var feel by remember { mutableStateOf("vivid") }; var sliding by remember { mutableStateOf(false) }
    val mine = own(at); val name = if (mine != null) tint?.name ?: "自己調的" else list.firstOrNull { it.id == at }?.name ?: ""; if (!sliding) Tick(at)
    LaunchedEffect(at) { if (!sliding && mine != null) { hue = mine.first; feel = mine.second }; if (mine != null || tint == null) try { tint = shell.brain.view<Tint>("tint", argsOf("id" to at, "mode" to mode)) } catch (_: BrainFault) {} }
    V(14, Modifier.fillMaxWidth()) {
        T(rich("現在是 **$name**"), tNote, Ink2)
        Even(6, 10.dp, 14.dp) {
            for (c in list) PickCell(c.name, c.id == at, c.ink, art = { Halves(c.a, c.b) }) { pick(c.id) }
            PickCell("自己調", mine != null, if (mine != null) tint?.ink ?: "#14110f" else "#14110f", art = { val t = tint; if (mine != null && t != null) Box(Modifier.fillMaxSize().background(hex(t.bg))) else Row { for (s in STRIPES) Box(Modifier.weight(1f).fillMaxHeight().background(hex(s))) } }) { pick("c:$hue:$feel") }
        }
        AnimatedVisibility(mine != null, enter = expandVertically(glide()) + fadeIn(), exit = shrinkVertically(glide()) + fadeOut()) {
            Panel0(pad = 16.dp, gap = 12.dp) {
                HueBar(hue, tint?.feels?.firstOrNull { it.id == feel }?.track ?: emptyList(), name) { h, end -> hue = h; sliding = !end; pace.send(end) { pick("c:$h:$feel") } }
                H(8) { for (f in tint?.feels ?: emptyList()) { val on = f.id == feel; Box(Modifier.weight(1f).press(role = Role.RadioButton) { feel = f.id; pick("c:$hue:${f.id}") }.heightIn(min = 44.dp).background(if (on) Ink else Paper, CircleShape).semantics { selected = on }, Alignment.Center) { T(f.name, tWord.semi, if (on) Paper else Ink, max = 1) } } }
                T("左右滑選顏色。太亮或太淡的，會自動調到字看得清楚。", tNote, Ink2)
            }
        }
    }
}
private val STRIPES = listOf("#ef3f23", "#ffdc0a", "#27b35c", "#6ec6f1", "#ff94be")

/** 一格：選到的有黑框和勾。say＝沒寫名字的格子，旁白要念的 */
@Composable fun PickCell(name: String, on: Boolean, ink: String, say: String = "", art: @Composable () -> Unit, run: () -> Unit) = Column(Modifier.press(role = Role.RadioButton, run = run).semantics(mergeDescendants = true) { selected = on; if (say.isNotEmpty()) contentDescription = say }, Arrangement.spacedBy(6.dp), Alignment.CenterHorizontally) {
    // 選到的外面多一圈黑框，跟格子之間留一條縫；格子本身不會變小
    val ring by animateDpAsState(if (on) 3.dp else 0.dp, slap(), label = "pick")
    Box(Modifier.fillMaxWidth().then(if (on) Modifier.drawBehind { val e = ring.toPx().coerceAtLeast(0f); drawRoundRect(Ink, Offset(-e, -e), Size(size.width + e * 2, size.height + e * 2), CornerRadius(15.dp.toPx() + e), Stroke(2.dp.toPx())) } else Modifier), Alignment.Center) {
        Box(Modifier.fillMaxWidth().height(46.dp).clip(RoundedCornerShape(15.dp)).then(if (on) Modifier else Modifier.border(1.dp, Ink.copy(alpha = 0.08f), RoundedCornerShape(15.dp)))) { art() }
        if (on) Ico("check", 20, hex(ink), bold = true)
    }
    if (name.isNotEmpty()) T(name, (if (on) tTiny.bold else tTiny).loose(1.3), if (on) Ink else Ink2, max = 1, shrink = 0.8f)
}
/** 斜斜地一半亮、一半深 */
@Composable fun Halves(a: String, b: String) = Canvas(Modifier.fillMaxSize()) { drawRect(hex(a)); if (a != b) drawPath(Path().apply { moveTo(size.width, 0f); lineTo(size.width, size.height); lineTo(0f, size.height); close() }, hex(b)) }

/** 一條色相：一格一格的顏色，上面一個圓圈左右拉（上下滑還是捲頁面） */
@Composable private fun HueBar(hue: Int, track: List<String>, say: String, moved: (Int, Boolean) -> Unit) {
    val now by rememberUpdatedState(moved); val go = buzz(); val step = remember { intArrayOf(-1) }
    Canvas(Modifier.fillMaxWidth().height(48.dp).semantics { contentDescription = "顏色"; stateDescription = say; progressBarRangeInfo = ProgressBarRangeInfo(hue.toFloat(), 0f..359f, 23); setProgress { v -> now(v.toInt().coerceIn(0, 359), true); true } }.slides(17.dp) { k, end -> val h = (k * 359).toInt(); if (h / 15 != step[0]) { step[0] = h / 15; go(HapticFeedbackType.SegmentFrequentTick) }; now(h, end) }) {
        val h = 26.dp.toPx(); val top = (size.height - h) / 2; val x = 17.dp.toPx() + (size.width - 34.dp.toPx()) * hue / 359f
        clipPath(Path().apply { addRoundRect(RoundRect(Rect(Offset(0f, top), Size(size.width, h)), CornerRadius(h / 2))) }) { val w = size.width / maxOf(1, track.size); track.forEachIndexed { i, c -> drawRect(hex(c), Offset(i * w, top), Size(w + 1, h)) } }
        val o = Offset(x, size.height / 2); drawCircle(Ink.copy(alpha = 0.12f), 20.dp.toPx(), o.copy(y = o.y + 1.dp.toPx())); drawCircle(Paper, 15.5.dp.toPx(), o, style = Stroke(7.dp.toPx())); drawCircle(Ink, 15.5.dp.toPx(), o, style = Stroke(3.dp.toPx()))
    }
}

/** 左右拉：交出現在在幾成（0–1）、是不是放手了。點一下也算；上下滑還是捲頁面。edge＝兩邊各留多少 */
fun Modifier.slides(edge: Dp, moved: (Float, Boolean) -> Unit): Modifier = composed {
    val now by rememberUpdatedState(moved)
    pointerInput(edge) {
        val e = edge.toPx(); fun at(x: Float) = ((x - e) / maxOf(1f, size.width - e * 2)).coerceIn(0f, 1f)
        awaitEachGesture {
            val d = awaitFirstDown(); val over = awaitHorizontalTouchSlopOrCancellation(d.id) { c, _ -> c.consume() }
            if (over != null) { var last = over.position.x; now(at(last), false); horizontalDrag(over.id) { it.consume(); last = it.position.x; now(at(last), false) }; now(at(last), true) } else currentEvent.changes.firstOrNull { it.id == d.id }?.let { if (it.changedToUp()) { it.consume(); now(at(it.position.x), true) } }
        }
    }
}
/** 一條可以左右拉的，一格一格停。at＝第幾格（0 開始）、last＝最後一格；full＝左邊那一段塗黑、圓點白的（編輯公式） */
@Composable fun Slide(at: Int, last: Int, name: String, value: String, full: Boolean = false, mod: Modifier = Modifier, change: (Int) -> Unit) {
    val x by animateFloatAsState(at / maxOf(1, last).toFloat(), glide(), label = "slide"); Tick(at); val dot = if (full) 13.dp else 14.dp
    Canvas(mod.fillMaxWidth().height(if (full) 44.dp else 48.dp).semantics { contentDescription = name; stateDescription = value; progressBarRangeInfo = ProgressBarRangeInfo(at.toFloat(), 0f..last.toFloat(), maxOf(0, last - 1)); setProgress { v -> change(v.roundToInt().coerceIn(0, last)); true } }.slides(dot) { k, _ -> val i = (k * last).roundToInt(); if (i != at) change(i) }) {
        val r = dot.toPx(); val h = (if (full) 6.dp else 4.dp).toPx(); val y = size.height / 2; val c = r + (size.width - r * 2) * x; val round = CornerRadius(h / 2); val px = 1.dp.toPx()
        drawRoundRect(Hair2, Offset(0f, y - h / 2), Size(size.width, h), round); if (full) drawRoundRect(Ink, Offset(0f, y - h / 2), Size(c, h), round)
        for ((more, low) in listOf(2.5f to 3f, 1f to 1.5f)) drawCircle(Ink.copy(alpha = 0.08f), r + more * px, Offset(c, y + low * px))
        drawCircle(if (full) Ink.copy(alpha = 0.1f) else Hair2, r + px / 2, Offset(c, y)); drawCircle(Paper, r - if (full) 0f else px / 2, Offset(c, y)); if (!full) drawCircle(Ink, r - 7 * px, Offset(c, y))
    }
}

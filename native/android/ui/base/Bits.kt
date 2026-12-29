package tw.zoare.mall

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.SizeTransform
import androidx.compose.animation.core.*
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.TextAutoSize
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.Fill
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.isOutOfBounds
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.FirstBaseline
import androidx.compose.ui.layout.LastBaseline
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

// 每一頁都在用的小零件：字、按鈕、價格、徽章、倒數。長相、名字跟 iPhone 版（ios/Shared）同一套

// ---------- 字 ----------
/** 一段字。shrink＝放不下的時候最多縮到幾成；「3–4 週」中間不斷行 */
@Composable fun T(s: String, style: TextStyle = tWord, color: Color = Color.Unspecified, mod: Modifier = Modifier, max: Int = Int.MAX_VALUE, align: TextAlign? = null, shrink: Float = 1f, under: Boolean = false, strike: Boolean = false) =
    T(AnnotatedString(s), style, color, mod, max, align, shrink, under, strike)
@Composable fun T(s: AnnotatedString, style: TextStyle = tWord, color: Color = Color.Unspecified, mod: Modifier = Modifier, max: Int = Int.MAX_VALUE, align: TextAlign? = null, shrink: Float = 1f, under: Boolean = false, strike: Boolean = false) {
    val text = (if ('–' in s.text) AnnotatedString(s.text.replace("–", "\u2060–\u2060")).takeIf { s == AnnotatedString(s.text) } ?: s else s).let { if (max == Int.MAX_VALUE) twoLast(it) else it }
    val how = style.copy(color = if (color == Color.Unspecified) LocalTint.current else color, textAlign = align ?: style.textAlign, textDecoration = if (under) TextDecoration.Underline else if (strike) TextDecoration.LineThrough else null)
    BasicText(text, if (text.text.any { it == '\u2060' || it == '\u200b' }) mod.semantics { contentDescription = bare(s.text) } else mod, how, maxLines = max, overflow = TextOverflow.Ellipsis, autoSize = if (shrink < 1f) TextAutoSize.StepBased(style.fontSize * shrink, style.fontSize, 0.5.sp) else null)
}
private fun han(c: Char) = c in '\u3400'..'\u9fff'
/** 長句的最後一行不要只剩一個字：最後兩個字黏在一起，要換行就一起換（網頁版的 text-wrap: pretty） */
private fun twoLast(s: AnnotatedString): AnnotatedString {
    val b = if (s.length < 14) 0 else s.text.indexOfLast { han(it) }; if (b < 1 || !han(s.text[b - 1])) return s
    return buildAnnotatedString { append(s.subSequence(0, b)); append('\u2060'); append(s.subSequence(b, s.length)) }
}
/** 大數字的上下留白很多：排版的時候只佔 .8 倍字高（網頁版 .fat 的行高） */
fun Modifier.digits(size: Number) = slot(size.toFloat() * 0.8f)
/** 看起來、按起來都一樣大，排版的時候只佔 tall（字的單位）這麼高 */
fun Modifier.slot(tall: Float) = layout { m, c -> val p = m.measure(c.copy(minHeight = 0, maxHeight = Constraints.Infinity));          // 字本來比較高：外面那一格再矮也整個畫出來，不會被切掉
    val h = (tall.sp.toPx()).toInt(); layout(p.width, h) { p.place(0, (h - p.height) / 2) } }
/** 一句話只在逗號、句號後面換行。大腦給的字它自己會做（phrase），這是寫在手機裡的固定句子用的 */
fun glue(s: String) = buildString { var open = false; for (c in s) { val stop = c in "，。、；：！？…～ \n"; if (open && !stop) append('\u2060'); append(c); open = !stop } }
/** 大腦在字裡放的「這裡不要換行」記號拿掉：唸給看不到畫面的人聽的、測試找字用的 */
fun bare(s: String) = s.replace("\u2060", "").replace("\u200b", "").replace('\u00a0', ' ')
/** 標題：旁白會說「標題」 */
@Composable fun Title(s: String, size: Number = 23, mod: Modifier = Modifier, max: Int = Int.MAX_VALUE, shrink: Float = 1f) = T(s, ming(size), mod = mod.semantics { heading() }, max = max, shrink = shrink)
/** 字串裡的 **粗體**（大腦給的說明用這個標重點） */
fun rich(s: String): AnnotatedString = buildAnnotatedString { s.split("**").forEachIndexed { i, x -> if (i % 2 == 1) withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append(x) } else append(x) } }
/** 窄字只有英文、數字，夾在裡面的中文用手機自己的粗體 */
fun narrow(s: String): AnnotatedString = buildAnnotatedString { append(s); for (m in Regex("[\u2e80-\uffef]+").findAll(s)) addStyle(SpanStyle(fontFamily = FontFamily.Default, fontWeight = FontWeight.Bold), m.range.first, m.range.last + 1) }
/** 會滾動的數字：哪一位變了就換哪一位，變大往上、變小往下 */
@Composable fun Roll(n: Int, style: TextStyle, color: Color = Color.Unspecified, mod: Modifier = Modifier, text: String = comma(n)) {
    if (LocalStill.current) return T(text, style, color, mod, max = 1)
    val was = remember { intArrayOf(n) }; val up = n >= was[0]; SideEffect { was[0] = n }
    Row(mod.clearAndSetSemantics { contentDescription = text }) {          // 一格一個字在動，旁白還是整個數字一起念
        text.forEachIndexed { i, c ->
            key(text.length - i) { AnimatedContent(c, transitionSpec = { (slideInVertically(slap()) { if (up) it else -it } + fadeIn()) togetherWith (slideOutVertically(slap()) { if (up) -it else it } + fadeOut()) using SizeTransform(false) }, label = "roll") { T(it.toString(), style, color, max = 1) } }
        }
    }
}

// ---------- 圖示 ----------
private val PATHS = HashMap<String, Path>()
fun pathOf(d: String): Path = PATHS.getOrPut(d) { PathParser().parsePathString(d).toPath() }
/** 我們自己的線條圖示（名字跟大腦、網頁版一樣） */
@Composable fun Ico(name: String, size: Number = 20, color: Color = Color.Unspecified, mod: Modifier = Modifier, fill: Boolean = false, bold: Boolean = false, line: Float = 0f) {
    val thick = line; val line = LINES[name] ?: LINES.getValue("info"); val ink = if (color == Color.Unspecified) LocalTint.current else color; val path = remember(name) { pathOf(line.d) }; val d = size.toFloat()
    Canvas(mod.size(d.dp)) {
        val w = if (thick > 0) thick else if (line.w > 0) line.w else (if (d <= 15) 2.4f else if (d <= 19) 2f else 1.8f) + if (bold) 0.7f else 0f
        scale(this.size.width / 24f, this.size.width / 24f, Offset.Zero) { if (fill) drawPath(path, ink, style = Fill); drawPath(path, ink, style = Stroke(w, cap = StrokeCap.Round, join = StrokeJoin.Round)) }
    }
}
/** 實心的圓，裡面打勾（選到了）、驚嘆號（不對） */
@Composable fun Dot(name: String, size: Number = 21, color: Color = Ink, over: Color = Paper) = Box(Modifier.size(size.toFloat().dp).background(color, CircleShape), Alignment.Center) { if (name == "alert") T("!", slim(size.toFloat() * 0.72), over) else Ico(name, size.toFloat() * 0.66, over, bold = true) }

// ---------- 按 ----------
/** 按得到的東西：按下去縮一點點。long＝按久一點（跳選單） */
fun Modifier.press(on: Boolean = true, say: String? = null, role: Role = Role.Button, deep: Float = 0.97f, long: (() -> Unit)? = null, run: () -> Unit): Modifier = composed {
    val from = remember { MutableInteractionSource() }; val down by from.collectIsPressedAsState(); val k by animateFloatAsState(if (down) deep else 1f, slap(), label = "press")
    graphicsLayer { scaleX = k; scaleY = k }.then(if (long == null) Modifier.clickable(from, null, on, say, role, run) else Modifier.combinedClickable(from, null, on, say, role, "更多", long, onClick = run))
}
@Composable fun buzz(): (HapticFeedbackType) -> Unit { val h = LocalHapticFeedback.current; return { h.performHapticFeedback(it) } }
/** 選到哪個變了：輕輕震一下（第一次出現不震） */
@Composable fun Tick(at: Any?, kind: HapticFeedbackType = HapticFeedbackType.SegmentTick) { val go = buzz(); val was = remember { arrayOf(at) }; LaunchedEffect(at) { if (was[0] != at) { was[0] = at; go(kind) } } }

/** 按鈕只有這幾種。一個畫面只有一顆 INK（黑底白字）；STAMP 紅的，真的要刪掉才用。small＝卡片裡小一號的、edge＝左右留多少 */
enum class Kind { INK, SOFT, GHOST, LINE, STAMP }
@Composable fun Btn(text: String, kind: Kind = Kind.SOFT, mod: Modifier = Modifier, icon: String? = null, tall: Boolean = false, wide: Boolean = false, on: Boolean = true, busy: Boolean = false, back: Color = Shelf, say: String? = null, tail: String? = null, small: Boolean = false, edge: Dp? = null, run: () -> Unit) {
    val shape = CircleShape; val ink = if (!on || busy) Ink3 else if (kind == Kind.INK || kind == Kind.STAMP) Paper else Ink; val go = buzz()
    val fill = if (kind == Kind.GHOST) Color.Transparent else if (!on || busy) Ink.copy(alpha = 0.055f) else when (kind) { Kind.INK -> Ink; Kind.LINE -> LineGreen; Kind.STAMP -> StampRed; else -> back }
    CompositionLocalProvider(LocalTint provides ink) {
        Row(mod.then(if (wide) Modifier.fillMaxWidth() else Modifier).press(on && !busy, deep = 0.965f) { go(HapticFeedbackType.ContextClick); run() }.heightIn(min = if (tall) 52.dp else 44.dp).background(fill, shape).then(if (kind == Kind.GHOST) Modifier.border(1.dp, Hair2, shape) else Modifier).padding(horizontal = edge ?: if (small) 16.dp else 18.dp, vertical = 6.dp).then(if (say != null) Modifier.semantics { contentDescription = say } else Modifier),
            Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally), Alignment.CenterVertically) {
            if (busy) Spin(16) else if (icon != null) Ico(icon, 19, line = 1.8f)
            T(text, (if (tall) tWord.sized(16.sp) else if (small) tName else tWord).bold, max = 1, shrink = 0.8f); if (tail != null) Ico(tail, 19, line = 1.8f)
        }
    }
}
/** 轉圈圈 */
@Composable fun Spin(size: Number = 22, color: Color = Color.Unspecified, mod: Modifier = Modifier) {
    val turn by rememberInfiniteTransition("spin").animateFloat(0f, 360f, infiniteRepeatable(tween(900, easing = LinearEasing)), label = "spin"); val ink = if (color == Color.Unspecified) LocalTint.current else color; val d = size.toFloat().dp
    Canvas(mod.size(d)) { val w = this.size.width * 0.12f; drawArc(ink.copy(alpha = 0.2f), 0f, 360f, false, Offset(w / 2, w / 2), androidx.compose.ui.geometry.Size(this.size.width - w, this.size.width - w), style = Stroke(w)); drawArc(ink, turn, 90f, false, Offset(w / 2, w / 2), androidx.compose.ui.geometry.Size(this.size.width - w, this.size.width - w), style = Stroke(w, cap = StrokeCap.Round)) }
}
/** 選項：一顆一顆的膠囊，選到的是黑的 */
@Composable fun Chip(text: String, on: Boolean = false, icon: String? = null, more: Boolean = false, back: Color = Shelf, mod: Modifier = Modifier, tiny: String = "", run: () -> Unit) {
    val fill by animateColorAs(if (on) Ink else back)
    Box(mod.heightIn(min = 44.dp).press(role = Role.Tab, run = run).semantics { selected = on }, Alignment.Center) {
        CompositionLocalProvider(LocalTint provides if (on) Paper else Ink) {
            Row(Modifier.heightIn(min = 34.dp).background(fill, CircleShape).padding(horizontal = 14.dp), Arrangement.spacedBy(5.dp), Alignment.CenterVertically) { if (icon != null) Ico(icon, 16); T(text, if (on) tName.bold else tName.semi, max = 1); if (tiny.isNotEmpty()) T(tiny, tTiny.semi.even, max = 1); if (more) Ico("chev-d", 12, bold = true) }
        }
    }
}
@Composable fun animateColorAs(to: Color) = androidx.compose.animation.animateColorAsState(to, tween(180), label = "color")
/** 「進去挑 >」這種放在橫幅裡的字 */
@Composable fun GoText(text: String, mod: Modifier = Modifier) = Row(mod, Arrangement.spacedBy(4.dp), Alignment.CenterVertically) { T(text, tWord.bold); Ico("chev-r", 13, bold = true) }
/** 有箭頭的一列（狀態、會員、說明） */
@Composable fun GoRow(text: String, dot: Color? = null, mod: Modifier = Modifier, run: () -> Unit) = Row(mod.fillMaxWidth().press(run = run).background(Shelf, RoundedCornerShape(Round.tile)).padding(horizontal = 15.dp, vertical = 14.dp), Arrangement.spacedBy(10.dp), Alignment.CenterVertically) {
    if (dot != null) Box(Modifier.size(10.dp).background(dot, CircleShape)); T(text, tWord.semi, mod = Modifier.weight(1f)); Ico("chev-r", 14, Ink2, bold = true)
}
/** 有底線的小按鈕（怎麼算、看每一組）：線細細的，離字遠一點。line＝線的顏色，放在色紙上的要深一點（DarkLine） */
@Composable fun UnderLink(text: String, mod: Modifier = Modifier, style: TextStyle = tNote.semi.loose(1.55), line: Color = Hair2, run: () -> Unit) = Box(mod.heightIn(min = 44.dp).press(run = run), Alignment.CenterStart) { Thin(text, style, line) }
/** 色紙上的細線 */
val DarkLine = Ink.copy(alpha = 0.32f)
/** 下面有一條細線的字 */
@Composable fun Thin(text: String, style: TextStyle = tNote.semi.loose(1.55), line: Color = Hair2, mod: Modifier = Modifier, color: Color = Color.Unspecified) = T(text, style, color, mod.drawBehind { val h = 1.dp.toPx(); drawRect(line, Offset(0f, size.height - h), Size(size.width, h)) }, max = 1)
/** 最上面那一條的按鈕直接放在紙上，不用再墊一顆玻璃 */
val LocalBare = compositionLocalOf { false }
/** 一顆圓圓的玻璃（關閉）；最上面那一條裡的只有圖示 */
@Composable fun RoundIcon(icon: String, say: String, mod: Modifier = Modifier, size: Dp = 44.dp, dot: Boolean = false, fill: Boolean = false, run: () -> Unit) = Box(mod.size(size).press(say = say, deep = 0.92f, run = run).then(if (LocalBare.current) Modifier else Modifier.glass(CircleShape)).semantics { contentDescription = say }, Alignment.Center) {
    if (LocalBare.current) Ico(icon, 22, fill = fill) else Ico(icon, 19, bold = true, fill = fill); if (dot) Box(Modifier.align(Alignment.TopEnd).padding(9.dp).size(8.dp).background(StampRed, CircleShape))
}
/** 按著不放就一直加、一直減，愈來愈快（跟 iPhone 一樣）。放開的那一下不再多算一次 */
internal fun Modifier.holds(on: Boolean, run: () -> Unit): Modifier = composed {
    val go by rememberUpdatedState(run); val can by rememberUpdatedState(on); val scope = rememberCoroutineScope()
    pointerInput(Unit) { awaitEachGesture {
        awaitFirstDown(false, PointerEventPass.Initial); var ran = false; val job = scope.launch { delay(450); var gap = 140L; while (can) { ran = true; go(); delay(gap); gap = maxOf(50L, gap - 8) } }
        while (true) { val e = awaitPointerEvent(PointerEventPass.Initial); if (e.changes.none { it.pressed }) { if (ran) e.changes.forEach { it.consume() }; break }; if (e.changes.any { it.isOutOfBounds(size, Size.Zero) }) break }
        job.cancel()
    } }
}
/** 加減數量：照訂購單位跳。each＝一次加減的是什麼、of＝哪一樣（旁白念「少一組 某某」） */
@Composable fun Counter(n: Int, unit: String, minus: Boolean, plus: Boolean, tall: Dp = 52.dp, each: String = "組", back: Color = Shelf, mod: Modifier = Modifier, of: String = "", change: (Int) -> Unit) {
    Tick(n); val what = if (of.isEmpty()) "" else " $of"
    @Composable fun side(icon: String, on: Boolean, say: String, by: Int) = Box(Modifier.size(44.dp, tall).holds(on) { change(by) }.press(on, deep = 0.9f) { change(by) }.semantics { contentDescription = say }, Alignment.Center) { Ico(icon, 18, if (on) Ink else Ink.copy(alpha = 0.3f)) }
    Row(mod.height(tall).background(back, CircleShape).semantics { stateDescription = "$n $unit" }, verticalAlignment = Alignment.CenterVertically) { side("minus", minus, "少一$each$what", -1); Box(Modifier.widthIn(min = if (tall > 48.dp) 40.dp else 34.dp), Alignment.Center) { Roll(n, fat(if (tall > 48.dp) 24 else 21)) }; side("plus", plus, "多一$each$what", 1) }
}
/** 開關：按下去先動；做不到的會自己彈回去。change 回傳最後是開還是關 */
@Composable fun Flip(say: String, on: Boolean, mod: Modifier = Modifier, change: suspend (Boolean) -> Boolean) {
    var now by remember(on) { mutableStateOf<Boolean?>(null) }; val at = now ?: on; val scope = rememberCoroutineScope(); val go = buzz()
    val x by animateFloatAsState(if (at) 1f else 0f, slap(), label = "flip"); val fill by animateColorAs(if (at) Ink else Shelf2)
    Box(mod.size(54.dp, 44.dp).press(role = Role.Switch) { val want = !at; now = want; go(if (want) HapticFeedbackType.ToggleOn else HapticFeedbackType.ToggleOff); scope.launch { if (change(want) != want) now = null } }.semantics { contentDescription = say; stateDescription = if (at) "開" else "關" }, Alignment.Center) {
        Box(Modifier.size(52.dp, 30.dp).background(fill, CircleShape)) { Box(Modifier.offset { androidx.compose.ui.unit.IntOffset((3.dp.toPx() + x * 22.dp.toPx()).toInt(), 3.dp.roundToPx()) }.size(24.dp).shadow(2.dp, CircleShape).background(Paper, CircleShape)) }
    }
}

// ---------- 價格、徽章、倒數 ----------
/** 長的數字縮小一點，才不會把旁邊擠掉（跟網頁版 core/print.js 同一個算法）：1,164 是 0.87 倍、14,976 是 0.72 倍 */
fun tighter(n: Int): Float { var long = 0f; for (c in comma(n)) long += if (c == ',') 0.45f else 1f; return if (long > 3.6f) maxOf(0.56f, 3.9f / long) else 1f }
/** 價格：小小的 NT$ 貼在數字的左上角（網頁版的 .pr），數字會滾、長的自己縮小一點；旁邊的字對齊數字的底線。small＝NT$ 幾點、tag＝後面的「／個」、keep＝再長也不縮 */
@Composable fun Price(n: Int, size: Number = 30, small: Number = 12, tag: String? = null, color: Color = Color.Unspecified, gap: Dp = 3.dp, keep: Boolean = false, mod: Modifier = Modifier) {
    val s = if (keep) size.toFloat() else size.toFloat() * tighter(n); val k = small.toFloat(); val light = LocalLight.current; val px = with(LocalDensity.current) { 1.sp.toPx() }
    val cut = cutOf(if (light) "play" else "fat", s).copy(letterSpacing = if (light) (-0.5).sp else (-0.012).em)
    Layout({ T("NT$", slim(k), color, max = 1); Roll(n, cut, color); if (tag != null) T("／$tag", tName.loose(1), Ink2, max = 1) }, mod.clearAndSetSemantics { contentDescription = nt(n) + (tag?.let { "，一$it" } ?: "") }) { ms, _ ->
        val free = Constraints(); val p = ms[0].measure(free); val q = ms[1].measure(free); val t = ms.getOrNull(2)?.measure(free); val x = p.width + gap.roundToPx(); val end = x + q.width
        val base = ((if (light) 0.7955f else 0.7635f) * s * px).roundToInt(); val tall = (0.76f * s * px).roundToInt(); val two = 2.dp.roundToPx()
        layout(end + (t?.let { it.width + two } ?: 0), tall, mapOf(FirstBaseline to base, LastBaseline to base)) { p.place(0, (0.834f * k * px - p[FirstBaseline]).roundToInt()); q.place(x, base - q[FirstBaseline]); t?.place(end + two, tall - t.height) }
    }
}
/** 徽章：現貨是灰的、預購是黃的、跳樓大拍賣是紅底白字 */
@Composable fun Badge(mark: Mark, mod: Modifier = Modifier) {
    val t = LocalShell.current.theme; val hot = mark.k == "hot"
    T(mark.t, if (hot) tTiny.bold else tTiny.semi, if (hot) Paper else Ink, mod.background(if (hot) StampRed else if (mark.k == "pre") t["lemon"].soft else Shelf, RoundedCornerShape(Round.badge)).padding(horizontal = 7.dp, vertical = 3.dp), max = 1)
}
/** 現在幾點（毫秒），每一秒自己跳；看不到的頁不跳 */
@Composable fun ticking(): Long { val seen = LocalSeen.current; return produceState(System.currentTimeMillis(), seen) { while (seen) { value = System.currentTimeMillis(); delay(1000 - value % 1000) } }.value }
fun leftText(end: Double, now: Long, word: String): String { val s = maxOf(0.0, end - now).toLong() / 1000; if (s <= 0) return "已結單"; val hms = listOf(s / 3600 % 24, s / 60 % 60, s % 60).joinToString(":") { two(it.toInt()) }; return word + if (s >= 86400) "${s / 86400} 天 $hms" else hms }
@Composable fun Countdown(end: Double, word: String = "結單 ", style: TextStyle = tTiny, color: Color = Color.Unspecified, mod: Modifier = Modifier) = T(leftText(end, ticking(), word), style.even, color, mod, max = 1)
/** 翻頁鐘：04 時 59 分 57 秒，一個數字一格，跳的時候往下翻。box＝一格的底色 */
@Composable fun FlipClock(end: Double, size: Number = 20, word: String? = null, box: Color = Paper, mod: Modifier = Modifier) {
    val now = ticking(); val still = LocalStill.current; val s = maxOf(0.0, end - now).toLong() / 1000; val d = size.toFloat()
    val parts = if (s >= 86400) listOf(s / 86400 to "天", s / 3600 % 24 to "時", s / 60 % 60 to "分") else listOf(s / 3600 to "時", s / 60 % 60 to "分", s % 60 to "秒")
    Row(mod.clearAndSetSemantics { contentDescription = leftText(end, now, "結單倒數 ") }, Arrangement.spacedBy(11.dp), Alignment.CenterVertically) {
        Row(horizontalArrangement = Arrangement.spacedBy(7.dp)) {
            for ((n, u) in parts) Row(horizontalArrangement = Arrangement.spacedBy(2.dp), verticalAlignment = Alignment.Bottom) {
                for (c in two(n.toInt())) Box(Modifier.size(d.dp, (d * 1.42f).dp).then(if (box == Paper) Modifier.shadow(2.dp, RoundedCornerShape(6.dp), ambientColor = Ink.copy(alpha = 0.3f), spotColor = Ink.copy(alpha = 0.3f)) else Modifier).background(box, RoundedCornerShape(6.dp)).clip(RoundedCornerShape(6.dp)).drawWithContent { drawContent(); val h = 1.dp.toPx(); drawRect(Ink, Offset(0f, (this.size.height - h) / 2), androidx.compose.ui.geometry.Size(this.size.width, h), 0.08f) }, Alignment.Center) {
                    if (still) T(c.toString(), fat(d)) else AnimatedContent(c, transitionSpec = { (slideInVertically(tween(300)) { -it } + fadeIn(tween(300))) togetherWith (slideOutVertically(tween(300)) { it } + fadeOut(tween(300))) }, label = "flip") { T(it.toString(), fat(d)) }
                }
                T(u, tTiny.semi.loose(1.2), mod = Modifier.padding(start = 1.dp, bottom = 1.dp).slot(14.4f))
            }
        }
        if (word != null) T(word, tNote.bold.loose(1.55))
    }
}

// ---------- 排版 ----------
/** 一段的標題：大字、下面一句小字、右邊「看全部」 */
@Composable fun Head(title: String, sub: String? = null, more: String? = null, mod: Modifier = Modifier, go: (() -> Unit)? = null) = Row(mod.fillMaxWidth(), Arrangement.spacedBy(12.dp)) {
    Column(Modifier.weight(1f).alignByBaseline()) { Title(title); if (sub != null) T(sub, tNote.medium.loose(1.45), Ink2) }
    if (more != null && go != null) Row(Modifier.alignByBaseline().press(run = go).heightIn(min = 44.dp), Arrangement.spacedBy(2.dp), Alignment.CenterVertically) { T(more, tNote.semi, Ink2, max = 1); Ico("chev-r", 14, Ink2) }
}
/** 進度條：第一次出現的時候從頭長出來。least＝最少畫幾趴（剛開始湊的組也看得到一點點）；零而且沒有最少就不畫，跟網頁一樣 */
@Composable fun Bar(pct: Int, height: Dp = 8.dp, color: Color = Ink, back: Color = Track, mod: Modifier = Modifier, least: Int = 0) {
    val still = LocalStill.current; val goal = maxOf(least, pct.coerceIn(0, 100)) / 100f; val at = remember { Animatable(if (still) goal else 0f) }
    LaunchedEffect(goal) { at.animateTo(goal, bounce(0.95, 0.86)) }
    Box(mod.fillMaxWidth().height(height).clip(CircleShape).drawBehind { drawRect(back); val w = size.width * at.value; if (w > 0f) drawRoundRect(color, size = size.copy(width = w), cornerRadius = androidx.compose.ui.geometry.CornerRadius(size.height / 2)) }.semantics { contentDescription = "進度"; stateDescription = "百分之 $pct" })
}
/** 1、2、3 的圓圈；on＝黑底白字 */
@Composable fun Num(n: Int, size: Number = 30, on: Boolean = false, back: Color = Shelf, word: Number = size.toFloat() * 0.46f) = Box(Modifier.size(size.toFloat().dp).background(if (on) Ink else back, CircleShape).clearAndSetSemantics {}, Alignment.Center) { T("$n", slim(word), if (on) Paper else Ink) }
/** 淡灰底的一塊 */
@Composable fun Panel0(mod: Modifier = Modifier, fill: Color = Shelf, pad: Dp = 17.dp, gap: Dp = 0.dp, round: Dp = Round.field, content: @Composable ColumnScope.() -> Unit) = Column(mod.fillMaxWidth().background(fill, RoundedCornerShape(round)).padding(pad), Arrangement.spacedBy(gap), content = content)
/** 規格表的一列 */
@Composable fun SpecRow(k: String, v: @Composable () -> Unit) = Column(Modifier.semantics(mergeDescendants = true) {}) { Hair(); Row(Modifier.fillMaxWidth().padding(vertical = 11.dp), Arrangement.spacedBy(10.dp)) { T(k, tNote.medium.loose(1.5), Ink2, Modifier.width(76.dp).alignByBaseline()); Box(Modifier.weight(1f).alignByBaseline()) { v() } } }
@Composable fun Hair(color: Color = Hair, mod: Modifier = Modifier) = Box(mod.fillMaxWidth().height(1.dp).background(color))
/** 左邊名稱、右邊金額 */
@Composable fun KV(k: String, v: String, mod: Modifier = Modifier, dim: Color = Ink2) = Row(mod.fillMaxWidth().padding(vertical = 6.15.dp).semantics(mergeDescendants = true) {}, Arrangement.spacedBy(12.dp)) { val brief = v.length <= 12; T(k, tName.loose(1.55), dim, (if (brief) Modifier.weight(1f) else Modifier).alignByBaseline()); T(v, tName.bold.loose(1.55), mod = (if (brief) Modifier else Modifier.weight(1f)).alignByBaseline(), align = TextAlign.End, max = if (brief) 1 else Int.MAX_VALUE) }
/** 兩欄的小表，一列一條細線。left＝左邊那一欄多寬；沒寫的話右邊的字是粗的、靠右。放在面板裡的：字小一號、左邊深一點 */
@Composable fun SpecRows(rows: List<List<String>>, left: Dp? = null, word: TextStyle = tName, dim: Color = Ink2, line: Color = Hair) = Column(Modifier.fillMaxWidth()) {
    Hair(line)
    for (r in rows) {
        Row(Modifier.fillMaxWidth().padding(vertical = 11.dp).semantics(mergeDescendants = true) {}, Arrangement.spacedBy(12.dp)) {
            T(rich(r.first()), word.loose(1.5), dim, (if (left == null) Modifier.weight(1f) else Modifier.width(left - 12.dp)).alignByBaseline())
            T(rich(r.last()), if (left == null) word.bold.loose(1.5) else word.loose(1.5), mod = (if (left == null) Modifier.widthIn(max = 220.dp) else Modifier.weight(1f)).alignByBaseline(), align = if (left == null) TextAlign.End else null)
        }
        Hair(line)
    }
}
/** 最後的合計 */
@Composable fun TotalRow(n: Int, label: String = "合計", note: String? = null) = Row(Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}, Arrangement.spacedBy(10.dp), Alignment.Bottom) { Column(Modifier.weight(1f)) { T(label, ming(17).loose(1.3)); if (note != null) T(note, tTiny.loose(1.3), Ink2) }; Price(n, 38) }
/** 出了狀況：說明＋一條出路 */
@Composable fun Trouble(text: String, icon: String = "alert", label: String = "再試一次", run: () -> Unit) = Column(Modifier.fillMaxWidth().heightIn(min = 360.dp).padding(40.dp), Arrangement.spacedBy(16.dp, Alignment.CenterVertically), Alignment.CenterHorizontally) { Ico(icon, 34, Ink2); T(text, tBody, align = TextAlign.Center); Btn(label, run = run) }
@Composable fun V(gap: Number = 0, mod: Modifier = Modifier, align: Alignment.Horizontal = Alignment.Start, content: @Composable ColumnScope.() -> Unit) = Column(mod, Arrangement.spacedBy(gap.toFloat().dp), align, content)
@Composable fun H(gap: Number = 0, mod: Modifier = Modifier, align: Alignment.Vertical = Alignment.CenterVertically, content: @Composable RowScope.() -> Unit) = Row(mod, Arrangement.spacedBy(gap.toFloat().dp), align, content)
/** 上下各少算幾點：按得到的範圍比看起來大，不要把旁邊的推開 */
/** 右邊多出去一點：按得到的那一格比看到的圖示大，排版只算到圖示 */
fun Modifier.poke(end: Dp) = layout { m, c -> val p = m.measure(c); layout(maxOf(0, p.width - end.roundToPx()), p.height) { p.place(0, 0) } }
fun Modifier.tuck(top: Dp, bottom: Dp = top) = layout { m, c -> val p = m.measure(c); val a = top.roundToPx(); layout(p.width, maxOf(0, p.height - a - bottom.roundToPx())) { p.place(0, -a) } }
@Composable fun Gap(size: Number) = Spacer(Modifier.size(size.toFloat().dp))
fun Modifier.round(fill: Color, r: Number = 6) = background(fill, RoundedCornerShape(r.toFloat().dp))

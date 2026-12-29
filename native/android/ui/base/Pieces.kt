package tw.zoare.mall

import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.GenericShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.*
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.input.*
import androidx.compose.ui.unit.*
import kotlinx.coroutines.delay

// 每一頁都會用到的零件：蓋章、票券、走到第幾步、選的、填的。長相跟 iPhone 版 Pieces.swift 同一套

/** 圖示＋兩行字＋箭頭的一列 */
@Composable fun IconRow(icon: String, title: String, text: String, fill: Color = Shelf, dot: Boolean = false, arrow: Boolean = true, run: (() -> Unit)? = null) = Column(Modifier.semantics(mergeDescendants = true) {}) {
    Hair()
    H(12, Modifier.fillMaxWidth().then(if (run != null) Modifier.press(run = run) else Modifier).padding(vertical = 11.dp)) {
        Box(Modifier.size(40.dp).round(fill, 10), Alignment.Center) { Ico(icon, 20) }
        Column(Modifier.weight(1f)) { H(6) { T(title, ming(17)); if (dot) Box(Modifier.size(8.dp).background(StampRed, CircleShape)) }; T(text, tNote, Ink2) }
        if (arrow && run != null) Ico("chev-r", 18, Ink2)
    }
}
/** 印章：一圈實線加上字，蓋下來的時候從大縮到剛好。印泥不會沾得很滿，有一點一點沒印到的地方（那張圖跟網頁同一張）。side、top、low＝字離框多遠，rim＝框多粗，每一處照網頁 */
@Composable fun Stamp(text: String, size: Number = 20, color: Color = Ink, turn: Float = -6f, mod: Modifier = Modifier, side: Int = 9, top: Int = 3, low: Int = 5, rim: Float = 2f) {
    val s = size.toFloat(); val still = LocalStill.current; val at = remember { Animatable(if (still) 1f else 0f) }; val go = buzz(); val seen = LocalSeen.current
    LaunchedEffect(Unit) { if (!still) { delay(200); at.animateTo(1f, bounce(0.3, 0.56)); if (seen) go(HapticFeedbackType.Confirm) } }
    val pics = LocalPics.current; val worn by produceState(pics.ready(WORN, 480), pics) { if (value == null) value = pics.load(WORN, 480) }
    Box(mod.graphicsLayer { val k = 2.2f - 1.2f * at.value; scaleX = k; scaleY = k; alpha = at.value.coerceIn(0f, 1f) }.rotate(turn).graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen }.drawWithContent {
        val r = rim.dp.toPx(); val box = this.size; drawRoundRect(color, Offset(r / 2, r / 2), Size(box.width - r, box.height - r), CornerRadius(8.dp.toPx() - r / 2), style = Stroke(r)); drawContent()
        worn?.let { w -> val t = 160.dp.roundToPx(); for (i in 0..(box.width / t).toInt()) drawImage(w, dstOffset = IntOffset(i * t, 0), dstSize = IntSize(t, t), blendMode = BlendMode.DstIn, filterQuality = FilterQuality.High) }
    }.padding(start = (rim + side + s * 0.06f).dp, end = (rim + side).dp, top = (rim + top).dp, bottom = (rim + low).dp)) { T(text, ming(s).copy(letterSpacing = 0.06.em), color, Modifier.slot(s * 1.2f), max = 1) }
}
private const val WORN = "media/paper/worn.webp"
/** 票券的外框：右邊有一截可以撕下來，上下各咬一個小圓 */
fun ticket(stub: Dp, den: Density, round: Dp = Round.tile, bite: Dp = 7.dp) = GenericShape { s, _ -> with(den) {
    val x = s.width - stub.toPx(); val r = round.toPx(); val b = bite.toPx()
    fun corner(l: Float, t: Float, from: Float) = arcTo(Rect(l, t, l + 2 * r, t + 2 * r), from, 90f, false)
    moveTo(r, 0f); lineTo(x - b, 0f); arcTo(Rect(x - b, -b, x + b, b), 180f, -180f, false); lineTo(s.width - r, 0f); corner(s.width - 2 * r, 0f, -90f)
    lineTo(s.width, s.height - r); corner(s.width - 2 * r, s.height - 2 * r, 0f); lineTo(x + b, s.height); arcTo(Rect(x - b, s.height - b, x + b, s.height + b), 0f, -180f, false); lineTo(r, s.height); corner(0f, s.height - 2 * r, 90f); lineTo(0f, r); corner(0f, 0f, 180f); close()
} }
fun DrawDash(color: Color, width: Float, on: Float, off: Float) = Stroke(width, pathEffect = PathEffect.dashPathEffect(floatArrayOf(on, off)))
/** 虛線：across＝橫的 */
@Composable fun Dashes(across: Boolean = true, color: Color = Ink.copy(alpha = 0.3f), mod: Modifier = Modifier) = Canvas(if (across) mod.fillMaxWidth().height(1.dp) else mod.fillMaxHeight().width(1.dp)) { val d = 4.dp.toPx(); drawLine(color, Offset.Zero, if (across) Offset(size.width, 0f) else Offset(0f, size.height), 1.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(d, d))) }
/** 一張票：左邊內容，右邊那一截。dash＝中間那條虛線的顏色 */
@Composable fun Ticket(fill: Color = Shelf, stub: Dp = 88.dp, pad: PaddingValues = PaddingValues(18.dp), dash: Color = if (fill == Paper || fill == Shelf) Hair2 else DarkLine, mod: Modifier = Modifier, side: @Composable BoxScope.() -> Unit, main: @Composable BoxScope.() -> Unit) {
    val den = LocalDensity.current; val shape = remember(stub, den) { ticket(stub, den) }
    Row(mod.fillMaxWidth().height(IntrinsicSize.Min).background(fill, shape).drawBehind { val x = size.width - stub.toPx() + 0.5.dp.toPx(); val d = 4.dp.toPx(); drawLine(dash, Offset(x, d), Offset(x, size.height), 1.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(d, d))) }) {
        Box(Modifier.weight(1f).padding(pad), Alignment.CenterStart, content = main); Box(Modifier.width(stub).fillMaxHeight(), Alignment.Center, content = side)
    }
}

// ---------- 走到哪一步 ----------
/** 購物車 → 結帳 → 付款 */
@Composable fun StepBars(at: Int, names: List<String> = listOf("購物車", "結帳", "付款"), back: Color = Paper.copy(alpha = 0.72f), mod: Modifier = Modifier) {
    val still = LocalStill.current; val k = remember(at) { Animatable(if (still) 1f else 0f) }; LaunchedEffect(at) { delay(250); k.animateTo(1f, bounce(0.6, 0.9)) }
    Row(mod.fillMaxWidth().clearAndSetSemantics { contentDescription = "第 $at 步，共 ${names.size} 步：${names.getOrElse(at - 1) { "" }}" }, Arrangement.spacedBy(6.dp)) {
        names.forEachIndexed { i, n -> V(5, Modifier.weight(1f)) {
            Box(Modifier.fillMaxWidth().height(3.dp).background(back)) { if (i < at) Box(Modifier.fillMaxHeight().fillMaxWidth(if (i < at - 1) 1f else k.value.coerceIn(0f, 1f)).background(Ink)) }
            T(n, (if (i == at - 1) tTiny.bold else tTiny).loose(1.3), if (i == at - 1) Color.Unspecified else Ink3, max = 1)
        } }
    }
}
/** 訂單的六站：走過的打勾，現在這一站是白的 */
@Composable fun Stations(steps: List<Station>, mod: Modifier = Modifier) {
    val now = steps.indexOfLast { it.state != "todo" }.coerceAtLeast(0)
    Row(mod.fillMaxWidth().layout { m, c -> val more = 8.dp.roundToPx(); val p = m.measure(c.copy(minWidth = c.maxWidth + more, maxWidth = c.maxWidth + more)); layout(c.maxWidth, p.height) { p.place(-more / 2, 0) } }.clearAndSetSemantics { contentDescription = "共 ${steps.size} 站，現在第 ${now + 1} 站：${steps.getOrNull(now)?.name ?: ""}" }) {
        steps.forEachIndexed { i, s -> V(7, Modifier.weight(1f), Alignment.CenterHorizontally) {
            @Composable fun RowScope.line(has: Boolean, on: Boolean) = Box(Modifier.weight(1f).height(2.dp).background(if (!has) Color.Transparent else if (on) Ink else Paper.copy(alpha = 0.7f)))
            H(3) { line(i > 0, s.state != "todo")
                Box(Modifier.size(26.dp).background(if (s.state == "done") Ink else if (s.state == "now") Paper else Paper.copy(alpha = 0.55f), CircleShape).then(if (s.state == "now") Modifier.border(2.dp, Ink, CircleShape) else Modifier), Alignment.Center) { if (s.state == "done") Ico("check", 14, Paper, bold = true) else T("${i + 1}", slim(12), if (s.state == "now") Color.Unspecified else Ink3) }
                line(i < steps.size - 1, steps.getOrNull(i + 1)?.state.let { it != null && it != "todo" }) }
            T(s.name, (if (s.state == "now") tTiny.bold else tTiny).loose(1.3), if (s.state == "now") Color.Unspecified else Ink3, max = 1, shrink = 0.7f)
        } }
    }
}
/** 訂單卡上的小步驟條：現在那一格畫一半 */
@Composable fun MiniSteps(states: List<String>, text: String, mod: Modifier = Modifier) = H(12, mod.fillMaxWidth().clearAndSetSemantics { contentDescription = text }) {
    Row(Modifier.weight(1f), Arrangement.spacedBy(4.dp)) { for (s in states) Box(Modifier.weight(1f).height(5.dp).clip(CircleShape).background(Track)) { if (s != "todo") Box(Modifier.fillMaxHeight().fillMaxWidth(if (s == "now") 0.5f else 1f).background(Ink, CircleShape)) } }
    T(text, tNote, Ink2, max = 1)
}
/** 進度紀錄：一條線串下來，現在這一站有一圈光。圓點 14、線接到下一個圓點前面，字從 32 開始 */
@Composable fun TrailRow(label: String, note: String, at: String?, state: String, last: Boolean, page: String) {
    val sheen = LocalShell.current.theme[page]; val ink = if (state == "todo") Ink2 else Ink
    Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min).semantics(mergeDescendants = true) {}, Arrangement.spacedBy(14.dp)) {
        Column(Modifier.width(18.dp).fillMaxHeight().padding(top = 4.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Box(Modifier.size(14.dp).drawBehind { if (state == "now") drawCircle(sheen.soft, 11.dp.toPx()) }.then(when (state) { "now" -> Modifier.background(sheen.vivid, CircleShape); "done" -> Modifier.background(Ink, CircleShape); else -> Modifier.border(2.dp, Hair2, CircleShape) }))
            if (!last) Box(Modifier.padding(top = 2.dp).width(2.dp).weight(1f).offset(y = 2.dp).background(if (state == "done") Ink else Hair))
        }
        Column(Modifier.weight(1f).padding(bottom = if (last) 0.dp else 16.dp)) { H(8, Modifier.fillMaxWidth()) { T(label, tName.bold, ink, Modifier.weight(1f)); if (at != null) T(at, slim(13), Ink2) }; T(note, tNote, Ink2) }
    }
}
/** 收起來的是加號、打開的是減號：細細的兩筆，直的那一筆會縮回去 */
@Composable fun PlusSign(on: Boolean, mod: Modifier = Modifier) { val k by animateFloatAsState(if (on) 0f else 1f, glide(), label = "plus")
    Canvas(mod.size(14.dp).clearAndSetSemantics {}) { val t = 1.5.dp.toPx(); val h = size.height * k; drawRect(Ink, Offset(0f, (size.height - t) / 2), Size(size.width, t)); if (h > 0f) drawRect(Ink, Offset((size.width - t) / 2, (size.height - h) / 2), Size(t, h)) }
}

// ---------- 選 ----------
class SegOne(val id: String, val name: String, val dot: Boolean = false, val n: Int = 0)
/** 兩三個裡面選一個：白色那塊會滑過去 */
@Composable fun Seg(list: List<SegOne>, at: String, back: Color = Shelf, mod: Modifier = Modifier, dim: Color = Ink2, pick: (String) -> Unit) {
    val i = list.indexOfFirst { it.id == at }.coerceAtLeast(0); val x by animateFloatAsState(i.toFloat(), glide(), label = "seg"); Tick(at)
    BoxWithConstraints(mod.fillMaxWidth().round(back, 14).padding(horizontal = 4.dp)) {
        val w = maxWidth / list.size.coerceAtLeast(1)
        Box(Modifier.offset { IntOffset((x * w.toPx()).toInt(), 4.dp.roundToPx()) }.size(w, 38.dp).shadow(3.dp, RoundedCornerShape(Round.field), ambientColor = Ink.copy(alpha = 0.35f), spotColor = Ink.copy(alpha = 0.35f)).round(Paper, 10))
        Row { for (o in list) H(6, Modifier.weight(1f).height(46.dp).press(role = Role.Tab) { pick(o.id) }.semantics { selected = o.id == at }.padding(horizontal = 4.dp)) { Spacer(Modifier.weight(1f)); T(o.name, if (o.id == at) tName.bold else tName.semi, if (o.id == at) Ink else dim, max = 1, shrink = 0.8f); if (o.n > 0) Roll(o.n, tName.semi, if (o.id == at) Ink else dim); if (o.dot) Box(Modifier.size(8.dp).background(StampRed, CircleShape)); Spacer(Modifier.weight(1f)) } }
    }
}
fun segs(l: List<Named>) = l.map { SegOne(it.id, it.name) }
/** 可以選的一張卡：選到的有黑框和勾 */
@Composable fun Choice(title: String, text: String?, on: Boolean, mod: Modifier = Modifier, soft: Boolean = false, plain: Boolean = false, run: () -> Unit) = Box(mod.press(role = Role.RadioButton, run = run).round(Paper, 10).border(if (on) 2.dp else 1.dp, if (on) Ink else Hair2, RoundedCornerShape(Round.field)).semantics { selected = on }.padding(horizontal = 14.dp, vertical = 13.dp)) {
    V(3, Modifier.fillMaxWidth()) { T(title, if (plain) tName.bold else ming(17).loose(1.4), mod = Modifier.padding(end = 24.dp)); if (text != null) T(text, tNote, if (soft) Ink2 else Color.Unspecified, Modifier.padding(end = if (on) 24.dp else 0.dp)) }
    AnimatedVisibility(on, Modifier.align(Alignment.TopEnd), enter = scaleIn(slap(), 0.3f) + fadeIn(), exit = scaleOut() + fadeOut()) { Dot("check", 18) }
}
/** 付款方式只有一種：勾好的一張，不用按 */
@Composable fun PayWay(title: String, text: String?) { val r = if (text == null) 10 else 6; val v = if (text == null) 13.dp else 15.dp          // 沒有說明的（付運費）矮一點
    Box(Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}.round(Paper, r).border(2.dp, Ink, RoundedCornerShape(r.dp)).padding(horizontal = 14.dp, vertical = v)) {
        V(7, Modifier.fillMaxWidth()) { T(title, ming(17), mod = Modifier.padding(end = 24.dp)); if (text != null) T(text, tNote, Ink2) }
        Box(Modifier.align(Alignment.TopEnd).offset(2.dp, 12.dp - v)) { Dot("check", 18) }
    }
}
/** 面板裡的一個選項 */
@Composable fun OptionRow(name: String, note: String, on: Boolean, run: () -> Unit) = H(8, Modifier.fillMaxWidth().press(role = Role.RadioButton, run = run).round(Shelf, 10).then(if (on) Modifier.border(2.dp, Ink, RoundedCornerShape(Round.field)) else Modifier).semantics { selected = on }.padding(horizontal = 16.dp, vertical = 12.dp)) {
    V(2, Modifier.weight(1f)) { T(name, ming(17)); if (note.isNotEmpty()) T(note, tNote, Ink2) }
    if (on) Dot("check", 22) else Box(Modifier.size(22.dp).border(1.6.dp, Hair2, CircleShape))
}

// ---------- 填 ----------
/** 一格要填的：上面名稱、下面說明；填對了右邊打勾，沒填對說哪裡不對（空的＝只框紅，字寫在別的地方）。quiet＝上面不寫名字（旁白還是會念） */
@Composable fun FieldBox(label: String, place: String, text: String, set: (String) -> Unit, hint: String? = null, bad: String? = null, ok: Boolean = false, max: Int = 60, lines: Int = 1, keys: KeyboardType = KeyboardType.Text, back: Color = Paper, unit: String = "", caps: Boolean = false, mono: Boolean = false, quiet: Boolean = false, big: Boolean = false, on: Boolean = true, focus: FocusRequester? = null, auto: ContentType? = null, mod: Modifier = Modifier, done: (() -> Unit)? = null, left: (() -> Unit)? = null, low: Dp = 99.dp, roomy: Boolean = false) {
    val word = if (big) tType.sized(20.sp).bold else if (roomy) tType.loose(1.7) else if (lines > 1) tType.loose(1.6) else tType          // big＝字大一點的那一格（大概幾個）
    val keysOff = LocalFocusManager.current; var here by remember { mutableStateOf(false) }; val edge by animateColorAs(if (bad != null) StampRed else if (here) Ink else Hair2)
    V(if (roomy) 10 else 6, mod) {          // low＝多行的那一格最少多高；roomy＝整頁就是要他貼字的那一格，寬鬆一點
        if (!quiet) T(label, tName.bold, mod = Modifier.clearAndSetSemantics {})
        BasicTextField(text, { set(if (it.length > max) it.take(max) else it) }, Modifier.fillMaxWidth().then(if (focus != null) Modifier.focusRequester(focus) else Modifier).onFocusChanged { if (here && !it.isFocused) left?.invoke(); here = it.isFocused }.semantics { contentDescription = label; if (auto != null) contentType = auto; if (bad != null) error(bad) }, enabled = on, textStyle = word.copy(color = Ink, fontFamily = if (mono) FontFamily.Monospace else FontFamily.Default), cursorBrush = SolidColor(Ink), singleLine = lines == 1, minLines = lines, maxLines = if (lines == 1) 1 else lines + 4,
            keyboardOptions = KeyboardOptions(if (caps || mono) KeyboardCapitalization.Characters else KeyboardCapitalization.None, if (keys == KeyboardType.Text && !mono) null else false, keys, if (lines > 1) ImeAction.Default else if (done != null) ImeAction.Go else ImeAction.Done),
            keyboardActions = KeyboardActions(onDone = { keysOff.clearFocus() }, onGo = { done?.invoke() }), decorationBox = { inner ->
                Row(Modifier.fillMaxWidth().heightIn(min = if (lines > 1) low else if (big) 50.dp else 48.dp).round(back, if (roomy) 6 else 10).border(if (bad != null || here) 2.dp else 1.dp, edge, RoundedCornerShape(if (roomy) Round.tile else Round.field)).padding(start = if (roomy) 16.dp else 14.dp, end = if (roomy) 16.dp else if (unit.isEmpty()) 14.dp else 12.dp, top = if (roomy) 14.dp else 11.dp, bottom = if (roomy) 14.dp else 11.dp), Arrangement.spacedBy(8.dp), if (lines > 1) Alignment.Top else Alignment.CenterVertically) {
                    Box(Modifier.weight(1f)) { if (text.isEmpty()) T(place, word, Ink2, max = if (lines == 1) 1 else 3); inner() }
                    if (unit.isNotEmpty()) T(unit, tName.bold, Ink2, Modifier.align(Alignment.CenterVertically), max = 1); if (ok && bad == null) Ico("check", 17, Ink2, Modifier.align(Alignment.CenterVertically), bold = true)
                }
            })
        if (!bad.isNullOrEmpty()) BadLine(bad) else if (!hint.isNullOrEmpty() && bad == null) T(hint, tNote, Ink2)
    }
}
/** 哪裡不對：紅色的一句 */
@Composable fun BadLine(text: String, mod: Modifier = Modifier) = Row(mod, Arrangement.spacedBy(4.dp)) { Ico("alert", 14, StampRed, Modifier.padding(top = 2.dp), bold = true); T(text, tNote.bold, StampRed) }
/** 付款的後五碼：五個格子，點哪裡都是在打同一串 */
@Composable fun FiveBox(text: String, bad: Boolean = false, set: (String) -> Unit) {
    var here by remember { mutableStateOf(false) }; val keysOff = LocalFocusManager.current; Tick(text)
    BasicTextField(TextFieldValue(text, androidx.compose.ui.text.TextRange(text.length)), { v -> val d = v.text.filter { it in '0'..'9' }.take(5); if (d != text) set(d); if (d.length == 5) keysOff.clearFocus() }, Modifier.fillMaxWidth().onFocusChanged { here = it.isFocused }.semantics { contentDescription = "後五碼，五個數字" },
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword, imeAction = ImeAction.Done), singleLine = true, cursorBrush = SolidColor(Color.Transparent), textStyle = tType.copy(color = Color.Transparent), decorationBox = { inner ->
            Box { Box(Modifier.size(1.dp)) { inner() }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { for (i in 0 until 5) Box(Modifier.weight(1f).height(58.dp).round(if (here && i == minOf(4, text.length)) Paper else Shelf, 10).then(if (bad || (here && i == minOf(4, text.length))) Modifier.border(2.dp, if (bad) StampRed else Ink, RoundedCornerShape(Round.field)) else Modifier), Alignment.Center) { T(text.getOrNull(i)?.toString() ?: " ", fat(27)) } } }
        })
}
/** 一排幾個、每個一樣寬、同一排一樣高。line＝上下隔多開；middle＝最後一排不滿的放中間 */
@Composable fun Even(per: Int, gap: Dp = 0.dp, line: Dp = gap, middle: Boolean = false, mod: Modifier = Modifier, content: @Composable () -> Unit) = Layout(content, mod.fillMaxWidth()) { list, c ->
    val g = gap.roundToPx(); val w = maxOf(0, (c.maxWidth - g * (per - 1)) / per); val rows = list.chunked(per); val tall = rows.map { r -> r.maxOf { it.minIntrinsicHeight(w) } }
    val put = rows.mapIndexed { i, r -> r.map { it.measure(Constraints(w, w, tall[i], Constraints.Infinity)) } }; val high = put.map { r -> r.maxOf { it.height } }
    layout(c.maxWidth, high.sum() + line.roundToPx() * maxOf(0, rows.size - 1)) { var y = 0; put.forEachIndexed { i, r -> val used = r.size * w + g * (r.size - 1); var x = if (middle) (c.maxWidth - used) / 2 else 0; for (p in r) { p.place(x, y); x += w + g }; y += high[i] + line.roundToPx() } }
}
/** 排不下就換行（一顆一顆的選項） */
@Composable fun Flow(gap: Dp = 8.dp, line: Dp = gap, mod: Modifier = Modifier, middle: Boolean = false, content: @Composable () -> Unit) = FlowRow(mod, Arrangement.spacedBy(gap), Arrangement.spacedBy(line), if (middle) Alignment.CenterVertically else Alignment.Top) { content() }

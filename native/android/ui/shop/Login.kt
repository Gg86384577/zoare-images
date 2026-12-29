package tw.zoare.mall

import androidx.compose.animation.core.*
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.layout.positionInParent
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import kotlin.math.roundToInt
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import tw.zoare.mall.brain.argsOf

/** 還沒登入只看得到這一頁：後面是一櫃睡著的貓（CatWall.kt），下面一片玻璃放三種登入。不放品名、不放價錢，也不放商品照（商品每週都在換），登入之後才看得到商品 */
@Composable fun LoginView(why: Opening, fresh: Boolean = false) = BoxWithConstraints(Modifier.fillMaxSize().background(hex("#e9dcc8"))) {
    val shell = LocalShell.current; val edge = LocalEdges.current; val still = LocalStill.current; val scope = rememberCoroutineScope(); val wide = constraints.maxWidth.toFloat(); val high = constraints.maxHeight.toFloat(); val spot = remember(wide, high) { CatSpot(wide, high) }
    var code by remember { mutableStateOf<Cover.Code?>(null) }; var wave by remember { mutableStateOf(false) }; var at by remember { mutableStateOf(Offset(0f, 9e9f)) }          // wave＝示範版按了登入，整櫃的貓一起抬頭（正式版看 shell.sign）；at＝登入那一塊在哪裡
    val up = remember { Animatable(if (still || why.why.isNotEmpty() || why.offline.isNotEmpty()) 1f else 0f) }; val out = remember { Animatable(0f) }          // 剛打開：等紙套抽開一半再上來。有事要說（登入沒成功、連不上）：直接放好
    LaunchedEffect(Unit) { if (up.value < 1f) { delay(if (fresh) 560 else 100); up.animateTo(1f, tween(720, easing = CubicBezierEasing(0.22f, 1f, 0.36f, 1f))) } }
    // 登入好了，要換到裡面：登入那一塊先往下退，整頁再淡掉，底下就是首頁
    DisposableEffect(shell) { val go: suspend () -> Unit = { if (!still) { scope.launch { out.animateTo(1f, tween(300)) }; delay(200) } }; shell.leave = go; onDispose { if (shell.leave === go) shell.leave = null } }
    CatWall(spot, { at.y }, wave || shell.sign != null, fresh); CatSign(spot)
    /** 正式版去登入（Doorway）；示範版按哪一個都直接進去：先看到整櫃貓抬頭 */
    fun enter(way: String) { if (shell.live) { shell.sign = SignIn(way); return }; wave = true; shell.scope.launch { if (!still) delay(420); shell.act("demoLogin", argsOf("way" to way)); shell.open(); wave = false } }
    val shape = RoundedCornerShape(34.dp); val foot = maxOf(12.dp, edge.bottom + 4.dp); var tall by remember { mutableStateOf(0.dp) }; val den = LocalDensity.current; Lifts(tall + foot)          // 跳出來的那句話停在這張卡上面，不會蓋住登入的按鈕
    Box(Modifier.align(Alignment.BottomCenter).padding(start = 12.dp, end = 12.dp, top = edge.top + 8.dp, bottom = foot).widthIn(max = 440.dp).fillMaxWidth().onSizeChanged { tall = with(den) { it.height.toDp() } }
        .offset { IntOffset(0, ((1 - up.value) * 520.dp.toPx() + out.value * 20.dp.toPx()).roundToInt()) }.graphicsLayer { alpha = 1 - out.value }.onGloballyPositioned { at = it.positionInParent() }.catGlass(shape, spot) { at }.clip(shape)) {
        Load<Cover>("cover", shell.cover(why)) { c -> Foot(c, wave, { enter(it) }) { k -> code = k } }
    }
    code?.let { CodeSheet(it) { code = null } }
}
private val Walnut = hex("#4a4038")          // 玻璃上的小字：深一點的木頭色，看得清楚
@Composable private fun Foot(c: Cover, wave: Boolean, enter: (String) -> Unit, code: (Cover.Code) -> Unit) = Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, top = 15.dp, bottom = 5.dp), horizontalAlignment = Alignment.CenterHorizontally) {
    val shell = LocalShell.current
    T(c.title, tWord.semi, align = TextAlign.Center); if (c.note.isNotEmpty()) T(c.note, tNote, Walnut, Modifier.padding(top = 2.dp), align = TextAlign.Center)
    V(9, Modifier.padding(top = 12.dp)) {
        if (c.retry.isEmpty()) for (w in c.ways) WayButton(w, shell.sign?.way == w.way, shell.sign == null && !wave) { enter(w.way) }
        else Btn(c.retry, Kind.INK, icon = "refresh", tall = true, wide = true) { shell.scope.launch { shell.open() } }
    }
    if (c.demo.isNotEmpty()) T(c.demo, tNote, Walnut, Modifier.padding(top = 10.dp), align = TextAlign.Center)
    // 最下面的小字，整行都按得到：「登入就是同意隱私權政策」｜審查的人用代碼登入。放不下就分兩行
    if (c.law == null && c.code == null) Spacer(Modifier.height(11.dp)) else FlowRow(Modifier.fillMaxWidth(), Arrangement.spacedBy(22.dp, Alignment.CenterHorizontally)) {
        c.law?.let { l -> Small(l.agree, l.name) { shell.kit.open(l.url) } }; c.code?.let { k -> Small("", k.label) { code(k) } }
    }
}
@Composable private fun Small(plain: String, link: String, run: () -> Unit) = Box(Modifier.heightIn(min = 44.dp).press(run = run), Alignment.Center) { T(buildAnnotatedString { append(plain); withStyle(SpanStyle(textDecoration = TextDecoration.Underline)) { append(link) } }, tTiny, Walnut) }

/** 三顆一樣大，誰都不搶誰 */
@Composable private fun WayButton(w: Cover.Way, busy: Boolean, on: Boolean, run: () -> Unit) {
    val dark = w.way == "apple"; val ink = if (dark) Color.White else Ink
    CompositionLocalProvider(LocalTint provides ink) {
        Row(Modifier.fillMaxWidth().press(on, run = run).heightIn(min = 50.dp).background(if (dark) Color.Black else if (w.way == "line") LineGreen else Color.White.copy(alpha = 0.92f), CircleShape), Arrangement.spacedBy(9.dp, Alignment.CenterHorizontally), Alignment.CenterVertically) {
            if (busy) Spin(22) else WayMark(w.way, ink = if (w.way == "line") Color.White else ink); T(if (busy) w.busy else w.label, tBody.semi, max = 1)
        }
    }
}
/** 三家的標誌，照他們規定的樣子。LINE 是綠泡泡（放在綠按鈕上才用白的），裡面的字是挖空的，底色透出來 */
@Composable fun WayMark(way: String, size: Number = 20, ink: Color = if (way == "line") LineGreen else LocalTint.current) {
    val s = size.toFloat()
    Box(Modifier.size((s * 1.2f).dp).clearAndSetSemantics {}, Alignment.Center) {
        when (way) {
            "apple" -> Canvas(Modifier.size(s.dp)) { scale(this.size.width / 24f, this.size.width / 24f, Offset.Zero) { drawPath(pathOf(APPLE), ink) } }
            "google" -> Canvas(Modifier.size((s * 0.95f).dp)) { scale(this.size.width / 48f, this.size.width / 48f, Offset.Zero) { for ((c, d) in GOOGLE) drawPath(pathOf(d), hex(c)) } }
            else -> Canvas(Modifier.size((s * 1.2f).dp)) { scale(this.size.width / 24f, this.size.width / 24f, Offset.Zero) { drawPath(pathOf(LINE_ART), ink) } }
        }
    }
}
private const val LINE_ART = "M19.365 9.863c.349 0 .63.285.63.631 0 .345-.281.63-.63.63H17.61v1.125h1.755c.349 0 .63.283.63.63 0 .344-.281.629-.63.629h-2.386c-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63h2.386c.346 0 .627.285.627.63 0 .349-.281.63-.63.63H17.61v1.125h1.755zm-3.855 3.016c0 .27-.174.51-.432.596-.064.021-.133.031-.199.031-.211 0-.391-.09-.51-.25l-2.443-3.317v2.94c0 .344-.279.629-.631.629-.346 0-.626-.285-.626-.629V8.108c0-.27.173-.51.43-.595.06-.023.136-.033.194-.033.195 0 .375.104.495.254l2.462 3.33V8.108c0-.345.282-.63.63-.63.345 0 .63.285.63.63v4.771zm-5.741 0c0 .344-.282.629-.631.629-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63.346 0 .628.285.628.63v4.771zm-2.466.629H4.917c-.345 0-.63-.285-.63-.629V8.108c0-.345.285-.63.63-.63.348 0 .63.285.63.63v4.141h1.756c.348 0 .629.283.629.63 0 .344-.282.629-.629.629M24 10.314C24 4.943 18.615.572 12 .572S0 4.943 0 10.314c0 4.811 4.27 8.842 10.035 9.608.391.082.923.258 1.058.59.12.301.079.766.038 1.08l-.164 1.02c-.045.301-.24 1.186 1.049.645 1.291-.539 6.916-4.078 9.436-6.975C23.176 14.393 24 12.458 24 10.314"
private const val APPLE = "M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701"
private val GOOGLE = listOf(
    "#4285F4" to "M47.532 24.5528C47.532 22.9214 47.3997 21.2811 47.1175 19.6761H24.48V28.9181H37.4434C36.9055 31.8988 35.177 34.5356 32.6461 36.2111V42.2078H40.3801C44.9217 38.0278 47.532 31.8547 47.532 24.5528Z",
    "#34A853" to "M24.48 48.0016C30.9529 48.0016 36.4116 45.8764 40.3888 42.2078L32.6549 36.2111C30.5031 37.675 27.7252 38.5039 24.4888 38.5039C18.2275 38.5039 12.9187 34.2798 11.0139 28.6006H3.03296V34.7825C7.10718 42.8868 15.4056 48.0016 24.48 48.0016Z",
    "#FBBC04" to "M11.0051 28.6006C9.99973 25.6199 9.99973 22.3922 11.0051 19.4115V13.2296H3.03298C-0.371021 20.0112 -0.371021 28.0009 3.03298 34.7825L11.0051 28.6006Z",
    "#EA4335" to "M24.48 9.49932C27.9016 9.44641 31.2086 10.7339 33.6866 13.0973L40.5387 6.24523C36.2 2.17101 30.4414 -0.068932 24.48 0.00161733C15.4055 0.00161733 7.10718 5.11644 3.03296 13.2296L11.005 19.4115C12.901 13.7235 18.2187 9.49932 24.48 9.49932Z")

/** App Store 審查的人打代碼登入（大腦的 codeIn）。代碼對的話，大腦自己會重新打開、進到裡面 */
@Composable private fun CodeSheet(k: Cover.Code, close: () -> Unit) {
    val shell = LocalShell.current; var text by remember { mutableStateOf("") }; var why by remember { mutableStateOf<String?>(null) }; var busy by remember { mutableStateOf(false) }
    Sheet(k.title, close, stay = busy, locked = busy) {
        val shut = LocalClose.current
        fun enter() { if (busy || text.isEmpty()) return; busy = true; shell.scope.launch { val (said, no) = shell.attempt<Said?>("codeIn", argsOf("code" to text)); busy = false; val w = no ?: said?.say; if (w != null) why = w else shut() } }
        T(k.text, tNote, Ink2)
        FieldBox(k.field, "", text, { text = it; why = null }, bad = why, max = 60, keys = KeyboardType.Ascii, mono = true, on = !busy, done = { enter() })
        Btn(if (busy) k.busy else k.yes, Kind.INK, wide = true, busy = busy, on = text.isNotEmpty()) { enter() }
    }
}
@Serializable private class Said(val say: String)

/** 登入的門：放在最外面，哪一頁要登入都設 shell.sign。兩邊都有東西的時候：搬過去的、留下來的，看清楚再合 */
@Composable fun Doorway() {
    val shell = LocalShell.current
    LaunchedEffect(shell.sign) { shell.sign?.let { shell.door(it); shell.sign = null } }
    Asks(shell.old, close = { shell.old = null }) { shell.sign = SignIn("line", "old") }
    Asks(shell.stop, close = { shell.stop = null }) {}
    shell.merge?.let { m -> MergeSheet(m) }
}
@Composable private fun MergeSheet(m: JoinStep.Merge) {
    val shell = LocalShell.current; var busy by remember { mutableStateOf(false) }; var why by remember { mutableStateOf<String?>(null) }; var done by remember { mutableStateOf(false) }
    Sheet(m.title, { if (!done) shell.run("joinSkip"); shell.merge = null }, stay = true, locked = busy, foot = {          // 連結不能把它收掉：收掉等於替他答了「先不要合」
        val shut = LocalClose.current
        Btn(m.no, Kind.GHOST, Modifier.weight(1f), wide = true, on = !busy) { shut() }
        Btn(if (busy) m.busy else m.yes, Kind.INK, Modifier.weight(1f), wide = true, busy = busy) { busy = true; why = null; done = true; shell.scope.launch { val w = shell.joinGo(); busy = false; if (w != null) { why = w; done = false } } }
    }) {
        Column(Modifier.fillMaxWidth().round(Ink.copy(alpha = 0.055f), 10).padding(horizontal = 16.dp)) { SideOf(m.from); Hair(Ink.copy(alpha = 0.12f)); SideOf(m.to) }
        T(m.text, tBody); T(m.note, tNote, Ink3); why?.let { NoteBox(it, "alert", shell.theme["alt"].soft) }
    }
}
@Composable private fun SideOf(s: JoinStep.Side) = H(9, Modifier.fillMaxWidth().heightIn(min = 66.dp).padding(vertical = 10.dp).semantics(mergeDescendants = true) {}) { WayMark(s.way, 23); V(0, Modifier.weight(1f)) { T(s.name, ming(17).loose(1.4)); T(s.note, tNote, Ink3) } }

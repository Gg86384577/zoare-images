package tw.zoare.mall

import androidx.compose.animation.core.*
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import tw.zoare.mall.brain.argsOf

/** 還沒登入的封面：不放品名、不放價錢，登入之後才看得到商品。三種登入：LINE、Google、Apple */
@Composable fun LoginView(why: Opening) {
    val shell = LocalShell.current; val edge = LocalEdges.current; var code by remember { mutableStateOf<Cover.Code?>(null) }; var up by remember { mutableStateOf(false) }; LaunchedEffect(Unit) { delay(100); up = true }
    Column(Modifier.fillMaxSize().background(Paper)) {
        Column(Modifier.fillMaxWidth().weight(1f).background(shell.theme.cover.soft, RoundedCornerShape(bottomStart = 34.dp, bottomEnd = 34.dp)).padding(horizontal = 22.dp).padding(top = edge.top + 14.dp), Arrangement.spacedBy(22.dp)) {
            Logo(118.dp)
            T("日本 IP 商品批發", ming(41), mod = Modifier.semantics { heading() }, max = 1, shrink = 0.5f)
            BoxWithConstraints(Modifier.fillMaxSize()) {
                val w = maxWidth; val room = maxOf(0f, (maxHeight - w * (0.46f / 0.93f)).value / 2) + 8          // 小支的手機色塊比較矮：兩邊的不要垂到下面的字上
                Row(Modifier.fillMaxWidth().align(Alignment.Center), Arrangement.SpaceBetween, Alignment.Bottom) { STARS.forEachIndexed { i, s -> Star(s, w * s.share, minOf(s.dip, room), i, up) } }
            }
        }
        Box(Modifier.fillMaxWidth().padding(horizontal = Side).padding(top = 20.dp, bottom = 10.dp + edge.bottom)) { Load<Cover>("cover", shell.cover(why)) { Foot(it) { k -> code = k } } }
    }
    code?.let { CodeSheet(it) { code = null } }
}
/** 封面上的三樣：中間那個大一點，左右各一個，互不壓到 */
private class StarOf(val src: String, val r: Double, val share: Float, val dip: Float, val turn: Float)
private val STARS = listOf(StarOf("media/cut/p035.webp", 0.827, 0.26f, 26f, -5f), StarOf("media/cut/p016.webp", 0.93, 0.46f, 0f, 0f), StarOf("media/cut/p082.webp", 0.72, 0.24f, 30f, 6f))
/** 封面上的一樣商品：跳出來，然後慢慢上下飄 */
@Composable private fun Star(s: StarOf, w: Dp, dip: Float, order: Int, up: Boolean) {
    val still = LocalStill.current; val at = remember { Animatable(if (still) 1f else 0f) }; val sway = if (still) null else rememberInfiniteTransition("star").animateFloat(0f, 1f, infiniteRepeatable(tween(2400 + order * 350, easing = FastOutSlowInEasing), RepeatMode.Reverse), label = "sway")
    LaunchedEffect(up) { if (up && !still) { delay(120L + order * 100); at.animateTo(1f, bounce(0.8, 0.62)) } }
    Pic(Shot(s.src, true, s.r, "cover"), w * 1.2f, mod = Modifier.size(w, w / s.r.toFloat()).graphicsLayer { val t = at.value; val p = sway?.value ?: 0f; val k = 0.4f + 0.6f * t; scaleX = k; scaleY = k; transformOrigin = TransformOrigin(0.5f, 1f); alpha = t.coerceIn(0f, 1f); translationY = (dip * t + 120 * (1 - t) - 9 * p) * density; rotationZ = s.turn * (0.5f + p * 0.5f) })
}
@Composable private fun Foot(c: Cover, code: (Cover.Code) -> Unit) = Column(Modifier.fillMaxWidth()) {
    val shell = LocalShell.current
    T(c.title, ming(19)); T(c.note, tNote, Ink2, Modifier.padding(top = 5.dp))
    V(10, Modifier.padding(top = 18.dp)) {
        // 正式版去登入；示範版按哪一個都直接進去
        if (c.retry.isEmpty()) for (w in c.ways) WayButton(w, shell.sign?.way == w.way, shell.sign == null) { if (shell.live) shell.sign = SignIn(w.way) else shell.scope.launch { shell.act("demoLogin", argsOf("way" to w.way)); shell.open() } }
        else Btn(c.retry, Kind.INK, icon = "refresh", tall = true, wide = true) { shell.scope.launch { shell.open() } }
    }
    if (c.demo.isNotEmpty()) T(c.demo, tTiny, Ink2, Modifier.align(Alignment.CenterHorizontally).padding(top = 8.dp))
    // 最下面的小字，整行都按得到：「登入就是同意隱私權政策」｜審查的人用代碼登入。放不下就分兩行
    if (c.law != null || c.code != null) FlowRow(Modifier.fillMaxWidth(), Arrangement.spacedBy(22.dp, Alignment.CenterHorizontally)) {
        c.law?.let { l -> Small(l.agree, l.name) { shell.kit.open(l.url) } }; c.code?.let { k -> Small("", k.label) { code(k) } }
    }
}
@Composable private fun Small(plain: String, link: String, run: () -> Unit) = Box(Modifier.heightIn(min = 44.dp).press(run = run), Alignment.Center) { T(buildAnnotatedString { append(plain); withStyle(SpanStyle(textDecoration = TextDecoration.Underline)) { append(link) } }, tTiny, Ink2) }

/** 三顆一樣大，誰都不搶誰 */
@Composable private fun WayButton(w: Cover.Way, busy: Boolean, on: Boolean, run: () -> Unit) {
    val apple = w.way == "apple"; val shape = RoundedCornerShape(15.dp)
    CompositionLocalProvider(LocalTint provides if (apple) Color.White else Ink) {
        Row(Modifier.fillMaxWidth().press(on, run = run).heightIn(min = 52.dp).background(if (apple) Color.Black else if (w.way == "line") LineGreen else Color.White, shape).then(if (w.way == "google") Modifier.border(1.dp, Hair2, shape) else Modifier), Arrangement.spacedBy(9.dp, Alignment.CenterHorizontally), Alignment.CenterVertically) { if (busy) Spin(22) else WayMark(w.way); T(if (busy) w.busy else w.label, tBody.semi, max = 1) }
    }
}
/** 三家的標誌：LINE 用聊天泡泡，Apple、Google 照他們規定的樣子 */
@Composable fun WayMark(way: String, size: Number = 20) {
    val ink = LocalTint.current; val s = size.toFloat()
    Box(Modifier.size((s * 1.2f).dp).clearAndSetSemantics {}, Alignment.Center) {
        when (way) {
            "apple" -> Canvas(Modifier.size(s.dp)) { scale(this.size.width / 24f, this.size.width / 24f, Offset.Zero) { drawPath(pathOf(APPLE), ink) } }
            "google" -> Canvas(Modifier.size((s * 0.95f).dp)) { scale(this.size.width / 48f, this.size.width / 48f, Offset.Zero) { for ((c, d) in GOOGLE) drawPath(pathOf(d), hex(c)) } }
            else -> Ico("chat", s, ink, fill = true)
        }
    }
}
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
    Sheet(m.title, { if (!done) shell.run("joinSkip"); shell.merge = null }, stay = true, locked = busy) {          // 連結不能把它收掉：收掉等於替他答了「先不要合」
        val shut = LocalClose.current
        V(2, Modifier.fillMaxWidth(), Alignment.CenterHorizontally) { SideOf(m.from); Ico("arrow-r", 16, Ink2, Modifier.graphicsLayer { rotationZ = 90f }); SideOf(m.to) }
        T(m.text, tBody); T(m.note, tNote, Ink2); why?.let { BadLine(it) }
        H(10) { Btn(m.no, Kind.GHOST, Modifier.weight(1f), wide = true, on = !busy) { shut() }; Btn(if (busy) m.busy else m.yes, Kind.INK, Modifier.weight(1f), wide = true, busy = busy) { busy = true; why = null; done = true; shell.scope.launch { val w = shell.joinGo(); busy = false; if (w != null) { why = w; done = false } } } }
    }
}
@Composable private fun SideOf(s: JoinStep.Side) = H(12, Modifier.fillMaxWidth().round(Shelf).padding(15.dp).semantics(mergeDescendants = true) {}) { WayMark(s.way, 24); V(2, Modifier.weight(1f)) { T(s.name, ming(18)); T(s.note, tNote, Ink2) } }

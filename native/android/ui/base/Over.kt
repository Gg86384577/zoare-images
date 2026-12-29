package tw.zoare.mall

import androidx.compose.animation.core.*
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.*
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.Velocity
import androidx.compose.ui.unit.dp
import kotlin.math.PI
import kotlin.math.sin
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

// 蓋在頁面上的：從下面升上來的面板、再問一次的小視窗、跳出來的一句話、飛進購物車的商品

/** 最上層：面板、小視窗都放到這裡畫，才會蓋住分頁列 */
class Layers { val list = mutableStateListOf<Layer>() }
class Layer(val back: () -> Boolean, val draw: @Composable () -> Unit)
val LocalLayers = staticCompositionLocalOf { Layers() }
@Composable internal fun Lifted(back: () -> Boolean, content: @Composable () -> Unit) {
    val all = LocalLayers.current; val now by rememberUpdatedState(content); val stop by rememberUpdatedState(back); val place = LocalPlace.current
    DisposableEffect(Unit) { val l = Layer({ stop() }) { CompositionLocalProvider(LocalPlace provides place) { now() } }; all.list += l; onDispose { all.list -= l } }
}

/** 面板裡面用的：關掉它 */
val LocalClose = compositionLocalOf<() -> Unit> { {} }
/** 從下面升上來的一張：往下拉、點旁邊、按返回就關。stay＝裡面有打到一半的字，連結進來的時候也留著；locked＝正在送，先不能關；full＝一開就到最高。
 *  dress＝這一張長什麼樣子（玻璃，或店面自己的顏色）。裡面拿得到 grab（抓著可以往下拉的地方，給標題那一塊）和 shut（按叉叉） */
@Composable fun Raised(name: String, close: () -> Unit, stay: Boolean = false, locked: Boolean = false, full: Boolean = false, dress: Modifier, body: @Composable ColumnScope.(grab: Modifier, shut: () -> Unit) -> Unit) {
    val shell = LocalShell.current; val place = LocalPlace.current; var leave by remember { mutableStateOf(false) }; val keep by rememberUpdatedState(stay)
    LaunchedEffect(Unit) { val was = shell.fold; snapshotFlow { shell.fold }.collect { if (it != was && !keep) leave = true } }
    DisposableEffect(Unit) { shell.sheets++; onDispose { shell.sheets-- } }
    DisposableEffect(stay) { if (stay) { shell.held++; shell.draft("$place+", true) }; onDispose { if (stay) { shell.held--; shell.draft("$place+", false) } } }
    Lifted({ if (!locked) leave = true; true }) {
        val edge = LocalEdges.current; val at = remember { Animatable(0f) }; val scope = rememberCoroutineScope(); var tall by remember { mutableFloatStateOf(1f) }; val still = LocalStill.current; val keys = LocalFocusManager.current
        LaunchedEffect(leave) { if (leave) { keys.clearFocus(); at.animateTo(0f, if (still) snap() else tween(240, easing = FastOutLinearInEasing)); close() } else at.animateTo(1f, if (still) snap() else bounce(0.4, 0.88)) }
        fun pull(dy: Float): Float { val next = (at.value - dy / tall).coerceIn(0f, 1f); val used = (at.value - next) * tall; scope.launch { at.snapTo(next) }; return used }
        fun drop(v: Float) { if (!locked && (at.value < 0.72f || v > 1600)) leave = true else scope.launch { at.animateTo(1f, glide()) } }
        val drag = remember(locked) { object : NestedScrollConnection {
            override fun onPreScroll(available: Offset, source: NestedScrollSource) = if (!locked && available.y < 0 && at.value < 1f) Offset(0f, pull(available.y)) else Offset.Zero
            override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource) = if (!locked && available.y > 0 && source == NestedScrollSource.UserInput) Offset(0f, pull(available.y)) else Offset.Zero
            override suspend fun onPreFling(available: Velocity): Velocity { if (at.value < 1f) { drop(available.y); return available }; return Velocity.Zero }
        } }
        Box(Modifier.fillMaxSize()) {
            Box(Modifier.fillMaxSize().graphicsLayer { alpha = at.value.coerceAtMost(1f) * 0.32f }.background(Ink).pointerInput(locked) { detectTapGestures { if (!locked) leave = true } }.clearAndSetSemantics {})
            Column(Modifier.align(Alignment.BottomCenter).padding(top = edge.top + if (full) 12.dp else 24.dp).fillMaxWidth().then(if (full) Modifier.fillMaxHeight() else Modifier).onSizeChanged { tall = maxOf(1f, it.height.toFloat()) }.offset { IntOffset(0, ((1 - at.value) * tall).toInt()) }.then(dress).pointerInput(Unit) { detectTapGestures {} }.padding(bottom = maxOf(edge.bottom, edge.keys)).nestedScroll(drag).semantics { paneTitle = name }) {
                CompositionLocalProvider(LocalClose provides { leave = true }) { body(Modifier.draggable(rememberDraggableState { if (!locked) pull(it) }, Orientation.Vertical, onDragStopped = { drop(it) })) { if (!locked) leave = true } }
            }
        }
    }
}
/** 一般的面板：玻璃底，標題＋內容，高度剛好。foot＝一直貼在最下面的按鈕：長的面板不用滑到底才按得到 */
@Composable fun Sheet(title: String, close: () -> Unit, stay: Boolean = false, locked: Boolean = false, foot: (@Composable RowScope.() -> Unit)? = null, content: @Composable ColumnScope.() -> Unit) = Raised(title, close, stay, locked, dress = Modifier.glass(RoundedCornerShape(topStart = 26.dp, topEnd = 26.dp), 0.86f, 24.dp)) { grab, shut ->
    Column(grab.padding(horizontal = Side)) {
        Box(Modifier.align(Alignment.CenterHorizontally).padding(top = 8.dp).size(38.dp, 5.dp).background(Hair2, CircleShape))
        H(12, Modifier.fillMaxWidth().padding(top = 6.dp, bottom = 2.dp)) { T(title, ming(20).loose(1.4), mod = Modifier.weight(1f).semantics { heading() }); RoundIcon("x", "關閉", run = shut) }
    }
    Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()).padding(horizontal = Side).padding(top = 6.dp, bottom = 18.dp), Arrangement.spacedBy(12.dp), content = content)
    if (foot != null) { Hair(Ink.copy(alpha = 0.12f)); Row(Modifier.fillMaxWidth().padding(horizontal = Side).padding(top = 12.dp, bottom = 16.dp), Arrangement.spacedBy(10.dp), Alignment.CenterVertically, foot) }
}
/** 再問一次的小視窗。no 是空的就只有一顆按鈕；danger＝真的要刪掉的。先做 yes 才關：yes 裡面常常要看「剛剛問的是哪一個」，關了就沒了 */
@Composable fun Asks(ask: Sure?, danger: Boolean = false, close: () -> Unit, yes: () -> Unit) {
    if (ask == null) return
    Lifted({ close(); true }) {
        val at = remember { Animatable(0f) }; val still = LocalStill.current; LaunchedEffect(Unit) { at.animateTo(1f, if (still) snap() else slap()) }
        Box(Modifier.fillMaxSize(), Alignment.Center) {
            Box(Modifier.fillMaxSize().graphicsLayer { alpha = at.value.coerceIn(0f, 1f) * 0.36f }.background(Ink).pointerInput(Unit) { detectTapGestures { if (ask.no.isNotEmpty()) close() } }.clearAndSetSemantics {})
            Column(Modifier.padding(36.dp).widthIn(max = 340.dp).graphicsLayer { scaleX = 0.9f + 0.1f * at.value; scaleY = scaleX; alpha = at.value.coerceIn(0f, 1f) }.glass(RoundedCornerShape(26.dp), 0.88f, 24.dp).pointerInput(Unit) { detectTapGestures {} }.padding(22.dp).semantics { paneTitle = ask.title }, Arrangement.spacedBy(10.dp)) {
                Title(ask.title, 21)
                if (ask.text.isNotEmpty()) T(ask.text, tWord, Ink3)
                H(10, Modifier.padding(top = 8.dp)) { if (ask.no.isNotEmpty()) Btn(ask.no, Kind.SOFT, Modifier.weight(1f), wide = true, run = close); Btn(ask.yes, if (danger) Kind.STAMP else Kind.INK, Modifier.weight(1f), wide = true) { yes(); close() } }
            }
        }
    }
}

/** 跳出來的一句話：一張玻璃卡，左邊一塊黑底的圖示。up＝離下面多高。只有一句話的那種不擋手指，按得到底下的東西（跟網頁一樣），等一下自己會走；帶一顆按鈕的可以往下滑收掉 */
@Composable fun ToastView(up: androidx.compose.ui.unit.Dp) {
    val shell = LocalShell.current; val t = shell.toast; var shown by remember { mutableStateOf<Toast?>(null) }; val at = remember { Animatable(0f) }; var pull by remember { mutableFloatStateOf(0f) }; val still = LocalStill.current
    LaunchedEffect(t) { if (t != null) { at.snapTo(0f); pull = 0f; shown = t; at.animateTo(1f, if (still) snap() else slap()); delay(t.ms.toLong()); if (shell.toast === t) shell.toast = null } else if (shown != null) { at.animateTo(0f, tween(160)); shown = null } }
    val drag = Modifier.draggable(rememberDraggableState { pull = maxOf(0f, pull + it) }, Orientation.Vertical, onDragStopped = { if (pull > 60) shell.toast = null else pull = 0f })          // 關掉的也會攔手指，所以沒有按鈕的整個不要裝
    shown?.let { x ->
        Box(Modifier.fillMaxWidth().padding(horizontal = 14.dp).padding(bottom = up), Alignment.BottomCenter) {
            H(11, Modifier.fillMaxWidth().graphicsLayer { translationY = (1 - at.value) * 60f + pull; alpha = at.value.coerceIn(0f, 1f); scaleX = 0.92f + 0.08f * at.value; scaleY = scaleX }.then(if (x.action == null) Modifier else drag).glass(RoundedCornerShape(18.dp), 0.9f, 14.dp).padding(start = 7.dp, end = if (x.action == null) 16.dp else 6.dp, top = if (x.action == null) 7.dp else 3.dp, bottom = if (x.action == null) 7.dp else 3.dp).semantics { liveRegion = LiveRegionMode.Polite }) {
                Box(Modifier.size(36.dp).round(Ink, 12), Alignment.Center) { Ico(x.icon, 18, Paper, line = 1.8f) }; T(x.text, tName.semi, mod = Modifier.weight(1f), max = 3)
                if (x.action != null) Box(Modifier.heightIn(min = 44.dp).press { shell.tapToast(x) }.padding(horizontal = 12.dp), Alignment.Center) { Thin(x.action, tName.bold.loose(1.55), Ink) }
            }
        }
    }
}
/** 加入購物車：商品從畫面中間飛進下面的購物車，走弧線、愈飛愈小。seat＝購物車在分頁列的哪裡（0 最左、1 最右） */
@Composable fun FlightView(seat: Float) {
    val shell = LocalShell.current; val f = shell.flight ?: return; val at = remember(f) { Animatable(0f) }; if (LocalStill.current) { shell.flight = null; return }
    LaunchedEffect(f) { at.animateTo(1f, tween(560, easing = FastOutLinearInEasing)); if (shell.flight === f) shell.flight = null }
    BoxWithConstraints(Modifier.fillMaxSize().clearAndSetSemantics {}) {
        val w = constraints.maxWidth; val h = constraints.maxHeight; val half = with(LocalDensity.current) { 75.dp.toPx() }
        Pic(f, 150.dp, mod = Modifier.size(150.dp).graphicsLayer { val t = at.value; translationX = w * (0.5f + (seat - 0.5f) * t) - half; translationY = h * 0.55f + (h * 0.45f - 34 * density) * t * t - 70 * density * sin(t * PI.toFloat()) - half; scaleX = 1 - 0.84f * t; scaleY = scaleX; rotationZ = t * 24; alpha = if (t > 0.96f) 0f else 1f })
    }
}

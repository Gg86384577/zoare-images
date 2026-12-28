package tw.zoare.mall

import androidx.compose.animation.core.*
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.*
import androidx.compose.ui.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.semantics.*
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.util.lerp
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.KSerializer
import kotlinx.serialization.serializer
import tw.zoare.mall.brain.*

/** 螢幕上面、下面被系統用掉的高度，鍵盤打開的時候多高 */
@Immutable data class Edges(val top: Dp = 0.dp, val bottom: Dp = 0.dp, val keys: Dp = 0.dp)
val LocalEdges = compositionLocalOf { Edges() }
/** 鍵盤現在多高：跟著它的動畫一格一格走。now＝動畫走到哪、goal＝系統說最後會多高。
 *  很快地收起來又叫出來，系統偶爾不會再說動畫走到哪：鍵盤已經在了，頁面還以為沒有，正在打的那一格就被蓋住（雲端的模擬手機遇過）。停了快一秒還不一樣，就聽系統最後說的；動畫又動了再跟著它 */
@Composable fun keysHigh(now: Int, goal: Int, lost: () -> Unit = {}): Int {
    var stuck by remember(now) { mutableStateOf(false) }
    LaunchedEffect(now, goal) { if (now == goal) stuck = false else if (!stuck) { delay(700); stuck = true; lost() } }
    return if (stuck) goal else now
}
val BAR = 52.dp                                                            // 最上面那一條（返回、小標題）多高
val TAB = 74.dp                                                            // 最下面那一排分頁多高（連上面留的一點空）

// ---------- 一頁的內容：問大腦要、放進畫面 ----------
/** Load<Home>("home") { m -> … }：資料變了自己重新問一次。first＝手上已經有的第一份 */
@Composable inline fun <reified T : Any> Load(name: String, args: Args = emptyMap(), first: T? = null, noinline content: @Composable (T) -> Unit) = LoadBy(remember { serializer<T>() }, name, args, first, content)
/** 手上這一份是問什麼問到的。連按好幾下、大腦還沒回的時候，畫面上的數字是上一次的，不能拿來加（ProductView、ProxyView） */
val LocalAsked = compositionLocalOf<Args> { emptyMap() }
@Composable fun <T : Any> LoadBy(how: KSerializer<T>, name: String, args: Args, first: T?, content: @Composable (T) -> Unit) {
    val shell = LocalShell.current; var asked by remember(name) { mutableStateOf(args) }; var model by remember(name) { mutableStateOf(shell.peek(how, name, args) ?: first) }; var fault by remember { mutableStateOf<String?>(null) }; var again by remember { mutableIntStateOf(0) }; val seen by rememberUpdatedState(LocalSeen.current)
    LaunchedEffect(name, args, shell.tick, again) {
        // 大腦一次只做一件事：看不到的頁（別的分頁、疊在下面的）晚一點再問，讓看得到的這一頁先拿到。一露臉就馬上問
        if (model != null && !seen) withTimeoutOrNull(700) { snapshotFlow { seen }.first { it } }
        try { val next = shell.brain.decode(how, shell.brain.text(name, args)); shell.forget(name, args); if (next != model) model = next; asked = args; fault = null
        } catch (e: CancellationException) { throw e
        } catch (e: Exception) { if (model == null) fault = (e as? BrainFault)?.text ?: "這一頁的資料讀不出來，請再試一次。" }
    }
    val m = model
    if (m != null) CompositionLocalProvider(LocalAsked provides asked) { content(m) } else if (fault != null) Trouble(fault!!) { fault = null; again++ } else Box(Modifier.fillMaxWidth().heightIn(min = 320.dp), Alignment.Center) { Spin(30, Ink2) }
}

/** 這一頁有打到一半的字：連結要換到這個分頁的時候先留著 */
@Composable fun Drafting(on: Boolean) { val shell = LocalShell.current; val place = LocalPlace.current; DisposableEffect(on, place) { shell.draft(place, on); onDispose { shell.draft(place, false) } } }

/** 填了還沒存（on）就按返回：先做 ask，不要直接走掉 */
@Composable fun Holding(on: Boolean, ask: () -> Unit) { val shell = LocalShell.current; val seen = LocalSeen.current; val now by rememberUpdatedState(ask); DisposableEffect(on && seen) { val mine = { now() }; if (on && seen) shell.hold = mine; onDispose { if (shell.hold === mine) shell.hold = null } } }

// ---------- 疊起來的頁 ----------
private class Card0(val route: Route?) { val at = Animatable(if (route == null) 1f else 0f); var from: Rect? = null; var leaving by mutableStateOf(false) }
/** 往回滑到哪了（0 還沒、1 整頁滑掉了）；安卓的返回手勢會動它 */
class Peel { var at by mutableFloatStateOf(0f) }
/** 一個分頁裡面疊起來的頁。下面的頁都還活著（捲到哪、打到一半的字都在），只是不畫 */
@Composable fun Stack(tab: String, seen: Boolean, peel: Peel, page: @Composable (Route?) -> Unit) {
    val shell = LocalShell.current; val still = LocalStill.current; val want = shell.paths[tab] ?: emptyList()
    val cards = remember { mutableStateListOf(Card0(null)) }; val scope = rememberCoroutineScope()
    LaunchedEffect(want) {
        val had = cards.filter { !it.leaving }.drop(1); val same = had.zip(want).takeWhile { (a, b) -> a.route == b }.size
        val gone = had.drop(same); val fresh = want.drop(same).map { r -> Card0(r).also { it.from = r.zoom?.let(shell.spots::get) } }
        gone.forEach { it.leaving = true }
        // 中間的不用一張一張動：只有最上面那一張有動態
        gone.dropLast(1).forEach { cards.remove(it) }
        fresh.dropLast(1).forEach { it.at.snapTo(1f) }
        cards.addAll(fresh)
        gone.lastOrNull()?.let { g -> scope.launch { if (fresh.isEmpty() && !still && seen) { if (peel.at > 0) g.at.snapTo(1 - peel.at); peel.at = 0f; g.at.animateTo(0f, tween(300, easing = FastOutSlowInEasing)) }; cards.remove(g) } }
        fresh.lastOrNull()?.let { if (still || !seen || (gone.isNotEmpty() && it.route?.zoom == null && want.size <= had.size)) it.at.snapTo(1f) else it.at.animateTo(1f, if (it.from != null) bounce(0.46, 0.9) else tween(340, easing = FastOutSlowInEasing)) }
    }
    val live = cards.filter { !it.leaving }; val top = live.last(); val moving = cards.any { it.at.value < 1f }
    for (c in cards) key(c) {
        val i = cards.indexOf(c); val on = seen && (c == top || c.leaving || ((moving || peel.at > 0) && i >= cards.size - 3))
        CompositionLocalProvider(LocalSeen provides (seen && c == top), LocalPlace provides (c.route?.place(tab) ?: "")) {
            Box(Modifier.fillMaxSize().layout { m, k -> val p = m.measure(k); layout(p.width, p.height) { if (on) p.placeWithLayer(0, 0) {
                val back = if (c == top) peel.at else 0f; val t = c.at.value * (1 - back); val r = c.from
                if (c.route != null && t < 1f) { if (r != null && r.width > 0) grow(r, t, size) else { translationX = size.width * (1 - t); shadowElevation = 24f } }
                else if (c != top) { val over = cards.getOrNull(i + 1); if (over != null && over.from == null) translationX = -size.width * 0.24f * (over.at.value * (1 - if (over == top) peel.at else 0f)) }
            } } }.background(Cream)) { page(c.route) }
        }
    }
}
/** 從那張卡片的位置長大成一整頁 */
private fun GraphicsLayerScope.grow(from: Rect, t: Float, size: Size) {
    val k = lerp(from.width / size.width, 1f, t); scaleX = k; scaleY = k; transformOrigin = TransformOrigin(0f, 0f); translationX = lerp(from.left, 0f, t); translationY = lerp(from.top, 0f, t); alpha = minOf(1f, t * 3f)
    val tall = lerp(from.height / k, size.height, t); val round = lerp(48f, 0f, t) / k; clip = true
    shape = object : Shape { override fun createOutline(size: Size, layoutDirection: LayoutDirection, density: Density) = Outline.Rounded(RoundRect(0f, 0f, size.width, tall, CornerRadius(round))) }
}

// ---------- 一頁的架子 ----------
/** 最上面那張紙：往上長到螢幕外面，往下拉也不會露出白邊。邊是直的，下面有一點點影子 */
fun Modifier.block(color: Color) = drawBehind {
    val up = 900.dp.toPx(); val far = 16.dp.toPx(); drawRect(color, Offset(0f, -up), Size(size.width, size.height + up))
    drawRect(Brush.verticalGradient(listOf(EDGE0.copy(alpha = 0.16f), EDGE0.copy(alpha = 0.07f), EDGE0.copy(alpha = 0.025f), EDGE0.copy(alpha = 0f)), size.height, size.height + far), Offset(0f, size.height), Size(size.width, far))
}
private val EDGE0 = hex("#46180e")
/** 這一頁是哪一張紙（"women"、"cover"…）：分頁列選到的那一格跟著換成同一色 */
@Composable fun Wears(page: String) { val shell = LocalShell.current; if (LocalSeen.current && LocalPlace.current.isEmpty()) SideEffect { if (shell.wear != page) shell.wear = page } }
/** 這一頁的顏色；不在頁面裡的時候是空的 */
val LocalSheen = compositionLocalOf<Sheen?> { null }
/** 浮在頁面上的東西下面，頁面的顏色慢慢蓋上來：底下捲過去的字不會跟它混在一起。tall＝到哪裡為止都蓋住，再往上 30 慢慢變淡 */
@Composable fun Haze(tall: Dp, mod: Modifier = Modifier, color: Color = Cream) = Box(mod.fillMaxWidth().height(tall + 30.dp).background(Brush.verticalGradient(0f to color.copy(alpha = 0f), 30.dp / (tall + 30.dp) to color, 1f to color)))
class Page0(val scroll: ScrollState, val spots: HashMap<String, Float>) {
    var stuck by mutableStateOf(false); var past by mutableStateOf(false); var top = 0f; var room = 0f
    /** 最上面那一條蓋住多高 */
    var over = 0f
    /** 捲到哪一塊（Modifier.spot 記的），放在螢幕上面三分之一的地方；under＝要放在離最上面多遠 */
    suspend fun jump(id: String, under: Float = room * 0.3f) { spots[id]?.let { scroll.animateScrollTo((it - under).toInt().coerceAtLeast(0), glide()) } }
}
val LocalPage = compositionLocalOf<Page0?> { null }
/** 現在畫的是哪一個分頁 */
val LocalTab = compositionLocalOf { "" }
/** 人已經在這個分頁的第一頁，又按了一次下面那排的它：回到最上面 */
@Composable fun Rises(top: suspend () -> Unit) { val n = LocalShell.current.rise[LocalTab.current] ?: 0; val was = remember { intArrayOf(n) }; LaunchedEffect(n) { if (was[0] != n) { was[0] = n; top() } } }
/** 記著這一塊在哪，之後可以捲過來 */
@Composable fun Modifier.spot(id: String): Modifier { val p = LocalPage.current ?: return this; return onGloballyPositioned { p.spots[id] = it.positionInRoot().y - p.top + p.scroll.value } }
/** 這是這一頁的大標：捲過去之後，小標題才出現在最上面那一條 */
@Composable fun Modifier.headline(): Modifier { val p = LocalPage.current ?: return this; val edge = with(LocalDensity.current) { (LocalEdges.current.top + BAR).toPx() }; return semantics { heading() }.onGloballyPositioned { p.past = it.positionInRoot().y + it.size.height - p.top < edge } }

/** 一頁：色塊在最上面（大標在裡面），往下滑、大標離開之後，小標出現在最上面那一條。
 *  flush＝色塊裡整塊都是照片，兩邊不留白；reload＝在最上面再往下拉要做的事；bar＝往下滑會黏在最上面的那一條；dock＝一直貼在最下面的（購買單；分頁的第一頁：玻璃一路鋪到分頁列後面），float＝不貼底，浮在分頁列上面；end＝右上角的按鈕；root＝分頁的第一頁（沒有返回）；under＝黏著的那一條下面再隔多少 */
@Composable fun Framed(title: String, page: String, root: Boolean = false, bar: (@Composable () -> Unit)? = null, dock: (@Composable () -> Unit)? = null, end: (@Composable RowScope.() -> Unit)? = null, start: (@Composable () -> Unit)? = null, state: Page0? = null, gap: Dp = 36.dp, flush: Boolean = false, float: Boolean = false, under: Dp = 10.dp, reload: (suspend () -> Unit)? = null, top: @Composable ColumnScope.() -> Unit, rest: @Composable ColumnScope.() -> Unit) {
    val shell = LocalShell.current; val edge = LocalEdges.current; val scroll = rememberScrollState(); val p = state ?: remember { Page0(scroll, HashMap()) }; val back = rememberBehind(); var foot by remember { mutableStateOf(0.dp) }; val den = LocalDensity.current; val sheen = shell.theme[page]; val still = LocalStill.current; if (root) { Wears(page); Rises { if (still) p.scroll.scrollTo(0) else p.scroll.animateScrollTo(0, glide()) } }; p.over = with(den) { (edge.top + BAR + 4.dp).toPx() }
    CompositionLocalProvider(LocalPage provides p, LocalSheen provides sheen, LocalLight provides (page == "women")) {
        Box(Modifier.fillMaxSize().background(Cream).onGloballyPositioned { p.top = it.positionInRoot().y; p.room = it.size.height.toFloat() }) {
            // 鍵盤升起來的時候，看得到的只剩鍵盤（和跟著上來的那條）上面那一塊：整塊縮到那裡，正在打字的那一格就會自己捲到看得見的地方
            val low = maxOf(foot, edge.bottom + if (root) 96.dp else 0.dp, edge.keys); val up = edge.keys > 0.dp
            val body = @Composable { Column(Modifier.fillMaxSize().padding(bottom = if (up) low else 0.dp).behind(back).background(Cream).verticalScroll(p.scroll).padding(bottom = if (up) 0.dp else low)) {
                Column(Modifier.fillMaxWidth().block(sheen.soft).then(if (flush) Modifier.padding(top = edge.top + BAR) else Modifier.padding(horizontal = Side).padding(top = edge.top + BAR + 8.dp, bottom = 26.dp)), content = top)
                if (bar != null) Box(Modifier.fillMaxWidth().padding(horizontal = Side, vertical = 10.dp).onGloballyPositioned { p.stuck = it.positionInRoot().y - p.top <= with(den) { (edge.top + BAR + 16.dp).toPx() } + 1 }) { bar() }
                Column(Modifier.fillMaxWidth().padding(horizontal = Side).padding(top = if (flush) 24.dp else if (bar == null) 36.dp else under, bottom = 44.dp), Arrangement.spacedBy(gap), content = rest)
            } }
            if (reload != null) Refresh(reload) { body() } else body()
            CompositionLocalProvider(LocalBehind provides back) {
                TopBar(title, p.past || p.stuck, p.scroll.value > with(den) { 6.dp.toPx() }, root, start, end, if (bar != null && p.stuck) bar else null)
                // 浮著的那一條：分頁的第一頁停在分頁列上面，其他的停在螢幕最下面；鍵盤打開就跟著上去
                val lift = if (up) edge.keys + 8.dp else if (root) maxOf(edge.bottom, 10.dp) + TAB else maxOf(edge.bottom, 10.dp) + 4.dp; if (dock != null && float) Lifts(foot - 16.dp)
                if (!up && (root || (dock != null && float))) Haze(maxOf(edge.bottom, 10.dp) + if (root && dock != null && float) TAB + 14.dp else 14.dp, Modifier.align(Alignment.BottomCenter))
                if (dock != null && float) Box(Modifier.align(Alignment.BottomCenter).fillMaxWidth().padding(bottom = lift).onSizeChanged { foot = with(den) { it.height.toDp() } + lift + 16.dp }) { dock() }
                else if (dock != null) Dock(Modifier.align(Alignment.BottomCenter).onSizeChanged { foot = with(den) { it.height.toDp() } }, if (root) lift else 0.dp, dock)
            }
        }
    }
}
@Composable fun rememberPage(): Page0 { val s = rememberScrollState(); return remember { Page0(s, HashMap()) } }
/** 同一個架子，大標就是標題（big＝大標要寫別的，size＝大標多大：購物車那幾頁 32） */
@Composable fun Paged(title: String, page: String, big: String? = null, root: Boolean = false, dock: (@Composable () -> Unit)? = null, end: (@Composable RowScope.() -> Unit)? = null, start: (@Composable () -> Unit)? = null, state: Page0? = null, gap: Dp = 36.dp, float: Boolean = false, reload: (suspend () -> Unit)? = null, size: Number = 34, top: @Composable ColumnScope.() -> Unit, rest: @Composable ColumnScope.() -> Unit) =
    Framed(title, page, root, dock = dock, end = end, start = start, state = state, gap = gap, float = float, reload = reload, top = { T(big ?: title, ming(size), mod = Modifier.headline()); top() }, rest = rest)

/** 最上面那一條：還沒往下滑的時候什麼都不蓋（色塊一路滿到螢幕頂），滑了才鋪一片白白的玻璃 */
@Composable fun TopBar(title: String, past: Boolean, on: Boolean, root: Boolean, start: (@Composable () -> Unit)? = null, end: (@Composable RowScope.() -> Unit)? = null, bar: (@Composable () -> Unit)? = null, wide: Boolean = false, solid: Color? = null) {          // wide＝那一條自己排到兩邊、貼著上面（裝潢的小店面）；solid＝滑了不是玻璃，是一塊平平的顏色（店面預覽的灰框）
    val shell = LocalShell.current; val edge = LocalEdges.current; val a by animateFloatAsState(if (on) 1f else 0f, tween(180), label = "bar"); val b by animateFloatAsState(if (past) 1f else 0f, tween(180), label = "title")
    Box {
        Box(Modifier.matchParentSize().graphicsLayer { alpha = a }.then(if (solid != null) Modifier.background(solid) else Modifier.glass(RectangleShape, 0.84f, 0.dp, Cream)))
        Column(Modifier.fillMaxWidth().padding(top = edge.top)) {
            CompositionLocalProvider(LocalBare provides true, LocalTint provides Ink) { Between(Modifier.fillMaxWidth().height(BAR).padding(start = 8.dp, end = 6.dp)) {
                Row { if (start != null) start() else if (!root) BackTo() }
                T(title, ming(17), mod = Modifier.graphicsLayer { alpha = b }, max = 1)
                Row(verticalAlignment = Alignment.CenterVertically) { end?.invoke(this) }
            } }
            if (bar != null) Box(Modifier.fillMaxWidth().then(if (wide) Modifier else Modifier.padding(horizontal = Side).padding(top = 6.dp, bottom = 10.dp))) { bar() }
        }
        if (solid == null) Box(Modifier.align(Alignment.BottomCenter).fillMaxWidth().height(1.dp).background(Ink.copy(alpha = 0.07f * a)))
    }
}
/** 左上角：箭頭和回去哪裡 */
@Composable private fun BackTo() {
    val shell = LocalShell.current; val place = LocalPlace.current; val first = shell.path.firstOrNull()?.place(shell.tab) == place; val to = if (first) TABS.firstOrNull { it.first == shell.tab }?.second ?: "返回" else "返回"
    H(6, Modifier.height(44.dp).press(say = "返回", deep = 0.94f) { shell.back() }.semantics(mergeDescendants = true) { contentDescription = "返回" }.padding(start = 11.dp, end = 8.dp)) { Ico("arrow-l", 20); T(to, tNote.bold, mod = Modifier.clearAndSetSemantics {}, max = 1) }
}
/** 左邊、中間、右邊三塊。中間的放在正中央；右邊按鈕多、正中央放不下，就靠過去一點，還是太長才省略 */
@Composable private fun Between(mod: Modifier, content: @Composable () -> Unit) = Layout(content, mod) { m, c ->
    val free = c.copy(minWidth = 0, minHeight = 0); val left = m[0].measure(free); val right = m[2].measure(free); val gap = 5.dp.roundToPx(); val from = if (left.width > 0) left.width + gap else 0; val to = c.maxWidth - if (right.width > 0) right.width + gap else 0
    val mid = m[1].measure(free.copy(maxWidth = maxOf(0, to - from))); val x = ((c.maxWidth - mid.width) / 2).coerceIn(from, maxOf(from, to - mid.width))
    layout(c.maxWidth, c.maxHeight) { for ((p, at) in listOf(left to 0, mid to x, right to c.maxWidth - right.width)) p.place(at, (c.maxHeight - p.height) / 2) }
}
/** 一打開就要開哪一張面板（通知帶過來的、拍照用的）：輪到這一頁在畫面上的時候拿走 */
@Composable fun Opens(run: (String) -> Unit) { val shell = LocalShell.current; val seen = LocalSeen.current; val go by rememberUpdatedState(run); LaunchedEffect(shell.panel, seen) { if (seen && shell.panel.isNotEmpty()) { val p = shell.panel; shell.panel = ""; go(p) } } }
/** 下面那條按鈕有多高（從螢幕最底下算起，含鍵盤）：跳出來的那句話停在它上面，不會蓋住要按的東西 */
@Composable fun Lifts(high: Dp) { val shell = LocalShell.current; val me = remember { Any() }; if (LocalSeen.current) DisposableEffect(high) { shell.lifts[me] = high; onDispose { shell.lifts.remove(me) } } }
/** 浮在最下面的那一條：左邊兩行字、右邊一顆按鈕，一片圓圓的玻璃 */
@Composable fun FloatBar(left: @Composable ColumnScope.() -> Unit, right: @Composable () -> Unit) = H(10, Modifier.fillMaxWidth().padding(horizontal = 14.dp).glass(CircleShape).padding(start = 22.dp, end = 8.dp, top = 8.dp, bottom = 8.dp)) {
    Column(Modifier.weight(1f).semantics(mergeDescendants = true) {}, content = left); right()
}
/** 浮在最下面的那一條只有一顆按鈕的時候 */
@Composable fun FloatOne(content: @Composable () -> Unit) = Box(Modifier.fillMaxWidth().padding(horizontal = 14.dp).glass(CircleShape).padding(8.dp)) { content() }
/** 大標下面那一句：前半句粗的 */
@Composable fun LeadIn(s: String) = T(rich(s), tName.loose(1.6), Ink3, Modifier.padding(top = 6.dp))
/** 那一條右邊的按鈕：永遠按得到，還沒選好就帶他去選 */
@Composable fun BarBtn(text: String, kind: Kind = Kind.INK, icon: String? = null, tail: String? = null, on: Boolean = true, busy: Boolean = false, run: () -> Unit) = Btn(text, kind, Modifier.widthIn(min = if (slimmer) 146.dp else 172.dp), icon, tall = true, on = on, busy = busy, tail = tail, run = run)
/** 那一條左邊的錢：NT$ 小小的 */
@Composable fun Sum(n: Int, size: Number = 23) = Row(Modifier.clearAndSetSemantics { contentDescription = nt(n) }) { T("NT$", tTiny.medium, mod = Modifier.alignByBaseline().padding(end = 2.dp), max = 1); Roll(n, fat(size), mod = Modifier.alignByBaseline()) }
/** 購物車、結帳那一條左邊的合計：NT$ 跟數字一樣大 */
@Composable fun BarSum(n: Int) = Roll(n, fat(25).copy(letterSpacing = (-0.3).sp), mod = Modifier.slot(23.75f), text = nt(n))
/** 貼在最下面的購買單：一片白白的玻璃，上面兩個圓角。鍵盤打開的時候跟著上去 */
@Composable fun Dock(mod: Modifier = Modifier, under: Dp = 0.dp, content: @Composable () -> Unit) { val e = LocalEdges.current; val den = LocalDensity.current; var high by remember { mutableStateOf(0.dp) }; Lifts(high); Box(mod.onSizeChanged { high = with(den) { it.height.toDp() } }.fillMaxWidth().padding(bottom = e.keys).glass(RoundedCornerShape(topStart = 26.dp, topEnd = 26.dp), 0.8f).padding(bottom = if (e.keys > 0.dp) 0.dp else maxOf(e.bottom, under))) { content() } }

/** 一段：標題（右邊可以有一句小字）＋內容 */
@Composable fun Part(title: String, side: String? = null, sub: String? = null, mod: Modifier = Modifier, gap: Dp = 16.dp, content: @Composable ColumnScope.() -> Unit) = Column(mod.fillMaxWidth(), Arrangement.spacedBy(gap)) {
    Column { Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(10.dp)) { Title(title, mod = Modifier.weight(1f).alignByBaseline()); if (side != null) T(side, tNote, Ink2, Modifier.alignByBaseline()) }; if (sub != null) T(sub, tNote, Ink2) }
    content()
}

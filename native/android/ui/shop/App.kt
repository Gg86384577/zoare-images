package tw.zoare.mall

import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.SoftwareKeyboardController
import androidx.compose.ui.semantics.*
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import tw.zoare.mall.brain.*

/** 五個分頁（大腦說先不放的那一個就不放） */
val TABS = listOf(Triple("home", "首頁", "home"), Triple("browse", "逛逛", "catalog"), Triple("mall", "我的商城", "store"), Triple("cart", "購物車", "cart"), Triple("me", "我的", "user"))

/** 每一頁要先問大腦哪一份內容。名字跟網頁版的路由、iPhone 版一樣：大腦說「去 order」就是這裡的 order */
fun registerPages() {
    val id: (Args) -> Args = { argsOf("id" to it["id"]) }; val none: (Args) -> Args = { emptyMap() }; val lock = listOf("lock"); fun P(v: String, also: List<String> = emptyList(), args: (Args) -> Args = { it }) = Shell.Page(v, also, args)
    Shell.forms = setOf("checkout", "formula", "listing", "plusone", "mallset", "decorate", "ownitem")          // 整頁都在填的
    Shell.pages = mapOf(
        "cover" to P("cover"), "home" to P("home"),
        "product" to P("product") { argsOf("id" to it["id"], "qty" to 0, "small" to false) },
        "dproduct" to P("dproduct") { argsOf("id" to it["id"], "mode" to "", "picks" to emptyMap<String, Any?>(), "fresh" to true) },
        "wproduct" to P("wproduct") { argsOf("id" to it["id"], "picks" to emptyList<Any?>(), "w" to 350) },
        "checkout" to P("checkout") { argsOf("line" to (it["line"] ?: "")) }, "paid" to P("paid", args = id),
        "orders" to P("orders") { argsOf("status" to (it["status"] ?: "all")) }, "order" to P("order", args = id),
        "pools" to P("pools", args = none), "member" to P("member", args = none), "wish" to P("wish") { argsOf("zone" to (it["zone"] ?: "")) }, "help" to P("help", args = none),
        "storefront" to P("storefront", lock) { argsOf("w" to 390, "cat" to "", "q" to "") }, "library" to P("library", lock) { argsOf("zone" to (it["zone"] ?: "zoare"), "platform" to "") },
        "formulas" to P("formulas", lock) { argsOf("cost" to 300) }, "formula" to P("formula", lock) { argsOf("id" to (it["id"] ?: "new"), "mode" to "", "round" to "", "vals" to emptyMap<String, Any?>()) },
        "listing" to P("listing", lock) { argsOf("id" to it["id"], "at" to "") }, "plusone" to P("plusone", lock) { argsOf("ways" to emptyMap<String, Any?>()) }, "mallset" to P("mallset", lock, none),
        "decorate" to P("decorate", listOf("lock", "decoFace")) { argsOf("tab" to (it["tab"] ?: "style")) }, "ownitem" to P("ownForm", lock) { argsOf("id" to (it["id"] ?: "")) },
    )
}
@Composable private fun Root(tab: String) { when (tab) { "home" -> HomeView(); "browse" -> BrowseView(); "cart" -> CartView(); "me" -> MeView(); else -> MallView() } }
@Composable private fun Body(r: Route) { val id = r.params["id"] as? String ?: ""; when (r.name) { "product" -> ProductView(id); "wproduct" -> LookView(id); "dproduct" -> ProxyView(id)
    "checkout" -> CheckoutView(r.params.str("line") ?: "", r.params.str("why")); "paid" -> PaidView(id, r.params.str("notice") ?: ""); "orders" -> OrdersView(r.params.str("notice") ?: "", r.params.yes("left"), r.params.str("status") ?: "all"); "order" -> OrderView(id)
    "pools" -> PoolsView(); "member" -> MemberView(); "wish" -> WishView(r.params.str("zone") ?: "", r.params.str("tab") ?: "ask"); "help" -> HelpView()
    "storefront" -> MallOnly { StorefrontView(r.params.str("p") ?: "", r.params.yes("share")) }
    "library" -> MallOnly { LibraryView(r.params.str("zone") ?: "zoare") }; "formulas" -> MallOnly { FormulasView() }; "formula" -> MallOnly { FormulaView(id.ifEmpty { "new" }) }; "listing" -> MallOnly { ListingView(id) }
    "plusone" -> MallOnly { PlusView(r.params.str("by") ?: "") }; "mallset" -> MallOnly { MallsetView() }; "decorate" -> MallOnly { DecorateView(r.params.str("tab") ?: "") }; "ownitem" -> MallOnly { OwnItemView(id) }
    else -> Soon(r.name) } }
@Composable private fun Soon(name: String) = Paged(name, "cover", top = {}) { T("這一頁還沒做好", tWord, Ink2) }

/** 安卓的返回：先關面板，再退一頁，再回首頁；都沒有了才離開 app */
class Backs(val shell: Shell, val layers: Layers, val peel: Peel) {
    val on: Boolean get() = layers.list.isNotEmpty() || (shell.stage == Shell.Stage.Inside && (shell.path.isNotEmpty() || shell.tab != shell.home))
    /** 這一下會退掉一頁（要跟著手指滑） */
    val page: Boolean get() = layers.list.isEmpty() && shell.path.isNotEmpty() && shell.hold == null
    fun go() { val top = layers.list.lastOrNull(); if (top != null) top.back() else if (shell.path.isNotEmpty()) shell.back() else shell.pick(shell.home) }
}

/** 最外面：還在打開 → 還沒登入（只看得到封面）→ 進來了 */
@Composable fun App(shell: Shell, pics: Pics, edges: Edges, still: Boolean = false, layers: Layers = remember { Layers() }, peel: Peel = remember { Peel() }) {
    CompositionLocalProvider(LocalShell provides shell, LocalPics provides pics, LocalEdges provides edges, LocalStill provides still, LocalLayers provides layers, LocalSoftwareKeyboardController provides letGo(edges.keys > 0.dp)) {
        val back = rememberBehind(); LaunchedEffect(Unit) { shell.open() }
        BoxWithConstraints(Modifier.fillMaxSize().background(Cream)) { CompositionLocalProvider(LocalRoom provides maxWidth, LocalTall provides maxHeight) {
            // 面板、小視窗打開的時候，旁白只念最上面那一張，摸不到後面的
            fun hush(on: Boolean) = if (on) Modifier.clearAndSetSemantics {} else Modifier
            Box(Modifier.fillMaxSize().then(hush(layers.list.isNotEmpty())).behind(back)) {
                // 新的那一頁先放好在底下，舊的那一層自己走開：紙套往下抽開，登入頁淡掉。登出的時候反過來，登入頁蓋上來
                var fresh by remember { mutableStateOf(true) }; val opening = shell.stage == Shell.Stage.Opening; LaunchedEffect(opening) { if (!opening) { delay(1500); fresh = false } }
                AnimatedContent(shell.stage, transitionSpec = {
                    val soft = tween<Float>(if (still) 180 else 420); val z = when (targetState) { Shell.Stage.Opening -> 0f; is Shell.Stage.Login -> -1f; Shell.Stage.Inside -> -2f }          // 紙套在最外面，再來登入頁，最裡面是首頁
                    when {
                        initialState == Shell.Stage.Opening -> ContentTransform(EnterTransition.None, if (still) fadeOut(soft) else slideOutVertically(tween(980, easing = CubicBezierEasing(0.62f, 0.02f, 0.2f, 1f))) { it + it / 8 }, z)
                        targetState is Shell.Stage.Login -> ContentTransform(fadeIn(tween(250)), ExitTransition.KeepUntilTransitionsFinished, z)
                        else -> ContentTransform(EnterTransition.None, fadeOut(soft), z)
                    }
                }, contentKey = { it::class }, label = "stage") { s -> when (s) { Shell.Stage.Opening -> Splash(); is Shell.Stage.Login -> LoginView(s.why, fresh); Shell.Stage.Inside -> Tabs(peel) } }
            }
            Doorway()
            CompositionLocalProvider(LocalBehind provides back) {
                for (l in layers.list) key(l) { Box(Modifier.fillMaxSize().then(hush(l !== layers.list.last()))) { l.draw() } }
                val shown = TABS.filter { shell.badges[it.first] != Shell.HIDDEN }; FlightView((shown.indexOfFirst { it.first == "cart" } + 0.5f) / shown.size.coerceAtLeast(1))
                // 跳出來的那句話停在下面那條按鈕（購買單、合計、鍵盤）上面；面板開著的時候，留面板最下面那排按鈕的位置
                val low = maxOf(edges.bottom, edges.keys)
                val up by animateDpAsState(if (layers.list.isNotEmpty()) low + 90.dp else if (shell.stage != Shell.Stage.Inside) maxOf(low + 24.dp, minOf(shell.lift + 10.dp, maxHeight - 130.dp)) else maxOf(shell.lift + 10.dp, edges.keys + 14.dp, edges.bottom + if (shell.path.isEmpty()) 92.dp else 40.dp), label = "toast")
                Box(Modifier.align(Alignment.BottomCenter)) { ToastView(up) }
            }
        } }
    }
}
/**
 * 安卓把鍵盤收起來，游標還留在那一格：這裡幫它放掉，「寫完離開那一格」才會跟 iPhone 一樣（存起來、收起來的東西再打開）。換到另一格、有的手機鍵盤會閃一下再上來，所以等它真的收好了才放。
 * 收起來的前後又點同一格：輸入框會再叫一次鍵盤，慢的手機要等一下才上來。這時候放掉游標，鍵盤就不出來了，所以點過之後的 2.5 秒先不放；要放的那一刻也再看一次，剛好在這時候點的也算。回傳的就是輸入框叫鍵盤用的那一個。
 */
@Composable private fun letGo(typing: Boolean): SoftwareKeyboardController {
    val focus = LocalFocusManager.current; val board = LocalSoftwareKeyboardController.current
    var typed by remember { mutableStateOf(false) }; var calls by remember { mutableIntStateOf(0) }; var again by remember { mutableStateOf(false) }
    LaunchedEffect(calls) { if (calls > 0) { delay(2500); again = false } }
    LaunchedEffect(typing, again) { if (typing) typed = true else if (typed && !again) { delay(260); if (!again) { typed = false; focus.clearFocus() } } }
    return remember(board) { object : SoftwareKeyboardController {
        override fun show() { again = true; calls++; board?.show() }
        override fun hide() { board?.hide() }
    } }
}
/** 打開的那一下：外面一層紙套；畫面好了就往下抽開，裡面是那一櫃貓（登入過的是首頁）。網路慢、開比較久的時候說一聲，不會像當掉 */
@Composable private fun Splash() {
    val edge = LocalEdges.current; var slow by remember { mutableStateOf(false) }; LaunchedEffect(Unit) { delay(4000); slow = true }
    Box(Modifier.fillMaxSize().sleeve().semantics { contentDescription = "ZOARÉ" }) { AnimatedVisibility(slow, Modifier.align(Alignment.BottomCenter).padding(bottom = edge.bottom + 64.dp), enter = fadeIn(), exit = fadeOut()) { H(10) { Spin(18); T("還在打開，再等一下", tWord.bold) } } }
}
/** 分頁：逛過的都留著（捲到哪、打到一半的字都在） */
@Composable private fun Tabs(peel: Peel) {
    val shell = LocalShell.current; val edge = LocalEdges.current; val been = remember { mutableStateListOf(shell.home) }; if (shell.tab !in been) SideEffect { been += shell.tab }; val back = rememberBehind(); Tick(shell.tab)
    Box(Modifier.fillMaxSize()) {
        Box(Modifier.fillMaxSize().behind(back)) { for (t in been) key(t) { CompositionLocalProvider(LocalTab provides t) { Stack(t, t == shell.tab, peel) { r -> if (r == null) Root(t) else Body(r) } } } }
        val down by animateFloatAsState(if (shell.path.isEmpty() && edge.keys == 0.dp) 0f else 1f, tween(260, easing = FastOutSlowInEasing), label = "tabs")
        if (down < 1f) CompositionLocalProvider(LocalBehind provides back) { TabBar(Modifier.align(Alignment.BottomCenter).padding(horizontal = 14.dp).padding(bottom = maxOf(edge.bottom, 10.dp) + 2.dp).graphicsLayer { translationY = down * 120.dp.toPx() }) }
    }
}
/** 下面那一排：一條浮著的玻璃，選到的那一塊會滑過去 */
@Composable private fun TabBar(mod: Modifier) {
    val shell = LocalShell.current; val shown = TABS.filter { shell.badges[it.first] != Shell.HIDDEN }; val i = shown.indexOfFirst { it.first == shell.tab }.coerceAtLeast(0); val x by animateFloatAsState(i.toFloat(), glide(), label = "tab"); val cell by animateColorAs(shell.theme[shell.wear].soft)
    Row(mod.fillMaxWidth().height(64.dp).glass(CircleShape).padding(5.dp).drawBehind { val w = size.width / shown.size; drawRoundRect(cell, Offset(x * w, 0f), Size(w, size.height), CornerRadius(size.height / 2)) }) {
        for ((id, name, icon) in shown) {
            val on = id == shell.tab; val n = shell.badges[id] ?: 0; val ink = if (on) Ink else Ink2
            Column(Modifier.weight(1f).fillMaxHeight().press(role = Role.Tab, deep = 0.92f) { shell.pick(id) }.semantics(mergeDescendants = true) { selected = on; contentDescription = if (n > 0) "$name，$n" else name }, Arrangement.spacedBy(2.dp, Alignment.CenterVertically), Alignment.CenterHorizontally) {
                Box { Ico(icon, 23, ink, bold = on); if (n > 0) Box(Modifier.align(Alignment.TopEnd).offset(11.dp, (-5).dp).defaultMinSize(17.dp, 17.dp).background(StampRed, CircleShape).padding(horizontal = 4.dp), Alignment.Center) { T(if (n > 99) "99+" else "$n", slim(11), Paper, max = 1) } }
                T(name, tTiny.sized(androidx.compose.ui.unit.TextUnit(11f, androidx.compose.ui.unit.TextUnitType.Sp)).let { if (on) it.bold else it.medium }, ink, Modifier.clearAndSetSemantics {}, max = 1)
            }
        }
    }
}

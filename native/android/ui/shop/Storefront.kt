package tw.zoare.mall

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import tw.zoare.mall.brain.*

/** 從店裡打開的是哪一張 */
private sealed interface FromShop { class Buy(val what: Buying) : FromShop; object Report : FromShop; object Share : FromShop }
@Serializable private data class OpenSaid(val text: String)

/** 客人看到的樣子：照裝潢調好的畫出來，每顆按鈕都能真的按按看。
 *  上面那一條、下面兩顆按鈕是給賣家自己用的，中間才是客人看到的畫面 */
@Composable fun StorefrontView(p: String = "", shares: Boolean = false) = BoxWithConstraints(Modifier.fillMaxSize().background(Paper)) {
    val shell = LocalShell.current; val edge = LocalEdges.current; var cat by remember { mutableStateOf("") }; val find = remember { mutableStateOf("") }; var panel by remember { mutableStateOf<FromShop?>(null) }; val back = rememberBehind(); val state = rememberLazyListState(); val den = LocalDensity.current; var foot by remember { mutableStateOf(0.dp) }; val wide = maxWidth
    Load<Front>("storefront", argsOf("w" to wide.value.toDouble(), "cat" to cat, "q" to find.value)) { m ->
        val s = m.face
        if (s == null) Box(Modifier.fillMaxSize().padding(horizontal = Side), Alignment.Center) { Trouble("還沒開店\n先幫商城取個名字，這裡才有東西可以看。", "store", "去開店") { shell.toTab("mall") } }
        else {
            val sk = remember(s.ink, s.id, s.sign) { Skin(s) }; val line by rememberUpdatedState(s.parts.firstOrNull { it.id == "line" }?.text)
            val taps = remember { ShopTaps(find, { panel = FromShop.Buy(Buying(it.id)) }, { panel = FromShop.Buy(Buying(it.id)) }, { panel = FromShop.Buy(Buying(it.id, true)) }, { line?.let { shell.copy(it, "LINE ID 複製好了") } }, { panel = FromShop.Report }, { cat = it }) }
            // 從某個商品的「看客人點開的樣子」進來：直接打開那個商品；從「分享店面」進來：直接打開分享
            LaunchedEffect(Unit) { delay(450); if (shares) panel = FromShop.Share else if (p.isNotEmpty()) { val gone = try { shell.brain.view<StoreItem>("storeItem", argsOf("id" to p)).gone } catch (_: BrainFault) { null }; if (gone != null) shell.say(gone, "info") else panel = FromShop.Buy(Buying(p)) } }
            Box(Modifier.fillMaxSize().behind(back).background(Shelf)) { StoreFace(s, wide, taps, state = state, top = edge.top + BAR, foot = maxOf(foot, edge.keys), lead = { m.strip?.let { t -> Strip0(t) } }, mod = Modifier.fillMaxSize()) }
            CompositionLocalProvider(LocalBehind provides back) { Dock(Modifier.align(Alignment.BottomCenter).onSizeChanged { foot = with(den) { it.height.toDp() } }) {
                H(10, Modifier.padding(horizontal = Side).padding(top = 12.dp, bottom = 8.dp)) { Btn("改裝潢", Kind.GHOST, Modifier.weight(1f), "edit", tall = true, wide = true) { shell.go("decorate") }; Btn("分享給客人", Kind.INK, Modifier.weight(1f), "share", tall = true, wide = true) { panel = FromShop.Share } }
            } }
            when (val w = panel) { is FromShop.Buy -> BuySheet(w.what, sk) { panel = null }; FromShop.Report -> ReportSheet { panel = null }; FromShop.Share -> ShareSheet { panel = null }; null -> {} }
        }
    }
    CompositionLocalProvider(LocalBehind provides back) { TopBar("客人看到的樣子", true, state.canScrollBackward, false) }
}
/** 最上面那一條：現在開著沒有、還差什麼 */
@Composable private fun Strip0(t: Front.Strip) { val shell = LocalShell.current
    H(12, Modifier.fillMaxWidth().padding(horizontal = Side).padding(top = 6.dp, bottom = 14.dp)) {
        T(buildAnnotatedString { withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append(t.title) }; append("，" + t.text) }, tNote, mod = Modifier.weight(1f))
        t.word?.let { w -> Btn(w, Kind.SOFT, back = Paper) { when (t.go) { "open" -> shell.scope.launch { shell.ask<OpenSaid>("openNow")?.let { shell.say(it.text, "store") } }; "library" -> shell.go("library"); "mall" -> shell.toTab("mall"); else -> shell.go("decorate", argsOf("tab" to "text")) } } }
    }
}

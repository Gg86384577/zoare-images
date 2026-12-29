package tw.zoare.mall

import androidx.compose.animation.*
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import tw.zoare.mall.brain.*
import kotlin.math.ceil

/** 前面粗、後面細的一句 */
internal fun leadText(lead: String, text: String) = buildAnnotatedString { withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append(lead) }; append(text) }
@Serializable class SaidText(val text: String)

// ---------- IP批發 ----------
/** 批發商品頁：大圖 → 倒數 → 品名 → 價格＋VIP → 規格 → 尺寸 → 一次買幾個 → 湊單進度 → 同款 → 同系列 → 上架到我的商城 */
@Composable fun ProductView(id: String) {
    var qty by remember(id) { mutableIntStateOf(0) }; var small by remember(id) { mutableStateOf(false) }
    Load<Product>("product", argsOf("id" to id, "qty" to qty, "small" to small)) { m ->
        val n = if (qty == 0 || LocalAsked.current["qty"] == qty) m.qty ?: 0 else qty          // 按得比大腦回得快：先照手指按到的數量
        if (m.gone != null) Gone(m.gone) else ProductBody(m, n, { qty = it }) { qty = 0; small = it }
    }
}
@Composable private fun ProductBody(m: Product, n: Int, count: (Int) -> Unit, lot: (Boolean) -> Unit) {
    val shell = LocalShell.current; var ask by remember { mutableStateOf<Ask?>(null) }
    var busy by remember { mutableStateOf(false) }          // 正在放進購物車：很快連按兩下，只放一次
    fun add() {
        if (busy) return
        busy = true
        shell.scope.launch { val r = shell.ask<Added>("cartAdd", argsOf("id" to (m.id ?: ""), "qty" to maxOf(1, n), "small" to (m.small ?: false))); if (r != null) { shell.flight = m.shots?.firstOrNull(); shell.say(r.text, "cart", "去看看") { shell.toTab("cart") }; delay(500) }; busy = false }
    }
    ProductPage(m.id ?: "", m.name ?: "", m.nice ?: "", m.big ?: 27, m.series ?: "", m.by ?: emptyList(), "jp", m.shots ?: emptyList(), m.fav ?: false, m.share, m.left, until = m.until,
        foot = { m.cta?.let { c -> BuyBar(c.note, c.sum, c.label, c.ok, add = { add() }, left = if (c.ok) { { val u = m.unit?.u ?: 1; Counter(n, "個", n > u, c.plus, back = Ink.copy(alpha = 0.055f)) { d -> count(maxOf(u, n + d * u)) } } } else null) } },
        first = {
            PriceBox(m.price ?: 0, "／${m.tag ?: "個"}", note = m.vip?.let { v -> { SideNote(v.title, v.text, shell.theme["lemon"].soft, if (v.go) { { shell.go("member") } } else null) } })
            m.planned?.let { T(it, fine(13, 18.85).semi, Ink, Modifier.padding(top = 12.dp)) }
            SpecTable(m.rows ?: emptyList(), Modifier.padding(top = 24.dp), m.ask?.let { { ask = it } })
        }) {
        m.size?.let { s -> Sect0("尺寸規格", "放在方格紙上比給你看", spot = "s1") { SizePart(s) } }
        m.unit?.let { UnitPart(m, it, lot) }
        m.pool?.let { PoolPart(it) }
        m.family?.let { FamilyShelf(it, m.id ?: "") }
        m.more?.takeIf { it.isNotEmpty() }?.let { xs -> Sect0("更多${m.series ?: ""}", more = "看全部", go = { shell.toTab("browse", argsOf("q" to (m.series ?: ""), "line" to "jp")) }) { CardShelf(xs, "more") } }
        m.sell?.let { SellBox(m, it) }
    }
    ask?.let { LineSheet(it) { ask = null } }
}
@Composable private fun UnitPart(m: Product, u: Product.Unit, lot: (Boolean) -> Unit) = Sect0(u.title, u.text, spot = "s2") {
    val shell = LocalShell.current
    UnitDots(u, m.shots?.firstOrNull())
    m.lots?.let { lots -> V(8, Modifier.fillMaxWidth()) {
        Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), Arrangement.spacedBy(8.dp)) { for (l in lots) LotBox(l, l.small == (m.small ?: false), Modifier.weight(1f).fillMaxHeight()) { lot(l.small) } }
        m.lotNote?.let { T(it, fine(13, 18.85), Ink2) }
    } }
    m.rule?.let { r -> V(10, Modifier.fillMaxWidth()) {
        T(r.text, fine(14, 19.6)); r.pct?.let { Bar(it, 10.dp, least = 4) }
        r.sum?.let { s -> T(buildAnnotatedString { append(s); withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append(r.tail ?: "") } }, fine(14, 21.7)) }
        r.go?.let { Thread1(it, fine(15, 21).semi) { shell.go("member") } }
    } }
}
/** 整箱／少量：兩張選項卡，直接比「每個多少、一次買幾個、湊單目標」 */
@Composable private fun LotBox(l: Product.Lot, on: Boolean, mod: Modifier, run: () -> Unit) = Box(mod.press(role = Role.RadioButton, run = run).round(Paper, 10).border(if (on) 2.dp else 1.dp, if (on) Ink else Hair2, RoundedCornerShape(Round.field)).semantics(mergeDescendants = true) { selected = on }.padding(horizontal = 14.dp, vertical = 13.dp)) {
    V(3, Modifier.fillMaxWidth()) { T(l.title, ming(17).loose(1.4), max = 1); Yen(l.n, 30, 12, false); Column { for (x in l.lines) T(x, fine(12, 18.6).semi, Ink2, max = 1, shrink = 0.8f) } }
    if (on) Box(Modifier.align(Alignment.TopEnd)) { Dot("check", 18) }
}
/** 一組一組排給你看：選了幾組就排幾組（最多畫 3 組），後面寫再加一次會變幾個 */
@OptIn(ExperimentalLayoutApi::class) @Composable private fun UnitDots(u: Product.Unit, shot: Shot?) = FlowRow(Modifier.fillMaxWidth().clearAndSetSemantics { contentDescription = "現在選了 ${u.groups * u.u} 個，一組 ${u.u} 個，${u.next}" }, Arrangement.spacedBy(8.dp), Arrangement.spacedBy(8.dp)) {
    val shown = minOf(u.groups, if (u.u > 6) 2 else 3)
    for (i in 0 until if (u.u > 6) 2 else 3) AnimatedVisibility(i < shown, enter = scaleIn(slap(), 0.5f) + fadeIn(tween(120)), exit = scaleOut(tween(140), 0.5f) + fadeOut(tween(120))) { UnitGroup(u.u, shot) }
    if (u.groups > shown) T("…共 ${u.groups} 組", fine(14, 19.6).bold, mod = Modifier.align(Alignment.CenterVertically), max = 1)
    T(u.next, fine(13, 18.85), Ink2, Modifier.align(Alignment.CenterVertically).padding(start = 2.dp), max = 1)
}
/** 一組：12 個以內直接把商品排出來，更多就畫箱子加數字 */
@Composable private fun UnitGroup(n: Int, shot: Shot?) {
    if (n <= 12 && shot != null) {
        val cols = if (n > 6) ceil(n / 2.0).toInt() else n
        V(2, Modifier.round(Shelf, 10).padding(horizontal = 10.dp, vertical = 8.dp)) { for (r in 0 until (n + cols - 1) / cols) H(2) { for (c in 0 until minOf(cols, n - r * cols)) Pic(shot, 38.dp, shadow = false, mod = Modifier.size(34.dp, 38.dp)) } }
    } else H(8, Modifier.round(Shelf, 10).padding(horizontal = 14.dp, vertical = 10.dp)) { Ico("box", 20); T("$n", fat(22)) }
}
@Composable private fun PoolPart(p: Product.PoolPart) { val shell = LocalShell.current
    Sect0(p.title, more = if (p.pool != null) "看全部" else null, go = { shell.go("pools") }) {
        p.pool?.let { PoolBox(it) }; p.text?.let { T(leadText(p.lead ?: "", it), fine(15, 24)) }
        if (p.notes.isNotEmpty()) V(10, Modifier.fillMaxWidth()) { p.notes.forEachIndexed { i, n -> Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(10.dp)) { No(i + 1, mod = Modifier.padding(top = 1.dp)); T(n, if (i == 2) fine(14, 21.7).bold else fine(14, 21.7), mod = Modifier.weight(1f)) } } }
    }
}
@Composable private fun SellBox(m: Product, s: Product.Sell) = Box(Modifier.padding(top = 40.dp)) { Panel0(Modifier.spot("s3"), pad = 18.dp) {
    val shell = LocalShell.current
    H(14, Modifier.fillMaxWidth()) {
        V(4, Modifier.weight(1f)) { T("上架到我的商城", ming(17).loose(1.4)); T(s.text, fine(13, 18.85), Ink2) }
        s.label?.let { Btn(it, Kind.GHOST) { if (s.go == "list") shell.scope.launch { val r = shell.ask<SaidText>("list", argsOf("id" to (m.id ?: ""))) ?: return@launch; shell.say(r.text, "store", "去看看") { shell.toTab("mall") } } else s.go?.let { go -> shell.go(go, s.params.plain()) } } }
    }
} }
/** 同款其他款：這裡放前後幾個，其他的打開面板看 */
@Composable private fun FamilyShelf(f: Product.Family, at: String) {
    var all by remember { mutableStateOf(false) }; val near = remember(f, at) { val i = maxOf(0, f.items.indexOfFirst { it.id == at }); val from = maxOf(0, minOf(i - 2, f.items.size - 12)); f.items.subList(from, minOf(from + 12, f.items.size)) }
    Sect0("同款其他款", "${f.title}，共 ${f.n} 款", if (f.items.size > 12) "看全部" else null, go = { all = true }) {
        LazyRow(Modifier.fillMaxWidth().bleed(), rememberLazyListState(maxOf(0, near.indexOfFirst { it.id == at })), contentPadding = PaddingValues(horizontal = Side), horizontalArrangement = Arrangement.spacedBy(12.dp)) { items(near, { it.id }) { FamilyOne(it, it.id == at, Modifier.width(104.dp)) {} } }
    }
    if (all) Sheet("${f.title}，共 ${f.n} 款", { all = false }) { val close = LocalClose.current; V(16) { for (three in f.items.chunked(3)) key(three[0].id) { Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(10.dp)) { for (x in three) FamilyOne(x, x.id == at, Modifier.weight(1f), close); repeat(3 - three.size) { Spacer(Modifier.weight(1f)) } } } } }
}
@Composable private fun FamilyOne(x: Product.Family.One, on: Boolean, mod: Modifier, then: () -> Unit) {
    val shell = LocalShell.current
    V(3, mod.press { then(); if (!on) shell.swap(Route("product", argsOf("id" to x.id))) }.semantics(mergeDescendants = true) { selected = on }) {
        Box(Modifier.padding(bottom = 5.dp)) { Tile(x.shot, 104.dp, 9.dp); if (on) Box(Modifier.matchParentSize().border(2.dp, Ink, RoundedCornerShape(Round.tile))) }
        T(x.name, if (on) fine(12, 16.8).bold else fine(12, 16.8), max = 2); T(nt(x.n), slim(14), max = 1)
    }
}

// ---------- 各國代購 ----------
/** 代購商品頁：大圖 → 品名、價格、規格 → 怎麼買 → 選款式 → 要付多少 → 接下來會怎樣 → 其他代購 */
@Composable fun ProxyView(id: String) {
    var mode by remember(id) { mutableStateOf("") }; var picks by remember(id) { mutableStateOf<Map<String, Int>>(emptyMap()) }; var fresh by remember(id) { mutableStateOf(true) }
    Load<Maybe<Proxy>>("dproduct", argsOf("id" to id, "mode" to mode, "picks" to picks, "fresh" to fresh)) { m ->
        val p = m.it; val asked = LocalAsked.current; val now = if (asked["fresh"] == fresh && asked["picks"] == picks) p?.counts ?: emptyMap() else picks          // 按得比大腦回得快：先照手指按到的，不然先按的那一款會不見
        if (p == null) Gone(m.gone ?: "") else ProxyBody(p, now, { mode = it }, { v, n -> picks = now + (v to maxOf(0, n)); fresh = false }) { picks = emptyMap(); fresh = true }
    }
}
private val Proxy.counts: Map<String, Int> get() = picks.plain().mapNotNull { (k, v) -> (v as? Number)?.let { k to it.toInt() } }.toMap()
@Composable private fun ProxyBody(m: Proxy, now: Map<String, Int>, way: (String) -> Unit, pick: (String, Int) -> Unit, clear: () -> Unit) {
    val shell = LocalShell.current; var ask by remember { mutableStateOf<Ask?>(null) }; val look = remember { mutableStateOf<Int?>(null) }
    var busy by remember { mutableStateOf(false) }          // 正在放進購物車：很快連按兩下，只放一次
    val page = rememberPage()
    fun add() {
        if (busy) return
        val list = now.filter { it.value > 0 }.toSortedMap(); val n = list.values.sum(); if (n <= 0) { if (m.cta.go) shell.scope.launch { page.lead("s2") }; return }          // 還沒選：帶他去選
        busy = true
        shell.scope.launch {
            for ((v, k) in list) if (shell.act("cartAdd", argsOf("id" to m.id, "qty" to k, "variant" to v, "mode" to m.mode)) == null) { busy = false; return@launch }
            shell.flight = m.shots.firstOrNull(); shell.say("已加入代購 $n 個", "cart", "去看看") { shell.toTab("cart", argsOf("line" to "daigou")) }; clear(); delay(500); busy = false
        }
    }
    ProductPage(m.id, m.name, m.nice, m.big, m.series, m.by + m.stateName, "daigou", m.shots, m.fav, m.share, look = look, state = page, until = m.until?.at, word = m.until?.word ?: "結單", over = if (m.back != null) { { Stamp("已結單", 30, StampRed, -9f, side = 14, top = 4, low = 7, rim = 3f) } } else null,
        foot = { BuyBar(m.cta.note, m.cta.sum, m.cta.label, m.cta.ok || m.cta.go, m.cta.lead, m.cta.bare, { add() }, m.one?.let { o -> { val n = now[o.id] ?: o.n; Counter(n, "個", n > 1, o.plus, each = "個", back = Ink.copy(alpha = 0.055f)) { d -> pick(o.id, maxOf(1, n + d)) } } }) },
        first = {
            if (m.price != null) PriceBox(m.price, if (m.fee != null) "${m.fee}／個" else "／個", note = m.priceSay?.let { { SideNote(it.b, it.t, shell.theme["daigou"].tint) } }) else T("價格還沒公布", cutOf("song", 34).copy(lineHeight = 40.8.sp), Ink, Modifier.padding(top = 20.dp).slot(40.8f))
            SpecTable(m.rows, Modifier.padding(top = 24.dp)) { ask = m.ask }
            m.back?.let { Btn(it, Kind.GHOST, Modifier.padding(top = 16.dp)) { shell.toTab("browse", argsOf("line" to "daigou", "cat" to "", "q" to "")) } }
        }) {
        m.size?.let { Sect0("尺寸規格", "放在方格紙上比給你看") { SizePart(it) } }
        Sect0(m.modeTitle, spot = "s1") {
            if (m.modes.size > 1) Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), Arrangement.spacedBy(8.dp)) { for (x in m.modes) Choice(x.name, x.text, x.id == m.mode, Modifier.weight(1f).fillMaxHeight()) { way(x.id) } } else T(m.modes.firstOrNull()?.text ?: "", fine(15, 24))
            m.note?.let { T(it, fine(14, 19.6).bold) }
        }
        m.variants?.let { vs -> Sect0("選款式和數量", m.varSub, spot = "s2") { Column { for (v in vs) key(v.id) { if (v !== vs.first()) Hair(); VariantRow(v, now[v.id] ?: v.n, if (v === vs.first()) 0.dp else 12.dp, { look.value = it }) { n -> pick(v.id, n) } } } } }
        m.cost?.let { c -> Sect0("要付多少", c.sub, spot = "s3") { V(8) { c.parts.forEachIndexed { i, p -> FeeRow(i + 1, p) } }; c.note?.let { T(it, fine(13, 18.85)) } } }
        Sect0("接下來會怎樣", spot = "s4") { IconSteps(m.steps) }
        if (m.rules.isNotEmpty()) Sect0("注意事項") { Column { m.rules.forEachIndexed { i, t -> if (i > 0) Hair(); T(t, fine(14, 21.7), mod = Modifier.padding(top = if (i == 0) 0.dp else 9.dp, bottom = if (i == m.rules.lastIndex) 0.dp else 9.dp)) } } }
        if (m.more.isNotEmpty()) Sect0("其他代購") { CardShelf(m.more, "more") }
    }
    ask?.let { LineSheet(it) { ask = null } }
}
@Composable private fun VariantRow(v: Proxy.Variant, n: Int, top: Dp, see: (Int) -> Unit, set: (Int) -> Unit) = H(14, Modifier.fillMaxWidth().padding(top = top, bottom = 12.dp)) {
    val shell = LocalShell.current
    if (v.img != null) Box(Modifier.press(v.at >= 0) { see(maxOf(0, v.at)) }.semantics { contentDescription = "看「${v.name}」的照片" }) { Tile(Shot(v.img, v.img.contains("/cut/"), 1.0, "cover"), 60.dp, 5.dp, 10.dp, mod = Modifier.width(60.dp)) }
    else Box(Modifier.size(60.dp).round(Shelf, 10).clearAndSetSemantics {}, Alignment.Center) { T(v.name.take(1), ming(24)) }
    V(4, Modifier.weight(1f)) { T(v.name, fine(14, 19.6).bold, max = 2); T(v.note, if (v.full) fine(12, 16.8).bold else fine(12, 16.8).semi, Ink) }
    if (v.step) Counter(n, "個", n > 0, true, 44.dp, "個", of = v.name) { d -> if (d > 0 && !v.plus) shell.say(v.most, "info") else set(n + d) }
    else T(narrow(v.tag), slim(12), mod = Modifier.background(if (v.lit) shell.theme["lemon"].soft else Shelf, RoundedCornerShape(Round.badge)).padding(horizontal = 7.dp, vertical = 5.dp), max = 1)
}
/** 要付的一筆：第幾筆、叫什麼、多少錢，下面一句說明 */
@Composable private fun FeeRow(i: Int, p: Proxy.Fee) = Row(Modifier.fillMaxWidth().round(if (p.main) LocalShell.current.theme["daigou"].tint else Shelf).padding(start = 16.dp, end = 16.dp, top = 15.dp, bottom = 16.dp).semantics(mergeDescendants = true) {}, Arrangement.spacedBy(10.dp)) {
    Box(Modifier.width(24.dp)) { No(i, Paper) }
    V(4, Modifier.weight(1f)) {
        Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(10.dp)) { T(p.title, ming(17).loose(1.2), mod = Modifier.weight(1f).alignByBaseline().slot(20.4f), max = 1); if (p.n != null) Row(Modifier.alignByBaseline()) { if (p.about) T("約 ", cutOf("ming", 24).copy(lineHeight = 21.6.sp), mod = Modifier.alignByBaseline().slot(21.6f), max = 1); Roll(p.n, fat(24).copy(lineHeight = 21.6.sp), mod = Modifier.alignByBaseline().slot(21.6f), text = nt(p.n)) } else T(p.word, fine(15, 21.6).bold, mod = Modifier.alignByBaseline(), max = 1) }
        T(p.text, fine(12, 18), Ink3)
    }
}

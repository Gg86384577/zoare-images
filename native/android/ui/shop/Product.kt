package tw.zoare.mall

import androidx.compose.animation.*
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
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
import androidx.compose.ui.unit.dp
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
    fun add() { shell.scope.launch { val r = shell.ask<Added>("cartAdd", argsOf("id" to (m.id ?: ""), "qty" to maxOf(1, n), "small" to (m.small ?: false))) ?: return@launch; shell.flight = m.shots?.firstOrNull(); shell.say(r.text, "cart", "去看看") { shell.toTab("cart") } } }
    ProductPage(m.id ?: "", m.title ?: "", m.series ?: "", m.by ?: emptyList(), "jp", m.shots ?: emptyList(), m.pg ?: "cover", m.fav ?: false, m.share, m.left, top = m.until?.let { { FlipClock(it, 19, "結單", Shelf) } },
        foot = { m.cta?.let { c -> BuyBar(c.note, c.sum, c.label, c.ok, add = { add() }, left = if (c.ok) { { val u = m.unit?.u ?: 1; Counter(n, "個", n > u, c.plus) { d -> count(maxOf(u, n + d * u)) } } } else null) } },
        first = {
            H(8, Modifier.fillMaxWidth()) { Price(m.price ?: 0, 56, tag = m.tag, mod = Modifier.weight(1f)); m.vip?.let { v -> SideNote(v.title, v.text, if (v.go) { { shell.go("member") } } else null) } }
            m.planned?.let { T(it, tNote.semi) }
            SpecTable(m.rows ?: emptyList(), Modifier.padding(top = 4.dp), m.ask?.let { { ask = it } })
        }) {
        m.size?.let { s -> V(14, Modifier.spot("s1")) { Head("尺寸規格", "放在方格紙上比給你看"); SizePart(s) } }
        m.unit?.let { UnitPart(m, it, lot) }
        m.pool?.let { PoolPart(it) }
        m.family?.let { FamilyShelf(it, m.id ?: "") }
        m.more?.takeIf { it.isNotEmpty() }?.let { xs -> V(14) { Head("更多${m.series ?: ""}", more = "看全部") { shell.toTab("browse", argsOf("q" to (m.series ?: ""), "line" to "jp")) }; CardShelf(xs, "more") } }
        m.sell?.let { SellBox(m, it) }
    }
    ask?.let { LineSheet(it) { ask = null } }
}
@Composable private fun UnitPart(m: Product, u: Product.Unit, lot: (Boolean) -> Unit) = V(16, Modifier.fillMaxWidth().spot("s2")) {
    val shell = LocalShell.current
    Head(u.title, u.text); UnitDots(u, m.shots?.firstOrNull())
    m.lots?.let { lots -> Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), Arrangement.spacedBy(10.dp)) { for (l in lots) LotBox(l, l.small == (m.small ?: false), Modifier.weight(1f).fillMaxHeight()) { lot(l.small) } }; m.lotNote?.let { T(it, tNote, Ink2) } }
    m.rule?.let { r -> V(9, Modifier.fillMaxWidth()) {
        T(r.text, tWord); r.pct?.let { Bar(it, 10.dp, if (r.ok) shell.theme["alt"].vivid else Ink) }
        r.sum?.let { s -> T(buildAnnotatedString { append(s); withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append(r.tail ?: "") } }, tWord) }
        r.go?.let { UnderLink(it) { shell.go("member") } }
    } }
}
@Composable private fun LotBox(l: Product.Lot, on: Boolean, mod: Modifier, run: () -> Unit) = V(4, mod.press(role = Role.RadioButton, run = run).round(Shelf).then(if (on) Modifier.border(2.dp, Ink, RoundedCornerShape(Round.tile)) else Modifier).semantics(mergeDescendants = true) { selected = on }.padding(14.dp)) {
    T(l.title, ming(17)); Price(l.n, 28); for (x in l.lines) T(x, tTiny, Ink2)
}
/** 一組一組排給你看：選了幾組就排幾組 */
@Composable private fun UnitDots(u: Product.Unit, shot: Shot?) = V(8, Modifier.fillMaxWidth().clearAndSetSemantics { contentDescription = "現在選了 ${u.groups * u.u} 個，一組 ${u.u} 個" }) {
    val shown = minOf(u.groups, if (u.u > 6) 2 else 3)
    H(8, Modifier.fillMaxWidth()) {
        for (i in 0 until if (u.u > 6) 2 else 3) AnimatedVisibility(i < shown, enter = scaleIn(slap(), 0.5f) + fadeIn(tween(120)) + expandHorizontally(glide()), exit = scaleOut(tween(140), 0.5f) + fadeOut(tween(120)) + shrinkHorizontally(glide())) { UnitGroup(u.u, shot) }
        if (u.groups > shown) T("…共 ${u.groups} 組", tWord.semi, max = 1)
    }
    T(u.next, tNote, Ink2)
}
@Composable private fun UnitGroup(n: Int, shot: Shot?) {
    if (n <= 12 && shot != null) {
        val cols = if (n > 6) ceil(n / 2.0).toInt() else n; val side = if (n == 1) 58.dp else minOf(38f, 230f / maxOf(1, cols)).dp
        V(4, Modifier.round(Shelf).padding(8.dp)) { for (r in 0 until (n + cols - 1) / cols) H(3) { for (c in 0 until minOf(cols, n - r * cols)) Pic(shot, side, shadow = false, mod = Modifier.size(side)) } }
    } else H(8, Modifier.round(Shelf).padding(horizontal = 16.dp, vertical = 12.dp)) { Ico("box", 22); T("$n", fat(24)) }
}
@Composable private fun PoolPart(p: Product.PoolPart) = V(14, Modifier.fillMaxWidth()) {
    val shell = LocalShell.current
    if (p.pool != null) { Head(p.title, more = "看全部") { shell.go("pools") }; PoolBox(p.pool) } else Head(p.title)
    p.text?.let { T(leadText(p.lead ?: "", it), tWord) }
    p.notes.forEachIndexed { i, n -> Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(10.dp)) { Num(i + 1, 24); T(n, tWord, mod = Modifier.weight(1f).padding(top = 2.dp)) } }
}
@Composable private fun SellBox(m: Product, s: Product.Sell) = Panel0(Modifier.spot("s3")) {
    val shell = LocalShell.current
    H(12, Modifier.fillMaxWidth()) {
        V(4, Modifier.weight(1f)) { T("上架到我的商城", ming(17)); T(s.text, tNote, Ink2) }
        s.label?.let { Btn(it, Kind.GHOST) { if (s.go == "list") shell.scope.launch { val r = shell.ask<SaidText>("list", argsOf("id" to (m.id ?: ""))) ?: return@launch; shell.say(r.text, "store", "去看看") { shell.toTab("mall") } } else s.go?.let { go -> shell.go(go, s.params.plain()) } } }
    }
}
/** 同款其他款：這裡放前後幾個，其他的打開面板看 */
@Composable private fun FamilyShelf(f: Product.Family, at: String) {
    var all by remember { mutableStateOf(false) }; val near = remember(f, at) { val i = maxOf(0, f.items.indexOfFirst { it.id == at }); val from = maxOf(0, minOf(i - 2, f.items.size - 12)); f.items.subList(from, minOf(from + 12, f.items.size)) }
    V(14, Modifier.fillMaxWidth()) {
        Head("同款其他款", "${f.title}，共 ${f.n} 款", if (f.items.size > 12) "看全部" else null) { all = true }
        LazyRow(Modifier.fillMaxWidth().bleed(), contentPadding = PaddingValues(horizontal = Side), horizontalArrangement = Arrangement.spacedBy(10.dp)) { items(near, { it.id }) { FamilyOne(it, it.id == at, Modifier.width(104.dp)) {} } }
    }
    if (all) Sheet("${f.title}，共 ${f.n} 款", { all = false }) { val close = LocalClose.current; V(18) { for (three in f.items.chunked(3)) key(three[0].id) { Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(10.dp)) { for (x in three) FamilyOne(x, x.id == at, Modifier.weight(1f), close); repeat(3 - three.size) { Spacer(Modifier.weight(1f)) } } } } }
}
@Composable private fun FamilyOne(x: Product.Family.One, on: Boolean, mod: Modifier, then: () -> Unit) {
    val shell = LocalShell.current
    V(5, mod.press { then(); if (!on) shell.swap(Route("product", argsOf("id" to x.id))) }.semantics(mergeDescendants = true) { selected = on }) {
        Box { Tile(x.shot, 104.dp, 9.dp); if (on) Box(Modifier.matchParentSize().border(2.dp, Ink, RoundedCornerShape(Round.tile))) }
        T(x.name, tTiny, max = 2); T(nt(x.n), slim(13), max = 1)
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
    fun add() {
        val list = now.filter { it.value > 0 }.toSortedMap(); val n = list.values.sum(); if (n <= 0 || busy) return
        busy = true
        shell.scope.launch {
            for ((v, k) in list) if (shell.act("cartAdd", argsOf("id" to m.id, "qty" to k, "variant" to v, "mode" to m.mode)) == null) { busy = false; return@launch }
            shell.flight = m.shots.firstOrNull(); shell.say("已加入代購 $n 個", "cart", "去看看") { shell.toTab("cart", argsOf("line" to "daigou")) }; clear(); delay(500); busy = false
        }
    }
    ProductPage(m.id, m.title, m.series, m.by + m.stateName, "daigou", m.shots, m.pg, m.fav, m.share, look = look, top = m.until?.let { { FlipClock(it.at, 19, it.word, Shelf) } },
        foot = { BuyBar(m.cta.note, m.cta.sum, m.cta.label, m.cta.ok, m.cta.lead, { add() }, m.one?.let { o -> { val n = now[o.id] ?: o.n; Counter(n, "個", n > 1, o.plus, each = "個") { d -> pick(o.id, maxOf(1, n + d)) } } }) },
        first = {
            if (m.price != null) H(8, Modifier.fillMaxWidth()) { Price(m.price, 56, tag = "個", fee = m.fee, mod = Modifier.weight(1f)); m.priceSay?.let { SideNote(it.b, it.t) } } else T("價格還沒公布", ming(27))
            SpecTable(m.rows, Modifier.padding(top = 4.dp)) { ask = m.ask }
        }) {
        m.size?.let { V(14) { Head("尺寸規格", "放在方格紙上比給你看"); SizePart(it) } }
        Part(m.modeTitle, mod = Modifier.spot("s1")) {
            if (m.modes.size > 1) Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), Arrangement.spacedBy(10.dp)) { for (x in m.modes) Choice(x.name, x.text, x.id == m.mode, Modifier.weight(1f).fillMaxHeight()) { way(x.id) } } else T(m.modes.firstOrNull()?.text ?: "", tWord.loose(1.5))
            m.note?.let { T(it, tWord.semi.loose(1.5)) }
        }
        m.variants?.let { vs -> Part("選款式和數量", sub = m.varSub, mod = Modifier.spot("s2")) { Column { for (v in vs) key(v.id) { VariantRow(v, now[v.id] ?: v.n, { look.value = it }) { n -> pick(v.id, n) }; if (v !== vs.last()) Hair() } } } }
        m.cost?.let { c -> Part("要付多少", sub = c.sub, mod = Modifier.spot("s3")) { V(8) { c.parts.forEachIndexed { i, p -> FeeRow(i + 1, p) } }; c.note?.let { T(it, tNote, Ink2) } } }
        Part("接下來會怎樣", mod = Modifier.spot("s4")) { IconSteps(m.steps) }
        if (m.rules.isNotEmpty()) Part("注意事項") { V(10) { for (t in m.rules) Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(10.dp)) { Box(Modifier.padding(top = 8.dp).size(5.dp).background(Ink, CircleShape)); T(t, tWord, mod = Modifier.weight(1f)) } } }
        if (m.more.isNotEmpty()) V(14) { Head("其他代購"); CardShelf(m.more, "more") }
    }
    ask?.let { LineSheet(it) { ask = null } }
}
@Composable private fun VariantRow(v: Proxy.Variant, n: Int, see: (Int) -> Unit, set: (Int) -> Unit) = H(13, Modifier.fillMaxWidth().padding(vertical = 13.dp)) {
    val shell = LocalShell.current
    if (v.img != null) Box(Modifier.press(v.at >= 0) { see(maxOf(0, v.at)) }.semantics { contentDescription = "看「${v.name}」的照片" }) { Tile(Shot(v.img, v.img.contains("/cut/"), 1.0, "cover"), 60.dp, 6.dp, 13.dp, mod = Modifier.width(60.dp)) }
    else Box(Modifier.size(46.dp).background(Shelf, CircleShape).clearAndSetSemantics {}, Alignment.Center) { T(v.name.take(1), ming(20)) }
    V(2, Modifier.weight(1f)) { T(v.name, tWord.bold, max = 2); T(v.note, if (v.full) tTiny.bold else tTiny, if (v.full) Ink else Ink2) }
    if (v.step) Counter(n, "個", n > 0, true, 44.dp, "個", of = v.name) { d -> if (d > 0 && !v.plus) shell.say(v.most, "info") else set(n + d) }
    else T(v.tag, tTiny.bold, mod = Modifier.background(if (v.lit) shell.theme["lemon"].vivid else Shelf, RoundedCornerShape(Round.badge)).padding(horizontal = 9.dp, vertical = 6.dp), max = 1)
}
@Composable private fun FeeRow(i: Int, p: Proxy.Fee) = Row(Modifier.fillMaxWidth().round(if (p.main) LocalShell.current.theme["lemon"].soft else Shelf).padding(16.dp).semantics(mergeDescendants = true) {}, Arrangement.spacedBy(12.dp)) {
    Num(i, 25, back = Paper)
    V(4, Modifier.weight(1f)) {
        Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(8.dp)) { T(p.title, ming(17), mod = Modifier.weight(1f).alignByBaseline()); if (p.n != null) Row(Modifier.alignByBaseline(), Arrangement.spacedBy(4.dp)) { if (p.about) T("約", tWord.bold, mod = Modifier.alignByBaseline()); Roll(p.n, fat(22), mod = Modifier.alignByBaseline(), text = nt(p.n)) } else T(p.word, tWord.bold, mod = Modifier.alignByBaseline(), max = 1) }
        T(p.text, tNote, if (p.main) Ink else Ink2)
    }
}

package tw.zoare.mall

import androidx.compose.animation.core.*
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import tw.zoare.mall.brain.*

/** 逛逛的條件。切到別的分頁再回來還在；從首頁、商品頁帶條件來的時候整組換掉 */
@Immutable data class Want(val cat: String = "", val q: String = "", val sort: String = "hot", val pool: String = "", val picks: Map<String, String> = emptyMap()) {
    val args: Args get() = argsOf("cat" to cat, "q" to q, "sort" to sort, "pool" to pool) + listOf("stock", "origin", "band", "size").associateWith { of(it) }
    fun of(key: String) = picks[key] ?: ""
    /** 再按一次就是不要這個條件 */
    fun toggle(key: String, id: String) = copy(picks = picks + (key to if (of(key) == id) "" else id))
}
@Serializable private class Start(val line: String)

@Composable fun BrowseView() {
    val shell = LocalShell.current; val scope = rememberCoroutineScope(); val focus = remember { FocusRequester() }
    var want by remember { mutableStateOf(Want()) }; var typed by remember { mutableStateOf("") }; var more by remember(want) { mutableIntStateOf(1) }          // 往下滑到底就多拿一段
    // 打字打到一半不用一直找：停 0.16 秒再找
    LaunchedEffect(typed) { val q = typed.trim(); if (q != want.q) { delay(160); want = want.copy(q = q) } }
    // 別頁帶條件來：先換到找得到東西的那一區，再套上條件
    val parcel = shell.parcel["browse"]
    LaunchedEffect(parcel) {
        val p = parcel ?: return@LaunchedEffect; shell.parcel.remove("browse")
        scope.launch {
            if (p.yes("focus")) { delay(350); focus.requestFocus(); return@launch }
            try { shell.act("line", argsOf("line" to shell.brain.view<Start>("browseStart", p).line)) } catch (_: BrainFault) {}
            want = Want(p.str("cat") ?: "", p.str("q") ?: "", p.str("sort") ?: "hot", p.str("pool") ?: ""); typed = want.q
        }
    }
    Load<Browse>("browse", want.args + ("n" to more * 45)) { m ->
        BrowseBody(m, want, { want = it }, typed, { typed = it }, focus, { want = Want(sort = want.sort); typed = "" }) { if (m.count > m.items.size) more = maxOf(more, m.items.size / 45 + 1) }
    }
}

/** 清單的一列：寬寬的一塊（tone＝什麼顏色），或是一排兩個 */
private class Shelf0(val cards: List<Card>, val tone: String?, val last: Boolean)
/** 九個一組：第一個寬寬的一塊，其他兩個一排。寬的那一塊用商品適合的那一色；跟上一塊一樣就換下一個 */
private fun shelves(all: List<Card>, page: String): List<Shelf0> {
    val turn = listOf("lemon", "sky", "pink", "alt"); var prev = page
    return all.chunked(9).flatMapIndexed { i, xs ->
        val s = xs[0].shot; val own = if (s.cut) s.pg else turn[i % 4]; val now = if (own != prev) own else turn[(turn.indexOf(own) + 1) % 4]; prev = now
        val rest = xs.drop(1).chunked(2); listOf(Shelf0(xs.take(1), now, rest.isEmpty())) + rest.mapIndexed { k, two -> Shelf0(two, null, k == rest.lastIndex) }
    }
}

@Composable private fun BrowseBody(m: Browse, want: Want, set: (Want) -> Unit, typed: String, type: (String) -> Unit, focus: FocusRequester, clear: () -> Unit, reach: () -> Unit) {
    val shell = LocalShell.current; val edge = LocalEdges.current; val list = rememberLazyListState(); val back = rememberBehind(); val keys = LocalFocusManager.current; val still = LocalStill.current
    var sorting by remember { mutableStateOf(false) }; var sizing by remember { mutableStateOf(false) }
    val page = m.lines.firstOrNull { it.id == m.line }?.pg ?: "cover"; val rows = remember(m.items, page) { shelves(m.items, page) }
    val stuck by remember { derivedStateOf { list.firstVisibleItemIndex > 0 || list.firstVisibleItemScrollOffset > 0 } }
    // 條件換了：回到最上面。手指開始滑：鍵盤收起來
    val was = remember { arrayOf(want) }; LaunchedEffect(want) { if (was[0] != want) { was[0] = want; if (still) list.scrollToItem(0) else list.animateScrollToItem(0) } }
    LaunchedEffect(list.isScrollInProgress) { if (list.isScrollInProgress) keys.clearFocus() }
    fun line(id: String) { clear(); shell.run("line", argsOf("line" to id)) }
    Box(Modifier.fillMaxSize().background(Paper)) {
        LazyColumn(Modifier.fillMaxSize().behind(back).background(Paper), list, PaddingValues(top = edge.top + 66.dp, bottom = edge.bottom + 96.dp)) {
            item("tabs") { Box(Modifier.padding(horizontal = Side)) { LineTabs(m.lines, m.line, pick = { line(it) }) } }
            item("head") { BrowseHead(m, page, want.cat) { set(want.copy(cat = if (want.cat == it) "" else it)) } }
            item("tools") { Tools(m, want, set, clear, { sorting = true }, { sizing = true }) }
            m.empty?.let { e -> item("empty") { EmptyBox(m, e, want, set, type, clear) { line(it) } } }
            items(rows, { "${if (it.tone != null) "wide" else "two"}/${it.cards[0].id}" }, { if (it.tone != null) "wide" else "two" }) { r ->
                if (r === rows.getOrNull(rows.size - 6) || r === rows.last()) LaunchedEffect(m.items.size) { reach() }
                Box(Modifier.padding(horizontal = Side).padding(bottom = if (r.last) 34.dp else 26.dp)) { if (r.tone != null) WideCard(r.cards[0], r.tone) else CardGrid(r.cards, "browse") }
            }
            if (m.items.isNotEmpty() && m.items.size >= m.count) item("end") { T("到底了，共 ${comma(m.count)} 款", tNote, Ink2, Modifier.fillMaxWidth().padding(bottom = 40.dp), align = androidx.compose.ui.text.style.TextAlign.Center) }
        }
        // 搜尋：黏在最上面，商品從底下捲過去
        CompositionLocalProvider(LocalBehind provides back) {
            val a by animateFloatAsState(if (stuck) 1f else 0f, tween(180), label = "bar")
            Box { Box(Modifier.matchParentSize().graphicsLayer { alpha = a }.glass(RectangleShape, 0.74f, 0.dp)); SearchField(typed, type, "搜尋商品、角色，例如 吉伊卡哇", focus, Modifier.padding(top = edge.top + 6.dp, bottom = 12.dp).padding(horizontal = Side)); Hair(Ink.copy(alpha = 0.07f * a), Modifier.align(Alignment.BottomCenter)) }
        }
    }
    if (sorting) Sheet("要怎麼排", { sorting = false }) { val close = LocalClose.current; for (s in m.sorts) OptionRow(s.name, s.note, s.id == want.sort) { set(want.copy(sort = s.id)); close() } }
    if (sizing) m.sizes?.let { s -> SizeSheet(s, want.of(s.key), { sizing = false }) { id -> set(want.copy(picks = want.picks + (s.key to id))) } }
}

/** 搜尋框：一顆膠囊，打了字右邊就有一個叉叉 */
@Composable fun SearchField(text: String, set: (String) -> Unit, place: String, focus: FocusRequester, mod: Modifier = Modifier) {
    val keys = LocalFocusManager.current
    BasicTextField(text, { set(it.take(60)) }, mod.fillMaxWidth().focusRequester(focus).semantics { contentDescription = place }, textStyle = tBody.copy(color = Ink), singleLine = true, cursorBrush = SolidColor(Ink),
        keyboardOptions = KeyboardOptions(KeyboardCapitalization.None, false, KeyboardType.Text, ImeAction.Search), keyboardActions = KeyboardActions(onSearch = { keys.clearFocus() }), decorationBox = { inner ->
            H(9, Modifier.height(48.dp).background(Shelf, CircleShape).padding(start = 16.dp, end = if (text.isEmpty()) 16.dp else 4.dp)) {
                Ico("search", 17, bold = true)
                Box(Modifier.weight(1f), Alignment.CenterStart) { if (text.isEmpty()) T(place, tBody, Ink2, max = 1); inner() }
                if (text.isNotEmpty()) Box(Modifier.size(44.dp).press { set(""); focus.requestFocus() }.semantics { contentDescription = "清除搜尋" }, Alignment.Center) { Box(Modifier.size(19.dp).background(Waiting, CircleShape), Alignment.Center) { Ico("x", 12, Paper, bold = true) } }
            }
        })
}

@Composable private fun BrowseHead(m: Browse, page: String, at: String, pick: (String) -> Unit) = CoverBlock0(page) {
    V(14, Modifier.padding(top = 24.dp, bottom = 18.dp)) {
        Row(Modifier.fillMaxWidth().padding(horizontal = Side), Arrangement.spacedBy(10.dp)) {
            V(2, Modifier.weight(1f).alignByBaseline()) { Title(m.title, 31, max = 2, shrink = 0.7f); if (m.within != null) T(m.within, tNote) }
            Row(Modifier.alignByBaseline().clearAndSetSemantics { contentDescription = "找到 ${m.count} 款" }, Arrangement.spacedBy(4.dp)) { Roll(m.count, fat(27), mod = Modifier.alignByBaseline()); T("款", tNote.semi, mod = Modifier.alignByBaseline()) }
        }
        Tick(at)
        LazyRow(Modifier.fillMaxWidth(), contentPadding = PaddingValues(horizontal = Side), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            item("") { CatOne("全部", at == "", { pick("") }) { Box(Modifier.fillMaxWidth().aspectRatio(1f).background(Paper, RoundedCornerShape(18.dp)), Alignment.Center) { T(comma(m.all), fat(if (m.all > 9999) 16 else if (m.all > 999) 19 else 23), max = 1) } } }
            items(m.cats, { it.id }) { c -> CatOne(c.name, at == c.id, { pick(c.id) }) { Tile(c.shot, 66.dp, 6.dp, 18.dp, Paper.copy(alpha = 0.66f), mod = Modifier.fillMaxWidth()) } }
        }
    }
}
@Composable private fun CatOne(name: String, on: Boolean, run: () -> Unit, tile: @Composable () -> Unit) = Column(Modifier.width(68.dp).press(role = Role.Tab, run = run).semantics(mergeDescendants = true) { selected = on }.padding(vertical = 2.dp), Arrangement.spacedBy(6.dp), Alignment.CenterHorizontally) {
    Box { tile(); if (on) Box(Modifier.matchParentSize().border(2.dp, Ink, RoundedCornerShape(18.dp))) }
    T(name, if (on) tTiny.bold else tTiny.medium, max = 1)
}

@Composable private fun Tools(m: Browse, want: Want, set: (Want) -> Unit, clear: () -> Unit, sort: () -> Unit, size: () -> Unit) = V(8, Modifier.padding(top = 12.dp, bottom = 18.dp)) {
    val shell = LocalShell.current
    H(8, Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = Side)) {
        if (m.pool != null) Chip(m.pool.name, true, "x") { set(want.copy(pool = "")) }
        Chip(m.sorts.firstOrNull { it.id == want.sort }?.name ?: "熱賣", icon = "sort", more = true, run = sort)
        m.sizes?.let { s -> val at = want.of(s.key); Chip(s.opts.firstOrNull { it.id == at }?.name ?: s.word, at.isNotEmpty(), more = true, run = size) }
        for (p in m.picks) key(p.key, p.id) { Chip(p.name, want.of(p.key) == p.id) { set(want.toggle(p.key, p.id)) } }
        if (m.filtered == true) Chip("清除條件", icon = "x", run = clear)
    }
    m.note?.let { n ->
        H(8, Modifier.fillMaxWidth().padding(horizontal = Side).then(if (n.go != null) Modifier.press { shell.go(n.go) } else Modifier).heightIn(min = 44.dp)) {
            if (n.tier != null) Badge(Mark(if (n.tier.id == "vip") "pre" else "now", n.tier.name))
            T(buildAnnotatedString { withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append(n.lead) }; append(n.text) }, tNote, mod = Modifier.weight(1f))
            if (n.go != null) Ico("chev-r", 12, Ink2, bold = true)
        }
    }
}

/** 一組的第一個：左邊系列、品名、價格，右邊商品 */
@Composable private fun WideCard(c: Card, tone: String) = CardLink(c, "wide") {
    H(10, Modifier.fillMaxWidth().background(LocalShell.current.theme[tone].soft, RoundedCornerShape(Round.sheet)).padding(18.dp)) {
        V(5, Modifier.weight(1f)) { if (c.series.isNotEmpty()) T(c.series, tNote); T(c.name, ming(20), max = 3); CostView(c.price, 38); H(7) { Badge(c.badge); MetaView(c.meta, c.end) } }
        Pic(c.shot, 190.dp, mod = Modifier.size(146.dp, 172.dp).zoomFrom("wide/${c.id}").then(if (c.shot.cut) Modifier else Modifier.clip(RoundedCornerShape(14.dp))))
    }
}

/** 找不到：說為什麼，給出路（清條件、別區有、常找的角色、許願） */
@Composable private fun EmptyBox(m: Browse, e: Browse.Empty, want: Want, set: (Want) -> Unit, type: (String) -> Unit, clear: () -> Unit, line: (String) -> Unit) = V(14, Modifier.fillMaxWidth().padding(horizontal = Side).padding(top = 20.dp, bottom = 60.dp)) {
    val shell = LocalShell.current
    Title(e.title, 29); T(e.text, tBody)
    Btn("看全部商品", Kind.INK, run = clear)
    if (e.loose > 0) Btn("拿掉篩選（${e.loose} 款）") { set(Want(q = want.q, sort = want.sort)) }
    for (o in e.others) Btn("看${o.name}的 ${o.n} 款") { shell.run("line", argsOf("line" to o.id)) }
    if (want.q.isNotEmpty()) Btn("許願這個商品", icon = "star") { shell.go("wish", argsOf("zone" to m.line, "q" to want.q)) }
    if (e.ideas.isNotEmpty()) { Title("大家常找", 18, Modifier.padding(top = 10.dp)); Flow { for (s in e.ideas) Chip(s) { type(s) } } }
}

@Composable private fun SizeSheet(s: Browse.Sizes, at: String, close: () -> Unit, pick: (String) -> Unit) = Sheet(s.title, close) {
    val end = LocalClose.current
    OptionRow("全部${s.word}", "${s.all} 款", at.isEmpty()) { pick(""); end() }
    for (o in s.opts) { val none = o.n == 0 && o.id != at; Box(Modifier.alpha(if (none) 0.45f else 1f)) { OptionRow(o.name, o.note, o.id == at) { if (!none) { pick(o.id); end() } } } }
    T(s.note, tNote, Ink2)
}

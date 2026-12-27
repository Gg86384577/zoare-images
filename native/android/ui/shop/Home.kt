package tw.zoare.mall

import androidx.compose.animation.core.*
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import tw.zoare.mall.brain.argsOf

/** 首頁：logo 和搜尋 → 三區的標籤（往下滑會黏在最上面，變成玻璃）→ 選到的那一區 */
@Composable fun HomeView() = Load<Home>("home") { HomeBody(it) }
@Composable private fun HomeBody(m: Home) {
    val shell = LocalShell.current; val edge = LocalEdges.current; val list = rememberLazyListState(); val back = rememberBehind(); val scope = rememberCoroutineScope()
    val stuck by remember { derivedStateOf { list.firstVisibleItemIndex > 1 || (list.firstVisibleItemIndex == 1 && list.firstVisibleItemScrollOffset > 0) } }
    // 換區：新的那一區從那一邊滑進來
    val slide = remember { Animatable(0f) }; val was = remember { intArrayOf(m.lines.indexOfFirst { it.id == m.line }) }; val still = LocalStill.current
    LaunchedEffect(m.line) { val now = m.lines.indexOfFirst { it.id == m.line }; if (now != was[0]) { val from = if (now > was[0]) 1f else -1f; was[0] = now; if (!still) { slide.snapTo(from); slide.animateTo(0f, glide()) } } }
    val zone = Modifier.graphicsLayer { translationX = slide.value * size.width * 0.5f; alpha = 1f - minOf(1f, kotlin.math.abs(slide.value)) }
    fun pick(id: String) { scope.launch { if (stuck) launch { list.animateScrollToItem(0) }; shell.act("line", argsOf("line" to id)) } }
    Box(Modifier.fillMaxSize().background(Paper)) {
        Refresh({ shell.act("reload") }) {
            LazyColumn(Modifier.fillMaxSize().behind(back).background(Paper), list, PaddingValues(top = edge.top, bottom = edge.bottom + 130.dp)) {
                item("top") {
                    H(14, Modifier.fillMaxWidth().padding(horizontal = Side).padding(top = 6.dp, bottom = 14.dp)) {
                        Logo(104.dp)
                        H(9, Modifier.weight(1f).press(say = "搜尋商品、IP") { shell.toTab("browse", argsOf("focus" to true)) }.background(Shelf, CircleShape).height(44.dp).padding(horizontal = 15.dp)) { Ico("search", 17, Ink2, bold = true); T("找商品、IP", tWord, Ink2, max = 1) }
                    }
                }
                item("tabs") { Box(Modifier.padding(horizontal = Side)) { LineTabs(m.lines, m.line, pick = { pick(it) }) } }
                if (m.missing || !m.ready) item("none") { Trouble(if (m.ready) "這一區現在還沒有商品，先看看別區。" else "商品還沒準備好，等一下再打開看看。", "inbox") { shell.run("reload") } }
                else { m.jp?.let { wholesale(it, zone) }; m.daigou?.let { proxy(it, zone) }; m.women?.let { women(it, zone) } }
                item("wish") { WishRow(m.wish, Modifier.padding(horizontal = Side).padding(top = 44.dp)) { shell.go("wish", argsOf("zone" to m.line)) } }
                items(m.news) { n -> Box(Modifier.padding(horizontal = Side).padding(top = 20.dp)) { Panel0(gap = 4.dp) { if (n.d.isNotEmpty()) T(n.d, slim(12), Ink2); T(n.t, tWord) } } }
            }
        }
        if (stuck) CompositionLocalProvider(LocalBehind provides back) {
            Box(Modifier.fillMaxWidth().glass(androidx.compose.ui.graphics.RectangleShape, 0.74f, 0.dp).padding(top = edge.top).padding(horizontal = Side, vertical = 4.dp)) { LineTabs(m.lines, m.line, false, pick = { pick(it) }) }
        }
    }
}
/** 找不到想要的 → 許願 */
@Composable fun WishRow(text: String, mod: Modifier = Modifier, run: () -> Unit) = H(12, mod.fillMaxWidth().border(1.dp, Hair, RoundedCornerShape(Round.tile)).padding(18.dp)) { V(4, Modifier.weight(1f)) { T("找不到想要的？", ming(18)); T(text, tNote, Ink2) }; Btn("許願", icon = "star", run = run) }

// ---------- IP批發 ----------
private val STEPS = listOf("選商品" to "每款會寫一次要買幾個", "付款，開始湊單" to "先付款的排前面", "湊滿就向日本叫貨" to "廠商湊滿後約 2–3 週到台灣，7-11 取貨")
private fun LazyListScope.wholesale(m: Home.Wholesale, zone: Modifier) {
    val part = zone.padding(horizontal = Side).padding(top = 44.dp)
    m.cover?.let { c -> item("cover") { CoverBlock(c, zone) } }
    item("belt") {
        val shell = LocalShell.current; val t = shell.theme
        V(10, zone.padding(horizontal = Side).padding(top = 36.dp)) {
            Head("湊單進度", more = m.belt.hint) { shell.go("pools") }
            for (p in m.belt.pools) H(14, Modifier.heightIn(min = 30.dp).clearAndSetSemantics { contentDescription = "湊單組 ${p.code}，湊到 ${p.pct}%" }) { T(p.code, slim(14), mod = Modifier.width(26.dp)); Bar(p.pct, mod = Modifier.weight(1f)); Row(Modifier.width(52.dp), Arrangement.End) { Roll(p.pct, fat(20)); T("%", fat(20)) } }
            GoRow(m.belt.status.text, when (m.belt.status.dot) { "need" -> t["lemon"].vivid; "run" -> t["sky"].vivid; "ok" -> t["alt"].vivid; else -> Waiting }, Modifier.padding(top = 8.dp)) { if (m.belt.status.orders) shell.go("orders") else shell.toTab("browse") }
        }
    }
    item("cats") { val shell = LocalShell.current; V(12, part) { Head("找 IP", more = "全部 ${m.total} 款") { shell.toTab("browse", argsOf("cat" to "", "line" to "jp")) }; CatRail(m.cats) { shell.toTab("browse", argsOf("cat" to it, "line" to "jp")) } } }
    if (m.closing.isNotEmpty()) item("closing") { val shell = LocalShell.current; V(16, part) { Head("快結單", "時間到就收單，這一批就買不到了", "看全部") { shell.toTab("browse", argsOf("sort" to "closing", "line" to "jp")) }; CardGrid(m.closing, "closing") } }
    m.clr?.let { s -> item("clr") { val shell = LocalShell.current; Box(part) { Banner("lemon", s.shot, { shell.toTab("browse", argsOf("cat" to "clr", "line" to "jp")) }) { T("跳樓大拍賣", ming(25)); T(s.text, tNote); GoText("進去挑", Modifier.padding(top = 6.dp)) } } } }
    item("fresh") { val shell = LocalShell.current; V(16, part) { Head(m.fresh.title, "${m.fresh.n} 款", "看全部") { shell.toTab("browse", argsOf("sort" to "new", "line" to "jp")) }; CardShelf(m.fresh.items, "fresh") } }
    item("hot") { val shell = LocalShell.current; V(4, part) { Head("熱賣排行", "大家最近買最多", "看全部", Modifier.padding(bottom = 8.dp)) { shell.toTab("browse", argsOf("sort" to "hot", "line" to "jp")) }; m.hot.forEachIndexed { i, c -> RankRow(i + 1, c, i == m.hot.size - 1) } } }
    m.vip?.let { v -> item("vip") { val shell = LocalShell.current; Box(part) { Banner("alt", v.shot, { shell.go("member") }) { T(v.title, ming(25)); T(v.text, tNote); Price(v.n, 32, was = v.was); GoText(v.go, Modifier.padding(top = 2.dp)) } } } }
    item("first") { val shell = LocalShell.current; V(18, part) { Head("第一次來？", more = "看圖解") { shell.go("help") }; STEPS.forEachIndexed { i, s -> H(14, align = Alignment.Top) { Num(i + 1, 34); V(2, Modifier.weight(1f)) { T(s.first, ming(17)); T(s.second, tNote, Ink2) } } } } }
}
@Serializable class Added(val total: Int, val text: String)
/** 最上面那一塊：最快結單的那一個。左邊字、右邊商品，加入購物車的按鈕就在這裡 */
@Composable private fun CoverBlock(c: Home.Wholesale.Cover, mod: Modifier) {
    val shell = LocalShell.current; val go = buzz()
    CoverBlock0("cover", mod) { H(0, Modifier.padding(start = Side, end = 8.dp, top = 34.dp, bottom = 34.dp)) {
        V(10, Modifier.weight(1f)) {
            T(c.title, ming(32), max = 1, shrink = 0.7f)
            c.until?.let { FlipClock(it) }
            V(1) { T(c.plain, tWord.bold, max = 2); T(c.under, tNote, Ink3) }
            c.price.n?.let { Price(it, 52) }
            Btn(if (c.have > 0) "再加 ${c.unit} 個" else "加入 ${c.unit} 個", Kind.INK) { shell.scope.launch { val r = shell.ask<Added>("cartAdd", argsOf("id" to c.id, "qty" to c.unit)) ?: return@launch; go(HapticFeedbackType.Confirm); shell.flight = c.shot; shell.say(r.text, "cart", "去看看") { shell.toTab("cart") } } }
        }
        Pic(c.shot, 260.dp, mod = Modifier.size(178.dp, 230.dp).press(say = "看 ${c.name}") { shell.go("product", argsOf("id" to c.id), "cover/${c.id}") }.zoomFrom("cover/${c.id}"))
    } }
}
@Composable private fun RankRow(n: Int, c: Card, last: Boolean) = CardLink(c, "hot") {
    Column {
        H(14, Modifier.fillMaxWidth().padding(vertical = 14.dp)) {
            Box(Modifier.width(26.dp), Alignment.Center) { T("$n", fat(26)) }
            Tile(c.shot, 96.dp, 9.dp, mod = Modifier.width(94.dp).zoomFrom("hot/${c.id}"))
            V(3, Modifier.weight(1f)) { T(c.name, tWord, max = 2); CostView(c.price, 25); H(7, Modifier.padding(top = 2.dp)) { Badge(c.badge); MetaView(c.meta, c.end) } }
        }
        if (!last) Hair()
    }
}

// ---------- 女裝批發 ----------
private fun Home.Women.Look.card() = Card(id, route, line, name, series, shot, price, badge, meta, null, size, fav)
private fun LazyListScope.women(m: Home.Women, zone: Modifier) {
    m.front?.let { f -> item("cover") {
        val shell = LocalShell.current
        CoverBlock0("pink", zone) { H(0, Modifier.padding(start = Side, end = 14.dp, top = 12.dp, bottom = 12.dp)) {
            V(12, Modifier.weight(1f)) {
                T("每款 ${m.min} 件起\n可以混色", ming(32).loose(1.36), max = 2, shrink = 0.7f)
                T("韓國、中國現貨，付款後約 1–2 週到台灣。有標價的直接下單，沒標價的私訊問。", tWord.medium)
                f.price.n?.let { n -> V { Price(n, 38); T(f.name, tNote) } }
            }
            Pic(f.shot, 420.dp, mod = Modifier.size(150.dp, 400.dp).press(say = "看 ${f.name}") { shell.go(f.route, argsOf("id" to f.id), "front/${f.id}") }.zoomFrom("front/${f.id}"))
        } }
    } }
    val priced = m.items.count { it.priced }; val only = WomenOnly
    item("picks") {
        V(14, zone.padding(horizontal = Side).padding(top = 34.dp, bottom = 18.dp)) {
            T("${m.items.size} 款新款", ming(23))
            Flow { Chip("全部 ${m.items.size}", only.at == "") { only.at = "" }; Chip("有標價 $priced", only.at == "priced") { only.at = "priced" }; if (priced < m.items.size) Chip("私訊報價 ${m.items.size - priced}", only.at == "ask") { only.at = "ask" } }
        }
    }
    items(m.items.filter { only.at == "" || (only.at == "priced") == it.priced }.chunked(2), { "women/${it[0].id}" }) { two -> Box(zone.padding(horizontal = Side).padding(bottom = 26.dp)) { CardGrid(two.map { it.card() }, "women") } }
}
private object WomenOnly { var at by mutableStateOf("") }

// ---------- 各國代購 ----------
private fun LazyListScope.proxy(m: Home.Proxy, zone: Modifier) {
    val part = zone.padding(horizontal = Side).padding(top = 44.dp)
    item("cover") {
        val shell = LocalShell.current
        CoverBlock0("sky", zone) { H(0, Modifier.padding(start = Side, end = 6.dp, top = 26.dp, bottom = 26.dp)) {
            V(12, Modifier.weight(1f)) { T("限定、搶購款\n幫你買", ming(32).loose(1.36), max = 2, shrink = 0.7f); T("日本、韓國都可以。先付第一筆，買到後寄回台灣；到貨秤重再補運費，7-11 取貨。", tWord.medium) }
            m.front?.let { f -> Pic(f.shot, 300.dp, mod = Modifier.size(172.dp, 280.dp).press(say = "看 ${f.name}") { shell.go(f.route, argsOf("id" to f.id), "front/${f.id}") }.zoomFrom("front/${f.id}")) }
        } }
    }
    fun rows(id: String, title: String, sub: String, all: List<Home.Proxy.Row>, mod: Modifier) { if (all.isNotEmpty()) item(id) { Column(mod) { Head(title, sub, mod = Modifier.padding(bottom = 8.dp)); for (r in all) ProxyRow(r, r.id == all.last().id) } } }
    rows("open", "開放中", "現在就能下單，結單前都可以改", m.open, zone.padding(horizontal = Side).padding(top = 36.dp))
    rows("soon", "即將開放", "時間到才能下單，可以先看", m.soon, part)
    rows("closed", "已結單", "這一次的收完了", m.closed, part)
    item("ways") {
        V(14, part) {
            Head("兩種買法", "每個商品會寫清楚是哪一種")
            Column {
                H(12, Modifier.padding(vertical = 10.dp)) { Spacer(Modifier.width(66.dp)); T("幫我買", ming(17), mod = Modifier.weight(1f)); T("我自己買", ming(17), mod = Modifier.weight(1f)) }
                for (r in m.ways) { Hair(); H(12, Modifier.padding(vertical = 12.dp).semantics(mergeDescendants = true) {}, Alignment.Top) { T(r.firstOrNull() ?: "", tNote, Ink2, Modifier.width(66.dp)); for (i in 1..2) T(r.getOrElse(i) { "" }, tNote.medium, mod = Modifier.weight(1f)) } }
            }
        }
    }
    item("fee") {
        val t = LocalShell.current.theme; var mine by remember { mutableStateOf("buy") }
        V(14, part) {
            Head("費用怎麼算", "三筆加起來，就是你全部會付的錢")
            Seg(listOf(SegOne("buy", "幫我買"), SegOne("self", "我自己買")), mine) { mine = it }
            Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), Arrangement.spacedBy(6.dp), Alignment.CenterVertically) {
                (if (mine == "self") m.fee.self else m.fee.buy).forEachIndexed { i, f ->
                    if (i > 0) Ico("plus", 13, bold = true)
                    Column(Modifier.weight(1f).fillMaxHeight().heightIn(min = 82.dp).round(if (f[2] == "now") t["lemon"].soft else if (f[2] == "later") t["sky"].soft else Shelf, 14).padding(horizontal = 4.dp, vertical = 8.dp), Arrangement.spacedBy(4.dp, Alignment.CenterVertically), Alignment.CenterHorizontally) { T(f[0], ming(17), align = TextAlign.Center); T(f[1], tTiny.semi, align = TextAlign.Center) }
                }
            }
            T(m.fee.note, tNote, Ink2)
        }
    }
}
@Composable private fun ProxyRow(r: Home.Proxy.Row, last: Boolean) {
    val shell = LocalShell.current; val lemon = Modifier.background(shell.theme["lemon"].soft, RoundedCornerShape(Round.badge)).padding(horizontal = 7.dp, vertical = 3.dp)
    Column(Modifier.press { shell.go(r.route, argsOf("id" to r.id), "row/${r.id}") }) {
        H(16, Modifier.fillMaxWidth().padding(vertical = 18.dp).graphicsLayer { alpha = if (r.state == "closed") 0.6f else 1f }) {
            Tile(r.shot, 124.dp, 10.dp, mod = Modifier.width(118.dp).zoomFrom("row/${r.id}"))
            V(4, Modifier.weight(1f)) {
                T(r.name, tWord, max = 2); CostView(r.price, 27); T(r.how, tNote, Ink2, max = 1, shrink = 0.8f)
                Flow(6.dp, 6.dp, Modifier.padding(top = 2.dp)) {
                    r.closeAt?.let { Countdown(it, style = slim(12), mod = lemon) }; r.openAt?.let { Countdown(it, "再 ", slim(12), mod = lemon) }
                    r.tags.forEachIndexed { i, t -> Badge(Mark(if (i == 0 && r.closeAt == null && r.openAt == null && r.state != "closed") "pre" else "now", t)) }
                }
            }
        }
        if (!last) Hair()
    }
}

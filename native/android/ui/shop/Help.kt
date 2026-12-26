package tw.zoare.mall

import androidx.compose.animation.*
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInParent
import androidx.compose.ui.semantics.*
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** 怎麼買：八章，上面一排點一下就跳過去，往下滑的時候會跟著亮 */
@Composable fun HelpView() = Load<Help>("help") { HelpBody(it) }
@Composable private fun HelpBody(m: Help) {
    val shell = LocalShell.current; val page = rememberPage(); val scope = rememberCoroutineScope(); var line by remember { mutableStateOf<Ask?>(null) }; val bar = rememberScrollState(); val where = remember { HashMap<String, Pair<Int, Int>>() }; var wide by remember { mutableIntStateOf(0) }
    /** 現在看到哪一章：最後一個上緣已經到螢幕上面三分之一的 */
    val at by remember { derivedStateOf { val y = page.scroll.value + page.room * 0.34f; m.chapters.lastOrNull { c -> (page.spots[c.id] ?: Float.MAX_VALUE) <= y }?.id ?: m.chapters.first().id } }
    LaunchedEffect(at) { where[at]?.let { (x, w) -> bar.animateScrollTo((x + w / 2 - wide / 2).coerceAtLeast(0), glide()) } }
    Framed("怎麼買", "cover", state = page, gap = 50.dp, bar = {
        // 左右滑到螢幕邊：兩邊的留白放在裡面
        Row(Modifier.bleed().fillMaxWidth().onGloballyPositioned { wide = it.size.width }.horizontalScroll(bar).padding(horizontal = Side), Arrangement.spacedBy(8.dp)) { for (c in m.chapters) Chip(c.name, c.id == at, mod = Modifier.onGloballyPositioned { where[c.id] = it.positionInParent().x.toInt() to it.size.width }) { scope.launch { page.jump(c.id) } } }
    }, top = { T("怎麼買", ming(35).loose(1.2), mod = Modifier.headline()); for (t in m.lead) T(t, tWord.medium, mod = Modifier.padding(top = 4.dp)) }) {
        for (c in m.chapters) key(c.id) { V(18, Modifier.fillMaxWidth().spot(c.id)) {
            Row(Modifier.semantics(mergeDescendants = true) { heading() }, Arrangement.spacedBy(11.dp)) { Num(c.no, 28, true); T(c.title, ming(23), mod = Modifier.weight(1f)) }
            when (c.id) {
                "steps" -> Steps(m); "pool" -> Pooling(m.pool); "stock" -> Stock(m.stock); "ship" -> Ship(m.ship); "pay" -> Pay(m.pay); "member" -> m.member?.let { Tiers(it) }
                "defect" -> V(16) { for (w in m.defect) Point(w.title, w.text) }
                else -> Btn(m.contact.go, Kind.LINE, icon = "chat", tall = true, wide = true) { line = Ask(m.contact.go, "想問什麼都可以。", "你好，我想問：", "") }
            }
        } }
    }
    line?.let { LineSheet(it) { line = null } }
}
@Composable private fun Point(title: String, text: String, n: Int? = null) = Row(Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}, Arrangement.spacedBy(13.dp)) { if (n != null) Num(n, 28); V(3, Modifier.weight(1f)) { T(title, ming(17)); T(rich(text), tWord, Ink2) } }
@Composable private fun Rows(rows: List<List<String>>) = Column { for (r in rows) { Hair(); KV(r.first(), r.last(), Modifier.padding(vertical = 5.dp)) }; Hair() }

@Composable private fun Steps(m: Help) {
    var zone by remember { mutableStateOf(m.line) }; val s = m.steps.firstOrNull { it.id == zone } ?: m.steps.firstOrNull() ?: return
    Seg(m.steps.map { SegOne(it.id, it.name) }, s.id) { zone = it }
    AnimatedContent(s, transitionSpec = { fadeIn(tween(200)) togetherWith fadeOut(tween(120)) using SizeTransform(false) }, label = "steps") { x -> V(18) { x.list.forEachIndexed { i, w -> Point(w.title, w.text, i + 1) } } }
}
@Composable private fun Pooling(p: Help.Group) { val shell = LocalShell.current; PoolDemo(p); T(rich(p.text), tWord); Rows(p.rows); Btn(p.go, Kind.GHOST) { shell.go("pools") } }
/** 示範的一組：大家陸續付款，進度自己往上走，走到滿 */
@Composable private fun PoolDemo(g: Help.Group) {
    val still = LocalStill.current; val seen = LocalSeen.current; var i by remember { mutableIntStateOf(if (still) maxOf(0, g.demo.size - 2) else 0) }; val pct = g.demo.getOrNull(i) ?: 0; val full = pct >= 100
    LaunchedEffect(seen) { if (still || !seen || g.demo.size < 2) return@LaunchedEffect; while (true) { delay(if (i == g.demo.lastIndex) 3000 else 1400); i = (i + 1) % g.demo.size } }
    Panel0(Modifier.semantics(mergeDescendants = true) {}, pad = 18.dp, gap = 10.dp) {
        Row(Modifier.fillMaxWidth()) { T(g.name, ming(18), mod = Modifier.weight(1f).alignByBaseline()); if (full) T(g.full.first(), ming(21), mod = Modifier.alignByBaseline()) else Roll(pct, fat(25), mod = Modifier.alignByBaseline(), text = "$pct%") }
        Bar(pct, 9.dp, back = Shelf2); T(if (full) g.full.last() else g.going, tNote, Ink2)
    }
}
@Composable private fun Stock(s: Help.Stock) {
    Column { for (r in s.rows) { Hair(); Row(Modifier.fillMaxWidth().padding(vertical = 15.dp).semantics(mergeDescendants = true) {}, Arrangement.spacedBy(14.dp)) { V(7, Modifier.width(92.dp)) { for (k in r.marks) Badge(k) }; T(rich(r.text), tWord, mod = Modifier.weight(1f)) } }; Hair() }
    Panel0(gap = 5.dp) { T(s.title, ming(17)); T(s.text, tWord, Ink2) }
}
@Composable private fun Ship(s: Help.Ship) {
    var kg by remember { mutableIntStateOf(2) }; val k = s.kgs.firstOrNull { it.kg == kg } ?: s.kgs.firstOrNull(); Tick(kg)
    T(rich(s.text), tWord)
    V(10) { T(s.ask, tWord.bold); Even(4, 8.dp) { for (x in s.kgs) { val on = x.kg == k?.kg; val ink = if (on) Paper else Ink; Row(Modifier.press(role = Role.RadioButton) { kg = x.kg }.heightIn(min = 48.dp).round(if (on) Ink else Shelf, 13).semantics(mergeDescendants = true) { selected = on }, Arrangement.spacedBy(3.dp, Alignment.CenterHorizontally), Alignment.CenterVertically) { T("${x.kg}", fat(20), ink); T("公斤", tTiny.semi, ink, max = 1) } } } }
    if (k != null) Panel0(Modifier.semantics(mergeDescendants = true) {}, pad = 18.dp, gap = 12.dp) {
        Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(8.dp)) { V(2, Modifier.weight(1f)) { T(s.rows.first(), tWord); T(k.math, tNote, Ink2) }; Roll(k.fee, tWord.bold, text = nt(k.fee)) }
        Hair(Hair2); Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(8.dp)) { T(s.rows.last(), tWord, mod = Modifier.weight(1f)); T(nt(s.dom), tWord.bold) }
        Hair(Hair2); H(8, Modifier.fillMaxWidth()) { T(s.sum, tWord.bold, mod = Modifier.weight(1f)); Price(k.sum, 38) }
    }
    T(s.note, tNote, Ink2); T(rich(s.coupon), tNote)
}
@Composable private fun Pay(p: Help.Pay) {
    Rows(p.rows)
    Panel0(pad = 18.dp, gap = 10.dp) { T(p.five.first(), tNote, Ink2); H(0, Modifier.clearAndSetSemantics {}) { T("0000-0000-", slim(23), Ink2); T("12345", slim(23), Ink, Modifier.background(LocalShell.current.theme["lemon"].vivid, RoundedCornerShape(7.dp)).padding(horizontal = 7.dp, vertical = 4.dp)) }; T(p.five.last(), tWord.bold) }
    T(rich(p.text), tWord)
}
@Composable private fun Tiers(t: Help.Tiers) {
    val shell = LocalShell.current
    Column { for (r in t.rows) { Hair(); Row(Modifier.fillMaxWidth().padding(vertical = 15.dp).semantics(mergeDescendants = true) {}, Arrangement.spacedBy(14.dp)) {
        V(4, Modifier.weight(1f)) { H(7) { T(r.name, ming(17)); if (r.mine) T("你現在", tTiny.bold, Ink, Modifier.background(shell.theme["lemon"].vivid, CircleShape).padding(horizontal = 8.dp, vertical = 3.dp), max = 1) }; T(r.text, tWord, Ink2) }
        val f = r.fee; if (f != null) Price(f, 23, tag = r.per) else T("免費", ming(18))
    } }; Hair() }
    T(t.note, tNote, Ink2); Btn(t.go, Kind.GHOST) { shell.go("member") }
}

package tw.zoare.mall

import androidx.compose.animation.*
import androidx.compose.animation.core.tween
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInParent
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.*
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** 怎麼買：八章，上面一排點一下就跳過去，往下滑的時候會跟著亮 */
@Composable fun HelpView() = Load<Help>("help") { HelpBody(it) }
@Composable private fun HelpBody(m: Help) {
    val page = rememberPage(); val scope = rememberCoroutineScope(); val den = LocalDensity.current; var line by remember { mutableStateOf<Ask?>(null) }; var zone by remember { mutableStateOf("") }; val here = zone.ifEmpty { m.line }
    val bar = rememberScrollState(); val where = remember { HashMap<String, Pair<Int, Int>>() }; var wide by remember { mutableIntStateOf(0) }
    /** 現在看到哪一章：標題已經到黏著的那一排下面的最後一章；還在最上面的時候都不亮，滑到底就是最後一章 */
    val at by remember(m) { derivedStateOf {
        val y = page.scroll.value; val edge = y + page.over + with(den) { 148.dp.toPx() }
        if (y <= with(den) { 40.dp.toPx() }) "" else if (y >= page.scroll.maxValue - with(den) { 24.dp.toPx() }) m.chapters.last().id else m.chapters.lastOrNull { c -> (page.spots[c.id] ?: Float.MAX_VALUE) <= edge }?.id ?: ""
    } }
    LaunchedEffect(at) { where[at]?.let { (x, w) -> bar.animateScrollTo((x + w / 2 - wide / 2).coerceAtLeast(0), glide()) } }
    Framed("怎麼買", here, state = page, under = 28.dp, bar = {
        // 左右滑到螢幕邊：兩邊的留白放在裡面
        Row(Modifier.bleed().fillMaxWidth().onGloballyPositioned { wide = it.size.width }.horizontalScroll(bar).padding(horizontal = Side), Arrangement.spacedBy(6.dp)) { for (c in m.chapters) Chip(c.name, c.id == at, mod = Modifier.onGloballyPositioned { where[c.id] = it.positionInParent().x.toInt() to it.size.width }) { scope.launch { page.jump(c.id, page.over + with(den) { 88.dp.toPx() }) } } }
    }, top = { T("怎麼買", ming(34), mod = Modifier.headline()); LeadIn("**${m.lead.firstOrNull() ?: ""}**\n" + m.lead.drop(1).joinToString("\n")) }) {
        for (c in m.chapters) key(c.id) { V(18, Modifier.fillMaxWidth().spot(c.id)) {
            Row(Modifier.semantics(mergeDescendants = true) { heading() }, Arrangement.spacedBy(10.dp)) { Box(Modifier.padding(top = 1.dp)) { Num(c.no, 28, true, word = 14) }; T(c.title, ming(23), mod = Modifier.weight(1f)) }
            when (c.id) {
                "steps" -> Steps(m, here) { zone = it }; "pool" -> Pooling(m.pool); "stock" -> Stock(m.stock); "ship" -> Ship(m.ship); "pay" -> Pay(m.pay); "member" -> m.member?.let { Tiers(it) }
                "defect" -> Column { m.defect.forEachIndexed { i, w -> Point(i, m.defect.size, w.text) { T(w.title, ming(17)) } } }
                else -> { Panel0(Modifier.semantics(mergeDescendants = true) {}, pad = 18.dp, gap = 4.dp) { T(m.contact.label, tNote, Ink2); Box(Modifier.heightIn(min = 34.dp), Alignment.CenterStart) { SelectionContainer { T(m.lineId, slim(26)) } } }; Btn(m.contact.go, Kind.LINE, tall = true, wide = true) { line = Ask(m.contact.go, "想問什麼都可以。", "你好，我想問：", "") } }
            }
        } }
    }
    line?.let { LineSheet(it) { line = null } }
}
/** 一條一條的：上面一行（右邊可以有價錢），下面說明，中間隔一條細線 */
@Composable private fun Point(i: Int, n: Int, text: String, head: @Composable () -> Unit) = Column(Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}) { if (i > 0) Hair(); V(4, Modifier.padding(top = if (i == 0) 0.dp else 16.dp, bottom = if (i == n - 1) 0.dp else 16.dp)) { head(); T(rich(text), tBody, Ink2) } }

@Composable private fun Steps(m: Help, here: String, pick: (String) -> Unit) {
    val s = m.steps.firstOrNull { it.id == here } ?: m.steps.firstOrNull() ?: return
    Seg(m.steps.map { SegOne(it.id, it.name) }, s.id) { pick(it) }
    AnimatedContent(s, Modifier.padding(top = 2.dp), transitionSpec = { fadeIn(tween(200)) togetherWith fadeOut(tween(120)) using SizeTransform(false) }, label = "steps") { x -> V(18) { x.list.forEachIndexed { i, w ->
        Row(Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}, Arrangement.spacedBy(12.dp)) { Num(i + 1, 28, word = 13); V(1, Modifier.weight(1f)) { T(w.title, ming(17)); T(rich(w.text), tBody, Ink2) } }
    } } }
}
@Composable private fun Pooling(p: Help.Group) { val shell = LocalShell.current; PoolDemo(p); T(rich(p.text), tBody); SpecRows(p.rows); Btn(p.go, Kind.GHOST) { shell.go("pools") } }
/** 示範的一組：大家陸續付款，進度自己往上走，走到滿 */
@Composable private fun PoolDemo(g: Help.Group) {
    val still = LocalStill.current; val seen = LocalSeen.current; var i by remember { mutableIntStateOf(if (still) minOf(3, maxOf(0, g.demo.lastIndex)) else 0) }; val pct = g.demo.getOrNull(i) ?: 0; val full = pct >= 100
    LaunchedEffect(seen) { if (still || !seen || g.demo.size < 2) return@LaunchedEffect; while (true) { delay(if (i == g.demo.lastIndex) 3000 else 1400); i = (i + 1) % g.demo.size } }
    Panel0(Modifier.clearAndSetSemantics {}, pad = 18.dp, gap = 10.dp) {
        H(8, Modifier.fillMaxWidth()) { T(g.name, ming(17), mod = Modifier.weight(1f)); Box(Modifier.heightIn(min = 24.dp), Alignment.CenterEnd) { if (full) T(g.full.first(), ming(17)) else Roll(pct, fat(24).copy(letterSpacing = (-0.3).sp), mod = Modifier.digits(24), text = "$pct%") } }
        Bar(pct, 8.dp); T(if (full) g.full.last() else g.going, tNote, Ink2)
    }
}
@Composable private fun Stock(s: Help.Stock) {
    Column { for (r in s.rows) { Hair(); Row(Modifier.fillMaxWidth().padding(vertical = 13.dp).semantics(mergeDescendants = true) {}) { V(5, Modifier.width(98.dp).padding(top = 1.dp)) { for (k in r.marks) Badge(k) }; T(rich(r.text), tName.loose(1.5), mod = Modifier.weight(1f)) } }; Hair() }
    Panel0(Modifier.semantics(mergeDescendants = true) {}, pad = 18.dp, gap = 1.dp) { T(s.title, ming(17)); T(s.text, tBody, Ink2) }
}
@Composable private fun Ship(s: Help.Ship) {
    var kg by remember { mutableIntStateOf(2) }; val k = s.kgs.firstOrNull { it.kg == kg } ?: s.kgs.firstOrNull(); Tick(kg); val money = slim(15).loose(1.5)
    T(rich(s.text), tBody)
    V(8) { T(s.ask, tName.bold); Even(4, 8.dp) { for (x in s.kgs) { val on = x.kg == k?.kg; val ink = if (on) Paper else Ink; Row(Modifier.press(role = Role.RadioButton) { kg = x.kg }.height(46.dp).round(if (on) Ink else Shelf, 10).wrapContentHeight().semantics(mergeDescendants = true) { selected = on }, Arrangement.spacedBy(4.dp, Alignment.CenterHorizontally)) { T("${x.kg}", fat(20).copy(letterSpacing = (-0.2).sp), ink, Modifier.alignByBaseline(), max = 1); T("公斤", tNote.loose(1.2), ink, Modifier.alignByBaseline(), max = 1) } } } }
    if (k != null) Panel0(Modifier.semantics(mergeDescendants = true) {}, pad = 18.dp) {
        Row(Modifier.fillMaxWidth().padding(bottom = 11.dp), Arrangement.spacedBy(10.dp)) { Column(Modifier.weight(1f)) { T(s.rows.first(), tName.loose(1.5), Ink2); T(k.math, tTiny.loose(1.5), Ink2) }; Roll(k.fee, money, text = nt(k.fee)) }
        Hair(); Row(Modifier.fillMaxWidth().padding(vertical = 11.dp), Arrangement.spacedBy(10.dp)) { T(s.rows.last(), tName.loose(1.5), Ink2, Modifier.weight(1f)); T(nt(s.dom), money, max = 1) }
        Hair(); H(10, Modifier.fillMaxWidth().padding(top = 16.dp)) { T(s.sum, tName.bold, mod = Modifier.weight(1f)); Price(k.sum, 34, keep = true) }
    }
    T(s.note, tNote, Ink2); T(rich(s.coupon), tNote, Ink2)
}
@Composable private fun Pay(p: Help.Pay) {
    SpecRows(p.rows, 86.dp)
    Panel0(Modifier.semantics(mergeDescendants = true) {}, pad = 18.dp, gap = 12.dp) {
        T(p.five.first(), tNote, Ink2)
        H(9, Modifier.clearAndSetSemantics {}) { for (d in listOf("•••", "••••", "••")) T(d, tBody.sized(17.sp).loose(1.55).copy(letterSpacing = 1.sp), Ink2, max = 1); T("12345", fat(28).copy(letterSpacing = 1.1.sp), mod = Modifier.padding(start = 2.dp).round(LocalShell.current.theme["lemon"].soft, 10).padding(start = 14.dp, top = 11.dp, end = 13.dp, bottom = 10.dp).digits(28), max = 1) }
        T(p.five.last(), tName.bold)
    }
    T(rich(p.text), tBody)
}
@Composable private fun Tiers(t: Help.Tiers) {
    val shell = LocalShell.current
    Column { t.rows.forEachIndexed { i, r -> Point(i, t.rows.size, r.text) { H(8, Modifier.fillMaxWidth()) {
        T(r.name, ming(17), max = 1); if (r.mine) Badge(Mark("pre", "你現在")); Spacer(Modifier.weight(1f))
        val f = r.fee; if (f != null) H(2, align = Alignment.Bottom) { Price(f, 24); T("／${r.per}", tNote, Ink2, Modifier.slot(13f), max = 1) } else T("免費", ming(17))
    } } } }
    T(t.note, tNote, Ink2); Btn(t.go, Kind.GHOST) { shell.go("member") }
}

package tw.zoare.mall

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import tw.zoare.mall.brain.argsOf

/** 湊單進度：怎麼湊 → 我的單在哪幾組 → 其他組。點一組看裡面有哪些商品 */
@Composable fun PoolsView() {
    val shell = LocalShell.current; var open by remember { mutableStateOf<Named?>(null) }
    Load<Pools>("pools") { m -> PoolsBody(m) { g -> shell.scope.launch { shell.ready("pool", argsOf("id" to g.id)); open = Named(g.id, g.name) } } }
    open?.let { p -> Load<Maybe<PoolSheet>>("pool", argsOf("id" to p.id)) { m -> PoolPeek(p.name, m) { open = null } } }
}
@Composable private fun PoolsBody(m: Pools, open: (Pools.One) -> Unit) {
    val shell = LocalShell.current
    Paged("湊單進度", "cover", size = 32, reload = { shell.act("reload") }, top = {
        T(m.why, tBody, mod = Modifier.padding(top = 16.dp))
        // 1 付款 → 2 大家一起湊 → 3 湊滿就叫貨
        Row(Modifier.fillMaxWidth().padding(top = 16.dp)) { m.steps.forEachIndexed { i, s ->
            @Composable fun line(on: Boolean, mod: Modifier) = Box(mod.height(1.dp).background(if (on) DarkLine else Color.Transparent))
            V(3, Modifier.weight(1f).semantics(mergeDescendants = true) {}, Alignment.CenterHorizontally) {
                H(6, Modifier.fillMaxWidth().padding(bottom = 5.dp)) { line(i > 0, Modifier.weight(1f)); Box(Modifier.size(28.dp).background(Paper.copy(alpha = 0.55f), CircleShape), Alignment.Center) { T("${i + 1}", slim(13), Ink3) }; line(i < m.steps.lastIndex, Modifier.weight(1f)) }
                T(s.label, tTiny.bold, max = 1, align = TextAlign.Center, shrink = 0.8f); T(s.note, tTiny.semi, Ink3, max = 1, align = TextAlign.Center, shrink = 0.8f)
            }
        } }
        // 三個總數：半透明的一條白
        H(0, Modifier.fillMaxWidth().padding(top = 16.dp).round(Paper.copy(alpha = 0.55f), 10).padding(start = 6.dp, end = 6.dp, top = 14.dp, bottom = 12.dp)) { m.kpis.forEachIndexed { i, k ->
            V(8, Modifier.weight(1f).semantics(mergeDescendants = true) {}, Alignment.CenterHorizontally) { Roll(k.n, fat(25), mod = Modifier.digits(25), text = "${k.n}${k.unit}"); T(k.label, tTiny.loose(1.3), max = 1) }
            if (i < m.kpis.lastIndex) Box(Modifier.size(1.dp, 43.dp).background(Ink.copy(alpha = 0.14f)))
        } }
    }) {
        m.none?.let { n -> Part(m.mineTitle, sub = m.mineSub) { Panel0(pad = 18.dp, gap = 12.dp) { T(n.title, ming(17)); T(n.text, tBody, Ink2); Btn("去逛逛", Kind.GHOST) { shell.toTab("browse") } } } }
        m.parts.forEachIndexed { i, p -> key(p.id) { Part(p.title, sub = p.sub, mod = Modifier.spot("s${i + 1}")) { when (p.id) {
            // 還沒有人付款的矮矮一列、少量的兩個一排，其他一組一列
            "zero" -> Column(Modifier.fillMaxWidth().offset(y = (-6).dp)) { p.list.forEachIndexed { k, g -> key(g.id) { if (k > 0) Hair(); ZeroRow(g) { open(g) } } } }
            "small" -> V(28, Modifier.fillMaxWidth()) { for (two in p.list.chunked(2)) Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(18.dp)) { for (g in two) key(g.id) { PoolRow(g, Modifier.weight(1f)) { open(g) } }; if (two.size == 1) Spacer(Modifier.weight(1f)) } }
            else -> V(26, Modifier.fillMaxWidth()) { for (g in p.list) key(g.id) { PoolRow(g, Modifier.fillMaxWidth()) { open(g) } } }
        } } } }
    }
}
/** 一組：商品站在進度條上，下面是哪一組、走到哪、幾款。湊滿的不寫 100%，蓋一個章 */
@Composable private fun PoolRow(g: Pools.One, mod: Modifier, open: () -> Unit) = V(10, mod.press(say = "看這一組有哪些商品", run = open).semantics(mergeDescendants = true) {}) {
    Box(Modifier.fillMaxWidth()) {
        Standing(g.shots, g.pct, if (g.small) 74.dp else minOf(250.dp, LocalRoom.current - 142.dp), if (g.small) 64.dp else 58.dp, if (g.small) 66.dp else 58.dp, if (g.small) 25 else 30, if (g.small) 6.dp else 8.dp, bare = g.full)
        if (g.full) Box(Modifier.align(Alignment.TopEnd).padding(end = 2.dp).height(if (g.small) 54.dp else 46.dp), Alignment.BottomEnd) { Stamp("湊滿了", if (g.small) 16 else 21, StampRed, side = if (g.small) 6 else 9, top = if (g.small) 1 else 2, low = if (g.small) 3 else 4) }
    }
    if (g.small) T(g.name, tNote.loose(1.5)) else PoolLine(g.name, g.state, g.n)
    if (g.wait) H(8, Modifier.offset(y = (-3).dp)) { Tag("還沒付款"); T("付款後才算進來", tNote) }
}
@Composable private fun ZeroRow(g: Pools.One, open: () -> Unit) = H(14, Modifier.fillMaxWidth().press(say = "看這一組有哪些商品", run = open).heightIn(min = 62.dp).semantics(mergeDescendants = true) {}) {
    MiniRow(g.shots.take(3).map { Mini(it) }, 38.dp, 3); T(g.name, tName.bold, mod = Modifier.weight(1f), max = 1); H(3) { T(g.n, tNote, Ink2); Ico("chev-r", 14, Ink2) }
}
/** 一組的面板：湊到幾 % → 一起湊的是什麼 → 裡面的商品一樣一行 */
@Composable private fun PoolPeek(name: String, m: Maybe<PoolSheet>, close: () -> Unit) = Sheet(m.it?.title ?: name, close) {
    val shell = LocalShell.current; val shut = LocalClose.current; val p = m.it; val line = Ink.copy(alpha = 0.12f)
    if (p == null) T(m.gone ?: "", tBody) else {
        V(6, Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}) {
            Roll(p.pct, fat(36), mod = Modifier.padding(top = 4.dp, bottom = 6.dp).digits(36), text = "${p.pct}%"); Bar(p.pct, 10.dp, back = Ink.copy(alpha = 0.1f), least = 4)
            Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(6.dp)) { T(p.state, tNote, Ink3, Modifier.weight(1f)); T(p.goal, tNote, Ink3, max = 1) }
        }
        T(p.say, tNote, Ink3)
        Column(Modifier.fillMaxWidth()) { Hair(line); for (x in p.items) key(x.id) {
            H(12, Modifier.fillMaxWidth().press { shut(); shell.go("product", argsOf("id" to x.id)) }.padding(vertical = 11.dp).semantics(mergeDescendants = true) {}) {
                MiniTile(Mini(x.shot), 60.dp, Ink.copy(alpha = 0.055f), Round.tile); V(4, Modifier.weight(1f)) { T(x.name, tName.semi.loose(1.45), max = 2); T(x.unit, tTiny.semi, Ink3) }; T(nt(x.n), fat(21), mod = Modifier.digits(21), max = 1)
            }
            Hair(line)
        } }
        p.more?.let { more -> Btn(more, Kind.GHOST, wide = true) { shut(); shell.toTab("browse", argsOf("pool" to p.id, "line" to "jp")) } }
    }
}

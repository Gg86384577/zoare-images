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
    Paged("湊單進度", "cover", reload = { shell.act("reload") }, top = {
        T(m.why, tWord, mod = Modifier.padding(top = 8.dp))
        Row(Modifier.fillMaxWidth().padding(top = 18.dp)) { m.steps.forEachIndexed { i, s ->
            @Composable fun line(on: Boolean, mod: Modifier) = Box(mod.height(1.5.dp).background(if (on) Ink.copy(alpha = 0.3f) else Color.Transparent))
            V(6, Modifier.weight(1f).semantics(mergeDescendants = true) {}, Alignment.CenterHorizontally) {
                H(4, Modifier.fillMaxWidth()) { line(i > 0, Modifier.weight(1f)); Box(Modifier.size(28.dp).background(Paper.copy(alpha = 0.7f), CircleShape), Alignment.Center) { T("${i + 1}", slim(13)) }; line(i < m.steps.lastIndex, Modifier.weight(1f)) }
                T(s.label, tTiny.bold, max = 1, align = TextAlign.Center, shrink = 0.8f); T(s.note, tTiny.medium, max = 1, align = TextAlign.Center, shrink = 0.8f)
            }
        } }
        H(0, Modifier.fillMaxWidth().padding(top = 18.dp).round(Paper.copy(alpha = 0.55f), 16).padding(vertical = 13.dp)) { m.kpis.forEachIndexed { i, k ->
            V(2, Modifier.weight(1f).semantics(mergeDescendants = true) {}, Alignment.CenterHorizontally) { Row { Roll(k.n, fat(27), mod = Modifier.alignByBaseline()); T(k.unit, fat(16), mod = Modifier.alignByBaseline()) }; T(k.label, tTiny.medium, max = 1) }
            if (i < m.kpis.lastIndex) Box(Modifier.size(1.dp, 42.dp).background(Ink.copy(alpha = 0.16f)))
        } }
    }) {
        m.none?.let { n -> Part(m.mineTitle) { Panel0(gap = 5.dp) { T(n.title, ming(18)); T(n.text, tNote, Ink2); Btn("去逛逛", Kind.GHOST, Modifier.padding(top = 8.dp)) { shell.toTab("browse") } } } }
        m.parts.forEachIndexed { i, p -> key(p.id) { Part(p.title, sub = p.sub, mod = Modifier.spot("s${i + 1}")) { V(26, Modifier.fillMaxWidth()) { for (g in p.list) key(g.id) {
            V(10, Modifier.fillMaxWidth().press(say = "看這一組有哪些商品") { open(g) }.semantics(mergeDescendants = true) {}) { Standing(g.shots, g.pct); PoolLine(g.name, g.state, g.n, g.wait) }
        } } } } }
    }
}
@Composable private fun PoolPeek(name: String, m: Maybe<PoolSheet>, close: () -> Unit) = Sheet(m.it?.title ?: name, close) {
    val shell = LocalShell.current; val shut = LocalClose.current; val p = m.it
    if (p == null) T(m.gone ?: "", tBody) else {
        V(8, Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}) { Row(Modifier.fillMaxWidth()) { T(p.state, tWord.semi, mod = Modifier.weight(1f).alignByBaseline()); Roll(p.pct, fat(31), mod = Modifier.alignByBaseline(), text = "${p.pct}%") }; Bar(p.pct, 9.dp) }
        T(p.say, tNote, Ink2)
        V(22) { for (two in p.items.chunked(2)) Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(14.dp)) {
            for (x in two) key(x.id) { V(4, Modifier.weight(1f).press { shut(); shell.go("product", argsOf("id" to x.id)) }.semantics(mergeDescendants = true) {}) { Tile(x.shot, 160.dp, mod = Modifier.fillMaxWidth()); Price(x.n, 26, mod = Modifier.padding(top = 5.dp)); T(x.unit, tTiny, Ink2); T(x.name, tNote.semi, max = 2) } }
            if (two.size == 1) Spacer(Modifier.weight(1f))
        } }
        p.more?.let { more -> Btn(more, wide = true) { shut(); shell.toTab("browse", argsOf("pool" to p.id, "line" to "jp")) } }
    }
}

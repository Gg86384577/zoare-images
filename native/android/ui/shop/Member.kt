package tw.zoare.mall

import androidx.compose.animation.*
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.LastBaseline
import androidx.compose.ui.semantics.*
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import tw.zoare.mall.brain.argsOf

/** 會員方案：三種身分比一比 → 拉一拉算划不划算 → 選一個方案、素材包 → 加入購物車。
 *  不賣方案的 app：這一頁是「我的會員」，只說他現在的會員怎麼樣 */
@Composable fun MemberView() {
    var tier by remember { mutableStateOf<String?>(null) }; var pack by remember { mutableStateOf<String?>(null) }          // 還沒動過就讓大腦先幫他選
    Load<MemberPage>("member", buildMap { tier?.let { put("tier", it) }; pack?.let { put("pack", it) } }) { page ->
        val m = page.plans; page.mine?.let { MyPassBody(it) }
        if (m != null) MemberBody(m, { tier = if (it == m.tier) "" else it; if (pack == null) pack = m.pack }, { pack = if (it == m.pack) "" else it; if (tier == null) tier = m.tier }) { tier = null; pack = null }
    }
}
/** 我的會員：會員票 → 下單的時候照什麼算 */
@Composable private fun MyPassBody(s: MyPass) = Paged(s.title, "lemon", top = { T(s.lead, tWord.bold, mod = Modifier.padding(top = 8.dp)) }) {
    s.pass?.let { PassTicket(it) }
    Part(s.part) { Column { for (r in s.rows) { Hair(); KV(r.first(), r.last(), Modifier.padding(vertical = 5.dp)) }; Hair() }; for (n in s.notes) T(n, tNote, Ink2) }
}

@Serializable private class Taken(val goCart: Boolean? = null, val text: String? = null)
@Composable private fun MemberBody(m: Member, tier: (String) -> Unit, pack: (String) -> Unit, done: () -> Unit) {
    val shell = LocalShell.current; val scope = rememberCoroutineScope(); var at by remember { mutableStateOf<Int?>(null) }; var busy by remember { mutableStateOf(false) }; val i = (at ?: m.calc.start).coerceIn(0, maxOf(0, m.calc.steps.lastIndex))
    fun add() {
        if (m.cta.done) return shell.toTab("cart")
        busy = true; scope.launch { shell.ask<Taken>("takePlans", argsOf("tier" to m.tier, "pack" to m.pack))?.let { o -> done(); o.text?.let { shell.say(it) }; if (o.goCart == true) shell.toTab("cart", argsOf("line" to "jp")) }; busy = false }
    }
    Paged("會員方案", "lemon", end = { CartTool() }, dock = {
        H(14, Modifier.fillMaxWidth().padding(horizontal = Side).padding(top = 12.dp, bottom = 10.dp)) { V(1, Modifier.semantics(mergeDescendants = true) {}) { T(m.cta.note, tTiny.semi, Ink2, max = 1); Roll(m.cta.sum, fat(25), text = nt(m.cta.sum)) }; Btn(m.cta.label, Kind.INK, Modifier.weight(1f), tall = true, wide = true, on = m.cta.ok && !busy) { add() } }
    }, top = {
        T(m.lead.firstOrNull() ?: "", tWord.bold, mod = Modifier.padding(top = 8.dp)); for (t in m.lead.drop(1)) T(t, tWord, mod = Modifier.padding(top = 2.dp))
    }) {
        V(14) { Table(m); T(m.only, tNote, Ink2) }
        m.calc.steps.getOrNull(i)?.let { s -> Part("幫你算", mod = Modifier.spot("s1")) {
            Panel0(pad = 18.dp, gap = 14.dp) {
                Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(8.dp), Alignment.Bottom) { T("你每個月大概買幾件？", tWord.bold, mod = Modifier.weight(1f).padding(bottom = 5.dp)); Row(Modifier.semantics(mergeDescendants = true) {}, Arrangement.spacedBy(3.dp)) { Roll(s.n, fat(33), mod = Modifier.alignByBaseline()); T("件", tWord.bold, mod = Modifier.alignByBaseline()) } }
                Slide(i, m.calc.steps.lastIndex, "每個月買幾件", "${s.n} 件") { at = it }
                Hair(Hair2)
                H(8, Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}) { V(2, Modifier.weight(1f)) { T("VIP 一個月省下", tWord.bold); T(m.calc.avg, tNote, Ink2) }; Price(s.save, 38) }
                V(6) { Bar(s.pct.toInt(), 9.dp, back = Shelf2); Row(Modifier.fillMaxWidth()) { T("NT$0", tTiny, Ink2, Modifier.weight(1f)); T(m.calc.fee, tTiny, Ink2) } }
                T(rich(s.say), tWord)
            }
            m.calc.bag?.let { T(rich(it), tNote) }; T(m.honest, tNote, Ink2)
        } }
        Part("選一個方案", sub = "一次一個月，不會自動扣款", mod = Modifier.spot("s2")) { for (p in m.tiers) key(p.id) { Plan(p, tier) }; T(m.tierNote, tNote, Ink2) }
        Part("開團素材包", sub = m.packNote, mod = Modifier.spot("s3")) { for (p in m.packs) key(p.id) { Plan(p, pack) } }
    }
}
/** 比一比：你現在的那一欄整欄是黃的 */
@Composable private fun Table(m: Member) {
    val lemon = LocalShell.current.theme["lemon"].soft
    @Composable fun RowScope.cell(on: Boolean, top: Boolean = false, last: Boolean = false, what: @Composable ColumnScope.() -> Unit) { val a = if (top) 16.dp else 0.dp; val b = if (last) 16.dp else 0.dp; V(2, Modifier.weight(1f).fillMaxHeight().background(if (on) lemon else Color.Transparent, RoundedCornerShape(a, a, b, b)).padding(horizontal = 10.dp, vertical = 13.dp).semantics(mergeDescendants = true) {}, content = what) }
    Column(Modifier.fillMaxWidth()) {
        Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min)) { Spacer(Modifier.width(50.dp)); for (c in m.cols) cell(c.on, top = true) { T(c.name, ming(16)); T(c.sub, tTiny, Ink2) } }
        m.rows.forEachIndexed { r, row -> Box {
            Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min)) {
                T(row.k, tTiny, Ink2, Modifier.width(50.dp).padding(top = 16.dp))
                row.cells.forEachIndexed { c, x -> cell(m.cols.getOrNull(c)?.on == true, last = r == m.rows.lastIndex) {
                    if (x.n != null) Price(x.n, 21) else if (x.big != null) Row { T(x.big, fat(24), mod = Modifier.alignByBaseline()); T(x.unit ?: "", tTiny.bold, mod = Modifier.alignByBaseline()) } else T(x.text ?: "", if (x.strong) ming(17) else if (x.no) tNote else tNote.bold, if (x.no) Ink2 else Ink)
                    x.sub?.let { T(it, tTiny, Ink2) }
                } }
            }
            Hair(Ink.copy(alpha = 0.1f))
        } }
    }
}
@Composable private fun Plan(p: Member.Plan, pick: (String) -> Unit) {
    val shell = LocalShell.current; Tick(p.on)
    Ticket(if (p.pg == "paper") Shelf else shell.theme[p.pg].soft, 92.dp, mod = Modifier.press(role = Role.RadioButton) { if (p.off) p.why?.let { shell.say(it, "info") } else pick(p.id) }.semantics(mergeDescendants = true) { selected = p.on }.alpha(if (p.off && !p.inCart) 0.55f else 1f), side = {
        V(8, align = Alignment.CenterHorizontally) {
            AnimatedContent(p.on || p.inCart, transitionSpec = { (scaleIn(slap(), 0.6f) + fadeIn()) togetherWith fadeOut(tween(120)) }, label = "pick") { if (it) Dot("check", 30) else Box(Modifier.size(30.dp).border(1.8.dp, Ink, CircleShape)) }
            T(if (p.inCart) "在車裡了" else if (p.off) "不能選" else if (p.on) "選好了" else "選這個", tNote.bold)
        }
    }) {
        V(3) {
            T(p.title, ming(18)); Row(horizontalArrangement = Arrangement.spacedBy(3.dp)) { Price(p.n, 34, mod = Modifier.alignBy(LastBaseline)); if (p.per.isNotEmpty()) T(p.per, tWord.bold, mod = Modifier.alignBy(LastBaseline)); p.days?.let { T("・$it", tWord.bold, mod = Modifier.alignBy(LastBaseline), max = 1) } }
            T(p.text, tNote); p.why?.let { T(it, tNote.bold, mod = Modifier.padding(top = 3.dp)) }
        }
    }
}

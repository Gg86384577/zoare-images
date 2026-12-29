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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.*
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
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
@Composable private fun MyPassBody(s: MyPass) = Paged(s.title, "lemon", top = { LeadIn("**${s.lead}**") }) {
    s.pass?.let { PassTicket(it) }
    Part(s.part) { SpecRows(s.rows); if (s.notes.isNotEmpty()) V(4) { for (n in s.notes) T(n, tNote, Ink2) } }
}

@Serializable private class Taken(val goCart: Boolean? = null, val text: String? = null)
@Composable private fun MemberBody(m: Member, tier: (String) -> Unit, pack: (String) -> Unit, done: () -> Unit) {
    val shell = LocalShell.current; val scope = rememberCoroutineScope(); var at by remember { mutableStateOf<Int?>(null) }; var busy by remember { mutableStateOf(false) }; val i = (at ?: m.calc.start).coerceIn(0, maxOf(0, m.calc.steps.lastIndex))
    fun add() {
        if (busy) return
        if (m.cta.done) return shell.toTab("cart")
        busy = true; scope.launch { shell.ask<Taken>("takePlans", argsOf("tier" to m.tier, "pack" to m.pack))?.let { o -> done(); o.text?.let { shell.say(it) }; if (o.goCart == true) shell.toTab("cart", argsOf("line" to "jp")) }; busy = false }
    }
    Paged("會員方案", "lemon", end = { CartTool() }, float = true, dock = {
        FloatBar({ T(m.cta.note, tTiny.semi, Ink3, max = 1, shrink = 0.8f); BarSum(m.cta.sum) }) { Btn(m.cta.label, Kind.INK, Modifier.widthIn(min = if (slimmer) 140.dp else 158.dp), tall = true, on = m.cta.ok && !busy) { add() } }
    }, top = { LeadIn("**${m.lead.firstOrNull() ?: ""}**" + m.lead.drop(1).joinToString("")) }) {
        V(16) { Table(m); T(m.only, tNote, Ink2) }
        m.calc.steps.getOrNull(i)?.let { s -> Part("幫你算", mod = Modifier.spot("s1")) {
            Panel0(pad = 18.dp) {
                H(12, Modifier.fillMaxWidth()) { T("你每個月大概買幾件？", tName.bold, mod = Modifier.weight(1f)); H(5, Modifier.semantics(mergeDescendants = true) {}, Alignment.Bottom) { Roll(s.n, fat(32).copy(letterSpacing = (-0.4).sp), mod = Modifier.digits(32)); T("件", tName.bold, mod = Modifier.slot(14f)) } }
                Slide(i, m.calc.steps.lastIndex, "每個月買幾件", "${s.n} 件", mod = Modifier.padding(top = 6.dp, bottom = 10.dp)) { at = it }
                Hair()
                H(12, Modifier.fillMaxWidth().padding(top = 16.dp).semantics(mergeDescendants = true) {}) { V(1, Modifier.weight(1f)) { T("VIP 一個月省下", tName.bold); T(m.calc.avg, tNote, Ink2) }; Price(s.save, 32, keep = true) }
                Bar(s.pct.toInt(), 8.dp, mod = Modifier.padding(top = 18.dp))
                Row(Modifier.fillMaxWidth().padding(top = 6.dp).clearAndSetSemantics {}) { T("NT$0", tNote, Ink2, Modifier.weight(1f)); T(m.calc.fee, tNote, Ink2) }
                T(rich(s.say), tBody, mod = Modifier.padding(top = 12.dp))
            }
            m.calc.bag?.let { T(rich(it), tBody) }; T(m.honest, tNote, Ink2)
        } }
        Part("選一個方案", sub = "一次一個月，不會自動扣款", mod = Modifier.spot("s2")) { V(12) { for (p in m.tiers) key(p.id) { Plan(p, tier) } }; T(m.tierNote, tNote, Ink2) }
        Part("開團素材包", sub = m.packNote, mod = Modifier.spot("s3")) { Even(2, 8.dp) { for (p in m.packs) key(p.id) { Kit(p, pack) } } }
    }
}
/** 比一比：選到的那一欄整欄是黃的，頭尾圓角 */
@Composable private fun Table(m: Member) {
    val lemon = LocalShell.current.theme["lemon"].soft; val first = if (slimmer) 42.dp else 50.dp; val side = if (slimmer) 8.dp else 12.dp; val end = m.rows.lastIndex
    @Composable fun RowScope.cell(on: Boolean, top: Boolean = false, last: Boolean = false, more: Boolean = false, what: @Composable ColumnScope.() -> Unit) { val a = if (top) Round.field else 0.dp; val b = if (last) Round.field else 0.dp; V(if (more) 7 else 2, Modifier.weight(1f).fillMaxHeight().background(if (on) lemon else Color.Transparent, RoundedCornerShape(a, a, b, b)).padding(start = side, top = if (more) 16.dp else 12.dp, bottom = 13.dp), content = what) }
    /** 旁白一列一列念：每月，非會員 免費，一般會員 NT$100…… */
    fun read(row: Member.Line) = (listOf(row.k) + m.cols.zip(row.cells) { c, x -> "${c.name} ${x.n?.let { nt(it) } ?: x.big?.let { it + (x.unit ?: "") } ?: x.text ?: ""}" + (x.sub?.let { " " + bare(it) } ?: "") }).joinToString("，")
    Column(Modifier.fillMaxWidth()) {
        Box { Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min)) { Spacer(Modifier.width(first)); for (c in m.cols) cell(c.on, top = true) { T(c.name, ming(16), mod = Modifier.slot(22.4f), max = 1); T(c.sub, tTiny, if (c.on) Ink3 else Ink2) } }; Hair(mod = Modifier.align(Alignment.BottomCenter)) }
        m.rows.forEachIndexed { r, row -> val big = row.cells.any { it.n != null || it.big != null }          // 有大數字的那兩列（每月、最少買）高一點
            Box(Modifier.clearAndSetSemantics { contentDescription = read(row) }) {
                Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min)) {
                    T(row.k, tTiny.loose(1.65), Ink2, Modifier.width(first).padding(top = 12.dp))
                    row.cells.forEachIndexed { c, x -> val on = m.cols.getOrNull(c)?.on == true; cell(on, last = r == end, more = big) {
                        val n = x.n; val word = x.big
                        Box(Modifier.heightIn(min = if (big) 21.6.dp else 0.dp)) {
                            if (n != null) Yen(n, if (slimmer) 19 else 22 * tighter(n), 10, gap = 1.dp, mod = Modifier.padding(top = 7.dp))
                            else if (word != null) Row(horizontalArrangement = Arrangement.spacedBy(2.dp)) { T(word, fat(22), mod = Modifier.alignByBaseline().slot(21.6f), max = 1); T(x.unit ?: "", tName.semi, mod = Modifier.alignByBaseline(), max = 1) }
                            else if (x.strong) T(x.text ?: "", ming(17), mod = Modifier.slot(20.4f), max = 1, shrink = 0.7f) else T(x.text ?: "", tName.semi, if (x.no) Ink2 else Ink, max = 1, shrink = 0.7f)
                        }
                        x.sub?.let { T(it, tTiny, if (on) Ink3 else Ink2) }
                    } }
                }
                if (r < end) Hair(mod = Modifier.align(Alignment.BottomCenter))
            }
        }
    }
}
/** 方案的名字；已經放進購物車的後面有一個小標 */
@Composable private fun Name(p: Member.Plan) = Flow(10.dp, 4.dp, middle = true) { T(p.title, ming(17)); if (p.inCart) Badge(Mark("now", "已在購物車")) }
/** 會員等級＝一張票券；撕下來那截打勾 */
@Composable private fun Plan(p: Member.Plan, pick: (String) -> Unit) {
    val shell = LocalShell.current; Tick(p.on); val paper = p.off || p.pg == "paper"; val ink = if (p.off) Ink2 else Ink
    CompositionLocalProvider(LocalTint provides ink) { Ticket(if (paper) Shelf else shell.theme[p.pg].soft, pad = PaddingValues(start = 18.dp, top = 18.dp, end = 12.dp, bottom = 18.dp), mod = Modifier.press(role = Role.RadioButton) { if (p.off) p.why?.let { shell.say(it, "info") } else pick(p.id) }.semantics(mergeDescendants = true) { selected = p.on }, side = {
        V(9, align = Alignment.CenterHorizontally) {
            AnimatedContent(p.on, transitionSpec = { (scaleIn(slap(), 0.3f) + fadeIn()) togetherWith fadeOut(tween(120)) }, label = "pick") { if (it) Dot("check", 30) else Box(Modifier.size(30.dp).border(1.5.dp, ink, CircleShape)) }
            T(if (p.off) "不能選" else if (p.on) "選好了" else "選這個", tNote.bold.loose(1.4))
        }
    }) { V(13) {
        Name(p); H(3, align = Alignment.Bottom) { Price(p.n, 36); if (p.per.isNotEmpty()) T(p.per, tName.bold, mod = Modifier.slot(14f), max = 1) }; T(p.text, tNote, if (paper) Ink2 else Ink3)
    } } }
}
/** 素材包：兩張並排的小卡 */
@Composable private fun Kit(p: Member.Plan, pick: (String) -> Unit) {
    Tick(p.on); val ink = if (p.off) Ink2 else Ink; val shape = RoundedCornerShape(Round.tile)
    CompositionLocalProvider(LocalTint provides ink) { Box(Modifier.press(on = !p.off, role = Role.RadioButton) { pick(p.id) }.background(if (p.off) Shelf else Paper, shape).then(if (p.off) Modifier else Modifier.border(if (p.on) 2.dp else 1.dp, if (p.on) Ink else Hair2, shape)).semantics(mergeDescendants = true) { selected = p.on }.padding(horizontal = 14.dp, vertical = 16.dp)) {
        V(12, Modifier.fillMaxWidth()) { Name(p); Price(p.n, 28); T(rich("**${p.days ?: ""}**，${p.text}"), tNote, if (p.off) Ink2 else Ink3) }
        AnimatedVisibility(p.on, Modifier.align(Alignment.TopEnd).offset(x = 2.dp, y = (-4).dp), enter = scaleIn(slap(), 0.3f) + fadeIn(), exit = scaleOut() + fadeOut()) { Dot("check", 18) }
    } }
}

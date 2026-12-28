package tw.zoare.mall

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.layout
import androidx.compose.ui.semantics.*
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import tw.zoare.mall.brain.*

private val ASK = Ask("用 LINE 找我們", "訂單、商品、運費都可以問。", "你好，我想問：", "")
@Serializable private class TierSaid(val text: String)

/** 我的：湊單狀況 → 什麼時候寄出 → 訂單 → 會員 → 收藏 → 顏色 → 設定 */
@Composable fun MeView() = Load<Me>("me") { MeBody(it) }
@Composable private fun MeBody(m: Me) {
    val shell = LocalShell.current; val seen = LocalSeen.current; var panel by remember { mutableStateOf("") }; var reset by remember { mutableStateOf<Sure?>(null) }; var leave by remember { mutableStateOf<Sure?>(null) }
    /** 面板要寫的先問好，一打開就是滿的 */
    fun open(p: String) { shell.scope.launch { if (p in VIEWS) shell.ready(p); panel = p } }
    Opens { open(it) }
    LaunchedEffect(m.notes, seen) { if (m.notes != null && seen) { delay(1200); shell.act("noteSeen") } }          // 這一頁看得到的都算看過了
    Paged("我的", "alt", root = true, reload = { shell.act("reload") }, start = { RootLogo() }, end = { RoundIcon("chat", "用 LINE 問我們") { panel = "line" } }, top = {
        m.notes?.let { b -> Column(Modifier.fillMaxWidth().padding(top = 14.dp).round(Paper, 10).padding(horizontal = 18.dp, vertical = 2.dp).semantics { contentDescription = b.label }) {
            b.list.forEachIndexed { i, n -> if (i > 0) Hair(); key(n.id) { NoteRow(n) } }
            b.more?.let { t -> Hair(); H(10, Modifier.fillMaxWidth().press { open("notes") }.heightIn(min = 44.dp).padding(vertical = 6.dp)) { T(t, tNote, Ink2, Modifier.weight(1f)); Ico("chev-r", 18, Ink2) } }
        } }
        H(10, Modifier.fillMaxWidth().padding(top = 14.dp)) { Title("湊單狀況", mod = Modifier.weight(1f)); if (m.any) UnderLink(m.all, line = DarkLine) { shell.go("pools") } }
        Goods(m)
    }) {
        if (m.ships.isNotEmpty()) Part("什麼時候寄出", mod = Modifier.spot("s1"), gap = 4.dp) { Column { m.ships.forEachIndexed { i, s -> if (i > 0) Hair(); key(s.id) { ShipRow(s, i == m.ships.lastIndex) } } } }
        Orders(m)
        m.pass?.let { Part("會員", mod = Modifier.spot("s3")) { PassTicket(it) } }
        Part("收藏", if (m.favs.isEmpty()) null else "${m.favs.size} 款") { if (m.favs.isEmpty()) Panel0(pad = 18.dp) { H(14) { Ico("heart", 26, Ink2); T("商品頁右上角的愛心按一下，就收在這裡。", tNote) } } else CardShelf(m.favs, "fav") }
        Part("顏色", mod = Modifier.spot("s4")) { ColorPick(cells(shell.theme.choices), shell.theme.id) { shell.run("color", argsOf("id" to it)) } }
        m.demo?.let { d -> Demo(d) { reset = Sure(d.reset.title, d.reset.text, d.reset.yes, d.reset.no) } }
        // 通知、登入方式、客服、隱私權、登出、刪除帳號：有哪幾列、寫什麼由大腦決定（native/brain/shop/who.js）
        Part("設定", mod = Modifier.spot("s5")) {
            Column { m.settings.forEachIndexed { i, r -> if (i > 0) Hair(); ListRow(r.title, r.text, under = true) { if (r.id == "leave") shell.scope.launch { leave = try { shell.brain.view<Sure>("leave") } catch (_: BrainFault) { null } } else open(r.id) } } }
            if (m.demo != null) T("商品是真的，訂單和會員是示範資料", tTiny.semi, Ink2)
        }
    }
    val shut = { panel = "" }
    when (panel) { "notes" -> NotesSheet(shut); "ways" -> WaysSheet(shut); "line" -> LineSheet(ASK, shut); "privacy" -> PrivacySheet(shut); "gone" -> GoodbyeSheet(shut) }
    Asks(reset, danger = true, close = { reset = null }) { shell.scope.launch { shell.act("demoReset"); shell.paths.clear(); shell.open(); m.demo?.let { shell.say(it.reset.done, "undo") } } }
    Asks(leave, close = { leave = null }) { shell.run("leave") }
}
private val VIEWS = setOf("notes", "ways", "privacy")

// ---------- 湊單狀況 ----------
@Composable private fun Goods(m: Me) {
    val shell = LocalShell.current
    m.why?.let { T(it, tWord, mod = Modifier.padding(top = 10.dp)) }
    if (m.pools.isNotEmpty() || m.unpaid.isNotEmpty()) CompositionLocalProvider(LocalTint provides Ink) { Column(Modifier.fillMaxWidth().padding(top = 10.dp).round(Paper, 10).padding(18.dp)) {
        m.pools.forEachIndexed { i, p ->
            if (i > 0) Hair(mod = Modifier.padding(vertical = 18.dp))
            Column(Modifier.fillMaxWidth().press { if (p.order != null) shell.go("order", argsOf("id" to p.order)) else shell.go("pools") }.semantics(mergeDescendants = true) {}, Arrangement.spacedBy(10.dp)) { Standing(p.shots, p.pct); PoolLine(p.name, p.state, p.n) }
        }
        // 還沒付款的：比裡面寬一點，貼近白紙的邊
        m.unpaid.forEachIndexed { i, u -> key(u.id) { H(12, Modifier.out(top = if (i > 0) (-8).dp else if (m.pools.isEmpty()) 6.dp else (-18).dp, low = if (i == m.unpaid.lastIndex) 6.dp else 0.dp).press { shell.go("order", argsOf("id" to u.id)) }.round(shell.theme["lemon"].soft).padding(start = 16.dp, top = 12.dp, end = 10.dp, bottom = 12.dp).semantics(mergeDescendants = true) {}) { Column(Modifier.weight(1f)) { T(u.title, ming(17)); T(u.text, tNote, Ink3) }; Ico("chev-r", 24) } } }
    } }
    m.note?.let { T(it, tNote, Ink3, Modifier.padding(top = 14.dp)) }
    if (!m.any) Btn("去逛逛", Kind.INK, Modifier.padding(top = 14.dp), tall = true, wide = true) { shell.toTab("browse") }
}
/** 左右各多出去 6，上下也可以：貼近外面那張白紙的邊。top、low＝往外多少（負的＝往裡留） */
private fun Modifier.out(top: Dp, low: Dp) = layout { m, c -> val e = 6.dp.roundToPx(); val p = m.measure(c.copy(minWidth = c.maxWidth + e * 2, maxWidth = c.maxWidth + e * 2)); layout(c.maxWidth, p.height - top.roundToPx() - low.roundToPx()) { p.place(-e, -top.roundToPx()) } }
/** 一組的名字、狀態，右邊幾件 */
@Composable fun PoolLine(name: String, state: String?, n: String, wait: Boolean = false) = Column(Modifier.fillMaxWidth()) {
    Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(10.dp)) {
        H(7, Modifier.weight(1f).alignByBaseline()) { T(name, ming(17), mod = Modifier.weight(1f, fill = false), max = 1); if (wait) Tag("等你付款") }
        H(3, Modifier.alignByBaseline()) { T(n, tNote, Ink2); Ico("chev-r", 14, Ink2) }
    }
    if (state != null) T(state, tNote, Ink2, Modifier.padding(top = 1.dp))
}
/** 小標籤：有新消息、要你處理的。放在檸檬色的紙上要換一個底（fill） */
@Composable fun Tag(text: String, mod: Modifier = Modifier, fill: androidx.compose.ui.graphics.Color = LocalShell.current.theme["lemon"].soft, tall: Dp = 22.dp) = Box(mod.heightIn(min = tall).round(fill, 5).padding(horizontal = 7.dp), Alignment.Center) { T(text, tTiny.bold, Ink, max = 1) }

// ---------- 什麼時候寄出、訂單 ----------
@Composable private fun ShipRow(s: Me.Ship, last: Boolean) {
    val shell = LocalShell.current
    Column(Modifier.fillMaxWidth().press { shell.go("order", argsOf("id" to s.order)) }.padding(top = 18.dp, bottom = if (last) 0.dp else 18.dp).semantics(mergeDescendants = true) {}) {
        H(12, Modifier.fillMaxWidth()) {
            V(8, Modifier.weight(1f)) { if (s.need) Tag(s.tag, tall = 24.dp) else T(s.tag, tNote, Ink2); if (s.date) T(s.`when`, fat(29), mod = Modifier.digits(29)) else T(s.`when`, ming(20).loose(1.3)) }
            MiniRow(s.shots.map { Mini(it) }, 52.dp, 2, room = 120.dp)
        }
        T(s.why, tNote, Ink2, Modifier.padding(top = 8.dp))
        H(3, Modifier.padding(top = 3.dp)) { T(s.no, tTiny, Ink2, Modifier.weight(1f, fill = false)); Ico("chev-r", 14, Ink2) }
    }
}
@Composable private fun Orders(m: Me) {
    val shell = LocalShell.current
    Part("訂單", mod = Modifier.spot("s2")) {
        Row(Modifier.fillMaxWidth().round(Shelf, 10).padding(6.dp), Arrangement.spacedBy(4.dp)) {
            for (s in m.stats) { val hot = s.need && s.n > 0; V(10, Modifier.weight(1f).press { shell.go("orders", argsOf("status" to s.status)) }.then(if (hot) Modifier.round(shell.theme["lemon"].soft, 7) else Modifier).padding(top = 16.dp, bottom = 12.dp).clearAndSetSemantics { contentDescription = "${s.label} ${s.n} 張" }, Alignment.CenterHorizontally) { Roll(s.n, fat(26), Ink, Modifier.digits(26)); T(s.label, (if (hot) tTiny.semi else tTiny).loose(1.3), if (hot) Ink else Ink2, max = 1, shrink = 0.85f) } }
        }
        Column(Modifier.offset(y = (-8).dp).lift(8.dp)) { m.rows.forEachIndexed { i, r -> if (i > 0) Hair(); ListRow(r.title, r.text, r.dot) { shell.go(r.id, if (r.id == "wish" && r.dot) argsOf("tab" to "mine") else emptyMap()) } } }
    }
}
/** 一列：左邊名稱、右邊小字、箭頭。hot＝有新消息：小字變成黃底；under＝小字放在名稱下面 */
@Composable fun ListRow(title: String, text: String = "", hot: Boolean = false, under: Boolean = false, run: () -> Unit) = H(12, Modifier.fillMaxWidth().press(run = run).heightIn(min = 57.5.dp).padding(vertical = 11.dp).semantics(mergeDescendants = true) {}) {
    if (under) Column(Modifier.weight(1f)) { T(title, tWord.bold); if (text.isNotEmpty()) T(text, tNote, Ink2) }
    else { T(title, tWord.bold); Box(Modifier.weight(1f), Alignment.CenterEnd) { if (hot) Tag(text) else if (text.isNotEmpty()) T(text, tNote, Ink2, align = androidx.compose.ui.text.style.TextAlign.End) } }
    Ico("chev-r", 18, Ink2)
}
/** 往上靠一點：佔的位子少 by 這麼高 */
private fun Modifier.lift(by: Dp) = layout { m, c -> val p = m.measure(c); layout(p.width, (p.height - by.roundToPx()).coerceAtLeast(0)) { p.place(0, 0) } }

// ---------- 會員票 ----------
/** 等級、券、還有幾天。沒有 go 的就只是給你看，按了不會去別頁 */
@Composable fun PassTicket(p: Me.Pass) {
    val shell = LocalShell.current; val vip = p.tier == "vip"; val ink = if (vip) Paper else Ink; val go = p.go
    val soft = if (vip) hex("#d2cec9") else Ink3; val center = androidx.compose.ui.text.style.TextAlign.Center
    @Composable fun stat(k: String, mod: Modifier = Modifier, n: @Composable () -> Unit) = V(7, mod) { n(); T(k, tTiny.loose(1.3), soft, max = 1, shrink = 0.8f) }
    CompositionLocalProvider(LocalTint provides ink) {
        Ticket(if (vip) Ink else shell.theme["cover"].soft, if (slimmer) 88.dp else 98.dp, PaddingValues(0.dp), if (vip) Paper else DarkLine, mod = Modifier.fillMaxWidth().then(if (go != null) Modifier.press { shell.go("member") } else Modifier).semantics(mergeDescendants = true) {}, side = {
            V(7, Modifier.padding(horizontal = 6.dp, vertical = 14.dp), Alignment.CenterHorizontally) {
                val none = p.none; val days = p.days
                if (none != null) T(none, tNote, align = center) else { T(if (days != null) "有效到" else "已到期", tNote); T(p.until ?: "", fat(26), mod = Modifier.digits(26)); if (days != null) T("還有 $days 天", tNote) }
                if (go != null) Thin(go, line = if (vip) Paper else DarkLine, mod = Modifier.padding(top = 10.dp))
            }
        }) {
            Column {
                V(2, Modifier.padding(start = if (slimmer) 16.dp else 18.dp, top = 18.dp, end = 10.dp, bottom = 16.dp)) {
                    T(p.who, tNote, soft); T(p.name, ming(25)); T(p.rule, tNote, soft)
                    Row(Modifier.fillMaxWidth().padding(top = 14.dp), Arrangement.spacedBy(if (slimmer) 11.dp else 16.dp), Alignment.Bottom) {
                        stat("國內運費券") { T("${p.dom}", fat(24), mod = Modifier.digits(24)) }; stat("國際運費券") { T("${p.intl}", fat(24), mod = Modifier.digits(24)) }
                        stat("購物金", Modifier.weight(1f)) { Row(Modifier.digits(24)) { T("NT$", slim(11), mod = Modifier.alignByBaseline().offset(y = (-6.8).dp).padding(end = 1.dp), max = 1); T(comma(p.money), fat(24), mod = Modifier.alignByBaseline(), max = 1) } }
                    }
                }
                if (p.more.isNotEmpty()) Column(Modifier.padding(start = 18.dp, end = 14.dp)) { Hair(if (vip) hex("#6b6661") else Ink.copy(alpha = 0.14f)); T(p.more, tNote, mod = Modifier.padding(top = 11.dp, bottom = 14.dp)) }
            }
        }
    }
}

/** 示範用：切換身分、看封面、從頭來 */
@Composable private fun Demo(d: Me.Demo, reset: () -> Unit) {
    val shell = LocalShell.current
    Panel0(pad = 18.dp, gap = 12.dp) {
        H(10, Modifier.fillMaxWidth()) { T("切換身分", ming(17), mod = Modifier.weight(1f)); Tag("示範用") }
        Seg(segs(d.tiers), d.at, Ink.copy(alpha = 0.06f)) { id -> shell.scope.launch { shell.ask<TierSaid>("tier", argsOf("id" to id))?.let { shell.say(it.text, "swap") } } }
        T(d.text, tNote, Ink2)
        val link = tName.semi.loose(1.2)
        Column(Modifier.offset(y = (-4).dp).lift(8.dp)) { UnderLink(d.cover, style = link) { shell.scope.launch { shell.act("demoCover"); shell.paths.clear(); shell.open() } }; UnderLink(d.reset.row, Modifier.offset(y = 2.dp), link, run = reset) }
    }
}

package tw.zoare.mall

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.semantics.*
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
    LaunchedEffect(shell.panel) { if (shell.panel.isNotEmpty()) { val p = shell.panel; shell.panel = ""; open(p) } }
    LaunchedEffect(m.notes, seen) { if (m.notes != null && seen) { delay(1200); shell.act("noteSeen") } }          // 這一頁看得到的都算看過了
    Paged("我的", "alt", root = true, reload = { shell.act("reload") }, start = { Logo(84.dp, Modifier.padding(start = 8.dp)) }, end = { RoundIcon("chat", "用 LINE 問我們") { panel = "line" } }, top = {
        m.notes?.let { b -> Column(Modifier.fillMaxWidth().padding(top = 14.dp).round(Paper, 20).padding(horizontal = 18.dp, vertical = 4.dp).semantics { contentDescription = b.label }) {
            b.list.forEachIndexed { i, n -> if (i > 0) Hair(); key(n.id) { NoteRow(n) } }
            b.more?.let { t -> Hair(); H(10, Modifier.fillMaxWidth().press { open("notes") }.heightIn(min = 48.dp)) { T(t, tNote, Ink2, Modifier.weight(1f)); Ico("chev-r", 14, Ink2, bold = true) } }
        } }
        H(10, Modifier.fillMaxWidth().padding(top = 14.dp)) { Title("湊單狀況", mod = Modifier.weight(1f)); if (m.any) UnderLink(m.all) { shell.go("pools") } }
        Goods(m)
    }) {
        if (m.ships.isNotEmpty()) Part("什麼時候寄出", mod = Modifier.spot("s1"), gap = 4.dp) { Column { m.ships.forEachIndexed { i, s -> if (i > 0) Hair(); key(s.id) { ShipRow(s) } } } }
        Orders(m)
        m.pass?.let { Part("會員", mod = Modifier.spot("s3")) { PassTicket(it) } }
        Part("收藏", if (m.favs.isEmpty()) null else "${m.favs.size} 款") { if (m.favs.isEmpty()) Panel0 { H(13) { Ico("heart", 21); T("商品頁右上角的愛心按一下，就收在這裡。", tNote) } } else CardShelf(m.favs, "fav") }
        Part("顏色", mod = Modifier.spot("s4")) { ColorPick(cells(shell.theme.choices), shell.theme.id) { shell.run("color", argsOf("id" to it)) } }
        m.demo?.let { d -> Demo(d) { reset = Sure(d.reset.title, d.reset.text, d.reset.yes, d.reset.no) } }
        // 通知、登入方式、客服、隱私權、登出、刪除帳號：有哪幾列、寫什麼由大腦決定（native/brain/shop/who.js）
        Part("設定", mod = Modifier.spot("s5"), gap = 4.dp) {
            Column { m.settings.forEachIndexed { i, r -> if (i > 0) Hair(); ListRow(r.title, r.text) { if (r.id == "leave") shell.scope.launch { leave = try { shell.brain.view<Sure>("leave") } catch (_: BrainFault) { null } } else open(r.id) } } }
            if (m.demo != null) T("商品是真的，訂單和會員是示範資料", tTiny, Ink2, Modifier.padding(top = 10.dp))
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
    Column(Modifier.fillMaxWidth().padding(top = 8.dp).round(Paper, 20).padding(18.dp)) {
        m.why?.let { T(it, tWord, mod = Modifier.padding(vertical = 6.dp)) }
        m.pools.forEachIndexed { i, p ->
            if (i > 0) Hair(mod = Modifier.padding(vertical = 18.dp))
            Column(Modifier.fillMaxWidth().press { if (p.order != null) shell.go("order", argsOf("id" to p.order)) else shell.go("pools") }.semantics(mergeDescendants = true) {}, Arrangement.spacedBy(10.dp)) { Standing(p.shots, p.pct); PoolLine(p.name, p.state, p.n) }
        }
        for (u in m.unpaid) H(8, Modifier.fillMaxWidth().padding(top = 14.dp).press { shell.go("order", argsOf("id" to u.id)) }.round(shell.theme["lemon"].soft, 14).padding(15.dp).semantics(mergeDescendants = true) {}) { V(2, Modifier.weight(1f)) { T(u.title, ming(17)); T(u.text, tNote) }; Ico("chev-r", 15, bold = true) }
    }
    m.note?.let { T(it, tNote, mod = Modifier.padding(top = 14.dp)) }
    if (!m.any) WhiteBtn("去逛逛", Modifier.padding(top = 14.dp)) { shell.toTab("browse") }
}
/** 一組的名字、狀態，右邊幾件 */
@Composable fun PoolLine(name: String, state: String?, n: String, wait: Boolean = false) = Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(8.dp)) {
    V(2, Modifier.weight(1f)) { H(7) { T(name, ming(18), mod = Modifier.weight(1f, fill = false), max = 1); if (wait) Tag("等你付款") }; if (state != null) T(state, tNote, Ink2) }
    H(5, Modifier.padding(top = 3.dp)) { T(n, tNote, Ink2); Ico("chev-r", 13, Ink2, bold = true) }
}
/** 黃底的小標籤：有新消息、要你處理的 */
@Composable fun Tag(text: String, mod: Modifier = Modifier, fill: androidx.compose.ui.graphics.Color = LocalShell.current.theme["lemon"].vivid) = T(text, tTiny.bold, Ink, mod.background(fill, RoundedCornerShape(Round.badge)).padding(horizontal = 9.dp, vertical = 5.dp), max = 1)

// ---------- 什麼時候寄出、訂單 ----------
@Composable private fun ShipRow(s: Me.Ship) {
    val shell = LocalShell.current
    Row(Modifier.fillMaxWidth().press { shell.go("order", argsOf("id" to s.order)) }.padding(vertical = 16.dp).semantics(mergeDescendants = true) {}, Arrangement.spacedBy(10.dp)) {
        V(4, Modifier.weight(1f)) { if (s.need) Tag(s.tag) else T(s.tag, tNote, Ink2); T(s.`when`, if (s.date) fat(28) else ming(21)); T(s.why, tNote, Ink2); H(4) { T(s.no, tTiny, Ink2, Modifier.weight(1f, fill = false)); Ico("chev-r", 11, Ink2, bold = true) } }
        MiniRow(s.shots.map { Mini(it) }, 52.dp, 2)
    }
}
@Composable private fun Orders(m: Me) {
    val shell = LocalShell.current
    Part("訂單", mod = Modifier.spot("s2")) {
        Row(Modifier.fillMaxWidth().round(Shelf, 20).padding(6.dp)) {
            for (s in m.stats) V(3, Modifier.weight(1f).press { shell.go("orders", argsOf("status" to s.status)) }.then(if (s.need && s.n > 0) Modifier.round(shell.theme["lemon"].soft, 14) else Modifier).padding(vertical = 13.dp).clearAndSetSemantics { contentDescription = "${s.label} ${s.n} 張" }, Alignment.CenterHorizontally) { Roll(s.n, fat(26)); T(s.label, tTiny.semi, max = 1, shrink = 0.85f) }
        }
        Column { m.rows.forEachIndexed { i, r -> if (i > 0) Hair(); ListRow(r.title, r.text, r.dot) { shell.go(r.id, if (r.id == "wish" && r.dot) argsOf("tab" to "mine") else emptyMap()) } } }
    }
}
/** 一列：左邊名稱、右邊小字、箭頭。hot＝有新消息：小字變成黃底 */
@Composable fun ListRow(title: String, text: String = "", hot: Boolean = false, run: () -> Unit) = H(10, Modifier.fillMaxWidth().press(run = run).heightIn(min = 58.dp).semantics(mergeDescendants = true) {}) { T(title, tBody.bold); Box(Modifier.weight(1f), Alignment.CenterEnd) { if (hot) Tag(text) else if (text.isNotEmpty()) T(text, tNote, Ink2, align = androidx.compose.ui.text.style.TextAlign.End) }; Ico("chev-r", 14, Ink2, bold = true) }

// ---------- 會員票 ----------
/** 等級、券、還有幾天。沒有 go 的就只是給你看，按了不會去別頁 */
@Composable fun PassTicket(p: Me.Pass) {
    val shell = LocalShell.current; val vip = p.tier == "vip"; val ink = if (vip) Paper else Ink; val go = p.go
    @Composable fun stat(n: String, k: String, mod: Modifier) = V(1, mod) { T(n, fat(22), max = 1, shrink = 0.6f); T(k, tTiny.medium, max = 1, shrink = 0.8f) }
    CompositionLocalProvider(LocalTint provides ink) {
        Ticket(if (vip) Ink else shell.theme["cover"].soft, 98.dp, mod = Modifier.fillMaxWidth().then(if (go != null) Modifier.press { shell.go("member") } else Modifier).semantics(mergeDescendants = true) {}, side = {
            V(3, align = Alignment.CenterHorizontally) {
                val none = p.none; val days = p.days
                if (none != null) T(none, tTiny, align = androidx.compose.ui.text.style.TextAlign.Center) else if (days != null) { T("有效到", tTiny); T(p.until ?: "", fat(22)); T("還有 $days 天", tTiny) } else { T("已到期", tTiny); T(p.until ?: "", fat(22)) }
                if (go != null) T(go, tNote.bold, mod = Modifier.padding(top = 12.dp), align = androidx.compose.ui.text.style.TextAlign.Center, under = true)
            }
        }) {
            Column {
                T(p.who, tNote); T(p.name, ming(27), mod = Modifier.padding(top = 2.dp)); T(p.rule, tNote, mod = Modifier.padding(top = 2.dp))
                Row(Modifier.fillMaxWidth().padding(top = 14.dp), Arrangement.spacedBy(12.dp), Alignment.Bottom) { stat("${p.dom}", "國內運費券", Modifier.weight(1f)); stat("${p.intl}", "國際運費券", Modifier.weight(1f)); stat(nt(p.money), "購物金", Modifier.weight(1.1f)) }
                if (p.more.isNotEmpty()) { Hair(ink.copy(alpha = 0.18f), Modifier.padding(vertical = 12.dp)); T(p.more, tNote.semi) }
            }
        }
    }
}

/** 示範用：切換身分、看封面、從頭來 */
@Composable private fun Demo(d: Me.Demo, reset: () -> Unit) {
    val shell = LocalShell.current
    Panel0(gap = 12.dp) {
        H(10, Modifier.fillMaxWidth()) { T("切換身分", ming(18), mod = Modifier.weight(1f)); Tag("示範用") }
        Seg(segs(d.tiers), d.at, Shelf2) { id -> shell.scope.launch { shell.ask<TierSaid>("tier", argsOf("id" to id))?.let { shell.say(it.text, "swap") } } }
        T(d.text, tNote, Ink2)
        H(22) { UnderLink(d.cover) { shell.scope.launch { shell.act("demoCover"); shell.paths.clear(); shell.open() } }; UnderLink(d.reset.row, run = reset) }
    }
}

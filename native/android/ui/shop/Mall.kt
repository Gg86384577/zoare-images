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
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import tw.zoare.mall.brain.*

@Serializable private data class Awake(val away: Away? = null)
@Serializable private data class Told(val text: String)
@Serializable private data class Took(val ok: Boolean, val text: String)
@Serializable data class Filled(val text: String, val warn: Boolean)

/** 我的商城：還不能開 → 說明；還沒開店 → 三步開店；開好了 → 自己的店 */
@Composable fun MallView() {
    val shell = LocalShell.current; var born by remember { mutableStateOf<Opened?>(null) }; var away by remember { mutableStateOf<Away?>(null) }; var held by remember { mutableStateOf<Held?>(null) }; LaunchedEffect(Unit) { away = shell.ask<Awake>("mallAwake")?.away }
    Load<Mall>("mall") { m -> val b = born; val g = m.gate; val s = m.shop
        if (b != null) BornView(b, s?.face) { born = null } else if (g != null) GateView(g, true) else if (s != null) MallHome(s) else StartView(away, { held = it }) { born = it }
    }
    held?.let { h -> HeldSheet(h) { held = null } }
}
/** 還不能開的人，打開商城裡的任何一頁都先看到說明 */
@Composable fun MallOnly(content: @Composable () -> Unit) = Load<Lock>("lock") { l -> val g = l.gate; if (g != null) GateView(g) else content() }
/** 貼在最下面那一條裡的按鈕，四周留多少 */
val DOCK = Modifier.padding(horizontal = Side).padding(top = 12.dp, bottom = 8.dp)
/** 這幾頁最上面那一條：分頁的第一頁放 logo */
@Composable fun Mark0() = Logo(84.dp, Modifier.padding(start = 8.dp))

// ---------- 還不能開 ----------
@Composable private fun GateView(g: Mall.Gate, root: Boolean = false) {
    val shell = LocalShell.current; var held by remember { mutableStateOf<Held?>(null) }
    Framed("我的商城", "pink", root, start = if (root) { { Mark0() } } else null, dock = g.go?.let { t -> { Btn(t, Kind.INK, DOCK, "crown", tall = true, wide = true) { shell.go("member") } } }, top = {
        HeadRow(g.face) { T(g.title.joinToString("\n"), ming(33).loose(1.5), mod = Modifier.headline()); T(g.sub, tNote, Ink2, Modifier.padding(top = 4.dp)) }
    }) {
        Column {
            if (g.part.isNotEmpty()) { T(g.part, ming(27), mod = Modifier.semantics { heading() }); T(g.text, tBody, Ink2, Modifier.padding(top = 8.dp)) }
            g.held?.let { h -> Btn(h.go, Kind.SOFT, Modifier.padding(top = 18.dp), "list") { held = h } }
            V(22, Modifier.padding(top = 28.dp)) { for (x in g.what) H(14, Modifier.semantics(mergeDescendants = true) {}) { Box(Modifier.size(44.dp).round(Shelf, 14), Alignment.Center) { Ico(x.icon, 21) }; V(2, Modifier.weight(1f)) { T(x.title, ming(18)); T(x.text, tNote, Ink2) } } }
            if (g.demo) EyeLink("示範：用 VIP 身分看看", Modifier.padding(top = 20.dp)) { shell.scope.launch { shell.ask<Told>("demoVip")?.let { shell.say(it.text, "eye") } } }
        }
    }
    held?.let { h -> HeldSheet(h) { held = null } }
}
/** 前面有一隻眼睛的連結（看看示範） */
@Composable fun EyeLink(text: String, mod: Modifier = Modifier, run: () -> Unit) = H(8, mod.press(run = run).heightIn(min = 44.dp)) { Ico("eye", 18, bold = true); T(text, tWord.bold, under = true) }

/** 頁首那一塊：左邊大標、右邊縮小的店面 */
@Composable fun HeadRow(face: Store?, open: (() -> Unit)? = null, words: @Composable ColumnScope.() -> Unit) = Row(Modifier.fillMaxWidth().padding(top = 6.dp), Arrangement.spacedBy(16.dp)) {
    Column(Modifier.weight(1f), Arrangement.spacedBy(4.dp), content = words)
    if (face != null) { if (open == null) MiniProof(face) else Column(Modifier.press(run = open).clearAndSetSemantics { contentDescription = "看客人的畫面"; role = Role.Button; onClick { open(); true } }, Arrangement.spacedBy(9.dp), Alignment.CenterHorizontally) { MiniProof(face); H(3) { T("看客人的畫面", tTiny.bold, max = 1); Ico("chev-r", 11, bold = true) } } }
}

// ---------- 自己的店 ----------
@Composable private fun MallHome(s: Mall.Shop) {
    val shell = LocalShell.current; var take by remember { mutableStateOf<Sure?>(null) }
    Framed("我的商城", "pink", true, start = { Mark0() }, reload = { shell.act("mallAwake", argsOf("full" to true)) }, top = {
        HeadRow(s.face, { shell.go("storefront") }) {
            T(s.name, ming(s.size).loose(1.5), mod = Modifier.headline()); T(s.line, tNote, Ink2, max = 1)
            H(11, Modifier.padding(top = 12.dp)) {
                Flip("商城營業中", s.open) { on -> val r = shell.ask<Told>("mallOpen", argsOf("open" to on)); if (r == null) !on else { shell.say(r.text, if (on) "check" else "pause"); on } }
                T(s.word, tWord.bold, max = 1)
            }
        }
        s.nums?.let { Nums0(it, Modifier.padding(top = 20.dp)) }
    }) {
        s.other?.let { o -> OtherShop(o) { take = o.take } }
        s.guide?.let { SellGuide(it) }
        V(32) { s.cta?.let { c -> Btn(c, Kind.INK, icon = "plus", tall = true, wide = true) { shell.go("library") } }; ToolGrid(s.tools) }
        if (s.news != null || s.cut != null || s.need != null || s.wait != null) V(16) {
            s.news?.let { n -> NoteLine("bag", "lemon", n.title, n.text) { shell.go("plusone", argsOf("by" to "buyer")) } }
            s.cut?.let { c -> NoteLine("alert", "pink", c.title, c.text) }
            s.need?.let { NeedPart(it) }
            s.wait?.let { w -> H(14, Modifier.fillMaxWidth().press { shell.go("order", argsOf("id" to w.order)) }.round(Shelf, 20).padding(14.dp).semantics(mergeDescendants = true) {}) { H(6) { for (x in w.shots) Thumb(x, 44.dp, Paper) }; V(2, Modifier.weight(1f)) { T(w.title, tWord.bold); T(w.text, tNote, Ink2) }; Ico("chev-r", 14, Ink2, bold = true) } }
        }
        s.list?.let { l -> Part("我上架的商品", sub = l.sub.ifEmpty { null }) {
            l.none?.let { n -> Panel0(gap = 5.dp) { T(n.title, ming(18)); T(n.text, tNote, Ink2) } }
            Column { l.rows.forEachIndexed { i, r -> key(r.id) { if (i > 0) Hair(); MallRow(r) } } }
        } }
    }
    Asks(take, close = { take = null }) { shell.scope.launch { shell.ask<Took>("takeOver")?.let { r -> shell.say(r.text, if (r.ok) "check" else "alert") } } }
}
@Composable private fun Nums0(n: Mall.Nums, mod: Modifier) = Row(mod.fillMaxWidth().round(Paper.copy(alpha = 0.55f), 18).padding(vertical = 13.dp), verticalAlignment = Alignment.CenterVertically) {
    @Composable fun RowScope.one(label: String, v: @Composable () -> Unit) = Column(Modifier.weight(1f).padding(horizontal = 4.dp).semantics(mergeDescendants = true) {}, Arrangement.spacedBy(2.dp), Alignment.CenterHorizontally) { v(); T(label, tTiny.medium, max = 1) }
    @Composable fun line() = Box(Modifier.size(1.dp, 40.dp).background(Ink.copy(alpha = 0.16f)))
    one("款在賣") { Roll(n.on, fat(27)) }; line(); one("件喊單") { Roll(n.pieces, fat(27)) }; line(); one("預估利潤") { Price(n.profit, 27) }
}
/** 常用的六個入口 */
@Composable private fun ToolGrid(tools: List<Mall.Tool>) { val shell = LocalShell.current
    Even(3, 8.dp, 22.dp) { for (t in tools) Column(Modifier.press { shell.go(t.route, t.params.plain()) }.semantics(mergeDescendants = true) {}, Arrangement.spacedBy(3.dp), Alignment.CenterHorizontally) {
        Box(Modifier.padding(bottom = 5.dp).size(56.dp).background(shell.theme[t.page].soft, RoundedCornerShape(19.dp)), Alignment.Center) { Ico(t.icon, 25) }
        T(t.title, tWord.bold, max = 1); T(t.text, tTiny, Ink2, max = 1, shrink = 0.85f)
    } }
}
/** 還要再叫幾件：湊單、不夠賣的 */
@Composable private fun NeedPart(n: Mall.Need) { val shell = LocalShell.current; val scope = rememberCoroutineScope()
    Part(n.title, sub = n.text) {
        Column { n.rows.forEachIndexed { i, r -> key(r.id) { if (i > 0) Hair(); H(14, Modifier.fillMaxWidth().padding(vertical = 13.dp)) {
            Thumb(r.shot, 60.dp); V(3, Modifier.weight(1f)) { T(r.name, tWord, max = 1); T(r.text, tTiny, Ink2); r.more?.let { T(it, tTiny, Ink2) } }
            val k = r.n; val d = r.go; if (k != null) T("+$k", fat(27), mod = Modifier.semantics { contentDescription = "還要 $k 件" }, max = 1) else if (d != null) Btn("去選款式", say = "再叫 ${r.name}") { shell.go(d.name, argsOf("id" to d.id)) }
        } } } }
        n.cart?.let { c -> Btn(c.text, icon = if (c.done) "check" else "bag", wide = true) { if (c.done) shell.toTab("cart") else scope.launch { shell.ask<Filled>("mallCart")?.let { r -> n.rows.firstOrNull { it.n != null }?.let { shell.flight = it.shot }; shell.say(r.text, if (r.warn) "alert" else "bag") } } } }
    }
}

/** 上架的一款：圖、品名、售價、賺多少、在哪裡賣；右邊是開關 */
@Composable fun MallRow(r: Mall.Row) { val shell = LocalShell.current; val p = r.paused
    H(10, Modifier.fillMaxWidth().padding(vertical = 14.dp)) {
        H(14, Modifier.weight(1f).press { shell.go("listing", argsOf("id" to r.id), "l-${r.id}") }.semantics(mergeDescendants = true) { contentDescription = "${r.name}，售價 ${nt(r.price)}，${p?.why ?: r.room}" }) {
            Thumb(r.shot, mod = Modifier.zoomFrom("l-${r.id}").faint(r.off, 0.6f, 0.7f))
            V(6, Modifier.weight(1f).clearAndSetSemantics {}) {
                T(r.name, tWord.medium, max = 1); Flow(8.dp, 4.dp, middle = true) { Price(r.price, 24, mod = Modifier.alpha(if (r.off) 0.55f else 1f)); GainChip(r.gain) }
                H(6) { if (p != null) { Badge(Mark("pre", "暫停中")); T(p.why, tTiny, Ink2, Modifier.weight(1f, false), max = 2) } else { if (!r.on) Badge(Mark("", "先不賣")); PlatDots(r.plats); T(r.room, if (r.warn) tTiny.bold else tTiny.medium, if (r.warn) StampRed else Ink2, Modifier.weight(1f, false), max = 1) } }
            }
        }
        if (p != null) p.go?.let { g -> Btn(g.text) { shell.go(g.name, argsOf("id" to g.id)) } } else ListFlip(r.id, r.name, r.on)
    }
}
/** 這一款賣不賣 */
@Composable fun ListFlip(id: String, name: String, on: Boolean) { val shell = LocalShell.current; Flip("$name 在賣", on) { v -> val r = shell.ask<Flipped>("listToggle", argsOf("id" to id)); r?.why?.let { shell.say(it, "alert") }; r?.on ?: !v } }

/** 網路上放的是另一支手機的那一份：換成這一份，或把那一份搬過來 */
@Composable private fun OtherShop(o: Mall.Other, take: () -> Unit) = Panel0(gap = 14.dp) {
    Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) { Box(Modifier.size(44.dp).background(LocalShell.current.theme["pink"].soft, CircleShape), Alignment.Center) { Ico("alert", 21, bold = true) }; V(4, Modifier.weight(1f)) { T(o.title, tWord.bold); T(o.text, tNote, Ink2) } }
    Btn("換成這支手機上的", Kind.INK, wide = true, run = take); BringHere("把那一份搬過來這裡", false)
}
@Serializable private data class Brought(val ok: Boolean, val text: String, val icon: String, val ask: Sure? = null)
/** 「搬過來」：把別支手機打包好的商城拿過來。這裡已經有一家的先問過才換掉 */
@Composable fun BringHere(text: String, soft: Boolean = true) {
    val shell = LocalShell.current; var busy by remember { mutableStateOf(false) }; var ask by remember { mutableStateOf<Sure?>(null) }
    fun run(yes: Boolean) { busy = true; shell.scope.launch { shell.ask<Brought>("bringHere", argsOf("yes" to yes))?.let { r -> if (r.ask != null) ask = r.ask else shell.say(r.text, r.icon) }; busy = false } }
    Btn(if (busy) "正在拿…" else text, if (soft) Kind.SOFT else Kind.GHOST, wide = true, busy = busy, back = Paper) { run(false) }
    Asks(ask, danger = true, close = { ask = null }) { run(true) }
}

/** 開張了：叫過的貨可以一次全部放上去 */
@Composable private fun BornView(b: Opened, face: Store?, close: () -> Unit) {
    val shell = LocalShell.current; val scope = rememberCoroutineScope(); var busy by remember { mutableStateOf(false) }
    Framed("我的商城", "pink", true, start = { Mark0() }, dock = { Btn(b.go, Kind.INK, DOCK, tall = true, wide = true, busy = busy) { if (b.n > 0) { busy = true; scope.launch { shell.ask<Told>("listAll")?.let { shell.say(it.text) }; busy = false; close() } } else close() } }, top = {
        HeadRow(face) { T(b.name, ming(if (b.name.length > 6) 27 else 33).loose(1.5), mod = Modifier.headline()); Stamp("開張", 26, StampRed, -5f, Modifier.padding(top = 14.dp)) }
    }) {
        V(18) {
            V(8) { T(b.title, ming(27), mod = Modifier.semantics { heading() }); T(b.text, tBody, Ink2) }
            if (b.shots.isNotEmpty()) { H(8, Modifier.clearAndSetSemantics {}) { for (s in b.shots.take(4)) Thumb(s, 66.dp); if (b.n > 4) T("+${b.n - 4}", slim(17), Ink2, Modifier.padding(start = 2.dp)) }; Box(Modifier.press { close(); shell.go("library") }.heightIn(min = 44.dp), Alignment.CenterStart) { GoText("我要一款一款挑") } }
        }
    }
}

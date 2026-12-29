package tw.zoare.mall

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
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
@Composable fun Mark0() = RootLogo()

// ---------- 還不能開 ----------
@Composable private fun GateView(g: Mall.Gate, root: Boolean = false) {
    val shell = LocalShell.current; var held by remember { mutableStateOf<Held?>(null) }
    Framed("我的商城", "pink", root, start = if (root) { { Mark0() } } else null, float = true, dock = g.go?.let { t -> { FloatOne { Btn(t, Kind.INK, icon = "crown", tall = true, wide = true) { shell.go("member") } } } }, top = {
        HeadRow(g.face) { Nameplate(g.title.joinToString("\n")); T(g.sub, tNote, Ink3) }
    }) {
        V(22, Modifier.fillMaxWidth()) {
            if (g.part.isNotEmpty()) Intro(g.part, g.text)
            g.held?.let { h -> Btn(h.go, Kind.SOFT, icon = "list", wide = true) { held = h } }
            V(18) { for (x in g.what) Row(Modifier.semantics(mergeDescendants = true) {}, Arrangement.spacedBy(14.dp)) { Box(Modifier.size(40.dp).round(Shelf, 10), Alignment.Center) { Ico(x.icon, 20) }; V(0, Modifier.weight(1f)) { T(x.title, ming(17)); T(x.text, tNote, Ink2) } } }
            if (g.demo) EyeLink("示範：用 VIP 身分看看") { shell.scope.launch { shell.ask<Told>("demoVip")?.let { shell.say(it.text, "eye") } } }
        }
    }
    held?.let { h -> HeldSheet(h) { held = null } }
}
/** 前面有一隻眼睛的連結（看看示範） */
@Composable fun EyeLink(text: String, mod: Modifier = Modifier, run: () -> Unit) = IconLink("eye", text, mod, run = run)

/** 頁首那一塊：左邊大標、右邊縮小的店面 */
@Composable fun HeadRow(face: Store?, open: (() -> Unit)? = null, words: @Composable ColumnScope.() -> Unit) = Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(16.dp)) {
    Column(Modifier.weight(1f), Arrangement.spacedBy(6.dp), content = words)
    if (face != null) { if (open == null) MiniProof(face) else Column(Modifier.press(run = open).clearAndSetSemantics { contentDescription = "看客人的畫面"; role = Role.Button; onClick { open(); true } }, Arrangement.spacedBy(9.dp), Alignment.CenterHorizontally) { MiniProof(face); H(1) { T("看客人的畫面", tTiny.bold, max = 1); Ico("chev-r", 14) } } }
}

// ---------- 自己的店 ----------
@Composable private fun MallHome(s: Mall.Shop) {
    val shell = LocalShell.current; var take by remember { mutableStateOf<Sure?>(null) }
    Framed("我的商城", "pink", true, start = { Mark0() }, reload = { shell.act("mallAwake", argsOf("full" to true)) }, top = {
        HeadRow(s.face, { shell.go("storefront") }) {
            Nameplate(s.name, s.size); T(s.line, tNote, Ink3, max = 1)
            H(6, Modifier.padding(top = 2.dp)) {
                Flip("商城營業中", s.open) { on -> val r = shell.ask<Told>("mallOpen", argsOf("open" to on)); if (r == null) !on else { shell.say(r.text, if (on) "check" else "pause"); on } }
                T(s.word, tName.bold, max = 1)
            }
        }
        s.nums?.let { Nums0(it, Modifier.padding(top = 20.dp)) }
    }) {
        Column(if (s.guide != null && s.other == null) Modifier else Modifier.tuck(top = 16.dp)) {
            s.other?.let { o -> OtherShop(o) { take = o.take }; Gap(if (s.guide == null) 20 else 36) }
            s.guide?.let { SellGuide(it) }
            s.cta?.let { c -> Btn(c, Kind.INK, icon = "plus", tall = true, wide = true) { shell.go("library") } }
            Gap(30); ToolGrid(s.tools)
        }
        if (s.news != null || s.cut != null || s.need != null || s.wait != null) V(16) {
            s.news?.let { n -> NoteLine("bag", "lemon", n.title, n.text) { shell.go("plusone", argsOf("by" to "buyer")) } }
            s.cut?.let { c -> NoteLine("alert", "pink", c.title, c.text) }
            s.need?.let { NeedPart(it) }
            s.wait?.let { w -> H(14, Modifier.fillMaxWidth().press { shell.go("order", argsOf("id" to w.order)) }.round(Shelf, 10).padding(14.dp).padding(start = 2.dp).semantics(mergeDescendants = true) {}) { MiniRow(w.shots.map { Mini(it) }, 44.dp, 2, Paper); V(0, Modifier.weight(1f)) { T(w.title, tName.bold); T(w.text, tNote, Ink2) }; Ico("chev-r", 18, Ink2) } }
        }
        s.list?.let { l -> Part("我上架的商品", sub = l.sub.ifEmpty { null }, gap = 6.dp) {
            l.none?.let { n -> Panel0(pad = 18.dp, gap = 4.dp) { T(n.title, ming(17)); T(n.text, tNote, Ink2) } }
            Column { l.rows.forEachIndexed { i, r -> key(r.id) { if (i > 0) Hair(); MallRow(r) } } }
        } }
    }
    Asks(take, close = { take = null }) { shell.scope.launch { shell.ask<Took>("takeOver")?.let { r -> shell.say(r.text, if (r.ok) "check" else "alert") } } }
}
@Composable private fun Nums0(n: Mall.Nums, mod: Modifier) = Row(mod.fillMaxWidth().round(Paper.copy(alpha = 0.55f), 10).padding(horizontal = 6.dp).padding(top = 14.dp, bottom = 12.dp).height(IntrinsicSize.Min), verticalAlignment = Alignment.CenterVertically) {
    @Composable fun RowScope.one(label: String, v: @Composable () -> Unit) = Column(Modifier.weight(1f).semantics(mergeDescendants = true) {}, Arrangement.spacedBy(8.dp), Alignment.CenterHorizontally) { v(); T(label, tTiny.loose(1.3), max = 1) }
    @Composable fun line() = Box(Modifier.fillMaxHeight().width(1.dp).background(Ink.copy(alpha = 0.14f)))
    one("款在賣") { Roll(n.on, fat(25), mod = Modifier.digits(25)) }; line(); one("件喊單") { Roll(n.pieces, fat(25), mod = Modifier.digits(25)) }; line(); one("預估利潤") { Box(Modifier.height(20.dp), Alignment.Center) { Price(n.profit, 25) } }
}
/** 常用的六個入口 */
@Composable private fun ToolGrid(tools: List<Mall.Tool>) { val shell = LocalShell.current
    Even(3, 8.dp, 22.dp) { for (t in tools) Column(Modifier.press(deep = 0.96f) { shell.go(t.route, t.params.plain()) }.semantics(mergeDescendants = true) {}, horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.padding(bottom = 9.dp).size(56.dp).background(shell.theme[t.page].soft, RoundedCornerShape(10.dp)), Alignment.Center) { Ico(t.icon, 24, Ink) }
        T(t.title, tName.bold, max = 1); T(t.text, tTiny, Ink2, max = 1, shrink = 0.85f)
    } }
}
/** 還要再叫幾件：湊單、不夠賣的 */
@Composable private fun NeedPart(n: Mall.Need) { val shell = LocalShell.current; val scope = rememberCoroutineScope()
    Part(n.title, sub = n.text, gap = 6.dp) {
        Column { for (r in n.rows) key(r.id) { H(12, Modifier.fillMaxWidth().padding(vertical = 14.dp)) {
            Thumb(r.shot, 60.dp); V(4, Modifier.weight(1f)) { T(r.name, tName.bold, max = 1); T(r.text, tTiny.semi, Ink2); r.more?.let { T(it, tTiny.semi, Ink2) } }
            val k = r.n; val d = r.go; if (k != null) T("+$k", fat(26), mod = Modifier.digits(26).semantics { contentDescription = "還要 $k 件" }, max = 1) else if (d != null) Btn("去選款式", say = "再叫 ${r.name}") { shell.go(d.name, argsOf("id" to d.id)) }
        }; Hair() } }
        n.cart?.let { c -> Btn(c.text, mod = Modifier.padding(top = 6.dp), icon = if (c.done) "check" else "bag", wide = true) { if (c.done) shell.toTab("cart") else scope.launch { shell.ask<Filled>("mallCart")?.let { r -> n.rows.firstOrNull { it.n != null }?.let { shell.flight = it.shot }; shell.say(r.text, if (r.warn) "alert" else "bag") } } } }
    }
}

/** 上架的一款：圖、品名、售價、賺多少、在哪裡賣；右邊是開關 */
@Composable fun MallRow(r: Mall.Row) { val shell = LocalShell.current; val p = r.paused
    H(10, Modifier.fillMaxWidth().padding(vertical = 14.dp)) {
        H(14, Modifier.weight(1f).press { shell.go("listing", argsOf("id" to r.id), "l-${r.id}") }.semantics(mergeDescendants = true) { contentDescription = "${r.name}，售價 ${nt(r.price)}，${p?.why ?: r.room}" }) {
            Thumb(r.shot, mod = Modifier.zoomFrom("l-${r.id}").faint(r.off, 0.6f))
            V(7, Modifier.weight(1f).clearAndSetSemantics {}) {
                T(r.name, tName, max = 1); H(10, Modifier.heightIn(min = 24.dp)) { Price(r.price, 24, 11, color = if (r.off) Ink2 else Color.Unspecified); GainChip(r.gain) }
                Flow(8.dp, 4.dp, middle = true) { if (p != null) { Badge(Mark("pre", "暫停中")); T(p.why, tTiny, Ink2, max = 2) } else { if (!r.on) Badge(Mark("", "先不賣")); PlatDots(r.plats); T(r.room, if (r.warn) tTiny.bold else tTiny, if (r.warn) StampRed else Ink2, max = 1) } }
            }
        }
        if (p != null) p.go?.let { g -> Btn(g.text) { shell.go(g.name, argsOf("id" to g.id)) } } else ListFlip(r.id, r.name, r.on)
    }
}
/** 這一款賣不賣 */
@Composable fun ListFlip(id: String, name: String, on: Boolean) { val shell = LocalShell.current; Flip("$name 在賣", on) { v -> val r = shell.ask<Flipped>("listToggle", argsOf("id" to id)); r?.why?.let { shell.say(it, "alert") }; r?.on ?: !v } }

/** 網路上放的是另一支手機的那一份：換成這一份，或把那一份搬過來 */
@Composable private fun OtherShop(o: Mall.Other, take: () -> Unit) = Panel0(pad = 16.dp, gap = 12.dp) {
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) { Coin("alert", "pink"); V(4, Modifier.weight(1f)) { T(o.title, tName.bold); T(o.text, tNote, Ink2) } }
    Btn("換成這支手機上的", wide = true, back = Paper, run = take); BringHere("把那一份搬過來這裡", false)
}
@Serializable private data class Brought(val ok: Boolean, val text: String, val icon: String, val ask: Sure? = null)
/** 「搬過來」：把別支手機打包好的商城拿過來。這裡已經有一家的先問過才換掉 */
@Composable fun BringHere(text: String, soft: Boolean = true) {
    val shell = LocalShell.current; var busy by remember { mutableStateOf(false) }; var ask by remember { mutableStateOf<Sure?>(null) }
    fun run(yes: Boolean) { busy = true; shell.scope.launch { shell.ask<Brought>("bringHere", argsOf("yes" to yes))?.let { r -> if (r.ask != null) ask = r.ask else shell.say(r.text, r.icon) }; busy = false } }
    if (soft) Btn(if (busy) "正在拿…" else text, wide = true, busy = busy, back = Paper) { run(false) }
    else Box(Modifier.fillMaxWidth(), Alignment.Center) { UnderLink(if (busy) "正在拿…" else text, style = tBody.semi.loose(1.2)) { if (!busy) run(false) } }
    Asks(ask, danger = true, close = { ask = null }) { run(true) }
}

/** 開張了：叫過的貨可以一次全部放上去 */
@Composable private fun BornView(b: Opened, face: Store?, close: () -> Unit) {
    val shell = LocalShell.current; val scope = rememberCoroutineScope(); var busy by remember { mutableStateOf(false) }
    Framed("我的商城", "pink", true, start = { Mark0() }, float = true, dock = { FloatOne { Btn(b.go, Kind.INK, tall = true, wide = true, busy = busy) { if (b.n > 0) { busy = true; scope.launch { shell.ask<Told>("listAll")?.let { shell.say(it.text) }; busy = false; close() } } else close() } } }, top = {
        HeadRow(face) { Nameplate(b.name); Stamp("開張", 20, turn = -5f, mod = Modifier.padding(top = 8.dp)) }
    }) {
        V(20, Modifier.fillMaxWidth().tuck(top = 14.dp)) {
            Intro(b.title, b.text)
            if (b.shots.isNotEmpty()) { MiniRow(b.shots.take(4).map { Mini(it) }, 58.dp, 4, rest = maxOf(0, b.n - 4)); IconLink(null, "我要一款一款挑", tail = "chev-r") { close(); shell.go("library") } }
        }
    }
}

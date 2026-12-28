package tw.zoare.mall

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import tw.zoare.mall.brain.*

/** 上架的商品：照片 → 售價、賺多少、還能賣幾件和開關 → 連結 → 售價怎麼來 → 各平台賣多少、拿多少 → 尺寸 → 開團文案 → 開團圖 → 喊單、下架 */
@Composable fun ListingView(id: String) {
    val shell = LocalShell.current; var at by remember { mutableStateOf("") }; var panel by remember { mutableStateOf("") }; var drop by remember { mutableStateOf<Sure?>(null) }; val key = argsOf("id" to id); Opens { panel = it }
    Load<Listing>("listing", argsOf("id" to id, "at" to at)) { m -> val it = m.it; if (it == null) return@Load Trouble("這款已經不在你的商城了\n可能剛剛下架或刪掉了。想再賣，到商品庫上架就好。", "box", "去商品庫") { shell.swap(Route("library")) }
        Framed("上架的商品", it.page, top = { ListStage(it) }) {
            Now(it, id)
            if (it.paused == null) Part("這個商品的連結", sub = "丟給客人，點開就能直接下單") { LinkBox(id) }
            Part("售價怎麼來", mod = Modifier.spot("price")) {
                val own = it.ownText
                if (own != null) { T(own, tBody, Ink2); Btn("改商品資料", Kind.GHOST, icon = "edit", wide = true) { shell.go("ownitem", argsOf("id" to it.item)) } } else {
                    Seg(listOf(SegOne("formula", "照公式算"), SegOne("own", "自己訂價")), if (it.byOwn) "own" else "formula") { x -> if ((x == "own") != it.byOwn) shell.run("listPrice", key + argsOf("own" to (x == "own"))) }
                    if (it.byOwn) { OwnPrice(it) { n -> shell.run("listPrice", key + argsOf("price" to n)) }; Btn(it.back, icon = "undo", wide = true) { shell.run("listPrice", key) } } else {
                        H(12, Modifier.fillMaxWidth().press { panel = "pick" }.heightIn(min = 64.dp).round(Shelf).padding(start = 10.dp, end = 14.dp, top = 10.dp, bottom = 10.dp).semantics(mergeDescendants = true) {}) { OpBox(it.formula.op, Paper); V(0, Modifier.weight(1f)) { T(it.formula.name, tName.bold); T(it.formula.text, tNote, Ink2) }; H(0) { T("換公式", tNote.bold, max = 1); Ico("chev-r", 14) } }
                        MathRows(it.steps.map { s -> MathLine(s.text, s.more, s.n) }, Modifier.tuck(4.dp, 0.dp))
                    }
                }
                it.freight?.let { f -> NoteBox(f, "scale", Shelf, bold = false) }
            }
            Part("在哪些平台賣", sub = it.platSay, mod = Modifier.spot("plats")) { PlatTable(it) { p -> shell.run("listPlat", key + argsOf("plat" to p)) } }
            Part("尺寸規格", sub = "客人在店面和文案都看得到", mod = Modifier.spot("size")) { V(12) {
                it.chart?.let { c -> SizeGrid(c) }; it.size?.let { s -> SizePart(s) }; it.none?.let { n -> NoteBox(n, "info", bold = false) }; T(it.sizeText, tNote, Ink2)
                if (it.edit.isNotEmpty()) Btn(it.edit, icon = if (it.own || it.measured) "edit" else "plus", wide = true) { if (it.own) shell.go("ownitem", argsOf("id" to it.item)) else panel = "measure" }
            } }
            Part("開團文案", sub = "每個平台排版不一樣", mod = Modifier.spot("copy")) { Copies(it) { x -> at = x } }
            it.promo?.let { p -> Part("開團圖", sub = "印上店名的宣傳圖", mod = Modifier.spot("promo")) { Promo0(p, it) } }
            V(16, Modifier.spot("end")) {
                H(12, Modifier.fillMaxWidth().press { shell.go("plusone") }.round(Shelf, 10).padding(start = 18.dp, end = 14.dp, top = 16.dp, bottom = 16.dp).semantics(mergeDescendants = true) {}) { V(4, Modifier.weight(1f)) { T("這款的喊單", ming(17)); T(it.said, tNote, Ink2) }; if (it.n > 0) TallyMark(it.n, 22.dp); Ico("chev-r", 18) }
                Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween) { it.route?.let { r -> IconLink("bag", "再叫一次貨") { shell.go(r, argsOf("id" to it.item)) } }; DropLink("下架這款") { drop = it.drop } }
            }
        }
        when (panel) { "pick" -> PickSheet(listing = id) { panel = "" }; "measure" -> MeasureSheet(it.item) { panel = "" } }
    }
    Asks(drop, danger = true, close = { drop = null }) { shell.back(); shell.scope.launch { delay(380); shell.act("listDrop", key) } }
}

/** 商品站在那一塊顏色上；照片放在白框裡，女裝直的照片大一點 */
@Composable private fun ListStage(it: Listing.It) { val h = LocalTall.current; val high = if (it.tall) (h * 0.54f).coerceIn(380.dp, 480.dp) - 28.dp else (h * 0.38f).coerceIn(250.dp, 330.dp) - 44.dp; val card = !it.tall && !it.shot.cut
    Box(Modifier.fillMaxWidth().padding(horizontal = if (it.tall) 8.dp else 24.dp).padding(bottom = if (it.tall) 0.dp else 10.dp).height(high).headline().clearAndSetSemantics {}.then(if (card) Modifier.round(Paper).padding(8.dp) else Modifier), Alignment.Center) { Pic(it.shot, 420.dp, mod = Modifier.fillMaxSize()) }
}
/** 現在賣多少、還有幾件 */
@Composable private fun Now(it: Listing.It, id: String) { val shell = LocalShell.current; val p = it.paused
    Column(Modifier.fillMaxWidth().tuck(12.dp, 0.dp)) {
        T(it.title, ming(it.big).loose(1.32), mod = Modifier.semantics { heading() }); Flow(10.dp, 4.dp, Modifier.padding(top = 8.dp), middle = true) { Badge(it.tag); for (b in it.by) T(b, tNote.loose(1.5), Ink2) }
        Row(Modifier.fillMaxWidth().padding(top = 22.dp, bottom = 10.dp), Arrangement.spacedBy(12.dp), Alignment.Bottom) { V(6, Modifier.weight(1f).semantics(mergeDescendants = true) {}) { T("你的售價", tNote, Ink2); Price(it.price, 46, 15) }; GainChip(it.gain, true) }
        T(it.sub, tNote, Ink2); it.warn?.let { w -> T(w, tNote.bold, StampRed, Modifier.padding(top = 4.dp)) }
        if (p != null) V(8, Modifier.fillMaxWidth().padding(top = 20.dp)) {
            NoteBox(p.text, "clock", shell.theme["lemon"].soft, bold = false)
            val o = p.order; val r = it.route; if (o != null) Btn("看訂單", wide = true) { shell.go("order", argsOf("id" to o)) } else if (r != null) Btn("去叫貨", wide = true) { shell.go(r, argsOf("id" to it.item)) }
        } else H(12, Modifier.fillMaxWidth().padding(top = 20.dp).heightIn(min = 64.dp).round(Shelf, 10).padding(start = 18.dp, end = 14.dp, top = 10.dp, bottom = 10.dp)) {
            V(4, Modifier.weight(1f)) { T(it.room, ming(17), if (it.over) StampRed else Ink); it.stock?.let { s -> T(s, tNote.even, Ink2) } }
            H(8) { T(if (it.on) "在賣" else "先不賣", tName.bold, mod = Modifier.clearAndSetSemantics {}, max = 1)
                Flip("這款在賣", it.on) { v -> val r = shell.ask<Flipped>("listToggle", argsOf("id" to id)); if (r == null) !v else { val w = r.why; val s = r.say; if (w != null) shell.say(w, "alert") else if (s != null) shell.say(s, if (r.on) "check" else "pause"); r.on } } }
        }
    }
}

/** 選平台＋每個平台的售價、手續費、實拿。四欄照 1.6：1：0.9：1.1 分 */
@Composable private fun ColumnScope.PlatTable(it: Listing.It, flip: (String) -> Unit) {
    Flow(6.dp, 0.dp, Modifier.tuck(5.dp)) { for (p in it.plats) key(p.id) { Chip(p.name, p.on, if (p.on) "check" else "plus") { flip(p.id) } } }
    if (it.rows.isEmpty()) return NoteBox("上面點一個平台，就會算出那個平台的售價和你實拿多少。", "info", Shelf, bold = false)
    Column {
        H(6, Modifier.heightIn(min = 30.dp).clearAndSetSemantics {}) { T("平台", tTiny, Ink2, Modifier.weight(1.6f)); T("售價", tTiny, Ink2, Modifier.weight(1f), align = TextAlign.End); T("手續費", tTiny, Ink2, Modifier.weight(0.9f), align = TextAlign.End); T(it.last, tTiny, Ink2, Modifier.weight(1.1f), align = TextAlign.End, max = 1) }
        for (r in it.rows) key(r.plat.id) { Hair(); H(6, Modifier.fillMaxWidth().heightIn(min = 61.dp).padding(vertical = 9.dp).clearAndSetSemantics { contentDescription = "${r.plat.name}，售價 ${r.price}，手續費 ${r.cut}，${it.last} ${if (r.minus) "賠 " else ""}${nt(r.keep)}" }) {
            H(8, Modifier.weight(1.6f)) { PlatDot(r.plat); V(0, Modifier.weight(1f)) { T(r.plat.name, tNote.bold.loose(1.4), max = 1, shrink = 0.75f); T(r.plat.fee, tTiny, Ink2, max = 1) } }
            T(r.price, tNote.bold.even.loose(1.4), mod = Modifier.weight(1f), align = TextAlign.End, max = 1, shrink = 0.7f); T(r.cut, tNote.even.loose(1.4), mod = Modifier.weight(0.9f), align = TextAlign.End, max = 1, shrink = 0.7f)
            Row(Modifier.weight(1.1f), Arrangement.spacedBy(3.dp, Alignment.End), Alignment.CenterVertically) { val ink = if (r.low) StampRed else Ink; val n = if (r.keep > 9999) 18 else 21; if (r.low) Ico("alert", 13, ink); T("${if (r.minus) "−" else ""}${comma(r.keep)}", fat(n), ink, Modifier.digits(n), max = 1, shrink = 0.7f) }
        } }
    }
}

/** 結單日＋每個平台排好的文案 */
@Composable private fun ColumnScope.Copies(it: Listing.It, tab: (String) -> Unit) { val shell = LocalShell.current; var day by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(day) { val d = day; if (d != null && d != it.deadline) { delay(200); shell.act("deadline", argsOf("text" to d)) } }
    FieldBox("結單日（會寫進文案）", "例：週日 23:59", day ?: it.deadline, { v -> day = v }, max = it.deadlineMax)
    if (it.tabs.isEmpty()) return NoteBox("先選至少一個平台，才有那個平台的文案。", "info", Shelf, bold = false)
    V(12, Modifier.fillMaxWidth()) {
        ChipLane { for (t in it.tabs) Chip(t.name, t.id == it.at) { tab(t.id) } }
        Panel0(pad = 18.dp, gap = 12.dp) {
            SelectionContainer { T(it.copy, tBody.loose(1.7)) }; if (!it.copyOk) NoteBox("文案裡出現了不該給客人看的字，複製前請先檢查。", "alert", shell.theme["lemon"].soft, bold = false)
            Btn("複製文案", Kind.INK, icon = "copy", wide = true) { shell.copy(it.copy, it.copied) }
        }
    }
}
/** 開團圖：商品圖下面印著店名的示意，右邊去做圖 */
@Composable private fun Promo0(p: Listing.Promo, it: Listing.It) { val shell = LocalShell.current; val u = p.url
    H(18, Modifier.fillMaxWidth()) {
        Column(Modifier.width(132.dp).clip(RoundedCornerShape(Round.field)).clearAndSetSemantics { contentDescription = "開團圖示意：商品圖下面印著你的店名" }) {
            Box(Modifier.size(132.dp, 128.dp).background(Shelf), Alignment.Center) { Pic(it.shot, 130.dp, fill = !it.shot.cut, mod = Modifier.fillMaxSize().padding(if (it.shot.cut) 13.dp else 0.dp)) }
            Box(Modifier.fillMaxWidth().height(30.dp).background(Ink).padding(horizontal = 8.dp), Alignment.Center) { T(p.store, ming(14), Paper, max = 1) }
        }
        V(8, Modifier.weight(1f)) {
            GrayTag(p.head); T(p.text, tNote, Ink2)
            if (u != null) Btn(p.open, if (p.can) Kind.INK else Kind.GHOST) { shell.kit.open(u) } else T(p.soon, tNote.bold)
            p.more?.let { t -> Box(Modifier.press { shell.go("member") }.heightIn(min = 44.dp), Alignment.CenterStart) { GoText(t) } }
        }
    }
}

/** 自己訂價：左右加減 10 元，中間直接打 */
@Composable private fun OwnPrice(it: Listing.It, set: (Int) -> Unit) {
    var text by remember { mutableStateOf<String?>(null) }; val empty = text == "" || text == "0"; Tick(it.price)
    @Composable fun side(icon: String, by: Int, on: Boolean) { val go = { text = null; set((it.price + by).coerceIn(10, it.most)) }; Box(Modifier.size(50.dp, 56.dp).alpha(if (on) 1f else 0.35f).holds(on) { go() }.press(on, deep = 0.92f) { go() }.background(Shelf, CircleShape).semantics { contentDescription = if (by < 0) "減 10 元" else "加 10 元" }, Alignment.Center) { Ico(icon, 18) } }
    V(6) {
        T("你要賣多少（新台幣）", tName.bold, mod = Modifier.clearAndSetSemantics {})
        H(6) {
            side("minus", -10, it.price > 10)
            H(6, Modifier.weight(1f).height(56.dp).round(Paper, 10).border(if (empty) 2.dp else 1.dp, if (empty) StampRed else Hair2, RoundedCornerShape(Round.field)).padding(horizontal = 12.dp)) { NumField(text ?: "${it.price}", { v -> text = v; v.toIntOrNull()?.let { n -> if (n > 0 && n != it.price) set(n) } }, "你要賣多少，新台幣", fat(28), Modifier.weight(1f), max = "${it.most}".length, place = "0", bare = true, align = TextAlign.Center) { on -> if (!on) text = null }; T("元", tName.bold, Ink2) }
            side("plus", 10, it.price < it.most)
        }
        val hot = empty || it.low; T(if (empty) "輸入大於 0 的金額" else it.hint, if (hot) tNote.bold else tNote, if (hot) StampRed else Ink2)
    }
}

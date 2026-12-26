package tw.zoare.mall

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import tw.zoare.mall.brain.*

/** 上架的商品：照片 → 售價、賺多少、還能賣幾件和開關 → 連結 → 售價怎麼來 → 各平台賣多少、拿多少 → 尺寸 → 開團文案 → 開團圖 → 喊單、下架 */
@Composable fun ListingView(id: String) {
    val shell = LocalShell.current; var at by remember { mutableStateOf("") }; var panel by remember { mutableStateOf("") }; var drop by remember { mutableStateOf<Sure?>(null) }; val key = argsOf("id" to id); Opens { panel = it }
    Load<Listing>("listing", argsOf("id" to id, "at" to at)) { m -> val it = m.it; if (it == null) return@Load Trouble("這款已經不在你的商城了\n可能剛剛下架或刪掉了。想再賣，到商品庫上架就好。", "box", "去商品庫") { shell.swap(Route("library")) }
        Framed("上架的商品", it.page, top = { Box(Modifier.fillMaxWidth().padding(horizontal = 20.dp).height(if (it.tall) 330.dp else 250.dp).headline().clip(RoundedCornerShape(if (it.shot.cut) 0.dp else 18.dp)), Alignment.Center) { Pic(it.shot, 420.dp, mod = Modifier.fillMaxSize().clearAndSetSemantics {}) } }) {
            Now(it, id)
            if (it.paused == null) Part("這個商品的連結", sub = "丟給客人，點開就能直接下單") { LinkBox(id) }
            Part("售價怎麼來", mod = Modifier.spot("price")) {
                val own = it.ownText
                if (own != null) { T(own, tWord, Ink2); Btn("改商品資料", Kind.GHOST, icon = "edit", wide = true) { shell.go("ownitem", argsOf("id" to it.item)) } } else {
                    Seg(listOf(SegOne("formula", "照公式算"), SegOne("own", "自己訂價")), if (it.byOwn) "own" else "formula") { x -> if ((x == "own") != it.byOwn) shell.run("listPrice", key + argsOf("own" to (x == "own"))) }
                    if (it.byOwn) { OwnPrice(it) { n -> shell.run("listPrice", key + argsOf("price" to n)) }; Btn(it.back, icon = "undo", wide = true) { shell.run("listPrice", key) } } else {
                        H(13, Modifier.fillMaxWidth().press { panel = "pick" }.padding(vertical = 6.dp).semantics(mergeDescendants = true) {}) { OpBox(it.formula.op); V(3, Modifier.weight(1f)) { T(it.formula.name, tWord.bold); T(it.formula.text, tNote, Ink2) }; GoText("換公式") }
                        Column { it.steps.forEachIndexed { i, s -> val last = i == it.steps.size - 1; if (i > 0) Hair(); H(12, Modifier.fillMaxWidth().padding(vertical = 9.dp).semantics(mergeDescendants = true) {}) { Num(i + 1, 28, last); T(buildAnnotatedString { append(s.text); withStyle(SpanStyle(Ink2)) { append(s.more) } }, tWord, mod = Modifier.weight(1f)); if (s.n.isNotEmpty()) T(s.n, fat(if (last) 28 else 21), max = 1) } } }
                    }
                }
                it.freight?.let { f -> NoteBox(f, "scale", Shelf, bold = false) }
            }
            Part("在哪些平台賣", sub = it.platSay, mod = Modifier.spot("plats")) { PlatTable(it) { p -> shell.run("listPlat", key + argsOf("plat" to p)) } }
            Part("尺寸規格", sub = "客人在店面和文案都看得到", mod = Modifier.spot("size")) {
                it.chart?.let { c -> SizeGrid(c) }; it.size?.let { s -> SizePart(s) }; it.none?.let { n -> Panel0 { T(n, tWord) } }; T(it.sizeText, tNote, Ink2)
                if (it.edit.isNotEmpty()) Btn(it.edit, icon = if (it.own || it.measured) "edit" else "plus", wide = true) { if (it.own) shell.go("ownitem", argsOf("id" to it.item)) else panel = "measure" }
            }
            Part("開團文案", sub = "每個平台排版不一樣", mod = Modifier.spot("copy")) { Copies(it) { x -> at = x } }
            it.promo?.let { p -> Part("開團圖", sub = "印上店名的宣傳圖", mod = Modifier.spot("promo")) { Promo0(p, it) } }
            V(10, Modifier.spot("end")) {
                H(14, Modifier.fillMaxWidth().press { shell.go("plusone") }.round(Shelf, 16).padding(16.dp).semantics(mergeDescendants = true) {}) { V(4, Modifier.weight(1f)) { T("這款的喊單", ming(18)); T(it.said, tNote, Ink2) }; if (it.n > 0) TallyMark(it.n, 26.dp); Ico("chev-r", 14, bold = true) }
                H(24) { it.route?.let { r -> H(7, Modifier.press { shell.go(r, argsOf("id" to it.item)) }.heightIn(min = 48.dp)) { Ico("bag", 17, bold = true); T("再叫一次貨", tWord.bold) } }; DropLink("下架這款", Modifier.heightIn(min = 48.dp)) { drop = it.drop } }
            }
        }
        when (panel) { "pick" -> PickSheet(listing = id) { panel = "" }; "measure" -> MeasureSheet(it.item) { panel = "" } }
    }
    Asks(drop, danger = true, close = { drop = null }) { shell.back(); shell.scope.launch { delay(380); shell.act("listDrop", key) } }
}

/** 現在賣多少、還有幾件 */
@Composable private fun Now(it: Listing.It, id: String) { val shell = LocalShell.current; val p = it.paused
    V(10) {
        T(it.title, ming(28).loose(1.45), mod = Modifier.semantics { heading() }); Flow(10.dp, 6.dp, middle = true) { Badge(it.tag); for (b in it.by) T(b, tNote, Ink2) }
        Row(Modifier.fillMaxWidth().padding(top = 8.dp), Arrangement.spacedBy(12.dp), Alignment.Bottom) { V(2, Modifier.weight(1f).semantics(mergeDescendants = true) {}) { T("你的售價", tNote, Ink2); Price(it.price, 46) }; GainChip(it.gain, true, mod = Modifier.padding(bottom = 8.dp)) }
        T(it.sub, tNote, Ink2); it.warn?.let { w -> BadLine(w) }
        if (p != null) Panel0(Modifier.padding(top = 8.dp), shell.theme["lemon"].soft, gap = 12.dp) {
            H(8) { Ico("clock", 18, bold = true); T(p.text, tWord, mod = Modifier.weight(1f)) }
            val o = p.order; val r = it.route; if (o != null) Btn("看訂單", wide = true, back = Paper) { shell.go("order", argsOf("id" to o)) } else if (r != null) Btn("去叫貨", wide = true, back = Paper) { shell.go(r, argsOf("id" to it.item)) }
        } else H(14, Modifier.fillMaxWidth().padding(top = 8.dp).round(Shelf, 16).padding(16.dp)) {
            V(3, Modifier.weight(1f)) { T(it.room, ming(18), if (it.over) StampRed else Ink); it.stock?.let { s -> T(s, tNote.even, Ink2) } }
            T(if (it.on) "在賣" else "先不賣", tWord.bold, mod = Modifier.clearAndSetSemantics {}, max = 1)
            Flip("這款在賣", it.on) { v -> val r = shell.ask<Flipped>("listToggle", argsOf("id" to id)); if (r == null) !v else { val w = r.why; val s = r.say; if (w != null) shell.say(w, "alert") else if (s != null) shell.say(s, if (r.on) "check" else "pause"); r.on } }
        }
    }
}

/** 選平台＋每個平台的售價、手續費、實拿 */
@Composable private fun ColumnScope.PlatTable(it: Listing.It, flip: (String) -> Unit) {
    Flow { for (p in it.plats) key(p.id) { Chip(p.name, p.on, if (p.on) "check" else "plus") { flip(p.id) } } }
    if (it.rows.isEmpty()) return NoteBox("上面點一個平台，就會算出那個平台的售價和你實拿多少。", null, Shelf, bold = false)
    Column {
        H(6, Modifier.padding(bottom = 8.dp).clearAndSetSemantics {}) { T("平台", tTiny, Ink2, Modifier.weight(1f)); T("售價", tTiny, Ink2, Modifier.width(76.dp), align = TextAlign.End); T("手續費", tTiny, Ink2, Modifier.width(66.dp), align = TextAlign.End); T(it.last, tTiny, Ink2, Modifier.width(70.dp), align = TextAlign.End, max = 1) }
        for (r in it.rows) key(r.plat.id) { Hair(); H(6, Modifier.fillMaxWidth().heightIn(min = 60.dp).clearAndSetSemantics { contentDescription = "${r.plat.name}，售價 ${r.price}，手續費 ${r.cut}，${it.last} ${if (r.minus) "賠 " else ""}${nt(r.keep)}" }) {
            H(9, Modifier.weight(1f)) { PlatDot(r.plat); V(1, Modifier.weight(1f)) { T(r.plat.name, tNote.bold, max = 1, shrink = 0.75f); T(r.plat.fee, tTiny, Ink2, max = 1) } }
            T(r.price, tNote.bold.even, mod = Modifier.width(76.dp), align = TextAlign.End, max = 1, shrink = 0.7f); T(r.cut, tNote.even, Ink2, Modifier.width(66.dp), align = TextAlign.End, max = 1, shrink = 0.7f)
            Row(Modifier.width(70.dp), Arrangement.spacedBy(2.dp, Alignment.End), Alignment.CenterVertically) { val ink = if (r.low) StampRed else Ink; if (r.low) Dot("alert", 12, ink); T("${if (r.minus) "−" else ""}${comma(r.keep)}", fat(if (r.keep > 9999) 18 else 23), ink, max = 1, shrink = 0.7f) }
        } }
    }
}

/** 結單日＋每個平台排好的文案 */
@Composable private fun ColumnScope.Copies(it: Listing.It, tab: (String) -> Unit) { val shell = LocalShell.current; var day by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(day) { val d = day; if (d != null && d != it.deadline) { delay(200); shell.act("deadline", argsOf("text" to d)) } }
    FieldBox("結單日（會寫進文案）", "例：週日 23:59", day ?: it.deadline, { v -> day = v }, max = it.deadlineMax)
    if (it.tabs.isEmpty()) return NoteBox("先選至少一個平台，才有那個平台的文案。", null, Shelf, bold = false)
    ChipLane { for (t in it.tabs) Chip(t.name, t.id == it.at) { tab(t.id) } }
    Panel0(gap = 16.dp) {
        SelectionContainer { T(it.copy, tWord.loose(1.65)) }; if (!it.copyOk) BadLine("文案裡出現了不該給客人看的字，複製前請先檢查。")
        Btn("複製文案", Kind.INK, icon = "copy", tall = true, wide = true) { shell.copy(it.copy, it.copied) }
    }
}
/** 開團圖：商品圖下面印著店名的示意，右邊去做圖 */
@Composable private fun Promo0(p: Listing.Promo, it: Listing.It) { val shell = LocalShell.current; val u = p.url
    Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(16.dp)) {
        Column(Modifier.width(128.dp).clip(RoundedCornerShape(Round.tile)).clearAndSetSemantics { contentDescription = "開團圖示意：商品圖下面印著你的店名" }) {
            Box(Modifier.size(128.dp).background(shell.theme[it.page].soft), Alignment.Center) { Pic(it.shot, 130.dp, fill = !it.shot.cut, mod = Modifier.fillMaxSize().padding(if (it.shot.cut) 12.dp else 0.dp)) }
            Box(Modifier.fillMaxWidth().height(32.dp).background(Ink).padding(horizontal = 8.dp), Alignment.Center) { T(p.store, ming(13), Paper, max = 1, shrink = 0.7f) }
        }
        V(9, Modifier.weight(1f)) {
            T(p.head, tNote.bold); T(p.text, tNote, Ink2)
            if (u != null) Btn(p.open, if (p.can) Kind.SOFT else Kind.GHOST) { shell.kit.open(u) } else T(p.soon, tNote.bold)
            p.more?.let { t -> Box(Modifier.press { shell.go("member") }.heightIn(min = 44.dp), Alignment.CenterStart) { GoText(t) } }
        }
    }
}

/** 自己訂價：左右加減 10 元，中間直接打 */
@Composable private fun OwnPrice(it: Listing.It, set: (Int) -> Unit) {
    var text by remember { mutableStateOf<String?>(null) }; val empty = text == "" || text == "0"; Tick(it.price)
    @Composable fun side(icon: String, by: Int, on: Boolean) { val go = { text = null; set((it.price + by).coerceIn(10, it.most)) }; Box(Modifier.size(52.dp, 60.dp).alpha(if (on) 1f else 0.35f).holds(on) { go() }.press(on, deep = 0.92f) { go() }.round(Shelf, 14).semantics { contentDescription = if (by < 0) "減 10 元" else "加 10 元" }, Alignment.Center) { Ico(icon, 19, bold = true) } }
    V(8) {
        T("你要賣多少（新台幣）", tWord.bold, mod = Modifier.clearAndSetSemantics {})
        H(10) {
            side("minus", -10, it.price > 10)
            H(6, Modifier.weight(1f).height(60.dp).border(if (empty) 2.dp else 1.dp, if (empty) StampRed else Hair2, RoundedCornerShape(14.dp)).padding(horizontal = 14.dp)) { NumField(text ?: "${it.price}", { v -> text = v; v.toIntOrNull()?.let { n -> if (n > 0 && n != it.price) set(n) } }, "你要賣多少，新台幣", fat(30), Modifier.weight(1f), max = "${it.most}".length, place = "0", bare = true, align = TextAlign.Center) { on -> if (!on) text = null }; T("元", tWord, Ink2) }
            side("plus", 10, it.price < it.most)
        }
        T(if (empty) "輸入大於 0 的金額" else it.hint, tNote, if (empty || it.low) StampRed else Ink2)
    }
}

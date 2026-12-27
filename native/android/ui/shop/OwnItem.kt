package tw.zoare.mall

import androidx.compose.animation.*
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import tw.zoare.mall.brain.*

/** 加我自己的商品、改商品。最上面左邊是照片，右邊是客人會看到的商品卡，填什麼就跟著變；往下照「賣多少、賺多少、什麼時候寄、有幾件、分類和介紹、尺寸」一段一段填 */
@Composable fun OwnItemView(id: String = "") { val shell = LocalShell.current
    Load<OwnForm>("ownForm", argsOf("id" to id)) { m -> val it = m.it; if (it == null) Trouble("這個商品已經刪掉了", "box", "看我自己的商品") { shell.swap(Route("library", argsOf("zone" to "own"))) } else OwnPage(it) }
}
/** 照片：原本的（was）、剛選的（new）、都沒有 */
@Immutable private data class Snap0(val was: String? = null, val new: Photo? = null) { val none get() = was == null && new == null }
@kotlinx.serialization.Serializable private data class Got0(val price: Int, val text: String)
@kotlinx.serialization.Serializable private data class Now0(val list: List<String>)

@Composable private fun OwnPage(it: OwnForm.It) {
    val shell = LocalShell.current; val scope = rememberCoroutineScope(); val keys = LocalFocusManager.current; val page = rememberPage(); val spots = remember { HashMap<String, FocusRequester>() }; fun at(k: String) = spots.getOrPut(k) { FocusRequester() }
    var d by remember { mutableStateOf(it.draft) }; var spec by remember { mutableStateOf(Typed(it.draft.dims, it.draft.cols, it.draft.cells)) }; var pic by remember { mutableStateOf(Snap0(it.pic)) }; val first = remember { Triple(d, spec, pic) }
    var words by remember { mutableStateOf(mapOf("colors" to "", "sizes" to "")) }          // 打了字還沒按「加上」的
    var wrong by remember { mutableStateOf<OwnSaved?>(null) }; var ask by remember { mutableStateOf<Sure?>(null) }; var going by remember { mutableStateOf(false) }; var picks by remember { mutableStateOf(false) }; var busy by remember { mutableStateOf(false) }
    val dirty = Triple(d, spec, pic) != first || words.values.any { w -> w.isNotEmpty() }; Opens { x -> if (x == "pick") picks = true }
    Holding(dirty && !busy) { keys.clearFocus(); going = true; ask = Sure("還沒存，要離開嗎？", "剛剛填的不會留下來。", "離開", "繼續填") }
    val args = spec.args + argsOf("id" to d.id, "name" to d.name, "price" to d.price, "cost" to d.cost, "kind" to d.kind, "from" to d.from, "shipText" to d.shipText, "desc" to d.desc, "cat" to d.cat, "colors" to d.colors, "sizes" to d.sizes, "material" to d.material, "wear" to d.wear, "stock" to d.stock)
    fun bad(k: String) = wrong?.takeIf { w -> w.field == k }?.text
    fun right(k: String) { if (wrong?.field == k) wrong = null }
    fun put(k: String, list: List<String>) { d = if (k == "colors") d.copy(colors = list) else d.copy(sizes = list) }
    fun add(k: String) { val typed = words[k] ?: ""; if (typed.isNotEmpty()) scope.launch { shell.ask<Now0>("ownWords", argsOf("list" to (if (k == "colors") d.colors else d.sizes), "typed" to typed))?.let { r -> put(k, r.list); if (words[k] == typed) words = words + (k to "") } } }
    fun save() { if (busy) return; busy = true; keys.clearFocus(); val new = pic.new; scope.launch {
        shell.ask<OwnSaved>("ownSave", args + argsOf("isNew" to it.isNew, "colorsTyped" to words["colors"], "sizesTyped" to words["sizes"], "pic" to (if (new != null) new.url else if (pic.was != null) null else "")))?.let { r ->
            if (r.ok) { shell.hold = null; shell.back() } else if (r.field.isEmpty()) shell.say(r.text, "alert") else { wrong = r; page.jump(r.field); delay(420); try { spots[r.field]?.requestFocus() } catch (_: IllegalStateException) {} }
        }
        busy = false
    } }
    Load<OwnSay>("ownSay", args, it.say) { s -> Framed(it.title, "pink", state = page, dock = { Box(DOCK) { Btn(if (busy) "正在存…" else it.save, Kind.INK, tall = true, wide = true, busy = busy) { save() } } }, top = {
        T(it.title, ming(34).loose(1.2), mod = Modifier.headline())
        H(18, Modifier.padding(top = 18.dp)) { Shown(pic, s.tile); SeenCard(d, s, Modifier.weight(1f)) }
        H(14, Modifier.padding(top = 16.dp)) { PhotoButton("item", if (pic.none) "選照片" else "換一張", 160_000, Color.White.copy(alpha = 0.72f)) { p -> pic = Snap0(new = p) }; if (!pic.none) UnderLink("不用照片") { val old = pic; pic = Snap0(); shell.say("照片拿掉了", "trash", "復原") { pic = old } } }
        T(it.note, tNote, mod = Modifier.padding(top = 8.dp))
    }) {
        Part("賣多少") {
            FieldBox("商品名稱", "例：手縫毛線小熊", d.name, { v -> d = d.copy(name = v); right("name") }, "客人會看到的名字", bad("name"), max = it.max.name, focus = at("name"), mod = Modifier.spot("name"))
            Money("售價", "新台幣", d.price, { v -> d = d.copy(price = v); right("price") }, bad("price"), at("price"), Modifier.spot("price"))
        }
        Part("賺多少", sub = "只有你看得到", mod = Modifier.spot("gain")) {
            H(12, Modifier.fillMaxWidth().round(Shelf).padding(18.dp).animateContentSize(glide()).semantics(mergeDescendants = true) {}) { V(3, Modifier.weight(1f)) { T(s.gain.title, ming(20)); T(s.gain.sub, if (s.gain.bad) tNote.bold else tNote, if (s.gain.bad) StampRed else Ink2) }; s.gain.n?.let { n -> Price(n, 36) } }
            Money("進貨價（可以不填）", "材料費、別處進貨的價格都算", d.cost, { v -> d = d.copy(cost = v); right("cost") }, bad("cost"), at("cost"), Modifier.spot("cost"))
            Btn("用公式算售價", icon = "calc", on = s.canAsk) { keys.clearFocus(); picks = true }
        }
        Part("什麼時候寄", mod = Modifier.spot("ship")) { val ships = if (d.kind == "pre") it.ships.pre else it.ships.now
            Seg(listOf(SegOne("now", "現貨"), SegOne("pre", "預購")), d.kind) { k -> d = d.copy(kind = k, shipText = (if (k == "pre") it.ships.pre else it.ships.now)[1]) }
            Called("從哪裡寄") { Flow { for (w in it.wheres) Chip(w.name, d.from == w.id) { d = d.copy(from = w.id) } } }
            V(10) { FieldBox("多久會寄出", "例：3 天內", d.shipText, { v -> d = d.copy(shipText = v) }, max = it.max.ship); Flow { for (t in ships) Chip(t, d.shipText == t) { d = d.copy(shipText = t) } }; T(s.ship, tNote, Ink2) }
        }
        Part("有幾件", mod = Modifier.spot("stock")) {
            H(14, Modifier.fillMaxWidth()) { V(3, Modifier.weight(1f).clearAndSetSemantics {}) { T("不限量", tWord.bold); T("關掉就能填幾件，賣完會自動顯示「已完售」", tNote, Ink2) }; Flip("不限量，關掉就能填幾件", d.stock == null) { v -> d = d.copy(stock = if (v) null else 1); v } }
            AnimatedVisibility(d.stock != null, enter = fadeIn() + expandVertically(glide()), exit = fadeOut() + shrinkVertically(glide())) { CountBox(d.stock ?: 1, it.max.qty) { n -> d = d.copy(stock = n) } }
        }
        Part("分類和介紹", mod = Modifier.spot("about")) {
            Called("分類") { Flow { for (c in it.cats) Chip(c, d.cat == c) { d = d.copy(cat = c) } } }
            V(10) { FieldBox("介紹（可以不填）", "一行寫一個重點，例：手工縫的，高約 12 公分", d.desc, { v -> d = d.copy(desc = v) }, "前三行會放在商品頁和文案裡　${d.desc.length}／${it.max.desc}", max = it.max.desc, lines = 3); s.warn?.let { w -> BadLine(w) } }
            Kinds("顏色", "例：奶茶、雪白", d.colors, words["colors"] ?: "", s.colors, { v -> words = words + ("colors" to v) }, { w -> put("colors", d.colors - w) }) { add("colors") }
            Kinds("尺寸", "例：S、M、L", d.sizes, words["sizes"] ?: "", s.sizes, { v -> words = words + ("sizes" to v) }, { w -> put("sizes", d.sizes - w) }) { add("sizes") }
        }
        Part("尺寸規格", sub = "可以不填", mod = Modifier.spot("size")) {
            V(9) { Seg(listOf(SegOne("box", "一般商品"), SegOne("wear", "衣服")), if (d.wear) "wear" else "box") { k -> d = d.copy(wear = k == "wear") }; if (s.keep.isNotEmpty()) T(s.keep, tNote, Ink2) }
            SizeFields(d.wear, d.sizes, spec) { v -> spec = v }
            FieldBox("材質", "例：棉、毛線", d.material, { v -> d = d.copy(material = v) }, "客人會在店面和文案看到", max = it.max.material)
        }
        it.drop?.let { x -> DropLink("刪掉這個商品", Modifier.heightIn(min = 48.dp).spot("end")) { going = false; ask = x } }
    } }
    if (picks) AskFormula(d.cost.toIntOrNull() ?: 0, { picks = false }) { n -> d = d.copy(price = "$n"); right("price") }
    Asks(ask, danger = true, close = { ask = null }) { shell.hold = null; shell.back(); if (!going) shell.scope.launch { delay(380); shell.act("ownDrop", argsOf("id" to d.id)) } }
}

/** 現在的照片；還沒選就先用畫的小卡 */
@Composable private fun Shown(pic: Snap0, tile: Shot) { val new = pic.new?.seen; val was = pic.was
    Box(Modifier.size(148.dp).clip(RoundedCornerShape(Round.tile)).background(Color.White.copy(alpha = 0.6f)).clearAndSetSemantics { contentDescription = if (pic.none) "還沒有照片，先用畫的小卡" else "商品照片"; role = Role.Image }) {
        if (new != null) Image(new, null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop) else Pic(if (was != null) Shot(was, false, 1.0, "pink") else tile, 160.dp, shadow = false, fill = true, mod = Modifier.fillMaxSize())
    }
}
/** 客人會看到的商品卡 */
@Composable private fun SeenCard(d: OwnForm.Draft, s: OwnSay, mod: Modifier) { val price = d.price.toIntOrNull() ?: 0; val name = d.name.trim()
    V(5, mod.clearAndSetSemantics { contentDescription = "客人會看到的商品卡：${s.tag.t}，${if (price > 0) nt(price) else "還沒填售價"}，${name.ifEmpty { "還沒填名稱" }}，${s.`when`}${if (s.left.isEmpty()) "" else "，${s.left}"}" }) {
        Badge(s.tag); Price(price, 36, mod = Modifier.alpha(if (price > 0) 1f else 0.45f)); T(name.ifEmpty { "商品名稱" }, tWord.bold, mod = Modifier.alpha(if (name.isEmpty()) 0.6f else 1f), max = 2); T(s.`when`, tTiny, max = 2); if (s.left.isNotEmpty()) T(s.left, tTiny.bold)
    }
}
@Composable private fun Called(label: String, content: @Composable () -> Unit) = V(9) { T(label, tWord.bold); content() }
/** 打一個加一個，用頓號隔開可以一次加好幾個；加上的點一下就拿掉 */
@Composable private fun Kinds(label: String, place: String, list: List<String>, text: String, hint: String, set: (String) -> Unit, drop: (String) -> Unit, add: () -> Unit) = V(9) {
    T(label, tWord.bold, mod = Modifier.clearAndSetSemantics {}); val back = LocalShell.current.theme["pink"].soft
    if (list.isNotEmpty()) Flow { for (w in list) key(w) { Box(Modifier.press { drop(w) }.heightIn(min = 44.dp).semantics(mergeDescendants = true) { contentDescription = "拿掉$w" }, Alignment.Center) { H(7, Modifier.heightIn(min = 40.dp).background(back, CircleShape).padding(horizontal = 14.dp)) { T(w, tWord.semi, mod = Modifier.weight(1f, false).clearAndSetSemantics {}, max = 1); Ico("x", 13, Ink2, bold = true) } } } }
    H(10) { FieldBox(label, place, text, set, quiet = true, mod = Modifier.weight(1f), done = add, left = add); Btn("加上", Kind.GHOST, on = text.isNotEmpty(), run = add) }
    T(hint, tNote, Ink2)
}

/** 填錢的格子：大大的數字，後面一個「元」 */
@Composable fun Money(label: String, hint: String, text: String, set: (String) -> Unit, bad: String? = null, focus: FocusRequester? = null, mod: Modifier = Modifier) { var here by remember { mutableStateOf(false) }; val edge by animateColorAs(if (bad != null) StampRed else if (here) Ink else Hair2)
    V(7, mod) {
        T(label, tWord.bold, mod = Modifier.clearAndSetSemantics {})
        Row(Modifier.fillMaxWidth().border(if (bad != null || here) 2.dp else 1.dp, edge, RoundedCornerShape(Round.field)).padding(horizontal = 15.dp, vertical = 9.dp), Arrangement.spacedBy(8.dp)) { NumField(text, set, "$label，元", fat(30), Modifier.weight(1f).alignByBaseline(), place = "0", bad = bad != null, bare = true, focus = focus) { on -> here = on }; T("元", tWord.bold, Ink2, Modifier.alignByBaseline().clearAndSetSemantics {}) }
        if (bad != null) BadLine(bad) else T(hint, tNote, Ink2)
    }
}
/** 有幾件：可以加減，也可以直接打 */
@Composable fun CountBox(n: Int, most: Int, set: (Int) -> Unit) { var typed by remember { mutableStateOf<String?>(null) }; Tick(n)
    @Composable fun side(icon: String, on: Boolean, say: String, by: Int) { val go = { typed = null; set((n + by).coerceIn(0, most)) }; Box(Modifier.size(52.dp, 54.dp).alpha(if (on) 1f else 0.3f).holds(on) { go() }.press(on, deep = 0.9f) { go() }.semantics { contentDescription = say }, Alignment.Center) { Ico(icon, 18, bold = true) } }
    Row(Modifier.round(Shelf), verticalAlignment = Alignment.CenterVertically) { side("minus", n > 0, "少一件", -1); NumField(typed ?: "$n", { v -> typed = v; set((v.toIntOrNull() ?: 0).coerceIn(0, most)) }, "庫存幾件", fat(26), Modifier.width(84.dp), max = 4, place = "0", bare = true, align = TextAlign.Center) { on -> if (!on) typed = null }; side("plus", n < most, "多一件", 1) }
}
/** 用公式算售價：選一個，把算好的數字填回去 */
@Composable fun AskFormula(cost: Int, close: () -> Unit, put: (Int) -> Unit) { val shell = LocalShell.current
    Load<FormulaPick>("formulaPick", argsOf("source" to "", "listing" to "", "cost" to cost)) { m -> Sheet(m.title, close) { val shut = LocalClose.current; T(m.note, tNote, Ink2); V(10) { for (r in m.rows) key(r.id) { FormulaLine(r, false) { shut(); shell.scope.launch { shell.ask<Got0>("ownPrice", argsOf("formula" to r.id, "cost" to cost))?.let { g -> put(g.price); shell.say(g.text, "calc") } } } } } } }
}

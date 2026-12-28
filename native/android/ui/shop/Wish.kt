package tw.zoare.mall

import androidx.compose.foundation.border
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import tw.zoare.mall.brain.argsOf
import java.util.UUID

/** 許願：哪一區、大概幾個、什麼時候訂、想要什麼 → 送出；另一邊看我許過的願和回覆。tab：ask 我要許願｜mine 我的許願 */
@Composable fun WishView(zone: String, tab: String) { var at by remember { mutableStateOf(zone) }; var side by remember { mutableStateOf(tab) }; Load<Wish>("wish", argsOf("zone" to at)) { m -> WishBody(m, side, { side = it }) { at = it } } }
@Serializable private class WishOut(val text: String? = null, val field: String? = null, val why: String? = null)

@Composable private fun WishBody(m: Wish, tab: String, turn: (String) -> Unit, move: (String) -> Unit) {
    val shell = LocalShell.current; val seen = LocalSeen.current; val page = rememberPage(); val scope = rememberCoroutineScope(); val go = buzz(); val here = m.zones.firstOrNull { it.id == m.zone }
    var from by remember { mutableStateOf("jp") }; var qty by remember { mutableStateOf("") }; var time by remember { mutableStateOf("") }; var text by remember { mutableStateOf("") }; var link by remember { mutableStateOf("") }; var pic by remember { mutableStateOf<Photo?>(null) }
    var rid by remember { mutableStateOf("") }                                    // 這一次送出的編號：沒收到回應再按一次，不會變成兩個
    var field by remember { mutableStateOf("") }; var why by remember { mutableStateOf("") }; var busy by remember { mutableStateOf(false) }; var line by remember { mutableStateOf<Ask?>(null) }; var drop by remember { mutableStateOf<Wish.One?>(null) }
    fun touched(f: String) { rid = ""; if (field == f) field = "" }
    fun send() {
        if (busy) return
        if (rid.isEmpty()) rid = UUID.randomUUID().toString().replace("-", "").take(14)
        busy = true
        scope.launch {
            val o = shell.ask<WishOut>("wishSend", argsOf("zone" to m.zone, "from" to from, "text" to text, "qty" to qty, "when" to time, "link" to link, "pic" to (pic?.url ?: ""), "rid" to rid)); busy = false
            val f = o?.field; val done = o?.text
            if (f != null) { go(HapticFeedbackType.Reject); field = f; why = o.why ?: ""; shell.say(o.why ?: "還有一題沒填好", "alert"); page.jump(f) }
            else if (done != null) { go(HapticFeedbackType.Confirm); shell.say(done, "star"); qty = ""; time = ""; text = ""; link = ""; pic = null; rid = ""; turn("mine"); page.scroll.scrollTo(0) }
        }
    }
    Drafting(qty.isNotEmpty() || time.isNotEmpty() || text.isNotEmpty() || link.isNotEmpty() || pic != null)          // 切去看「我的許願」，打的字還在，一樣算
    LaunchedEffect(tab, m.fresh, seen) { if (tab == "mine" && m.fresh > 0 && seen) { delay(1500); shell.act("wishRead") } }
    val was = remember { arrayOf(tab) }; LaunchedEffect(tab) { if (was[0] != tab) { was[0] = tab; page.scroll.scrollTo(0) } }          // 換一邊就從頭看
    /** 一題：題號（一定要答的才有，答好了變黑底）、題目、內容、下面一句話。says＝沒填好的那句話寫在這裡（填寫格自己會寫的就不用） */
    @Composable fun ask(n: Int?, title: String, done: Boolean = false, id: String = "", hint: String? = null, says: Boolean = true, what: @Composable ColumnScope.() -> Unit) = V(6, Modifier.fillMaxWidth().then(if (id.isEmpty()) Modifier else Modifier.spot(id))) {
        H(8, Modifier.semantics(mergeDescendants = true) { heading() }) { if (n != null) Num(n, 20, done, word = 12); T(title, tBody.bold.loose(1.4)) }; what()
        if (says && id.isNotEmpty() && field == id) BadLine(why) else if (hint != null) T(hint, tNote, Ink2)
    }
    @Composable fun chips(list: List<Named>, at: String, bad: Boolean = false, pick: (String) -> Unit) = Flow(6.dp, 0.dp, if (bad) Modifier.border(2.dp, StampRed, RoundedCornerShape(14.dp)).padding(horizontal = 6.dp) else Modifier.tuck(5.dp)) { for (x in list) Chip(x.name, x.id == at) { pick(x.id) } }
    Paged("許願", m.zone, state = page, float = true, dock = {
        FloatOne { if (tab == "mine") Btn("再許一個願", Kind.INK, tall = true, wide = true) { turn("ask") } else Btn(if (busy) "送出中…" else "送出許願", Kind.INK, tall = true, wide = true, busy = busy) { send() } }
    }, top = {
        LeadIn("**${m.lead.firstOrNull() ?: ""}**\n" + m.lead.drop(1).joinToString("\n"))
        Seg(listOf(SegOne("ask", "我要許願"), SegOne("mine", if (m.n > 0) "我的許願（${m.n}）" else "我的許願", m.fresh > 0 && tab != "mine")), tab, Paper.copy(alpha = 0.55f), Modifier.padding(top = 14.dp), Ink3) { turn(it) }
    }) {
        if (tab == "mine") {
            if (m.list.isEmpty()) V(8, Modifier.padding(top = 30.dp, bottom = 24.dp)) { Ico("star", 36, Ink2); T(m.none.title, ming(20)); T(m.none.text, tNote) }
            else V(16, Modifier.fillMaxWidth()) { V(12, Modifier.fillMaxWidth()) { for (w in m.list) key(w.id) { One(w, { line = it }) { drop = w } } }; T(m.foot, tNote, Ink2) }
        } else {
            V(16, Modifier.fillMaxWidth()) {
                ask(1, m.say.zone, true) { Seg(m.zones.map { SegOne(it.id, it.name) }, m.zone) { move(it); rid = "" } }
                if (m.zone == "daigou") ask(null, m.say.from) { chips(m.from, from) { from = it; rid = "" } }
                ask(2, here?.ask ?: "", (qty.toIntOrNull() ?: 0) > 0, "qty", m.say.qtyHint) {
                    FieldBox(here?.ask ?: "", m.say.qtyPlace, qty, { v -> qty = v.filter { it in '0'..'9' }.take(4); touched("qty") }, bad = if (field == "qty") "" else null, keys = KeyboardType.Number, unit = "個", quiet = true, big = true, mod = Modifier.width(220.dp))
                    Flow(6.dp, 0.dp, Modifier.tuck(5.dp)) { for (n in here?.quick ?: emptyList()) Chip("$n 個", qty == "$n") { qty = "$n"; touched("qty") } }
                }
                ask(3, m.say.`when`, time.isNotEmpty(), "when", m.say.whenHint) { chips(m.`when`, time, field == "when") { time = it; touched("when") } }
            }
            V(16, Modifier.fillMaxWidth()) {
                ask(4, m.say.text, text.count { !it.isWhitespace() } >= 2, "text", says = false) { FieldBox(m.say.text, m.say.textPlace, text, { text = it; touched("text") }, "${text.length}／${m.max.text} 個字", if (field == "text") why else null, max = m.max.text, lines = 3, quiet = true) }
                ask(null, m.say.link, id = "link", says = false) { FieldBox(m.say.link, m.say.linkPlace, link, { link = it; touched("link") }, m.say.linkHint, if (field == "link") why else null, max = 2000, keys = KeyboardType.Uri, quiet = true) }
                ask(null, m.say.pic, id = "pic") { PhotoField(pic, m.say.picHint, m.max.pic) { pic = it; touched("pic") } }
                m.demo?.let { T(it, tTiny.semi, Ink2) }
            }
        }
    }
    line?.let { LineSheet(it) { line = null } }
    Asks(drop?.drop, danger = true, close = { drop = null }) { val w = drop ?: return@Asks; shell.scope.launch { shell.ask<WishOut>("wishDrop", argsOf("id" to w.id))?.let { shell.say(it.text ?: "拿掉了", "trash") } } }
}

/** 許過的一個願：狀態、想要什麼、老闆的回覆、可以去看商品或用 LINE 說要訂。找到了、上架了＝等你：標籤和回覆那一塊是淡黃色 */
@Composable private fun One(w: Wish.One, ask: (Ask) -> Unit, drop: () -> Unit) {
    val shell = LocalShell.current; val lemon = shell.theme["lemon"].soft
    V(12, Modifier.fillMaxWidth().round(Paper).border(1.dp, Hair, RoundedCornerShape(Round.tile)).padding(start = 16.dp, top = 16.dp, end = 16.dp, bottom = 8.dp)) {
        H(8, Modifier.fillMaxWidth()) { if (w.good) Tag(w.label, fill = lemon) else Badge(Mark("now", w.label)); T(w.where, tTiny.semi, Ink2, Modifier.weight(1f), align = androidx.compose.ui.text.style.TextAlign.End) }
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            w.img?.let { WishPic(it, 64.dp) }
            V(4, Modifier.weight(1f)) { T(w.text, tName.bold.loose(1.5)); T(w.plan, tTiny.loose(1.45), Ink2); w.link?.let { u -> H(5, Modifier.heightIn(min = 44.dp).press { shell.kit.open(u) }) { Ico("link", 15); Thin(w.host.ifEmpty { "看連結" }, tTiny.semi.loose(1.55), Hair2) } } }
        }
        w.said?.let { s -> V(4, Modifier.fillMaxWidth().round(if (w.good) lemon else Shelf, 10).padding(horizontal = 14.dp, vertical = 12.dp).semantics(mergeDescendants = true) {}) { T(s.head, tTiny.semi); T(s.text, tName.loose(1.6)) } }
        H(8, Modifier.fillMaxWidth().tuck(4.dp, 0.dp)) {
            val item = w.item; val a = w.ask; val wait = w.wait
            if (item != null) Btn("去看商品", icon = "arrow-r", small = true) { shell.go(item.route, argsOf("id" to item.id)) }
            if (a != null) Btn("用 LINE 說要訂", icon = "chat", small = true) { ask(a) }
            if (wait != null) T(wait, tTiny.loose(1.45), Ink2, Modifier.weight(1f)) else Spacer(Modifier.weight(1f))
            UnderLink("拿掉", Modifier.widthIn(min = 44.dp).semantics { contentDescription = "拿掉許願：${w.text.take(20)}" }, tName.semi.loose(1.35), run = drop)
        }
    }
}
/** 許願單上的小圖：自己傳的照片、已經上架的商品照片、伺服器上的照片。整張放進格子裡，不裁 */
@Composable private fun WishPic(src: String, side: Dp) { val cut = "/cut/" in src; Box(Modifier.size(side).clip(RoundedCornerShape(Round.field)).background(Shelf).clearAndSetSemantics {}, Alignment.Center) { Pic(Shot(src, cut, 1.0, "cover"), side, shadow = false, fill = !cut, mod = Modifier.fillMaxSize().padding(if (cut) 6.dp else 0.dp)) } }

/** 一張照片：從相簿選、換一張、拿掉。選好的整張看得到，不裁 */
@Composable fun PhotoField(pic: Photo?, hint: String, most: Int, kind: String = "wish", set: (Photo?) -> Unit) = H(16) {
    val seen = pic?.seen
    Box(Modifier.size(96.dp).clip(RoundedCornerShape(Round.tile)).background(Shelf).semantics { contentDescription = if (seen == null) "還沒選照片" else "選好的照片"; role = Role.Image }, Alignment.Center) { if (seen != null) androidx.compose.foundation.Image(seen, null, Modifier.fillMaxSize(), contentScale = androidx.compose.ui.layout.ContentScale.Fit) else Ico("image", 28, Ink2) }
    V(6, Modifier.weight(1f)) { PhotoButton(kind, if (seen == null) "選照片" else "換一張", most) { set(it) }; if (seen != null) UnderLink("不用照片", style = tBody.semi.loose(1.2)) { set(null) } else T(hint, tNote, Ink2) }
}
/** 打開相簿、縮小好、交出來。做不到就說為什麼，原本的不動 */
@Composable fun PhotoButton(kind: String, label: String, most: Int, back: androidx.compose.ui.graphics.Color = Shelf, done: (Photo) -> Unit) {
    val shell = LocalShell.current; val scope = rememberCoroutineScope(); var busy by remember { mutableStateOf(false) }
    Btn(if (busy) "整理照片…" else label, icon = "camera", busy = busy, back = back) {
        busy = true
        scope.launch {
            try { val p = shell.kit.photo(kind, most); if (p != null) { if (p.url.isEmpty()) shell.say("這張照片壓不到放得下的大小，換一張試試看", "alert") else done(p) } }
            catch (e: CancellationException) { throw e } catch (_: Exception) { shell.say("這張照片讀不出來，換一張試試看", "alert") } finally { busy = false }
        }
    }
}

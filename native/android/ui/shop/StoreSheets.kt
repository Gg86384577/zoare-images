package tw.zoare.mall

import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.sp
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import tw.zoare.mall.brain.*
import kotlin.math.PI
import kotlin.math.sin

// 從店裡打開的面板：商品介紹 → 填資料 → 訂單送出了，還有問補貨。穿這家店的衣服：底色、字、框線都一樣

/** 面板的架子。foot 固定在最下面 */
@Composable private fun StorePanel(title: String, sk: Skin, grab: Modifier, shut: () -> Unit, back: (() -> Unit)? = null, foot: @Composable () -> Unit, content: @Composable ColumnScope.() -> Unit) = Column(Modifier.fillMaxSize()) {
    Box(grab.fillMaxWidth()) {
        Box(Modifier.align(Alignment.TopCenter).padding(top = 9.dp).size(38.dp, 4.dp).background(sk.ink, CircleShape))
        H(4, Modifier.fillMaxWidth().padding(start = Side, top = 22.dp, end = 4.dp, bottom = 4.dp)) {
            if (back != null) Box(Modifier.size(44.dp).press(run = back).semantics { contentDescription = "上一步" }, Alignment.CenterStart) { Ico("chev-l", 21, sk.ink, line = 1.8f) }
            T(title, cutOf(sk.sign, 20), sk.ink, Modifier.weight(1f).semantics { heading() }, max = 1, shrink = 0.8f)
            Box(Modifier.size(44.dp).press(run = shut).semantics { contentDescription = "關閉" }, Alignment.Center) { Ico("x", 22, sk.ink) }
        }
    }
    Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = Side).padding(top = 6.dp, bottom = 18.dp), Arrangement.spacedBy(16.dp), content = content)
    Box(Modifier.fillMaxWidth().then(if (sk.id == "mini") Modifier else Modifier.lineTop(sk.ink, 1.dp)).padding(horizontal = Side).padding(top = 12.dp, bottom = 16.dp)) { foot() }
}
/** 面板最下面那一顆：一整條實心；還不能按是灰的；問補貨只有框 */
@Composable private fun StoreGo(text: String, sk: Skin, icon: String? = null, line: Boolean = false, on: Boolean = true, run: () -> Unit) {
    val mini = sk.id == "mini"; val shape = RoundedCornerShape(if (mini) 16.dp else 0.dp); val ink = if (!on) Skin.OFFINK else if (line) sk.ink else sk.sheet; val go = buzz()
    Row(Modifier.fillMaxWidth().press(on) { go(HapticFeedbackType.ContextClick); run() }.heightIn(min = 54.dp).background(if (!on) Skin.OFF else if (line) Color.Transparent else sk.ink, shape).then(if (line) Modifier.border(1.5.dp, sk.ink, shape) else Modifier).padding(horizontal = 12.dp), Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally), Alignment.CenterVertically) {
        if (icon != null) Ico(icon, 18, ink, line = 1.8f); T(text, plain(if (mini || line) 16 else 17, if (mini) FontWeight.Bold else FontWeight.ExtraBold), ink, max = 1, shrink = 0.7f)
    }
}
/** 一則白底黑框的提醒 */
@Composable private fun StoreNote(icon: String, text: String, sk: Skin, hot: Boolean = false) = Row(Modifier.fillMaxWidth().background(if (hot) LocalShell.current.theme["alt"].soft else Paper, NOTE).border(1.5.dp, Ink, NOTE).padding(horizontal = 14.dp, vertical = 12.dp).semantics(mergeDescendants = true) {}, Arrangement.spacedBy(9.dp)) { Ico(icon, 19, Ink, line = 1.8f); T(text, sk.word(12, more = 2), Ink, Modifier.weight(1f)) }
private val NOTE = RoundedCornerShape(10.dp)
/** 店家的 LINE ID＋複製：選物店是一塊淡灰，其他的框起來 */
@Composable private fun StoreLine(label: String, id: String, sk: Skin) { val shell = LocalShell.current; val mini = sk.id == "mini"; val menu = sk.id == "menu"; val over = if (menu) sk.board else Paper; val ink = if (menu) sk.ink else Ink
    H(12, Modifier.fillMaxWidth().then(if (mini) Modifier.background(sk.slip, RoundedCornerShape(20.dp)) else Modifier.background(sk.slip).border(1.5.dp, sk.ink)).padding(start = if (mini) 18.dp else 16.dp, top = if (mini) 16.dp else 14.dp, end = 14.dp, bottom = if (mini) 16.dp else 14.dp)) {
        V(0, Modifier.weight(1f)) { T(label, plain(12, more = 2), ink); SelectionContainer { T(id, cutOf("slim", if (mini) 21 else 25), ink, max = 1, shrink = 0.6f) } }
        H(6, Modifier.press { shell.copy(id, "LINE ID 複製好了") }.heightIn(min = 44.dp).background(if (menu) sk.chalk else Ink, if (mini) RoundedCornerShape(14.dp) else RectangleShape).padding(horizontal = 16.dp).semantics { contentDescription = "複製 LINE ID：$id" }) { Ico("copy", 17, over, line = 1.8f); T("複製", plain(if (mini) 14 else 15, if (mini) FontWeight.Bold else FontWeight.ExtraBold), over, Modifier.clearAndSetSemantics {}, max = 1) }
    }
}
/** 哪一格沒填對：左右晃一下。on 變成 true，或 times 多了一次，就晃 */
@Composable fun Modifier.shake(on: Boolean = false, times: Int = 0): Modifier {
    val still = LocalStill.current; val n = remember { Animatable(0f) }; val was = remember { arrayOf<Any>(on, times) }
    LaunchedEffect(on, times) { val go = (on && was[0] == false) || times != was[1]; was[0] = on; was[1] = times; if (go && !still) { n.snapTo(0f); n.animateTo(1f, tween(420, easing = LinearOutSlowInEasing)) } }
    return graphicsLayer { translationX = 8.dp.toPx() * sin(n.value * PI.toFloat() * 6) }
}

/** 哪一款、從哪一步開始 */
@Immutable data class Buying(val id: String, val ask: Boolean = false)
private enum class BuyStep { ITEM, FORM, DONE, ASK }
private val FACTS = mapOf("truck" to "truck", "check" to "check", "scale" to "scale", "box" to "box")

/** 一款商品：介紹 → 填資料 → 送出了。同一張面板往下一步走，隨時可以回上一步 */
@Composable fun BuySheet(buy: Buying, sk: Skin, close: () -> Unit) {
    var step by remember { mutableStateOf(if (buy.ask) BuyStep.ASK else BuyStep.ITEM) }; val e = remember { BuyForm() }; val round = if (sk.id == "mini") 28.dp else 20.dp; Tick(e.order, HapticFeedbackType.Confirm)
    Raised("商品介紹", close, stay = step == BuyStep.FORM, locked = e.busy, full = true, dress = Modifier.clip(RoundedCornerShape(topStart = round, topEnd = round)).background(sk.sheet)) { grab, shut ->
        CompositionLocalProvider(LocalTint provides sk.ink) { Load<StoreItem>("storeItem", argsOf("id" to buy.id)) { m ->
            val it = m.it; val still = LocalStill.current
            if (it == null) StorePanel("商品介紹", sk, grab, shut, foot = { StoreGo("好", sk, run = shut) }) { T(m.gone ?: "", sk.word(16, more = 5), sk.ink) }
            else AnimatedContent(step, transitionSpec = { val next = targetState.ordinal > initialState.ordinal; if (still) EnterTransition.None togetherWith ExitTransition.None else (slideInHorizontally(glide()) { w -> if (next) w else -w } + fadeIn()) togetherWith (slideOutHorizontally(glide()) { w -> if (next) -w else w } + fadeOut()) }, label = "step") { at ->
                when (at) { BuyStep.ITEM -> BuyItem(it, e, sk, grab, shut) { step = it }; BuyStep.FORM -> BuyFill(buy.id, it, e, sk, grab, shut) { step = it }; BuyStep.DONE -> BuyDone(it, e, sk, grab, shut); BuyStep.ASK -> BuyAsk(it, sk, grab, shut) }
            }
        } }
    }
}
/** 客人填的東西 */
@Stable private class BuyForm {
    var qty by mutableIntStateOf(1); val picked = mutableStateMapOf<String, String>(); var miss by mutableStateOf(""); var who by mutableStateOf(""); var contact by mutableStateOf(""); var how by mutableStateOf(""); var note by mutableStateOf("")
    var bad by mutableStateOf<StoreSent?>(null); var order by mutableStateOf<StoreSent.One?>(null); var said by mutableStateOf(""); var busy by mutableStateOf(false)
    /** 只有一種可以選的先幫他選好 */
    fun pick(k: StoreItem.Kind) = picked[k.label] ?: if (k.options.size == 1) k.options[0] else ""
    fun options(it: StoreItem.It) = it.kinds.map { k -> pick(k) }.filter(String::isNotEmpty).joinToString("・")
}

// ---------- 商品介紹 ----------
@Composable private fun BuyItem(it: StoreItem.It, e: BuyForm, sk: Skin, grab: Modifier, shut: () -> Unit, to: (BuyStep) -> Unit) {
    val shell = LocalShell.current; val scope = rememberCoroutineScope(); val mini = sk.id == "mini"
    fun next() {
        val k = it.kinds.firstOrNull { e.pick(it).isEmpty() }; if (k != null) { e.miss = k.label; shell.say("先選${k.label}", "tag"); return }
        if (e.how.isEmpty() && it.ways.size == 1) e.how = it.ways[0].id
        scope.launch { if (e.who.isEmpty() && e.contact.isEmpty()) shell.ask<Guest>("storeGuest")?.let { g -> e.who = g.name; e.contact = g.contact }; to(BuyStep.FORM) }
    }
    StorePanel("商品介紹", sk, grab, shut, foot = { if (it.out) StoreGo("問什麼時候補貨", sk, "chat", line = true) { to(BuyStep.ASK) } else if (!it.open) StoreGo("休息中，開店再來", sk, on = false) {} else StoreGo("下單・${e.qty} 件 ${nt(it.goods.price * e.qty)}", sk) { next() } }) {
        V(12) {
            BoxWithConstraints(Modifier.fillMaxWidth()) { StorePhoto(it.goods, sk, maxWidth, maxWidth / 1.25f, panel = true) }
            T(it.goods.name, cut(sk.sign, 27, 2), sk.ink, Modifier.semantics { heading() })
            StorePrice(it.goods.price, if (mini) 36 else 72, fat = mini, ink = if (sk.id == "market") sk.c2W else sk.ink)
            V(8) { for (f in it.facts) Row(Modifier.semantics(mergeDescendants = true) {}, Arrangement.spacedBy(9.dp)) { Ico(FACTS[f.icon] ?: "check", 18, sk.ink, Modifier.padding(top = 2.dp), line = 1.8f); T(f.text, plain(14, FontWeight.Medium, 3.1), sk.ink, Modifier.weight(1f)) } }
            it.board?.let { b -> CompositionLocalProvider(LocalTint provides Ink) { SizeBoard(b, sk) } }
            it.chart?.let { c -> Chart(c, sk) }
        }
        for (k in it.kinds) key(k.label) { V(8, Modifier.shake(e.miss == k.label)) {
            T(k.label, sk.word(15, FontWeight.Bold, 2.5), sk.ink, under = e.miss == k.label); Flow { k.options.forEachIndexed { i, o -> StoreCat(o, e.pick(k) == o, sk, i, panel = true) { e.picked[k.label] = o; e.miss = "" } } }
        } }
        if (!it.out && it.open) H(12, Modifier.fillMaxWidth()) { T("要幾件", sk.word(15, FontWeight.Bold), sk.ink, Modifier.weight(1f)); HowMany(e.qty, it.max, sk) { n -> e.qty = n } }
    }
}
/** 要幾件：跟商城其他地方同一種加減 */
@Composable private fun HowMany(n: Int, max: Int, sk: Skin, set: (Int) -> Unit) { Tick(n); val now by rememberUpdatedState(n)
    @Composable fun one(icon: String, on: Boolean, say: String, by: Int) = Box(Modifier.size(44.dp).holds(on) { set((now + by).coerceIn(1, max)) }.press(on, deep = 0.9f) { set((now + by).coerceIn(1, max)) }.alpha(if (on) 1f else 0.4f).semantics { contentDescription = say }, Alignment.Center) { Ico(icon, 18, sk.ink, line = 1.8f) }
    H(0, Modifier.background(sk.ink.copy(alpha = 0.055f), CircleShape).semantics { stateDescription = "$n 件" }) { one("minus", n > 1, "減少一件", -1); Box(Modifier.widthIn(min = 34.dp), Alignment.Center) { Roll(n, fat(21), sk.ink) }; one("plus", n < max, "增加一件", 1) }
}
/** 衣服的尺寸：只列買得到的。欄多的時候數字小一點，一整張一樣大 */
@Composable private fun Chart(c: StoreItem.Chart, sk: Skin) = V(10) {
    val big = when (c.cols.size) { 0, 1, 2, 3 -> 19; 4 -> 17; 5 -> 15; else -> 13 }
    Column { Hair(sk.ink)
        @Composable fun line(cells: List<String>, head: Boolean) = Row(Modifier.fillMaxWidth().padding(vertical = 9.dp).semantics(mergeDescendants = true) {}, Arrangement.spacedBy(6.dp), Alignment.CenterVertically) { cells.forEachIndexed { i, t -> T(t, if (head) plain(13) else if (i == 0) plain(15, more = 2.5) else plain(big), sk.ink, Modifier.weight(if (i == 0) 1.6f else 1f), max = 1, align = if (i == 0) TextAlign.Start else TextAlign.End, shrink = 0.6f) } }
        line(listOf("尺寸") + c.cols, true); for (r in c.rows) { Hair(sk.line); line(listOf(r.size) + r.v, false) }; Hair(sk.line)
    }
    T(c.note, plain(13, FontWeight.Medium, 2.2), sk.ink)
}

// ---------- 填資料 ----------
@Composable private fun BuyFill(id: String, it: StoreItem.It, e: BuyForm, sk: Skin, grab: Modifier, shut: () -> Unit, to: (BuyStep) -> Unit) {
    val shell = LocalShell.current; val scope = rememberCoroutineScope(); val keys = LocalFocusManager.current; val name = remember { FocusRequester() }; val contact = remember { FocusRequester() }
    val way = it.ways.firstOrNull { w -> w.id == e.how }; val all = it.goods.price * e.qty; val chosen = e.options(it)
    fun send() { if (e.busy) return; e.busy = true; keys.clearFocus(); scope.launch {
        val r = shell.ask<StoreSent>("storeOrder", argsOf("id" to id, "qty" to e.qty, "pick" to chosen, "name" to e.who, "contact" to e.contact, "how" to e.how, "note" to e.note)); e.busy = false; if (r == null) return@launch
        val o = r.order; if (o != null) { e.order = o; e.said = r.text; to(BuyStep.DONE) } else { e.bad = r; if (r.field == "name") name.requestFocus() else if (r.field == "contact") contact.requestFocus() }
    } }
    StorePanel("填資料，送出訂單", sk, grab, shut, back = { keys.clearFocus(); to(BuyStep.ITEM) }, foot = { StoreGo(if (e.busy) "送出中…" else "送出訂單", sk, on = it.demo && !e.busy) { send() } }) {
        Bill(listOf(withPick(it.goods.name, chosen, e.qty) to nt(all)) + listOfNotNull(way?.let { w -> w.name to freight(w.fee) }), all + (way?.fee ?: 0), sk)
        StoreField("名字", "店家怎麼稱呼你", e.who, e, "name", sk, max = 20, auto = ContentType.PersonFullName, focus = name) { e.who = it }
        StoreField("LINE ID 或電話", "例：@abc123 或 0912-345-678", e.contact, e, "contact", sk, "店家會用這個聯絡你，跟你確認付款和取貨。", 40, KeyboardType.Ascii, focus = contact) { e.contact = it }
        if (it.ways.isNotEmpty()) V(6, Modifier.shake(e.bad?.field == "how")) {
            T("怎麼取貨", plain(14), sk.ink); Flow { for (w in it.ways) WayPick(w, w.id == e.how, sk) { e.how = w.id; if (e.bad?.field == "how") e.bad = null } }
            if (e.bad?.field == "how") T(e.bad?.text ?: "", plain(13), sk.ink, under = true)
        }
        StoreField("備註（可以不填）", "例：要包裝、晚上才方便取貨", e.note, e, "note", sk, max = 100) { e.note = it }
        T(it.fine, plain(13, FontWeight.Medium, 2.9), sk.ink)
        StoreNote("eye", if (it.demo) "這是示範，名字和聯絡方式先幫你填了假的。送出後會記成一張示範的單。" else "你正在看自己的店，不會真的送出。客人看到的就是這個畫面。", sk)
        e.bad?.let { b -> if (b.field.isEmpty()) StoreNote("alert", b.text, sk, hot = true) }
    }
}
private fun withPick(name: String, pick: String, n: Int) = "$name${if (pick.isEmpty()) "" else "（$pick）"} × $n"
private fun freight(fee: Int) = if (fee > 0) nt(fee) else "免運費"
@Composable private fun WayPick(w: StoreItem.Way, on: Boolean, sk: Skin, run: () -> Unit) {
    val mini = sk.id == "mini"; val shape = RoundedCornerShape(if (mini) 22.dp else 0.dp); val ink = if (on) (if (mini) Paper else sk.sheet) else sk.ink; Tick(on)
    Column(Modifier.press(role = Role.RadioButton, run = run).semantics(mergeDescendants = true) { selected = on }.heightIn(min = 52.dp).background(if (on) sk.ink else if (mini) sk.slip else Color.Transparent, shape).then(if (mini) Modifier else Modifier.border(1.5.dp, sk.ink, shape)).padding(horizontal = 16.dp, vertical = 6.dp), Arrangement.Center, Alignment.CenterHorizontally) { T(w.name, if (mini) plain(14, if (on) FontWeight.Bold else FontWeight.Medium) else sk.pick(), ink, max = 1); T(freight(w.fee), sk.word(12), ink, max = 1) }
}
/** 一格要填的：白底細框，什麼裝潢都看得清楚。（可以不填）那種小字淡一點 */
@Composable private fun StoreField(label: String, place: String, text: String, e: BuyForm, id: String, sk: Skin, hint: String? = null, max: Int, keys: KeyboardType = KeyboardType.Text, auto: ContentType? = null, focus: FocusRequester? = null, set: (String) -> Unit) {
    val oops = e.bad?.field == id; val shape = RoundedCornerShape(10.dp); val how = sk.word(16); val hide = LocalFocusManager.current
    V(6, Modifier.shake(oops)) {
        T(buildAnnotatedString { append(label.substringBefore("（")); if ("（" in label) withStyle(SpanStyle(fontWeight = FontWeight.Medium, fontSize = 12.sp)) { append("（" + label.substringAfter("（")) } }, plain(14), sk.ink, Modifier.clearAndSetSemantics {})
        BasicTextField(text, { set(it.take(max)); if (oops) e.bad = null }, Modifier.fillMaxWidth().then(if (focus != null) Modifier.focusRequester(focus) else Modifier).semantics { contentDescription = label; if (auto != null) contentType = auto; if (oops) error(e.bad?.text ?: "") }, textStyle = how.copy(color = Ink), singleLine = true, cursorBrush = SolidColor(Ink), keyboardOptions = KeyboardOptions(autoCorrectEnabled = false, keyboardType = keys, imeAction = ImeAction.Done), keyboardActions = KeyboardActions(onDone = { hide.clearFocus() })) { inner ->
            Box(Modifier.fillMaxWidth().heightIn(min = 48.dp).background(Paper, shape).border(if (oops) 2.dp else 1.dp, if (oops) StampRed else Ink.copy(alpha = 0.3f), shape).padding(horizontal = 14.dp), Alignment.CenterStart) { if (text.isEmpty()) T(place, how, Ink2, max = 1); inner() }
        }
        if (oops) T(e.bad?.text ?: "", plain(13), sk.ink, under = true) else if (hint != null) T(hint, sk.word(13, more = 0.9), sk.ink2)
    }
}
@Composable private fun Bill(rows: List<Pair<String, String>>, sum: Int, sk: Skin) = Column(Modifier.fillMaxWidth().border(1.5.dp, sk.ink).padding(horizontal = 16.dp, vertical = 14.dp).semantics(mergeDescendants = true) {}, Arrangement.spacedBy(8.dp)) {
    for ((k, v) in rows) Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) { T(k, plain(14, FontWeight.Medium, 1.7), sk.ink, Modifier.weight(1f).alignByBaseline()); T(v, plain(14, more = 1.7), sk.ink, Modifier.alignByBaseline(), max = 1) }
    Box(Modifier.fillMaxWidth().height(1.5.dp).background(sk.line))
    Row { T("一共", plain(16, FontWeight.ExtraBold), sk.ink, Modifier.weight(1f).alignByBaseline()); Roll(sum, plain(24, FontWeight.ExtraBold), sk.ink, Modifier.alignByBaseline(), nt(sum)) }
}

// ---------- 送出了、問補貨 ----------
@Composable private fun BuyDone(it: StoreItem.It, e: BuyForm, sk: Skin, grab: Modifier, shut: () -> Unit) { val o = e.order ?: return
    StorePanel("訂單送出了", sk, grab, shut, foot = { StoreGo("好", sk, run = shut) }) { V(14) {
        T(e.said, plain(15, FontWeight.Medium, 4), sk.ink)
        Bill(listOf("訂單編號" to o.id, withPick(o.name, o.pick, o.qty) to nt(o.total)) + if (o.how.isEmpty()) emptyList() else listOf(o.how to freight(o.fee)), o.sum, sk)
        T("把這個畫面截圖留著，之後找店家比較方便。", plain(13, FontWeight.Medium), sk.ink); if (it.lineId.isNotEmpty()) StoreLine("店家的 LINE ID", it.lineId, sk)
        StoreNote("eye", "這是示範：這張單已經記進你的「整理喊單」，回去就看得到客人留的聯絡方式。", sk)
    } }
}
@Composable private fun BuyAsk(it: StoreItem.It, sk: Skin, grab: Modifier, shut: () -> Unit) { val shell = LocalShell.current
    StorePanel("問什麼時候補貨", sk, grab, shut, foot = { StoreGo("複製訊息", sk, "copy") { shell.copy(it.ask, "訊息複製好了") } }) {
        T("複製下面這段話，到 LINE 貼給店家。", sk.word(15, more = 3.3), sk.ink)
        SelectionContainer { T(it.ask, plain(15, FontWeight.Medium, 4.8), sk.ink, Modifier.fillMaxWidth().background(sk.ink.copy(alpha = 0.055f), RoundedCornerShape(6.dp)).padding(16.dp)) }
        if (it.lineId.isEmpty()) StoreNote("alert", "你還沒填 LINE ID，客人不知道要傳去哪裡。到「裝潢」的「內容」填一下。", sk, hot = true) else StoreLine("LINE ID", it.lineId, sk)
    }
}

/** 檢舉這家店：預覽按了不會真的送出 */
@Composable fun ReportSheet(close: () -> Unit) { val shell = LocalShell.current; var why by remember { mutableStateOf("") }
    Load<Reasons>("reasons") { r -> Sheet("檢舉「${r.store}」", close) { val shut = LocalClose.current
        T("發生什麼事？選一個原因，我們會看過並處理，不會告訴店家是誰檢舉的。", tBody, Ink2)
        V(10) { for (x in r.list) OptionRow(x, "", why == x) { why = x } }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { Ico("eye", 16, Ink2, Modifier.padding(top = 2.dp)); T("你正在預覽，按了不會真的送出。客人按的話，會打開 LINE 把檢舉傳給平台。", tNote, Ink2) }
        H(10) { Btn("取消", Kind.GHOST, Modifier.weight(1f), tall = true, wide = true, run = shut); Btn("送出檢舉", Kind.INK, Modifier.weight(1f), tall = true, wide = true) { if (why.isEmpty()) shell.say("先選一個原因", "flag") else { shut(); shell.say("這是預覽，沒有真的送出檢舉", "eye") } } }
    } }
}

// ---------- 連結、分享 ----------
/** 連結那一塊：網址、現在能不能用、複製、看客人點開的樣子 */
@Composable fun LinkBox(id: String = "", look: Boolean = true, dim: Color = Ink2) {          // dim＝說明那句的顏色（面板裡深一點）
    val shell = LocalShell.current; var take by remember { mutableStateOf<Sure?>(null) }; LaunchedEffect(Unit) { shell.act("linkUp") }
    Load<MallLink>("link", argsOf("id" to id)) { l -> Panel0(pad = 18.dp, gap = 8.dp) {
        SelectionContainer { T(l.url.ifEmpty { "連結準備中…" }, tName.bold.loose(1.45)) }; T(l.text, if (l.warn) tNote.bold else tNote, if (l.warn) StampRed else dim)
        H(8) { Btn("複製連結", Kind.SOFT, if (look) Modifier else Modifier.weight(1f), "copy", wide = !look, on = l.url.isNotEmpty(), back = Paper) { shell.copy(l.url, l.copied) }; if (look) Btn("看客人點開的樣子", Kind.GHOST, Modifier.weight(1f), "eye", wide = true) { shell.go("storefront", if (id.isEmpty()) emptyMap() else argsOf("p" to id)) } }
        l.take?.let { t -> Btn("換成這支手機上的", Kind.SOFT, icon = "refresh", wide = true, back = Paper) { take = t } }
    } }
    Asks(take, close = { take = null }) { shell.scope.launch { shell.ask<Taken0>("takeOver")?.let { r -> shell.say(r.text, if (r.ok) "check" else "alert"); shell.act("linkUp") } } }
}
@kotlinx.serialization.Serializable private data class Taken0(val ok: Boolean, val text: String)
/** 分享給客人：介紹整家店，或貼一則開團公告。文字都排好了 */
@Composable fun ShareSheet(close: () -> Unit) { val shell = LocalShell.current; var which by remember { mutableStateOf("shop") }; var url by remember { mutableStateOf("") }
    Load<ShareSay>("share", argsOf("which" to which, "url" to url)) { s -> LaunchedEffect(s.link) { if (s.link.real) url = s.link.url }
        Sheet("分享給客人", close, foot = {
            Btn("傳到別的 app", Kind.GHOST, Modifier.weight(1f), "share", wide = true) { shell.kit.share(s.text) }; Btn("複製文字", Kind.INK, Modifier.weight(1f), "copy", wide = true) { shell.copy(s.text, "複製好了，貼上就能傳") }
        }) {
            LinkBox(look = false, dim = Ink3); Seg(segs(s.kinds), s.which, back = Ink.copy(alpha = 0.055f), dim = Ink3) { which = it }
            SelectionContainer { T(s.text, tWord.loose(1.7), mod = Modifier.fillMaxWidth().round(Ink.copy(alpha = 0.055f), 6).padding(16.dp)) }; NoteBox(s.note, "info", Ink.copy(alpha = 0.055f), bold = false)
        }
    }
}

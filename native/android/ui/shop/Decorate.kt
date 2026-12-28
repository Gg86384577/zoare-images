package tw.zoare.mall

import androidx.compose.animation.*
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.AnimationVector2D
import androidx.compose.animation.core.VectorConverter
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.layout.positionInParent
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.round
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import tw.zoare.mall.brain.*

/** 裝潢現在的樣子：右邊的小店面捲到哪一段、正在打的字、游標在哪一格。五頁共用 */
private class Desk0(val shell: Shell) {
    var see by mutableStateOf<String?>(null); val typed = mutableStateMapOf<String, String>(); var typing by mutableStateOf<String?>(null); var blank by mutableIntStateOf(0); var picks by mutableStateOf(false); private val soon = HashMap<String, Job>()
    fun run(act: String, args: Args = emptyMap()) { shell.run(act, args) }
    fun pick(key: String, value: String) { see = "all"; run("lookSet", argsOf("key" to key, "value" to value)) }
    /** 邊打邊存。停一下下才送：不會每打一個字就把整家店重畫一次 */
    fun type(key: String, v: String) { typed[key] = v; soon[key]?.cancel(); soon[key] = shell.scope.launch { delay(170); send(key, v) } }
    private suspend fun send(key: String, v: String) { soon.remove(key); if (key == "name" || key == "intro" || key == "lineId") shell.act("lookStore", argsOf("key" to key, "text" to v)) else shell.act("lookSet", argsOf("key" to key, "value" to v)) }
    /** 要離開了：還在等的馬上送 */
    fun flush() { for ((k, job) in soon.toMap()) { job.cancel(); typed[k]?.let { v -> shell.scope.launch { send(k, v) } } } }
    /** 離開那一格：店名空的就放回原本的 */
    fun settle(key: String) { if (key == "name" && typed["name"]?.isBlank() == true) { soon.remove("name")?.cancel(); typed.remove("name"); blank++; shell.say("店名不能空白，已經放回原本的名字", "alert") } }
    fun here(key: String, on: Boolean) { if (on) { typing = key; SPOT[key]?.let { see = it } } else if (typing == key) { typing = null; settle(key) } }
    /** 在寫哪一格，右邊就看哪一段 */
    companion object { val SPOT = mapOf("notice" to "notice", "about" to "about", "lineId" to "line") }
}

/** 裝潢我的商城：上面兩個小店面是真的店，一直看得到（左邊看門面、右邊看正在改的那一段），點什麼、打什麼，馬上跟著變。
 *  五頁：風格｜顏色｜門面｜商品｜內容。改了就存，整套換掉的可以復原 */
@Composable fun DecorateView(tab: String = "") {
    val shell = LocalShell.current; val desk = remember { Desk0(shell) }; val keys = LocalFocusManager.current; var at by remember { mutableStateOf(tab.ifEmpty { "style" }) }
    DisposableEffect(Unit) { onDispose { desk.flush() } }; Opens { if (it == "picks") desk.picks = true }
    Load<Deco>("decorate", argsOf("tab" to at)) { m -> if (!m.has) return@Load Trouble("還沒開店\n先幫商城取個名字，再來裝潢。", "store", "去開店") { shell.toTab("mall") }
        val short = desk.typing != null; val edge = LocalEdges.current; val back = rememberBehind(); val den = LocalDensity.current; var head by remember { mutableStateOf(0.dp) }; var foot by remember { mutableStateOf(0.dp) }          // short＝在打字：小店面縮矮、其他的先收起來
        Box(Modifier.fillMaxSize().background(Cream)) {
            val low = maxOf(edge.bottom, edge.keys, if (short) 0.dp else foot)
            // 打字的時候，看得到的只剩小店面和鍵盤中間那一塊；平常從玻璃後面捲過去
            AnimatedContent(m, Modifier.fillMaxSize().then(if (short) Modifier.padding(top = head, bottom = low) else Modifier).behind(back), { fadeIn(tween(220)) togetherWith fadeOut(tween(120)) }, contentKey = { it.at }, label = "deco") { x ->
                Column(Modifier.fillMaxSize().background(Cream).verticalScroll(rememberScrollState()).then(if (short) Modifier else Modifier.padding(top = head, bottom = low)).padding(horizontal = Side).padding(top = 26.dp, bottom = 40.dp), Arrangement.spacedBy(36.dp)) {
                    x.style?.let { s -> StyleTab(s, desk) }; x.color?.let { s -> Bit0("商城的顏色", sub = "只換你的商城，不會動到這個 app。字的顏色會自動調到看得清楚。") { ColorPick(cells(s.list), s.at) { c -> desk.pick("color", c) } } }
                    x.front?.let { s -> FrontTab(s, desk) }; x.goods?.let { s -> GoodsTab(s, desk) }; x.text?.let { s -> SaysTab(s, desk) }
                }
            }
            CompositionLocalProvider(LocalBehind provides back) {
                Box(Modifier.onSizeChanged { head = with(den) { it.height.toDp() } }) { TopBar("裝潢我的商城", true, true, false, bar = { StageBar(m, at, short, desk.see ?: m.see) { id -> if (id != at) { desk.flush(); keys.clearFocus(); desk.typed.clear(); desk.see = null; at = id } } }, wide = true) }
                AnimatedVisibility(!short, Modifier.align(Alignment.BottomCenter), slideInVertically(glide()) { it }, slideOutVertically(tween(160)) { it }) { val lift = maxOf(edge.bottom, 10.dp) + 4.dp; Lifts(foot - 16.dp)
                    Box(contentAlignment = Alignment.BottomCenter) { Haze(maxOf(edge.bottom, 10.dp) + 14.dp); Box(Modifier.fillMaxWidth().padding(bottom = lift).onSizeChanged { foot = with(den) { it.height.toDp() } + lift + 16.dp }) { FloatOne { Btn("看客人的畫面", Kind.INK, icon = "eye", tall = true, wide = true) { shell.go("storefront") } } } }
                }
            }
        }
        val g = m.goods; if (desk.picks && g != null) PicksSheet(g.can, g.picks.map { it.item }, g.most, { desk.picks = false }) { ids -> desk.see = "pick"; desk.run("lookPicks", argsOf("ids" to ids)) }
    }
}
/** 上面那兩個小店面，下面五頁的切換 */
@Composable private fun StageBar(m: Deco, at: String, short: Boolean, see: String, turn: (String) -> Unit) = Column {
    val tall = LocalTall.current; val high by animateDpAsState(if (short) 122.dp else (tall * 0.32f).coerceIn(180.dp, 296.dp), glide(), label = "stage"); val k = minOf(0.5f, (LocalRoom.current - 52.dp) / 2 / 390.dp)
    Box(Modifier.fillMaxWidth().height(high.coerceAtLeast(0.dp)).background(Shelf).clipToBounds().clearAndSetSemantics { contentDescription = "小店面預覽" }, Alignment.TopCenter) { Load<DecoFace>("decoFace") { f -> f.face?.let { s -> Row(Modifier.padding(top = 14.dp).wrapContentHeight(Alignment.Top, true), Arrangement.spacedBy(14.dp)) { MiniProof(s, k, high + 6.dp, 10.dp); MiniProof(s, k, high + 6.dp, 10.dp, see) } } } }
    AnimatedVisibility(!short, enter = fadeIn() + expandVertically(glide()), exit = fadeOut() + shrinkVertically(glide())) { Seg(m.tabs.map { SegOne(it.id, it.name) }, at, mod = Modifier.padding(horizontal = Side, vertical = 10.dp)) { id -> turn(id) } }
}
/** 一段：小標、一句說明、要選的東西 */
@Composable private fun Bit0(title: String, sub: String? = null, content: @Composable ColumnScope.() -> Unit) = V(12, Modifier.fillMaxWidth()) { V(4) { T(title, ming(17), mod = Modifier.semantics { heading() }); if (sub != null) T(sub, tNote, Ink2) }; content() }

// ---------- 風格 ----------

@Composable private fun ColumnScope.StyleTab(x: Deco.Style, desk: Desk0) {
    Bit0("一鍵換風格", "整套換掉：樣子、顏色、封面、排法。你寫的字和主打商品都會留著。") { Box(Modifier.heightIn(min = 236.dp)) { Load<Looks>("looks") { l -> LookRow(l) { id -> desk.see = "all"; desk.run("lookPreset", argsOf("id" to id)) } } } }
    Bit0("只換整體的樣子", "顏色和其他設定不動。") { V(8) { for (s in x.list) key(s.id) { Choice(s.name, s.text, s.id == x.at, soft = true, plain = true) { desk.pick("style", s.id) } } } }
    IconLink("undo", "回到一開始的樣子") { desk.see = "all"; desk.run("lookReset") }
}

// ---------- 門面 ----------

@Composable private fun DeskField(desk: Desk0, key: String, now: String, label: String, place: String, hint: (String) -> String, max: Int, lines: Int = 1, bad: String? = null, mod: Modifier = Modifier, quiet: Boolean = false) { val v = desk.typed[key] ?: now; FieldBox(label, place, v, { t -> if (t != v) desk.type(key, t) }, hint(v), bad, max = max, lines = lines, mod = mod.onFocusChanged { desk.here(key, it.hasFocus) }, quiet = quiet, low = 96.dp) }
@Composable private fun ColumnScope.FrontTab(x: Deco.Front, desk: Desk0) {
    Bit0("店名", "選一種字，像換一塊招牌。") {
        DeskField(desk, "name", x.name, "店名", "幫商城取個名字", { "最多 ${x.max} 個字" }, x.max, bad = if (desk.typed["name"] == "") "店名不能空白" else null, mod = Modifier.shake(times = desk.blank), quiet = true)
        Even(3, 10.dp, 10.dp) { for (s in x.signs) key(s.id) { DecoTile(s.name, s.id == x.sign, run = { desk.pick("sign", s.id) }) { Box(Modifier.fillMaxWidth().height(44.dp).clipToBounds(), Alignment.Center) { T(x.letters, cutOf(s.cut, 24), mod = Modifier.wrapContentWidth(unbounded = true), max = 1) } } } }
    }
    Bit0("招牌") {
        Seg(listOf(SegOne("mono", "用字做一個"), SegOne("photo", "用自己的圖")), x.logo.mode) { k -> desk.pick("logoMode", k) }
        if (x.logo.mode == "photo") MinePic("logo", "招牌", x.logo, 1f, desk) else DeskField(desk, "mono", x.mono, "招牌上的字", x.monoPlace, { "一到兩個字；不填就用店名第一個字。" }, x.monoMax)
        Even(3, 10.dp, 10.dp) { for (s in x.shapes) key(s.id) { DecoTile(s.name, s.id == x.shape, run = { desk.pick("shape", s.id) }) { StoreLogo(s.mark, 64.dp) } } }
    }
    Bit0("封面") {
        Seg(listOf(SegOne("pattern", "用圖案"), SegOne("photo", "用自己的照片")), x.cover.mode) { k -> desk.pick("coverMode", k) }
        if (x.cover.mode == "photo") MinePic("cover", "封面", x.cover, 1.5f, desk) else Even(4, 8.dp, 8.dp) { for (p in x.patterns) key(p.id) { DecoTile(p.name, p.id == x.pattern, run = { desk.pick("pattern", p.id) }) {
            Box(Modifier.fillMaxWidth().height(50.dp).clip(RoundedCornerShape(10.dp)).background(hex(x.paper))) { val c = x.rays; if (p.id == "block" && c != null) Rays(hex(c), Modifier.fillMaxSize()) else ArtView(p.art, 400f, 240f, Modifier.fillMaxSize()) }
        } } }
    }
}
/** 自己的照片：選好馬上存；存不進去就說原因，原本的不動 */
@Composable private fun MinePic(key: String, what: String, o: Deco.Own, ratio: Float, desk: Desk0) { val shell = LocalShell.current
    V(6) {
        H(8) {
            o.pic?.let { p -> Pic(Shot(p, false, ratio.toDouble(), "pink"), 96.dp, shadow = false, fill = true, mod = Modifier.size(64.dp * ratio, 64.dp).clip(RoundedCornerShape(10.dp)).clearAndSetSemantics { contentDescription = "現在的$what"; role = Role.Image }) }
            PhotoButton(key, if (o.pic == null) "選${what}的照片" else "換一張", 160_000) { r -> shell.scope.launch { shell.ask<Done>("lookPic", argsOf("key" to key, "url" to r.url))?.let { d -> if (!d.ok) shell.say(d.text, "alert") } } }
            if (o.pic != null) UnderLink("拿掉", Modifier.padding(start = 6.dp), tBody.semi) { desk.run("lookPicOff", argsOf("key" to key)) }
        }
        T(o.note, tNote, Ink2)
    }
}

// ---------- 商品 ----------

@Composable private fun ColumnScope.GoodsTab(x: Deco.Sale, desk: Desk0) { val shell = LocalShell.current
    Bit0("商品怎麼排") { Even(3, 10.dp, 10.dp) { for (l in x.layouts) key(l.id) { DecoTile(l.name, l.id == x.layout, l.text, { desk.pick("layout", l.id) }) { Grid0(l.id, l.id == x.layout) } } } }
    Bit0("按鈕上的字", "客人按了會做的事也跟著變。") { V(8) { for (w in x.words) key(w.id) { Choice(w.name, w.text, w.id == x.word, soft = true, plain = true) { desk.pick("word", w.id) } } } }
    Bit0("主打商品", "最想賣的放大給人看，最多 ${x.most} 款。沒挑就自動放最新的三款。") { V(8) {
        if (x.picks.isNotEmpty()) Column { Hair(); for (p in x.picks) key(p.id) { PickLine(p, Ink2) {
            Box(Modifier.size(44.dp).press { desk.see = "pick"; desk.run("lookPicks", argsOf("ids" to x.picks.map { it.item }.filter { it != p.item })) }.semantics { contentDescription = "不放「${p.name}」" }, Alignment.Center) { Ico("x", 22) }
        }; Hair() } }
        Btn(if (x.picks.isEmpty()) "自己挑主打商品" else "換主打商品", icon = "plus", wide = true) { if (x.can.isEmpty()) shell.say("先上架商品，才能挑主打", "alert") else desk.picks = true }
    } }
}
/** 主打的一款：小圖、品名、價錢，右邊放什麼看是哪一頁 */
@Composable private fun PickLine(p: Deco.Pick, dim: Color, mod: Modifier = Modifier, end: @Composable () -> Unit) = H(12, mod.fillMaxWidth().padding(vertical = 11.dp)) { Thumb(p.shot, 44.dp); V(0, Modifier.weight(1f)) { T(p.name, tName.bold, max = 1); T(p.say, tNote, dim) }; end() }
/** 商品怎麼排：畫成幾塊方格 */
@Composable private fun Grid0(id: String, on: Boolean) { val c by animateColorAs(if (on) Ink else Hair2)
    Column(Modifier.size(52.dp, 56.dp).clearAndSetSemantics {}, Arrangement.spacedBy(4.dp)) { for (r in 0 until if (id == "one") 1 else if (id == "list") 3 else 2) Row(Modifier.weight(1f), Arrangement.spacedBy(4.dp)) { for (n in 0 until if (id == "one" || id == "list") 1 else 2) Box(Modifier.weight(1f).fillMaxHeight().background(c, RoundedCornerShape(5.dp))) } }
}
/** 挑主打：點一下選、再點一下拿掉 */
@Composable private fun PicksSheet(can: List<Deco.Pick>, now: List<String>, most: Int, close: () -> Unit, done: (List<String>) -> Unit) { val shell = LocalShell.current; val was = remember { now.filter { id -> can.any { it.item == id } } }; var on by remember { mutableStateOf(was) }; var full by remember { mutableIntStateOf(0) }; val line = Ink.copy(alpha = 0.12f)
    Sheet("挑主打商品", close, stay = on != was, foot = { val shut = LocalClose.current; Btn("選好了", Kind.INK, wide = true) { shut(); done(on) } }) { Tick(on)
        T("已經挑 ${on.size} 款，最多 $most 款", tNote, Ink3, Modifier.shake(times = full))
        Column { Hair(line); for (p in can) key(p.id) { val at = p.item in on
            PickLine(p, Ink3, Modifier.press(role = Role.Checkbox) { if (at) on = on - p.item else if (on.size >= most) { full++; shell.say("最多 $most 款，先拿掉一款", "alert") } else on = on + p.item }.semantics(mergeDescendants = true) { selected = at }) { Pip(at, 26) }; Hair(line)
        } }
    }
}

// ---------- 內容 ----------

@Composable private fun ColumnScope.SaysTab(x: Deco.Says, desk: Desk0) {
    @Composable fun write(key: String, label: String, now: String, most: Int, lines: Int, place: String) = DeskField(desk, key, now, label, place, { "${it.length}／$most" }, most, lines)
    Bit0("寫給客人看的") {
        write("intro", "一句話介紹", x.intro, x.max.intro, 2, "例：日本正版小物，每週開團。"); write("notice", "公告", x.notice, x.max.notice, 2, "例：週日晚上結單。")
        write("about", "關於我們", x.about, x.max.about, 4, "例：我是小美，專門挑自己也想帶回家的。"); write("lineId", "LINE ID", x.lineId, x.max.lineId, 1, "例：@mei123")
    }
    Bit0("哪幾段要出現、照什麼順序", "關掉的客人看不到。按箭頭換順序。") { Column { x.parts.forEachIndexed { i, p -> if (i > 0) Hair(); key(p.id) { Piece0(p, desk) } } } }
}
@Composable private fun Piece0(p: Deco.Piece, desk: Desk0) = H(4, Modifier.fillMaxWidth().glides().heightIn(min = 63.dp).padding(vertical = 6.dp)) { val shell = LocalShell.current
    @Composable fun move(dir: Int, icon: String, say: String, can: Boolean) = Box(Modifier.size(44.dp).press(can, deep = 0.9f) { desk.see = p.id; desk.run("lookMove", argsOf("id" to p.id, "dir" to dir)) }.semantics { contentDescription = "${p.name}$say" }, Alignment.Center) { Ico(icon, 22, if (can) Ink else Hair2) }
    V(0, Modifier.weight(1f)) { T(p.name, if (p.on) tName.bold else tName, if (p.on) Ink else Ink2); T(p.note, if (p.warn) tTiny.bold else tTiny.semi, if (p.warn) Ink else Ink2) }
    move(-1, "chev-u", "往上移", !p.first); move(1, "chev-d", "往下移", !p.last)
    if (p.must) T("一定有", tTiny.semi, Ink2, Modifier.width(54.dp), max = 1) else Flip("放「${p.name}」這一段", p.on) { v -> desk.see = if (v) p.id else "all"; shell.act("lookPart", argsOf("id" to p.id, "on" to v)); v }
}
/** 換了位子就滑過去，不要用跳的 */
private fun Modifier.glides(): Modifier = composed {
    val scope = rememberCoroutineScope(); var to by remember { mutableStateOf(IntOffset.Zero) }; var move by remember { mutableStateOf<Animatable<IntOffset, AnimationVector2D>?>(null) }
    onPlaced { to = it.positionInParent().round() }.offset { val a = move ?: Animatable(to, IntOffset.VectorConverter).also { move = it }; if (a.targetValue != to) scope.launch { a.animateTo(to, glide()) }; a.value - to }
}
/** 有小圖的格子：小圖、名字、（一句說明） */
@Composable private fun DecoTile(name: String, on: Boolean, note: String = "", run: () -> Unit, art: @Composable () -> Unit) { val edge by animateColorAs(if (on) Ink else Hair2)
    Column(Modifier.fillMaxWidth().press(role = Role.RadioButton, run = run).border(if (on) 2.dp else 1.dp, edge, RoundedCornerShape(Round.tile)).padding(horizontal = 7.dp, vertical = 10.dp).semantics(mergeDescendants = true) { selected = on }, horizontalAlignment = Alignment.CenterHorizontally) { Box(Modifier.clearAndSetSemantics {}) { art() }; T(name, tName.bold, mod = Modifier.padding(top = 8.dp), max = 1, shrink = 0.8f); if (note.isNotEmpty()) T(note, tTiny.semi, Ink2, Modifier.padding(top = 2.dp), align = TextAlign.Center) }
}

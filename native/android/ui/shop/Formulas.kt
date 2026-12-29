package tw.zoare.mall

import androidx.compose.animation.*
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import tw.zoare.mall.brain.*
import kotlin.math.roundToInt

@Serializable private data class Heard(val text: String)

// ---------- 三張面板：售價怎麼算的、選一個公式、改平台手續費 ----------

/** 售價怎麼算的：一步一步，最後賺多少。change＝可以換這種貨源的公式（已經上架的到那個商品裡換） */
@Composable fun HowSheet(id: String, platform: String, change: ((String) -> Unit)? = null, close: () -> Unit) = Load<HowTo>("how", argsOf("id" to id, "platform" to platform)) { m -> Sheet("售價怎麼算的", close, foot = {
    val shut = LocalClose.current; val s = m.it?.source
    if (change != null && s != null) Btn("換公式", Kind.GHOST, Modifier.weight(1f), "swap", wide = true) { change(s) }
    Btn("知道了", Kind.INK, Modifier.weight(1f), wide = true, run = shut)
}) {
    val shell = LocalShell.current; val it = m.it ?: return@Sheet; val soft = Ink.copy(alpha = 0.055f)
    H(12) { Thumb(it.shot, 76.dp, soft); V(6, Modifier.weight(1f)) { T(it.name, tName.bold, max = 2); Flow(6.dp, 4.dp, middle = true) { Badge(it.tag); it.from?.let { f -> Badge(Mark("", f)) } } } }
    it.lead?.let { l -> T(rich(l), tNote) }
    MathRows(it.steps.map { s -> MathLine(s.text, s.more, s.n) }, line = Ink.copy(alpha = 0.12f))
    Column {
        for (r in it.rows) H(12, Modifier.fillMaxWidth().padding(vertical = 6.dp).semantics(mergeDescendants = true) {}) { T(r.k, tNote.loose(1.55), mod = Modifier.weight(1f)); T(r.v, tBody.semi.even.loose(1.55), max = 1) }
        Hair(Ink.copy(alpha = 0.3f), Modifier.padding(top = 8.dp, bottom = 16.dp))
        H(10, Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}) { V(3, Modifier.weight(1f)) { T(it.sum, ming(17).loose(1.2)); T(it.less, tNote, Ink3) }; it.pct?.let { p -> GrayTag(p, fill = soft) }; val n = it.profit; if (n != null) Price(n, 34, keep = true) else T("沒填進貨價", tNote, Ink3) }
    }
    it.warn?.let { w -> NoteBox(w, "alert", shell.theme[if (it.bad) "alt" else "lemon"].soft, bold = false) }
    it.retail?.let { r -> T(rich(r), tNote) }
} }

/** 選一個公式。source＝這種貨源以後都用它；listing＝只改這一款 */
@Composable fun PickSheet(source: String = "", listing: String = "", cost: Int = 0, close: () -> Unit) = Load<FormulaPick>("formulaPick", argsOf("source" to source, "listing" to listing, "cost" to cost)) { m -> Sheet(m.title, close) {
    val shell = LocalShell.current; val shut = LocalClose.current; T(m.note, tNote, Ink3)
    V(8) { for (r in m.rows) FormulaLine(r, r.id == m.at) { shut(); if (r.id != m.at) shell.scope.launch { shell.ask<Heard>(if (listing.isEmpty()) "sourceFormula" else "listingFormula", argsOf((if (listing.isEmpty()) "source" to source else "listing" to listing), "formula" to r.id))?.let { shell.say(it.text, "calc") } } } }
    Box(Modifier.fillMaxWidth(), Alignment.Center) { IconLink("plus", "新增一個公式") { shut(); shell.go("formula", argsOf("id" to "new")) } }
} }
/** 選公式的一列：套上去會賣多少、賺多少 */
@Composable fun FormulaLine(r: FormulaPick.Row, on: Boolean, run: () -> Unit) = H(if (slimmer) 9 else 12, Modifier.fillMaxWidth().press(role = Role.RadioButton, run = run).heightIn(min = 70.dp).round(Paper).border(if (on) 2.dp else 1.dp, if (on) Ink else Hair2, RoundedCornerShape(Round.tile)).padding(start = 14.dp, end = 12.dp, top = 13.dp, bottom = 13.dp).semantics(mergeDescendants = true) { selected = on }) {
    OpBox(r.op, Ink.copy(alpha = 0.055f)); V(2, Modifier.weight(1f)) { T(r.name, tName.bold); T(r.text, tTiny.semi, Ink3) }; V(6, align = Alignment.End) { Price(r.price, 24); T(r.gain, tTiny.semi, Ink3, max = 1) }
    Box(Modifier.width(16.dp).wrapContentWidth(Alignment.End, true)) { if (on) Dot("check", 18) }
}
/** 公式的記號：「×1.4」「+60」「30%」 */
@Composable fun OpBox(op: String, fill: Color = Shelf) = Box(Modifier.height(44.dp).widthIn(min = if (slimmer) 48.dp else 54.dp).round(fill, 14).padding(horizontal = 9.dp).clearAndSetSemantics {}, Alignment.Center) { val n = if (slimmer) 17 else 19; T(op, fat(n), mod = Modifier.digits(n), max = 1) }

/** 改一個平台的手續費 */
@Composable fun PlatSheet(id: String, close: () -> Unit) {
    var pct by remember { mutableStateOf<Double?>(null) }; var fix by remember { mutableStateOf<Double?>(null) }; var on by remember { mutableStateOf<Boolean?>(null) }
    val args = buildMap<String, Any?> { put("id", id); pct?.let { put("feePct", it) }; fix?.let { put("feeFix", it) } }
    Load<PlatEdit>("platform", args) { m -> val shell = LocalShell.current; Sheet("${m.it?.plat?.name ?: "平台"}的手續費", close, stay = pct != null || fix != null || on != null, foot = {
        val shut = LocalClose.current; Btn("取消", Kind.GHOST, Modifier.weight(1f), wide = true, run = shut)
        Btn("存起來", Kind.INK, Modifier.weight(1f), wide = true) { val it = m.it; shut(); if (it != null) shell.scope.launch { shell.ask<Heard>("setPlat", argsOf("id" to id, "feePct" to it.feePct, "feeFix" to it.feeFix, "on" to (on ?: it.plat.on)))?.let { s -> shell.say(s.text) } } }
    }) {
        val it = m.it ?: return@Sheet; val sold = on ?: it.plat.on
        val line = Ink.copy(alpha = 0.12f)
        H(12) { PlatDot(it.plat, 44.dp); V(0, Modifier.weight(1f)) { T(it.plat.name, tName.bold); T("在這個平台賣的商品，售價會把手續費補回去。", tNote, Ink3) } }
        Column {
            FeeLine("成交手續費", "每筆收售價的幾 %") { NumStep(it.feePct, 0.5, 60.0, "${short(it.feePct)}%", "成交手續費") { v -> pct = v } }; Hair(line)
            FeeLine("固定費用", "每筆固定再收多少") { NumStep(it.feeFix, 5.0, 500.0, nt(it.feeFix.toInt()), "固定費用") { v -> fix = v } }; Hair(line)
            FeeLine("我有在這個平台賣", "關掉就不會算它的售價和文案") { Flip("我有在${it.plat.name}賣", sold) { v -> on = v; v } }
        }
        T(it.text, tNote); NoteBox("手續費是你自己的數字。平台調整費率時要回來改，售價才會對。", "info", shell.theme["lemon"].soft, bold = false)
    } }
}
/** 左邊名稱和說明、右邊一個可以調的 */
@Composable fun FeeLine(title: String, text: String, dim: Color = Ink3, pad: Dp = 10.dp, least: Dp = 67.dp, gap: Int = 8, v: @Composable () -> Unit) = H(gap, Modifier.fillMaxWidth().heightIn(min = least).padding(vertical = pad)) { V(0, Modifier.weight(1f)) { T(title, tName.bold); T(text, tNote, dim) }; v() }
/** 12、12.5：沒有小數的就不寫 .0 */
fun short(v: Double): String { val r = (v * 100).roundToInt() / 100.0; return if (r == r.toLong().toDouble()) "${r.toLong()}" else "$r" }

/** 一個數字的加減：手續費、運費、每個至少賺。按著不放會一直跳。wide＝中間的數字最少留多寬 */
@Composable fun NumStep(value: Double, step: Double, max: Double, text: String, label: String, min: Double = 0.0, back: Color = Shelf, on: Boolean = true, wide: Dp = 60.dp, change: (Double) -> Unit) {
    Tick(value); fun set(v: Double) { val n = (v.coerceIn(min, max) * 100).roundToInt() / 100.0; if (n != value) change(n) }
    @Composable fun side(icon: String, on: Boolean, say: String, by: Double) = Box(Modifier.size(44.dp).holds(on) { set(value + by) }.press(on, deep = 0.9f) { set(value + by) }.semantics { contentDescription = "$label$say" }, Alignment.Center) { Ico(icon, 18, if (on) Ink else Ink.copy(alpha = 0.3f)) }
    Row(Modifier.height(44.dp).background(back, CircleShape).semantics { stateDescription = text }, verticalAlignment = Alignment.CenterVertically) { side("minus", on && value > min, "減少", -step); Box(Modifier.widthIn(min = wide), Alignment.Center) { T(text, fat(19), mod = Modifier.digits(19), max = 1) }; side("plus", on && value < max, "增加", step) }
}

// ---------- 我的公式 ----------

/** 選一個進貨價試算；每個公式一列；最下面是貨源 × 平台對照表（點貨源換公式、點平台改手續費） */
@Composable fun FormulasView() {
    val shell = LocalShell.current; var cost by remember { mutableIntStateOf(300) }; var panel by remember { mutableStateOf<Pair<String, String>?>(null) }
    Opens { val at = it.substringBefore(":"); if (at == "plat" || at == "source") panel = at to it.substringAfter(":") }
    Load<Formulas>("formulas", argsOf("cost" to cost)) { m -> Paged("我的公式", "pink", top = { T("售價＝貨源的公式＋平台手續費", tName.loose(1.6), Ink3, Modifier.padding(top = 6.dp)) }) {
        Part("試算看看", sub = "換一個進貨價，下面的數字會一起變", mod = Modifier.tuck(10.dp, 0.dp)) {
            Seg(m.costs.map { SegOne("$it", nt(it)) }, "${m.at}") { cost = it.toIntOrNull() ?: 300 }
            Column(Modifier.fillMaxWidth().round(Shelf, 10).padding(horizontal = 18.dp, vertical = 8.dp)) {
                for (l in m.lines) H(12, Modifier.fillMaxWidth().heightIn(min = 40.dp).semantics(mergeDescendants = true) {}) { T(l.k, tName, Ink2, Modifier.weight(1f)); T(l.v, tName.bold.even, max = 1) }
                Hair(Hair2, Modifier.padding(top = 6.dp))
                H(12, Modifier.fillMaxWidth().heightIn(min = 73.dp).semantics(mergeDescendants = true) {}) { T("售價", ming(17), mod = Modifier.weight(1f)); Price(m.price, 40, 14) }
                m.plat?.let { p -> Hair(Hair2); H(12, Modifier.fillMaxWidth().padding(vertical = 14.dp).semantics(mergeDescendants = true) {}) { V(4, Modifier.weight(1f)) { T(p.title, tName.bold); T(p.text, tNote, Ink2) }; Price(p.price, 24) } }
            }
        }
        Part(m.title, sub = m.sub) {
            Column { Hair(); for (r in m.rows) key(r.id) { H(14, Modifier.fillMaxWidth().press { shell.go("formula", argsOf("id" to r.id)) }.heightIn(min = 91.dp).padding(vertical = 14.dp).semantics(mergeDescendants = true) {}) {
                OpBox(r.op); V(4, Modifier.weight(1f)) { T(r.name, ming(17), max = 1); T(r.text, tNote, Ink2); T(r.used, tTiny.semi, Ink2) }; V(6, align = Alignment.End) { Price(r.price, 24, 11); GainChip(r.gain) }
            }; Hair() } }
            Btn("新增一個公式", icon = "plus", wide = true) { shell.go("formula", argsOf("id" to "new")) }
        }
        Part("每個平台賣多少", sub = "點左邊的貨源換公式，點上面的平台改手續費") {
            val t = m.table; if (t != null) FeeTable(t, { panel = "source" to it }) { panel = "plat" to it } else NoteBox("你還沒打開任何平台。點下面的平台把它打開，就會出現對照表。", "alert", shell.theme["lemon"].soft, bold = false)
            T("手續費是你自己的數字，平台調整費率時記得回來改。", tNote, Ink2)
            if (m.off.isNotEmpty()) V(1) { T("還沒打開的平台", tName.bold); Flow(6.dp, 0.dp) { for (p in m.off) Chip(p.name, icon = "plus") { panel = "plat" to p.id } } }
        }
    } }
    panel?.let { (at, id) -> if (at == "source") PickSheet(source = id, cost = cost) { panel = null } else PlatSheet(id) { panel = null } }
}
/** 貨源 × 平台：四個平台以內一個畫面放得下，再多就左右滑（左邊那一欄不動） */
@Composable private fun FeeTable(t: Formulas.Table, source: (String) -> Unit, plat: (String) -> Unit) { val lead = 76.dp; val tall = 63.dp; val head = 87.dp; val many = t.plats.size > 4
    Row(if (many) Modifier.padding(end = 0.dp) else Modifier) {
        Column(Modifier.width(lead)) {
            Box(Modifier.height(head).fillMaxWidth().padding(bottom = 8.dp), Alignment.BottomStart) { T("售價 NT$", tTiny, Ink2) }; Hair()
            for (r in t.rows) { Column(Modifier.height(tall).fillMaxWidth().press { source(r.id) }.clearAndSetSemantics { contentDescription = "${r.name}套「${r.formula}」，點了換公式"; role = Role.Button; onClick { source(r.id); true } }, Arrangement.Center) { T(r.name, tNote.bold.loose(1.4), max = 1, shrink = 0.8f); Thin(r.formula, tTiny.loose(1.5), color = Ink2) }; Hair() }
        }
        Column(Modifier.weight(1f).then(if (many) Modifier.horizontalScroll(rememberScrollState()) else Modifier)) { val wide = if (many) 74.dp * t.plats.size else null
            @Composable fun line(high: Dp, cell: @Composable (Int, Modifier) -> Unit) { Row((if (wide != null) Modifier.width(wide) else Modifier.fillMaxWidth()).height(high)) { t.plats.indices.forEach { cell(it, Modifier.weight(1f).fillMaxHeight()) } }; Hair(mod = if (wide != null) Modifier.width(wide) else Modifier) }
            line(head) { i, mod -> val p = t.plats[i]
                Column(mod.press { plat(p.id) }.padding(bottom = 8.dp).clearAndSetSemantics { contentDescription = "${p.name}，${p.fee}，點了改手續費"; role = Role.Button; onClick { plat(p.id); true } }, Arrangement.spacedBy(2.dp, Alignment.Bottom), Alignment.CenterHorizontally) {
                    PlatDot(p.plat, 32.dp); Spacer(Modifier.height(2.dp)); T(p.name, tTiny.bold, max = 1, shrink = 0.75f); T(p.fee, if (p.paid) tTiny.bold else tTiny, if (p.paid) Ink else Ink2, if (p.paid) Modifier.background(LocalShell.current.theme["lemon"].soft, CircleShape).padding(horizontal = 7.dp) else Modifier, max = 1, shrink = 0.75f)
                }
            }
            for (r in t.rows) line(tall) { i, mod -> val c = r.cells[i]
                Column(mod.clearAndSetSemantics { contentDescription = "${r.name}在${t.plats[i].name}賣 NT$${c.price}，${c.gain}" }, Arrangement.spacedBy(7.dp, Alignment.CenterVertically), Alignment.CenterHorizontally) { T(c.price, fat(20), mod = Modifier.slot(15.2f), max = 1, shrink = 0.7f); H(2) { val ink = if (c.bad) StampRed else Ink2; if (c.warn) Ico("alert", 12, ink); T(c.gain, (if (c.bad) tTiny.bold else tTiny).even, ink, max = 1, shrink = 0.8f) } }
            }
        }
    }
}

// ---------- 改公式 ----------

/** 編輯公式：取名字 → 選算法 → 調數字 → 尾數怎麼收。結果那一列黏在最上面，每動一下就重算給你看；按「儲存公式」才真的存 */
@Composable fun FormulaView(id: String) {
    val shell = LocalShell.current; val page = rememberPage(); val focus = remember { FocusRequester() }; val scope = rememberCoroutineScope()
    var name by remember { mutableStateOf<String?>(null) }; var mode by remember { mutableStateOf("") }; var value by remember { mutableStateOf<Double?>(null) }; var round by remember { mutableStateOf("") }; var least by remember { mutableStateOf<Double?>(null) }
    var vals by remember { mutableStateOf<Map<String, Double>>(emptyMap()) }; var bad by remember { mutableStateOf<Pair<String, String>?>(null) }; var drop by remember { mutableStateOf<Sure?>(null) }
    val args = buildMap<String, Any?> { put("id", id); put("mode", mode); put("round", round); put("vals", vals); name?.let { put("name", it) }; value?.let { put("value", it) }; least?.let { put("minProfit", it) } }
    Load<FormulaEdit>("formula", args) { m -> val it = m.it; if (it == null) return@Load Trouble("找不到這個公式\n可能已經刪掉了。回去看看現在有哪些公式。", "calc", "看我的公式") { shell.back() }
        fun save() { scope.launch { val s = shell.ask<Saved>("saveFormula", argsOf("id" to id, "name" to it.name, "mode" to it.mode, "value" to it.value, "round" to it.round, "minProfit" to it.minProfit)) ?: return@launch
            if (s.ok) { shell.back(); shell.say(s.text) } else { bad = s.field to s.text; page.jump(s.field); if (s.field == "name") { delay(420); focus.requestFocus() } } } }
        val title = if (it.isNew) "新增公式" else "編輯公式"
        Framed(title, "pink", state = page, under = 18.dp, bar = { LiveBar(it) }, float = true, dock = { FloatBar({ T(if (it.isNew) "新的公式" else "改成", tTiny.semi, Ink3); T(it.text, tNote.bold, max = 2, shrink = 0.85f) }) { Btn("儲存公式", Kind.INK, Modifier.widthIn(min = 158.dp), tall = true) { save() } } }, top = {
            T(title, ming(34), mod = Modifier.headline())
            FieldBox("公式名稱", "例：基本款、預購薄利", name ?: it.name, { v -> name = v; if (bad?.first == "name") bad = null }, "最多 12 個字，自己看得懂就好。", bad?.takeIf { b -> b.first == "name" }?.second, max = 12, back = Paper, focus = focus, mod = Modifier.padding(top = 14.dp).spot("name"))
        }) {
            V(16, Modifier.spot("value")) {
                Title("怎麼算"); Tick(it.mode)
                Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), Arrangement.spacedBy(8.dp)) { for (x in it.modes) ModeCard(x, x.id == it.mode, Modifier.weight(1f).fillMaxHeight()) { if (x.id != it.mode) { vals = vals + (it.mode to it.value); mode = x.id; value = null } } }
                Dial(it, bad?.takeIf { b -> b.first == "value" }?.second, Modifier) { v -> value = v; vals = vals + (it.mode to v); if (bad?.first == "value") bad = null }
            }
            Part("尾數怎麼收") {
                Flow(6.dp, 0.dp, Modifier.tuck(5.dp)) { for (r in it.rounds) Chip(r.name, r.id == it.round) { round = r.id } }
                H(9, Modifier.heightIn(min = 30.dp).semantics(mergeDescendants = true) {}) { T("例", tNote); T(it.from, tBody.semi.even.loose(1.55)); Ico("arrow-r", 16, Ink2); Price(it.to, 24) }
                Column { Hair(); FeeLine("每個至少賺", "照算法賺不到這個數就補上，NT$0 是不設定。", Ink2, 0.dp, 0.dp, 12) { NumStep(it.minProfit, 10.0, 500.0, nt(it.minProfit.toInt()), "每個至少賺") { v -> least = v } } }
            }
            Part("算給你看", sub = "拿三個真的商品，照現在的公式算") {
                if (it.tries.isEmpty()) NoteBox("現在沒有可以試算的商品，公式一樣可以先存。", "info", Shelf, bold = false)
                Column { for (t in it.tries) key(t.id) { Hair(); Row(Modifier.fillMaxWidth().padding(vertical = 18.dp).semantics(mergeDescendants = true) {}, Arrangement.spacedBy(16.dp)) {
                    Thumb(t.shot, 84.dp)
                    V(8, Modifier.weight(1f)) {
                        H(6) { GrayTag(t.size, bold = false); T(t.name, tName.bold, mod = Modifier.weight(1f), max = 1) }
                        H(8, Modifier.fillMaxWidth()) { Price(t.price, 28); Spacer(Modifier.weight(1f)); GainChip(t.gain) }
                        val bits = t.text.split("，"); Flow(0.dp, 0.dp) { bits.forEachIndexed { i, x -> T(if (i < bits.size - 1) "$x，" else x, tNote, Ink2) } }          // 要換行就在逗點後面換
                        t.warn?.let { w -> T(w, tNote.bold, StampRed) }
                    }
                } } }
                T("在有手續費的平台賣，會再把手續費補上去，利潤不會被吃掉。", tNote, Ink2)
                if (!it.isNew) V(8, Modifier.fillMaxWidth().padding(top = 4.dp)) {
                    Hair(mod = Modifier.padding(bottom = 8.dp)); it.using?.let { u -> T(u, tNote, Ink2) }; if (it.only) T("至少要留一個公式，所以這個不能刪。", tNote, Ink2)
                    it.drop?.let { d -> DropLink("刪掉這個公式") { drop = d } }
                }
            }
        }
    }
    Asks(drop, danger = true, close = { drop = null }) { shell.scope.launch { shell.ask<Heard>("dropFormula", argsOf("id" to id))?.let { s -> shell.back(); shell.say(s.text, "trash") } } }
}
/** 紅字、垃圾桶：真的要刪掉的那種連結 */
@Composable fun DropLink(text: String, mod: Modifier = Modifier, run: () -> Unit) = CompositionLocalProvider(LocalTint provides StampRed) { IconLink("trash", text, mod, run = run) }
/** 黏在最上面：公式一句話＋一個真的商品算出來的樣子 */
@Composable private fun LiveBar(it: FormulaEdit.It) { val l = it.live; if (l == null) return Box(Modifier.heightIn(min = 60.dp), Alignment.CenterStart) { T(it.text, tName.bold) }
    H(12, Modifier.fillMaxWidth().heightIn(min = 60.dp).semantics(mergeDescendants = true) {}) { Thumb(l.shot, 56.dp); V(4, Modifier.weight(1f)) { T(it.text, tNote.bold, max = 1, shrink = 0.8f); T(l.cost, tTiny.semi, Ink2, max = 1); GainChip(l.gain, mod = Modifier.padding(top = 3.dp)) }; Price(l.price, 30) }
}
/** 三種算法：× ＋ % */
@Composable private fun ModeCard(m: FormulaEdit.Mode, on: Boolean, mod: Modifier, run: () -> Unit) = Box(mod.press(role = Role.RadioButton, run = run).heightIn(min = 116.dp).round(Paper).border(if (on) 2.dp else 1.dp, if (on) Ink else Hair2, RoundedCornerShape(Round.tile)).semantics(mergeDescendants = true) { selected = on }) {
    V(3, Modifier.padding(start = 13.dp, top = 16.dp, end = 8.dp, bottom = 12.dp)) { Box(Modifier.padding(bottom = 9.dp)) { OpMark(m.id) }; T(m.name, tName.bold, max = 1, shrink = 0.8f); T(m.text, tTiny.semi, Ink2) }
    AnimatedVisibility(on, Modifier.align(Alignment.TopEnd).padding(12.dp), enter = scaleIn(slap(), 0.3f) + fadeIn(), exit = scaleOut() + fadeOut()) { Dot("check", 18) }
}
/** 算法的記號：跟價格的數字同一種畫法，一筆粗、一筆細 */
@Composable fun OpMark(mode: String, side: Dp = 22.dp) = if (mode == "margin") Box(Modifier.height(side).clearAndSetSemantics {}, Alignment.Center) { T("%", fat(side.value * 1.3f), mod = Modifier.slot(side.value), max = 1) } else Canvas(Modifier.size(side)) { val s = size.width; val thin = maxOf(1.6.dp.toPx(), s * 0.07f)
    rotate(if (mode == "times") -45f else 0f) { drawRect(Ink, Offset(s * 0.38f, 0f), Size(s * 0.24f, s)); drawRect(Ink, Offset(0f, (s - thin) / 2), Size(s, thin)) }
}
/** 調數字：左減右加，中間大大的數字，下面一條拉桿 */
@Composable private fun Dial(it: FormulaEdit.It, bad: String?, mod: Modifier, set: (Double) -> Unit) {
    val words = when (it.mode) { "times" -> "${short(it.value)} 倍"; "plus" -> nt(it.value.toInt()); else -> "${short(it.value)}%" }; Tick(it.value)
    fun to(v: Double) { val n = (v.coerceIn(it.min, it.max) * 100).roundToInt() / 100.0; if (n != it.value) set(n) }
    @Composable fun side(icon: String, on: Boolean, by: Double, say: String) = Box(Modifier.size(52.dp).alpha(if (on) 1f else 0.35f).holds(on) { to(it.value + by) }.press(on, deep = 0.92f) { to(it.value + by) }.background(Paper, CircleShape).semantics { contentDescription = "${it.label}$say" }, Alignment.Center) { Ico(icon, 22) }
    V(6, mod) {
        T(it.label, tName.bold, mod = Modifier.clearAndSetSemantics {})
        Column(Modifier.fillMaxWidth().round(Shelf, 10).then(if (bad != null) Modifier.border(2.dp, StampRed, RoundedCornerShape(Round.field)) else Modifier).padding(start = 18.dp, end = 18.dp, top = 16.dp, bottom = 14.dp)) {
            Row(Modifier.fillMaxWidth().height(76.dp), verticalAlignment = Alignment.CenterVertically) {
                side("minus", it.value > it.min, -it.step, "減少")
                Row(Modifier.weight(1f).clearAndSetSemantics {}, Arrangement.Center, Alignment.Bottom) { if (it.mode == "plus") Price(it.value.toInt(), 52, 14, gap = 4.dp, keep = true) else { T(short(it.value) + if (it.mode == "margin") "%" else "", fat(52).copy(letterSpacing = (-0.012).em), mod = Modifier.digits(52), max = 1); if (it.mode == "times") T("倍", tBody.bold.sized(17.sp).loose(1), mod = Modifier.padding(start = 6.dp).slot(17f), max = 1) } }
                side("plus", it.value < it.max, it.step, "增加")
            }
            Slide(((it.value - it.min) / it.step).roundToInt(), ((it.max - it.min) / it.step).roundToInt(), it.label, words, full = true, mod = Modifier.padding(top = 6.dp)) { i -> to(it.min + i * it.step) }
            BoxWithConstraints(Modifier.tuck(6.dp, 0.dp).fillMaxWidth().height(28.dp).clearAndSetSemantics {}) { val room = maxWidth - 26.dp          // 刻度的字對準指針的正中間：左右各讓半個指針
                for (v in it.marks) Box(Modifier.offset(x = 13.dp + room * ((v - it.min) / (it.max - it.min)).toFloat() - 24.dp).width(48.dp), Alignment.Center) { T(if (it.mode == "margin") "${short(v)}%" else if (it.mode == "plus") comma(v.toInt()) else short(v), slim(12).loose(1.4), Ink2, max = 1, align = TextAlign.Center) }
            }
        }
        if (bad != null) BadLine(bad) else T(it.say, tNote, Ink2)
    }
}

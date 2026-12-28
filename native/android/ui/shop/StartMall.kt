package tw.zoare.mall

import androidx.compose.animation.*
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import tw.zoare.mall.brain.*

/** 開店三步：取店名 → 選樣子 → 怎麼賣。右上角的小店面跟著變：打字、換樣子，馬上看得到 */
@Composable fun StartView(away: Away?, hold: (Held?) -> Unit, done: (Opened) -> Unit) {
    val shell = LocalShell.current; val scope = rememberCoroutineScope(); val page = rememberPage(); val focus = remember { FocusRequester() }
    var step by remember { mutableIntStateOf(1) }; var name by remember { mutableStateOf("") }; var line by remember { mutableStateOf("") }; var preset by remember { mutableStateOf("") }; var color by remember { mutableStateOf("") }; var formula by remember { mutableStateOf("") }
    var plats by remember { mutableStateOf<List<String>?>(null) }; var bad by remember { mutableStateOf<String?>(null) }; var none by remember { mutableStateOf(false) }; var busy by remember { mutableStateOf(false) }
    Drafting(name.isNotBlank() || line.isNotBlank()); Opens { if (it.startsWith("step:")) step = it.drop(5).toIntOrNull() ?: 1 }
    fun go(to: Int) { step = to; scope.launch { page.jump("steps") } }
    fun next() { if (name.isBlank()) { bad = "先幫你的商城取個名字"; focus.requestFocus() } else go(2) }
    Load<MallStart>("mallStart", argsOf("name" to name, "preset" to preset, "color" to color, "formula" to formula) + if (plats == null) emptyMap() else argsOf("platforms" to plats)) { m ->
        fun open() {
            if (busy) return
            val on = m.plats.filter { it.on }.map { it.id }; if (on.isEmpty()) { none = true; return }; busy = true
            scope.launch { val (b, why) = shell.attempt<Opened>("openShop", argsOf("name" to name, "lineId" to line, "formula" to m.formula, "platforms" to on, "preset" to preset, "color" to color)); busy = false; if (b != null) done(b) else { shell.say(why ?: "沒有成功，請再試一次。", "alert"); go(1) } }
        }
        Framed("我的商城", "pink", true, start = { Mark0() }, state = page, float = true, dock = { FloatOne { H(8) {
            if (step > 1) Btn("上一步", Kind.GHOST, tall = true, edge = 14.dp) { go(step - 1) }
            Btn(if (step == 1) "下一步：選樣子" else if (step == 2) "下一步：怎麼賣" else "開店", Kind.INK, Modifier.weight(1f), if (step == 3) "store" else null, tall = true, wide = true, busy = busy, tail = if (step < 3) "arrow-r" else null) { if (step == 1) next() else if (step == 2) go(3) else open() }
        } } }, top = {
            HeadRow(m.face) { Nameplate("開一家\n自己的商城"); T(glue("叫過的貨點一下就上架，售價照你的公式算。"), tNote, Ink3) }
        }) {
            V(26, Modifier.fillMaxWidth().tuck(top = 14.dp)) {
                away?.let { a -> Panel0(pad = 16.dp, gap = 12.dp) { Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) { Coin("store", "lemon"); V(4, Modifier.weight(1f)) { T(a.title, tName.bold); T(a.text, tNote, Ink2) } }; BringHere(a.go) } }
                Rail(step, m.steps, tTiny, Track, Ink2, Modifier.spot("steps"))
                AnimatedContent(step, transitionSpec = { (slideInHorizontally(glide()) { it / 3 } + fadeIn()) togetherWith fadeOut() using SizeTransform(false) }, label = "step") { at -> when (at) {
                    1 -> V(20) {
                        FieldBox("店名", "例：小美選物", name, { name = it; bad = null }, "最多 ${m.max.name} 個字，之後可以改。", bad, max = m.max.name, focus = focus, done = { next() })
                        FieldBox("LINE ID（可以先不填）", "例：@mei123", line, { line = it }, "客人私訊、喊單用，會自動放進開團文案。", max = m.max.line, keys = KeyboardType.Ascii)
                    }
                    2 -> LookStep(name, preset, color, m.colors, { preset = it; color = "" }) { color = it }
                    else -> Selling(m, none, { formula = it }) { id -> val on = m.plats.filter { it.on }.map { it.id }; none = false; plats = if (id in on) on - id else on + id }
                } }
                m.kept?.let { k -> NoteLine("bag", "lemon", k.title, k.text, k.held?.let { h -> { hold(h) } }) }
                if (m.demo && step == 1) EyeLink("先看示範商城（虛構的店）", Modifier.padding(top = 26.dp)) { shell.run("demoMall") }
            }
        }
    }
}
/** 一段的標題＋一句說明 */
@Composable fun Lead(title: String, text: String, size: Int = 23, hot: Boolean = false) = V(4) { Title(title, size); T(text, if (hot) tNote.bold else tNote, if (hot) StampRed else Ink2) }

/** 怎麼賣：公式、平台，下面馬上試算一款 */
@Composable private fun Selling(m: MallStart, none: Boolean, pick: (String) -> Unit, flip: (String) -> Unit) = V(20) {
    Lead("售價怎麼算？", "先選一個公式。之後每種貨源、每個商品都能再改。"); Tick(m.formula)
    V(8) { for (f in m.formulas) FormulaRow(f.op, f.name, f.text, f.id == m.formula) { pick(f.id) } }
    m.sample?.let { x -> Panel0(pad = 18.dp) { H(16) { Pic(x.shot, 88.dp, mod = Modifier.size(88.dp)); V(8, Modifier.weight(1f)) { T("試算：${x.name}", tNote, max = 2); Price(x.price, 36); Flow(8.dp, 4.dp, middle = true) { GainChip(x.gain, back = Paper); T(x.cost, tTiny.semi, Ink2, max = 1) } } } } }
    V(12, Modifier.padding(top = 16.dp)) {
        Lead("在哪些平台賣？", if (none) "至少選一個平台" else "可以多選。有手續費的，售價會自動補回去。", 17, none)
        Even(2, 10.dp) { for (p in m.plats) key(p.id) { PlatPick(p) { flip(p.id) } } }
    }
}
/** 選一個樣子，再挑顏色。每一格都是真的店面縮小 */
@Composable private fun LookStep(name: String, preset: String, color: String, colors: List<Theme.Choice>, style: (String) -> Unit, tint: (String) -> Unit) = V(20) {
    Lead("你的店要長什麼樣子？", "左右滑，點一個喜歡的。開店後還能改招牌、封面、排法。")
    Load<Looks>("looks", argsOf("from" to "new", "name" to name, "preset" to preset, "color" to color)) { l -> V(48) {
        LookRow(l, style); V(12) { Title("換成自己的顏色", 17); ColorPick(cells(colors), l.color, pick = tint) }
    } }
}

/** 公式的一列：左邊「×1.4」、中間名字和說明 */
@Composable fun FormulaRow(op: String, name: String, text: String, on: Boolean, run: () -> Unit) = H(if (slimmer) 9 else 12, Modifier.fillMaxWidth().press(role = Role.RadioButton, run = run).ringed(on).heightIn(min = 70.dp).padding(horizontal = 14.dp, vertical = 13.dp).semantics(mergeDescendants = true) { selected = on }) {
    OpBox(op); V(2, Modifier.weight(1f)) { T(name, tName.bold); T(text, tTiny.semi, Ink2) }; Box(Modifier.size(18.dp)) { if (on) Dot("check", 18) }
}
/** 選了有黑框，沒選是淡淡的框 */
@Composable fun Modifier.ringed(on: Boolean) = round(Paper, 6).border(if (on) 2.dp else 1.dp, if (on) Ink else Hair2, RoundedCornerShape(Round.tile))
/** 右邊的小圓點：選了是黑底打勾 */
@Composable fun Pip(on: Boolean, size: Int = 20) = Box(Modifier.size(size.dp).clearAndSetSemantics {}, Alignment.Center) { if (on) Dot("check", size) else Box(Modifier.fillMaxSize().border(1.5.dp, Hair2, androidx.compose.foundation.shape.CircleShape)) }
/** 平台的一格：記號、名字、手續費，選了有黑框和勾 */
@Composable fun PlatPick(p: Plat, run: () -> Unit) = H(9, Modifier.fillMaxWidth().press(role = Role.Checkbox, run = run).heightIn(min = 60.dp).ringed(p.on).padding(horizontal = 10.dp, vertical = 8.dp).semantics(mergeDescendants = true) { selected = p.on }) {
    PlatDot(p, 24.dp); V(0, Modifier.weight(1f)) { T(p.name, tName.bold, max = 1, shrink = 0.8f); T(p.fee, tTiny.semi, Ink2, max = 1) }; Pip(p.on)
}
/** 方方的勾選格 */
@Composable fun TickBox(on: Boolean) = Box(Modifier.size(20.dp).round(if (on) Ink else Paper, 6).border(if (on) 0.dp else 1.8.dp, if (on) Ink else Hair2, RoundedCornerShape(6.dp)).clearAndSetSemantics {}, Alignment.Center) { if (on) Ico("check", 14, Paper, bold = true) }

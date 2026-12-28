package tw.zoare.mall

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.layout.FirstBaseline
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** 客人在店裡能按的。沒給就是一張縮圖，不能按 */
class ShopTaps(val find: MutableState<String>, val open: (Goods) -> Unit, val buy: (Goods) -> Unit, val ask: (Goods) -> Unit, val copyLine: () -> Unit, val report: () -> Unit, val cat: (String) -> Unit)
fun Modifier.tap(taps: ShopTaps?, on: Boolean = true, run: ShopTaps.() -> Unit) = if (taps == null) this else press(on) { taps.run() }

/** 店裡的一款商品，排法五種：BIG 主打｜SIDE 封面旁邊的小款｜TWO 兩欄｜ONE 大圖｜LIST 清單。封面那一款在 StoreHead.kt 自己排 */
enum class Lay { BIG, SIDE, TWO, ONE, LIST }
/** i＝第幾款（雜誌的底色輪流、小誌的相片歪的方向）；wide＝選物店主打單數的第一款放一整排；even＝一排裡每一張一樣高；tiny＝縮圖 */
@Composable fun StoreCard(g: Goods, kind: Lay, word: Store.Word, sk: Skin, w: Dp, i: Int = 0, wide: Boolean = false, even: Boolean = false, tiny: Boolean = false, taps: ShopTaps? = null, mod: Modifier = Modifier) {
    val round = sk.of("cute", "menu"); val framed = sk.id == "market"; val mini = sk.id == "mini"
    if (kind == Lay.LIST) Box(mod.width(w)) {          // 左邊照片、右邊字，按鈕在最右邊
        val side = if (sk.id == "menu") 66.dp else 96.dp; if (sk.id != "menu") Rule(sk, if (framed) 2.dp else 1.5.dp)
        H(12, Modifier.padding(vertical = if (sk.id == "menu") 12.dp else 14.dp)) {
            H(14, Modifier.weight(1f).tap(taps) { open(g) }) { StorePhoto(g, sk, side, if (sk.id == "mag") side * 1.25f else side, i, small = true, tiny = tiny); Words(g, kind, sk, wide, Modifier.weight(1f)) }
            StoreBuy(g, word, sk, kind, taps = taps, mod = if (round) Modifier else Modifier.width(74.dp))
        }
    } else if (kind == Lay.BIG && framed) V(10, mod.width(w).padding(10.dp)) {          // 特賣傳單的主打：一款一格，左照片右大字，下面一整條按鈕
        val left = (w - 20.dp) * 0.46f
        Row(Modifier.fillMaxWidth().tap(taps) { open(g) }, Arrangement.spacedBy(12.dp)) { StorePhoto(g, sk, left, left, i, out = 4.dp, tiny = tiny); Words(g, kind, sk, wide, Modifier.weight(1f).padding(top = 8.dp)) }
        StoreBuy(g, word, sk, kind, taps = taps, mod = Modifier.fillMaxWidth())
    } else {          // 上面照片、下面字
        val edge = if (framed) 10.dp else 0.dp; val inner = w - edge * 2; val tall = inner / if (sk.id == "mag") 0.8f else if (wide) 1.4f else if (kind == Lay.ONE) 1.25f else 1f
        Box(mod.width(w).padding(edge)) {
            Column(if (even) Modifier.fillMaxHeight() else Modifier) {
                Column(Modifier.fillMaxWidth().then(if (even) Modifier.weight(1f) else Modifier).tap(taps) { open(g) }) { StorePhoto(g, sk, inner, tall, i, tiny = tiny); Words(g, kind, sk, wide, Modifier.padding(top = if (mini) 12.dp else 8.dp)) }
                if (!round) StoreBuy(g, word, sk, kind, taps = taps, mod = Modifier.fillMaxWidth().padding(top = if (mini) 12.dp else 10.dp))
            }
            if (round) { val cute = sk.id == "cute"; StoreBuy(g, word, sk, kind, taps = taps, mod = Modifier.align(Alignment.TopEnd).offset(if (cute) 3.dp else 0.dp, tall - stickerSize(g, sk, kind) + if (cute) 7.dp else 0.dp)) }
        }
    }
}

/** 最後兩個字黏在一起：換行的時候不會剩一個字自己一行 */
internal fun tied(s: String) = if (s.length > 2 && s.last().code > 0x2e80) s.dropLast(1) + "\u2060" + s.last() else s
/** 品名、價格、什麼時候到、喊了幾件。小誌和雜誌把價格放最前面 */
@Composable private fun Words(g: Goods, kind: Lay, sk: Skin, wide: Boolean, mod: Modifier) {
    val framed = sk.id == "market"; val mini = sk.id == "mini"; val cute = sk.id == "cute"; val menu = sk.id == "menu"; val mag = sk.id == "mag"; val big = kind == Lay.BIG; val one = kind == Lay.ONE; val list = kind == Lay.LIST
    @Composable fun name() { val size = if (one) 18 else if (mag) 17 else if (menu) 18 else if (framed) (if (big) 17 else 14) else if (cute) (if (kind == Lay.SIDE) 13 else 15) else if (wide) 16 else 14
        T(g.name, if (mag) cut("ming", size) else sk.word(size, if (framed) FontWeight.Black else FontWeight.Medium, if (menu) 0 else 2), sk.ink) }
    @Composable fun price(m: Modifier = Modifier) { val size = if (framed) (if (big) (if (g.long) 60 else 82) else if (one) 86 else if (list) 40 else if (g.long) 42 else 52) else if (mini) (if (one || list) 32 else 26) else if (one) 64 else if (list || (kind == Lay.SIDE && cute)) 32 else 38
        StorePrice(g.price, size, fat = mini, ink = if (framed) sk.c2W else sk.ink, mod = m) }
    @Composable fun whenIt() = T(buildAnnotatedString { if (list || mini) withStyle(SpanStyle(sk.ink, fontWeight = FontWeight.Bold)) { append(g.from + "・") }; append(tied(g.`when`)) }, if (cute) cut("round", 12, 1.5) else plain(12, FontWeight.Medium, 1.5).copy(letterSpacing = (-0.15).sp), if (mini) sk.ink2 else sk.ink)          // 清單、選物店的照片上不放來源，改寫在字裡
    @Composable fun said() { if (g.said.isNotEmpty()) SaidLine(g, sk) }
    if (menu && list) V(3, mod) { Across({ name() }, { Dotted(sk.line, Modifier.fillMaxWidth()) }, { price() }); whenIt(); said() }
    else V(if (mini) 6 else 4, mod) {
        if (mag || (cute && !list)) { price(); name() } else { name(); price(if (framed && big) Modifier.padding(vertical = 6.dp) else Modifier) }
        if (!(cute && kind == Lay.SIDE)) { whenIt(); said() }
    }
}
/** 品名 …… 價錢：品名先排，點點填滿中間；三個站在同一條線上 */
@Composable private fun Across(name: @Composable () -> Unit, dots: @Composable () -> Unit, price: @Composable () -> Unit) = Layout({ Box { name() }; Box { dots() }; Box { price() } }, Modifier.fillMaxWidth()) { m, c ->
    val gap = 8.dp.roundToPx(); val p = m[2].measure(Constraints()); val n = m[0].measure(Constraints(maxWidth = maxOf(0, c.maxWidth - p.width - gap * 2 - 16.dp.roundToPx()))); val d = m[1].measure(Constraints.fixedWidth(maxOf(0, c.maxWidth - p.width - n.width - gap * 2)))
    val base = maxOf(n[FirstBaseline], p.height); layout(c.maxWidth, maxOf(base - n[FirstBaseline] + n.height, base)) { n.place(0, base - n[FirstBaseline]); d.place(n.width + gap, base - d.height); p.place(c.maxWidth - p.width, base - p.height) }
}
/** 已喊 2 件（小誌、黑板前面畫正字） */
@Composable fun SaidLine(g: Goods, sk: Skin, size: Number = 12, side: Dp = 20.dp, mod: Modifier = Modifier) = H(6, mod) { if (sk.of("cute", "menu")) TallyMark(g.marks, side, sk.ink); T(g.said, if (sk.id == "cute") cut("round", size) else plain(size), sk.ink, max = 1) }

/** 商品照：去了背的沿著邊剪下來貼上去（小誌、黑板）或放在色塊裡；沒去背的像一張相片。上面寫從哪裡來、剩幾件。
 *  small＝清單裡的小圖：不放來源；out＝來源那一條往外凸多少；panel＝商品介紹那張大的 */
@Composable fun StorePhoto(g: Goods, sk: Skin, w: Dp, h: Dp, i: Int = 0, small: Boolean = false, out: Dp = 0.dp, panel: Boolean = false, tiny: Boolean = false, mod: Modifier = Modifier) {
    val mini = sk.id == "mini"; val menu = sk.id == "menu"; val big = maxOf(w, h)
    val back = when (sk.id) { "mag" -> if (panel) Color.Transparent else if (small || !(i % 4 == 1 || i % 4 == 2)) sk.c else sk.pale; "market" -> sk.pale; "mini" -> Skin.MIST; else -> Color.Transparent }
    Box(mod.size(w, h).then(if (mini) Modifier.clip(RoundedCornerShape(if (small) 16.dp else 20.dp)) else Modifier).background(back).clearAndSetSemantics {}) {
        Box(Modifier.fillMaxSize().faded(g.out), Alignment.Center) {
            if (g.shot.cut) { val k = if (panel) 0.04f else when (sk.id) { "mag" -> 0.09f; "market" -> 0.05f; "mini" -> 0.12f; else -> 0f }
                Box(Modifier.fillMaxSize().padding(w * k, h * k)) { val e = g.edge; if (e != null) CutEdge(e, Modifier.fillMaxSize()); Pic(g.shot, big, shadow = sk.id == "mag" && !tiny, mod = Modifier.fillMaxSize()) }
            } else if (sk.id == "cute") Box(Modifier.size(w * if (g.wear) 0.74f else 0.9f, h * if (g.wear) 0.96f else 0.9f).rotate(if (i % 2 == 0) -2f else 1.6f).lifted().background(Paper).padding(6.dp)) { Pic(g.shot, big, shadow = false, mod = Modifier.fillMaxSize()) }          // 一張洗出來的相片，貼得有一點歪
            else if (menu) Box(Modifier.fillMaxSize().background(Skin.CREAM).padding(4.dp)) { Pic(g.shot, big, shadow = false, mod = Modifier.fillMaxSize()) }
            else if (mini) Pic(g.shot, big, shadow = false, wash = Shelf, mod = Modifier.fillMaxSize().background(if (panel) Ink.copy(alpha = 0.055f) else Shelf), curve = if (small) 16.dp else 20.dp)
            else Pic(g.shot, big, shadow = false, mod = Modifier.fillMaxSize())
        }
        if (!small && !mini) StoreTag(g.from, if (menu) Skin.CREAM else Ink, if (menu) Ink else Paper, Modifier.offset(-out, -out))
        if (g.few.isNotEmpty() && !panel) {          // 商品介紹裡，剩幾件寫在下面的字裡
            if (mini) T(g.few, plain(12, FontWeight.SemiBold), Ink, Modifier.align(Alignment.BottomStart).padding(if (small) 5.dp else 10.dp).background(Paper.copy(alpha = 0.92f), CircleShape).padding(horizontal = 8.dp).row(20.dp), max = 1)
            else StoreTag(g.few, if (g.out) Paper else sk.pop, Ink, Modifier.align(Alignment.BottomStart).then(if (small && menu) Modifier.offset((-4).dp, 4.dp) else Modifier))
        }
    }
}
/** 照片上的一小條字 */
@Composable fun StoreTag(text: String, fill: Color, ink: Color, mod: Modifier = Modifier) = T(text, plain(12), ink, mod.background(fill).padding(horizontal = 6.dp).row(20.dp), max = 1)

// ---------- 喊 +1、問補貨、休息中 ----------
fun stickerSize(g: Goods, sk: Skin, kind: Lay, star: Boolean = false): Dp = if (star) 92.dp else if (sk.id == "menu") (if (g.act == "ask") 50.dp else 48.dp) else if (kind == Lay.SIDE) 46.dp else 54.dp
/** 小誌和黑板是貼在照片上的圓貼紙，其他是一條按鈕。star＝封面那一款 */
@Composable fun StoreBuy(g: Goods, word: Store.Word, sk: Skin, kind: Lay, star: Boolean = false, taps: ShopTaps? = null, mod: Modifier = Modifier) {
    val ask = g.act == "ask"; val shut = g.act == "shut"; val label = if (ask) "問補貨" else if (shut) "休息中" else word.name
    val hit = mod.tap(taps, !shut) { if (ask) ask(g) else buy(g) }.semantics { contentDescription = if (shut) "休息中" else "$label：${g.name}" }
    if (sk.of("cute", "menu")) {
        val d = stickerSize(g, sk, kind, star); val menu = sk.id == "menu"; val ink = if (shut) Skin.OFFINK else if (menu) (if (ask) sk.ink else sk.chalk) else Ink
        val fill = if (shut) Skin.OFF else if (menu) (if (kind == Lay.LIST) Color.Transparent else sk.board) else if (star) sk.pop else Paper
        Box(hit.size(d).then(if (menu) Modifier else Modifier.lifted(CircleShape, 0.32f)).background(fill, CircleShape).then(if (menu && !shut) Modifier.border(if (ask) 1.5.dp else 2.dp, if (ask) sk.line else sk.chalk, CircleShape) else Modifier), Alignment.Center) {
            if (g.act == "buy" && word.id == "plus") PlusOne(d * 0.62f, ink)
            else T(if (ask) "補貨？" else if (shut) "休息\n中" else word.short, cut("round", if (ask) (if (star) 20 else if (menu) 13 else 14) else if (shut) 13 else if (star) 27 else 17), ink, Modifier.clearAndSetSemantics {}, align = TextAlign.Center)
        }
        return
    }
    val list = kind == Lay.LIST; val big = kind == Lay.BIG && sk.id == "market"; val mini = sk.id == "mini"
    if (sk.id == "mag" && !star && !shut) return Row(hit.heightIn(min = 44.dp).lineTop(Ink), if (list) Arrangement.Center else Arrangement.SpaceBetween, Alignment.CenterVertically) { T(label, plain(if (list) 14 else 15), Ink, Modifier.clearAndSetSemantics {}, max = 1); if (!list) Ico("arrow-r", 15, Ink, bold = true) }
    val shape = if (mini) RoundedCornerShape(14.dp) else RectangleShape; val ink = if (shut) Skin.OFFINK else if (ask) (if (star) sk.cInk else sk.ink) else if (mini) Ink else if (star) sk.c else sk.fillInk
    val fill = if (shut) (if (mini) Skin.MIST else Skin.OFF) else if (ask) Color.Transparent else if (mini) sk.pale else if (star) sk.cInk else sk.fill
    Box(hit.heightIn(min = if (star || big) 50.dp else 44.dp).widthIn(min = if (star) 104.dp else 0.dp).background(fill, shape).then(if (ask) Modifier.border(if (mini) 1.dp else 1.5.dp, if (mini) Hair2 else if (star) sk.cInk else sk.ink, shape) else Modifier).padding(horizontal = if (list) 4.dp else 12.dp), Alignment.Center) {
        T(label, plain(if (list || mini) 14 else if (big) 17 else 15, if (mini) (if (ask) FontWeight.Medium else FontWeight.Bold) else FontWeight.ExtraBold), ink, Modifier.clearAndSetSemantics {}, max = 1)
    }
}

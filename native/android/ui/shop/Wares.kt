package tw.zoare.mall

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.snapping.SnapPosition
import androidx.compose.foundation.gestures.snapping.rememberSnapFlingBehavior
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.*
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp

// 商品卡（老闆 12/27 看過的樣子）：女裝是直的照片、細字；批發是方的、代購是寬的。尺寸跟網頁版 app/css/home.css 的 .hm-dr、.hm-it 一樣

/** 小一點的手機：字、間隔都收一點 */
val slimmer: Boolean @Composable @ReadOnlyComposable get() = LocalRoom.current < 375.dp
/** 女裝的細明體，不管現在在哪一區都是（首頁的女裝那一段、別頁的推薦） */
@Composable @ReadOnlyComposable fun thin(size: Number) = cutOf("thin", size).copy(letterSpacing = 0.03.em)
@Composable @ReadOnlyComposable fun play(size: Number) = cutOf("play", size)
/** 小字的行高照字的大小算 */
private fun line(size: Number, tall: Number) = tNote.medium.sized(size.toFloat().sp).copy(lineHeight = tall.toFloat().sp)

/** 顏色的小圓點。c 有兩個色碼的（上半身、袖子不同色）一邊一半 */
@Composable fun ClothDot(c: String, size: Dp = 12.dp, mod: Modifier = Modifier) = Canvas(mod.size(size)) {
    val two = c.split(" ").map(::hex); val r = this.size.minDimension / 2; val ring = 0.75.dp.toPx()
    if (two.size < 2) drawCircle(two[0], r) else clipPath(Path().apply { addOval(androidx.compose.ui.geometry.Rect(Offset.Zero, this@Canvas.size)) }) { drawRect(two[0], size = Size(r, r * 2)); drawRect(two[1], Offset(r, 0f), Size(r, r * 2)) }
    drawCircle(Color.Black.copy(alpha = 0.22f), r - ring / 2, style = Stroke(ring))
}
/** 品名：換行換在詞中間；旁白、找字用完整的名字 */
@Composable private fun Named0(c: Card, style: androidx.compose.ui.text.TextStyle, color: Color, mod: Modifier = Modifier, least: Dp = 0.dp) = T(c.nice, style, color, mod.heightIn(min = least).clearAndSetSemantics { contentDescription = c.name }, max = 2)

/** 價格一行：NT$ 小小的、數字、VIP 價。字放很大的時候 VIP 價換到下一行 */
@Composable fun CostLine(cost: Cost, thin: Boolean, size: Float, mod: Modifier = Modifier, what: String? = null, color: Color = hex("#211a16")) {
    val small = slimmer; val loose = LocalDensity.current.fontScale > 1.12f; val n = cost.n
    val say = if (n == null) cost.words ?: "" else (what?.let { "$it " } ?: "") + nt(n) + (cost.vip?.let { "，VIP 價 ${nt(it)}" } ?: "")
    // 高度寫死：對齊底線的一排字，先估的高度會比真的矮一點，卡片最下面那行字就會被切掉
    val tall = with(LocalDensity.current) { (if (thin) 27.sp else 21.sp).toDp() }
    @Composable fun money(at: Modifier) = if (!thin) Row(at) {
        val big = if (small) size - 1 else size                                 // 代購：「含代買 NT$ 460」寫成平平的一行；其他的 NT$ 貼在數字左上角
        if (what == null) Yen(n ?: 0, big, 12, false, color, Modifier.alignByBaseline()) else { T(what, line(13, 20).semi, color, Modifier.alignByBaseline().padding(end = 5.dp), max = 1); T("NT$", slim(13), Soft, Modifier.alignByBaseline().padding(end = 3.dp), max = 1); T(comma(n ?: 0), cutOf("fat", big).copy(letterSpacing = (-0.012).em), color, Modifier.alignByBaseline().offset(y = 1.5.dp), max = 1) }
    } else Row(at.height(tall)) {
        if (what != null) T(what, line(13, 20).semi, color, Modifier.alignByBaseline().padding(end = 5.dp), max = 1)
        T("NT$", line(11.5, 18).medium, color, Modifier.alignByBaseline().padding(end = 2.dp), max = 1)
        T(comma(n ?: 0), cutOf("play", if (small) size - 1 else size), color, Modifier.alignByBaseline(), max = 1)
    }
    @Composable fun vip(at: Modifier) { cost.vip?.let { T("VIP ${nt(it)}", line(if (small) 12 else 12.5, 18).medium.even, Bark, at, max = 1, shrink = 0.85f) } }
    Box(mod.heightIn(min = tall).clearAndSetSemantics { contentDescription = say }, Alignment.CenterStart) {
        if (n == null) T(cost.words ?: "", if (thin) thin(16) else cutOf("song", 17), if (thin) Bark else color, max = 1)
        else if (loose) Column { money(Modifier); vip(Modifier) } else Row(if (thin) Modifier else Modifier.height(tall), horizontalArrangement = Arrangement.spacedBy(if (small) 6.dp else 8.dp)) { money(Modifier.alignByBaseline()); vip(Modifier.alignByBaseline()) }
    }
}

/** 女裝的一件：照片整張放（直的）、品名、價格、顏色和尺寸。mini＝橫著滑的小張 */
@Composable fun DressCard(c: Card, spot: String, mod: Modifier = Modifier, mini: Boolean = false) = CardLink(c, spot, mod) {
    Column(if (mini) Modifier.fillMaxWidth() else Modifier.fillMaxSize()) {
        Box(Modifier.fillMaxWidth().aspectRatio(0.75f).background(Cloth).zoomFrom("$spot/${c.id}")) { Pic(c.shot, 200.dp, mod = Modifier.fillMaxSize(), miss = Miss.CARD); if (c.fav) FavDot(Modifier.align(Alignment.TopEnd)) }
        Column(Modifier.fillMaxWidth().then(if (mini) Modifier else Modifier.weight(1f)).padding(horizontal = 2.dp)) {
            if (mini) Named0(c, thin(14.5).copy(lineHeight = 22.sp), hex("#2b231f"), Modifier.padding(top = 12.dp), least = 44.dp)
            else { Named0(c, thin(15.5).copy(lineHeight = 23.sp), hex("#2b231f"), Modifier.padding(top = 12.dp)); Spacer(Modifier.weight(1f)) }
            CostLine(c.price, true, 21f, Modifier.padding(top = 5.dp))
            H(9, Modifier.padding(top = 6.dp).heightIn(min = 18.dp)) {
                if (c.dots.isNotEmpty()) H(5) { for (d in c.dots) ClothDot(d) }
                if (c.more > 0) T(if (c.dots.isEmpty()) "${c.more} 色" else "＋${c.more} 色", line(12.5, 18), Dusk, max = 1)
                if (c.size != null) T(c.size, line(12.5, 18), Dusk, Modifier.weight(1f, false), max = 1)
            }
        }
    }
}
/** 收藏過的：照片角落一顆小小的心 */
@Composable private fun FavDot(mod: Modifier) = Ico("heart", 15, Ink, mod.padding(10.dp).semantics { contentDescription = "已收藏" }, fill = true)

/** 商品圖的格子：去背的放在淡淡的底上，有背景的照片整張放、不裁 */
@Composable private fun WareTile(c: Card, spot: String, wide: Boolean, mod: Modifier) = Box(mod.aspectRatio(if (wide) 4f / 3f else 1f).clip(RoundedCornerShape(4.dp)).background(Shelf).then(if (c.gone) Modifier.alpha(0.55f) else Modifier).zoomFrom("$spot/${c.id}")) {
    Pic(c.shot, 190.dp, wash = Shelf, mod = Modifier.fillMaxSize().then(if (c.shot.cut) Modifier.padding(15.dp) else Modifier)); if (c.fav) FavDot(Modifier.align(Alignment.TopEnd))
}
@Composable private fun ColumnScope.WareText(c: Card) {
    c.time?.let { WhenLine(it, line(13, 19).semi.even, if (c.gone) Soft else Late, Modifier.padding(bottom = 2.dp)) }
    val lean = c.badge.t.isEmpty(); Named0(c, line(15, 22).semi, hex("#241712"), least = if (lean) 0.dp else 44.dp); if (lean) Spacer(Modifier.weight(1f))
    if (c.line == "daigou" && c.price.n != null) { CostLine(c.price, false, 22f, Modifier.padding(top = 7.dp), c.what, if (c.price.fee != null) FeeBlue else hex("#241e1a")); c.say?.let { T(it, line(13, 20), Soft, Modifier.padding(top = 1.dp)) } }
    else {
        CostLine(c.price, false, 22f, Modifier.padding(top = 7.dp))
        if (c.line != "daigou" && !lean) Row(Modifier.padding(top = 3.dp)) { val s = line(13, 19).medium; T(c.badge.t + if (c.meta != null || c.end != null) "・" else "", s, Soft, max = 1); if (c.end != null) Countdown(c.end, "剩 ", s.semi, Late) else if (c.meta != null) T(c.meta, s, Soft, max = 2) }
        if (c.line != "daigou" && c.size != null) T(c.size, line(13, 19).medium, Soft, max = 1)
    }
}
/** 照字面寫，或是會跳的倒數 */
@Composable fun WhenLine(t: Card.Time, style: androidx.compose.ui.text.TextStyle, color: Color, mod: Modifier = Modifier) { val end = t.at; if (end == null) T(t.text ?: "", style, color, mod, max = 1) else { val s = leftText(end, ticking(), t.lead ?: ""); T(if (s == "已結單") t.done ?: s else s + (t.tail ?: ""), style, color, mod, max = 1) } }
@Composable private fun GoodCard(c: Card, spot: String, mod: Modifier) = CardLink(c, spot, mod) { Column(Modifier.fillMaxSize()) { WareTile(c, spot, c.line == "daigou", Modifier.fillMaxWidth()); Column(Modifier.fillMaxWidth().weight(1f).padding(top = 11.dp)) { WareText(c) } } }
/** 單數的最後一個：自己佔一整排，圖在左、字在右，旁邊不要空一塊 */
@Composable private fun LoneCard(c: Card, spot: String) = CardLink(c, spot, Modifier.fillMaxWidth()) { Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(16.dp), Alignment.CenterVertically) { WareTile(c, spot, c.line == "daigou", Modifier.weight(1f)); Column(Modifier.weight(1f)) { WareText(c) } } }

/** 兩個一排：同一排的價格對齊。side＝左右留多少（外面已經留了就給 0）；come＝第幾個怎麼浮上來（首頁往下滑的時候） */
@Composable fun WareRow(two: List<Card>, spot: String, side: Dp = if (two[0].line == "women") (if (slimmer) 10.dp else 14.dp) else if (slimmer) 16.dp else Side, come: ((Int) -> Modifier)? = null) {
    val women = two[0].line == "women"; val small = slimmer; if (!women && two.size == 1) return Box(Modifier.padding(horizontal = side).then(come?.invoke(0) ?: Modifier)) { LoneCard(two[0], spot) }
    Row(Modifier.fillMaxWidth().padding(horizontal = side).height(IntrinsicSize.Max), Arrangement.spacedBy(if (women) (if (small) 8.dp else 10.dp) else if (small) 10.dp else 12.dp)) {
        two.forEachIndexed { i, c -> val at = Modifier.weight(1f).fillMaxHeight().then(come?.invoke(i) ?: Modifier); if (women) DressCard(c, spot, at) else GoodCard(c, spot, at) }
        if (two.size == 1) Spacer(Modifier.weight(1f))
    }
}
/** 就幾個的一段 */
@Composable fun WareGrid(cards: List<Card>, spot: String, side: Dp = 0.dp) = V(32) { for (two in cards.chunked(2)) key(two[0].id) { WareRow(two, spot, side) } }

/** 橫著滑的小張：圖、品名、價格、從哪裡出貨。批發 140 寬，代購 172（寬的圖），女裝 148 */
@Composable private fun MiniCard(c: Card, spot: String) { val wide = c.line == "daigou"
    if (c.line == "women") return DressCard(c, spot, Modifier.width(148.dp), true)
    CardLink(c, spot, Modifier.width(if (wide) 172.dp else 140.dp)) { Column {
        WareTile(c, spot, wide, Modifier.fillMaxWidth())
        Named0(c, line(13.5, 20).semi, hex("#241712"), Modifier.padding(top = 11.dp), 40.dp)
        if (wide && c.price.n != null) { CostLine(c.price, false, 22f, Modifier.padding(top = 7.dp), c.what, if (c.price.fee != null) FeeBlue else hex("#241e1a")); c.say?.let { T(it, line(13, 20), Soft, Modifier.padding(top = 1.dp)) } }
        else { val n = c.price.n; if (n != null) Yen(n, if (slimmer) 20 else 21, 12, false, hex("#211a16"), Modifier.padding(top = 7.dp)) else CostLine(c.price, false, 21f, Modifier.padding(top = 7.dp)); if (!wide) T(c.badge.t, line(13, 19).medium, Soft, Modifier.padding(top = 3.dp), max = 1) }
    } }
}
/** 橫著滑的一排（收藏、同系列的、其他代購）：滑到哪都停在一張的開頭 */
@Composable fun CardShelf(cards: List<Card>, spot: String) { val at = rememberLazyListState()
    LazyRow(Modifier.fillMaxWidth().bleed(), at, PaddingValues(horizontal = Side), horizontalArrangement = Arrangement.spacedBy(12.dp), flingBehavior = rememberSnapFlingBehavior(at, SnapPosition.Start)) { items(cards, { it.id }) { MiniCard(it, spot) } }
}

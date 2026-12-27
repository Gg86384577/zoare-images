package tw.zoare.mall

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.snapping.rememberSnapFlingBehavior
import androidx.compose.foundation.gestures.snapping.SnapPosition
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.layout
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import tw.zoare.mall.brain.argsOf

/** 比外面那一圈留白再寬：橫著滑的一排要一路滿到螢幕邊 */
fun Modifier.bleed(side: Dp = Side) = layout { m, c -> val e = side.roundToPx(); val p = m.measure(c.copy(minWidth = c.maxWidth + e * 2, maxWidth = c.maxWidth + e * 2)); layout(c.maxWidth, p.height) { p.place(-e, 0) } }

/** logo 一定用圖檔，不重打 */
@Composable fun Logo(width: Dp = 104.dp, mod: Modifier = Modifier) { val pics = LocalPics.current; val im = produceState(pics.ready(LOGO, 720)) { if (value == null) value = pics.load(LOGO, 720) }.value; Box(mod.width(width).then(if (im != null) Modifier.aspectRatio(im.width / im.height.toFloat()) else Modifier.height(width * 0.4f)).semantics { contentDescription = "ZOARÉ"; role = Role.Image }) { if (im != null) Image(im, null, Modifier.fillMaxSize(), contentScale = ContentScale.Fit, filterQuality = FilterQuality.High) } }
private const val LOGO = "media/logo-cat.png"

/** 價格那一塊：有標價的寫數字，沒有的寫字 */
@Composable fun CostView(cost: Cost, size: Number = 30, mod: Modifier = Modifier) { if (cost.n != null) Price(cost.n, size, cost.vip, fee = cost.fee, mod = mod) else Box(mod.heightIn(min = size.toFloat().dp), Alignment.CenterStart) { T(cost.words ?: "", ming(size.toFloat() * 0.62)) } }
/** 第二行：幾個起，或倒數 */
@Composable fun MetaView(meta: String?, end: Double?, mod: Modifier = Modifier) { if (end != null) Countdown(end, color = Ink2, mod = mod) else if (meta != null) T(meta, tTiny, Ink2, mod, max = 1, shrink = 0.85f) }

/** 開商品頁。長按有選單：收藏、看這個系列。spot＝在畫面上的哪一段（同一個商品可能出現在好幾段，動態才不會認錯） */
@Composable fun CardLink(card: Card, spot: String, mod: Modifier = Modifier, content: @Composable () -> Unit) {
    val shell = LocalShell.current; var menu by remember { mutableStateOf(false) }
    Box(mod.press(long = { menu = true }) { shell.go(card.route, argsOf("id" to card.id), "$spot/${card.id}") }) { content() }
    if (menu) Sheet(card.name, { menu = false }) {
        val close = LocalClose.current
        V { MenuRow(if (card.fav) "取消收藏" else "收藏", "heart", card.fav) { close(); shell.run("fav", argsOf("id" to card.id)) }; MenuRow("看這個系列", "grid") { close(); shell.toTab("browse", argsOf("q" to card.series, "line" to card.line)) } }
    }
}
/** 選單裡的一列 */
@Composable fun MenuRow(text: String, icon: String, fill: Boolean = false, color: Color = Ink, run: () -> Unit) = Column { Hair(); H(12, Modifier.fillMaxWidth().press(run = run).heightIn(min = 54.dp)) { Ico(icon, 20, color, fill = fill); T(text, tBody.medium, color) } }

/** 兩欄用的商品卡 */
@Composable fun CardView(card: Card, spot: String, mod: Modifier = Modifier) = CardLink(card, spot, mod) {
    Column(Modifier.fillMaxWidth()) {
        Box {
            Tile(card.shot, tall = card.line == "women", mod = Modifier.fillMaxWidth().zoomFrom("$spot/${card.id}"))
            if (card.fav) Ico("heart", 15, mod = Modifier.align(Alignment.TopEnd).padding(10.dp), fill = true)
            if (card.size != null) SizeMark(card.size, Modifier.align(Alignment.BottomStart).padding(8.dp))
        }
        CostView(card.price, mod = Modifier.padding(top = 10.dp))
        T(card.name, tWord, mod = Modifier.padding(top = 3.dp), max = 2)
        H(7, Modifier.padding(top = 7.dp)) { Badge(card.badge); MetaView(card.meta, card.end) }
    }
}
/** 照片角落的小標：高 12 cm、S–XL */
@Composable fun SizeMark(text: String, mod: Modifier = Modifier) = T(text, slim(12), mod = mod.background(Paper.copy(alpha = 0.9f), CircleShape).padding(horizontal = 8.dp, vertical = 4.dp), max = 1)

/** 兩欄。清單很長的頁用：看得到的才排 */
fun LazyListScope.cardGrid(cards: List<Card>, spot: String, side: Dp = Side, top: Dp = 0.dp) = items(cards.chunked(2), { "$spot/${it[0].id}" }, { "cards" }) { two -> Column(Modifier.padding(horizontal = side).padding(top = if (two === cards) top else 0.dp, bottom = 26.dp)) { TwoCards(two, spot) } }
@Composable private fun TwoCards(two: List<Card>, spot: String) = Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(14.dp)) { for (c in two) CardView(c, spot, Modifier.weight(1f)); if (two.size == 1) Spacer(Modifier.weight(1f)) }
/** 兩欄（就幾個的） */
@Composable fun CardGrid(cards: List<Card>, spot: String) = V(26) { for (two in cards.chunked(2)) key(two[0].id) { TwoCards(two, spot) } }

/** 橫著滑的一排小卡：滑到邊邊的會淡一點、小一點 */
@Composable fun CardShelf(cards: List<Card>, spot: String) {
    val at = rememberLazyListState()
    LazyRow(Modifier.fillMaxWidth().bleed(), at, PaddingValues(horizontal = Side), horizontalArrangement = Arrangement.spacedBy(12.dp), flingBehavior = rememberSnapFlingBehavior(at, SnapPosition.Start)) {
        itemsIndexed(cards, { _, c -> c.id }) { i, c ->
            CardLink(c, spot, Modifier.width(138.dp).graphicsLayer { val info = at.layoutInfo; val me = info.visibleItemsInfo.firstOrNull { it.index == i }; val t = if (me == null) 1f else minOf(1f, (info.viewportEndOffset - me.offset) / me.size.toFloat(), (me.offset + me.size - info.viewportStartOffset) / me.size.toFloat()).coerceIn(0f, 1f); alpha = 0.6f + 0.4f * t; scaleX = 0.94f + 0.06f * t; scaleY = scaleX }) {
                Column { Tile(c.shot, 138.dp, 12.dp, mod = Modifier.fillMaxWidth().zoomFrom("$spot/${c.id}")); CostView(c.price, 24, Modifier.padding(top = 8.dp)); T(c.name, tNote, mod = Modifier.padding(top = 2.dp), max = 2); Badge(c.badge, Modifier.padding(top = 7.dp)) }
            }
        }
    }
}
/** 一排小圖：找 IP、分類 */
@Composable fun CatRail(cats: List<Home.Cat>, pick: (String) -> Unit) = LazyRow(Modifier.fillMaxWidth().bleed(), contentPadding = PaddingValues(horizontal = Side), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
    items(cats, { it.id }) { c -> Column(Modifier.width(76.dp).press { pick(c.id) }, Arrangement.spacedBy(7.dp), Alignment.CenterHorizontally) { Tile(c.shot, 74.dp, 7.dp, 18.dp, mod = Modifier.fillMaxWidth()); T(c.name, tNote.medium, max = 1) } }
}

/** 三區：IP批發｜女裝批發｜各國代購。選到的那一個跟下面那塊顏色連在一起，像資料夾的標籤。
 *  joined：true＝跟下面的色塊連在一起；false＝黏在最上面時，是一顆膠囊 */
@Composable fun LineTabs(lines: List<LineTab>, at: String, joined: Boolean = true, mod: Modifier = Modifier, pick: (String) -> Unit) {
    val theme = LocalShell.current.theme; val i = lines.indexOfFirst { it.id == at }.coerceAtLeast(0); val x by animateFloatAsState(i.toFloat(), glide(), label = "tab"); val fill by animateColorAs(theme[lines.getOrNull(i)?.pg ?: "cover"].soft); Tick(at)
    Row(mod.fillMaxWidth().drawBehind { val w = size.width / lines.size.coerceAtLeast(1); if (joined) translate(x * w) { drawPath(folder(w, size.height, 14.dp.toPx(), 16.dp.toPx()), fill) } else { val g = 2.dp.toPx(); drawRoundRect(fill, Offset(x * w + g, g), Size(w - g * 2, size.height - g * 2), CornerRadius(15.dp.toPx())) } }) {
        for (l in lines) Box(Modifier.weight(1f).heightIn(min = 48.dp).press(role = Role.Tab) { pick(l.id) }.semantics { selected = l.id == at }.padding(horizontal = 4.dp), Alignment.Center) { T(l.name, ming(18), if (l.id == at) Ink else Ink2, max = 1, shrink = 0.7f) }
    }
}
/** 資料夾標籤：上面兩個圓角，下面往外彎出去接色塊 */
private fun folder(w: Float, h: Float, foot: Float, round: Float) = Path().apply {
    moveTo(-foot, h); quadraticTo(0f, h, 0f, h - foot); lineTo(0f, round); quadraticTo(0f, 0f, round, 0f)
    lineTo(w - round, 0f); quadraticTo(w, 0f, w, round); lineTo(w, h - foot); quadraticTo(w, h, w + foot, h); close()
}
/** 一塊顏色的橫幅：左邊字、右邊商品 */
@Composable fun Banner(page: String, shot: Shot, run: () -> Unit, content: @Composable ColumnScope.() -> Unit) = H(8, Modifier.fillMaxWidth().press(run = run).background(LocalShell.current.theme[page].soft, RoundedCornerShape(Round.sheet)).padding(20.dp)) { V(6, Modifier.weight(1f), content = content); Pic(shot, 170.dp, mod = Modifier.size(128.dp, 150.dp)) }
/** 下面兩個圓角的整塊顏色（每一區最上面那一塊） */
@Composable fun CoverBlock0(page: String, mod: Modifier = Modifier, content: @Composable BoxScope.() -> Unit) = Box(mod.fillMaxWidth().background(LocalShell.current.theme[page].soft, RoundedCornerShape(bottomStart = 28.dp, bottomEnd = 28.dp)), content = content)

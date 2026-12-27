package tw.zoare.mall

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.snapping.rememberSnapFlingBehavior
import androidx.compose.foundation.gestures.snapping.SnapPosition
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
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
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import tw.zoare.mall.brain.argsOf

/** 比外面那一圈留白再寬：橫著滑的一排要一路滿到螢幕邊 */
fun Modifier.bleed(side: Dp = Side) = layout { m, c -> val e = side.roundToPx(); val p = m.measure(c.copy(minWidth = c.maxWidth + e * 2, maxWidth = c.maxWidth + e * 2)); layout(c.maxWidth, p.height) { p.place(-e, 0) } }

/** logo 一定用圖檔，不重打 */
@Composable fun Logo(width: Dp = 104.dp, mod: Modifier = Modifier) { val pics = LocalPics.current; val im = produceState(pics.ready(LOGO, 720)) { if (value == null) value = pics.load(LOGO, 720) }.value; Box(mod.width(width).then(if (im != null) Modifier.aspectRatio(im.width / im.height.toFloat()) else Modifier.height(width * 0.4f)).semantics { contentDescription = "ZOARÉ"; role = Role.Image }) { if (im != null) Image(im, null, Modifier.fillMaxSize(), contentScale = ContentScale.Fit, filterQuality = FilterQuality.High) } }
const val LOGO = "media/logo-cat.png"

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
        V { MenuRow(if (card.fav) "取消收藏" else "收藏", "heart", card.fav) { close(); shell.run("fav", argsOf("id" to card.id)) }; if (card.series.isNotEmpty()) MenuRow("看這個系列", "grid") { close(); shell.toTab("browse", argsOf("q" to card.series, "line" to card.line)) } }
    }
}
/** 選單裡的一列 */
@Composable fun MenuRow(text: String, icon: String, fill: Boolean = false, color: Color = Ink, run: () -> Unit) = Column { Hair(); H(12, Modifier.fillMaxWidth().press(run = run).heightIn(min = 54.dp)) { Ico(icon, 20, color, fill = fill); T(text, tBody.medium, color) } }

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

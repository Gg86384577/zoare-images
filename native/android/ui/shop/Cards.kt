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
/** 分頁第一頁左上角的那一個：跟下面的字對齊同一條邊（最上面那一條自己已經留了 8） */
@Composable fun RootLogo() = Logo(104.5.dp, Modifier.padding(start = 12.dp))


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


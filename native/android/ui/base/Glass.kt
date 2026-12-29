package tw.zoare.mall

import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.layer.GraphicsLayer
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.graphics.shadow.Shadow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.dp

// 玻璃：先把後面那一層整個記下來，再把蓋住的那一塊模糊、鋪一層白、描一條亮邊。
// 安卓 12 以上才能模糊；比較舊的手機看到的是比較不透明的白，字一樣清楚。

/** 玻璃後面的東西 */
class Behind(val layer: GraphicsLayer) { var at = Offset.Zero }
val LocalBehind = compositionLocalOf<Behind?> { null }
@Composable fun rememberBehind(): Behind { val l = rememberGraphicsLayer(); return remember(l) { Behind(l) } }
/** 這一塊會被玻璃透出來 */
fun Modifier.behind(b: Behind) = onGloballyPositioned { b.at = it.positionInRoot() }.drawWithContent { b.layer.record { this@drawWithContent.drawContent() }; drawLayer(b.layer) }
/** 手機能不能模糊（安卓 12 以上） */
var canBlur by mutableStateOf(true)

/** 一片玻璃，跟網頁版的 .vellum 同一片：後面的東西模糊、顏色鮮一點，鋪一層白（milk＝鋪多白），上緣一條亮邊、外圈一條細線、影子往下落。lift＝浮起來多高：8 以下是首頁搜尋列那種淡一點的（裡面一圈亮邊），0 沒有影子 */
fun Modifier.glass(shape: Shape, milk: Float = 0.68f, lift: Dp = 14.dp, tint: Color = Paper): Modifier = composed {
    val back = LocalBehind.current; val blur = with(LocalDensity.current) { 22.dp.toPx() }; val soft = rememberGraphicsLayer(); var at by remember { mutableStateOf(Offset.Zero) }
    val clear = back != null && canBlur; val low = lift <= 8.dp
    val base = when { lift <= 0.dp -> this; low -> dropShadow(shape, Shadow(14.dp, FAINT, offset = DpOffset(0.dp, 5.dp))); else -> dropShadow(shape, Shadow(29.dp, DROP0, spread = (-12).dp, offset = DpOffset(0.dp, 14.dp))) }
    base.then(if (clear) Modifier.onGloballyPositioned { at = it.positionInRoot() } else Modifier).drawWithCache {
        val px = 1.dp.toPx(); val line = Path().apply { addOutline(shape.createOutline(size, layoutDirection, this@drawWithCache)) }
        val lip = if (low) null else Path().apply { op(line, Path().apply { addPath(line, Offset(0f, px)) }, PathOperation.Difference) }
        onDrawBehind {
            if (!low) drawPath(line, Ink.copy(alpha = 0.12f), style = Stroke(px))      // 外圈的細線：裡面那半條等一下會被蓋住
            clipPath(line) {
                drawRect(Paper)
                if (clear) { soft.renderEffect = BlurEffect(blur, blur, TileMode.Clamp); soft.colorFilter = VIVID; soft.record { translate(back.at.x - at.x, back.at.y - at.y) { drawLayer(back.layer) } }; drawLayer(soft) }
                drawRect(tint.copy(alpha = if (clear) milk else 0.94f))
                if (low && lift > 0.dp) drawPath(line, Paper.copy(alpha = 0.6f), style = Stroke(px * 2))
            }
            if (lip != null) drawPath(lip, Paper.copy(alpha = 0.95f))
        }
    }
}
private val FAINT = Color(0x172D1E14); private val DROP0 = Color(0x4714110F); private val VIVID by lazy { ColorFilter.colorMatrix(ColorMatrix().apply { setToSaturation(1.5f) }) }

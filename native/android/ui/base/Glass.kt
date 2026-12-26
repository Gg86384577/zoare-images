package tw.zoare.mall

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.layer.GraphicsLayer
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Dp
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

/** 一片玻璃。milk＝鋪多白（字要在上面的就白一點）；lift＝浮起來多高 */
fun Modifier.glass(shape: Shape, milk: Float = 0.62f, lift: Dp = 10.dp, tint: Color = Paper): Modifier = composed {
    val back = LocalBehind.current; val blur = with(LocalDensity.current) { 22.dp.toPx() }; val soft = rememberGraphicsLayer(); var at by remember { mutableStateOf(Offset.Zero) }
    val base = if (lift > 0.dp) shadow(lift, shape, ambientColor = Ink.copy(alpha = 0.22f), spotColor = Ink.copy(alpha = 0.22f)) else this
    if (back == null || !canBlur) base.background(tint.copy(alpha = 0.94f), shape).border(0.7.dp, Paper.copy(alpha = 0.6f), shape)
    else base.onGloballyPositioned { at = it.positionInRoot() }.drawBehind {
        val line = Path().apply { addOutline(shape.createOutline(size, layoutDirection, this@drawBehind)) }
        soft.renderEffect = BlurEffect(blur, blur, TileMode.Clamp)
        soft.record { translate(back.at.x - at.x, back.at.y - at.y) { drawLayer(back.layer) } }
        clipPath(line) { drawRect(Paper); drawLayer(soft); drawRect(Brush.verticalGradient(listOf(tint.copy(alpha = minOf(1f, milk + 0.1f)), tint.copy(alpha = milk)))) }
        // 上緣亮、下緣淡淡一條：看得出是一片玻璃
        drawPath(line, Brush.verticalGradient(listOf(Color.White.copy(alpha = 0.95f), Color.White.copy(alpha = 0.25f), Ink.copy(alpha = 0.06f))), style = androidx.compose.ui.graphics.drawscope.Stroke(1.2.dp.toPx()))
    }
}

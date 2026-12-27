package tw.zoare.mall

import androidx.compose.runtime.*
import androidx.compose.runtime.tooling.CompositionData
import androidx.compose.runtime.tooling.CompositionGroup
import androidx.compose.runtime.tooling.LocalInspectionTables
import androidx.compose.ui.layout.LayoutInfo
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextStyle
import java.util.Locale

// 每一行字、每一塊底色在哪裡、多大、用什麼字：畫圖的時候加 -Dmap=1，會多存一份「名字.txt」，拿來跟定案的網頁一行一行對

/** 包在外面，才查得到裡面排了什麼 */
@Composable internal fun Ruled(tables: MutableSet<CompositionData>, content: @Composable () -> Unit) = CompositionLocalProvider(LocalInspectionTables provides tables) { currentComposer.collectParameterInformation(); tables.add(currentComposer.compositionData); content() }

private fun field(o: Any, name: String): Any? = try { o.javaClass.declaredFields.first { it.name == name || it.name.startsWith("$name-") }.let { it.isAccessible = true; it.get(o) } } catch (_: Exception) { null }
private val CUTS = listOf("song", "thin", "fat", "play", "slim", "ming", "tall", "hei", "kai", "retro", "round")
private fun f(n: Float) = String.format(Locale.US, "%.1f", n).removeSuffix(".0")
private fun ink(c: androidx.compose.ui.graphics.Color) = if (c == androidx.compose.ui.graphics.Color.Unspecified) "" else String.format(Locale.US, "#%02x%02x%02x", (c.red * 255 + .5f).toInt(), (c.green * 255 + .5f).toInt(), (c.blue * 255 + .5f).toInt()) + if (c.alpha < 0.995f) "@${f(c.alpha * 10).toFloat() / 10}" else ""

/** y 從狀態列下面算起（跟網頁一樣），一行一個：x y 寬×高 「字」 大小/行高/粗細/哪一種字 顏色 */
internal fun measure(tables: Set<CompositionData>, k: Float, top: Float): List<String> {
    val seen = HashSet<Any>(); val out = ArrayList<Triple<Float, Float, String>>()
    fun node(n: LayoutInfo) {
        if (!n.isAttached || !n.isPlaced || !seen.add(n)) return
        for (m in n.getModifierInfo()) {
            val e = m.modifier; val c = m.coordinates; val p = c.positionInRoot(); val x = p.x / k; val y = p.y / k - top; val at = "x${f(x)} y${f(y)} ${f(c.size.width / k)}×${f(c.size.height / k)}"
            val kind = e.javaClass.simpleName
            if (kind.startsWith("Text") && kind.endsWith("Element")) {
                val s = field(e, "text"); val words = bare((s as? AnnotatedString)?.text ?: s.toString()).replace('\n', '|'); val how = field(e, "style") as? TextStyle ?: continue
                out += Triple(y, x, "$at 「$words」 ${f(how.fontSize.value)}/${if (how.lineHeight.isSp) f(how.lineHeight.value) else if (how.lineHeight.isEm) f(how.lineHeight.value * how.fontSize.value) else "-"}/${how.fontWeight?.weight ?: 400}/${CUTS.firstOrNull { Fonts[it] === how.fontFamily } ?: ""} ${ink(how.color)}")
            } else if (kind == "BackgroundElement") {
                val raw = field(e, "color") as? Long; val col = raw?.let { androidx.compose.ui.graphics.Color(it.toULong()) }; val shape = field(e, "shape").toString().substringAfterLast('.').take(60)
                out += Triple(y, x - .01f, "  $at 底${col?.let(::ink) ?: "圖"} ${if ("Rectangle" in shape && "Corner" !in shape) "" else shape}")
            } else if (kind == "PainterElement") out += Triple(y, x, "  $at 圖")
        }
    }
    fun walk(gs: Iterable<CompositionGroup>) { for (g in gs) { (g.node as? LayoutInfo)?.let(::node); walk(g.compositionGroups) } }
    for (t in tables.toList()) walk(t.compositionGroups)
    return out.sortedWith(compareBy({ it.first }, { it.second })).map { it.third }
}

package tw.zoare.mall

import androidx.compose.animation.core.spring
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.intl.LocaleList
import androidx.compose.ui.text.style.LineHeightStyle
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import kotlin.math.PI
import kotlin.math.abs
import kotlinx.serialization.Serializable

/** "#ef3f23"；看不懂就是黑色 */
fun hex(s: String): Color = Color(0xFF000000 or (s.removePrefix("#").takeIf { it.length == 6 }?.toLongOrNull(16) ?: 0x14110F))

// 固定的顏色，跟網頁版 app/css/tokens.css、iPhone 版 Theme.swift 同一套
val Ink = hex("#14110f"); val Paper = Color.White
val Ink2 = hex("#55504b"); val Ink3 = hex("#3a3531")
val Shelf = hex("#f4f4f3"); val Shelf2 = hex("#e7e7e5")
val Hair = hex("#e4e2df"); val Hair2 = hex("#cfccc8"); val Track = hex("#e9e8e6")
val Waiting = hex("#8b8782"); val StampRed = hex("#d4220e"); val LineGreen = hex("#06c755")

/** 一頁的顏色：soft 整塊底色（淡的）、vivid 小地方用的原色、ink 原色上面的字 */
@Immutable data class Sheen(val soft: Color, val vivid: Color, val ink: Color)

/** 客人選的那一套顏色。大腦（app/js/data/palette.js）配好五頁，這裡只是換成畫面用的顏色 */
@Immutable data class Theme(val id: String, val choices: List<Choice>, private val pages: Map<String, Sheen>) {
    @Serializable @Immutable data class Choice(val id: String, val name: String, val bg: String, val ink: String)
    @Serializable data class Raw(val id: String, val choices: List<Choice>, val v: Map<String, String>)
    operator fun get(page: String): Sheen = pages[page] ?: pages["cover"] ?: fallback
    /** 自己選的那個封面色 */
    val cover: Sheen get() = this["cover"]
    companion object {
        private val fallback = Sheen(hex("#ffcec4"), hex("#ef3f23"), Ink)
        /** 大腦還沒開好之前先用沒選過的那一套：番茄紅 */
        val tomato = Theme("tomato", emptyList(), mapOf("cover" to fallback, "alt" to Sheen(hex("#b4ebc0"), hex("#27b35c"), Ink), "lemon" to Sheen(hex("#ffec97"), hex("#ffdc0a"), Ink), "sky" to Sheen(hex("#b0e4ff"), hex("#6ec6f1"), Ink), "pink" to Sheen(hex("#ffcbdd"), hex("#ff94be"), Ink)))
        fun of(r: Raw) = Theme(r.id, r.choices, listOf("cover", "lemon", "sky", "pink", "alt").associateWith { Sheen(hex(r.v["--$it-pg"] ?: "#ffcec4"), hex(r.v["--$it"] ?: "#ef3f23"), hex(r.v["--$it-ink"] ?: "#14110f")) })
    }
}

// ---------- 字 ----------
/** 字型的檔案由外面給（安卓從 app 裡拿，電腦上畫圖時從資料夾拿） */
object Fonts {
    var find: (String) -> FontFamily = { FontFamily.Default }
    private val had = HashMap<String, FontFamily>()
    operator fun get(id: String): FontFamily = had.getOrPut(id) { find(CUTS[id] ?: "ZOHei-Black") }
    private val CUTS = mapOf("ming" to "ZOMing-Black", "retro" to "ZORetro-Regular", "round" to "ZORound-Regular", "kai" to "ZOKai-Bold", "hei" to "ZOHei-Black", "fat" to "ZOFat-Regular", "slim" to "ZOSlim-Bold", "tall" to "ZOTall-Black")
}
/** 正體的字形和標點（手機設英文、簡體的人看到的也一樣） */
private val HANT = LocaleList("zh-Hant-TW")
private val EVEN = LineHeightStyle(LineHeightStyle.Alignment.Center, LineHeightStyle.Trim.None)
private fun style(size: Double, weight: FontWeight = FontWeight.Normal, line: Double = 1.38, family: FontFamily = FontFamily.Default) =
    TextStyle(fontFamily = family, fontSize = size.sp, fontWeight = weight, lineHeight = line.em, lineHeightStyle = EVEN, localeList = HANT)
/** 標題：明體 */
fun ming(size: Number) = style(size.toDouble(), line = 1.24, family = Fonts["ming"])
/** 價格、百分比、倒數：粗胖的雜誌數字 */
fun fat(size: Number) = style(size.toDouble(), line = 1.08, family = Fonts["fat"])
/** NT$、代號、小數字：窄窄的 */
fun slim(size: Number) = style(size.toDouble(), line = 1.2, family = Fonts["slim"])
/** 店面上的字：id 是字型的名字（ming、retro、round、kai、hei、fat、slim、tall） */
fun cutOf(id: String, size: Number) = style(size.toDouble(), line = 1.15, family = Fonts[id])
// 內文用手機本來的字，大小跟 iPhone 版一樣（會跟著手機的文字大小變）
val tBody = style(17.0); val tWord = style(15.0); val tNote = style(13.0); val tTiny = style(12.0)
val TextStyle.bold get() = copy(fontWeight = FontWeight.Bold)
val TextStyle.semi get() = copy(fontWeight = FontWeight.SemiBold)
val TextStyle.medium get() = copy(fontWeight = FontWeight.Medium)
/** 數字一樣寬：倒數的時候不會左右晃 */
val TextStyle.even get() = copy(fontFeatureSettings = "tnum")
fun TextStyle.loose(line: Number) = copy(lineHeight = line.toDouble().em)
fun TextStyle.sized(s: TextUnit) = copy(fontSize = s)

// ---------- 留白、圓角、動態 ----------
val Side = 20.dp                                // 畫面左右
object Round { val badge = 7.dp; val button = 12.dp; val tile = 16.dp; val sheet = 24.dp }

private fun stiff(response: Double) = (2 * PI / response).let { it * it }.toFloat()
/** 到位時彈一下（貼貼紙、數字變了） */
fun <T> slap() = spring<T>(0.62f, stiff(0.36))
fun <T> glide() = spring<T>(0.86f, stiff(0.42))
fun <T> bounce(response: Double, damping: Double) = spring<T>(damping.toFloat(), stiff(response))

/** 1,234 */
fun comma(n: Int): String = (if (n < 0) "-" else "") + abs(n.toLong()).toString().reversed().chunked(3).joinToString(",").reversed()
/** 錢：NT$1,234 */
fun nt(n: Int) = "NT$" + comma(n)
fun two(n: Int) = n.toString().padStart(2, '0')

val LocalShell = staticCompositionLocalOf<Shell> { error("沒有 Shell") }
/** 沒特別寫顏色的字用這個（按鈕裡面會換成按鈕的） */
val LocalTint = compositionLocalOf { Ink }
/** 手機設定把動畫關掉了 */
val LocalStill = staticCompositionLocalOf { false }
/** 這一頁現在看得到嗎（被蓋在下面、在別的分頁的時候：倒數不用跳） */
val LocalSeen = compositionLocalOf { true }
/** 現在在哪一頁上（分頁的第一頁是空的） */
val LocalPlace = compositionLocalOf { "" }

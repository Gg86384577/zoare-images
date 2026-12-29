package tw.zoare.mall

import androidx.compose.animation.core.spring
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.ReadOnlyComposable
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
val Ink2 = hex("#5b5049"); val Ink3 = hex("#3a3531")
val Cream = hex("#fdfbf8")                                                 // 頁面的底：一張米白的紙
val Shelf = hex("#f4f0ea"); val Shelf2 = hex("#eae3da")
val Hair = hex("#e6ded5"); val Hair2 = hex("#d3c9be"); val Track = hex("#ebe3dc")
val Soft = hex("#5b463d"); val Fine = hex("#dccfc6")                        // 說明的小字、很細的線
val Bark = hex("#795438"); val Late = hex("#a43328"); val FeeBlue = hex("#224b68")   // VIP 價、快來不及了、代購費
val Dusk = hex("#6b5f55"); val Cloth = hex("#f1eee9"); val Cup = hex("#f3eee7")                        // 衣服照片的底、加減數量的底
val Waiting = hex("#8b8782"); val StampRed = hex("#d4220e"); val LineGreen = hex("#06c755")

/** 一頁的顏色：soft 最上面那張紙、vivid 小地方用的原色、ink 原色上面的字；text 紙上的字、deep 同一色深的（選到的圓圈）、tint 同一色很淡的底 */
@Immutable data class Sheen(val soft: Color, val vivid: Color, val ink: Color, val text: Color = hex("#241712"), val deep: Color = Ink, val tint: Color = Shelf)

/** 客人選的那一套顏色。大腦（app/js/data/palette.js）配好五頁，這裡只是換成畫面用的顏色 */
@Immutable data class Theme(val id: String, val choices: List<Choice>, private val pages: Map<String, Sheen>) {
    @Serializable @Immutable data class Choice(val id: String, val name: String, val bg: String, val ink: String)
    /** sheets：三區各一張紙（jp、women、daigou） */
    @Serializable data class Raw(val id: String, val choices: List<Choice>, val v: Map<String, String>, val sheets: Map<String, Map<String, String>> = emptyMap())
    operator fun get(page: String): Sheen = pages[page] ?: pages["cover"] ?: fallback
    /** 自己選的那個封面色 */
    val cover: Sheen get() = this["cover"]
    companion object {
        private val fallback = Sheen(hex("#e8cbc2"), hex("#ef3f23"), Ink, hex("#2b130e"), hex("#c43c2b"), hex("#f9efeb"))
        private val ZONES = mapOf("jp" to "cover", "women" to "pink", "daigou" to "sky")
        /** 大腦還沒開好之前先用沒選過的那一套：番茄紅 */
        val tomato = of(Raw("tomato", emptyList(), mapOf("--cover-pg" to "#e8cbc2", "--cover" to "#ef3f23", "--lemon-pg" to "#e8e0b7", "--lemon" to "#ffdc0a", "--sky-pg" to "#c3cfd8", "--sky" to "#6ec6f1", "--pink-pg" to "#e5dbd0", "--pink" to "#ff94be", "--alt-pg" to "#c5d7c8", "--alt" to "#27b35c"),
            mapOf("jp" to mapOf("ink" to "#c43c2b", "tint" to "#f9efeb", "text" to "#2b130e"), "women" to mapOf("ink" to "#8b552f", "tint" to "#f6f0e9", "text" to "#2b1a0e"), "daigou" to mapOf("ink" to "#255a83", "tint" to "#edf2f6", "text" to "#0f1d29"))))
        fun of(r: Raw): Theme {
            val five = listOf("cover", "lemon", "sky", "pink", "alt").associateWith { Sheen(hex(r.v["--$it-pg"] ?: "#e8cbc2"), hex(r.v["--$it"] ?: "#ef3f23"), hex(r.v["--$it-ink"] ?: "#14110f")) }
            val zones = ZONES.mapValues { (z, p) -> val s = r.sheets[z] ?: emptyMap(); val was = five.getValue(p); Sheen(hex(s["paper"] ?: r.v["--$p-pg"] ?: "#e8cbc2"), was.vivid, was.ink, hex(s["text"] ?: "#241712"), hex(s["ink"] ?: "#14110f"), hex(s["tint"] ?: "#f4f0ea")) }
            return Theme(r.id, r.choices, five + zones + ZONES.map { (z, p) -> p to zones.getValue(z) } + ("paper" to Sheen(Paper, Hair2, Ink)))
        }
    }
}

// ---------- 字 ----------
/** 字型的檔案由外面給（安卓從 app 裡拿，電腦上畫圖時從資料夾拿） */
object Fonts {
    var find: (String) -> FontFamily = { FontFamily.Default }
    private val had = HashMap<String, FontFamily>()
    operator fun get(id: String): FontFamily = had.getOrPut(id) { find(CUTS[id] ?: "ZOHei-Black") }
    private val CUTS = mapOf("ming" to "ZOMing-Black", "retro" to "ZORetro-Regular", "round" to "ZORound-Regular", "kai" to "ZOKai-Bold", "hei" to "ZOHei-Black", "fat" to "ZOFat-Regular", "slim" to "ZOSlim-Bold", "tall" to "ZOTall-Black", "song" to "ZOSong-Bold", "thin" to "ZOSong-Medium", "play" to "ZOPlay-Medium")
}
/** 正體的字形和標點（手機設英文、簡體的人看到的也一樣） */
private val HANT = LocaleList("zh-Hant-TW")
private val EVEN = LineHeightStyle(LineHeightStyle.Alignment.Center, LineHeightStyle.Trim.None)
private fun style(size: Double, weight: FontWeight = FontWeight.Normal, line: Double = 1.38, family: FontFamily = FontFamily.Default) =
    TextStyle(fontFamily = family, fontSize = size.sp, fontWeight = weight, lineHeight = line.em, lineHeightStyle = EVEN, localeList = HANT, fontFeatureSettings = if (family === FontFamily.Default) null else "ss20")          // ss20＝標題的逗號、句號用整格寬的（native/tools/fonts.py）
/** 螢幕多寬（平板最寬 560） */
val LocalRoom = compositionLocalOf { 390.dp }
/** 螢幕多高 */
val LocalTall = compositionLocalOf { 844.dp }
/** 女裝那一區：標題、數字都細一點（老闆 12/27：女裝不要又黑又重的字）。購物車、結帳、訂單看的是女裝的時候也一樣 */
val LocalLight = compositionLocalOf { false }
/** 標題：明體。愈大的字行距愈緊，跟網頁版的 .t-title .t-heading .t-h1 .t-display 一樣 */
@Composable @ReadOnlyComposable fun ming(size: Number) = LocalLight.current.let { val s = size.toDouble(); style(s, line = if (s <= 18) 1.4 else if (s <= 21) 1.35 else if (s >= 38) 1.15 else if (s >= 32) 1.25 else 1.3, family = Fonts[if (it) "thin" else "song"]).copy(letterSpacing = (if (it) 0.035 else 0.01).em) }
/** 價格、百分比、倒數：雜誌數字，女裝細的、其他粗的 */
@Composable @ReadOnlyComposable fun fat(size: Number) = style(size.toDouble(), line = 1.12, family = Fonts[if (LocalLight.current) "play" else "fat"])
/** NT$、代號、小數字：窄窄的 */
fun slim(size: Number) = style(size.toDouble(), line = 1.2, family = Fonts["slim"])
/** 店面上的字：id 是字型的名字（ming、retro、round、kai、hei、fat、slim、tall） */
fun cutOf(id: String, size: Number) = style(size.toDouble(), line = 1.15, family = Fonts[id])
// 內文用手機本來的字；大小、粗細、行距跟網頁版 app/css/base.css 的 .t-body .t-name .t-caption .t-micro 一樣（會跟著手機的文字大小變）
val tBody = style(15.0, FontWeight.Medium, 1.6); val tWord = tBody; val tName = style(14.0, FontWeight.Medium, 1.4); val tNote = style(13.0, FontWeight.Medium, 1.45); val tTiny = style(12.0, FontWeight.Medium, 1.4)
/** 打字的格子裡 */
val tType = style(16.0, FontWeight.Medium, 1.4)
val TextStyle.bold get() = copy(fontWeight = FontWeight.Bold)
val TextStyle.semi get() = copy(fontWeight = FontWeight.SemiBold)
val TextStyle.medium get() = copy(fontWeight = FontWeight.Medium)
/** 數字一樣寬：倒數的時候不會左右晃 */
val TextStyle.even get() = copy(fontFeatureSettings = "tnum")
fun TextStyle.loose(line: Number) = copy(lineHeight = line.toDouble().em)
fun TextStyle.sized(s: TextUnit) = copy(fontSize = s)

// ---------- 留白、圓角、動態 ----------
val Side = 20.dp                                // 畫面左右
object Round { val badge = 5.dp; val field = 10.dp; val tile = 6.dp }      // 紙的角是直的，浮起來的玻璃、按鈕才是圓的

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

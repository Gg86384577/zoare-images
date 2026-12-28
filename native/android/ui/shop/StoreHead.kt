package tw.zoare.mall

import androidx.compose.animation.core.*
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Matrix
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.layout
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay

// 店面最上面那一塊：五種樣子各自排

/** 往上疊到前一塊的上面 */
fun Modifier.overlap(up: Dp) = layout { m, c -> val p = m.measure(c); val u = up.roundToPx(); layout(p.width, maxOf(0, p.height - u)) { p.place(0, -u) } }

@Composable fun StoreHead(s: Store, sk: Skin, W: Dp, taps: ShopTaps? = null, tiny: Boolean = false) = when (s.id) { "cute" -> Zine(s, sk, W, taps, tiny); "mag" -> Magazine(s, sk, W, taps, tiny); "market" -> Leaflet(s, sk, W, taps); "menu" -> Blackboard(s, sk, W, taps); else -> Quiet(s, sk, W, taps) }
/** 還沒有封面商品：招牌放大 */
@Composable private fun Solo(s: Store) = Box(Modifier.fillMaxWidth().padding(top = 26.dp, bottom = 30.dp), Alignment.Center) { StoreLogo(s.mark, 220.dp) }
/** 休息中：掛在封面商品上的牌子 */
@Composable private fun BoxScope.HungSign(s: Store) { if (s.shut) Box(Modifier.matchParentSize(), Alignment.Center) { ShutSign(30, mod = Modifier.offset(y = 6.dp), white = true) } }

/** 小誌：滿版的字、剪下來的商品壓在字上面、直排的品名、大大的價格、+1 貼紙 */
@Composable private fun Zine(s: Store, sk: Skin, W: Dp, taps: ShopTaps?, tiny: Boolean) = Box(Modifier.width(W)) {
    val photo = s.cover.photo != null; val fs = s.fs.dp; val t = s.intro?.let(::glue); val star = s.star
    StoreCover(s, sk, Modifier.fillMaxWidth().height(if (photo) 260.dp else 330.dp))
    Column(Modifier.fillMaxWidth().padding(top = 9.dp)) {
        if (t != null) Edged(t, cut("round", 15), sk.ink, if (photo) sk.c else null, mod = Modifier.padding(horizontal = 13.dp).heightIn(min = 22.dp))
        SignName(s, sk, color = sk.c2, edge = if (photo) sk.c else null, live = taps != null, mod = Modifier.padding(start = 4.dp, top = 3.dp, bottom = fs * 0.14f).graphicsLayer { scaleY = 1.14f; transformOrigin = TransformOrigin(0f, 0f) })
        if (star != null) ZineStar(star, s.word, sk, s.sign, W, taps, tiny, Modifier.overlap(star.lap.dp)) else Solo(s)
        Row(Modifier.fillMaxWidth().padding(top = 10.dp), Arrangement.SpaceBetween, Alignment.CenterVertically) {
            if (s.info.isNotEmpty()) V(2, Modifier.offset((-10).dp).widthIn(max = 272.dp).rotate(-1.4f).background(Paper).padding(start = 23.dp, top = 9.dp, end = 14.dp, bottom = 9.dp)) { for (x in s.info) Row(Modifier.semantics(mergeDescendants = true) {}, Arrangement.spacedBy(6.dp)) { T(x.k, cut("round", 14), sk.c2W, Modifier.width(46.dp).alignByBaseline()); T(x.v, cut("round", 14), Ink, Modifier.alignByBaseline()) } } else Gap(0)
            if (star != null) StoreLogo(s.mark, 80.dp, Modifier.padding(end = 8.dp).rotate(9f))
        }
    }
    HungSign(s)
}

/** 雜誌：店名當刊頭，商品是封面人物（頭蓋住刊頭一點點），右下角一塊條碼 */
@Composable private fun Magazine(s: Store, sk: Skin, W: Dp, taps: ShopTaps?, tiny: Boolean) = Box(Modifier.width(W).background(sk.c)) {
    val star = s.star; val t = s.intro?.let(::glue); val c = s.code
    StoreCover(s, sk, Modifier.matchParentSize())
    Column(Modifier.fillMaxWidth().padding(start = 12.dp, top = 12.dp, end = 12.dp, bottom = 18.dp)) {
        Row(Modifier.fillMaxWidth().padding(bottom = 7.dp).lineBottom(sk.cInk).padding(bottom = 6.dp), Arrangement.SpaceBetween) { T(s.month, plain(13), sk.cInk); if (s.count > 0) T("本期 ${s.count} 款", plain(13), sk.cInk) }
        SignName(s, sk, track = -0.035, color = sk.c2, live = taps != null, mod = Modifier.offset((-s.fs * 0.03).dp))
        if (star != null) MagStar(star, s.word, sk, W - 24.dp, taps, tiny, Modifier.overlap(star.lap.dp)) else Solo(s)
        Row(Modifier.fillMaxWidth().padding(top = 20.dp).lineTop(sk.cInk).padding(top = 12.dp), Arrangement.spacedBy(16.dp), Alignment.Bottom) { Box(Modifier.weight(1f)) { if (t != null) T(t, plain(15, more = 4), sk.cInk) }; if (c != null) BarCode(c) }
    }
    HungSign(s)
}

/** 特賣傳單：放射線的底、粗黑的大字、一張框起來的資訊表 */
@Composable private fun Leaflet(s: Store, sk: Skin, W: Dp, taps: ShopTaps?) = Box(Modifier.width(W).background(sk.c)) {
    val t = s.intro?.let(::glue); StoreCover(s, sk, Modifier.matchParentSize())
    Column(Modifier.fillMaxWidth().padding(top = 14.dp)) {
        if (t != null) T(t, plain(14, FontWeight.ExtraBold, 3), Paper, Modifier.padding(horizontal = 12.dp).rotate(-1.2f).background(Ink).padding(horizontal = 14.dp, vertical = 5.dp))
        H(12, Modifier.padding(start = 12.dp, top = 14.dp, end = 12.dp, bottom = 16.dp)) {
            StoreLogo(s.mark, 80.dp)
            SignName(s, sk, 1.06f, color = Paper, edge = Ink, wide = 4.5.dp, live = taps != null, mod = Modifier.drawWithContent { val lean = Matrix().also { it.values[Matrix.SkewX] = -0.0875f; it.values[Matrix.TranslateX] = s.fs.dp.toPx() * 0.045f }; withTransform({ transform(lean) }) { this@drawWithContent.drawContent() } })
        }
        if (s.shut) Box(Modifier.fillMaxWidth().height(46.dp).background(Paper).lineTop(Ink, 3.dp), Alignment.Center) { ShutSign(25, bare = true) }
        if (s.info.isNotEmpty()) Column(Modifier.fillMaxWidth().background(Ink).padding(vertical = 3.dp)) {
            s.info.forEachIndexed { i, x -> if (i > 0) Hair(Ink); Row(Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}) { T(x.k, plain(15, FontWeight.ExtraBold), Paper, Modifier.width(66.dp).padding(start = 12.dp, top = 8.dp, bottom = 8.dp)); T(x.v, plain(15), Ink, Modifier.weight(1f).background(Paper).padding(horizontal = 12.dp, vertical = 8.dp)) } }
        }
    }
}

/** 選物店：一塊淡淡的顏色，小小的招牌和店名，下面全部留白 */
@Composable private fun Quiet(s: Store, sk: Skin, W: Dp, taps: ShopTaps?) = Column(Modifier.width(W).background(sk.pale, RoundedCornerShape(bottomStart = 28.dp, bottomEnd = 28.dp)).padding(start = 20.dp, top = 30.dp, end = 20.dp, bottom = 20.dp), horizontalAlignment = Alignment.CenterHorizontally) {
    val t = s.intro?.let(::glue); StoreLogo(s.mark, 64.dp)
    SignName(s, sk, 1.3f, 0.01, Ink, align = Alignment.CenterHorizontally, live = taps != null, mod = Modifier.padding(top = 14.dp))
    if (s.shut) ShutSign(25, mod = Modifier.padding(top = 16.dp))
    if (t != null) T(t, plain(14, FontWeight.Medium, 1.7), Ink, Modifier.padding(top = 6.dp), align = TextAlign.Center)
    if (s.cover.photo != null || s.cover.id != "plain") Box(Modifier.padding(top = 20.dp).fillMaxWidth().height(150.dp).clip(RoundedCornerShape(20.dp)).background(sk.c)) { StoreCover(s, sk, Modifier.fillMaxSize()) }
    if (s.info.isNotEmpty()) Column(Modifier.padding(top = 20.dp).fillMaxWidth().round(Paper, 18).padding(horizontal = 16.dp, vertical = 4.dp)) {
        s.info.forEachIndexed { i, x -> if (i > 0) Hair(sk.line); Row(Modifier.fillMaxWidth().padding(vertical = 11.dp).semantics(mergeDescendants = true) {}, Arrangement.spacedBy(16.dp)) { T(x.k, plain(13, FontWeight.Medium), sk.ink2, Modifier.alignByBaseline()); T(x.v, plain(13), Ink, Modifier.weight(1f).alignByBaseline(), align = TextAlign.End) } }
    }
}

/** 黑板：粉筆畫的框 */
@Composable private fun Blackboard(s: Store, sk: Skin, W: Dp, taps: ShopTaps?) = Column(Modifier.width(W).padding(horizontal = 12.dp).padding(top = 14.dp)) {
    val t = s.intro?.let(::glue); if (s.cover.photo != null || s.cover.id != "plain") StoreCover(s, sk, Modifier.fillMaxWidth().height(110.dp).alpha(0.9f))
    Column(Modifier.fillMaxWidth().border(2.5.dp, sk.ink).padding(7.5.dp).border(1.dp, sk.ink).padding(start = 14.5.dp, top = 18.5.dp, end = 14.5.dp, bottom = 16.5.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        StoreLogo(s.mark, 56.dp)
        SignName(s, sk, 1.12f, color = sk.ink, align = Alignment.CenterHorizontally, live = taps != null, mod = Modifier.padding(top = 12.dp, bottom = 6.dp))
        if (s.shut) ShutSign(25, mod = Modifier.padding(vertical = 16.dp), white = true)
        if (t != null) T(t, cut("kai", 17, 3), sk.ink, align = TextAlign.Center)
        if (s.info.isNotEmpty()) V(3, Modifier.padding(top = 14.dp), Alignment.CenterHorizontally) { for (x in s.info) T(buildAnnotatedString { withStyle(SpanStyle(sk.chalk)) { append(x.k + " ") }; append(x.v) }, cut("kai", 16), sk.ink, align = TextAlign.Center) }
    }
}

/** 休息中的印章。bare＝只有字（特賣傳單那一條）；white＝底下墊白的，蓋在照片、黑板上也看得清楚 */
@Composable fun ShutSign(size: Number, bare: Boolean = false, white: Boolean = false, mod: Modifier = Modifier) {
    val s = size.toFloat(); val word = @Composable { m: Modifier -> T("休息中", cutOf(if (bare) "hei" else "ming", s).copy(letterSpacing = (s * if (bare) 0.3f else 0.06f).sp), StampRed, m.row((s * 1.2f).dp), max = 1) }
    if (bare) word(mod) else word(mod.rotate(-12f).then(if (white) Modifier.lifted().background(Paper) else Modifier).border((s * 0.12f).dp, StampRed).padding(start = (s * 0.55f).dp, top = (s * 0.2f).dp, end = (s * 0.5f).dp, bottom = (s * 0.26f).dp))
}

/** 封面的商品一進來像剪下來貼上去 */
@Composable private fun Modifier.pasted(live: Boolean): Modifier {
    val still = LocalStill.current || !live; val at = remember { Animatable(if (still) 1f else 0f) }; LaunchedEffect(Unit) { if (at.value < 1f) { delay(280); at.animateTo(1f, bounce(0.5, 0.62)) } }
    return graphicsLayer { val k = 1 - at.value; alpha = at.value.coerceIn(0f, 1f); translationY = -26.dp.toPx() * k; rotationZ = -5 * k; scaleX = 1 + 0.08f * k; scaleY = scaleX }
}

/** 小誌的封面人物 */
@Composable private fun ZineStar(star: Store.Star, word: Store.Word, sk: Skin, sign: String, W: Dp, taps: ShopTaps?, tiny: Boolean, mod: Modifier) = Box(mod.size(W, star.tall.dp)) {
    val g = star.goods; val lap = star.lap.dp
    Box(Modifier.fillMaxSize().tap(taps) { open(g) }) {
        StarPhoto(star, sk, tiny, Modifier.offset(W - star.w.dp + 1.dp, star.top.dp).pasted(taps != null))
        if (g.few.isNotEmpty()) StoreTag(g.few, if (g.out) Paper else sk.pop, Ink, Modifier.align(Alignment.TopEnd).offset((-13).dp, star.top.dp + lap + 6.dp))
        Upright(star, sk, sign, Modifier.offset(13.dp, lap + 14.dp))
        V(8, Modifier.align(Alignment.BottomStart).padding(start = 11.dp)) { StorePrice(g.price, if (g.long) 92 else 118, ink = sk.ink, edge = sk.c, wide = 4.dp); T(g.from + "・" + g.`when`, cut("round", 13, 2), sk.ink, Modifier.padding(start = 2.dp).size(224.dp, 38.dp)) }
    }
    StoreBuy(g, word, sk, Lay.BIG, true, taps, Modifier.align(Alignment.BottomEnd).padding(end = 9.dp, bottom = 46.dp))
    if (g.said.isNotEmpty()) SaidLine(g, sk, 14, 26.dp, Modifier.align(Alignment.BottomEnd).padding(10.dp))
}
/** 直排的品名：一欄一欄從右排到左，英文數字連在一起放一格 */
@Composable private fun Upright(star: Store.Star, sk: Skin, sign: String, mod: Modifier) = Row(mod.clearAndSetSemantics { contentDescription = star.goods.name }, Arrangement.spacedBy(2.dp)) {
    val fs = star.fs.toFloat(); for (col in star.cells.chunked(maxOf(1, star.rows)).reversed()) Column(horizontalAlignment = Alignment.CenterHorizontally) { for (c in col) { val run = c.length > 1; Edged(c, if (run) cutOf("slim", fs * 0.6f) else cutOf(sign, fs), sk.ink, sk.c, 3.dp, Modifier.row((fs * if (run) 0.84f else 1.02f).dp)) } }
}
/** 雜誌的封面人物 */
@Composable private fun MagStar(star: Store.Star, word: Store.Word, sk: Skin, W: Dp, taps: ShopTaps?, tiny: Boolean, mod: Modifier) = Box(mod.width(W)) {
    val g = star.goods
    Column(Modifier.fillMaxWidth().tap(taps) { open(g) }) {
        Box(Modifier.align(Alignment.CenterHorizontally)) { StarPhoto(star, sk, tiny, Modifier.pasted(taps != null)); Column(Modifier.align(Alignment.BottomEnd), horizontalAlignment = Alignment.End) { if (g.few.isNotEmpty()) StoreTag(g.few, if (g.out) Paper else sk.pop, Ink); StoreTag(g.from, Ink, Paper) } }
        V(9, Modifier.overlap(52.dp).width(W * 0.72f)) {
            Edged(g.name, cut("ming", 31, -4).copy(letterSpacing = (-0.6).sp), sk.cInk, sk.c); StorePrice(g.price, 66, ink = sk.cInk, edge = sk.c)
            T(g.`when`, plain(13, FontWeight.Medium), sk.cInk); if (g.said.isNotEmpty()) T(g.said, plain(12), sk.cInk)
        }
    }
    StoreBuy(g, word, sk, Lay.BIG, true, taps, Modifier.align(Alignment.BottomEnd))
}
/** 封面那一款的照片：去了背的整個放（小誌有手剪的白邊），沒去背的像一張相片 */
@Composable private fun StarPhoto(star: Store.Star, sk: Skin, tiny: Boolean, mod: Modifier) = Box(mod.size(star.w.dp, star.h.dp).faded(star.goods.out).clearAndSetSemantics {}, Alignment.Center) {
    val g = star.goods; val e = g.edge; val big = maxOf(star.w, star.h).dp; val all = Modifier.fillMaxSize()
    if (e != null) CutEdge(e, all)
    if (g.shot.cut) Pic(g.shot, big, shadow = sk.id == "mag" && !tiny, mod = all) else Box(all.then(if (sk.id == "cute") Modifier.rotate(-2f).lifted() else Modifier).background(Paper).padding(7.dp)) { Pic(g.shot, big, shadow = false, mod = all) }
}

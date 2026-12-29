package tw.zoare.mall

import androidx.compose.animation.*
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.shadow.Shadow
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

// 「我的商城」每一頁都用得到的：平台的記號、賺多少、縮小的店面、一整條可以按的提醒

private val PLATS = mapOf("line" to "alt", "fb" to "sky", "ig" to "pink", "shopee" to "cover", "myship" to "lemon")
/** 平台：淡淡的圓角色塊、一個字 */
@Composable fun PlatDot(p: Plat, side: Dp = 24.dp, on: Boolean = true) { val page = PLATS[p.tone]; val word = if (side >= 40.dp) 19 else 12
    Box(Modifier.size(side).faint(!on, 0.7f).background(if (page != null) LocalShell.current.theme[page].soft else Shelf2, RoundedCornerShape(side * 0.33f)).clearAndSetSemantics {}, Alignment.Center) { T(narrow(p.mark), slim(word), Ink, max = 1) }
}
/** 一排平台記號，念的時候說平台的名字 */
@Composable fun PlatDots(plats: List<Plat>, side: Dp = 18.dp) = if (plats.isEmpty()) T("還沒選平台", tTiny, Ink2, max = 1) else Row(Modifier.clearAndSetSemantics { contentDescription = "在 ${plats.joinToString("、") { it.name }} 賣" }, Arrangement.spacedBy(3.dp)) { for (p in plats) PlatDot(p, side) }

/** 賺多少：淡灰的一小條；賺太少是黃的、賠錢是紅的，旁邊多一個驚嘆號 */
@Composable fun GainChip(g: Gain, big: Boolean = false, back: Color = Shelf, mod: Modifier = Modifier) {
    val hot = g.tone == "hot"; if (g.n.isEmpty()) return T(g.word, if (big) tNote.semi else tTiny.semi, Ink2, mod.heightIn(min = 24.dp).wrapContentHeight(), max = 1)
    val ink = if (hot) Paper else Ink; val fill by animateColorAs(if (hot) StampRed else if (g.tone == "need") LocalShell.current.theme["lemon"].soft else back)
    Row(mod.heightIn(min = if (big) 30.dp else 24.dp).background(fill, CircleShape).padding(horizontal = if (big) 13.dp else 9.dp).semantics(mergeDescendants = true) {}, Arrangement.spacedBy(4.dp), Alignment.CenterVertically) { if (g.warn) Ico("alert", 13, ink); T("${g.word} ${g.n}${if (g.pct.isEmpty()) "" else "・${g.pct}"}", if (big) tNote.semi else tTiny.semi, ink, max = 1) }
}

/** 縮小的店面，外面一圈白框。跟客人看到的一模一樣 */
@Composable fun MiniProof(s: Store, k: Float = 0.31f, high: Dp = 150.dp, round: Dp = Round.tile, at: String = "top", mod: Modifier = Modifier) { val shape = RoundedCornerShape(round)
    Box(mod.dropShadow(shape, Shadow(18.dp, Ink.copy(alpha = 0.17f), offset = DpOffset(0.dp, 7.dp))).clip(shape).background(Paper)) { MiniStore(s, k, high, at); Box(Modifier.matchParentSize().border(1.dp, Ink.copy(alpha = 0.06f), shape)) }
}

/** 提醒最左邊那一顆圓圓的圖示 */
@Composable fun Coin(icon: String, page: String) = Box(Modifier.size(44.dp).background(LocalShell.current.theme[page].soft, CircleShape), Alignment.Center) { Ico(icon, 22, Ink) }
/** 一整條的提醒：左邊圓圓的圖示、兩行字，有得按的右邊一個箭頭 */
@Composable fun NoteLine(icon: String, page: String, title: String, text: String, run: (() -> Unit)? = null) = H(14, Modifier.fillMaxWidth().then(if (run != null) Modifier.press(run = run) else Modifier).round(Shelf, 10).padding(14.dp).padding(start = 2.dp).semantics(mergeDescendants = true) {}) {
    Coin(icon, page); V(0, Modifier.weight(1f)) { T(title, tName.bold); T(text, tNote, Ink2) }
    if (run != null) Ico("chev-r", 18, Ink2)
}
/** 一格商品小圖：淡灰格子裡放去背的商品；照片就填滿 */
@Composable fun Thumb(shot: Shot, side: Dp = 72.dp, fill: Color = Shelf, mod: Modifier = Modifier) = Tile(shot, side, 4.dp, Round.tile, fill, mod = mod.size(side).clearAndSetSemantics {})

/** 還沒叫過貨：怎麼開始賣 */
@Composable fun SellGuide(steps: List<Words>) { val shell = LocalShell.current
    V(22, Modifier.fillMaxWidth()) {
        Intro("怎麼開始賣", "向 ZOARÉ 叫過的貨，才能放進你的商城。")
        V(18) { steps.forEachIndexed { i, s -> Row(Modifier.semantics(mergeDescendants = true) {}, Arrangement.spacedBy(14.dp)) { Box(Modifier.padding(top = 2.dp)) { Num(i + 1, 32, word = 15) }; V(0, Modifier.weight(1f)) { T(s.title, ming(17)); T(s.text, tNote, Ink2) } } } }
        V(6) {
            Btn("去叫貨", Kind.INK, icon = "bag", tall = true, wide = true) { shell.toTab("home") }
            Box(Modifier.fillMaxWidth().heightIn(min = 44.dp).press { shell.go("ownitem") }, Alignment.Center) { GoText("先放我自己的商品") }
        }
    }
}
/** 一段的開頭：大一點的標題，下面一段話（字跟內文一樣大） */
@Composable fun Intro(title: String, text: String) = V(4) { Title(title); if (text.isNotEmpty()) T(text, tBody, Ink2) }
/** 這一區最上面的大標：字多大照店名長短，一行是字的 1.3 倍高 */
@Composable fun Nameplate(text: String, size: Number = 30) = T(text, ming(size).loose(1.3), mod = Modifier.headline())
/** 圖示加一句有底線的字：示範、再叫一次貨、下架這款。跟網頁版的 .btn-plain 一樣 */
@Composable fun IconLink(icon: String?, text: String, mod: Modifier = Modifier, tail: String? = null, run: () -> Unit) = H(8, mod.press(run = run).heightIn(min = 44.dp)) { if (icon != null) Ico(icon, 19, line = 1.8f); Thin(text, tBody.semi, Hair2); if (tail != null) Ico(tail, 19, line = 1.8f) }
/** 走到第幾步：幾小條，做過的塗黑，現在這一步的字是粗的（開商城、整理喊單） */
@Composable fun Rail(at: Int, names: List<String>, word: TextStyle = tNote, back: Color = Ink.copy(alpha = 0.14f), dim: Color = Ink3, mod: Modifier = Modifier) =
    Row(mod.fillMaxWidth().clearAndSetSemantics { contentDescription = "第 $at 步，共 ${names.size} 步：${names.getOrElse(at - 1) { "" }}" }, Arrangement.spacedBy(6.dp)) {
        names.forEachIndexed { i, n -> V(8, Modifier.weight(1f)) {
            val fill by animateColorAs(if (i < at) Ink else back); Box(Modifier.fillMaxWidth().height(4.dp).background(fill, CircleShape))
            T("${i + 1}　$n", (if (i == at - 1) word.bold else word).loose(1.4), if (i == at - 1) Ink else dim, max = 1, shrink = 0.8f)
        } }
    }

/** 標題右邊的小字入口：換公式 › */
@Composable fun MoreTo(text: String, mod: Modifier = Modifier, run: () -> Unit) = Row(mod.press(run = run).heightIn(min = 44.dp), Arrangement.spacedBy(2.dp), Alignment.CenterVertically) { T(text, tNote.semi.loose(1.4), Ink2, max = 1); Ico("chev-r", 14, Ink2) }
/** 淡灰色的小標籤：便宜的、9% */
@Composable fun GrayTag(text: String, bold: Boolean = true, fill: Color = Shelf) = Box(Modifier.round(fill, 5).padding(horizontal = 8.dp, vertical = 3.dp)) { T(text, (if (bold) tTiny.bold else tTiny).loose(1.35), max = 1) }
/** 售價一步一步怎麼來：左邊第幾步，右邊算到多少；最後一步大一點、粗一點。line＝中間那條線的顏色（面板裡的淡一點） */
@Immutable data class MathLine(val text: String, val more: String, val n: String)
@Composable fun MathRows(rows: List<MathLine>, mod: Modifier = Modifier, line: Color = Hair) = Column(mod.fillMaxWidth()) { rows.forEachIndexed { i, s -> val last = i == rows.size - 1; if (i > 0) Hair(line)
    H(10, Modifier.fillMaxWidth().heightIn(min = if (i > 0) 43.dp else 44.dp).padding(vertical = 8.dp).semantics(mergeDescendants = true) {}) {
        Num(i + 1, 20, word = 12); T(buildAnnotatedString { append(s.text); withStyle(SpanStyle(Ink2)) { append(s.more) } }, if (last) tNote.bold else tNote, mod = Modifier.weight(1f))
        if (s.n.isNotEmpty()) T(s.n, fat(if (last) 28 else 18), mod = Modifier.digits(if (last) 28 else 18), max = 1)
    }
} }

/** 客人已經下的單（只能看）：他才知道要出貨給誰、怎麼聯絡 */
@Composable fun HeldSheet(h: Held, close: () -> Unit) = Sheet(h.title, close) {
    Column(Modifier.padding(bottom = 14.dp)) { h.list.forEachIndexed { i, x -> if (i > 0) Hair(Ink.copy(alpha = 0.12f)); V(8, Modifier.padding(vertical = 14.dp)) {
        Row(Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}, Arrangement.spacedBy(12.dp)) { V(4, Modifier.weight(1f)) { T(x.who, ming(17), max = 1); T(x.what, tNote, Ink3) }; T(nt(x.total), tBody.bold, max = 1) }
        for (w in x.ways) Box(Modifier.fillMaxWidth().round(Ink.copy(alpha = 0.055f), 10).padding(12.dp)) { WayRow(w, Ink3, Kind.GHOST) }
    } } }
    T(h.foot, tNote, Ink3)
}
/** 客人留的聯絡方式，旁邊一顆複製 */
@Composable fun WayRow(w: Held.Way, dim: Color = Ink2, kind: Kind = Kind.SOFT) { val shell = LocalShell.current; H(8, Modifier.fillMaxWidth()) {
    V(4, Modifier.weight(1f)) { T("他留的聯絡方式${if (w.how.isEmpty()) "" else "・${w.how}"}", tTiny.semi, dim); SelectionContainer { T(w.contact, tName.bold) }; if (w.note.isNotEmpty()) T("備註：${w.note}", tNote, dim) }
    Btn("複製", kind, icon = "copy", back = Paper, say = "複製聯絡方式 ${w.contact}") { shell.copy(w.contact, "聯絡方式複製好了") }
} }

/** 一鍵換風格：每一格都是真的店面縮小，左右滑 */
@Composable fun LookRow(looks: Looks, pick: (String) -> Unit) { Tick(looks.at)
    LazyRow(Modifier.fillMaxWidth().bleed(), contentPadding = PaddingValues(horizontal = Side - 4.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) { items(looks.list, { it.id }) { x -> val on = x.id == looks.at
        Column(Modifier.width(121.dp).press(role = Role.RadioButton) { pick(x.id) }.clearAndSetSemantics { contentDescription = "${x.name}，${x.note}"; selected = on; role = Role.RadioButton; onClick { pick(x.id); true } }) {
            Box(Modifier.border(if (on) 2.dp else 0.dp, if (on) Ink else Color.Transparent, RoundedCornerShape(14.dp)).padding(4.dp).dropShadow(RoundedCornerShape(10.dp), Shadow(14.dp, Ink.copy(alpha = 0.17f), offset = DpOffset(0.dp, 6.dp))).clip(RoundedCornerShape(10.dp))) { MiniStore(x.face, 0.29f, 184.dp); if (!on) Box(Modifier.matchParentSize().border(1.dp, Ink.copy(alpha = 0.1f), RoundedCornerShape(10.dp))) }
            H(6, Modifier.fillMaxWidth().padding(horizontal = 4.dp).padding(top = 6.dp).heightIn(min = 26.dp)) { T(x.name, tName.bold.loose(1.45), mod = Modifier.weight(1f), max = 1); AnimatedVisibility(on, enter = scaleIn(slap(), 0.3f) + fadeIn(), exit = scaleOut() + fadeOut()) { Dot("check", 18) } }
            T(x.note, tTiny.loose(1.45), Ink2, Modifier.padding(horizontal = 4.dp))
        }
    } }
}

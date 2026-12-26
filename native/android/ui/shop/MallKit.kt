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
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.dp

// 「我的商城」每一頁都用得到的：平台的記號、賺多少、縮小的店面、一整條可以按的提醒

private val PLATS = mapOf("line" to "alt", "fb" to "sky", "ig" to "pink", "shopee" to "cover", "myship" to "lemon")
/** 平台：淡淡的圓角色塊、一個字 */
@Composable fun PlatDot(p: Plat, side: Dp = 24.dp, on: Boolean = true) { val page = PLATS[p.tone]
    Box(Modifier.size(side).faint(!on).background(if (page != null) LocalShell.current.theme[page].soft else Shelf2, RoundedCornerShape(side * 0.33f)).clearAndSetSemantics {}, Alignment.Center) { T(p.mark, slim(side.value * 0.5f), Ink, max = 1, shrink = 0.7f) }
}
/** 一排平台記號，念的時候說平台的名字 */
@Composable fun PlatDots(plats: List<Plat>, side: Dp = 18.dp) = if (plats.isEmpty()) T("還沒選平台", tTiny, Ink2, max = 1) else Row(Modifier.clearAndSetSemantics { contentDescription = "在 ${plats.joinToString("、") { it.name }} 賣" }, Arrangement.spacedBy(3.dp)) { for (p in plats) PlatDot(p, side) }

/** 賺多少：淡灰的一小條；賺太少是黃的、賠錢是紅的，旁邊多一個驚嘆號 */
@Composable fun GainChip(g: Gain, big: Boolean = false, back: Color = Shelf, mod: Modifier = Modifier) {
    val hot = g.tone == "hot"; if (g.n.isEmpty()) return T(g.word, if (big) tNote.semi else tTiny.semi, Ink2, mod, max = 1)
    val ink = if (hot) Paper else Ink; val fill by animateColorAs(if (hot) StampRed else if (g.tone == "need") LocalShell.current.theme["lemon"].soft else back)
    Row(mod.heightIn(min = if (big) 30.dp else 24.dp).background(fill, CircleShape).padding(horizontal = if (big) 13.dp else 9.dp).semantics(mergeDescendants = true) {}, Arrangement.spacedBy(4.dp), Alignment.CenterVertically) { if (g.warn) Dot("alert", if (big) 14 else 12, ink, fill); T("${g.word} ${g.n}${if (g.pct.isEmpty()) "" else "・${g.pct}"}", if (big) tWord.semi else tTiny.semi, ink, max = 1) }
}

/** 縮小的店面，外面一圈白框。跟客人看到的一模一樣 */
@Composable fun MiniProof(s: Store, k: Float = 0.31f, high: Dp = 150.dp, round: Dp = 16.dp, at: String = "top", mod: Modifier = Modifier) { val shape = RoundedCornerShape(round)
    Box(mod.dropShadow(shape, Shadow(24.dp, Ink.copy(alpha = 0.16f), offset = DpOffset(0.dp, 6.dp))).clip(shape).background(Paper)) { MiniStore(s, k, high, at); Box(Modifier.matchParentSize().border(1.dp, Ink.copy(alpha = 0.08f), shape)) }
}

/** 一整條的提醒：左邊圓圓的圖示、兩行字，有得按的右邊一個箭頭 */
@Composable fun NoteLine(icon: String, page: String, title: String, text: String, run: (() -> Unit)? = null) = H(14, Modifier.fillMaxWidth().then(if (run != null) Modifier.press(run = run) else Modifier).round(Shelf, 20).padding(14.dp).semantics(mergeDescendants = true) {}) {
    Box(Modifier.size(44.dp).background(LocalShell.current.theme[page].soft, CircleShape), Alignment.Center) { Ico(icon, 21, bold = true) }
    V(2, Modifier.weight(1f)) { T(title, tWord.bold); T(text, tNote, Ink2) }
    if (run != null) Ico("chev-r", 14, Ink2, bold = true)
}
/** 一格商品小圖：淡灰圓角格子裡放去背的商品；照片就填滿 */
@Composable fun Thumb(shot: Shot, side: Dp = 72.dp, fill: Color = Shelf, mod: Modifier = Modifier) = Tile(shot, side, side * 0.1f, side * 0.22f, fill, mod = mod.size(side).clearAndSetSemantics {})

/** 還沒叫過貨：怎麼開始賣 */
@Composable fun SellGuide(steps: List<Words>) { val shell = LocalShell.current
    Part("怎麼開始賣", sub = "向 ZOARÉ 叫過的貨，才能放進你的商城。") {
        V(18, Modifier.padding(vertical = 6.dp)) { steps.forEachIndexed { i, s -> Row(Modifier.semantics(mergeDescendants = true) {}, Arrangement.spacedBy(14.dp)) { Num(i + 1, 36); V(3, Modifier.weight(1f)) { T(s.title, ming(18)); T(s.text, tNote, Ink2) } } } }
        Btn("去叫貨", Kind.INK, icon = "bag", tall = true, wide = true) { shell.toTab("home") }
        Box(Modifier.fillMaxWidth().heightIn(min = 44.dp).press { shell.go("ownitem") }, Alignment.Center) { GoText("先放我自己的商品") }
    }
}

/** 客人已經下的單（只能看）：他才知道要出貨給誰、怎麼聯絡 */
@Composable fun HeldSheet(h: Held, close: () -> Unit) = Sheet(h.title, close) {
    Column { h.list.forEachIndexed { i, x -> if (i > 0) Hair(); V(10, Modifier.padding(vertical = 14.dp)) {
        Row(Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}, Arrangement.spacedBy(12.dp)) { V(3, Modifier.weight(1f)) { T(x.who, ming(18), max = 1); T(x.what, tNote, Ink2) }; T(nt(x.total), tWord.bold, max = 1) }
        for (w in x.ways) WayRow(w)
    } } }
    T(h.foot, tNote, Ink2)
}
/** 客人留的聯絡方式，旁邊一顆複製 */
@Composable fun WayRow(w: Held.Way) { val shell = LocalShell.current; H(10, Modifier.fillMaxWidth()) {
    V(2, Modifier.weight(1f)) { T("他留的聯絡方式${if (w.how.isEmpty()) "" else "・${w.how}"}", tTiny, Ink2); SelectionContainer { T(w.contact, tWord.bold) }; if (w.note.isNotEmpty()) T("備註：${w.note}", tNote, Ink2) }
    Btn("複製", Kind.GHOST, icon = "copy", say = "複製聯絡方式 ${w.contact}") { shell.copy(w.contact, "聯絡方式複製好了") }
} }

/** 一鍵換風格：每一格都是真的店面縮小，左右滑 */
@Composable fun LookRow(looks: Looks, pick: (String) -> Unit) { Tick(looks.at)
    LazyRow(Modifier.fillMaxWidth().bleed(), contentPadding = PaddingValues(horizontal = Side), horizontalArrangement = Arrangement.spacedBy(14.dp)) { items(looks.list, { it.id }) { x -> val on = x.id == looks.at
        Column(Modifier.width(122.dp).press(role = Role.RadioButton) { pick(x.id) }.clearAndSetSemantics { contentDescription = "${x.name}，${x.note}"; selected = on; role = Role.RadioButton; onClick { pick(x.id); true } }) {
            Box(Modifier.border(if (on) 2.dp else 0.dp, if (on) Ink else Color.Transparent, RoundedCornerShape(22.dp)).padding(4.dp).clip(RoundedCornerShape(18.dp))) { MiniStore(x.face, 0.29f, 184.dp); if (!on) Box(Modifier.matchParentSize().border(1.dp, Hair2, RoundedCornerShape(18.dp))) }
            H(6, Modifier.padding(top = 8.dp).heightIn(min = 26.dp)) { T(x.name, tWord.bold, max = 1); AnimatedVisibility(on, enter = scaleIn(slap(), 0.3f) + fadeIn(), exit = scaleOut() + fadeOut()) { Dot("check", 17) } }
            T(x.note, tTiny, Ink2)
        }
    } }
}

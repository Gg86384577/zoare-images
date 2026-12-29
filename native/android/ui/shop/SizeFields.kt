package tw.zoare.mall

import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import tw.zoare.mall.brain.*

// 自己量尺寸：一般商品填寬深高；衣服先點要量哪裡，再一個尺寸一列填數字。打太大不會存的那一格，當場在旁邊講

/** 現在填的字。cells 的鍵是「尺寸|量哪裡」 */
@Immutable data class Typed(val dims: Map<String, String> = emptyMap(), val cols: List<String> = emptyList(), val cells: Map<String, String> = emptyMap()) { val args: Args get() = argsOf("dims" to dims, "cols" to cols, "cells" to cells) }
private fun Map<String, String>.with(k: String, v: String) = if (v.isEmpty()) this - k else this + (k to v)

@Composable fun SizeFields(wear: Boolean, sizes: List<String>, typed: Typed, set: (Typed) -> Unit) = Load<SizeForm>("sizeForm", typed.args + argsOf("wear" to wear, "sizes" to sizes)) { m -> V(12) {
    m.box?.let { b -> V(8) {
        H(8) { for ((k, name) in listOf("w" to "寬", "d" to "深", "h" to "高")) SizeCell(name, k in b.bad, typed.dims[k] ?: "", Modifier.weight(1f)) { v -> set(typed.copy(dims = typed.dims.with(k, v))) } }
        SizeHint(b.warn, b.seen)
    } }
    m.table?.let { t -> V(12) {
        V(6) { T("量哪裡", tName.bold); Flow(6.dp, 0.dp, Modifier.tuck(5.dp)) { for (p in t.places) Box(Modifier.alpha(if (p.can) 1f else 0.4f)) { Chip(p.id, p.on) { if (p.on) set(typed.copy(cols = typed.cols - p.id)) else if (p.can) set(typed.copy(cols = typed.cols + p.id)) } } } }
        if (t.cols.isEmpty()) T(t.first, tNote, Ink2) else V(8) {
            V(6) {
                H(6) { T("尺寸", tNote.loose(1.3), Ink2, Modifier.width(46.dp), max = 1); for (c in t.cols) T(c, tNote.loose(1.3), Ink2, Modifier.weight(1f), max = 1, align = TextAlign.Center, shrink = 0.8f) }
                for (r in t.rows) key(r.id) { H(6) {
                    T(r.name, tBody.bold.loose(1.55), mod = Modifier.width(46.dp), max = 1, shrink = 0.6f)
                    for (c in t.cols) { val k = "${r.id}|$c"; NumField(typed.cells[k] ?: "", { v -> set(typed.copy(cells = typed.cells.with(k, v))) }, "${r.name}的$c，公分", slim(17), Modifier.weight(1f).heightIn(min = 44.dp), 1, bad = k in t.bad, align = TextAlign.Center) }
                } }
            }
            SizeHint(t.warn, t.note)
        }
    } }
} }
/** 一格寬、深、高：整塊都可以點。數字長的字小一點 */
@Composable private fun SizeCell(name: String, bad: Boolean, text: String, mod: Modifier, set: (String) -> Unit) { val focus = remember { FocusRequester() }; var here by remember { mutableStateOf(false) }; val n = text.count { it.isDigit() }
    V(6, mod.press(deep = 1f) { focus.requestFocus() }) {
        T(name, tName.bold, mod = Modifier.clearAndSetSemantics {})
        H(4, Modifier.fillMaxWidth().height(54.dp).round(Paper, 10).border(if (bad || here) 2.dp else 1.dp, if (bad) StampRed else if (here) Ink else Hair2, RoundedCornerShape(Round.field)).padding(start = 10.dp, end = 9.dp)) {
            NumField(text, set, "$name，公分", fat(if (n > 4) 18 else if (n > 3) 20 else 22), Modifier.weight(1f), 1, bare = true, focus = focus) { here = it }; T("公分", tTiny, Ink2, Modifier.clearAndSetSemantics {}, max = 1)
        }
    }
}
@Composable private fun SizeHint(warn: String, text: String) { if (warn.isNotEmpty() || text.isNotEmpty()) Column { if (warn.isNotEmpty()) T(warn, tNote.bold, StampRed); if (text.isNotEmpty()) T(text, tNote, Ink2) } }

/** 只收數字的一格。places＝小數點後面幾位、max＝最多幾個字；bare＝外面已經有底了 */
@Composable fun NumField(text: String, set: (String) -> Unit, say: String, style: TextStyle, mod: Modifier = Modifier, places: Int = 0, max: Int = 5, place: String = "—", bad: Boolean = false, bare: Boolean = false, align: TextAlign = TextAlign.Start, focus: FocusRequester? = null, focused: (Boolean) -> Unit = {}) {
    val keys = LocalFocusManager.current; var here by remember { mutableStateOf(false) }
    BasicTextField(text, { v -> val n = digits(v, places, max, text); if (n != text) set(n) }, mod.then(if (focus != null) Modifier.focusRequester(focus) else Modifier).onFocusChanged { if (here != it.isFocused) { here = it.isFocused; focused(here) } }.semantics { contentDescription = say; if (bad) error("這一格的數字不對") },
        textStyle = style.copy(color = Ink, textAlign = align), singleLine = true, cursorBrush = SolidColor(Ink), keyboardOptions = KeyboardOptions(keyboardType = if (places > 0) KeyboardType.Decimal else KeyboardType.Number, imeAction = ImeAction.Done), keyboardActions = KeyboardActions(onDone = { keys.clearFocus() }), decorationBox = { inner ->
            Box((if (bare) Modifier else Modifier.round(Paper, 10).border(if (bad || here) 2.dp else 1.dp, if (bad) StampRed else if (here) Ink else Hair2, RoundedCornerShape(Round.field)).padding(horizontal = 6.dp)), if (align == TextAlign.Center) Alignment.Center else Alignment.CenterStart) { if (text.isEmpty()) T(place, style, Ink2, Modifier.clearAndSetSemantics {}, max = 1); inner() }
        })
}
/** 只留數字（和小數點），太長就不收，維持剛剛的樣子 */
fun digits(v: String, places: Int = 0, max: Int = 5, last: String = ""): String {
    val s = v.map { c -> when (c) { in '０'..'９' -> '0' + (c - '０'); '．', '。' -> '.'; ',', '，' -> if (places > 0) '.' else ' '; else -> c } }
    val out = StringBuilder(); var dot = false; var after = 0
    for (c in s) if (c in '0'..'9') { if (!dot) out.append(c) else if (after < places) { out.append(c); after++ } } else if (c == '.' && places > 0 && !dot && out.isNotEmpty()) { dot = true; out.append(c) }
    while (out.length > 1 && out[0] == '0' && out[1] != '.') out.deleteCharAt(0)
    return if (out.length > max) last else out.toString()
}

/** 廠商沒給尺寸的 ZOARÉ 商品：自己量了補上去 */
@Composable fun MeasureSheet(id: String, close: () -> Unit) { val shell = LocalShell.current; var typed by remember { mutableStateOf<Typed?>(null) }
    Load<Measure>("measure", argsOf("id" to id)) { m -> val scope = rememberCoroutineScope(); val it = m.it; val now = typed ?: Typed(it?.dims ?: emptyMap(), it?.cols ?: emptyList(), it?.cells ?: emptyMap())
        fun run(act: String, more: Args, icon: String, shut: () -> Unit) { scope.launch { shell.ask<Done>(act, more + argsOf("id" to id))?.let { d -> if (d.ok) shut(); shell.say(d.text, if (d.ok) icon else "alert") } } }
        Sheet("自己量的尺寸", close, stay = typed != null, foot = { val shut = LocalClose.current
            if (it?.had == true) Btn("拿掉", Kind.GHOST) { run("measureDrop", emptyMap(), "trash", shut) }; Btn("存起來", Kind.INK, Modifier.weight(1f), wide = true) { run("measureSave", now.args, "check", shut) }
        }) {
            if (it == null) return@Sheet
            T("廠商還沒給這款的尺寸。貨到了你量一下填上去，你的客人在店面和文案就看得到。", tBody)
            SizeFields(it.wear, it.sizes, now) { v -> typed = v }
        }
    }
}

/** 尺寸表：客人看到的樣子 */
@Composable fun SizeGrid(t: SizeTable) = Column {
    @Composable fun line(size: String, v: List<String>, head: Boolean) = H(8, Modifier.fillMaxWidth().heightIn(min = 42.dp).semantics(mergeDescendants = true) {}) { val n = if (t.cols.size > 3) 19 else 24
        T(size, if (head) tNote.bold.loose(1.3) else tBody.bold.loose(1.55), mod = Modifier.width(58.dp), max = 1, shrink = 0.7f)
        for (x in v) T(x, if (head) tNote.bold.loose(1.3) else fat(n), mod = Modifier.weight(1f).then(if (head) Modifier else Modifier.digits(n)), max = 1, align = TextAlign.End, shrink = 0.6f)
    }
    Hair(); line("尺寸", t.cols, true); for (r in t.rows) { Hair(); line(r.size, r.v, false) }; Hair()
}

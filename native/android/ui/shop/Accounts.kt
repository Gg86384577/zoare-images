package tw.zoare.mall

import androidx.compose.animation.*
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.*
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import tw.zoare.mall.brain.argsOf

// 我的 → 設定裡的面板：通知、登入方式、隱私權、刪除帳號

@Serializable private class Say(val say: String)

/** 一則通知：有內容的按了展開來看，只有一句的直接去那張訂單、那個商品。leave＝要去別頁之前（在面板裡的先把面板關掉） */
@Composable fun NoteRow(n: Note, leave: (() -> Unit)? = null) {
    val shell = LocalShell.current; var wide by remember { mutableStateOf(false) }; val can = n.parts.isNotEmpty() || n.go != null; val turn by animateFloatAsState(if (wide) 180f else 0f, glide(), label = "turn")
    fun go() { val g = n.go ?: return; leave?.invoke(); shell.scope.launch { if (leave != null) delay(300); shell.go(g.name, g.params.plain()); shell.act("noteOpen", argsOf("id" to n.id)) } }
    Column(Modifier.fillMaxWidth()) {
        H(10, Modifier.fillMaxWidth().then(if (can) Modifier.press { if (n.parts.isEmpty()) go() else wide = !wide } else Modifier).heightIn(min = 52.dp).padding(vertical = 10.dp).semantics(mergeDescendants = true) { if (n.parts.isNotEmpty()) stateDescription = if (wide) "打開的" else "收起來了" }) { T(n.title, tBody.bold, mod = Modifier.weight(1f)); T(n.day, tNote, Ink2); if (can) Ico(if (n.parts.isEmpty()) "chev-r" else "chev-d", 18, Ink2, Modifier.graphicsLayer { rotationZ = turn }) }
        AnimatedVisibility(wide, enter = expandVertically(glide()) + fadeIn(), exit = shrinkVertically(glide()) + fadeOut()) { V(12, Modifier.padding(bottom = 14.dp)) { SelectionContainer { T(words(n.parts) { shell.kit.open(it) }, tWord) }; n.go?.let { g -> Btn(g.say) { go() } } } }
    }
}
/** 內容裡的網址可以點 */
private fun words(parts: List<Note.Part>, open: (String) -> Unit) = buildAnnotatedString { for (p in parts) if (p.link) withLink(LinkAnnotation.Url(p.text, TextLinkStyles(SpanStyle(textDecoration = TextDecoration.Underline))) { open(p.text) }) { append(p.text) } else append(p.text) }

@Composable fun NotesSheet(close: () -> Unit) {
    val shell = LocalShell.current; LaunchedEffect(Unit) { shell.act("noteSeen") }
    Load<Notes>("notes") { m -> Sheet(m.title, close) { val shut = LocalClose.current; if (m.list.isEmpty()) T(m.none, tBody, Ink3) else Column { m.list.forEachIndexed { i, n -> if (i > 0) Hair(); key(n.id) { NoteRow(n, shut) } } } } }
}

/** 登入方式：加上另一種、拿掉一種 */
@Composable fun WaysSheet(close: () -> Unit) {
    val shell = LocalShell.current; var drop by remember { mutableStateOf<Ways.One?>(null) }
    Load<Ways>("ways") { m ->
        Sheet(m.title, close) {
            val shut = LocalClose.current
            Column { for (r in m.rows) {
                H(9, Modifier.fillMaxWidth().heightIn(min = 58.dp).padding(vertical = 11.dp)) {
                    WayMark(r.way, 23); V(0, Modifier.weight(1f).semantics(mergeDescendants = true) {}) { T(r.name, tBody.bold); if (r.note.isNotEmpty()) T(r.note, tNote, Ink3) }
                    // 登入視窗要從最外面打開，所以這一張先收起來
                    if (r.act == "add") Btn(r.go, say = "${r.go} ${r.name}") { shut(); shell.scope.launch { delay(320); shell.sign = SignIn(r.way, "join") } }
                    if (r.act == "drop") UnderLink(r.go, Modifier.semantics { contentDescription = "${r.go} ${r.name}" }, tBody.semi) { drop = r }
                }
                Hair(Ink.copy(alpha = 0.12f))
            } }
            T(m.note, tNote, Ink3)
            Asks(drop?.drop, danger = true, close = { drop = null }) { val way = drop?.way ?: return@Asks; shell.scope.launch { val o = shell.ask<Say>("dropWay", argsOf("way" to way)); shut(); if (o != null) shell.say(o.say) } }
        }
    }
}

@Composable fun PrivacySheet(close: () -> Unit) = Load<Privacy>("privacy") { m ->
    val shell = LocalShell.current
    Sheet(m.title, close) {
        if (m.need.isNotEmpty()) NoteBox(m.need, fill = shell.theme["lemon"].soft, bold = false)
        for (t in m.lead) T(t, tBody)
        SpecRows(m.rows, 86.dp, tNote, Ink3, Ink.copy(alpha = 0.12f))
        if (m.url.isNotEmpty()) Btn(m.more, wide = true) { shell.kit.open(m.url) }
    }
}

/** 刪除帳號：先看會怎樣、會不見什麼；同一顆按鈕要按兩次才真的做。要等訂單寄出的先登記，登記過的可以反悔 */
@Composable fun GoodbyeSheet(close: () -> Unit) {
    val shell = LocalShell.current; val scope = rememberCoroutineScope(); val go = buzz(); var m by remember { mutableStateOf<Goodbye?>(null) }; var why by remember { mutableStateOf<String?>(null) }; var sure by remember { mutableStateOf(false) }; var busy by remember { mutableStateOf(false) }; var staying by remember { mutableStateOf(false) }
    suspend fun look() { why = null; val (ok, w) = shell.attempt<Goodbye>("gone"); m = ok; why = w }
    LaunchedEffect(Unit) { look() }
    val still = busy || staying; val g = m; val bad = why
    fun press(shut: () -> Unit) {
        if (!sure) { sure = true; go(HapticFeedbackType.LongPress); return }
        busy = true; why = null
        scope.launch {
            val (next, w) = shell.attempt<Goodbye?>("gone", argsOf("sure" to true)); busy = false; sure = false
            if (w != null) why = w else if (next != null) m = next else shut()          // 刪好了：大腦會重新打開，回到封面。next＝登記好了，或剛剛又多了一張單
        }
    }
    fun stay(shut: () -> Unit) { staying = true; why = null; scope.launch { val (o, w) = shell.attempt<Say>("stay"); staying = false; if (w != null) why = w else { shut(); o?.let { shell.say(it.say) } } } }
    Sheet(g?.title ?: "刪除帳號", close, stay = still, locked = still, foot = if (g == null) null else ({
        val shut = LocalClose.current
        Btn(if (g.undo.isEmpty()) g.no else g.undo, Kind.GHOST, Modifier.weight(1f), wide = true, on = !still) { if (g.undo.isEmpty()) shut() else stay(shut) }
        if (g.yes.isEmpty()) Btn(g.no, Kind.INK, Modifier.weight(1f), wide = true, on = !still) { shut() } else Btn(if (busy) g.busy else if (sure) g.sure else g.yes, if (sure) Kind.STAMP else Kind.SOFT, Modifier.weight(1f), wide = true, on = !staying, busy = busy) { press(shut) }
    })) {
        val shut = LocalClose.current
        if (g != null) {
            T(g.text, tBody)
            if (g.open.isNotEmpty()) Column { for (id in g.open) { ListRow("訂單 $id") { shut(); shell.scope.launch { delay(300); shell.go("order", argsOf("id" to id)) } }; Hair(Ink.copy(alpha = 0.12f)) } }
            if (g.gone.isNotEmpty()) V(10) { for (t in g.gone) Row(Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}, Arrangement.spacedBy(8.dp)) { Ico("x", 18, Ink3, Modifier.padding(top = 3.dp)); T(t, tBody.loose(1.5), mod = Modifier.weight(1f)) } }
            if (g.keep.isNotEmpty()) T(g.keep, tNote, Ink3)
            if (bad != null) NoteBox(bad, "alert", shell.theme["alt"].soft)
        } else if (bad != null) { T(bad, tBody); Btn("再試一次", wide = true) { scope.launch { look() } } }
        else H(10, Modifier.heightIn(min = 90.dp), Alignment.CenterVertically) { Spin(20, Ink2); T("正在看有沒有還沒完成的訂單…", tBody, Ink3) }
    }
}

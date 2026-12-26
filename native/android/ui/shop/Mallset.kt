package tw.zoare.mall

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.*
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import tw.zoare.mall.brain.*

/** 商城設定：最上面只有一件事——今天開不開店；下面一節一節往下填，改了就存 */
@Composable fun MallsetView() {
    val shell = LocalShell.current; val scope = rememberCoroutineScope(); var panel by remember { mutableStateOf("") }; var wrong by remember { mutableStateOf("") }; var ask by remember { mutableStateOf<Sure?>(null) }; var busy by remember { mutableStateOf("") }; var moved by remember { mutableStateOf<String?>(null) }
    val typed = remember { mutableStateMapOf<String, String>() }; val sent = remember { mutableStateMapOf<String, String>() }          // typed＝正在打的；sent＝送出去了、畫面還沒跟上的
    // 離開那一格就存起來；店名空的就放回原本的
    fun save(key: String) { val v = typed.remove(key) ?: return; sent[key] = v; shell.scope.launch {
        val r = if (key == "deadline") shell.ask<Done>("roundEnd", argsOf("text" to v)) else shell.ask<Done>("storeText", argsOf("key" to key, "text" to v))
        if (r != null && !r.ok) wrong = key else if (r != null && r.text.isNotEmpty()) shell.say(r.text); if (r?.ok == true) delay(200); sent.remove(key)
    } }
    DisposableEffect(Unit) { onDispose { for (k in typed.keys.toList()) save(k) } }; Opens { panel = it }
    Load<Mallset>("mallset") { m -> if (!m.has) return@Load Trouble("還沒開店\n先幫商城取個名字，才有東西可以設定。", "store", "去開店") { shell.toTab("mall") }
        @Composable fun field(key: String, now: String, label: String, place: String, hint: String, max: Int, lines: Int = 1) = FieldBox(label, place, typed[key] ?: sent[key] ?: now, { v -> typed[key] = v; if (wrong == key) wrong = "" }, hint, if (wrong == key) "店名不能空白，已經幫你放回原本的名字。" else null, max = max, lines = lines, left = { save(key) })
        val intro = typed["intro"] ?: sent["intro"] ?: m.intro
        Framed("商城設定", "pink", end = { RoundIcon("eye", "預覽我的商城") { shell.go("storefront") } }, top = {
            T("商城設定", ming(34).loose(1.2), mod = Modifier.headline()); T("改了就存，不用按儲存", tWord, Ink2, Modifier.padding(top = 4.dp))
            H(14, Modifier.fillMaxWidth().padding(top = 22.dp).round(Color.White.copy(alpha = 0.62f), 20).padding(18.dp)) {
                V(4, Modifier.weight(1f)) { T(m.word, ming(24)); T(m.text, tNote, Ink2) }
                Flip("營業中", m.open) { v -> val r = shell.ask<Turned>("setOpen", argsOf("on" to v)); if (r == null) !v else { shell.say(r.text, if (r.on) "play" else "pause"); r.on } }
            }
        }) {
            Part("商城資料", sub = "客人看得到") {
                field("name", m.name, "店名", "", "最多 ${m.max.name} 個字。", m.max.name)
                field("lineId", m.lineId, "LINE ID", "例：@mei123", "客人私訊、喊單用，會自動放進開團公告。", m.max.lineId)
                field("intro", m.intro, "商城介紹", "例：日本、韓國小物團購，每週開團。", "一句話就好，客人進店第一眼看到。 ${intro.length}／${m.max.intro}", m.max.intro, 2)
            }
            DecoCard()
            Part("這次開團") { field("deadline", m.deadline, "結單時間", "例：週日 23:59", "會寫進開團公告和每一款的文案。結單後整理喊單，手上不夠的再向 ZOARÉ 叫。", m.max.deadline) }
            Part("取貨方式", sub = "運費是你跟客人收的", mod = Modifier.spot("pickup")) { Column { m.pickups.forEachIndexed { i, p -> key(p.id) { if (i > 0) Hair(); H(12, Modifier.fillMaxWidth().padding(vertical = 12.dp)) {
                Flip("提供${p.name}", p.on) { v -> shell.act("pickup", argsOf("id" to p.id, "on" to v)); v }
                V(2, Modifier.weight(1f)) { T(p.name, tWord.bold, max = 1, shrink = 0.8f); T(p.note, tTiny, Ink2, max = 1, shrink = 0.8f) }
                Box(Modifier.alpha(if (p.on) 1f else 0.4f)) { NumStep(p.fee.toDouble(), 5.0, 300.0, p.say, "${p.name}的運費", on = p.on) { v -> shell.run("pickup", argsOf("id" to p.id, "fee" to v.toInt())) } }
            } } } } }
            Part("我在哪裡賣", sub = "點進去可以改手續費", mod = Modifier.spot("plats")) {
                Column { m.plats.forEachIndexed { i, p -> val on = p.plat.on; key(p.plat.id) { if (i > 0) Hair(); H(14, Modifier.fillMaxWidth().press { panel = p.plat.id }.padding(vertical = 12.dp).semantics(mergeDescendants = true) {}) { PlatDot(p.plat, 40.dp, on); T(p.plat.name, tWord.bold, if (on) Ink else Ink2, Modifier.weight(1f)); T(p.say, if (on) tNote.bold else tNote, if (on) Ink else Ink2); Ico("chev-r", 14, Ink2, bold = true) } } } }
                T("手續費是你自己的數字，照平台實際的費率填；套公式時會自動把它補進售價。", tNote, Ink2)
            }
            Part("商城守則") {
                V(14) { m.rules.forEachIndexed { i, t -> Row(Modifier.semantics(mergeDescendants = true) {}, Arrangement.spacedBy(12.dp)) { Num(i + 1, 24); T(t, tWord.loose(1.5), mod = Modifier.weight(1f)) } } }
                Btn("看客人看到的樣子", mod = Modifier.padding(top = 6.dp), icon = "eye", wide = true) { shell.go("storefront") }
            }
            Part("換手機") {
                Btn(if (busy == "move") "正在打包…" else "搬到別支手機", icon = "phone", wide = true, busy = busy == "move", on = busy.isEmpty()) { busy = "move"; scope.launch { shell.ask<Done>("moveOut")?.let { r -> if (r.ok) { moved = r.text; shell.say("打包好了，去新手機打開「我的商城」") } else shell.say(r.text, "info") }; busy = "" } }
                T(moved ?: m.move, tNote, Ink2)
            }
            V(8, Modifier.spot("end")) {
                H(7, Modifier.press(on = busy.isEmpty()) { ask = m.ask }.heightIn(min = 48.dp)) { Ico("undo", 17, StampRed, bold = true); T(if (busy == "reset") m.busy else m.reset, tWord.bold, StampRed) }
                T(m.foot, tNote, Ink2)
            }
        }
        if (panel.isNotEmpty()) PlatSheet(panel) { panel = "" }
    }
    Asks(ask, danger = true, close = { ask = null }) { busy = "reset"; shell.scope.launch { shell.ask<Done>("mallReset")?.let { r -> if (r.ok) { shell.toTab("mall"); shell.say(r.text, "refresh") } else shell.say(r.text, "alert") }; busy = "" } }
}
@kotlinx.serialization.Serializable private data class Turned(val on: Boolean, val text: String)

/** 去裝潢：貼著自己店面的縮小照 */
@Composable fun DecoCard() { val shell = LocalShell.current
    Row(Modifier.fillMaxWidth().press { shell.go("decorate") }.background(shell.theme["lemon"].soft, RoundedCornerShape(Round.sheet)).padding(20.dp), Arrangement.spacedBy(14.dp)) {
        Column(Modifier.weight(1f).heightIn(min = 150.dp)) { T("裝潢我的商城", ming(22)); T("風格、顏色、招牌、封面、商品怎麼排", tNote, Ink2, Modifier.padding(top = 6.dp)); Spacer(Modifier.weight(1f)); GoText("去裝潢") }
        Box(Modifier.size(117.dp, 150.dp).clearAndSetSemantics {}) { Load<Store>("face", argsOf("peek" to true, "samples" to true)) { s -> MiniProof(s, 0.3f, 150.dp) } }
    }
}

package tw.zoare.mall

import tw.zoare.mall.brain.*

// 真的連上伺服器（tools/live.mjs：跟線上同一份程式、同一份商品檔），一個新客人走一趟：Google 登入 → 三區各下一張單 → 匯款、取消 → 關掉再開 → 伺服器壞掉 → 刪除帳號。
// 一趟接一趟，手機裡存的東西留著（下一趟就是「關掉再打開」），所以要照順序整套走：tools/walk.sh 連線

private var began = 0L
private fun since() { began = System.nanoTime() }
private fun lap(what: String) = println("  $what：${(System.nanoTime() - began) / 1_000_000} 毫秒")
private fun Walker.server(ask: String) = desk.poke(ask)
/** 看得到首頁了：再打開的時候停在上次逛的那一區，三區找東西的字不一樣 */
private fun Walker.home(secs: Int = 60) = until("看不到首頁", secs) { has("找商品") || has("找衣服、款式") }
/** 商品頁上那個大大的價錢 */
private fun Walker.cost() = whole().first { Regex("NT\\$[\\d,]+").matches(it) }.filter(Char::isDigit).toInt()

internal val LIVES = listOf(
    Trip("連線：登入") {
        since(); see("使用 Google 登入", secs = 30); lap("第一次打開到看得到登入頁"); see("使用 LINE 登入", "使用 Apple 登入", "登入就是同意隱私權政策")
        desk.closed = true; tap("使用 Google 登入"); see("使用 Google 登入", "登入就看得到全部商品和價格"); desk.closed = false          // 自己關掉登入的畫面：什麼都沒發生
        server("/__who?why=access_denied"); tap("使用 Google 登入"); see("剛剛取消了，再選一個帳號登入")
        server("/__who?name=" + java.net.URLEncoder.encode("王小明", "UTF-8")); since(); tap("使用 Google 登入"); see("以前用 LINE 買過嗎？", secs = 60); lap("按登入到進得來"); tap("沒有，直接逛"); gone("以前用 LINE 買過嗎？"); home()
        for ((z, w) in listOf("女裝批發" to "找衣服、款式", "各國代購" to "找商品、品牌", "IP批發" to "找商品、IP")) { since(); tap(z); see(w, "看商品", secs = 20); lap(z) }
    },
    // 剛註冊、什麼都還沒買：每一頁都要說得出話，不是一片白
    Trip("連線：新客人") {
        home(); pics("home", 5); reach("第一次來？"); pan(-9000); tap("女裝批發"); see("找衣服、款式"); pics("homew", 4); tap("各國代購"); see("找商品、品牌"); pics("homed", 4); tap("IP批發"); see("找商品、IP")
        tap("購物車"); see("購物車還是空的", "去逛逛", "大家最近在買"); pics("cart", 2); tap("我的"); see("你還沒有訂單", "非會員", "全部訂單 0 張"); pics("me", 4); tap("我的商城"); see("VIP 才能開"); pics("mall", 2); tap("我的")
        for ((r, w, n) in listOf(Triple("orders", "還沒有訂單", 1), Triple("pools", "你還沒有單在湊單", 3), Triple("member", "你現在是非會員", 4), Triple("wish", "許願", 2))) { go(r); see(w); pics(r, n); back() }
        go("wish", "tab" to "mine"); see("還沒有許願"); pics("wishmine", 1); back(); tap("首頁"); see("找商品、IP")
    },
    Trip("連線：批發") {
        since(); home(); lap("關掉再開到看得到首頁"); tap("逛逛"); see("找到", "NT$"); since(); type("搜尋商品", "雙子星"); until("搜尋沒有結果") { !has("找到 11331 款") }; lap("打完字到看得到結果"); hush()
        since(); tap("三麗鷗 4連鑰匙圈 雙子星"); see("加入（"); lap("點商品到看得到加入"); val one = cost(); hold("多一組", 2600)
        val n = whole().first { it.startsWith("加入（") }.filter(Char::isDigit).toInt(); check(n >= 20, "按住不放只加到 $n 件"); val sum = "NT$" + comma(one * n); see(sum); tap("加入（"); see("已加入 $n 個"); tap("去看看"); see("1 樣・$n 件", sum, "可以下單"); tap("去結帳"); see("送出訂單", sum)
        tap("送出訂單"); see("還有 3 個欄位要補"); type("收件人", "王小明"); type("手機", "0912345678"); type("7-11 取貨門市", "123456"); hush(); since(); tap("送出訂單"); see("收到了", secs = 40); lap("按送出到看得到「收到了」")
        type("後五碼，五個數字", "12345"); hush(); since(); tap("回報付款"); see("正在核對你的付款", secs = 20); lap("回報付款"); tap("看訂單"); see("進度紀錄", "正在核對你的付款", "後五碼", "12345", sum)
    },
    Trip("連線：女裝") {
        home(); tap("逛逛"); tap("女裝批發"); see("喇叭牛仔褲"); tap("冬季加絨高腰喇叭牛仔褲"); see("先選顏色和尺寸"); tap("藍・M，加 1 件"); tap("藍・M，已選 1 件"); tap("黑・M，加 1 件"); see("加入（3 件）"); tap("加入（3 件）"); see("已加入 3 件"); tap("去看看"); see("可以下單", "NT$3,030"); tap("去結帳"); see("送出訂單")
        // 手機正忙、很快連按兩下：只送出去一次
        fun sent() = Regex("/shop/order\\s+(\\d+) 次").find(server("/__log"))?.groupValues?.get(1)?.toInt() ?: 0
        val was = sent(); busy(); tap("送出訂單"); tap("送出訂單"); free(); since(); see("收到了", secs = 40); lap("女裝：按送出到看得到「收到了」"); check(sent() - was == 1, "連按兩下，送了 ${sent() - was} 次"); tap("看訂單"); see("進度紀錄"); tap("取消這張訂單"); see("先留著"); tap("取消訂單"); see("已取消", "這張訂單取消了", secs = 20)
    },
    Trip("連線：代購") {
        home(); tap("逛逛"); tap("各國代購"); see("代購費"); tap("9090 × ちいかわ Fleece Zip Hoodie"); see("先選款式和數量"); tap("多一個 ブラック／黑"); see("加入代購（1 件）", "運費到貨後再補"); tap("加入代購（1 件）"); see("已加入代購 1 個"); tap("去看看"); see("去結帳"); tap("去結帳"); see("下單前先看", "這裡只收「代購費」"); tap("我看過了")
        server("/__down?ms=2500"); tap("送出訂單"); Thread.sleep(400); pass(400); see("系統忙線中，等幾秒再試一次"); check(!has("收到了"), "伺服器壞掉，怎麼會說收到了"); Thread.sleep(2600)
        since(); tap("送出訂單"); see("收到了", secs = 40); lap("好了再按一次到看得到「收到了」"); see("各國代購・1 樣・1 件", "NT$404")
    },
    Trip("連線：我的") {
        home(); tap("我的"); see("NT$404 還沒付款", "全部訂單 3 張", "登入方式"); tap("全部訂單 3 張"); see("有 1 張單等你處理", "去付款", "已取消", "核對付款中")
        server("/__down?ms=5000")
    },
    Trip("連線：伺服器壞掉") {
        see("連不上 ZOARÉ", "再試一次", secs = 40); Thread.sleep(5000); since(); tap("再試一次"); home(); lap("按再試一次到看得到首頁")
    },
    Trip("連線：登記刪除、反悔、登出") {
        home(); tap("我的"); tap("刪除帳號"); see("先幫你登記"); tap("登記刪除"); see("再按一次，確定登記"); tap("再按一次"); see("已經登記刪除", secs = 20); tap("不刪了"); see("帳號留著", secs = 20); gone("已經登記刪除"); see("待付款 0 張", "處理中 1 張")
        go("orders"); see("已取消", "已收到你的回報"); check(!has("去付款"), "登記刪除的時候說會取消的單，還可以付款"); back(); tap("登出"); see("登出？", "先不要"); tap("登出", -1); see("使用 Google 登入", "上次是用 Google 登入的", secs = 30)
    },
    Trip("連線：換一個人登入、刪除帳號") {
        see("使用 Google 登入", secs = 30); server("/__who?sub=other&name=" + java.net.URLEncoder.encode("陳小華", "UTF-8")); tap("使用 Google 登入"); see("以前用 LINE 買過嗎？", secs = 60); tap("沒有，直接逛"); home(); tap("我的"); see("陳小華"); check(!has("王小明"), "換了人，還看得到上一個人的名字"); see("全部訂單 0 張")
        tap("刪除帳號"); see("刪掉就救不回來了", "先不要"); tap("刪除帳號", -1); see("再按一次"); since(); tap("再按一次"); see("刪掉了", secs = 30); lap("按下去到說刪掉了"); see("帳號和資料都刪掉了", "使用 LINE 登入")
    },
    Trip("連線：刪掉以後再打開") {
        see("使用 Google 登入", secs = 30); check(!has("陳小華"), "刪掉了，名字還在"); tap("登入就是同意隱私權政策"); until("按了隱私權政策，沒有打開") { desk.opened.isNotEmpty() }; check(desk.opened.last() == "$SITE/app/privacy", "打開的不是隱私權政策：${desk.opened}")
    },
    Trip("連線：用 LINE 登入的 VIP") {
        see("使用 LINE 登入", secs = 30); tap("使用 LINE 登入"); home(); tap("看商品"); see("你的 VIP 價", "比原價"); back(); tap("我的"); see("小安", "VIP", "不用湊總件數", "全部訂單 0 張"); tap("我的商城"); see("開一家", "第 1 步，共 3 步", "店名")
    },
)

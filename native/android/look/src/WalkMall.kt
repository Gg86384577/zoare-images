package tw.zoare.mall

import tw.zoare.mall.brain.*

// 我的商城：開店、上架改價、整理喊單、自己的商品、裝潢、設定、客人在店裡下單，一趟一趟自己按過去。

/** 已經開好店、有商品有喊單的那一家（示範） */
private fun Walker.mall() { login(); act("demoMall"); tap("我的商城"); see("小美選物") }
internal val MALLS = listOf(
    Trip("開自己的商城") {
        login(); tap("我的商城"); see("VIP 才能開"); tap("示範：用 VIP 身分看看"); see("第 1 步，共 3 步"); tap("下一步：選樣子"); see("先幫你的商城取個名字"); type("店名", "小安選物店"); check(!has("先幫你的商城取個名字"), "名字寫了還在紅字"); hush()
        tap("下一步：選樣子"); see("第 2 步"); tap("粉紅小誌"); tap("草地綠"); see("現在是 草地綠"); tap("上一步"); see("第 1 步", "小安選物店"); tap("下一步：選樣子"); see("現在是 草地綠"); tap("下一步：怎麼賣")
        see("第 3 步", "賺 NT$191"); tap("預購薄利"); until("換了公式，試算沒有變") { !has("賺 NT$191") }; val plats = listOf("LINE 社群", "FB 社團", "IG", "Threads", "蝦皮", "7-11 賣貨便"); for (x in plats) if (on(x)) { tap(x); until("「$x」取消不掉") { !on(x) } }
        tap("開店"); see("至少選一個平台"); check(!has("開張了"), "一個平台都沒選也開了"); tap("蝦皮"); until("「蝦皮」選不起來") { on("蝦皮") }; tap("開店"); see("「小安選物店」開張了", "15 款"); pic("born"); tap("全部上架（15 款）"); see("款在賣", "商城設定", "我上架的商品"); check(has("15 款在賣"), "全部上架之後不是 15 款")
    },
    Trip("上架、換公式") {
        mall(); tap("上架叫過的貨"); see("7 款可以上架"); tap("上架：大眼蛙 橡膠鑰匙圈"); see("已上架，賣 NT$409", "6 款可以上架", "在賣 11 款"); tap("復原"); see("7 款可以上架", "在賣 10 款"); tap("上架：大眼蛙 橡膠鑰匙圈"); see("6 款可以上架")
        see("進貨價 NT$361，售價 NT$509"); tap("進貨價 NT$361"); see("售價怎麼算的", "知道了"); tap("換公式", -1); see("日本現貨用哪個公式"); tap("預購薄利"); see("日本現貨改套「預購薄利」", "進貨價 NT$361，售價 NT$430"); check(has("進貨價 NT$291，售價 NT$409"), "已經上架的那一款也跟著改價了")
        tap("回我的商城"); see("款在賣"); check(shell.path.isEmpty(), "沒有回到商城首頁")
    },
    Trip("改售價、下架") {
        mall(); tap("史努比 校車造型面紙套，售價"); see("你的售價", "賺 NT$212"); tap("自己訂價"); see("NT$739"); type("你要賣多少", "888"); see("賺 NT$361"); hush(); tap("蝦皮"); see("上架的商品"); tap("複製文案"); check("NT$888" in desk.copied.last() && "史努比" in desk.copied.last(), "文案上不是新的價錢：${desk.copied.last()}")
        check(listOf("進貨", "成本", "利潤").none { it in desk.copied.last() }, "文案裡有不該給客人看的字"); tap("這款在賣"); see("先不賣"); tap("這款在賣"); gone("先不賣"); pass(6000); tap("下架這款"); see("下架這款？"); tap("先不要"); gone("下架這款？"); check(shell.path.isNotEmpty(), "按了先不要，頁面卻關了")
        tap("下架這款"); see("下架這款？"); tap("下架", -1); see("9 款在賣"); check(shell.path.isEmpty() && !has("史努比 校車造型面紙套，售價"), "下架了還在"); tap("復原"); see("10 款在賣", "史努比 校車造型面紙套，售價")
    },
    Trip("整理喊單") {
        mall(); tap("整理喊單"); see("件喊單 12"); tap("貼上示範留言"); tap("自動整單"); see("記下這 7 筆", "要你看一下 2 筆"); tap("選商品"); see("小魚要的是哪一款"); tap("緞面蝴蝶結髮圈"); gone("小魚要的是哪一款"); see("記下這 8 筆"); tap("記下這 8 筆"); see("記下 8 筆了", "件喊單 21", "有 1 則還是看不懂"); tap("不算 Ken 這一筆"); gone("還是看不懂")
        tap("照客人"); see("糖糖媽"); tap("複製給他的訊息"); check("皮卡丘" in desk.copied.last() && "NT$" in desk.copied.last(), "給客人的訊息不對：${desk.copied.last()}"); check(listOf("進貨", "成本", "利潤").none { it in desk.copied.last() }, "給客人的訊息裡有進貨價")
        tap("加進購物車"); see("加進購物車了：2 款", "2 樣・9 件"); check(shell.tab == "cart", "沒有到購物車"); tap("我的商城"); see("去購物車結帳"); tap("這團結束"); see("這團結束了？"); tap("還沒", -1); gone("這團結束了？"); see("件喊單 21"); tap("這團結束"); see("這團結束了？"); tap("結束這一團"); see("上一團結束了", "賣掉 21 件", "上一團欠的"); tap("復原"); see("件喊單 21")
    },
    Trip("自己的商品") {
        mall(); tap("自己的商品"); see("2 款自己的商品"); tap("加一個商品"); see("加我自己的商品"); type("商品名稱", "手縫小貓"); tap("返回"); see("還沒存，要離開嗎？"); tap("繼續填"); gone("還沒存，要離開嗎？"); check(has("手縫小貓"), "按了繼續填，字卻不見了"); back(); see("還沒存，要離開嗎？"); tap("繼續填")
        hush(); tap("存好並上架"); see("填一個售價"); type("售價，元", "350"); type("進貨價（可以不填），元", "120"); see("NT$230", "利潤 66%"); hush(); tap("用公式算售價"); see("用哪個公式算售價", "NT$169"); tap("女裝"); gone("用哪個公式算售價"); see("190"); tap("不限量"); see("有幾件"); type("例：奶茶、雪白", "奶茶"); type("材質", "棉"); hush()
        tap("存好並上架"); see("3 款自己的商品", "手縫小貓"); check(shell.path.last().name == "library", "存好了沒有回到商品庫"); tap("改「手縫小貓」"); see("改商品", "奶茶"); check(!has("還沒存"), "剛打開就說還沒存"); tap("返回"); see("3 款自己的商品")
    },
    Trip("裝潢") {
        mall(); go("storefront"); check("全部" in sweep(), "店面一開始沒有分類那一排"); tap("返回"); tap("裝潢店面"); see("一鍵換風格"); roof = 440; tap("粉紅小誌"); see("換成「粉紅小誌」"); tap("復原"); pass(300); tap("顏色"); see("現在是 牛皮紙"); tap("天空藍"); see("現在是 天空藍"); tap("門面"); type("店名", ""); hush(); tap("楷書"); see("店名不能空白，已經放回原本的名字", "小美選物"); type("店名", "小美的店"); hush()
        tap("商品"); see("商品怎麼排"); tap("清單"); until("排法沒有換") { on("清單") }; tap("內容"); type("公告", "週末有小市集"); hush();
        fun order() = whole().filter { it.startsWith("放「") }
        check(order().first() == "放「公告」這一段", "一開始公告不在最前面"); tap("公告往下移"); until("公告沒有往下") { order().getOrNull(1) == "放「公告」這一段" }; tap("放「分類」這一段"); until("分類關不掉") { !on("放「分類」這一段") }
        roof = 130; tap("看客人的畫面"); see("小美的店"); val seen = sweep(); check(seen.any { "週末有小市集" in it }, "公告沒有換上去：$seen"); check("全部" !in seen, "關掉的分類，客人還看得到")
    },
    Trip("客人在店裡下單") {
        mall(); tap("看客人的畫面"); see("客人看到的樣子"); tap("喊 +1：史努比 校車造型面紙套"); see("要幾件", "下單・1 件 NT$739"); tap("增加一件"); see("下單・2 件 NT$1,478"); tap("下單・2 件"); see("填資料，送出訂單"); type("名字", ""); tap("送出訂單"); see("名字"); check(!has("送出去了") && has("填資料"), "沒寫名字也送出去了")
        type("名字", "小晴"); type("LINE ID 或電話", "@sunny"); hush(); tap("面交"); see("免運費"); tap("送出訂單"); see("小美選物"); gone("填資料，送出訂單"); tap("關閉"); gone("填資料"); tap("返回"); tap("整理喊單"); see("件喊單 14"); tap("照客人"); see("小晴")
    },
    Trip("商城設定") {
        mall(); tap("商城設定"); see("改了就存"); type("店名", ""); hush(); tap("LINE ID"); see("店名不能空白，已經幫你放回原本的名字。"); type("店名", "小美二店"); tap("LINE ID"); hush(); tap("7-11 店到店的運費增加"); see("NT$65"); tap("營業中"); see("休息中"); tap("看客人看到的樣子"); see("小美二店"); check(!has("喊 +1"), "休息中還能喊單"); tap("返回"); see("休息中"); tap("營業中"); gone("休息中")
        tap("蝦皮"); see("手續費"); tap("關閉"); tap("重新體驗開店"); see("重新體驗開店？"); tap("先留著"); gone("重新體驗開店？"); see("小美二店"); tap("返回"); see("小美二店")
    },
)

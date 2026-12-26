#!/usr/bin/env python3
"""重建 app 的示範商品。

從 repo 根目錄的 catalog.json、img/、women/、women.js、daigou-catalog.js 挑出一小批真實商品，
轉成「只有客人可以看的欄位」的 app/data/catalog.json，並把圖縮小放到 app/media/p/。

    python3 app/tools/build_demo.py

要守的線（腳本最後會自己檢查一次）：
- 輸出裡不能有進價、廠商名、品番、JAN、日幣／人民幣／韓元、匯率。
- 商品代號用 p001、w01、d01 這種不透明代號。
- 挑哪些商品寫在 picks.json，用雜湊代號（不寫廠商品番）。
"""
import hashlib, json, math, os, re, subprocess, sys

from PIL import Image

TOOLS = os.path.dirname(os.path.abspath(__file__))
APP = os.path.dirname(TOOLS)
ROOT = os.path.dirname(APP)
OUT_IMG = os.path.join(APP, "media", "p")
MAX_SIDE = 640

# ---------- 小工具 ----------
# 廠商名（跟 mask.js 同一份）：客人看得到的字裡一律拿掉
VENDOR = re.compile(
    r"^309(?=\s)|(?<![A-Za-z])(?:Kamio|CRUX|T['’]s ?Factory|Nakajima|J['’]s ?Planning|NIC|Marimo ?Craft|Unic|OST|A ?Planning|Sun ?Arrow|Hatakeyama|K-company|RE-MENT|Bushiroad|Ensky|GPS|Dreams|F-?toys|PARADE|Tomantoys|FuRyu|Eikoh|SEGA)(?![A-Za-z])"
    r"|萬代南夢宮|萬代|バンダイ|三英貿易|三英|畠山|森本產業|森本|中央煽賣|フリュー|リーメント", re.I)


# 量詞「只」是簡體寫法帶過來的（雙只、兩只）；台灣寫「隻」。只改數量詞後面的那個字，「只有」「只要」不動
LEAD_WORDS = re.compile(r"叫貨|週到|天到|到貨|湊")     # 規格裡講交期、叫貨的那一段
COUNTER_ZHI = re.compile(r"(?:(?<=[雙兩二三四五六七八九十幾每0-9])|(?<=(?<!唯)一))只(?![有要能是需賣剩限會收做可用在好])")


def scrub(s):
    s = VENDOR.sub("", str(s or ""))
    s = re.sub(r"（\s*）|\(\s*\)|【\s*】", "", s)
    s = COUNTER_ZHI.sub("隻", s)
    return re.sub(r"\s{2,}", " ", s).strip()


def key_of(it):
    return (it.get("b") or "") + "|" + (it.get("code") or it.get("jan") or it.get("n"))


def sid(it):
    return hashlib.sha1(key_of(it).encode("utf-8")).hexdigest()[:12]


def h(s, mod):
    """穩定的假亂數：同一個字串永遠得到同一個數"""
    return int(hashlib.sha1(str(s).encode("utf-8")).hexdigest()[:8], 16) % mod


def moq_of(it):
    try:
        n = float(it.get("moq") or 0)
        if n:
            return int(n)
    except ValueError:
        pass
    pack = it.get("pack") or ""
    if "盲盒" in pack:
        return 0
    m = re.search(r"(\d+)", pack)
    return int(m.group(1)) if m else 0


def pack_n(it):
    m = re.search(r"(?:整盒|整箱)\s*(\d+)\s*(?:個|件)", it.get("pack") or "")
    return int(m.group(1)) if m else 0


# 可以「少量叫貨」的貨源（跟 shop.js 的 SG_MFR 同一份規則）
SG_MFR = re.compile(r"^(309 |Nakajima|Kamio|CRUX|T's Factory|J's Planning|NIC|森本|Hatakeyama|(三麗鷗|拉拉熊|小矮人圖鑑|角落生物) 生活雜貨$|日本角色雜貨$|A Planning|OST|三麗鷗 (出門毛茸茸風|黑色螢光系列|黑白單色系列))")


def sg_unit(it):
    pb = it.get("pb") or {}
    # 商品檔收好以後沒有 pb：沒寫出貨國的就是日本
    if not it.get("g") or it.get("alt") or it.get("hid") or it.get("org") or (pb.get("c") or "JPY") != "JPY" or not SG_MFR.search(it.get("b") or ""):
        return 0
    pack = it.get("pack") or ""
    if pack_n(it) or "盲盒" in pack or (it.get("st") or "").startswith("現貨"):
        return 0
    m = re.search(r"[（(]\s*(\d+)\s*[)）]\s*$", pack)
    return (int(m.group(1)) if m else 0) or moq_of(it) or 0


# 同一家廠商 → 同一個湊單組（對客人只給代號）
MFR = [(r"^309 ", "a"), (r"^CRUX", "b"), (r"^Nakajima", "c"), (r"^T's Factory", "d"), (r"^Kamio", "e"), (r"^J's Planning", "f"),
       (r"^萬代", "g"), (r"^角色雜貨・背包|^企鵝家族", "h"), (r"^OST", "i"), (r"^A Planning", "j"), (r"^Sun Arrow", "k"),
       (r"^Hatakeyama|^(三麗鷗|拉拉熊|小矮人圖鑑|角落生物) 生活雜貨$|^日本角色雜貨$", "l"), (r"^三英貿易|^(寶可夢 |日本)絨毛娃娃$", "m"),
       (r"^森本", "n"), (r"^日本現貨", "o"), (r"^RE-MENT", "p"), (r"^三麗鷗 (出門毛茸茸風|黑色螢光系列|黑白單色系列)|^幽遊白書", "q"), (r"^Marimo", "r"),
       (r"^San-X", "s"), (r"^Ensky", "t"), (r"^GPS", "u"), (r"^PARADE", "v"), (r"^NIC", "w"), (r"^Smiski", "x"), (r"^Tomantoys", "y")]


def mfr_key(b):
    b = b or ""
    for rx, k in MFR:
        if re.search(rx, b):
            return k
    return "z" + hashlib.sha1(b.split(" ")[0].encode("utf-8")).hexdigest()[:4]


def origin_of(it):
    return it.get("org") or ("cn" if (it.get("pb") or {}).get("c") == "CNY" else "jp")


def save_img(src, dest, crop=None):
    """縮到最長邊 640、存成 JPEG。白底商品照補成白底；穿搭照照原樣。"""
    im = Image.open(src)
    if im.mode in ("RGBA", "LA", "P"):
        im = im.convert("RGBA")
        bg = Image.new("RGB", im.size, (255, 255, 255))
        bg.paste(im, mask=im.split()[-1])
        im = bg
    else:
        im = im.convert("RGB")
    if crop:
        w, hh = im.size
        im = im.crop((int(w * crop[0]), int(hh * crop[1]), int(w * crop[2]), int(hh * crop[3])))
    if max(im.size) > MAX_SIDE:
        im.thumbnail((MAX_SIDE, MAX_SIDE), Image.LANCZOS)
    im.save(dest, "JPEG", quality=84, optimize=True, progressive=True)
    # 四個角都接近白色 → 白底商品照；不是的話回報「這是情境照」
    w, hh = im.size
    corners = [im.getpixel(xy) for xy in ((2, 2), (w - 3, 2), (2, hh - 3), (w - 3, hh - 3))]
    return sum(1 for c in corners if min(c) < 245) >= 3


SHARP_OK = 800   # 邊緣的變異數；比這個小的是偏糊的照片（廠商給的原圖就小）


def sharpness(it):
    """照片清不清楚（邊緣越多、數字越大）。讀不到圖就當成糊的。"""
    try:
        from PIL import ImageFilter, ImageStat
        im = Image.open(os.path.join(APP, it["img"])).convert("L")
        return ImageStat.Stat(im.filter(ImageFilter.FIND_EDGES)).var[0]
    except Exception:
        return 0


# ---------- 批發：分類、類型、角色 ----------
CATS_JP = [("sanrio", "三麗鷗"), ("chiikawa", "吉伊卡哇"), ("snoopy", "史努比"), ("pokemon", "寶可夢"), ("sanx", "角落生物・拉拉熊"),
           ("mofusand", "mofusand"), ("blind", "盒玩・盲盒"), ("plush", "絨毛娃娃"), ("kr", "韓國現貨"), ("cn", "中國現貨"), ("clr", "跳樓大拍賣")]
GRP2CAT = {"三麗鷗": "sanrio", "吉伊卡哇": "chiikawa", "史努比": "snoopy", "寶可夢": "pokemon", "角落生物・拉拉熊": "sanx", "mofusand": "mofusand",
           "盒玩": "blind", "絨毛娃娃": "plush", "韓國現貨": "kr", "中國現貨": "cn", "清倉": "clr"}
# 從品名認角色（前面的優先）
SERIES = [("美樂蒂", "美樂蒂"), ("酷洛米", "酷洛米"), ("大耳狗", "大耳狗"), ("布丁狗", "布丁狗"), ("帕恰狗", "帕恰狗"), ("人魚漢頓", "人魚漢頓"), ("酷企鵝", "酷企鵝"),
          ("大眼蛙", "大眼蛙"), ("巧克力貓", "巧克力貓"), ("花小兔", "花小兔"), ("丹尼爾", "丹尼爾"), ("棉花糖小貓", "棉花糖小貓"), ("貝克鴨", "貝克鴨"), ("小綿羊", "Piano 小綿羊"), ("吉伊卡哇", "吉伊卡哇"), ("史努比", "史努比"),
          ("寶可夢", "寶可夢"), ("角落生物", "角落生物"), ("拉拉熊", "拉拉熊"), ("mofusand", "mofusand"), ("星之卡比", "星之卡比"), ("瑪利歐", "超級瑪利歐"),
          ("動物森友會", "動物森友會"), ("飛天小女警", "飛天小女警"), ("湯姆貓", "湯姆貓與傑利鼠"), ("SPY×FAMILY", "SPY×FAMILY"), ("柯南", "名偵探柯南"),
          ("夢奇奇", "夢奇奇"), ("小熊學校", "小熊學校"), ("Kitty", "Hello Kitty"), ("三麗鷗", "三麗鷗")]
SERIES_CAT = {"美樂蒂": "sanrio", "酷洛米": "sanrio", "大耳狗": "sanrio", "布丁狗": "sanrio", "帕恰狗": "sanrio", "人魚漢頓": "sanrio", "酷企鵝": "sanrio",
              "大眼蛙": "sanrio", "巧克力貓": "sanrio", "花小兔": "sanrio", "丹尼爾": "sanrio", "棉花糖小貓": "sanrio", "貝克鴨": "sanrio", "Piano 小綿羊": "sanrio", "Hello Kitty": "sanrio", "三麗鷗": "sanrio",
              "吉伊卡哇": "chiikawa", "史努比": "snoopy", "寶可夢": "pokemon", "角落生物": "sanx", "拉拉熊": "sanx", "mofusand": "mofusand"}
TYPES = [("盒玩・盲盒", r"盲盒|盲款|盒玩"), ("包袋・收納", r"收納|束口袋|環保袋|托特包|票卡夾|瓶套|小包|包$"), ("吊飾・鑰匙圈", r"吊飾|掛件|鑰匙圈|防塵塞|徽章"),
         ("絨毛娃娃", r"娃娃|玩偶|公仔|絨毛|毛絨|全明星"), ("生活雜貨", r"髮梳|鏡子|水杯|髮箍")]
# 同款不同角色／不同裝扮：同一組可以在商品頁互相切換
FAMS = [("吉伊卡哇×三麗鷗 絨毛珠鏈吊飾", r"^吉伊卡哇×三麗鷗 絨毛珠鏈吊飾 (.+)$"), ("吉伊卡哇×三麗鷗 絨毛公仔", r"^吉伊卡哇×三麗鷗 絨毛公仔 (.+)$"),
        ("吉伊卡哇 絨毛公仔", r"^吉伊卡哇 絨毛公仔 (.+)$"), ("寶可夢 全明星系列", r"^寶可夢 全明星系列 (.+?) ?\(S\)$"),
        ("三麗鷗 8cm 吊飾（韓國正版）", r"^三麗鷗 (.+) 8cm 吊飾（韓國正版）$"), ("三麗鷗 13cm 玩偶（韓國正版）", r"^三麗鷗 (.+) 13cm 玩偶（韓國正版）$"),
        ("迷你毛絨掛件（愛心登山扣）", r"^(.+) 迷你毛絨掛件（愛心登山扣）$"), ("史努比 金屬磁鐵", r"^史努比 金屬磁鐵 (.+)$")]


def series_of(name, fallback):
    for kw, s in SERIES:
        if kw.lower() in name.lower():
            return s
    return fallback


def type_of(name):
    for t, rx in TYPES:
        if re.search(rx, name):
            return t
    return "生活雜貨"


def retail_of(g):
    """建議售價：進貨價的 1.5 倍左右，尾數 9（只是給小賣家參考）"""
    return int(math.ceil(g * 1.5 / 10.0) * 10 - 1)


def ship_in_days(it, seed):
    """預購：幾天後出貨（示範用相對天數，什麼時候打開都合理）"""
    return 18 + h("ship" + seed, 5) * 9          # 18、27、36、45、54 天後


def build_wholesale(cat, picks, sized=()):
    """picks 是第一批（代號、湊單組、熱賣名次都照它排）；sized 是後來加的「廠商有寫尺寸」的商品，接在後面，前面的不會跟著變"""
    first = len(picks)
    picks = list(picks) + list(sized)
    by = {sid(r): r for r in cat}
    rows = []
    for p in picks:
        r = by.get(p["sid"])
        if not r:
            print("找不到商品（可能已下架）：", p["sid"], file=sys.stderr)
            continue
        rows.append((p, r))
    newest = max(r.get("ad") or "2026-01-01" for _, r in rows[:first])

    def days_ago(ad):
        y, m, d = [int(x) for x in (ad or newest).split("-")]
        ny, nm, nd = [int(x) for x in newest.split("-")]
        import datetime
        return (datetime.date(ny, nm, nd) - datetime.date(y, m, d)).days + 1

    items, pool_of = [], {}
    for i, (p, r) in enumerate(rows):
        iid = "p%03d" % (i + 1)
        name = p.get("name") or scrub(r["n"])          # 原本的品名看不懂的（縮寫、代號），挑的時候給一個看得懂的
        org = origin_of(r)
        clr = p["grp"] == "清倉"
        unit = pack_n(r) or moq_of(r) or 3
        pack = r.get("pack") or ""
        blind = "盲盒" in pack
        whole = bool(pack_n(r)) or blind
        if blind:
            pack_text = "盲盒整盒 %d 個・隨機出貨" % unit
        elif whole:
            pack_text = "整箱 %d 個" % unit
        elif unit == 1:
            pack_text = "1 個起"
        else:
            pack_text = "%d 個起，每次加 %d 個" % (unit, unit)
        st = r.get("st") or ""
        pre = "預購" in st
        series = series_of(name, p.get("series") or p["grp"])
        cat_id = GRP2CAT[p["grp"]]
        cats = [cat_id]
        extra = SERIES_CAT.get(series)
        if extra and extra not in cats:
            cats.append(extra)
        it = {"id": iid, "line": "jp", "name": name, "series": series, "cat": cat_id, "cats": cats, "type": type_of(name),
              "img": "media/p/%s.jpg" % iid, "g": int(r["g"]), "v": int(r.get("v") or r["g"]), "unit": unit, "packText": pack_text,
              "origin": org, "stock": "pre" if pre else "now", "addedAgo": days_ago(r.get("ad")) if i < first else 2 + h("ad" + p["sid"], 24), "retail": retail_of(int(r["g"]))}
        if whole:
            it["boxed"] = True
        if pre:
            it["shipIn"] = ship_in_days(r, p["sid"])
        if clr:
            it["clr"] = True
            it["v"] = it["g"]
            if r.get("stk"):
                it["left"] = int(r["stk"])
        # 規格只留商品本身的事；交期、叫貨方式由標示和湊單進度來講（示範的出貨時間是另外給的，留著兩邊會打架）
        spec = "・".join(x for x in scrub(r.get("spec") or "").split("・") if x and not LEAD_WORDS.search(x))
        if spec and spec not in name:
            it["spec"] = spec
        # 日本商品才要湊單（同一家廠商一組）；韓國、中國現貨和跳樓大拍賣不用
        if org == "jp" and not clr:
            it["_m"] = mfr_key(r.get("b"))
            su = sg_unit(r)
            if su and (h("sg" + p["sid"], 5) < 2 or (i >= first and unit >= 36)):          # 示範只留一部分有「少量叫貨」；一箱很多個的都給
                it["small"] = {"g": int(math.ceil(it["g"] * 1.05)), "v": int(math.ceil(it["v"] * 1.05)), "unit": su}
        for fam, rx in FAMS:
            m = re.match(rx, name)
            if m:
                it["fam"], it["variant"] = fam, m.group(1).strip()
        src = (r.get("img") or "").split("/")[-1].split("?")[0]
        if save_img(os.path.join(ROOT, "img", src), os.path.join(OUT_IMG, iid + ".jpg")):
            it["photo"] = True
        items.append(it)

    # 同款只剩一個的就不算同款
    count = {}
    for it in items:
        if it.get("fam"):
            count[it["fam"]] = count.get(it["fam"], 0) + 1
    for it in items:
        if it.get("fam") and count[it["fam"]] < 2:
            del it["fam"], it["variant"]

    # 湊單組：代號（湊單組 A7）＋示範進度
    PCTS = [72, 38, 91, 15, 56, 100, 64, 83, 27, 45, 47, 68]
    # 商品一樣多的廠商再照名字排，每次重建的結果才會一樣（不然集合的順序每次跑都不同，湊單組代號會互換）
    # 後來加的廠商排在最後面，前面的組別、進度都不變
    base = [it for it in items[:first] if it.get("_m")]
    keys = sorted({it["_m"] for it in base}, key=lambda k: (-sum(1 for it in base if it["_m"] == k), k))
    keys += sorted({it["_m"] for it in items if it.get("_m")} - set(keys))
    pools = []
    for n, k in enumerate(keys):
        pid = "g%02d" % (n + 1)
        pct = PCTS[n % len(PCTS)]
        label = "湊單組 %s%d" % ("ABCDEFGHJKLMNPQRSTUVWXYZ"[h("L" + k, 24)], 1 + h("N" + k, 9))
        while any(x["label"] == label for x in pools):
            label = label[:-1] + str((int(label[-1]) % 9) + 1)
        state = "open" if pct < 100 else ("ordered" if sum(1 for x in pools if x["pct"] >= 100) else "full")
        pools.append({"id": pid, "label": label, "pct": pct, "kind": "normal", "target": "約 NT$30,000", "state": state})
        pool_of[k] = pid
    for it in items:
        k = it.pop("_m", None)
        if k:
            it["pool"] = pool_of[k]
            if it.get("small"):
                spid = "s-" + it["id"]
                short = it["name"].split(" · ")[0]
                short = short if len(short) <= 14 else short[:14] + "…"
                pools.append({"id": spid, "label": "少量・" + short, "pct": 20 + h("sp" + it["id"], 7) * 10, "kind": "small", "target": "約 NT$10,000", "state": "open"})
                it["small"]["pool"] = spid

    # 熱賣名次、快結單（示範）
    # 名次是示範用的（不是真的銷量）：照片清楚的排前面，客人第一眼看到的才不會是糊的圖
    # 第一批的先後不變，後來加的照挑的時候給的名次插進去
    order = sorted([it for it in items[:first] if not it.get("clr")], key=lambda it: (0 if sharpness(it) >= SHARP_OK else 1, h("hot" + it["name"].replace("隻", "只"), 100000)))
    for p, it in sorted([(p, it) for (p, _), it in zip(rows[first:], items[first:]) if p.get("hot")], key=lambda x: x[0]["hot"]):
        order.insert(p["hot"] - 1, it)
    for rank, it in enumerate(order[:24]):
        it["hot"] = rank + 1
    closable = sorted([it for it in items[:first] if it.get("pool")], key=lambda it: h("close" + it["name"], 100000))
    for hours, it in zip([5, 19, 27, 41, 52, 68, 92, 130], closable):
        it["closeIn"] = hours
    return items, pools


# ---------- 女裝批發 ----------
W_CATS = [("w-kr", "韓國新品", "kr"), ("w-new", "新款羽絨", "new"), ("w-more", "更多款式（私訊報價）", None)]
W_PICKS = ["R01", "R02", "R03", "R05", "R06", "R07", "R08", "R09", "D01", "D02", "D05", "D07", "D08", "D11", "D13", "D17", "W14", "W20", "W31"]


def build_women():
    src = open(os.path.join(ROOT, "women.js"), encoding="utf-8").read()
    m = re.search(r"const ITEMS = (\[.*?\]);?\n", src, re.S)
    styles = {x["id"]: x for x in json.loads(m.group(1))}
    items = []
    for i, sid_ in enumerate(W_PICKS):
        s = styles.get(sid_)
        if not s:
            print("找不到女裝款式：", sid_, file=sys.stderr)
            continue
        iid = "w%02d" % (i + 1)
        quote = not s.get("p")
        cat_id = "w-more" if quote else ("w-kr" if s["c"] == "kr" else "w-new")
        sz = s.get("sz") or "F"
        head, _, detail = sz.partition("｜")
        sizes = [x.strip() for x in head.split("/") if x.strip()] or ["F"]
        mat = re.sub(r"[・，]?\s*韓國(東大門)?新品.*$", "", s.get("m") or "").strip("・， ")
        spec = "｜".join(x for x in [detail.strip(), mat] if x)
        it = {"id": iid, "line": "women", "name": s["n"], "series": dict((c, n) for c, n, _ in W_CATS)[cat_id], "cat": cat_id, "cats": [cat_id],
              "type": s.get("g") or "外套", "img": "media/p/%s.jpg" % iid, "photo": True, "g": int(s.get("p") or 0), "v": int(s.get("v") or 0),
              "unit": 1, "min": 2, "packText": "每款 2 件起，可以混色", "origin": "kr" if s["c"] == "kr" else "cn", "stock": "now",
              "addedAgo": 2 + h("wa" + sid_, 26), "colors": [c.strip() for c in s["co"].split("、") if c.strip()], "sizes": sizes}
        if spec:
            it["spec"] = spec
        if quote:
            it["quote"] = True
        else:
            it["retail"] = retail_of(it["g"])
        save_img(os.path.join(ROOT, "women", s["img"]), os.path.join(OUT_IMG, iid + ".jpg"))
        items.append(it)
    order = sorted([it for it in items if not it.get("quote")], key=lambda it: h("whot" + it["name"], 100000))
    for rank, it in enumerate(order[:8]):
        it["hot"] = rank + 1
    return items


# ---------- 代購 ----------
# 匯率只在這裡用來換算成新台幣，不會寫進輸出（跟現有系統的算法一樣：請我們買 ×1.03×1.15 無條件進位；自己買只收代購費 ×0.15×1.03 四捨五入）
RATE = {"JPY": 0.21, "KRW": 0.0271, "TWD": 1}


def buy_price(price, cur):
    return int(price) if cur == "TWD" else int(math.ceil(price * RATE[cur] * 1.03 * 1.15 - 1e-9))


def self_fee(price, cur):
    return int(round(price * RATE[cur] * 0.15 * 1.03 + 1e-9))


D_PICKS = [
    {"src": "HKTC01", "name": "韓國便利商店限定 Hello Kitty 聖誕樹抱枕組", "series": "Hello Kitty", "imgs": ["dg_hktc01_1.jpg"], "price": 75900, "cur": "KRW", "mode": "buy",
     "variants": ["聖誕樹抱枕組"], "note": "韓國當地限定款，下單後我們去門市買。不保證一定有貨，沒買到全額退款。"},
    {"src": "CHIK01", "name": "吉伊卡哇 Pocket 白雪公主系列 絨毛吊飾", "series": "吉伊卡哇", "imgs": ["dg_chik01_8.jpg"], "crop": (0, 0, 1, 0.9), "photo": True, "price": 2200, "cur": "JPY", "mode": "self",
     "variants": ["吉伊卡哇", "小八貓", "烏薩奇", "小桃", "栗子饅頭", "海獺", "獅薩"], "vimgs": ["dg_chik01_%d.jpg" % n for n in range(1, 8)], "limit": 1, "closeIn": 52,
     "note": "官方規定每次結帳每款限 1 個，所以由你自己在官網下單；我們給你購買教學、日本收件地址，到貨後幫你寄回台灣。"},
    {"src": "CKPW01", "name": "吉伊卡哇 星星發光 Type-C 防塵塞（第 2 彈）", "series": "吉伊卡哇", "imgs": ["dg_ckpw01_1.jpg"], "price": 1848, "cur": "JPY", "mode": "buy",
     "variants": ["飛鼠", "栗子饅頭", "海獺", "獅薩", "古本屋"], "closeIn": 96, "note": "日本官方商店商品，下單後我們代買。"},
    {"src": "CKMK01", "name": "吉伊卡哇 立體絨毛鑰匙圈", "series": "吉伊卡哇", "imgs": ["dg_ckmk01_1.jpg"], "price": 4500, "cur": "JPY", "mode": "buy",
     "variants": ["吉伊", "小八", "兔兔"], "openIn": 20, "closeIn": 20 + 72, "totalLimit": 30, "note": "開放下單後我們代為搶購，沒買到全額退款。"},
    {"src": "MCLV01", "name": "韓國 Maison Clover 淡香精 50ml", "series": "韓國香氛", "imgs": ["dg_mclv01_1.jpg"], "photo": True, "price": 68400, "cur": "KRW", "mode": "buy",
     "variants": ["Keep Me Close 50ml"], "spec": "容量 50ml", "note": "下單前會先幫你確認有沒有貨；確認沒貨就全額退款。"},
]


def build_daigou():
    items = []
    for i, d in enumerate(D_PICKS):
        iid = "d%02d" % (i + 1)
        kr = d["cur"] == "KRW"
        imgs, photo = [], False
        for n, f in enumerate(d["imgs"]):
            name = iid + ("" if n == 0 else "-%d" % (n + 1)) + ".jpg"
            is_photo = save_img(os.path.join(ROOT, "img", f), os.path.join(OUT_IMG, name), crop=d.get("crop"))
            photo = photo or (n == 0 and is_photo)
            imgs.append("media/p/" + name)
        buy, fee = buy_price(d["price"], d["cur"]), self_fee(d["price"], d["cur"])
        variants = []
        for n, vn in enumerate(d["variants"]):
            v = {"id": "v%d" % (n + 1), "name": vn, "buy": buy, "fee": fee}
            if d["mode"] == "self":
                v["official"] = int(round(d["price"] * RATE[d["cur"]]))      # 官網定價換算成新台幣（大約）
            if d.get("limit"):
                v["limit"] = d["limit"]
            if d.get("vimgs"):
                name = "%s-v%d.jpg" % (iid, n + 1)
                save_img(os.path.join(ROOT, "img", d["vimgs"][n]), os.path.join(OUT_IMG, name))
                v["img"] = "media/p/" + name
            variants.append(v)
        dg = {"mode": d["mode"], "variants": variants, "note": d["note"]}
        for k in ("totalLimit", "openIn", "closeIn"):
            if d.get(k) is not None:
                dg[k] = d[k]
        price = fee if d["mode"] == "self" else buy
        cat_id = "dg-kr" if kr else "dg-jp"
        items.append({"id": iid, "line": "daigou", "name": d["name"], "series": d["series"], "cat": cat_id, "cats": [cat_id], "type": "代購",
                      "img": imgs[0], "imgs": imgs + [v["img"] for v in variants if v.get("img")], "g": price, "v": price, "unit": 1,
                      "packText": "每款限 %d 個" % d["limit"] if d.get("limit") else "1 個起", "origin": "kr" if kr else "jp", "stock": "pre",
                      "addedAgo": 1 + i * 2, "hot": i + 1, "dg": dg})
        if photo or d.get("photo"):
            items[-1]["photo"] = True
        if d.get("spec"):
            items[-1]["spec"] = d["spec"]
    return items


# ---------- 檢查：輸出裡不能有不該給客人看的東西 ----------
FORBIDDEN = re.compile(r"日幣|日圓|人民幣|韓元|韓幣|匯率|進價|成本|利潤|品番|JAN|JPY|KRW|CNY|RMB|¥|￥|₩|円")


def audit(data, cat):
    text = json.dumps(data, ensure_ascii=False)
    bad = sorted(set(FORBIDDEN.findall(text)))
    if bad:
        raise SystemExit("輸出裡有不該出現的字：%s" % bad)
    if VENDOR.search(" ".join(it["name"] + " " + it.get("spec", "") + " " + it["series"] for it in data["items"])):
        raise SystemExit("輸出裡有廠商名")
    codes = set()
    for r in cat:
        for k in ("code", "jan"):
            v = str(r.get(k) or "")
            if len(v) >= 6:
                codes.add(v)
    for it in data["items"]:
        for k, v in it.items():
            if isinstance(v, str):
                for c in re.findall(r"[A-Za-z0-9_-]{6,}", v):
                    if c in codes:
                        raise SystemExit("輸出裡有品番或條碼：%s（%s）" % (c, it["id"]))
    for it in data["items"]:
        if it["line"] != "daigou" and not it.get("quote"):
            assert it["g"] > 0 and it["v"] > 0 and it["v"] <= it["g"], it
        assert it["unit"] >= 1 and os.path.exists(os.path.join(APP, it["img"])), it["id"]
        assert it["origin"] in ("jp", "kr", "cn") and it["stock"] in ("now", "pre")
        if it["stock"] == "pre" and it["line"] == "jp":
            assert it.get("shipIn"), it["id"]


def main():
    os.makedirs(OUT_IMG, exist_ok=True)
    for f in os.listdir(OUT_IMG):
        if f.endswith(".jpg"):
            os.remove(os.path.join(OUT_IMG, f))
    cat = json.load(open(os.path.join(ROOT, "catalog.json"), encoding="utf-8"))
    picks = json.load(open(os.path.join(TOOLS, "picks.json"), encoding="utf-8"))
    jp, pools = build_wholesale(cat, picks["wholesale"], picks.get("sized", []))
    women = build_women()
    daigou = build_daigou()
    items = jp + women + daigou

    cats = []
    for cid, cname in CATS_JP:
        mine = [it for it in jp if cid in it["cats"]]
        if mine:
            cats.append({"id": cid, "name": cname, "line": "jp", "img": mine[0]["img"], "count": len(mine)})
    for cid, cname, _ in W_CATS:
        mine = [it for it in women if it["cat"] == cid]
        if mine:
            cats.append({"id": cid, "name": cname, "line": "women", "img": mine[0]["img"], "count": len(mine)})
    for cid, cname in (("dg-jp", "日本代購"), ("dg-kr", "韓國代購")):
        mine = [it for it in daigou if it["cat"] == cid]
        if mine:
            cats.append({"id": cid, "name": cname, "line": "daigou", "img": mine[0]["img"], "count": len(mine)})

    data = {"version": 2, "built": "demo", "items": items, "pools": pools, "cats": cats}
    audit(data, cat)
    out = os.path.join(APP, "data", "catalog.json")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    json.dump(data, open(out, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    size = sum(os.path.getsize(os.path.join(OUT_IMG, f)) for f in os.listdir(OUT_IMG))
    print("商品 %d（批發 %d・女裝 %d・代購 %d）｜湊單組 %d｜分類 %d｜圖 %d 張 %.1f MB｜catalog.json %.0f KB" % (
        len(items), len(jp), len(women), len(daigou), len(pools), len(cats), len(os.listdir(OUT_IMG)), size / 1e6, os.path.getsize(out) / 1e3))


if __name__ == "__main__":
    main()

# 做 app 用的字型檔（fonts/）。改了很多文字之後再跑一次就好：
#   python3 tools/fonts.py <放原始字型的資料夾>
# 需要 fonttools、brotli。原始字型都是 SIL OFL 1.1（可以商用、可以修改），在 github.com/google/fonts 的 ofl/ 底下：
#   hei.ttf      Chiron Hei HK [wght]        內文（黑體）
#   ming.ttf     Noto Serif TC [wght]        標題（明體，用最粗的 900）
#   fat.ttf      Abril Fatface               大數字、價格（粗胖的雜誌數字）
#   play.ttf     Playfair Display Medium     女裝的價格、數字（細一點）
#   archivo.ttf  Archivo [wdth,wght]         NT$、湊單組代號這種窄窄的英數字
#   lubri.ttf    WDXL Lubrifont TC           賣家店面的招牌字：復古
#   huninn.ttf   jf open 粉圓 Huninn         賣家店面的招牌字：圓圓的手寫
#   kai.ttf      LXGW WenKai TC Bold         賣家店面的招牌字：黑板上的楷書
#
# 中文字型一套切成好幾份：第一份是 app 裡真的有用到的字，其他是常用字，畫面上出現那個字才會下載那一份。
# 招牌字的店名是賣家自己打的，沒有「app 裡用到的字」，第一份放店名常用的字。
# 產出 fonts/*.woff2 和 fonts/fonts.css（@font-face，由這支程式產生，不要手改）
import glob
import os
import sys
import time
from multiprocessing import Pool

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

SRC = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else "."
APP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(APP, "fonts")

ASCII = "".join(chr(c) for c in range(0x20, 0x7F))
MARKS = "，。、；：？！「」『』（）〈〉《》【】〔〕…—–‧·•～％＋－×÷＝＜＞／＆＃＠　①②③④⑤⑥⑦⑧⑨⑩€£¥°²³½¼™©®←→↑↓↔−≥≤π▲▼●○■□◆◇★☆✓✕"
SHOP = ("小美選物店鋪屋坊舍室館社家所本日韓東京大阪首爾代購批發團連線限定正版雜貨文具玩具娃衣服飾品女裝童手作甜點花藝咖啡茶生活和時光森林月亮星太陽貓狗熊兔鹿鳥魚雲朵海山風雨雪春夏秋冬"
        "紅橙黃綠藍紫白黑粉色好嚴商行號記老闆娘姐妹兄弟阿媽寶貝可愛快樂幸福開心夢想奇妙冒險旅散步週末市集巷口角落公園馬戲派對蘋果草莓檸檬蜜桃葡萄橘子奶油布丁餅乾巧克力的之與我你他們"
        "一二三四五六七八九十百千萬告主打分類全部怎麼買關於聯絡營業中休息結單款件喊下要現在已完售補問")

# 不在 5401 個常用字裡，但店名、品名常常會用到的字
RARE = "舖喵啾粿糬囍囡尛啥啵唄噠哞咘嘎嗶嚕糰芃芊芮苡菈蓁蕎萓蒔芯沄瑀瑄瑋璇玥玹珮琁婕婧媞嫚姵姸婗倢甯宥緋翊鑫淼焱犇槿梣栞楡峯峮擼旮旯町辻畑凪雫絆榭朶莯蒞薏苺鮭鱈鯖虱鰻麂獺犽貉蔴鈊鉅鋐霈霓靚餡餃饃麭麴魷蚵蚋蜊裎褓襁繃絎縐緻緹綉繐籐籃筊箸簑粧糝"


# 真的商品名裡出現過、常用字表沒有的字（日文漢字、少見的角色名、符號）
NAMES = ("哆卍伎桜変焼楽黒亜国着婭挎菇凪堀冴胺収寝坂嚓竈気踊茜々歩氷読窓緑顔沢廻姫毎蛍鰐硅蝟貘広咲竜薫畳鎧転総悪禰隼萩説鉄会斎鴞蛸珂猻縁団俵仮咔横凛巻鮎鶲"
         "黄猫画様険絵椪猗狛蠑螈昴関区庄亀灯弥瀬戱殭隈応獏椿鯢鰩袴売体昼蹭続単梶万胆条兎実浜蔵鉢満摂楕雑発粘歴繍隠獴剣溏涙眯毘諏頼戸♡♥☆★†Ⅰ")


def used_text():
    """app 裡出現過的每一個字"""
    s = set()
    for f in glob.glob(os.path.join(APP, "**", "*"), recursive=True):
        rel = os.path.relpath(f, APP)
        if rel == os.path.join("js", "core", "hant.js"):      # 簡體對繁體的對照表：不是畫面上的字
            continue
        if f.endswith((".js", ".html", ".css", ".json")) and rel.split(os.sep)[0] not in ("tests", "tools", "shots", "native", "fonts"):
            s |= set(open(f, encoding="utf-8").read())
    return {c for c in s if ord(c) >= 0x20 and not 0xE000 <= ord(c) <= 0xF8FF and ord(c) < 0x1F000}


def home_text():
    """商城每一頁會出現的字，加上女裝的品名：細明體的第一份，先到"""
    s = set()
    more = [os.path.join(APP, f) for f in ("js/data/front.js", "js/data/rules.js", "js/data/sift.js", "js/data/cloth.js", "js/data/combo.js", "../women.js")]
    for p in sorted(glob.glob(os.path.join(APP, "js", "shop", "*.js"))) + more:
        if os.path.exists(p):
            s |= set("".join(x for x in open(p, encoding="utf-8").read().splitlines() if not x.strip().startswith("//")))
    return {c for c in s if ord(c) >= 0x20 and not 0xE000 <= ord(c) <= 0xF8FF and ord(c) < 0x1F000}


def common_text():
    """Big5 第一字面的 5401 個常用字（照筆畫排），加上 RARE"""
    out = []
    for hi in range(0xA4, 0xC7):
        for lo in list(range(0x40, 0x7F)) + list(range(0xA1, 0xFF)):
            if (hi << 8 | lo) > 0xC67E:
                break
            try:
                out.append(bytes([hi, lo]).decode("big5"))
            except UnicodeDecodeError:
                pass
    return out + [c for c in dict.fromkeys(RARE) if c not in out]


def japanese():
    """真的商品名常常有日文：[假名和商品名裡看過的字, 其他 JIS 第一水準的漢字]。畫面上出現才會下載"""
    kana = [chr(c) for c in (*range(0x3041, 0x3097), *range(0x309B, 0x309F), *range(0x30A1, 0x30FF))]
    kanji = [bytes([hi, lo]).decode("euc_jp", "ignore") for hi in range(0xB0, 0xD0) for lo in range(0xA1, 0xFF)]
    return [kana + list(NAMES), [c for c in kanji if c]]


def ranges(chars):
    """U+4E00-4E05, U+4E10 … 這種寫法"""
    cs = sorted(ord(c) for c in chars)
    out, a = [], None
    for i, c in enumerate(cs):
        if a is None:
            a = c
        if i + 1 == len(cs) or cs[i + 1] != c + 1:
            out.append(f"U+{a:X}" if a == c else f"U+{a:X}-{c:X}")
            a = None
    return ", ".join(out)


# 這兩套原本的名字是保留的（見 fonts/OFL.txt），改過的字型檔裡面也要換成我們自己的名字
RENAME = {"fat.ttf": "ZO Fat", "play.ttf": "ZO Play"}


def lining(f):
    """數字換成一樣高的那一套（原本的 3、4、5、7、9 會垂到線下面，價格看起來高高低低）"""
    gsub, swap = f["GSUB"].table, {}
    for x in gsub.FeatureList.FeatureRecord:
        if x.FeatureTag == "lnum":
            for i in x.Feature.LookupListIndex:
                for t in gsub.LookupList.Lookup[i].SubTable:
                    swap.update(getattr(t, "mapping", {}))
    for t in f["cmap"].tables:
        t.cmap = {c: swap.get(g, g) for c, g in t.cmap.items()}


def cut(job):
    """從原始字型切一份出來。axes＝可變字型要固定（或限制）的粗細、寬度"""
    src, text, dst, axes = job
    f = TTFont(os.path.join(SRC, src), recalcTimestamp=False)      # 內容一樣，做出來的檔就一樣（不然每做一次倉庫就多 8 MB）
    if src == "play.ttf":
        lining(f)
    o = subset.Options()
    o.layout_features = ["kern", "palt", "halt", "vert", "vrt2", "tnum", "lnum", "locl", "ccmp", "liga"]
    o.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14]
    o.hinting = False
    x = subset.Subsetter(o)
    x.populate(text=text)
    x.subset(f)
    if axes:
        f = instancer.instantiateVariableFont(f, axes)
    if src in RENAME:
        for i, name in ((1, RENAME[src]), (3, RENAME[src]), (4, RENAME[src]), (6, RENAME[src].replace(" ", "-"))):
            f["name"].setName(name, i, 3, 1, 0x409)
        f["name"].names = [n for n in f["name"].names if n.platformID == 3 and n.nameID not in (7, 16, 17, 25)]
    f.flavor = "woff2"
    f.save(os.path.join(OUT, dst))
    return dst, len(text), os.path.getsize(os.path.join(OUT, dst)) // 1024


def main():
    t0 = time.time()
    os.makedirs(OUT, exist_ok=True)
    only = set(sys.argv[2:])                                  # 只重做其中幾套：python3 tools/fonts.py 資料夾 zo-hei zo-ming

    def wanted(file):
        tag = file.split(".")[0]
        return not only or tag in only or tag.rsplit("-", 1)[0] in only

    # 沒有要重做的那幾套，對照表也照舊：字的分法會跟著 app 裡的字變，只換對照表不換檔案，畫面上那個字就找不到
    kept = {}
    if only and os.path.exists(os.path.join(OUT, "fonts.css")):
        for line in open(os.path.join(OUT, "fonts.css"), encoding="utf-8"):
            if 'src: url("' in line:
                kept[line.split('src: url("')[1].split('"')[0]] = line.rstrip("\n")

    for old in glob.glob(os.path.join(OUT, "*.woff2")):
        if wanted(os.path.basename(old)):
            os.remove(old)
    used, common = used_text() | set(ASCII) | set(MARKS), common_text()
    jobs, css = [], ["/* 由 tools/fonts.py 產生，不要手改。字型授權：SIL OFL 1.1，見 fonts/OFL.txt */"]

    def face(name, file, weight, uni=""):
        if not wanted(file) and file in kept:
            css.append(kept[file])
            return
        extra = f" unicode-range: {uni};" if uni else ""
        css.append(f'@font-face {{ font-family: "{name}"; src: url("{file}") format("woff2"); font-weight: {weight}; font-display: swap;{extra} }}')

    def family(name, src, tag, weight, first, n, axes=None, japan=False):
        """第一份放 first，其他常用字切 n 份"""
        have = set(TTFont(os.path.join(SRC, src), lazy=True).getBestCmap())
        head = sorted(c for c in first if ord(c) in have)
        rest = [c for c in common if c not in first and ord(c) in have]
        size = -(-len(rest) // n)
        for i in range(n):
            part = rest[i * size:(i + 1) * size]
            jobs.append((src, "".join(part), f"{tag}-{i + 2}.woff2", axes))
            face(name, f"{tag}-{i + 2}.woff2", weight, ranges(part))
        if japan:
            seen = set(first) | set(common)
            for i, part in enumerate(japanese()):
                part = [c for c in dict.fromkeys(part) if c not in seen and ord(c) in have]
                seen |= set(part)
                jobs.append((src, "".join(part), f"{tag}-j{i + 1}.woff2", axes))
                face(name, f"{tag}-j{i + 1}.woff2", weight, ranges(part))
        jobs.append((src, "".join(head), f"{tag}.woff2", axes))
        face(name, f"{tag}.woff2", weight, ranges(head))      # 寫在最後：重複的字以這份為準

    family("ZO Hei", "hei.ttf", "zo-hei", "500 900", used, 8, {"wght": (500, 900)}, japan=True)
    family("ZO Ming", "ming.ttf", "zo-ming", "100 900", used, 8, {"wght": 900}, japan=True)
    # 細一點的明體：首頁往下捲的標題（700）、女裝（500）。老闆 12/27：女裝不要又黑又重的字
    family("ZO Song", "ming.ttf", "zo-song", "500 700", home_text() | set(ASCII) | set(MARKS), 10, {"wght": (500, 700)})
    sign = set(SHOP) | set(ASCII) | set(MARKS)
    family("ZO Retro", "lubri.ttf", "zo-retro", "100 900", sign, 9)
    family("ZO Round", "huninn.ttf", "zo-round", "100 900", sign, 9)
    family("ZO Kai", "kai.ttf", "zo-kai", "100 900", sign, 9)
    jobs.append(("play.ttf", "0123456789,.–−-~%", "zo-play.woff2", None))      # 女裝的價格：細一點的數字
    face("ZO Play", "zo-play.woff2", "100 900")
    jobs.append(("fat.ttf", ASCII + "–−×", "zo-fat.woff2", None))
    face("ZO Fat", "zo-fat.woff2", "100 900")
    jobs.append(("archivo.ttf", ASCII + "–−×", "zo-slim.woff2", {"wdth": 80, "wght": (600, 900)}))
    face("ZO Slim", "zo-slim.woff2", "600 900")
    jobs.append(("archivo.ttf", ASCII + "–−×", "zo-tall.woff2", {"wdth": 62, "wght": 900}))
    face("ZO Tall", "zo-tall.woff2", "100 900")

    total = 0
    with Pool(4) as pool:
        for dst, n, kb in pool.imap_unordered(cut, [j for j in jobs if wanted(j[2])]):
            total += kb
            print(dst, n, "字", kb, "KB", round(time.time() - t0), "秒", flush=True)
    open(os.path.join(OUT, "fonts.css"), "w", encoding="utf-8").write("\n".join(css) + "\n")
    print(len(jobs), "個檔", total, "KB", round(time.time() - t0), "秒")


if __name__ == "__main__":
    main()

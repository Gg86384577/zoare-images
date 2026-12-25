# 做 iPhone app 用的字（平常不用跑，做好的檔已經放在 native/ios/Zoare/Fonts）。
#   python3 native/tools/fonts.py <放原始字型的資料夾>
# 原始字型跟網頁版（app/tools/fonts.py）同一批，都是 SIL OFL 1.1：ming.ttf Noto Serif TC、fat.ttf Abril Fatface、archivo.ttf Archivo；
# 小賣家店面的招牌字：lubri.ttf 復古、huninn.ttf 圓手寫、kai.ttf 楷書、hei.ttf 粗黑。只重做其中幾套：後面加檔名（ZORetro ZOKai）。
# 要留哪些字直接看網頁版的 app/fonts/fonts.css，兩邊會一樣；沒有的字 iPhone 會自己用系統字補。
import os, re, sys
from fontTools import subset
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.pens.boundsPen import BoundsPen
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

HERE = os.path.dirname(os.path.abspath(__file__))
SRC, OUT, ONLY = sys.argv[1], os.path.join(HERE, "../ios/Zoare/Fonts"), sys.argv[2:]
CSS = open(os.path.join(HERE, "../../app/fonts/fonts.css"), encoding="utf-8").read()
ASCII = set(range(0x20, 0x7F))


def cover(family):
    """網頁版這套字有哪些字"""
    out = set()
    for block in re.findall(r"@font-face\s*\{(.*?)\}", CSS, re.S):
        found = re.search(r"unicode-range:([^;]*)", block)
        if f'"{family}"' not in block or not found:
            continue
        for part in found.group(1).split(","):
            a, _, z = part.strip()[2:].partition("-")
            out.update(range(int(a, 16), int(z or a, 16) + 1))
    return out


def also_half(f, chars):
    """標點的半格寫法（halt）：iPhone 排中文會先把標點收成半格、再補半格的空。沒有給半格寫法的字（這套字漏了「？」）會多空半格，照「！」的補上"""
    cm, gpos = f.getBestCmap(), f["GPOS"].table
    at = next(r.Feature.LookupListIndex for r in gpos.FeatureList.FeatureRecord if r.FeatureTag == "halt")
    for st in gpos.LookupList.Lookup[at[0]].SubTable:
        st = getattr(st, "ExtSubTable", st)
        if cm[ord("！")] in st.Coverage.glyphs:
            assert st.Format == 1
            st.Coverage.glyphs = sorted({*st.Coverage.glyphs, *(cm[ord(c)] for c in chars)}, key=f.getGlyphID)


def new_half(f):
    """整套字都沒有半格寫法（或漏掉一大半）的：照標點在格子裡的位置自己算。靠右的（前括號）往左收，靠左的不動，在中間的兩邊各收一點"""
    cm, gs, lines = f.getBestCmap(), f.getGlyphSet(), []
    for c in "，。、；：？！「」『』（）〈〉《》【】〔〕":
        g = cm.get(ord(c))
        wide = f["hmtx"][g][0] if g else 0
        if wide < f["head"].unitsPerEm * 0.6:
            continue
        pen = BoundsPen(gs)
        gs[g].draw(pen)
        mid, cut = (pen.bounds[0] + pen.bounds[2]) / 2 / wide, wide // 2
        lines.append(f"  pos {g} <{0 if mid < 0.38 else -cut if mid > 0.62 else -cut // 2} 0 {-cut} 0>;")
    addOpenTypeFeaturesFromString(f, "languagesystem DFLT dflt;\nlanguagesystem hani dflt;\nfeature halt {\n" + "\n".join(lines) + "\n} halt;", tables=["GPOS"])


def make(src, file, family, style, chars, feats, axes=None, half=""):
    if ONLY and file.split("-")[0] not in ONLY:
        return
    f = TTFont(os.path.join(SRC, src))
    o = subset.Options()
    o.layout_features, o.notdef_outline, o.name_IDs, o.hinting, o.desubroutinize, o.drop_tables = feats, True, ["*"], False, True, [*o.drop_tables, "FFTM"]
    s = subset.Subsetter(o)
    s.populate(unicodes=chars)
    s.subset(f)
    if axes:
        f = instancer.instantiateVariableFont(f, axes)
    if half == "new":
        new_half(f)
    elif half:
        also_half(f, half)
    n, ps = f["name"], file[:-4]
    for r in list(n.names):
        if r.nameID not in (0, 13, 14):      # 版權、授權那幾行照留；名字換掉（授權規定改過的字不能用原名）
            n.removeNames(nameID=r.nameID)
    for i, v in ((1, f"{family} {style}"), (2, "Regular"), (3, ps), (4, f"{family} {style}"), (5, "Version 1.0"), (6, ps), (16, family), (17, style)):
        n.setName(v, i, 3, 1, 0x409)
    os.makedirs(OUT, exist_ok=True)
    f.save(os.path.join(OUT, file))
    print(file, os.path.getsize(os.path.join(OUT, file)) // 1024, "KB", len(f.getBestCmap()), "字")


make("ming.ttf", "ZOMing-Black.ttf", "ZO Ming", "Black", cover("ZO Ming") | ASCII, ["kern", "palt", "halt", "ccmp", "locl", "liga"], {"wght": 900}, "？")
make("fat.ttf", "ZOFat-Regular.ttf", "ZO Fat", "Regular", ASCII | {0xA0, 0x2013, 0x2014, 0xD7}, ["kern", "lnum", "pnum", "tnum"])
make("archivo.ttf", "ZOSlim-Bold.ttf", "ZO Slim", "Bold", ASCII | {0xA0, 0x2013, 0x2212, 0xD7}, ["kern", "tnum", "lnum"], {"wdth": 80, "wght": 700})

# 小賣家店面的招牌字（粗黑只當招牌用，內文用手機本來的字）
SIGN = cover("ZO Retro") | cover("ZO Round") | cover("ZO Kai") | ASCII
make("lubri.ttf", "ZORetro-Regular.ttf", "ZO Retro", "Regular", SIGN, ["ccmp", "locl"], None, "new")
make("huninn.ttf", "ZORound-Regular.ttf", "ZO Round", "Regular", SIGN, ["ccmp", "locl"], None, "new")
make("kai.ttf", "ZOKai-Bold.ttf", "ZO Kai", "Bold", SIGN, ["ccmp", "locl"], None, "new")
make("hei.ttf", "ZOHei-Black.ttf", "ZO Hei", "Black", SIGN, ["ccmp", "locl"], {"wght": 900}, "new")
make("archivo.ttf", "ZOTall-Black.ttf", "ZO Tall", "Black", ASCII | {0xA0, 0x2013, 0x2212, 0xD7}, ["kern", "lnum", "tnum"], {"wdth": 62, "wght": 900})

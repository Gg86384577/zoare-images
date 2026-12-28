# 做 iPhone app 用的字（平常不用跑，做好的檔已經放在 native/ios/Common/Fonts（兩個 app 都用）和 native/ios/Zoare/Fonts（商城的標題和數字、小賣家的招牌字））。
#   python3 native/tools/fonts.py <放原始字型的資料夾>
# 原始字型跟網頁版（app/tools/fonts.py）同一批，都是 SIL OFL 1.1：ming.ttf Noto Serif TC、fat.ttf Abril Fatface、play.ttf Playfair Display、archivo.ttf Archivo；
# 小賣家店面的招牌字：lubri.ttf 復古、huninn.ttf 圓手寫、kai.ttf 楷書、hei.ttf 粗黑。只重做其中幾套：後面加檔名（ZORetro ZOKai）。
# 要留哪些字直接看網頁版的 app/fonts/fonts.css，兩邊會一樣；沒有的字 iPhone 會自己用系統字補。
import copy, os, re, sys
from fontTools import subset
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.otlLib.builder import buildLookup, buildSingleSubstSubtable
from fontTools.pens.boundsPen import BoundsPen
from fontTools.ttLib import TTFont
from fontTools.ttLib.tables import otTables as ot
from fontTools.varLib import instancer

HERE = os.path.dirname(os.path.abspath(__file__))
SRC, IOS, ONLY = sys.argv[1], os.path.join(HERE, "../ios"), sys.argv[2:]
BOTH = {"ZOMing-Black.ttf", "ZOFat-Regular.ttf", "ZOSlim-Bold.ttf"}      # 兩個 app 都用的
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


MARKS = "，。、；：？！"


def slim(f):
    """在格子中間的標點改成半格寬：iPhone 排中文時會自己在這些標點旁邊再加半格的空，字型裡還是一整格的話，標題的逗號會變成一格半，看起來像斷開。
    （括號不用，它會自己收。半格寫法 halt 它不看自己帶的字型，給了也沒有用；已經是半格的就不能再留著，免得收兩次）
    安卓不會自己加：原本整格的也留一份，安卓用 ss20 叫出來（Theme.kt），標題的逗號才跟網頁一樣寬"""
    cm, glyf, hmtx, gone, full = f.getBestCmap(), f["glyf"], f["hmtx"], set(), {}
    for c in MARKS:
        names = {cm.get(ord(c))} - {None}
        for r in f["GSUB"].table.FeatureList.FeatureRecord if "GSUB" in f and names else []:
            if r.FeatureTag == "locl":      # 日文、簡體的寫法是另外一個字形，一起改
                for at in r.Feature.LookupListIndex:
                    for st in f["GSUB"].table.LookupList.Lookup[at].SubTable:
                        m = getattr(getattr(st, "ExtSubTable", st), "mapping", {})
                        names |= {m[n] for n in list(names) if n in m}
        for name in names - gone:
            g, wide = glyf[name], hmtx[name][0]
            assert not g.isComposite() and wide > f["head"].unitsPerEm * 0.6, (c, name)
            full[name] = name + ".full"
            glyf[full[name]] = copy.deepcopy(g)
            for t in ("hmtx", "vmtx"):
                if t in f:
                    f[t][full[name]] = f[t][name]
            g.recalcBounds(glyf)
            left = (wide // 2 - (g.xMax - g.xMin)) // 2
            g.coordinates.translate((left - g.xMin, 0))
            g.recalcBounds(glyf)
            hmtx[name] = (wide // 2, g.xMin)
        gone |= names
    for r in f["GPOS"].table.FeatureList.FeatureRecord if "GPOS" in f else []:
        if r.FeatureTag not in ("halt", "palt"):
            continue
        for at in r.Feature.LookupListIndex:
            for st in f["GPOS"].table.LookupList.Lookup[at].SubTable:
                st = getattr(st, "ExtSubTable", st)
                keep = [i for i, n in enumerate(st.Coverage.glyphs) if n not in gone]
                if st.Format == 2:
                    st.Value = [st.Value[i] for i in keep]
                    st.ValueCount = len(keep)
                st.Coverage.glyphs = [st.Coverage.glyphs[i] for i in keep]
    stylistic(f, "ss20", full)


def stylistic(f, tag, swap):
    """多一組可以叫出來的字形：平常不會用到"""
    f.setGlyphOrder(f.getGlyphOrder())
    if "GSUB" not in f:
        addOpenTypeFeaturesFromString(f, "languagesystem DFLT dflt;\nlanguagesystem hani dflt;\nfeature %s {\n%s\n} %s;" % (tag, "\n".join(f"  sub {a} by {b};" for a, b in swap.items()), tag), tables=["GSUB"])
        return
    t = f["GSUB"].table
    t.LookupList.Lookup.append(buildLookup([buildSingleSubstSubtable(swap)]))
    t.LookupList.LookupCount = len(t.LookupList.Lookup)
    one = ot.FeatureRecord()
    one.FeatureTag, one.Feature = tag, ot.Feature()
    one.Feature.FeatureParams, one.Feature.LookupListIndex, one.Feature.LookupCount = None, [t.LookupList.LookupCount - 1], 1
    was = t.FeatureList.FeatureRecord
    now = sorted([*was, one], key=lambda r: r.FeatureTag)          # 照字母排：有的系統會檢查
    at = {id(r): i for i, r in enumerate(now)}
    for s in t.ScriptList.ScriptRecord:
        if not s.Script.DefaultLangSys:          # 有的字型留了漢字、英文的位置，裡面卻是空的。標點跟在漢字、數字後面的時候會到那裡找，所以也要放
            d = s.Script.DefaultLangSys = ot.DefaultLangSys()
            d.LookupOrder, d.ReqFeatureIndex, d.FeatureIndex, d.FeatureCount = None, 0xFFFF, [], 0
        for lang in [s.Script.DefaultLangSys, *(x.LangSys for x in s.Script.LangSysRecord)]:
            if lang:
                lang.FeatureIndex = sorted([*(at[id(was[i])] for i in lang.FeatureIndex), at[id(one)]])
                lang.FeatureCount = len(lang.FeatureIndex)
                if lang.ReqFeatureIndex != 0xFFFF:
                    lang.ReqFeatureIndex = at[id(was[lang.ReqFeatureIndex])]
    t.FeatureList.FeatureRecord, t.FeatureList.FeatureCount = now, len(now)


def new_half(f):
    """整套字都沒有半格寫法的：括號照它在格子裡的位置自己算。靠右的（前括號）往左收，靠左的不動"""
    cm, gs, lines = f.getBestCmap(), f.getGlyphSet(), []
    for c in "「」『』（）〈〉《》【】〔〕":
        g = cm.get(ord(c))
        wide = f["hmtx"][g][0] if g else 0
        if wide < f["head"].unitsPerEm * 0.6:
            continue
        pen = BoundsPen(gs)
        gs[g].draw(pen)
        mid, cut = (pen.bounds[0] + pen.bounds[2]) / 2 / wide, wide // 2
        lines.append(f"  pos {g} <{0 if mid < 0.38 else -cut if mid > 0.62 else -cut // 2} 0 {-cut} 0>;")
    addOpenTypeFeaturesFromString(f, "languagesystem DFLT dflt;\nlanguagesystem hani dflt;\nfeature halt {\n" + "\n".join(lines) + "\n} halt;", tables=["GPOS"])


def lining(f):
    """數字換成一樣高的那一套（原本的 3、4、5、7、9 會垂到線下面，價格看起來高高低低）；跟網頁版 app/tools/fonts.py 一樣"""
    gsub, swap = f["GSUB"].table, {}
    for x in gsub.FeatureList.FeatureRecord:
        if x.FeatureTag == "lnum":
            for i in x.Feature.LookupListIndex:
                for t in gsub.LookupList.Lookup[i].SubTable:
                    swap.update(getattr(t, "mapping", {}))
    for t in f["cmap"].tables:
        t.cmap = {c: swap.get(g, g) for c, g in t.cmap.items()}


def make(src, file, family, style, chars, feats, axes=None, marks="", tall=False):
    if ONLY and file.split("-")[0] not in ONLY:
        return
    f = TTFont(os.path.join(SRC, src))
    if tall:
        lining(f)
    o = subset.Options()
    o.layout_features, o.notdef_outline, o.name_IDs, o.hinting, o.desubroutinize, o.drop_tables = feats, True, ["*"], False, True, [*o.drop_tables, "FFTM"]
    s = subset.Subsetter(o)
    s.populate(unicodes=chars)
    s.subset(f)
    if axes:
        f = instancer.instantiateVariableFont(f, axes)
    if marks:
        slim(f)
    if marks == "new":
        new_half(f)
    n, ps = f["name"], file[:-4]
    for r in list(n.names):
        if r.nameID not in (0, 13, 14):      # 版權、授權那幾行照留；名字換掉（授權規定改過的字不能用原名）
            n.removeNames(nameID=r.nameID)
    for i, v in ((1, f"{family} {style}"), (2, "Regular"), (3, ps), (4, f"{family} {style}"), (5, "Version 1.0"), (6, ps), (16, family), (17, style)):
        n.setName(v, i, 3, 1, 0x409)
    out = os.path.join(IOS, "Common/Fonts" if file in BOTH else "Zoare/Fonts", file)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    f.save(out)
    print(file, os.path.getsize(out) // 1024, "KB", len(f.getBestCmap()), "字")


make("ming.ttf", "ZOMing-Black.ttf", "ZO Ming", "Black", cover("ZO Ming") | ASCII, ["kern", "palt", "halt", "ccmp", "locl", "liga"], {"wght": 900}, "slim")
# 細一點的明體：商城的標題（700）、女裝那一區（500）
make("ming.ttf", "ZOSong-Medium.ttf", "ZO Song", "Medium", cover("ZO Song") | ASCII, ["kern", "palt", "halt", "ccmp", "locl", "liga"], {"wght": 500}, "slim")
make("ming.ttf", "ZOSong-Bold.ttf", "ZO Song", "Bold", cover("ZO Song") | ASCII, ["kern", "palt", "halt", "ccmp", "locl", "liga"], {"wght": 700}, "slim")
make("play.ttf", "ZOPlay-Medium.ttf", "ZO Play", "Medium", ASCII | {0xA0, 0x2013, 0x2014, 0xD7}, ["kern", "lnum", "pnum", "tnum"], None, "", True)
make("fat.ttf", "ZOFat-Regular.ttf", "ZO Fat", "Regular", ASCII | {0xA0, 0x2013, 0x2014, 0xD7}, ["kern", "lnum", "pnum", "tnum"])
make("archivo.ttf", "ZOSlim-Bold.ttf", "ZO Slim", "Bold", ASCII | {0xA0, 0x2013, 0x2212, 0xD7}, ["kern", "tnum", "lnum"], {"wdth": 80, "wght": 700})

# 小賣家店面的招牌字（粗黑只當招牌用，內文用手機本來的字）
SIGN = cover("ZO Retro") | cover("ZO Round") | cover("ZO Kai") | ASCII
make("lubri.ttf", "ZORetro-Regular.ttf", "ZO Retro", "Regular", SIGN, ["ccmp", "locl"], None, "new")
make("huninn.ttf", "ZORound-Regular.ttf", "ZO Round", "Regular", SIGN, ["ccmp", "locl"], None, "new")
make("kai.ttf", "ZOKai-Bold.ttf", "ZO Kai", "Bold", SIGN, ["ccmp", "locl"], None, "new")
make("hei.ttf", "ZOHei-Black.ttf", "ZO Hei", "Black", SIGN, ["ccmp", "locl"], {"wght": 900}, "new")
make("archivo.ttf", "ZOTall-Black.ttf", "ZO Tall", "Black", ASCII | {0xA0, 0x2013, 0x2212, 0xD7}, ["kern", "lnum", "tnum"], {"wdth": 62, "wght": 900})

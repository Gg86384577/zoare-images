# 首頁要用的商品照：自動去背、自己檢查，好的留下，不好的記下原因（首頁那一格就放原本的照片）
#   python3 -I tools/week/cut.py <資料夾>
# 資料夾裡要有 want.json（want.mjs 列的）；HAD＝上次的結果（app/media/week/list.json），做過的不再做。
# 做完寫 list.json 和 cut/<代號>.webp（只有這次新做的），放進 app 的那一步在 put.mjs。
# 規矩寫在前面：寧可少一張，也不要放一張有字、缺一塊、髒髒的上去
import io, json, os, re, sys, time, urllib.request
import cv2
import numpy as np
from PIL import Image

HERE = sys.argv[1]
MODEL = os.environ.get("CUT_MODEL") or os.path.join(HERE, "model.onnx")
MINUTES = float(os.environ.get("MINUTES", "60"))     # 最多做多久，做不完的下次接著做
MAX, SMALL = 900, 130                                 # 存多大；至少要多大（長邊幾點）
RULES = 1                                             # 規矩改了就加一：以前沒過的會再試一次
STOP = re.compile(r"[監监藍]\s*修|修\s*中|sam\s*ple|サンプル|見本|见本|イメ[ー一]ジ|打樣|打样|開發中", re.I)
SIDES = re.compile(r"front|back|おもて|うら|正面|背面|裏", re.I)
Image.MAX_IMAGE_PIXELS = 40_000_000


class No(Exception):
    """這張不適合：原因、量到什麼"""

    def __init__(self, why, note=""):
        super().__init__(why)
        self.note = note


def blur(a, s):
    return cv2.GaussianBlur(a, (0, 0), s) if s > 0.2 else a


def grow(m, px):
    return cv2.dilate(m.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (px * 2 + 1, px * 2 + 1))) > 0


def shrink(m, px):
    return cv2.erode(m.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (px * 2 + 1, px * 2 + 1))) > 0


def photo(url, keep=None):
    """抓一張照片。keep 是先存好的檔"""
    if keep and os.path.exists(keep):
        raw = open(keep, "rb").read()
    else:
        for n in range(3):
            try:
                raw = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=40).read(15_000_000)
                break
            except Exception:
                if n == 2:
                    raise
                time.sleep(2 + n * 3)
    im = Image.open(io.BytesIO(raw))
    if im.format not in ("JPEG", "PNG", "WEBP", "GIF"):
        raise No("不是照片")
    im = im.convert("RGBA")
    base = Image.new("RGBA", im.size, "#ffffff")
    base.alpha_composite(im)
    im = base.convert("RGB")
    if max(im.size) > 1600:
        im.thumbnail((1600, 1600), Image.LANCZOS)
    return im


class Reader:
    """照片上有哪些字、在哪裡：[[x0, y0, x1, y1, 字, 把握]]"""

    def __init__(self):
        from rapidocr_onnxruntime import RapidOCR
        self.run = RapidOCR(text_score=0)

    def __call__(self, im):
        t = im.copy()
        t.thumbnail((1200, 1200))
        k = im.width / t.width
        got, _ = self.run(np.asarray(t)[..., ::-1])
        out = []
        for q, s, c in got or []:
            xs, ys = [p[0] * k for p in q], [p[1] * k for p in q]
            out.append([min(xs), min(ys), max(xs), max(ys), s, float(c)])
        return out


class Stamp:
    """照片上有沒有印「監修中」。讀字的工具讀不到淡淡印在白色商品上的，所以直接拿那三個字的形狀去比"""

    def __init__(self):
        g = np.asarray(Image.open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "mark.png")).convert("L"), np.float32) / 255
        n = g.shape[1] // 3
        self.marks = []
        for gap in (0, 0.17, 0.33):                    # 字排得緊、排得開
            t = np.zeros((g.shape[0], int(n * (3 + gap * 2))), np.float32)
            for i in range(3):
                x = int(n * i * (1 + gap))
                t[:, x:x + n] = g[:, n * i:n * (i + 1)]
            xs, ys = np.where(t.max(0) > 0.2)[0], np.where(t.max(1) > 0.2)[0]
            self.marks.append(t[ys[0]:ys[-1] + 1, xs[0]:xs[-1] + 1])

    def best(self, g, widths, soft, strong, floor, most):
        """最像的那個地方有多像，0～1。soft：先抹平多少｜strong：比這個深的線不看（0＝都看）｜floor：太平的地方不算｜most：線壓到多淡"""
        top, gg = 0.0, blur(g, soft)
        for w in widths:
            for mark in self.marks:
                t = cv2.resize(mark, (round(w), round(w * mark.shape[0] / mark.shape[1])), interpolation=cv2.INTER_AREA)
                s = max(4 if strong else 2.5, w * 0.05)
                d = gg - blur(g, s)
                n = np.clip(d, -most, most) / most
                ok = np.ones_like(n)
                if strong:
                    ok = 1 - cv2.dilate((np.abs(d) > strong).astype(np.uint8), np.ones((3, 3), np.uint8)).astype(np.float32)
                    n = n * ok
                t = np.clip((t - blur(t, s)) * 2.2, -1, 1)
                t -= t.mean()
                h, wd = t.shape
                if h >= g.shape[0] or wd >= g.shape[1]:
                    continue
                r = cv2.matchTemplate(n.astype(np.float32), t.astype(np.float32), cv2.TM_CCORR)

                def mean(q):
                    return cv2.boxFilter(q.astype(np.float32), cv2.CV_32F, (wd, h), anchor=(0, 0), normalize=True, borderType=cv2.BORDER_CONSTANT)[:r.shape[0], :r.shape[1]]
                size = mean(n * n) - (0 if strong else mean(n) ** 2)
                r = np.abs(r) / (np.sqrt((t * t).sum()) * np.sqrt(np.maximum(size, floor ** 2) * wd * h)) * (mean(ok) > 0.6)
                top = max(top, float(r.max()))
        return top

    def __call__(self, im):
        g = np.asarray(im.convert("L"), np.float32)
        k = 560 / max(g.shape)
        g = cv2.resize(g, None, fx=k, fy=k, interpolation=cv2.INTER_AREA if k < 1 else cv2.INTER_CUBIC)
        self.said = [round(self.best(g, np.geomspace(60, 340, 20), 0.7, 0, 0.12, 9), 3), 0.0]
        if self.said[0] < 0.45:
            self.said[1] = round(self.best(g, np.geomspace(108, 300, 13), 1.0, 13, 0.15, 6), 3)
        return self.said[0] >= 0.45 or self.said[1] >= 0.36


class Cutter:
    """BiRefNet-lite（MIT 授權）：哪裡是商品，0～1"""

    def __init__(self):
        import onnxruntime as ort
        so = ort.SessionOptions()
        so.intra_op_num_threads = int(os.environ.get("THREADS", "4"))
        so.enable_cpu_mem_arena = False
        so.enable_mem_pattern = False
        self.net = ort.InferenceSession(MODEL, so, providers=["CPUExecutionProvider"])

    def __call__(self, im):
        w, h = im.size
        m = max(w, h)
        sq = Image.new("RGB", (m, m), im.getpixel((2, 2)))
        sq.paste(im, ((m - w) // 2, (m - h) // 2))
        x = np.asarray(sq.resize((1024, 1024), Image.LANCZOS), np.float32) / 255
        x = ((x - np.array([0.485, 0.456, 0.406], np.float32)) / np.array([0.229, 0.224, 0.225], np.float32)).transpose(2, 0, 1)[None].astype(np.float32)
        y = self.net.run(None, {"input_image": x})[-1][0, 0]
        if y.min() < -0.01 or y.max() > 1.01:
            y = 1 / (1 + np.exp(-y))
        a = Image.fromarray((np.clip(y, 0, 1) * 255).astype(np.uint8)).resize((m, m), Image.LANCZOS)
        return np.asarray(a.crop(((m - w) // 2, (m - h) // 2, (m - w) // 2 + w, (m - h) // 2 + h)), np.float32) / 255


def pieces(b):
    """分開的一塊一塊，大的在前：[(面積, 遮罩, (x, y, w, h))]"""
    k, lab, st, _ = cv2.connectedComponentsWithStats(b.astype(np.uint8), connectivity=8)
    return [(int(st[i, 4]), lab == i, tuple(int(v) for v in st[i, :4])) for i in sorted(range(1, k), key=lambda i: -st[i, 4])]


def twins(im, p, q):
    """同一個東西的正面和背面：外形一樣（左右可以相反），顏色也差不多"""
    def small(part):
        _, m, (x, y, w, h) = part
        return cv2.resize(m[y:y + h, x:x + w].astype(np.float32), (64, 64)) > 0.5
    a, b = small(p), small(q)
    fit = max((a & b).sum() / max(1, (a | b).sum()), (a & b[:, ::-1]).sum() / max(1, (a | b[:, ::-1]).sum()))
    same = abs(p[2][2] / p[2][3] - q[2][2] / q[2][3]) < 0.16 * p[2][2] / p[2][3]
    return fit > 0.84 and same and float(np.abs(im[p[1]].mean(0) - im[q[1]].mean(0)).max()) < 34


def through(im, spot, hole, outline, L):
    """底不是一個顏色的照片：洞裡看到的，像旁邊的底（手跟身體中間的空隙），還是像商品自己（被挖掉的）"""
    ys, xs = np.where(hole)
    r = round(L * 0.12)
    y0, y1, x0, x1 = max(0, ys.min() - r), ys.max() + r, max(0, xs.min() - r), xs.max() + r
    back, own = ~grow(outline, 5), grow(hole, 9) & outline & ~grow(hole, 3)
    back, own = back[y0:y1, x0:x1], own[y0:y1, x0:x1]
    if back.sum() < 40 or own.sum() < 40:
        return False
    box, c = im[y0:y1, x0:x1], np.median(im[spot], 0)
    # 旁邊的底可能有好幾種顏色（牆、沙發）：看有多少跟洞裡的差不多
    near = float((np.abs(box[back] - c).max(1) < 26).mean())
    return near > 0.12 and float((np.abs(box[own] - c).max(1) < 26).mean()) < 0.5


def judge(im0, raw, texts, line="jp"):
    """看這張能不能用。能用就回（留下的遮罩, 量到的數字）；不能用就丟 No。info["lead"]＝可以放大當封面"""
    im = np.asarray(im0).astype(np.float32)
    wear, buy = line == "women", line == "daigou"
    H, W = raw.shape
    L = max(H, W)
    a = np.clip((raw - 0.18) / 0.68, 0, 1)
    ps = pieces(a > 0.35)
    if not ps or ps[0][0] < 0.012 * H * W:
        raise No("找不到商品")
    big = ps[0][0]
    main = [p for p in ps if p[0] >= big * 0.5]
    if len(main) > 4:
        raise No("一張圖好幾樣")
    if len(main) > 1:
        main.sort(key=lambda p: p[2][0])
        if any(SIDES.search(t[4]) for t in texts) or (len(main) == 2 and twins(im, *main)):
            main = main[:1]                            # 正面、背面各一張：只留正面（左邊那張）
    keep = np.zeros((H, W), bool)
    for p in main:
        keep |= p[1]
    near = grow(keep, max(2, round(L * 0.02)))
    more = 0                                           # 主角旁邊還留了多大一塊：小的是吊牌，大的就是另外一樣東西
    for p in ps:                                       # 鍊子斷開的小環、小吊牌：貼著主角的留下
        if not (keep & p[1]).any() and p[0] >= big * 0.002 and (near & p[1]).any():
            keep |= p[1]
            more = max(more, p[0] / big)
    if not wear and sum(p[0] for p in ps if not (keep & p[1]).any()) > keep.sum() * 1.1:
        raise No("一張圖好幾樣")

    ys, xs = np.where(keep)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    w, h = x1 - x0, y1 - y0
    solid = keep & (a > 0.5)
    outline = np.zeros((H, W), np.uint8)
    cs, _ = cv2.findContours(keep.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    cv2.drawContours(outline, cs, -1, 1, -1)
    outline = outline > 0

    for tx0, ty0, tx1, ty1, s, c in texts:
        if wear and c < 0.5 and tx1 - tx0 < 0.25 * W:  # 穿在身上拍的照片：家具、皺摺常常被認成一個字；大大一行的才算
            continue
        b = (slice(max(0, int(ty0)), int(ty1) + 1), slice(max(0, int(tx0)), int(tx1) + 1))
        inside = float(outline[b].mean()) if outline[b].size else 0
        if inside <= 0.04:
            continue
        latin = sum(ch.isascii() for ch in s) >= max(1, len(s)) * 0.7
        if inside < 0.85 and (tx1 - tx0) * (ty1 - ty0) > 0.0006 * H * W:
            raise No("字壓在商品邊上", s)
        if not latin and c > 0.35 and (tx1 - tx0) > 0.2 * w:
            raise No("商品上面蓋著字", s)

    # 碰到照片的邊：碰到的那一段，佔商品的寬（上下）、高（左右）多少
    on = {"t": (a[:2] > 0.5) & keep[:2], "b": (a[-2:] > 0.5) & keep[-2:], "l": (a[:, :2] > 0.5) & keep[:, :2], "r": (a[:, -2:] > 0.5) & keep[:, -2:]}
    edge = {k: float(v.any(0 if k in "tb" else 1).sum() / (w if k in "tb" else h)) for k, v in on.items()}
    # 女裝：旁邊碰到的多半是掛衣服的桿子，去了背會剩一根桿子浮在那裡
    if max(edge["t"], edge["b"]) > 0.12 or max(edge["l"], edge["r"]) > (0.01 if wear else 0.12):
        raise No("商品被照片的邊切到")

    rim = np.concatenate([im[:3].reshape(-1, 3), im[-3:].reshape(-1, 3), im[:, :3].reshape(-1, 3), im[:, -3:].reshape(-1, 3)])
    bg = np.median(rim, 0)
    plain = float((np.abs(rim - bg).max(1) < 14).mean())
    away = np.abs(im - bg).max(2)
    if buy and plain < 0.7:                            # 代購的情境照：花瓣、布會擋住商品，剪下來就缺一角
        raise No("背景太花")
    # 裡面破的洞：真的洞（鑰匙圈、提把）看得到後面的底色；不是底色，就是商品被挖掉了
    gone = 0
    for n, m, _ in pieces(outline & ~(a > 0.35)):
        if n < 0.004 * outline.sum():
            continue
        inner = shrink(m, 2)
        spot = inner if inner.sum() > 30 else m
        if n > 0.16 * outline.sum() or (float(np.median(away[spot])) > 12 if plain > 0.85 else not through(im, spot, m, outline, L)):
            gone += n
    if gone > 0.006 * outline.sum():
        raise No("商品裡面缺一塊")
    # 半透明、沒把握的地方太多：玻璃、薄紗、頭髮，去背會髒
    core = shrink(outline, max(2, round(L * 0.008)))
    haze = float(((raw > 0.12) & (raw < 0.86) & core).sum() / max(1, core.sum()))
    if haze > 0.05:
        raise No("邊緣不清楚")
    # 底是乾淨的一個顏色：跟主角連在一起、卻沒有留下來的，就是少了一塊
    lost = 0.0
    if plain > 0.85:
        for n, m, _ in pieces((away > 26) | keep):
            if (m & keep).any():
                lost += float((m & ~grow(keep, max(2, round(L * 0.006)))).sum())
        lost /= max(1, keep.sum())
        if lost > 0.05:
            raise No("少了一塊")
    ratio = w / h
    if not 0.2 <= ratio <= 4.2:
        raise No("太細長")
    if max(w, h) < SMALL:
        raise No("照片太小")
    # 當封面：單獨一樣、底是乾淨的一個顏色（不是隨手拍的、不是包在袋子裡的）、整個都在照片裡、放大不會糊。
    # 代購的照片是官方拍的，幾款排在一起就是這個商品，不用單獨一樣
    lead = max(edge.values()) < 0.05 and max(w, h) >= (500 if wear else 380) and (buy or (len(main) == 1 and more < 0.08 and (wear or plain >= 0.9)))
    return keep, dict(w=int(w), h=int(h), lead=bool(lead), area=round(float(solid.mean()), 3), plain=round(plain, 2), haze=round(haze, 3), lost=round(lost, 3), gone=round(gone / max(1, outline.sum()), 4), main=len(main), more=round(more, 2), edge={k: round(v, 2) for k, v in edge.items() if v})


def clean(im0, raw, keep):
    """照著留下的那幾塊剪下來；邊邊沾到的底色拿掉，換成商品自己的顏色"""
    im = np.asarray(im0).astype(np.float32)
    H, W = raw.shape
    a = np.clip((raw - 0.18) / 0.68, 0, 1) * grow(keep, 2)
    ys, xs = np.where(a > 0.1)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    s = max(H, W) / 786
    er = np.clip((blur(a, s * 0.8) - 0.5) * 2 + 0.5 - 0.34, 0, 1)
    er = np.minimum(er, a) if max(x1 - x0, y1 - y0) > 150 else a
    core = np.clip((blur((a > 0.97).astype(np.float32), s * 1.4) - 0.8) / 0.18, 0, 1)
    wt = blur(core, s * 1.8) + 1e-4
    fill = blur(im * core[..., None], s * 1.8) / wt[..., None]
    w2 = blur(core, s * 6) + 1e-4
    far = blur(im * core[..., None], s * 6) / w2[..., None]
    t = np.clip(wt / 0.06, 0, 1)[..., None]
    fill = fill * t + far * (1 - t)
    m = np.clip(blur((a > 0.97).astype(np.float32), s) * 1.6 - 0.62, 0, 1)[..., None]
    p = 3
    out = Image.fromarray(np.dstack([im * m + fill * (1 - m), er * 255]).round().clip(0, 255).astype(np.uint8), "RGBA").crop((max(0, x0 - p), max(0, y0 - p), min(W, x1 + p), min(H, y1 + p)))
    r = min(1, MAX / max(out.size))
    return out.resize((max(1, round(out.width * r)), max(1, round(out.height * r))), Image.LANCZOS) if r < 1 else out


def load(path):
    try:
        got = json.load(open(path, encoding="utf-8"))
        return got if got.get("rules") == RULES else dict(got, no={})      # 規矩改了：以前沒過的再試一次
    except (OSError, ValueError):
        return {}


def main():
    want = json.load(open(os.path.join(HERE, "want.json"), encoding="utf-8"))
    had = load(os.environ.get("HAD") or os.path.join(HERE, "had.json"))
    keys = {it["id"]: it["key"] for w in want["wants"] for it in w["items"] if re.fullmatch(r"[\w-]{1,60}", it["id"])}
    # 上次做好的：商品還在清單上、照片沒換過，就直接用。這次有一區的清單拿不到，不在清單上的先留著
    short = bool(want.get("missing"))
    cuts = {k: v for k, v in (had.get("cuts") or {}).items() if keys.get(k) == v[2] or (short and k not in keys)}
    no = {k: v for k, v in (had.get("no") or {}).items() if keys.get(k) == v[1] or (short and k not in keys)}
    os.makedirs(os.path.join(HERE, "cut"), exist_ok=True)
    read = stamp = cut = None
    t0, tried, late = time.time(), 0, False
    for w in want["wants"]:
        who, good, fit = set(), 0, w.get("fit")             # 有 fit 的是封面：要能放大，寬高也要放得下
        for it in w["items"]:
            k = it["id"]
            if k not in keys or good >= w["need"] or (w.get("one") and it["who"] in who):
                continue
            if k not in cuts and k not in no:
                late = late or time.time() - t0 > MINUTES * 60
                if late:
                    continue
                tried += 1
                t = time.time()
                try:
                    im = photo(it["img"], os.path.join(HERE, "ph", k + ".bin"))
                    if min(im.size) < 100:
                        raise No("照片太小")
                    read, stamp = read or Reader(), stamp or Stamp()
                    texts = read(im)
                    if it["line"] != "women" and (any(STOP.search(x[4]) for x in texts) or stamp(im)):
                        raise No("還在打樣的照片")
                    cut = cut or Cutter()
                    raw = cut(im)
                    keep, info = judge(im, raw, texts, it["line"])
                    out = clean(im, raw, keep)
                    out.save(os.path.join(HERE, "cut", k + ".webp"), quality=86, method=6, alpha_quality=90)
                    cuts[k] = [out.width, out.height, it["key"], int(info["lead"])]
                    said = f"✓ {out.width}×{out.height}{'（可以當封面）' if info['lead'] else ''}"
                except No as e:
                    no[k] = [str(e), it["key"]]
                    said = f"✗ {e} {e.note}"
                except Exception as e:                     # 抓不到、壞掉的檔：這次先跳過，下次再試
                    print(w["use"], k, "先跳過：", type(e).__name__, str(e)[:120], flush=True)
                    continue
                print(w["use"], w.get("name") or "", k, said, f"{time.time() - t:.1f}秒", flush=True)
            if k in cuts and (not fit or (cuts[k][3] and fit[0] <= cuts[k][0] / cuts[k][1] <= fit[1])):
                good += 1
                who.add(it["who"])
        print(f"—— {w['use']} {w.get('name') or ''}：{good} 張", flush=True)
    json.dump({"at": want["at"], "rules": RULES, "cuts": cuts, "no": no}, open(os.path.join(HERE, "list.json"), "w", encoding="utf-8"), ensure_ascii=False)
    print(f"這次試了 {tried} 張，{(time.time() - t0) / 60:.1f} 分鐘" + ("；時間到了，剩下的下次再做" if late else ""), flush=True)


if __name__ == "__main__":
    main()

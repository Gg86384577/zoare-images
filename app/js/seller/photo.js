// 我的商城 — 從手機選照片：在這台裝置上縮小、壓縮好再存，照片不會傳到別的地方。
// 三種用途大小不一樣：招牌裁成正方形、封面寬一點、商品照留原本的比例。
// 壓到 LIMIT.picOne 以下才算數；讀不出來、不是圖片、壓不下來，都回一句白話，原本的照片不會動。

import { LIMIT } from "../data/seller.js";

// side 最長邊依序試到放得下為止｜ratio 裁成寬 ÷ 高（0＝不裁，但太長的條狀照片會裁到 most 倍以內）
const KIND = {
  logo: { side: [320, 240, 180], ratio: 1 },
  cover: { side: [960, 800, 640, 480], ratio: 1.5 },
  item: { side: [720, 600, 480, 360], ratio: 0, most: 1.6 },
};
const QUALITY = [0.82, 0.72, 0.6, 0.48];

/** 讀成畫得出來的圖（手機直拍的會自動轉正） */
async function read(file) {
  try { return await createImageBitmap(file, { imageOrientation: "from-image" }); } catch { /* 舊的系統或特別的格式，改用 img 讀 */ }
  const url = URL.createObjectURL(file);
  try { const img = new Image(); img.src = url; await img.decode(); return img; } finally { URL.revokeObjectURL(url); }
}

/** 縮小、壓縮好的照片（data:image/jpeg…）。做不到就丟出錯誤，error.message 是給人看的話 */
export async function shrink(file, kind = "item") {
  if (!file || (file.type && !file.type.startsWith("image/"))) throw new Error("這不是圖片，選一張照片試試看");
  const { side, ratio, most } = KIND[kind];
  let src;
  try { src = await read(file); } catch { throw new Error("這張照片讀不出來，換一張試試看"); }
  const w = src.naturalWidth || src.width, h = src.naturalHeight || src.height;
  if (!(w > 0 && h > 0)) throw new Error("這張照片讀不出來，換一張試試看");
  const want = ratio || Math.min(most, Math.max(1 / most, w / h));
  const cw = Math.min(w, h * want), ch = Math.min(h, w / want), x = (w - cw) / 2, y = (h - ch) / 2;      // 從中間裁
  const canvas = document.createElement("canvas"), pen = canvas.getContext("2d");
  for (const top of side) {
    const k = Math.min(1, top / Math.max(cw, ch));
    canvas.width = Math.max(1, Math.round(cw * k)); canvas.height = Math.max(1, Math.round(ch * k));
    pen.fillStyle = "white"; pen.fillRect(0, 0, canvas.width, canvas.height);                             // 去背的圖存成 JPEG 會變黑底，先鋪白
    pen.imageSmoothingQuality = "high";
    pen.drawImage(src, x, y, cw, ch, 0, 0, canvas.width, canvas.height);
    for (const q of QUALITY) { const url = canvas.toDataURL("image/jpeg", q); if (url.length <= LIMIT.picOne) { src.close?.(); return url; } }
  }
  src.close?.();
  throw new Error("這張照片壓不到放得下的大小，換一張試試看");
}

let input;
/** 打開手機的相簿或相機：pickPhoto("logo", { busy(on), done(url), fail(why) })。一定要直接在按鈕的點擊事件裡呼叫 */
export function pickPhoto(kind, { busy, done, fail }) {
  input?.remove();                             // 上次打開又按取消的，順手收掉
  input = document.createElement("input");
  Object.assign(input, { type: "file", accept: "image/*", hidden: true });
  input.addEventListener("change", async () => {
    const file = input.files?.[0];
    input.remove();
    if (!file) return;
    busy?.(true);
    try { done(await shrink(file, kind)); } catch (err) { fail(err.message); } finally { busy?.(false); }
  });
  document.body.append(input);
  input.click();
}

// 從手機選照片：在這台裝置上縮小、壓縮。讀不出來、不是圖片、壓不下來，都回一句白話。
// 我的商城（seller/photo.js）和 QBI bot 的「交代」都用這一份。

const QUALITY = [0.82, 0.72, 0.6, 0.48];

/** 讀成畫得出來的圖（手機直拍的會自動轉正） */
async function read(file) {
  try { return await createImageBitmap(file, { imageOrientation: "from-image" }); } catch { /* 舊的系統或特別的格式，改用 img 讀 */ }
  const url = URL.createObjectURL(file);
  try { const img = new Image(); img.src = url; await img.decode(); return img; } finally { URL.revokeObjectURL(url); }
}

/** 縮小、壓縮好的照片（data:image/jpeg…）。做不到就丟出錯誤，error.message 是給人看的話 */
export async function shrinkTo(file, { side, ratio = 0, max }) {
  if (!file || (file.type && !file.type.startsWith("image/"))) throw new Error("這不是圖片，選一張照片試試看");
  let src;
  try { src = await read(file); } catch { throw new Error("這張照片讀不出來，換一張試試看"); }
  const w = src.naturalWidth || src.width, h = src.naturalHeight || src.height;
  if (!(w > 0 && h > 0)) throw new Error("這張照片讀不出來，換一張試試看");
  const want = ratio || w / h;
  const cw = Math.min(w, h * want), ch = Math.min(h, w / want), x = (w - cw) / 2, y = (h - ch) / 2;      // 從中間裁
  const canvas = document.createElement("canvas"), pen = canvas.getContext("2d");
  for (const top of side) {
    const k = Math.min(1, top / Math.max(cw, ch));
    canvas.width = Math.max(1, Math.round(cw * k)); canvas.height = Math.max(1, Math.round(ch * k));
    pen.fillStyle = "white"; pen.fillRect(0, 0, canvas.width, canvas.height);                             // 去背的圖存成 JPEG 會變黑底，先鋪白
    pen.imageSmoothingQuality = "high";
    pen.drawImage(src, x, y, cw, ch, 0, 0, canvas.width, canvas.height);
    for (const q of QUALITY) { const url = canvas.toDataURL("image/jpeg", q); if (url.length <= max) { src.close?.(); return url; } }
  }
  src.close?.();
  throw new Error("這張照片壓不到放得下的大小，換一張試試看");
}

let input;
/** 打開手機的相簿或相機，選好了叫 got(檔案們)。一定要直接在按鈕的點擊事件裡呼叫 */
export function chooseFiles(got, { many = false } = {}) {
  input?.remove();                             // 上次打開又按取消的，順手收掉
  input = document.createElement("input");
  Object.assign(input, { type: "file", accept: "image/*", hidden: true, multiple: many });
  input.addEventListener("change", () => { const files = [...(input.files || [])]; input.remove(); if (files.length) got(files); });
  document.body.append(input);
  input.click();
}

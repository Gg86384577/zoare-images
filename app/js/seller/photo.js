// 我的商城 — 從手機選照片：在這台裝置上縮小、壓縮好再存，照片不會傳到別的地方。
// 三種用途大小不一樣：招牌裁成正方形、封面寬一點、商品照整張留著，不裁。
// 壓到 LIMIT.picOne 以下才算數；讀不出來、不是圖片、壓不下來，都回一句白話，原本的照片不會動。

import { LIMIT } from "../data/seller.js";
import { shrinkTo, chooseFiles } from "../core/photo.js";

// side 最長邊依序試到放得下為止｜ratio 裁成寬 ÷ 高（0＝不裁）
const KIND = {
  logo: { side: [320, 240, 180], ratio: 1 },
  cover: { side: [960, 800, 640, 480], ratio: 1.5 },
  item: { side: [720, 600, 480, 360], ratio: 0 },
};

export const shrink = (file, kind = "item") => shrinkTo(file, { ...KIND[kind], max: LIMIT.picOne });

/** 打開手機的相簿或相機：pickPhoto("logo", { busy(on), done(url), fail(why) })。一定要直接在按鈕的點擊事件裡呼叫 */
export function pickPhoto(kind, { busy, done, fail }) {
  chooseFiles(async ([file]) => {
    busy?.(true);
    try { done(await shrink(file, kind)); } catch (err) { fail(err.message); } finally { busy?.(false); }
  });
}

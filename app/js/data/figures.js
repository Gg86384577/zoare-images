// ZOARÉ 調度台 — bot 可以挑的角色：50 個造型、5 種材質（顏色在 palette.js）
//
// 造型的形狀在 media/bots/代號.webp，由 core/figure.js 上色。全部是自己設計的，沒有用任何現成角色。
// ex、ey：兩顆眼睛在圖上的位置（0–1，左上是 0,0）；size：眼睛大小；eye："glow" 是發光的眼睛（戴面罩、螢幕的）。

export const FIG_KINDS = [{ id: "shape", name: "造型" }, { id: "animal", name: "動物" }, { id: "tech", name: "科技" }];
export const FIG_MATS = [{ id: "matte", name: "霧面" }, { id: "jelly", name: "果凍" }, { id: "holo", name: "幻彩" }, { id: "metal", name: "金屬" }, { id: "aurora", name: "流光" }];
export const LOOKS = [
  { id: "orb", name: "圓球", kind: "shape", eye: "dark", ex: [0.408, 0.592], ey: 0.531, size: 1.0 },
  { id: "squircle", name: "方糖", kind: "shape", eye: "dark", ex: [0.409, 0.591], ey: 0.526, size: 1.0 },
  { id: "capsule", name: "膠囊", kind: "shape", eye: "dark", ex: [0.422, 0.578], ey: 0.425, size: 1.0 },
  { id: "arch", name: "拱門", kind: "shape", eye: "dark", ex: [0.411, 0.589], ey: 0.483, size: 1.0 },
  { id: "dome", name: "半圓", kind: "shape", eye: "dark", ex: [0.411, 0.589], ey: 0.593, size: 1.0 },
  { id: "drop", name: "水滴", kind: "shape", eye: "dark", ex: [0.413, 0.587], ey: 0.58, size: 1.0 },
  { id: "pebble", name: "石頭", kind: "shape", eye: "dark", ex: [0.418, 0.597], ey: 0.516, size: 1.0 },
  { id: "cloud", name: "雲朵", kind: "shape", eye: "dark", ex: [0.411, 0.589], ey: 0.529, size: 1.0 },
  { id: "tri", name: "三角", kind: "shape", eye: "dark", ex: [0.419, 0.581], ey: 0.591, size: 1.0 },
  { id: "hexa", name: "六角", kind: "shape", eye: "dark", ex: [0.411, 0.589], ey: 0.514, size: 1.0 },
  { id: "ring", name: "圓環", kind: "shape", eye: "dark", ex: [0.443, 0.557], ey: 0.266, size: 0.72 },
  { id: "burst", name: "星芒", kind: "shape", eye: "dark", ex: [0.411, 0.589], ey: 0.513, size: 1.0 },
  { id: "clover", name: "四葉", kind: "shape", eye: "dark", ex: [0.415, 0.585], ey: 0.514, size: 1.0 },
  { id: "bloom", name: "花瓣", kind: "shape", eye: "dark", ex: [0.415, 0.585], ey: 0.513, size: 1.0 },
  { id: "aster", name: "小花", kind: "shape", eye: "dark", ex: [0.42, 0.58], ey: 0.507, size: 1.0 },
  { id: "plus", name: "十字", kind: "shape", eye: "dark", ex: [0.415, 0.585], ey: 0.513, size: 1.0 },
  { id: "spark", name: "閃光", kind: "shape", eye: "dark", ex: [0.434, 0.566], ey: 0.511, size: 0.92 },
  { id: "heart", name: "愛心", kind: "shape", eye: "dark", ex: [0.415, 0.585], ey: 0.482, size: 1.0 },
  { id: "leaf", name: "葉片", kind: "shape", eye: "dark", ex: [0.411, 0.589], ey: 0.523, size: 1.0 },
  { id: "flame", name: "火焰", kind: "shape", eye: "dark", ex: [0.415, 0.585], ey: 0.621, size: 1.0 },
  { id: "gem", name: "寶石", kind: "shape", eye: "dark", ex: [0.417, 0.583], ey: 0.538, size: 1.0 },
  { id: "tilt", name: "斜膠囊", kind: "shape", eye: "dark", ex: [0.461, 0.617], ey: 0.477, size: 1.0 },
  { id: "duo", name: "雙球", kind: "shape", eye: "dark", ex: [0.394, 0.559], ey: 0.609, size: 1.0 },
  { id: "stack", name: "疊盤", kind: "shape", eye: "dark", ex: [0.408, 0.592], ey: 0.563, size: 0.86 },
  { id: "cat", name: "貓咪", kind: "animal", eye: "dark", ex: [0.409, 0.591], ey: 0.546, size: 1.0 },
  { id: "bunny", name: "兔子", kind: "animal", eye: "dark", ex: [0.418, 0.582], ey: 0.605, size: 1.0 },
  { id: "bear", name: "小熊", kind: "animal", eye: "dark", ex: [0.409, 0.591], ey: 0.547, size: 1.0 },
  { id: "dog", name: "小狗", kind: "animal", eye: "dark", ex: [0.394, 0.606], ey: 0.522, size: 1.0 },
  { id: "fox", name: "狐狸", kind: "animal", eye: "dark", ex: [0.403, 0.597], ey: 0.49, size: 1.0 },
  { id: "koala", name: "無尾熊", kind: "animal", eye: "dark", ex: [0.343, 0.657], ey: 0.52, size: 1.0 },
  { id: "owl", name: "貓頭鷹", kind: "animal", eye: "white", ex: [0.37, 0.63], ey: 0.479, size: 1.0 },
  { id: "bird", name: "小鳥", kind: "animal", eye: "dark", ex: [0.492, 0.665], ey: 0.506, size: 1.0 },
  { id: "frog", name: "青蛙", kind: "animal", eye: "dark", ex: [0.331, 0.669], ey: 0.33, size: 0.95 },
  { id: "octo", name: "章魚", kind: "animal", eye: "dark", ex: [0.413, 0.587], ey: 0.467, size: 1.0 },
  { id: "whale", name: "鯨魚", kind: "animal", eye: "dark", ex: [0.3, 0.48], ey: 0.591, size: 1.0 },
  { id: "shark", name: "鯊魚", kind: "animal", eye: "dark", ex: [0.406, 0.595], ey: 0.546, size: 1.0 },
  { id: "unicorn", name: "獨角獸", kind: "animal", eye: "dark", ex: [0.41, 0.59], ey: 0.576, size: 1.0 },
  { id: "dino", name: "小恐龍", kind: "animal", eye: "dark", ex: [0.409, 0.591], ey: 0.538, size: 1.0 },
  { id: "robo", name: "機器人", kind: "tech", eye: "glow", ex: [0.409, 0.591], ey: 0.527, size: 1.0 },
  { id: "astro", name: "太空人", kind: "tech", eye: "glow", ex: [0.416, 0.584], ey: 0.533, size: 1.0 },
  { id: "orbit", name: "行星", kind: "tech", eye: "dark", ex: [0.421, 0.579], ey: 0.505, size: 1.0 },
  { id: "screen", name: "螢幕", kind: "tech", eye: "glow", ex: [0.407, 0.593], ey: 0.496, size: 1.0 },
  { id: "chip", name: "晶片", kind: "tech", eye: "dark", ex: [0.416, 0.584], ey: 0.502, size: 1.0 },
  { id: "phones", name: "耳機", kind: "tech", eye: "dark", ex: [0.413, 0.587], ey: 0.547, size: 1.0 },
  { id: "bulb", name: "燈泡", kind: "tech", eye: "dark", ex: [0.417, 0.583], ey: 0.436, size: 1.0 },
  { id: "signal", name: "天線", kind: "tech", eye: "dark", ex: [0.41, 0.59], ey: 0.576, size: 1.0 },
  { id: "bubble", name: "對話框", kind: "tech", eye: "dark", ex: [0.407, 0.593], ey: 0.444, size: 1.0 },
  { id: "cursor", name: "游標", kind: "tech", eye: "dark", ex: [0.338, 0.492], ey: 0.497, size: 0.92 },
  { id: "rocket", name: "火箭", kind: "tech", eye: "dark", ex: [0.426, 0.574], ey: 0.482, size: 1.0 },
  { id: "wisp", name: "精靈", kind: "tech", eye: "dark", ex: [0.39, 0.563], ey: 0.437, size: 1.0 },
];
/** 自己放的圖：存成 PIC_SIDE 見方的一小張，直接跟名單存在一起（太大的不收，免得裝置存不下） */
export const PIC_SIDE = 240;
export const isPic = (x) => typeof x === "string" && x.length < 180000 && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(x);

const BY_ID = new Map(LOOKS.map((x) => [x.id, x]));
export const getLook = (id) => BY_ID.get(id) || LOOKS[0];
export const isLook = (id) => BY_ID.has(id);
export const isMat = (id) => FIG_MATS.some((m) => m.id === id);
export const matName = (id) => (FIG_MATS.find((m) => m.id === id) || FIG_MATS[0]).name;

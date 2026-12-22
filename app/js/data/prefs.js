// ZOARÉ app — 外觀偏好（客人版的主色）。存在這台裝置上。
import { createStore } from "../core/store.js";

/** 四套主色：換主色只是換 #device 上的 data-accent，顏色本身都定義在 css/tokens.css */
export const ACCENTS = [
  { id: "iris", name: "流光藍", swatch: "linear-gradient(135deg, #3d5afe, #5b3df5)" },
  { id: "berry", name: "莓果粉", swatch: "linear-gradient(135deg, #d6336c, #b5309a)" },
  { id: "jade", name: "玉石綠", swatch: "linear-gradient(135deg, #087f65, #0b6e8a)" },
  { id: "ink", name: "墨黑", swatch: "linear-gradient(135deg, #12131c, #2b2e45)" },
];

export const prefs = createStore("prefs", { accent: "iris" }, { version: 1 });

/** 把目前的主色套到畫面上 */
export function applyPrefs() {
  if (typeof document === "undefined") return;
  const d = document.getElementById("device");
  if (!d) return;
  const a = prefs.get().accent;
  if (a && a !== "iris") d.dataset.accent = a; else delete d.dataset.accent;
}

export function setAccent(id) {
  if (!ACCENTS.some((a) => a.id === id)) return;
  prefs.set({ accent: id });
  applyPrefs();
}

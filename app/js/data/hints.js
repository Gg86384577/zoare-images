// ZOARÉ app — 收起來過的提示（例如總覽上的「裝到手機」）：這台裝置記著，不會再出現。設定裡還是找得到
import { createStore } from "../core/store.js";
export const hints = createStore("hints", { install: false, push: false }, { version: 1 });
export const hide = (name) => hints.set({ [name]: true });

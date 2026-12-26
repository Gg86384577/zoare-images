// 換掉網頁版的 core/app.js：畫面是 Swift 畫的，這裡只記得現在在哪一頁，要換頁就跟 Swift 說。
const at = { route: "", params: {}, depth: 1 };
let again = null;

export const LOGO = "media/logo-cat.png";
export const nav = {
  get route() { return at.route; },
  get params() { return at.params; },
  get depth() { return at.depth; },
  push: (route, params = {}) => tell("push", { route, params }),
  replace: (route, params = {}) => tell("replace", { route, params }),
  tab: (tab, params = {}) => tell("tab", { tab, params }),
  back: () => tell("back"),
  refresh: () => tell("refresh"),
  badge() {},                       // 分頁上的數字，Swift 自己照資料畫
};
const tell = (how, more = {}) => globalThis.NATIVE.emit("nav", JSON.stringify({ how, ...more }));

/** Swift 換了一頁：記下來（規則會看現在是不是在看訂單，看訂單的時候更新得勤一點） */
export function standOn({ route = "", params = {}, depth = 1 } = {}) { Object.assign(at, { route, params, depth }); }
/** 重新打開（登入、登出、登入過期） */
export const restart = () => again?.();
export const onRestart = (fn) => { again = fn; };
export const onPage = () => () => {}, onMove = () => () => {};
export const Screen = () => { throw new Error("原生版沒有網頁的畫面"); };

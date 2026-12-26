// 這個 app 接到哪裡
//   null                     示範資料（預覽、在電腦上直接開）
//   { base: "", ways }       正式：跟伺服器同一個網址。從 /app/、/desk/ 打開時，伺服器會在網頁上寫 data-live（app-live.js）；data-ways＝現在可以用哪幾種登入
//   { base: "https://…" }    正式：安裝版的 app（tools/pack.mjs --live=網址，會把這個檔換掉）
const page = globalThis.document?.documentElement?.dataset;
export const LIVE = page?.live == null ? null : { base: page.live, ways: (page.ways || "line").split(" ") };

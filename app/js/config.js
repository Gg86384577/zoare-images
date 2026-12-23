// 這個 app 接到哪裡
//   null                     示範資料（預覽、在電腦上直接開）
//   { base: "" }             正式：跟伺服器同一個網址。從 /app/、/desk/ 打開時，伺服器會換成這一種（app-live.js）
//   { base: "https://…" }    正式：安裝版的 app（tools/pack.mjs --live=網址）
export const LIVE = null;

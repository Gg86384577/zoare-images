// 換掉網頁版的 core/place.js：這裡一定是裝在手機裡的 app。
const here = { os: "ios", app: "", inside: false, pad: false, home: true, framed: false, packed: true, ver: 0, carries: "yes" };
export const place = () => here;
export const APP_NAME = { line: "LINE", web: "這個 app" };
export const placeOf = () => here, webOf = () => "Safari", guideOf = () => null, asPhone = (p) => p;

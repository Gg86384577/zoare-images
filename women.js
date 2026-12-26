import { brandLogo, brandMotion } from "./brand-visuals.js";
// ZOARÉ 韓系女裝官網（/women）
// 只放客人可以看的資料：款名、顏色、尺寸、材質、圖。不放廠商名、貨號、進價、人民幣。
// 價格：有 p 的款顯示台幣（一般 p、VIP v），沒 p 的私訊報價。只放台幣。新款怎麼定價，規則在商家後台「設定」最下面的「計價規則」；拿不到規則就先問老闆，不要自己猜。詢價清單用 LINE 傳到官方帳號 @475fizio。
// 新增款式：圖放 repo women/，在 ITEMS 加一筆（id 不重複，c＝new/down/fleece/top）。

const IMG = "https://raw.githubusercontent.com/Gg86384577/zoare-images/main/women/";
const LOGO = "https://raw.githubusercontent.com/Gg86384577/zoare-images/main/img/logo_dark.png";
const LINE_ID = "@475fizio";

const CATS = [
  { k: "all", t: "全部" },
  { k: "kr", t: "韓國新品" },
  { k: "new", t: "新款羽絨" },
  { k: "down", t: "羽絨・大衣" },
  { k: "fleece", t: "羊羔毛・外套" },
  { k: "top", t: "上衣・裙褲" },
];

const ITEMS = [{"id":"R01","c":"kr","g":"褲裝","n":"冬季加絨高腰喇叭牛仔褲","co":"藍、黑","sz":"S / M / L / XL","img":"r01.jpg","p":1010,"v":890,"m":"內刷毛加絨・韓國東大門新品，約 7～14 天到台"},{"id":"R02","c":"kr","g":"褲裝","n":"冬季加絨雪尼爾彎刀牛仔褲","co":"藍","sz":"S / M / L / XL","img":"r02.jpg","p":1010,"v":890,"m":"雪尼爾內裡加絨・韓國東大門新品，約 7～14 天到台"},{"id":"R03","c":"kr","g":"褲裝","n":"冬季磨毛加絨弧形闊腿褲","co":"米白、棕、藏藍","sz":"S / M / L / XL","img":"r03.jpg","p":1030,"v":920,"m":"棉 97%・彈性纖維 3%・韓國東大門新品，約 7～14 天到台"},{"id":"R04","c":"kr","g":"褲裝","n":"冬季磨毛加絨直筒褲","co":"白、米、黑","sz":"S / M / L / XL","img":"r04.jpg","p":860,"v":760,"m":"磨毛加絨・韓國東大門新品，約 7～14 天到台"},{"id":"R05","c":"kr","g":"裙裝","n":"冬季加絨西裝長版窄裙","co":"灰、黑","sz":"S / M / L / XL","img":"r05.jpg","p":780,"v":690,"m":"加絨西裝料・韓國東大門新品，約 7～14 天到台"},{"id":"R06","c":"kr","g":"裙裝","n":"毛呢A字褲裙","co":"米杏、炭灰","sz":"S / M","img":"r06.jpg","p":860,"v":760,"m":"韓國東大門新品，約 7～14 天到台"},{"id":"R07","c":"kr","g":"針織・外搭","n":"高領落肩針織毛衣","co":"米杏、粉、灰","sz":"F","img":"r07.jpg","p":1090,"v":970,"m":"韓國東大門新品，約 7～14 天到台"},{"id":"R08","c":"kr","g":"針織・外搭","n":"半高領寬袖針織上衣","co":"象牙白、咖啡","sz":"F","img":"r08.jpg","p":1010,"v":890,"m":"韓國東大門新品，約 7～14 天到台"},{"id":"R09","c":"kr","g":"針織・外搭","n":"V領針織背心＋披肩兩件組","co":"象牙白、灰、黑","sz":"F","img":"r09.jpg","p":750,"v":660,"m":"韓國東大門新品，約 7～14 天到台"},{"id":"R10","c":"kr","g":"針織・外搭","n":"毛絨連帽背心外套","co":"象牙白、米杏、咖啡","sz":"F","img":"r10.jpg","p":980,"v":870,"m":"仿皮草毛絨・韓國東大門新品，約 7～14 天到台"},{"id":"R11","c":"kr","g":"上衣","n":"插肩卡通小熊長袖上衣","co":"白身深藍袖、淺藍身深藍袖","sz":"F｜胸寬65（彈性至73）衣長72","img":"r11.jpg","p":1280,"v":1140,"m":"韓國新品，現貨約 7～14 天到台"},{"id":"D01","c":"new","g":"長版・大衣款","n":"毛領寬鬆羽絨大衣","co":"軍綠、本白","sz":"F｜衣長74 胸圍146","m":"90鴨絨 105g・環保毛領","img":"d01.jpg","p":2320,"v":2060},{"id":"D02","c":"new","g":"長版・大衣款","n":"毛領抽繩中長羽絨外套","co":"米白、軍綠","sz":"F｜衣長77 胸圍130","m":"90鴨絨 229g・填充最厚","img":"d02.jpg","p":2520,"v":2230},{"id":"D03","c":"new","g":"長版・大衣款","n":"立領寬版長羽絨外套","co":"中灰、米杏","sz":"F｜衣長86 胸圍148","m":"棉錦面料・90鴨絨 164g","img":"d03.jpg","p":2520,"v":2230},{"id":"D04","c":"new","g":"長版・大衣款","n":"毛領排扣中長羽絨外套","co":"米白、深灰","sz":"F｜衣長78 胸圍138","m":"棉萊賽爾面料・90鴨絨 150g","img":"d04.jpg","p":2770,"v":2460},{"id":"D05","c":"new","g":"長版綁帶大衣","n":"毛領綁帶長版大衣","co":"巧克力色","sz":"F｜衣長103 胸圍126","m":"中空纖維保暖棉（非羽絨）","img":"d05.jpg","p":2520,"v":2230},{"id":"D06","c":"new","g":"毛領・短版款","n":"捲毛領工裝羽絨外套","co":"藏青、卡其","sz":"F｜衣長57 胸圍134","m":"棉滌面料・90鴨絨 130g","img":"d06.jpg","p":2390,"v":2110},{"id":"D07","c":"new","g":"毛領・短版款","n":"毛領短版飛行羽絨外套","co":"軍綠、米白","sz":"F｜衣長55 胸圍124","m":"棉錦面料・90鴨絨 140g","img":"d07.jpg","p":2480,"v":2200},{"id":"D08","c":"new","g":"毛領・短版款","n":"毛領雙排扣短版羽絨外套","co":"卡其、黑","sz":"F","m":"棉錦面料・90鴨絨 154g","img":"d08.jpg","p":2710,"v":2400},{"id":"D09","c":"new","g":"毛領・短版款","n":"毛領立領短版外套","co":"藏青、軍綠","sz":"F｜衣長57 胸圍126","m":"棉錦面料・環保毛領","img":"d09.jpg","p":2260,"v":2000},{"id":"D10","c":"new","g":"毛領・短版款","n":"毛領皮革感羽絨外套","co":"黑","sz":"F｜衣長57 胸圍136","m":"皮革感面料・90鴨絨 140g","img":"d10.jpg","p":2520,"v":2230},{"id":"D11","c":"new","g":"毛領・短版款","n":"毛領連帽麵包羽絨外套","co":"藍、灰","sz":"F｜衣長52 胸圍124","m":"尼龍面料・90鴨絨 170g","img":"d11.jpg","p":2520,"v":2230},{"id":"D12","c":"new","g":"簡約・輕量款","n":"襯衫領短版羽絨外套","co":"黑、白","sz":"F｜衣長62 胸圍132","m":"90鴨絨 105g","img":"d12.jpg","p":2320,"v":2060},{"id":"D13","c":"new","g":"簡約・輕量款","n":"立領輕量短版羽絨外套","co":"黑、銀灰","sz":"F｜衣長62 胸圍120","m":"尼龍面料・90鴨絨 140g","img":"d13.jpg","p":2320,"v":2060},{"id":"D14","c":"new","g":"簡約・輕量款","n":"純棉立領短版羽絨外套","co":"藏青","sz":"F｜衣長54 胸圍128","m":"純棉面料・90鴨絨 100g","img":"d14.jpg","p":2390,"v":2110},{"id":"D15","c":"new","g":"簡約・輕量款","n":"立領輕量羽絨外套","co":"銀灰、黑","sz":"F｜衣長55 胸圍120","m":"尼龍面料・90鴨絨 140g","img":"d15.jpg","p":2520,"v":2230},{"id":"D16","c":"new","g":"簡約・輕量款","n":"連帽輕量羽絨外套","co":"淡藍、灰、黑","sz":"F","m":"尼龍面料・90鴨絨 153g","img":"d16.jpg","p":2520,"v":2230},{"id":"D17","c":"new","g":"簡約・輕量款","n":"毛領鋪棉背心","co":"卡其、深棕","sz":"F｜衣長54 胸圍120","m":"鋪棉（非羽絨）","img":"d17.jpg","p":1650,"v":1460},{"id":"W01","c":"down","n":"捲毛翻領短版羽絨","co":"米白、黑","img":"k01.jpg"},{"id":"W02","c":"down","n":"毛領羽絨夾克・附毛邊手套","co":"黑","img":"k02.jpg"},{"id":"W03","c":"down","n":"毛領收腰中長羽絨","co":"軍綠、米白","img":"k03.jpg"},{"id":"W04","c":"down","n":"連帽輕薄羽絨外套","co":"灰藍、銀灰、黑","img":"k04.jpg"},{"id":"W05","c":"down","n":"羊羔毛立領麵包羽絨","co":"咖啡","img":"k05.jpg"},{"id":"W06","c":"down","n":"捲毛領中長工裝羽絨","co":"淺灰、深灰","img":"k06.jpg"},{"id":"W07","c":"down","n":"捲毛大翻領工裝羽絨","co":"卡其、深藍","img":"k07.jpg"},{"id":"W08","c":"down","n":"立領輕薄羽絨夾克","co":"灰卡其、黑","img":"k08.jpg"},{"id":"W09","c":"down","n":"短版立領輕羽絨","co":"銀灰、深藍","img":"k09.jpg"},{"id":"W10","c":"down","n":"高立領綁帶羽絨大衣","co":"卡其","img":"k10.jpg"},{"id":"W11","c":"down","n":"立領輕羽絨背心","co":"粉、白、灰、黑","img":"k11.jpg"},{"id":"W12","c":"down","n":"燈芯絨短版羽絨夾克","co":"深藍","img":"k12.jpg"},{"id":"W13","c":"down","n":"捲毛內領排扣夾克","co":"深灰","img":"k13.jpg"},{"id":"W14","c":"down","n":"大毛領寬版羽絨","co":"咖啡、米白","img":"k14.jpg"},{"id":"W15","c":"down","n":"毛邊連帽短版羽絨","co":"寶藍、深灰","img":"k15.jpg"},{"id":"W16","c":"down","n":"毛領連帽牛角扣短版羽絨","co":"灰卡其","img":"k16.jpg"},{"id":"W17","c":"down","n":"毛領皮革短版夾克","co":"黑","img":"k17.jpg"},{"id":"W18","c":"down","n":"灰毛領皮革飛行員羽絨","co":"深咖啡","img":"k18.jpg"},{"id":"W19","c":"down","n":"大口袋立領羽絨","co":"米白","img":"k19.jpg"},{"id":"W20","c":"down","n":"灰毛翻領短版羽絨","co":"深灰","img":"k20.jpg"},{"id":"W21","c":"down","n":"毛領綁帶長版大衣","co":"深咖啡","img":"k21.jpg"},{"id":"W22","c":"down","n":"大毛領短版羽絨夾克","co":"灰、卡其、咖啡","img":"k22.jpg"},{"id":"W23","c":"fleece","n":"捲毛領飛行員夾克","co":"米白、咖啡","img":"k23.jpg"},{"id":"W24","c":"fleece","n":"毛領立領短夾克","co":"灰、深藍","img":"k24.jpg"},{"id":"W25","c":"fleece","n":"白捲毛領皮革夾克","co":"深咖啡","img":"k25.jpg"},{"id":"W26","c":"fleece","n":"毛領麂皮感飛行員夾克","co":"軍綠灰","img":"k26.jpg"},{"id":"W27","c":"fleece","n":"羊羔毛雙排扣短外套","co":"卡其、深藍、黑","img":"k27.jpg"},{"id":"W28","c":"fleece","n":"捲毛大翻領皮革夾克","co":"咖啡","img":"k28.jpg"},{"id":"W29","c":"fleece","n":"毛毛短背心","co":"深咖、奶茶","img":"k29.jpg"},{"id":"W30","c":"fleece","n":"條紋羊羔毛連帽上衣","co":"粉、灰","img":"k30.jpg"},{"id":"W31","c":"fleece","n":"碎花羊羔毛連帽外套","co":"米黃碎花、藍碎花","img":"k31.jpg"},{"id":"W32","c":"fleece","n":"格紋拼接羊羔毛背心","co":"米灰、綠","img":"k32.jpg"},{"id":"W33","c":"fleece","n":"羊羔毛口袋背心","co":"灰","img":"k33.jpg"},{"id":"W34","c":"fleece","n":"雪花圖騰雙面穿外套","co":"米白","img":"k34.jpg"},{"id":"W35","c":"fleece","n":"雪花小熊雙面穿外套","co":"米白條紋、深藍","img":"k35.jpg"},{"id":"W36","c":"top","n":"蕾絲邊羊羔毛短褲","co":"米白、咖啡、灰","img":"k36.jpg"},{"id":"W37","c":"top","n":"荷葉邊羊羔毛短褲","co":"米白、粉、咖啡、黑","img":"k37.jpg"},{"id":"W38","c":"top","n":"絲絨蕾絲細肩帶背心","co":"咖啡、深咖、黑","img":"k38.jpg"},{"id":"W39","c":"top","n":"碎花不規則下擺上衣","co":"白、米黃","img":"k39.jpg","m":"內刷毛"},{"id":"W40","c":"top","n":"蕾絲領提花V領毛衣","co":"米白、淺藍、咖啡","img":"k40.jpg"},{"id":"W41","c":"top","n":"荷葉領蕾絲袖針織上衣","co":"米白","img":"k41.jpg"},{"id":"W42","c":"top","n":"格紋拼接蓬蓬裙","co":"咖啡、黑","img":"k42.jpg"},{"id":"W43","c":"top","n":"荷葉邊印花長袖上衣","co":"象牙白、炭灰","img":"k43.jpg"},{"id":"W44","c":"top","n":"菱格絨面連帽上衣","co":"燕麥、炭灰","img":"k44.jpg"},{"id":"W45","c":"top","n":"碎花半拉鍊刷毛上衣・蕾絲下擺","co":"米白、深藍","img":"k45.jpg"},{"id":"W46","c":"top","n":"小熊印花蕾絲肩上衣","co":"黑、白","img":"k46.jpg"},{"id":"W47","c":"top","n":"豹紋縮口工裝褲","co":"咖啡豹紋、灰豹紋","img":"k47.jpg"},{"id":"W48","c":"top","n":"碎花縮口工裝褲","co":"米白碎花、深色碎花","img":"k48.jpg"},{"id":"W49","c":"top","n":"荷葉邊條紋喇叭褲","co":"咖啡、灰藍、深灰","img":"k49.jpg"}];

// 款式｜顏色 → 下單用的代號（跟商品清單 catalog.json 裡的女裝是同一個）。網頁和新版 app 都用這一份。
export const ORDK = {"R01|藍": "韓系女裝 韓國|ZW-R01-1", "R01|黑": "韓系女裝 韓國|ZW-R01-2", "R02|藍": "韓系女裝 韓國|ZW-R02-1", "R03|米白": "韓系女裝 韓國|ZW-R03-1", "R03|棕": "韓系女裝 韓國|ZW-R03-2", "R03|藏藍": "韓系女裝 韓國|ZW-R03-3", "R04|白": "韓系女裝 韓國|ZW-R04-1", "R04|米": "韓系女裝 韓國|ZW-R04-2", "R04|黑": "韓系女裝 韓國|ZW-R04-3", "R05|灰": "韓系女裝 韓國|ZW-R05-1", "R05|黑": "韓系女裝 韓國|ZW-R05-2", "R06|米杏": "韓系女裝 韓國|ZW-R06-1", "R06|炭灰": "韓系女裝 韓國|ZW-R06-2", "R07|米杏": "韓系女裝 韓國|ZW-R07-1", "R07|粉": "韓系女裝 韓國|ZW-R07-2", "R07|灰": "韓系女裝 韓國|ZW-R07-3", "R08|象牙白": "韓系女裝 韓國|ZW-R08-1", "R08|咖啡": "韓系女裝 韓國|ZW-R08-2", "R09|象牙白": "韓系女裝 韓國|ZW-R09-1", "R09|灰": "韓系女裝 韓國|ZW-R09-2", "R09|黑": "韓系女裝 韓國|ZW-R09-3", "R10|象牙白": "韓系女裝 韓國|ZW-R10-1", "R10|米杏": "韓系女裝 韓國|ZW-R10-2", "R10|咖啡": "韓系女裝 韓國|ZW-R10-3", "R11|白身深藍袖": "韓系女裝 韓國|ZW-R11-1", "R11|淺藍身深藍袖": "韓系女裝 韓國|ZW-R11-2", "D01|軍綠": "韓系女裝 現貨|ZW-D01-1", "D01|本白": "韓系女裝 現貨|ZW-D01-2", "D02|米白": "韓系女裝 現貨|ZW-D02-1", "D02|軍綠": "韓系女裝 現貨|ZW-D02-2", "D03|中灰": "韓系女裝 現貨|ZW-D03-1", "D03|米杏": "韓系女裝 現貨|ZW-D03-2", "D04|米白": "韓系女裝 現貨|ZW-D04-1", "D04|深灰": "韓系女裝 現貨|ZW-D04-2", "D05|巧克力色": "韓系女裝 現貨|ZW-D05-1", "D06|藏青": "韓系女裝 現貨|ZW-D06-1", "D06|卡其": "韓系女裝 現貨|ZW-D06-2", "D07|軍綠": "韓系女裝 現貨|ZW-D07-1", "D07|米白": "韓系女裝 現貨|ZW-D07-2", "D08|卡其": "韓系女裝 現貨|ZW-D08-1", "D08|黑": "韓系女裝 現貨|ZW-D08-2", "D09|藏青": "韓系女裝 現貨|ZW-D09-1", "D09|軍綠": "韓系女裝 現貨|ZW-D09-2", "D10|黑": "韓系女裝 現貨|ZW-D10-1", "D11|藍": "韓系女裝 現貨|ZW-D11-1", "D11|灰": "韓系女裝 現貨|ZW-D11-2", "D12|黑": "韓系女裝 現貨|ZW-D12-1", "D12|白": "韓系女裝 現貨|ZW-D12-2", "D13|黑": "韓系女裝 現貨|ZW-D13-1", "D13|銀灰": "韓系女裝 現貨|ZW-D13-2", "D14|藏青": "韓系女裝 現貨|ZW-D14-1", "D15|銀灰": "韓系女裝 現貨|ZW-D15-1", "D15|黑": "韓系女裝 現貨|ZW-D15-2", "D16|淡藍": "韓系女裝 現貨|ZW-D16-1", "D16|灰": "韓系女裝 現貨|ZW-D16-2", "D16|黑": "韓系女裝 現貨|ZW-D16-3", "D17|卡其": "韓系女裝 現貨|ZW-D17-1", "D17|深棕": "韓系女裝 現貨|ZW-D17-2"};

// 下單代號 → 哪一款、什麼顏色
let BY_KEY = null;
export function styleOf(k) {
  if (!BY_KEY) BY_KEY = new Map(Object.entries(ORDK).map(([a, b]) => [b, { id: a.split("|")[0], color: a.split("|")[1] || "" }]));
  return BY_KEY.get(k) || null;
}

/** 下單代號 → 這一款的第一個尺寸（沒有分尺寸的是 F） */
export function sizeOf(k) {
  const s = styleOf(k), x = s && ITEMS.find((i) => i.id === s.id);
  return String((x && x.sz) || "F").split(/[/｜]/)[0].trim() || "F";
}

// 新版 app 用的女裝清單：每一款多附上每個顏色的下單代號；沒有代號的（私訊報價）就只能看
const appItems = () => ITEMS.map((x) => {
  const keys = {};
  for (const c of String(x.co || "").split("、").map((t) => t.trim()).filter(Boolean)) if (ORDK[x.id + "|" + c]) keys[c] = ORDK[x.id + "|" + c];
  return { ...x, img: x.img ? IMG + x.img : "", keys };
});

export function handleWomen(request) {
  const url = new URL(request.url);
  if (url.pathname === "/women/app.json") return Response.json(appItems(), { headers: { "cache-control": "public, max-age=300" } });
  if (url.pathname === "/women/items.json") return Response.json(ITEMS, { headers: { "cache-control": "public, max-age=300" } });
  return new Response(PAGE, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=120" } });
}

const PAGE = `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>ZOARÉ 高品質韓系女裝批發</title>
<meta name="description" content="高品質韓系女裝批發：羽絨外套、羊羔毛外套、上衣裙褲。每款 2 件起，可混色，LINE 私訊報價。">
<meta property="og:title" content="ZOARÉ 高品質韓系女裝批發">
<meta property="og:description" content="2026 冬季新款｜羽絨・羊羔毛・上衣裙褲｜每款 2 件起，LINE 私訊報價">
<meta property="og:image" content="${IMG}d02.jpg">
<meta name="theme-color" content="#F3F4F5">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Chiron+Sung+HK:wght@500;700&family=M+PLUS+Rounded+1c:wght@800&display=swap">
<style>
:root{--bg:#F3F4F5;--card:#fff;--ink:#1D1D1F;--mu:#5E6268;--line:#E2E4E7;--silver:#C9CCD0;--gold:#B8955A;--btn:#161616;
--num:"M PLUS Rounded 1c",-apple-system,"PingFang TC",sans-serif;--serif:"Instrument Serif","Chiron Sung HK","Songti TC","Noto Serif TC",serif;--sh:0 1px 4px rgba(40,44,52,.07)}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
html{scroll-behavior:smooth}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.7 var(--serif);-webkit-font-smoothing:antialiased}
img{-webkit-touch-callout:none;-webkit-user-select:none;user-select:none;-webkit-user-drag:none;pointer-events:none}
button{font:inherit;color:inherit;cursor:pointer;border:0;background:none}
.wrap{max-width:1080px;margin:0 auto;padding:0 16px}
/* 頁首 */
.top{position:sticky;top:0;z-index:20;background:rgba(243,244,245,.86);backdrop-filter:saturate(1.4) blur(14px);-webkit-backdrop-filter:saturate(1.4) blur(14px);border-bottom:1px solid transparent;transition:border-color .3s}
.top.on{border-color:var(--line)}
.bar{display:flex;align-items:center;justify-content:space-between;height:56px}
.bar img{height:20px;display:block}
.wm{display:flex;align-items:center;gap:10px}
.metal{display:block;height:22px;aspect-ratio:3076/764;-webkit-mask:url(${LOGO}) center/contain no-repeat;mask:url(${LOGO}) center/contain no-repeat;background:linear-gradient(180deg,#A3A8B0 0%,#3D4047 45%,#B9BDC4 62%,#5A5E66 100%)}
.wm small{font:400 11px/1 var(--serif);letter-spacing:.42em;color:#5E6268}
.gl{display:block;width:16px;height:1px;background:var(--gold)}
@media(max-width:340px){.wm small,.gl{display:none}}
.bar .k{font-size:12px;letter-spacing:.18em;color:var(--mu)}
.ask{display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 16px;border-radius:99px;background:var(--btn);color:#fff;font-size:14px;font-weight:700}
.ask b{display:inline-grid;place-items:center;min-width:20px;height:20px;padding:0 6px;border-radius:99px;background:#fff;color:var(--btn);font:800 12px/1 -apple-system,"PingFang TC",sans-serif}
/* 封面 */
.hero{position:relative;overflow:hidden;padding:48px 0 32px;background:linear-gradient(160deg,#FAFAFB 0%,#E4E6E9 46%,#F5F6F7 70%,#DADDE1 100%)}
.hero:after{content:"";position:absolute;inset:-40% -60%;background:linear-gradient(105deg,transparent 40%,rgba(255,255,255,.75) 50%,transparent 60%);animation:sheen 7s ease-in-out infinite;pointer-events:none}
@keyframes sheen{0%,25%{transform:translateX(-40%)}75%,100%{transform:translateX(40%)}}
.hero .wrap{position:relative;z-index:1;display:grid;gap:24px}
.eyebrow{font-size:12px;letter-spacing:.32em;color:var(--mu)}
.hero h1{margin:8px 0 0;font:400 clamp(44px,11vw,104px)/.95 var(--serif);letter-spacing:-.01em}
.hero h1 i{font-style:italic;color:#7A7E85}
.hero .zh{margin:12px 0 0;font-size:clamp(20px,4.6vw,30px);font-weight:700;letter-spacing:.08em}
.rule{width:56px;height:1px;background:var(--gold);margin:16px 0}
.facts{display:flex;flex-wrap:wrap;gap:8px;margin:0;padding:0;list-style:none}
.facts li{padding:6px 12px;border-radius:99px;background:rgba(255,255,255,.7);border:1px solid var(--line);font-size:13px}
.strip{display:flex;gap:10px;overflow:hidden;mask-image:linear-gradient(90deg,transparent,#000 8%,#000 92%,transparent)}
.strip .rail{display:flex;gap:10px;animation:rail 40s linear infinite}
.strip img{width:120px;height:160px;object-fit:cover;border-radius:12px;box-shadow:var(--sh);background:#fff}
@keyframes rail{to{transform:translateX(-50%)}}
@media(min-width:860px){.hero .wrap{grid-template-columns:1.1fr 1fr;align-items:center}.strip img{width:150px;height:200px}}
/* 怎麼叫貨 */
.how{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:24px 0 8px}
.how div{background:var(--card);border-radius:12px;padding:12px;box-shadow:var(--sh)}
.how em{display:block;font:italic 400 26px/1 var(--serif);color:var(--gold)}
.how b{display:block;margin-top:6px;font-size:14px}
.how span{display:block;font-size:12px;line-height:1.5;color:var(--mu)}
/* 分類 */
.tabs{position:sticky;top:56px;z-index:15;background:rgba(243,244,245,.9);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px)}
.tabs .wrap{display:flex;gap:8px;overflow-x:auto;padding:10px 16px;scrollbar-width:none}
.tabs .wrap::-webkit-scrollbar{display:none}
.tab{flex:none;height:36px;padding:0 16px;border-radius:99px;border:1px solid var(--line);background:#fff;font-size:14px;white-space:nowrap}
.tab[aria-selected=true]{background:var(--btn);border-color:var(--btn);color:#fff;font-weight:700}
.tab small{margin-left:4px;font:600 11px -apple-system,sans-serif;opacity:.7}
.sec{margin:24px 0 12px;display:flex;align-items:baseline;gap:10px}
.sec h2{margin:0;font-size:22px;letter-spacing:.04em}
.sec span{font-size:13px;color:var(--mu)}
/* 商品 */
.grid{display:grid;grid-template-columns:repeat(2,1fr);gap:12px}
@media(min-width:700px){.grid{grid-template-columns:repeat(3,1fr)}}
@media(min-width:980px){.grid{grid-template-columns:repeat(4,1fr)}}
.card{position:relative;padding:0;display:flex;flex-direction:column;text-align:left;background:var(--card);border-radius:12px;overflow:hidden;box-shadow:var(--sh);transition:transform .35s cubic-bezier(.2,.7,.2,1),box-shadow .35s}
.card:active{transform:scale(.97)}
@media(hover:hover){.card:hover{transform:translateY(-4px);box-shadow:0 10px 24px rgba(40,44,52,.12)}.card:hover .ph img{transform:scale(1.05)}}
.ph{position:relative;aspect-ratio:4/5;background:#F7F7F8;overflow:hidden}
.ph img{width:100%;height:100%;object-fit:cover;transition:transform .6s cubic-bezier(.2,.7,.2,1)}
.no{position:absolute;left:8px;top:8px;padding:2px 8px;border-radius:99px;background:rgba(255,255,255,.88);font:700 11px/1.6 -apple-system,"PingFang TC",sans-serif;letter-spacing:.04em}
.in{position:absolute;right:8px;top:8px;padding:2px 8px;border-radius:99px;background:var(--btn);color:#fff;font:700 11px/1.6 -apple-system,"PingFang TC",sans-serif}
.meta{padding:10px 12px 12px}
.meta h3{margin:0;font-size:15px;line-height:1.35;font-weight:700}
.meta p{margin:4px 0 0;font-size:12px;line-height:1.5;color:var(--mu)}
.meta .q{margin-top:6px;font-size:12px;color:var(--ink);letter-spacing:.04em}
.meta .pr{margin-top:6px;font:800 18px/1.2 var(--num);letter-spacing:.01em}
.meta .pr+.q{margin-top:2px;color:var(--mu)}
.meta .vip{margin-top:4px;display:flex;align-items:center;gap:6px;font-size:12px}
.tagv{display:inline-block;padding:0 8px;border-radius:99px;background:var(--btn);color:#fff;font:800 10px/1.8 -apple-system,"PingFang TC",sans-serif;letter-spacing:.06em}
.meta .vip .num{font-size:15px}
.price .pbig{display:block;font:800 26px/1.2 var(--num);margin-bottom:4px}
.num{font-family:var(--num);font-weight:800}
.reveal{opacity:0;transform:translateY(18px)}
.reveal.show{opacity:1;transform:none;transition:opacity .6s ease,transform .6s cubic-bezier(.2,.7,.2,1)}
/* 底部 */
.foot{margin:40px 0 0;padding:32px 0 120px;border-top:1px solid var(--line);text-align:center;color:var(--mu);font-size:13px}
.foot img{height:22px;margin-bottom:8px}
.foot a{color:var(--ink)}
.fab{position:fixed;left:50%;bottom:calc(16px + env(safe-area-inset-bottom));z-index:30;transform:translate(-50%,140%);transition:transform .45s cubic-bezier(.2,.9,.3,1.2);display:flex;align-items:center;gap:10px;height:48px;padding:0 20px;border-radius:99px;background:var(--btn);color:#fff;font-size:15px;font-weight:700;box-shadow:0 8px 24px rgba(0,0,0,.22)}
.fab.on{transform:translate(-50%,0)}
.fab b{display:inline-grid;place-items:center;min-width:22px;height:22px;padding:0 6px;border-radius:99px;background:#fff;color:var(--btn);font:800 12px/1 -apple-system,sans-serif}
.bump{animation:bump .4s}
@keyframes bump{40%{transform:translate(-50%,0) scale(1.08)}}
/* 面板 */
.mask{position:fixed;inset:0;z-index:40;background:rgba(20,20,22,.42);opacity:0;pointer-events:none;transition:opacity .3s}
.mask.on{opacity:1;pointer-events:auto}
.sheet{position:fixed;left:0;right:0;bottom:0;z-index:41;max-height:92vh;overflow:auto;background:#fff;border-radius:18px 18px 0 0;transform:translateY(105%);transition:transform .4s cubic-bezier(.2,.8,.2,1);padding:0 0 calc(16px + env(safe-area-inset-bottom))}
.sheet.on{transform:none}
@media(min-width:760px){.sheet{left:50%;right:auto;bottom:auto;top:50%;width:720px;border-radius:18px;transform:translate(-50%,-46%) scale(.96);opacity:0;pointer-events:none;transition:transform .35s,opacity .3s}.sheet.on{transform:translate(-50%,-50%);opacity:1;pointer-events:auto}}
.grab{width:40px;height:4px;border-radius:4px;background:var(--line);margin:8px auto}
.x{position:absolute;right:8px;top:8px;width:44px;height:44px;border-radius:99px;font-size:22px;line-height:1;color:var(--mu)}
.dt{display:grid;gap:16px;padding:8px 16px 0}
@media(min-width:760px){.dt{grid-template-columns:1fr 1fr;padding:24px}.grab{display:none}}
.dt .big{aspect-ratio:4/5;border-radius:12px;overflow:hidden;background:#F7F7F8}
.dt .big img{width:100%;height:100%;object-fit:cover}
.dt h3{margin:0;font-size:22px;line-height:1.3}
.dt .sub{margin:4px 0 0;font-size:12px;color:var(--mu);letter-spacing:.06em}
.rows{margin:12px 0 0;padding:0;list-style:none;font-size:14px}
.rows li{display:flex;gap:12px;padding:8px 0;border-bottom:1px solid var(--line)}
.rows li span{flex:none;width:44px;color:var(--mu)}
.lbl{margin:16px 0 8px;font-size:13px;color:var(--mu)}
.chips{display:flex;flex-wrap:wrap;gap:8px}
.chip{min-height:40px;padding:0 16px;border-radius:99px;border:1px solid var(--line);background:#fff;font-size:14px}
.chip[aria-pressed=true]{border-color:var(--btn);background:var(--btn);color:#fff;font-weight:700}
.qty{display:inline-flex;align-items:center;border:1px solid var(--line);border-radius:99px;overflow:hidden}
.qty button{width:44px;height:44px;font-size:20px}
.qty output{min-width:40px;text-align:center;font:700 16px -apple-system,sans-serif}
.price{margin:16px 0 0;padding:12px;border-radius:12px;background:#F5F6F7;font-size:13px;line-height:1.6}
.price b{font-size:15px}
.go{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;height:48px;margin-top:16px;border-radius:99px;background:var(--btn);color:#fff;font-size:15px;font-weight:700}
.go:disabled{opacity:.4}
.ghost{display:block;width:100%;height:44px;margin-top:8px;border-radius:99px;border:1px solid var(--line);font-size:14px}
.lst{list-style:none;margin:0;padding:0 16px}
.lst li{display:flex;gap:12px;align-items:center;padding:12px 0;border-bottom:1px solid var(--line)}
.lst img{width:56px;height:70px;object-fit:cover;border-radius:8px;flex:none;background:#F7F7F8}
.lst .t{flex:1;min-width:0;font-size:14px;line-height:1.4}
.lst .t small{display:block;color:var(--mu);font-size:12px}
.lst .t .warn{color:#B4472F}
.lst .del{width:44px;height:44px;color:var(--mu);font-size:13px}
.lst .qty button{width:36px;height:36px;font-size:18px}
.lst .qty output{min-width:28px;font-size:14px}
.sh{padding:16px 16px 4px}
.sh h3{margin:0;font-size:20px}
.sh p{margin:4px 0 0;font-size:13px;color:var(--mu)}
.empty{padding:32px 16px;text-align:center;color:var(--mu)}
.toast{position:fixed;left:50%;top:72px;z-index:60;transform:translate(-50%,-20px);opacity:0;padding:8px 16px;border-radius:99px;background:var(--btn);color:#fff;font-size:14px;transition:.3s;pointer-events:none}
.toast.on{opacity:1;transform:translate(-50%,0)}
:focus-visible{outline:2px solid var(--gold);outline-offset:2px}
@media(prefers-reduced-motion:reduce){*,*:after{animation:none!important;transition:none!important}.reveal{opacity:1;transform:none}}
.plans{display:grid;gap:12px;margin:8px auto 34px;scroll-margin-top:120px}.plans h2{font-size:22px;margin:0}.plans>p{margin:0 0 4px;color:#5E6268;font-size:13px}
.pl{background:#fff;border:1px solid var(--line);border-radius:18px;padding:18px 18px 16px}.pl.vip{background:#161616;color:#fff;border-color:#161616}.pl .k{font-size:11px;letter-spacing:.2em;color:var(--gold);font-weight:700}
.pl h3{margin:4px 0 2px;font-size:19px}.pl .pr{font:800 22px/1.3 "M PLUS Rounded 1c",-apple-system,sans-serif}.pl .pr small{font-size:12px;font-weight:700;opacity:.7}.pl ul{margin:10px 0 0;padding-left:18px;font-size:13.5px;line-height:1.8}
.pl .go{margin-top:14px}.pl.vip .go{background:#fff;color:#161616}.pl .row{display:flex;gap:8px}.pl .row .ghost{margin-top:14px;height:48px}
@media(min-width:760px){.plans .cols{grid-template-columns:1fr 1fr}}.plans .cols{display:grid;gap:12px}
.note2{font-size:12px;color:#5E6268;margin:8px 0 0;line-height:1.6}
.fld{display:block;margin:12px 0 0;font-size:13px;color:#5E6268}.fld input,.fld select,.fld textarea{display:block;width:100%;margin-top:5px;height:46px;border:1px solid var(--line);border-radius:12px;padding:0 12px;font-size:16px;background:#fff;color:var(--ink);font-family:inherit}.fld textarea{height:auto;padding:10px 12px}
.tot{font-size:15px;margin:4px 0 2px}.bank{white-space:pre-wrap;background:#F3F4F5;border-radius:12px;padding:12px 14px;font-size:14px;line-height:1.7;margin:6px 0 4px}.err2{color:#9e1b1b;font-size:13px;white-space:pre-wrap;margin-top:8px;line-height:1.6}
.pays{display:flex;gap:8px;margin-top:5px}.pay{flex:1}.pay input{position:absolute;opacity:0;pointer-events:none}.pay span{display:flex;align-items:center;justify-content:center;height:46px;border:1.5px solid var(--line);border-radius:12px;background:#fff;font-size:15px;color:var(--ink)}.pay input:checked+span{border-color:var(--ink);background:var(--ink);color:#fff}.pay input:focus-visible+span{outline:2px solid var(--ink);outline-offset:2px}
.lpbtn{display:block;margin:10px 0;background:#06c755;color:#fff;text-decoration:none;font-weight:700;border-radius:99px;height:48px;line-height:48px;text-align:center;font-size:16px}.lpqr{display:block;width:180px;max-width:70%;margin:8px auto 0;border-radius:12px;background:#fff}
</style></head>
<body oncontextmenu="return false">
<header class="top" id="top"><div class="wrap bar"><span class="wm" role="img" aria-label="ZOARÉ WOMEN"><img class="zoare-cat-logo" src="${brandLogo}" alt=""><i class="gl"></i><small>WOMEN</small></span><button class="ask" id="askTop" type="button">我的清單 <b id="nTop">0</b></button></div></header>

<section class="hero"><div class="wrap">
  <div>
    <div class="eyebrow">2026 WINTER COLLECTION</div>
    <h1>Korean<br><i>Womenswear</i></h1>
    <p class="zh">高品質韓系女裝批發</p>
    <div class="rule"></div>
    <ul class="facts"><li>高品質面料與做工</li><li>羽絨・羊羔毛・上衣裙褲</li><li>每款 2 件起，可混色</li><li>VIP 會員另有優惠價</li></ul>
  </div>
  <div class="strip" aria-hidden="true"><div class="rail" id="rail"></div></div>
</div></section>

<div class="wrap">
  <div class="how">
    <div><em>01</em><b>挑款</b><span>點商品選顏色、件數，加進清單</span></div>
    <div><em>02</em><b>直接下單</b><span>有標價的款用 LINE 登入直接下單</span></div>
    <div><em>03</em><b>沒標價的問報價</b><span>清單一鍵帶進官方 LINE 報價</span></div>
  </div>
</div>

<nav class="tabs" aria-label="分類"><div class="wrap" id="tabs" role="tablist"></div></nav>
<main class="wrap" id="main"></main>

<section class="wrap plans" id="plans">
  <h2>VIP 會員・開團素材包</h2><p>女裝和日本角色商品共用同一個會員，一次加入兩邊都適用</p>
  <div class="cols">
  <div class="pl vip"><div class="k">VIP MEMBER</div><h3>VIP 會員</h3><div class="pr">NT$1,000<small> / 月</small></div>
   <ul><li>羽絨新款直接用 VIP 價，每件省 <span class="num">NT$190～310</span></li><li>每月送 <span class="num">NT$1,000</span> 購物金（5 張 <span class="num">$200</span>，每筆滿 <span class="num">$3,000</span> 用 1 張）</li><li>每月 10 張國內＋10 張國際運費券</li><li>不限總件數，開團素材包免費</li></ul>
   <button class="go" type="button" data-buy="MEMBER|VIP">加入 VIP</button></div>
  <div class="pl"><div class="k">STARTER PACK</div><h3>開團素材包</h3><div class="pr">NT$149<small> / 單週</small>・NT$399<small> / 包月</small></div>
   <ul><li>每週 10 款新品宣傳圖</li><li>FB、IG、Threads 文案寫好，直接貼就能開團</li><li>VIP 會員免費</li></ul>
   <div class="row"><button class="go" type="button" data-buy="PACK|WEEK">買單週</button><button class="ghost" type="button" data-buy="PACK|MONTH">買包月</button></div></div>
  </div>
  <p class="note2">一般會員 <span class="num">NT$100</span>／月：混批 21 件、每月 5 張國內運費券。<a href="#" data-buy="MEMBER|GEN" style="text-decoration:underline;color:var(--ink)">加入一般會員</a></p>
</section>

<footer class="wrap foot">
  <img src="${LOGO}" alt="ZOARÉ" style="height:26px;margin-bottom:8px"><div style="display:flex;align-items:center;justify-content:center;gap:12px;margin-bottom:14px;font-size:12px;letter-spacing:.5em;color:#5E6268;padding-left:.5em"><i class="gl" style="width:28px"></i>WOMEN<i class="gl" style="width:28px"></i></div>
  官方 LINE：${LINE_ID}<br>
  也有日本角色商品批發：<a href="/shop">逛批發商城</a>
</footer>

<button class="fab" id="fab" type="button">看我的清單 <b id="nFab">0</b></button>
<div class="mask" id="mask"></div>
<section class="sheet" id="sheet" role="dialog" aria-modal="true"><div class="grab"></div><button class="x" id="x" type="button" aria-label="關閉">×</button><div id="sb"></div></section>
<div class="toast" id="toast" role="status"></div>

<script>
const IMG=${JSON.stringify(IMG)},LINE_ID=${JSON.stringify(LINE_ID)};
const CATS=${JSON.stringify(CATS)};
const ITEMS=${JSON.stringify(ITEMS)};
const SUB={kr:"高品質韓國東大門 2026 秋冬新品，褲裙、針織都有",new:"高品質 2026 新款，冬天主力",down:"高品質羽絨，短版、中長版都有",fleece:"高品質羊羔毛外套、背心、雙面穿",top:"高品質上衣、針織、裙褲"};
const $=s=>document.querySelector(s),esc=s=>String(s||"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const nt=n=>"NT$"+Number(n).toLocaleString("en-US");
const byId=Object.fromEntries(ITEMS.map(x=>[x.id,x]));
const ORDK=${JSON.stringify(ORDK)};
const okey=l=>ORDK[l.id+"|"+l.c];
const colors=x=>String(x.co||"").split(/[、／\\/]/).map(s=>s.trim()).filter(Boolean);
let T="",CID="";try{const u=new URLSearchParams(location.search);T=(u.get("t")||"").replace(/^[GA].*/,"");CID=u.get("cart")||"";if(T)localStorage.setItem("zo_t",T);else T=localStorage.getItem("zo_t")||"";if(u.has("t")||u.has("cart")){u.delete("t");u.delete("cart");history.replaceState(null,"",location.pathname+(u.toString()?"?"+u:"")+location.hash)}}catch(e){}
let cart=[];try{cart=JSON.parse(localStorage.getItem("zw_cart")||"[]").filter(l=>l.k?["MEMBER|VIP","MEMBER|GEN","PACK|WEEK","PACK|MONTH"].includes(l.k):byId[l.id])}catch(e){}
const save=()=>{try{localStorage.setItem("zw_cart",JSON.stringify(cart))}catch(e){}};
let cat="all";try{const h=location.hash.slice(1);if(CATS.some(c=>c.k===h))cat=h}catch(e){}

// 封面滾動圖
(()=>{const pick=["d02","k03","d07","k31","d11","k14","d16","k40","d06","k46","d01","k27"];const h=pick.map(p=>'<img src="'+IMG+p+'.jpg" alt="" loading="lazy">').join("");$("#rail").innerHTML=h+h})();

function tabs(){$("#tabs").innerHTML=CATS.map(c=>{const n=c.k==="all"?ITEMS.length:ITEMS.filter(x=>x.c===c.k).length;return '<button class="tab" role="tab" data-k="'+c.k+'" aria-selected="'+(c.k===cat)+'">'+c.t+'<small>'+n+'</small></button>'}).join("")}
function card(x){const inq=cart.filter(l=>l.id===x.id).reduce((a,l)=>a+l.q,0);
return '<button class="card reveal" type="button" data-id="'+x.id+'"><div class="ph"><img src="'+IMG+x.img+'" alt="'+esc(x.n)+'" loading="lazy"><span class="no">'+x.id+'</span>'+(inq?'<span class="in">已選 '+inq+'</span>':'')+'</div><div class="meta"><h3>'+esc(x.n)+'</h3><p>'+esc(x.co)+'</p>'+(x.p?'<div class="pr">'+nt(x.p)+'</div><div class="vip"><span class="tagv">VIP</span><span class="num">'+nt(x.v)+'</span></div><div class="q">高品質｜2 件起｜運費另計</div>':'<div class="q">高品質｜2 件起｜私訊報價</div>')+'</div></button>'}
function render(){
  const groups=cat==="all"?CATS.slice(1):CATS.filter(c=>c.k===cat);
  $("#main").innerHTML=groups.map(g=>{const xs=ITEMS.filter(x=>x.c===g.k);return '<div class="sec"><h2>'+g.t+'</h2><span>'+xs.length+' 款・'+SUB[g.k]+'</span></div><div class="grid">'+xs.map(card).join("")+'</div>'}).join("");
  observe();
}
let io;function observe(){const els=document.querySelectorAll(".reveal");if(!("IntersectionObserver" in window)){els.forEach(e=>e.classList.add("show"));return}
 io&&io.disconnect();io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add("show");io.unobserve(e.target)}}),{rootMargin:"0px 0px -6% 0px"});
 els.forEach((e,i)=>{e.style.transitionDelay=(i%4)*60+"ms";io.observe(e)})}
function count(){const n=cart.length;$("#nTop").textContent=n;$("#nFab").textContent=n;const f=$("#fab");f.classList.toggle("on",n>0)}
function toast(t){const e=$("#toast");e.textContent=t;e.classList.add("on");clearTimeout(e._t);e._t=setTimeout(()=>e.classList.remove("on"),1800)}

// 面板
function open(html){$("#sb").innerHTML=html;$("#mask").classList.add("on");$("#sheet").classList.add("on");$("#sheet").scrollTop=0;document.body.style.overflow="hidden"}
function close(){$("#mask").classList.remove("on");$("#sheet").classList.remove("on");document.body.style.overflow=""}
$("#mask").onclick=close;$("#x").onclick=close;document.addEventListener("keydown",e=>{if(e.key==="Escape")close()});

let cur=null;
function detail(id){const x=byId[id],cs=colors(x);cur={id,c:cs.length===1?cs[0]:"",q:2};
 open('<div class="dt"><div class="big"><img src="'+IMG+x.img+'" alt="'+esc(x.n)+'"></div><div>'+
 '<div class="sub">高品質・No. '+x.id+'・'+esc((CATS.find(c=>c.k===x.c)||{}).t)+'</div><h3>'+esc(x.n)+'</h3>'+
 '<ul class="rows"><li><span>顏色</span>'+esc(x.co)+'</li><li><span>尺寸</span>'+esc(x.sz||"F 均碼")+'</li>'+(x.m?'<li><span>材質</span>'+esc(x.m)+'</li>':'')+'</ul>'+
 '<div class="lbl">選顏色</div><div class="chips" id="cs">'+cs.map(c=>'<button class="chip" type="button" aria-pressed="'+(c===cur.c)+'" data-c="'+esc(c)+'">'+esc(c)+'</button>').join("")+'</div>'+
 '<div class="lbl">件數（每款 2 件起，可混色）</div><div class="qty"><button type="button" data-d="-1" aria-label="少一件">−</button><output id="q">2</output><button type="button" data-d="1" aria-label="多一件">+</button></div>'+
 (x.p?'<div class="price"><span class="pbig">'+nt(x.p)+' <small style="font-size:13px">/ 件</small></span><div style="display:flex;align-items:center;gap:6px;margin:0 0 8px"><span class="tagv">VIP</span><span class="num" style="font-size:18px">'+nt(x.v)+'</span><small>/ 件</small></div>可以直接下單，用 LINE 登入後付款。VIP 會員自動套用 VIP 價，運費另計。</div>':'<div class="price"><b>批發價｜私訊報價</b><br>加進清單後用 LINE 傳給我們，我們會回你價格。</div>')+
 '<button class="go" id="add" type="button"'+(cur.c?'':' disabled')+'>'+(cur.c?(x.p?'加入清單':'加進詢價清單'):'先選顏色')+'</button><button class="ghost" id="later" type="button">再看看</button></div></div>');
 $("#cs").onclick=e=>{const b=e.target.closest(".chip");if(!b)return;cur.c=b.dataset.c;document.querySelectorAll("#cs .chip").forEach(c=>c.setAttribute("aria-pressed",c===b));$("#add").disabled=false;$("#add").textContent=byId[cur.id].p?"加入清單":"加進詢價清單"};
 $("#sb .qty").onclick=e=>{const b=e.target.closest("button");if(!b)return;cur.q=Math.max(1,Math.min(99,cur.q+ +b.dataset.d));$("#q").textContent=cur.q};
 $("#later").onclick=close;
 $("#add").onclick=()=>{const l=cart.find(l=>l.id===cur.id&&l.c===cur.c);if(l)l.q+=cur.q;else cart.push({id:cur.id,c:cur.c,q:cur.q});save();count();render();close();toast("已加進清單");const f=$("#fab");f.classList.remove("bump");void f.offsetWidth;f.classList.add("bump")};
}
const MEMI={"MEMBER|VIP":{n:"VIP 會員（1 個月）",p:1000},"MEMBER|GEN":{n:"一般會員（1 個月）",p:100},"PACK|WEEK":{n:"開團素材包・單週",p:149},"PACK|MONTH":{n:"開團素材包・包月",p:399}};
const isM=l=>!!l.k;
const RK=Object.fromEntries(Object.entries(ORDK).map(e=>[e[1],e[0]]));
function totals(){const t={};cart.forEach(l=>{if(!isM(l))t[l.id]=(t[l.id]||0)+l.q});return t}
let ME=null;
async function me(){if(!T)return null;if(ME)return ME;try{const r=await fetch("/shop/me?t="+encodeURIComponent(T)).then(r=>r.json());if(r&&r.ok){ME=r;return r}T="";try{localStorage.removeItem("zo_t");document.cookie="zo_in=; path=/app/; max-age=0";}catch(e){}}catch(e){}return null}
function effTier(){const m=(ME&&ME.tier)||"none";if(cart.some(l=>l.k==="MEMBER|VIP"))return "vip";if(cart.some(l=>l.k==="MEMBER|GEN")&&m==="none")return "member";return m}
const canBuy=l=>isM(l)||!!byId[l.id].p;
const lp=l=>isM(l)?MEMI[l.k].p:((effTier()==="vip"?byId[l.id].v:byId[l.id].p)||0);
const lname=l=>isM(l)?MEMI[l.k].n:byId[l.id].n;
const limg=l=>isM(l)?"${LOGO}":IMG+byId[l.id].img;
function row(l,i,edit){const x=isM(l)?null:byId[l.id],t=totals();
 return '<li><img src="'+limg(l)+'" alt=""'+(isM(l)?' style="object-fit:contain;background:#fff;padding:8px"':'')+'><div class="t">'+esc(lname(l))+'<small>'+(x?'No. '+x.id+'・'+esc(l.c)+'・':'')+(canBuy(l)?'<span class="num">'+nt(lp(l)*l.q)+'</span>':'請報價')+'</small>'+(x&&t[l.id]<2?'<small class="warn">這款還差 '+(2-t[l.id])+' 件</small>':'')+'</div>'+
 (edit?(x?'<div class="qty" data-i="'+i+'"><button type="button" data-d="-1" aria-label="少一件">−</button><output>'+l.q+'</output><button type="button" data-d="1" aria-label="多一件">+</button></div>':'<div class="qty"><output>× 1</output></div>')+'<button class="del" type="button" data-i="'+i+'">刪除</button>':'<div class="qty"><output>× '+l.q+'</output></div>')+'</li>'}
async function list(){
 if(!cart.length){open('<div class="sh"><h3>我的清單</h3></div><div class="empty">還沒有挑款，點商品就能加進來。</div><div style="padding:0 16px"><button class="ghost" id="later" type="button">去逛逛</button></div>');$("#later").onclick=close;return}
 await me();
 const t=totals(),B=cart.filter(canBuy),U=cart.filter(l=>!canBuy(l)),sum=B.reduce((a,l)=>a+lp(l)*l.q,0);
 open('<div class="sh"><h3>我的清單</h3><p>女裝每款合計 2 件起（可混色）'+(B.length?'<br>可直接下單的小計 <span class="num" style="color:var(--ink);font-size:16px">'+nt(sum)+'</span>（'+({vip:"VIP 價",member:"一般會員價",none:"一般價"}[effTier()])+'，運費另計）':'')+'</p></div><ul class="lst">'+cart.map((l,i)=>row(l,i,true)).join("")+'</ul><div style="padding:0 16px">'+
 (B.length?'<button class="go" id="buy" type="button">直接下單 <span class="num">'+nt(sum)+'</span></button>':'')+(U.length?'<button class="'+(B.length?'ghost':'go')+'" id="send" type="button">沒標價的 '+U.length+' 項用 LINE 問報價</button>':'')+'<button class="ghost" id="later" type="button">繼續挑款</button><p class="note2">'+(ME?'已用 LINE 登入：'+esc(ME.name)+'（'+esc(ME.tierName||"")+'）':'直接下單會先用 LINE 登入，訂單成立後 LINE 會收到通知')+'</p></div>');
 $("#later").onclick=close;
 $("#sb .lst").onclick=e=>{const d=e.target.closest(".del");if(d){cart.splice(+d.dataset.i,1)}else{const b=e.target.closest(".qty button");if(!b)return;const l=cart[+b.closest(".qty").dataset.i];l.q=Math.max(1,Math.min(99,l.q+ +b.dataset.d))}save();count();render();list()};
 if($("#send"))$("#send").onclick=send;if($("#buy"))$("#buy").onclick=buy;
}
function send(){const t=totals(),U=cart.filter(l=>!canBuy(l)),short=[...new Set(U.map(l=>l.id))].filter(k=>t[k]<2);
 if(short.length){toast("有 "+short.length+" 款不到 2 件，再加一件就好");return}
 const lines=U.map((l,i)=>(i+1)+". "+l.id+" "+byId[l.id].n+"｜"+l.c+" × "+l.q+"（請報價）");
 const msg="女裝詢價（官網）"+String.fromCharCode(10)+lines.join(String.fromCharCode(10))+String.fromCharCode(10,10)+"麻煩幫我報價，謝謝！";
 location.href="https://line.me/R/oaMessage/"+encodeURIComponent(LINE_ID)+"/?"+encodeURIComponent(msg);
}
const items=()=>cart.filter(canBuy).map(l=>({k:isM(l)?l.k:ORDK[l.id+"|"+l.c],q:l.q})).filter(r=>r.k);
async function buy(){const t=totals(),short=[...new Set(cart.filter(l=>!isM(l)&&canBuy(l)).map(l=>l.id))].filter(k=>t[k]<2);
 if(short.length){toast("有 "+short.length+" 款不到 2 件，再加一件就好");return}
 const its=items();if(!its.length)return;
 await me();
 if(!ME){const b=$("#buy");if(b){b.disabled=true;b.textContent="前往 LINE 登入…"}const c={};its.forEach(r=>c[r.k]=(c[r.k]||0)+r.q);
  try{const r=await fetch("/shop/guestcart",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({cart:c})}).then(r=>r.json());if(!r.ok)throw 0;location.href="/shop/login?g=WM"+encodeURIComponent(r.id)}catch(e){toast("暫時無法處理，請稍後再試");if(b){b.disabled=false;b.textContent="直接下單"}}return}
 checkout();
}
const QR="https://raw.githubusercontent.com/Gg86384577/zoare-images/main/img/linepay_qr.png";
function payHTML(t,isLP){let h=esc(t).replace(/(https?:\\/\\/[^\\s<]+)/g,u=>/qrcodepay\\.line\\.me/.test(u)?'<a class="lpbtn" href="'+u+'">💚 開啟 LINE Pay 付款</a>':'<a href="'+u+'">'+u+'</a>');if(isLP&&/qrcodepay\\.line\\.me/.test(t))h+='<img class="lpqr" src="'+QR+'" alt="LINE Pay QR">';return h}
function checkout(){const B=cart.filter(canBuy),sum=B.reduce((a,l)=>a+lp(l)*l.q,0),goods=B.some(l=>!isM(l));let F={};try{F=JSON.parse(localStorage.getItem("zo_form")||"{}")}catch(e){}
 const fld=(n,lab,ph,v,ty)=>'<label class="fld">'+lab+'<input name="'+n+'" '+(ty?'type="'+ty+'" ':'')+'placeholder="'+ph+'" value="'+esc(v||"")+'"'+(goods?' required':'')+'></label>';
 open('<div class="sh"><h3>結帳</h3><p>'+esc(ME.name)+'・'+({vip:"VIP 價",member:"一般會員價",none:"一般價"}[effTier()])+'</p></div><ul class="lst">'+B.map((l,i)=>row(l,i,false)).join("")+'</ul><form id="ck" style="padding:0 16px 8px">'+
 '<div class="tot">合計 <span class="num" style="font-size:20px">'+nt(sum)+'</span>'+(goods?'（運費另計）':'')+'</div>'+
 (goods?fld("name","收件人","真實姓名",F.name)+fld("phone","手機","09xxxxxxxx",F.phone,"tel")+fld("addr","7-11 取貨門市","門市名稱或店號",F.addr):'')+
 '<div class="fld">付款方式<div class="pays">'+["轉帳","LINE Pay"].map(p=>'<label class="pay"><input type="radio" name="pay" value="'+p+'"'+((F.pay||"轉帳")===p?" checked":"")+'><span>'+(p==="轉帳"?"🏦 銀行轉帳":"💚 LINE Pay")+'</span></label>').join("")+'</div></div>'+
 '<label class="fld">備註（選填）<textarea name="note" rows="2"></textarea></label><div class="err2" id="ckerr"></div>'+
 '<button class="go" id="ckgo" type="submit">送出訂單</button><button class="ghost" id="back" type="button">回清單</button></form>');
 $("#back").onclick=list;
 $("#ck").onsubmit=async e=>{e.preventDefault();const fd=Object.fromEntries(new FormData(e.target));const g=$("#ckgo");g.disabled=true;g.textContent="送出中…";$("#ckerr").textContent="";
  if(goods)try{localStorage.setItem("zo_form",JSON.stringify(Object.assign(F,{name:fd.name,phone:fd.phone,addr:fd.addr,pay:fd.pay})))}catch(_){}
  try{const r=await fetch("/shop/order",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({t:T,plat:"women",items:items(),form:Object.assign({ship:"7-11 賣貨便"},fd)})}).then(async r=>{const j=await r.json().catch(()=>({}));if(r.status===401){T="";ME=null;try{localStorage.removeItem("zo_t")}catch(_){}}return j});
   if(!r.ok){$("#ckerr").textContent=r.error||"送出失敗，請稍後再試";g.disabled=false;g.textContent="送出訂單";return}
   cart=cart.filter(l=>!canBuy(l));save();count();render();ME=null;
   open('<div class="sh"><h3>訂單送出了</h3><p>訂單編號 <b>'+esc(r.id)+'</b>・合計 <span class="num" style="color:var(--ink)">'+nt(r.total)+'</span></p></div><div style="padding:0 16px 8px">'+(r.bank?'<div class="lbl">'+(fd.pay==="LINE Pay"?"💚 LINE Pay 付款資料":"🏦 轉帳資料")+'</div><div class="bank">'+payHTML(r.bank,fd.pay==="LINE Pay")+'</div>':'<p class="note2">我們確認庫存後，會在 LINE 傳付款資料給你。</p>')+
   '<p class="note2" style="font-size:14px;color:var(--ink)">'+(fd.pay==="LINE Pay"?"付款後請回到 LINE 傳「付款截圖」":"轉帳後請回到 LINE 傳「後五碼」和「轉帳截圖」")+'，系統會自動對帳。官方 LINE 也傳了訂單通知給你，之後在 LINE 傳「訂單」就能查進度。</p><button class="go" id="okb" type="button">好</button></div>');$("#okb").onclick=close;
  }catch(err){$("#ckerr").textContent="網路不穩，請再按一次";g.disabled=false;g.textContent="送出訂單"}};
}
document.addEventListener("click",e=>{const b=e.target.closest("[data-buy]");if(!b)return;e.preventDefault();const k=b.dataset.buy;if(!cart.some(l=>l.k===k))cart.push({k,q:1});if(k==="MEMBER|VIP")cart=cart.filter(l=>l.k!=="MEMBER|GEN");if(k==="MEMBER|GEN")cart=cart.filter(l=>l.k!=="MEMBER|VIP");save();count();list()});
// LINE 登入回來：還原清單、直接到結帳
(async()=>{if(!T||!CID)return;try{const r=await fetch("/shop/guestcart?id="+encodeURIComponent(CID)).then(r=>r.json());if(!r.ok||!r.cart)return;const keep=cart.filter(l=>!canBuy(l)),add=[];
 for(const k in r.cart){const q=+r.cart[k];if(MEMI[k])add.push({k,q:1});else if(RK[k]){const p=RK[k].split("|");add.push({id:p[0],c:p[1],q})}}
 if(!add.length)return;cart=keep.concat(add);save();count();render();await me();if(ME)checkout();else list()}catch(e){}})();
$("#askTop").onclick=list;$("#fab").onclick=list;
$("#tabs").onclick=e=>{const b=e.target.closest(".tab");if(!b)return;cat=b.dataset.k;try{history.replaceState(null,"","#"+cat)}catch(_){}tabs();render();const y=$("#tabs").getBoundingClientRect().top+scrollY-56;if(scrollY>y)scrollTo({top:y})};
$("#main").onclick=e=>{const c=e.target.closest(".card");if(c)detail(c.dataset.id)};
addEventListener("scroll",()=>$("#top").classList.toggle("on",scrollY>8),{passive:true});
tabs();render();count();
</script>${brandMotion}</body></html>`;

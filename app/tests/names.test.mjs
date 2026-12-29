// 品名怎麼寫給客人看：多的空格接回去、廠商的品番拿掉、重複的只寫一次。
import test from "node:test";
import assert from "node:assert/strict";
import { tidyName, onceName } from "../js/data/names.js";

test("品名：字中間多的空格接回去，本來就分開寫的不動", () => {
  assert.equal(tidyName("美樂蒂酷洛米甜夢小羊 毛絨玩偶多用途 夾"), "美樂蒂酷洛米甜夢小羊 毛絨玩偶多用途夾");
  assert.equal(tidyName("迷你 透明收 納包紫色"), "迷你 透明收納包紫色");
  assert.equal(tidyName("盲盒 極光亞 克力立牌"), "盲盒 極光亞克力立牌");
  assert.equal(tidyName("修長造型造型掛 件"), "修長造型造型掛件");
  assert.equal(tidyName("亞克力鑰匙 扣 烹飪"), "亞克力鑰匙扣 烹飪");
  assert.equal(tidyName("毛絨鏡子 美 樂蒂", "美樂蒂"), "毛絨鏡子 美樂蒂");
  assert.equal(tidyName("漂浮鑰匙扣 炸豬排（星星款 ） 粉 色"), "漂浮鑰匙扣 炸豬排（星星款） 粉色");
  for (const same of ["收納盒 附 化妝包 S 色", "史努比 迷你公仔 鑰匙圈", "坐姿 絨毛吊飾", "造型 收納盒 M", "Hello Kitty 掛鉤收納托盤", "KIRBY 30週年"]) assert.equal(tidyName(same, "Hello Kitty"), same);
});

test("品名：廠商自己的品番不給客人看，拿掉以後不會整個變空白", () => {
  assert.equal(tidyName("兒童雨衣／斗篷雨披 品番SSR172 品番S"), "兒童雨衣／斗篷雨披");
  assert.equal(tidyName("角色短襪 小飛象 品番 JGSO865"), "角色短襪 小飛象");
  assert.equal(tidyName("角色短襪 品番JJGS1166 小熊"), "角色短襪 小熊");
  assert.equal(tidyName("品番SSR172"), "品番SSR172");
  assert.equal(tidyName(""), ""); assert.equal(tidyName(null), "");
});

test("品名：最後寫的那一款前面已經有了，只寫一次；尺寸、第幾彈、不一樣的名字都不動", () => {
  assert.equal(onceName("小麥粉精靈 漂浮鑰匙扣 小麥粉精靈"), "小麥粉精靈 漂浮鑰匙扣");
  assert.equal(onceName("美樂蒂酷洛米甜夢小羊 毛絨玩偶鏡子 甜 夢小羊"), "甜夢小羊 毛絨玩偶鏡子");
  assert.equal(onceName("胖次兔與嗯啵恰姆 口金零錢包 · 嗯啵恰姆"), "嗯啵恰姆 口金零錢包");
  assert.equal(onceName("GAO恐龍 毛絨束口袋 GAO"), "GAO恐龍 毛絨束口袋", "前面的名字比較完整就留前面的");
  assert.equal(onceName("好餓的毛毛蟲 環保袋 毛毛蟲"), "好餓的毛毛蟲 環保袋");
  assert.equal(onceName("三麗鷗 美樂蒂 酷洛米 瓷磚貼紙 酷 洛米"), "三麗鷗 美樂蒂 酷洛米 瓷磚貼紙 酷洛米", "前面是分開寫的好幾個：留著，只接空格");
  for (const same of ["吉伊卡哇 絨毛娃娃 小八", "米菲兔 迷你相冊鑰匙扣 粉色", "史努比 杯墊", "史努比", "KIRBY30 週年 30"]) assert.equal(onceName(same), same);
});

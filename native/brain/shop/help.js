// 怎麼買：八章的內容整份用網頁版 app/js/shop/help.js 的（字裡面的 **…** 是粗體）。不賣方案的 app 沒有「會員」那一章。
import { session, liveTier } from "../../../app/js/data/session.js";
import { TIERS } from "../../../app/js/data/rules.js";
import { sells } from "../../../app/js/data/sells.js";
import { LINES } from "../../../app/js/shop/parts.js";
import { LINE_ID } from "../../../app/js/shop/lineapp.js";
import { STEPS, JUMPS, helpBook, shipCalc } from "../../../app/js/shop/help.js";
import { phrase } from "./card.js";

export function help() {
  const b = helpBook(), own = liveTier();
  return {
    lead: b.lead, line: session.get().line, lineId: LINE_ID, chapters: JUMPS.filter(([id]) => sells() || id !== "member").map(([id, name], i) => ({ id, name, no: i + 1, title: phrase(b.titles[id]) })),
    steps: LINES.map((l) => ({ id: l.id, name: l.name, list: STEPS[l.id].map(([title, text]) => ({ title, text })) })),
    pool: { name: b.pool.name, demo: b.pool.demo, full: b.pool.full, going: b.pool.going, text: b.pool.text, rows: b.pool.rows, go: b.pool.go },
    stock: { rows: b.stock.rows.map(([marks, text]) => ({ marks: marks.map(([k, t]) => ({ k, t })), text })), title: b.stock.title, text: b.stock.text },
    ship: { text: b.ship.text, ask: b.ship.ask, dom: b.ship.dom, rows: b.ship.rows, sum: b.ship.sum, note: b.ship.note, coupon: b.ship.coupon, kgs: b.ship.kgs.map((kg) => ({ kg, ...shipCalc(kg) })) },
    pay: b.pay, member: !sells() ? null : { rows: b.member.rows.map((m) => ({ name: TIERS[m.id].name, mine: m.id === own, fee: m.fee, per: m.per, text: m.text })), note: b.member.note, go: b.member.go },
    defect: b.defect.map(([title, text]) => ({ title, text })), contact: b.contact,
  };
}

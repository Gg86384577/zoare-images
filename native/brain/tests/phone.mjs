// 假的 iPhone：在一個空的環境（跟 JavaScriptCore 一樣，沒有瀏覽器、沒有 Node 的東西）裡跑打包好的大腦。
// NATIVE 那幾個函式照 native/ios/Shared/Brain.swift 的約定做一份。
import { createContext, runInContext, Script } from "node:vm";
import { readFileSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { winds } from "./clock.mjs";

const PACKS = resolve(dirname(fileURLToPath(import.meta.url)), "../../ios/Packs");
export const PACK = join(PACKS, "shop"), DESK = join(PACKS, "desk");
const codes = new Map();
const codeOf = (pack) => { if (!codes.has(pack)) codes.set(pack, new Script(readFileSync(join(pack, "brain.js"), "utf8"), { filename: "brain.js" })); return codes.get(pack); };

/** kept＝手機裡存著的東西（同一個物件傳給下一支，就像關掉再打開）；net(method, url, body, headers) → { status, text, headers } 假的伺服器 */
export function phone({ pack = PACK, kept = {}, conf = { live: null }, net = null } = {}) {
  const logs = [], told = [], waits = new Map(), timers = new Map();
  let seq = 0;
  const NATIVE = {
    conf: () => JSON.stringify(conf), load: () => JSON.stringify(kept),
    save: (k, v) => { if (v == null) delete kept[k]; else kept[k] = v; },
    timer: (id, ms, again) => { timers.set(id, again ? setInterval(() => ctx.ZO_FIRE(id), ms) : setTimeout(() => { timers.delete(id); ctx.ZO_FIRE(id); }, ms)); timers.get(id).unref?.(); },
    untimer: (id) => { clearTimeout(timers.get(id)); clearInterval(timers.get(id)); timers.delete(id); },
    http: (id, method, url, headers, body) => {
      setTimeout(async () => {
        try {
          if (!/^https?:/.test(url)) { ctx.ZO_HTTP(id, 200, readFileSync(join(pack, url), "utf8"), null, "{}"); return; }
          const r = net ? await net(method, url, body, JSON.parse(headers)) : null;
          if (r) ctx.ZO_HTTP(id, r.status ?? 200, r.text ?? "", null, JSON.stringify(r.headers || {})); else ctx.ZO_HTTP(id, 0, "", "沒有網路");
        } catch (e) { ctx.ZO_HTTP(id, 0, "", String(e.message || e)); }
      }, 0);
    },
    unhttp: () => {},
    random: (n) => [...randomBytes(n)],
    sha256: (list) => [...createHash("sha256").update(Uint8Array.from(list)).digest()],
    host: (name) => new URL(`https://${name}`).hostname,
    log: (level, text) => logs.push({ level, text }),
    emit: (name, json) => told.push({ name, ...JSON.parse(json || "{}") }),
    done: (id, json, error) => { const w = waits.get(id); waits.delete(id); if (!w) return; if (error) w.no(Object.assign(new Error(error), { say: error })); else w.ok(JSON.parse(json ?? "null")); },
  };
  const ctx = createContext({ NATIVE });
  winds((code) => runInContext(code, ctx));
  codeOf(pack).runInContext(ctx);
  // 等一件事做完：最多等 15 秒（規則裡的計時不會撐著測試，所以這裡自己撐著）
  const wait = (go) => new Promise((ok, no) => {
    const id = `a${++seq}`, late = setTimeout(() => { waits.delete(id); no(new Error("等太久了")); }, 15000), end = (fn) => (x) => { clearTimeout(late); fn(x); };
    waits.set(id, { ok: end(ok), no: end(no) });
    go(id);
  });
  return {
    kept, logs, told, ctx,
    boot: (args = {}) => wait((id) => ctx.ZO_BOOT(id, JSON.stringify(args))),
    act: (name, args = {}) => wait((id) => ctx.ZO_ACT(id, name, JSON.stringify(args))),
    view: (name, args = {}) => { const r = JSON.parse(ctx.ZO_VIEW(name, JSON.stringify(args))); if (r?.["!"]) throw new Error(`${name}：${r["!"]}\n${logs.at(-1)?.text}`); return r; },
    raw: (name, args = {}) => ctx.ZO_VIEW(name, JSON.stringify(args)),
    stand: (route, params = {}, depth = 1) => ctx.ZO_STAND(JSON.stringify({ route, params, depth })),
    awake: (on) => ctx.ZO_AWAKE(on),
    errors: () => logs.filter((l) => l.level === "error").map((l) => l.text),
    off: () => { for (const t of timers.values()) { clearTimeout(t); clearInterval(t); } timers.clear(); },
  };
}

// 讓 Claude、ChatGPT、Grok、Muse 連得上來的那一層（MCP）。這裡只管怎麼對話；有哪些工具、做什麼事在 app-bots.js。
//
// 同一個網址，兩代的講法都要會（每家 AI 換新的時間不一樣）：
//   新（2026-07-28）　不用先打招呼，每一次都自己帶著版本和是誰（params._meta），標頭也要寫一樣的
//   舊（2025-11-25 以前）　先 initialize、再 notifications/initialized，之後才 tools/list、tools/call
// 都只用 POST、回一份 JSON，不開長連線，也不記誰連著（伺服器隨時換一台都沒關係）。
// 每一種回法都照官方的函式庫（@modelcontextprotocol/server 2.6）錄下來的寫，錯誤代號也是。

export const NEW = "2026-07-28", OLD = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05", "2024-10-07"];
const K = "io.modelcontextprotocol/", MAX = 200e3, MANY = 10;

const send = (status, body, more) => new Response(body == null ? null : JSON.stringify(body), { status, headers: { ...(body == null ? {} : { "content-type": "application/json" }), "cache-control": "no-store", ...more } });
const oops = (id, code, message, data) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message, ...(data ? { data } : {}) } });
const isObj = (x) => !!x && typeof x === "object" && !Array.isArray(x);

/** 新的講法：標頭和內容要說一樣的話。沒問題回 null */
function clash(m, id, head) {
  const meta = m.params?._meta, v = meta?.[K + "protocolVersion"], hv = head.get("mcp-protocol-version");
  const off = (header, body) => ({ status: 400, body: oops(id, -32020, `Bad Request: the request headers and body disagree: ${body}`, { mismatch: { header: header || "(missing)", body } }) });
  if (typeof v !== "string") return { status: 400, body: oops(id, -32602, `Invalid params: the MCP-Protocol-Version header names protocol revision ${hv}, but the request is missing the required per-request envelope key(s): _meta`, { envelope: { missing: ["_meta"] } }) };
  if (hv !== v) return off(hv, `the body envelope names protocol version ${v} but the MCP-Protocol-Version header ${hv ? `names ${hv}` : "is absent"}`);
  if (v !== NEW) return { status: 400, body: oops(id, -32022, `Unsupported protocol version: ${v}`, { supported: [NEW], requested: v }) };
  if (!isObj(meta[K + "clientCapabilities"])) return { status: 400, body: oops(id, -32602, `Invalid _meta envelope for protocol revision ${NEW}: ${K}clientCapabilities: missing`, { envelope: { key: K + "clientCapabilities", problem: "missing" } }) };
  const hm = head.get("mcp-method"), hn = head.get("mcp-name"), name = m.params?.name;
  if (hm !== m.method) return off(hm, `the body names method ${m.method} but the Mcp-Method header ${hm ? `names ${hm}` : "is absent"}`);
  if (m.method === "tools/call" && plain(hn) !== name) return off(hn, `the body carries params.name=${JSON.stringify(name)} but the Mcp-Name header ${hn ? `names ${JSON.stringify(hn)}` : "is absent"}`);
  return null;
}
/** 標頭放不下的字會包成 =?base64?…?=（我們的工具都是英文，照規矩還是認得） */
function plain(v) {
  const b = /^=\?base64\?([A-Za-z0-9+/=]*)\?=$/.exec(v || "");
  if (!b) return v;
  try { return new TextDecoder().decode(Uint8Array.from(atob(b[1]), (c) => c.charCodeAt(0))); } catch { return v; }
}

/** 一句話 → { status, body }。body 是 null＝收到了，不用回話 */
async function answer(m, head, app) {
  if (!isObj(m) || m.jsonrpc !== "2.0" || (m.method !== undefined && typeof m.method !== "string")) return { status: 400, body: oops(isObj(m) ? m.id : null, -32600, "Invalid Request") };
  if (m.method === undefined) return "result" in m || "error" in m ? { status: 202, body: null } : { status: 400, body: oops(m.id, -32600, "Invalid Request") };
  const id = m.id, hv = head.get("mcp-protocol-version"), p = isObj(m.params) ? m.params : {}, modern = p._meta?.[K + "protocolVersion"] !== undefined || hv === NEW;
  if (modern) { const bad = clash(m, id, head); if (bad) return bad; }
  else if (hv && !OLD.includes(hv)) return { status: 400, body: oops(null, -32000, `Bad Request: Unsupported protocol version: ${hv} (supported versions: ${[NEW, ...OLD].join(", ")})`) };
  if (id === undefined) return { status: 202, body: null };                      // 通知：不用回話
  if (typeof id !== "string" && typeof id !== "number") return { status: 400, body: oops(null, -32600, "Invalid Request") };
  const me = modern ? { resultType: "complete", _meta: { [K + "serverInfo"]: app.info } } : {}, keep = modern ? { ttlMs: 0, cacheScope: "private" } : {};
  const ok = (result) => ({ status: 200, body: { jsonrpc: "2.0", id, result: { ...result, ...me } } });
  switch (m.method) {
    case "server/discover":
      if (!modern) break;
      await app.hello?.();
      return ok({ supportedVersions: [NEW], capabilities: { tools: {} }, instructions: app.instructions, ...keep });
    case "initialize":
      if (modern) break;
      await app.hello?.();
      return ok({ protocolVersion: OLD.includes(p.protocolVersion) ? p.protocolVersion : OLD[0], capabilities: { tools: {} }, serverInfo: app.info, instructions: app.instructions });
    case "ping":
      if (modern) break;
      return ok({});
    case "tools/list":
      await app.hello?.();
      return ok({ tools: app.tools, ...keep });
    case "tools/call": {
      const tool = app.tools.find((t) => t.name === p.name);
      if (!tool) return { status: 200, body: oops(id, -32602, `Tool ${String(p.name).slice(0, 60)} not found`) };
      const args = isObj(p.arguments) ? p.arguments : {}, want = wrong(tool.inputSchema, args);
      const r = want ? { text: want, bad: true } : await app.call(tool.name, args);
      return ok({ content: [{ type: "text", text: r.text }, ...(r.images || []).map((data) => ({ type: "image", data, mimeType: "image/jpeg" }))], ...(r.bad ? { isError: true } : {}) });
    }
  }
  return { status: modern ? 404 : 200, body: oops(id, -32601, "Method not found") };
}

const KIND = { string: (x) => typeof x === "string", array: Array.isArray, integer: Number.isInteger, boolean: (x) => typeof x === "boolean" };
/** 給的參數對不對。對了是空字串；不對就用一句話講清楚，AI 看了會自己改好再叫一次 */
function wrong(schema, args) {
  const miss = (schema.required || []).filter((k) => args[k] === undefined || args[k] === null || args[k] === "");
  if (miss.length) return `少了 ${miss.join("、")}，補上再叫一次。`;
  for (const [k, x] of Object.entries(args)) {
    const s = schema.properties[k];
    if (!s || x === undefined || x === null) continue;                            // 多給的不管它
    if (!KIND[s.type](x)) return `${k} 要是${{ string: "一段文字", array: "一串清單", integer: "整數", boolean: "true 或 false" }[s.type]}，改好再叫一次。`;
    if (s.enum && !s.enum.includes(x)) return `${k} 只能是 ${s.enum.join("、")}，改好再叫一次。`;
  }
  return "";
}

/**
 * 回一次連線。app：{ info: { name, title, version }, instructions 接上的時候 AI 會先讀到的說明, tools 工具清單, call(name, args) → { text, bad }, hello() 有人連上來了 }
 */
export async function serveMcp(request, app) {
  if (request.method !== "POST") return send(405, oops(null, -32000, "Method not allowed."), { allow: "POST" });
  const text = Number(request.headers.get("content-length")) > MAX ? null : await request.text();
  if (text === null || text.length > MAX) return send(413, oops(null, -32600, "Request too large"));
  let m;
  try { m = JSON.parse(text); } catch { return send(400, oops(null, -32700, "Parse error: Invalid JSON")); }
  if (!Array.isArray(m)) { const r = await answer(m, request.headers, app); return send(r.status, r.body); }
  // 舊的講法可以一次送好幾句：一句一句照順序做
  if (!m.length || m.length > MANY) return send(400, oops(null, -32600, "Invalid Request"));
  const out = [];
  for (const x of m) { const r = await answer(x, request.headers, app); if (r.body) out.push(r.body); }
  return out.length ? send(200, out) : send(202, null);
}

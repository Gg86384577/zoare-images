import CryptoKit
import Foundation
import JavaScriptCore
import os

/// 大腦說「不行」的時候給人看的那句話
struct BrainFault: LocalizedError, Equatable {
    let text: String
    var errorDescription: String? { text }
}

/// 大腦：跟網頁版同一份的規則（價格、門檻、湊單…，見 native/brain），在自己的那條線上跑，不會卡住畫面。
/// 畫面只問兩種事：view（這一頁現在要寫什麼）、act（做一件事）。
final class Brain: @unchecked Sendable {
    private let line = DispatchQueue(label: "tw.zoare.brain", qos: .userInitiated)
    private let pack: URL, conf: String, shelf: Shelf
    private let hear: @Sendable (String, Data) -> Void
    private let net: URLSession
    private let log = Logger(subsystem: "tw.zoare", category: "brain")

    // 下面這些只在 line 上碰
    private var ctx: JSContext!
    private var clocks: [Int: DispatchSourceTimer] = [:]
    private var calls: [Int: URLSessionTask] = [:]
    private var waits: [String: (Result<Data, BrainFault>) -> Void] = [:]
    private var seq = 0

    /// pack＝打包好的資料夾（brain.js、data、media）；live＝正式伺服器的網址，nil 就是示範；plans＝這個 app 賣不賣會員方案、素材包（app/js/data/sells.js）；hear＝大腦主動說的話（資料變了、跳一句話…）
    init(pack: URL, live: String?, plans: Bool, shelf: Shelf, hear: @escaping @Sendable (String, Data) -> Void) {
        self.pack = pack
        self.shelf = shelf
        self.hear = hear
        conf = ["live": JSON.maybe(live), "web": JSON.maybe(live), "plans": .bool(plans)].text
        let c = URLSessionConfiguration.default
        c.timeoutIntervalForRequest = 120      // 等多久是規則那邊算的（app/js/live，最長 90 秒），時間到會叫 unhttp。這裡只是保險，一定要比它久
        // 商品清單有好幾 MB：伺服器說可以留幾分鐘的就留著（訂單、會員那些伺服器都寫了不能留）
        c.requestCachePolicy = .useProtocolCachePolicy
        c.urlCache = URLCache(memoryCapacity: 8 << 20, diskCapacity: 200 << 20)
        c.httpShouldSetCookies = false
        net = URLSession(configuration: c)
        line.async { self.open() }
    }

    // MARK: 給畫面用的

    /// 這一頁現在要顯示什麼
    func view(_ name: String, _ args: Args = [:]) async throws -> Data {
        let asked = Watch.now
        return try await withCheckedThrowingContinuation { go in
            line.async {
                let began = Watch.now
                Watch.seen(name)
                defer { Watch.slow("看 \(name)", asked: asked, began: began, over: 0.15) }
                let data = Data((self.call("ZO_VIEW", [name, args.text])?.toString() ?? "").utf8)
                if data.isEmpty { go.resume(throwing: BrainFault(text: "這一頁打不開，請再試一次。")) }
                else if data.starts(with: Data("{\"!\"".utf8)) { go.resume(throwing: BrainFault(text: (try? JSONDecoder().decode([String: String].self, from: data))?["!"] ?? "這一頁打不開，請再試一次。")) }
                else { go.resume(returning: data) }
            }
        }
    }
    func view<T: Decodable>(_ name: String, _ args: Args = [:], as type: T.Type = T.self) async throws -> T {
        try JSONDecoder().decode(T.self, from: try await view(name, args))
    }
    /// 做一件事：加入購物車、送出訂單…
    @discardableResult func act(_ name: String, _ args: Args = [:]) async throws -> Data {
        let asked = Watch.now
        defer { Watch.slow("做 \(name)", asked: asked, began: asked, over: 0) }
        return try await wait { id in _ = self.call("ZO_ACT", [id, name, args.text]) }
    }
    func act<T: Decodable>(_ name: String, _ args: Args = [:], as type: T.Type) async throws -> T {
        try JSONDecoder().decode(T.self, from: try await act(name, args))
    }
    func boot(_ args: Args) async throws -> Data { try await wait { id in _ = self.call("ZO_BOOT", [id, args.text]) } }
    /// 換了一頁：規則會看現在在哪（看訂單的時候更新得勤一點）
    func stand(_ route: String, _ params: Args, depth: Int) {
        line.async { _ = self.call("ZO_STAND", [["route": .str(route), "params": .dict(params), "depth": .int(depth)].text]) }
    }
    /// app 到背後去／回到前面
    func awake(_ on: Bool) { line.async { _ = self.call("ZO_AWAKE", [on]) } }
    /// 等手上的事做完（離開前先存好）
    func settle() async { await withCheckedContinuation { go in line.async { go.resume() } } }

    private func wait(_ start: @escaping (String) -> Void) async throws -> Data {
        try await withCheckedThrowingContinuation { go in
            line.async {
                self.seq += 1
                let id = "s\(self.seq)"
                self.waits[id] = { go.resume(with: $0) }
                start(id)
            }
        }
    }

    // MARK: 打開大腦

    private func call(_ name: String, _ args: [Any]) -> JSValue? {
        guard let fn = ctx?.objectForKeyedSubscript(name), !fn.isUndefined else { return nil }
        return fn.call(withArguments: args)
    }

    private func open() {
        ctx = JSContext(virtualMachine: JSVirtualMachine())
        ctx.name = "ZOARE brain"
        ctx.exceptionHandler = { [log] _, e in log.error("大腦出錯：\(e?.toString() ?? "", privacy: .public)") }

        let native = JSValue(newObjectIn: ctx)!
        func give(_ name: String, _ block: Any) { native.setObject(block, forKeyedSubscript: name as NSString) }
        let confText = conf
        let getConf: @convention(block) () -> String = { confText }
        let load: @convention(block) () -> String = { [shelf] in shelf.loadAll().mapValues(JSON.str).text }
        let save: @convention(block) (String, JSValue) -> Void = { [shelf] k, v in shelf.save(k, v.isNull || v.isUndefined ? nil : v.toString()) }
        let timer: @convention(block) (Int, Double, Bool) -> Void = { [weak self] id, ms, again in self?.clock(id, ms, again) }
        let untimer: @convention(block) (Int) -> Void = { [weak self] id in self?.clocks.removeValue(forKey: id)?.cancel() }
        let http: @convention(block) (Int, String, String, String, JSValue) -> Void = { [weak self] id, method, url, headers, body in self?.fetch(id, method, url, headers, body.isNull || body.isUndefined ? nil : body.toString()) }
        let unhttp: @convention(block) (Int) -> Void = { [weak self] id in self?.calls.removeValue(forKey: id)?.cancel() }
        let random: @convention(block) (Int) -> [Int] = { n in (0..<max(0, n)).map { _ in Int(UInt8.random(in: .min ... .max)) } }
        let sha: @convention(block) (JSValue) -> [Int] = { list in SHA256.hash(data: Data(((list.toArray() as? [NSNumber]) ?? []).map(\.uint8Value))).map(Int.init) }
        let host: @convention(block) (String) -> String = { name in URL(string: "https://\(name)")?.host(percentEncoded: false) ?? name }
        let note: @convention(block) (String, String) -> Void = { [log] level, text in
            if level == "error" { log.error("\(text, privacy: .public)") } else { log.debug("\(text, privacy: .public)") }
        }
        let emit: @convention(block) (String, String) -> Void = { [hear] name, json in hear(name, Data(json.utf8)) }
        let done: @convention(block) (String, JSValue, JSValue) -> Void = { [weak self] id, json, error in
            guard let go = self?.waits.removeValue(forKey: id) else { return }
            if error.isNull || error.isUndefined { go(.success(Data((json.isNull ? "null" : json.toString() ?? "null").utf8))) } else { go(.failure(BrainFault(text: error.toString()))) }
        }
        give("conf", getConf); give("load", load); give("save", save); give("timer", timer); give("untimer", untimer); give("http", http); give("unhttp", unhttp)
        give("random", random); give("sha256", sha); give("host", host); give("log", note); give("emit", emit); give("done", done)
        ctx.setObject(native, forKeyedSubscript: "NATIVE" as NSString)

        let file = pack.appending(path: "brain.js")
        guard let code = try? String(contentsOf: file, encoding: .utf8) else { log.fault("找不到 brain.js"); return }
        ctx.evaluateScript(code, withSourceURL: file)
        Watch.mark("規則載好")
    }

    // MARK: 大腦要用手機的東西

    private func clock(_ id: Int, _ ms: Double, _ again: Bool) {
        let t = DispatchSource.makeTimerSource(queue: line), wait = max(0, min(ms, 2_000_000_000)) / 1000
        t.schedule(deadline: .now() + wait, repeating: again ? .milliseconds(Int(wait * 1000)) : .never, leeway: .milliseconds(wait > 5 ? 200 : 4))
        t.setEventHandler { [weak self] in
            guard let self else { return }
            if !again { self.clocks.removeValue(forKey: id)?.cancel() }
            _ = self.call("ZO_FIRE", [id])
        }
        clocks[id] = t
        t.resume()
    }

    private func fetch(_ id: Int, _ method: String, _ url: String, _ headers: String, _ body: String?) {
        guard let u = URL(string: url), let scheme = u.scheme else {      // 沒有 https:// 的：app 裡面帶著的檔案
            let text = try? String(contentsOf: pack.appending(path: url), encoding: .utf8)
            line.async { self.answer(id, text == nil ? 404 : 200, text ?? "") }
            return
        }
        guard scheme == "https" else { line.async { self.answer(id, 0, "", error: "只能連 https") }; return }
        var r = URLRequest(url: u)
        r.httpMethod = method
        for (k, v) in (try? JSONDecoder().decode([String: String].self, from: Data(headers.utf8))) ?? [:] { r.setValue(v, forHTTPHeaderField: k) }
        r.httpBody = body.map { Data($0.utf8) }
        let task = net.dataTask(with: r) { [weak self] data, response, error in
            guard let self else { return }
            let got = response as? HTTPURLResponse, text = String(decoding: data ?? Data(), as: UTF8.self)
            var heads: Args = [:]
            for (k, v) in got?.allHeaderFields ?? [:] { heads["\(k)"] = .str("\(v)") }
            self.line.async { self.answer(id, got?.statusCode ?? 0, text, heads, error: error == nil ? nil : "連不上網路") }
        }
        calls[id] = task
        task.resume()
    }
    private func answer(_ id: Int, _ status: Int, _ text: String, _ heads: Args = [:], error: String? = nil) {
        calls[id] = nil
        let began = Watch.now
        defer { Watch.slow("讀伺服器回來的 \(text.utf8.count / 1024)KB", asked: began, began: began, over: 0.15) }
        _ = call("ZO_HTTP", [id, status, text, error ?? NSNull(), heads.text])
    }
}

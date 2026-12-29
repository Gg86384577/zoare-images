import AuthenticationServices
import SwiftUI

/// 去登入：哪一種（line、apple、google），為了什麼（in 登入｜join 接在現在這個帳號上｜old 他說以前用 LINE 買過）
struct SignIn: Equatable { var way: String, want = "in" }

/// 兩個帳號合在一起，一步一步的（大腦的 joinLook、joinGo）
struct JoinStep: Decodable, Equatable {
    struct Side: Decodable, Equatable { var way: String, name: String, note: String }
    struct Merge: Decodable, Equatable, Identifiable { var title: String, from: Side, to: Side, text: String, note: String, yes: String, busy: String, no: String; var id: String { from.name + to.name } }
    var say: Merge?, said: String?, again: String?, label: String?, stop: Sure?
}

/// 登入的門：放在最外面，哪一頁要登入都叫 shell.sign。
/// Google、LINE 用系統的登入視窗（看得到網址、記得在 Safari 登入過的帳號）；Apple 是手機自己的（Face ID）。
/// 密碼、憑證都不經過我們的畫面；登入完拿回來的東西交給大腦去換。
struct Doorway: ViewModifier {
    @Environment(Shell.self) private var shell
    @Environment(\.webAuthenticationSession) private var web
    @Environment(\.authorizationController) private var apple

    func body(content: Content) -> some View {
        @Bindable var shell = shell
        content
            .onChange(of: shell.sign) { _, s in
                guard let s else { return }
                Task { await go(s); shell.sign = nil }
            }
            .asks($shell.old) { shell.sign = SignIn(way: "line", want: "old") }
            .background { Color.clear.asks($shell.stop) {} }          // 同一個地方只能掛一個小視窗
            .sheet(item: $shell.merge) { MergeSheet(m: $0) }
    }

    private struct Trip: Decodable { var open: String?, nonce: String?, say: String? }
    private func go(_ s: SignIn) async {
        guard let t = await shell.act("signIn", ["way": .str(s.way), "want": .str(s.want)], as: Trip.self) else { return }
        if let say = t.say { shell.say(say, icon: "info"); return }
        do {
            if let u = t.open.flatMap(URL.init(string:)) {
                let back = try await web.authenticate(using: u, callbackURLScheme: "zoare")
                await shell.signedIn(["url": .str(back.absoluteString)])
            } else if let nonce = t.nonce {
                await shell.signedIn(["apple": .dict(try await proof(nonce))])
            }
        } catch let e as ASWebAuthenticationSessionError where e.code == .canceledLogin { await shell.signedIn(["stop": true])
        } catch let e as ASAuthorizationError where e.code == .canceled { await shell.signedIn(["stop": true])
        } catch {
            await shell.signedIn(["stop": true])
            shell.say("登入視窗打不開，請再試一次", icon: "alert")
        }
    }
    /// 手機自己的 Apple 登入：給大腦的是 Apple 簽過名的憑證，名字只有第一次會給
    private func proof(_ nonce: String) async throws -> Args {
        let ask = ASAuthorizationAppleIDProvider().createRequest()
        ask.requestedScopes = [.fullName]
        ask.nonce = nonce
        guard case .appleID(let c) = try await apple.performRequest(ask) else { return [:] }
        let text: (Data?) -> JSON = { .maybe($0.flatMap { String(data: $0, encoding: .utf8) }) }
        return ["id": text(c.identityToken), "code": text(c.authorizationCode), "name": ["first": .maybe(c.fullName?.givenName), "last": .maybe(c.fullName?.familyName)]]
    }
}

extension Shell {
    /// 登入視窗回來了（或是從別的 app 跳回來的 zoare://login?…）
    func signedIn(_ back: Args) async {
        struct Out: Decodable { var open: Bool?, join: Bool?, say: String? }
        guard let o = await act("signBack", back, as: Out?.self) ?? nil else { return }
        // 去登入的時候 app 被系統收掉、回來才重新打開的話，這時候可能正在開：那一次還沒看到登入帶回來的票，等它開完再開一次
        if o.open == true { await opened(); await open() } else if o.join == true { await join() } else if let s = o.say { say(s, icon: "alert") }
    }
    /// 剛登入的那一個，跟現在這個帳號合在一起：先看會變怎樣，要問的才問
    func join() async { if let o = await act("joinLook", as: JoinStep.self) { heard(o) } }
    /// 合之前那一張按了「合在一起」。回傳不行的話要寫在上面的那一句
    func joinGo() async -> String? {
        guard let o = await act("joinGo", as: JoinStep.self) else { return nil }
        if let a = o.again { return a }
        merge = nil
        heard(o)
        return nil
    }
    private func heard(_ o: JoinStep) {
        if let m = o.say { merge = m }
        if let s = o.said { say(s) }
        if let s = o.stop { stop = s }
        if let a = o.again { say(a, icon: "alert", action: o.label ?? "再試一次") { Task { await self.join() } } }
    }
}

/// 三家的標誌，照他們規定的樣子。LINE 平常是綠的，放在綠按鈕上才用白的（line）
struct WayMark: View {
    let way: String
    var size: CGFloat = 20
    var line = Color.line
    var body: some View {
        Group {
            switch way {
            case "apple": Image(systemName: "apple.logo").font(.system(size: size))
            case "google": GoogleG().frame(width: size * 0.95, height: size * 0.95)
            default: LineMark().foregroundStyle(line).frame(width: size * 1.2, height: size * 1.2)
            }
        }
        .frame(width: size * 1.2, height: size * 1.2).accessibilityHidden(true)
    }
}

/// LINE 的標誌：泡泡，裡面的字是挖空的（底色透出來）
private struct LineMark: Shape {
    private static let art = Path(svg: "M19.365 9.863C19.714 9.863 19.995 10.148 19.995 10.494C19.995 10.839 19.714 11.124 19.365 11.124L17.61 11.124L17.61 12.249L19.365 12.249C19.714 12.249 19.995 12.532 19.995 12.879C19.995 13.223 19.714 13.508 19.365 13.508L16.979 13.508C16.634 13.508 16.352 13.223 16.352 12.879L16.352 8.108C16.352 7.763 16.634 7.478 16.982 7.478L19.368 7.478C19.714 7.478 19.995 7.763 19.995 8.108C19.995 8.457 19.714 8.738 19.365 8.738L17.61 8.738L17.61 9.863L19.365 9.863ZM15.51 12.879C15.51 13.149 15.336 13.389 15.078 13.475C15.014 13.496 14.945 13.506 14.879 13.506C14.668 13.506 14.488 13.416 14.369 13.256L11.926 9.939L11.926 12.879C11.926 13.223 11.647 13.508 11.295 13.508C10.949 13.508 10.669 13.223 10.669 12.879L10.669 8.108C10.669 7.838 10.842 7.598 11.099 7.513C11.159 7.49 11.235 7.48 11.293 7.48C11.488 7.48 11.668 7.584 11.788 7.734L14.25 11.064L14.25 8.108C14.25 7.763 14.532 7.478 14.88 7.478C15.225 7.478 15.51 7.763 15.51 8.108L15.51 12.879ZM9.769 12.879C9.769 13.223 9.487 13.508 9.138 13.508C8.793 13.508 8.511 13.223 8.511 12.879L8.511 8.108C8.511 7.763 8.793 7.478 9.141 7.478C9.487 7.478 9.769 7.763 9.769 8.108L9.769 12.879ZM7.303 13.508L4.917 13.508C4.572 13.508 4.287 13.223 4.287 12.879L4.287 8.108C4.287 7.763 4.572 7.478 4.917 7.478C5.265 7.478 5.547 7.763 5.547 8.108L5.547 12.249L7.303 12.249C7.651 12.249 7.932 12.532 7.932 12.879C7.932 13.223 7.65 13.508 7.303 13.508M24 10.314C24 4.943 18.615 0.572 12 0.572C5.385 0.572 0 4.943 0 10.314C0 15.125 4.27 19.156 10.035 19.922C10.426 20.004 10.958 20.18 11.093 20.512C11.213 20.813 11.172 21.278 11.131 21.592L10.967 22.612C10.922 22.913 10.727 23.798 12.016 23.257C13.307 22.718 18.932 19.179 21.452 16.282C23.176 14.393 24 12.458 24 10.314")
    func path(in r: CGRect) -> Path { Self.art.applying(CGAffineTransform(scaleX: r.width / 24, y: r.height / 24)) }
}

/// 兩邊都有東西的時候：搬過去的、留下來的，看清楚再合
private struct MergeSheet: View {
    let m: JoinStep.Merge
    @Environment(Shell.self) private var shell
    @Environment(\.dismiss) private var dismiss
    @State private var busy = false
    @State private var why: String?
    @State private var done = false
    var body: some View {
        Sheet(title: m.title, stay: true) {          // 小工具、連結不能把它收掉：收掉等於替他答了「先不要合」
            VStack(spacing: 0) { side(m.from); Hair(color: .ink.opacity(0.12)); side(m.to) }.padding(.horizontal, 16).background { box.fill(Color.ink.opacity(0.055)) }
            Text(m.text).leaded(15, 24).fixedSize(horizontal: false, vertical: true)
            Text(m.note).remark()
            if let why {
                HStack(alignment: .top, spacing: 9) { Image(systemName: "exclamationmark.triangle").font(.system(size: 15, weight: .medium)).frame(width: 19, height: 19).accessibilityHidden(true); Text(why).leaded(12, 18.6, .semibold).fixedSize(horizontal: false, vertical: true) }
                    .padding(.horizontal, 14).padding(.vertical, 12).frame(maxWidth: .infinity, alignment: .leading).background { box.fill(shell.theme["alt"].soft) }
            }
        } foot: {
            Button(m.no) { dismiss() }.buttonStyle(ZoButton(kind: .ghost, wide: true)).disabled(busy)
            Button { go() } label: { if busy { HStack(spacing: 8) { ProgressView().tint(.ink2); Text(m.busy) } } else { Text(m.yes) } }.buttonStyle(ZoButton(kind: .ink, wide: true)).disabled(busy)
        }
        .interactiveDismissDisabled(busy)
        .onDisappear { if !done { Task { await shell.act("joinSkip") } } }
    }
    private func side(_ s: JoinStep.Side) -> some View {
        HStack(spacing: 12) {
            WayMark(way: s.way, size: 23)
            VStack(alignment: .leading, spacing: 0) { Word17(text: s.name); Text(s.note).remark() }
            Spacer(minLength: 0)
        }
        .padding(.vertical, 10).frame(minHeight: 66).accessibilityElement(children: .combine)
    }
    private var box: RoundedRectangle { RoundedRectangle(cornerRadius: Round.box, style: .continuous) }
    private func go() {
        busy = true; why = nil; done = true
        Task { let w = await shell.joinGo(); busy = false; if let w { withAnimation(.slap) { why = w; done = false } } }
    }
}

/// Google 的四色 G（照官方的形狀）
struct GoogleG: View {
    private static let parts: [(String, String)] = [
        ("#4285F4", "M47.532 24.5528C47.532 22.9214 47.3997 21.2811 47.1175 19.6761H24.48V28.9181H37.4434C36.9055 31.8988 35.177 34.5356 32.6461 36.2111V42.2078H40.3801C44.9217 38.0278 47.532 31.8547 47.532 24.5528Z"),
        ("#34A853", "M24.48 48.0016C30.9529 48.0016 36.4116 45.8764 40.3888 42.2078L32.6549 36.2111C30.5031 37.675 27.7252 38.5039 24.4888 38.5039C18.2275 38.5039 12.9187 34.2798 11.0139 28.6006H3.03296V34.7825C7.10718 42.8868 15.4056 48.0016 24.48 48.0016Z"),
        ("#FBBC04", "M11.0051 28.6006C9.99973 25.6199 9.99973 22.3922 11.0051 19.4115V13.2296H3.03298C-0.371021 20.0112 -0.371021 28.0009 3.03298 34.7825L11.0051 28.6006Z"),
        ("#EA4335", "M24.48 9.49932C27.9016 9.44641 31.2086 10.7339 33.6866 13.0973L40.5387 6.24523C36.2 2.17101 30.4414 -0.068932 24.48 0.00161733C15.4055 0.00161733 7.10718 5.11644 3.03296 13.2296L11.005 19.4115C12.901 13.7235 18.2187 9.49932 24.48 9.49932Z"),
    ]
    var body: some View {
        Canvas { ctx, size in
            ctx.scaleBy(x: size.width / 48, y: size.height / 48)
            for (color, d) in Self.parts { ctx.fill(Path(svg: d), with: .color(Color(hex: color))) }
        }
    }
}

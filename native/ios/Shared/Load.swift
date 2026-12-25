import SwiftUI

/// 一頁（或一塊）的內容：問大腦要、放進畫面；資料變了自己重新問一次，換上去的時候有動態。
///   Load("home", ["line": "jp"]) { (m: Home) in … }
struct Load<Model: Decodable & Equatable, Content: View>: View {
    private let name: String, args: Args
    private let content: (Model) -> Content
    @Environment(Shell.self) private var shell
    @State private var model: Model?
    @State private var fault: String?

    /// first：手上已經有的第一份（跟著上一層一起問好的），第一格畫面就用它
    init(_ name: String, _ args: Args = [:], first: Model? = nil, @ViewBuilder content: @escaping (Model) -> Content) {
        self.name = name
        self.args = args
        self.content = content
        // 換頁之前先問好的那一份：第一格畫面就是滿的，不會先閃一下空白
        _model = State(initialValue: Shell.current?.peek(name, args) ?? first)
    }

    private struct Key: Equatable { var name: String, args: Args, tick: Int }

    var body: some View {
        ZStack {
            if let model { content(model) }
            else if let fault { Trouble(text: fault) { Task { await fetch(again: true) } } }
            else { ProgressView().controlSize(.large).tint(.ink2).frame(maxWidth: .infinity, minHeight: 320) }
        }
        .task(id: Key(name: name, args: args, tick: shell.tick)) { await fetch() }
    }

    private func fetch(again: Bool = false) async {
        if again { fault = nil }
        do {
            let next: Model = try await shell.brain.view(name, args)
            shell.forget(name, args)
            guard !Task.isCancelled, next != model else { return }
            if model == nil { model = next } else { withAnimation(.glide) { model = next } }
            fault = nil
        } catch is CancellationError {
        } catch {
            if model == nil { fault = (error as? BrainFault)?.text ?? "這一頁的資料讀不出來，請再試一次。" }
        }
    }
}

/// 出了狀況：說明＋一條出路
struct Trouble: View {
    var icon = "exclamationmark.triangle", text: String, label = "再試一次"
    let run: () -> Void
    var body: some View {
        VStack(spacing: Gap.s5) {
            Image(systemName: icon).font(.system(size: 34, weight: .light)).foregroundStyle(Color.ink2)
            Text(text).font(.body).multilineTextAlignment(.center)
            Button(label, action: run).buttonStyle(.soft)
        }
        .padding(Gap.s8).frame(maxWidth: .infinity, minHeight: 360)
    }
}

import AVFoundation
import Foundation
import Speech

/// 聽：iPhone 自己的語音辨識（台灣中文）。只管「聽到什麼、多大聲、停了沒」；說完了沒、要不要接著聽由 Voice 決定。
/// 聲音只交給 iPhone 變成文字，不存檔。
final class Ear: @unchecked Sendable {
    enum Why: String { case denied, network, silent, unavailable }
    enum News { case words(String), level(Double), over(Why?) }          // over＝這一段辨識自己停了

    private let engine = AVAudioEngine(), tongue = SFSpeechRecognizer(locale: Locale(identifier: "zh-TW")), gate = NSLock()
    private var ask: SFSpeechAudioBufferRecognitionRequest?, job: SFSpeechRecognitionTask?
    private var turn = 0, on = false
    /// 麥克風現在開著嗎（Mouth 要看：開著的時候不能把聲音還回去，會連麥克風一起關掉）
    private(set) nonisolated(unsafe) static var hearing = false
    /// 常講的詞（bot、專案、角色的名字）：先告訴辨識，比較不會聽成同音的字
    var hints: [String] = []

    /// 第一次會跳兩個問題：能不能把話變成字、能不能用麥克風
    static func allowed() async -> Bool {
        let ok = await withCheckedContinuation { (c: CheckedContinuation<Bool, Never>) in SFSpeechRecognizer.requestAuthorization { c.resume(returning: $0 == .authorized) } }
        guard ok else { return false }
        return await AVAudioApplication.requestRecordPermission()
    }
    /// 還沒問過（等一下會跳出系統的問題）
    static var unasked: Bool { SFSpeechRecognizer.authorizationStatus() == .notDetermined || AVAudioApplication.shared.recordPermission == .undetermined }

    /// 開始聽一段。辨識自己停了、他還要說的時候再叫一次就接著聽（麥克風不用重開）。tell 都在主執行緒叫
    func open(_ tell: @escaping @MainActor (News) -> Void) throws {
        guard let tongue, tongue.isAvailable else { throw Off.unavailable }
        job?.cancel(); turn += 1
        let mine = turn, r = SFSpeechAudioBufferRecognitionRequest()
        r.shouldReportPartialResults = true; r.taskHint = .dictation; r.addsPunctuation = true; r.contextualStrings = Array(hints.prefix(100))
        gate.lock(); ask = r; gate.unlock()
        if !on { try mic(tell) }
        job = tongue.recognitionTask(with: r) { [weak self] got, bad in
            let text = got?.bestTranscription.formattedString, end = got?.isFinal ?? false, why = bad.map(Self.why)
            Task { @MainActor in
                guard let self, self.turn == mine else { return }
                if let text, !text.isEmpty { tell(.words(text)) }
                if end || why != nil { tell(.over(end ? nil : why)) }
            }
        }
    }
    enum Off: Error { case unavailable }

    /// 打開麥克風：聲音送去辨識，順便算多大聲
    private func mic(_ tell: @escaping @MainActor (News) -> Void) throws {
        let s = AVAudioSession.sharedInstance()
        try s.setCategory(.playAndRecord, mode: .measurement, options: [.duckOthers, .defaultToSpeaker, AVAudioSession.CategoryOptions(rawValue: 4)])      // 4＝可以用藍牙耳機的麥克風
        try s.setActive(true, options: .notifyOthersOnDeactivation)
        let input = engine.inputNode, format = input.outputFormat(forBus: 0)
        guard format.sampleRate > 0, format.channelCount > 0 else { throw Off.unavailable }          // 這台沒有麥克風
        input.installTap(onBus: 0, bufferSize: 1024, format: format) { [weak self] b, _ in
            self?.feed(b)
            let n = Self.loud(b)
            Task { @MainActor in tell(.level(n)) }
        }
        on = true; Self.hearing = true
        engine.prepare(); try engine.start()
    }
    private func feed(_ b: AVAudioPCMBuffer) { gate.lock(); let r = ask; gate.unlock(); r?.append(b) }
    /// 說完了：不再送聲音，辨識會把最後幾個字交出來
    func finish() { let r = ask; quiet(); r?.endAudio() }
    /// 全部收掉，還在路上的也不要了
    func close() { turn += 1; job?.cancel(); job = nil; quiet() }
    /// 麥克風關掉（上面的橘點會不見），別的 app 的音樂恢復原本的大小聲
    private func quiet() {
        gate.lock(); ask = nil; gate.unlock()
        guard on else { return }
        on = false; Self.hearing = false
        engine.inputNode.removeTap(onBus: 0); engine.stop()
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    /// 0（安靜）到 1（很大聲）
    private static func loud(_ b: AVAudioPCMBuffer) -> Double {
        guard let d = b.floatChannelData?[0], b.frameLength > 8 else { return 0 }
        var sum: Float = 0, n = 0, i = 0
        while i < Int(b.frameLength) { sum += d[i] * d[i]; n += 1; i += 4 }
        return Swift.min(1, Swift.max(0, (20 * log10(Double(Swift.max((sum / Float(n)).squareRoot(), 1e-6))) + 50) / 38))
    }
    private static func why(_ e: Error) -> Why {
        let x = e as NSError
        if x.domain == NSURLErrorDomain { return .network }
        if x.domain == "kAFAssistantErrorDomain" { return [1110, 216, 301].contains(x.code) ? .silent : [203, 209].contains(x.code) ? .network : .unavailable }
        return .unavailable
    }
}

/// 唸：用手機裡最自然的那個台灣中文聲音
@MainActor final class Mouth: NSObject, AVSpeechSynthesizerDelegate {
    private let box = AVSpeechSynthesizer()
    private var end: ((Bool) -> Void)?, start: (() -> Void)?, now: ObjectIdentifier?
    override init() { super.init(); box.delegate = self }

    /// 開始出聲叫 start，唸完（或唸不出來、被打斷）叫一次 end
    func say(_ text: String, start: @escaping () -> Void, end: @escaping (Bool) -> Void) {
        hush()
        let u = AVSpeechUtterance(string: text), mine = ObjectIdentifier(u)
        now = mine; keep = u
        u.voice = Self.voice; u.rate = AVSpeechUtteranceDefaultSpeechRate * 1.04
        self.start = start; self.end = end
        let s = AVAudioSession.sharedInstance()
        try? s.setCategory(.playback, mode: .spokenAudio, options: [.duckOthers]); try? s.setActive(true)
        box.speak(u)
        // 三秒還沒出聲：當作唸不出來，後面的事不能一直等
        Task { try? await Task.sleep(for: .seconds(3)); if now == mine, self.start != nil { over(false) } }
    }
    private var keep: AVSpeechUtterance?
    /// 不唸了。等它真的停下來，再讓別的 app 的音樂恢復大小聲；那時候已經在聽、又在唸別的，就先不還
    func hush() {
        guard now != nil else { return }
        now = nil; start = nil; end = nil
        if box.isSpeaking { box.stopSpeaking(at: .immediate) }
        Task { try? await Task.sleep(for: .milliseconds(300)); if now == nil { rest() } }
    }
    private func over(_ ok: Bool) {
        let done = end
        if box.isSpeaking { box.stopSpeaking(at: .immediate) }
        now = nil; start = nil; end = nil
        rest()
        done?(ok)
    }
    private func rest() { if !Ear.hearing { try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation) } }
    private static let voice: AVSpeechSynthesisVoice? = {
        let all = AVSpeechSynthesisVoice.speechVoices().filter { $0.language == "zh-TW" && !$0.identifier.contains("eloquence") && !$0.voiceTraits.contains(.isNoveltyVoice) }
        return all.max { $0.quality.rawValue < $1.quality.rawValue } ?? AVSpeechSynthesisVoice(language: "zh-TW")
    }()

    nonisolated func speechSynthesizer(_ s: AVSpeechSynthesizer, didStart u: AVSpeechUtterance) { let id = ObjectIdentifier(u); Task { @MainActor in if now == id { start?(); start = nil } } }
    nonisolated func speechSynthesizer(_ s: AVSpeechSynthesizer, didFinish u: AVSpeechUtterance) { let id = ObjectIdentifier(u); Task { @MainActor in if now == id { over(true) } } }
    nonisolated func speechSynthesizer(_ s: AVSpeechSynthesizer, didCancel u: AVSpeechUtterance) { let id = ObjectIdentifier(u); Task { @MainActor in if now == id { over(false) } } }
}

import AVFoundation
import Foundation
import Speech

/// 聽：iPhone 自己的語音辨識（台灣中文）。只管「聽到什麼、多大聲、停了沒」；說完了沒、要不要接著聽由 Voice 決定。
/// 聲音只交給 iPhone 變成文字，不存檔。
final class Ear: @unchecked Sendable {
    enum Why: String { case denied, network, silent, gone, unavailable }          // silent＝沒有聲音；gone＝被打斷（來電、麥克風被別的 app 拿去用）
    enum News { case words(String), level(Double), over(Why?), moved }          // over＝這一段辨識自己停了；moved＝接上、拿下耳機，麥克風要重開

    private let tongue = SFSpeechRecognizer(locale: Locale(identifier: "zh-TW")), gate = NSLock()
    private var engine = AVAudioEngine()
    private var ask: SFSpeechAudioBufferRecognitionRequest?, job: SFSpeechRecognitionTask?
    /// on＝麥克風開著；held＝聲音還借著（還沒還給別的 app）；watch＝開著的時候聽有沒有來電、換耳機
    private var turn = 0, on = false, held = false, watch: [any NSObjectProtocol] = []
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
        held = true
        engine = AVAudioEngine()          // 每次都用新的：換了耳機，聲音的規格就變了，舊的那一個還記著以前的，會當掉
        let input = engine.inputNode, format = input.outputFormat(forBus: 0)
        guard format.sampleRate > 0, format.channelCount > 0 else { throw Off.unavailable }          // 這台沒有麥克風
        input.installTap(onBus: 0, bufferSize: 1024, format: nil) { [weak self] b, _ in
            self?.feed(b)
            let n = Self.loud(b)
            Task { @MainActor in tell(.level(n)) }
        }
        on = true; Self.hearing = true
        heed(tell)
        engine.prepare(); try engine.start()
    }
    /// 開著的時候被打斷：來電、鬧鐘、別的 app 搶走麥克風（後面的就聽不到了）；換耳機的時候 engine 會自己停掉，不重開就一直是安靜的
    private func heed(_ tell: @escaping @MainActor (News) -> Void) {
        let c = NotificationCenter.default
        watch.append(c.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] n in
            guard n.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt == AVAudioSession.InterruptionType.began.rawValue else { return }
            Task { @MainActor in if let self, self.on { self.quiet(); tell(.over(.gone)) } }
        })
        watch.append(c.addObserver(forName: .AVAudioEngineConfigurationChange, object: engine, queue: .main) { [weak self] _ in
            Task { @MainActor in if let self, self.on { self.quiet(again: true); tell(.moved) } }
        })
    }
    private func feed(_ b: AVAudioPCMBuffer) { gate.lock(); let r = ask; gate.unlock(); r?.append(b) }
    /// 說完了：不再送聲音，辨識會把最後幾個字交出來
    func finish() { let r = ask; quiet(); r?.endAudio() }
    /// 全部收掉，還在路上的也不要了
    func close() { turn += 1; job?.cancel(); job = nil; quiet() }
    /// 麥克風關掉（上面的橘點會不見），別的 app 的音樂恢復原本的大小聲。again＝馬上要重開：聲音先不還，不然藍牙耳機又會切一次
    private func quiet(again: Bool = false) {
        gate.lock(); ask = nil; gate.unlock()
        for w in watch { NotificationCenter.default.removeObserver(w) }
        watch = []
        if on { on = false; engine.inputNode.removeTap(onBus: 0); engine.stop() }
        guard held, !again else { return }
        held = false; Self.hearing = false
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
        if x.domain == "kAFAssistantErrorDomain" { return x.code == 1110 ? .silent : [216, 301].contains(x.code) ? .gone : [203, 209].contains(x.code) ? .network : .unavailable }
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

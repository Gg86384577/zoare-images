import CryptoKit
import Foundation
import Security

/// 大腦存在手機裡的東西（購物車、我的最愛、我的商城…）：一樣一個檔。登入的鑰匙另外放在「鑰匙圈」，不寫成檔案。
/// 只在大腦自己的那條線上用，不用上鎖。
final class Shelf {
    private let folder: URL
    private let service: String
    private let secrets: Set<String>

    init(name: String, secrets: Set<String>) {
        self.secrets = secrets
        service = "\(Bundle.main.bundleIdentifier ?? "tw.zoare").\(name)"
        folder = URL.applicationSupportDirectory.appending(path: "shelf-\(name)", directoryHint: .isDirectory)
        // iPhone 刪掉 app 的時候，鑰匙圈裡的東西會留著。資料夾不在＝剛裝好（或刪掉重裝）：上一次的登入先清掉，不然一打開就是上一個人
        if !FileManager.default.fileExists(atPath: folder.path(percentEncoded: false)) { for k in secrets { writeSecret(k, nil) } }
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    }

    private struct Entry: Codable { let k: String, v: String }

    func loadAll() -> [String: String] {
        var out: [String: String] = [:]
        for file in (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? [] where file.pathExtension == "json" {
            guard let data = try? Data(contentsOf: file), let e = try? JSONDecoder().decode(Entry.self, from: data) else { continue }
            out[e.k] = e.v
        }
        for k in secrets { if let v = readSecret(k) { out[k] = v } }
        return out
    }

    func save(_ key: String, _ value: String?) {
        if secrets.contains(key) { writeSecret(key, value); return }
        let file = folder.appending(path: SHA256.hash(data: Data(key.utf8)).map { String(format: "%02x", $0) }.joined() + ".json")
        guard let value else { try? FileManager.default.removeItem(at: file); return }
        // 先寫好新的再換上去：寫到一半沒電，舊的還在
        if let data = try? JSONEncoder().encode(Entry(k: key, v: value)) { try? data.write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication]) }
    }

    /// 全部清掉（登出並清除、刪除帳號）
    func wipe() {
        for file in (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? [] { try? FileManager.default.removeItem(at: file) }
        for k in secrets { writeSecret(k, nil) }
    }

    // MARK: 鑰匙圈

    private func query(_ key: String) -> [CFString: Any] {
        [kSecClass: kSecClassGenericPassword, kSecAttrService: service, kSecAttrAccount: key]
    }
    private func readSecret(_ key: String) -> String? {
        var q = query(key), found: CFTypeRef?
        q[kSecReturnData] = true
        q[kSecMatchLimit] = kSecMatchLimitOne
        guard SecItemCopyMatching(q as CFDictionary, &found) == errSecSuccess, let data = found as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }
    private func writeSecret(_ key: String, _ value: String?) {
        SecItemDelete(query(key) as CFDictionary)
        guard let value else { return }
        var q = query(key)
        q[kSecValueData] = Data(value.utf8)
        q[kSecAttrAccessible] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly      // 不跟著備份跑到別的手機
        SecItemAdd(q as CFDictionary, nil)
    }
}

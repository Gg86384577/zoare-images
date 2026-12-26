// 連結帶他去某一頁的那幾個判斷（ios/Shared/Arrive.swift）：一行一題，印出答案
import Foundation

func args(_ s: String) -> Args { (try? JSONDecoder().decode(Args.self, from: Data(s.utf8))) ?? [:] }
while let line = readLine() {
    let p = line.components(separatedBy: "\t")
    switch p[0] {
    case "late": print("[" + Arrive.late(asked: p[1], now: p[2]) + "]")
    case "keeps":
        func words(_ s: String) -> [String] { s.split(separator: ",").map(String.init) }
        // 頁寫成「名字」或「名字#哪一張」：井字前面是頁名，整個是那一頁自己的名下
        let stack = words(p[1]).map { (name: String($0.split(separator: "#")[0]), place: $0) }
        print(Arrive.keeps(stack: stack, forms: Set(words(p[2])), drafts: Set(words(p[3])), here: p[4] == "here", held: Int(p[5]) ?? 0) ? "留著" : "清掉")
    case "top": print(Arrive.onTop(p[1].isEmpty ? nil : (p[1], args(p[2])), (p[3], args(p[4])), typing: p.count > 5 && p[5] == "typing") ? "不再疊" : "疊一張")
    default: print("?")
    }
}

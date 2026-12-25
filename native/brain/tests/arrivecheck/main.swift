// 連結帶他去某一頁的那幾個判斷（ios/Shared/Arrive.swift）：一行一題，印出答案
import Foundation

func args(_ s: String) -> Args { (try? JSONDecoder().decode(Args.self, from: Data(s.utf8))) ?? [:] }
while let line = readLine() {
    let p = line.components(separatedBy: "\t")
    switch p[0] {
    case "late": print("[" + Arrive.late(asked: p[1], now: p[2]) + "]")
    case "keeps": print(Arrive.keeps(stack: p[1].split(separator: ",").map(String.init), forms: Set(p[2].split(separator: ",").map(String.init)), here: p[3] == "here", held: Int(p[4]) ?? 0) ? "留著" : "清掉")
    case "top": print(Arrive.onTop(p[1].isEmpty ? nil : (p[1], args(p[2])), (p[3], args(p[4]))) ? "不再疊" : "疊一張")
    default: print("?")
    }
}

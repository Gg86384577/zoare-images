// 測試用（不在 app 裡）：一行一個「暗號 空格 網址」，印出 app 會怎麼做；最後印出小工具自己寫的那幾個連結。
import Foundation

func say(_ k: Knock?) -> String { switch k { case .open(let s): "打開 \(s)"; case .task(let s): "看 \(s)"; case .go(let s): "去做 \(s)"; case .hear: "開始聽"; case nil: "不理它" } }
while let line = readLine() {
    let cut = line.firstIndex(of: " ")!, pass = String(line[..<cut]), link = String(line[line.index(after: cut)...])
    print(URL(string: link).map { say(Knock($0, pass: pass)) } ?? "不是網址")
}
let pass = "0F1E2D3C-4B5A-6978-8796-A5B4C3D2E1F0"
for url in [Knock.open(at: "inbox"), Knock.see(task: "t-1&k=x 好"), Knock.send("patrol", pass: pass), Knock.hear(pass: pass)] { print(say(Knock(url, pass: pass))) }

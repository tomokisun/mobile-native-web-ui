import SwiftUI

/// The reference: standard SwiftUI parts with no styling of their own.
/// Texts and data are the same as in blindtest/web/src.
struct NativeApp: View {
    var body: some View {
        TabView {
            NavigationStack { ItemsView() }
                .tabItem { Label("商品", systemImage: "cart") }
            NavigationStack { SettingsView() }
                .tabItem { Label("設定", systemImage: "gearshape") }
        }
    }
}

struct Item: Identifiable, Hashable {
    let id: Int
    let name: String
    let kind: String
    let price: String

    static let all: [Item] = (0..<30).map { i in
        let names = ["マグカップ", "トートバッグ", "ノート", "デスクライト", "ブランケット"]
        let kinds = ["キッチン", "ファッション", "文房具", "インテリア", "寝具"]
        return Item(id: i + 1, name: "\(names[i % 5]) \(i + 1)", kind: kinds[i % 5], price: "\(1200 + (i * 370) % 8000)円")
    }
}

struct ItemsView: View {
    var body: some View {
        List(Item.all) { item in
            NavigationLink(value: item) {
                LabeledContent {
                    Text(item.price)
                } label: {
                    Text(item.name)
                    Text(item.kind)
                }
            }
        }
        .navigationTitle("商品")
        .navigationDestination(for: Item.self, destination: ItemView.init)
    }
}

struct ItemView: View {
    let item: Item
    @State private var liked = false

    var body: some View {
        List {
            Section {
                LabeledContent("価格", value: item.price)
                LabeledContent("在庫", value: "あり")
                LabeledContent("発送", value: "1〜2日")
            }
            Section("説明") {
                Text("毎日の暮らしで長く使えるように、素材と形を見直しました。手になじむ大きさで、しまう場所も選びません。")
            }
            Section {
                VStack(spacing: 12) {
                    Button {} label: { Text("カートに入れる").frame(maxWidth: .infinity) }
                        .buttonStyle(.borderedProminent)
                    Button { liked.toggle() } label: { Text(liked ? "お気に入り済み" : "お気に入り").frame(maxWidth: .infinity) }
                        .buttonStyle(.bordered)
                    Button {} label: { Text("お店に質問する").frame(maxWidth: .infinity) }
                        .buttonStyle(.borderless)
                }
                .controlSize(.large)
                .listRowInsets(EdgeInsets())
                .listRowBackground(Color.clear)
            }
        }
        .navigationTitle(item.name)
        .navigationBarTitleDisplayMode(.inline)
    }
}

struct SettingsView: View {
    @State private var push = true
    @State private var mail = false
    @State private var size = "m"

    var body: some View {
        List {
            Section {
                Toggle("プッシュ通知", isOn: $push)
                Toggle("メール", isOn: $mail)
            } header: {
                Text("通知")
            } footer: {
                Text("おすすめの商品を週に1回お届けします。")
            }
            Section("写真の大きさ") {
                Picker("写真の大きさ", selection: $size) {
                    Text("小").tag("s")
                    Text("標準").tag("m")
                    Text("大").tag("l")
                }
                .pickerStyle(.segmented)
            }
            Section {
                NavigationLink("最近見た商品", value: Item.all[0])
                LabeledContent("バージョン", value: "1.0.0")
            }
            Section {
                Button("ログアウト", role: .destructive) {}
            }
        }
        .navigationTitle("設定")
        .navigationDestination(for: Item.self, destination: ItemView.init)
    }
}

# React製WebViewネイティブアプリ アーキテクチャ設計

2026年12月19日 · @tomokisun

## 結論と全体像

実現は可能です。国内外の成功事例は「画面遷移とナビバーなどのクロームはネイティブ、1画面の中身だけをWebで描く」構成に収束しており、ShopifyはこれをReactで実装してWebView表示のP75を6秒から1.4秒に縮めました(Shopify Engineering, 2025-04)。WeChatミニプログラムも同じ構造を巨大な規模で運用しています。

推奨アーキテクチャは次の4つの部品でできています。

- **ネイティブシェルSDK(Swift / Kotlin)**: 画面スタック、タブ、モーダル、ナビバーを本物のUIKitとAndroidの部品で持つ共通基盤。アプリ開発者は触りません。
- **React Screen SDK**: 1画面が1ルート。画面は `useNavigation()` などのフックでネイティブを操作し、Web側にヘッダーやルーターは持ちません。
- **事前ウォーム済みWebViewプール**: React本体とアプリのJSを評価済みのWebViewを常に1枚待機させます。タップされたらそのWebViewに描画させ、描画が終わってからネイティブのpushを始めます。直前の画面のWebViewは生かしておくので、スワイプバックで本物の前画面が見えます。
- **ルートマニフェストと型付きブリッジ**: URLから表示方法を決める表と、TypeScriptの定義から生成する型付きRPCです。どの画面も後からSwiftUIやComposeのネイティブ画面に差し替えられる「逃げ道」になります。

成否を分けるのは描画技術ではなく、次の3点です。pushアニメーションが始まる前に描画を終えること、テキスト選択やズームなどWeb特有の挙動を消すこと、VoiceOverやキーボード操作で差を出さないことです。最大のリスクは、ホームや検索のような高頻度画面でWebViewの性能が頭打ちになることで、Notion、Ubie、WeChatはいずれもそこで画面単位のネイティブ化を選びました。また2026年9月にShopifyが、AIでネイティブ開発のコストが下がったことを理由にネイティブ回帰を発表しています(Shopify Engineering, 2026-09)。「なぜWebで作るのか」(審査を待たない即日デプロイ、Web人材と資産の共用)を、KPIとして守り続ける必要があります。

## 事例調査

国内外で約48件の事例を確認し、うまくいっている事例の大半は「ネイティブが遷移を持ち、Webが画面の中身を描く」形でした。下の表は設計に効く20件に絞ったもので、全件の表、フレームワーク比較15件、確度と出典の日付は添付の調査レポートにあります。

| 事例 | 地域 | 方式 | 主な工夫 | 成果と2026年時点の状況 |
|---|---|---|---|---|
| Shopify Mobile Bridge | カナダ | ネイティブ遷移＋Web画面(React) | 起動時に認証まで済ませたWebViewをプール、WebViewを画面間で移送し戻りはスナップショット、タイトルとモーダルをネイティブ化 | WebView表示のP75が6秒→1.4秒。2026-09にSwift/Kotlinへの回帰を発表 |
| 37signals(Basecamp、HEY) | 米国 | ネイティブ遷移＋Web画面(Rails) | URLとJSONのルール表で表示方法を決める、スクリーンショット、高頻度画面はネイティブ | 3人・6週で5プラットフォームに出荷(2017)。Hotwire Native v1.3として継続 |
| WeChat ミニプログラム | 中国 | ミニアプリ(1ページ1WebView、遷移はネイティブ) | 次ページ用WebViewの事前生成、描画完了後に遷移、初回描画キャッシュ | スタック上限10層。限界を受けて独自レンダラーSkylineを開発(初回描画66%高速、メモリ35〜50%減) |
| 企業微信(WeCom) | 中国 | ネイティブ主体＋Web画面 | WebViewの予熱、オフラインパッケージ、JSの事前実行、reloadせずにルート切替 | タップから操作可能まで平均約130ms(予熱ヒット率97%) |
| メルカリShops | 日本 | ネイティブ遷移＋Web画面 | 画面ごとに新しいWebViewをpush、認証Cookieを事前注入、検索結果はネイティブ | 2021年の情報で現行構成は未確認 |
| STORES ブランドアプリ | 日本 | ネイティブ遷移＋Web画面 | 一覧はネイティブ・詳細はWeb、Webのヘッダーとフッターを表示直後に除去、ネイティブのPull-to-refresh | 提供中(2023年の発表) |
| Ubie | 日本 | 単一WebView(Capacitor)→React Nativeシェル＋WebView | 型付きRPC react-native-webview-rpc をOSS化 | 約1週間でアプリ化し、Google Play ベスト オブ 2023 AI部門大賞。WebView1枚の「アプリっぽくなさ」を理由に2024年に移行 |
| HEARTBEATS ORICAL | 日本 | React Nativeシェル＋WebView | 注入したbridge.jsとRN・Webで型定義を共有、認証の永続化をRNに委譲 | 2024-09のリリース以降安定稼働 |
| Wantedly Perk | 日本 | Flutterシェル＋タブ別WebView | タブごとにWebViewを保持、外部リンクはアプリ内ブラウザへ | モバイル1名＋Web1名で約3か月。タッチの滑らかさ不足を自認 |
| Telefónica | スペイン | ネイティブ遷移＋Web画面 | 起動時に取得する設定で、URLごとに遷移の種類と提示方法(push/モーダル)を指定 | 2023年に公開 |
| MediaMarktSaturn | ドイツ | ネイティブ主体＋Web画面 | URL→ネイティブ画面の対応表、Webのボタンをネイティブに置換、機能フラグでWeb版へ戻せる | 2023年の情報 |
| Stable Money | インド | ネイティブ主体＋Web画面 | プラグイン型ブリッジ、OSに消されない独自アセットキャッシュ | 債券詳細のLCPが4秒超→2.5秒未満(2026) |
| Lime | 米国 | 一部の画面をWeb | Preactの静的HTML、インラインCSS、40kBのJS 1ファイル | 初期描画約150ms、変更の反映が約3分(ネイティブは約2週) |
| LINEミニアプリ | 日本 | ミニアプリ | ホストアプリのネイティブヘッダーとLIFF SDK | 2025-10から外部ブラウザでも起動できる |
| Toss「Apps in Toss」 | 韓国 | ミニアプリ(WebView版とReact Native版) | 性能が必要な場合はRN版を選べる二本立て | 現役 |
| Expo DOM components(InCommon) | 米国 | ネイティブ遷移＋部品単位のWebView | 組織図だけをReact DOMとD3で描画 | 本番事例は少数 |
| Notion | 米国 | 単一WebView→段階的にネイティブ化 | Home→検索→エディタの順にネイティブ化、JSONのシリアライズを別スレッドへ | 起動がiOSで2倍・Androidで3倍(2022)、検索の読込80%超改善。2026年に全面ネイティブ化を表明 |
| LayerX バクラク | 日本 | 単一WebView→Flutter | 交通系ICの読み取りだけJSブリッジ | 「体験が悪い」の声と3重実装の負担で2023年に作り直し |
| FacebookとLinkedIn | 米国 | HTML5→ネイティブ | 頻繁に変わる領域だけHTML5を残した(Facebook) | 2012年と2013年に撤退。理由はメモリ、アニメーション、デバッグ手段 |
| Capacitor／Ionic採用アプリ(Sworkit、Burger Kingなど) | 米国ほか | 単一WebView、遷移もWebの中 | iOS風・Material風の遷移をDOMで模倣 | 事例はベンダー発表が中心。Appflowは2027-12-31に終了 |

調査は検索上限に達したため、Slack、Airbnb、Uberなどの海外大手と、国内のEC・金融アプリの多くはWebView比率を確認できていません。「事例がない」ではなく「一次情報を取れなかった」という意味です。

## 事例から得た教訓

成功と撤退の両方から、設計に持ち込むべき教訓は6つです。

1. **ナビゲーションの主導権はネイティブに渡し、「1画面＝1URL」を契約にする。** 37signals、Telefónica、MediaMarktSaturnはいずれも、URLとルール表でpush・モーダル・差し替えを決め、その表をサーバーから配信しています。WebView内に履歴を積む方式は、Androidの予測型「戻る」と矛盾しやすくなります。
2. **白画面は「WebView・資産・JS」の3つを先に温めれば消せる。** WeComは素の1,340msから、オフラインパッケージで963ms、予熱とJSの事前実行まで足して平均約130msにしました。ShopifyのP75 6秒→1.4秒も、事前認証したWebViewの使い回しによるものです。
3. **クロームはすべてネイティブで描く。** ナビバー、タブバー、モーダル、ピッカー、エラー画面が対象です。ShopifyはWebのヘッダーをネイティブのナビバーに統合して縦の表示領域を40%以上取り戻し、STORESはWebのヘッダーとフッターを表示直後に消しています。
4. **撤退の引き金は毎回同じで、起動の遅さ、メモリ、ジェスチャーとアニメーション、高頻度画面の操作感の4つ。** Facebook、LinkedIn、Notion、WeChat(Skyline)がそうでした。どの画面も後からネイティブに差し替えられる仕組みを、初日から入れておく必要があります。
5. **ブリッジと認証は型付きで一元化し、ネイティブを真実の源にする。** UbieとHEARTBEATSはComlink系の型付きRPCを使い、メルカリは認証Cookieを事前注入しました。Shopifyは「旧バージョンのアプリでは新しいネイティブ部品が使えない」ことを課題に挙げており、能力ネゴシエーションが要ります。
6. **「ユーザーがWebだと気付かなかった」を定量的に示した公開例はゼロ。** 見破られる場面として報告されているのは、HEYのテキスト選択と、VoiceOverでの読み上げやフォーカスの違いです(AppleVis)。「バレない」は代理指標と盲検テストで自分たちで測る必要があります。

ストア規約はWebViewを禁じていません。ただしAppleの4.2(Webサイトを包んだだけのアプリ)と2.5.2(審査後に機能を足すコード)は設計の前提になります(App Store Review Guidelines)。

## Webだとバレる要因と対策

Webだと見破られる原因は16項目に整理でき、その半分以上は「Webで描かずにネイティブに任せる」ことで消えます。残りはWebViewの設定とWeb側の既定CSSで潰します。具体的な設定値は「[ネイティブ品質チェックリスト](#ネイティブ品質チェックリスト)」にまとめました。

| バレる要因 | 起きること | 対策 | 担当 |
|---|---|---|---|
| 読み込み待ち・白画面 | 遷移後に一瞬白くなる、スピナーが出る | 予備WebViewを常時ウォーム、Web資産をアプリに同梱、描画完了を待ってからpush | ネイティブ＋Web |
| 遷移アニメーション | CSSの模倣は速度曲線やパララックスが本物と違う | 画面スタックをUINavigationController／Androidのネイティブ遷移で持つ | ネイティブ |
| スワイプで戻る | 指への追従や前画面の見え方が不自然 | ネイティブのインタラクティブpop。直前画面のWebViewを生かしておく | ネイティブ |
| ナビバー・タブバー | Liquid Glassや大きいタイトルの折りたたみを再現できない | 本物のバーを使い、Webはタイトルとボタンを宣言するだけ。`obscuredContentInsets` で隠れる領域を伝える | ネイティブ |
| スクロールの物理 | 慣性やバウンスの感触が違う、内側の要素がスクロールする | ドキュメント全体だけをスクロールさせ、WKWebViewのscrollViewをネイティブのスクロールとして扱う | Web＋ネイティブ |
| テキスト選択・長押しメニュー | ボタンや見出しが選択できる、リンクのプレビューが出る | 既定で選択不可にし、本文など選べるべき所だけ許可。リンクプレビューを無効化 | Web＋ネイティブ |
| ズーム | ダブルタップや入力欄フォーカスで拡大される | viewportで拡大を禁止、`touch-action: manipulation`、入力欄の文字は16px以上 | Web |
| タップの見た目 | 灰色のタップハイライト、押下状態がない | ハイライトを消し、プラットフォームに合わせた押下状態を自前で描く | Web |
| アラート・メニュー・ピッカー | HTMLのselectや自作ダイアログがOSと違う | ブリッジ経由でネイティブのアラート、アクションシート、メニュー、日付ピッカーを出す | ネイティブ |
| キーボード | 入力欄が隠れる、上に「完了」バーが出る、画面が飛ぶ | ネイティブ側でキーボード回避、Webは `interactive-widget` とセーフエリアに追従 | ネイティブ＋Web |
| フォントと文字サイズ | Webフォントや固定サイズがOS設定に追従しない | システムフォントとDynamic Type(`-apple-system-body`)、Androidは文字倍率に追従 | Web |
| ダークモード・背景色 | 起動や遷移の瞬間に白が見える | WebViewを透明にしネイティブ背景色と一致させる、`color-scheme` に対応 | ネイティブ＋Web |
| 引っ張って更新 | Web製の更新表示は見た目と感触が違う | UIRefreshControl／SwipeRefreshLayout をネイティブで付ける | ネイティブ |
| VoiceOver／TalkBack | 読み上げ方やフォーカス移動が違う | 意味のあるHTMLとARIA、画面表示時にフォーカスを先頭へ移す通知、実機での読み上げ確認 | Web＋ネイティブ |
| 通信エラー・オフライン | ブラウザのエラーページが出る | ネイティブのエラー画面、同梱バンドルで常に起動できるようにする | ネイティブ |
| WebViewのプロセス終了 | バックグラウンド復帰後に真っ白になる | `webViewWebContentProcessDidTerminate`／`onRenderProcessGone` で退避した状態から自動復帰 | ネイティブ |

外部サイトへのリンクはSFSafariViewControllerかCustom Tabsで開き、アプリのWebViewには自社の画面だけを表示します。

## 全体アーキテクチャ

> 図: 全体構成 · 5つの層と配信・計測(元資料の図。リポジトリには未収録)

アプリ開発者が書くのは一番上の層だけで、遷移、WebViewの割り当て、ナビバーなどのクロームはすべてネイティブシェルが受け持ちます。Webの更新は同梱とOTAで配り、遷移時間や白画面率はシェルが計測します。

## ネイティブシェル設計

ネイティブシェルは、画面スタック・タブ・モーダルとWebViewの割り当てを受け持つ共通SDKです。アプリごとに違うのはルートマニフェストとReactのコードだけにします。

### 画面の構成

- **iOS**: UITabBarControllerの各タブにUINavigationControllerを置き、各画面はWebViewを1枚載せたUIViewControllerにします。モーダルとシートはUISheetPresentationControllerで出します。
- **Android**: 1つのActivityの上で、タブごとに独立したバックスタックを持ちます。戻る操作は予測型「戻る」のアニメーションをシステムに描かせ、Webには渡しません。
- **戻るガード**: フォームの破棄確認など、Webが戻る操作を止めたい場合は画面ごとにガードを登録し、ネイティブが戻る前に問い合わせます。

### WebViewの割り当て方式

| 方式 | 採用例 | スワイプで戻る途中の前画面 | メモリ | 戻った直後 |
|---|---|---|---|---|
| 1枚を画面間で付け替える | Hotwire Native、Shopify | 静止したスクリーンショット | 最小 | 前のルートを描き直すまでスナップショットが見える |
| 1画面に1枚 | WeChat(WebView版)、メルカリShops、Expo DOM components | 生きた画面 | 画面数に比例して増える | そのまま操作できる |
| **予備プール＋生存窓(推奨)** | 本提案(WeChatとWeComの手法の組み合わせ) | 生きた画面 | 生存数で頭打ち | 直前の画面はそのまま、深い画面は休眠から復元 |

推奨は「予備プール＋生存窓」です。

- **予備**: React本体、SDK、共通チャンクを評価済みのWebViewを常に1枚待機させます。使ったらすぐ次の予備をバックグラウンドで作ります。
- **生存窓**: 表示中の画面と、その1つ下の画面のWebViewは生かしておきます。これでスワイプで戻る途中に見える前画面が本物になります。
- **休眠**: それより深い画面は、スナップショット画像とルート状態(パラメータ、スクロール位置、入力中の値)をネイティブに退避してWebViewを手放します。その画面が「1つ下」まで上がってきた時点で、予備WebViewを使ってバックグラウンドで復元します。画像は1枚で約10MBあるので、Androidでは手放すときに初めて描き、見えない間はJPEGに圧縮して持ちます。
- **上限**: 同時に生きるWebViewは「表示中・1つ下・予備」の3枚が基本です。タブがあるアプリでは各タブの最上位画面も生かし、メモリ警告時は表示中以外から休眠させます。Androidの公式ガイドも、同時に動くインスタンスは1〜2個が健全としています(Android Developers)。

各WebViewは独立したJSコンテキストを持つため、ログイン状態などの共有状態はネイティブ側に置きます([ブリッジ設計](#ブリッジ設計)を参照)。

### pushの流れ

1. Webで `navigation.push('/items/123')` が呼ばれるか `<Link>` がタップされ、ブリッジでシェルに届きます。
2. シェルはルートマニフェストで表示方法(push、モーダル、シート、タブ切替、外部ブラウザ)を決め、画面を作って予備WebViewを割り当てます。
3. 予備WebViewに `render(ルート, パラメータ)` を送ります。ReactはloaderでAPI取得を始め、最初のフレームを確定したら `ready` を返します。
4. シェルは `ready` を受けてからpushアニメーションを始めます。一定時間(提案値150ms)内に来なければ、スケルトンを出した状態でpushします。WeChatも同じく描画完了を待ち、遅ければ一定時間で強制的にpushしています。
5. 次の予備WebViewをバックグラウンドで用意します。

> 図: pushの流れ · 4者間のやり取り(元資料の図。リポジトリには未収録)

`ready` が提案値150ms以内に来なければ、スケルトンを出した状態でpushします。画面Aは生存窓の中にあるので、スワイプで戻る途中も本物の画面が見えます。

### ナビバーとスクロール

- ナビバーは、ルートマニフェストの静的設定(タイトル、大きいタイトル、ボタン)を初期値にし、Webの `useScreenOptions()` で動的に上書きします。ボタンのタップはイベントとしてWebに返します。
- Webはドキュメント全体をスクロールさせる規約にし、WKWebViewのscrollViewを画面のスクロールとして登録します。これで大きいタイトルの折りたたみやiOS 26のスクロールエッジ効果をOS標準のまま使える見込みです(PoCで確認)。
- iOS 26で追加された `obscuredContentInsets` で、バーに隠れる領域をWebに伝えます(WebKit)。Androidはedge-to-edge前提で、WebView M136以降はシステムバーと切り欠きがCSSの `safe-area-inset-*` に反映されます(Android Developers)。

### ライフサイクルと復帰

- 画面の表示と非表示、アプリのバックグラウンド移行、メモリ警告をイベントでWebに通知します。
- 画面を閉じても、ページはそれまでに送った呼び出しの答えを受け取り、次の呼び出しがなくなるまで動きます(最長1秒)。閉じる直前の「値を変えて、ほかの画面に知らせる」が失われません。この間に通るのは、共有ストア、端末への保存、書き込みの予約、バッジ、アプリ独自のモジュールだけです。画面を開くなどの呼び出しには `screen_closed` を返します。
- WebViewのプロセスが落ちたら、休眠と同じ退避状態から作り直し、ユーザーには同じ画面を見せます。

## Reactランタイム設計

アプリ開発者はReactで「画面」を書くだけで、ルーター、ヘッダー、遷移アニメーションは書きません。各WebViewは同じランタイムHTMLを読み込んで待機し、シェルから `render` が届いた画面だけを描きます。

### バンドルと読み込み

- Viteでビルドし、画面ごとにコードを分割します。すべてのチャンクをアプリに同梱し、ネットワークがなくても画面を描けるようにします。
- 同梱ファイルは、iOSでは `WKURLSchemeHandler`、Androidでは `WebViewAssetLoader` で配信し、固定のオリジンにそろえます。
- 予備WebViewは、ランタイムHTML、React、SDK、共通チャンクを評価した状態で待機します。ルートマニフェストで「次に開かれやすい」とされた画面のチャンクも先読みします。
- API呼び出しにはCookieを使わず、ネイティブから受け取る短命のアクセストークンを使います。WebViewごとの認証リダイレクトはShopifyで遅延の主な原因でした。

### 画面の書き方

```tsx
// screens/item-detail.tsx(パッケージ名は仮)
import { defineScreen, useNavigation, useScreenOptions, useLoaderData, List } from '@mnwui/react';

export default defineScreen({
  route: '/items/:id',
  presentation: 'push', // push | modal | sheet | tab-root
  options: { title: '商品詳細' },
  loader: ({ params, query }) => query(['item', params.id], () => api.getItem(params.id)),
  component: ItemDetail,
});

function ItemDetail() {
  const item = useLoaderData();
  const nav = useNavigation();
  const native = useNative();
  useScreenOptions({
    title: item.name,
    rightButtons: [{ id: 'share', systemIcon: 'square.and.arrow.up', onPress: () => native.share({ url: item.url }) }],
  });

  return (
    <List>
      <List.Row onPress={() => nav.push(`/items/${item.id}/reviews`)}>レビュー</List.Row>
    </List>
  );
}
```

`defineScreen` は画面の登録とルートマニフェストの元データを兼ねます。ビルド時に全画面の `route`、`presentation`、`options` を集めてマニフェストのJSONを生成し、アプリに同梱します。

### SDKのAPI

- `useNavigation()`: push、モーダル表示、閉じる、差し替え、ルートへ戻る、結果を返して閉じる
- `useRoute()`: パラメータとクエリ
- `useScreenOptions()`: ナビバーのタイトルとボタン、戻るガード
- `useScreenLifecycle()`: 画面の表示、非表示、フォーカス
- `useNative()`: アラート、メニュー、日付ピッカー、触覚、共有などのネイティブ機能
- `<Link to>`: タップでネイティブの遷移を起こすリンク

### データと状態

- loaderは `render` を受けた瞬間に走ります。タップと同時にAPI取得が始まり、pushアニメーションと並行して進みます。WeChatも遷移開始時点でのデータ取得を推奨しています。
- サーバーのデータはTanStack Queryで扱い、キャッシュはネイティブ経由で全WebViewに共有します。ある画面で更新したデータが、生きている他の画面にも反映されます。
- `offline` を付けたクエリはネイティブが端末のファイルにも残し、通信がないときに使います。書き込みはネイティブの送信箱に入れてから、表示中の画面が1件ずつ送ります。WebViewは画面ごとに分かれ、いつ終わるか分からないためです。どちらも、利用者が替わると消えます。
- ログイン状態やカートの件数のようなアプリ全体の状態は、ネイティブのストアを真実の源にし、変更を全WebViewへ配信します。

### UIキット

- iOS用とAndroid用の見た目を切り替えるReact部品(リスト、セル、スイッチ、セグメント、検索欄、空状態)を用意します。iOS 26風の部品を持つKonsta UIやFramework7をたたき台にできます。
- 文字はシステムフォントを使い、iOSでは `-apple-system-body` 系の指定でDynamic Typeに追従させます。
- ピッカー、メニュー、アラート、トーストはWebで作らず、`useNative()` からネイティブを呼びます。

### 開発体験

- ブリッジのモックを用意し、通常のブラウザでも画面が動くようにします。Storybookや単体テストはWebだけで回せます。
- 実機では開発サーバーのURLを読み込ませ、ホットリロードで確認します。変わった画面だけを差し替え、状態は残します。
- エラーはソースの行とともに画面に出します。画面のスタック、ブリッジの通信、計測は開発サーバーの `/__mnwui/dev` で見られます。
- 開発サーバーのページはブリッジを全部使えるので、配布用のビルドは開発サーバーを読みません。

## ブリッジ設計

ブリッジは、TypeScriptで書いたAPI定義からSwiftとKotlinの型を生成する非同期の型付きRPCです。UbieとHEARTBEATSが使うComlink系のRPCや、Shopifyの `@remote-ui/rpc` と同じ考え方です。

### 通信路

- **Webからネイティブ**: iOSは `WKScriptMessageHandlerWithReply` で、結果をPromiseで受け取れます。Androidは `WebViewCompat.addWebMessageListener` で、許可したオリジンからのメッセージだけを受けます。`addJavascriptInterface` は使いません。
- **ネイティブからWeb**: iOSは `callAsyncJavaScript`、Androidは `JavaScriptReplyProxy` で、ランタイムが用意した受け口にイベントを送ります。

### メッセージの形

```ts
type Envelope =
  | { v: 1; kind: 'call'; id: string; module: string; method: string; params: unknown }
  | { v: 1; kind: 'result'; id: string; ok: true; value: unknown }
  | { v: 1; kind: 'result'; id: string; ok: false; error: { code: string; message: string } }
  | { v: 1; kind: 'event'; topic: string; payload: unknown };
```

### 能力ネゴシエーション

- WebViewの起動時に、シェルが自分のバージョンと各モジュールのバージョン(例: `ui.datePicker: 2`)を渡します。
- Web側は `supports('ui.datePicker', 2)` で確かめ、足りなければWebの代替実装か機能の非表示に切り替えます。新しいWebをOTAで配っても、古いアプリで壊れません。Shopifyが課題に挙げた「旧バージョンのアプリでは新機能が使えない」問題への答えです。

### モジュール

| モジュール | 主なメソッドとイベント |
|---|---|
| navigation | push、present、dismiss、replace、setResult、戻るガード |
| screen | タイトルとボタンの設定、表示・非表示イベント、ready通知 |
| ui | alert、actionSheet、menu、datePicker、toast |
| haptics | impact、selection、notification |
| session | getAccessToken、ログイン・ログアウトのイベント |
| store | 共有状態のget・set・subscribe、クエリキャッシュの同期 |
| outbox | サーバーにまだ届いていない書き込みの保管と、送る順番 |
| storage | Keychain／Keystoreを使った安全な保存 |
| device | 共有シート、カメラと写真、位置情報、生体認証、通知の許可 |
| notifications | APNsとFCMへの登録、受信とタップのイベント、バッジ |
| app | ライフサイクル、ディープリンク、外部ブラウザで開く、計測マーク |

### 性能と安全性

- メッセージ1往復の遅延はミリ秒未満で、問題になるのは大きなJSONです。大きなデータはIDだけを渡し、本体は共有キャッシュから取ります。NotionはJSONの処理を別スレッドに移して改善しました。
- ブリッジを開くのは、同梱バンドルのオリジンと許可した自社のオリジンだけです。Google Playは、JavaScriptインターフェースを持つWebViewで信頼できないコンテンツを読み込むことを違反例に挙げています(Play Console Help)。

## ネイティブ品質チェックリスト

次の設定を基盤の既定値にし、新しい画面は最後のQA項目を通してから出します。アプリ開発者が個別に意識しなくても済むように、すべてSDK側で入れておきます。

### Web側の既定値

```html
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover, interactive-widget=resizes-content">
```

```css
:root { color-scheme: light dark; -webkit-text-size-adjust: 100%; }
* { -webkit-tap-highlight-color: transparent; -webkit-touch-callout: none; user-select: none; }
.selectable, input, textarea, [contenteditable] { user-select: text; -webkit-touch-callout: default; }
body { font: -apple-system-body; touch-action: manipulation; } /* iOS: システムフォントとDynamic Type */
@supports not (font: -apple-system-body) { body { font-family: system-ui, sans-serif; } }
input, textarea, select { font-size: max(16px, 1rem); } /* フォーカス時の自動拡大を防ぐ */
```

`interactive-widget` はSafari 27.3で対応しましたが、WKWebViewでも効くかは未確認です。iOSのバウンスはOSの感触そのものなのでWeb側では止めず、画面ごとにネイティブの設定で制御します。

### iOSのWKWebView設定

- `isOpaque = false` にして背景色をネイティブ画面とそろえ、遷移時の白いチラつきを防ぐ
- `allowsLinkPreview = false`、`allowsBackForwardNavigationGestures = false`(戻るはネイティブのスタックで行う)
- バーに隠れる領域は `scrollView` の自動インセット(`contentInsetAdjustmentBehavior = .always`)で伝える。大きいタイトルの折りたたみとタブバーがOS標準のまま動き、iOS 17から同じ挙動になるため、iOS 26の `obscuredContentInsets` は使わない
- iOSでは起動時に `viewport-fit=cover` を外す。`cover` のままだと、WebKitはバーのインセットを計算に入れず、`scrollY`、タッチの座標、`:active` の対象がバーの高さだけずれる。
- `webViewWebContentProcessDidTerminate` を実装して自動復帰する
- `isInspectable` は開発ビルドだけ有効にする
- キーボード上の「前へ・次へ・完了」バーは、WKWebViewのサブクラスで `inputAccessoryView` をnilにして消す(公開APIだけで済む)。キーボードはスクロールで閉じられるようにする。指で閉じたら入力欄のフォーカスも外す。外さないと、次にどこをタップしてもキーボードが開き直す
- WKWebViewは、キーボードが開いてもページの高さを変えない(`interactive-widget` に対応するのはiOS 27.3から)。下端に固定した欄は、キーボードの裏か、スクロールの途中では画面の中ほどに来てしまう。そこで、WebViewの下端を `keyboardLayoutGuide` に合わせ、Androidと同じくキーボードの上だけをページにする。指でキーボードを下げるときも、ページの下端がついていく
- 下端に固定した欄がキーボードで動くときは、読んでいた行を保つために、ページも同じだけスクロールする。`viewDidLayoutSubviews` の中で位置を変えると、キーボードのアニメーションに含まれて一緒に動く。Web側からの `scrollTo` では、行が一度に飛ぶ。またWebKitは、見えている欄でも画面の中央までスクロールする。`focus({ preventScroll: true })` では、タップした欄とiOS 27で止まらない。WebKitはこのスクロールをUIViewのアニメーションの中で行うので、`UIView.inheritedAnimationDuration` で見分けて、同じアニメーションの中で元に戻す
- キーボードに合わせてWebViewの高さが変わると、`vh` で決めた高さも変わり、欄の位置がずれる。WebKitは変わる前の位置へスクロールするので、欄が隠れることがある。`packages/react` の `typing.ts` が高さの変わった後に欄の位置を確かめ、見えていなければスクロールする。閉じるときは、下のinsetが戻るまでの間、ページの終わりがその分だけ手前になり、終わりを見ていたページはそこへ動かされる。その位置に来たときだけ、`WebScreenController` が元の位置に戻す
- WebKitは、日本語の変換中に欄の値が書き換わると、それより後の入力を受け取らなくなる。変換を確定せずに送信し、欄を空にするチャットがその例。SDKは `value` への代入を見て、変換中の欄なら先に編集コマンドで文字を消す。アプリが直接書いた `<input>` でも効く

### AndroidのWebView設定

- androidx.webkit 1.16以降の `WebViewCompat.startUpWebView` で、重い起動処理をバックグラウンドへ逃がす(androidx.webkit)
- 起動中は、最初の画面に見せるものができるまでウィンドウを描かず、OSの起動画面を残す。中身のないシェルの最初の数フレームは重く、ページの読み込みに必要なメインスレッドがそれを待つ。描かない方が、最初の画面が早く出る
- 同梱ファイルは `WebViewAssetLoader` で配信し、ファイルアクセスは無効にする
- 自動ダーク化はオフにし、ダークモードはWebの `color-scheme` で制御する
- 文字の倍率はシステムの文字サイズ設定に追従させる
- リンク長押しのメニューを消し、`onRenderProcessGone` を実装する
- WebViewの履歴は使わず、戻る操作はネイティブのバックスタックだけで扱う

### 画面ごとのQA

- [ ] タップからpush開始まで、計測値が性能予算に収まっている
- [ ] 遷移中と戻る途中に、白やチラつきが見えない(ライトとダークの両方)
- [ ] スワイプで戻る途中、前の画面が正しく見える
- [ ] ボタンや見出しを長押ししても、選択やメニューが出ない
- [ ] 入力欄にフォーカスしても拡大されず、キーボードで隠れない
- [ ] 文字サイズを最大にしても崩れない
- [ ] VoiceOverとTalkBackで、画面表示時に先頭へフォーカスが移り、ボタンがボタンとして読まれる
- [ ] 機内モードでも画面が開き、ネイティブのエラー表示が出る
- [ ] バックグラウンドに長く置いた後でも、同じ画面に復帰する

## 配信と更新

Web資産はアプリに同梱し、差分だけをOTAで配ります。OTAで配るのはバグ修正、UIの調整、コンテンツの更新までにし、新しい機能はアプリ本体の更新と一緒に出します。

### バンドルの更新

- アプリにはその時点のバンドルを同梱し、初回起動やオフラインでも必ず画面を描けるようにします。
- 新しいバンドルは署名付きのマニフェストで配信し、バックグラウンドで取得します。切り替えは次のコールドスタート時だけで、生きているWebView間でバージョンを混ぜません。
- マニフェストには必要なシェルの最低バージョンを書き、満たさないアプリには配りません。段階配信とロールバックにも対応します。
- 外部サービスを使う場合、IonicのAppflowは2027-12-31に終了するため(Ionic)、自前実装か別の手段が前提です。

### ストア規約への備え

| 規約 | 内容 | 本基盤での対応 |
|---|---|---|
| Apple 4.2・4.2.2 | Webサイトを包んだだけのアプリやWebクリッピングを拒否 | プッシュ通知、オフライン動作、ウィジェット、共有シートなどOSとの統合を初回審査から入れる |
| Apple 2.5.2 | アプリの機能を導入・変更するコードのダウンロードを禁止 | OTAは修正と調整に限り、新機能はバイナリ更新と同時に出す |
| Apple 2.5.19 | 隠した機能や眠らせた機能を禁止。審査に出した版にない機能を承認後に足すことも違反(2026-10-16に新設) | 同上。サーバー側のフラグでも、審査で見せていない機能を後から出さない |
| Apple DPLA 3.3.1(B) | 宣伝している目的と合わない機能を足さない、OSの安全の仕組みを避けない、ほかのアプリの店にならない、の3条件で、インタプリタで実行するコードのダウンロードを許可 | 主目的を変える配信はしない |
| Apple DPLA 3.3.1(C) | Appleの承認なしに、App Storeの外から機能を足したり有効にしたりすることを禁止 | 機能の追加と有効化はバイナリ更新で行う |
| Apple 4.7.2 | ミニアプリにネイティブAPIを無断で公開することを禁止 | ブリッジは自社のファーストパーティの画面にだけ開く |
| Google Play デバイスとネットワークの不正使用 | 実行コードのダウンロードを禁止。ただしWebView内のJavaScriptは対象外 | AndroidでのOTAは問題なし。信頼できないコンテンツをブリッジ付きWebViewで開かない |

出典は[App Store Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)(2026-10-16版)、[DPLA](https://developer.apple.com/support/terms/apple-developer-program-license-agreement/)(2026-12-26に確認)、Google Playです。2026年の改定のうち、この基盤に関わるのは2つです。6月の改定は4.3で、似たアプリの量産と、既存のアプリと見分けのつかないアプリを断る根拠を明確にしました。10月の改定は2.5.19を新設し、審査後に機能を足すアプリを削除と開発者登録の取り消しの対象にしました。DPLA 3.3.1(B)は2025-10-08の改定のあと、変更点の告知に挙がっていません。修正と調整に限るOTAは、どちらの規約にも合います。提出前に確かめることは[提出前チェックリスト](store-review.md)にまとめました。Hotwire Nativeで25本以上を出した開発者は、リジェクト理由はSign in with Appleや課金といったビジネス上のルールで、HTMLだからではなかったと書いています(Masilotti, 2026-02)。

## パフォーマンス予算と計測

「ユーザーがWebだと気付かない」ことを直接測った公開事例はないため、代理指標の予算と盲検テストで品質を守ります。目標値はすべてこの設計での提案で、Phase 0の実測で見直します。

| 指標 | 提案する目標 | 計測方法 | 参考にした値 |
|---|---|---|---|
| タップからpush開始まで | P75で100ms以内 | ネイティブでタップ時刻とアニメーション開始時刻を記録 | WeComはタップから操作可能まで平均約130ms |
| push前に描画が終わった割合 | 99%以上 | readyとタイムアウトのどちらでpushしたかを記録 | WeChatは描画完了後に遷移し、遅ければ強制push |
| 予備WebViewのヒット率 | 95%以上 | push時に予備が用意済みだった割合 | WeComの予熱ヒット率97% |
| 起動から最初の画面が描けるまで | 参照端末のP75で1.5秒以内 | プロセス開始から最初のreadyまで | Notionはローンチ当初に起動約5秒で、改善のたびに全指標が上がった |
| スクロール中のフレーム落ち | 1%未満(60Hzと120Hz) | 実機のフレーム計測とE2Eテスト | 37signalsは遷移で60fps以上を報告 |
| 同時に生きているWebViewの数 | タブなしで3枚まで | シェルが常時記録 | Android公式は1〜2個が健全 |
| WebViewのプロセス終了と復帰 | 復帰成功率100% | 終了イベントと復帰後のreadyを記録 | androidx.webkit 1.17は未実装をLintで警告 |
| 盲検テストの判別率 | 偶然(50%)と有意差なし | 同じ画面のネイティブ版とWeb版を並べ、どちらがネイティブかを当ててもらう | 公開事例なし |

本番では、上の時刻をブリッジの計測マークとして集めます。Androidでは `NavigationListener` がFCPとLCPを通知します。E2Eテストでは、`onPageFinished` ではなく「画面が白い塗りでなくなった時刻」を画素で判定する方法が使えます(Borgalinov, 2025-11)。参照端末は、ユーザーの端末分布から中位と下位の機種を選びます。

## 既存技術との比較

Reactで書けて遷移がネイティブという要件をそのまま満たす成熟したOSSは、2026年12月時点で見つかりませんでした。本提案は、既存の仕組みを参考に基盤を自前で作る前提です。

| 選択肢 | WebViewの持ち方 | 遷移 | Reactとの相性 | 評価 |
|---|---|---|---|---|
| 本提案 | 予備プール＋生存窓 | ネイティブ | ◎ | 実装量は最も多いが、要件をすべて満たせる |
| Hotwire Native v1.3 | 1枚を画面間で付け替え | ネイティブ(URLのルール表) | △ Web側はTurbo前提 | 設計思想は最も近い。Reactで使うにはWeb側を自作する |
| Shopify Mobile Bridge | 事前認証済みのプール、付け替え | ネイティブ | ◎ | 非公開。設計の参考にとどまる |
| Expo Router＋DOM components | 部品ごとに1枚 | ネイティブ | ◎ | 最短で試せる。プールとスナップショットはなく、propsは非同期で受け渡す |
| React Native＋react-native-webview | 自由に設計できる | ネイティブ(react-navigation) | ◎ | 画面単位でRNに置き換えられる。プールは自作 |
| Capacitor＋Capgo native-navigation | 1枚＋スナップショットで遷移 | バーはネイティブ、ルートはWeb | ◎ | 2026年5月公開で実績がない |
| Capacitor＋Ionic | 1枚 | Webの中で模倣 | ◎ | 最速でアプリ化できるが、遷移の本物らしさは出ない |
| Stackflow | WebViewの中 | Webの中(iOS風のスワイプバック) | ◎ | ネイティブ遷移を使わない場合の候補 |

Compose、React Native、Ionicとは、同じ内容のアプリを作ってAndroidエミュレータで速さとメモリを比べました。結果は [results/2026-12-26-comparison.md](results/2026-12-26-comparison.md) にあります。

### シェルを何で作るか

- **SwiftとKotlinで作る(採用、2026-12-19に決定)**: WebViewのプール、生存窓、スナップショット、ナビバーとの連携を細かく制御できます。JSエンジンはWebViewの中だけなので、メモリと起動時間に無駄がありません。シェルはiOSとAndroidで2回書く必要がありますが、基盤として1度作れば全アプリで使い回せます。アプリ開発者が書くのはReactだけです。
- **React Nativeで作る**: ネイティブに置き換えたい画面をReactのまま書けます。Ubie、HEARTBEATS、Tossに実績があります。ただしRNのJSエンジンとWebViewの2系統を抱えることになり、WebViewのプールや画面間の移動には結局ネイティブモジュールが必要です。

どちらでも、ルートマニフェストと型付きブリッジの契約は同じになるため、Web側の設計は変わりません。

## PoCロードマップと未決事項

4段階で進め、各段階の最後に数値のゲートで次に進むかを決めます。期間はPhase 0の実測を見てから見積もります。

> 図: PoCロードマップ · 4段階とゲート(元資料の図。リポジトリには未収録)

最も重要なのはPhase 1の盲検テストで、「バレない」を初めて数字で確かめる場です。

Phase 0の実測計画は [phase0-poc-plan.md](phase0-poc-plan.md) にあります。

### 未決事項

- 決定済み: シェルはSwiftとKotlinで作る(2026-12-19)
- WKWebViewとAndroid WebView 1枚あたりの実メモリと、生かしておける枚数(Phase 0で実測)
- WKWebViewのscrollViewを登録して、大きいタイトルの折りたたみとスクロールエッジ効果が標準どおり動くか
- Safari 27.3の `interactive-widget` などがWKWebViewでも効くか
- キーボード上の補助バーを公開APIだけで消せるか
- 国内のEC・金融アプリと海外大手のうち、今回確認できなかった事例の追加調査

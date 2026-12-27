# 部品

リストやスイッチのように、画面の中身でOSらしさが出る部品です。同じコードがiOSとAndroidでそれぞれの見た目になります。

[部品の見本](../../site/samples/src/screens/components.tsx)

## リスト

<!-- site/samples/src/screens/components.tsx -->
```tsx
          <List.Section header="設定">
            <List.Row accessory={<Switch label="通知" checked={on} onChange={setOn} />}>通知</List.Row>
            <List.Row destructive onPress={() => setOn(false)}>初期設定に戻す</List.Row>
          </List.Section>
```

| `List.Row` のprops | 役割 |
|---|---|
| `to` | 押すと開く画面 |
| `onPress` | 押したときの処理 |
| `subtitle` `detail` | 下に添える文と、右端の値 |
| `leading` `accessory` | 左端の絵と、右端の操作部品 |
| `destructive` `disabled` | 削除などの色と、押せない状態 |

`List` に `plain` を付けると、角丸の囲みがなくなり画面の端まで伸びます。

## 入力

<!-- site/samples/src/screens/components.tsx -->
```tsx
      <SearchField placeholder="果物を検索" value={text} onChange={setText} />
```

<!-- site/samples/src/screens/components.tsx -->
```tsx
        <SegmentedControl label="サイズ" value={size} onChange={setSize} options={[{ value: 's', label: '小' }, { value: 'm', label: '中' }, { value: 'l', label: '大' }]} />
```

`Switch` と `SegmentedControl` は、切り替えたときに触覚も返します。`label` は読み上げに使うので必ず書きます。

### 文字の入力

`TextField` と `SearchField` は、日本語の変換中に値を書き換えても入力が壊れません。`onChange` で全角を半角に直しても、変換を確定するまでは打った文字がそのまま見えます。`<input>` を直接使う欄で値を直すときは、`onBlur` で直します。

キーボードの改行キーは、次の `TextField` があれば「次へ」、送信ボタンのない最後の欄では「完了」になります。変えるときは `enterKeyHint` を渡します。`<input enterKeyHint="next">` と書けば、ほかの欄でも次の欄へ移ります。

開いた画面ですぐ入力してもらうときは `autoFocus` を付けます。キーボードも一緒に開きます。

チャットのように欄を画面の下端に置くときは、囲む要素に `position: sticky; bottom: var(--mnwui-bottom-inset)` を付けます。キーボードが開くとその真上に移り、読んでいた行も一緒に動きます。

キーボードを開いたまま押すボタンには `onMouseDown={(event) => event.preventDefault()}` を付けます。チャットの送信ボタンがその例です。

住所や認証コードの自動入力には、`autoComplete` に `postal-code` や `one-time-code` などを渡します。

## ボタン

<!-- site/samples/src/screens/components.tsx -->
```tsx
        <Button>注文する</Button>
        <Button variant="tinted">あとで</Button>
        <Button variant="plain" destructive>取り消す</Button>
```

## 何もないとき

```tsx
<EmptyState title="見つかりません" message="別の言葉で探してください" action={<Button onClick={clear}>消す</Button>} />
```

## 色を合わせる

`vite.config.ts` に色を1つ書くと、iOSとAndroid、ライトとダークの部品がそろって変わります。

```ts
mnwui({ theme: { color: '#0a7d4f', radius: 20 } })
```

iOSではその色がそのまま強調色になります。AndroidではMaterial 3の配色を作るので、強調色はよく似た別の色になります。上に載る文字は読める色を選びます。

| 項目 | 役割 |
|---|---|
| `color` | ブランドの色 |
| `darkColor` | iOSのダークモードの強調色。省くと、黒の上で読めるまで `color` を明るくする |
| `radius` | iOSの行のまとまりと、カードの角丸(px) |

色は `mnwui.json` の `theme` にも書き出し、ネイティブのバーも同じ色になります。iOSでは強調色、Androidではナビバー、タブバー、画面の背景、読み込みの表示が変わります。Androidのダイアログや日付の選択はアプリのテーマの色のままです。ネイティブ側の色を別に決めたいときは、`ShellConfiguration` の `followsWebTheme` を `false` にします。

MUIやRadix UIなどもそのまま使えます。確かめたものは[対応表](../compatibility.md#見た目と部品)にあります。

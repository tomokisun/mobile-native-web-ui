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

## ボタン

<!-- site/samples/src/screens/components.tsx -->
```tsx
        <Button>注文する</Button>
        <Button variant="tinted">あとで</Button>
        <Button variant="plain" destructive>取り消す</Button>
```

## 何もないとき

```tsx
<EmptyState title="見つかりません" message="別の言葉で探してください" action={<Button onPress={clear}>消す</Button>} />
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

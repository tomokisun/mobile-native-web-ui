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

強調色はCSSの変数で変えます。

```css
body { --mnwui-tint: #c2410c; }
```

MUIやRadix UIなどもそのまま使えます。確かめたものは[対応表](../compatibility.md#見た目と部品)にあります。

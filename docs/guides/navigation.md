# 画面遷移

URLで画面を開きます。開き方は、開かれる側の `presentation` が決めます。

[遷移の見本](../../site/samples/src/screens/navigation.tsx) [次の画面](../../site/samples/src/screens/navigation-step.tsx) [色のシート](../../site/samples/src/screens/navigation-color.tsx)

## 開く

リストの行なら `to`、文中のリンクなら `Link`、処理の途中なら `useNavigation()` を使います。

```tsx
<List.Row to="/items/1">コーヒー豆</List.Row>
<Link to="/items/1">商品を見る</Link>
```

```tsx
const nav = useNavigation();
await nav.push('/items/1');      // 相手のpresentationで開く
await nav.present('/items/1');   // 今の画面の上に重ねて開く
await nav.replace('/items/2');   // 履歴を増やさずに差し替える
await nav.switchTab('cart');     // タブを切り替える
```

## 閉じる

| 呼び方 | 動き |
|---|---|
| `nav.pop()` | 1つ前の画面に戻る |
| `nav.popToRoot()` | 積んだ画面をすべて閉じる |
| `nav.dismiss()` | モーダルやシートを丸ごと閉じる |

## 結果を受け取る

閉じる側が値を渡します。

<!-- site/samples/src/screens/navigation-color.tsx -->
```tsx
          <List.Row key={value} leading={<span className="dot" style={{ background: value }} />} onPress={() => void nav.dismiss(value)}>{name}</List.Row>
```

開いた側は `await` で受け取ります。スワイプで閉じられたときは `undefined` です。

<!-- site/samples/src/screens/navigation.tsx -->
```tsx
  const pickColor = async () => {
    const picked = await nav.push<string>('/navigation/color');
    if (picked) setColor(picked);
  };
```

開いた先でさらに画面を重ねると、元の画面が休眠して `await` の続きが失われることがあります。深く進む流れでは `useScreenResult()` で受け取ります。休眠から戻ったあとにも届きます。

```tsx
useScreenResult<string>((color) => { if (color) setColor(color); });
```

## 戻る操作を止める

`useScreenOptions()` の `onBack` で `false` を返すと、画面に留まります。書きかけの入力を守るときに使います。

[破棄の確認](../../site/samples/src/screens/memo-new.tsx)

<!-- site/samples/src/screens/memo-new.tsx -->
```tsx
  const confirmDiscard = async () => {
    const answer = await native.alert({
      title: '入力を破棄しますか？',
      buttons: [{ id: 'keep', title: '編集を続ける', style: 'cancel' }, { id: 'discard', title: '破棄', style: 'destructive' }],
    });
    return answer === 'discard';
  };
```

止める必要がないときは `onBack` に `undefined` を渡します。関数を渡している間は、スワイプで戻る動きも止まるためです。

## アプリの外から開く

`myapp://items/1` のようなURLをアプリが受け取ると、`/items/1` の画面が開きます。設定は導入ガイドの[ディープリンク](../getting-started.md#ディープリンク)にあります。

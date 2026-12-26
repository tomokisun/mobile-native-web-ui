# 画面とナビバー

`src/screens/` のファイル1つが1画面です。タイトルとボタンは値で渡し、ネイティブのナビバーが描きます。

## 画面を定義する

<!-- site/samples/src/screens/header.tsx -->
```tsx
export default defineScreen({
  route: '/header',
  options: { title: '写真', largeTitle: true },
  component: Header,
});
```

`route`、`presentation`、`options` はビルド時に読み取るので、リテラルか同じファイルの定数で書きます。最初の描画より前にナビバーが決まるため、開いた瞬間からタイトルが出ます。

`presentation` は開き方です。

| 値 | 開き方 |
|---|---|
| `push` | 右から重なる。省いたときの値 |
| `modal` | 下からせり上がり、全体を覆う |
| `sheet` | 途中の高さで止まる |
| `tab-root` | タブの最初の画面 |
| `external` | アプリ内ブラウザ |

## タイトルとボタンを変える

表示中に変えるときは `useScreenOptions()` を使います。`defineScreen` の `options` を上書きします。

[ナビバーの見本](../../site/samples/src/screens/header.tsx)

<!-- site/samples/src/screens/header.tsx -->
```tsx
  useScreenOptions({
    title: selecting ? '項目を選択' : '写真',
    largeTitle: !selecting,
    leftButtons: selecting ? [{ id: 'all', title: 'すべて選択', onPress: () => void native.toast('すべて選択しました') }] : [],
    rightButtons: [
      { id: 'select', title: selecting ? '完了' : '選択', style: selecting ? 'prominent' : 'plain', onPress: () => setSelecting(!selecting) },
      {
        id: 'more', systemIcon: 'ellipsis.circle', accessibilityLabel: '並べ替え',
        menu: [
          { id: 'new', title: '新しい順', checked: order === 'new', onPress: () => setOrder('new') },
          { id: 'old', title: '古い順', checked: order === 'old', onPress: () => setOrder('old') },
        ],
      },
    ],
  });
```

- `systemIcon` はSF Symbolsの名前です。Androidでは対応するアイコンに替わります。
- アイコンだけのボタンには `accessibilityLabel` を付けます。
- `menu` を付けたボタンは、押すとネイティブのメニューを開きます。

使える項目は[画面の設定](../public-api.md#画面の設定)にあります。

## 表示と非表示を知る

別の画面が上に重なっても、元の画面のコンポーネントは外れません。動画を止めるような処理は `useScreenLifecycle()` に書きます。

```tsx
useScreenLifecycle({
  onFocus: () => video.current?.play(),
  onBlur: () => video.current?.pause(),
  onAppState: (state) => { if (state === 'background') save(); },
});
```

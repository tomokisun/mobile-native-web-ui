# 状態の共有と保存

画面ごとにWebViewが分かれるので、ふつうの変数やContextは隣の画面から見えません。残したい範囲で使い分けます。

| 使うもの | 別の画面から見える | 休眠しても残る | アプリを終了しても残る |
|---|---|---|---|
| `useState` | × | × | × |
| `useScreenState` | × | ○ | ○(OSが終了させたとき) |
| `useAppState` | ○ | ○ | × |
| `useNative().storage` | ○ | ○ | ○ |

## 全画面で共有する

`useAppState()` は `useState` と同じ書き方です。値はネイティブが持ち、変えるとすべての画面が描き直されます。

[お店のタブ](../../site/samples/src/screens/shop.tsx) [カートのタブ](../../site/samples/src/screens/cart.tsx)

<!-- site/samples/src/screens/cart.tsx -->
```tsx
  const [cart, setCart] = useAppState<string[]>('cart', []);
```

`null` を入れると消えます。Reactの外からは `appState.get()` と `appState.set()` を使います。ZustandやReduxをそのまま使うときは[ストアの橋渡し](../public-api.md#ルーターとストアの橋渡し)でつなぎます。

## 休眠から戻す

深く積んだ画面はWebViewを手放して休眠し、戻るときに描き直します。`useScreenState()` の値と、`name` か `id` の付いた入力欄とスクロール位置は元に戻ります。

見本で数を増やし、入力欄に何か書いてから「休眠させて戻す」を押すと、`useState` の数だけが0に戻ります。

[休眠の見本](../../site/samples/src/screens/state.tsx)

<!-- site/samples/src/screens/state.tsx -->
```tsx
  const [kept, setKept] = useScreenState('count', 0);
  const [lost, setLost] = useState(0);
```

キーは画面の中で重ならなければ十分です。パスワードの欄は保存しません。

## 端末に保存する

`storage` はKeychainとKeystoreで暗号化して保存します。値は文字列です。

```tsx
const { storage } = useNative();
await storage.set('theme', 'dark');
const theme = await storage.get('theme');   // なければundefined
```

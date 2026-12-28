# チュートリアル

一覧、詳細、追加の3画面があるメモアプリを作ります。Reactが書ければ、SwiftとKotlinの知識は要りません。

[完成した一覧](../../site/samples/src/screens/memos.tsx) [詳細](../../site/samples/src/screens/memo.tsx) [追加](../../site/samples/src/screens/memo-new.tsx) [データ](../../site/samples/src/api.ts) [CSS](../../site/samples/src/app.css)

## 1. アプリを作る

```sh
npx @mnwui/cli new memo-app
cd memo-app/web
npm install
```

まだnpmに公開していないので、いまはこの3行の代わりに[公開前の手順](../getting-started.md#公開前に試す)の「Web」を実行します。

ひな型の画面は使わないので消します。

```sh
rm src/screens/*.tsx test/*.ts
```

`npx vite` を動かし、表示されたURLをブラウザで開いておきます。次の節で画面を足すと、ここに出ます。

## 2. データを用意する

サーバーの代わりに、全画面で共有する `appState` にメモを入れます。`src/api.ts` を次の内容に置き換えます。本物のアプリでは、この中を `authFetch()` に替えます。

<!-- site/samples/src/api.ts -->
```ts
import { appState } from '@mnwui/react';

export type Memo = { id: string; title: string; body: string };

const samples: Memo[] = [
  { id: '1', title: '買い物', body: '牛乳\nパン\nコーヒー豆' },
  { id: '2', title: '読みたい本', body: '図書館で予約する' },
];

const read = () => appState.get<Memo[]>('memos') ?? samples;

export const api = {
  listMemos: async () => read(),
  getMemo: async (id: string) => {
    const memo = read().find((m) => m.id === id);
    if (!memo) throw new Error(`no memo ${id}`);
    return memo;
  },
  addMemo: (title: string, body: string) => appState.set('memos', [{ id: String(Date.now()), title, body }, ...read()]),
  removeMemo: (id: string) => appState.set('memos', read().filter((m) => m.id !== id)),
};
```

見た目を整えるCSSを `src/app.css` に置き、`src/main.tsx` の先頭で `import './app.css';` と読み込みます。

<!-- site/samples/src/app.css -->
```css
.page { display: grid; gap: 16px; padding: 16px; }
.field { width: 100%; padding: 12px; border: 0; border-radius: 10px; background: var(--mnwui-fill); color: var(--mnwui-label); }
.body { margin: 0; line-height: 1.7; white-space: pre-wrap; color: var(--mnwui-label); }
```

## 3. 一覧の画面を作る

`src/screens/` のファイル1つが1画面です。`memos.tsx` を作ります。

<!-- site/samples/src/screens/memos.tsx -->
```tsx
import { EmptyState, List, defineScreen, query, useLoaderData, useNative, useNavigation, useScreenOptions } from '@mnwui/react';
import { api } from '../api';

const loader = () => query(['memos'], api.listMemos);

export default defineScreen({
  route: '/',
  presentation: 'tab-root',
  options: { title: 'メモ', largeTitle: true },
  loader,
  component: Memos,
});

function Memos() {
  const memos = useLoaderData<typeof loader>();
  const nav = useNavigation();
  const native = useNative();

  const add = async () => {
    const title = await nav.present<string>('/memos/new');
    if (title) void native.toast(`「${title}」を追加しました`);
  };
  useScreenOptions({
    rightButtons: [{ id: 'add', systemIcon: 'plus', accessibilityLabel: '追加', onPress: add }],
  });

  if (memos.length === 0) return <EmptyState title="メモはありません" />;
  return (
    <List>
      <List.Section>
        {memos.map((memo) => <List.Row key={memo.id} to={`/memos/${memo.id}`}>{memo.title}</List.Row>)}
      </List.Section>
    </List>
  );
}
```

- `loader` は画面を開く前に走り、結果を `useLoaderData()` で受け取ります。
- タイトルと「+」はネイティブのナビバーに出ます。HTMLのヘッダーは書きません。
- `List.Row` の `to` は、押すとその画面を開きます。
- `nav.present()` は、開いた画面が閉じたときに結果を返します。

## 4. 詳細の画面を作る

`memo.tsx` を作ります。`route` の `:id` は `loader` の `params` と `useRoute()` で読めます。

<!-- site/samples/src/screens/memo.tsx -->
```tsx
import { defineScreen, invalidateQueries, query, useLoaderData, useNative, useNavigation, useRoute, useScreenOptions, type LoaderArgs } from '@mnwui/react';
import { api } from '../api';

const loader = ({ params }: LoaderArgs) => query(['memo', params.id], () => api.getMemo(params.id));

export default defineScreen({
  route: '/memos/:id',
  loader,
  component: MemoDetail,
});

function MemoDetail() {
  const memo = useLoaderData<typeof loader>();
  const { params } = useRoute<{ id: string }>();
  const nav = useNavigation();
  const native = useNative();

  const remove = async () => {
    const answer = await native.alert({
      title: 'このメモを削除しますか？',
      buttons: [{ id: 'cancel', title: 'キャンセル', style: 'cancel' }, { id: 'remove', title: '削除', style: 'destructive' }],
    });
    if (answer !== 'remove') return;
    await api.removeMemo(params.id);
    await invalidateQueries(['memos']);
    await nav.pop();
  };
  useScreenOptions({
    title: memo.title,
    rightButtons: [{ id: 'remove', systemIcon: 'trash', accessibilityLabel: '削除', onPress: remove }],
  });

  return <div className="page"><p className="body selectable">{memo.body}</p></div>;
}
```

削除したあと `invalidateQueries(['memos'])` を呼ぶと、裏にある一覧も取り直します。画面ごとにWebViewが分かれていても、クエリは全画面でそろいます。

## 5. 追加の画面を作る

`memo-new.tsx` を作ります。`presentation: 'modal'` を付けると、下からせり上がる画面になります。

<!-- site/samples/src/screens/memo-new.tsx -->
```tsx
import { defineScreen, invalidateQueries, useNative, useNavigation, useScreenOptions, useScreenState } from '@mnwui/react';
import { useState } from 'react';
import { api } from '../api';

export default defineScreen({
  route: '/memos/new',
  presentation: 'modal',
  options: { title: '新しいメモ' },
  component: NewMemo,
});

function NewMemo() {
  const nav = useNavigation();
  const native = useNative();
  const [title, setTitle] = useScreenState('title', '');
  const [body, setBody] = useScreenState('body', '');
  const [saved, setSaved] = useState(false);

  const save = async () => {
    setSaved(true);
    await api.addMemo(title, body);
    await invalidateQueries(['memos']);
    await nav.dismiss(title);
  };
  const confirmDiscard = async () => {
    const answer = await native.alert({
      title: '入力を破棄しますか？',
      buttons: [{ id: 'keep', title: '編集を続ける', style: 'cancel' }, { id: 'discard', title: '破棄', style: 'destructive' }],
    });
    return answer === 'discard';
  };
  const dirty = !saved && (title !== '' || body !== '');
  useScreenOptions({
    leftButtons: [{ id: 'close', title: '閉じる', onPress: async () => { if (!dirty || await confirmDiscard()) void nav.dismiss(); } }],
    rightButtons: [{ id: 'save', title: '保存', style: 'prominent', disabled: title === '', onPress: save }],
    onBack: dirty ? confirmDiscard : undefined,
  });

  return (
    <div className="page">
      <input className="field" aria-label="タイトル" placeholder="タイトル" value={title} onChange={(e) => setTitle(e.target.value)} />
      <textarea className="field" aria-label="本文" placeholder="本文" rows={6} value={body} onChange={(e) => setBody(e.target.value)} />
    </div>
  );
}
```

- `nav.dismiss(title)` に渡した値が、一覧の `nav.present()` の結果になります。
- `onBack` に関数を渡すと、戻る操作の前に呼ばれます。`false` を返すと画面に留まります。
- `useScreenState()` の値は、OSがアプリを終了させても残ります。書きかけのメモが消えません。

## 6. スマートフォンで動かす

```sh
npx vite build
```

iOSは `ios/` で [XcodeGen](https://github.com/yonaskolb/XcodeGen) の `xcodegen` を実行し、できたプロジェクトをXcodeで開いて動かします。Androidは `android/` をAndroid Studioで開いて動かします。直しながら確かめるときは[開発サーバーにつなぐ](../getting-started.md#開発サーバーにつなぐ)と、保存するたびに画面が変わります。

次は[画面遷移](navigation.md)と[データの取得](data.md)で、本物のサーバーにつなぐ形を確かめてください。

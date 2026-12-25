import { defineScreen, List } from '@mnwui/react';

const TITLE = 'ホーム';

export default defineScreen({
  route: '/',
  presentation: 'tab-root',
  options: { title: TITLE, largeTitle: true },
  component: () => <List><List.Row to="/items/1">アイテム 1</List.Row></List>,
});

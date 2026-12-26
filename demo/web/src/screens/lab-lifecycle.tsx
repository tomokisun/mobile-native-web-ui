import { useState } from 'react';
import { defineScreen, List, useScreenLifecycle } from '@mnwui/react';

export default defineScreen({
  route: '/lab/lifecycle',
  presentation: 'push',
  options: { title: 'ライフサイクル' },
  component: LabLifecycle,
});

const INITIAL = { 表示: 0, 非表示: 0, 復帰: 0, 背面: 0 };

function LabLifecycle() {
  const [counts, setCounts] = useState(INITIAL);
  const count = (key: keyof typeof INITIAL) => setCounts((c) => ({ ...c, [key]: c[key] + 1 }));
  useScreenLifecycle({
    onAppear: () => count('表示'),
    onDisappear: () => count('非表示'),
    onAppState: (state) => {
      if (state === 'background') count('背面');
      if (state === 'active') count('復帰');
    },
  });
  return (
    <List>
      {Object.entries(counts).map(([label, n]) => <List.Row key={label}>{`${label} ${n}回`}</List.Row>)}
      <List.Row to="/lab/bridge">次の画面へ</List.Row>
    </List>
  );
}

import { defineScreen, List, Switch, useAppState } from '@mnwui/react';

export default defineScreen({
  route: '/filter',
  presentation: 'sheet',
  options: { title: '絞り込み' },
  component: Filter,
});

function Filter() {
  const [stockOnly, setStockOnly] = useAppState('filter.stockOnly', false);
  return (
    <List>
      <List.Row accessory={<Switch label="在庫あり" checked={stockOnly} onChange={setStockOnly} />}>在庫あり</List.Row>
    </List>
  );
}

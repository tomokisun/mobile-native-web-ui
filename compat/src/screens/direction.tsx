import { Button, List, SearchField, SegmentedControl, Switch, defineScreen } from '@mnwui/react';

const none = () => {};

/** Parts whose looks have a side. */
export default defineScreen({ route: '/direction', component: () => (
  <List>
    <List.Section header="header" footer="footer">
      <List.Row to="/">link</List.Row>
      <List.Row subtitle="subtitle" detail="detail" leading={<span>·</span>}>row</List.Row>
      <List.Row accessory={<Switch checked onChange={none} label="on" />}>on</List.Row>
      <List.Row accessory={<Switch checked={false} onChange={none} label="off" />}>off</List.Row>
    </List.Section>
    <SearchField value="" onChange={none} placeholder="search" />
    <SegmentedControl label="segments" value="a" onChange={none} options={[{ value: 'a', label: 'a' }, { value: 'b', label: 'b' }, { value: 'c', label: 'c' }]} />
    <Button>button</Button>
  </List>
) });

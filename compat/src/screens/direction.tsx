import {
  Button, CheckboxRow, Chip, ChipGroup, List, ProgressBar, RadioGroup, SearchField, SegmentedControl, Slider, Stepper, Switch, TextField, defineScreen,
} from '@mnwui/react';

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
    <List.Section onMove={none}>
      <List.Row>first</List.Row>
      <List.Row detail="detail">second</List.Row>
    </List.Section>
    <List.Section>
      <TextField label="field" value="value" onChange={none} />
      <TextField label="empty" value="" onChange={none} />
      <CheckboxRow checked onChange={none}>checkbox</CheckboxRow>
      <RadioGroup label="radio" value="a" onChange={none} options={[{ value: 'a', label: 'a' }, { value: 'b', label: 'b' }]} />
      <List.Row><Slider label="slider" value={0.3} onChange={none} /></List.Row>
      <List.Row accessory={<Stepper label="stepper" value={1} onChange={none} />}>stepper</List.Row>
    </List.Section>
    <ProgressBar label="progress" value={0.3} />
    <ChipGroup label="chips">
      <Chip selected onPress={none}>selected</Chip>
      <Chip onRemove={none}>removable</Chip>
    </ChipGroup>
    <SearchField value="" onChange={none} placeholder="search" />
    <SegmentedControl label="segments" value="a" onChange={none} options={[{ value: 'a', label: 'a' }, { value: 'b', label: 'b' }, { value: 'c', label: 'c' }]} />
    <Button>button</Button>
  </List>
) });

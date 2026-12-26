import { defineScreen } from '@mnwui/react';
import { Dialog, DropdownMenu, Select } from 'radix-ui';
import { Drawer } from 'vaul';
import { Toaster, toast } from 'sonner';
import { Camera } from 'lucide-react';
import { useState } from 'react';
export default defineScreen({ route: '/radix', component: () => { const [v, setV] = useState('a'); return <div>
  <Camera aria-label="icon" /><Dialog.Root><Dialog.Trigger>open</Dialog.Trigger><Dialog.Portal><Dialog.Overlay style={{ position: 'fixed', inset: 0, background: '#0008' }} /><Dialog.Content style={{ position: 'fixed', top: 100, left: 20, background: 'white' }}><Dialog.Title>dialog ok</Dialog.Title><Dialog.Description>d</Dialog.Description><Dialog.Close>close</Dialog.Close></Dialog.Content></Dialog.Portal></Dialog.Root>
  <DropdownMenu.Root><DropdownMenu.Trigger>menu</DropdownMenu.Trigger><DropdownMenu.Portal><DropdownMenu.Content><DropdownMenu.Item onSelect={() => setV('b')}>item</DropdownMenu.Item></DropdownMenu.Content></DropdownMenu.Portal></DropdownMenu.Root>
  <Select.Root value={v} onValueChange={setV}><Select.Trigger aria-label="select"><Select.Value /></Select.Trigger><Select.Portal><Select.Content><Select.Viewport><Select.Item value="a"><Select.ItemText>Aaa</Select.ItemText></Select.Item><Select.Item value="b"><Select.ItemText>Bbb</Select.ItemText></Select.Item></Select.Viewport></Select.Content></Select.Portal></Select.Root><p>value {v}</p>
  <Drawer.Root><Drawer.Trigger>drawer</Drawer.Trigger><Drawer.Portal><Drawer.Content style={{ position: 'fixed', bottom: 0, height: 200, left: 0, right: 0, background: 'white' }}><Drawer.Title>drawer ok</Drawer.Title></Drawer.Content></Drawer.Portal></Drawer.Root>
  <Toaster /><button onClick={() => toast('toast ok')}>toast</button></div>; } });

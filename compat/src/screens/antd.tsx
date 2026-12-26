import { defineScreen } from '@mnwui/react';
import { Button, DatePicker, Modal, Select } from 'antd';
import { useState } from 'react';
export default defineScreen({ route: '/antd', component: () => { const [o, s] = useState(false); return <div>
  <Button onClick={() => s(true)}>open it</Button><Modal open={o} onCancel={() => s(false)} title="dialog ok" /><DatePicker /><Select options={[{ value: 'a', label: 'Aaa' }]} /></div>; } });

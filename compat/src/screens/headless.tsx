import { defineScreen } from '@mnwui/react';
import { Dialog, DialogPanel, DialogTitle, Switch } from '@headlessui/react';
import { useState } from 'react';
export default defineScreen({ route: '/headless', component: () => { const [o, s] = useState(false); const [c, sc] = useState(false); return <div>
  <button onClick={() => s(true)}>open</button><Switch checked={c} onChange={sc}>switch {String(c)}</Switch><Dialog open={o} onClose={() => s(false)}><div style={{ position: 'fixed', inset: 0 }}><DialogPanel><DialogTitle>dialog ok</DialogTitle></DialogPanel></div></Dialog></div>; } });

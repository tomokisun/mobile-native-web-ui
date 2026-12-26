import { defineScreen } from '@mnwui/react';
import { motion, AnimatePresence } from 'motion/react';
import { LineChart, Line, ResponsiveContainer } from 'recharts';
import { useWindowVirtualizer } from '@tanstack/react-virtual';
import i18n from 'i18next';
import { I18nextProvider, initReactI18next, useTranslation } from 'react-i18next';
import { format } from 'date-fns';
import { useState } from 'react';
void i18n.use(initReactI18next).init({ lng: 'ja', resources: { ja: { translation: { hi: 'i18n ok' } } } });
function T() { return <p>{useTranslation().t('hi')}</p>; }
export default defineScreen({ route: '/misc', component: () => { const [on, set] = useState(true); const v = useWindowVirtualizer({ count: 5000, estimateSize: () => 40 });
  return <I18nextProvider i18n={i18n}><T /><p>{format(new Date(2020, 0, 2), 'yyyy-MM-dd')}</p><button onClick={() => set(!on)}>toggle</button><AnimatePresence>{on && <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>motion ok</motion.p>}</AnimatePresence>
  <div style={{ height: 120 }}><ResponsiveContainer><LineChart data={[{ a: 1 }, { a: 3 }]}><Line dataKey="a" isAnimationActive={false} /></LineChart></ResponsiveContainer></div>
  <div style={{ height: v.getTotalSize(), position: 'relative' }}>{v.getVirtualItems().map((i) => <div key={i.key} style={{ position: 'absolute', top: 0, transform: `translateY(${i.start}px)` }}>row {i.index}</div>)}</div></I18nextProvider>; } });

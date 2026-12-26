import '@mantine/core/styles.css';
import { defineScreen } from '@mnwui/react';
import { Button, MantineProvider, Modal, Select } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
export default defineScreen({ route: '/mantine', component: () => { const [o, h] = useDisclosure(); return <MantineProvider defaultColorScheme="auto">
  <Button onClick={h.open}>open</Button><Modal opened={o} onClose={h.close} title="dialog ok" /><Select label="select" data={['Aaa', 'Bbb']} /></MantineProvider>; } });

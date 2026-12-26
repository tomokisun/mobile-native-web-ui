import { defineScreen } from '@mnwui/react';
import { Button, ChakraProvider, Checkbox, Dialog, defaultSystem } from '@chakra-ui/react';
export default defineScreen({ route: '/chakra', component: () => <ChakraProvider value={defaultSystem}>
  <Checkbox.Root><Checkbox.HiddenInput /><Checkbox.Control /><Checkbox.Label>check</Checkbox.Label></Checkbox.Root>
  <Dialog.Root><Dialog.Trigger asChild><Button>open</Button></Dialog.Trigger><Dialog.Backdrop /><Dialog.Positioner><Dialog.Content><Dialog.Title>dialog ok</Dialog.Title></Dialog.Content></Dialog.Positioner></Dialog.Root></ChakraProvider> });

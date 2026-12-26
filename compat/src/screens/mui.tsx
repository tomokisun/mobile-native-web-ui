import { defineScreen } from '@mnwui/react';
import { Button, Dialog, DialogTitle, MenuItem, TextField, ThemeProvider, createTheme, Slider, CssBaseline } from '@mui/material';
import { useState } from 'react';
const theme = createTheme({ colorSchemes: { dark: true } });
export default defineScreen({ route: '/mui', component: () => { const [open, setOpen] = useState(false); const [v, setV] = useState('a');
  return <ThemeProvider theme={theme}><CssBaseline /><Button variant="contained" onClick={() => setOpen(true)}>open</Button><Slider defaultValue={30} aria-label="s" />
  <TextField select label="select" value={v} onChange={(e) => setV(e.target.value)}><MenuItem value="a">Aaa</MenuItem><MenuItem value="b">Bbb</MenuItem></TextField><p>value {v}</p>
  <Dialog open={open} onClose={() => setOpen(false)}><DialogTitle>dialog ok</DialogTitle></Dialog></ThemeProvider>; } });

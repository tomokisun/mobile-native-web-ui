import { defineScreen, useScreenOptions, useScreenState } from '@mnwui/react';

export default defineScreen({
  route: '/edit',
  options: { title: '編集' },
  component: () => {
    const [asked, setAsked] = useScreenState('asked', 0);
    useScreenOptions({ onBack: () => { setAsked((n) => n + 1); return asked > 0; } });
    return <p id="asked">{asked}</p>;
  },
});

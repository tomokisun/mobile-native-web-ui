import { defineScreen } from '@mnwui/react';

/** Answers nothing for five seconds after something was typed. */
export default defineScreen({
  route: '/busy',
  options: { title: '忙しい画面' },
  component: () => <input name="memo" aria-label="memo" onInput={(event) => { if (event.nativeEvent.isTrusted) setTimeout(block); }} />,
});

function block() {
  const until = Date.now() + 5000;
  while (Date.now() < until);
}

import { queryClient, startApp } from '@mnwui/react';
import { bundleVersion, screens } from 'virtual:mnwui/screens';
import './app.css';

void startApp({ screens, bundleVersion });

// What the page got of a finger, for the UI tests. They ask when they fail, to tell a lost touch from a lost call.
const touches: string[] = [];
for (const type of ['touchstart', 'touchend', 'touchcancel', 'contextmenu', 'click', 'dblclick']) {
  addEventListener(type, (event) => {
    const target = event.target as Element;
    touches.push(`${Math.round(event.timeStamp)}:${type}${event.defaultPrevented ? '!' : ''}@${target.closest('button')?.textContent ?? target.nodeName}`);
    if (touches.length > 20) touches.shift();
  }, { capture: true, passive: true });
}
Object.assign(window, { demoTouches: touches });

// Temporary: what happens to an item after a tap.
queryClient.getQueryCache().subscribe((event) => {
  if (event.query.queryKey[0] !== 'item' || event.type !== 'updated') return;
  const { data, dataUpdatedAt } = event.query.state;
  console.log(`like: ${event.action.type} ${(data as { liked?: boolean } | undefined)?.liked} of ${dataUpdatedAt} at ${Date.now()}`);
});
addEventListener('click', (event) => console.log(`like: click ${(event.target as Element).outerHTML.slice(0, 90)} ${event.defaultPrevented}`));

const plain = document.createElement('button');
plain.textContent = 'plain';
plain.setAttribute('aria-pressed', 'false');
plain.style.cssText = 'position:fixed;bottom:4px;left:4px;width:120px;height:44px;z-index:99';
plain.onclick = () => plain.setAttribute('aria-pressed', String(plain.getAttribute('aria-pressed') !== 'true'));
document.body.append(plain);
new MutationObserver((changes) => changes.forEach(({ target }) => console.log(`like: attribute ${target.textContent} ${(target as Element).getAttribute('aria-pressed')}`)))
  .observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['aria-pressed'] });

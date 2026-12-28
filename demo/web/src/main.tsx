import { startApp } from '@mnwui/react';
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

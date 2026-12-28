import { startApp } from '@mnwui/react';
import { bundleVersion, screens } from 'virtual:mnwui/screens';

void startApp({ screens, bundleVersion });

// Temporary: what the page gets, and when.
const log = document.createElement('p');
log.textContent = 'log:';
log.style.cssText = 'position:fixed;inset:auto 0 100px;font-size:9px;pointer-events:none;margin:0';
for (const type of ['touchstart', 'touchend', 'touchcancel', 'click']) {
  addEventListener(type, (event) => { log.textContent += ` ${type} ${(performance.timeOrigin + event.timeStamp) / 1000} seen ${Date.now() / 1000}`; }, { capture: true, passive: true });
}
document.body.append(log);

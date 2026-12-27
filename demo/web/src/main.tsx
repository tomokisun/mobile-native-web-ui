import { startApp } from '@mnwui/react';
import { bundleVersion, screens } from 'virtual:mnwui/screens';
import './app.css';

void startApp({ screens, bundleVersion });

for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'touchstart', 'touchend', 'touchcancel', 'mousedown', 'mouseup', 'click', 'focusin', 'contextmenu']) {
  addEventListener(type, (event) => {
    const target = event.target as Element;
    ((window as unknown as { demoTouches?: string[] }).demoTouches ??= []).push(`${Math.round(event.timeStamp)}:${type}@${target.tagName}`);
    console.log(`LOSTTAP ${type} ${target.tagName}.${target.className} late=${Math.round(performance.now() - event.timeStamp)} prevented=${event.defaultPrevented}`);
  }, true);
}

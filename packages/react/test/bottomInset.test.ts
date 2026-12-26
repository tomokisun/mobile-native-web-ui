import { expect, it, vi } from 'vitest';
import { followHomeIndicator } from '../src/bottomInset.ts';

it('follows the home indicator, and not the keyboard', () => {
  const viewport = Object.assign(new EventTarget(), { height: 724 });
  vi.stubGlobal('visualViewport', viewport);
  vi.stubGlobal('innerHeight', 724);
  vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(724);
  const inset = () => document.documentElement.style.getPropertyValue('--mnwui-bottom-inset');
  const resize = (inner: number, visible: number) => {
    vi.stubGlobal('innerHeight', inner);
    viewport.height = visible;
    viewport.dispatchEvent(new Event('resize'));
  };
  followHomeIndicator();
  expect(inset()).toBe('0px');
  resize(758, 758);
  expect(inset()).toBe('34px');
  resize(758, 420);
  expect(inset()).toBe('0px');
  resize(724, 724);
  expect(inset()).toBe('0px');
});

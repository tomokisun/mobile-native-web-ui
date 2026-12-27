import { installTestShell } from '@mnwui/bridge/testing';
import { act, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, expect, it, vi } from 'vitest';
import { Avatar, Badge, Checkbox, List, RadioGroup, Slider, Stepper, TextField } from '../src/index.ts';
import { ScreenContext } from '../src/context.ts';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

beforeEach(() => { installTestShell({}, { platform: 'ios' }); });

function draw(children: ReactNode): HTMLElement {
  const container = document.createElement('div');
  document.body.replaceChildren(container);
  act(() => createRoot(container).render(<ScreenContext.Provider value={{} as any}>{children}</ScreenContext.Provider>));
  return container;
}

it('makes each section a list of its own, and the whole a list without sections', () => {
  const sections = draw(<List><List.Section header="A"><List.Row>1</List.Row></List.Section></List>);
  const [list, ...others] = sections.querySelectorAll('[role=list]');
  expect(others).toEqual([]);
  expect(sections.querySelector(`#${CSS.escape(list.getAttribute('aria-labelledby')!)}`)!.textContent).toBe('A');
  expect(draw(<List><List.Row>1</List.Row></List>).querySelector('.mnwui-list')!.getAttribute('role')).toBe('list');
});

it('is a list item only inside a list', () => {
  const field = <TextField label="Name" value="" onChange={() => {}} />;
  expect(draw(field).querySelector('[role=listitem]')).toBeNull();
  expect(draw(<List>{field}</List>).querySelector('[role=listitem]')).not.toBeNull();
});

it('steps without rounding errors and stays between the limits', () => {
  const seen: number[] = [];
  function Weight() {
    const [value, setValue] = useState(0.1);
    return <Stepper label="Weight" value={value} step={0.1} max={0.35} onChange={(next) => { seen.push(next); setValue(next); }} />;
  }
  const more = draw(<Weight />).querySelectorAll('button')[1];
  for (let i = 0; i < 4; i++) act(() => more.click());
  expect(seen).toEqual([0.2, 0.3, 0.35]);
  expect(more.disabled).toBe(true);
});

it('stops repeating when the stepper goes away', () => {
  vi.useFakeTimers();
  const onChange = vi.fn();
  const container = document.createElement('div');
  const root = createRoot(container);
  act(() => root.render(<Stepper label="Count" value={1} onChange={onChange} />));
  act(() => { container.querySelectorAll('button')[1].dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); });
  act(() => root.unmount());
  vi.advanceTimersByTime(2000);
  expect(onChange).not.toHaveBeenCalled();
  vi.useRealTimers();
});

it('commits a slider once at the end', () => {
  const onCommit = vi.fn();
  const input = draw(<Slider label="Volume" value={0.5} onChange={() => {}} onCommit={onCommit} />).querySelector('input')!;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  expect(onCommit.mock.calls).toEqual([[0.5]]);
});

it('marks a checkbox as partly checked', () => {
  expect(draw(<Checkbox label="All" checked={false} indeterminate onChange={() => {}} />).querySelector('input')!.indeterminate).toBe(true);
});

it('reports the chosen radio button', () => {
  const onChange = vi.fn();
  const inputs = draw(<RadioGroup label="Size" value="s" options={[{ value: 's', label: 'S' }, { value: 'm', label: 'M' }]} onChange={onChange} />).querySelectorAll('input');
  act(() => inputs[1].click());
  expect(onChange.mock.calls).toEqual([['m']]);
});

it('shortens names and counts', () => {
  const text = (node: ReactNode) => draw(node).textContent;
  expect(['Hanako Sato', '佐藤 花子', 'mina', ''].map((name) => text(<Avatar name={name} />))).toEqual(['HS', '佐', 'M', '']);
  expect([0, 7, 120].map((count) => text(<Badge count={count} label="unread" />))).toEqual(['', '7', '99+']);
});

it('falls back to the initials when the picture is broken', () => {
  const avatar = draw(<Avatar name="Mina" src="/gone.png" />);
  act(() => { avatar.querySelector('img')!.dispatchEvent(new Event('error')); });
  expect(avatar.textContent).toBe('M');
});

it('does not open the next row with the click that ends a swipe', () => {
  Element.prototype.setPointerCapture ??= () => {};
  const opened: string[] = [];
  function Mails() {
    const [mails, setMails] = useState(['a', 'b', 'c']);
    return (
      <List>
        {mails.map((mail) => (
          <List.Row key={mail} onPress={() => opened.push(mail)} actions={[{ title: 'Delete', onPress: () => setMails((now) => now.filter((m) => m !== mail)) }]}>{mail}</List.Row>
        ))}
      </List>
    );
  }
  const page = draw(<Mails />);
  const row = (name: string) => [...page.querySelectorAll('.mnwui-row')].find((r) => r.textContent === name);
  const pointer = (type: string, target: Element, clientX = 0) =>
    act(() => { target.dispatchEvent(new PointerEvent(type, { bubbles: true, isPrimary: true, button: 0, clientX, clientY: 0 })); });
  const click = (target: Element) => act(() => {
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'isTrusted', { value: true });
    target.dispatchEvent(event);
  });

  const swiped = row('a')!;
  pointer('pointerdown', swiped, 300);
  for (const x of [280, 200, 100]) pointer('pointermove', swiped, x);
  pointer('pointerup', swiped, 100);
  expect(row('a')).toBeUndefined();
  // WebKit clicks where the finger came down, and the next row lies there now.
  click(row('b')!);
  expect(opened).toEqual([]);

  pointer('pointerdown', row('b')!);
  pointer('pointerup', row('b')!);
  click(row('b')!);
  expect(opened).toEqual(['b']);
});

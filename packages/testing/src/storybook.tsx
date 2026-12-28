import type { ScreenOptions } from '@mnwui/bridge';
import { useEffect, useRef, useState, type CSSProperties, type ReactElement } from 'react';
import { MountedScreen, type OpenScreenOptions, type TestScreen } from './mount.ts';
import type { NativeCall } from './device.ts';

export interface ScreenStory {
  render(args: { onCall?: (call: NativeCall) => void }): ReactElement;
  argTypes: object;
  parameters: object;
}

/**
 * A story that shows the screen at `url` in a situation:
 * `export const Offline = screenStory('/items/1', { api: { 'POST /cart': offline } })`.
 * What the screen asks of the shell shows up in the Actions panel.
 */
export function screenStory(url: string, situation: OpenScreenOptions = {}): ScreenStory {
  return {
    render: ({ onCall }) => <Phone key={url} {...{ url, situation, onCall }} />,
    argTypes: { onCall: { action: 'native', table: { disable: true } } },
    // A page holds one screen, so each story in the docs gets a page of its own.
    parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '600px' } } },
  };
}

/** Calls of the SDK itself, which would bury those of the app. */
const PLUMBING = new Set(['screen.setOptions', 'session.getAccessToken', 'store.getQuery', 'store.setQuery', 'navigation.setBackGuard']);

/** The screens share the bridge of the page, so the next one waits for the last one to be gone. */
let queue: Promise<unknown> = Promise.resolve();

function Phone({ url, situation, onCall }: { url: string; situation: OpenScreenOptions; onCall?: (call: NativeCall) => void }) {
  const [screen, setScreen] = useState<TestScreen>();
  const [options, setOptions] = useState<ScreenOptions>({});
  const [failure, setFailure] = useState<string>();
  const report = useRef(onCall);
  report.current = onCall;

  useEffect(() => {
    let isGone = false;
    const next: MountedScreen = new MountedScreen(url, situation, {
      batch: (work) => work(),
      onMissing: 'passThrough',
      onCall: (call) => { if (!PLUMBING.has(call.method)) report.current?.(call); },
      onChange: () => { if (!isGone) setOptions({ ...next.options }); },
    });
    setFailure(undefined);
    queue = queue.then(async () => {
      if (isGone) return;
      await next.mount();
      setOptions({ ...next.options });
      setScreen(next);
    }).catch((error: Error) => setFailure(error.message));
    return () => {
      isGone = true;
      queue = queue.then(() => next.unmount());
    };
  }, [url, situation]);

  return (
    <>
      {options.headerShown !== false && <Bar options={options} screen={screen} />}
      {failure && <p role="alert" style={{ padding: 24, textAlign: 'center' }}>{failure}</p>}
      <div id="root" />
    </>
  );
}

const BAR: CSSProperties = {
  position: 'sticky', top: 0, zIndex: 1000, display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', gap: 8,
  minHeight: 44, padding: '0 12px', font: '17px system-ui', background: 'Canvas', color: 'CanvasText',
  borderBottom: '1px solid color-mix(in srgb, CanvasText 15%, transparent)',
};
const BUTTON: CSSProperties = { font: 'inherit', border: 0, background: 'none', color: 'LinkText' };

function Bar({ options, screen }: { options: ScreenOptions; screen?: TestScreen }) {
  const buttons = (list: ScreenOptions['leftButtons'] = []) => list.map(({ id, title, accessibilityLabel, systemIcon, disabled, menu }) => {
    const label = title ?? accessibilityLabel ?? systemIcon ?? id;
    return menu ? (
      <select key={id} aria-label={label} value="" disabled={disabled} style={BUTTON} onChange={(event) => void screen?.press(id, event.target.value)}>
        <option value="" disabled>{label}</option>
        {menu.map((item) => <option key={item.id} value={item.id} disabled={item.disabled}>{item.title}</option>)}
      </select>
    ) : <button key={id} type="button" disabled={disabled} style={BUTTON} onClick={() => void screen?.press(id)}>{label}</button>;
  });
  return (
    <header style={BAR}>
      <div>
        <button type="button" aria-label="戻る" style={BUTTON} onClick={() => void screen?.back()}>‹</button>
        {buttons(options.leftButtons)}
      </div>
      <strong>{options.title}</strong>
      <div style={{ textAlign: 'end' }}>{buttons(options.rightButtons)}</div>
    </header>
  );
}

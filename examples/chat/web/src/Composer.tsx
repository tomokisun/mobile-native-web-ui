import { useAppState, useNative } from '@mnwui/react';
import { useLayoutEffect, useRef } from 'react';

export interface ComposerProps {
  roomId: string;
  onSend(text: string): void;
  onPicture(source: 'camera' | 'library'): void;
}

export function Composer({ roomId, onSend, onPicture }: ComposerProps) {
  const [text, setText] = useAppState(`draft.${roomId}`, '');
  const field = useRef<HTMLTextAreaElement>(null);
  const native = useNative();

  useLayoutEffect(() => {
    const { style } = field.current!;
    style.height = 'auto';
    style.height = `${field.current!.scrollHeight}px`;
  }, [text]);

  const send = () => {
    const message = text.trim();
    if (!message) return;
    void setText(null);
    onSend(message);
  };
  const choosePicture = async (button: HTMLElement) => {
    const source = await native.menu({
      anchor: button,
      items: [{ id: 'library', title: '写真を選ぶ', systemIcon: 'photo' }, { id: 'camera', title: '写真を撮る', systemIcon: 'camera' }],
    });
    if (source === 'library' || source === 'camera') onPicture(source);
  };

  return (
    <form className="composer" onSubmit={(event) => { event.preventDefault(); send(); }}>
      <button type="button" className="icon-button add" aria-label="写真を送る" onClick={(event) => void choosePicture(event.currentTarget)} />
      <textarea ref={field} rows={1} aria-label="メッセージ" value={text} onChange={(event) => void setText(event.target.value)} />
      {/* A tap that takes the focus would close the keyboard. */}
      <button type="submit" className="icon-button send" aria-label="送信" disabled={!text.trim()} onMouseDown={(event) => event.preventDefault()} />
    </form>
  );
}

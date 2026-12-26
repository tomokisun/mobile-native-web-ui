import { Button, appState, defineScreen, query, useLoaderData, useOnline, useWaitingWrites } from '@mnwui/react';
import { note, server } from '../writes.ts';

const loader = () => query(['notes'], async () => server(() => appState.get<string[]>('notes') ?? []), { offline: true });

export default defineScreen({
  route: '/offline',
  options: { title: '圏外でも使う画面' },
  loader,
  component: () => {
    const notes = useLoaderData<typeof loader>();
    const waiting = useWaitingWrites(note);
    return (
      <>
        <p id="online">{useOnline() ? 'online' : 'offline'}</p>
        <p id="notes">{notes.join()}</p>
        <p id="waiting">{waiting.map(({ params }) => params).join()}</p>
        <Button onClick={() => void note.send(`n${notes.length + waiting.length + 1}`)}>書く</Button>
      </>
    );
  },
});

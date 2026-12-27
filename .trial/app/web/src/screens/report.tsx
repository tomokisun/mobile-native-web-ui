import { Button, List, TextField, defineScreen, query, useLoaderData, useRoute, useScreenOptions, useScreenState, useWaitingWrites, type LoaderArgs } from '@mnwui/react';
import { addComment, api } from '../api';

const loader = ({ params }: LoaderArgs) => query(['report', params.id], () => api.get(params.id), { offline: true });

export default defineScreen({ route: '/reports/:id', loader, component: ReportDetail });

function ReportDetail() {
  const report = useLoaderData<typeof loader>();
  const { params } = useRoute<{ id: string }>();
  const [text, setText] = useScreenState('comment', '');
  const waiting = useWaitingWrites(addComment).filter((w) => w.params.reportId === params.id);
  useScreenOptions({ title: report.site });
  const send = async () => { await addComment.send({ reportId: params.id, text }); setText(''); };
  return (
    <List>
      <List.Section header="作業内容"><List.Row detail={report.weather}>{report.body}</List.Row></List.Section>
      <List.Section header="コメント">
        {report.comments.map((c, i) => <List.Row key={i}>{c}</List.Row>)}
        {waiting.map((w) => <List.Row key={w.id} subtitle={w.error ?? '送信待ち'}>{w.params.text}</List.Row>)}
        <TextField label="コメント" value={text} onChange={setText} />
      </List.Section>
      <Button onClick={send} disabled={text === ''}>送信</Button>
    </List>
  );
}

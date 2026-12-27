import { Button, EmptyState, List, VirtualRows, defineScreen, query, useInfiniteQuery, useLoaderData, useNavigation, useOnline, useScreenOptions, useWaitingWrites } from '@mnwui/react';
import { addReport, api } from '../api';
import { isLoggedIn, useSession } from '../session';

const loader = async () => (await isLoggedIn()
  ? { loggedIn: true, first: query(['reports', 'first'], () => api.list(0), { offline: true }) }
  : { loggedIn: false, first: undefined });

export default defineScreen({
  route: '/',
  presentation: 'tab-root',
  options: { title: '日報', largeTitle: true, pullToRefresh: true },
  loader,
  component: Reports,
});

function Reports() {
  const { loggedIn, login } = useSession(useLoaderData<typeof loader>().loggedIn);
  if (!loggedIn) return <EmptyState title="ログインしてください" action={<Button onClick={() => void login()}>ログイン</Button>} />;
  return <ReportList />;
}

function ReportList() {
  const nav = useNavigation();
  const { first } = useLoaderData<typeof loader>();
  const online = useOnline();
  const waiting = useWaitingWrites(addReport);
  const { data, fetchNextPage, hasNextPage, error } = useInfiniteQuery({
    queryKey: ['reports', 'all'],
    queryFn: ({ pageParam }) => api.list(pageParam),
    initialPageParam: 0,
    getNextPageParam: (last) => last.next,
    initialData: first && { pages: [first], pageParams: [0] },
    initialDataUpdatedAt: 0,
  });
  useScreenOptions({ rightButtons: [{ id: 'add', systemIcon: 'plus', accessibilityLabel: '追加', onPress: () => void nav.present('/reports/new') }] });
  const items = data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <List>
      {!online && <List.Section><List.Row>圏外です</List.Row></List.Section>}
      {error && <List.Section><List.Row>{error.message}</List.Row></List.Section>}
      {waiting.length > 0 && (
        <List.Section header="送信待ち">
          {waiting.map((w) => <List.Row key={w.id} subtitle={w.error ?? '送信待ち'}>{w.params.site}</List.Row>)}
        </List.Section>
      )}
      <List.Section>
        <VirtualRows items={items} keyOf={(r) => r.id} onEndReached={() => { if (hasNextPage) void fetchNextPage(); }}>
          {(r) => <List.Row to={`/reports/${r.id}`} subtitle={r.body}>{r.site}</List.Row>}
        </VirtualRows>
      </List.Section>
    </List>
  );
}

import { shareQueries } from '@mnwui/adapters/queries';
import { defineScreen, useNavigation, useRoute } from '@mnwui/react';
import { QueryClient, QueryClientProvider, useMutation, useQuery } from '@tanstack/react-query';
import axios from 'axios';

/** As a web app makes it. */
const client = shareQueries(new QueryClient({ defaultOptions: { queries: { staleTime: 60_000 } } }));

function Todos() {
  const nav = useNavigation();
  const { id } = useRoute().params;
  const todos = useQuery({ queryKey: ['todos'], queryFn: async () => (await (await fetch('/api/todos')).json()) as string[] });
  const add = useMutation({
    mutationFn: () => fetch(new Request('/api/todos', { method: 'POST', body: `todo ${id}` })),
    onSuccess: () => client.invalidateQueries({ queryKey: ['todos'] }),
  });
  const viaAxios = useQuery({ queryKey: ['axios'], queryFn: async () => (await axios.post<string>('/api/echo', 'axios ok')).data });
  return (
    <>
      <p>{`todos ${todos.data?.join(', ')}`}</p>
      <p>{viaAxios.data}</p>
      <button onClick={() => add.mutate()}>add</button>
      <button onClick={() => client.setQueryData(['todos'], ['optimistic'])}>set</button>
      <button onClick={() => void nav.push(`/api-screen/${Number(id) + 1}`)}>next</button>
    </>
  );
}

export default defineScreen({ route: '/api-screen/:id', component: () => <QueryClientProvider client={client}><Todos /></QueryClientProvider> });

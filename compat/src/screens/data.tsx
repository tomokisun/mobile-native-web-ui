import { defineScreen, useQuery } from '@mnwui/react';
import useSWR from 'swr';
import { ApolloClient, HttpLink, InMemoryCache, gql } from '@apollo/client';
import { ApolloProvider, useQuery as useApollo } from '@apollo/client/react';
const client = new ApolloClient({ link: new HttpLink({ uri: '/graphql', fetch: async () => new Response(JSON.stringify({ data: { hello: 'apollo ok' } }), { headers: { 'content-type': 'application/json' } }) }), cache: new InMemoryCache() });
function A() { const { data } = useApollo<any>(gql`{ hello }`); return <p>{data?.hello}</p>; }
export default defineScreen({ route: '/data', component: () => { const s = useSWR('k', async () => 'swr ok'); const q = useQuery({ queryKey: ['q'], queryFn: async () => 'query ok' }); return <ApolloProvider client={client}><p>{s.data}</p><p>{q.data}</p><A /></ApolloProvider>; } });

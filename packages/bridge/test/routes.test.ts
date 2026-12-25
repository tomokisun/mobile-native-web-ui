import { expect, it } from 'vitest';
import fixture from '../fixtures/routes.json' with { type: 'json' };
import { matchRoute } from '../src/index.ts';

const routes = fixture.patterns.map((pattern) => ({ pattern }));

it.each(fixture.cases)('$path → $pattern', ({ path, pattern, params }) => {
  const match = matchRoute(routes, path);
  expect(match?.route.pattern ?? null).toBe(pattern);
  expect(match?.params ?? {}).toEqual(params);
});

it('does not depend on declaration order', () => {
  expect(matchRoute([...routes].reverse(), '/items/new')?.route.pattern).toBe('/items/new');
});

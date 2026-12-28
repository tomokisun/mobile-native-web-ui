import { parseSync } from 'vite';

type Node = { type: string; start: number; [key: string]: any };

export interface Finding {
  rule: string;
  /** `error` breaks the screen in an app. `warning` works, but not the way it does on the web. */
  severity: 'error' | 'warning';
  line: number;
  message: string;
}

export interface CheckOptions {
  /** `@mnwui/adapters/next` is in the Vite config. */
  next?: boolean;
  /** `@mnwui/adapters/routers` is in the Vite config. */
  routers?: boolean;
  /** Is `process.env.<name>` given a value at build time? */
  isEnvDefined?: (name: string) => boolean;
  /** Adapters the app uses in any of its files. */
  adapters?: Set<string>;
}

type Rule = Pick<Finding, 'severity' | 'message'>;
const error = (message: string): Rule => ({ severity: 'error', message });
const warning = (message: string): Rule => ({ severity: 'warning', message });

const NEXT_ADAPTED = /^next\/(link|navigation|router|image|dynamic|head)(\.js)?$/;
const URL_HOOKS = '画面は常に「/」に置かれるので、URLは読めません。`useRoute()` の `url`、`params`、`query` を使います';
const HISTORY = '画面の履歴はネイティブが持ちます。`useNavigation()` の `push`、`replace`、`pop` を使います';
const STORE = 'ストアは画面ごとに別の実体になります。画面をまたぐ値は `@mnwui/adapters/stores` の `shareStore` で共有します';

const QUERIES = '画面ごとに別のキャッシュになり、ほかの画面での更新が届きません。`@mnwui/adapters/queries` の `shareQueries` で囲みます';
const ORIGIN = 'アプリの中の `location.origin` はサーバーのURLではありません。APIなら `@mnwui/adapters/api` の `connectApi` を、共有用のURLなら環境変数を使います';
const API = '相対パスのAPIは、アプリの中ではサーバーに届きません。`@mnwui/adapters/api` の `connectApi` で送り先を決めます';

const PACKAGES: [RegExp, string, Rule][] = [
  [/^(server-only|next\/(server|headers|cache|og|script|form|font(\/.*)?))$/, 'server', error('Next.jsのサーバーで動く機能は、アプリの中では動きません。結果をAPIから受け取ります')],
  [/^next$|^next\//, 'next', warning('Next.jsの機能です。クライアントのコンポーネントで使えるものだけが動きます')],
  [/^(@remix-run\/|@react-router\/(node|serve|express)|gatsby|astro)/, 'server', error('サーバーで描画するフレームワークの機能は、アプリの中では動きません')],
  [/^(react-native|expo)($|[-/])/, 'react-native', error('React Nativeの部品はWebViewの中では動きません。react-domの部品を使います')],
];

/** Named imports that need an adapter, unless the file already uses it. */
const IMPORTS: { from: RegExp; names: string[]; adapter: string; rule: string; result: Rule }[] = [
  {
    from: /^react-router(-dom)?(\/dom)?$/, names: ['BrowserRouter', 'HashRouter', 'createBrowserRouter', 'createHashRouter'], rule: 'router', adapter: '@mnwui/adapters/react-router',
    result: error('このルーターはページのURLを見るので、どの画面でも一致しません。Viteの設定に `routerAdapter()`(`@mnwui/adapters/routers`)を足すと動きます'),
  },
  {
    from: /^@tanstack\/react-router$/, names: ['RouterProvider'], rule: 'router', adapter: '@mnwui/adapters/tanstack-router',
    result: error('このルーターはページのURLを見るので、どの画面でも一致しません。Viteの設定に `routerAdapter()`(`@mnwui/adapters/routers`)を足すと動きます'),
  },
  { from: /^@tanstack\/react-query$/, names: ['QueryClient'], rule: 'queries', adapter: '@mnwui/adapters/queries', result: warning(QUERIES) },
  { from: /^zustand$/, names: ['create', 'createStore'], rule: 'store', adapter: '@mnwui/adapters/stores', result: warning(STORE) },
  { from: /^(@reduxjs\/toolkit|redux)$/, names: ['configureStore', 'createStore'], rule: 'store', adapter: '@mnwui/adapters/stores', result: warning(STORE) },
];

/** Uses of a browser global, written without `window.`. */
const GLOBALS: [RegExp, string, Rule][] = [
  [/^location\.(href|pathname|search|hash)(\.|$)/, 'url', error(URL_HOOKS)],
  [/^location\.replace(\.|$)/, 'history', warning('アプリでは置き換えではなく、新しい画面として開きます。`useNavigation()` の `replace` を使います')],
  [/^history\.(pushState|replaceState|back|forward|go)(\.|$)/, 'history', error(HISTORY)],
  [/^document\.cookie(\.|$)/, 'cookie', error('アプリの中の画面にはCookieがありません。ログインは `authFetch()`、保存は `useNative().storage` を使います')],
  [/^navigator\.serviceWorker(\.|$)/, 'service-worker', error('アプリの中ではService Workerは動きません。画面の資産は最初から同梱されています')],
  [/^(Notification|PushManager)(\.|$)/, 'notification', error('Webの通知はアプリの中では動きません。許可は `useNative().requestPermission()`、受信は `useNative().notifications` と `useScreenLifecycle()` を使います')],
  [/^navigator\.(geolocation|share)(\.|$)/, 'device', warning('OSによって動きが違います。`useNative()` の `getPosition` と `share` を使うと、両OSで同じように動きます')],
  [/^sessionStorage(\.|$)/, 'session-storage', warning('画面をまたぐ値の受け渡しには使えません。`useAppState()` か `@mnwui/adapters/stores` を使います')],
  [/^require(\.|$)/, 'require', error('Viteは `require()` を変換しません。`import` に替えます')],
];

const EVENTS: Record<string, [string, Rule]> = {
  popstate: ['history', error(HISTORY)],
  hashchange: ['history', error(HISTORY)],
  beforeunload: ['back-guard', warning('画面を閉じても起きません。`useScreenOptions({ onBack })` で確かめます')],
};

/** Cheap test before parsing. Most modules use nothing of this. */
const SUSPECT = /\blocation\b|\bhistory\b|cookie|serviceWorker|Notification|PushManager|geolocation|\.share\b|sessionStorage|\brequire\b|popstate|hashchange|beforeunload|process\.env|use server|['"](server-only|next|next\/|@remix-run|@react-router\/|gatsby|astro|react-native|expo|react-router|@tanstack\/react-router|zustand|redux|@reduxjs)|\bQueryClient\b|\bopen\s*\(|\bfetch\s*\(|\baxios\b|\bbaseURL\b/;

/**
 * Finds what works on the web but not in a screen of the app. A name the module declares itself
 * is left alone, so `const location = useLocation()` is fine. `// mnwui-ignore` on the line or
 * the one above it silences a finding.
 */
export function checkModule(code: string, file: string, options: CheckOptions = {}): Finding[] {
  if (!SUSPECT.test(code)) return [];
  const { program, errors } = parseSync(file, code, /\.[cm]?js$/.test(file) ? { lang: 'jsx' } : {});
  // The build reports syntax errors better.
  if (errors.length > 0) return [];
  const lines = code.split('\n');
  const findings: Finding[] = [];
  const isUsed = (adapter: string) => options.adapters?.has(adapter) || imported.has(adapter);
  const imported = new Set((program.body as unknown as Node[]).filter((n) => n.type === 'ImportDeclaration').map((n) => n.source.value as string));

  const report = (node: Node, rule: string, result: Rule) => {
    const line = code.slice(0, node.start).split('\n').length;
    if ([lines[line - 1], lines[line - 2]].some((text) => text?.includes('mnwui-ignore'))) return;
    if (findings.some((f) => f.line === line && f.rule === rule)) return;
    findings.push({ rule, line, ...result });
  };

  const checkImport = (node: Node) => {
    const source = node.source?.value;
    if (typeof source !== 'string' || node.importKind === 'type' || node.exportKind === 'type') return;
    if (NEXT_ADAPTED.test(source)) {
      if (!options.next) report(node, 'next', error('Viteの設定に `nextAdapter()`(`@mnwui/adapters/next`)を足すと動きます'));
      return;
    }
    if (options.next && /^next\/font\//.test(source)) return;
    const known = PACKAGES.find(([pattern]) => pattern.test(source));
    if (known) return report(node, known[1], known[2]);
    for (const { from, names, adapter, rule, result } of IMPORTS) {
      if (!from.test(source) || isUsed(adapter) || (rule === 'router' && options.routers)) continue;
      const found = (node.specifiers as Node[] | undefined)?.find((s) => s.type === 'ImportSpecifier' && s.importKind !== 'type' && names.includes(s.imported.name));
      if (found) report(found, rule, result);
    }
  };

  walk(program as unknown as Node, {
    enter(node) {
      if (node.type === 'ImportDeclaration' || node.type === 'ExportNamedDeclaration' || node.type === 'ExportAllDeclaration') checkImport(node);
      if (node.type === 'ExpressionStatement' && node.directive === 'use server') report(node, 'server', PACKAGES[0][2]);
      if (node.type === 'CallExpression' && node.callee.property?.name === 'addEventListener') {
        const event = EVENTS[node.arguments[0]?.value];
        if (event) report(node, ...event);
      }
      if (node.type === 'CallExpression' && !options.routers && !options.next && node.callee.object?.name === 'window' && node.callee.property.name === 'open' && /^#?\//.test(textOf(node.arguments[0]))) report(node, 'history', error('アプリの中の画面は `window.open` では開きません。`useNavigation()` の `push` か、ルーターの移動を使います'));
      if (isUsed('@mnwui/adapters/api')) return;
      if (node.type === 'CallExpression' && /^(fetch|axios(\.\w+)?)$/.test(nameOf(node.callee)) && isPath(node.arguments[0])) report(node, 'api', error(API));
      if (node.type === 'Property' && node.key.name === 'baseURL' && isPath(node.value)) report(node, 'api', error(API));
    },
    global(name, node, isWritten) {
      // Going somewhere by assignment opens a screen, like a link.
      if (isWritten && name === 'location.href') return;
      const env = /^process\.env\.(\w+)/.exec(name)?.[1];
      if (env && env !== 'NODE_ENV' && !options.isEnvDefined?.(env)) {
        report(node, 'env', error('Viteには `process.env` がなく、実行時に止まります。`import.meta.env.VITE_…` に替えます'));
      }
      if (/^location\.(origin|host|hostname)$/.test(name) && !isUsed('@mnwui/adapters/api')) report(node, 'api', error(ORIGIN));
      const known = GLOBALS.find(([pattern]) => pattern.test(name));
      if (known) report(node, known[1], known[2]);
    },
  });
  return findings.sort((a, b) => a.line - b.line);
}

const nameOf = (node: Node): string => (node.type === 'MemberExpression' ? `${nameOf(node.object)}.${node.property.name}` : node.name ?? '').replace(/^(window|globalThis)\./, '');
/** `'/api/items'` or `/api/items/${id}`, but not `//cdn.example.com`. */
const isPath = (node?: Node) => /^\/(?!\/)/.test(textOf(node));
const textOf = (node?: Node): string => (node?.type === 'TemplateLiteral' ? node.quasis[0].value.raw : typeof node?.value === 'string' ? node.value : '');

/** The adapters that modules import, for `CheckOptions.adapters`. */
export const adaptersIn = (modules: Iterable<string>): Set<string> =>
  new Set([...modules].flatMap((code) => [...code.matchAll(/from\s*['"](@mnwui\/adapters\/(?:stores|queries|api))['"]/g)].map(([, name]) => name)));

interface Visitor {
  enter(node: Node): void;
  /** A name no scope declares, with the properties read from it: `location.pathname`. */
  global(name: string, node: Node, isWritten: boolean): void;
}

const isFunction = (node: Node) => /^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/.test(node.type);
const isScope = (node: Node) => isFunction(node) || /^(Program|BlockStatement|StaticBlock|For(In|Of)?Statement|SwitchStatement|CatchClause)$/.test(node.type);
/** TypeScript nodes that hold code. All the others are types. */
const TS_VALUES = /^TS(As|Satisfies|NonNull|Instantiation|TypeAssertion)|^TS(Enum|Module|ExportAssignment)/;

function* children(node: Node): Generator<[string, Node]> {
  for (const key in node) {
    const value = node[key];
    if (Array.isArray(value)) { for (const item of value) if (typeof item?.type === 'string') yield [key, item]; } else if (typeof value?.type === 'string') yield [key, value];
  }
}

function patternNames(node: Node | null, names: Set<string>): void {
  switch (node?.type) {
    case 'Identifier': names.add(node.name); break;
    case 'ObjectPattern': for (const p of node.properties) patternNames(p.type === 'RestElement' ? p.argument : p.value, names); break;
    case 'ArrayPattern': for (const e of node.elements) patternNames(e, names); break;
    case 'AssignmentPattern': patternNames(node.left, names); break;
    case 'RestElement': patternNames(node.argument, names); break;
    case 'TSParameterProperty': patternNames(node.parameter, names); break;
  }
}

/** What a scope declares, without looking into the scopes inside it, except for `var`. */
function declared(scope: Node): Set<string> {
  const names = new Set<string>();
  if (isFunction(scope)) {
    for (const parameter of scope.params) patternNames(parameter, names);
    if (scope.id) names.add(scope.id.name);
  }
  if (scope.type === 'CatchClause') patternNames(scope.param, names);
  const visit = (node: Node, isInner: boolean) => {
    for (const [, child] of children(node)) {
      if (child.type === 'VariableDeclaration' && (!isInner || child.kind === 'var')) for (const d of child.declarations) patternNames(d.id, names);
      if (!isInner && /^(FunctionDeclaration|ClassDeclaration|TSEnumDeclaration)$/.test(child.type) && child.id) names.add(child.id.name);
      if (child.type === 'ImportDeclaration') for (const s of child.specifiers) names.add(s.local.name);
      if (!isFunction(child)) visit(child, isInner || isScope(child));
    }
  };
  visit(scope, false);
  return names;
}

function walk(program: Node, visitor: Visitor): void {
  const scopes: Set<string>[] = [];
  const isDeclared = (name: string) => scopes.some((scope) => scope.has(name));

  /** `window.location.pathname` as ['location', 'pathname'], if it starts at a global. */
  const path = (node: Node): string[] | undefined => {
    if (node.type === 'Identifier') return isDeclared(node.name) ? undefined : /^(window|globalThis|self)$/.test(node.name) ? [] : [node.name];
    if (node.type === 'ChainExpression' || node.type === 'TSNonNullExpression') return path(node.expression);
    if (node.type !== 'MemberExpression') return undefined;
    const name = node.computed ? node.property.value : node.property.name;
    const object = typeof name === 'string' ? path(node.object) : undefined;
    return object && [...object, name];
  };

  const visit = (node: Node, key: string, parent?: Node) => {
    if (node.type.startsWith('TS') && !TS_VALUES.test(node.type)) return;
    visitor.enter(node);
    const scoped = isScope(node);
    if (scoped) scopes.push(declared(node));

    if (node.type === 'VariableDeclarator' && node.id.type === 'ObjectPattern' && node.init) {
      const from = path(node.init);
      if (from) for (const p of node.id.properties) if (p.key?.name) visitor.global([...from, p.key.name].join('.'), p, false);
    }
    const isName = (key === 'property' || key === 'key') && !parent?.computed && !(parent?.type === 'Property' && parent.shorthand)
      || key === 'label' || (parent?.type === 'Property' && key === 'key') || /Specifier$/.test(parent?.type ?? '');
    const found = !isName && (node.type === 'MemberExpression' || node.type === 'Identifier') ? path(node) : undefined;
    if (found?.length) {
      // `typeof x` and `'x' in window` only ask whether it is there.
      if (!(parent?.type === 'UnaryExpression' && parent.operator === 'typeof')) {
        visitor.global(found.join('.'), node, parent?.type === 'AssignmentExpression' && key === 'left');
      }
    } else {
      for (const [childKey, child] of children(node)) visit(child, childKey, node);
    }
    if (scoped) scopes.pop();
  };
  visit(program, '');
}

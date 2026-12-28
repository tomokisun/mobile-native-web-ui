// The public API of @mnwui/testing. Written by `npm run api`; do not edit.

// ---- @mnwui/testing ----

// Part of @mnwui/testing/playwright

// ---- @mnwui/testing/screen ----

export interface NativeCall {
  method: string;
  params: any;
}
export interface OpenScreenOptions extends Situation {
  wrapper?: (props: {
    children: ReactNode;
  }) => ReactNode;
  writes?: Write[];
  screens?: ScreenEntry[];
  state?: Partial<ScreenState>;
}
export interface OpenedScreen {
  url: string;
  presentation?: Presentation;
}
export interface TestScreen {
  readonly url: string;
  readonly opened: OpenedScreen[];
  readonly closed?: {
    result?: Json;
  };
  readonly replacedBy?: string;
  readonly errors: string[];
  calls(): NativeCall[];
  calls(method: string): any[];
  readonly options: ScreenOptions;
  readonly title: string | undefined;
  press(button: string, item?: string): Promise<void>;
  back(): Promise<boolean>;
  pullToRefresh(): Promise<void>;
  closeOpened(result?: Json): Promise<void>;
  leaveApp(): Promise<void>;
  returnToApp(): Promise<void>;
  hibernate(): Promise<void>;
  send<T extends NativeTopic>(topic: T, payload: NativeEvents[T]): Promise<void>;
  change(situation: Situation): Promise<void>;
}
export function closeScreen(): void;
export function openScreen(url: string, options?: OpenScreenOptions): Promise<TestScreen>;

// ---- @mnwui/testing/playwright ----

export type ApiAnswer = {
  status: number;
  body: unknown;
} | 'offline' | 'passThrough';
export type ApiReplies = Record<string, ApiReply>;
export type ApiReply = unknown | ((request: ApiRequest) => unknown);
export interface ApiRequest {
  method: string;
  url: string;
  params: Record<string, string>;
  query: URLSearchParams;
  headers: Record<string, string>;
  body: any;
}
export interface AppSituation extends Situation {
  nativeScreens?: string[];
}
export { type Json } from '@mnwui/bridge';
export interface MnwuiFixtures {
  app: TestApp;
}
export interface NativeCall {
  method: string;
  params: any;
}
export { type NativeEvents } from '@mnwui/bridge';
export { type NativeModules } from '@mnwui/bridge';
export type NativeReplies = {
  [M in keyof NativeModules]?: {
    [F in keyof NativeModules[M]]?: NativeModules[M][F] extends (...args: infer A) => infer R ? ((...args: A) => R | Promise<R>) | ([
      R
    ] extends [
      void
    ] ? never : R) : never;
  };
};
export { type NativeTopic } from '@mnwui/bridge';
export { type PlatformName } from '@mnwui/bridge';
export { type Presentation } from '@mnwui/bridge';
export class Reply {
  readonly run: (request: ApiRequest) => Promise<ApiAnswer>;
  constructor(run: (request: ApiRequest) => Promise<ApiAnswer>);
}
export { type ScreenEntry } from '@mnwui/react';
export { type ScreenOptions } from '@mnwui/bridge';
export { type ScreenState } from '@mnwui/bridge';
export interface Situation {
  platform?: Exclude<PlatformName, 'browser'>;
  capabilities?: Record<string, number>;
  session?: TestSession;
  online?: boolean;
  api?: ApiReplies;
  native?: NativeReplies;
  store?: Record<string, Json>;
  storage?: Record<string, string>;
}
export class TestApp {
  readonly external: string[];
  readonly errors: string[];
  private readonly context;
  private readonly origin;
  private device;
  private manifest;
  private nativeScreens;
  private tabs;
  private tab;
  private modals;
  private focused?;
  private readonly opening;
  private seq;
  constructor(context: BrowserContext, origin: string);
  start(url?: string, { nativeScreens, ...situation }?: AppSituation): Promise<Page>;
  get screen(): Page;
  waitForScreen(url: string | RegExp, { timeout }?: {
    timeout?: number | undefined;
  }): Promise<Page>;
  get urls(): string[];
  get options(): ScreenOptions;
  get title(): string | undefined;
  get failure(): {
    code: string;
    message: string;
  } | undefined;
  calls(): NativeCall[];
  calls(method: string): any[];
  change(situation: Situation): Promise<void>;
  press(button: string, item?: string, { timeout }?: {
    timeout?: number | undefined;
  }): Promise<void>;
  back(): Promise<boolean>;
  pullToRefresh(): Promise<void>;
  retry(): Promise<void>;
  switchTab(tab: string): Promise<Page>;
  openLink(link: string): Promise<Page>;
  leaveApp(): void;
  returnToApp(): void;
  hibernate(): Promise<void>;
  send<T extends NativeTopic>(topic: T, payload: NativeEvents[T]): void;
  private get stack();
  private get top();
  private routeOf;
  private tabAt;
  private tabOf;
  private stackOf;
  private create;
  private open;
  private replace;
  private close;
  private dismiss;
  private selectTab;
  private didClose;
  private refocus;
  private draw;
  private fail;
  private free;
  private freeSoon;
  private request;
  private reply;
  private navigate;
  private route;
}
export interface TestSession {
  token?: string;
  refreshed?: string | null;
  login?: string | false;
}
export { type Write } from '@mnwui/react';
export const fails: (code: string, message?: string) => () => never;
export function inOrder(...replies: [
  ApiReply,
  ...ApiReply[]
]): Reply;
export const mnwui: {
  app: ({ context, baseURL }: {
    context: BrowserContext;
    baseURL: string | undefined;
  }, use: (app: TestApp) => Promise<void>, info: TestInfo) => Promise<void>;
};
export const offline: Reply;
export const passThrough: Reply;
export const slow: (ms: number, reply: ApiReply) => Reply;
export const status: (code: number, body?: unknown) => Reply;

// ---- @mnwui/testing/storybook ----

export interface ScreenStory {
  render(args: {
    onCall?: (call: NativeCall) => void;
  }): ReactElement;
  argTypes: object;
  parameters: object;
}
export function screenStory(url: string, situation?: OpenScreenOptions): ScreenStory;

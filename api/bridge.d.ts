// The public API of @mnwui/bridge. Written by `npm run api`; do not edit.

// ---- @mnwui/bridge ----

export interface AccessToken {
  token?: string;
  expiresAt?: number;
}
export interface AccessTokenParams {
  forceRefresh?: boolean;
}
export interface AlertButton {
  id: string;
  title: string;
  style?: AlertButtonStyle;
}
export type AlertButtonStyle = 'default' | 'cancel' | 'destructive';
export interface AlertParams {
  title?: string;
  message?: string;
  buttons: AlertButton[];
}
export interface AppModule {
  openExternal(params: OpenUrlParams): void;
  openSettings(): void;
  setLocale(params: SetLocaleParams): void;
}
export type AppState = 'active' | 'inactive' | 'background';
export interface AppStatePayload {
  state: AppState;
}
export interface AuthenticateParams {
  reason: string;
}
export interface AuthenticateResult {
  success: boolean;
}
export interface BackGuardParams {
  enabled: boolean;
}
export interface BadgeParams {
  count: number;
}
export interface BarButton {
  id: string;
  title?: string;
  systemIcon?: string;
  androidIcon?: string;
  accessibilityLabel?: string;
  style?: BarButtonStyle;
  disabled?: boolean;
  menu?: MenuItem[];
}
export type BarButtonStyle = 'plain' | 'prominent' | 'destructive';
export class BridgeError extends Error {
  readonly code: BridgeErrorCode | (string & {});
  constructor(code: BridgeErrorCode | (string & {}), message: string, options?: ErrorOptions);
}
export type BridgeErrorCode = 'bad_params' | 'not_found' | 'unavailable' | 'permission_denied' | 'location_failed' | 'storage_failed' | 'no_session' | 'not_visible' | 'timeout' | 'no_shell' | 'native_error';
export interface ButtonPressPayload {
  id: string;
  menuItemId?: string;
}
export type Capability = keyof typeof contractCapabilities;
export interface ChoiceResult {
  id?: string;
}
export type Client<M> = {
  readonly [K in keyof M]: {
    readonly [F in keyof M[K]]: M[K][F] extends (...args: infer A) => infer R ? (...args: A) => Promise<R> : never;
  };
};
export interface CloseParams {
  result?: Json;
}
export interface ConfirmBackResult {
  allow: boolean;
}
export type DatePickerMode = 'date' | 'time' | 'datetime';
export interface DatePickerParams {
  mode: DatePickerMode;
  title?: string;
  value?: number;
  min?: number;
  max?: number;
}
export interface DatePickerResult {
  value?: number;
}
export interface DeepLinkPayload {
  url: string;
}
export interface DevClient {
  trace(from: 'web' | 'native', envelope: Envelope): void;
  start(runtime: DevRuntime): void;
  opened(url: string, route?: ManifestRoute): void;
  failed(error: unknown): void;
}
export interface DevRuntime {
  keep(): void;
  update(): Promise<void>;
  setOptions(options: ScreenOptions): void;
  emit<T extends WebTopic>(topic: T, payload: WebEvents[T]): void;
}
export interface DeviceModule {
  share(params: ShareParams): ShareResult;
  pickImage(params: PickImageParams): PickImageResult;
  getPosition(): Position;
  authenticate(params: AuthenticateParams): AuthenticateResult;
  getPermission(params: PermissionParams): PermissionResult;
  requestPermission(params: PermissionParams): PermissionResult;
}
export interface EmptyPayload {
}
export type Envelope = {
  v: 1;
  kind: 'call';
  id: string;
  module: string;
  method: string;
  params: unknown;
} | {
  v: 1;
  kind: 'result';
  id: string;
  ok: true;
  value: unknown;
} | {
  v: 1;
  kind: 'result';
  id: string;
  ok: false;
  error: {
    code: string;
    message: string;
  };
} | {
  v: 1;
  kind: 'event';
  topic: string;
  payload: unknown;
};
export type FrameSource = 'raf' | 'timeout';
export interface HapticsModule {
  impact(params: ImpactParams): void;
  selection(): void;
  notification(params: NotificationFeedbackParams): void;
}
export type ImageSource = 'camera' | 'library';
export interface ImpactParams {
  style: ImpactStyle;
}
export type ImpactStyle = 'light' | 'medium' | 'heavy' | 'soft' | 'rigid';
export type Json = string | number | boolean | null | Json[] | {
  [key: string]: Json;
};
export interface Manifest {
  version: number;
  bundleVersion: string;
  minShellVersion: string;
  builtAt?: number;
  tabs: ManifestTab[];
  routes: ManifestRoute[];
  locales?: ManifestLocale[];
  theme?: ManifestTheme;
}
export interface ManifestLocale {
  tag: string;
  strings: Record<string, Json>;
}
export interface ManifestRoute {
  pattern: string;
  presentation: Presentation;
  options?: ScreenOptions;
  preload?: boolean;
  native?: string;
}
export interface ManifestTab {
  id: string;
  title: string;
  url: string;
  systemIcon?: string;
  selectedSystemIcon?: string;
  androidIcon?: string;
  split?: boolean;
}
export interface ManifestTheme {
  ios: ThemeIos;
  android: ThemeAndroid;
}
export interface MarkPayload {
  name: string;
  at: number;
  data?: Json;
}
export interface MenuItem {
  id: string;
  title: string;
  systemIcon?: string;
  destructive?: boolean;
  disabled?: boolean;
  checked?: boolean;
}
export interface MenuParams {
  title?: string;
  message?: string;
  items: MenuItem[];
  anchor?: Rect;
}
export type NativeClient = Client<NativeModules>;
export interface NativeEvents {
  'screen.appear': EmptyPayload;
  'screen.disappear': EmptyPayload;
  'screen.focus': EmptyPayload;
  'screen.blur': EmptyPayload;
  'screen.buttonPress': ButtonPressPayload;
  'navigation.result': NavigationResultPayload;
  'app.state': AppStatePayload;
  'app.memoryWarning': EmptyPayload;
  'app.network': NetworkPayload;
  'app.deepLink': DeepLinkPayload;
  'notifications.received': NotificationPayload;
  'notifications.opened': NotificationPayload;
  'session.changed': SessionResult;
  'store.changed': StoreSetParams;
  'store.queryChanged': QueryChangedPayload;
  'store.queriesInvalidated': QueryInvalidateParams;
  'outbox.changed': EmptyPayload;
}
export interface NativeModules {
  navigation: NavigationModule;
  screen: ScreenModule;
  ui: UiModule;
  haptics: HapticsModule;
  session: SessionModule;
  store: StoreModule;
  outbox: OutboxModule;
  storage: StorageModule;
  device: DeviceModule;
  app: AppModule;
  notifications: NotificationsModule;
}
export type NativeTopic = keyof NativeEvents;
export interface NavigationModule {
  push(params: OpenParams): OpenResult;
  present(params: OpenParams): OpenResult;
  prepare(params: OpenParams): void;
  replace(params: ReplaceParams): OpenResult;
  pop(params: CloseParams): void;
  popToRoot(): void;
  dismiss(params: CloseParams): void;
  setResult(params: CloseParams): void;
  switchTab(params: SwitchTabParams): void;
  setTabBadge(params: TabBadgeParams): void;
  setBackGuard(params: BackGuardParams): void;
}
export interface NavigationResultPayload {
  screenId: string;
  url: string;
  result?: Json;
}
export interface NetworkPayload {
  online: boolean;
}
export interface NextWrite {
  write?: PendingWrite;
  busy?: boolean;
}
export type NotificationFeedback = 'success' | 'warning' | 'error';
export interface NotificationFeedbackParams {
  type: NotificationFeedback;
}
export interface NotificationPayload {
  id: string;
  title?: string;
  body?: string;
  url?: string;
  data: Record<string, Json>;
}
export interface NotificationsModule {
  register(): PushRegistration;
  setBadge(params: BadgeParams): void;
  clear(): void;
}
export interface OpenParams {
  url: string;
  presentation?: Presentation;
  tappedAt?: number;
}
export interface OpenResult {
  screenId?: string;
}
export interface OpenUrlParams {
  url: string;
}
export interface OutboxModule {
  add(params: PendingWrite): void;
  list(): PendingWrites;
  take(): NextWrite;
  finish(params: WriteOutcomeParams): void;
  retry(params: WriteParams): void;
  remove(params: WriteParams): void;
}
export interface PanPayload {
  active: boolean;
}
export interface PendingWrite {
  id: string;
  name: string;
  data: string;
  createdAt: number;
  error?: string;
}
export interface PendingWrites {
  writes: PendingWrite[];
}
export type PermissionName = 'camera' | 'location' | 'notifications';
export interface PermissionParams {
  name: PermissionName;
}
export interface PermissionResult {
  status: PermissionStatus;
}
export type PermissionStatus = 'granted' | 'denied' | 'undetermined';
export interface PickImageParams {
  source: ImageSource;
  multiple?: boolean;
  maxSize?: number;
}
export interface PickImageResult {
  images: PickedImage[];
}
export interface PickedImage {
  url: string;
  width: number;
  height: number;
}
export type PlatformName = 'ios' | 'android' | 'browser';
export interface Position {
  latitude: number;
  longitude: number;
  accuracy: number;
  timestamp: number;
}
export type Presentation = 'push' | 'modal' | 'sheet' | 'tab-root' | 'external';
export interface PushRegistration {
  service: PushService;
  token: string;
}
export type PushService = 'apns' | 'fcm';
export interface QueryChangedPayload {
  hash: string;
  updatedAt: number;
}
export interface QueryEntry {
  hash: string;
  data: string;
  updatedAt: number;
  offline?: boolean;
}
export interface QueryHashParams {
  hash: string;
  offline?: boolean;
}
export interface QueryInvalidateParams {
  keyPrefix: string;
}
export interface QueryLookup {
  entry?: QueryEntry;
}
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface Release {
  version: number;
  bundleVersion: string;
  minShellVersion: string;
  createdAt: number;
  rollout: number;
  files: ReleaseFile[];
}
export interface ReleaseDelta {
  path: string;
  base: string;
}
export interface ReleaseFeed {
  releases: SignedRelease[];
}
export interface ReleaseFile {
  path: string;
  sha256: string;
  size: number;
  deltas?: ReleaseDelta[];
}
export interface RenderParams {
  screenId: string;
  url: string;
  presentation: Presentation;
  state?: ScreenState;
  store: Record<string, Json>;
  online?: boolean;
}
export interface RenderResult {
  url: string;
  receivedAt: number;
  committedAt: number;
  readyAt: number;
  frameVia: FrameSource;
}
export interface ReplaceParams {
  url: string;
}
export type ResultEnvelope = Extract<Envelope, {
  kind: 'result';
}>;
export type RouteMatch<R> = {
  route: R;
  params: Record<string, string>;
};
export interface RuntimeErrorPayload {
  name?: string;
  message: string;
  stack?: string;
}
export interface RuntimeReadyPayload {
  at: number;
  bundleVersion: string;
}
export interface ScreenBackground {
  color: string;
  dark: boolean;
}
export interface ScreenModule {
  setOptions(params: ScreenOptions): void;
}
export interface ScreenOptions {
  title?: string;
  largeTitle?: boolean;
  headerShown?: boolean;
  tabBarHidden?: boolean;
  backTitle?: string;
  leftButtons?: BarButton[];
  rightButtons?: BarButton[];
  pullToRefresh?: boolean;
  bounces?: boolean;
  backgroundColor?: string;
  backgroundColorDark?: string;
  sheetDetents?: SheetDetent[];
  sheetGrabber?: boolean;
}
export interface ScreenState {
  scrollY: number;
  values: Record<string, Json>;
  fields: Record<string, Json>;
}
export interface SessionModule {
  getAccessToken(params: AccessTokenParams): AccessToken;
  login(): SessionResult;
  logout(): void;
}
export interface SessionResult {
  loggedIn: boolean;
}
export interface SetLocaleParams {
  locale?: string;
}
export interface ShareParams {
  title?: string;
  text?: string;
  url?: string;
}
export interface ShareResult {
  completed: boolean;
}
export type SheetDetent = 'medium' | 'large';
export interface ShellInfo {
  platform: PlatformName;
  sdkVersion: string;
  appVersion: string;
  osVersion: string;
  capabilities: Record<string, Json>;
  language?: ShellLanguage;
}
export interface ShellLanguage {
  locale: string;
  direction: TextDirection;
  formatLocale: string;
  locales: string[];
  chosen?: string;
}
export interface SignedRelease {
  payload: string;
  signatures: string[];
}
export interface StorageKeyParams {
  key: string;
}
export interface StorageModule {
  get(params: StorageKeyParams): StorageValue;
  set(params: StorageSetParams): void;
  remove(params: StorageKeyParams): void;
}
export interface StorageSetParams {
  key: string;
  value: string;
}
export interface StorageValue {
  value?: string;
}
export interface StoreKeyParams {
  key: string;
}
export interface StoreModule {
  get(params: StoreKeyParams): StoreValue;
  set(params: StoreSetParams): void;
  getQuery(params: QueryHashParams): QueryLookup;
  setQuery(params: QueryEntry): void;
  invalidateQueries(params: QueryInvalidateParams): void;
}
export interface StoreSetParams {
  key: string;
  value: Json;
}
export interface StoreValue {
  value: Json;
}
export interface SwitchTabParams {
  id: string;
}
export interface TabBadgeParams {
  id: string;
  text?: string;
}
export type TextDirection = 'ltr' | 'rtl';
export interface ThemeAndroid {
  light: ThemeAndroidColors;
  dark: ThemeAndroidColors;
}
export interface ThemeAndroidColors {
  primary: string;
  onPrimary: string;
  background: string;
  surface: string;
  surfaceContainer: string;
  onSurface: string;
  onSurfaceVariant: string;
  secondaryContainer: string;
  onSecondaryContainer: string;
}
export interface ThemeIos {
  light: ThemeIosColors;
  dark: ThemeIosColors;
}
export interface ThemeIosColors {
  accent: string;
}
export type ToastDuration = 'short' | 'long';
export interface ToastParams {
  message: string;
  duration?: ToastDuration;
}
export interface Transport {
  call(envelope: Extract<Envelope, {
    kind: 'call';
  }>): Promise<ResultEnvelope>;
  post(envelope: Envelope): void;
}
export interface TypingPayload {
  inBar: boolean;
  movesPage: boolean;
}
export interface UiModule {
  alert(params: AlertParams): ChoiceResult;
  actionSheet(params: MenuParams): ChoiceResult;
  menu(params: MenuParams): ChoiceResult;
  datePicker(params: DatePickerParams): DatePickerResult;
  toast(params: ToastParams): void;
}
export interface WebEvents {
  'runtime.ready': RuntimeReadyPayload;
  'runtime.error': RuntimeErrorPayload;
  'screen.fallback': EmptyPayload;
  'screen.background': ScreenBackground;
  'screen.ready': RenderResult;
  'screen.failed': RuntimeErrorPayload;
  'screen.state': ScreenState;
  'screen.pan': PanPayload;
  'screen.keyboard': EmptyPayload;
  'screen.typing': TypingPayload;
  'app.mark': MarkPayload;
  'dev.manifest': Manifest;
}
export interface WebModules {
  screen: WebScreenModule;
}
export interface WebScreenModule {
  render(params: RenderParams): RenderResult;
  captureState(): ScreenState;
  confirmBack(): ConfirmBackResult;
  refresh(): void;
}
export type WebTopic = keyof WebEvents;
export type WriteOutcome = 'sent' | 'retry' | 'refused';
export interface WriteOutcomeParams {
  id: string;
  outcome: WriteOutcome;
  error?: string;
}
export interface WriteParams {
  id: string;
}
export function call(module: string, method: string, params?: unknown): Promise<unknown>;
export const contractCapabilities: {
  readonly 'navigation.push': 1;
  readonly 'navigation.present': 1;
  readonly 'navigation.prepare': 1;
  readonly 'navigation.replace': 1;
  readonly 'navigation.pop': 1;
  readonly 'navigation.popToRoot': 1;
  readonly 'navigation.dismiss': 1;
  readonly 'navigation.setResult': 1;
  readonly 'navigation.switchTab': 1;
  readonly 'navigation.setTabBadge': 1;
  readonly 'navigation.setBackGuard': 1;
  readonly 'screen.setOptions': 1;
  readonly 'ui.alert': 1;
  readonly 'ui.actionSheet': 1;
  readonly 'ui.menu': 1;
  readonly 'ui.datePicker': 1;
  readonly 'ui.toast': 1;
  readonly 'haptics.impact': 1;
  readonly 'haptics.selection': 1;
  readonly 'haptics.notification': 1;
  readonly 'session.getAccessToken': 1;
  readonly 'session.login': 1;
  readonly 'session.logout': 1;
  readonly 'store.get': 1;
  readonly 'store.set': 1;
  readonly 'store.getQuery': 1;
  readonly 'store.setQuery': 1;
  readonly 'store.invalidateQueries': 1;
  readonly 'outbox.add': 1;
  readonly 'outbox.list': 1;
  readonly 'outbox.take': 1;
  readonly 'outbox.finish': 1;
  readonly 'outbox.retry': 1;
  readonly 'outbox.remove': 1;
  readonly 'storage.get': 1;
  readonly 'storage.set': 1;
  readonly 'storage.remove': 1;
  readonly 'device.share': 1;
  readonly 'device.pickImage': 1;
  readonly 'device.getPosition': 1;
  readonly 'device.authenticate': 1;
  readonly 'device.getPermission': 1;
  readonly 'device.requestPermission': 1;
  readonly 'app.openExternal': 1;
  readonly 'app.openSettings': 1;
  readonly 'app.setLocale': 1;
  readonly 'notifications.register': 1;
  readonly 'notifications.setBadge': 1;
  readonly 'notifications.clear': 1;
};
export const devClient: () => DevClient | undefined;
export function directionOf(tag: string): TextDirection;
export function emit<T extends WebTopic>(topic: T, payload: WebEvents[T]): void;
export function handle<M extends keyof WebModules, F extends keyof WebModules[M] & string>(module: M, method: F, handler: Client<WebModules>[M][F]): void;
export const hasTransport: () => boolean;
export function installShell(next: {
  info: ShellInfo;
  transport: Transport;
}): void;
export const isNative: () => boolean;
export function matchRoute<R extends {
  pattern: string;
}>(routes: readonly R[], path: string): RouteMatch<R> | undefined;
export const native: NativeClient;
export const now: () => number;
export function on<T extends NativeTopic>(topic: T, listener: (payload: NativeEvents[T]) => void): () => void;
export function pickLanguage(locales: string[], preferred: string[], chosen?: string, clock?: string): ShellLanguage | undefined;
export function receive(envelope: Envelope): Promise<ResultEnvelope | undefined>;
export const shell: () => ShellInfo;
export function supports(capability: Capability | (string & {}), version?: number): boolean;
export function translateOptions(options: ScreenOptions, t: Translate): ScreenOptions;

// Not exported, but part of the above
type Translate = (text: string) => string;

// ---- @mnwui/bridge/contract ----

// Part of @mnwui/bridge

// ---- @mnwui/bridge/browser ----

export interface BrowserShellOptions {
  routeFor?: (path: string) => Pick<ManifestRoute, 'presentation' | 'options'> | undefined;
  accessToken?: () => AccessToken | Promise<AccessToken>;
  handlers?: ShellHandlers;
  tabs?: ManifestTab[];
  locales?: Manifest['locales'];
}
export function installBrowserShell({ routeFor, accessToken, tabs, locales, handlers }?: BrowserShellOptions): {
  store: Record<string, Json>;
};

// ---- @mnwui/bridge/testing ----

export type ShellHandlers = {
  [M in keyof NativeModules]?: {
    [F in keyof NativeModules[M]]?: NativeModules[M][F] extends (...args: infer A) => infer R ? (...args: A) => MaybePromise<R> : never;
  };
};
export interface TestShell {
  calls: {
    method: string;
    params: any;
  }[];
  events: {
    topic: string;
    payload: any;
  }[];
  send<T extends NativeTopic>(topic: T, payload: NativeEvents[T]): void;
  request(module: string, method: string, params?: unknown): Promise<ResultEnvelope>;
}
export function installHandlers(handlers: ShellHandlers, info?: Partial<ShellInfo>, onEvent?: (topic: string, payload: unknown) => void): void;
export function installTestShell(handlers?: ShellHandlers, info?: Partial<ShellInfo>): TestShell;
export function resetBridge(): void;

// Not exported, but part of the above
type MaybePromise<T> = T | Promise<T>;

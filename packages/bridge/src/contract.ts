/**
 * Single source of truth for the bridge between React screens and the native shells.
 * `npm run generate` turns this file into Swift, Kotlin and the web capability table.
 *
 * Rules the generator relies on:
 * - every object and every string union is a named, exported type;
 * - a module method takes zero or one parameter object;
 * - `@version n` on a method is its capability version (default 1). Raise it when
 *   the shells need new code to honour the method, and guard web callers with `supports()`.
 */

export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

// ---------------------------------------------------------------------------
// Screens
// ---------------------------------------------------------------------------

export type Presentation = 'push' | 'modal' | 'sheet' | 'tab-root' | 'external';
export type SheetDetent = 'medium' | 'large';
export type BarButtonStyle = 'plain' | 'prominent' | 'destructive';

export interface BarButton {
  id: string;
  title?: string;
  /** SF Symbol name. Android maps the common ones to bundled icons. */
  systemIcon?: string;
  /** Drawable resource name that overrides the mapping on Android. */
  androidIcon?: string;
  accessibilityLabel?: string;
  style?: BarButtonStyle;
  disabled?: boolean;
  /** Opens a native menu instead of sending a press for the button itself. */
  menu?: MenuItem[];
}

export interface MenuItem {
  id: string;
  title: string;
  systemIcon?: string;
  destructive?: boolean;
  disabled?: boolean;
  checked?: boolean;
}

export interface ScreenOptions {
  title?: string;
  largeTitle?: boolean;
  headerShown?: boolean;
  tabBarHidden?: boolean;
  /** Title of the back button on the screen pushed over this one (iOS). */
  backTitle?: string;
  leftButtons?: BarButton[];
  rightButtons?: BarButton[];
  pullToRefresh?: boolean;
  /** Overscroll at the edges. Defaults to the platform behaviour. */
  bounces?: boolean;
  /** `#rrggbb` shown behind the WebView. Defaults to the system background. */
  backgroundColor?: string;
  backgroundColorDark?: string;
  sheetDetents?: SheetDetent[];
  sheetGrabber?: boolean;
}

/** Everything the shell keeps to rebuild a screen after hibernation or a process kill. */
export interface ScreenState {
  scrollY: number;
  /** Values written through `useScreenState`. */
  values: Record<string, Json>;
  /** Form controls keyed by `name` or `id`. */
  fields: Record<string, Json>;
}

export interface RenderParams {
  screenId: string;
  url: string;
  presentation: Presentation;
  /** Present when the screen is being restored. */
  state?: ScreenState;
  /** Shared state at render time, so the first frame needs no round trip. */
  store: Record<string, Json>;
  /** As in `app.network`. Absent when the shell does not know. */
  online?: boolean;
}

/** iOS only: the page's own background, drawn behind the bars too. */
export interface ScreenBackground {
  /** `#rrggbb` */
  color: string;
  dark: boolean;
}

export type FrameSource = 'raf' | 'timeout';

export interface RenderResult {
  url: string;
  receivedAt: number;
  committedAt: number;
  readyAt: number;
  frameVia: FrameSource;
}

// ---------------------------------------------------------------------------
// Web → native calls
// ---------------------------------------------------------------------------

export interface OpenParams {
  url: string;
  /** Overrides the presentation in the route manifest. */
  presentation?: Presentation;
  /** Epoch milliseconds of the tap. Tells the second of two fast taps, and how long the push took. */
  tappedAt?: number;
}

export interface OpenResult {
  /** Absent when the URL opened outside the stack (external browser, tab switch). */
  screenId?: string;
}

export interface ReplaceParams {
  url: string;
}

export interface CloseParams {
  /** Delivered to the opener as `navigation.result`. */
  result?: Json;
}

export interface SwitchTabParams {
  id: string;
}

export interface TabBadgeParams {
  id: string;
  /** Absent removes the badge. */
  text?: string;
}

export interface BackGuardParams {
  enabled: boolean;
}

export interface NavigationModule {
  /** Opens a URL the way the route manifest says. */
  push(params: OpenParams): OpenResult;
  /** Opens a URL modally; `presentation` defaults to `modal` unless the manifest says `sheet`. */
  present(params: OpenParams): OpenResult;
  /**
   * A finger is on a link to this URL. The shell may draw the screen ahead of `push`, for routes with
   * `preload` only, and throws it away when `push` does not follow within a second.
   */
  prepare(params: OpenParams): void;
  /** Swaps the current screen without animation. */
  replace(params: ReplaceParams): OpenResult;
  /** Goes back one screen. Closes the modal when called on its first screen. */
  pop(params: CloseParams): void;
  popToRoot(): void;
  /** Closes the whole modal or sheet the screen is in. */
  dismiss(params: CloseParams): void;
  /** Stores a result that is delivered however the screen ends up closing. */
  setResult(params: CloseParams): void;
  switchTab(params: SwitchTabParams): void;
  /** Shows a short text on the tab, such as an unread count, until it is replaced or the app ends. */
  setTabBadge(params: TabBadgeParams): void;
  /** While enabled, the shell asks `screen.confirmBack` before leaving the screen. */
  setBackGuard(params: BackGuardParams): void;
}

export interface ScreenModule {
  /** Merges over the static options from the route manifest. */
  setOptions(params: ScreenOptions): void;
}

export type AlertButtonStyle = 'default' | 'cancel' | 'destructive';

export interface AlertButton {
  id: string;
  title: string;
  style?: AlertButtonStyle;
}

export interface AlertParams {
  title?: string;
  message?: string;
  buttons: AlertButton[];
}

export interface ChoiceResult {
  /** Absent when dismissed without a choice. */
  id?: string;
}

/** CSS pixels relative to the viewport. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MenuParams {
  title?: string;
  message?: string;
  items: MenuItem[];
  /** The control the menu belongs to. */
  anchor?: Rect;
}

export type DatePickerMode = 'date' | 'time' | 'datetime';

export interface DatePickerParams {
  mode: DatePickerMode;
  title?: string;
  /** Epoch milliseconds. */
  value?: number;
  min?: number;
  max?: number;
}

export interface DatePickerResult {
  /** Epoch milliseconds. Absent when cancelled. */
  value?: number;
}

export type ToastDuration = 'short' | 'long';

export interface ToastParams {
  message: string;
  duration?: ToastDuration;
}

export interface UiModule {
  alert(params: AlertParams): ChoiceResult;
  actionSheet(params: MenuParams): ChoiceResult;
  menu(params: MenuParams): ChoiceResult;
  datePicker(params: DatePickerParams): DatePickerResult;
  toast(params: ToastParams): void;
}

export type ImpactStyle = 'light' | 'medium' | 'heavy' | 'soft' | 'rigid';
export type NotificationFeedback = 'success' | 'warning' | 'error';

export interface ImpactParams {
  style: ImpactStyle;
}

export interface NotificationFeedbackParams {
  type: NotificationFeedback;
}

export interface HapticsModule {
  impact(params: ImpactParams): void;
  selection(): void;
  notification(params: NotificationFeedbackParams): void;
}

export interface AccessTokenParams {
  /** Skip the cached token, for example after a 401. */
  forceRefresh?: boolean;
}

export interface AccessToken {
  /** Absent when logged out. */
  token?: string;
  /** Epoch milliseconds. */
  expiresAt?: number;
}

export interface SessionResult {
  loggedIn: boolean;
}

export interface SessionModule {
  getAccessToken(params: AccessTokenParams): AccessToken;
  /** Runs the login flow the app registered with the shell. */
  login(): SessionResult;
  logout(): void;
}

export interface StoreKeyParams {
  key: string;
}

export interface StoreValue {
  value: Json;
}

export interface StoreSetParams {
  key: string;
  value: Json;
}

export interface QueryHashParams {
  hash: string;
  /** Also look among the data saved on the device. */
  offline?: boolean;
}

/** A cached server response. `data` is JSON text so the shells never parse it. */
export interface QueryEntry {
  hash: string;
  data: string;
  /** Epoch milliseconds. 0 marks saved data that was invalidated: good only while nothing newer can be fetched. */
  updatedAt: number;
  /** Save it on the device, until the user or the web bundle changes. */
  offline?: boolean;
}

export interface QueryLookup {
  entry?: QueryEntry;
}

export interface QueryInvalidateParams {
  /** JSON text of a query key prefix. */
  keyPrefix: string;
}

export interface StoreModule {
  get(params: StoreKeyParams): StoreValue;
  /** `null` removes the key. Every other live screen receives `store.changed`. */
  set(params: StoreSetParams): void;
  getQuery(params: QueryHashParams): QueryLookup;
  /** Other live screens receive `store.queryChanged` and pull the data only if they show it. */
  setQuery(params: QueryEntry): void;
  invalidateQueries(params: QueryInvalidateParams): void;
}

export interface StorageKeyParams {
  key: string;
}

export interface StorageValue {
  value?: string;
}

export interface StorageSetParams {
  key: string;
  value: string;
}

export interface StorageModule {
  get(params: StorageKeyParams): StorageValue;
  set(params: StorageSetParams): void;
  remove(params: StorageKeyParams): void;
}

/** Something the user did that the server has yet to hear of. `data` is JSON text so the shells never parse it. */
export interface PendingWrite {
  id: string;
  /** Which of the app's writes it is. */
  name: string;
  data: string;
  /** Epoch milliseconds. */
  createdAt: number;
  /** Why the server refused it. Such a write waits for the user. */
  error?: string;
}

export interface PendingWrites {
  /** Oldest first. */
  writes: PendingWrite[];
}

export interface NextWrite {
  write?: PendingWrite;
  /** Another screen is sending. */
  busy?: boolean;
}

export type WriteOutcome = 'sent' | 'retry' | 'refused';

export interface WriteOutcomeParams {
  id: string;
  outcome: WriteOutcome;
  /** Why it was refused. */
  error?: string;
}

export interface WriteParams {
  id: string;
}

/**
 * Writes that wait on the device until the server has them. Screens send them, one screen at a time and
 * oldest first. A write can reach the server twice, so the server has to know it by its id.
 */
export interface OutboxModule {
  /** Resolves once the write is safe on the device. */
  add(params: PendingWrite): void;
  list(): PendingWrites;
  /** Hands the oldest write to the calling screen, which then reports what became of it. */
  take(): NextWrite;
  finish(params: WriteOutcomeParams): void;
  /** Puts a refused write back in line. */
  retry(params: WriteParams): void;
  remove(params: WriteParams): void;
}

export interface ShareParams {
  title?: string;
  text?: string;
  url?: string;
}

export interface ShareResult {
  completed: boolean;
}

export type ImageSource = 'camera' | 'library';

export interface PickImageParams {
  source: ImageSource;
  multiple?: boolean;
  /** Longest edge in pixels after resizing. */
  maxSize?: number;
}

export interface PickedImage {
  /** Same-origin URL served by the shell until the app restarts. */
  url: string;
  width: number;
  height: number;
}

export interface PickImageResult {
  images: PickedImage[];
}

export interface Position {
  latitude: number;
  longitude: number;
  /** Metres. */
  accuracy: number;
  timestamp: number;
}

export interface AuthenticateParams {
  reason: string;
}

export interface AuthenticateResult {
  success: boolean;
}

export type PermissionName = 'camera' | 'location' | 'notifications';
export type PermissionStatus = 'granted' | 'denied' | 'undetermined';

export interface PermissionParams {
  name: PermissionName;
}

export interface PermissionResult {
  status: PermissionStatus;
}

export interface DeviceModule {
  share(params: ShareParams): ShareResult;
  pickImage(params: PickImageParams): PickImageResult;
  getPosition(): Position;
  /** Biometrics, falling back to the device passcode. */
  authenticate(params: AuthenticateParams): AuthenticateResult;
  getPermission(params: PermissionParams): PermissionResult;
  requestPermission(params: PermissionParams): PermissionResult;
}

export interface OpenUrlParams {
  url: string;
}

export interface SetLocaleParams {
  /** One of the manifest's `locales`. Absent to follow the device again. */
  locale?: string;
}

export interface AppModule {
  /** In-app browser: SFSafariViewController or Custom Tabs. */
  openExternal(params: OpenUrlParams): void;
  openSettings(): void;
  /** Keeps the language for the next launches and draws every screen again in it. */
  setLocale(params: SetLocaleParams): void;
}

export type PushService = 'apns' | 'fcm';

/** Where a server sends notifications for this device. */
export interface PushRegistration {
  service: PushService;
  /** The device token of APNs in hex, or the Firebase installation ID that FCM takes as `fid`. */
  token: string;
}

export interface BadgeParams {
  /** @int */
  count: number;
}

export interface NotificationsModule {
  /** Asks APNs or FCM for the address of this device. It can change, so call it at every launch. */
  register(): PushRegistration;
  /** The number on the app icon. Android has none: its launchers follow the notifications on display. */
  setBadge(params: BadgeParams): void;
  /** Removes the app's notifications from the notification centre. */
  clear(): void;
}

/** Everything a screen can call on the shell. */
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

// ---------------------------------------------------------------------------
// Native → web calls
// ---------------------------------------------------------------------------

export interface ConfirmBackResult {
  allow: boolean;
}

export interface WebScreenModule {
  render(params: RenderParams): RenderResult;
  captureState(): ScreenState;
  confirmBack(): ConfirmBackResult;
  /** Pull-to-refresh. The native spinner stops when this resolves. */
  refresh(): void;
}

/** Everything the shell can call on a WebView. */
export interface WebModules {
  screen: WebScreenModule;
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

export interface EmptyPayload {}

export interface ButtonPressPayload {
  id: string;
  /** Set when an item of the button's menu was chosen. */
  menuItemId?: string;
}

export interface NavigationResultPayload {
  /** The screen that closed. */
  screenId: string;
  url: string;
  result?: Json;
}

export type AppState = 'active' | 'inactive' | 'background';

export interface AppStatePayload {
  state: AppState;
}

export interface NetworkPayload {
  /** False when the device surely has no connection. True does not promise that a server answers. */
  online: boolean;
}

export interface DeepLinkPayload {
  url: string;
}

export interface NotificationPayload {
  id: string;
  title?: string;
  body?: string;
  /** The `url` in the message's data: the screen a tap opens. */
  url?: string;
  /** The app's own part of the message. FCM only carries strings. */
  data: Record<string, Json>;
}

export interface QueryChangedPayload {
  hash: string;
  updatedAt: number;
}

export interface NativeEvents {
  'screen.appear': EmptyPayload;
  'screen.disappear': EmptyPayload;
  /** The transition finished and assistive technology focus belongs to this screen. */
  'screen.focus': EmptyPayload;
  'screen.blur': EmptyPayload;
  'screen.buttonPress': ButtonPressPayload;
  'navigation.result': NavigationResultPayload;
  'app.state': AppStatePayload;
  'app.memoryWarning': EmptyPayload;
  'app.network': NetworkPayload;
  /** Sent to the visible screen after the shell opened the link. */
  'app.deepLink': DeepLinkPayload;
  /** Sent to the visible screen when a notification arrives while the app is in front. */
  'notifications.received': NotificationPayload;
  /** Sent to the visible screen after a tap on a notification, once the shell opened its `url`. */
  'notifications.opened': NotificationPayload;
  'session.changed': SessionResult;
  'store.changed': StoreSetParams;
  'store.queryChanged': QueryChangedPayload;
  'store.queriesInvalidated': QueryInvalidateParams;
  /** Writes were added, sent, refused or removed, or the screen that was sending is gone. */
  'outbox.changed': EmptyPayload;
}

export interface RuntimeReadyPayload {
  at: number;
  bundleVersion: string;
}

export interface RuntimeErrorPayload {
  /** The class of the error, such as `TypeError`. */
  name?: string;
  message: string;
  stack?: string;
}

export interface MarkPayload {
  name: string;
  at: number;
  data?: Json;
}

export interface PanPayload {
  active: boolean;
}

export interface TypingPayload {
  /** The field is in a bar, and so in sight wherever the page is. */
  inBar: boolean;
  /** The bar is at the bottom of a page that scrolls. The page moves with it when the keyboard does. */
  movesPage: boolean;
}

export interface WebEvents {
  /** React, the SDK and the app's shared chunks are evaluated; the WebView can take a screen. */
  'runtime.ready': RuntimeReadyPayload;
  'runtime.error': RuntimeErrorPayload;
  /** The screen drew its own skeleton while the loader runs; the shell hides its spinner. */
  'screen.fallback': EmptyPayload;
  'screen.background': ScreenBackground;
  'screen.ready': RenderResult;
  /** A component threw after `screen.ready`. The shell shows its error view with a retry button. */
  'screen.failed': RuntimeErrorPayload;
  /** Sent when scrolling or input settles, so a killed process can be restored. */
  'screen.state': ScreenState;
  /** A finger is on something that moves sideways, so swiping there must not go back. iOS only. */
  'screen.pan': PanPayload;
  /** The code of the screen focused a text field, for which the page may not open the keyboard itself. */
  'screen.keyboard': EmptyPayload;
  /** The user goes to a text field. iOS only. */
  'screen.typing': TypingPayload;
  'app.mark': MarkPayload;
  /** The routes as they are now. Only pages of a dev server send it, and only shells that load one listen. */
  'dev.manifest': Manifest;
}

// ---------------------------------------------------------------------------
// Handshake
// ---------------------------------------------------------------------------

export type PlatformName = 'ios' | 'android' | 'browser';

export type TextDirection = 'ltr' | 'rtl';

/** The language the shell picked for the app. It stays the same as long as the page lives. */
export interface ShellLanguage {
  /** One of `locales`. */
  locale: string;
  direction: TextDirection;
  /** `locale` with the region and the clock of the device, for `Intl`. */
  formatLocale: string;
  /** What the bundle is translated into. */
  locales: string[];
  /** The language chosen for this app. Absent while it follows the device. */
  chosen?: string;
}

/** Injected as `window.__MNWUI_SHELL__` before any page script runs. */
export interface ShellInfo {
  platform: PlatformName;
  sdkVersion: string;
  appVersion: string;
  osVersion: string;
  /** Capability versions, for example `ui.datePicker: 1`. */
  capabilities: Record<string, Json>;
  /** Absent when the manifest has no `locales`. */
  language?: ShellLanguage;
}

// ---------------------------------------------------------------------------
// Route manifest (`mnwui.json`)
// ---------------------------------------------------------------------------

export interface ManifestRoute {
  /** `/items/:id`. A last segment of `*` matches the rest of the path. */
  pattern: string;
  presentation: Presentation;
  options?: ScreenOptions;
  /** Evaluate this route's chunk in spare WebViews. */
  preload?: boolean;
  /** Native screen name. Shells that registered it draw the route natively. */
  native?: string;
}

export interface ManifestTab {
  id: string;
  title: string;
  url: string;
  systemIcon?: string;
  selectedSystemIcon?: string;
  androidIcon?: string;
  /** Android: shows the first screen of the tab beside the ones opened from it, where the window is at least 840 dp wide and 480 dp high. */
  split?: boolean;
}

export interface ManifestLocale {
  /** BCP 47, for example `en` or `zh-Hant`. */
  tag: string;
  /** Translations of the titles in the manifest, by the title as it is written there. */
  strings: Record<string, Json>;
}

/** Colours of the native parts, as `#rrggbb`. */
export interface ManifestTheme {
  ios: ThemeIos;
  android: ThemeAndroid;
}

export interface ThemeIos {
  light: ThemeIosColors;
  dark: ThemeIosColors;
}

export interface ThemeIosColors {
  accent: string;
}

export interface ThemeAndroid {
  light: ThemeAndroidColors;
  dark: ThemeAndroidColors;
}

/** Roles of Material 3. */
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

export interface Manifest {
  /** @int */
  version: number;
  bundleVersion: string;
  /** Shells older than this must not load the bundle. */
  minShellVersion: string;
  /** Epoch milliseconds. Shells ignore updates older than the bundle inside the app. */
  builtAt?: number;
  tabs: ManifestTab[];
  routes: ManifestRoute[];
  /** Languages of the bundle. The first one is used when the device has none of them. */
  locales?: ManifestLocale[];
  /** Without it the bars keep the colours of the app. */
  theme?: ManifestTheme;
}

// ---- Updates ----

/** What `mnwui-release` publishes. A shell takes the first release it is eligible for. */
export interface ReleaseFeed {
  releases: SignedRelease[];
}

export interface SignedRelease {
  /** Base64 of the UTF-8 JSON of a `Release`. */
  payload: string;
  /** Base64 of DER ECDSA (P-256, SHA-256) signatures over the decoded payload, one per key. A shell needs the one of its key. */
  signatures: string[];
}

export interface Release {
  /** @int */
  version: number;
  bundleVersion: string;
  minShellVersion: string;
  /** Epoch milliseconds. Only releases newer than the running bundle are installed. */
  createdAt: number;
  /** Share of devices that get the release, 0 to 1. */
  rollout: number;
  files: ReleaseFile[];
}

/** Served as `files/<sha256>` next to the feed, compressed with raw deflate. */
export interface ReleaseFile {
  path: string;
  /** Hash and size of the uncompressed file. */
  sha256: string;
  /** @int */
  size: number;
  /** Smaller downloads for shells that have an earlier version of the file. */
  deltas?: ReleaseDelta[];
}

/** Served as `deltas/<base>-<sha256 of the file>`, compressed with raw deflate. */
export interface ReleaseDelta {
  /** Where the earlier bundle has the file. */
  path: string;
  /** First 16 digits of the SHA-256 of the earlier file. */
  base: string;
}

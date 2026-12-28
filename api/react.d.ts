// The public API of @mnwui/react. Written by `npm run api`; do not edit.

// ---- @mnwui/react ----

export { type AccessToken } from '@mnwui/bridge';
export { type AlertButton } from '@mnwui/bridge';
export { type AlertButtonStyle } from '@mnwui/bridge';
export { type AlertParams } from '@mnwui/bridge';
export interface AppConfig {
  screens: ScreenEntry[];
  bundleVersion?: string;
  wrapper?: (props: {
    children: ReactNode;
  }) => ReactNode;
  browser?: () => Promise<{
    default: ShellHandlers;
  }>;
  writes?: Write[];
  browserAccessToken?: () => AccessToken | Promise<AccessToken>;
}
export { type AppState } from '@mnwui/bridge';
export function Avatar({ name, src, size }: AvatarProps): import("react").JSX.Element;
export interface AvatarProps {
  name: string;
  src?: string;
  size?: number;
}
export function Badge({ count, label }: BadgeProps): import("react").JSX.Element | null;
export interface BadgeProps {
  count?: number;
  label: string;
}
export { type BarButton } from '@mnwui/bridge';
export interface BarButtonOptions extends Omit<BarButton, 'menu'> {
  onPress?: () => void;
  menu?: (NonNullable<BarButton['menu']>[number] & {
    onPress?: () => void;
  })[];
}
export { type BarButtonStyle } from '@mnwui/bridge';
export { BridgeError } from '@mnwui/bridge';
export { type BridgeErrorCode } from '@mnwui/bridge';
export function Button({ variant, destructive, onPress, className, ...rest }: ButtonProps): import("react").JSX.Element;
export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> {
  onPress?: () => void;
  variant?: 'filled' | 'tinted' | 'plain';
  destructive?: boolean;
}
export function Card({ to, onPress, className, ...rest }: CardProps): import("react").JSX.Element;
export interface CardProps extends Omit<HTMLAttributes<HTMLElement>, 'onClick'> {
  to?: string;
  onPress?: () => void;
}
export function Checkbox({ label, ...toggle }: CheckboxProps): import("react").JSX.Element;
export interface CheckboxProps extends Toggle {
  label: string;
}
export function CheckboxRow({ children, subtitle, ...toggle }: CheckboxRowProps): import("react").JSX.Element;
export interface CheckboxRowProps extends Toggle {
  children: ReactNode;
  subtitle?: ReactNode;
}
export function Chip({ children, selected, onPress, onRemove, disabled }: ChipProps): import("react").JSX.Element;
export function ChipGroup({ label, children }: ChipGroupProps): import("react").JSX.Element;
export interface ChipGroupProps {
  label: string;
  children: ReactNode;
}
export interface ChipProps {
  children: ReactNode;
  selected?: boolean;
  onPress?: () => void;
  onRemove?: () => void;
  disabled?: boolean;
}
export { type DatePickerMode } from '@mnwui/bridge';
export { type DatePickerParams } from '@mnwui/bridge';
export interface DynamicScreenOptions extends Omit<ScreenOptions, 'leftButtons' | 'rightButtons'> {
  leftButtons?: BarButtonOptions[];
  rightButtons?: BarButtonOptions[];
  onBack?: () => boolean | Promise<boolean>;
  onRefresh?: () => void | Promise<void>;
}
export function EmptyState({ title, message, icon, action }: EmptyStateProps): import("react").JSX.Element;
export interface EmptyStateProps {
  title: string;
  message?: string;
  icon?: ReactNode;
  action?: ReactNode;
}
export { type ImageSource } from '@mnwui/bridge';
export { type ImpactStyle } from '@mnwui/bridge';
export { type Json } from '@mnwui/bridge';
export function Link({ to, presentation, onClick, onPointerDown, ...rest }: LinkProps): import("react").JSX.Element;
export interface LinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  to: string;
  presentation?: Presentation;
}
export const List: typeof ListRoot & {
  Section: typeof Section;
  Row: typeof Row;
};
export interface ListProps extends HTMLAttributes<HTMLDivElement> {
  plain?: boolean;
}
export interface ListRowProps {
  children: ReactNode;
  subtitle?: ReactNode;
  detail?: ReactNode;
  leading?: ReactNode;
  accessory?: ReactNode;
  to?: string;
  onPress?: () => void;
  destructive?: boolean;
  disabled?: boolean;
  actions?: RowAction[];
}
export interface ListSectionProps {
  header?: ReactNode;
  footer?: ReactNode;
  onMove?: (from: number, to: number) => void;
  children?: ReactNode;
}
export type Loader = (args: LoaderArgs) => unknown;
export interface LoaderArgs {
  url: string;
  params: Record<string, string>;
  query: URLSearchParams;
  restored?: Record<string, Json>;
}
export interface Locale extends ShellLanguage {
  setLocale(locale?: string): Promise<void>;
}
export { type ManifestRoute } from '@mnwui/bridge';
export { type MenuItem } from '@mnwui/bridge';
export interface MenuOptions {
  title?: string;
  message?: string;
  items: MenuItem[];
  anchor?: Element | Rect | null;
}
export type NativeApi = typeof api;
export { type NativeEvents } from '@mnwui/bridge';
export interface Navigation {
  push<T = Json>(url: string, options?: OpenOptions): Promise<T | undefined>;
  present<T = Json>(url: string, options?: OpenOptions): Promise<T | undefined>;
  replace(url: string): Promise<void>;
  pop(result?: Json): Promise<void>;
  popToRoot(): Promise<void>;
  dismiss(result?: Json): Promise<void>;
  setResult(result: Json): Promise<void>;
  switchTab(id: string): Promise<void>;
  setTabBadge(id: string, badge: number | string | null): Promise<void>;
}
export { type NotificationFeedback } from '@mnwui/bridge';
export { type NotificationPayload } from '@mnwui/bridge';
export interface OpenOptions {
  presentation?: Presentation;
}
export { type PermissionName } from '@mnwui/bridge';
export { type PermissionStatus } from '@mnwui/bridge';
export { type PickImageParams } from '@mnwui/bridge';
export { type PickedImage } from '@mnwui/bridge';
export { type PlatformName } from '@mnwui/bridge';
export { type Position } from '@mnwui/bridge';
export { type Presentation } from '@mnwui/bridge';
export function ProgressBar({ value, label }: ProgressBarProps): import("react").JSX.Element;
export interface ProgressBarProps {
  value?: number;
  label: string;
}
export { type PushRegistration } from '@mnwui/bridge';
export { type PushService } from '@mnwui/bridge';
export interface QueryOptions {
  staleTime?: number;
  offline?: boolean;
}
export interface QuerySpec<T = unknown> {
  queryKey: QueryKey;
  queryFn: () => Promise<T>;
  staleTime?: number;
  meta?: {
    offline?: boolean;
  };
}
export function RadioGroup<T extends string>({ value, options, onChange, label, name }: RadioGroupProps<T>): import("react").JSX.Element;
export interface RadioGroupProps<T extends string> {
  value: T | undefined;
  options: {
    value: T;
    label: ReactNode;
    subtitle?: ReactNode;
    disabled?: boolean;
  }[];
  onChange: (value: T) => void;
  label: string;
  name?: string;
}
export { type Rect } from '@mnwui/bridge';
export interface Route {
  screenId: string;
  url: string;
  pattern: string;
  params: Record<string, string>;
  query: URLSearchParams;
}
export interface RowAction {
  title: string;
  onPress: () => void | Promise<unknown>;
  icon?: ReactNode;
  destructive?: boolean;
  color?: string;
}
export interface ScreenDefinition<L extends Loader = Loader> {
  route: string;
  presentation?: Presentation;
  options?: ScreenOptions;
  preload?: boolean;
  native?: string;
  loader?: L;
  component: ComponentType;
  skeleton?: ComponentType;
}
export interface ScreenEntry extends ManifestRoute {
  load(): Promise<{
    default: ScreenDefinition<any>;
  }>;
}
export interface ScreenLifecycle {
  onAppear?: () => void;
  onDisappear?: () => void;
  onFocus?: () => void;
  onBlur?: () => void;
  onAppState?: (state: AppState) => void;
  onMemoryWarning?: () => void;
  onDeepLink?: (url: string) => void;
  onNotification?: (notification: NotificationPayload) => void;
  onNotificationOpen?: (notification: NotificationPayload) => void;
}
export { type ScreenOptions } from '@mnwui/bridge';
export function SearchField({ value, onChange, placeholder, onSubmit, className, ...rest }: SearchFieldProps): import("react").JSX.Element;
export interface SearchFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value' | 'type'> {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  onSubmit?: () => void;
}
export function SegmentedControl<T extends string>({ value, options, onChange, label }: SegmentedControlProps<T>): import("react").JSX.Element;
export interface SegmentedControlProps<T extends string> {
  value: T;
  options: {
    value: T;
    label: string;
  }[];
  onChange: (value: T) => void;
  label: string;
}
export { type ShareParams } from '@mnwui/bridge';
export { type SheetDetent } from '@mnwui/bridge';
export { type ShellHandlers } from '@mnwui/bridge/testing';
export { type ShellInfo } from '@mnwui/bridge';
export { type ShellLanguage } from '@mnwui/bridge';
export function Skeleton({ width, height, circle }: SkeletonProps): import("react").JSX.Element;
export interface SkeletonProps {
  width?: number | string;
  height?: number | string;
  circle?: boolean;
}
export function SkeletonRows({ count, subtitle, leading }: SkeletonRowsProps): import("react").JSX.Element;
export interface SkeletonRowsProps {
  count?: number;
  subtitle?: boolean;
  leading?: number;
}
export function Slider({ value, onChange, onCommit, min, max, step, label, valueText, name, disabled }: SliderProps): import("react").JSX.Element;
export interface SliderProps extends Range {
  onCommit?: (value: number) => void;
  valueText?: string;
  name?: string;
}
export function Spinner({ label, size }: SpinnerProps): import("react").JSX.Element;
export interface SpinnerProps {
  label: string;
  size?: 'small' | 'large';
}
export function Stepper({ value, onChange, min, max, step, label, disabled }: StepperProps): import("react").JSX.Element;
export type StepperProps = Range;
export function Switch({ checked, onChange, label, name, disabled }: SwitchProps): import("react").JSX.Element;
export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  name?: string;
  disabled?: boolean;
}
export function Tag({ tone, children }: TagProps): import("react").JSX.Element;
export interface TagProps {
  tone?: 'neutral' | 'tint' | 'success' | 'warning' | 'destructive';
  children: ReactNode;
}
export function TextField({ label, value, onChange, error, help, multiline, inputRef, placeholder, className, onFocus, ...rest }: TextFieldProps): import("react").JSX.Element;
export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  help?: string;
  multiline?: boolean;
  inputRef?: Ref<HTMLInputElement & HTMLTextAreaElement>;
}
export { type ToastDuration } from '@mnwui/bridge';
export function VirtualRows<T>({ items, keyOf, children, estimate, onEndReached, name }: VirtualRowsProps<T>): import("react").JSX.Element;
export interface VirtualRowsProps<T> {
  items: readonly T[];
  keyOf: (item: T, index: number) => Key;
  children: (item: T, index: number) => ReactNode;
  estimate?: number;
  onEndReached?: () => void;
  name?: string;
}
export interface WaitingWrite<P = any> {
  id: string;
  name: string;
  params: P;
  createdAt: number;
  error?: string;
  retry(): Promise<void>;
  discard(): Promise<void>;
}
export interface Write<P = any> {
  readonly name: string;
  send(params: P): Promise<string>;
}
export interface WriteContext {
  id: string;
  signal: AbortSignal;
}
export interface WriteDefinition<P, R> {
  name: string;
  send: (params: P, context: WriteContext) => Promise<R>;
  onSent?: (result: R, params: P) => unknown;
}
export class WriteRefused extends Error {
  name: string;
}
export function announce(message: string): void;
export const appState: {
  get: <T = Json>(key: string) => T | undefined;
  set(key: string, value: Json): Promise<void>;
  subscribe(key: string, listener: () => void): () => void;
};
export function authFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
export function defineScreen<L extends Loader>(definition: ScreenDefinition<L>): ScreenDefinition<L>;
export function defineWrite<P, R = unknown>(definition: WriteDefinition<P, R>): Write<P>;
export const format: {
  date: (value: Date | number, options?: Intl.DateTimeFormatOptions) => string;
  number: (value: number, options?: Intl.NumberFormatOptions) => string;
  relativeTime: (value: Date | number, now?: Date | number) => string;
};
export function getAccessToken(options?: {
  forceRefresh?: boolean;
}): Promise<string | undefined>;
export function invalidateQueries(keyPrefix: QueryKey): Promise<void>;
export { isNative } from '@mnwui/bridge';
export const mark: (name: string, data?: Json) => void;
export { native } from '@mnwui/bridge';
export function query<T>(key: QueryKey, fn: () => Promise<T>, { offline, ...options }?: QueryOptions): QuerySpec<T>;
export const queryClient: QueryClient;
export { shell } from '@mnwui/bridge';
export function startApp({ screens, bundleVersion, wrapper, writes, browser, browserAccessToken }: AppConfig): Promise<() => void>;
export { supports } from '@mnwui/bridge';
export function useAppState<T>(key: string, initial: T): [
  T,
  (next: T | null | ((previous: T) => T | null)) => Promise<void>
];
export { useInfiniteQuery } from '@tanstack/react-query';
export function useLoaderData<T = any>(): DataOf<T>;
export const useLocale: () => Locale;
export { useMutation } from '@tanstack/react-query';
export const useNative: () => NativeApi;
export function useNativeEvent<T extends keyof NativeEvents>(topic: T, listener: (payload: NativeEvents[T]) => void): void;
export const useNavigation: () => Navigation;
export const useOnline: () => boolean;
export { useQuery } from '@tanstack/react-query';
export function useRoute<P extends Record<string, string> = Record<string, string>>(): Route & {
  params: P;
};
export function useScreenLifecycle(callbacks: ScreenLifecycle): void;
export function useScreenOptions(options: DynamicScreenOptions): void;
export function useScreenResult<T = Json>(listener: (result: T | undefined, url: string) => void): void;
export function useScreenState<T>(key: string, initial: T): [
  T,
  (next: T | ((previous: T) => T)) => void
];
export function useWaitingWrites(): WaitingWrite[];
export function useWaitingWrites<P>(write: Write<P>): WaitingWrite<P>[];

// Not exported, but part of the above
type DataOf<T> = T extends (...args: any[]) => infer R ? Resolved<Awaited<R>> : T;
type Field<T> = T extends QuerySpec<infer D> ? D : T;
function ListRoot({ plain, className, children, ...rest }: ListProps): import("react").JSX.Element;
interface Range {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  label: string;
  disabled?: boolean;
}
type Resolved<T> = T extends QuerySpec<infer D> ? D : T extends object ? {
  [K in keyof T]: Field<T[K]>;
} : T;
function Row({ children, subtitle, detail, leading, accessory, to, onPress, destructive, disabled, actions }: ListRowProps): import("react").JSX.Element;
function Section({ header, footer, onMove, children }: ListSectionProps): import("react").JSX.Element;
interface Toggle {
  checked: boolean;
  onChange: (checked: boolean) => void;
  indeterminate?: boolean;
  name?: string;
  disabled?: boolean;
}
const api: {
  alert: (params: Omit<AlertParams, 'buttons'> & {
    buttons?: AlertParams['buttons'];
  }) => Promise<string | undefined>;
  actionSheet: ({ anchor, ...params }: MenuOptions) => Promise<string | undefined>;
  menu: ({ anchor, ...params }: MenuOptions) => Promise<string | undefined>;
  datePicker: ({ value, min, max, ...params }: Omit<DatePickerParams, 'value' | 'min' | 'max'> & {
    value?: Date;
    min?: Date;
    max?: Date;
  }) => Promise<Date | undefined>;
  toast: (message: string, duration?: ToastDuration) => Promise<void>;
  haptics: {
    impact: (style?: ImpactStyle) => Promise<void>;
    selection: () => Promise<void>;
    notification: (type: NotificationFeedback) => Promise<void>;
  };
  share: (params: ShareParams) => Promise<boolean>;
  pickImage: (params: PickImageParams) => Promise<import("@mnwui/bridge").PickedImage[]>;
  getPosition: () => Promise<import("@mnwui/bridge").Position>;
  authenticate: (reason: string) => Promise<boolean>;
  getPermission: (name: PermissionName) => Promise<import("@mnwui/bridge").PermissionStatus>;
  requestPermission: (name: PermissionName) => Promise<import("@mnwui/bridge").PermissionStatus>;
  notifications: {
    register: () => Promise<import("@mnwui/bridge").PushRegistration>;
    setBadge: (count: number) => Promise<void>;
    clear: () => Promise<void>;
  };
  storage: {
    get: (key: string) => Promise<string | undefined>;
    set: (key: string, value: string) => Promise<void>;
    remove: (key: string) => Promise<void>;
  };
  login: () => Promise<boolean>;
  logout: () => Promise<void>;
  openExternal: (url: string) => Promise<void>;
  openSettings: () => Promise<void>;
};

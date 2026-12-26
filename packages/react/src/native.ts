import { native, supports, type AlertParams, type ImpactStyle, type MenuItem, type NotificationFeedback, type PermissionName, type PickImageParams, type Rect, type ShareParams, type ToastDuration, type DatePickerParams } from '@mnwui/bridge';

export interface MenuOptions {
  title?: string;
  message?: string;
  items: MenuItem[];
  /** The element the menu grows from. */
  anchor?: Element | Rect | null;
}

const rectOf = (anchor: MenuOptions['anchor']): Rect | undefined => {
  if (!anchor) return undefined;
  if (!(anchor instanceof Element)) return anchor;
  const { x, y, width, height } = anchor.getBoundingClientRect();
  return { x, y, width, height };
};

const api = {
  supports,
  /** Resolves with the id of the pressed button. */
  alert: async (params: Omit<AlertParams, 'buttons'> & { buttons?: AlertParams['buttons'] }) =>
    (await native.ui.alert({ buttons: [{ id: 'ok', title: 'OK' }], ...params })).id,
  /** Resolves with the chosen item's id, or undefined when dismissed. */
  actionSheet: async ({ anchor, ...params }: MenuOptions) => (await native.ui.actionSheet({ ...params, anchor: rectOf(anchor) })).id,
  menu: async ({ anchor, ...params }: MenuOptions) => (await native.ui.menu({ ...params, anchor: rectOf(anchor) })).id,
  /** Resolves with the chosen date, or undefined when cancelled. */
  datePicker: async ({ value, min, max, ...params }: Omit<DatePickerParams, 'value' | 'min' | 'max'> & { value?: Date; min?: Date; max?: Date }) => {
    const result = await native.ui.datePicker({ ...params, value: value?.getTime(), min: min?.getTime(), max: max?.getTime() });
    return result.value === undefined ? undefined : new Date(result.value);
  },
  toast: (message: string, duration?: ToastDuration) => native.ui.toast({ message, duration }),
  haptics: {
    impact: (style: ImpactStyle = 'medium') => native.haptics.impact({ style }),
    selection: () => native.haptics.selection(),
    notification: (type: NotificationFeedback) => native.haptics.notification({ type }),
  },
  share: async (params: ShareParams) => (await native.device.share(params)).completed,
  pickImage: async (params: PickImageParams) => (await native.device.pickImage(params)).images,
  getPosition: () => native.device.getPosition(),
  authenticate: async (reason: string) => (await native.device.authenticate({ reason })).success,
  getPermission: async (name: PermissionName) => (await native.device.getPermission({ name })).status,
  requestPermission: async (name: PermissionName) => (await native.device.requestPermission({ name })).status,
  notifications: {
    /** The address a server sends notifications to. It can change, so ask at every launch. Showing them needs the `notifications` permission. */
    register: () => native.notifications.register(),
    /** The number on the app icon; 0 removes it. Android draws its own and ignores this. */
    setBadge: (count: number) => native.notifications.setBadge({ count }),
    /** Removes the app's notifications from the notification centre. */
    clear: () => native.notifications.clear(),
  },
  /** Encrypted storage backed by Keychain or Keystore. */
  storage: {
    get: async (key: string) => (await native.storage.get({ key })).value ?? undefined,
    set: (key: string, value: string) => native.storage.set({ key, value }),
    remove: (key: string) => native.storage.remove({ key }),
  },
  login: async () => (await native.session.login()).loggedIn,
  logout: () => native.session.logout(),
  openExternal: (url: string) => native.app.openExternal({ url }),
  openSettings: () => native.app.openSettings(),
};

export type NativeApi = typeof api;

/** Native UI and device features. */
export const useNative = (): NativeApi => api;

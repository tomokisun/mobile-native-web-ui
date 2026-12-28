export type ContactField = 'phone' | 'email';

export interface PickContactParams {
  field: ContactField;
}

export interface PickedContact {
  name: string;
  /** The phone number or email address the user chose. */
  value: string;
}

export interface PickContactResult {
  /** Absent when cancelled. */
  contact?: PickedContact;
}

export interface ContactsModule {
  /** The app only sees what the user chose, so it needs no permission. */
  pick(params: PickContactParams): PickContactResult;
}

export interface CalendarEvent {
  title: string;
  /** Epoch milliseconds. */
  start: number;
  /** Epoch milliseconds. An hour after `start` when left out. */
  end?: number;
  allDay?: boolean;
  location?: string;
  notes?: string;
}

export interface AddEventResult {
  /** Absent on Android, which does not tell. */
  saved?: boolean;
}

export interface CalendarModule {
  /** Opens the system's editor with the event filled in. The user saves it, so the app needs no permission. */
  addEvent(params: CalendarEvent): AddEventResult;
}

declare module '@mnwui/bridge' {
  interface NativeModules {
    contacts: ContactsModule;
    calendar: CalendarModule;
  }
}

// The public API of @mnwui/extras. Written by `npm run api`; do not edit.

// ---- @mnwui/extras/device ----

export interface ClipboardModule {
  read(): ClipboardText;
  write(params: ClipboardText): void;
}
export interface ClipboardText {
  text?: string;
}
export interface DisplayModule {
  keepAwake(params: KeepAwakeParams): void;
}
export type FileContent = string | Blob | {
  url: string;
};
export interface FileResult {
  completed: boolean;
}
export interface FileSource {
  name: string;
  type: string;
  url?: string;
  data?: string;
}
export interface FilesModule {
  pick(params: PickFilesParams): PickFilesResult;
  save(params: FileSource): FileResult;
  share(params: FileSource): FileResult;
}
export interface KeepAwakeParams {
  enabled: boolean;
}
export interface PickFilesParams {
  types?: string[];
  multiple?: boolean;
}
export interface PickFilesResult {
  files: PickedFile[];
}
export interface PickedFile {
  url: string;
  name: string;
  type: string;
  size: number;
}
export const clipboard: {
  read: () => Promise<string | undefined>;
  write: (text: string) => Promise<void>;
};
export const pickFiles: (params?: PickFilesParams) => Promise<PickedFile[]>;
export const saveFile: (name: string, content: FileContent) => Promise<boolean>;
export const shareFile: (name: string, content: FileContent) => Promise<boolean>;
export function useKeepAwake(enabled?: boolean): void;

// ---- @mnwui/extras/scanner ----

export type CodeFormat = 'qr' | 'aztec' | 'data-matrix' | 'pdf-417' | 'ean-13' | 'ean-8' | 'upc-e' | 'code-128' | 'code-39' | 'itf';
export interface ScanCodeParams {
  formats?: CodeFormat[];
}
export interface ScanCodeResult {
  code?: ScannedCode;
}
export interface ScannedCode {
  text: string;
  format?: CodeFormat;
}
export interface ScannerModule {
  scan(params: ScanCodeParams): ScanCodeResult;
}
export const scanCode: (formats?: CodeFormat[]) => Promise<ScannedCode | undefined>;

// ---- @mnwui/extras/organizer ----

export interface AddEventResult {
  saved?: boolean;
}
export interface CalendarEvent {
  title: string;
  start: number;
  end?: number;
  allDay?: boolean;
  location?: string;
  notes?: string;
}
export interface CalendarModule {
  addEvent(params: CalendarEvent): AddEventResult;
}
export type ContactField = 'phone' | 'email';
export interface ContactsModule {
  pick(params: PickContactParams): PickContactResult;
}
export interface NewEvent extends Omit<CalendarEvent, 'start' | 'end'> {
  start: Date;
  end?: Date;
}
export interface PickContactParams {
  field: ContactField;
}
export interface PickContactResult {
  contact?: PickedContact;
}
export interface PickedContact {
  name: string;
  value: string;
}
export const addCalendarEvent: ({ start, end, ...event }: NewEvent) => Promise<boolean | undefined>;
export const pickContact: (field: ContactField) => Promise<PickedContact | undefined>;

// ---- @mnwui/extras/browser ----

declare const _default: {
  clipboard: {
    read: () => Promise<{
      text: string;
    }>;
    write: ({ text }: import("./device.contract.ts").ClipboardText) => Promise<void>;
  };
  files: {
    pick: ({ types, multiple }: import("./device.contract.ts").PickFilesParams) => Promise<import("./device.contract.ts").PickFilesResult>;
    save: typeof download;
    share: typeof download;
  };
  display: {
    keepAwake: ({ enabled }: import("./device.contract.ts").KeepAwakeParams) => Promise<void>;
  };
  scanner: {
    scan: () => {
      code: {
        text: string;
        format: "qr";
      };
    } | {
      code?: undefined;
    };
  };
  contacts: {
    pick: ({ field }: import("./organizer.contract.ts").PickContactParams) => {
      contact: {
        name: string;
        value: string;
      };
    } | {
      contact?: undefined;
    };
  };
  calendar: {
    addEvent: ({ title, start }: import("./organizer.contract.ts").CalendarEvent) => {
      saved: boolean;
    };
  };
};

// Not exported, but part of the above
function download({ name, type, url, data }: FileSource): {
  completed: boolean;
};

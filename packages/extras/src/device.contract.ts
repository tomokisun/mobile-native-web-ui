export interface ClipboardText {
  /** Absent when the clipboard holds no text. */
  text?: string;
}

export interface ClipboardModule {
  /** iOS asks the user first when the text comes from another app. */
  read(): ClipboardText;
  write(params: ClipboardText): void;
}

export interface PickFilesParams {
  /** MIME types such as `application/pdf` or `image/*`. Any file when left out. */
  types?: string[];
  multiple?: boolean;
}

export interface PickedFile {
  /** Same-origin URL served by the shell until the app restarts. */
  url: string;
  name: string;
  type: string;
  /** Bytes. */
  size: number;
}

export interface PickFilesResult {
  files: PickedFile[];
}

/** Holds either `url` or `data`. */
export interface FileSource {
  name: string;
  /** MIME type. */
  type: string;
  /** A URL from the shell, such as one of a picked file. */
  url?: string;
  /** Base64. */
  data?: string;
}

export interface FileResult {
  /** False when the user cancelled. */
  completed: boolean;
}

export interface FilesModule {
  pick(params: PickFilesParams): PickFilesResult;
  /** The user chooses where the file goes. */
  save(params: FileSource): FileResult;
  /** Opens the share sheet. Android does not tell whether something was shared, so it counts as completed. */
  share(params: FileSource): FileResult;
}

export interface KeepAwakeParams {
  enabled: boolean;
}

export interface DisplayModule {
  /** Keeps the display on for as long as the calling screen is in view. */
  keepAwake(params: KeepAwakeParams): void;
}

declare module '@mnwui/bridge' {
  interface NativeModules {
    clipboard: ClipboardModule;
    files: FilesModule;
    display: DisplayModule;
  }
}

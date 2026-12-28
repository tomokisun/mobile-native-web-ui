export type CodeFormat = 'qr' | 'aztec' | 'data-matrix' | 'pdf-417' | 'ean-13' | 'ean-8' | 'upc-e' | 'code-128' | 'code-39' | 'itf';

export interface ScanCodeParams {
  /** Every format when left out. */
  formats?: CodeFormat[];
}

export interface ScannedCode {
  text: string;
  /** Absent when the platform read a format that is not listed here. */
  format?: CodeFormat;
}

export interface ScanCodeResult {
  /** Absent when cancelled. */
  code?: ScannedCode;
}

export interface ScannerModule {
  /** Opens a camera view that closes on the first code. */
  scan(params: ScanCodeParams): ScanCodeResult;
}

declare module '@mnwui/bridge' {
  interface NativeModules {
    scanner: ScannerModule;
  }
}

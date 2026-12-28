import { native } from '@mnwui/bridge';
import type { CodeFormat, ScannedCode } from './scanner.contract.ts';

export type * from './scanner.contract.ts';

/** Reads one QR code or barcode with the camera. Resolves with undefined when cancelled. */
export const scanCode = async (formats?: CodeFormat[]): Promise<ScannedCode | undefined> =>
  (await native.scanner.scan({ formats })).code ?? undefined;

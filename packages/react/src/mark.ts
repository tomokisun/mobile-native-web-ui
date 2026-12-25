import { emit, now, type Json } from '@mnwui/bridge';

/** Records a named point in time in the shell's metrics. */
export const mark = (name: string, data?: Json): void => emit('app.mark', { name, at: now(), data });

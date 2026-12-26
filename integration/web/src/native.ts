/** A module of the test hosts themselves, to check what an app adds on top of the SDK. */
export interface TickParams {
  /** @int */
  times: number;
}

export interface Tick {
  /** @int */
  index: number;
  screenUrl: string;
}

export interface NoteParams {
  name: string;
}

export interface Note {
  /** Same-origin URL served by the shell. */
  url: string;
  text: string;
}

export interface ProbeModule {
  /** Sends `probe.tick` to the screen that asked. */
  tick(params: TickParams): Tick;
  /** Writes a file the page can load, and reads it back by its URL. */
  note(params: NoteParams): Note;
  /** Shows a native controller and answers when it closes. */
  ask(): Note;
  fail(): void;
}

declare module '@mnwui/bridge' {
  interface NativeModules {
    probe: ProbeModule;
  }
  interface NativeEvents {
    'probe.tick': Tick;
  }
}

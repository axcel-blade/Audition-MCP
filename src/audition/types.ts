/** Everything the server may ask Audition to do. `audition-scripts/bridge.jsx` runs these and nothing else. */
export interface Operations {
  status: { args: Empty; result: { version: string; build: string; documents: number } };
  list: { args: Empty; result: DocumentSummary[] };
  describe: { args: Id; result: DocumentDetails };
  open: { args: { path: string }; result: DocumentSummary };
  activate: { args: Id; result: DocumentSummary };
  save: { args: Id & { path: string | null; format: ExportFormat | null }; result: Empty };
  export_wave: {
    args: Id & { path: string; format: ExportFormat; sampleRate: number | null; bitDepth: number | null; channels: number | null; metadata: boolean };
    result: Empty;
  };
  close: { args: Id; result: Empty };
  edit_wave: { args: Id & { command: WaveEdit; start: number; end: number | null }; result: Empty };
  favorite: { args: Id & { name: string; start: number | null; end: number | null }; result: Empty };
  history: { args: Id & { redo: boolean }; result: Empty };
  add_marker: { args: Id & { name: string; start: number; duration: number; description: string }; result: Empty };
  delete_markers: { args: Id; result: Empty };
  transport: { args: Id & { action: "play" | "stop" | "locate"; position: number | null }; result: Empty };
  transport_state: { args: Empty; result: { playing: boolean } };
  /** Returns the documents that were open before; the new file appears later. */
  mixdown: { args: Id; result: DocumentSummary[] };
  add_track: { args: Id & { name: string; type: "clip" | "bus"; channels: number }; result: Track };
  update_track: { args: Id & { trackId: number; name: string | null; mute: boolean | null; solo: boolean | null }; result: Track };
  remove_track: { args: Id & { trackId: number }; result: Empty };
  add_clip: { args: Id & { trackId: number; sourceId: string; start: number }; result: Clip };
  move_clip: { args: Id & { clipId: string; start: number }; result: Clip };
  split_clip: { args: Id & { clipId: string; at: number }; result: Track };
  trim_clip: { args: Id & { clipId: string; start: number | null; end: number | null }; result: Clip };
  remove_clip: { args: Id & { clipId: string }; result: Empty };
}

type Empty = Record<string, never>;
interface Id {
  id: string;
}

export type Operation = keyof Operations;
export type WaveEdit = "delete" | "crop" | "silence" | "reverse" | "invert" | "copy_to_new";
export type ExportFormat = "wav" | "mp3" | "flac" | "aif" | "ogg" | "aac";

/** Times are in seconds. */
export interface DocumentSummary {
  id: string;
  name: string;
  type: "waveform" | "multitrack" | "other";
  path: string | null;
  unsavedChanges: boolean;
  active?: boolean;
  sampleRate?: number;
  duration?: number;
  busy?: boolean;
  progress?: number;
}

export interface Marker {
  name: string;
  start: number;
  duration: number;
  type: string;
  description: string;
}

export interface Clip {
  id: string;
  name: string;
  start: number;
  duration: number;
  sourceId: string | null;
}

export interface Track {
  id: number;
  name: string;
  type: "clip" | "bus" | "mix" | "unknown";
  mute?: boolean;
  solo?: boolean;
  clips?: Clip[];
}

export interface DocumentDetails extends DocumentSummary {
  playhead?: number;
  markers?: Marker[];
  format?: { file: string | null; bitDepth: number; channels: number };
  tracks?: Track[];
}

/** One way to reach Audition. */
export interface AuditionAdapter {
  readonly source: "audition" | "mock";
  run<O extends Operation>(op: O, args: Operations[O]["args"], timeoutMs: number): Promise<Operations[O]["result"]>;
}

import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, extname } from "node:path";
import { ToolError } from "../utils/errors.js";
import type { AuditionAdapter, Clip, DocumentDetails, DocumentSummary, Operation, Operations, Track } from "./types.js";

type Handlers = { [O in Operation]: (args: Operations[O]["args"]) => Operations[O]["result"] };

const RATE = 48_000;
const LENGTH = 10;

/** One second of silence as 16-bit stereo, so exported files are real WAV files. */
function silentWav(): Buffer {
  const data = RATE * 4;
  const wav = Buffer.alloc(44 + data);
  wav.write("RIFF", 0, "latin1");
  wav.writeUInt32LE(36 + data, 4);
  wav.write("WAVEfmt ", 8, "latin1");
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(2, 22);
  wav.writeUInt32LE(RATE, 24);
  wav.writeUInt32LE(RATE * 4, 28);
  wav.writeUInt16LE(4, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36, "latin1");
  wav.writeUInt32LE(data, 40);
  return wav;
}

/** In-memory stand-in for Audition, for automated tests. Every file is 10 seconds long. */
export class MockAdapter implements AuditionAdapter {
  readonly source = "mock";
  private readonly documents = new Map<string, DocumentDetails>();
  private readonly undoStack = new Map<string, DocumentDetails[]>();
  private activeId: string | undefined;
  private playing = false;
  private nextTrack = 10_001;

  private readonly handlers: Handlers = {
    status: () => ({ version: "0.0.0-mock", build: "0", documents: this.documents.size }),
    list: () => [...this.documents.values()].map((d) => this.summary(d)),
    describe: ({ id }) => structuredClone({ ...this.find(id), active: this.activeId === id }),
    open: ({ path }) => this.summary(this.create(path)),
    activate: ({ id }) => this.summary(this.focus(id)),
    save: ({ id, path }) => {
      const doc = this.find(id);
      if (path) Object.assign(doc, { path, name: basename(path, extname(path)) });
      if (!doc.path) throw new ToolError("NO_PATH", "This document has never been saved. Pass a path.");
      writeFileSync(doc.path, doc.type === "waveform" ? silentWav() : "<sesx/>");
      doc.unsavedChanges = false;
      return {};
    },
    export_wave: ({ id, path }) => {
      this.find(id, "waveform");
      writeFileSync(path, silentWav());
      return {};
    },
    close: ({ id }) => {
      this.find(id);
      this.documents.delete(id);
      return {};
    },
    edit_wave: ({ id, command, start, end }) => {
      const doc = this.focus(id, "waveform");
      const length = doc.duration!;
      const to = end ?? length;
      if (start >= to || to > length + 0.001) throw new ToolError("VALIDATION_ERROR", `The range must lie inside the audio, which is ${length} s long.`);
      if (command === "copy_to_new") {
        const copy = this.create(null);
        copy.duration = to - start;
        return {};
      }
      this.change(doc);
      if (command === "delete") doc.duration = length - (to - start);
      if (command === "crop") doc.duration = to - start;
      return {};
    },
    favorite: ({ id }) => {
      this.change(this.focus(id, "waveform"));
      return {};
    },
    history: ({ id, redo }) => {
      this.focus(id);
      const previous = redo ? undefined : this.undoStack.get(id)?.pop();
      if (!previous) throw new ToolError("COMMAND_UNAVAILABLE", `Audition does not allow the command ${redo ? "Edit.Redo" : "Edit.Undo"} now.`);
      this.documents.set(id, previous);
      return {};
    },
    add_marker: ({ id, ...marker }) => {
      const doc = this.find(id);
      this.change(doc);
      doc.markers!.push({ ...marker, type: "cue" });
      return {};
    },
    delete_markers: ({ id }) => {
      const doc = this.focus(id);
      this.change(doc);
      doc.markers = [];
      return {};
    },
    transport: ({ id, action, position }) => {
      const doc = this.focus(id);
      if (position !== null) doc.playhead = position;
      if (action !== "locate") this.playing = action === "play";
      return {};
    },
    transport_state: () => ({ playing: this.playing }),
    mixdown: ({ id }) => {
      this.focus(id, "multitrack");
      const before = this.handlers.list({});
      this.create(null);
      return before;
    },
    add_track: ({ id, name, type }) => {
      const doc = this.find(id, "multitrack");
      this.change(doc);
      const track: Track = { id: this.nextTrack++, name, type, mute: false, solo: false, ...(type === "clip" ? { clips: [] } : {}) };
      doc.tracks!.splice(-1, 0, track);
      return structuredClone(track);
    },
    update_track: ({ id, trackId, name, mute, solo }) => {
      const doc = this.find(id, "multitrack");
      const track = this.track(doc, trackId);
      this.change(doc);
      Object.assign(track, name === null ? {} : { name }, mute === null ? {} : { mute }, solo === null ? {} : { solo });
      return structuredClone(track);
    },
    remove_track: ({ id, trackId }) => {
      const doc = this.find(id, "multitrack");
      const track = this.track(doc, trackId);
      this.change(doc);
      doc.tracks = doc.tracks!.filter((t) => t !== track);
      return {};
    },
    add_clip: ({ id, trackId, sourceId, start }) => {
      const doc = this.find(id, "multitrack");
      const source = this.find(sourceId, "waveform");
      const track = this.track(doc, trackId);
      if (!track.clips) throw new ToolError("VALIDATION_ERROR", "Clips go on clip tracks only.");
      this.change(doc);
      const clip: Clip = { id: randomUUID(), name: source.name, start, duration: source.duration!, sourceId };
      track.clips.push(clip);
      return { ...clip };
    },
    move_clip: ({ id, clipId, start }) => {
      const { doc, clip } = this.clip(id, clipId);
      this.change(doc);
      clip.start = start;
      return { ...clip };
    },
    split_clip: ({ id, clipId, at }) => {
      this.focus(id);
      const { doc, track, clip } = this.clip(id, clipId);
      if (at <= clip.start || at >= clip.start + clip.duration) throw new ToolError("VALIDATION_ERROR", "The split must lie inside the clip.");
      this.change(doc);
      track.clips!.push({ ...clip, id: randomUUID(), start: at, duration: clip.start + clip.duration - at });
      clip.duration = at - clip.start;
      return structuredClone(track);
    },
    trim_clip: ({ id, clipId, start, end }) => {
      this.focus(id);
      const { doc, clip } = this.clip(id, clipId);
      const [from, to] = [start ?? clip.start, end ?? clip.start + clip.duration];
      if (from < clip.start || to > clip.start + clip.duration || from >= to) throw new ToolError("VALIDATION_ERROR", "A trim can only shorten the clip.");
      this.change(doc);
      Object.assign(clip, { start: from, duration: to - from });
      return { ...clip };
    },
    remove_clip: ({ id, clipId }) => {
      const { doc, track, clip } = this.clip(id, clipId);
      this.change(doc);
      track.clips = track.clips!.filter((c) => c !== clip);
      return {};
    },
  };

  async run<O extends Operation>(op: O, args: Operations[O]["args"]): Promise<Operations[O]["result"]> {
    return this.handlers[op](args);
  }

  private create(path: string | null): DocumentDetails {
    const session = path?.toLowerCase().endsWith(".sesx") ?? false;
    const doc: DocumentDetails = {
      id: randomUUID(),
      name: path ? basename(path, extname(path)) : "Untitled",
      type: session ? "multitrack" : "waveform",
      path,
      unsavedChanges: path === null,
      sampleRate: RATE,
      duration: LENGTH,
      busy: false,
      playhead: 0,
      markers: [],
    };
    if (session) doc.tracks = this.readTracks(path!);
    else doc.format = { file: "Wave PCM", bitDepth: 16, channels: 2 };
    this.documents.set(doc.id, doc);
    this.activeId = doc.id;
    return doc;
  }

  /** Reads just enough of a session file to list its tracks and clips. */
  private readTracks(path: string): Track[] {
    const xml = existsSync(path) ? readFileSync(path, "utf8") : "";
    const attribute = (tag: string, name: string) => new RegExp(` ${name}="([^"]*)"`).exec(tag)?.[1] ?? "";
    const tracks: Track[] = [...xml.matchAll(/<audioTrack[\s\S]*?<\/audioTrack>/g)].map(([track]) => ({
      id: this.nextTrack++,
      name: /<name>([^<]*)<\/name>/.exec(track)?.[1] ?? "",
      type: "clip",
      mute: / name="mute" parameterValue="1"/.test(track),
      solo: attribute(track, "solo") === "true",
      clips: [...track.matchAll(/<audioClip [^>]*>/g)].map(([clip]) => {
        const start = Number(attribute(clip, "startPoint")) / RATE;
        return { id: randomUUID(), name: attribute(clip, "name"), start, duration: Number(attribute(clip, "endPoint")) / RATE - start, sourceId: null };
      }),
    }));
    return [...tracks, { id: 10_000, name: "Mix", type: "mix" }];
  }

  private summary({ id, name, type, path, unsavedChanges, sampleRate, duration, busy }: DocumentDetails): DocumentSummary {
    return { id, name, type, path, unsavedChanges, active: this.activeId === id, sampleRate, duration, busy };
  }

  private find(id: string, type?: DocumentDetails["type"]): DocumentDetails {
    const doc = this.documents.get(id);
    if (!doc) throw new ToolError("NOT_FOUND", `No open document has the id "${id}". Use list_documents.`);
    if (type && doc.type !== type) throw new ToolError("WRONG_DOCUMENT_TYPE", `This needs a ${type} document. "${doc.name}" is not one.`);
    return doc;
  }

  /** Like Audition: the first call only switches to the document. */
  private focus(id: string, type?: DocumentDetails["type"]): DocumentDetails {
    const doc = this.find(id, type);
    if (this.activeId !== id) {
      this.activeId = id;
      throw new ToolError("RETRY", `Audition did not switch to "${doc.name}".`);
    }
    return doc;
  }

  /** Call before a change: keeps the state for undo. */
  private change(doc: DocumentDetails): void {
    const stack = this.undoStack.get(doc.id) ?? [];
    stack.push(structuredClone(doc));
    this.undoStack.set(doc.id, stack);
    doc.unsavedChanges = true;
  }

  private track(doc: DocumentDetails, trackId: number): Track {
    const track = doc.tracks?.find((t) => t.id === trackId);
    if (!track) throw new ToolError("NOT_FOUND", `The session has no track with the id ${trackId}. Use get_document.`);
    return track;
  }

  private clip(id: string, clipId: string): { doc: DocumentDetails; track: Track; clip: Clip } {
    const doc = this.find(id, "multitrack");
    for (const track of doc.tracks ?? []) {
      const clip = track.clips?.find((c) => c.id === clipId);
      if (clip) return { doc, track, clip };
    }
    throw new ToolError("NOT_FOUND", `The session has no clip with the id "${clipId}". Use get_document.`);
  }
}

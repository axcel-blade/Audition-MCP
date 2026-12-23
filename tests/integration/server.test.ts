import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { call, connect } from "../helpers/client.js";
import { tone, writeWav } from "../helpers/wav.js";

describe("server", () => {
  let client: Client;
  let dir: string;

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), "audition-mcp-"));
    client = await connect({ ALLOWED_PATHS: dir });
    writeWav(join(dir, "voice.wav"), 0.1, tone(440, 0.5));
  });
  afterEach(async () => {
    await client.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const open = async () => (await call(client, "open_file", { path: "voice.wav" })).data.id as string;

  it("copies the sound of a video to a new document and closes the video", async () => {
    writeWav(join(dir, "clip.mp4"), 0.1, tone(440, 0.5));
    const sound = (await call(client, "open_file", { path: "clip.mp4" })).data;
    expect(sound.path).toBeNull();
    const open = (await call(client, "list_documents", {})).data as { id: string }[];
    expect(open.map((d) => d.id)).toEqual([sound.id]);
  });

  it("describes and annotates every tool", async () => {
    const { tools } = await client.listTools();
    expect(tools).toHaveLength(22);
    for (const tool of tools) {
      expect(tool.description, tool.name).toBeTruthy();
      expect(tool.annotations?.readOnlyHint, tool.name).toBeTypeOf("boolean");
    }
  });

  it("opens, edits, undoes, exports and saves audio", async () => {
    const id = await open();
    expect((await call(client, "edit_audio", { id, action: "delete", start: 1, end: 3 })).data.duration).toBe(8);
    expect((await call(client, "undo", { id })).data.duration).toBe(10);
    expect((await call(client, "undo", { id })).error?.code).toBe("COMMAND_UNAVAILABLE");
    expect((await call(client, "edit_audio", { id, action: "crop", start: 5, end: 50 })).error?.code).toBe("VALIDATION_ERROR");
    expect((await call(client, "edit_audio", { id, action: "copy_to_new", start: 1, end: 2 })).data).toMatchObject({ duration: 1, path: null });

    expect((await call(client, "export_audio", { id, path: "out/copy.mp3" })).ok).toBe(true);
    expect(existsSync(join(dir, "out", "copy.mp3"))).toBe(true);
    expect((await call(client, "export_audio", { id, path: "out/copy.mp3" })).error?.code).toBe("FILE_EXISTS");
    expect((await call(client, "export_audio", { id, path: "copy.exe" })).error?.code).toBe("VALIDATION_ERROR");

    expect((await call(client, "save_document", { id })).error?.code).toBe("FILE_EXISTS");
    expect((await call(client, "save_document", { id, overwrite: true })).data.unsavedChanges).toBe(false);
  });

  it("asks before it discards unsaved work", async () => {
    const id = await open();
    await call(client, "add_markers", { id, markers: [{ name: "Intro", start: 1 }] });
    expect((await call(client, "delete_markers", { id })).error?.code).toBe("CONFIRMATION_REQUIRED");
    expect((await call(client, "close_document", { id })).error?.code).toBe("CONFIRMATION_REQUIRED");
    expect((await call(client, "close_document", { id, confirm: true })).ok).toBe(true);
    expect((await call(client, "get_document", { id })).error?.code).toBe("NOT_FOUND");
    expect((await call(client, "close_document", { id: await open() })).ok).toBe(true);
  });

  it("applies only favorites that exist", async () => {
    const id = await open();
    expect((await call(client, "apply_favorite", { id, name: "Fade In" })).ok).toBe(true);
    expect((await call(client, "apply_favorite", { id, name: "Nope" })).error?.code).toBe("NOT_FOUND");
  });

  it("builds and edits a session", async () => {
    const source = await open();
    const created = await call(client, "create_session", {
      path: "mix.sesx",
      tracks: [{ name: "Voice", clips: [{ documentId: source, start: 2, in: 1, out: 4 }] }, { name: "Quiet", mute: true }],
    });
    expect(created.data.tracks).toMatchObject([{ name: "Voice", clips: [{ start: 2, duration: 3 }] }, { name: "Quiet", mute: true, clips: [] }, { type: "mix" }]);
    expect(readFileSync(join(dir, "mix.sesx"), "utf8")).toContain("voice.wav");
    const id = created.data.id as string;
    const trackId = created.data.tracks[1].id as number;

    const clip = (await call(client, "add_clip", { id, trackId, sourceId: source, start: 1 })).data;
    const edit = (args: object) => call(client, "edit_clip", { id, clipId: clip.id, ...args });
    expect((await edit({ action: "move", start: 5 })).data.start).toBe(5);
    expect((await edit({ action: "split", at: 9 })).data.clips).toHaveLength(2);
    expect((await edit({ action: "trim", start: 6, end: 8 })).data).toMatchObject({ start: 6, duration: 2 });
    expect((await edit({ action: "trim" })).error?.code).toBe("VALIDATION_ERROR");
    expect((await edit({ action: "split" })).error?.code).toBe("VALIDATION_ERROR");
    expect((await edit({ action: "remove" })).data.tracks[1].clips).toHaveLength(1);
    expect((await call(client, "update_track", { id, trackId, solo: true })).data).toMatchObject({ name: "Quiet", mute: true, solo: true });
    expect((await call(client, "remove_track", { id, trackId })).error?.code).toBe("CONFIRMATION_REQUIRED");
    expect((await call(client, "remove_track", { id, trackId, confirm: true })).data.tracks).toHaveLength(2);
    expect((await call(client, "mixdown", { id })).data).toMatchObject({ type: "waveform", path: null });
  });

  it("refuses sessions it cannot build", async () => {
    const source = await open();
    const create = (clip: object, extra: object = {}) => call(client, "create_session", { path: "s.sesx", tracks: [{ name: "T", clips: [{ documentId: source, ...clip }] }], ...extra });
    expect((await create({}, { sampleRate: 44_100 })).error?.code).toBe("SAMPLE_RATE_MISMATCH");
    expect((await create({ in: 5, out: 5 })).error?.code).toBe("VALIDATION_ERROR");
    expect((await create({ out: 1, fadeIn: 1, fadeOut: 1 })).error?.code).toBe("VALIDATION_ERROR");
    expect(existsSync(join(dir, "s.sesx"))).toBe(false);
    expect((await create({})).ok).toBe(true);
    expect((await create({}, { overwrite: true })).error?.code).toBe("FILE_EXISTS");
    expect((await call(client, "mixdown", { id: source })).error?.code).toBe("WRONG_DOCUMENT_TYPE");
  });

  it("measures audio and moves the playhead", async () => {
    const id = await open();
    expect((await call(client, "analyze_audio", { id })).data).toMatchObject({ peak: null, channels: 2, silences: [{ start: 0, end: 1 }] });
    expect((await call(client, "transport", { id, action: "locate" })).error?.code).toBe("VALIDATION_ERROR");
    expect((await call(client, "transport", { id, action: "play", position: 2 })).data).toEqual({ playing: true, playhead: 2 });
  });

  it("serves resources and prompts", async () => {
    const { contents } = await client.readResource({ uri: "audition://documents" });
    expect(JSON.parse((contents[0] as { text: string }).text)).toEqual({ source: "mock", documents: [] });
    const { messages } = await client.getPrompt({ name: "clean_up_recording", arguments: { file: "talk.wav" } });
    expect(JSON.stringify(messages)).toContain("talk.wav");
  });
});

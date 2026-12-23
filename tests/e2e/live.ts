/**
 * Runs every tool of the built server against the real Audition and checks the results by measuring
 * the audio. Works only on files it makes itself, in a temporary folder, and closes them at the end.
 *   pnpm build && pnpm test:e2e
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { tone, writeWav } from "../helpers/wav.js";

const root = resolve(import.meta.dirname, "../..");
const dir = mkdtempSync(join(tmpdir(), "audition-live-"));
const client = new Client({ name: "e2e", version: "0" });
await client.connect(
  new StdioClientTransport({
    command: process.execPath,
    args: [resolve(root, "dist/index.js")],
    env: { ...(process.env as Record<string, string>), AUDITION_ADAPTER: "auto", ALLOWED_PATHS: dir, LOG_LEVEL: "error" },
  }),
);

const used = new Set<string>();
const opened: string[] = [];

async function raw(name: string, args: object): Promise<any> {
  used.add(name);
  const result = await client.callTool({ name, arguments: args as Record<string, unknown> });
  return JSON.parse((result.content as { text: string }[])[0]!.text);
}
async function call(name: string, args: object = {}): Promise<any> {
  const started = Date.now();
  const body = await raw(name, args);
  if (!body.ok) throw new Error(`${name}: ${body.error.code} ${body.error.message}`);
  if (body.source === "mock") throw new Error(`${name}: answered by the mock, not by Audition`);
  console.log(`ok  ${name} (${Date.now() - started} ms)`);
  return body.data;
}
async function refuses(code: string, name: string, args: object): Promise<void> {
  const body = await raw(name, args);
  if (body.error?.code !== code) throw new Error(`${name} should fail with ${code}, but returned ${JSON.stringify(body).slice(0, 300)}`);
  console.log(`ok  ${name} refuses: ${code}`);
}
function near(what: string, value: number, expected: number, tolerance = 0.15): void {
  if (!(Math.abs(value - expected) <= tolerance)) throw new Error(`${what}: expected ${expected}, got ${value}`);
  console.log(`ok    ${what}: ${value}`);
}
const keep = <T extends { id: string }>(doc: T): T => {
  opened.push(doc.id);
  return doc;
};

try {
  // 4 s: 1 s of tone, 1 s of silence, 2 s of tone at half the level (-6 and -12 dBFS).
  writeWav(join(dir, "voice ünï.wav"), 4, (t) => (t >= 1 && t < 2 ? 0 : tone(1000, t < 1 ? 0.5 : 0.25)(t)));
  writeWav(join(dir, "low.wav"), 4, tone(1000, 0.5));
  writeWav(join(dir, "other-rate.wav"), 1, tone(440, 0.5), 44_100, 1);

  console.log("\n# Files");
  await call("audition_status");
  const wave = keep(await call("open_file", { path: "voice ünï.wav" }));
  near("length", wave.duration, 4, 0.001);
  if (!(await call("list_documents")).some((d: any) => d.id === wave.id)) throw new Error("The opened file is not listed");
  const first = await call("analyze_audio", { id: wave.id });
  near("peak", first.peak, -6.02);
  near("silence start", first.silences[0].start, 1, 0.01);
  near("silence end", first.silences[0].end, 2, 0.01);
  await refuses("PATH_NOT_ALLOWED", "open_file", { path: "../elsewhere.wav" });
  for (const ext of ["wav", "mp3", "flac", "aif", "ogg", "aac"]) await call("export_audio", { id: wave.id, path: `copy.${ext}` });
  await refuses("FILE_EXISTS", "export_audio", { id: wave.id, path: "copy.wav" });
  await call("export_audio", { id: wave.id, path: "mono.wav", sampleRate: 44_100, bitDepth: 24, channels: 1 });
  const mono = keep(await call("open_file", { path: "mono.wav" }));
  if (mono.sampleRate !== 44_100 || mono.format.bitDepth !== 24 || mono.format.channels !== 1) throw new Error(`Wrong conversion: ${JSON.stringify(mono)}`);

  console.log("\n# Waveform");
  near("deleted", (await call("edit_audio", { id: wave.id, action: "delete", start: 1, end: 2 })).duration, 3, 0.001);
  if ((await call("analyze_audio", { id: wave.id })).silences.length) throw new Error("The silence is still there");
  near("undone", (await call("undo", { id: wave.id })).duration, 4, 0.001);
  near("redone", (await call("undo", { id: wave.id, redo: true })).duration, 3, 0.001);
  const copy = keep(await call("edit_audio", { id: wave.id, action: "copy_to_new", start: 0.5, end: 1 }));
  near("copied", copy.duration, 0.5, 0.001);
  near("cropped", (await call("edit_audio", { id: wave.id, action: "crop", start: 0, end: 2 })).duration, 2, 0.001);
  await call("edit_audio", { id: wave.id, action: "reverse" });
  await call("edit_audio", { id: wave.id, action: "invert" });
  await call("edit_audio", { id: wave.id, action: "silence", start: 0, end: 0.6 });
  near("silenced", (await call("analyze_audio", { id: wave.id })).silences[0].end, 0.6, 0.01);
  await refuses("VALIDATION_ERROR", "edit_audio", { id: wave.id, action: "delete", start: 5, end: 6 });
  const favorites: string[] = await call("list_favorites");
  const normalize = favorites.find((f) => f === "Normalize to -3 dB") ?? favorites.find((f) => f === "Normalize to -0.1 dB");
  if (normalize) {
    await call("apply_favorite", { id: wave.id, name: normalize });
    near("normalized", (await call("analyze_audio", { id: wave.id })).peak, normalize.includes("-3") ? -3 : -0.1);
  } else console.log("--  no normalize favorite here, skipped");
  await refuses("NOT_FOUND", "apply_favorite", { id: wave.id, name: "No such favorite" });
  if ((await call("add_markers", { id: wave.id, markers: [{ name: "Größe", start: 0.5 }, { name: "Range", start: 1, duration: 0.5 }] })).length !== 2) throw new Error("Expected two markers");
  if ((await call("delete_markers", { id: wave.id, confirm: true })).markers.length) throw new Error("Markers remain");
  near("playhead", (await call("transport", { id: wave.id, action: "locate", position: 1.5 })).playhead, 1.5, 0.001);
  writeWav(join(dir, "quiet.wav"), 5, () => 0);
  const quiet = keep(await call("open_file", { path: "quiet.wav" }));
  await call("transport", { id: quiet.id, action: "play", position: 0 });
  await new Promise((r) => setTimeout(r, 700));
  if (!((await call("get_document", { id: quiet.id })).playhead > 0)) throw new Error("The playhead did not move while playing");
  await call("transport", { id: quiet.id, action: "stop" });
  await refuses("FILE_EXISTS", "save_document", { id: wave.id });
  await call("save_document", { id: wave.id, overwrite: true });
  if ((await call("save_document", { id: wave.id, path: "saved.flac" })).unsavedChanges) throw new Error("Still unsaved");

  console.log("\n# Session");
  const low = keep(await call("open_file", { path: "low.wav" }));
  await refuses("SAMPLE_RATE_MISMATCH", "create_session", { path: "bad.sesx", sampleRate: 48_000, tracks: [{ name: "x", clips: [{ documentId: mono.id }] }] });
  const session = keep(
    await call("create_session", {
      path: "mix & match.sesx",
      tracks: [
        { name: 'Voice "A" & <B>', volume: -6, eq: { highPass: 80 }, clips: [{ documentId: low.id, start: 1, in: 0.5, out: 2.5, fadeIn: 0.5 }] },
        { name: "Muted", mute: true, clips: [{ documentId: low.id }] },
      ],
    }),
  );
  const [voice, muted] = session.tracks;
  if (voice.name !== 'Voice "A" & <B>' || !muted.mute) throw new Error(`Wrong tracks: ${JSON.stringify(session.tracks)}`);
  near("clip start", voice.clips[0].start, 1, 0.001);
  near("clip length", voice.clips[0].duration, 2, 0.001);
  const mix = keep(await call("mixdown", { id: session.id }));
  const measured = await call("analyze_audio", { id: mix.id });
  near("mix peak", measured.peak, -12.04);
  near("mix starts with silence", measured.silences[0].end, 1, 0.02);

  const music = await call("add_track", { id: session.id, name: "Music" });
  await call("add_track", { id: session.id, name: "Bus", type: "bus" });
  const clip = await call("add_clip", { id: session.id, trackId: music.id, sourceId: low.id, start: 2 });
  near("moved", (await call("edit_clip", { id: session.id, clipId: clip.id, action: "move", start: 3 })).start, 3, 0.001);
  const parts = (await call("edit_clip", { id: session.id, clipId: clip.id, action: "split", at: 5 })).clips;
  if (parts.length !== 2) throw new Error(`Expected two clips: ${JSON.stringify(parts)}`);
  const trimmed = await call("edit_clip", { id: session.id, clipId: parts[0].id, action: "trim", start: 3.5, end: 4.5 });
  near("trimmed start", trimmed.start, 3.5, 0.001);
  near("trimmed length", trimmed.duration, 1, 0.001);
  await refuses("VALIDATION_ERROR", "edit_clip", { id: session.id, clipId: parts[0].id, action: "trim", start: 0 });
  await call("edit_clip", { id: session.id, clipId: parts[1].id, action: "remove" });
  const updated = await call("update_track", { id: session.id, trackId: music.id, name: "Renamed", solo: true });
  if (updated.name !== "Renamed" || !updated.solo || updated.clips.length !== 1) throw new Error(`Wrong track: ${JSON.stringify(updated)}`);
  const solo = keep(await call("mixdown", { id: session.id }));
  near("solo mix peak", (await call("analyze_audio", { id: solo.id })).peak, -6.02);
  await call("edit_clip", { id: session.id, clipId: updated.clips[0].id, action: "split", at: 4 });
  await call("undo", { id: session.id });
  const back = (await call("get_document", { id: session.id })).tracks.find((t: any) => t.id === music.id);
  if (back.clips.length !== 1) throw new Error("undo did not join the split clip");
  const left = await call("remove_track", { id: session.id, trackId: music.id, confirm: true });
  if (left.tracks.some((t: any) => t.id === music.id)) throw new Error("The track is still there");
  await call("save_document", { id: session.id, overwrite: true });
  await call("save_document", { id: session.id, path: "second.sesx" });
  if (!existsSync(join(dir, "second.sesx"))) throw new Error("The session was not saved");

  // FFmpeg makes the video, so this part is skipped without it.
  const video = join(dir, "clip.mov");
  const made = spawnSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=d=2:s=320x240:r=25", "-i", join(dir, "low.wav"), "-pix_fmt", "yuv420p", "-c:a", "pcm_s16le", "-shortest", video]);
  if (made.status === 0) {
    console.log("\n# Video");
    const before = (await call("list_documents")).length;
    const sound = keep(await call("open_file", { path: "clip.mov" }));
    near("video sound peak", (await call("analyze_audio", { id: sound.id })).peak, -6.02);
    await call("save_document", { id: sound.id, path: "sound.wav" });
    await call("export_audio", { id: sound.id, path: "clip.wav" });
    await call("close_document", { id: opened.pop(), confirm: true });
    if ((await call("list_documents")).length !== before) throw new Error("Parts of the video are still open");
  } else console.log("\n# Video skipped: FFmpeg was not found");

  const { tools } = await client.listTools();
  const missing = tools.map((t) => t.name).filter((n) => !used.has(n) && n !== "close_document");
  if (missing.length) throw new Error(`Not tested: ${missing.join(", ")}`);
} catch (err) {
  console.error(`FAILED  ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
} finally {
  console.log("\n# Clean up");
  // Sessions first: they use the audio files.
  for (const id of opened.reverse()) await call("close_document", { id, confirm: true }).catch((err: Error) => console.error(`FAILED  ${err.message}`));
  await client.close();
  rmSync(dir, { recursive: true, force: true });
}

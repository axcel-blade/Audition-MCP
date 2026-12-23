import { writeFile } from "node:fs/promises";
import { basename } from "node:path";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { buildSession, EQ_BANDS, type SessionClip } from "../../audition/session-file.js";
import { clipId, confirm, documentId, overwrite, seconds, trackId } from "../../schemas/common.js";
import { ToolError } from "../../utils/errors.js";
import { defineTool, DESTRUCTIVE, requireConfirm, WRITE, type ToolContext } from "./registry.js";

const gain = z.number().min(-96).max(15).default(0);
const frequency = z.number().min(20).max(20_000).describe("In Hz");
const eqGain = z.number().min(-48).max(48).describe("In dB");
const shelf = z.object({ frequency, gain: eqGain });

const eq = z
  .object({
    highPass: frequency.optional().describe("Cut below this frequency, in Hz"),
    lowPass: frequency.optional().describe("Cut above this frequency, in Hz"),
    lowShelf: shelf.optional(),
    highShelf: shelf.optional(),
    bands: z.array(shelf.extend({ q: z.number().min(0.1).max(100).default(2).describe("Higher is narrower") })).max(EQ_BANDS).optional(),
  })
  .describe("Equalizer of the track");

const clip = z.object({
  documentId: documentId.describe("Open waveform document with the audio. It must have been saved to a file"),
  start: seconds.default(0).describe("Position in the session, in seconds"),
  in: seconds.default(0).describe("Start inside the source, in seconds"),
  out: seconds.optional().describe("End inside the source, in seconds. Default: its end"),
  name: z.string().min(1).max(200).optional(),
  gain: gain.describe("In dB"),
  fadeIn: seconds.default(0).describe("In seconds"),
  fadeOut: seconds.default(0).describe("In seconds"),
});

const track = z.object({
  name: z.string().min(1).max(200),
  volume: gain.describe("In dB"),
  pan: z.number().min(-100).max(100).default(0).describe("-100 is left, 100 is right"),
  mute: z.boolean().default(false),
  solo: z.boolean().default(false),
  eq: eq.optional(),
  clips: z.array(clip).max(500).default([]),
});

export function registerSessionTools(server: McpServer, ctx: ToolContext): void {
  const { bridge, paths } = ctx;

  /** Checks a clip and finds its file. */
  async function resolveClip(c: z.output<typeof clip>, rate: number): Promise<SessionClip> {
    const source = await bridge.run("describe", { id: c.documentId });
    if (source.type !== "waveform") throw new ToolError("WRONG_DOCUMENT_TYPE", `"${source.name}" is not a waveform document.`);
    if (!source.path) throw new ToolError("NO_PATH", `"${source.name}" has no file yet. Save it with save_document first.`);
    if (source.sampleRate !== rate) {
      throw new ToolError("SAMPLE_RATE_MISMATCH", `"${source.name}" has ${source.sampleRate} Hz and the session ${rate} Hz. Convert it with export_audio and its sampleRate option, then open the new file.`);
    }
    const out = Math.min(c.out ?? source.duration!, source.duration!);
    if (c.in >= out) throw new ToolError("VALIDATION_ERROR", `The clip of "${source.name}" is empty: in must be before out, and the source is ${source.duration} s long.`);
    if (c.fadeIn + c.fadeOut > out - c.in) throw new ToolError("VALIDATION_ERROR", `The fades of "${source.name}" are longer than its clip.`);
    return { path: source.path, name: c.name, start: c.start, in: c.in, out, gain: c.gain, fadeIn: c.fadeIn, fadeOut: c.fadeOut };
  }

  defineTool(server, ctx, {
    name: "create_session",
    title: "Create multitrack session",
    description:
      "Create a stereo multitrack session file from open waveform documents, with volume, pan, EQ, clip positions, trims, gain and fades, and open it. " +
      "All sources need the session's sample rate. Volume, pan, EQ and fades cannot be changed by a tool later, but the user can change them in Audition.",
    input: {
      path: z.string().min(1).describe("New .sesx file in an allowed folder"),
      sampleRate: z.number().int().min(8000).max(192_000).optional().describe("In Hz. Default: that of the first clip, or 48000"),
      mixVolume: gain.describe("Volume of the mix track, in dB"),
      tracks: z.array(track).min(1).max(64),
      overwrite,
    },
    annotations: DESTRUCTIVE,
    handler: async (args) => {
      const path = paths.resolveOutput(args.path, { extensions: [".sesx"], overwrite: args.overwrite });
      const open = await bridge.run("list", {});
      if (open.some((d) => d.path?.toLowerCase() === path.toLowerCase())) throw new ToolError("FILE_EXISTS", "This session is open in Audition. Close it first, or choose another path.");
      const first = args.tracks.flatMap((t) => t.clips)[0]?.documentId;
      const rate = args.sampleRate ?? open.find((d) => d.id === first)?.sampleRate ?? 48_000;
      const tracks = [];
      for (const t of args.tracks) {
        const clips: SessionClip[] = [];
        for (const c of t.clips) clips.push(await resolveClip(c, rate));
        tracks.push({ ...t, clips });
      }
      await writeFile(path, buildSession({ name: basename(path), sampleRate: rate, mixVolume: args.mixVolume, tracks }), "utf8");
      const session = await bridge.run("open", { path });
      return bridge.run("describe", { id: session.id });
    },
  });

  defineTool(server, ctx, {
    name: "add_track",
    title: "Add track",
    description: "Add a track to an open session.",
    input: { id: documentId, name: z.string().min(1).max(200), type: z.enum(["clip", "bus"]).default("clip"), channels: z.union([z.literal(1), z.literal(2)]).default(2) },
    annotations: WRITE,
    handler: (args) => bridge.run("add_track", args),
  });

  defineTool(server, ctx, {
    name: "update_track",
    title: "Update track",
    description: "Rename, mute or solo a track of an open session. Volume, pan and effects cannot be changed by scripts.",
    input: { id: documentId, trackId, name: z.string().min(1).max(200).optional(), mute: z.boolean().optional(), solo: z.boolean().optional() },
    annotations: WRITE,
    handler: ({ id, trackId, name, mute, solo }) => bridge.run("update_track", { id, trackId, name: name ?? null, mute: mute ?? null, solo: solo ?? null }),
  });

  defineTool(server, ctx, {
    name: "remove_track",
    title: "Remove track",
    description: "Remove a track and its clips from an open session. The audio files stay.",
    input: { id: documentId, trackId, confirm },
    annotations: DESTRUCTIVE,
    handler: async ({ id, trackId, confirm }) => {
      requireConfirm(confirm, "This removes the track and its clips.");
      await bridge.run("remove_track", { id, trackId });
      return bridge.run("describe", { id });
    },
  });

  defineTool(server, ctx, {
    name: "add_clip",
    title: "Add clip",
    description: "Place an open waveform document on a track of an open session. Its sample rate must match the session's.",
    input: { id: documentId.describe("Session id"), trackId, sourceId: documentId.describe("Waveform document id"), start: seconds.default(0).describe("Position in seconds") },
    annotations: WRITE,
    handler: (args) => bridge.run("add_clip", args),
  });

  defineTool(server, ctx, {
    name: "edit_clip",
    title: "Edit clip",
    description:
      "Change a clip in an open session: move it to start; trim it to start and end (session time, can only shorten); split it at a time; or remove it. " +
      "undo takes trims and splits back.",
    input: {
      id: documentId.describe("Session id"),
      clipId,
      action: z.enum(["move", "trim", "split", "remove"]),
      start: seconds.optional().describe("move: new position. trim: new start"),
      end: seconds.optional().describe("trim: new end"),
      at: seconds.optional().describe("split: where"),
    },
    annotations: DESTRUCTIVE,
    handler: async ({ id, clipId, action, start, end, at }) => {
      const need = (value: number | undefined, name: string) => {
        if (value === undefined) throw new ToolError("VALIDATION_ERROR", `${action} needs "${name}".`);
        return value;
      };
      if (action === "move") return bridge.run("move_clip", { id, clipId, start: need(start, "start") });
      if (action === "split") return bridge.run("split_clip", { id, clipId, at: need(at, "at") });
      if (action === "remove") {
        await bridge.run("remove_clip", { id, clipId });
        return bridge.run("describe", { id });
      }
      if (start === undefined && end === undefined) throw new ToolError("VALIDATION_ERROR", 'trim needs "start", "end" or both.');
      return bridge.run("trim_clip", { id, clipId, start: start ?? null, end: end ?? null });
    },
  });

  defineTool(server, ctx, {
    name: "mixdown",
    title: "Mix down session",
    description: "Render a whole session to a new waveform document, which can be measured, edited and exported. The new document is not saved to disk yet.",
    input: { id: documentId },
    annotations: WRITE,
    handler: async ({ id }) => bridge.newDocument(await bridge.run("mixdown", { id })),
  });
}

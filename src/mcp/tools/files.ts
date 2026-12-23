import { randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import { extname, join } from "node:path";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { ExportFormat } from "../../audition/types.js";
import { confirm, documentId, overwrite, sampleRate } from "../../schemas/common.js";
import { ToolError } from "../../utils/errors.js";
import { analyzeWav } from "../../utils/loudness.js";
import { defineTool, DESTRUCTIVE, READ_ONLY, requireConfirm, WRITE, type ToolContext } from "./registry.js";
import { tempFolder } from "../../utils/temp.js";

const FORMATS: Record<string, ExportFormat> = { ".wav": "wav", ".mp3": "mp3", ".flac": "flac", ".aif": "aif", ".aiff": "aif", ".ogg": "ogg", ".aac": "aac" };
const AUDIO = Object.keys(FORMATS);
const VIDEO = [".mp4", ".mov", ".avi", ".mxf"];
const OPENABLE = [...AUDIO, ".sesx", ".m4a", ".wma", ".opus", ...VIDEO];

export function registerFileTools(server: McpServer, ctx: ToolContext): void {
  const { bridge, paths } = ctx;

  defineTool(server, ctx, {
    name: "audition_status",
    title: "Audition status",
    description: "Check the connection to Audition. Returns its version, the number of open documents and the folders this server may use.",
    input: {},
    annotations: READ_ONLY,
    handler: async () => ({ ...(await bridge.run("status", {})), allowedPaths: paths.allowedRoots }),
  });

  defineTool(server, ctx, {
    name: "list_documents",
    title: "List documents",
    description: "List the audio files and multitrack sessions open in Audition.",
    input: {},
    annotations: READ_ONLY,
    handler: () => bridge.run("list", {}),
  });

  defineTool(server, ctx, {
    name: "get_document",
    title: "Get document",
    description: "Describe an open document: length, format, playhead and markers. For a session also its tracks and clips with their ids.",
    input: { id: documentId },
    annotations: READ_ONLY,
    handler: ({ id }) => bridge.run("describe", { id }),
  });

  defineTool(server, ctx, {
    name: "open_file",
    title: "Open file",
    description: "Open an audio file or a .sesx session from an allowed folder. From a video (.mp4, .mov, .avi, .mxf) the sound is copied to a new, unsaved document.",
    input: { path: z.string().min(1).describe("File path. Relative paths start at the first allowed folder") },
    annotations: WRITE,
    handler: async ({ path }) => {
      const file = paths.resolve(path, { extensions: OPENABLE, mustExist: true });
      const before = await bridge.run("list", {});
      const doc = await bridge.run("open", { path: file });
      if (doc.type === "other") return doc;
      const ready = await bridge.settled(doc.id);
      if (!VIDEO.includes(extname(file).toLowerCase())) return ready;

      // Audition refuses to save or export the sound while it is part of a video.
      const opened = await bridge.run("list", {});
      await bridge.run("edit_wave", { id: doc.id, command: "copy_to_new", start: 0, end: null });
      const copy = await bridge.newDocument(opened);
      if (!before.some((d) => d.id === doc.id)) await bridge.run("close", { id: doc.id });
      return copy;
    },
  });

  defineTool(server, ctx, {
    name: "save_document",
    title: "Save document",
    description:
      "Save a document. Without a path it replaces the document's own file, which needs overwrite: true. With a path, the document continues as that file. " +
      "To write a copy or change the sample rate, use export_audio.",
    input: {
      id: documentId,
      path: z.string().min(1).optional().describe(`New file: .sesx for a session, otherwise ${AUDIO.join(", ")}`),
      overwrite,
    },
    annotations: DESTRUCTIVE,
    handler: async (args) => {
      const doc = await bridge.run("describe", { id: args.id });
      const target = args.path ?? doc.path;
      if (!target) throw new ToolError("NO_PATH", "This document has never been saved. Pass a path.");
      const extensions = args.path === undefined ? undefined : doc.type === "multitrack" ? [".sesx"] : AUDIO;
      const path = paths.resolveOutput(target, { extensions, overwrite: args.overwrite });
      const format = doc.type === "multitrack" ? null : (FORMATS[extname(path).toLowerCase()] ?? null);
      await bridge.run("save", { id: args.id, path: args.path === undefined ? null : path, format });
      return bridge.written(path, args.id);
    },
  });

  defineTool(server, ctx, {
    name: "export_audio",
    title: "Export audio",
    description: "Write a copy of a waveform document to a new file, and convert its format, sample rate, bit depth or channels. For a session, use mixdown first.",
    input: {
      id: documentId,
      path: z.string().min(1).describe(`File path in an allowed folder. The extension sets the format: ${AUDIO.join(", ")}`),
      sampleRate: sampleRate.optional().describe("In Hz. Default: unchanged"),
      bitDepth: z.union([z.literal(16), z.literal(24), z.literal(32)]).optional().describe("32 is floating point. Default: unchanged"),
      channels: z.union([z.literal(1), z.literal(2), z.literal(6)]).optional().describe("Mono, stereo or 5.1. Default: unchanged"),
      metadata: z.boolean().default(true).describe("Include markers and metadata"),
      overwrite,
    },
    annotations: DESTRUCTIVE,
    handler: async (args) => {
      const path = paths.resolveOutput(args.path, { extensions: AUDIO, overwrite: args.overwrite });
      await bridge.run("export_wave", {
        id: args.id,
        path,
        format: FORMATS[extname(path).toLowerCase()]!,
        sampleRate: args.sampleRate ?? null,
        bitDepth: args.bitDepth ?? null,
        channels: args.channels ?? null,
        metadata: args.metadata,
      });
      await bridge.written(path, args.id);
      return { path };
    },
  });

  defineTool(server, ctx, {
    name: "close_document",
    title: "Close document",
    description: "Close a document without saving it.",
    input: { id: documentId, confirm },
    annotations: DESTRUCTIVE,
    handler: async ({ id, confirm }) => {
      const doc = await bridge.run("describe", { id });
      if (doc.unsavedChanges) requireConfirm(confirm, `"${doc.name}" has unsaved changes, which closing discards.`);
      await bridge.run("close", { id });
      return { closed: doc.name };
    },
  });

  defineTool(server, ctx, {
    name: "analyze_audio",
    title: "Analyze audio",
    description:
      "Measure a waveform document: integrated loudness (LUFS), peak and RMS level in dBFS, clipped samples, and the silent parts. " +
      "Includes edits that are not saved yet. For a session, use mixdown first.",
    input: {
      id: documentId,
      silenceThreshold: z.number().min(-120).max(0).default(-50).describe("Quieter than this counts as silence, in dBFS"),
      minSilence: z.number().min(0.05).max(600).default(0.5).describe("Shortest silence to report, in seconds"),
    },
    annotations: READ_ONLY,
    handler: async ({ id, silenceThreshold, minSilence }) => {
      // Audition may add a peak file (.pkf) next to it later, so it needs a folder that is removed at the end.
      const path = join(tempFolder(), `${randomUUID()}.wav`);
      try {
        await bridge.run("export_wave", { id, path, format: "wav", sampleRate: null, bitDepth: null, channels: null, metadata: false });
        await bridge.written(path, id);
        return await analyzeWav(path, { threshold: silenceThreshold, minDuration: minSilence });
      } finally {
        await rm(path, { force: true });
      }
    },
  });
}

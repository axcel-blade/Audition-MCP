import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { readFavorites } from "../../audition/favorites.js";
import { confirm, documentId, markerName, seconds } from "../../schemas/common.js";
import { ToolError } from "../../utils/errors.js";
import { defineTool, DESTRUCTIVE, READ_ONLY, requireConfirm, WRITE, type ToolContext } from "./registry.js";

export function registerWaveformTools(server: McpServer, ctx: ToolContext): void {
  const { bridge } = ctx;
  const start = seconds.default(0).describe("Start of the range in seconds");
  const end = seconds.optional().describe("End of the range in seconds. Default: the end of the audio");

  defineTool(server, ctx, {
    name: "edit_audio",
    title: "Edit audio",
    description:
      "Edit a range of a waveform document: delete it, crop to it (keep only the range), silence, reverse or invert it, or copy it to a new document. " +
      "The file on disk changes only when the document is saved. undo takes the edit back.",
    input: { id: documentId, action: z.enum(["delete", "crop", "silence", "reverse", "invert", "copy_to_new"]), start, end },
    annotations: WRITE,
    handler: async (args) => {
      const before = args.action === "copy_to_new" ? await bridge.run("list", {}) : [];
      await bridge.run("edit_wave", { id: args.id, command: args.action, start: args.start, end: args.end ?? null });
      return args.action === "copy_to_new" ? bridge.newDocument(before) : bridge.settled(args.id);
    },
  });

  const favorites = async () => {
    if (bridge.source === "mock") return ["Fade In", "Fade Out", "Normalize to -0.1 dB"];
    return readFavorites((await bridge.run("status", {})).version);
  };

  defineTool(server, ctx, {
    name: "list_favorites",
    title: "List favorites",
    description:
      "List Audition's favorites: effects with saved settings, such as normalizing and fades. The user can add more in Audition with Favorites > Start Recording Favorite, " +
      "or with the star in an effect's window. New ones may appear here only after Audition has been restarted.",
    input: {},
    annotations: READ_ONLY,
    handler: favorites,
  });

  defineTool(server, ctx, {
    name: "apply_favorite",
    title: "Apply favorite",
    description: "Apply a favorite (an effect with saved settings) to a waveform document or a range of it, and wait until it is done.",
    input: { id: documentId, name: z.string().min(1).max(200).describe("Exact name from list_favorites"), start, end },
    annotations: WRITE,
    handler: async (args) => {
      const names = await favorites();
      if (!names.includes(args.name)) throw new ToolError("NOT_FOUND", `There is no favorite "${args.name}". Available: ${names.join(", ")}`);
      await bridge.run("favorite", { id: args.id, name: args.name, start: args.start || null, end: args.end ?? null });
      return bridge.settled(args.id);
    },
  });

  defineTool(server, ctx, {
    name: "undo",
    title: "Undo or redo",
    description: "Undo the last change to a document, or redo it. This includes changes the user made.",
    input: { id: documentId, redo: z.boolean().default(false).describe("Redo instead of undo") },
    annotations: WRITE,
    handler: async ({ id, redo }) => {
      await bridge.run("history", { id, redo });
      return bridge.settled(id);
    },
  });

  defineTool(server, ctx, {
    name: "add_markers",
    title: "Add markers",
    description: "Add markers to a waveform document or session. A marker with a duration marks a range.",
    input: {
      id: documentId,
      markers: z
        .array(z.object({ name: markerName, start: seconds, duration: seconds.default(0), description: z.string().max(1000).default("") }))
        .min(1)
        .max(200),
    },
    annotations: WRITE,
    handler: async ({ id, markers }) => {
      for (const marker of markers) await bridge.run("add_marker", { id, ...marker });
      return (await bridge.run("describe", { id })).markers;
    },
  });

  defineTool(server, ctx, {
    name: "delete_markers",
    title: "Delete all markers",
    description: "Delete all markers of a document. undo brings them back.",
    input: { id: documentId, confirm },
    annotations: DESTRUCTIVE,
    handler: async ({ id, confirm }) => {
      requireConfirm(confirm, "This deletes all markers of the document.");
      await bridge.run("delete_markers", { id });
      return bridge.settled(id);
    },
  });

  defineTool(server, ctx, {
    name: "transport",
    title: "Play, stop or move the playhead",
    description: "Play a document on the user's speakers, stop, or move the playhead (locate).",
    input: { id: documentId, action: z.enum(["play", "stop", "locate"]), position: seconds.optional().describe("Move the playhead here first, in seconds") },
    annotations: WRITE,
    handler: async ({ id, action, position }) => {
      if (action === "locate" && position === undefined) throw new ToolError("VALIDATION_ERROR", "locate needs a position.");
      await bridge.run("transport", { id, action, position: position ?? null });
      const { playing } = await bridge.run("transport_state", {});
      return { playing, playhead: (await bridge.run("describe", { id })).playhead };
    },
  });
}

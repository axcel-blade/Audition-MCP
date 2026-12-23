import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

const user = (text: string) => ({ messages: [{ role: "user" as const, content: { type: "text" as const, text } }] });

export function registerPrompts(server: McpServer): void {
  server.registerPrompt(
    "clean_up_recording",
    { title: "Clean up a recording", description: "Trim silence, set levels and export a voice recording", argsSchema: { file: z.string().describe("Path of the recording") } },
    ({ file }) =>
      user(
        `Open ${file} in Audition and measure it with analyze_audio. Tell me what you find: loudness, peaks, clipping and long silences. ` +
          "Suggest which silences to shorten and which favorite to apply, and wait for my answer. " +
          "Then make the changes, measure again, and export the result to a new file. Do not overwrite the original.",
      ),
  );
  server.registerPrompt(
    "podcast_session",
    {
      title: "Podcast session",
      description: "Build a multitrack session from a voice recording and music",
      argsSchema: { voice: z.string().describe("Path of the voice recording"), music: z.string().describe("Path of the music") },
    },
    ({ voice, music }) =>
      user(
        `Open ${voice} and ${music} in Audition and measure both. Then use create_session: the voice on one track with a high-pass filter near 80 Hz, ` +
          "the music on another, about 18 dB quieter than the voice while someone speaks, with a fade in and a fade out. " +
          "Mix it down, measure the result, and tell me its loudness and peak before you export anything.",
      ),
  );
}

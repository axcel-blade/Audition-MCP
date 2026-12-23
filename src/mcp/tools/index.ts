import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerFileTools } from "./files.js";
import type { ToolContext } from "./registry.js";
import { registerSessionTools } from "./session.js";
import { registerWaveformTools } from "./waveform.js";

export function registerTools(server: McpServer, ctx: ToolContext): void {
  registerFileTools(server, ctx);
  registerWaveformTools(server, ctx);
  registerSessionTools(server, ctx);
}

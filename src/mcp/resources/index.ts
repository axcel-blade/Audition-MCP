import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { ToolContext } from "../tools/registry.js";

export function registerResources(server: McpServer, ctx: ToolContext): void {
  server.registerResource(
    "documents",
    "audition://documents",
    { title: "Open documents", description: "The documents open in Audition", mimeType: "application/json" },
    async (uri) => {
      const documents = await ctx.bridge.exclusive(() => ctx.bridge.run("list", {}));
      return { contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify({ source: ctx.bridge.source, documents }, null, 2) }] };
    },
  );
}

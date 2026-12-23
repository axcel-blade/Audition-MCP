import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult, ToolAnnotations } from "@modelcontextprotocol/sdk/types.js";
import type { z, ZodRawShape } from "zod";
import type { AppConfig } from "../../config/index.js";
import type { AuditionBridge } from "../../audition/bridge.js";
import { ToolError, toToolError } from "../../utils/errors.js";
import { logger } from "../../utils/logger.js";
import type { PathPolicy } from "../../utils/paths.js";

export interface ToolContext {
  bridge: AuditionBridge;
  config: AppConfig;
  paths: PathPolicy;
}

export const READ_ONLY: ToolAnnotations = { readOnlyHint: true, openWorldHint: false };
export const WRITE: ToolAnnotations = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
export const DESTRUCTIVE: ToolAnnotations = { readOnlyHint: false, destructiveHint: true, openWorldHint: false };

const text = (body: unknown) => [{ type: "text" as const, text: JSON.stringify(body, null, 2) }];

/** Register a tool. Results always name their source, and failures come back as typed errors. */
export function defineTool<S extends ZodRawShape>(
  server: McpServer,
  ctx: ToolContext,
  def: {
    name: string;
    title: string;
    description: string;
    input: S;
    annotations: ToolAnnotations;
    handler: (args: z.objectOutputType<S, z.ZodTypeAny>) => Promise<unknown>;
  },
): void {
  const { name, title, description, annotations } = def;
  const run = async (args: z.objectOutputType<S, z.ZodTypeAny>): Promise<CallToolResult> => {
    try {
      const data = await ctx.bridge.exclusive(() => def.handler(args));
      const warnings = ctx.bridge.source === "mock" ? ["MOCK: Audition was not used. This result is simulated."] : [];
      return { content: text({ ok: true, tool: name, source: ctx.bridge.source, data, warnings }) };
    } catch (err) {
      const error = toToolError(err);
      logger.warn("tool error", { tool: name, code: error.code, message: error.message });
      return { isError: true, content: text({ ok: false, tool: name, error: error.toJSON() }) };
    }
  };
  server.registerTool(name, { title, description, inputSchema: def.input, annotations }, run as never);
}

export function requireConfirm(confirmed: boolean, what: string): void {
  if (!confirmed) throw new ToolError("CONFIRMATION_REQUIRED", `${what} Ask the user, then call again with confirm: true.`);
}

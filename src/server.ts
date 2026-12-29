import { readFileSync } from "node:fs";
import { join } from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { PROJECT_ROOT, type AppConfig } from "./config/index.js";
import { registerPrompts } from "./mcp/prompts/index.js";
import { registerResources } from "./mcp/resources/index.js";
import { registerTools } from "./mcp/tools/index.js";
import type { AuditionAdapter } from "./audition/types.js";
import { PanelAdapter } from "./audition/panel-adapter.js";
import { ScriptAdapter } from "./audition/script-adapter.js";
import { AuditionBridge } from "./audition/bridge.js";
import { MockAdapter } from "./audition/mock-adapter.js";
import { PathPolicy } from "./utils/paths.js";

/** The version comes from package.json, so a release changes only one file. */
const pkg = JSON.parse(readFileSync(join(PROJECT_ROOT, "package.json"), "utf8")) as { name: string; version: string };
export const SERVER_INFO = { name: pkg.name, version: pkg.version };

function connect(config: AppConfig): AuditionAdapter {
  if (config.adapter === "mock") return new MockAdapter();
  return config.connection === "panel" ? new PanelAdapter() : new ScriptAdapter();
}

export function createServer(config: AppConfig, adapter = connect(config)): McpServer {
  const server = new McpServer(SERVER_INFO, {
    instructions:
      "Controls Adobe Audition. Start with audition_status. Times are in seconds, levels in dB. " +
      "Waveform documents hold one audio file; multitrack sessions hold tracks and clips. Effects are applied as favorites (list_favorites). " +
      "A script cannot change volume, pan or EQ in an open session, so set them in create_session. To hear or measure a session, use mixdown first. " +
      "Every result states its source (audition or mock). Destructive tools need confirm: true or overwrite: true after asking the user.",
  });
  const ctx = { bridge: new AuditionBridge(adapter, config.timeoutMs), config, paths: new PathPolicy(config.allowedPaths) };
  registerTools(server, ctx);
  registerResources(server, ctx);
  registerPrompts(server);
  return server;
}

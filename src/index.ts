#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { panelCommand } from "./audition/install-panel.js";
import { loadConfig, loadDotEnv } from "./config/index.js";
import { createServer, SERVER_INFO } from "./server.js";
import { configureLogger, logger } from "./utils/logger.js";

async function main(): Promise<void> {
  if (process.argv.includes("--version") || process.argv.includes("-v")) {
    process.stdout.write(`${SERVER_INFO.name} ${SERVER_INFO.version}\n`);
    return;
  }
  const message = panelCommand(process.argv.slice(2));
  if (message !== undefined) {
    process.stdout.write(`${message}\n`);
    return;
  }
  loadDotEnv();
  const config = loadConfig();
  configureLogger({ level: config.logLevel, dir: config.logDir });
  const server = createServer(config);

  const shutdown = async () => {
    await server.close().catch(() => undefined);
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
  process.stdin.on("close", () => void shutdown());

  await server.connect(new StdioServerTransport());
  logger.info("started", { ...SERVER_INFO, adapter: config.adapter, connection: config.connection, allowedPaths: config.allowedPaths });
}

main().catch((err) => {
  console.error(`${SERVER_INFO.name} failed to start: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});

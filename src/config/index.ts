import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { z } from "zod";

const EnvSchema = z.object({
  AUDITION_ADAPTER: z.enum(["auto", "mock"]).default("auto"),
  AUDITION_CONNECTION: z.enum(["auto", "command", "panel"]).default("auto"),
  AUDITION_TIMEOUT_MS: z.coerce.number().int().min(1000).max(600000).default(60000),
  ALLOWED_PATHS: z.string().optional(),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  LOG_DIR: z.string().default("logs"),
});

export interface AppConfig {
  adapter: "auto" | "mock";
  /** How to reach Audition: its command line (Windows only) or the panel. */
  connection: "command" | "panel";
  timeoutMs: number;
  allowedPaths: string[];
  logLevel: string;
  logDir: string;
}

export const PROJECT_ROOT = resolve(fileURLToPath(new URL("../..", import.meta.url)));

/** Fill variables that are not set yet from <project>/.env. Returns the file that was loaded, if any. */
export function loadDotEnv(env: NodeJS.ProcessEnv = process.env, file = join(PROJECT_ROOT, ".env")): string | undefined {
  if (!existsSync(file)) return undefined;
  for (const [key, value] of Object.entries(parseEnv(readFileSync(file, "utf8")))) env[key] ??= value;
  return file;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env, platform = process.platform): AppConfig {
  const parsed = EnvSchema.parse(env);
  const paths = (parsed.ALLOWED_PATHS ?? "").split(";").map((p) => p.trim()).filter(Boolean);
  return {
    adapter: parsed.AUDITION_ADAPTER,
    connection: parsed.AUDITION_CONNECTION === "auto" ? (platform === "win32" ? "command" : "panel") : parsed.AUDITION_CONNECTION,
    timeoutMs: parsed.AUDITION_TIMEOUT_MS,
    allowedPaths: paths.length ? paths.map((p) => resolve(p)) : [join(homedir(), "Documents", "AuditionMCP")],
    logLevel: parsed.LOG_LEVEL,
    logDir: resolve(PROJECT_ROOT, parsed.LOG_DIR),
  };
}

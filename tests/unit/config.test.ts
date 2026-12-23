import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, it } from "vitest";
import { loadConfig, loadDotEnv } from "../../src/config/index.js";

it("uses defaults and splits ALLOWED_PATHS", () => {
  expect(loadConfig({})).toMatchObject({ adapter: "auto", timeoutMs: 60000, logLevel: "info" });
  expect(loadConfig({ ALLOWED_PATHS: "" }).allowedPaths).toHaveLength(1);
  expect(loadConfig({ ALLOWED_PATHS: "a; b;" }).allowedPaths).toEqual([resolve("a"), resolve("b")]);
});

it("rejects invalid values", () => {
  expect(() => loadConfig({ AUDITION_ADAPTER: "other" })).toThrow();
  expect(() => loadConfig({ AUDITION_TIMEOUT_MS: "1" })).toThrow();
});

it("lets the client's environment win over .env", () => {
  const dir = mkdtempSync(join(tmpdir(), "env-"));
  try {
    const file = join(dir, ".env");
    writeFileSync(file, "LOG_LEVEL=debug\nAUDITION_ADAPTER=mock\n");
    const env: NodeJS.ProcessEnv = { LOG_LEVEL: "error" };
    expect(loadDotEnv(env, file)).toBe(file);
    expect(env).toEqual({ LOG_LEVEL: "error", AUDITION_ADAPTER: "mock" });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

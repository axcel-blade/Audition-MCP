import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { PROJECT_ROOT } from "../config/index.js";
import { ToolError, type ErrorCode } from "../utils/errors.js";
import { findAudition } from "./process.js";
import type { AuditionAdapter, Operation, Operations } from "./types.js";

const BRIDGE_SCRIPT = join(PROJECT_ROOT, "audition-scripts", "bridge.jsx");
const POLL_MS = 25;
const NOTHING = "/* withdrawn */\n";

/** Hands a script file to the open Audition. Returns a function that ends the helper process. */
export type Launch = (scriptPath: string) => Promise<() => void>;

/**
 * Starting Audition.exe again with "/C es.processFile <file>" passes the file to the running Audition
 * and exits. The quotes must reach Audition as written, so Node may not add its own.
 */
const launchInAudition: Launch = async (scriptPath) => {
  const { path } = await findAudition();
  const child = spawn(path, ["/C", "es.processFile", `"${scriptPath}"`], { windowsVerbatimArguments: true, stdio: "ignore" });
  child.on("error", () => undefined);
  return () => {
    if (child.exitCode === null) child.kill();
  };
};

/** ExtendScript reads the request as source code, where characters such as U+2028 are not allowed in strings. */
const literal = (value: unknown) => JSON.stringify(value).replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
const slashes = (path: string) => path.replaceAll("\\", "/");

interface Answer {
  ok: boolean;
  result?: unknown;
  error?: { code: ErrorCode; message: string };
}

/** Runs operations in the real Audition, each as one short script. */
export class ScriptAdapter implements AuditionAdapter {
  readonly source = "audition";
  private dir: string | undefined;

  constructor(private readonly launch: Launch = launchInAudition) {}

  async run<O extends Operation>(op: O, args: Operations[O]["args"], timeoutMs: number): Promise<Operations[O]["result"]> {
    const base = join(this.folder(), randomUUID());
    const [script, response, started] = [`${base}.jsx`, `${base}.json`, `${base}.started`];
    const deadline = Date.now() + timeoutMs;
    const request = { op, args, expiresAt: deadline, response: slashes(response), started: slashes(started) };
    await writeFile(script, `var AUDITION_MCP_REQUEST = ${literal(request)};\n$.evalFile(new File(${literal(slashes(BRIDGE_SCRIPT))}));\n`, "utf8");

    const stop = await this.launch(script).catch(async (err: unknown) => {
      await rm(script, { force: true });
      throw err;
    });
    while (Date.now() < deadline) {
      if (existsSync(response)) {
        const answer = JSON.parse(await readFile(response, "utf8")) as Answer;
        await Promise.all([script, response, started].map((f) => rm(f, { force: true })));
        if (answer.ok) return answer.result as Operations[O]["result"];
        throw new ToolError(answer.error?.code ?? "AUDITION_ERROR", answer.error?.message ?? "Unknown error");
      }
      await sleep(POLL_MS);
    }

    stop();
    if (existsSync(started)) {
      throw new ToolError("OUTCOME_UNKNOWN", `"${op}" started but did not finish within ${timeoutMs / 1000} s. It may still finish: check the document before trying again.`);
    }
    // Audition may still read the file later. It has expired by then, and now it is empty too.
    await writeFile(script, NOTHING, "utf8");
    throw new ToolError("BRIDGE_TIMEOUT", `Audition did not start "${op}" within ${timeoutMs / 1000} s, and nothing was changed. A dialog is probably open in Audition: ask the user to close it.`);
  }

  /** A private temporary folder, removed when the server ends. */
  private folder(): string {
    if (!this.dir) {
      const dir = mkdtempSync(join(tmpdir(), "audition-mcp-"));
      process.once("exit", () => rmSync(dir, { recursive: true, force: true }));
      this.dir = dir;
    }
    return this.dir;
  }
}

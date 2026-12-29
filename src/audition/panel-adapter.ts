import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { ToolError, type ErrorCode } from "../utils/errors.js";
import type { AuditionAdapter, Operation, Operations } from "./types.js";

const PROTOCOL = 1;
const POLL_MS = 25;
/** The panel reports every second. Audition can hold it up for a moment. */
const ALIVE_MS = 10_000;
const LEFTOVER_MS = 60 * 60 * 1000;

/** Where server and panel exchange files. Not in the settings folder: Windows gives Store apps their own copy of it. */
export const BRIDGE_FOLDER = join(homedir(), ".audition-mcp", "bridge");

/** The user's settings folder, where Adobe applications look for panels. */
export function userData(platform = process.platform, env = process.env, home = homedir()): string {
  return platform === "darwin" ? join(home, "Library", "Application Support") : (env.APPDATA ?? join(home, "AppData", "Roaming"));
}

interface Answer {
  ok: boolean;
  result?: unknown;
  error?: { code: ErrorCode; message: string };
}

/** Runs operations through the Audition MCP panel (audition-scripts/panel), by exchanging files with it. */
export class PanelAdapter implements AuditionAdapter {
  readonly source = "audition";
  private readonly requests: string;
  private readonly responses: string;

  constructor(private readonly root = BRIDGE_FOLDER) {
    this.requests = join(root, "requests");
    this.responses = join(root, "responses");
  }

  async run<O extends Operation>(op: O, args: Operations[O]["args"], timeoutMs: number): Promise<Operations[O]["result"]> {
    this.prepare();
    const deadline = Date.now() + timeoutMs;
    await this.needPanel(Math.min(deadline, Date.now() + 3000));

    const id = randomUUID();
    const request = join(this.requests, `${id}.json`);
    const response = join(this.responses, `${id}.json`);
    const started = join(this.responses, `${id}.started`);
    await writeFile(`${request}.tmp`, JSON.stringify({ op, args, expiresAt: deadline }), { encoding: "utf8", mode: 0o600 });
    await rename(`${request}.tmp`, request);

    while (Date.now() < deadline) {
      if (existsSync(response)) {
        const answer = JSON.parse(await readFile(response, "utf8")) as Answer;
        await Promise.all([response, started].map((f) => rm(f, { force: true })));
        if (answer.ok) return answer.result as Operations[O]["result"];
        throw new ToolError(answer.error?.code ?? "AUDITION_ERROR", answer.error?.message ?? "Unknown error");
      }
      await sleep(POLL_MS);
    }

    // Deleting the request withdraws it. If the panel was faster, it has the request.
    const withdrawn = await rm(request).then(() => true, () => false);
    if (withdrawn || !existsSync(started)) {
      throw new ToolError("BRIDGE_TIMEOUT", `Audition did not start "${op}" within ${timeoutMs / 1000} s, and nothing was changed. A dialog is probably open in Audition: ask the user to close it.`);
    }
    throw new ToolError("OUTCOME_UNKNOWN", `"${op}" started but did not finish within ${timeoutMs / 1000} s. It may still finish: check the document before trying again.`);
  }

  private prepare(): void {
    for (const dir of [this.requests, this.responses]) {
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      for (const name of readdirSync(dir)) {
        const file = join(dir, name);
        const info = statSync(file, { throwIfNoEntry: false });
        if (info && Date.now() - info.mtimeMs > LEFTOVER_MS) rmSync(file, { force: true });
      }
    }
  }

  private async needPanel(until: number): Promise<void> {
    for (;;) {
      const status = this.status();
      if (status && Date.now() - status.time < ALIVE_MS) {
        if (status.protocol === PROTOCOL) return;
        throw new ToolError("BRIDGE_UNAVAILABLE", "The Audition MCP panel belongs to another version of this server. Run the install-panel command again and restart Audition.");
      }
      if (Date.now() > until) {
        throw new ToolError("APP_NOT_RUNNING", "The Audition MCP panel is not running. Ask the user to start Audition and open Window > Extensions > Audition MCP. If the menu has no such entry, install the panel (docs/INSTALLATION.md).");
      }
      await sleep(200);
    }
  }

  private status(): { protocol: number; time: number } | undefined {
    try {
      return JSON.parse(readFileSync(join(this.root, "status.json"), "utf8")) as { protocol: number; time: number };
    } catch {
      return undefined;
    }
  }
}
